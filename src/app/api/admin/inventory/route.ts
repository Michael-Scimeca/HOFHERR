import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { adminClient } from '@/sanity/adminClient';
import { auth } from '@/auth';
import { sendCustomerRestockFilledEmail } from '@/app/api/restock-request/route';
import { sendOrderSms } from '@/lib/sms';
import { computeStockAvailability, recordStockLedger, type StockReasonCode } from '@/lib/stockInventory';
import { getActiveStaffActor } from '@/lib/adminAudit';

const IS_DEV = process.env.NODE_ENV === 'development';

/**
 * GET /api/admin/inventory
 * Returns all products with stock info + sales data from orders.
 */
type InvItem = { name?: string; qty?: number; price?: string };
type InvOrder = { _id?: string; orderNumber?: string; customerName?: string; customerEmail?: string; items?: InvItem[]; total?: number; status?: string; createdAt: string };
type InvProduct = { name?: string; stockQuantity?: number; stockLbs?: number; avgWeightLb?: number; [k: string]: unknown };

export async function GET() {
    try {
        if (!IS_DEV) {
            const session = await auth();
            if (!session?.user?.isAdmin) {
                return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
            }
        }

        const [
            products,
            settings,
            orders,
            categories,
            pendingRestockRequests,
            stockLedger,
            transferOrders,
            grindLogs,
            receivedLots,
            coolerTempLogs,
        ] = await Promise.all([
            adminClient.fetch(`
                *[_type == "product"] | order(category->label asc, sortOrder asc, name asc) {
                    _id,
                    name,
                    description,
                    ingredients,
                    allergens,
                    "imageUrl": image.asset->url,
                    price,
                    salePrice,
                    unitCost,
                    stockStatus,
                    stockQuantity,
                    stockUnit,
                    stockLbs,
                    avgWeightLb,
                    butcherStock,
                    depotStock,
                    incomingDepotStock,
                    lowStockThreshold,
                    autoHideWhenOut,
                    dailyResetQty,
                    maxPerOrder,
                    madeOnDate,
                    isRteTcs,
                    isFeatured,
                    isNew,
                    hiddenFromShop,
                    adminNotes,
                    expiryDate,
                    "categoryName": category->label,
                    "categoryId": category->_id,
                    "store": coalesce(category->store, "butcher")
                }
            `),
            adminClient.fetch(`
                *[_type == "siteSettings"][0] {
                    lowStockThreshold
                }
            `),
            // Fetch order items for sales data (last 90 days for velocity) + committed stock on open orders
            adminClient.fetch(`
                *[_type == "order" && status != "cancelled"] | order(createdAt desc) {
                    _id,
                    orderNumber,
                    items[] { name, qty, price },
                    total,
                    status,
                    createdAt,
                    "customerName": customer->name,
                    "customerEmail": customer->email
                }
            `),
            // Fetch all categories for the add-product form
            adminClient.fetch(`
                *[_type == "category"] | order(store asc, sortOrder asc) {
                    _id,
                    label,
                    "id": id,
                    store
                }
            `),
            // Pending customer restock requests grouped by product name
            adminClient.fetch<{ item?: string }[]>(`
                *[_type == "restockRequest" && status == "pending"] {
                    item
                }
            `).catch(() => []),
            adminClient.fetch(`
                *[_type == "stockLedger"] | order(createdAt desc)[0...100] {
                    _id, productId, productName, store, reason, deltaQty, deltaLbs,
                    previousQty, newQty, unitCost, actor, note, createdAt
                }
            `).catch(() => []),
            adminClient.fetch(`
                *[_type == "stockTransfer"] | order(createdAt desc)[0...40] {
                    _id, productId, productName, fromStore, toStore, qty, status,
                    createdBy, receivedBy, note, createdAt, receivedAt
                }
            `).catch(() => []),
            adminClient.fetch(`
                *[_type == "grindLog"] | order(createdAt desc)[0...100] {
                    _id, batchCode, sourceMaterials, supplierEstNumbers, supplierLotNumbers,
                    supplierPackDates, carryoverLot, grindStartTime, equipmentCleanTime,
                    operator, notes, createdAt
                }
            `).catch(() => []),
            adminClient.fetch(`
                *[_type == "receivedLot"] | order(createdAt desc)[0...60] {
                    _id, productId, productName, supplier, establishmentNumber, lotNumber,
                    packDate, qty, lbs, unitCost, store, receivedBy, createdAt
                }
            `).catch(() => []),
            adminClient.fetch(`
                *[_type == "coolerTempLog"] | order(createdAt desc)[0...60] {
                    _id, unitName, unitType, store, tempF, inRange, operator, notes, createdAt
                }
            `).catch(() => []),
        ]);

        const restockCountMap: Record<string, number> = {};
        for (const reqDoc of pendingRestockRequests || []) {
            const key = (reqDoc.item || '').trim().toLowerCase();
            if (!key) continue;
            restockCountMap[key] = (restockCountMap[key] || 0) + 1;
        }

        // ── Build sales analytics per product ──
        const now = new Date();
        const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

        // Aggregate sales per product name
        const salesMap: Record<string, {
            totalSold: number;
            last30Days: number;
            last7Days: number;
            lastSoldDate: string | null;
            revenue: number;
        }> = {};

        for (const order of orders) {
            if (!Array.isArray(order.items)) continue;
            const orderDate = new Date(order.createdAt);

            for (const item of order.items) {
                const name = item.name;
                const qty = item.qty || 1;
                if (!name) continue;

                if (!salesMap[name]) {
                    salesMap[name] = { totalSold: 0, last30Days: 0, last7Days: 0, lastSoldDate: null, revenue: 0 };
                }

                salesMap[name].totalSold += qty;

                // Parse price for revenue estimate
                const priceMatch = (typeof item.price === 'string') ? item.price.match(/\$(\d+(?:\.\d+)?)/) : null;
                const itemPrice = priceMatch ? parseFloat(priceMatch[1]) : 0;
                salesMap[name].revenue += itemPrice * qty;

                if (orderDate >= thirtyDaysAgo) salesMap[name].last30Days += qty;
                if (orderDate >= sevenDaysAgo) salesMap[name].last7Days += qty;

                if (!salesMap[name].lastSoldDate || orderDate > new Date(salesMap[name].lastSoldDate!)) {
                    salesMap[name].lastSoldDate = order.createdAt;
                }
            }
        }

        // Compute Committed quantities from open (unpicked-up) orders
        const committedMap: Record<string, number> = {};
        for (const order of orders) {
            if (
                order.status === 'completed' ||
                order.status === 'cancelled' ||
                order.status === 'no_show' ||
                !Array.isArray(order.items)
            ) {
                continue;
            }
            for (const item of order.items) {
                if (!item.name) continue;
                committedMap[item.name] = (committedMap[item.name] || 0) + (item.qty || 1);
            }
        }

        // Merge sales data, committed/available states & pending restock request counts into products
        const enrichedProducts = products.map((p: InvProduct) => {
            const committedQty = committedMap[p.name ?? ""] || 0;
            const avail = computeStockAvailability({
                onHand: p.stockQuantity ?? 0,
                committed: committedQty,
                onHandLbs: p.stockLbs,
                avgWeightLb: p.avgWeightLb,
            });
            return {
                ...p,
                committedQty: avail.committed,
                availableQty: avail.available,
                onHandLbs: avail.onHandLbs,
                committedLbs: avail.committedLbs,
                availableLbs: avail.availableLbs,
                restockRequestCount: restockCountMap[(p.name || '').trim().toLowerCase()] || 0,
                sales: salesMap[p.name ?? ""] || { totalSold: 0, last30Days: 0, last7Days: 0, lastSoldDate: null, revenue: 0 },
            };
        });

        // Build activity log from recent orders
        const recentActivity = orders
            .filter((o: InvOrder) => new Date(o.createdAt) >= sevenDaysAgo)
            .sort((a: InvOrder, b: InvOrder) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
            .slice(0, 20)
            .flatMap((o: InvOrder) =>
                (o.items || []).map((item: InvItem) => ({
                    product: item.name,
                    qty: item.qty || 1,
                    date: o.createdAt,
                    status: o.status,
                }))
            );

        // Build purchase tracking log (all orders, most recent first)
        const purchases = orders
            .sort((a: InvOrder, b: InvOrder) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
            .slice(0, 50)
            .map((o: InvOrder) => ({
                _id: o._id,
                orderNumber: o.orderNumber || null,
                customerName: o.customerName || 'Guest',
                customerEmail: o.customerEmail || null,
                items: (o.items || []).map((item: InvItem) => ({
                    name: item.name,
                    qty: item.qty || 1,
                    price: item.price || null,
                })),
                total: typeof o.total === 'number' ? o.total / 100 : 0,
                status: o.status,
                date: o.createdAt,
            }));

        return NextResponse.json({
            products: enrichedProducts,
            categories: categories || [],
            threshold: settings?.lowStockThreshold ?? 3,
            activity: recentActivity,
            purchases,
            stockLedger: stockLedger || [],
            transferOrders: transferOrders || [],
            grindLogs: grindLogs || [],
            receivedLots: receivedLots || [],
            coolerTempLogs: coolerTempLogs || [],
            summary: {
                totalOrders: orders.length,
                totalRevenue: orders.reduce((sum: number, o: InvOrder) => sum + ((o.total || 0) / 100), 0),
                ordersLast7Days: orders.filter((o: InvOrder) => new Date(o.createdAt) >= sevenDaysAgo).length,
                ordersLast30Days: orders.filter((o: InvOrder) => new Date(o.createdAt) >= thirtyDaysAgo).length,
            },
        });
    } catch (error) {
        console.error('[Inventory] Fetch error:', error);
        return NextResponse.json({ error: 'Failed to fetch inventory' }, { status: 500 });
    }
}

/**
 * PATCH /api/admin/inventory
 * Update a product's stockQuantity, stockStatus, and/or product toggles.
 *
 * Body: { productId, stockQuantity?, stockStatus?, isFeatured?, isNew?, salePrice? }
 */
export async function PATCH(req: Request) {
    try {
        if (!IS_DEV) {
            const session = await auth();
            if (!session?.user?.isAdmin) {
                return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
            }
        }

        const body = await req.json();
        const {
            productId,
            categoryId,
            description,
            ingredients,
            allergens,
            stockQuantity,
            stockUnit,
            stockLbs,
            avgWeightLb,
            butcherStock,
            depotStock,
            lowStockThreshold,
            autoHideWhenOut,
            dailyResetQty,
            maxPerOrder,
            unitCost,
            madeOnDate,
            isRteTcs,
            stockStatus,
            isFeatured,
            isNew,
            salePrice,
            hiddenFromShop,
            price,
            adminNotes,
            reasonCode,
            reasonNote,
        } = body;

        if (!productId || typeof productId !== 'string') {
            return NextResponse.json({ error: 'Missing productId' }, { status: 400 });
        }

        const existingProduct = await adminClient.fetch<{
            name?: string;
            stockQuantity?: number;
            lowStockThreshold?: number;
            autoHideWhenOut?: boolean;
            store?: string;
        } | null>(
            `*[_id == $id && _type == "product"][0]{ name, stockQuantity, lowStockThreshold, autoHideWhenOut, "store": coalesce(category->store, "butcher") }`,
            { id: productId }
        );

        // Build the patch
        const patch: Record<string, unknown> = {};

        if (typeof categoryId === 'string' && categoryId.trim()) {
            patch.category = {
                _type: 'reference',
                _ref: categoryId.trim(),
            };
        }

        if (description !== undefined) {
            patch.description = typeof description === 'string' ? description.trim() : '';
        }

        if (ingredients !== undefined) {
            patch.ingredients = typeof ingredients === 'string' ? ingredients.trim() : '';
        }

        if (allergens !== undefined) {
            const validAllergens = new Set([
                'Milk',
                'Eggs',
                'Fish',
                'Shellfish',
                'Tree Nuts',
                'Peanuts',
                'Wheat',
                'Soy',
                'Sesame',
            ]);
            patch.allergens = Array.isArray(allergens)
                ? allergens.filter((a: unknown): a is string => typeof a === 'string' && validAllergens.has(a))
                : [];
        }

        if (typeof stockQuantity === 'number') {
            patch.stockQuantity = Math.max(0, Math.min(999, Math.round(stockQuantity)));
        }

        if (stockUnit === 'each' || stockUnit === 'lb') {
            patch.stockUnit = stockUnit;
        }

        if (stockLbs !== undefined) {
            patch.stockLbs = typeof stockLbs === 'number' && Number.isFinite(stockLbs) ? Math.max(0, Math.round(stockLbs * 100) / 100) : null;
        }

        if (avgWeightLb !== undefined) {
            patch.avgWeightLb = typeof avgWeightLb === 'number' && Number.isFinite(avgWeightLb) && avgWeightLb > 0 ? Math.round(avgWeightLb * 100) / 100 : null;
        }

        if (butcherStock !== undefined) {
            patch.butcherStock = typeof butcherStock === 'number' && Number.isFinite(butcherStock) ? Math.max(0, Math.round(butcherStock)) : null;
        }

        if (depotStock !== undefined) {
            patch.depotStock = typeof depotStock === 'number' && Number.isFinite(depotStock) ? Math.max(0, Math.round(depotStock)) : null;
        }

        if (lowStockThreshold !== undefined) {
            patch.lowStockThreshold =
                typeof lowStockThreshold === 'number' && Number.isFinite(lowStockThreshold) && lowStockThreshold > 0
                    ? Math.round(lowStockThreshold)
                    : null;
        }

        if (typeof autoHideWhenOut === 'boolean') {
            patch.autoHideWhenOut = autoHideWhenOut;
        }

        if (dailyResetQty !== undefined) {
            patch.dailyResetQty =
                typeof dailyResetQty === 'number' && Number.isFinite(dailyResetQty) && dailyResetQty > 0
                    ? Math.round(dailyResetQty)
                    : null;
        }

        if (maxPerOrder !== undefined) {
            patch.maxPerOrder =
                typeof maxPerOrder === 'number' && Number.isFinite(maxPerOrder) && maxPerOrder > 0
                    ? Math.round(maxPerOrder)
                    : null;
        }

        if (unitCost !== undefined) {
            patch.unitCost =
                typeof unitCost === 'number' && Number.isFinite(unitCost) && unitCost >= 0
                    ? Math.round(unitCost * 100) / 100
                    : null;
        }

        if (madeOnDate !== undefined) {
            patch.madeOnDate = typeof madeOnDate === 'string' && madeOnDate.trim() ? madeOnDate.trim() : null;
        }

        if (typeof isRteTcs === 'boolean') {
            patch.isRteTcs = isRteTcs;
        }

        if (typeof stockStatus === 'string') {
            const validStatuses = ['in-stock', 'low-stock', 'out-of-stock', 'pre-order', 'seasonal'];
            if (!validStatuses.includes(stockStatus)) {
                return NextResponse.json({ error: 'Invalid stockStatus' }, { status: 400 });
            }
            patch.stockStatus = stockStatus;
        }

        if (typeof isFeatured === 'boolean') {
            patch.isFeatured = isFeatured;
        }

        if (typeof isNew === 'boolean') {
            patch.isNew = isNew;
        }

        // salePrice: pass null or '' to remove, string to set
        if (salePrice !== undefined) {
            patch.salePrice = salePrice || null;
        }

        if (typeof hiddenFromShop === 'boolean') {
            patch.hiddenFromShop = hiddenFromShop;
        }

        if (typeof price === 'string' && price.trim()) {
            patch.price = price.trim();
        }

        if (adminNotes !== undefined) {
            patch.adminNotes = typeof adminNotes === 'string' ? adminNotes : null;
        }

        if (body.expiryDate !== undefined) {
            patch.expiryDate = body.expiryDate || null;
        }

        // Auto-derive status from quantity if only quantity was provided
        if (typeof stockQuantity === 'number' && typeof stockStatus !== 'string') {
            const settings = await adminClient.fetch(`*[_type == "siteSettings"][0] { lowStockThreshold }`);
            const itemThreshold =
                typeof patch.lowStockThreshold === 'number'
                    ? patch.lowStockThreshold
                    : existingProduct?.lowStockThreshold;
            const threshold = itemThreshold ?? settings?.lowStockThreshold ?? 3;
            const qty = Number(patch.stockQuantity);
            if (qty === 0) {
                patch.stockStatus = 'out-of-stock';
                const shouldAutoHide =
                    typeof patch.autoHideWhenOut === 'boolean'
                        ? patch.autoHideWhenOut
                        : existingProduct?.autoHideWhenOut === true;
                if (shouldAutoHide) patch.hiddenFromShop = true;
            } else if (qty <= threshold) {
                patch.stockStatus = 'low-stock';
            } else {
                patch.stockStatus = 'in-stock';
            }
        }

        if (Object.keys(patch).length === 0) {
            return NextResponse.json({ error: 'Nothing to update' }, { status: 400 });
        }

        await adminClient.patch(productId).set(patch).commit();

        // Record stock-movement ledger entry whenever quantity changes
        if (typeof patch.stockQuantity === 'number' && existingProduct?.name) {
            const prevQty = existingProduct.stockQuantity ?? 0;
            const deltaQty = patch.stockQuantity - prevQty;
            if (deltaQty !== 0) {
                const session = await auth().catch(() => null);
                const actor = await getActiveStaffActor(session?.user?.name || session?.user?.email || 'Admin');
                const validReasons: StockReasonCode[] = [
                    'Received',
                    'Count',
                    'Waste',
                    'Transfer',
                    'Sale',
                    'Correction',
                    'Made Today',
                    'Weight True-Up',
                ];
                const reason: StockReasonCode = validReasons.includes(reasonCode)
                    ? reasonCode
                    : deltaQty > 0
                      ? 'Received'
                      : 'Correction';
                await recordStockLedger({
                    productId,
                    productName: existingProduct.name,
                    store: existingProduct.store === 'depot' ? 'depot' : 'butcher',
                    reason,
                    deltaQty,
                    previousQty: prevQty,
                    newQty: patch.stockQuantity,
                    actor: actor.name,
                    note: typeof reasonNote === 'string' ? reasonNote : '',
                });
            }
        }

        // If the product is now back in stock (in-stock or low-stock, or stockQuantity > 0),
        // automatically fulfill any pending restock requests for this item and email the customers.
        const isNowRestocked =
            patch.stockStatus === 'in-stock' ||
            patch.stockStatus === 'low-stock' ||
            (typeof patch.stockQuantity === 'number' && patch.stockQuantity > 0 && patch.stockStatus !== 'out-of-stock');

        let notifiedRestockCount = 0;
        if (isNowRestocked) {
            try {
                const productDoc = await adminClient.fetch(
                    `*[_id == $id && _type == "product"][0]{ name }`,
                    { id: productId }
                );
                if (productDoc?.name) {
                    const pendingRequests = await adminClient.fetch(
                        `*[_type == "restockRequest" && status == "pending" && lower(item) == lower($itemName)]{
                            _id,
                            customerName,
                            customerEmail,
                            contactType,
                            contactValue,
                            item,
                            qty,
                            store
                        }`,
                        { itemName: productDoc.name }
                    );

                    const notifiedAt = new Date().toISOString();
                    for (const reqDoc of pendingRequests || []) {
                        await adminClient
                            .patch(reqDoc._id)
                            .set({ status: 'notified', notifiedAt })
                            .commit();

                        const toEmail =
                            reqDoc.customerEmail ||
                            (reqDoc.contactType === 'email' ? reqDoc.contactValue : '') ||
                            '';

                        await sendCustomerRestockFilledEmail({
                            toEmail,
                            customerName: reqDoc.customerName || 'Customer',
                            item: reqDoc.item || productDoc.name,
                            qty: reqDoc.qty || 1,
                            store: reqDoc.store || 'butcher',
                        });

                        const toPhone = reqDoc.contactType === 'phone' ? reqDoc.contactValue : '';
                        if (toPhone) {
                            await sendOrderSms(
                                toPhone,
                                `Hofherr Meat Co.: ${reqDoc.item || productDoc.name} is BACK IN STOCK! Order online now: https://hofherrmeatco.com/online-orders — Reply STOP to opt out.`
                            ).catch(() => {});
                        }
                        notifiedRestockCount++;
                    }
                }
            } catch (notifyErr) {
                console.error('[Inventory] Failed to notify restock requests:', notifyErr);
            }
        }

        revalidatePath('/online-orders');

        return NextResponse.json({
            ok: true,
            productId,
            notifiedRestockCount,
            ...(isNowRestocked ? { restockRequestCount: 0 } : {}),
            ...patch,
        });
    } catch (error) {
        console.error('[Inventory] Update error:', error);
        return NextResponse.json({ error: 'Failed to update inventory' }, { status: 500 });
    }
}

/**
 * POST /api/admin/inventory
 * Bulk update: set all products in a category to a specific stockStatus.
 *
 * Body: { categoryId, stockStatus, stockQuantity? }
 */
export async function POST(req: Request) {
    try {
        if (!IS_DEV) {
            const session = await auth();
            if (!session?.user?.isAdmin) {
                return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
            }
        }

        const body = await req.json();
        const { categoryId, stockStatus, stockQuantity } = body;

        if (!categoryId || !stockStatus) {
            return NextResponse.json({ error: 'Missing categoryId or stockStatus' }, { status: 400 });
        }

        // Get all products in this category
        const products = await adminClient.fetch(
            `*[_type == "product" && category._ref == $catId]{ _id }`,
            { catId: categoryId }
        );

        const patch: Record<string, unknown> = { stockStatus };
        if (typeof stockQuantity === 'number') {
            patch.stockQuantity = Math.max(0, Math.min(99, stockQuantity));
        }

        // Patch each product
        const transaction = adminClient.transaction();
        for (const product of products) {
            transaction.patch(product._id, (p) => p.set(patch));
        }
        await transaction.commit();
        revalidatePath('/online-orders');

        return NextResponse.json({
            ok: true,
            updated: products.length,
            categoryId,
            stockStatus,
        });
    } catch (error) {
        console.error('[Inventory] Bulk update error:', error);
        return NextResponse.json({ error: 'Failed to bulk update' }, { status: 500 });
    }
}

/**
 * PUT /api/admin/inventory
 * Create a new product.
 *
 * Body: { name, price, categoryId, description?, stockQuantity?, stockStatus? }
 */
export async function PUT(req: Request) {
    try {
        if (!IS_DEV) {
            const session = await auth();
            if (!session?.user?.isAdmin) {
                return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
            }
        }

        const body = await req.json();
        const { name, price, categoryId, description, stockQuantity, stockStatus } = body;

        if (!name || typeof name !== 'string' || !name.trim()) {
            return NextResponse.json({ error: 'Product name is required' }, { status: 400 });
        }
        if (!price || typeof price !== 'string' || !price.trim()) {
            return NextResponse.json({ error: 'Price is required' }, { status: 400 });
        }
        if (!categoryId || typeof categoryId !== 'string') {
            return NextResponse.json({ error: 'Category is required' }, { status: 400 });
        }

        const doc: { _type: string; [key: string]: unknown } = {
            _type: 'product',
            name: name.trim(),
            price: price.trim(),
            category: { _type: 'reference', _ref: categoryId },
            stockStatus: stockStatus || 'in-stock',
            stockQuantity: typeof stockQuantity === 'number' ? Math.max(0, Math.min(99, stockQuantity)) : 5,
            isFeatured: false,
            isNew: false,
            hiddenFromShop: false,
            sortOrder: 0,
        };

        if (description && typeof description === 'string' && description.trim()) {
            doc.description = description.trim();
        }

        const created = await adminClient.create(doc);
        revalidatePath('/online-orders');

        return NextResponse.json({
            ok: true,
            product: {
                _id: created._id,
                name: doc.name,
                price: doc.price,
                stockStatus: doc.stockStatus,
                stockQuantity: doc.stockQuantity,
            },
        });
    } catch (error) {
        console.error('[Inventory] Create product error:', error);
        return NextResponse.json({ error: 'Failed to create product' }, { status: 500 });
    }
}

/**
 * DELETE /api/admin/inventory
 * Delete a product by ID.
 *
 * Body: { productId }
 */
export async function DELETE(req: Request) {
    try {
        if (!IS_DEV) {
            const session = await auth();
            if (!session?.user?.isAdmin) {
                return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
            }
        }

        const body = await req.json();
        const { productId } = body;

        if (!productId || typeof productId !== 'string') {
            return NextResponse.json({ error: 'Missing productId' }, { status: 400 });
        }

        await adminClient.delete(productId);
        revalidatePath('/online-orders');

        return NextResponse.json({ ok: true, deleted: productId });
    } catch (error) {
        console.error('[Inventory] Delete error:', error);
        return NextResponse.json({ error: 'Failed to delete product' }, { status: 500 });
    }
}

import { adminClient } from '@/sanity/adminClient';
import { estimateStandardLb, isWeightedPrice, round2 } from '@/app/online-orders/storefrontData';

interface StockProductDoc {
    _id: string;
    _rev: string;
    name: string;
    price?: string;
    stockQuantity?: number;
    stockLbs?: number;
    avgWeightLb?: number;
    butcherStock?: number;
    depotStock?: number;
    stockStatus?: string;
    lowStockThreshold?: number;
    autoHideWhenOut?: boolean;
}

/**
 * Atomically decrement online stock allocation in Sanity after a confirmed order.
 *
 * Uses a SINGLE GROQ query to fetch all ordered products and a SINGLE Sanity transaction
 * (with revision-checked optimistic concurrency + retry on 409) to patch all products and
 * write all `Sale` ledger entries in 2–3 total round-trips — keeping 50-item orders under 1s.
 */
export async function decrementStock(
    items: Array<{ name: string; qty: number; price?: string }>,
    opts?: { storeId?: string; orderNumber?: string }
): Promise<{ updated: number; errors: string[] }> {
    const errors: string[] = [];
    const store: 'butcher' | 'depot' = opts?.storeId === 'depot' ? 'depot' : 'butcher';

    // Aggregate quantities per unique product name
    const aggregated = new Map<string, { qty: number; price?: string }>();
    for (const item of items) {
        const name = item.name?.trim();
        if (!name) continue;
        const prev = aggregated.get(name);
        const qty = Math.max(1, Math.round(item.qty || 1));
        aggregated.set(name, {
            qty: (prev?.qty ?? 0) + qty,
            price: item.price || prev?.price,
        });
    }
    const names = Array.from(aggregated.keys());
    if (names.length === 0) return { updated: 0, errors };

    try {
        const settings = await adminClient.fetch<{ lowStockThreshold?: number } | null>(
            `*[_type == "siteSettings"][0] { lowStockThreshold }`
        );
        const globalThreshold = settings?.lowStockThreshold ?? 3;

        for (let attempt = 0; attempt < 3; attempt++) {
            const products = await adminClient.fetch<StockProductDoc[]>(
                `*[_type == "product" && name in $names] {
                    _id, _rev, name, price, stockQuantity, stockLbs, avgWeightLb,
                    butcherStock, depotStock, stockStatus, lowStockThreshold, autoHideWhenOut
                }`,
                { names }
            );

            const byName = new Map<string, StockProductDoc>();
            for (const p of products || []) {
                if (p.name && !byName.has(p.name)) byName.set(p.name, p);
            }

            const tx = adminClient.transaction();
            const now = new Date().toISOString();
            let updated = 0;

            for (const [name, { qty: orderedQty, price }] of aggregated.entries()) {
                const product = byName.get(name);
                if (!product) {
                    if (attempt === 0) errors.push(`Not found: ${name}`);
                    continue;
                }

                const currentQty = product.stockQuantity ?? 5;
                const newQty = Math.max(0, currentQty - orderedQty);
                const threshold =
                    typeof product.lowStockThreshold === 'number' && product.lowStockThreshold > 0
                        ? product.lowStockThreshold
                        : globalThreshold;

                let newStatus = product.stockStatus;
                if (newQty === 0) {
                    newStatus = 'out-of-stock';
                } else if (newQty <= threshold && newStatus !== 'pre-order' && newStatus !== 'seasonal') {
                    newStatus = 'low-stock';
                }

                const priceStr = String(price || product.price || '');
                const weighted = isWeightedPrice(priceStr);
                const estLbPerUnit = product.avgWeightLb || (weighted ? estimateStandardLb(name) : 1);
                const deductedLbs = weighted ? round2(orderedQty * estLbPerUnit) : 0;

                const patchFields: Record<string, unknown> = {
                    stockQuantity: newQty,
                    stockStatus: newStatus,
                };

                if (typeof product.stockLbs === 'number' && weighted) {
                    patchFields.stockLbs = round2(Math.max(0, product.stockLbs - deductedLbs));
                }

                if (store === 'depot' && typeof product.depotStock === 'number') {
                    patchFields.depotStock = Math.max(0, product.depotStock - orderedQty);
                } else if (store === 'butcher' && typeof product.butcherStock === 'number') {
                    patchFields.butcherStock = Math.max(0, product.butcherStock - orderedQty);
                }

                if (newQty === 0 && product.autoHideWhenOut === true) {
                    patchFields.hiddenFromShop = true;
                }

                tx.patch(product._id, p => p.ifRevisionId(product._rev).set(patchFields));
                tx.create({
                    _type: 'stockLedger',
                    productId: product._id,
                    productName: name,
                    store,
                    reason: 'Sale',
                    deltaQty: -orderedQty,
                    ...(weighted ? { deltaLbs: -deductedLbs } : {}),
                    previousQty: currentQty,
                    newQty,
                    actor: 'Online Checkout',
                    note: opts?.orderNumber ? `Order #${opts.orderNumber}` : 'Online order',
                    createdAt: now,
                });
                updated++;
            }

            if (updated === 0) return { updated: 0, errors };

            try {
                await tx.commit();
                return { updated, errors };
            } catch (txErr) {
                const statusCode =
                    typeof txErr === 'object' && txErr !== null
                        ? (txErr as { statusCode?: number }).statusCode
                        : undefined;
                if (statusCode === 409 && attempt < 2) {
                    continue;
                }
                console.error('[Stock] Batched decrement transaction failed:', txErr);
                errors.push('Batched stock decrement failed');
                return { updated: 0, errors };
            }
        }
    } catch (err) {
        console.error('[Stock] Fatal error in decrementStock:', err);
        errors.push('Fatal: stock decrement failed');
    }

    return { updated: 0, errors };
}

import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { adminClient } from '@/sanity/adminClient';
import { auth } from '@/auth';
import { getActiveStaffActor } from '@/lib/adminAudit';
import {
    computeCountVariance,
    parseNumericPrice,
    recordStockLedger,
    type StockReasonCode,
    type WasteReasonCode,
} from '@/lib/stockInventory';
import { round2 } from '@/app/online-orders/storefrontData';

const IS_DEV = process.env.NODE_ENV === 'development';

/**
 * POST /api/admin/inventory/operations
 * Unified endpoint for Phase 2 & Phase 3 inventory workflows:
 *   - ledger_adjust       Set / Add / Remove stock with mandatory reason code
 *   - receive_lot         Receive stock + capture supplier, USDA Est #, lot #, pack date, unit cost
 *   - transfer_create     Create Northfield ↔ Winnetka transfer (deducts origin, adds incoming at destination)
 *   - transfer_receive    Receive an in-transit transfer at destination store
 *   - waste_log           Log waste/shrink with reason code & dollar cost impact
 *   - count_sheet_commit  Submit mobile cycle count sheet & calculate variance in units, lbs & $
 *   - grind_batch         Record FSIS 9 CFR 320.1(b)(4) Raw Beef Grinding Log (retained >= 1 year)
 *   - rte_date_mark       Stamp Illinois 77 Ill. Adm. Code 750.151 Made-On / Day-7 Discard date
 */
export async function POST(req: Request) {
    try {
        const session = await auth().catch(() => null);
        if (!IS_DEV && !session?.user?.isAdmin) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const actor = await getActiveStaffActor(session?.user?.name || session?.user?.email || 'Admin');
        const body = await req.json();
        const action = typeof body?.action === 'string' ? body.action : '';

        // ── 1. Stock Ledger Adjustment (Set / Add / Remove with reason) ───────
        if (action === 'ledger_adjust') {
            const productId = String(body.productId || '');
            const mode = body.mode === 'add' || body.mode === 'remove' ? body.mode : 'set';
            const amount = Number(body.amount);
            const reason = String(body.reason || 'Correction') as StockReasonCode;
            const note = String(body.note || '').slice(0, 240);
            const store: 'butcher' | 'depot' = body.store === 'depot' ? 'depot' : 'butcher';

            if (!productId || !Number.isFinite(amount) || amount < 0) {
                return NextResponse.json({ error: 'Valid productId and non-negative amount required' }, { status: 400 });
            }

            const prod = await adminClient.fetch<{
                _id: string;
                name: string;
                stockQuantity?: number;
                stockLbs?: number;
                avgWeightLb?: number;
                butcherStock?: number;
                depotStock?: number;
                unitCost?: number;
            } | null>(
                `*[_id == $id && _type == "product"][0]{ _id, name, stockQuantity, stockLbs, avgWeightLb, butcherStock, depotStock, unitCost }`,
                { id: productId }
            );
            if (!prod) return NextResponse.json({ error: 'Product not found' }, { status: 404 });

            const prevQty = prod.stockQuantity ?? 0;
            const newQty =
                mode === 'add'
                    ? prevQty + Math.round(amount)
                    : mode === 'remove'
                      ? Math.max(0, prevQty - Math.round(amount))
                      : Math.max(0, Math.round(amount));
            const deltaQty = newQty - prevQty;

            const patch: Record<string, unknown> = {
                stockQuantity: newQty,
                stockStatus: newQty === 0 ? 'out-of-stock' : newQty <= 3 ? 'low-stock' : 'in-stock',
            };
            if (store === 'depot' && typeof prod.depotStock === 'number') {
                patch.depotStock = Math.max(0, prod.depotStock + deltaQty);
            } else if (store === 'butcher' && typeof prod.butcherStock === 'number') {
                patch.butcherStock = Math.max(0, prod.butcherStock + deltaQty);
            }

            await adminClient.patch(productId).set(patch).commit();
            await recordStockLedger({
                productId,
                productName: prod.name,
                store,
                reason,
                deltaQty,
                previousQty: prevQty,
                newQty,
                unitCost: prod.unitCost,
                actor: actor.name,
                note,
            });
            return NextResponse.json({ success: true, newQty, deltaQty });
        }

        // ── 2. Receive Lot (Supplier, USDA Est #, Lot #, Pack Date, Cost) ─────
        if (action === 'receive_lot') {
            const productId = String(body.productId || '');
            const supplier = String(body.supplier || '').trim().slice(0, 120);
            const establishmentNumber = String(body.establishmentNumber || '').trim().slice(0, 60);
            const lotNumber = String(body.lotNumber || '').trim().slice(0, 80);
            const packDate = String(body.packDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
            const qty = Math.max(0, Math.round(Number(body.qty) || 0));
            const lbs = round2(Math.max(0, Number(body.lbs) || 0));
            const unitCost = round2(Math.max(0, Number(body.unitCost) || 0));
            const store: 'butcher' | 'depot' = body.store === 'depot' ? 'depot' : 'butcher';

            if (!productId || !supplier || (qty <= 0 && lbs <= 0)) {
                return NextResponse.json({ error: 'Product, supplier, and qty or lbs are required' }, { status: 400 });
            }

            const prod = await adminClient.fetch<{
                _id: string;
                name: string;
                stockQuantity?: number;
                stockLbs?: number;
                butcherStock?: number;
                depotStock?: number;
            } | null>(
                `*[_id == $id && _type == "product"][0]{ _id, name, stockQuantity, stockLbs, butcherStock, depotStock }`,
                { id: productId }
            );
            if (!prod) return NextResponse.json({ error: 'Product not found' }, { status: 404 });

            const prevQty = prod.stockQuantity ?? 0;
            const newQty = prevQty + qty;
            const nextLbs = round2((prod.stockLbs ?? 0) + lbs);

            const patch: Record<string, unknown> = {
                stockQuantity: newQty,
                stockStatus: newQty === 0 ? 'out-of-stock' : 'in-stock',
                ...(lbs > 0 ? { stockLbs: nextLbs } : {}),
                ...(unitCost > 0 ? { unitCost } : {}),
                ...(store === 'depot'
                    ? { depotStock: (prod.depotStock ?? 0) + qty }
                    : { butcherStock: (prod.butcherStock ?? 0) + qty }),
            };
            await adminClient.patch(productId).set(patch).commit();

            const lotDoc = await adminClient.create({
                _type: 'receivedLot',
                productId,
                productName: prod.name,
                supplier,
                establishmentNumber,
                lotNumber,
                packDate,
                qty,
                lbs,
                unitCost,
                store,
                receivedBy: actor.name,
                createdAt: new Date().toISOString(),
            });

            await recordStockLedger({
                productId,
                productName: prod.name,
                store,
                reason: 'Received',
                deltaQty: qty,
                deltaLbs: lbs > 0 ? lbs : undefined,
                previousQty: prevQty,
                newQty,
                unitCost: unitCost > 0 ? unitCost : undefined,
                actor: actor.name,
                note: `From ${supplier}${establishmentNumber ? ` (Est. ${establishmentNumber})` : ''}${lotNumber ? ` · Lot ${lotNumber}` : ''}`,
            });

            return NextResponse.json({ success: true, lot: lotDoc, newQty });
        }

        // ── 3. Northfield ↔ Winnetka Store Transfers ──────────────────────────
        if (action === 'transfer_create') {
            const productId = String(body.productId || '');
            const fromStore: 'butcher' | 'depot' = body.fromStore === 'depot' ? 'depot' : 'butcher';
            const toStore: 'butcher' | 'depot' = fromStore === 'butcher' ? 'depot' : 'butcher';
            const qty = Math.max(1, Math.round(Number(body.qty) || 0));
            const note = String(body.note || '').slice(0, 200);

            const prod = await adminClient.fetch<{
                _id: string;
                name: string;
                stockQuantity?: number;
                butcherStock?: number;
                depotStock?: number;
                incomingDepotStock?: number;
            } | null>(
                `*[_id == $id && _type == "product"][0]{ _id, name, stockQuantity, butcherStock, depotStock, incomingDepotStock }`,
                { id: productId }
            );
            if (!prod) return NextResponse.json({ error: 'Product not found' }, { status: 404 });

            const originBefore =
                fromStore === 'butcher' ? (prod.butcherStock ?? prod.stockQuantity ?? 0) : (prod.depotStock ?? 0);
            const originAfter = Math.max(0, originBefore - qty);

            await adminClient
                .patch(productId)
                .set({
                    ...(fromStore === 'butcher' ? { butcherStock: originAfter } : { depotStock: originAfter }),
                    ...(toStore === 'depot' ? { incomingDepotStock: (prod.incomingDepotStock ?? 0) + qty } : {}),
                })
                .commit();

            const transfer = await adminClient.create({
                _type: 'stockTransfer',
                productId,
                productName: prod.name,
                fromStore,
                toStore,
                qty,
                status: 'in_transit',
                createdBy: actor.name,
                note,
                createdAt: new Date().toISOString(),
            });

            await recordStockLedger({
                productId,
                productName: prod.name,
                store: fromStore,
                reason: 'Transfer',
                deltaQty: -qty,
                previousQty: originBefore,
                newQty: originAfter,
                actor: actor.name,
                note: `Transfer → ${toStore === 'depot' ? 'The Depot' : 'Butcher Shop'}${note ? ` (${note})` : ''}`,
            });

            return NextResponse.json({ success: true, transfer });
        }

        if (action === 'transfer_receive') {
            const transferId = String(body.transferId || '');
            const transfer = await adminClient.fetch<{
                _id: string;
                productId: string;
                productName: string;
                toStore: 'butcher' | 'depot';
                qty: number;
                status: string;
            } | null>(`*[_id == $id && _type == "stockTransfer"][0]`, { id: transferId });
            if (!transfer || transfer.status === 'completed') {
                return NextResponse.json({ error: 'Open transfer not found' }, { status: 404 });
            }

            const prod = await adminClient.fetch<{
                _id: string;
                butcherStock?: number;
                depotStock?: number;
                incomingDepotStock?: number;
            } | null>(
                `*[_id == $id && _type == "product"][0]{ _id, butcherStock, depotStock, incomingDepotStock }`,
                { id: transfer.productId }
            );
            if (prod) {
                const destBefore = transfer.toStore === 'depot' ? (prod.depotStock ?? 0) : (prod.butcherStock ?? 0);
                const destAfter = destBefore + transfer.qty;
                await adminClient
                    .patch(prod._id)
                    .set({
                        ...(transfer.toStore === 'depot'
                            ? {
                                  depotStock: destAfter,
                                  incomingDepotStock: Math.max(0, (prod.incomingDepotStock ?? 0) - transfer.qty),
                              }
                            : { butcherStock: destAfter }),
                    })
                    .commit();
                await recordStockLedger({
                    productId: prod._id,
                    productName: transfer.productName,
                    store: transfer.toStore,
                    reason: 'Transfer',
                    deltaQty: transfer.qty,
                    previousQty: destBefore,
                    newQty: destAfter,
                    actor: actor.name,
                    note: 'Transfer received at destination',
                });
            }

            await adminClient
                .patch(transferId)
                .set({ status: 'completed', receivedBy: actor.name, receivedAt: new Date().toISOString() })
                .commit();

            return NextResponse.json({ success: true });
        }

        // ── 4. Waste / Shrink Log ─────────────────────────────────────────────
        if (action === 'waste_log') {
            const productId = String(body.productId || '');
            const wasteReason = String(body.wasteReason || 'spoilage') as WasteReasonCode;
            const qty = Math.max(0, Math.round(Number(body.qty) || 0));
            const lbs = round2(Math.max(0, Number(body.lbs) || 0));
            const store: 'butcher' | 'depot' = body.store === 'depot' ? 'depot' : 'butcher';
            const note = String(body.note || '').slice(0, 200);

            if (!productId || (qty <= 0 && lbs <= 0)) {
                return NextResponse.json({ error: 'Product and waste qty or lbs required' }, { status: 400 });
            }

            const prod = await adminClient.fetch<{
                _id: string;
                name: string;
                stockQuantity?: number;
                stockLbs?: number;
                unitCost?: number;
                price?: string;
            } | null>(
                `*[_id == $id && _type == "product"][0]{ _id, name, stockQuantity, stockLbs, unitCost, price }`,
                { id: productId }
            );
            if (!prod) return NextResponse.json({ error: 'Product not found' }, { status: 404 });

            const prevQty = prod.stockQuantity ?? 0;
            const newQty = Math.max(0, prevQty - qty);
            const costUnit = prod.unitCost && prod.unitCost > 0 ? prod.unitCost : parseNumericPrice(prod.price) * 0.55;
            const lossDollars = round2((lbs > 0 ? lbs : qty) * costUnit);

            await adminClient
                .patch(productId)
                .set({
                    stockQuantity: newQty,
                    ...(lbs > 0 && typeof prod.stockLbs === 'number'
                        ? { stockLbs: round2(Math.max(0, prod.stockLbs - lbs)) }
                        : {}),
                })
                .commit();

            await recordStockLedger({
                productId,
                productName: prod.name,
                store,
                reason: 'Waste',
                deltaQty: -qty,
                deltaLbs: lbs > 0 ? -lbs : undefined,
                previousQty: prevQty,
                newQty,
                unitCost: costUnit,
                actor: actor.name,
                note: `[${wasteReason}] Est. loss $${lossDollars.toFixed(2)}${note ? ` — ${note}` : ''}`,
            });

            return NextResponse.json({ success: true, newQty, lossDollars });
        }

        // ── 5. Mobile Cycle Count Sheet Commit & Variance ─────────────────────
        if (action === 'count_sheet_commit') {
            const entries = Array.isArray(body.entries)
                ? (body.entries as { productId: string; countedQty: number }[])
                : [];
            const store: 'butcher' | 'depot' = body.store === 'depot' ? 'depot' : 'butcher';
            if (entries.length === 0) {
                return NextResponse.json({ error: 'No counted items provided' }, { status: 400 });
            }

            const variances: {
                productId: string;
                name: string;
                expectedQty: number;
                countedQty: number;
                diffQty: number;
                diffLbs: number;
                diffCostDollars: number;
            }[] = [];

            for (const entry of entries) {
                const countedQty = Math.max(0, Math.round(Number(entry.countedQty)));
                if (!entry.productId || !Number.isFinite(countedQty)) continue;

                const prod = await adminClient.fetch<{
                    _id: string;
                    name: string;
                    stockQuantity?: number;
                    avgWeightLb?: number;
                    unitCost?: number;
                    price?: string;
                } | null>(
                    `*[_id == $id && _type == "product"][0]{ _id, name, stockQuantity, avgWeightLb, unitCost, price }`,
                    { id: entry.productId }
                );
                if (!prod) continue;

                const expectedQty = prod.stockQuantity ?? 0;
                const v = computeCountVariance({
                    expectedQty,
                    countedQty,
                    avgWeightLb: prod.avgWeightLb,
                    unitCost: prod.unitCost || parseNumericPrice(prod.price) * 0.55,
                    sellPrice: parseNumericPrice(prod.price),
                });

                variances.push({
                    productId: prod._id,
                    name: prod.name,
                    expectedQty,
                    countedQty,
                    diffQty: v.diffQty,
                    diffLbs: v.diffLbs,
                    diffCostDollars: v.diffCostDollars,
                });

                if (v.diffQty !== 0) {
                    await adminClient
                        .patch(prod._id)
                        .set({
                            stockQuantity: countedQty,
                            stockStatus: countedQty === 0 ? 'out-of-stock' : countedQty <= 3 ? 'low-stock' : 'in-stock',
                        })
                        .commit();

                    await recordStockLedger({
                        productId: prod._id,
                        productName: prod.name,
                        store,
                        reason: 'Count',
                        deltaQty: v.diffQty,
                        deltaLbs: v.diffLbs,
                        previousQty: expectedQty,
                        newQty: countedQty,
                        unitCost: prod.unitCost,
                        actor: actor.name,
                        note: `Cycle count variance: ${v.diffQty > 0 ? '+' : ''}${v.diffQty} (${v.diffCostDollars >= 0 ? '+' : ''}$${v.diffCostDollars.toFixed(2)})`,
                    });
                }
            }

            return NextResponse.json({ success: true, variances });
        }

        // ── 6. FSIS 9 CFR 320.1(b)(4) Raw Beef Grinding Log ───────────────────
        if (action === 'grind_batch') {
            const sourceMaterials = String(body.sourceMaterials || '').trim().slice(0, 300);
            const supplierEstNumbers = String(body.supplierEstNumbers || '').trim().slice(0, 200);
            const supplierLotNumbers = String(body.supplierLotNumbers || '').trim().slice(0, 200);
            const supplierPackDates = String(body.supplierPackDates || '').trim().slice(0, 120);
            const carryoverLot = String(body.carryoverLot || '').trim().slice(0, 120);
            const grindStartTime = String(body.grindStartTime || new Date().toISOString());
            const equipmentCleanTime = String(body.equipmentCleanTime || '').trim();
            const notes = String(body.notes || '').trim().slice(0, 300);

            if (!sourceMaterials || !supplierEstNumbers || !supplierLotNumbers) {
                return NextResponse.json(
                    {
                        error: 'FSIS 9 CFR 320.1(b)(4) requires source materials, supplying establishment #(s), and supplier lot #(s).',
                    },
                    { status: 400 }
                );
            }

            const batchCode = `GRD-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;
            const doc = await adminClient.create({
                _type: 'grindLog',
                batchCode,
                sourceMaterials,
                supplierEstNumbers,
                supplierLotNumbers,
                supplierPackDates,
                carryoverLot: carryoverLot || 'None',
                grindStartTime,
                equipmentCleanTime: equipmentCleanTime || 'Pending end-of-lot sanitation',
                operator: actor.name,
                notes,
                createdAt: new Date().toISOString(),
            });

            return NextResponse.json({ success: true, grindLog: doc });
        }

        // ── 7. Illinois 7-Day RTE Date Marking (77 Ill. Adm. Code 750.151) ────
        if (action === 'rte_date_mark') {
            const productId = String(body.productId || '');
            const madeOnDate = String(body.madeOnDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
            if (!productId || !/^\d{4}-\d{2}-\d{2}$/.test(madeOnDate)) {
                return NextResponse.json({ error: 'Valid productId and YYYY-MM-DD madeOnDate required' }, { status: 400 });
            }

            await adminClient
                .patch(productId)
                .set({ madeOnDate, isRteTcs: true })
                .commit();

            return NextResponse.json({ success: true, madeOnDate });
        }

        // ── 8. Duplicate Product Cut ──────────────────────────────────────────
        if (action === 'duplicate_product') {
            const productId = String(body.productId || '').trim();
            if (!productId) {
                return NextResponse.json({ error: 'productId is required' }, { status: 400 });
            }
            const source = await adminClient.fetch<Record<string, unknown> | null>(
                `*[_id == $id && _type == "product"][0]`,
                { id: productId }
            );
            if (!source) {
                return NextResponse.json({ error: 'Product not found' }, { status: 404 });
            }
            const { _id, _rev, _createdAt, _updatedAt, ...rest } = source;
            void _id;
            void _rev;
            void _createdAt;
            void _updatedAt;
            const baseName = String(source.name || 'Item').replace(/\s+\(Copy(?:\s+\d+)?\)$/i, '');
            const newName = `${baseName} (Copy)`;
            const created = await adminClient.create({
                ...rest,
                _type: 'product',
                name: newName,
            });
            revalidatePath('/online-orders');
            return NextResponse.json({ success: true, product: created, name: newName });
        }

        // ── 9. Bulk CSV Price & Stock Import ──────────────────────────────────
        if (action === 'csv_bulk_import') {
            const rows = Array.isArray(body.rows)
                ? (body.rows as {
                      id?: string;
                      name?: string;
                      price?: string;
                      salePrice?: string;
                      stockQuantity?: number;
                      unitCost?: number;
                      lowStockThreshold?: number;
                      dailyResetQty?: number;
                      maxPerOrder?: number;
                      description?: string;
                  }[])
                : [];
            if (rows.length === 0) {
                return NextResponse.json({ error: 'CSV contained no valid rows' }, { status: 400 });
            }

            const existing = await adminClient.fetch<{ _id: string; name: string }[]>(
                `*[_type == "product"]{ _id, name }`
            );
            const byId = new Map<string, string>();
            const byName = new Map<string, string>();
            for (const p of existing || []) {
                byId.set(p._id, p._id);
                if (p.name) byName.set(p.name.trim().toLowerCase(), p._id);
            }

            const tx = adminClient.transaction();
            let updated = 0;
            let skipped = 0;

            for (const row of rows.slice(0, 600)) {
                const targetId =
                    (row.id && byId.get(row.id.trim())) ||
                    (row.name && byName.get(row.name.trim().toLowerCase()));
                if (!targetId) {
                    skipped++;
                    continue;
                }
                const patch: Record<string, unknown> = {};
                if (typeof row.price === 'string' && row.price.trim()) {
                    patch.price = row.price.trim();
                }
                if (row.salePrice !== undefined) {
                    patch.salePrice = row.salePrice.trim() || null;
                }
                if (typeof row.stockQuantity === 'number' && Number.isFinite(row.stockQuantity)) {
                    const qty = Math.max(0, Math.min(999, Math.round(row.stockQuantity)));
                    patch.stockQuantity = qty;
                    patch.stockStatus = qty === 0 ? 'out-of-stock' : qty <= 3 ? 'low-stock' : 'in-stock';
                }
                if (typeof row.unitCost === 'number' && Number.isFinite(row.unitCost) && row.unitCost >= 0) {
                    patch.unitCost = round2(row.unitCost);
                }
                if (
                    typeof row.lowStockThreshold === 'number' &&
                    Number.isFinite(row.lowStockThreshold) &&
                    row.lowStockThreshold > 0
                ) {
                    patch.lowStockThreshold = Math.round(row.lowStockThreshold);
                }
                if (
                    typeof row.dailyResetQty === 'number' &&
                    Number.isFinite(row.dailyResetQty) &&
                    row.dailyResetQty >= 0
                ) {
                    patch.dailyResetQty = row.dailyResetQty > 0 ? Math.round(row.dailyResetQty) : null;
                }
                if (
                    typeof row.maxPerOrder === 'number' &&
                    Number.isFinite(row.maxPerOrder) &&
                    row.maxPerOrder >= 0
                ) {
                    patch.maxPerOrder = row.maxPerOrder > 0 ? Math.round(row.maxPerOrder) : null;
                }
                if (typeof row.description === 'string') {
                    patch.description = row.description.trim();
                }
                if (Object.keys(patch).length > 0) {
                    tx.patch(targetId, p => p.set(patch));
                    updated++;
                } else {
                    skipped++;
                }
            }

            if (updated > 0) {
                await tx.commit();
                revalidatePath('/online-orders');
            }
            return NextResponse.json({ success: true, updated, skipped });
        }

        // ── 9. Cooler & Case Temperature Log (PIN-signed + Auto Range Check) ──
        if (action === 'cooler_temp_log') {
            const unitName = String(body.unitName || '').trim().slice(0, 80);
            const unitType =
                body.unitType === 'freezer' || body.unitType === 'hot_case' || body.unitType === 'dry_age'
                    ? body.unitType
                    : 'cooler';
            const store: 'butcher' | 'depot' = body.store === 'depot' ? 'depot' : 'butcher';
            const tempF = Number(body.tempF);
            const notes = String(body.notes || '').trim().slice(0, 240);

            if (!unitName || !Number.isFinite(tempF) || tempF < -40 || tempF > 250) {
                return NextResponse.json(
                    { error: 'Unit name and valid temperature (°F) are required.' },
                    { status: 400 }
                );
            }

            const inRange =
                unitType === 'freezer'
                    ? tempF <= 0
                    : unitType === 'hot_case'
                      ? tempF >= 135
                      : unitType === 'dry_age'
                        ? tempF >= 33 && tempF <= 39
                        : tempF <= 41;

            const doc = await adminClient.create({
                _type: 'coolerTempLog',
                unitName,
                unitType,
                store,
                tempF: round2(tempF),
                inRange,
                operator: `${actor.name} (${actor.role})`,
                notes,
                createdAt: new Date().toISOString(),
            });

            return NextResponse.json({ success: true, tempLog: doc, inRange });
        }

        return NextResponse.json({ error: `Unknown inventory operation: ${action}` }, { status: 400 });
    } catch (err) {
        console.error('[Inventory Operations] Error:', err);
        return NextResponse.json({ error: 'Inventory operation failed' }, { status: 500 });
    }
}

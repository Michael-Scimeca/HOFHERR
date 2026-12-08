import { adminClient } from '@/sanity/adminClient';
import { estimateStandardLb, isWeightedPrice, round2 } from '@/app/online-orders/storefrontData';
import { recordStockLedger } from '@/lib/stockInventory';

/**
 * Atomically decrement online stock allocation in Sanity after a confirmed order.
 *
 * Uses Sanity revision-checked optimistic concurrency (`ifRevisionId`) with automatic retry
 * to prevent overselling when two customers check out simultaneously.
 * Updates whole-unit quantity, dual-unit pounds (`stockLbs`), per-location allocation
 * (`butcherStock` / `depotStock`), `autoHideWhenOut`, and writes a `Sale` ledger entry.
 */
export async function decrementStock(
    items: Array<{ name: string; qty: number; price?: string }>,
    opts?: { storeId?: string; orderNumber?: string }
): Promise<{ updated: number; errors: string[] }> {
    let updated = 0;
    const errors: string[] = [];
    const store: 'butcher' | 'depot' = opts?.storeId === 'depot' ? 'depot' : 'butcher';

    try {
        const settings = await adminClient.fetch<{ lowStockThreshold?: number } | null>(
            `*[_type == "siteSettings"][0] { lowStockThreshold }`
        );
        const globalThreshold = settings?.lowStockThreshold ?? 3;

        for (const item of items) {
            if (!item.name) continue;
            const orderedQty = Math.max(1, Math.round(item.qty || 1));

            let committed = false;
            for (let attempt = 0; attempt < 3 && !committed; attempt++) {
                try {
                    const product = await adminClient.fetch<{
                        _id: string;
                        _rev: string;
                        price?: string;
                        stockQuantity?: number;
                        stockLbs?: number;
                        avgWeightLb?: number;
                        butcherStock?: number;
                        depotStock?: number;
                        stockStatus?: string;
                        lowStockThreshold?: number;
                        autoHideWhenOut?: boolean;
                    } | null>(
                        `*[_type == "product" && name == $name][0] {
                            _id, _rev, price, stockQuantity, stockLbs, avgWeightLb,
                            butcherStock, depotStock, stockStatus, lowStockThreshold, autoHideWhenOut
                        }`,
                        { name: item.name }
                    );

                    if (!product) {
                        console.warn(`[Stock] Product not found: "${item.name}" — skipping decrement`);
                        errors.push(`Not found: ${item.name}`);
                        break;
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

                    const priceStr = String(item.price || product.price || '');
                    const weighted = isWeightedPrice(priceStr);
                    const estLbPerUnit = product.avgWeightLb || (weighted ? estimateStandardLb(item.name) : 1);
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

                    await adminClient
                        .patch(product._id)
                        .ifRevisionId(product._rev)
                        .set(patchFields)
                        .commit();

                    committed = true;
                    updated++;

                    await recordStockLedger({
                        productId: product._id,
                        productName: item.name,
                        store,
                        reason: 'Sale',
                        deltaQty: -orderedQty,
                        deltaLbs: weighted ? -deductedLbs : undefined,
                        previousQty: currentQty,
                        newQty,
                        actor: 'Online Checkout',
                        note: opts?.orderNumber ? `Order #${opts.orderNumber}` : 'Online order',
                    });
                } catch (itemErr) {
                    const statusCode =
                        typeof itemErr === 'object' && itemErr !== null
                            ? (itemErr as { statusCode?: number }).statusCode
                            : undefined;
                    if (statusCode === 409 && attempt < 2) {
                        // Revision conflict — retry atomically with latest revision
                        continue;
                    }
                    console.error(`[Stock] Failed to decrement "${item.name}":`, itemErr);
                    errors.push(`Failed: ${item.name}`);
                    break;
                }
            }
        }
    } catch (err) {
        console.error('[Stock] Fatal error in decrementStock:', err);
        errors.push('Fatal: settings fetch failed');
    }

    return { updated, errors };
}

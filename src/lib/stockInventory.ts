import { adminClient } from '@/sanity/adminClient';
import { sendEmail } from '@/lib/email';
import { sendOrderSms } from '@/lib/sms';
import { estimateStandardLb, isWeightedPrice, round2 } from '@/app/online-orders/storefrontData';

export type StockReasonCode =
    | 'Received'
    | 'Count'
    | 'Waste'
    | 'Transfer'
    | 'Sale'
    | 'Correction'
    | 'Made Today'
    | 'Weight True-Up';

export type WasteReasonCode = 'trim' | 'spoilage' | 'expired' | 'dropped' | 'staff_meal';

export interface StockAvailability {
    onHand: number;
    committed: number;
    available: number;
    onHandLbs: number;
    committedLbs: number;
    availableLbs: number;
}

export interface RteDateMarkStatus {
    madeOnDate: string;
    discardByDate: string;
    dayNumber: number;
    daysRemaining: number;
    severity: 'ok' | 'warning' | 'expired';
}

export interface MarginSummary {
    sellPrice: number;
    unitCost: number;
    marginDollars: number;
    marginPercent: number;
    valueOnHand: number;
}

/** Parse numeric dollar value from a price string like "$24.99/lb" or "$12.00". */
export function parseNumericPrice(price?: string | number | null): number {
    if (typeof price === 'number') return Number.isFinite(price) ? price : 0;
    const m = String(price ?? '').match(/(\d+(?:\.\d+)?)/);
    return m ? Number.parseFloat(m[1]) : 0;
}

/**
 * Compute On Hand / Committed / Available (Shopify-style states) for both pieces and lb.
 * Committed comes from open (non-completed, non-cancelled, non-no_show) orders.
 */
export function computeStockAvailability(params: {
    onHand: number;
    committed: number;
    onHandLbs?: number;
    committedLbs?: number;
    avgWeightLb?: number;
}): StockAvailability {
    const onHand = Math.max(0, Math.round(params.onHand || 0));
    const committed = Math.max(0, Math.round(params.committed || 0));
    const available = Math.max(0, onHand - committed);
    const avg = params.avgWeightLb && params.avgWeightLb > 0 ? params.avgWeightLb : 1;
    const onHandLbs = round2(
        typeof params.onHandLbs === 'number' && Number.isFinite(params.onHandLbs)
            ? Math.max(0, params.onHandLbs)
            : onHand * avg
    );
    const committedLbs = round2(
        typeof params.committedLbs === 'number' && Number.isFinite(params.committedLbs)
            ? Math.max(0, params.committedLbs)
            : committed * avg
    );
    const availableLbs = round2(Math.max(0, onHandLbs - committedLbs));
    return { onHand, committed, available, onHandLbs, committedLbs, availableLbs };
}

/**
 * Illinois 77 Ill. Adm. Code 750.151 — Refrigerated ready-to-eat TCS food date marking.
 * Day of preparation is Day 1; maximum hold at <=41°F is 7 calendar days (discard on Day 7 = +6 days).
 */
export function computeIllinoisRteDateMark(
    madeOnDate: string | null | undefined,
    todayIso?: string
): RteDateMarkStatus | null {
    if (!madeOnDate || !/^\d{4}-\d{2}-\d{2}$/.test(madeOnDate)) return null;
    const [y, m, d] = madeOnDate.split('-').map(Number);
    const madeUtc = Date.UTC(y, m - 1, d);
    const discardUtc = madeUtc + 6 * 86_400_000;
    const discardByDate = new Date(discardUtc).toISOString().slice(0, 10);

    const todayStr = todayIso || new Date().toISOString().slice(0, 10);
    const [ty, tm, td] = todayStr.split('-').map(Number);
    const todayUtc = Date.UTC(ty, tm - 1, td);

    const elapsedDays = Math.floor((todayUtc - madeUtc) / 86_400_000);
    const dayNumber = elapsedDays + 1;
    const daysRemaining = 7 - dayNumber; // 0 = Day 7 (last day), <0 = expired

    const severity: 'ok' | 'warning' | 'expired' =
        daysRemaining < 0 ? 'expired' : daysRemaining <= 1 ? 'warning' : 'ok';

    return { madeOnDate, discardByDate, dayNumber, daysRemaining, severity };
}

/** Calculate item unit margin % and total cost valuation on hand. */
export function computeItemMargin(params: {
    price?: string | number | null;
    unitCost?: number | null;
    stockQuantity?: number;
    stockLbs?: number;
    stockUnit?: 'each' | 'lb';
}): MarginSummary {
    const sellPrice = parseNumericPrice(params.price);
    const unitCost = typeof params.unitCost === 'number' && Number.isFinite(params.unitCost) && params.unitCost > 0
        ? round2(params.unitCost)
        : 0;
    const marginDollars = unitCost > 0 && sellPrice > 0 ? round2(sellPrice - unitCost) : 0;
    const marginPercent = sellPrice > 0 && unitCost > 0 ? round2(((sellPrice - unitCost) / sellPrice) * 100) : 0;
    const qtyForValue =
        params.stockUnit === 'lb' && typeof params.stockLbs === 'number'
            ? Math.max(0, params.stockLbs)
            : Math.max(0, params.stockQuantity ?? 0);
    const valueOnHand = round2(qtyForValue * unitCost);
    return { sellPrice, unitCost, marginDollars, marginPercent, valueOnHand };
}

/** Calculate cycle count variance in units, pounds, and dollars. */
export function computeCountVariance(params: {
    expectedQty: number;
    countedQty: number;
    avgWeightLb?: number;
    unitCost?: number;
    sellPrice?: number;
}): {
    diffQty: number;
    diffLbs: number;
    diffCostDollars: number;
    diffRetailDollars: number;
} {
    const diffQty = round2(params.countedQty - params.expectedQty);
    const avg = params.avgWeightLb && params.avgWeightLb > 0 ? params.avgWeightLb : 1;
    const diffLbs = round2(diffQty * avg);
    const diffCostDollars = round2(diffQty * (params.unitCost || 0));
    const diffRetailDollars = round2(diffQty * (params.sellPrice || 0));
    return { diffQty, diffLbs, diffCostDollars, diffRetailDollars };
}

/** Write an immutable stock-movement ledger record in Sanity. */
export async function recordStockLedger(entry: {
    productId: string;
    productName: string;
    store: 'butcher' | 'depot';
    reason: StockReasonCode;
    deltaQty: number;
    deltaLbs?: number;
    previousQty: number;
    newQty: number;
    unitCost?: number;
    actor: string;
    note?: string;
}): Promise<void> {
    try {
        await adminClient.create({
            _type: 'stockLedger',
            productId: entry.productId,
            productName: entry.productName,
            store: entry.store,
            reason: entry.reason,
            deltaQty: entry.deltaQty,
            ...(typeof entry.deltaLbs === 'number' ? { deltaLbs: round2(entry.deltaLbs) } : {}),
            previousQty: entry.previousQty,
            newQty: entry.newQty,
            ...(typeof entry.unitCost === 'number' && entry.unitCost > 0 ? { unitCost: round2(entry.unitCost) } : {}),
            actor: entry.actor,
            note: entry.note || '',
            createdAt: new Date().toISOString(),
        });
    } catch (err) {
        console.error('[StockLedger] Failed to write ledger entry:', err);
    }
}

/**
 * Automatically notify customers waiting on a Restock Request when a product transitions 0 → >0.
 * Uses existing Resend (email) and Bird (SMS) pipelines and marks each request `notified`.
 */
export async function triggerBackInStockAlerts(productName: string): Promise<{ notified: number }> {
    if (!productName.trim()) return { notified: 0 };
    try {
        const pending = await adminClient.fetch<
            { _id: string; email?: string; phone?: string; item?: string; store?: string }[]
        >(
            `*[_type == "restockRequest" && status == "pending" && lower(item) == $name][0...50]{
                _id, email, phone, item, store
            }`,
            { name: productName.trim().toLowerCase() }
        );
        if (!pending || pending.length === 0) return { notified: 0 };

        const now = new Date().toISOString();
        let notified = 0;

        await Promise.all(
            pending.map(async req => {
                const tasks: Promise<unknown>[] = [];
                if (req.email) {
                    tasks.push(
                        sendEmail({
                            to: req.email,
                            subject: `Back in Stock: ${productName} — Hofherr Meat Co.`,
                            html: `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:540px;margin:0 auto;padding:24px;background:#111;color:#f5f0e8;border-radius:10px;border:1px solid #2b2620;">
                                <p style="font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#d4bc8b;margin:0 0 8px;">Hofherr Meat Co. · Back in Stock</p>
                                <h2 style="margin:0 0 12px;font-size:22px;color:#fff;">${productName} is Back!</h2>
                                <p style="margin:0 0 18px;line-height:1.55;color:#d6d0c7;">Good news — <strong>${productName}</strong> is freshly restocked and available for online pickup ordering now.</p>
                                <a href="https://hofherrmeatco.com/online-orders" style="display:inline-block;padding:12px 22px;background:#cc0e1d;color:#fff;text-decoration:none;border-radius:6px;font-weight:800;text-transform:uppercase;">Order Now →</a>
                                <p style="margin:18px 0 0;padding-top:12px;border-top:1px solid #2b2620;font-size:11px;color:#8e867c;">Hofherr Meat Co. · 300 Happ Road, Northfield, IL 60093 · (847) 441-MEAT</p>
                            </div>`,
                            text: `Good news from Hofherr Meat Co.! ${productName} is back in stock for online pickup ordering: https://hofherrmeatco.com/online-orders`,
                        }).catch(() => {})
                    );
                }
                if (req.phone) {
                    tasks.push(
                        sendOrderSms(
                            req.phone,
                            `Hofherr Meat Co.: ${productName} is BACK IN STOCK! Grab yours before it sells out: https://hofherrmeatco.com/online-orders — Reply STOP to opt out.`
                        ).catch(() => {})
                    );
                }
                await Promise.all(tasks);
                await adminClient
                    .patch(req._id)
                    .set({ status: 'notified', notifiedAt: now })
                    .commit()
                    .catch(() => {});
                notified++;
            })
        );
        return { notified };
    } catch (err) {
        console.error('[BackInStock] Auto-notify error:', err);
        return { notified: 0 };
    }
}

/**
 * Catch-weight true-up: when staff weigh an order at pickup, adjust each weighted product's
 * `stockLbs` by `(estimatedLb - actualLb)` and log a `Weight True-Up` ledger entry.
 */
export async function trueUpWeighedStock(params: {
    items: { name?: string; qty?: number; quantity?: number; price?: string | number }[];
    weights: Record<string, string>;
    storeId?: string;
    actor: string;
    orderNumber: string;
}): Promise<void> {
    const store: 'butcher' | 'depot' = params.storeId === 'depot' ? 'depot' : 'butcher';
    for (let idx = 0; idx < params.items.length; idx++) {
        const it = params.items[idx];
        const name = it.name || '';
        if (!name || !isWeightedPrice(String(it.price ?? ''))) continue;

        const key = `${idx}-${name}`;
        const rawWeight = params.weights[key] || params.weights[`line-${idx}`];
        const actualLb = Number.parseFloat(String(rawWeight ?? ''));
        if (!Number.isFinite(actualLb) || actualLb <= 0) continue;

        const qty = it.qty ?? it.quantity ?? 1;
        const estimatedLb = round2(qty * estimateStandardLb(name));
        const driftLb = round2(estimatedLb - actualLb); // positive = order weighed less than est → return lbs
        if (Math.abs(driftLb) < 0.01) continue;

        try {
            const prod = await adminClient.fetch<{
                _id: string;
                stockQuantity?: number;
                stockLbs?: number;
                avgWeightLb?: number;
            } | null>(
                `*[_type == "product" && name == $name][0]{ _id, stockQuantity, stockLbs, avgWeightLb }`,
                { name }
            );
            if (!prod) continue;
            const currentLbs =
                typeof prod.stockLbs === 'number'
                    ? prod.stockLbs
                    : round2((prod.stockQuantity ?? 0) * (prod.avgWeightLb || estimateStandardLb(name)));
            const nextLbs = round2(Math.max(0, currentLbs + driftLb));
            await adminClient.patch(prod._id).set({ stockLbs: nextLbs }).commit();
            await recordStockLedger({
                productId: prod._id,
                productName: name,
                store,
                reason: 'Weight True-Up',
                deltaQty: 0,
                deltaLbs: driftLb,
                previousQty: prod.stockQuantity ?? 0,
                newQty: prod.stockQuantity ?? 0,
                actor: params.actor,
                note: `Order #${params.orderNumber}: est ${estimatedLb.toFixed(2)} lb vs actual ${actualLb.toFixed(2)} lb`,
            });
        } catch (err) {
            console.warn(`[WeightTrueUp] Skipped ${name}:`, err);
        }
    }
}

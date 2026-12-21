/**
 * Server-side pickup capacity check for checkout.
 *
 * Two limits, both set by the shop:
 *   1. Orders per pickup slot (siteSettings.maxOrdersPerSlot, the same number the checkout page uses to
 *      grey out full slots). Checked again here so two people can't both take the last place in a slot.
 *   2. Units per item per pickup day (product.dailyCap in the CMS, or `dailyCap` on a built-in holiday item).
 *      This is how holiday caps tie to cutting capacity: e.g. "no more than 30 standing rib roasts on Dec 24".
 *
 * Only placed orders count (pay-at-store orders, and card orders once the deposit is paid).
 */
import { HOLIDAY_CHRISTMAS_ITEMS } from '@/app/online-orders/storefrontData';
import { priceKey } from '@/lib/serverPrices';

export interface CapacityOrder {
    pickup?: string;
    storeId?: string;
    items?: { name?: string; qty?: number; quantity?: number }[];
}

export interface CapacityLimits {
    maxOrdersPerSlot: number;
    /** priceKey(name) → most units of that item per pickup day */
    dailyCaps: Map<string, number>;
}

export interface CapacityRequest {
    storeId: string;
    /** "Tue, Dec 22 at 2:00 PM", as the checkout page builds it */
    pickup: string;
    items: { name: string; qty: number }[];
}

export type CapacityResult =
    | { ok: true }
    | { ok: false; reason: 'slot_full'; message: string }
    | { ok: false; reason: 'item_cap'; message: string; item: string; remaining: number };

/** "Tue, Dec 22 at 2:00 PM" → "Tue, Dec 22". */
export function pickupDayOf(pickup: string): string {
    const text = String(pickup ?? '').trim();
    const at = text.lastIndexOf(' at ');
    return at > 0 ? text.slice(0, at).trim() : text;
}

/** Pure check, so it can be unit tested without the database. */
export function evaluateCapacity(req: CapacityRequest, orders: CapacityOrder[], limits: CapacityLimits): CapacityResult {
    const pickup = req.pickup.trim();
    if (!pickup) return { ok: true };
    const day = pickupDayOf(pickup);
    const sameStore = orders.filter((o) => (o.storeId || 'butcher') === req.storeId);

    if (limits.maxOrdersPerSlot > 0) {
        const inSlot = sameStore.filter((o) => (o.pickup ?? '').trim() === pickup).length;
        if (inSlot >= limits.maxOrdersPerSlot) {
            return {
                ok: false,
                reason: 'slot_full',
                message: `The ${pickup} pickup time just filled up. Please choose another time.`,
            };
        }
    }

    if (limits.dailyCaps.size > 0) {
        const sameDay = sameStore.filter((o) => pickupDayOf(o.pickup ?? '') === day);
        for (const item of req.items) {
            const cap = limits.dailyCaps.get(priceKey(item.name));
            if (!cap || cap <= 0) continue;
            const taken = sameDay.reduce(
                (sum, o) =>
                    sum +
                    (o.items ?? [])
                        .filter((it) => priceKey(it.name ?? '') === priceKey(item.name))
                        .reduce((s, it) => s + (it.qty ?? it.quantity ?? 1), 0),
                0
            );
            const remaining = Math.max(0, cap - taken);
            if (item.qty > remaining) {
                return {
                    ok: false,
                    reason: 'item_cap',
                    item: item.name,
                    remaining,
                    message:
                        remaining === 0
                            ? `${item.name} is sold out for ${day}. Please pick another day or call (847) 441-MEAT.`
                            : `Only ${remaining} more ${item.name} can be cut for ${day}. Please lower the quantity or pick another day.`,
                };
            }
        }
    }
    return { ok: true };
}

/** Built-in holiday items that carry a daily cap. */
function builtInDailyCaps(): Map<string, number> {
    const caps = new Map<string, number>();
    for (const item of HOLIDAY_CHRISTMAS_ITEMS) {
        if (typeof item.dailyCap === 'number' && item.dailyCap > 0) caps.set(priceKey(item.name), item.dailyCap);
    }
    return caps;
}

type Fetcher = <T>(query: string, params?: Record<string, unknown>) => Promise<T>;

/** Loads limits and that day's orders, then runs evaluateCapacity. Fails open if the database is unreachable. */
export async function checkPickupCapacity(fetcher: Fetcher, req: CapacityRequest): Promise<CapacityResult> {
    if (!req.pickup.trim()) return { ok: true };
    try {
        const names = req.items.map((i) => priceKey(i.name));
        const [settings, products, orders] = await Promise.all([
            fetcher<{ maxOrdersPerSlot?: number } | null>(`*[_type == "siteSettings"][0]{ maxOrdersPerSlot }`),
            fetcher<{ name?: string; dailyCap?: number }[]>(
                `*[_type == "product" && lower(name) in $names && defined(dailyCap)]{ name, dailyCap }`,
                { names }
            ),
            fetcher<{ metadata?: { pickup_time?: string; store_id?: string }; items?: { name?: string; qty?: number; quantity?: number }[] }[]>(
                `*[_type == "order" && status != "cancelled" && metadata.pickup_time match $dayPrefix]{
                    metadata { pickup_time, store_id },
                    items[]{ name, qty, quantity }
                }`,
                { dayPrefix: `${pickupDayOf(req.pickup)}*` }
            ),
        ]);
        const dailyCaps = builtInDailyCaps();
        for (const p of products ?? []) {
            if (p.name && typeof p.dailyCap === 'number' && p.dailyCap > 0) dailyCaps.set(priceKey(p.name), p.dailyCap);
        }
        const maxOrdersPerSlot =
            typeof settings?.maxOrdersPerSlot === 'number' && settings.maxOrdersPerSlot >= 2 ? settings.maxOrdersPerSlot : 8;
        return evaluateCapacity(
            req,
            (orders ?? []).map((o) => ({ pickup: o.metadata?.pickup_time, storeId: o.metadata?.store_id, items: o.items })),
            { maxOrdersPerSlot, dailyCaps }
        );
    } catch (err) {
        console.error('[pickupCapacity] Capacity check failed, allowing the order:', err);
        return { ok: true };
    }
}

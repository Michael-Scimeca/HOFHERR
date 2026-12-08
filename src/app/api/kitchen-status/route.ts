import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { adminClient } from '@/sanity/adminClient';
import { getActiveStaffActor, logAdminAudit } from '@/lib/adminAudit';

export type KitchenLoadMode = 'normal' | 'busy' | 'paused';

export interface BlackoutDateRule {
    /** YYYY-MM-DD */
    date: string;
    label: string;
    repeatYearly: boolean;
}

export const DEFAULT_BLACKOUT_DATES: BlackoutDateRule[] = [
    { date: '2026-01-01', label: "New Year's Day", repeatYearly: true },
    { date: '2026-07-04', label: 'Independence Day', repeatYearly: true },
    { date: '2026-12-25', label: 'Christmas Day', repeatYearly: true },
];

export interface HolidayPreOrderConfig {
    enabled: boolean;
    name: string;
    orderCutoffDate: string;
    pickupStartDate: string;
    pickupEndDate: string;
    depositDollars: number;
}

export interface ItemPrepRule {
    /** Case-insensitive item name or keyword match (e.g. "Prime Rib", "Crown Roast", "Rotisserie") */
    keyword: string;
    /** Required advance prep time in minutes (e.g. 90, 120, 1440 = 24h, 2880 = 48h) */
    prepMinutes: number;
}

export const DEFAULT_ITEM_PREP_RULES: ItemPrepRule[] = [
    { keyword: 'Prime Rib', prepMinutes: 1440 },
    { keyword: 'Standing Rib Roast', prepMinutes: 1440 },
    { keyword: 'Crown Roast', prepMinutes: 1440 },
    { keyword: 'Whole Turkey', prepMinutes: 2880 },
    { keyword: 'Beef Wellington', prepMinutes: 1440 },
    { keyword: 'Stuffed', prepMinutes: 120 },
    { keyword: 'Rotisserie', prepMinutes: 90 },
];

export const DEFAULT_HOLIDAY_PREORDER: HolidayPreOrderConfig = {
    enabled: false,
    name: 'Holiday Roasts & Birds',
    orderCutoffDate: '2026-12-20',
    pickupStartDate: '2026-12-22',
    pickupEndDate: '2026-12-24',
    depositDollars: 50,
};

export interface KitchenStatusPayload {
    kitchenLoad: KitchenLoadMode;
    prepMinutes: number;
    maxOrdersPerSlot: number;
    /** Item-based pacing cap: max total items/cuts across all orders in one pickup window */
    maxItemsPerSlot: number;
    /** Orders with this many items or more automatically get +60 min extra prep lead time */
    largeOrderItemThreshold: number;
    /** Minimum pickup lead time in minutes (e.g. 30 min) */
    leadTimeMinutes: number;
    /** Same-day ordering cutoff in minutes before store closing (e.g. 120 = 2h before close) */
    dailyCutoffMinutesBeforeClose: number;
    /** How many days ahead customers can schedule a pickup (e.g. 14, or 30–45 for holidays) */
    maxDaysAhead: number;
    /** Scheduled blackout dates & recurring yearly holiday closures */
    blackoutDates: BlackoutDateRule[];
    /** Holiday Pre-Order Mode (separate cutoff, pickup calendar window, and deposit for turkeys/prime rib/ham) */
    holidayPreOrder: HolidayPreOrderConfig;
    /** Item-level prep time rules (longest matching item in cart extends pickup lead time) */
    itemPrepRules: ItemPrepRule[];
    pauseUntil: string | null;
    slotCounts: Record<string, number>;
    slotItemCounts: Record<string, number>;
    updatedAt: string;
}

const IS_DEV = process.env.NODE_ENV === 'development';

interface LiveScheduleState {
    kitchenLoad: KitchenLoadMode;
    maxOrdersPerSlot: number;
    maxItemsPerSlot: number;
    largeOrderItemThreshold: number;
    leadTimeMinutes: number;
    dailyCutoffMinutesBeforeClose: number;
    maxDaysAhead: number;
    blackoutDates: BlackoutDateRule[];
    holidayPreOrder: HolidayPreOrderConfig;
    itemPrepRules: ItemPrepRule[];
    pauseUntil: string | null;
    updatedAt: string;
    hydratedFromSanity: boolean;
}

// In-memory state mirror so instant admin toggles always take effect immediately even if Sanity write token is unset
let liveState: LiveScheduleState = {
    kitchenLoad: 'normal',
    maxOrdersPerSlot: 8,
    maxItemsPerSlot: 40,
    largeOrderItemThreshold: 12,
    leadTimeMinutes: 30,
    dailyCutoffMinutesBeforeClose: 120,
    maxDaysAhead: 14,
    blackoutDates: [...DEFAULT_BLACKOUT_DATES],
    holidayPreOrder: { ...DEFAULT_HOLIDAY_PREORDER },
    itemPrepRules: [...DEFAULT_ITEM_PREP_RULES],
    pauseUntil: null,
    updatedAt: new Date().toISOString(),
    hydratedFromSanity: false,
};

function prepMinutesFor(mode: KitchenLoadMode, leadTimeMinutes: number): number {
    if (mode === 'busy') return Math.max(30, leadTimeMinutes + 15);
    if (mode === 'paused') return Math.max(40, leadTimeMinutes + 25);
    return leadTimeMinutes;
}

async function hydrateFromSanityIfNeeded(): Promise<void> {
    if (liveState.hydratedFromSanity) return;
    try {
        const doc = await adminClient.fetch<{
            kitchenLoad?: KitchenLoadMode;
            maxOrdersPerSlot?: number;
            maxItemsPerSlot?: number;
            largeOrderItemThreshold?: number;
            leadTimeMinutes?: number;
            dailyCutoffMinutesBeforeClose?: number;
            maxDaysAhead?: number;
            blackoutDatesJson?: string;
            holidayPreOrderJson?: string;
            itemPrepRulesJson?: string;
            pauseUntil?: string | null;
        } | null>(
            `*[_type == "siteSettings"][0]{ kitchenLoad, maxOrdersPerSlot, maxItemsPerSlot, largeOrderItemThreshold, leadTimeMinutes, dailyCutoffMinutesBeforeClose, maxDaysAhead, blackoutDatesJson, holidayPreOrderJson, itemPrepRulesJson, pauseUntil }`
        );
        if (doc) {
            let parsedBlackouts = liveState.blackoutDates;
            if (typeof doc.blackoutDatesJson === 'string' && doc.blackoutDatesJson.trim()) {
                try {
                    const arr = JSON.parse(doc.blackoutDatesJson);
                    if (Array.isArray(arr)) parsedBlackouts = arr;
                } catch {
                    // keep defaults
                }
            }
            let parsedHoliday = liveState.holidayPreOrder;
            if (typeof doc.holidayPreOrderJson === 'string' && doc.holidayPreOrderJson.trim()) {
                try {
                    const obj = JSON.parse(doc.holidayPreOrderJson);
                    if (obj && typeof obj === 'object') {
                        parsedHoliday = { ...DEFAULT_HOLIDAY_PREORDER, ...obj };
                    }
                } catch {
                    // keep defaults
                }
            }
            let parsedItemPrepRules = liveState.itemPrepRules;
            if (typeof doc.itemPrepRulesJson === 'string' && doc.itemPrepRulesJson.trim()) {
                try {
                    const arr = JSON.parse(doc.itemPrepRulesJson);
                    if (Array.isArray(arr)) parsedItemPrepRules = arr;
                } catch {
                    // keep defaults
                }
            }
            liveState = {
                kitchenLoad:
                    doc.kitchenLoad === 'busy' || doc.kitchenLoad === 'paused' || doc.kitchenLoad === 'normal'
                        ? doc.kitchenLoad
                        : liveState.kitchenLoad,
                maxOrdersPerSlot:
                    typeof doc.maxOrdersPerSlot === 'number' && doc.maxOrdersPerSlot >= 2
                        ? doc.maxOrdersPerSlot
                        : liveState.maxOrdersPerSlot,
                maxItemsPerSlot:
                    typeof doc.maxItemsPerSlot === 'number' && doc.maxItemsPerSlot >= 10
                        ? doc.maxItemsPerSlot
                        : liveState.maxItemsPerSlot,
                largeOrderItemThreshold:
                    typeof doc.largeOrderItemThreshold === 'number' && doc.largeOrderItemThreshold >= 4
                        ? doc.largeOrderItemThreshold
                        : liveState.largeOrderItemThreshold,
                leadTimeMinutes:
                    typeof doc.leadTimeMinutes === 'number' && doc.leadTimeMinutes >= 15
                        ? doc.leadTimeMinutes
                        : liveState.leadTimeMinutes,
                dailyCutoffMinutesBeforeClose:
                    typeof doc.dailyCutoffMinutesBeforeClose === 'number' && doc.dailyCutoffMinutesBeforeClose >= 0
                        ? doc.dailyCutoffMinutesBeforeClose
                        : liveState.dailyCutoffMinutesBeforeClose,
                maxDaysAhead:
                    typeof doc.maxDaysAhead === 'number' && doc.maxDaysAhead >= 1
                        ? doc.maxDaysAhead
                        : liveState.maxDaysAhead,
                blackoutDates: parsedBlackouts,
                holidayPreOrder: parsedHoliday,
                itemPrepRules: parsedItemPrepRules,
                pauseUntil: doc.pauseUntil ?? null,
                updatedAt: new Date().toISOString(),
                hydratedFromSanity: true,
            };
        } else {
            liveState.hydratedFromSanity = true;
        }
    } catch {
        // non-fatal
    }
}

/**
 * GET /api/kitchen-status?store=butcher&day=Today
 * Returns live kitchen load mode, pickup lead time, daily cutoff, days-ahead window,
 * max orders per slot, and current booked counts per slot.
 */
export async function GET(req: Request) {
    try {
        await hydrateFromSanityIfNeeded();

        const { searchParams } = new URL(req.url);
        const store = searchParams.get('store') === 'depot' ? 'depot' : 'butcher';

        // Auto-resume if temporary pause has expired
        if (liveState.kitchenLoad === 'paused' && liveState.pauseUntil) {
            if (Date.now() > new Date(liveState.pauseUntil).getTime()) {
                liveState = {
                    ...liveState,
                    kitchenLoad: 'normal',
                    pauseUntil: null,
                    updatedAt: new Date().toISOString(),
                };
            }
        }

        // Count active non-cancelled orders AND total item qty per pickup_time slot across the booking window (60 days for holiday roasts)
        const slotCounts: Record<string, number> = {};
        const slotItemCounts: Record<string, number> = {};
        try {
            const since = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString();
            const recentOrders = await adminClient.fetch<
                { metadata?: { pickup_time?: string; store_id?: string }; items?: { qty?: number; quantity?: number }[] }[]
            >(
                `*[_type == "order" && status != "cancelled" && status != "completed" && createdAt >= $since]{
                    metadata { pickup_time, store_id },
                    items[]{ qty, quantity }
                }`,
                { since }
            );
            for (const ord of recentOrders ?? []) {
                const ordStore = ord.metadata?.store_id || 'butcher';
                if (ordStore !== store) continue;
                const slot = ord.metadata?.pickup_time?.trim();
                if (!slot) continue;
                slotCounts[slot] = (slotCounts[slot] || 0) + 1;
                const itemQty = (ord.items || []).reduce((s, it) => s + (it.qty ?? it.quantity ?? 1), 0);
                slotItemCounts[slot] = (slotItemCounts[slot] || 0) + Math.max(1, itemQty);
            }
        } catch {
            // non-fatal if Sanity unavailable in local offline mode
        }

        const payload: KitchenStatusPayload = {
            kitchenLoad: liveState.kitchenLoad,
            prepMinutes: prepMinutesFor(liveState.kitchenLoad, liveState.leadTimeMinutes),
            maxOrdersPerSlot: liveState.maxOrdersPerSlot,
            maxItemsPerSlot: liveState.maxItemsPerSlot,
            largeOrderItemThreshold: liveState.largeOrderItemThreshold,
            leadTimeMinutes: liveState.leadTimeMinutes,
            dailyCutoffMinutesBeforeClose: liveState.dailyCutoffMinutesBeforeClose,
            maxDaysAhead: liveState.maxDaysAhead,
            blackoutDates: liveState.blackoutDates,
            holidayPreOrder: liveState.holidayPreOrder,
            itemPrepRules: liveState.itemPrepRules,
            pauseUntil: liveState.pauseUntil,
            slotCounts,
            slotItemCounts,
            updatedAt: liveState.updatedAt,
        };

        return NextResponse.json(payload);
    } catch (err) {
        console.error('[KitchenStatus GET] Error:', err);
        return NextResponse.json(
            {
                kitchenLoad: 'normal',
                prepMinutes: 30,
                maxOrdersPerSlot: 8,
                maxItemsPerSlot: 40,
                largeOrderItemThreshold: 12,
                leadTimeMinutes: 30,
                dailyCutoffMinutesBeforeClose: 120,
                maxDaysAhead: 14,
                blackoutDates: [...DEFAULT_BLACKOUT_DATES],
                holidayPreOrder: { ...DEFAULT_HOLIDAY_PREORDER },
                itemPrepRules: [...DEFAULT_ITEM_PREP_RULES],
                pauseUntil: null,
                slotCounts: {},
                slotItemCounts: {},
                updatedAt: new Date().toISOString(),
            } satisfies KitchenStatusPayload,
            { status: 200 }
        );
    }
}

/**
 * POST /api/kitchen-status
 * Admin-only update for Kitchen Load, Per-Slot Cap, Pickup Lead Time, Daily Cutoff, and Days-Ahead Window.
 */
export async function POST(req: Request) {
    try {
        const session = await auth();
        if (!IS_DEV && !session?.user?.isAdmin) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        await hydrateFromSanityIfNeeded();

        const body = await req.json();
        const nextLoad: KitchenLoadMode =
            body?.kitchenLoad === 'busy' || body?.kitchenLoad === 'paused' || body?.kitchenLoad === 'normal'
                ? body.kitchenLoad
                : liveState.kitchenLoad;

        const nextCap =
            typeof body?.maxOrdersPerSlot === 'number'
                ? Math.max(2, Math.min(30, Math.round(body.maxOrdersPerSlot)))
                : liveState.maxOrdersPerSlot;

        const nextItemsCap =
            typeof body?.maxItemsPerSlot === 'number'
                ? Math.max(10, Math.min(250, Math.round(body.maxItemsPerSlot)))
                : liveState.maxItemsPerSlot;

        const nextLargeThreshold =
            typeof body?.largeOrderItemThreshold === 'number'
                ? Math.max(4, Math.min(50, Math.round(body.largeOrderItemThreshold)))
                : liveState.largeOrderItemThreshold;

        const nextLeadTime =
            typeof body?.leadTimeMinutes === 'number'
                ? Math.max(15, Math.min(240, Math.round(body.leadTimeMinutes)))
                : liveState.leadTimeMinutes;

        const nextCutoff =
            typeof body?.dailyCutoffMinutesBeforeClose === 'number'
                ? Math.max(0, Math.min(360, Math.round(body.dailyCutoffMinutesBeforeClose)))
                : liveState.dailyCutoffMinutesBeforeClose;

        const nextDaysAhead =
            typeof body?.maxDaysAhead === 'number'
                ? Math.max(1, Math.min(60, Math.round(body.maxDaysAhead)))
                : liveState.maxDaysAhead;

        const nextBlackouts: BlackoutDateRule[] = Array.isArray(body?.blackoutDates)
            ? body.blackoutDates
                  .filter(
                      (b: unknown): b is BlackoutDateRule =>
                          typeof b === 'object' &&
                          b !== null &&
                          typeof (b as BlackoutDateRule).date === 'string' &&
                          /^\d{4}-\d{2}-\d{2}$/.test((b as BlackoutDateRule).date)
                  )
                  .slice(0, 60)
                  .map((b: BlackoutDateRule) => ({
                      date: b.date,
                      label: String(b.label || 'Closed').trim().slice(0, 60),
                      repeatYearly: Boolean(b.repeatYearly),
                  }))
            : liveState.blackoutDates;

        const nextHoliday: HolidayPreOrderConfig =
            body?.holidayPreOrder && typeof body.holidayPreOrder === 'object'
                ? {
                      enabled: Boolean(body.holidayPreOrder.enabled),
                      name: String(body.holidayPreOrder.name || DEFAULT_HOLIDAY_PREORDER.name).trim().slice(0, 80),
                      orderCutoffDate:
                          typeof body.holidayPreOrder.orderCutoffDate === 'string' &&
                          /^\d{4}-\d{2}-\d{2}$/.test(body.holidayPreOrder.orderCutoffDate)
                              ? body.holidayPreOrder.orderCutoffDate
                              : liveState.holidayPreOrder.orderCutoffDate,
                      pickupStartDate:
                          typeof body.holidayPreOrder.pickupStartDate === 'string' &&
                          /^\d{4}-\d{2}-\d{2}$/.test(body.holidayPreOrder.pickupStartDate)
                              ? body.holidayPreOrder.pickupStartDate
                              : liveState.holidayPreOrder.pickupStartDate,
                      pickupEndDate:
                          typeof body.holidayPreOrder.pickupEndDate === 'string' &&
                          /^\d{4}-\d{2}-\d{2}$/.test(body.holidayPreOrder.pickupEndDate)
                              ? body.holidayPreOrder.pickupEndDate
                              : liveState.holidayPreOrder.pickupEndDate,
                      depositDollars:
                          typeof body.holidayPreOrder.depositDollars === 'number' &&
                          Number.isFinite(body.holidayPreOrder.depositDollars)
                              ? Math.max(0, Math.min(500, Math.round(body.holidayPreOrder.depositDollars)))
                              : liveState.holidayPreOrder.depositDollars,
                  }
                : liveState.holidayPreOrder;

        const nextItemPrepRules: ItemPrepRule[] = Array.isArray(body?.itemPrepRules)
            ? body.itemPrepRules
                  .filter(
                      (r: unknown): r is ItemPrepRule =>
                          typeof r === 'object' &&
                          r !== null &&
                          typeof (r as ItemPrepRule).keyword === 'string' &&
                          (r as ItemPrepRule).keyword.trim().length > 0 &&
                          typeof (r as ItemPrepRule).prepMinutes === 'number' &&
                          Number.isFinite((r as ItemPrepRule).prepMinutes)
                  )
                  .slice(0, 60)
                  .map((r: ItemPrepRule) => ({
                      keyword: r.keyword.trim().slice(0, 60),
                      prepMinutes: Math.max(15, Math.min(10080, Math.round(r.prepMinutes))),
                  }))
            : liveState.itemPrepRules;

        const pauseDuration = typeof body?.pauseDuration === 'string' ? body.pauseDuration : '';
        let resolvedLoad = nextLoad;
        let pauseUntil: string | null = null;
        if (pauseDuration === 'resume') {
            resolvedLoad = 'normal';
            pauseUntil = null;
        } else if (pauseDuration === '20m') {
            resolvedLoad = 'paused';
            pauseUntil = new Date(Date.now() + 20 * 60 * 1000).toISOString();
        } else if (pauseDuration === '40m') {
            resolvedLoad = 'paused';
            pauseUntil = new Date(Date.now() + 40 * 60 * 1000).toISOString();
        } else if (pauseDuration === 'rest_of_day') {
            resolvedLoad = 'paused';
            const endOfDay = new Date();
            endOfDay.setHours(23, 59, 59, 999);
            pauseUntil = endOfDay.toISOString();
        } else if (resolvedLoad === 'paused') {
            pauseUntil = liveState.pauseUntil || new Date(Date.now() + 20 * 60 * 1000).toISOString();
        }

        liveState = {
            kitchenLoad: resolvedLoad,
            maxOrdersPerSlot: nextCap,
            maxItemsPerSlot: nextItemsCap,
            largeOrderItemThreshold: nextLargeThreshold,
            leadTimeMinutes: nextLeadTime,
            dailyCutoffMinutesBeforeClose: nextCutoff,
            maxDaysAhead: nextDaysAhead,
            blackoutDates: nextBlackouts,
            holidayPreOrder: nextHoliday,
            itemPrepRules: nextItemPrepRules,
            pauseUntil,
            updatedAt: new Date().toISOString(),
            hydratedFromSanity: true,
        };

        // Best-effort persist to Sanity siteSettings if available
        try {
            const settingsDoc = await adminClient.fetch<{ _id: string } | null>(`*[_type == "siteSettings"][0]{ _id }`);
            if (settingsDoc?._id) {
                await adminClient
                    .patch(settingsDoc._id)
                    .set({
                        kitchenLoad: liveState.kitchenLoad,
                        maxOrdersPerSlot: liveState.maxOrdersPerSlot,
                        maxItemsPerSlot: liveState.maxItemsPerSlot,
                        largeOrderItemThreshold: liveState.largeOrderItemThreshold,
                        leadTimeMinutes: liveState.leadTimeMinutes,
                        dailyCutoffMinutesBeforeClose: liveState.dailyCutoffMinutesBeforeClose,
                        maxDaysAhead: liveState.maxDaysAhead,
                        blackoutDatesJson: JSON.stringify(liveState.blackoutDates),
                        holidayPreOrderJson: JSON.stringify(liveState.holidayPreOrder),
                        itemPrepRulesJson: JSON.stringify(liveState.itemPrepRules),
                        pauseUntil: liveState.pauseUntil,
                    })
                    .commit();
            }
        } catch {
            // non-fatal
        }

        const actor = await getActiveStaffActor(session?.user?.name || session?.user?.email);
        await logAdminAudit({
            actor,
            action: 'pickup_schedule_updated',
            target: 'Pickup Schedule',
            details: `Load: ${liveState.kitchenLoad}${pauseDuration ? ` (${pauseDuration})` : ''} · Lead: ${liveState.leadTimeMinutes}m · Cutoff: ${liveState.dailyCutoffMinutesBeforeClose}m · Window: ${liveState.maxDaysAhead}d · Holiday Mode: ${liveState.holidayPreOrder.enabled ? 'ON' : 'OFF'}`,
        });

        return NextResponse.json({
            ok: true,
            kitchenLoad: liveState.kitchenLoad,
            prepMinutes: prepMinutesFor(liveState.kitchenLoad, liveState.leadTimeMinutes),
            maxOrdersPerSlot: liveState.maxOrdersPerSlot,
            maxItemsPerSlot: liveState.maxItemsPerSlot,
            largeOrderItemThreshold: liveState.largeOrderItemThreshold,
            leadTimeMinutes: liveState.leadTimeMinutes,
            dailyCutoffMinutesBeforeClose: liveState.dailyCutoffMinutesBeforeClose,
            maxDaysAhead: liveState.maxDaysAhead,
            blackoutDates: liveState.blackoutDates,
            holidayPreOrder: liveState.holidayPreOrder,
            itemPrepRules: liveState.itemPrepRules,
            pauseUntil: liveState.pauseUntil,
            updatedAt: liveState.updatedAt,
        });
    } catch (err) {
        console.error('[KitchenStatus POST] Error:', err);
        return NextResponse.json({ error: 'Failed to update kitchen status' }, { status: 500 });
    }
}


'use client';

import { useEffect, useMemo, useState } from 'react';
import styles from './PickupWindowLoad.module.css';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Orders closed out of the day's workload. Mirrors the dashboard's own open-order test. */
const CLOSED_STATUSES = new Set(['completed', 'no_show', 'cancelled']);

export interface PickupWindowOrder {
    _id: string;
    status: string;
    pickupTime?: string;
    items?: { qty?: number; quantity?: number }[];
}

interface PickupWindowLoadProps {
    /** Orders for the store currently selected on the dashboard. */
    orders: PickupWindowOrder[];
    storeId: 'butcher' | 'depot';
    storeName: string;
    /** How many days forward to show. Defaults to 7. */
    daysAhead?: number;
}

interface WindowRow {
    time: string;
    minutes: number;
    orders: number;
    items: number;
}

interface DayGroup {
    label: string;
    sortKey: number;
    orders: number;
    items: number;
    windows: WindowRow[];
}

/** "2:00 PM" -> minutes past midnight. Returns null when the label is not a time. */
function parseClockMinutes(time: string): number | null {
    const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(time.trim());
    if (!m) return null;
    let hour = parseInt(m[1], 10);
    const mins = parseInt(m[2], 10);
    const period = m[3].toUpperCase();
    if (hour === 12) hour = 0;
    if (period === 'PM') hour += 12;
    return hour * 60 + mins;
}

/**
 * "Tue, Dec 8" -> a sortable day number. The stored label carries no year, so the
 * nearest sensible year is used: a date far behind today is read as next year's.
 */
function parseDaySortKey(label: string, today: Date): number {
    const m = /([A-Za-z]{3}),?\s+(\d{1,2})/.exec(label.replace(/^[A-Za-z]{3},\s*/, ''));
    if (!m) return Number.MAX_SAFE_INTEGER;
    const monthIdx = MONTHS_SHORT.findIndex(mo => mo.toLowerCase() === m[1].toLowerCase());
    if (monthIdx < 0) return Number.MAX_SAFE_INTEGER;
    const day = parseInt(m[2], 10);
    let year = today.getFullYear();
    let d = new Date(year, monthIdx, day);
    if (d.getTime() < today.getTime() - 60 * 86_400_000) {
        year += 1;
        d = new Date(year, monthIdx, day);
    }
    return d.getTime();
}

function itemCount(order: PickupWindowOrder): number {
    if (!Array.isArray(order.items) || order.items.length === 0) return 1;
    return order.items.reduce((sum, it) => sum + Math.max(1, it.qty ?? it.quantity ?? 1), 0);
}

export default function PickupWindowLoad({
    orders,
    storeId,
    storeName,
    daysAhead = 7,
}: PickupWindowLoadProps) {
    const [maxOrdersPerSlot, setMaxOrdersPerSlot] = useState(8);

    useEffect(() => {
        const controller = new AbortController();
        fetch(`/api/kitchen-status?store=${storeId}`, { signal: controller.signal })
            .then(res => (res.ok ? res.json() : null))
            .then((data: { maxOrdersPerSlot?: number } | null) => {
                if (controller.signal.aborted || !data) return;
                if (typeof data.maxOrdersPerSlot === 'number' && data.maxOrdersPerSlot >= 2) {
                    setMaxOrdersPerSlot(data.maxOrdersPerSlot);
                }
            })
            .catch(() => {
                // non-fatal: the default cap still gives a usable picture
            });
        return () => controller.abort();
    }, [storeId]);

    const days = useMemo<DayGroup[]>(() => {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const cutoff = today.getTime() + daysAhead * 86_400_000;
        const byDay = new Map<string, Map<string, WindowRow>>();

        for (const order of orders) {
            if (CLOSED_STATUSES.has(order.status)) continue;
            const raw = order.pickupTime?.trim();
            if (!raw) continue;
            const split = raw.split(' at ');
            if (split.length < 2) continue;
            const dayLabel = split[0].trim();
            const timeLabel = split.slice(1).join(' at ').trim();
            const minutes = parseClockMinutes(timeLabel);
            if (minutes === null) continue;
            const sortKey = parseDaySortKey(dayLabel, today);
            if (sortKey === Number.MAX_SAFE_INTEGER || sortKey > cutoff) continue;

            let windows = byDay.get(dayLabel);
            if (!windows) {
                windows = new Map<string, WindowRow>();
                byDay.set(dayLabel, windows);
            }
            const row = windows.get(timeLabel) ?? { time: timeLabel, minutes, orders: 0, items: 0 };
            row.orders += 1;
            row.items += itemCount(order);
            windows.set(timeLabel, row);
        }

        const groups: DayGroup[] = [];
        byDay.forEach((windows, label) => {
            const rows = Array.from(windows.values()).sort((a, b) => a.minutes - b.minutes);
            groups.push({
                label,
                sortKey: parseDaySortKey(label, today),
                orders: rows.reduce((s, r) => s + r.orders, 0),
                items: rows.reduce((s, r) => s + r.items, 0),
                windows: rows,
            });
        });
        return groups.sort((a, b) => a.sortKey - b.sortKey);
    }, [orders, daysAhead]);

    const busiest = useMemo(() => {
        let peak = 0;
        for (const day of days) {
            for (const w of day.windows) {
                if (w.orders > peak) peak = w.orders;
            }
        }
        return peak;
    }, [days]);

    return (
        <div className={styles.card}>
            <div className={styles.head}>
                <h3 className={styles.title}>Pickup windows</h3>
                <span className={styles.sub}>
                    {storeName} &middot; next {daysAhead} days &middot; cap {maxOrdersPerSlot}/window
                </span>
            </div>

            {days.length === 0 ? (
                <p className={styles.empty}>No scheduled pickups in the next {daysAhead} days.</p>
            ) : (
                <div className={styles.days}>
                    {days.map(day => (
                        <section key={day.label} className={styles.day}>
                            <div className={styles.dayHead}>
                                <span className={styles.dayLabel}>{day.label}</span>
                                <span className={styles.dayTotals}>
                                    {day.orders} {day.orders === 1 ? 'order' : 'orders'} &middot; {day.items} items
                                </span>
                            </div>
                            <ul className={styles.rows}>
                                {day.windows.map(w => {
                                    const pct = Math.min(100, Math.round((w.orders / maxOrdersPerSlot) * 100));
                                    const isFull = w.orders >= maxOrdersPerSlot;
                                    const isPeak = busiest > 1 && w.orders === busiest;
                                    const barClass = isFull
                                        ? `${styles.bar} ${styles.barFull}`
                                        : isPeak
                                          ? `${styles.bar} ${styles.barPeak}`
                                          : styles.bar;
                                    return (
                                        <li key={w.time} className={styles.row}>
                                            <span className={styles.time}>{w.time}</span>
                                            <span className={styles.track}>
                                                <span
                                                    className={barClass}
                                                    style={{ '--load': `${pct}%` } as React.CSSProperties}
                                                />
                                            </span>
                                            <span className={styles.count}>
                                                {w.orders}/{maxOrdersPerSlot}
                                            </span>
                                            <span className={styles.items}>{w.items} items</span>
                                            {isFull && <span className={styles.flagFull}>Full</span>}
                                            {!isFull && isPeak && <span className={styles.flagPeak}>Busiest</span>}
                                        </li>
                                    );
                                })}
                            </ul>
                        </section>
                    ))}
                </div>
            )}
        </div>
    );
}

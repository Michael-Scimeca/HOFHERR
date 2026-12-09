'use client';

import { useMemo, useState } from 'react';
import { estimateStandardLb, isWeightedPrice, round2 } from '@/app/online-orders/storefrontData';
import type { CloseOutOrder } from './CloseOutPanel';
import styles from './CloseOutPanel.module.css';

interface PackingListPanelProps {
    orders: CloseOutOrder[];
    storeFilter: 'all' | 'butcher' | 'depot';
}

interface PickLine {
    name: string;
    totalQty: number;
    weighted: boolean;
    estTotalLb: number;
    orderRefs: string[];
}

interface SlotCapacityRow {
    slot: string;
    storeLabel: string;
    orders: number;
    items: number;
    estPounds: number;
}

const money = (n: number) => `$${n.toFixed(2)}`;

export default function PackingListPanel({ orders, storeFilter }: PackingListPanelProps) {
    const [packedItems, setPackedItems] = useState<Record<string, boolean>>({});

    // Multi-location side-by-side summary (Northfield Butcher Shop vs. Winnetka Depot)
    const locationSummary = useMemo(() => {
        const init = () => ({ openOrders: 0, completedOrders: 0, revenue: 0, itemCount: 0 });
        const butcher = init();
        const depot = init();

        for (const o of orders) {
            if (o.status === 'cancelled') continue;
            const bucket = o.metadata?.store_id === 'depot' ? depot : butcher;
            if (o.status === 'completed') bucket.completedOrders += 1;
            else bucket.openOrders += 1;

            const orderTotal =
                typeof o.balancePayment?.finalTotalCents === 'number' && o.balancePayment.finalTotalCents > 0
                    ? o.balancePayment.finalTotalCents / 100
                    : typeof o.weighedData?.finalTotal === 'number' && o.weighedData.finalTotal > 0
                      ? o.weighedData.finalTotal
                      : typeof o.total === 'number' && o.total > 0
                        ? o.total / 100
                        : 0;
            bucket.revenue = round2(bucket.revenue + orderTotal);
            bucket.itemCount += (o.items || []).reduce((s, i) => s + (i.qty ?? i.quantity ?? 1), 0);
        }
        return { butcher, depot };
    }, [orders]);

    // Consolidated Butcher Pick & Pack Sheet for all open (active) orders
    const pickLines = useMemo<PickLine[]>(() => {
        const map = new Map<string, PickLine>();
        for (const o of orders) {
            if (o.status === 'cancelled' || o.status === 'completed' || o.status === 'no_show') continue;
            const ordStore = o.metadata?.store_id === 'depot' ? 'depot' : 'butcher';
            if (storeFilter !== 'all' && ordStore !== storeFilter) continue;
            const tag = `#${o.orderNumber || o._id.slice(-6).toUpperCase()}`;

            for (const item of o.items || []) {
                const qty = item.qty ?? item.quantity ?? 1;
                const weighted = isWeightedPrice(String(item.price ?? ''));
                const estLb = weighted ? round2(estimateStandardLb(item.name) * qty) : 0;
                const key = item.name.trim().toLowerCase();
                const existing = map.get(key);
                if (existing) {
                    existing.totalQty += qty;
                    existing.estTotalLb = round2(existing.estTotalLb + estLb);
                    existing.orderRefs.push(`${tag} (×${qty})`);
                } else {
                    map.set(key, {
                        name: item.name,
                        totalQty: qty,
                        weighted,
                        estTotalLb: estLb,
                        orderRefs: [`${tag} (×${qty})`],
                    });
                }
            }
        }
        return Array.from(map.values()).sort((a, b) => b.totalQty - a.totalQty);
    }, [orders, storeFilter]);

    // Butcher Analytics: AOV, No-Show Rate, Estimate-vs-Actual Weight Variance, Peak Hour, Top Cuts
    const analytics = useMemo(() => {
        let totalValidOrders = 0;
        let noShowCount = 0;
        let settledOrders = 0;
        let settledRevenue = 0;
        let weighedComparedCount = 0;
        let sumEstimated = 0;
        let sumActual = 0;
        const hourCounts = new Map<number, number>();
        const cutCounts = new Map<string, number>();

        for (const o of orders) {
            const ordStore = o.metadata?.store_id === 'depot' ? 'depot' : 'butcher';
            if (storeFilter !== 'all' && ordStore !== storeFilter) continue;
            if (o.status === 'cancelled') continue;

            totalValidOrders += 1;
            if (o.status === 'no_show') {
                noShowCount += 1;
                continue;
            }

            const d = new Date(o.createdAt);
            if (!Number.isNaN(d.getTime())) {
                const hr = d.getHours();
                hourCounts.set(hr, (hourCounts.get(hr) ?? 0) + 1);
            }

            for (const it of o.items || []) {
                const qty = it.qty ?? it.quantity ?? 1;
                cutCounts.set(it.name, (cutCounts.get(it.name) ?? 0) + qty);
            }

            const actualTotal =
                typeof o.balancePayment?.finalTotalCents === 'number' && o.balancePayment.finalTotalCents > 0
                    ? o.balancePayment.finalTotalCents / 100
                    : typeof o.weighedData?.finalTotal === 'number' && o.weighedData.finalTotal > 0
                      ? o.weighedData.finalTotal
                      : 0;

            if (actualTotal > 0) {
                settledOrders += 1;
                settledRevenue = round2(settledRevenue + actualTotal);
                const estTotal =
                    typeof (o.consent as { estimatedTotal?: number } | undefined)?.estimatedTotal === 'number'
                        ? ((o.consent as { estimatedTotal?: number }).estimatedTotal as number)
                        : typeof o.total === 'number' && o.total > 0
                          ? o.total / 100
                          : 0;
                if (estTotal > 0) {
                    weighedComparedCount += 1;
                    sumEstimated = round2(sumEstimated + estTotal);
                    sumActual = round2(sumActual + actualTotal);
                }
            }
        }

        const aov = settledOrders > 0 ? round2(settledRevenue / settledOrders) : 0;
        const noShowRate = totalValidOrders > 0 ? round2((noShowCount / totalValidOrders) * 100) : 0;
        const varianceDollars = round2(sumActual - sumEstimated);
        const variancePct = sumEstimated > 0 ? round2((varianceDollars / sumEstimated) * 100) : 0;

        let peakHour = -1;
        let peakCount = 0;
        for (const [hr, cnt] of hourCounts.entries()) {
            if (cnt > peakCount) {
                peakCount = cnt;
                peakHour = hr;
            }
        }
        const peakHourLabel =
            peakHour < 0
                ? '—'
                : `${peakHour % 12 === 0 ? 12 : peakHour % 12}:00 ${peakHour >= 12 ? 'PM' : 'AM'} (${peakCount} orders)`;

        const topCuts = Array.from(cutCounts.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5);

        return {
            aov,
            noShowCount,
            noShowRate,
            weighedComparedCount,
            varianceDollars,
            variancePct,
            peakHourLabel,
            topCuts,
        };
    }, [orders, storeFilter]);

    const packedCount = pickLines.filter(l => packedItems[l.name]).length;

    // Capacity view: Orders & estimated pounds per pickup slot per location
    const slotCapacity = useMemo<SlotCapacityRow[]>(() => {
        const map = new Map<string, SlotCapacityRow>();
        for (const o of orders) {
            if (o.status === 'cancelled' || o.status === 'completed' || o.status === 'no_show') continue;
            const ordStore = o.metadata?.store_id === 'depot' ? 'depot' : 'butcher';
            if (storeFilter !== 'all' && ordStore !== storeFilter) continue;
            const meta = o.metadata as { store_id?: string; pickup_time?: string } | undefined;
            const slot = meta?.pickup_time?.trim() || 'Walk-in / Unscheduled';
            const storeLabel = ordStore === 'depot' ? 'Winnetka Depot' : 'Northfield Butcher';
            const key = `${storeLabel}::${slot}`;
            let orderItems = 0;
            let orderLb = 0;
            for (const item of o.items || []) {
                const qty = item.qty ?? item.quantity ?? 1;
                orderItems += qty;
                if (isWeightedPrice(String(item.price ?? ''))) {
                    orderLb = round2(orderLb + estimateStandardLb(item.name) * qty);
                }
            }
            const existing = map.get(key);
            if (existing) {
                existing.orders += 1;
                existing.items += orderItems;
                existing.estPounds = round2(existing.estPounds + orderLb);
            } else {
                map.set(key, { slot, storeLabel, orders: 1, items: orderItems, estPounds: orderLb });
            }
        }
        return Array.from(map.values()).sort((a, b) => b.orders - a.orders || b.estPounds - a.estPounds);
    }, [orders, storeFilter]);

    const handlePrintPickList = () => {
        const storeLabel =
            storeFilter === 'butcher'
                ? 'Northfield Butcher Shop'
                : storeFilter === 'depot'
                  ? 'Winnetka Depot'
                  : 'All Locations (Northfield & Winnetka)';
        const esc = (s: string) =>
            s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const rowsHtml = pickLines
            .map(
                l => `<tr>
                    <td style="padding:8px;border-bottom:1px solid #ccc;font-size:16px;">☐</td>
                    <td style="padding:8px;border-bottom:1px solid #ccc;font-weight:700;">${esc(l.name)}</td>
                    <td style="padding:8px;border-bottom:1px solid #ccc;text-align:center;font-weight:700;">×${l.totalQty}</td>
                    <td style="padding:8px;border-bottom:1px solid #ccc;">${l.weighted ? `~${l.estTotalLb.toFixed(2)} lb` : 'Fixed'}</td>
                    <td style="padding:8px;border-bottom:1px solid #ccc;font-size:12px;">${esc(l.orderRefs.join(', '))}</td>
                </tr>`
            )
            .join('');
        const win = window.open('', '_blank', 'width=820,height=900');
        if (!win) return;
        win.document.write(`<!doctype html><html><head><title>Hofherr Pick & Pack Sheet</title></head>
            <body style="font-family:system-ui,-apple-system,sans-serif;padding:24px;color:#111;">
                <h1 style="margin:0 0 4px;">Hofherr Meat Co. — Butcher Pick &amp; Pack Sheet</h1>
                <p style="margin:0 0 16px;color:#555;">${esc(storeLabel)} · ${pickLines.length} unique cuts across open orders</p>
                <table style="width:100%;border-collapse:collapse;">
                    <thead>
                        <tr style="text-align:left;border-bottom:2px solid #111;">
                            <th style="padding:8px;">Done</th>
                            <th style="padding:8px;">Cut / Item</th>
                            <th style="padding:8px;text-align:center;">Total Qty</th>
                            <th style="padding:8px;">Est. Weight</th>
                            <th style="padding:8px;">Orders</th>
                        </tr>
                    </thead>
                    <tbody>${rowsHtml}</tbody>
                </table>
            </body></html>`);
        win.document.close();
        win.focus();
        win.print();
    };

    return (
        <div className={styles.grid}>
            <section className={styles.card} aria-labelledby="multi-loc-heading">
                <h2 id="multi-loc-heading" className={styles.cardTitle}>
                    🏪 Multi-Location Reporting (Northfield vs. Winnetka)
                </h2>
                <div className={styles.lineRow}>
                    <span>🥩 Northfield Butcher Shop</span>
                    <strong>
                        {locationSummary.butcher.openOrders} open · {locationSummary.butcher.completedOrders} completed ·{' '}
                        {locationSummary.butcher.itemCount} cuts · {money(locationSummary.butcher.revenue)}
                    </strong>
                </div>
                <div className={styles.lineRow}>
                    <span>🏪 Winnetka Depot</span>
                    <strong>
                        {locationSummary.depot.openOrders} open · {locationSummary.depot.completedOrders} completed ·{' '}
                        {locationSummary.depot.itemCount} {locationSummary.depot.itemCount === 1 ? 'item' : 'items'} · {money(locationSummary.depot.revenue)}
                    </strong>
                </div>
                <div className={`${styles.lineRow} ${styles.lineRowStrong}`}>
                    <span>Combined Both Locations</span>
                    <span>
                        {locationSummary.butcher.openOrders + locationSummary.depot.openOrders} open ·{' '}
                        {money(round2(locationSummary.butcher.revenue + locationSummary.depot.revenue))}
                    </span>
                </div>
                {slotCapacity.length > 0 && (
                    <div className={styles.drawerForm}>
                        <strong>📊 Pickup Slot Capacity (Orders &amp; Est. Pounds)</strong>
                        {slotCapacity.map(row => (
                            <div key={`${row.storeLabel}-${row.slot}`} className={styles.lineRow}>
                                <span>
                                    {row.slot} ({row.storeLabel})
                                </span>
                                <strong>
                                    {row.orders} {row.orders === 1 ? 'order' : 'orders'} · {row.items} {row.items === 1 ? 'item' : 'items'} · ~
                                    {row.estPounds.toFixed(1)} lb
                                </strong>
                            </div>
                        ))}
                    </div>
                )}

                <div className={styles.drawerForm}>
                    <strong>📈 Butcher Analytics &amp; Weight-Variance Report</strong>
                    <div className={styles.lineRow}>
                        <span>Average Order Value (AOV)</span>
                        <strong>{money(analytics.aov)}</strong>
                    </div>
                    <div className={styles.lineRow}>
                        <span>No-Show Rate</span>
                        <strong>
                            {analytics.noShowRate.toFixed(1)}% ({analytics.noShowCount} no-shows)
                        </strong>
                    </div>
                    <div className={styles.lineRow}>
                        <span>Weight Variance (Estimate vs. Actual Scale)</span>
                        <strong>
                            {analytics.weighedComparedCount > 0
                                ? `${analytics.varianceDollars >= 0 ? '+' : '−'}${money(Math.abs(analytics.varianceDollars))} (${analytics.variancePct >= 0 ? '+' : ''}${analytics.variancePct.toFixed(1)}% across ${analytics.weighedComparedCount} weighed)`
                                : 'No weighed orders yet'}
                        </strong>
                    </div>
                    <div className={styles.lineRow}>
                        <span>Peak Ordering Hour</span>
                        <strong>{analytics.peakHourLabel}</strong>
                    </div>
                    {analytics.topCuts.length > 0 && (
                        <div className={styles.lineRow}>
                            <span>Top Cuts Ordered</span>
                            <strong>{analytics.topCuts.map(([name, qty]) => `${name} (×${qty})`).join(' · ')}</strong>
                        </div>
                    )}
                </div>
            </section>

            <section className={styles.card} aria-labelledby="pick-pack-heading">
                <div className={styles.toolbar}>
                    <h2 id="pick-pack-heading" className={styles.cardTitle}>
                        🔪 Butcher Pick &amp; Pack Sheet ({packedCount}/{pickLines.length} packed)
                    </h2>
                    {pickLines.length > 0 && (
                        <button type="button" className={styles.pill} onClick={handlePrintPickList}>
                            🖨️ Print Pick Sheet
                        </button>
                    )}
                </div>
                {pickLines.length === 0 ? (
                    <p>No open cuts waiting to be packed right now.</p>
                ) : (
                    <div className={styles.drawerForm}>
                        {pickLines.map(line => {
                            const checked = Boolean(packedItems[line.name]);
                            return (
                                <label key={line.name} className={styles.lineRow}>
                                    <span>
                                        <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() =>
                                                setPackedItems(prev => ({ ...prev, [line.name]: !prev[line.name] }))
                                            }
                                        />{' '}
                                        <strong>
                                            ×{line.totalQty} {line.name}
                                        </strong>{' '}
                                        {line.weighted ? `(~${line.estTotalLb.toFixed(2)} lb)` : '(fixed)'}
                                    </span>
                                    <span>{line.orderRefs.join(', ')}</span>
                                </label>
                            );
                        })}
                    </div>
                )}
            </section>
        </div>
    );
}

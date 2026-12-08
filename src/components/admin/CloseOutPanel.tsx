'use client';

import { useMemo, useState } from 'react';
import { computeOrderTax } from '@/lib/tax';
import { estimateStandardLb, isWeightedPrice, round2 } from '@/app/online-orders/storefrontData';
import PickupScheduleControl from './PickupScheduleControl';
import PackingListPanel from './PackingListPanel';
import styles from './CloseOutPanel.module.css';

export interface CloseOutOrder {
    _id: string;
    orderNumber: string;
    customer: { name: string; email: string; phone?: string };
    total: number;
    status: string;
    createdAt: string;
    stripeSessionId?: string;
    items: { name: string; qty?: number; quantity?: number; price?: number | string; taxCategory?: 'grocery' | 'general'; estLb?: number }[];
    metadata?: { store_id?: string };
    consent?: { depositAmount?: number; maxTotalCapped?: number; paymentMethod?: string };
    balancePayment?: {
        status?: string;
        amountCents?: number;
        finalTotalCents?: number;
        splitCashCents?: number;
        splitMethod?: string;
    };
    weighedData?: {
        weights?: Record<string, string>;
        finalTotal?: number;
        subtotal?: number;
        groceryTax?: number;
        generalTax?: number;
    };
    source?: string;
    subtotalCents?: number;
    taxCents?: number;
    taxBreakdown?: string;
    walkIn?: { tender?: 'cash' | 'card'; cashTenderedCents?: number; changeCents?: number };
    refunds?: {
        refundId?: string;
        amountCents?: number;
        action?: string;
        reason?: string;
        createdAt?: string;
    }[];
}

interface CloseOutPanelProps {
    orders: CloseOutOrder[];
}

const money = (n: number) => `$${n.toFixed(2)}`;

function parseNum(raw?: number | string): number {
    if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
    const m = String(raw ?? '').match(/(\d+(?:\.\d+)?)/);
    return m ? Number.parseFloat(m[1]) : 0;
}

function csvCell(val: string | number): string {
    const s = String(val ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export default function CloseOutPanel({ orders }: CloseOutPanelProps) {
    const [range, setRange] = useState<'today' | 'week' | 'all'>('today');
    const [store, setStore] = useState<'all' | 'butcher' | 'depot'>('all');
    const [openingFloat, setOpeningFloat] = useState('200.00');
    const [countedCash, setCountedCash] = useState('');
    const [saving, setSaving] = useState(false);
    const [savedMsg, setSavedMsg] = useState<string | null>(null);

    const report = useMemo(() => {
        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const sevenDaysAgo = startOfToday - 6 * 24 * 60 * 60 * 1000;

        const scoped = orders.filter(o => {
            if (o.status === 'cancelled') return false;
            if (o.source === 'instore_pos' && o.status === 'awaiting_payment') return false;
            const storeId = o.metadata?.store_id === 'depot' ? 'depot' : 'butcher';
            if (store !== 'all' && storeId !== store) return false;
            const ts = new Date(o.createdAt).getTime();
            if (range === 'today' && ts < startOfToday) return false;
            if (range === 'week' && ts < sevenDaysAgo) return false;
            return true;
        });

        let grossSubtotal = 0;
        let groceryTax = 0;
        let localGroceryTax = 0;
        let countyTransitGroceryTax = 0;
        let generalTax = 0;
        let cardSettled = 0;
        let counterCash = 0;
        let totalRefunds = 0;
        let openDeposits = 0;
        let unpaidBalance = 0;
        let settledCount = 0;
        let unsettledCount = 0;
        let northfieldTotal = 0;
        let depotTotal = 0;

        const SETTLED_PAYMENT_STATUSES = new Set(['succeeded', 'refunded', 'counter', 'nothing_due']);

        const rows = scoped.map(o => {
            const storeId = o.metadata?.store_id === 'depot' ? 'depot' : 'butcher';
            const lineAmounts = (o.items || []).map(it => {
                const unit = parseNum(it.price);
                const qty = it.qty ?? it.quantity ?? 1;
                const mult = isWeightedPrice(String(it.price ?? ''))
                    ? typeof it.estLb === 'number' && it.estLb > 0
                        ? it.estLb
                        : estimateStandardLb(it.name)
                    : 1;
                return { name: it.name, amount: round2(unit * mult * qty), taxCategory: it.taxCategory };
            });
            const hasWeightedItem = (o.items || []).some(it => isWeightedPrice(String(it.price ?? '')));
            const estSub = round2(lineAmounts.reduce((s, l) => s + l.amount, 0));
            const taxBreak = computeOrderTax(lineAmounts, storeId, o.createdAt);
            const estGTax = taxBreak.buckets.find(b => b.category === 'grocery')?.tax ?? 0;
            const estGenTax = taxBreak.buckets.find(b => b.category === 'general')?.tax ?? 0;
            const estWithTax = round2(estSub + taxBreak.tax);
            const finalTotal =
                typeof o.balancePayment?.finalTotalCents === 'number' && o.balancePayment.finalTotalCents > 0
                    ? round2(o.balancePayment.finalTotalCents / 100)
                    : typeof o.weighedData?.finalTotal === 'number' && o.weighedData.finalTotal > 0
                      ? round2(o.weighedData.finalTotal)
                      : typeof o.total === 'number' && o.total > 0
                        ? round2(o.total / 100)
                        : estWithTax;

            // Use persisted weighed tax/subtotal when available; otherwise scale proportionally from actual finalTotal
            const ratio = estWithTax > 0 ? finalTotal / estWithTax : 1;
            let walkTax: { groceryTax?: number; localGroceryTax?: number; generalTax?: number } | null = null;
            if (o.source === 'instore_pos' && o.taxBreakdown) {
                try {
                    walkTax = JSON.parse(o.taxBreakdown);
                } catch {
                    walkTax = null;
                }
            }
            const gTax =
                walkTax && typeof walkTax.groceryTax === 'number'
                    ? round2(walkTax.groceryTax)
                    : typeof o.weighedData?.groceryTax === 'number'
                    ? round2(o.weighedData.groceryTax)
                    : round2(estGTax * ratio);
            const localShare = taxBreak.groceryRate > 0 ? taxBreak.localGroceryRate / taxBreak.groceryRate : 0;
            const localGTax =
                walkTax && typeof walkTax.localGroceryTax === 'number'
                    ? round2(walkTax.localGroceryTax)
                    : round2(gTax * localShare);
            const countyGTax = round2(Math.max(0, gTax - localGTax));
            const genTax =
                walkTax && typeof walkTax.generalTax === 'number'
                    ? round2(walkTax.generalTax)
                    : typeof o.weighedData?.generalTax === 'number'
                    ? round2(o.weighedData.generalTax)
                    : round2(estGenTax * ratio);
            const actualSub =
                o.source === 'instore_pos' && typeof o.subtotalCents === 'number'
                    ? round2(o.subtotalCents / 100)
                    : typeof o.weighedData?.subtotal === 'number'
                    ? round2(o.weighedData.subtotal)
                    : round2(finalTotal - gTax - genTax);

            const orderRefunded = round2(
                (o.refunds || []).reduce((s, r) => s + (r.amountCents || 0), 0) / 100
            );

            const isSettled =
                o.status === 'completed' ||
                SETTLED_PAYMENT_STATUSES.has(o.balancePayment?.status || '') ||
                (!hasWeightedItem && (o.status === 'paid' || o.status === 'ready_paid'));

            const depositPaid =
                typeof o.consent?.depositAmount === 'number' && Number.isFinite(o.consent.depositAmount)
                    ? round2(o.consent.depositAmount)
                    : 0;

            let collectedAmount = 0;
            let rowUnpaid = 0;
            let rowGroceryTax = 0;
            let rowLocalGroceryTax = 0;
            let rowCountyGroceryTax = 0;
            let rowGeneralTax = 0;

            if (isSettled) {
                settledCount += 1;
                const netOrderTotal = round2(Math.max(0, finalTotal - orderRefunded));
                collectedAmount = netOrderTotal;
                rowGroceryTax = gTax;
                rowLocalGroceryTax = localGTax;
                rowCountyGroceryTax = countyGTax;
                rowGeneralTax = genTax;
                grossSubtotal = round2(grossSubtotal + actualSub);
                groceryTax = round2(groceryTax + gTax);
                localGroceryTax = round2(localGroceryTax + localGTax);
                countyTransitGroceryTax = round2(countyTransitGroceryTax + countyGTax);
                generalTax = round2(generalTax + genTax);
                totalRefunds = round2(totalRefunds + orderRefunded);

                const splitCash =
                    typeof o.balancePayment?.splitCashCents === 'number'
                        ? round2(o.balancePayment.splitCashCents / 100)
                        : 0;
                const isWalkIn = o.source === 'instore_pos';
                const isCounterOrder =
                    !isWalkIn && (o.balancePayment?.status === 'counter' ||
                    o.consent?.paymentMethod === 'instore' ||
                    !o.stripeSessionId);
                if (isWalkIn) {
                    // Walk-in counter sale: whole order paid at the counter, cash or card reader
                    if (o.walkIn?.tender === 'cash') counterCash = round2(counterCash + Math.max(0, finalTotal - orderRefunded));
                    else cardSettled = round2(cardSettled + Math.max(0, finalTotal - orderRefunded));
                } else if (isCounterOrder) {
                    counterCash = round2(counterCash + Math.max(0, finalTotal - depositPaid));
                    cardSettled = round2(cardSettled + Math.max(0, depositPaid - orderRefunded));
                } else {
                    counterCash = round2(counterCash + splitCash);
                    cardSettled = round2(cardSettled + Math.max(0, finalTotal - splitCash - orderRefunded));
                }

                if (storeId === 'depot') depotTotal = round2(depotTotal + netOrderTotal);
                else northfieldTotal = round2(northfieldTotal + netOrderTotal);
            } else {
                unsettledCount += 1;
                const netDeposit = round2(Math.max(0, depositPaid - orderRefunded));
                collectedAmount = netDeposit;
                rowUnpaid = round2(Math.max(0, finalTotal - depositPaid));
                openDeposits = round2(openDeposits + netDeposit);
                unpaidBalance = round2(unpaidBalance + rowUnpaid);
                totalRefunds = round2(totalRefunds + orderRefunded);
            }

            return {
                date: new Date(o.createdAt).toISOString().slice(0, 10),
                orderNumber: o.orderNumber || o._id.slice(-6).toUpperCase(),
                store: storeId === 'depot' ? 'The Depot (Winnetka)' : 'Butcher Shop (Northfield)',
                customer: o.customer?.name || 'Guest',
                status: o.status,
                subtotal: isSettled ? actualSub : 0,
                groceryTax: rowGroceryTax,
                localGroceryTax: rowLocalGroceryTax,
                countyGroceryTax: rowCountyGroceryTax,
                generalTax: rowGeneralTax,
                refunded: orderRefunded,
                collected: collectedAmount,
                unpaid: rowUnpaid,
                paymentStatus: isSettled ? o.balancePayment?.status || 'settled' : 'deposit_only',
            };
        });

        const totalTax = round2(groceryTax + generalTax);
        const grossTotal = round2(northfieldTotal + depotTotal);

        return {
            count: scoped.length,
            settledCount,
            unsettledCount,
            grossSubtotal,
            groceryTax,
            localGroceryTax,
            countyTransitGroceryTax,
            generalTax,
            totalTax,
            grossTotal,
            totalRefunds,
            cardSettled,
            counterCash,
            openDeposits,
            unpaidBalance,
            northfieldTotal,
            depotTotal,
            rows,
        };
    }, [orders, range, store]);

    const floatVal = Number.parseFloat(openingFloat) || 0;
    const expectedDrawer = round2(floatVal + report.counterCash);
    const countedVal = Number.parseFloat(countedCash);
    const hasCounted = countedCash.trim() !== '' && Number.isFinite(countedVal);
    const variance = hasCounted ? round2(countedVal - expectedDrawer) : 0;

    const handleExportCsv = () => {
        const headers = [
            'Date',
            'Order #',
            'Store',
            'Customer',
            'Status',
            'Subtotal (Settled)',
            'Local Municipal Grocery Tax (1.00%)',
            'Transit (NITA) Grocery Tax (1.50%, 1.25% before Aug 1, 2026)',
            'Total Grocery Tax (2.50% from Aug 1, 2026; 2.25% before)',
            'Prepared/General Tax (10.25%)',
            'Refunded',
            'Net Collected',
            'Unpaid Balance',
            'Payment Status',
        ];
        const csvLines = [
            headers.map(csvCell).join(','),
            ...report.rows.map(r =>
                [
                    r.date,
                    r.orderNumber,
                    r.store,
                    r.customer,
                    r.status,
                    r.subtotal.toFixed(2),
                    r.localGroceryTax.toFixed(2),
                    r.countyGroceryTax.toFixed(2),
                    r.groceryTax.toFixed(2),
                    r.generalTax.toFixed(2),
                    r.refunded.toFixed(2),
                    r.collected.toFixed(2),
                    r.unpaid.toFixed(2),
                    r.paymentStatus,
                ]
                    .map(csvCell)
                    .join(',')
            ),
        ];
        const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `hofherr-closeout-${range}-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const handleExportJournalCsv = () => {
        const todayStr = new Date().toISOString().slice(0, 10);
        const journalNo = `HMC-${todayStr.replace(/-/g, '')}-${store.toUpperCase()}`;
        const locLabel =
            store === 'butcher'
                ? 'Northfield Butcher Shop'
                : store === 'depot'
                  ? 'Winnetka Depot'
                  : 'All Locations';
        const headers = ['JournalNo', 'JournalDate', 'AccountName', 'Debits', 'Credits', 'Description', 'Location'];
        const entries: [string, string, string, string, string, string, string][] = [
            [
                journalNo,
                todayStr,
                'Stripe Clearing (Card Payouts)',
                report.cardSettled.toFixed(2),
                '0.00',
                `Stripe card settlements (${range})`,
                locLabel,
            ],
            [
                journalNo,
                todayStr,
                'Undeposited Counter Cash / Gift Card',
                report.counterCash.toFixed(2),
                '0.00',
                `Counter cash & gift card tenders (${range})`,
                locLabel,
            ],
            ...(report.totalRefunds > 0
                ? [
                      [
                          journalNo,
                          todayStr,
                          'Sales Refunds & Allowances',
                          report.totalRefunds.toFixed(2),
                          '0.00',
                          `Customer refunds issued (${range})`,
                          locLabel,
                      ] as [string, string, string, string, string, string, string],
                  ]
                : []),
            [
                journalNo,
                todayStr,
                'Butcher & Grocery Sales Income',
                '0.00',
                report.grossSubtotal.toFixed(2),
                `Settled merchandise & cuts subtotal (${report.settledCount} orders)`,
                locLabel,
            ],
            [
                journalNo,
                todayStr,
                'Sales Tax Payable — IL ST-1/ST-2 (Municipal Local Grocery 1.00%)',
                '0.00',
                report.localGroceryTax.toFixed(2),
                'Municipal local grocery tax (1.00% — verify ST-1/ST-2 grocery line)',
                locLabel,
            ],
            [
                journalNo,
                todayStr,
                'Sales Tax Payable — IL ST-1/ST-2 (RTA/NITA Transit Grocery 1.50%)',
                '0.00',
                report.countyTransitGroceryTax.toFixed(2),
                'RTA / NITA transit grocery tax (1.50% eff. Aug 1, 2026)',
                locLabel,
            ],
            [
                journalNo,
                todayStr,
                'Sales Tax Payable — IL ST-1 Line 4a/5a (Prepared 10.25%)',
                '0.00',
                report.generalTax.toFixed(2),
                'Prepared foods & general merchandise tax (10.25%)',
                locLabel,
            ],
        ];
        const csvLines = [headers.map(csvCell).join(','), ...entries.map(r => r.map(csvCell).join(','))];
        const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `hofherr-qb-xero-journal-${range}-${todayStr}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const handleLogCloseOut = async () => {
        if (saving) return;
        setSaving(true);
        setSavedMsg(null);
        try {
            const res = await fetch('/api/admin/staff-audit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'log_closeout',
                    store,
                    range,
                    summary: `Settled: ${report.settledCount} (${money(report.grossTotal)}) · Open Deposits: ${money(report.openDeposits)} (${report.unsettledCount} open) · Tax Collected: ${money(report.totalTax)} · Expected Drawer: ${money(expectedDrawer)}${hasCounted ? ` · Counted: ${money(countedVal)} (${variance >= 0 ? '+' : ''}${money(variance)})` : ''}`,
                }),
            });
            if (res.ok) {
                setSavedMsg('✓ Close-out & cash drawer count saved to Staff Audit Log.');
            }
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className={styles.wrap}>
            <div className={styles.toolbar}>
                <div className={styles.pillGroup} role="group" aria-label="Date range">
                    {(['today', 'week', 'all'] as const).map(r => (
                        <button
                            key={r}
                            type="button"
                            className={`${styles.pill} ${range === r ? styles.pillActive : ''}`}
                            onClick={() => setRange(r)}
                        >
                            {r === 'today' ? 'Today' : r === 'week' ? 'Last 7 Days' : 'All Time'}
                        </button>
                    ))}
                </div>
                <div className={styles.pillGroup} role="group" aria-label="Store filter">
                    {(['all', 'butcher', 'depot'] as const).map(s => (
                        <button
                            key={s}
                            type="button"
                            className={`${styles.pill} ${store === s ? styles.pillActive : ''}`}
                            onClick={() => setStore(s)}
                        >
                            {s === 'all' ? 'All Stores' : s === 'butcher' ? 'Northfield Shop' : 'Winnetka Depot'}
                        </button>
                    ))}
                </div>
                <button type="button" className={styles.exportBtn} onClick={handleExportCsv}>
                    📥 Export Accounting CSV
                </button>
                <button type="button" className={styles.exportBtn} onClick={handleExportJournalCsv}>
                    📒 QuickBooks / Xero Journal
                </button>
            </div>

            <div className={styles.kpiGrid}>
                <div className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Net Settled Sales ({report.settledCount} paid)</span>
                    <span className={styles.kpiVal}>{money(report.grossTotal)}</span>
                    <span className={styles.kpiSub}>
                        {report.totalRefunds > 0
                            ? `After −${money(report.totalRefunds)} refunded`
                            : report.unsettledCount > 0
                              ? `${report.unsettledCount} open (${money(report.openDeposits)} deposits · ${money(report.unpaidBalance)} unpaid)`
                              : `Subtotal ${money(report.grossSubtotal)}`}
                    </span>
                </div>
                <div className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Sales Tax Collected</span>
                    <span className={styles.kpiVal}>{money(report.totalTax)}</span>
                    <span className={styles.kpiSub}>
                        2.50% Grocery: {money(report.groceryTax)} · 10.25% Prep: {money(report.generalTax)}
                    </span>
                </div>
                <div className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Card Settled</span>
                    <span className={styles.kpiVal}>{money(report.cardSettled)}</span>
                    <span className={styles.kpiSub}>
                        {report.openDeposits > 0
                            ? `+ ${money(report.openDeposits)} open deposits (not yet settled)`
                            : 'Captured Stripe charges only'}
                    </span>
                </div>
                <div className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Counter Cash / Split</span>
                    <span className={styles.kpiVal}>{money(report.counterCash)}</span>
                    <span className={styles.kpiSub}>Collected at register</span>
                </div>
            </div>

            <div className={styles.splitGrid}>
                <section className={styles.card} aria-labelledby="store-tax-heading">
                    <h2 id="store-tax-heading" className={styles.cardTitle}>
                        🏪 Sales &amp; Illinois IDOR ST-1 / ST-2 Tax Mapping
                    </h2>
                    <div className={styles.lineRow}>
                        <span>ST-2 Site 1 · Northfield Butcher (300 Happ Rd)</span>
                        <strong>{money(report.northfieldTotal)}</strong>
                    </div>
                    <div className={styles.lineRow}>
                        <span>ST-2 Site 2 · Winnetka Depot (754 Elm St)</span>
                        <strong>{money(report.depotTotal)}</strong>
                    </div>
                    <div className={styles.lineRow}>
                        <span>ST-1 / ST-2 · Municipal Local Grocery Tax (1.00%)</span>
                        <strong>{money(report.localGroceryTax)}</strong>
                    </div>
                    <div className={styles.lineRow}>
                        <span>ST-1 / ST-2 · RTA / NITA Transit Grocery Tax (1.50%)</span>
                        <strong>{money(report.countyTransitGroceryTax)}</strong>
                    </div>
                    <div className={styles.lineRow}>
                        <span>ST-1 Line 4a/5a · Prepared Foods &amp; General (10.25%)</span>
                        <strong>{money(report.generalTax)}</strong>
                    </div>
                    {report.totalRefunds > 0 && (
                        <div className={styles.lineRow}>
                            <span>Refunds Issued</span>
                            <strong>−{money(report.totalRefunds)}</strong>
                        </div>
                    )}
                    <div className={`${styles.lineRow} ${styles.lineRowStrong}`}>
                        <span>Total Tax Liability</span>
                        <span>{money(report.totalTax)}</span>
                    </div>
                </section>

                <section className={styles.card} aria-labelledby="cash-drawer-heading">
                    <h2 id="cash-drawer-heading" className={styles.cardTitle}>
                        💵 End-of-Day Cash Drawer Count
                    </h2>
                    <div className={styles.drawerForm}>
                        <label className={styles.fieldRow}>
                            <span>Opening Cash Drawer Float ($)</span>
                            <input
                                type="text"
                                inputMode="decimal"
                                className={styles.input}
                                value={openingFloat}
                                onChange={e => setOpeningFloat(e.target.value)}
                            />
                        </label>
                        <div className={styles.lineRow}>
                            <span>Expected Cash in Drawer (Float + Counter Cash)</span>
                            <strong>{money(expectedDrawer)}</strong>
                        </div>
                        <label className={styles.fieldRow}>
                            <span>Actual Counted Drawer ($)</span>
                            <input
                                type="text"
                                inputMode="decimal"
                                className={styles.input}
                                placeholder="0.00"
                                value={countedCash}
                                onChange={e => setCountedCash(e.target.value)}
                            />
                        </label>
                        {hasCounted && (
                            <div className={styles.lineRow}>
                                <span>Over / Short Variance</span>
                                <span className={Math.abs(variance) < 0.01 ? styles.varianceOk : styles.varianceWarn}>
                                    {Math.abs(variance) < 0.01
                                        ? '✓ $0.00 Balanced'
                                        : `${variance > 0 ? '+' : '−'}${money(Math.abs(variance))}`}
                                </span>
                            </div>
                        )}
                        <button
                            type="button"
                            className={styles.saveBtn}
                            disabled={saving}
                            onClick={() => void handleLogCloseOut()}
                        >
                            {saving ? 'Logging Close-Out…' : '💾 Log End-of-Day Close-Out'}
                        </button>
                        {savedMsg && <span className={styles.varianceOk}>{savedMsg}</span>}
                    </div>
                </section>
            </div>

            <PackingListPanel orders={orders} storeFilter={store} />
            <PickupScheduleControl />
        </div>
    );
}

'use client';

import { useMemo, useState } from 'react';
import { computeOrderTax } from '@/lib/tax';
import { estimateStandardLb, isWeightedPrice, round2 } from '@/app/online-orders/storefrontData';
import styles from './CloseOutPanel.module.css';

export interface CloseOutOrder {
    _id: string;
    orderNumber: string;
    customer: { name: string; email: string; phone?: string };
    total: number;
    status: string;
    createdAt: string;
    items: { name: string; qty?: number; quantity?: number; price?: number | string }[];
    metadata?: { store_id?: string };
    balancePayment?: {
        status?: string;
        amountCents?: number;
        finalTotalCents?: number;
        splitCashCents?: number;
        splitMethod?: string;
    };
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
            const storeId = o.metadata?.store_id === 'depot' ? 'depot' : 'butcher';
            if (store !== 'all' && storeId !== store) return false;
            const ts = new Date(o.createdAt).getTime();
            if (range === 'today' && ts < startOfToday) return false;
            if (range === 'week' && ts < sevenDaysAgo) return false;
            return true;
        });

        let grossSubtotal = 0;
        let groceryTax = 0;
        let generalTax = 0;
        let cardSettled = 0;
        let counterCash = 0;
        let northfieldTotal = 0;
        let depotTotal = 0;

        const rows = scoped.map(o => {
            const storeId = o.metadata?.store_id === 'depot' ? 'depot' : 'butcher';
            const lineAmounts = (o.items || []).map(it => {
                const unit = parseNum(it.price);
                const qty = it.qty ?? it.quantity ?? 1;
                const mult = isWeightedPrice(String(it.price ?? '')) ? estimateStandardLb(it.name) : 1;
                return { name: it.name, amount: round2(unit * mult * qty) };
            });
            const estSub = round2(lineAmounts.reduce((s, l) => s + l.amount, 0));
            const taxBreak = computeOrderTax(lineAmounts, storeId);
            const gTax = taxBreak.buckets.find(b => b.category === 'grocery')?.tax ?? 0;
            const genTax = taxBreak.buckets.find(b => b.category === 'general')?.tax ?? 0;
            const finalTotal =
                typeof o.balancePayment?.finalTotalCents === 'number' && o.balancePayment.finalTotalCents > 0
                    ? round2(o.balancePayment.finalTotalCents / 100)
                    : round2(estSub + taxBreak.tax);

            grossSubtotal = round2(grossSubtotal + estSub);
            groceryTax = round2(groceryTax + gTax);
            generalTax = round2(generalTax + genTax);

            const splitCash =
                typeof o.balancePayment?.splitCashCents === 'number'
                    ? round2(o.balancePayment.splitCashCents / 100)
                    : 0;
            if (o.balancePayment?.status === 'counter') {
                counterCash = round2(counterCash + finalTotal);
            } else {
                counterCash = round2(counterCash + splitCash);
                cardSettled = round2(cardSettled + Math.max(0, finalTotal - splitCash));
            }

            if (storeId === 'depot') depotTotal = round2(depotTotal + finalTotal);
            else northfieldTotal = round2(northfieldTotal + finalTotal);

            return {
                date: new Date(o.createdAt).toISOString().slice(0, 10),
                orderNumber: o.orderNumber || o._id.slice(-6).toUpperCase(),
                store: storeId === 'depot' ? 'The Depot (Winnetka)' : 'Butcher Shop (Northfield)',
                customer: o.customer?.name || 'Guest',
                status: o.status,
                subtotal: estSub,
                groceryTax: gTax,
                generalTax: genTax,
                total: finalTotal,
                paymentStatus: o.balancePayment?.status || 'open',
            };
        });

        const totalTax = round2(groceryTax + generalTax);
        const grossTotal = round2(grossSubtotal + totalTax);

        return {
            count: scoped.length,
            grossSubtotal,
            groceryTax,
            generalTax,
            totalTax,
            grossTotal,
            cardSettled,
            counterCash,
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
            'Subtotal',
            'Grocery Tax (2.25%)',
            'Prepared/General Tax (10.25%)',
            'Total',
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
                    r.groceryTax.toFixed(2),
                    r.generalTax.toFixed(2),
                    r.total.toFixed(2),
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
                    summary: `Orders: ${report.count} · Gross: ${money(report.grossTotal)} · Tax (2.25%/10.25%): ${money(report.totalTax)} · Expected Drawer: ${money(expectedDrawer)}${hasCounted ? ` · Counted: ${money(countedVal)} (${variance >= 0 ? '+' : ''}${money(variance)})` : ''}`,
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
            </div>

            <div className={styles.kpiGrid}>
                <div className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Gross Sales ({report.count} orders)</span>
                    <span className={styles.kpiVal}>{money(report.grossTotal)}</span>
                    <span className={styles.kpiSub}>Subtotal {money(report.grossSubtotal)}</span>
                </div>
                <div className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Sales Tax Collected</span>
                    <span className={styles.kpiVal}>{money(report.totalTax)}</span>
                    <span className={styles.kpiSub}>
                        2.25% Grocery: {money(report.groceryTax)} · 10.25% Prep: {money(report.generalTax)}
                    </span>
                </div>
                <div className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Card / Online Volume</span>
                    <span className={styles.kpiVal}>{money(report.cardSettled)}</span>
                    <span className={styles.kpiSub}>Stripe deposits &amp; saved-card charges</span>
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
                        🏪 Sales &amp; Tax Summary by Store
                    </h2>
                    <div className={styles.lineRow}>
                        <span>The Butcher Shop (300 Happ Rd, Northfield)</span>
                        <strong>{money(report.northfieldTotal)}</strong>
                    </div>
                    <div className={styles.lineRow}>
                        <span>The Depot (754 Elm St, Winnetka)</span>
                        <strong>{money(report.depotTotal)}</strong>
                    </div>
                    <div className={styles.lineRow}>
                        <span>Illinois Qualifying Groceries Tax (2.25%)</span>
                        <strong>{money(report.groceryTax)}</strong>
                    </div>
                    <div className={styles.lineRow}>
                        <span>Prepared Foods &amp; General Tax (10.25%)</span>
                        <strong>{money(report.generalTax)}</strong>
                    </div>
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
        </div>
    );
}

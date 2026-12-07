'use client';

import { useMemo, useState } from 'react';
import {
    WEIGHT_TOLERANCE,
    estimateStandardLb,
    formatPounds,
    getDepositSummary,
    isWeightedPrice,
    round2,
} from '@/app/online-orders/storefrontData';
import { computeOrderTax } from '@/lib/tax';
import styles from './weigh-panel.module.css';

interface OrderItemInput {
    name?: string;
    price?: string | number;
    qty?: number;
    quantity?: number;
    note?: string;
}

interface WeighAtPickupPanelProps {
    orderNumber: string;
    storeName: string;
    /** 'butcher' | 'depot' — decides which location's sales tax rates apply. Falls back to storeName. */
    storeId?: string;
    status: string;
    items: OrderItemInput[];
    orderNote?: string;
    /** Real order id. When set with cardOnFile, "Charge" bills the card saved at checkout. */
    orderId?: string;
    cardOnFile?: boolean;
    balancePayment?: { status?: string; failureMessage?: string };
    initialWeights?: Record<string, string>;
    onSaveWeightAndReady?: (weights: Record<string, string>, finalTotal: number) => Promise<void> | void;
    onStartCutting?: () => void;
    onMarkReady: () => void;
    onCompleteOrder: () => void;
}

type ChargeState = { phase: 'idle' } | { phase: 'working' } | { phase: 'failed'; message: string };

/** Localhost only: force a card result so each failure can be checked on the dashboard. */
const TEST_CARD_OPTIONS = [
    { value: '', label: 'Saved card (real result)' },
    { value: 'success', label: 'Approved' },
    { value: 'card_declined', label: 'Declined' },
    { value: 'insufficient_funds', label: 'Insufficient funds' },
    { value: 'expired_card', label: 'Expired card' },
    { value: 'authentication_required', label: 'Needs 3D Secure' },
];

const IS_DEV = process.env.NODE_ENV === 'development';
const DEFAULT_FAILURE = 'The card was not charged. Try again, or take payment at the counter.';

function parsePriceNumber(raw?: string | number): number {
    if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
    if (!raw) return 0;
    const match = String(raw).match(/(\d+(?:\.\d+)?)/);
    return match ? Number.parseFloat(match[1]) : 0;
}

const money = (n: number) => `$${n.toFixed(2)}`;

function escHtml(raw: string): string {
    return raw
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export default function WeighAtPickupPanel({
    orderNumber,
    storeName,
    storeId,
    status,
    items,
    orderNote,
    orderId,
    cardOnFile = false,
    balancePayment,
    initialWeights,
    onSaveWeightAndReady,
    onStartCutting,
    onMarkReady,
    onCompleteOrder,
}: WeighAtPickupPanelProps) {
    const [weights, setWeights] = useState<Record<string, string>>(() => initialWeights || {});
    const [savingWeight, setSavingWeight] = useState(false);
    const [charge, setCharge] = useState<ChargeState>(() =>
        balancePayment?.status === 'failed'
            ? { phase: 'failed', message: balancePayment.failureMessage || DEFAULT_FAILURE }
            : { phase: 'idle' }
    );
    const [testCard, setTestCard] = useState('');

    const placed = status === 'pending' || status === 'paid';
    const ready = status === 'ready_paid' || status === 'ready_pending';
    const completed = status === 'completed';

    const summary = useMemo(() => {
        const weightedLines: {
            key: string;
            name: string;
            qty: number;
            note?: string;
            pricePerLb: number;
            orderedLb: number;
            maxLb: number;
            estimate: number;
            actual: number | null;
            billedLb: number;
            finalPrice: number;
            over: boolean;
        }[] = [];
        const fixedLines: {
            key: string;
            name: string;
            qty: number;
            note?: string;
            price: number;
        }[] = [];

        items.forEach((item, idx) => {
            const name = item.name || `Item ${idx + 1}`;
            const qty = item.qty ?? item.quantity ?? 1;
            const priceStr = String(item.price ?? '');
            const unit = parsePriceNumber(item.price);
            const key = `${idx}-${name}`;
            if (isWeightedPrice(priceStr) && unit > 0) {
                const stdLb = estimateStandardLb(name);
                const orderedLb = round2(qty * stdLb);
                const maxLb = round2(orderedLb * (1 + WEIGHT_TOLERANCE));
                const estimate = round2(orderedLb * unit);
                const actualParsed = Number.parseFloat(weights[key] ?? '');
                const actual = actualParsed > 0 ? actualParsed : null;
                const billedLb = actual !== null ? Math.min(actual, maxLb) : 0;
                const finalPrice = actual !== null ? round2(billedLb * unit) : 0;
                weightedLines.push({
                    key,
                    name,
                    qty,
                    note: item.note,
                    pricePerLb: unit,
                    orderedLb,
                    maxLb,
                    estimate,
                    actual,
                    billedLb,
                    finalPrice,
                    over: actual !== null && actual > maxLb,
                });
            } else {
                fixedLines.push({
                    key,
                    name,
                    qty,
                    note: item.note,
                    price: round2(unit * qty),
                });
            }
        });

        const fixedTotal = round2(fixedLines.reduce((s, f) => s + f.price, 0));
        const estTotal = round2(weightedLines.reduce((s, w) => s + w.estimate, 0) + fixedTotal);
        const depositInfo = getDepositSummary(estTotal);
        const weighedCount = weightedLines.filter(w => w.actual !== null).length;
        const allWeighed =
            weightedLines.length === 0 || weighedCount === weightedLines.length;
        const finalTotal = round2(
            weightedLines.reduce((s, w) => s + (w.actual !== null ? w.finalPrice : w.estimate), 0) +
                fixedTotal
        );
        // Illinois sales tax is per item and per pickup location (groceries vs prepared food & other items),
        // calculated on the final weighed amounts.
        const taxStore = storeId || (/depot|winnetka/i.test(storeName) ? 'depot' : 'butcher');
        const fixedTaxLines = fixedLines.map(f => ({ name: f.name, amount: f.price }));
        const finalTaxBreakdown = computeOrderTax(
            [
                ...weightedLines.map(w => ({ name: w.name, amount: w.actual !== null ? w.finalPrice : w.estimate })),
                ...fixedTaxLines,
            ],
            taxStore
        );
        const estTaxBreakdown = computeOrderTax(
            [...weightedLines.map(w => ({ name: w.name, amount: w.estimate })), ...fixedTaxLines],
            taxStore
        );
        const finalTax = finalTaxBreakdown.tax;
        const finalTotalWithTax = round2(finalTotal + finalTax);
        const estTax = estTaxBreakdown.tax;
        const estTotalWithTax = round2(estTotal + estTax);
        const finalBalance = round2(finalTotalWithTax - depositInfo.deposit);
        const estBalanceWithTax = round2(Math.max(0, estTotalWithTax - depositInfo.deposit));
        const anyOver = weightedLines.some(w => w.over);

        return {
            weightedLines,
            fixedLines,
            estTotal,
            estTax,
            estTotalWithTax,
            depositInfo,
            weighedCount,
            allWeighed,
            finalTotal,
            finalTax,
            finalTaxBreakdown,
            estTaxBreakdown,
            finalTotalWithTax,
            finalBalance,
            estBalanceWithTax,
            anyOver,
        };
    }, [items, weights, storeId, storeName]);

    if (items.length === 0) return null;

    const weighed = ready && summary.allWeighed && summary.weightedLines.length > 0;
    const refundDue = weighed && summary.finalBalance < 0;
    const balanceLabel = money(Math.abs(summary.finalBalance));

    // Orders placed with a card are settled through Stripe; pay-at-store and demo orders are not
    const hasSavedCard = Boolean(orderId) && cardOnFile;
    const needsWeights = hasSavedCard && !summary.allWeighed;
    const chargeFailed = charge.phase === 'failed';
    const chargeWorking = charge.phase === 'working';

    const settleBalance = async (action: 'charge' | 'counter') => {
        if (!orderId) return;
        setCharge({ phase: 'working' });
        try {
            const res = await fetch('/api/admin/charge-balance', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    orderId,
                    finalTotal: summary.finalTotalWithTax,
                    action,
                    ...(IS_DEV && testCard ? { testCard } : {}),
                }),
            });
            if (!res.ok) {
                const errData: { outcome?: string; message?: string; error?: string } = await res
                    .json()
                    .catch(() => ({}));
                if (errData.outcome === 'already_settled') {
                    setCharge({ phase: 'idle' });
                    onCompleteOrder();
                    return;
                }
                setCharge({ phase: 'failed', message: errData.message || errData.error || DEFAULT_FAILURE });
                return;
            }
            const data: { success?: boolean; outcome?: string; message?: string; error?: string } = await res
                .json()
                .catch(() => ({}));
            if (data.success || data.outcome === 'already_settled') {
                setCharge({ phase: 'idle' });
                onCompleteOrder();
                return;
            }
            setCharge({ phase: 'failed', message: data.message || data.error || DEFAULT_FAILURE });
        } catch {
            setCharge({ phase: 'failed', message: 'Could not reach the server. Check the connection and try again.' });
        }
    };

    const completeLabel = summary.allWeighed
        ? `✓ ${refundDue ? 'Refund' : 'Charge'} ${balanceLabel} · Complete`
        : '✓ Complete Order';
    let primaryLabel = completeLabel;
    if (chargeWorking) primaryLabel = 'Charging card…';
    else if (chargeFailed) primaryLabel = `↻ Try Card Again · ${balanceLabel}`;

    let readyNote = 'Enter counter scale weights above if needed, or click to mark complete.';
    if (needsWeights) readyNote = 'Enter every scale weight above to charge the card on file.';
    else if (summary.anyOver)
        readyNote = 'One item exceeded its +5% max cap, so it bills at the max and the extra is on us.';
    else if (summary.allWeighed) readyNote = 'Weighed & ready — click to confirm pickup and close ticket.';

    const handlePrintCounterReceipt = () => {
        const win = window.open('', '_blank', 'width=420,height=720');
        if (!win) return;
        const nowStr = new Date().toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
        });
        const isFinal = weighed || completed;
        const sub = isFinal ? summary.finalTotal : summary.estTotal;
        const taxBuckets = (isFinal ? summary.finalTaxBreakdown : summary.estTaxBreakdown).buckets;
        const taxRows =
            taxBuckets.length > 0
                ? taxBuckets
                      .map(
                          b =>
                              `<tr><td>${escHtml(b.label)}<div class="sub">on ${money(b.base)}</div></td><td class="num">${money(b.tax)}</td></tr>`
                      )
                      .join('')
                : `<tr><td>Sales tax</td><td class="num">${money(0)}</td></tr>`;
        const grand = isFinal ? summary.finalTotalWithTax : summary.estTotalWithTax;
        const bal = isFinal ? summary.finalBalance : summary.estBalanceWithTax;

        const weightedRows = summary.weightedLines
            .map(line => {
                const wtText =
                    line.actual !== null
                        ? `Net wt ${line.billedLb.toFixed(2)} lb @ ${money(line.pricePerLb)}/lb${
                              line.over ? ` (actual ${line.actual.toFixed(2)} lb · capped at +5% max)` : ''
                          }`
                        : `Est. ${line.orderedLb.toFixed(2)} lb @ ${money(line.pricePerLb)}/lb`;
                const priceText = line.actual !== null ? money(line.finalPrice) : `~${money(line.estimate)}`;
                return `<tr>
                    <td>
                        <strong>${line.qty}× ${escHtml(line.name)}</strong>
                        <div class="sub">${escHtml(wtText)}</div>
                        ${line.note ? `<div class="sub">Note: ${escHtml(line.note)}</div>` : ''}
                    </td>
                    <td class="num">${priceText}</td>
                </tr>`;
            })
            .join('');

        const fixedRows = summary.fixedLines
            .map(
                f => `<tr>
                    <td>
                        <strong>${f.qty}× ${escHtml(f.name)}</strong>
                        <div class="sub">Fixed price</div>
                        ${f.note ? `<div class="sub">Note: ${escHtml(f.note)}</div>` : ''}
                    </td>
                    <td class="num">${money(f.price)}</td>
                </tr>`
            )
            .join('');

        const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Hofherr Counter Receipt #${escHtml(orderNumber)}</title>
<style>
  @page { margin: 8mm; }
  body { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: #111; max-width: 340px; margin: 0 auto; padding: 12px; font-size: 12px; line-height: 1.45; }
  h1 { font-size: 16px; margin: 0 0 2px; letter-spacing: 0.06em; text-transform: uppercase; text-align: center; }
  .center { text-align: center; }
  .muted { color: #555; font-size: 11px; }
  hr { border: none; border-top: 1px dashed #333; margin: 10px 0; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 4px 0; vertical-align: top; }
  .num { text-align: right; white-space: nowrap; font-weight: 700; }
  .sub { font-size: 10.5px; color: #444; }
  .totRow td { font-weight: 800; font-size: 13px; padding-top: 6px; }
  .cert { margin-top: 12px; padding: 8px; border: 1px solid #222; font-size: 10px; line-height: 1.4; }
</style>
</head>
<body>
  <h1>Hofherr Meat Co.</h1>
  <div class="center muted">${escHtml(storeName)} · (847) 441-6328</div>
  <div class="center muted">Order #${escHtml(orderNumber)} · ${escHtml(nowStr)}</div>
  <div class="center"><strong>${isFinal ? 'FINAL SCALE RECEIPT' : 'ESTIMATE TICKET (NOT YET WEIGHED)'}</strong></div>
  <hr />
  <table>
    <tbody>
      ${weightedRows}
      ${fixedRows}
    </tbody>
  </table>
  <hr />
  <table>
    <tbody>
      <tr><td>${isFinal ? 'Weighed Subtotal' : 'Estimated Subtotal'}</td><td class="num">${money(sub)}</td></tr>
      ${taxRows}
      <tr class="totRow"><td>${isFinal ? 'Final Total' : 'Estimated Total'}</td><td class="num">${money(grand)}</td></tr>
      <tr><td>Butcher Counter Credit / Deposit Applied</td><td class="num">−${money(summary.depositInfo.deposit)}</td></tr>
      <tr class="totRow"><td>${bal < 0 ? 'Refund Due' : isFinal ? 'Final Balance Charged' : 'Est. Balance Due'}</td><td class="num">${money(Math.abs(bal))}</td></tr>
    </tbody>
  </table>
  <div class="cert">
    <strong>CERTIFIED SCALE WEIGHT RECEIPT</strong><br />
    All by-the-pound items weighed on an Illinois Dept. of Agriculture NTEP Legal-for-Trade certified counter scale. Net weight (packaging tare deducted), price/lb, sales tax by rate, counter credit applied, and final charge shown above.
  </div>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`;
        win.document.open();
        win.document.write(html);
        win.document.close();
    };

    return (
        <div className={styles.panel}>
            <div className={styles.grid}>
                <div className={styles.card}>
                    <div className={styles.cardHead}>
                        <span>
                            <strong>Order #{orderNumber}</strong> · {storeName}
                        </span>
                        <span className={`${styles.tag} ${completed || ready ? styles.tagReady : styles.tagProgress}`}>
                            {completed
                                ? 'Picked up · paid'
                                : ready
                                  ? weighed
                                      ? 'Weighed · ready to charge'
                                      : 'Ready · weigh at pickup'
                                  : 'In process · not final'}
                        </span>
                    </div>

                    <div className={styles.tableWrap}>
                        <table className={styles.table}>
                            <thead>
                                <tr>
                                    <th scope="col">Item</th>
                                    <th scope="col">Ordered</th>
                                    <th scope="col">Actual weight (lb)</th>
                                    <th scope="col">Price</th>
                                </tr>
                            </thead>
                            <tbody>
                                {summary.weightedLines.map(line => (
                                    <tr key={line.key}>
                                        <td>
                                            {line.qty} × {line.name}
                                            <span className={styles.rowNote}>{money(line.pricePerLb)}/lb</span>
                                            {line.note && <span className={styles.staffNote}>Note: {line.note}</span>}
                                        </td>
                                        <td>
                                            {formatPounds(line.orderedLb)}
                                            <span className={styles.rowNote}>max {formatPounds(line.maxLb)}</span>
                                        </td>
                                        <td>
                                            {placed ? (
                                                <span className={styles.pendingCell}>start cutting to weigh</span>
                                            ) : (
                                                <>
                                                    <input
                                                        className={`${styles.weightInput} ${
                                                            line.actual === null && !completed
                                                                ? styles.weightInputNeedsFill
                                                                : styles.weightInputFilled
                                                        }`}
                                                        inputMode="decimal"
                                                        aria-label={`Actual weight in pounds for ${line.name}`}
                                                        placeholder={line.orderedLb.toFixed(2)}
                                                        value={weights[line.key] ?? ''}
                                                        disabled={completed}
                                                        onChange={e =>
                                                            setWeights(prev => ({ ...prev, [line.key]: e.target.value }))
                                                        }
                                                    />
                                                    {line.over && (
                                                        <span className={styles.warn}>
                                                            Over max — bills at {formatPounds(line.maxLb)}, extra is on us.
                                                        </span>
                                                    )}
                                                </>
                                            )}
                                        </td>
                                        <td>
                                            {line.actual !== null ? (
                                                <>
                                                    <span className={styles.finalPrice}>{money(line.finalPrice)}</span>
                                                    <span className={styles.finalTag}>Final</span>
                                                </>
                                            ) : (
                                                <>
                                                    <span className={styles.estPrice}>≈ {money(line.estimate)}</span>
                                                    <span className={styles.estTag}>Estimate</span>
                                                </>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                                {summary.fixedLines.map(f => (
                                    <tr key={f.key}>
                                        <td>
                                            {f.qty} × {f.name}
                                            {f.note && <span className={styles.staffNote}>Note: {f.note}</span>}
                                        </td>
                                        <td>{f.qty}</td>
                                        <td>
                                            <span className={styles.rowNote}>fixed · no weighing</span>
                                        </td>
                                        <td>
                                            <span className={styles.finalPrice}>{money(f.price)}</span>
                                            <span className={styles.finalTag}>Fixed</span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {orderNote && orderNote.trim() && (
                        <div className={styles.butcherNoteBox}>
                            <strong>🔪 Butcher Note:</strong> {orderNote}
                        </div>
                    )}
                </div>

                <aside className={styles.card} aria-label="Payment and scale balance">
                    <div className={styles.kicker}>
                        {weighed || completed ? 'Payment · final' : 'Payment · not final yet'}
                    </div>
                    <div className={styles.row}>
                        <span>{weighed || completed ? 'Weighed subtotal' : 'Estimated subtotal'}</span>
                        <span>{weighed || completed ? money(summary.finalTotal) : `≈ ${money(summary.estTotal)}`}</span>
                    </div>
                    {(weighed || completed ? summary.finalTaxBreakdown : summary.estTaxBreakdown).buckets.map(b => (
                        <div className={styles.row} key={b.category}>
                            <span>{b.label}</span>
                            <span>{weighed || completed ? money(b.tax) : `≈ ${money(b.tax)}`}</span>
                        </div>
                    ))}
                    <div className={styles.row}>
                        <span>{weighed || completed ? 'Final total' : 'Estimated total'}</span>
                        <span>
                            {weighed || completed
                                ? money(summary.finalTotalWithTax)
                                : `≈ ${money(summary.estTotalWithTax)}`}
                        </span>
                    </div>
                    <div className={styles.row}>
                        <span>Butcher Counter Credit</span>
                        <span>− {money(summary.depositInfo.deposit)}</span>
                    </div>
                    <hr className={styles.rule} />
                    <div className={styles.row}>
                        <strong>
                            {weighed || completed
                                ? refundDue
                                    ? 'Refund due'
                                    : 'Balance to charge'
                                : 'Estimated balance'}
                        </strong>
                        {weighed || completed ? (
                            <span className={styles.bigFinal}>{balanceLabel}</span>
                        ) : (
                            <span className={styles.bigEst}>≈ {money(summary.estBalanceWithTax)}</span>
                        )}
                    </div>

                    {completed ? (
                        <>
                            <div className={styles.completeBadge} role="status">
                                ✓ Order Complete
                            </div>
                            <p className={`${styles.note} ${styles.noteOk}`}>
                                ✓ {refundDue ? 'Refunded' : 'Charged'} {balanceLabel}. Picked up &amp; logged.
                            </p>
                        </>
                    ) : ready ? (
                        <>
                            {IS_DEV && hasSavedCard && (
                                <label className={styles.testCardRow}>
                                    <span>Test card result (localhost only)</span>
                                    <select
                                        className={styles.testCardSelect}
                                        value={testCard}
                                        onChange={e => setTestCard(e.target.value)}
                                    >
                                        {TEST_CARD_OPTIONS.map(opt => (
                                            <option key={opt.value} value={opt.value}>
                                                {opt.label}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            )}
                            {charge.phase === 'failed' && (
                                <div className={styles.failBox} role="alert">
                                    <strong>Card not charged</strong>
                                    <span>{charge.message}</span>
                                </div>
                            )}
                            <button
                                type="button"
                                className={styles.primaryBtn}
                                disabled={chargeWorking || needsWeights || savingWeight}
                                onClick={hasSavedCard ? () => settleBalance('charge') : onCompleteOrder}
                            >
                                {primaryLabel}
                            </button>
                            {onSaveWeightAndReady && !needsWeights && (
                                <button
                                    type="button"
                                    className={styles.printReceiptBtn}
                                    disabled={chargeWorking || savingWeight}
                                    onClick={async () => {
                                        setSavingWeight(true);
                                        try {
                                            await onSaveWeightAndReady(weights, summary.finalTotalWithTax);
                                        } finally {
                                            setSavingWeight(false);
                                        }
                                    }}
                                >
                                    {savingWeight ? 'Saving Weight…' : '💾 Save Weight & Mark Ready (Pay Later)'}
                                </button>
                            )}
                            {chargeFailed && (
                                <button
                                    type="button"
                                    className={styles.printReceiptBtn}
                                    disabled={chargeWorking}
                                    onClick={() => settleBalance('counter')}
                                >
                                    ✓ Paid at Counter · Complete
                                </button>
                            )}
                            <p className={styles.note}>{readyNote}</p>
                        </>
                    ) : placed && onStartCutting ? (
                        <>
                            <button type="button" className={styles.primaryBtn} onClick={onStartCutting}>
                                🔪 Start Cutting
                            </button>
                            <p className={styles.note}>
                                Moves ticket to Step 2 (Cutting) so staff can pack &amp; trim before marking ready.
                            </p>
                        </>
                    ) : (
                        <>
                            <button
                                type="button"
                                className={styles.primaryBtn}
                                disabled={needsWeights || savingWeight}
                                onClick={async () => {
                                    if (onSaveWeightAndReady) {
                                        setSavingWeight(true);
                                        try {
                                            await onSaveWeightAndReady(weights, summary.finalTotalWithTax);
                                        } finally {
                                            setSavingWeight(false);
                                        }
                                    } else {
                                        onMarkReady();
                                    }
                                }}
                            >
                                {savingWeight ? 'Saving Weight & Marking Ready…' : '📦 Save Weight & Mark Ready for Pickup'}
                            </button>
                            {needsWeights && (
                                <button
                                    type="button"
                                    className={styles.printReceiptBtn}
                                    disabled={savingWeight}
                                    onClick={onMarkReady}
                                >
                                    ⚖️ Weigh When Customer Gets Here · Mark Ready
                                </button>
                            )}
                            <p className={styles.note}>
                                {needsWeights
                                    ? 'Enter scale weights above to lock in the final price now, or mark ready to weigh when the customer arrives.'
                                    : 'Weights entered — saves final price and notifies the customer their order is ready.'}
                            </p>
                        </>
                    )}
                    <button
                        type="button"
                        className={styles.printReceiptBtn}
                        onClick={handlePrintCounterReceipt}
                    >
                        🖨️ Print Scale Receipt
                    </button>
                </aside>
            </div>
        </div>
    );
}


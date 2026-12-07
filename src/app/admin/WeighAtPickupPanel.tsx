'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
    WEIGHT_TOLERANCE,
    estimateStandardLb,
    formatPounds,
    getDepositSummary,
    isWeightedPrice,
    round2,
} from '@/app/online-orders/storefrontData';
import { computeOrderTax } from '@/lib/tax';
import {
    connectHidScale,
    connectSerialScale,
    isWebHidSupported,
    isWebSerialSupported,
    parseScaleBarcode,
    type ScaleConnection,
    type ScaleReading,
} from '@/lib/scaleReader';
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
    const [activePadKey, setActivePadKey] = useState<string | null>(null);
    const [scaleConn, setScaleConn] = useState<ScaleConnection | null>(null);
    const [scaleReading, setScaleReading] = useState<ScaleReading | null>(null);
    const [scaleError, setScaleError] = useState<string | null>(null);
    const [barcodeInput, setBarcodeInput] = useState('');
    const [barcodeMode, setBarcodeMode] = useState<'price' | 'weight'>('price');
    const [barcodeFeedback, setBarcodeFeedback] = useState<string | null>(null);
    const [refundOpen, setRefundOpen] = useState(false);
    const [refundAmount, setRefundAmount] = useState('');
    const [refundReason, setRefundReason] = useState('');
    const [refundWorking, setRefundWorking] = useState(false);
    const [refundNotice, setRefundNotice] = useState<{ ok: boolean; text: string } | null>(null);
    const scaleConnRef = useRef<ScaleConnection | null>(null);
    const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

    useEffect(() => {
        return () => {
            void scaleConnRef.current?.disconnect();
        };
    }, []);

    const handleConnectScale = async (mode: 'serial' | 'hid') => {
        setScaleError(null);
        try {
            if (scaleConnRef.current) {
                await scaleConnRef.current.disconnect();
                scaleConnRef.current = null;
                setScaleConn(null);
            }
            const conn =
                mode === 'serial'
                    ? await connectSerialScale(
                          reading => setScaleReading(reading),
                          msg => setScaleError(msg)
                      )
                    : await connectHidScale(reading => setScaleReading(reading));
            scaleConnRef.current = conn;
            setScaleConn(conn);
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Could not connect to scale.';
            if (!/cancelled|canceled|No port selected|No USB HID/i.test(msg)) {
                setScaleError(msg);
            }
        }
    };

    const handleDisconnectScale = async () => {
        await scaleConnRef.current?.disconnect();
        scaleConnRef.current = null;
        setScaleConn(null);
        setScaleReading(null);
        setScaleError(null);
    };

    const handleBarcodeScan = () => {
        const raw = barcodeInput.trim();
        if (!raw) return;
        setScaleError(null);
        setBarcodeFeedback(null);

        const targetLine =
            summary.weightedLines.find(l => l.actual === null) ?? summary.weightedLines[0];
        if (!targetLine) return;

        const parsed = parseScaleBarcode(raw, barcodeMode, targetLine.pricePerLb);
        if (!parsed) {
            setScaleError(
                'Could not read scale barcode. Scan a 12-digit UPC-A (starts with 2) or 13-digit EAN-13 (starts with 02 / 2) meat scale sticker.'
            );
            return;
        }

        setWeights(prev => ({ ...prev, [targetLine.key]: parsed.pounds.toFixed(2) }));
        setBarcodeInput('');
        setBarcodeFeedback(
            parsed.mode === 'price'
                ? `✓ Scanned PLU ${parsed.plu} ($${parsed.embeddedValue.toFixed(2)}) → ${parsed.pounds.toFixed(2)} lb applied to ${targetLine.name}`
                : `✓ Scanned PLU ${parsed.plu} → ${parsed.pounds.toFixed(2)} lb applied to ${targetLine.name}`
        );
    };

    const handleRefundAction = async (action: 'partial_refund' | 'full_refund' | 'void') => {
        if (!orderId || refundWorking) return;
        if (action === 'partial_refund') {
            const parsed = Number.parseFloat(refundAmount);
            if (!Number.isFinite(parsed) || parsed <= 0) {
                setRefundNotice({ ok: false, text: 'Enter a partial refund amount greater than $0.00.' });
                return;
            }
        }
        setRefundWorking(true);
        setRefundNotice(null);
        try {
            const res = await fetch('/api/admin/refund-order', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    orderId,
                    action,
                    ...(action === 'partial_refund' ? { amountDollars: Number.parseFloat(refundAmount) } : {}),
                    reason: refundReason.trim(),
                }),
            });
            if (!res.ok) {
                const errData: { error?: string } = await res.json().catch(() => ({}));
                setRefundNotice({ ok: false, text: errData.error || 'Refund failed. Please try again.' });
                return;
            }
            const data: { success?: boolean; message?: string; error?: string } = await res
                .json()
                .catch(() => ({}));
            if (!data.success) {
                setRefundNotice({ ok: false, text: data.error || 'Refund failed. Please try again.' });
                return;
            }
            setRefundAmount('');
            setRefundReason('');
            setRefundNotice({ ok: true, text: data.message || 'Refund processed.' });
        } catch {
            setRefundNotice({ ok: false, text: 'Could not reach server. Please try again.' });
        } finally {
            setRefundWorking(false);
        }
    };

    const nudgeWeight = (lineKey: string, orderedLb: number, delta: number) => {
        setWeights(prev => {
            const parsed = Number.parseFloat(prev[lineKey] ?? '');
            const base = Number.isFinite(parsed) && parsed > 0 ? parsed : orderedLb;
            const next = Math.max(0.05, round2(base + delta));
            return { ...prev, [lineKey]: next.toFixed(2) };
        });
    };

    const pressPadKey = (key: string) => {
        if (!activePadKey) return;
        setWeights(prev => {
            const current = prev[activePadKey] ?? '';
            if (key === 'BACK') return { ...prev, [activePadKey]: current.slice(0, -1) };
            if (key === 'CLEAR') return { ...prev, [activePadKey]: '' };
            if (key === '.' && current.includes('.')) return prev;
            if (key === '.' && current === '') return { ...prev, [activePadKey]: '0.' };
            return { ...prev, [activePadKey]: `${current}${key}` };
        });
    };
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

    const handlePrintPackageLabels = () => {
        const win = window.open('', '_blank', 'width=480,height=640');
        if (!win) return;

        const now = new Date();
        const sellByDate = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
        const packedOn = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        const sellBy = sellByDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        const isDepot = storeId === 'depot' || storeName.toLowerCase().includes('depot');
        const shopAddress = isDepot
            ? '754 Elm St, Winnetka, IL 60093'
            : '300 Happ Rd, Northfield, IL 60093';

        const weightedLabels = summary.weightedLines.map(line => {
            const hasActual = line.actual !== null;
            const netWt = hasActual ? `${line.actual!.toFixed(2)} lb` : `~${line.orderedLb.toFixed(2)} lb (EST)`;
            const total = hasActual ? money(line.finalPrice) : `~${money(line.estimate)}`;
            return {
                name: line.name,
                qty: line.qty,
                note: line.note,
                netWt,
                unitPrice: `${money(line.pricePerLb)}/lb`,
                total,
                isEstimated: !hasActual,
            };
        });

        const fixedLabels = summary.fixedLines.map(f => ({
            name: f.name,
            qty: f.qty,
            note: f.note,
            netWt: `Qty ${f.qty} (Fixed)`,
            unitPrice: money(f.price / Math.max(1, f.qty)),
            total: money(f.price),
            isEstimated: false,
        }));

        const allLabels = [...weightedLabels, ...fixedLabels];
        const labelsHtml = allLabels
            .map(
                (lbl, idx) => `
                <section class="label${idx < allLabels.length - 1 ? ' break' : ''}">
                    <div class="top">
                        <div class="brand">HOFHERR MEAT CO.</div>
                        <div class="meta">Order #${escHtml(orderNumber)}</div>
                    </div>
                    <div class="addr">${escHtml(shopAddress)} · (847) 441-MEAT</div>
                    <div class="product">${escHtml(lbl.name)}${lbl.qty > 1 ? ` <span class="qty">×${lbl.qty}</span>` : ''}</div>
                    ${lbl.note ? `<div class="note">Cut Note: ${escHtml(lbl.note)}</div>` : ''}
                    <div class="grid">
                        <div class="cell">
                            <div class="k">NET WT</div>
                            <div class="v">${escHtml(lbl.netWt)}</div>
                        </div>
                        <div class="cell">
                            <div class="k">UNIT PRICE</div>
                            <div class="v">${escHtml(lbl.unitPrice)}</div>
                        </div>
                        <div class="cell cellTotal">
                            <div class="k">${lbl.isEstimated ? 'EST. TOTAL' : 'TOTAL PRICE'}</div>
                            <div class="vTotal">${escHtml(lbl.total)}</div>
                        </div>
                    </div>
                    <div class="dates">
                        <span>PACKED: <strong>${escHtml(packedOn)}</strong></span>
                        <span>SELL BY: <strong>${escHtml(sellBy)}</strong></span>
                    </div>
                    <div class="usda">
                        <div class="usdaTitle">SAFE HANDLING INSTRUCTIONS</div>
                        <div class="usdaBody">
                            This product was prepared from inspected and passed meat and/or poultry. Some food products may contain bacteria that could cause illness if the product is mishandled or cooked improperly. For your protection, follow these safe handling instructions:
                            Keep refrigerated or frozen. Thaw in refrigerator or microwave. Keep raw meat and poultry separate from other foods. Wash working surfaces (including cutting boards), utensils, and hands after touching raw meat or poultry. Cook thoroughly. Keep hot foods hot. Refrigerate leftovers immediately or discard.
                        </div>
                    </div>
                </section>`
            )
            .join('');

        const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Hofherr Package Labels #${escHtml(orderNumber)}</title>
<style>
  @page { size: 4in 2.6in; margin: 0.08in; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 8px; font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; }
  .label { width: 3.84in; border: 1.5px solid #000; padding: 8px 9px; margin: 0 auto 12px; }
  .break { page-break-after: always; }
  .top { display: flex; justify-content: space-between; align-items: baseline; }
  .brand { font-size: 13px; font-weight: 900; letter-spacing: 0.06em; }
  .meta { font-size: 10px; font-weight: 700; }
  .addr { font-size: 8.5px; color: #333; margin-bottom: 5px; }
  .product { font-size: 14px; font-weight: 900; text-transform: uppercase; border-top: 1px solid #000; padding-top: 4px; }
  .qty { font-size: 12px; font-weight: 800; }
  .note { font-size: 9.5px; font-style: italic; margin-top: 2px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr 1.15fr; gap: 4px; margin-top: 6px; border: 1px solid #000; }
  .cell { padding: 4px 5px; border-right: 1px solid #000; }
  .cell:last-child { border-right: 0; }
  .cellTotal { background: #f2f2f2; }
  .k { font-size: 7.5px; font-weight: 800; letter-spacing: 0.05em; }
  .v { font-size: 12px; font-weight: 800; margin-top: 1px; }
  .vTotal { font-size: 15px; font-weight: 900; margin-top: 1px; }
  .dates { display: flex; justify-content: space-between; font-size: 8.5px; margin-top: 5px; }
  .usda { margin-top: 5px; border: 1px solid #000; padding: 4px 5px; }
  .usdaTitle { font-size: 8px; font-weight: 900; text-align: center; letter-spacing: 0.04em; border-bottom: 1px solid #000; padding-bottom: 2px; margin-bottom: 3px; }
  .usdaBody { font-size: 6.5px; line-height: 1.25; }
</style>
</head>
<body>${labelsHtml}</body>
</html>`;

        win.document.open();
        win.document.write(html);
        win.document.close();
        win.focus();
        win.print();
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

                    {!placed && !completed && summary.weightedLines.length > 0 && (
                        <div className={`${styles.scaleBar} ${scaleConn ? styles.scaleBarConnected : ''}`}>
                            <div className={styles.scaleBarLabel}>
                                {scaleConn ? (
                                    <>
                                        <span>🟢 {scaleConn.label}:</span>
                                        <span className={styles.scaleLiveWeight}>
                                            {scaleReading
                                                ? `${scaleReading.pounds.toFixed(2)} lb${scaleReading.stable ? '' : ' (settling…)'}`
                                                : 'Place cut on scale…'}
                                        </span>
                                    </>
                                ) : (
                                    <span>⚖️ Hardware Scale (USB / Serial / HID)</span>
                                )}
                            </div>
                            <div className={styles.scaleBarActions}>
                                {scaleConn ? (
                                    <button
                                        type="button"
                                        className={styles.scaleBtn}
                                        onClick={() => void handleDisconnectScale()}
                                    >
                                        Disconnect
                                    </button>
                                ) : isWebSerialSupported() || isWebHidSupported() ? (
                                    <>
                                        {isWebSerialSupported() && (
                                            <button
                                                type="button"
                                                className={styles.scaleBtn}
                                                onClick={() => void handleConnectScale('serial')}
                                            >
                                                🔌 USB / Serial Scale
                                            </button>
                                        )}
                                        {isWebHidSupported() && (
                                            <button
                                                type="button"
                                                className={styles.scaleBtn}
                                                onClick={() => void handleConnectScale('hid')}
                                            >
                                                ⚖️ USB HID Scale
                                            </button>
                                        )}
                                    </>
                                ) : (
                                    <span className={styles.rowNote}>
                                        Open in Chrome or Edge on desktop for direct USB/Serial scale reading
                                    </span>
                                )}
                            </div>
                            <div className={styles.barcodeRow}>
                                <input
                                    type="text"
                                    inputMode="numeric"
                                    className={styles.barcodeInput}
                                    aria-label="Scan embedded-price or embedded-weight scale barcode label"
                                    placeholder="🏷️ Scan scale barcode sticker (12/13 digits) + Enter…"
                                    value={barcodeInput}
                                    onChange={e => setBarcodeInput(e.target.value)}
                                    onKeyDown={e => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                            handleBarcodeScan();
                                        }
                                    }}
                                />
                                <button
                                    type="button"
                                    className={`${styles.barcodeModeBtn} ${barcodeMode === 'price' ? styles.barcodeModeBtnActive : ''}`}
                                    onClick={() => setBarcodeMode('price')}
                                >
                                    $ Price Label
                                </button>
                                <button
                                    type="button"
                                    className={`${styles.barcodeModeBtn} ${barcodeMode === 'weight' ? styles.barcodeModeBtnActive : ''}`}
                                    onClick={() => setBarcodeMode('weight')}
                                >
                                    lb Weight Label
                                </button>
                                <button
                                    type="button"
                                    className={styles.scaleBtn}
                                    onClick={handleBarcodeScan}
                                >
                                    Apply Scan
                                </button>
                            </div>
                            {barcodeFeedback && <div className={styles.barcodeOk}>{barcodeFeedback}</div>}
                            {scaleError && <div className={styles.scaleError}>{scaleError}</div>}
                        </div>
                    )}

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
                                {summary.weightedLines.map((line, lineIdx) => (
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
                                                    <div className={styles.weightControlsRow}>
                                                        <input
                                                            ref={el => {
                                                                inputRefs.current[line.key] = el;
                                                            }}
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
                                                            onFocus={e => e.currentTarget.select()}
                                                            onKeyDown={e => {
                                                                if (e.key === 'Enter') {
                                                                    e.preventDefault();
                                                                    const nextLine = summary.weightedLines[lineIdx + 1];
                                                                    if (nextLine) {
                                                                        inputRefs.current[nextLine.key]?.focus();
                                                                    } else {
                                                                        e.currentTarget.blur();
                                                                        setActivePadKey(null);
                                                                    }
                                                                }
                                                            }}
                                                            onChange={e =>
                                                                setWeights(prev => ({ ...prev, [line.key]: e.target.value }))
                                                            }
                                                        />
                                                        {!completed && (
                                                            <button
                                                                type="button"
                                                                className={`${styles.padToggleBtn} ${
                                                                    activePadKey === line.key ? styles.padToggleBtnActive : ''
                                                                }`}
                                                                aria-label={`Open number pad for ${line.name}`}
                                                                aria-expanded={activePadKey === line.key}
                                                                onClick={() =>
                                                                    setActivePadKey(prev => (prev === line.key ? null : line.key))
                                                                }
                                                            >
                                                                ⌨️ Pad
                                                            </button>
                                                        )}
                                                    </div>
                                                    {!completed && (
                                                        <div className={styles.quickFillRow}>
                                                            {scaleConn && scaleReading && scaleReading.pounds > 0 && (
                                                                <button
                                                                    type="button"
                                                                    className={`${styles.quickFillBtn} ${styles.quickFillScale}`}
                                                                    onClick={() =>
                                                                        setWeights(prev => ({
                                                                            ...prev,
                                                                            [line.key]: scaleReading.pounds.toFixed(2),
                                                                        }))
                                                                    }
                                                                >
                                                                    ⚖️ Scale {scaleReading.pounds.toFixed(2)} lb
                                                                </button>
                                                            )}
                                                            <button
                                                                type="button"
                                                                className={`${styles.quickFillBtn} ${styles.quickFillExact}`}
                                                                onClick={() =>
                                                                    setWeights(prev => ({
                                                                        ...prev,
                                                                        [line.key]: line.orderedLb.toFixed(2),
                                                                    }))
                                                                }
                                                            >
                                                                = {line.orderedLb.toFixed(2)} lb
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className={styles.quickFillBtn}
                                                                onClick={() => nudgeWeight(line.key, line.orderedLb, -0.1)}
                                                            >
                                                                −0.1
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className={styles.quickFillBtn}
                                                                onClick={() => nudgeWeight(line.key, line.orderedLb, 0.1)}
                                                            >
                                                                +0.1
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className={styles.quickFillBtn}
                                                                onClick={() => nudgeWeight(line.key, line.orderedLb, 0.25)}
                                                            >
                                                                +0.25
                                                            </button>
                                                        </div>
                                                    )}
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

                    {!completed && activePadKey && (() => {
                        const activeLine = summary.weightedLines.find(l => l.key === activePadKey);
                        if (!activeLine) return null;
                        const activeIdx = summary.weightedLines.findIndex(l => l.key === activePadKey);
                        const nextLine = summary.weightedLines[activeIdx + 1];
                        return (
                            <div className={styles.posKeypad} role="group" aria-label={`Scale number pad for ${activeLine.name}`}>
                                <div className={styles.posKeypadHead}>
                                    <span className={styles.posKeypadTitle}>
                                        Scale Keypad · {activeLine.name}
                                    </span>
                                    <span className={styles.posKeypadVal}>
                                        {weights[activePadKey] || '0.00'} lb
                                    </span>
                                </div>
                                <div className={styles.posKeypadGrid}>
                                    {['7', '8', '9', '4', '5', '6', '1', '2', '3', '.', '0', 'BACK'].map(k => (
                                        <button
                                            key={k}
                                            type="button"
                                            className={styles.posKey}
                                            onClick={() => pressPadKey(k)}
                                        >
                                            {k === 'BACK' ? '⌫' : k}
                                        </button>
                                    ))}
                                </div>
                                <div className={styles.posKeypadFoot}>
                                    <button
                                        type="button"
                                        className={styles.posKeyClear}
                                        onClick={() => pressPadKey('CLEAR')}
                                    >
                                        Clear
                                    </button>
                                    <button
                                        type="button"
                                        className={styles.posKeyDone}
                                        onClick={() => setActivePadKey(nextLine ? nextLine.key : null)}
                                    >
                                        {nextLine ? `Next: ${nextLine.name} →` : 'Done ✓'}
                                    </button>
                                </div>
                            </div>
                        );
                    })()}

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
                    <button
                        type="button"
                        className={styles.printReceiptBtn}
                        onClick={handlePrintPackageLabels}
                    >
                        🏷️ Print Package Labels (USDA)
                    </button>
                    {orderId && (
                        <>
                            <button
                                type="button"
                                className={styles.printReceiptBtn}
                                aria-expanded={refundOpen}
                                onClick={() => {
                                    setRefundOpen(prev => !prev);
                                    setRefundNotice(null);
                                }}
                            >
                                {refundOpen ? 'Close Refund / Void' : '↩️ Refund / Partial Refund / Void'}
                            </button>
                            {refundOpen && (
                                <div className={styles.refundBox}>
                                    <input
                                        type="text"
                                        className={styles.refundInput}
                                        aria-label="Refund or void reason"
                                        placeholder="Reason (optional, e.g. out of stock or cancelled)"
                                        value={refundReason}
                                        onChange={e => setRefundReason(e.target.value)}
                                    />
                                    <div className={styles.refundRow}>
                                        <input
                                            type="text"
                                            inputMode="decimal"
                                            className={styles.refundInput}
                                            aria-label="Partial refund amount in dollars"
                                            placeholder="$ Amount (e.g. 15.00)"
                                            value={refundAmount}
                                            onChange={e => setRefundAmount(e.target.value)}
                                        />
                                        <button
                                            type="button"
                                            className={styles.refundActionBtn}
                                            disabled={refundWorking}
                                            onClick={() => void handleRefundAction('partial_refund')}
                                        >
                                            Partial Refund
                                        </button>
                                    </div>
                                    <div className={styles.refundRow}>
                                        <button
                                            type="button"
                                            className={styles.refundActionBtn}
                                            disabled={refundWorking}
                                            onClick={() => void handleRefundAction('full_refund')}
                                        >
                                            {refundWorking ? 'Working…' : 'Full Refund'}
                                        </button>
                                        <button
                                            type="button"
                                            className={styles.refundActionBtn}
                                            disabled={refundWorking}
                                            onClick={() => void handleRefundAction('void')}
                                        >
                                            {refundWorking ? 'Working…' : 'Void & Cancel Order'}
                                        </button>
                                    </div>
                                    {refundNotice && (
                                        <div className={refundNotice.ok ? styles.refundMsgOk : styles.refundMsgErr}>
                                            {refundNotice.text}
                                        </div>
                                    )}
                                </div>
                            )}
                        </>
                    )}
                </aside>
            </div>
        </div>
    );
}


'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
    MINI_CART_UPSELLS,
    WEIGHT_TOLERANCE,
    estimateStandardLb,
    formatPounds,
    getDepositSummary,
    isWeightedPrice,
    round2,
} from '@/app/online-orders/storefrontData';
import { BUTCHER_SHOP_CATEGORIES } from '@/app/online-orders/butcherCatalogData';
import { DEPOT_CATEGORIES } from '@/app/online-orders/fallbackCatalogData';
import { computeOrderTax } from '@/lib/tax';
import { getProductFoodSafety } from '@/lib/allergens';
import {
    connectHidScale,
    connectSerialScale,
    isWebHidSupported,
    isWebSerialSupported,
    parseScaleBarcode,
    type ScaleConnection,
    type ScaleReading,
} from '@/lib/scaleReader';
import CameraBarcodeScanner from './CameraBarcodeScanner';
import styles from './weigh-panel.module.css';

interface OrderItemInput {
    name?: string;
    price?: string | number;
    qty?: number;
    quantity?: number;
    note?: string;
}

interface OrderRefundRecord {
    refundId?: string;
    amountCents?: number;
    action?: string;
    reason?: string;
    createdAt?: string;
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
    /** Exact Butcher Counter Credit / deposit actually paid at checkout (never recalculated when items are added). */
    depositPaid?: number;
    balancePayment?: {
        status?: string;
        failureMessage?: string;
        amountCents?: number;
        finalTotalCents?: number;
        splitCashCents?: number;
        splitMethod?: string;
    };
    refunds?: OrderRefundRecord[];
    initialWeights?: Record<string, string>;
    onRefundRecorded?: (newRefunds: OrderRefundRecord[]) => void;
    onSaveWeightAndReady?: (weights: Record<string, string>, finalTotal: number) => Promise<void> | void;
    onUpdateItems?: (nextItems: OrderItemInput[], summaryNote: string) => Promise<void> | void;
    onStartCutting?: () => void;
    onMarkReady: () => void;
    onCompleteOrder: (settled?: {
        weighedData?: {
            weights?: Record<string, string>;
            finalTotal?: number;
            subtotal?: number;
            groceryTax?: number;
            generalTax?: number;
            weighedAt?: string;
        };
        balancePayment?: WeighAtPickupPanelProps['balancePayment'];
    }) => void;
}

type ChargeState =
    | { phase: 'idle' }
    | { phase: 'working' }
    | { phase: 'failed'; message: string; overCap?: { capCents: number; requestedCents: number } };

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
    depositPaid,
    balancePayment,
    refunds,
    initialWeights,
    onRefundRecorded,
    onSaveWeightAndReady,
    onUpdateItems,
    onStartCutting,
    onMarkReady,
    onCompleteOrder,
}: WeighAtPickupPanelProps) {
    const [weights, setWeights] = useState<Record<string, string>>(() => initialWeights || {});
    const [pkgWeights, setPkgWeights] = useState<Record<string, string[]>>({});
    const [tareLb, setTareLb] = useState<number>(0);
    const [customTare, setCustomTare] = useState('');
    const [weightSources, setWeightSources] = useState<Record<string, 'scale' | 'barcode' | 'manual'>>({});
    const [savingWeight, setSavingWeight] = useState(false);
    const [saveWeightError, setSaveWeightError] = useState<string | null>(null);
    const [splitPayOpen, setSplitPayOpen] = useState(false);
    const [splitMethod, setSplitMethod] = useState<'cash' | 'gift_card'>('cash');
    const [splitCashInput, setSplitCashInput] = useState('');
    const [payLinkBusy, setPayLinkBusy] = useState(false);
    const [payLinkNotice, setPayLinkNotice] = useState<{ ok: boolean; text: string } | null>(null);
    const [activePadKey, setActivePadKey] = useState<string | null>(null);
    const [scaleConn, setScaleConn] = useState<ScaleConnection | null>(null);
    const [scaleReading, setScaleReading] = useState<ScaleReading | null>(null);
    const [scaleError, setScaleError] = useState<string | null>(null);
    const [barcodeInput, setBarcodeInput] = useState('');
    const [barcodeMode, setBarcodeMode] = useState<'price' | 'weight'>('price');
    const [scanTargetKey, setScanTargetKey] = useState('');
    const [barcodeFeedback, setBarcodeFeedback] = useState<string | null>(null);
    const [cameraScanOpen, setCameraScanOpen] = useState(false);
    const [refundOpen, setRefundOpen] = useState(false);
    const [refundAmount, setRefundAmount] = useState('');
    const [refundReason, setRefundReason] = useState('');
    const [refundWorking, setRefundWorking] = useState(false);
    const [refundNotice, setRefundNotice] = useState<{ ok: boolean; text: string } | null>(null);
    const [addOpen, setAddOpen] = useState(false);
    const [addSearch, setAddSearch] = useState('');
    const [customName, setCustomName] = useState('');
    const [customPrice, setCustomPrice] = useState('');
    const [shortWeightConfirmed, setShortWeightConfirmed] = useState(false);
    const [manualUnlocked, setManualUnlocked] = useState(false);
    // Allow direct weight entry whenever no live USB scale is connected; lock manual typing only while a USB scale is streaming.
    const canTypeWeights = manualUnlocked || !scaleConn;
    const [manualModalOpen, setManualModalOpen] = useState(false);
    const [manualReason, setManualReason] = useState('');
    const [manualBusy, setManualBusy] = useState(false);
    const [manualError, setManualError] = useState<string | null>(null);
    const [manualActorNote, setManualActorNote] = useState<string | null>(null);
    const scaleConnRef = useRef<ScaleConnection | null>(null);

    const handleUnlockManual = async () => {
        if (manualBusy) return;
        if (!manualReason.trim()) {
            setManualError('Enter a reason for manual weight entry (e.g. Scale offline, pre-cut pack).');
            return;
        }
        setManualBusy(true);
        setManualError(null);
        try {
            const res = await fetch('/api/admin/staff-audit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'manual_weight_override',
                    reason: manualReason.trim(),
                    orderNumber,
                }),
            });
            if (!res.ok) {
                const errData: { error?: string } = await res.json().catch(() => ({}));
                setManualError(errData.error || 'Could not unlock manual weight entry.');
                return;
            }
            const data: { actor?: { name: string; role: string }; reason?: string } = await res.json();
            setManualUnlocked(true);
            setManualModalOpen(false);
            setManualActorNote(
                `Manual entry unlocked by ${data.actor?.name || 'Admin'} (${data.reason || manualReason.trim()})`
            );
        } catch {
            setManualError('Could not reach server. Please try again.');
        } finally {
            setManualBusy(false);
        }
    };

    const catalogSearchResults = useMemo(() => {
        const q = addSearch.trim().toLowerCase();
        if (q.length < 2) return [];
        const seen = new Set<string>();
        const matches: { name: string; price: string }[] = [];
        for (const cat of [...BUTCHER_SHOP_CATEGORIES, ...DEPOT_CATEGORIES]) {
            for (const item of cat.items) {
                const key = item.name.toLowerCase();
                if (seen.has(key)) continue;
                if (key.includes(q)) {
                    seen.add(key);
                    matches.push({ name: item.name, price: item.price });
                    if (matches.length >= 8) return matches;
                }
            }
        }
        return matches;
    }, [addSearch]);

    const applyTicketItems = (nextItems: OrderItemInput[], summaryNote: string) => {
        if (!onUpdateItems || nextItems.length === 0) return;
        void onUpdateItems(nextItems, summaryNote);
    };

    const handleAddCatalogItem = async (name: string, price: string) => {
        const idx = items.findIndex(it => (it.name || '').toLowerCase() === name.toLowerCase());
        const nextItems =
            idx >= 0
                ? items.map((it, i) =>
                      i === idx ? { ...it, qty: (it.qty ?? it.quantity ?? 1) + 1 } : it
                  )
                : [...items, { name, price, qty: 1 }];
        await applyTicketItems(nextItems, `Added ${name} (${price}) at counter`);
        setAddSearch('');
    };

    const handleChangeLineQty = async (itemIndex: number, delta: number) => {
        const target = items[itemIndex];
        if (!target) return;
        const currentQty = target.qty ?? target.quantity ?? 1;
        const nextQty = currentQty + delta;
        if (nextQty <= 0) {
            if (items.length <= 1) return;
            const nextItems = items.filter((_, i) => i !== itemIndex);
            await applyTicketItems(nextItems, `Removed ${target.name} from ticket`);
            return;
        }
        const nextItems = items.map((it, i) => (i === itemIndex ? { ...it, qty: nextQty } : it));
        await applyTicketItems(nextItems, `Updated ${target.name} qty to ${nextQty}`);
    };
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

    const handleBarcodeScan = (overrideRaw?: string) => {
        const raw = (overrideRaw ?? barcodeInput).trim();
        if (!raw) return;
        setScaleError(null);
        setBarcodeFeedback(null);

        const unweighedLines = summary.weightedLines.filter(l => l.actual === null);
        let targetLine = scanTargetKey
            ? summary.weightedLines.find(l => l.key === scanTargetKey)
            : undefined;
        if (!targetLine) {
            if (summary.weightedLines.length === 1) {
                targetLine = summary.weightedLines[0];
            } else if (unweighedLines.length === 1) {
                targetLine = unweighedLines[0];
            } else {
                setScaleError(
                    'Select which cut you are scanning in the "Scan target" menu first so the weight goes to the right item.'
                );
                return;
            }
        }
        if (!targetLine) return;

        const parsed = parseScaleBarcode(raw, barcodeMode, targetLine.pricePerLb);
        if (!parsed) {
            setScaleError(
                `Scanned "${raw}" — expected a 12-digit UPC-A (starts with 2) or 13-digit EAN-13 (starts with 02 / 2) meat scale sticker.`
            );
            return;
        }

        setWeights(prev => ({ ...prev, [targetLine.key]: parsed.pounds.toFixed(2) }));
        setWeightSources(prev => ({ ...prev, [targetLine.key]: 'barcode' }));
        setBarcodeInput('');
        setScanTargetKey('');
        setCameraScanOpen(false);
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
            const data: {
                success?: boolean;
                message?: string;
                error?: string;
                refunds?: OrderRefundRecord[];
            } = await res
                .json()
                .catch(() => ({}));
            if (!data.success) {
                setRefundNotice({ ok: false, text: data.error || 'Refund failed. Please try again.' });
                return;
            }
            if (Array.isArray(data.refunds) && data.refunds.length > 0) {
                onRefundRecorded?.(data.refunds);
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
        setWeightSources(prev => ({ ...prev, [lineKey]: 'manual' }));
        setWeights(prev => {
            const parsed = Number.parseFloat(prev[lineKey] ?? '');
            const base = Number.isFinite(parsed) && parsed > 0 ? parsed : orderedLb;
            const next = Math.max(0.05, round2(base + delta));
            return { ...prev, [lineKey]: next.toFixed(2) };
        });
    };

    const pressPadKey = (key: string) => {
        if (!activePadKey) return;
        setWeightSources(prev => ({ ...prev, [activePadKey]: 'manual' }));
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
            itemIndex: number;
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
            typoSuspected: boolean;
            shortPct: number;
            severeShort: boolean;
            moderateShort: boolean;
        }[] = [];
        const fixedLines: {
            key: string;
            itemIndex: number;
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
        const totalParsed = pkgWeights[key]?.length
            ? round2(
                  pkgWeights[key].reduce((sum, v) => {
                      const n = Number.parseFloat(v);
                      return sum + (Number.isFinite(n) && n > 0 ? n : 0);
                  }, 0)
              )
            : Number.parseFloat(weights[key] ?? '');
        const gross = Number.isFinite(totalParsed) && totalParsed > 0 ? totalParsed : null;
        const actual = gross !== null ? round2(Math.max(0.01, gross - tareLb)) : null;
                const billedLb = actual !== null ? Math.min(actual, maxLb) : 0;
                const finalPrice = actual !== null ? round2(billedLb * unit) : 0;
                const shortPct =
                    actual !== null && orderedLb > 0 && actual < orderedLb
                        ? Math.round(((orderedLb - actual) / orderedLb) * 100)
                        : 0;
                const severeShort = actual !== null && orderedLb > 0 && actual < orderedLb * 0.5;
                const moderateShort = actual !== null && orderedLb > 0 && !severeShort && actual < orderedLb * 0.9;
                weightedLines.push({
                    key,
                    itemIndex: idx,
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
                    typoSuspected: actual !== null && actual > Math.max(orderedLb * 3, orderedLb + 20),
                    shortPct,
                    severeShort,
                    moderateShort,
                });
            } else {
                fixedLines.push({
                    key,
                    itemIndex: idx,
                    name,
                    qty,
                    note: item.note,
                    price: round2(unit * qty),
                });
            }
        });

        const fixedTotal = round2(fixedLines.reduce((s, f) => s + f.price, 0));
        const estTotal = round2(weightedLines.reduce((s, w) => s + w.estimate, 0) + fixedTotal);
        const computedDeposit = getDepositSummary(estTotal);
        const actualDeposit =
            typeof depositPaid === 'number' && Number.isFinite(depositPaid)
                ? round2(depositPaid)
                : computedDeposit.deposit;
        const depositInfo = {
            ...computedDeposit,
            deposit: actualDeposit,
            estBalance: round2(Math.max(0, estTotal - actualDeposit)),
        };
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
        const anyTypo = weightedLines.some(w => w.typoSuspected);
        const anyShort = weightedLines.some(w => w.severeShort || w.moderateShort);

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
            anyTypo,
            anyShort,
        };
    }, [items, weights, pkgWeights, tareLb, storeId, storeName, depositPaid]);

    if (items.length === 0) return null;

    const weighed = ready && summary.allWeighed && summary.weightedLines.length > 0;
    const splitCashDollars = splitPayOpen
        ? Math.max(0, Math.min(Math.max(0, summary.finalBalance), Number.parseFloat(splitCashInput) || 0))
        : 0;
    const netCardBalance = round2(summary.finalBalance - splitCashDollars);
    const refundDue = weighed && netCardBalance < 0;
    const balanceLabel = money(Math.abs(netCardBalance));

    // Orders placed with a card are settled through Stripe; pay-at-store orders settle at the counter
    const hasSavedCard = Boolean(orderId) && cardOnFile;
    const needsWeights = Boolean(orderId) && !summary.allWeighed;
    const chargeFailed = charge.phase === 'failed';
    const chargeWorking = charge.phase === 'working';

    const settleBalance = async (action: 'charge' | 'counter', opts?: { trimToCap?: boolean }) => {
        if (!orderId) return;
        setCharge({ phase: 'working' });
        try {
            const receiptLines = [
                ...summary.weightedLines.map(w => ({
                    name: w.name,
                    qty: w.qty,
                    weightLabel: `${(w.actual ?? w.orderedLb).toFixed(2)} lb net${w.over ? ` (capped at ${w.maxLb.toFixed(2)} lb)` : ''}`,
                    unitPrice: `${money(w.pricePerLb)}/lb`,
                    lineTotal: w.actual !== null ? w.finalPrice : w.estimate,
                })),
                ...summary.fixedLines.map(f => ({
                    name: f.name,
                    qty: f.qty,
                    weightLabel: 'fixed price',
                    unitPrice: money(f.price / Math.max(1, f.qty)),
                    lineTotal: f.price,
                })),
            ];
            const settledWeights: Record<string, string> = {};
            for (const w of summary.weightedLines) {
                if (w.actual !== null) {
                    settledWeights[w.key] = w.actual.toFixed(2);
                }
            }
            const groceryTaxVal =
                summary.finalTaxBreakdown.buckets.find(b => b.category === 'grocery')?.tax ?? 0;
            const generalTaxVal =
                summary.finalTaxBreakdown.buckets.find(b => b.category === 'general')?.tax ?? 0;
            const res = await fetch('/api/admin/charge-balance', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    orderId,
                    finalTotal: summary.finalTotalWithTax,
                    action,
                    ...(opts?.trimToCap ? { trimToCap: true } : {}),
                    weights: settledWeights,
                    ...(splitCashDollars > 0 ? { splitCashDollars, splitMethod } : {}),
                    receipt: {
                        lines: receiptLines,
                        subtotal: summary.finalTotal,
                        taxLines: summary.finalTaxBreakdown.buckets.map(b => ({
                            label: b.label,
                            tax: b.tax,
                        })),
                        groceryTax: groceryTaxVal,
                        generalTax: generalTaxVal,
                        depositApplied: summary.depositInfo.deposit,
                    },
                    ...(IS_DEV && testCard ? { testCard } : {}),
                }),
            });
            if (!res.ok) {
                const errData: {
                    outcome?: string;
                    message?: string;
                    error?: string;
                    capCents?: number;
                    requestedCents?: number;
                } = await res.json().catch(() => ({}));
                if (errData.outcome === 'already_settled') {
                    setCharge({ phase: 'idle' });
                    onCompleteOrder();
                    return;
                }
                setCharge({
                    phase: 'failed',
                    message: errData.message || errData.error || DEFAULT_FAILURE,
                    ...(errData.outcome === 'over_cap' &&
                    typeof errData.capCents === 'number' &&
                    typeof errData.requestedCents === 'number'
                        ? { overCap: { capCents: errData.capCents, requestedCents: errData.requestedCents } }
                        : {}),
                });
                return;
            }
            const data: {
                success?: boolean;
                outcome?: string;
                message?: string;
                error?: string;
                weighedData?: {
                    weights?: Record<string, string>;
                    finalTotal?: number;
                    subtotal?: number;
                    groceryTax?: number;
                    generalTax?: number;
                    weighedAt?: string;
                };
                balancePayment?: WeighAtPickupPanelProps['balancePayment'];
            } = await res
                .json()
                .catch(() => ({}));
            if (data.success || data.outcome === 'already_settled') {
                setCharge({ phase: 'idle' });
                onCompleteOrder({
                    weighedData: data.weighedData,
                    balancePayment: data.balancePayment,
                });
                return;
            }
            setCharge({ phase: 'failed', message: data.message || data.error || DEFAULT_FAILURE });
        } catch {
            setCharge({ phase: 'failed', message: 'Could not reach the server. Check the connection and try again.' });
        }
    };

    const handleSendPayLink = async () => {
        if (!orderId || payLinkBusy || netCardBalance < 0.5) return;
        setPayLinkBusy(true);
        setPayLinkNotice(null);
        try {
            const res = await fetch('/api/admin/send-pay-link', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderId, balanceDollars: netCardBalance }),
            });
            if (!res.ok) {
                const errData: { error?: string } = await res.json().catch(() => ({}));
                setPayLinkNotice({ ok: false, text: errData.error || 'Could not send payment link.' });
                return;
            }
            const data: { message?: string } = await res.json().catch(() => ({}));
            setPayLinkNotice({ ok: true, text: data.message || 'Payment link sent to customer.' });
        } catch {
            setPayLinkNotice({ ok: false, text: 'Could not reach server.' });
        } finally {
            setPayLinkBusy(false);
        }
    };

    const addSplitPackage = (lineKey: string, currentVal: string) => {
        setWeightSources(prev => ({ ...prev, [lineKey]: 'manual' }));
        setPkgWeights(prev => {
            const existing = prev[lineKey];
            if (!existing || existing.length === 0) {
                return { ...prev, [lineKey]: [currentVal || '', ''] };
            }
            return { ...prev, [lineKey]: [...existing, ''] };
        });
    };

    const updateSplitPackage = (lineKey: string, pkgIdx: number, val: string) => {
        const nextList = [...(pkgWeights[lineKey] || [])];
        nextList[pkgIdx] = val;
        const sum = round2(
            nextList.reduce((s, v) => {
                const n = Number.parseFloat(v);
                return s + (Number.isFinite(n) && n > 0 ? n : 0);
            }, 0)
        );
        setWeightSources(prev => ({ ...prev, [lineKey]: 'manual' }));
        setPkgWeights(prev => ({ ...prev, [lineKey]: nextList }));
        setWeights(wPrev => ({ ...wPrev, [lineKey]: sum > 0 ? sum.toFixed(2) : '' }));
    };

    const removeSplitPackage = (lineKey: string, pkgIdx: number) => {
        const nextList = (pkgWeights[lineKey] || []).filter((_, i) => i !== pkgIdx);
        if (nextList.length <= 1) {
            const remainingVal = nextList[0] ?? '';
            setPkgWeights(prev => {
                const copy = { ...prev };
                delete copy[lineKey];
                return copy;
            });
            setWeights(wPrev => ({ ...wPrev, [lineKey]: remainingVal }));
            return;
        }
        const sum = round2(
            nextList.reduce((s, v) => {
                const n = Number.parseFloat(v);
                return s + (Number.isFinite(n) && n > 0 ? n : 0);
            }, 0)
        );
        setPkgWeights(prev => ({ ...prev, [lineKey]: nextList }));
        setWeights(wPrev => ({ ...wPrev, [lineKey]: sum > 0 ? sum.toFixed(2) : '' }));
    };

    const completeLabel = summary.allWeighed
        ? hasSavedCard
            ? `✓ ${refundDue ? 'Refund' : 'Charge'} ${balanceLabel} · Complete`
            : `✓ Paid ${balanceLabel} at Counter · Complete`
        : '✓ Complete Order';
    const missingWeightCount = summary.weightedLines.filter(l => l.actual === null).length;
    let primaryLabel = completeLabel;
    if (chargeWorking) primaryLabel = hasSavedCard ? 'Charging card…' : 'Recording counter payment…';
    else if (needsWeights)
        primaryLabel = `Enter ${missingWeightCount} Scale ${missingWeightCount === 1 ? 'Weight' : 'Weights'} to ${hasSavedCard ? 'Charge' : 'Complete'}`;
    else if (summary.anyTypo) primaryLabel = 'Fix Weight Typo to Continue';
    else if (summary.anyShort && !shortWeightConfirmed) primaryLabel = 'Confirm Short Weight Above';
    else if (chargeFailed) primaryLabel = `↻ Try Card Again · ${balanceLabel}`;

    let readyNote = 'Enter counter scale weights above if needed, or click to mark complete.';
    if (needsWeights)
        readyNote = hasSavedCard
            ? 'Enter every scale weight above to charge the card on file.'
            : 'Enter every scale weight above before collecting counter payment.';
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

        const allFromConnectedScale =
            summary.weightedLines.length > 0 &&
            summary.allWeighed &&
            summary.weightedLines.every(w => weightSources[w.key] === 'scale');
        const anyManualWeight = summary.weightedLines.some(w => weightSources[w.key] === 'manual');
        const certBoxHtml = allFromConnectedScale
            ? `<div class="cert">
    <strong>SCALE WEIGHT RECEIPT</strong><br />
    All by-the-pound weights read directly from the connected counter scale. Net weight, price/lb, sales tax by rate, counter credit applied, and final balance shown above.
  </div>`
            : `<div class="cert">
    <strong>ITEMIZED COUNTER RECEIPT</strong><br />
    ${
        !isFinal
            ? 'Estimated receipt — final total is set when cuts are weighed at pickup.'
            : anyManualWeight
              ? 'Includes manually entered weight(s) recorded at the counter. Price/lb, sales tax by rate, counter credit applied, and final balance shown above.'
              : 'Price/lb, sales tax by rate, counter credit applied, and final balance shown above.'
    }
  </div>`;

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
  ${certBoxHtml}
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`;
        win.document.open();
        win.document.write(html);
        win.document.close();
    };

    const handlePrintPackageLabels = () => {
        if (summary.weightedLines.length > 0 && !summary.allWeighed) return;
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

        const PREPARED_RE =
            /rotisserie|cooked|prepared|italian\s+beef|sandwich|soup|chili|salad|pot\s+pie|gravy|mac\s*&?\s*cheese|slaw|baked\s+beans|cornbread|buffalo|bbq\s+wings|pulled\s+pork/i;
        const PANTRY_RE =
            /rub|seasoning|sauce|butter|tallow|giardiniera|broth|stock|marinade|glaze|mustard|honey|jam|oil|vinegar|spice|salt|pepper|gift\s+card|merch|hat|shirt|apron/i;

        type LabelKind = 'raw_meat' | 'prepared' | 'pantry';
        const classifyItem = (name: string, isWeighted: boolean): LabelKind => {
            if (PREPARED_RE.test(name)) return 'prepared';
            if (PANTRY_RE.test(name)) return 'pantry';
            return isWeighted ? 'raw_meat' : 'prepared';
        };

        const weightedLabels = summary.weightedLines.flatMap(line => {
            const kind = classifyItem(line.name, true);
            const pkgs = (pkgWeights[line.key] || [])
                .map(v => Number.parseFloat(v))
                .filter(n => Number.isFinite(n) && n > 0);
            if (pkgs.length > 1) {
                return pkgs.map((pkgLb, pIdx) => ({
                    name: `${line.name} (Pkg ${pIdx + 1} of ${pkgs.length})`,
                    qty: 1,
                    note: line.note,
                    kind,
                    metricLabel: 'NET WT',
                    netWt: `${pkgLb.toFixed(2)} lb`,
                    unitPrice: `${money(line.pricePerLb)}/lb`,
                    total: money(round2(pkgLb * line.pricePerLb)),
                }));
            }
            return [
                {
                    name: line.name,
                    qty: line.qty,
                    note: line.note,
                    kind,
                    metricLabel: 'NET WT',
                    netWt: `${(line.actual ?? 0).toFixed(2)} lb`,
                    unitPrice: `${money(line.pricePerLb)}/lb`,
                    total: money(line.finalPrice),
                },
            ];
        });

        const fixedLabels = summary.fixedLines.map(f => ({
            name: f.name,
            qty: f.qty,
            note: f.note,
            kind: classifyItem(f.name, false),
            metricLabel: 'QTY',
            netWt: `${f.qty} Each`,
            unitPrice: money(f.price / Math.max(1, f.qty)),
            total: money(f.price),
        }));

        const allLabels = [...weightedLabels, ...fixedLabels];
        const labelsHtml = allLabels
            .map((lbl, idx) => {
                const datesHtml =
                    lbl.kind === 'raw_meat'
                        ? `<span>PACKED: <strong>${escHtml(packedOn)}</strong></span><span>SELL BY: <strong>${escHtml(sellBy)}</strong></span>`
                        : lbl.kind === 'prepared'
                          ? `<span>PREPARED: <strong>${escHtml(packedOn)}</strong></span><span>READY TO EAT</span>`
                          : `<span>PACKED: <strong>${escHtml(packedOn)}</strong></span><span>PACKAGED ITEM</span>`;
                const handlingHtml =
                    lbl.kind === 'raw_meat'
                        ? `<div class="usda">
                        <div class="usdaTitle">SAFE HANDLING INSTRUCTIONS</div>
                        <div class="usdaBody">
                            This product was prepared from inspected and passed meat and/or poultry. Some food products may contain bacteria that could cause illness if the product is mishandled or cooked improperly. For your protection, follow these safe handling instructions:
                            Keep refrigerated or frozen. Thaw in refrigerator or microwave. Keep raw meat and poultry separate from other foods. Wash working surfaces (including cutting boards), utensils, and hands after touching raw meat or poultry. Cook thoroughly. Keep hot foods hot. Refrigerate leftovers immediately or discard.
                        </div>
                    </div>`
                        : lbl.kind === 'prepared'
                          ? `<div class="usda">
                        <div class="usdaTitle">HOT / READY-TO-EAT HANDLING</div>
                        <div class="usdaBody">
                            Keep hot foods hot (above 140°F) or refrigerate below 40°F within 2 hours of pickup. Reheat leftovers to an internal temperature of 165°F before serving.
                        </div>
                    </div>`
                          : '';
                const safety = getProductFoodSafety(lbl.name);
                const ingredientsHtml =
                    safety.ingredients || safety.allergens.length > 0
                        ? `<div class="ingredients">
                        ${safety.ingredients ? `<div><strong>INGREDIENTS:</strong> ${escHtml(safety.ingredients)}</div>` : ''}
                        ${safety.allergens.length > 0 ? `<div class="allergens"><strong>CONTAINS:</strong> ${escHtml(safety.allergens.join(', ').toUpperCase())}</div>` : ''}
                    </div>`
                        : '';
                return `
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
                            <div class="k">${escHtml(lbl.metricLabel)}</div>
                            <div class="v">${escHtml(lbl.netWt)}</div>
                        </div>
                        <div class="cell">
                            <div class="k">UNIT PRICE</div>
                            <div class="v">${escHtml(lbl.unitPrice)}</div>
                        </div>
                        <div class="cell cellTotal">
                            <div class="k">TOTAL PRICE</div>
                            <div class="vTotal">${escHtml(lbl.total)}</div>
                        </div>
                    </div>
                    <div class="dates">${datesHtml}</div>
                    ${ingredientsHtml}
                    ${handlingHtml}
                </section>`;
            })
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
  .ingredients { margin-top: 5px; font-size: 7.5px; line-height: 1.3; border-top: 1px solid #000; padding-top: 3px; }
  .allergens { margin-top: 2px; font-size: 8px; font-weight: 900; }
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
                        <>
                            {/* ── Dedicated Item Barcode Scanning Section ── */}
                            <section
                                className={styles.scanSection}
                                aria-labelledby={`scan-item-heading-${orderId || 'ticket'}`}
                            >
                                <div className={styles.scanSectionHeader}>
                                    <span
                                        id={`scan-item-heading-${orderId || 'ticket'}`}
                                        className={styles.scanSectionTitle}
                                    >
                                        🏷️ Scan Item Barcode
                                    </span>
                                    <span className={styles.scanSectionSub}>
                                        Scan a Hobart / CAS sticker or use Camera Scan to weigh an item
                                    </span>
                                </div>
                                <div className={styles.barcodeRow}>
                                    {summary.weightedLines.length > 1 && (
                                        <select
                                            className={styles.testSelect}
                                            aria-label="Target cut for barcode scan"
                                            value={scanTargetKey}
                                            onChange={e => {
                                                setScanTargetKey(e.target.value);
                                                setScaleError(null);
                                            }}
                                        >
                                            <option value="">Scan target: Select cut…</option>
                                            {summary.weightedLines.map(l => (
                                                <option key={l.key} value={l.key}>
                                                    {l.actual !== null ? `✓ ${l.name} (${l.actual.toFixed(2)} lb)` : `⚖️ ${l.name}`}
                                                </option>
                                            ))}
                                        </select>
                                    )}
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        autoComplete="off"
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
                                        onClick={() => handleBarcodeScan()}
                                    >
                                        Apply Scan
                                    </button>
                                    <button
                                        type="button"
                                        className={styles.scaleBtn}
                                        aria-expanded={cameraScanOpen}
                                        onClick={() => {
                                            setScaleError(null);
                                            setCameraScanOpen(prev => !prev);
                                        }}
                                    >
                                        {cameraScanOpen ? 'Close Camera' : '📷 Camera Scan'}
                                    </button>
                                </div>
                                {cameraScanOpen && (
                                    <CameraBarcodeScanner
                                        onDetected={code => {
                                            setCameraScanOpen(false);
                                            handleBarcodeScan(code);
                                        }}
                                        onClose={() => setCameraScanOpen(false)}
                                    />
                                )}
                                {barcodeFeedback && <div className={styles.barcodeOk}>{barcodeFeedback}</div>}
                            </section>

                            {/* ── Hardware Scale, Tare & Manual Override Section ── */}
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
                                {scaleError && <div className={styles.scaleError}>{scaleError}</div>}
                            <div className={styles.barcodeRow}>
                                <span className={styles.scaleBarLabel}>📦 Tare:</span>
                                {[
                                    { label: '0.00 lb (Scale Tared)', val: 0 },
                                    { label: 'Paper (0.04 lb)', val: 0.04 },
                                    { label: 'Foam Tray (0.06 lb)', val: 0.06 },
                                    { label: 'Deli Tub (0.08 lb)', val: 0.08 },
                                ].map(preset => (
                                    <button
                                        key={preset.label}
                                        type="button"
                                        className={`${styles.barcodeModeBtn} ${Math.abs(tareLb - preset.val) < 0.001 && !customTare ? styles.barcodeModeBtnActive : ''}`}
                                        onClick={() => {
                                            setTareLb(preset.val);
                                            setCustomTare('');
                                        }}
                                    >
                                        {preset.label}
                                    </button>
                                ))}
                                <input
                                    type="text"
                                    inputMode="decimal"
                                    className={styles.pkgInput}
                                    aria-label="Custom tare weight in pounds"
                                    placeholder="Custom lb"
                                    value={customTare}
                                    onChange={e => {
                                        const raw = e.target.value;
                                        setCustomTare(raw);
                                        const n = Number.parseFloat(raw);
                                        setTareLb(Number.isFinite(n) && n >= 0 && n <= 5 ? round2(n) : 0);
                                    }}
                                />
                                {tareLb > 0 && (
                                    <span className={styles.manualUnlockedBadge}>
                                        −{tareLb.toFixed(2)} lb deducted per line
                                    </span>
                                )}
                            </div>
                            {scaleConn && (
                                <>
                                    <div className={styles.manualLockRow}>
                                        {manualUnlocked ? (
                                            <span className={styles.manualUnlockedBadge}>
                                                🔓 {manualActorNote || 'Manual weight override unlocked (logged in Audit Log)'}
                                            </span>
                                        ) : (
                                            <>
                                                <span>🔒 Live USB Scale connected — unlock to type manually</span>
                                                <button
                                                    type="button"
                                                    className={styles.scaleBtn}
                                                    onClick={() => {
                                                        setManualModalOpen(prev => !prev);
                                                        setManualError(null);
                                                    }}
                                                >
                                                    {manualModalOpen ? 'Cancel' : '🔓 Unlock Manual Entry'}
                                                </button>
                                            </>
                                        )}
                                    </div>
                                    {manualModalOpen && !manualUnlocked && (
                                        <div className={styles.manualOverrideForm}>
                                            <input
                                                type="text"
                                                name="hofherr-override-reason"
                                                autoComplete="off"
                                                data-lpignore="true"
                                                data-1p-ignore="true"
                                                className={styles.barcodeInput}
                                                aria-label="Reason for manual weight entry"
                                                placeholder="Reason (required, e.g. Scale offline, pre-cut pack)…"
                                                value={manualReason}
                                                onChange={e => setManualReason(e.target.value)}
                                            />
                                            <button
                                                type="button"
                                                className={styles.scaleBtn}
                                                disabled={manualBusy}
                                                onClick={() => void handleUnlockManual()}
                                            >
                                                {manualBusy ? 'Verifying…' : 'Confirm Override'}
                                            </button>
                                            {manualError && <div className={styles.scaleError}>{manualError}</div>}
                                        </div>
                                    )}
                                </>
                            )}
                            </div>
                        </>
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
                                            {!completed && onUpdateItems && (
                                                <div className={styles.itemQtyControls}>
                                                    <button
                                                        type="button"
                                                        className={styles.itemQtyBtn}
                                                        disabled={line.qty <= 1 && items.length <= 1}
                                                        aria-label={`Decrease quantity of ${line.name}`}
                                                        onClick={() => void handleChangeLineQty(line.itemIndex, -1)}
                                                    >
                                                        −
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className={styles.itemQtyBtn}
                                                        aria-label={`Increase quantity of ${line.name}`}
                                                        onClick={() => void handleChangeLineQty(line.itemIndex, 1)}
                                                    >
                                                        +
                                                    </button>
                                                    {items.length > 1 && (
                                                        <button
                                                            type="button"
                                                            className={styles.itemRemoveBtn}
                                                            onClick={() => void handleChangeLineQty(line.itemIndex, -line.qty)}
                                                        >
                                                            Remove
                                                        </button>
                                                    )}
                                                </div>
                                            )}
                                        </td>
                                        <td>
                                            {line.qty} {line.qty === 1 ? 'pc' : 'pcs'} · est. {formatPounds(line.orderedLb)}
                                            <span className={styles.rowNote}>max {formatPounds(line.maxLb)}</span>
                                        </td>
                                        <td>
                                            {placed ? (
                                                <span className={styles.pendingCell}>start cutting to weigh</span>
                                            ) : (
                                                <>
                                                    <div className={styles.weightControlsRow}>
                                                        {!completed && !canTypeWeights && line.actual === null ? (
                                                            <button
                                                                type="button"
                                                                className={styles.lockedWeightTrigger}
                                                                onClick={() => {
                                                                    setManualModalOpen(true);
                                                                    setManualError(null);
                                                                }}
                                                            >
                                                                🔒 Weigh / Unlock
                                                            </button>
                                                        ) : (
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
                                                                placeholder={`est. ${line.orderedLb.toFixed(2)} lb`}
                                                                value={weights[line.key] ?? ''}
                                                                disabled={completed || !canTypeWeights}
                                                                title={!canTypeWeights ? 'Use connected USB Scale or click Unlock Manual Entry above' : undefined}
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
                                                                onChange={e => {
                                                                    setWeightSources(prev => ({ ...prev, [line.key]: 'manual' }));
                                                                    setWeights(prev => ({ ...prev, [line.key]: e.target.value }));
                                                                }}
                                                            />
                                                        )}
                                                        {!completed && canTypeWeights && (
                                                            <>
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
                                                                <button
                                                                    type="button"
                                                                    className={styles.padToggleBtn}
                                                                    onClick={() => addSplitPackage(line.key, weights[line.key] ?? '')}
                                                                >
                                                                    + Split Pkg
                                                                </button>
                                                            </>
                                                        )}
                                                    </div>
                                                    {!completed && (
                                                        <div className={styles.quickFillRow}>
                                                            {scaleConn && scaleReading && scaleReading.pounds > 0 && (
                                                                <button
                                                                    type="button"
                                                                    className={`${styles.quickFillBtn} ${styles.quickFillScale}`}
                                                                    onClick={() => {
                                                                        setWeightSources(prev => ({ ...prev, [line.key]: 'scale' }));
                                                                        setWeights(prev => ({
                                                                            ...prev,
                                                                            [line.key]: scaleReading.pounds.toFixed(2),
                                                                        }));
                                                                    }}
                                                                >
                                                                    ⚖️ Scale {scaleReading.pounds.toFixed(2)} lb
                                                                </button>
                                                            )}
                                                            {canTypeWeights && (
                                                                <>
                                                                    <button
                                                                        type="button"
                                                                        className={`${styles.quickFillBtn} ${styles.quickFillExact}`}
                                                                        onClick={() => {
                                                                            setWeightSources(prev => ({ ...prev, [line.key]: 'manual' }));
                                                                            setWeights(prev => ({
                                                                                ...prev,
                                                                                [line.key]: line.orderedLb.toFixed(2),
                                                                            }));
                                                                        }}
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
                                                                </>
                                                            )}
                                                        </div>
                                                    )}
                                                    {!completed && canTypeWeights && (pkgWeights[line.key]?.length ?? 0) > 0 && (
                                                        <div className={styles.pkgList}>
                                                            {(pkgWeights[line.key] || []).map((val, pIdx) => (
                                                                <div key={`${line.key}-pkg-${pIdx}`} className={styles.pkgRow}>
                                                                    <span className={styles.pkgTag}>Pkg {pIdx + 1}</span>
                                                                    <input
                                                                        type="text"
                                                                        inputMode="decimal"
                                                                        className={styles.pkgInput}
                                                                        aria-label={`Package ${pIdx + 1} weight for ${line.name}`}
                                                                        placeholder="0.00 lb"
                                                                        value={val}
                                                                        onChange={e => updateSplitPackage(line.key, pIdx, e.target.value)}
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        className={styles.itemRemoveBtn}
                                                                        aria-label={`Remove package ${pIdx + 1} for ${line.name}`}
                                                                        onClick={() => removeSplitPackage(line.key, pIdx)}
                                                                    >
                                                                        ✕
                                                                    </button>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                    {line.typoSuspected ? (
                                                        <span className={styles.typoWarn}>
                                                            ⚠️ Typo check: {line.actual} lb is way over {formatPounds(line.orderedLb)} — double-check the decimal before charging!
                                                        </span>
                                                    ) : line.severeShort ? (
                                                        <span className={styles.typoWarn}>
                                                            ⚠️ Short-weight typo check: {line.actual?.toFixed(2)} lb is {line.shortPct}% under the {formatPounds(line.orderedLb)} ordered — check for a missing digit!
                                                        </span>
                                                    ) : line.moderateShort ? (
                                                        <span className={styles.shortWarn}>
                                                            ⚠️ Short weight ({line.shortPct}% under {formatPounds(line.orderedLb)}) — double-check scale or confirm below.
                                                        </span>
                                                    ) : line.over ? (
                                                        <span className={styles.warn}>
                                                            Over max — bills at {formatPounds(line.maxLb)}, extra is on us.
                                                        </span>
                                                    ) : null}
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
                                            {!completed && onUpdateItems && (
                                                <div className={styles.itemQtyControls}>
                                                    <button
                                                        type="button"
                                                        className={styles.itemQtyBtn}
                                                        disabled={f.qty <= 1 && items.length <= 1}
                                                        aria-label={`Decrease quantity of ${f.name}`}
                                                        onClick={() => void handleChangeLineQty(f.itemIndex, -1)}
                                                    >
                                                        −
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className={styles.itemQtyBtn}
                                                        aria-label={`Increase quantity of ${f.name}`}
                                                        onClick={() => void handleChangeLineQty(f.itemIndex, 1)}
                                                    >
                                                        +
                                                    </button>
                                                    {items.length > 1 && (
                                                        <button
                                                            type="button"
                                                            className={styles.itemRemoveBtn}
                                                            onClick={() => void handleChangeLineQty(f.itemIndex, -f.qty)}
                                                        >
                                                            Remove
                                                        </button>
                                                    )}
                                                </div>
                                            )}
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

                    {!completed && onUpdateItems && (
                        <div className={styles.addItemBar}>
                            <div className={styles.addItemHead}>
                                <span className={styles.addItemTitle}>➕ Add Extra Cut, Rub, or Side to Ticket</span>
                                <button
                                    type="button"
                                    className={styles.scaleBtn}
                                    onClick={() => setAddOpen(prev => !prev)}
                                >
                                    {addOpen ? 'Hide' : '+ Add Item'}
                                </button>
                            </div>
                            <div className={styles.addItemPills}>
                                {MINI_CART_UPSELLS.map(u => (
                                    <button
                                        key={u.name}
                                        type="button"
                                        className={styles.addItemPill}
                                        onClick={() => void handleAddCatalogItem(u.name, u.price)}
                                    >
                                        + {u.name} ({u.price})
                                    </button>
                                ))}
                            </div>
                            {addOpen && (
                                <>
                                    <div className={styles.addItemSearchRow}>
                                        <input
                                            type="search"
                                            className={styles.addItemInput}
                                            aria-label="Search butcher catalog to add item to ticket"
                                            placeholder="Search catalog (e.g. Ribeye, Bratwurst, Butter, Sauce)…"
                                            value={addSearch}
                                            onChange={e => setAddSearch(e.target.value)}
                                        />
                                    </div>
                                    {catalogSearchResults.length > 0 && (
                                        <div className={styles.addItemResults}>
                                            {catalogSearchResults.map(item => (
                                                <button
                                                    key={item.name}
                                                    type="button"
                                                    className={styles.addItemResultBtn}
                                                    onClick={() => void handleAddCatalogItem(item.name, item.price)}
                                                >
                                                    <span>+ {item.name}</span>
                                                    <span className={styles.addItemPrice}>{item.price}</span>
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                    <div className={styles.addItemSearchRow}>
                                        <input
                                            type="text"
                                            className={styles.addItemInput}
                                            aria-label="Custom item name"
                                            placeholder="Or custom item name…"
                                            value={customName}
                                            onChange={e => setCustomName(e.target.value)}
                                        />
                                        <input
                                            type="text"
                                            inputMode="decimal"
                                            className={styles.refundInput}
                                            aria-label="Custom item price"
                                            placeholder="$ Price (e.g. 9.99)"
                                            value={customPrice}
                                            onChange={e => setCustomPrice(e.target.value)}
                                        />
                                        <button
                                            type="button"
                                            className={styles.scaleBtn}
                                            disabled={!customName.trim() || !customPrice.trim()}
                                            onClick={async () => {
                                                const num = Number.parseFloat(customPrice.replace(/[^0-9.]/g, ''));
                                                if (!Number.isFinite(num) || num <= 0) return;
                                                const formatted = customPrice.includes('/lb')
                                                    ? `$${num.toFixed(2)}/lb`
                                                    : `$${num.toFixed(2)}`;
                                                await handleAddCatalogItem(customName.trim(), formatted);
                                                setCustomName('');
                                                setCustomPrice('');
                                            }}
                                        >
                                            Add Custom
                                        </button>
                                    </div>
                                </>
                            )}
                        </div>
                    )}

                    {orderNote && orderNote.trim() && (
                        <div className={styles.butcherNoteBox}>
                            <strong>🔪 Butcher Note:</strong> {orderNote}
                        </div>
                    )}
                </div>

                <aside className={styles.card} aria-label="Payment and scale balance">
                    {(() => {
                        const hasSettledTotal =
                            completed &&
                            typeof balancePayment?.finalTotalCents === 'number' &&
                            balancePayment.finalTotalCents > 0;
                        const displayFinalTotal = hasSettledTotal
                            ? round2(balancePayment.finalTotalCents! / 100)
                            : summary.finalTotalWithTax;
                        const displayBalanceCharged =
                            completed && typeof balancePayment?.amountCents === 'number'
                                ? round2(balancePayment.amountCents / 100)
                                : Math.abs(netCardBalance);
                        const totalRefunded = round2(
                            (refunds || []).reduce((s, r) => s + (r.amountCents || 0), 0) / 100
                        );
                        const displayTaxRatio =
                            hasSettledTotal && !summary.allWeighed && summary.estTotalWithTax > 0
                                ? displayFinalTotal / summary.estTotalWithTax
                                : 1;
                        const displaySubtotal =
                            hasSettledTotal && !summary.allWeighed
                                ? round2(
                                      displayFinalTotal -
                                          round2(summary.estTax * displayTaxRatio)
                                  )
                                : summary.finalTotal;
                        return (
                            <>
                    <div className={styles.kicker}>
                        {weighed || completed ? 'Payment · final' : 'Payment · not final yet'}
                    </div>
                    <div className={styles.row}>
                        <span>{weighed || completed ? 'Weighed subtotal' : 'Estimated subtotal'}</span>
                        <span>{weighed || completed ? money(displaySubtotal) : `≈ ${money(summary.estTotal)}`}</span>
                    </div>
                    {(weighed || completed ? summary.finalTaxBreakdown : summary.estTaxBreakdown).buckets.map(b => (
                        <div className={styles.row} key={b.category}>
                            <span>{b.label}</span>
                            <span>
                                {weighed || completed
                                    ? money(round2(b.tax * displayTaxRatio))
                                    : `≈ ${money(b.tax)}`}
                            </span>
                        </div>
                    ))}
                    <div className={styles.row}>
                        <span>{weighed || completed ? 'Final total' : 'Estimated total'}</span>
                        <span>
                            {weighed || completed
                                ? money(displayFinalTotal)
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
                            {completed
                                ? 'Balance charged'
                                : weighed
                                  ? refundDue
                                      ? 'Refund due'
                                      : 'Balance to charge'
                                  : 'Estimated balance'}
                        </strong>
                        {weighed || completed ? (
                            <span className={styles.bigFinal}>{money(displayBalanceCharged)}</span>
                        ) : (
                            <span className={styles.bigEst}>≈ {money(summary.estBalanceWithTax)}</span>
                        )}
                    </div>

                    {completed && (
                        <>
                            <div className={styles.completeBadge} role="status">
                                ✓ Order Complete
                            </div>
                            <p className={`${styles.note} ${styles.noteOk}`}>
                                ✓{' '}
                                {balancePayment?.status === 'counter' || !hasSavedCard
                                    ? 'Paid at counter'
                                    : balancePayment?.status === 'refunded'
                                      ? 'Refunded'
                                      : 'Charged'}{' '}
                                {money(displayBalanceCharged)}. Picked up &amp; logged.
                            </p>
                        </>
                    )}

                    {refunds && refunds.length > 0 && (
                        <div className={styles.failBox} role="status">
                            <strong>
                                ↩️ Refund{refunds.length > 1 ? 's' : ''} Issued (−{money(totalRefunded)})
                            </strong>
                            {refunds.map((r, rIdx) => (
                                <span key={r.refundId || `ref-${rIdx}`}>
                                    −{money((r.amountCents || 0) / 100)}
                                    {r.action === 'void'
                                        ? ' (Void)'
                                        : r.action === 'partial_refund'
                                          ? ' (Partial)'
                                          : ' (Full)'}
                                    {r.reason ? ` · ${r.reason}` : ''}
                                </span>
                            ))}
                            <span>
                                Net kept: <strong>{money(Math.max(0, displayFinalTotal - totalRefunded))}</strong>
                            </span>
                        </div>
                    )}
                            </>
                        );
                    })()}

                    {completed ? null : ready ? (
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
                                    <strong>{charge.overCap ? 'Over Authorized Cap — Approval Required' : 'Card not charged'}</strong>
                                    <span>{charge.message}</span>
                                    {charge.overCap && (
                                        <div className={styles.addItemPills}>
                                            <button
                                                type="button"
                                                className={styles.scaleBtn}
                                                disabled={chargeWorking}
                                                onClick={() => void settleBalance('charge', { trimToCap: true })}
                                            >
                                                ✂️ Trim to Cap (${(charge.overCap.capCents / 100).toFixed(2)}) &amp; Charge
                                            </button>
                                            <button
                                                type="button"
                                                className={styles.scaleBtn}
                                                disabled={payLinkBusy}
                                                onClick={() => void handleSendPayLink()}
                                            >
                                                {payLinkBusy ? 'Sending…' : '📲 Send Customer Approval Pay Link'}
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )}
                            {needsWeights && (
                                <div className={styles.missingWeightsCallout} role="status">
                                    <strong>
                                        ⚖️ {missingWeightCount} of {summary.weightedLines.length}{' '}
                                        {summary.weightedLines.length === 1 ? 'cut still needs' : 'cuts still need'} a scale weight:
                                    </strong>{' '}
                                    {manualUnlocked
                                        ? 'Type each weight on the left (or tap = ordered lb / ⌨️ Pad) to enable charging.'
                                        : 'Use the USB Scale, Barcode / Camera Scan, or click 🔒 Weigh / Unlock on the left.'}
                                </div>
                            )}
                            {summary.anyShort && (
                                <label className={styles.shortConfirmLabel}>
                                    <input
                                        type="checkbox"
                                        checked={shortWeightConfirmed}
                                        onChange={e => setShortWeightConfirmed(e.target.checked)}
                                    />
                                    <span>Confirm short weight (&gt;10% under ordered) is intentional</span>
                                </label>
                            )}
                            <button
                                type="button"
                                className={styles.primaryBtn}
                                disabled={
                                    chargeWorking ||
                                    needsWeights ||
                                    savingWeight ||
                                    summary.anyTypo ||
                                    (summary.anyShort && !shortWeightConfirmed)
                                }
                                onClick={
                                    orderId
                                        ? () => settleBalance(hasSavedCard ? 'charge' : 'counter')
                                        : () => onCompleteOrder()
                                }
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
                                        setSaveWeightError(null);
                                        try {
                                            const netWeights: Record<string, string> = {};
                                            for (const w of summary.weightedLines) {
                                                if (w.actual !== null) {
                                                    netWeights[w.key] = w.actual.toFixed(2);
                                                }
                                            }
                                            await onSaveWeightAndReady(netWeights, summary.finalTotalWithTax);
                                            if (tareLb > 0) {
                                                setWeights(netWeights);
                                                setTareLb(0);
                                                setCustomTare('');
                                            }
                                        } catch (err) {
                                            setSaveWeightError(
                                                err instanceof Error ? err.message : 'Could not save weights. Please try again.'
                                            );
                                        } finally {
                                            setSavingWeight(false);
                                        }
                                    }}
                                >
                                    {savingWeight ? 'Saving Weight…' : '💾 Save Weight & Mark Ready (Pay Later)'}
                                </button>
                            )}
                            {saveWeightError && (
                                <div className={styles.failBox} role="alert">
                                    <strong>Could not save weights</strong>
                                    <span>{saveWeightError}</span>
                                </div>
                            )}
                            {hasSavedCard && !needsWeights && summary.finalBalance > 0 && (
                                <div className={styles.splitPayBox}>
                                    <button
                                        type="button"
                                        className={styles.scaleBtn}
                                        onClick={() => setSplitPayOpen(prev => !prev)}
                                    >
                                        {splitPayOpen ? 'Cancel Split Payment' : '💵 Split Payment (Cash / Gift Card + Card)'}
                                    </button>
                                    {splitPayOpen && (
                                        <>
                                            <div className={styles.refundRow}>
                                                <button
                                                    type="button"
                                                    className={`${styles.barcodeModeBtn} ${splitMethod === 'cash' ? styles.barcodeModeBtnActive : ''}`}
                                                    onClick={() => setSplitMethod('cash')}
                                                >
                                                    Cash
                                                </button>
                                                <button
                                                    type="button"
                                                    className={`${styles.barcodeModeBtn} ${splitMethod === 'gift_card' ? styles.barcodeModeBtnActive : ''}`}
                                                    onClick={() => setSplitMethod('gift_card')}
                                                >
                                                    Gift Card
                                                </button>
                                                <input
                                                    type="text"
                                                    inputMode="decimal"
                                                    className={styles.refundInput}
                                                    aria-label="Counter cash or gift card amount"
                                                    placeholder="$ Collected now"
                                                    value={splitCashInput}
                                                    onChange={e => setSplitCashInput(e.target.value)}
                                                />
                                            </div>
                                            {splitCashDollars > 0 && (
                                                <span className={styles.rowNote}>
                                                    {money(splitCashDollars)} {splitMethod === 'gift_card' ? 'Gift Card' : 'Cash'} at counter ·{' '}
                                                    <strong>{money(Math.max(0, netCardBalance))}</strong> charged to card on file
                                                </span>
                                            )}
                                        </>
                                    )}
                                </div>
                            )}
                            {chargeFailed && (
                                <>
                                    <button
                                        type="button"
                                        className={styles.payLinkBtn}
                                        disabled={payLinkBusy || netCardBalance < 0.5}
                                        onClick={() => void handleSendPayLink()}
                                    >
                                        {payLinkBusy
                                            ? 'Sending Stripe Pay Link…'
                                            : `📱 Text & Email Pay Link (${balanceLabel})`}
                                    </button>
                                    <button
                                        type="button"
                                        className={styles.printReceiptBtn}
                                        disabled={chargeWorking}
                                        onClick={() => settleBalance('counter')}
                                    >
                                        ✓ Paid at Counter · Complete
                                    </button>
                                </>
                            )}
                            {payLinkNotice && (
                                <div className={payLinkNotice.ok ? styles.refundMsgOk : styles.refundMsgErr}>
                                    {payLinkNotice.text}
                                </div>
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
                                        setSaveWeightError(null);
                                        try {
                                            const netWeights: Record<string, string> = {};
                                            for (const w of summary.weightedLines) {
                                                if (w.actual !== null) {
                                                    netWeights[w.key] = w.actual.toFixed(2);
                                                }
                                            }
                                            await onSaveWeightAndReady(netWeights, summary.finalTotalWithTax);
                                            if (tareLb > 0) {
                                                setWeights(netWeights);
                                                setTareLb(0);
                                                setCustomTare('');
                                            }
                                        } catch (err) {
                                            setSaveWeightError(
                                                err instanceof Error ? err.message : 'Could not save weights. Please try again.'
                                            );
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
                        disabled={(summary.weightedLines.length > 0 && !summary.allWeighed) || summary.anyTypo}
                        onClick={handlePrintPackageLabels}
                    >
                        {summary.weightedLines.length > 0 && !summary.allWeighed
                            ? '🏷️ Weigh All Cuts to Print Labels'
                            : '🏷️ Print Package Labels (USDA)'}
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


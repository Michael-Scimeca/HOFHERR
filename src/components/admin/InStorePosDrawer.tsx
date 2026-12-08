'use client';

import PaperTicketBackfill from './PaperTicketBackfill';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { normalizePhone } from '@/lib/phone';
import { formatCents, parseUnitPrice, priceWalkInLines, type WalkInLineInput } from '@/lib/walkIn';
import { DEPOT_CATEGORIES } from '@/app/online-orders/fallbackCatalogData';
import { describeTaxRates } from '@/lib/tax';
import styles from './InStorePosDrawer.module.css';

/** Fixed-price items ring up directly. By-the-pound cuts are priced ONLY from the scale label (see walkIn.ts). */
const BUTCHER_POPULAR_ITEMS = [
    { name: 'Boneless Ribeye', price: '$40.99/lb', emoji: '🥩' },
    { name: 'New York Strip', price: '$42.99/lb', emoji: '🥩' },
    { name: 'Filet Mignon', price: '$46.99/lb', emoji: '🥩' },
    { name: 'Marinated Skirt Steak', price: '$30.99/lb', emoji: '🥩' },
    { name: 'Sirloin Burger', price: '$11.99/lb', emoji: '🍔' },
    { name: 'Ground Sirloin', price: '$10.99/lb', emoji: '🥩' },
    { name: 'Bacon', price: '$14.99/lb', emoji: '🥓' },
    { name: 'House Bratwurst', price: '$8.99/lb', emoji: '🌭' },
    { name: 'Boneless Skinless Chicken Breast', price: '$9.99/lb', emoji: '🍗' },
    { name: 'Bone-In Ribeye', price: '$38.99/lb', emoji: '🥩' },
    { name: 'Berkshire Bone-In Pork Chop', price: '$12.99/lb', emoji: '🐷' },
    { name: 'Beef Stock', price: '$10.99', emoji: '🍲' },
];

const BUTCHER_QUICK_GROUPS = [
    { id: 'popular', label: '⭐ Most Common', items: BUTCHER_POPULAR_ITEMS },
    {
        id: 'steaks',
        label: '🥩 Steaks & Beef',
        items: [
            { name: 'Boneless Ribeye', price: '$40.99/lb', emoji: '🥩' },
            { name: 'Bone-In Ribeye', price: '$38.99/lb', emoji: '🥩' },
            { name: 'New York Strip', price: '$42.99/lb', emoji: '🥩' },
            { name: 'Filet Mignon', price: '$46.99/lb', emoji: '🥩' },
            { name: 'Marinated Skirt Steak', price: '$30.99/lb', emoji: '🥩' },
            { name: 'Hanger Steak', price: '$19.99/lb', emoji: '🥩' },
            { name: 'Sirloin Burger', price: '$11.99/lb', emoji: '🍔' },
            { name: 'Ground Sirloin', price: '$10.99/lb', emoji: '🥩' },
        ],
    },
    {
        id: 'pork-sausage',
        label: '🐷 Pork & Sausages',
        items: [
            { name: 'Bacon', price: '$14.99/lb', emoji: '🥓' },
            { name: 'Berkshire Bone-In Pork Chop', price: '$12.99/lb', emoji: '🐷' },
            { name: 'Baby Back Ribs', price: '$11.99/lb', emoji: '🍖' },
            { name: 'House Bratwurst', price: '$8.99/lb', emoji: '🌭' },
            { name: 'Andouille Sausage', price: '$11.99/lb', emoji: '🌭' },
            { name: 'Chicago Hot Links', price: '$10.99/lb', emoji: '🌭' },
            { name: 'Smoked Jalapeño Cheddar Brat', price: '$13.99/lb', emoji: '🌭' },
        ],
    },
    {
        id: 'poultry-prepared',
        label: '🍗 Poultry & Prepared',
        items: [
            { name: 'Boneless Skinless Chicken Breast', price: '$9.99/lb', emoji: '🍗' },
            { name: 'Split Chicken Wings', price: '$6.99/lb', emoji: '🍗' },
            { name: 'Pulled Pork', price: '$14.99', emoji: '🥪' },
            { name: 'Beef Stock', price: '$10.99', emoji: '🍲' },
            { name: 'Taylor Street Ragu', price: '$12.99', emoji: '🍲' },
            { name: 'Collard Greens', price: '$16.99', emoji: '🥬' },
        ],
    },
];

const DEPOT_POPULAR_ITEMS = [
    { name: 'Italian Beef Sandwich', price: '$14.99', emoji: '🥖' },
    { name: 'Rotisserie Chicken', price: '$22.99', emoji: '🍗' },
    { name: 'Sparrow Coffee 16oz', price: '$3.91', emoji: '☕' },
    { name: 'Sparrow Coffee 10oz', price: '$3.42', emoji: '☕' },
    { name: 'Croissant', price: '$4.00', emoji: '🥐' },
    { name: 'Almond Croissant', price: '$7.00', emoji: '🥐' },
    { name: 'Apple Fritter', price: '$6.00', emoji: '🍩' },
    { name: 'Chicken Tortilla Soup', price: '$16.99', emoji: '🍲' },
    { name: 'Posole Rojo', price: '$14.99', emoji: '🍲' },
    { name: 'Pulled Pork', price: '$14.99', emoji: '🥪' },
    { name: 'Kouign-Amann', price: '$5.00', emoji: '🥐' },
    { name: 'Hot Chocolate', price: '$3.50', emoji: '☕' },
];

/** The Depot sells pastries, coffee, grab-and-go, soups and prepared foods: Most Common first, then full Depot catalog. */
const DEPOT_QUICK_GROUPS = [
    { id: 'popular', label: '⭐ Most Common', items: DEPOT_POPULAR_ITEMS },
    ...DEPOT_CATEGORIES.map(c => ({
        id: c.id,
        label: `${c.emoji} ${c.label}`,
        items: c.items
            .filter(i => i.inStock !== false && i.price)
            .map(i => ({ name: i.name, price: i.price as string, emoji: c.emoji })),
    })).filter(g => g.items.length > 0),
];

interface PosLine extends WalkInLineInput {
    key: string;
}

interface Reader {
    id: string;
    label: string;
    status?: string;
    deviceType?: string;
}

interface MatchedCustomer {
    _id: string;
    name: string;
    email: string;
    phone: string;
    orderCount: number;
}

type CardState = 'idle' | 'sending' | 'waiting' | 'failed' | 'paid';

interface DoneSale {
    orderNumber: string;
    tender: 'cash' | 'card';
    totalCents: number;
    subtotalCents: number;
    taxCents: number;
    changeCents: number;
    store: 'butcher' | 'depot';
    lines: { name: string; unitPrice: string; qty: number; lbs?: number; amountCents: number }[];
    taxLines: { label: string; tax: number }[];
}

type PosLayoutId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

/** Ten layouts drawn from POS research (Toast, Square, McDonald's kiosk, deli/butcher scale flow). */
const POS_LAYOUTS: { id: PosLayoutId; label: string; desc: string }[] = [
    { id: 1, label: '#1 Quick Order', desc: 'Toast style: scan bar on top, tile grid left, ticket and Charge fixed on the right. The recommended default.' },
    { id: 2, label: '#2 Touch Grid', desc: 'Square style: big square tiles with bold prices and a slim ticket. Fastest to tap.' },
    { id: 3, label: '#3 Scan First', desc: 'Giant scan bar across the top, wide ticket on the left, small backup tiles on the right. Best when most sales are labels.' },
    { id: 4, label: '#4 Category Rail', desc: "McDonald's kiosk style: vertical category rail (Depot), big centered tiles, ticket on the right." },
    { id: 5, label: '#5 Ticket Left', desc: 'Ticket and Charge on the left, items on the right. For counters where the scale sits on the right.' },
    { id: 6, label: '#6 Pay Dock', desc: 'Scan and tiles on top; ticket and payment side by side underneath in one red-framed dock.' },
    { id: 7, label: '#7 Gloved Kiosk', desc: 'Oversized tiles, inputs and Charge button for wet or gloved hands.' },
    { id: 8, label: '#8 Speed Screen', desc: 'Dense small tiles so a long Depot menu fits without scrolling.' },
    { id: 9, label: '#9 Handheld Stack', desc: 'Toast Go style single column: scan, ticket and Charge first, items below. Good for a small tablet.' },
    { id: 10, label: '#10 Menu Board', desc: 'Items as rows like a price board in the case, two columns, ticket on the right.' },
];

const QUICK_AREA_CODES = ['847', '224', '312'] as const;

function formatPhoneInput(raw: string): string {
    const d = raw.replace(/\D/g, '').slice(0, 10);
    if (d.length <= 3) return d;
    if (d.length <= 6) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
    return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

export default function InStorePosDrawer({ alwaysOpen = false, onSaleComplete }: { alwaysOpen?: boolean; onSaleComplete?: () => void }) {
    const [openState, setOpen] = useState(false);
    const open = alwaysOpen || openState;
    const [layoutId, setLayoutId] = useState<PosLayoutId>(1);
    const [phone, setPhone] = useState('');
    const [customerName, setCustomerName] = useState('');
    const [storeId, setStoreId] = useState<'butcher' | 'depot'>('butcher');
    const [tender, setTender] = useState<'card' | 'cash'>('card');
    const [lines, setLines] = useState<PosLine[]>([]);
    const [pendingCut, setPendingCut] = useState<{ name: string; price: string } | null>(null);
    const [scan, setScan] = useState('');
    const [customName, setCustomName] = useState('');
    const [customPrice, setCustomPrice] = useState('');
    const [cashIn, setCashIn] = useState('');
    const [matched, setMatched] = useState<MatchedCustomer | null>(null);
    const [guestHistory, setGuestHistory] = useState<{ orderNumber: string; createdAt: string; totalCents: number; store: string }[]>([]);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [readers, setReaders] = useState<Reader[]>([]);
    const [readerId, setReaderId] = useState('');
    const [testMode, setTestMode] = useState(false);
    const [regCode, setRegCode] = useState('');
    const [cardState, setCardState] = useState<CardState>('idle');
    const [cardMsg, setCardMsg] = useState('');
    const [activeOrderId, setActiveOrderId] = useState('');
    const [done, setDone] = useState<DoneSale | null>(null);
    const phoneRef = useRef<HTMLInputElement>(null);
    const nameRef = useRef<HTMLInputElement>(null);
    const scanRef = useRef<HTMLInputElement>(null);
    const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

    const digits = normalizePhone(phone);
    const taxStore = storeId === 'depot' ? 'winnetka' : 'northfield';
    const [butcherGroup, setButcherGroup] = useState<string>('popular');
    const [depotGroup, setDepotGroup] = useState<string>('popular');
    const activeGroups = storeId === 'depot' ? DEPOT_QUICK_GROUPS : BUTCHER_QUICK_GROUPS;
    const activeGroupId = storeId === 'depot' ? depotGroup : butcherGroup;
    const setActiveGroupId = storeId === 'depot' ? setDepotGroup : setButcherGroup;
    const quickItems = (activeGroups.find(g => g.id === activeGroupId) ?? activeGroups[0])?.items ?? [];
    const isPopularTab = activeGroupId === 'popular';
    const storeLabel = storeId === 'depot' ? 'The Depot · 754 Elm St, Winnetka' : 'The Butcher Shop · 300 Happ Rd, Northfield';
    const taxNote = describeTaxRates(taxStore);
    const switchStore = (id: 'butcher' | 'depot') => {
        if (id === storeId) return;
        setStoreId(id);
        setPendingCut(null);
        setReaders([]);
        setReaderId('');
    };

    // Live preview uses the same pricing code the server uses; the server total is the one that is charged.
    const preview = useMemo(() => {
        if (lines.length === 0) return null;
        return priceWalkInLines(lines, taxStore);
    }, [lines, taxStore]);
    const totals = preview && preview.ok ? preview.totals : null;

    useEffect(() => {
        if (digits.length < 10) {
            setMatched(null);
            setGuestHistory([]);
            return;
        }
        const controller = new AbortController();
        fetch(`/api/admin/instore-order?phone=${digits}`, { signal: controller.signal })
            .then(r => (r.ok ? r.json() : null))
            .then(data => {
                if (controller.signal.aborted) return;
                setMatched(data?.customer ?? null);
                setGuestHistory(Array.isArray(data?.guestHistory) ? data.guestHistory : []);
            })
            .catch(() => {});
        return () => controller.abort();
    }, [digits]);

    // Downtime banner: ask /api/health every minute so staff know to switch to Paper Mode instead of guessing.
    const [systemDown, setSystemDown] = useState<string>('');
    useEffect(() => {
        if (!open) return;
        let cancelled = false;
        const check = async () => {
            try {
                const res = await fetch('/api/health', { cache: 'no-store' });
                if (!res.ok) {
                    const errData = await res.json().catch(() => null);
                    if (cancelled) return;
                    const bad = errData?.checks ? Object.entries(errData.checks).filter(([, v]) => v === 'down').map(([k]) => k) : [];
                    setSystemDown(bad.length ? bad.join(' and ') : 'the server');
                    return;
                }
                const data = await res.json().catch(() => null);
                if (cancelled) return;
                const bad = data?.checks ? Object.entries(data.checks).filter(([, v]) => v === 'down').map(([k]) => k) : [];
                setSystemDown(bad.length === 0 ? '' : bad.join(' and '));
            } catch {
                if (!cancelled) setSystemDown('the internet connection');
            }
        };
        void check();
        const timer = setInterval(check, 60000);
        return () => {
            cancelled = true;
            clearInterval(timer);
        };
    }, [open]);

    const loadReaders = useCallback(async () => {
        try {
            const res = await fetch(`/api/admin/terminal/readers?store=${storeId}`);
            if (!res.ok) return;
            const data = await res.json();
            setReaders(data.readers ?? []);
            setTestMode(Boolean(data.testMode));
            setReaderId(prev => (data.readers?.some((r: Reader) => r.id === prev) ? prev : data.readers?.[0]?.id ?? ''));
        } catch {
            /* reader list is optional until a card sale */
        }
    }, [storeId]);

    useEffect(() => {
        if (open) loadReaders();
    }, [open, loadReaders]);

    useEffect(() => () => {
        if (pollRef.current) clearInterval(pollRef.current);
    }, []);

    const addFixed = (name: string, price: string) => {
        setLines(prev => {
            const idx = prev.findIndex(l => l.name === name && !l.barcode && l.unitPrice === price);
            if (idx >= 0) {
                const next = [...prev];
                next[idx] = { ...next[idx], qty: (next[idx].qty ?? 1) + 1 };
                return next;
            }
            return [...prev, { key: crypto.randomUUID(), name, unitPrice: price, qty: 1 }];
        });
    };

    const pickCut = (name: string, price: string) => {
        if (parseUnitPrice(price).perLb) {
            setPendingCut({ name, price });
            setError('');
            scanRef.current?.focus();
        } else {
            addFixed(name, price);
        }
    };

    /** A keyboard-wedge scanner types the label digits and presses Enter. */
    const handleScan = (e: React.FormEvent) => {
        e.preventDefault();
        const code = scan.replace(/\D/g, '');
        setScan('');
        if (!code) return;
        if (!pendingCut) {
            setError('Tap the cut first (for example Boneless Ribeye), then scan its scale label.');
            return;
        }
        const check = priceWalkInLines([{ name: pendingCut.name, unitPrice: pendingCut.price, barcode: code }], taxStore);
        if (!check.ok) {
            setError(check.error);
            return;
        }
        setError('');
        setLines(prev => [...prev, { key: crypto.randomUUID(), name: pendingCut.name, unitPrice: pendingCut.price, barcode: code }]);
        scanRef.current?.focus();
    };

    const addCustom = () => {
        const name = customName.trim();
        if (!name) return;
        const price = customPrice.trim().startsWith('$') ? customPrice.trim() : `$${customPrice.trim() || '0.00'}`;
        if (parseUnitPrice(price).perLb) {
            setError('Custom items need a fixed price. Weighed items come from the scale label.');
            return;
        }
        addFixed(name, price);
        setCustomName('');
        setCustomPrice('');
        setError('');
    };

    const resetSale = () => {
        setLines([]);
        setPendingCut(null);
        setCashIn('');
        setPhone('');
        setCustomerName('');
        setMatched(null);
        setCardState('idle');
        setCardMsg('');
        setActiveOrderId('');
        setError('');
        loadReaders();
        scanRef.current?.focus();
    };

    const buildDone = (orderNumber: string, t: 'cash' | 'card', changeCents: number): DoneSale | null => {
        if (!totals) return null;
        return {
            orderNumber,
            tender: t,
            totalCents: totals.totalCents,
            subtotalCents: totals.subtotalCents,
            taxCents: totals.taxCents,
            changeCents,
            store: storeId,
            lines: totals.lines.map(l => ({ name: l.name, unitPrice: l.unitPrice, qty: l.qty, lbs: l.lbs, amountCents: l.amountCents })),
            taxLines: totals.tax.buckets.map(b => ({ label: b.label, tax: b.tax })),
        };
    };

    const stopPolling = () => {
        if (pollRef.current) clearInterval(pollRef.current);
        pollRef.current = null;
    };

    const pollCard = (orderId: string, orderNumber: string) => {
        stopPolling();
        let ticks = 0;
        pollRef.current = setInterval(async () => {
            ticks += 1;
            try {
                const res = await fetch(`/api/admin/terminal/status?orderId=${orderId}`);
                if (!res.ok) return;
                const data = await res.json();
                if (data.state === 'succeeded') {
                    stopPolling();
                    setCardState('paid');
                    setDone(buildDone(orderNumber, 'card', 0));
                    onSaleComplete?.();
                } else if (data.state === 'failed' || data.state === 'canceled') {
                    stopPolling();
                    setCardState('failed');
                    setCardMsg(data.message || 'The card was not approved. Try again or use another card.');
                } else if (ticks > 150) {
                    stopPolling();
                    setCardState('failed');
                    setCardMsg('No card was presented in time. Cancel the sale or send it to the reader again.');
                }
            } catch {
                /* keep polling */
            }
        }, 1500);
    };

    const submitSale = async () => {
        setError('');
        if (!totals) return;
        if (tender === 'card' && !readerId) {
            setError('Pick a card reader, or register one below.');
            return;
        }
        if (tender === 'cash' && Math.round((Number(cashIn) || 0) * 100) < totals.totalCents) {
            setError('Cash received is less than the total.');
            return;
        }
        setBusy(true);
        try {
            const res = await fetch('/api/admin/instore-order', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    phone,
                    customerName,
                    storeId,
                    tender,
                    cashTendered: tender === 'cash' ? Number(cashIn) : undefined,
                    items: lines.map(l => ({ name: l.name, unitPrice: l.unitPrice, qty: l.qty ?? 1, barcode: l.barcode })),
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data.error || 'Could not ring up the sale.');
                return;
            }
            if (tender === 'cash') {
                setDone(buildDone(data.orderNumber, 'cash', data.totals?.changeCents ?? 0));
                onSaleComplete?.();
                return;
            }
            setActiveOrderId(data.orderId);
            setCardState('sending');
            setCardMsg('');
            const charge = await fetch('/api/admin/terminal/charge', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderId: data.orderId, readerId }),
            });
            const chargeData = await charge.json();
            if (!charge.ok) {
                setCardState('failed');
                setCardMsg(chargeData.error || 'Could not reach the card reader.');
                return;
            }
            setCardState('waiting');
            pollCard(data.orderId, data.orderNumber);
        } catch {
            setError('Network error. Check the connection and try again, or use the register.');
        } finally {
            setBusy(false);
        }
    };

    const retryCard = async () => {
        if (!activeOrderId || !readerId) return;
        setCardState('sending');
        setCardMsg('');
        const charge = await fetch('/api/admin/terminal/charge', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId: activeOrderId, readerId }),
        });
        const data = await charge.json();
        if (!charge.ok) {
            setCardState('failed');
            setCardMsg(data.error || 'Could not reach the card reader.');
            return;
        }
        setCardState('waiting');
        pollCard(activeOrderId, done?.orderNumber ?? '');
    };

    const cancelCard = async () => {
        stopPolling();
        if (activeOrderId) {
            await fetch('/api/admin/terminal/cancel', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderId: activeOrderId }),
            }).catch(() => {});
        }
        setCardState('idle');
        setCardMsg('');
        setActiveOrderId('');
    };

    const registerReader = async (simulated: boolean) => {
        setError('');
        const res = await fetch('/api/admin/terminal/readers', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ store: storeId, registrationCode: regCode, simulated, label: simulated ? 'Test reader' : undefined }),
        });
        const data = await res.json();
        if (!res.ok) {
            setError(data.error || 'Could not register the reader.');
            return;
        }
        setRegCode('');
        await loadReaders();
    };

    const printReceipt = (sale: DoneSale) => {
        const w = window.open('', '_blank', 'width=380,height=640');
        if (!w) return;
        const store = sale.store === 'depot' ? 'The Depot · 754 Elm St, Winnetka' : 'The Butcher Shop · 300 Happ Rd, Northfield';
        const rows = sale.lines
            .map(l => {
                const weighed = l.lbs
                    ? `<div class="s">Net wt ${l.lbs.toFixed(2)} lb @ ${l.unitPrice} · Tare per label</div>`
                    : `<div class="s">${l.qty} × ${l.unitPrice}</div>`;
                return `<div class="r"><span>${l.name}</span><b>${formatCents(l.amountCents)}</b></div>${weighed}`;
            })
            .join('');
        const taxRows = sale.taxLines.map(t => `<div class="r"><span>${t.label}</span><span>$${t.tax.toFixed(2)}</span></div>`).join('');
        w.document.write(`<html><head><title>${sale.orderNumber}</title><style>
          body{font-family:monospace;font-size:12px;width:300px;margin:8px auto}
          .r{display:flex;justify-content:space-between;gap:8px}.s{color:#444;margin-bottom:4px}
          h1{font-size:16px;text-align:center;margin:0}p{text-align:center;margin:2px 0}hr{border:0;border-top:1px dashed #000}
        </style></head><body>
          <h1>HOFHERR MEAT CO.</h1><p>${store}</p><p>${new Date().toLocaleString()}</p><p>${sale.orderNumber}</p><hr/>
          ${rows}<hr/>
          <div class="r"><span>Subtotal</span><span>${formatCents(sale.subtotalCents)}</span></div>
          ${taxRows}
          <div class="r"><b>TOTAL</b><b>${formatCents(sale.totalCents)}</b></div>
          <div class="r"><span>Paid by</span><span>${sale.tender === 'cash' ? 'Cash' : 'Card'}</span></div>
          ${sale.tender === 'cash' ? `<div class="r"><span>Change</span><span>${formatCents(sale.changeCents)}</span></div>` : ''}
          <hr/><p>Refunds with receipt. Thank you!</p>
          <script>window.onload=function(){window.print()}</script></body></html>`);
        w.document.close();
    };

    const changeDue = totals ? Math.max(0, Math.round((Number(cashIn) || 0) * 100) - totals.totalCents) : 0;
    const locked = cardState === 'sending' || cardState === 'waiting';
    const activeLayout = POS_LAYOUTS.find(l => l.id === layoutId) ?? POS_LAYOUTS[0];
    const layoutClass = styles[`layout${layoutId}` as keyof typeof styles] ?? '';

    return (
        <section className={`${styles.wrap} ${layoutClass}`} aria-label="Walk-In Counter Sale">
            <div className={styles.headerBar}>
                <button type="button" className={styles.header} onClick={() => !alwaysOpen && setOpen(o => !o)} aria-expanded={open}>
                    <div>
                        <span className={styles.headerTitle}>🧾 New Walk-In Sale</span>
                        <span className={styles.headerSub}>
                            Scan the scale label, take cash or tap a card on the reader. Tax is calculated here, the same as online.
                        </span>
                    </div>
                    {!alwaysOpen && <span>{open ? '▲ Hide' : '▼ Open Walk-In Sale'}</span>}
                </button>
                {open && (
                    <div className={styles.layoutPickerBar} role="group" aria-label="Walk-in POS layout previews">
                        <span className={styles.layoutPickerLabel}>Layout Preview:</span>
                        <div className={styles.layoutPickerPills}>
                            {POS_LAYOUTS.map(opt => (
                                <button
                                    key={opt.id}
                                    type="button"
                                    className={`${styles.layoutPill} ${layoutId === opt.id ? styles.layoutPillActive : ''}`}
                                    onClick={() => setLayoutId(opt.id)}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>
                        <span className={styles.layoutPickerDesc}>{activeLayout.desc}</span>
                    </div>
                )}
            </div>

            {open && (
                <div className={styles.body}>
                    {systemDown && (
                        <div className={styles.downBanner} role="alert">
                            ⚠️ Can&apos;t reach {systemDown}. Cards may fail. Switch to <strong>Paper Mode</strong>: numbered paper ticket, cash or the old register,
                            and enter the sale here when this banner clears.
                        </div>
                    )}
                    {done ? (
                        <div className={styles.successMsg} role="status">
                            ✓ {done.orderNumber} paid by {done.tender} · {formatCents(done.totalCents)}
                            {done.tender === 'cash' ? ` · change ${formatCents(done.changeCents)}` : ''}
                            <div className={`${styles.row} ${styles.mtSm}`}>
                                <button type="button" className={styles.quickBtn} onClick={() => printReceipt(done)}>🖨 Print receipt</button>
                                <button type="button" className={styles.submitBtn} onClick={() => { setDone(null); resetSale(); }}>
                                    New sale
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className={styles.workspace}>
                            <div className={styles.areaStore}>
                                <div className={styles.blockLabel}>
                                    <span className={styles.stepNum}>01</span> Store &amp; Customer
                                </div>
                                <div className={styles.storeCustomerRow}>
                                    <div className={styles.storeToggleGroup}>
                                        <button type="button" className={`${styles.quickBtn} ${styles.storeBtn} ${storeId === 'butcher' ? styles.pillActive : ''}`} onClick={() => switchStore('butcher')} disabled={locked}>🥩 Butcher Shop</button>
                                        <button type="button" className={`${styles.quickBtn} ${styles.storeBtn} ${storeId === 'depot' ? styles.pillActiveDepot : ''}`} onClick={() => switchStore('depot')} disabled={locked}>🏪 The Depot</button>
                                    </div>
                                    <div className={styles.customerInputs}>
                                        <div className={styles.fieldGroup}>
                                            <div className={styles.fieldHeaderRow}>
                                                <label htmlFor="walkin-phone" className={styles.fieldLabel}>
                                                    📞 Customer Phone <span className={styles.fieldOpt}>(optional)</span>
                                                </label>
                                                {digits.length === 0 && (
                                                    <div className={styles.areaCodeRow}>
                                                        {QUICK_AREA_CODES.map(code => (
                                                            <button
                                                                key={code}
                                                                type="button"
                                                                className={styles.areaCodeChip}
                                                                onClick={() => {
                                                                    setPhone(`(${code}) `);
                                                                    phoneRef.current?.focus();
                                                                }}
                                                                disabled={locked}
                                                            >
                                                                {code}
                                                            </button>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                            <div className={styles.inputWrap}>
                                                <input
                                                    ref={phoneRef}
                                                    id="walkin-phone"
                                                    type="tel"
                                                    inputMode="tel"
                                                    autoComplete="off"
                                                    value={phone}
                                                    onChange={e => setPhone(formatPhoneInput(e.target.value))}
                                                    onKeyDown={e => {
                                                        if (e.key === 'Enter') {
                                                            e.preventDefault();
                                                            if (!matched) nameRef.current?.focus();
                                                            else scanRef.current?.focus();
                                                        }
                                                    }}
                                                    placeholder="(847) 555-1234"
                                                    aria-label="Customer phone number, optional"
                                                    className={`${styles.input} ${styles.customerInputBig}`}
                                                    disabled={locked}
                                                />
                                                {phone && (
                                                    <button
                                                        type="button"
                                                        className={styles.inputClearBtn}
                                                        onClick={() => {
                                                            setPhone('');
                                                            setMatched(null);
                                                            phoneRef.current?.focus();
                                                        }}
                                                        aria-label="Clear phone number"
                                                    >
                                                        ✕
                                                    </button>
                                                )}
                                            </div>
                                        </div>

                                        {!matched && guestHistory.length > 0 && (
                                            <div className={styles.fieldGroup} role="status">
                                                <strong>Seen before at the counter:</strong>{' '}
                                                {guestHistory.length} recent order{guestHistory.length === 1 ? '' : 's'}, last on{' '}
                                                {new Date(guestHistory[0].createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                                                {' '}(${(guestHistory[0].totalCents / 100).toFixed(2)}). No website account yet.
                                            </div>
                                        )}
                                        <p style={{ fontSize: '0.75rem', opacity: 0.75, margin: '0 0 0.5rem' }}>
                                            Say: &ldquo;Name and number are optional. We save them with the order so we can find it later and text you when it&rsquo;s ready. No marketing texts unless you sign up for them.&rdquo;
                                        </p>

                                        {!matched && (
                                            <div className={styles.fieldGroup}>
                                                <div className={styles.fieldHeaderRow}>
                                                    <label htmlFor="walkin-name" className={styles.fieldLabel}>
                                                        👤 Customer Name <span className={styles.fieldOpt}>(optional)</span>
                                                    </label>
                                                </div>
                                                <div className={styles.inputWrap}>
                                                    <input
                                                        ref={nameRef}
                                                        id="walkin-name"
                                                        type="text"
                                                        autoComplete="off"
                                                        autoCapitalize="words"
                                                        value={customerName}
                                                        onChange={e => setCustomerName(e.target.value)}
                                                        onKeyDown={e => {
                                                            if (e.key === 'Enter') {
                                                                e.preventDefault();
                                                                scanRef.current?.focus();
                                                            }
                                                        }}
                                                        placeholder="First & last name"
                                                        aria-label="Customer name"
                                                        className={`${styles.input} ${styles.customerInputBig}`}
                                                        disabled={locked}
                                                    />
                                                    {customerName && (
                                                        <button
                                                            type="button"
                                                            className={styles.inputClearBtn}
                                                            onClick={() => {
                                                                setCustomerName('');
                                                                nameRef.current?.focus();
                                                            }}
                                                            aria-label="Clear customer name"
                                                        >
                                                            ✕
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                                {matched && (
                                    <div className={styles.matchBadge}>
                                        ✓ Matched profile: <strong>{matched.name}</strong> · {matched.orderCount} past orders. This sale will sync to their account.
                                    </div>
                                )}
                                <div className={styles.taxBanner}>
                                    Selling at <strong>{storeLabel}</strong>. Tax: {taxNote}. Card sales go to this store&apos;s reader.
                                </div>
                            </div>

                            <div className={styles.areaCatalog}>
                                <div className={styles.blockLabel}>
                                    <span className={styles.stepNum}>02</span> Cuts &amp; Scale Scan
                                </div>

                                <form onSubmit={handleScan} className={styles.scannerBox}>
                                    <input
                                        ref={scanRef}
                                        type="text"
                                        inputMode="numeric"
                                        value={scan}
                                        onChange={e => setScan(e.target.value)}
                                        placeholder={pendingCut ? `Scan scale label for ${pendingCut.name}…` : 'Tap a ⚖ cut, then scan its scale label'}
                                        aria-label="Scan scale label barcode"
                                        className={`${styles.input} ${styles.scanInput}`}
                                        disabled={locked}
                                    />
                                    <button type="submit" className={`${styles.quickBtn} ${styles.scanBtn}`} disabled={locked}>Add label</button>
                                </form>

                                <div className={styles.depotGroupRow}>
                                    {activeGroups.map(g => (
                                        <button
                                            key={g.id}
                                            type="button"
                                            className={`${styles.quickBtn} ${g.id === 'popular' ? styles.popularTabBtn : ''} ${g.id === activeGroupId ? (storeId === 'depot' ? styles.pillActiveDepot : styles.pillActive) : ''}`}
                                            onClick={() => setActiveGroupId(g.id)}
                                        >
                                            {g.label}
                                        </button>
                                    ))}
                                </div>

                                <div className={`${styles.quickGrid} ${isPopularTab ? styles.popularBigGrid : ''}`}>
                                    {quickItems.map(cut => {
                                        const isWeighted = parseUnitPrice(cut.price).perLb;
                                        const isSelected = pendingCut?.name === cut.name;
                                        return (
                                            <button
                                                key={cut.name}
                                                type="button"
                                                className={`${styles.quickBtn} ${styles.cutTile} ${isPopularTab ? styles.bigCutTile : ''} ${storeId === 'depot' ? styles.cutTileDepot : ''} ${isSelected ? (storeId === 'depot' ? styles.pillActiveDepot : styles.pillActive) : ''}`}
                                                onClick={() => pickCut(cut.name, cut.price)}
                                                disabled={locked}
                                            >
                                                <span className={styles.cutTileTop}>
                                                    <span className={styles.cutTileEmoji} aria-hidden="true">{cut.emoji}</span>
                                                    <span className={styles.cutTileMode}>
                                                        {isWeighted ? '⚖ Scale' : '+ 1-Tap'}
                                                    </span>
                                                </span>
                                                <span className={styles.cutTileName}>{cut.name}</span>
                                                <span className={styles.cutTilePrice}>{cut.price}</span>
                                            </button>
                                        );
                                    })}
                                </div>

                                <div className={styles.customRow}>
                                    <input type="text" value={customName} onChange={e => setCustomName(e.target.value)} placeholder="Other item (fixed price)" className={styles.input} disabled={locked} />
                                    <input type="text" value={customPrice} onChange={e => setCustomPrice(e.target.value)} placeholder="$ Price" className={`${styles.input} ${styles.priceInput}`} disabled={locked} />
                                    <button type="button" className={styles.quickBtn} onClick={addCustom} disabled={locked}>+ Add</button>
                                </div>
                            </div>

                            <div className={styles.areaCheckout}>
                                <div className={styles.blockLabel}>
                                    <span className={styles.stepNum}>03</span> Ticket &amp; Payment
                                </div>

                                <div className={styles.ticketPanel}>
                                    {totals ? (
                                        <div className={styles.ticketList}>
                                            {totals.lines.map((l, i) => (
                                                <div key={lines[i].key} className={styles.ticketItem}>
                                                    <span>
                                                        {l.fromLabel ? `${l.lbs?.toFixed(2) ?? ''} lb ` : `${l.qty}× `}<strong>{l.name}</strong>
                                                        {l.fromLabel ? ` (label)` : ` (${l.unitPrice})`} · {formatCents(l.amountCents)}
                                                    </span>
                                                    <button type="button" className={styles.removeBtn} onClick={() => setLines(prev => prev.filter(x => x.key !== lines[i].key))} aria-label={`Remove ${l.name}`} disabled={locked}>✕</button>
                                                </div>
                                            ))}
                                            <div className={styles.totalsBox}>
                                                <div><span>Subtotal</span><span>{formatCents(totals.subtotalCents)}</span></div>
                                                {totals.tax.buckets.map(b => (
                                                    <div key={b.category}><span>{b.label}</span><span>${b.tax.toFixed(2)}</span></div>
                                                ))}
                                                <div className={styles.totalRow}><span>Total</span><span>{formatCents(totals.totalCents)}</span></div>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className={styles.emptyTicket}>
                                            <span className={styles.emptyTicketIcon}>🧾</span>
                                            <span>Tap a cut or scan a label to start this counter ticket.</span>
                                        </div>
                                    )}
                                </div>

                                <div className={styles.paymentBox}>
                                    <div className={styles.tenderToggleGroup}>
                                        <button type="button" className={`${styles.quickBtn} ${styles.tenderBtn} ${tender === 'card' ? styles.pillActive : ''}`} onClick={() => setTender('card')} disabled={locked}>💳 Card / Tap</button>
                                        <button type="button" className={`${styles.quickBtn} ${styles.tenderBtn} ${tender === 'cash' ? styles.pillActive : ''}`} onClick={() => setTender('cash')} disabled={locked}>💵 Cash</button>
                                    </div>
                                    {tender === 'cash' && (
                                        <div className={styles.row}>
                                            <input type="number" step="0.01" min="0" value={cashIn} onChange={e => setCashIn(e.target.value)} placeholder="Cash received $" aria-label="Cash received" className={styles.input} />
                                            {totals && cashIn && <strong className={styles.changeDue}>Change {formatCents(changeDue)}</strong>}
                                        </div>
                                    )}
                                    {tender === 'card' && (
                                        <select value={readerId} onChange={e => setReaderId(e.target.value)} aria-label="Card reader" className={styles.input} disabled={locked}>
                                            {readers.length === 0 && <option value="">No reader registered</option>}
                                            {readers.map(r => (
                                                <option key={r.id} value={r.id}>{r.label}{r.status ? ` (${r.status})` : ''}</option>
                                            ))}
                                        </select>
                                    )}
                                </div>

                                {tender === 'card' && readers.length === 0 && (
                                    <div className={styles.guestBadge}>
                                        No card reader is set up for this store yet. Power on the reader, read the registration code from its screen and enter it here.
                                        <div className={`${styles.row} ${styles.mtSm}`}>
                                            <input type="text" value={regCode} onChange={e => setRegCode(e.target.value)} placeholder="Registration code (e.g. sepia-cobalt-fern)" className={styles.input} />
                                            <button type="button" className={styles.quickBtn} onClick={() => registerReader(false)} disabled={!regCode.trim()}>Register reader</button>
                                            {testMode && <button type="button" className={styles.quickBtn} onClick={() => registerReader(true)}>Add simulated reader (test mode)</button>}
                                        </div>
                                    </div>
                                )}

                                {cardState === 'waiting' && <div className={styles.guestBadge} role="status">Waiting for the customer to tap, insert or swipe on the reader…</div>}
                                {cardState === 'sending' && <div className={styles.guestBadge} role="status">Sending {totals ? formatCents(totals.totalCents) : ''} to the reader…</div>}
                                {cardState === 'failed' && <div className={styles.errorMsg} role="alert">⚠️ {cardMsg}</div>}
                                {preview && !preview.ok && lines.length > 0 && <div className={styles.errorMsg} role="alert">⚠️ {preview.error}</div>}
                                {error && <div className={styles.errorMsg} role="alert">⚠️ {error}</div>}

                                <div className={styles.chargeRow}>
                                    {cardState === 'failed' ? (
                                        <>
                                            <button type="button" className={styles.submitBtn} onClick={retryCard}>Send to reader again</button>
                                            <button type="button" className={styles.quickBtn} onClick={cancelCard}>Cancel sale</button>
                                        </>
                                    ) : locked ? (
                                        <button type="button" className={styles.quickBtn} onClick={cancelCard}>Cancel card payment</button>
                                    ) : (
                                        <button type="button" className={styles.submitBtn} onClick={submitSale} disabled={busy || !totals}>
                                            {busy ? 'Working…' : tender === 'card' ? `Charge ${totals ? formatCents(totals.totalCents) : ''} on reader` : `Take cash ${totals ? formatCents(totals.totalCents) : ''}`}
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            )}
            <PaperTicketBackfill />
        </section>
    );
}

'use client';

import Image from 'next/image';
import CameraBarcodeScanner from '@/app/admin/CameraBarcodeScanner';
import PaperTicketBackfill from './PaperTicketBackfill';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { normalizePhone } from '@/lib/phone';
import { formatCents, parseUnitPrice, priceWalkInLines, type WalkInLineInput } from '@/lib/walkIn';
import {
    connectHidScale,
    connectSerialScale,
    isWebHidSupported,
    isWebSerialSupported,
    parseScaleBarcode,
    type ScaleConnection,
    type ScaleReading,
} from '@/lib/scaleReader';
import { BUTCHER_QUICK_GROUPS, DEPOT_QUICK_GROUPS } from '@/lib/posCatalogGroups';
import { describeTaxRates } from '@/lib/tax';
import { SMS_MARKETING_CONSENT_TEXT } from '@/lib/smsConsent';
import styles from './InStorePosDrawer.module.css';

interface PosLine extends WalkInLineInput {
    key: string;
    /** Optional per-package weights when staff split a cut into individual weighed packages. */
    pkgWeights?: { id: string; lbs: number }[];
}

interface Reader {
    id: string;
    label: string;
    status?: string;
    deviceType?: string;
}

interface PastOrderItem {
    name: string;
    price: string;
    qty: number;
    note?: string;
}

interface PastOrderSummary {
    orderNumber: string;
    createdAt: string;
    totalCents: number;
    store: string;
    channel?: string;
    orderNote?: string;
    items?: PastOrderItem[];
}

interface UsualItem {
    name: string;
    price: string;
    count: number;
}

interface CustomerSuggestion {
    _id: string;
    name: string;
    phone: string;
    email: string;
}

interface MatchedCustomer {
    _id: string;
    name: string;
    email: string;
    phone: string;
    favoriteCut?: string;
    orderCount: number;
    lifetimeCents?: number;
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

const COUNTER_DATE_FMT = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'America/Chicago',
});

const CHANGE_DENOMS = [
    { label: '$20', cents: 2000, kind: 'bill' as const },
    { label: '$10', cents: 1000, kind: 'bill' as const },
    { label: '$5', cents: 500, kind: 'bill' as const },
    { label: '$1', cents: 100, kind: 'bill' as const },
    { label: '25¢', cents: 25, kind: 'coin' as const },
    { label: '10¢', cents: 10, kind: 'coin' as const },
    { label: '5¢', cents: 5, kind: 'coin' as const },
    { label: '1¢', cents: 1, kind: 'coin' as const },
] as const;

function breakdownChange(totalCents: number): { label: string; count: number; kind: 'bill' | 'coin' }[] {
    let rem = Math.max(0, Math.round(totalCents));
    const out: { label: string; count: number; kind: 'bill' | 'coin' }[] = [];
    for (const d of CHANGE_DENOMS) {
        const count = Math.floor(rem / d.cents);
        if (count > 0) {
            out.push({ label: d.label, count, kind: d.kind });
            rem -= count * d.cents;
        }
    }
    return out;
}

function formatPhoneInput(raw: string): string {
    const d = raw.replace(/\D/g, '').slice(0, 10);
    if (d.length <= 3) return d;
    if (d.length <= 6) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
    return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

export default function InStorePosDrawer({
    alwaysOpen = false,
    defaultStoreId = 'butcher',
    onSaleComplete,
}: {
    alwaysOpen?: boolean;
    defaultStoreId?: 'butcher' | 'depot';
    onSaleComplete?: () => void;
}) {
    const [openState, setOpen] = useState(false);
    const open = alwaysOpen || openState;
    const [phone, setPhone] = useState('');
    const [customerName, setCustomerName] = useState('');
    const [smsMarketingOptIn, setSmsMarketingOptIn] = useState(false);
    const [storeId, setStoreId] = useState<'butcher' | 'depot'>(defaultStoreId);
    const [prevDefaultStoreId, setPrevDefaultStoreId] = useState<'butcher' | 'depot'>(defaultStoreId);
    const [tender, setTender] = useState<'card' | 'cash'>('card');
    const [lines, setLines] = useState<PosLine[]>([]);
    const [pendingCut, setPendingCut] = useState<{ name: string; price: string } | null>(null);
    const [activeScaleKey, setActiveScaleKey] = useState<string | null>(null);
    const [padOpenKey, setPadOpenKey] = useState<string | null>(null);
    const [padDraft, setPadDraft] = useState<string>('');
    const [scaleConn, setScaleConn] = useState<ScaleConnection | null>(null);
    const [scaleReading, setScaleReading] = useState<ScaleReading | null>(null);
    const [scaleErr, setScaleErr] = useState<string>('');
    const scaleConnRef = useRef<ScaleConnection | null>(null);
    const [scan, setScan] = useState('');
    const [barcodeMode, setBarcodeMode] = useState<'price' | 'weight'>('price');
    const [cameraScanOpen, setCameraScanOpen] = useState(false);
    const [customName, setCustomName] = useState('');
    const [customPrice, setCustomPrice] = useState('');
    const [cashIn, setCashIn] = useState('');
    const [matched, setMatched] = useState<MatchedCustomer | null>(null);
    const [guestHistory, setGuestHistory] = useState<PastOrderSummary[]>([]);
    const [recentOrders, setRecentOrders] = useState<PastOrderSummary[]>([]);
    const [usualItems, setUsualItems] = useState<UsualItem[]>([]);
    const [butcherNotes, setButcherNotes] = useState<string[]>([]);
    const [nameSuggestions, setNameSuggestions] = useState<CustomerSuggestion[]>([]);
    const [showPastOrders, setShowPastOrders] = useState(true);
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
    if (defaultStoreId !== prevDefaultStoreId) {
        setPrevDefaultStoreId(defaultStoreId);
        if (defaultStoreId !== storeId) {
            setStoreId(defaultStoreId);
            setPendingCut(null);
            setReaders([]);
            setReaderId('');
        }
    }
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
    const searchTrimmed = scan.trim();
    const isTextSearch = searchTrimmed.length > 0 && /[a-z]/i.test(searchTrimmed);
    const allStoreItems = (activeGroups.find(g => g.id === 'all') ?? activeGroups[0])?.items ?? [];
    const quickItems = isTextSearch
        ? allStoreItems.filter(it => it.name.toLowerCase().includes(searchTrimmed.toLowerCase()))
        : (activeGroups.find(g => g.id === activeGroupId) ?? activeGroups[0])?.items ?? [];
    const isPopularTab = !isTextSearch && activeGroupId === 'popular';
    const storeLabel = storeId === 'depot' ? 'The Depot · 754 Elm St, Winnetka' : 'The Butcher Shop · 300 Happ Rd, Northfield';
    const taxNote = describeTaxRates(taxStore);

    // Live preview uses the same pricing code the server uses; the server total is the one that is charged.
    const preview = useMemo(() => {
        if (lines.length === 0) return null;
        return priceWalkInLines(lines, taxStore);
    }, [lines, taxStore]);
    const totals = preview && preview.ok ? preview.totals : null;

    useEffect(() => {
        const trimmedName = customerName.trim();
        const lookupByPhone = digits.length >= 10;
        const lookupByName = !lookupByPhone && trimmedName.length >= 3;

        if (!lookupByPhone && !lookupByName) {
            setMatched(null);
            setGuestHistory([]);
            setRecentOrders([]);
            setUsualItems([]);
            setButcherNotes([]);
            setNameSuggestions([]);
            return;
        }

        const controller = new AbortController();
        const delayMs = lookupByPhone ? 0 : 280;
        const timer = window.setTimeout(() => {
            const qs = lookupByPhone
                ? `phone=${encodeURIComponent(digits)}`
                : `name=${encodeURIComponent(trimmedName)}`;
            fetch(`/api/admin/instore-order?${qs}`, { signal: controller.signal })
                .then(r => (r.ok ? r.json() : null))
                .then(data => {
                    if (controller.signal.aborted || !data) return;
                    const cust: MatchedCustomer | null = data.customer ?? null;
                    setMatched(cust);
                    setGuestHistory(Array.isArray(data.guestHistory) ? data.guestHistory : []);
                    setRecentOrders(Array.isArray(data.recentOrders) ? data.recentOrders : []);
                    setUsualItems(Array.isArray(data.usualItems) ? data.usualItems : []);
                    setButcherNotes(Array.isArray(data.butcherNotes) ? data.butcherNotes : []);
                    setNameSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
                    if (cust && !lookupByPhone && cust.phone) {
                        const formatted = formatPhoneInput(cust.phone);
                        if (formatted) setPhone(formatted);
                    }
                })
                .catch(() => {});
        }, delayMs);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [digits, customerName]);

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
        void scaleConnRef.current?.disconnect().catch(() => {});
    }, []);

    const handleConnectScale = async () => {
        setScaleErr('');
        if (scaleConn) {
            await scaleConn.disconnect().catch(() => {});
            scaleConnRef.current = null;
            setScaleConn(null);
            setScaleReading(null);
            return;
        }
        try {
            const conn = isWebSerialSupported()
                ? await connectSerialScale(
                      reading => setScaleReading(reading),
                      msg => setScaleErr(msg)
                  )
                : isWebHidSupported()
                  ? await connectHidScale(reading => setScaleReading(reading))
                  : null;
            if (!conn) {
                setScaleErr('Live USB scale requires Chrome or Edge on desktop. You can still type weights or scan labels.');
                return;
            }
            scaleConnRef.current = conn;
            setScaleConn(conn);
        } catch (err) {
            setScaleErr(err instanceof Error ? err.message : 'Could not connect to USB scale.');
        }
    };

    const addFixed = (name: string, price: string) => {
        setLines(prev => {
            const idx = prev.findIndex(l => l.name === name && !l.barcode && l.unitPrice === price);
            if (idx >= 0) {
                const updated = { ...prev[idx], qty: (prev[idx].qty ?? 1) + 1 };
                return [updated, ...prev.filter((_, i) => i !== idx)];
            }
            return [{ key: crypto.randomUUID(), name, unitPrice: price, qty: 1 }, ...prev];
        });
    };

    const pickCut = (name: string, price: string) => {
        if (parseUnitPrice(price).perLb) {
            const initialPkg =
                scaleConn && scaleReading && scaleReading.pounds > 0
                    ? Math.round(scaleReading.pounds * 100) / 100
                    : 1;
            const existing = lines.find(l => l.name === name && !l.barcode && l.unitPrice === price);
            setPendingCut({ name, price });
            if (existing) {
                setActiveScaleKey(existing.key);
                setLines(prev => {
                    const target = prev.find(l => l.key === existing.key);
                    if (!target) return prev;
                    const nextQty = (target.qty ?? 1) + 1;
                    const updated =
                        target.pkgWeights && target.pkgWeights.length > 0
                            ? (() => {
                                  const nextPkgs = [...target.pkgWeights, { id: crypto.randomUUID(), lbs: initialPkg }];
                                  const sum =
                                      Math.round(nextPkgs.reduce((s, p) => s + (p.lbs > 0 ? p.lbs : 0), 0) * 100) / 100;
                                  return { ...target, qty: nextPkgs.length, pkgWeights: nextPkgs, lbs: sum };
                              })()
                            : {
                                  ...target,
                                  qty: nextQty,
                                  lbs: Math.min(100, Math.round(((target.lbs ?? 0) + initialPkg) * 100) / 100),
                              };
                    return [updated, ...prev.filter(l => l.key !== existing.key)];
                });
            } else {
                const key = crypto.randomUUID();
                setActiveScaleKey(key);
                setLines(prev => [{ key, name, unitPrice: price, qty: 1, lbs: initialPkg }, ...prev]);
            }
            setError('');
        } else {
            addFixed(name, price);
        }
    };

    const adjustWeightedQty = (key: string, delta: number) => {
        setLines(prev =>
            prev
                .map(l => {
                    if (l.key !== key) return l;
                    const curQty = l.qty ?? 1;
                    const nextQty = curQty + delta;
                    if (nextQty <= 0) return { ...l, qty: 0 };
                    if (l.pkgWeights && l.pkgWeights.length > 0) {
                        const nextPkgs =
                            delta > 0
                                ? [...l.pkgWeights, { id: crypto.randomUUID(), lbs: 1 }]
                                : l.pkgWeights.slice(0, Math.max(1, l.pkgWeights.length - 1));
                        const sum = Math.round(nextPkgs.reduce((s, p) => s + (p.lbs > 0 ? p.lbs : 0), 0) * 100) / 100;
                        return { ...l, qty: nextPkgs.length, pkgWeights: nextPkgs, lbs: sum };
                    }
                    const avgPerPiece = curQty > 0 && (l.lbs ?? 0) > 0 ? (l.lbs ?? 0) / curQty : 1;
                    const nextLbs = Math.max(0.01, Math.min(100, Math.round(avgPerPiece * nextQty * 100) / 100));
                    return { ...l, qty: nextQty, lbs: nextLbs };
                })
                .filter(l => (l.qty ?? 1) > 0)
        );
    };

    const splitLinePackages = (key: string) => {
        setPadOpenKey(null);
        setLines(prev =>
            prev.map(l => {
                if (l.key !== key) return l;
                const count = Math.max(2, l.qty ?? 1);
                const totalLbs = l.lbs && l.lbs > 0 ? l.lbs : count;
                const each = Math.max(0.01, Math.round((totalLbs / count) * 100) / 100);
                const pkgs = Array.from({ length: count }, () => ({ id: crypto.randomUUID(), lbs: each }));
                const sum = Math.round(pkgs.reduce((s, p) => s + p.lbs, 0) * 100) / 100;
                return { ...l, qty: count, pkgWeights: pkgs, lbs: sum };
            })
        );
    };

    const combineLinePackages = (key: string) => {
        setLines(prev =>
            prev.map(l => {
                if (l.key !== key) return l;
                const sum =
                    l.pkgWeights && l.pkgWeights.length > 0
                        ? Math.round(l.pkgWeights.reduce((s, p) => s + (p.lbs > 0 ? p.lbs : 0), 0) * 100) / 100
                        : l.lbs ?? 1;
                return { ...l, pkgWeights: undefined, lbs: sum > 0 ? sum : 1 };
            })
        );
    };

    const setLinePkgWeight = (key: string, pkgId: string, rawVal: string) => {
        const parsed = Number.parseFloat(rawVal);
        const val = Number.isFinite(parsed) && parsed > 0 ? Math.min(100, Math.round(parsed * 100) / 100) : 0;
        setLines(prev =>
            prev.map(l => {
                if (l.key !== key || !l.pkgWeights) return l;
                const nextPkgs = l.pkgWeights.map(p => (p.id === pkgId ? { ...p, lbs: val } : p));
                const sum = Math.round(nextPkgs.reduce((s, p) => s + (p.lbs > 0 ? p.lbs : 0), 0) * 100) / 100;
                return { ...l, pkgWeights: nextPkgs, lbs: sum };
            })
        );
    };

    const removeLinePkg = (key: string, pkgId: string) => {
        setLines(prev =>
            prev.map(l => {
                if (l.key !== key || !l.pkgWeights) return l;
                const nextPkgs = l.pkgWeights.filter(p => p.id !== pkgId);
                if (nextPkgs.length <= 1) {
                    const remaining = nextPkgs[0]?.lbs ?? 1;
                    return { ...l, qty: 1, pkgWeights: undefined, lbs: remaining > 0 ? remaining : 1 };
                }
                const sum = Math.round(nextPkgs.reduce((s, p) => s + (p.lbs > 0 ? p.lbs : 0), 0) * 100) / 100;
                return { ...l, qty: nextPkgs.length, pkgWeights: nextPkgs, lbs: sum };
            })
        );
    };

    const applyLiveScaleToPkg = (key: string, pkgId: string) => {
        if (!scaleReading || scaleReading.pounds <= 0) return;
        const lbs = Math.round(scaleReading.pounds * 100) / 100;
        setLines(prev =>
            prev.map(l => {
                if (l.key !== key || !l.pkgWeights) return l;
                const nextPkgs = l.pkgWeights.map(p => (p.id === pkgId ? { ...p, lbs } : p));
                const sum = Math.round(nextPkgs.reduce((s, p) => s + (p.lbs > 0 ? p.lbs : 0), 0) * 100) / 100;
                return { ...l, pkgWeights: nextPkgs, lbs: sum };
            })
        );
    };

    const applyLiveScaleToLine = (key: string) => {
        if (!scaleReading || scaleReading.pounds <= 0) return;
        const lbs = Math.round(scaleReading.pounds * 100) / 100;
        setLines(prev => prev.map(l => (l.key === key ? { ...l, barcode: undefined, lbs } : l)));
        // Auto-select next weighed line so staff can drop the next package right onto the scale
        const weighedKeys = lines.filter(l => parseUnitPrice(l.unitPrice).perLb && !l.barcode).map(l => l.key);
        const curIdx = weighedKeys.indexOf(key);
        const nextKey = curIdx >= 0 ? weighedKeys[curIdx + 1] ?? null : null;
        if (nextKey) {
            const nextLine = lines.find(l => l.key === nextKey);
            setActiveScaleKey(nextKey);
            if (nextLine) setPendingCut({ name: nextLine.name, price: nextLine.unitPrice });
        }
    };

    const pressWeightPadKey = (key: string, token: string) => {
        let next = padDraft;
        if (token === 'CLEAR') next = '';
        else if (token === 'BACK') next = next.slice(0, -1);
        else if (token === '.') {
            if (!next.includes('.')) next = next ? `${next}.` : '0.';
        } else {
            const parts = next.split('.');
            if (parts[1] && parts[1].length >= 2) return;
            next = `${next}${token}`;
        }
        setPadDraft(next);
        const parsed = Number.parseFloat(next);
        if (Number.isFinite(parsed) && parsed > 0) {
            setLines(prev =>
                prev.map(l => (l.key === key ? { ...l, barcode: undefined, lbs: Math.min(100, Math.round(parsed * 100) / 100) } : l))
            );
        }
    };

    const adjustFixedQty = (key: string, delta: number) => {
        setLines(prev =>
            prev
                .map(l => (l.key === key ? { ...l, qty: (l.qty ?? 1) + delta } : l))
                .filter(l => (l.qty ?? 1) > 0)
        );
    };

    const setLineLbs = (key: string, rawVal: string) => {
        const parsed = Number.parseFloat(rawVal);
        setLines(prev =>
            prev.map(l =>
                l.key === key
                    ? { ...l, barcode: undefined, lbs: Number.isFinite(parsed) && parsed > 0 ? Math.min(100, Math.round(parsed * 100) / 100) : 0 }
                    : l
            )
        );
    };

    const nudgeLineLbs = (key: string, delta: number) => {
        setLines(prev =>
            prev
                .map(l => {
                    if (l.key !== key) return l;
                    const nextLbs = Math.round(((l.lbs ?? 1) + delta) * 100) / 100;
                    return { ...l, barcode: undefined, lbs: nextLbs };
                })
                .filter(l => !parseUnitPrice(l.unitPrice).perLb || l.barcode || (l.lbs ?? 0) > 0)
        );
    };

    const applyBarcodeString = (rawInput: string) => {
        const code = rawInput.replace(/\D/g, '');
        setScan('');
        if (!code) return;
        const target = pendingCut;
        if (!target) {
            setError('Tap the cut first (for example Boneless Ribeye), then scan its scale label.');
            return;
        }
        if (barcodeMode === 'weight') {
            const parsed = parseScaleBarcode(code, 'weight');
            if (!parsed || parsed.pounds <= 0) {
                setError(`Could not read weight from label for ${target.name}. Switch to $ Price Label or type the weight.`);
                return;
            }
            const lbs = Math.min(100, Math.round(parsed.pounds * 100) / 100);
            setError('');
            const activeIdx = activeScaleKey ? lines.findIndex(l => l.key === activeScaleKey && !l.barcode) : -1;
            const fallbackRevIdx = [...lines]
                .reverse()
                .findIndex(l => l.name === target.name && !l.barcode);
            const replaceIdx = activeIdx >= 0 ? activeIdx : fallbackRevIdx >= 0 ? lines.length - 1 - fallbackRevIdx : -1;
            if (replaceIdx >= 0) {
                setLines(prev =>
                    prev.map((l, idx) => (idx === replaceIdx ? { ...l, barcode: undefined, pkgWeights: undefined, lbs } : l))
                );
            } else {
                const key = crypto.randomUUID();
                setActiveScaleKey(key);
                setLines(prev => [{ key, name: target.name, unitPrice: target.price, qty: 1, lbs }, ...prev]);
            }
            scanRef.current?.focus();
            return;
        }
        const check = priceWalkInLines([{ name: target.name, unitPrice: target.price, barcode: code }], taxStore);
        if (!check.ok) {
            setError(check.error);
            return;
        }
        setError('');
        // Replace the active weighed line (or most recent un-scanned line for this cut), otherwise prepend
        const activeIdx = activeScaleKey ? lines.findIndex(l => l.key === activeScaleKey && !l.barcode) : -1;
        const fallbackRevIdx = [...lines]
            .reverse()
            .findIndex(l => l.name === target.name && !l.barcode);
        const replaceIdx = activeIdx >= 0 ? activeIdx : fallbackRevIdx >= 0 ? lines.length - 1 - fallbackRevIdx : -1;
        if (replaceIdx >= 0) {
            setLines(prev =>
                prev.map((l, idx) => (idx === replaceIdx ? { ...l, barcode: code, lbs: undefined, pkgWeights: undefined } : l))
            );
        } else {
            setLines(prev => [{ key: crypto.randomUUID(), name: target.name, unitPrice: target.price, barcode: code }, ...prev]);
        }
        scanRef.current?.focus();
    };

    /** A keyboard-wedge scanner types the label digits and presses Enter. */
    const handleScan = (e: React.FormEvent) => {
        e.preventDefault();
        if (isTextSearch) {
            if (quickItems.length === 1) {
                pickCut(quickItems[0].name, quickItems[0].price);
                setScan('');
            }
            return;
        }
        applyBarcodeString(scan);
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

    const reorderPastOrder = (order: PastOrderSummary) => {
        if (!order.items || order.items.length === 0) return;
        const validItems = order.items.filter(it => it.name && it.price && /\d/.test(it.price));
        if (validItems.length === 0) return;
        let next = [...lines];
        let lastWeighed: { key: string; name: string; price: string } | null = null;
        for (const item of validItems) {
            const addQty = Math.min(10, Math.max(1, Math.round(item.qty || 1)));
            const isPerLb = parseUnitPrice(item.price).perLb;
            const idx = next.findIndex(l => l.name === item.name && !l.barcode && l.unitPrice === item.price);
            if (idx >= 0) {
                const existing = next[idx];
                const updated = isPerLb
                    ? {
                          ...existing,
                          qty: (existing.qty ?? 1) + addQty,
                          lbs: Math.min(100, Math.round(((existing.lbs ?? 0) + addQty) * 100) / 100),
                      }
                    : { ...existing, qty: (existing.qty ?? 1) + addQty };
                next = [updated, ...next.filter((_, i) => i !== idx)];
                if (isPerLb) lastWeighed = { key: updated.key, name: updated.name, price: updated.unitPrice };
            } else {
                const key = crypto.randomUUID();
                const created: PosLine = isPerLb
                    ? { key, name: item.name, unitPrice: item.price, qty: addQty, lbs: addQty }
                    : { key, name: item.name, unitPrice: item.price, qty: addQty };
                next = [created, ...next];
                if (isPerLb) lastWeighed = { key, name: item.name, price: item.price };
            }
        }
        setLines(next);
        if (lastWeighed) {
            setActiveScaleKey(lastWeighed.key);
            setPendingCut({ name: lastWeighed.name, price: lastWeighed.price });
        }
        setError('');
    };

    const resetSale = () => {
        setLines([]);
        setPendingCut(null);
        setCashIn('');
        setPhone('');
        setCustomerName('');
        setSmsMarketingOptIn(false);
        setMatched(null);
        setGuestHistory([]);
        setRecentOrders([]);
        setUsualItems([]);
        setButcherNotes([]);
        setNameSuggestions([]);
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
                    smsMarketingOptIn: smsMarketingOptIn && digits.length >= 10,
                    items: lines.map(l => ({ name: l.name, unitPrice: l.unitPrice, qty: l.qty ?? 1, lbs: l.lbs, barcode: l.barcode })),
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

    const cashCents = Math.round((Number(cashIn) || 0) * 100);
    const changeDue = totals ? Math.max(0, cashCents - totals.totalCents) : 0;
    const cashShort = totals && cashIn.trim() !== '' ? Math.max(0, totals.totalCents - cashCents) : 0;
    const changeParts = changeDue > 0 ? breakdownChange(changeDue) : [];
    const doneChangeParts = done && done.tender === 'cash' && done.changeCents > 0 ? breakdownChange(done.changeCents) : [];
    const locked = cardState === 'sending' || cardState === 'waiting';

    return (
        <section className={styles.wrap} aria-label="Walk-In Counter Sale">
            <div className={styles.headerBar}>
                <button type="button" className={styles.header} onClick={() => !alwaysOpen && setOpen(o => !o)} aria-expanded={open}>
                    <div className={styles.headerTitleWrap}>
                        <Image src="/images/pos-icons/walkin-ticket.png" alt="" width={28} height={28} className={styles.badgeIconSm} />
                        <span className={styles.headerTitle}>New Walk-In Sale</span>
                        <span className={styles.headerSub}>
                            Tap any item to add, weigh live on the scale or scan a barcode, then take card or cash. Tax is calculated automatically.
                        </span>
                    </div>
                    {!alwaysOpen && <span>{open ? '▲ Hide' : '▼ Open Walk-In Sale'}</span>}
                </button>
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
                            <div>
                                ✓ {done.orderNumber} paid by {done.tender} · {formatCents(done.totalCents)}
                                {done.tender === 'cash' ? ` · change ${formatCents(done.changeCents)}` : ''}
                            </div>
                            {doneChangeParts.length > 0 && (
                                <div className={styles.changeBreakdownBox}>
                                    <span className={styles.changeBreakdownLabel}>Hand back:</span>
                                    <div className={styles.changeChips}>
                                        {doneChangeParts.map(p => (
                                            <span
                                                key={p.label}
                                                className={p.kind === 'bill' ? styles.changeBillChip : styles.changeCoinChip}
                                            >
                                                {p.count}× {p.label}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}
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
                                    <span className={styles.stepNum}>01</span> Customer &amp; Store
                                </div>
                                <div className={styles.storeCustomerRow}>
                                    <div className={styles.storeToggleGroup}>
                                        <span
                                            className={`${styles.quickBtn} ${styles.storeBtn} ${styles.iconBtn} ${
                                                storeId === 'depot' ? styles.pillActiveDepot : styles.pillActive
                                            }`}
                                        >
                                            <Image
                                                src={storeId === 'depot' ? '/icons/depot-pin.png' : '/icons/cow.png'}
                                                alt=""
                                                width={24}
                                                height={24}
                                                className={styles.badgeIconSm}
                                            />
                                            {storeId === 'depot' ? 'The Depot' : 'Butcher Shop'}
                                        </span>
                                    </div>
                                    <div className={styles.customerInputs}>
                                        <div className={styles.fieldGroup}>
                                            <div className={styles.fieldHeaderRow}>
                                                <label htmlFor="walkin-phone" className={styles.fieldLabel}>
                                                    📞 Customer Phone <span className={styles.fieldOpt}>(optional)</span>
                                                </label>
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
                                                            setSmsMarketingOptIn(false);
                                                            phoneRef.current?.focus();
                                                        }}
                                                        aria-label="Clear phone number"
                                                    >
                                                        ✕
                                                    </button>
                                                )}
                                            </div>
                                        </div>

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
                                    {digits.length >= 10 && (
                                        <label className={styles.marketingOptInRow}>
                                            <input
                                                type="checkbox"
                                                checked={smsMarketingOptIn}
                                                onChange={e => setSmsMarketingOptIn(e.target.checked)}
                                                className={styles.marketingOptInBox}
                                                disabled={locked}
                                            />
                                            <span>
                                                <strong>Optional SMS Specials Opt-In</strong> — check only if the customer explicitly asked to join marketing texts: {SMS_MARKETING_CONSENT_TEXT}
                                            </span>
                                        </label>
                                    )}
                                </div>
                                {!matched && nameSuggestions.length > 0 && (
                                    <div className={styles.suggestRow} role="group" aria-label="Matching customer profiles">
                                        <span className={styles.suggestLabel}>Matching customers:</span>
                                        {nameSuggestions.map(s => (
                                            <button
                                                key={s._id}
                                                type="button"
                                                className={styles.suggestPill}
                                                onClick={() => {
                                                    setCustomerName(s.name);
                                                    if (s.phone) setPhone(formatPhoneInput(s.phone));
                                                    setNameSuggestions([]);
                                                }}
                                            >
                                                <strong>{s.name}</strong>
                                                {s.phone && <span>· {s.phone}</span>}
                                            </button>
                                        ))}
                                    </div>
                                )}
                                {(matched || guestHistory.length > 0) && (() => {
                                    const pastList = matched ? recentOrders : guestHistory;
                                    return (
                                        <div className={matched ? styles.customerHelperCard : styles.guestHelperCard} role="status">
                                            <div className={styles.customerHelperHead}>
                                                <div className={styles.customerHelperMeta}>
                                                    {matched ? (
                                                        <>
                                                            <strong className={styles.customerHelperName}>✓ {matched.name}</strong>
                                                            <span>· {matched.phone || formatPhoneInput(digits)}</span>
                                                            <span>· {matched.orderCount} past {matched.orderCount === 1 ? 'order' : 'orders'}</span>
                                                            {typeof matched.lifetimeCents === 'number' && matched.lifetimeCents > 0 && (
                                                                <span className={styles.lifetimePill}>
                                                                    {formatCents(matched.lifetimeCents)} lifetime
                                                                </span>
                                                            )}
                                                            {matched.favoriteCut && (
                                                                <span className={styles.favCutPill}>★ Favorite: {matched.favoriteCut}</span>
                                                            )}
                                                        </>
                                                    ) : (
                                                        <>
                                                            <strong className={styles.customerHelperName}>Repeat Counter Guest</strong>
                                                            <span>
                                                                · {guestHistory.length} recent {guestHistory.length === 1 ? 'order' : 'orders'} (no website account yet)
                                                            </span>
                                                        </>
                                                    )}
                                                </div>
                                                <div className={styles.customerHelperActions}>
                                                    {pastList.length > 0 && (
                                                        <button
                                                            type="button"
                                                            className={styles.helperToggleBtn}
                                                            onClick={() => setShowPastOrders(prev => !prev)}
                                                        >
                                                            {showPastOrders ? 'Hide Past Orders' : `Past Orders (${pastList.length})`}
                                                        </button>
                                                    )}
                                                    <button
                                                        type="button"
                                                        className={styles.helperToggleBtn}
                                                        onClick={() => {
                                                            setMatched(null);
                                                            setPhone('');
                                                            setCustomerName('');
                                                            setRecentOrders([]);
                                                            setGuestHistory([]);
                                                            setUsualItems([]);
                                                            setButcherNotes([]);
                                                            setNameSuggestions([]);
                                                            phoneRef.current?.focus();
                                                        }}
                                                    >
                                                        Clear
                                                    </button>
                                                </div>
                                            </div>

                                            {butcherNotes.length > 0 && (
                                                <div className={styles.pastNotesBar}>
                                                    <strong>🔪 Past Notes:</strong> {butcherNotes.join(' · ')}
                                                </div>
                                            )}

                                            {usualItems.length > 0 && (
                                                <div className={styles.usualRow}>
                                                    <span className={styles.usualLabel}>Usual Cuts (1-Tap Add):</span>
                                                    <div className={styles.usualChips}>
                                                        {usualItems.map(u => (
                                                            <button
                                                                key={u.name}
                                                                type="button"
                                                                className={styles.usualChip}
                                                                onClick={() => pickCut(u.name, u.price)}
                                                                disabled={locked}
                                                            >
                                                                + {u.name} <span className={styles.usualPrice}>({u.price})</span>
                                                                {u.count > 1 && <span className={styles.usualCount}>{u.count}×</span>}
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}

                                            {showPastOrders && pastList.length > 0 && (
                                                <div className={styles.pastOrdersList}>
                                                    {pastList.slice(0, 3).map(ord => (
                                                        <div key={`${ord.orderNumber}-${ord.createdAt}`} className={styles.pastOrderRow}>
                                                            <div className={styles.pastOrderInfo}>
                                                                <span className={styles.pastOrderTop}>
                                                                    <strong>#{ord.orderNumber || 'Order'}</strong>
                                                                    {ord.createdAt && (
                                                                        <span>· {COUNTER_DATE_FMT.format(new Date(ord.createdAt))}</span>
                                                                    )}
                                                                    <span>· {ord.store === 'depot' ? 'Depot' : 'Butcher'}</span>
                                                                    <span className={styles.pastOrderTotal}>{formatCents(ord.totalCents)}</span>
                                                                </span>
                                                                {ord.items && ord.items.length > 0 && (
                                                                    <span className={styles.pastOrderItems}>
                                                                        {ord.items.map(it => `${it.qty}× ${it.name}`).join(', ')}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            {ord.items && ord.items.some(it => it.price && /\d/.test(it.price)) && (
                                                                <button
                                                                    type="button"
                                                                    className={styles.reorderBtn}
                                                                    onClick={() => reorderPastOrder(ord)}
                                                                    disabled={locked}
                                                                >
                                                                    ↻ Reorder
                                                                </button>
                                                            )}
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })()}
                                <p className={styles.spokenNotice}>
                                    Say: &ldquo;Name and number are optional. We save them with the order so we can find it later and text you when it&rsquo;s ready. No marketing texts unless you sign up for them.&rdquo;
                                </p>
                                <div className={styles.taxBanner}>
                                    Selling at <strong>{storeLabel}</strong>. Tax: {taxNote}. Card sales go to this store&apos;s reader.
                                </div>
                            </div>

                            <div className={styles.areaCatalog}>
                                <div className={styles.blockLabel}>
                                    <span className={styles.stepNum}>02</span> Search, Scan &amp; Scale
                                </div>

                                <form onSubmit={handleScan} className={styles.scannerBox}>
                                    <input
                                        ref={scanRef}
                                        type="text"
                                        value={scan}
                                        onChange={e => setScan(e.target.value)}
                                        placeholder={
                                            pendingCut
                                                ? `Search items or scan ${barcodeMode === 'price' ? '$ price' : 'lb weight'} label for ${pendingCut.name}…`
                                                : `Search ${allStoreItems.length} items or scan scale barcode (12/13 digits)…`
                                        }
                                        aria-label="Search items or scan scale barcode"
                                        className={`${styles.input} ${styles.scanInput}`}
                                        disabled={locked}
                                    />
                                    {scan && (
                                        <button
                                            type="button"
                                            className={styles.quickBtn}
                                            onClick={() => setScan('')}
                                            aria-label="Clear search or scan input"
                                        >
                                            ✕
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        className={`${styles.quickBtn} ${barcodeMode === 'price' ? styles.modeActiveBtn : ''}`}
                                        onClick={() => setBarcodeMode('price')}
                                        disabled={locked}
                                    >
                                        $ Price Label
                                    </button>
                                    <button
                                        type="button"
                                        className={`${styles.quickBtn} ${barcodeMode === 'weight' ? styles.modeActiveBtn : ''}`}
                                        onClick={() => setBarcodeMode('weight')}
                                        disabled={locked}
                                    >
                                        lb Weight Label
                                    </button>
                                    <button type="submit" className={`${styles.quickBtn} ${styles.scanBtn}`} disabled={locked || isTextSearch}>
                                        Apply Scan
                                    </button>
                                    <button
                                        type="button"
                                        className={styles.quickBtn}
                                        aria-expanded={cameraScanOpen}
                                        onClick={() => {
                                            setError('');
                                            setCameraScanOpen(prev => !prev);
                                        }}
                                        disabled={locked}
                                    >
                                        {cameraScanOpen ? 'Close Camera' : '📷 Camera Scan'}
                                    </button>
                                    <button
                                        type="button"
                                        className={`${styles.quickBtn} ${scaleConn ? styles.scaleConnectedBtn : styles.scaleConnectBtn}`}
                                        onClick={() => void handleConnectScale()}
                                        disabled={locked}
                                    >
                                        {scaleConn
                                            ? `⚖ Scale: ${scaleReading ? `${scaleReading.pounds.toFixed(2)} lb` : 'Live'}`
                                            : '⚖ Connect USB Scale'}
                                    </button>
                                </form>
                                {cameraScanOpen && (
                                    <div className={styles.cameraBoxWrap}>
                                        <CameraBarcodeScanner
                                            onDetected={code => {
                                                setCameraScanOpen(false);
                                                applyBarcodeString(code);
                                            }}
                                            onClose={() => setCameraScanOpen(false)}
                                        />
                                    </div>
                                )}
                                {scaleErr && <div className={styles.errorMsg} role="alert">⚠️ {scaleErr}</div>}

                                <div className={styles.depotGroupRow} data-lenis-prevent>
                                    {activeGroups.map(g => (
                                        <button
                                            key={g.id}
                                            type="button"
                                            className={`${styles.quickBtn} ${styles.railCatBtn} ${g.id === 'popular' ? styles.popularTabBtn : ''} ${g.id === activeGroupId ? (storeId === 'depot' ? styles.pillActiveDepot : styles.pillActive) : ''}`}
                                            onClick={() => setActiveGroupId(g.id)}
                                        >
                                            <Image src={g.icon} alt="" width={28} height={28} className={styles.badgeIconRail} />
                                            <span>{g.label}</span>
                                        </button>
                                    ))}
                                </div>

                                <div className={`${styles.quickGrid} ${isPopularTab ? styles.popularBigGrid : ''}`} data-lenis-prevent>
                                    {quickItems.map(cut => {
                                        const isWeighted = parseUnitPrice(cut.price).perLb;
                                        const isSelected = pendingCut?.name === cut.name;
                                        const inTicketQty = lines
                                            .filter(l => l.name === cut.name)
                                            .reduce((sum, l) => sum + (l.qty ?? 1), 0);
                                        return (
                                            <button
                                                key={cut.name}
                                                type="button"
                                                className={`${styles.quickBtn} ${styles.cutTile} ${isPopularTab ? styles.bigCutTile : ''} ${storeId === 'depot' ? styles.cutTileDepot : ''} ${isSelected ? (storeId === 'depot' ? styles.pillActiveDepot : styles.pillActive) : ''}`}
                                                onClick={() => {
                                                    pickCut(cut.name, cut.price);
                                                    if (isTextSearch) setScan('');
                                                }}
                                                disabled={locked}
                                            >
                                                <span className={styles.cutTileTop}>
                                                    <Image src={cut.icon} alt="" width={34} height={34} className={styles.badgeIconTile} />
                                                    {inTicketQty > 0 ? (
                                                        <span className={`${styles.cutTileQtyBadge} ${storeId === 'depot' ? styles.cutTileQtyBadgeDepot : ''}`}>
                                                            {inTicketQty} in ticket
                                                        </span>
                                                    ) : (
                                                        <span className={styles.cutTileMode}>
                                                            {isWeighted ? '⚖ Scale' : '+ 1-Tap'}
                                                        </span>
                                                    )}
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
                                    {lines.length > 0 ? (
                                        <div className={styles.ticketList} data-lenis-prevent>
                                            {lines.map((line, i) => {
                                                const pricedLine = totals?.lines[i];
                                                const isPerLb = parseUnitPrice(line.unitPrice).perLb;
                                                const amountCents =
                                                    pricedLine?.amountCents ??
                                                    (isPerLb
                                                        ? Math.round(parseUnitPrice(line.unitPrice).dollars * (line.lbs ?? 0) * 100)
                                                        : Math.round(parseUnitPrice(line.unitPrice).dollars * (line.qty ?? 1) * 100));
                                                const isWeighActive = isPerLb && !line.barcode && activeScaleKey === line.key;
                                                const isPadOpen = padOpenKey === line.key;
                                                return (
                                                <div
                                                    key={line.key}
                                                    className={`${styles.ticketItem} ${isWeighActive ? styles.ticketItemActiveScale : ''}`}
                                                    onClick={() => {
                                                        if (isPerLb && !line.barcode) {
                                                            setActiveScaleKey(line.key);
                                                            setPendingCut({ name: line.name, price: line.unitPrice });
                                                        }
                                                    }}
                                                >
                                                    <div className={styles.ticketItemTopRow}>
                                                        <strong className={styles.ticketItemName}>
                                                            {isWeighActive ? '⚖ ' : ''}
                                                            {isPerLb && !line.barcode && (line.qty ?? 1) > 1 ? `${line.qty}× ` : ''}
                                                            {line.name}
                                                        </strong>
                                                        <div className={styles.ticketTopRight}>
                                                            {isPerLb && !line.barcode && (
                                                                <div className={styles.inlineQtyStepper} onClick={e => e.stopPropagation()}>
                                                                    <button
                                                                        type="button"
                                                                        className={styles.inlineQtyBtn}
                                                                        onClick={() => adjustWeightedQty(line.key, -1)}
                                                                        aria-label={`Decrease ${line.name} count`}
                                                                        disabled={locked}
                                                                    >
                                                                        −
                                                                    </button>
                                                                    <span className={styles.inlineQtyNum}>{line.qty ?? 1}</span>
                                                                    <button
                                                                        type="button"
                                                                        className={styles.inlineQtyBtn}
                                                                        onClick={() => adjustWeightedQty(line.key, 1)}
                                                                        aria-label={`Increase ${line.name} count`}
                                                                        disabled={locked}
                                                                    >
                                                                        +
                                                                    </button>
                                                                </div>
                                                            )}
                                                            <span className={styles.ticketItemTotal}>{formatCents(amountCents)}</span>
                                                        </div>
                                                    </div>
                                                    {isPerLb && !line.barcode ? (
                                                        line.pkgWeights && line.pkgWeights.length > 0 ? (
                                                            <div className={styles.pkgList} onClick={e => e.stopPropagation()}>
                                                                {line.pkgWeights.map((pkg, pkgIdx) => (
                                                                    <div key={pkg.id} className={styles.pkgRow}>
                                                                        <span className={styles.pkgLabel}>Pkg {pkgIdx + 1}</span>
                                                                        <input
                                                                            type="number"
                                                                            step="0.01"
                                                                            min="0.01"
                                                                            max="100"
                                                                            inputMode="decimal"
                                                                            aria-label={`Weight in pounds for ${line.name} package ${pkgIdx + 1}`}
                                                                            value={pkg.lbs > 0 ? String(pkg.lbs) : ''}
                                                                            onChange={e => setLinePkgWeight(line.key, pkg.id, e.target.value)}
                                                                            className={styles.pkgInput}
                                                                            disabled={locked}
                                                                        />
                                                                        <span className={styles.weightUnit}>lb</span>
                                                                        {scaleConn && scaleReading && scaleReading.pounds > 0 && (
                                                                            <button
                                                                                type="button"
                                                                                className={styles.useLiveScaleBtn}
                                                                                onClick={() => applyLiveScaleToPkg(line.key, pkg.id)}
                                                                                disabled={locked}
                                                                            >
                                                                                Use {scaleReading.pounds.toFixed(2)}
                                                                            </button>
                                                                        )}
                                                                        <button
                                                                            type="button"
                                                                            className={styles.removeBtn}
                                                                            onClick={() => removeLinePkg(line.key, pkg.id)}
                                                                            aria-label={`Remove package ${pkgIdx + 1}`}
                                                                            disabled={locked}
                                                                        >
                                                                            ✕
                                                                        </button>
                                                                    </div>
                                                                ))}
                                                                <div className={styles.pkgFoot}>
                                                                    <span className={styles.pkgTotalText}>
                                                                        Total: {(line.lbs ?? 0).toFixed(2)} lb @ {line.unitPrice}
                                                                    </span>
                                                                    <div className={styles.pkgFootBtns}>
                                                                        <button
                                                                            type="button"
                                                                            className={styles.weightNudgeBtn}
                                                                            onClick={() => adjustWeightedQty(line.key, 1)}
                                                                            disabled={locked}
                                                                        >
                                                                            + Pkg
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            className={styles.weightNudgeBtn}
                                                                            onClick={() => combineLinePackages(line.key)}
                                                                            disabled={locked}
                                                                        >
                                                                            Weigh All Together
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        ) : (
                                                        <div className={styles.weightRow}>
                                                            <div className={styles.weightInputWrap}>
                                                                <input
                                                                    type="number"
                                                                    step="0.01"
                                                                    min="0.01"
                                                                    max="100"
                                                                    inputMode="decimal"
                                                                    aria-label={`Weight in pounds for ${line.name}`}
                                                                    value={line.lbs ? String(line.lbs) : ''}
                                                                    onChange={e => setLineLbs(line.key, e.target.value)}
                                                                    className={styles.weightInput}
                                                                    disabled={locked}
                                                                />
                                                                <span className={styles.weightUnit}>
                                                                    lb {(line.qty ?? 1) > 1 ? 'total ' : ''}@ {line.unitPrice}
                                                                </span>
                                                                {scaleConn && scaleReading && scaleReading.pounds > 0 && (
                                                                    <button
                                                                        type="button"
                                                                        className={styles.useLiveScaleBtn}
                                                                        onClick={e => {
                                                                            e.stopPropagation();
                                                                            applyLiveScaleToLine(line.key);
                                                                        }}
                                                                        disabled={locked}
                                                                    >
                                                                        Use {scaleReading.pounds.toFixed(2)} lb
                                                                    </button>
                                                                )}
                                                            </div>
                                                            <div className={styles.weightNudges}>
                                                                <button type="button" className={styles.weightNudgeBtn} onClick={e => { e.stopPropagation(); nudgeLineLbs(line.key, -0.25); }} disabled={locked}>−.25</button>
                                                                <button type="button" className={styles.weightNudgeBtn} onClick={e => { e.stopPropagation(); nudgeLineLbs(line.key, 0.25); }} disabled={locked}>+.25</button>
                                                                <button type="button" className={styles.weightNudgeBtn} onClick={e => { e.stopPropagation(); nudgeLineLbs(line.key, 0.5); }} disabled={locked}>+.5</button>
                                                                <button type="button" className={styles.weightNudgeBtn} onClick={e => { e.stopPropagation(); nudgeLineLbs(line.key, 1); }} disabled={locked}>+1</button>
                                                                <button
                                                                    type="button"
                                                                    className={`${styles.weightNudgeBtn} ${isPadOpen ? styles.weightPadActive : ''}`}
                                                                    onClick={e => {
                                                                        e.stopPropagation();
                                                                        setActiveScaleKey(line.key);
                                                                        setPendingCut({ name: line.name, price: line.unitPrice });
                                                                        if (isPadOpen) {
                                                                            setPadOpenKey(null);
                                                                        } else {
                                                                            setPadDraft(line.lbs ? String(line.lbs) : '');
                                                                            setPadOpenKey(line.key);
                                                                        }
                                                                    }}
                                                                    disabled={locked}
                                                                >
                                                                    🔢 Pad
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    className={styles.splitPkgBtn}
                                                                    onClick={e => {
                                                                        e.stopPropagation();
                                                                        splitLinePackages(line.key);
                                                                    }}
                                                                    disabled={locked}
                                                                >
                                                                    {(line.qty ?? 1) > 1 ? `Split ${line.qty} Pkgs` : '+ Split Pkg'}
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    className={styles.removeBtn}
                                                                    onClick={e => {
                                                                        e.stopPropagation();
                                                                        if (padOpenKey === line.key) setPadOpenKey(null);
                                                                        setLines(prev => prev.filter(x => x.key !== line.key));
                                                                    }}
                                                                    aria-label={`Delete ${line.name}`}
                                                                    title={`Remove ${line.name}`}
                                                                    disabled={locked}
                                                                >
                                                                    ✕
                                                                </button>
                                                            </div>
                                                            {isPadOpen && (
                                                                <div className={styles.miniPad} onClick={e => e.stopPropagation()}>
                                                                    <div className={styles.miniPadGrid}>
                                                                        {['7', '8', '9', '4', '5', '6', '1', '2', '3', '.', '0', 'BACK'].map(k => (
                                                                            <button
                                                                                key={k}
                                                                                type="button"
                                                                                className={styles.miniPadKey}
                                                                                onClick={() => pressWeightPadKey(line.key, k)}
                                                                            >
                                                                                {k === 'BACK' ? '⌫' : k}
                                                                            </button>
                                                                        ))}
                                                                    </div>
                                                                    <div className={styles.miniPadFoot}>
                                                                        <button type="button" className={styles.weightNudgeBtn} onClick={() => pressWeightPadKey(line.key, 'CLEAR')}>Clear</button>
                                                                        <button type="button" className={styles.miniPadDone} onClick={() => setPadOpenKey(null)}>Done ✓</button>
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                        )
                                                    ) : (
                                                        <div className={styles.ticketItemBottomRow}>
                                                            <span className={styles.ticketItemSub}>
                                                                {line.barcode
                                                                    ? `${pricedLine?.lbs?.toFixed(2) ?? ''} lb · scale label`
                                                                    : `${line.unitPrice} each`}
                                                            </span>
                                                            <div className={styles.ticketItemActions}>
                                                                {!line.barcode && (
                                                                    <div className={styles.ticketStepper} role="group" aria-label={`Adjust quantity for ${line.name}`}>
                                                                        <button
                                                                            type="button"
                                                                            className={styles.qtyMiniBtn}
                                                                            onClick={() => adjustFixedQty(line.key, -1)}
                                                                            aria-label={`Remove one ${line.name}`}
                                                                            disabled={locked}
                                                                        >
                                                                            −
                                                                        </button>
                                                                        <span className={styles.qtyMiniVal}>{line.qty ?? 1}</span>
                                                                        <button
                                                                            type="button"
                                                                            className={styles.qtyMiniBtn}
                                                                            onClick={() => adjustFixedQty(line.key, 1)}
                                                                            aria-label={`Add one ${line.name}`}
                                                                            disabled={locked}
                                                                        >
                                                                            +
                                                                        </button>
                                                                    </div>
                                                                )}
                                                                <button
                                                                    type="button"
                                                                    className={styles.removeBtn}
                                                                    onClick={() => setLines(prev => prev.filter(x => x.key !== line.key))}
                                                                    aria-label={`Delete ${line.name}`}
                                                                    title={`Remove all ${line.name}`}
                                                                    disabled={locked}
                                                                >
                                                                    ✕
                                                                </button>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                                );
                                            })}
                                            {totals && (
                                                <div className={styles.totalsBox}>
                                                    <div><span>Subtotal</span><span>{formatCents(totals.subtotalCents)}</span></div>
                                                    {totals.tax.buckets.map(b => (
                                                        <div key={b.category}><span>{b.label}</span><span>${b.tax.toFixed(2)}</span></div>
                                                    ))}
                                                    <div className={styles.totalRow}><span>Total</span><span>{formatCents(totals.totalCents)}</span></div>
                                                </div>
                                            )}
                                        </div>
                                    ) : (
                                        <div className={styles.emptyTicket}>
                                            <Image src="/images/pos-icons/walkin-ticket.png" alt="" width={44} height={44} className={styles.badgeIconEmpty} />
                                            <span>Tap a cut or scan a label to start this counter ticket.</span>
                                        </div>
                                    )}
                                </div>

                                <div className={styles.paymentBox}>
                                    <div className={styles.tenderToggleGroup}>
                                        <button type="button" className={`${styles.quickBtn} ${styles.tenderBtn} ${styles.iconBtn} ${tender === 'card' ? styles.pillActive : ''}`} onClick={() => setTender('card')} disabled={locked}>
                                            <Image src="/images/pos-icons/card-tap.png" alt="" width={24} height={24} className={styles.badgeIconSm} />
                                            Card / Tap
                                        </button>
                                        <button type="button" className={`${styles.quickBtn} ${styles.tenderBtn} ${styles.iconBtn} ${tender === 'cash' ? styles.pillActive : ''}`} onClick={() => setTender('cash')} disabled={locked}>
                                            <Image src="/images/pos-icons/cash-pay.png" alt="" width={24} height={24} className={styles.badgeIconSm} />
                                            Cash
                                        </button>
                                    </div>
                                    {tender === 'cash' && (
                                        <div className={styles.cashBox}>
                                            <div className={styles.row}>
                                                <input
                                                    type="number"
                                                    step="0.01"
                                                    min="0"
                                                    value={cashIn}
                                                    onChange={e => setCashIn(e.target.value)}
                                                    placeholder="Cash received $"
                                                    aria-label="Cash received"
                                                    className={styles.input}
                                                />
                                                {totals && cashIn.trim() !== '' && (
                                                    cashShort > 0 ? (
                                                        <strong className={styles.changeShort}>Short {formatCents(cashShort)}</strong>
                                                    ) : changeDue === 0 ? (
                                                        <strong className={styles.changeDue}>Exact ✓</strong>
                                                    ) : (
                                                        <strong className={styles.changeDue}>Change {formatCents(changeDue)}</strong>
                                                    )
                                                )}
                                            </div>
                                            {totals && cashIn.trim() !== '' && cashShort === 0 && changeParts.length > 0 && (
                                                <div className={styles.changeBreakdownBox} role="status">
                                                    <span className={styles.changeBreakdownLabel}>Give back from drawer:</span>
                                                    <div className={styles.changeChips}>
                                                        {changeParts.map(p => (
                                                            <span
                                                                key={p.label}
                                                                className={p.kind === 'bill' ? styles.changeBillChip : styles.changeCoinChip}
                                                            >
                                                                {p.count}× {p.label}
                                                            </span>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                    {tender === 'card' && (
                                        <select value={readerId} onChange={e => setReaderId(e.target.value)} aria-label="Card reader" className={`${styles.input} ${styles.selectInput}`} disabled={locked}>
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

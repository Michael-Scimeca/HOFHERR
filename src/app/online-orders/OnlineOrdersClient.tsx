'use client';

import { useState, useCallback, useTransition, useEffect, useRef, useMemo, Suspense, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { useSession, signIn, signOut } from 'next-auth/react';
import { useCartCount } from '@/context/CartContext';
import { usePageTransition } from '@/components/PageTransition';
import styles from './page.module.css';
import HelpOrdering from '@/components/online-orders/HelpOrdering';
import {
    DEFAULT_ADD_TO_ORDER_ANIM_CONFIG,
    getAddToOrderAnimConfig,
    subscribeAddToOrderAnimConfig,
} from '@/lib/addToOrderAnimConfig';
import BurnModalShell, { BurnPanel } from '@/components/BurnModalShell';
import { lockScroll } from '@/lib/scrollLock';
import { estimateCartServings } from '@/lib/servings';
import StorefrontEnhancements, { type CatalogItemMeta, type ReorderItem } from './StorefrontEnhancements';
import FavoriteFlameLottie from '@/components/FavoriteFlameLottie';
import TestRunCheckoutModal from '@/app/buy-test/TestRunCheckoutModal';
import {
    DEPOSIT_TIERS,
    MINI_CART_UPSELLS,
    WEIGHT_TOLERANCE,
    capOrderMaxTotal,
    estimateStandardLb,
    formatDisplayPrice,
    formatEstimateEach,
    formatPounds,
    getDepositSummary,
    isCallToOrderItem,
    getSteakhouseAnchor,
    isWeightedPrice,
    round2,
    type MiniCartUpsell,
} from './storefrontData';
import { computeMaxTax, computeOrderTax } from '@/lib/tax';
import { getProductFoodSafety } from '@/lib/allergens';
import { SITE_CONTACT } from '@/lib/siteContact';
import { DEPOT_CATEGORIES, MAIN_CATEGORIES } from './fallbackCatalogData';

/* ─── Payment Brand Badges ───────────────────────────────────────────── */
const badge = (bg: string, color: string, border?: string) => ({
    display: 'inline-flex' as const, alignItems: 'center' as const, gap: 4,
    background: bg, color, border: border ?? 'none',
    borderRadius: 0, padding: '5px 10px', fontSize: 11, fontWeight: 700,
    whiteSpace: 'nowrap' as const, lineHeight: 1.3,
});

const VisaLogo = () => (
    <span style={{ ...badge('#1a1f71', '#fff'), fontStyle: 'italic', fontFamily: 'Arial Black, sans-serif', letterSpacing: 1, fontSize: 11 }}>VISA</span>
);
const ApplePayLogo = () => (
    <span style={badge('#000', '#fff')}>
        <svg width="11" height="13" viewBox="0 0 14 17" fill="white"><path d="M13.4 12.8c-.4.9-.6 1.3-1.1 2.1-.7 1.1-1.7 2.5-3 2.5-1.1 0-1.4-.7-2.9-.7s-1.9.7-3 .7c-1.2 0-2.2-1.3-2.9-2.4C-1 11.6-.4 6.4 2.3 3.7c1.8-1.8 3.9-1.6 4.7-1.6 1.5 0 2.7.7 3.6.7.8 0 2.1-.7 3.8-.7.9 0 3.1.2 4.6 2.3-.1.1-2.7 1.6-2.7 4.7 0 3.6 3.2 4.9 3.1 4.7zM9.6 1.5C10.3.6 10.8-.3 10.7-1c-1 .1-2.1.7-2.8 1.6-.6.8-1.1 1.8-1 2.7 1 .1 2-.5 2.7-1.5" /></svg>
        Pay
    </span>
);
const GooglePayLogo = () => (
    <span style={badge('#fff', '#3c4043', '1px solid #e0e0e0')}>
        <svg width="14" height="14" viewBox="0 0 48 48"><path fill="#4285F4" d="M45.12 24.5c0-1.57-.14-3.08-.4-4.53H24v8.57h11.87c-.52 2.75-2.07 5.08-4.39 6.64v5.52h7.11c4.16-3.83 6.53-9.47 6.53-16.2z" /><path fill="#34A853" d="M24 46c5.94 0 10.92-1.97 14.56-5.33l-7.11-5.52c-1.97 1.32-4.49 2.1-7.45 2.1-5.73 0-10.58-3.87-12.31-9.07H4.34v5.7C7.96 41.07 15.4 46 24 46z" /><path fill="#FBBC05" d="M11.69 28.18C11.25 26.86 11 25.45 11 24s.25-2.86.69-4.18v-5.7H4.34C2.85 17.09 2 20.45 2 24c0 3.55.85 6.91 2.34 9.88l7.35-5.7z" /><path fill="#EA4335" d="M24 10.75c3.23 0 6.13 1.11 8.41 3.29l6.31-6.31C34.91 4.18 29.93 2 24 2 15.4 2 7.96 6.93 4.34 14.12l7.35 5.7c1.73-5.2 6.58-9.07 12.31-9.07z" /></svg>
        Pay
    </span>
);
const PayPalLogo = () => (
    <span style={badge('#003087', '#fff')}>
        <svg width="10" height="12" viewBox="0 0 24 28" fill="#009cde"><path d="M20.5 4C19.2 2.4 17 1.5 14 1.5H5.6C4.9 1.5 4.3 2 4.2 2.7L.8 23c-.1.5.3 1 .8 1h5.3l1.3-8.3c.1-.7.7-1.2 1.4-1.2h2.9c5.8 0 10.3-2.4 11.6-9.2.4-2.7-.1-4.5-1.6-5.3z" fill="#fff" /></svg>
        PayPal
    </span>
);

/* ─── Types ─────────────────────────────────────────────────────────── */
type Item = {
    name: string;
    desc?: string;
    price: string;
    salePrice?: string;
    image?: string;
    inStock?: boolean;
    stockStatus?: string;
    stockQuantity?: number;
    lowStockThreshold?: number;
    maxPerOrder?: number;
    /** Phone-only item: shows "Call to order" instead of Add to Cart. */
    callToOrder?: boolean;
    origin?: string;
    grade?: string;
    preparation?: string[];
    ingredients?: string;
    allergens?: string[];
    /** CMS override for the Illinois sales tax category (see src/lib/tax.ts). */
    taxCategory?: 'grocery' | 'general';
    /** Optional item-level prep time in minutes (overrides store lead time when longer). */
    prepTimeMinutes?: number;
    servingSize?: string;
    cookingTip?: string;
    isNew?: boolean;
    isFeatured?: boolean;
};
const ALLERGEN_LABELS: Record<string, string> = {
    dairy: 'milk',
    eggs: 'eggs',
    gluten: 'wheat',
    soy: 'soy',
    peanuts: 'peanuts',
    nuts: 'tree nuts',
    fish: 'fish',
    shellfish: 'shellfish',
    sesame: 'sesame',
};
type Category = { id: string; label: string; sub: string; emoji: string; icon?: string; items: Item[] };
type CartItem = Item & { qty: number; note: string };

const CATEGORIES = [...MAIN_CATEGORIES, ...DEPOT_CATEGORIES];

/* ─── Helpers ────────────────────────────────────────────────────────── */
const totalItems = (cart: CartItem[]) => cart.reduce((s, i) => s + i.qty, 0);

// ── Price helpers ──────────────────────────────────────────────────────────────
function parseItemPrice(price: string | number): number {
    if (typeof price === 'number') return price;
    const m = String(price).match(/\$([\d.]+)/);
    return m ? parseFloat(m[1]) : parseFloat(String(price)) || 0;
}
function fmtTotal(n: number): string {
    return '$' + n.toFixed(2);
}

function formatPhoneNumber(value: string) {
    if (!value) return value;
    const phoneNumber = value.replace(/[^\d]/g, '');
    const phoneNumberLength = phoneNumber.length;
    if (phoneNumberLength < 4) return phoneNumber;
    if (phoneNumberLength < 7) {
        return `${phoneNumber.slice(0, 3)}-${phoneNumber.slice(3)}`;
    }
    return `${phoneNumber.slice(0, 3)}-${phoneNumber.slice(3, 6)}-${phoneNumber.slice(6, 10)}`;
}

// ── Fuzzy match helper ──────────────────────────────────────────────
function fuzzyMatch(text: string, query: string): boolean {
    const tLow = text.toLowerCase();
    const qLow = query.toLowerCase();
    if (tLow.includes(qLow)) return true;
    // Levenshtein-based: allow 1 typo for queries >= 3 chars
    if (qLow.length < 3) return false;
    const words = tLow.split(/\s+/);
    for (const word of words) {
        if (Math.abs(word.length - qLow.length) > 1) continue;
        let dist = 0;
        const len = Math.max(word.length, qLow.length);
        for (let i = 0; i < len; i++) {
            if (word[i] !== qLow[i]) dist++;
            if (dist > 1) break;
        }
        if (dist <= 1) return true;
    }
    return false;
}

// ── Highlight matched text ──────────────────────────────────────────
function HighlightText({ text, query }: { text: string; query: string }) {
    if (!query.trim()) return <span>{text}</span>;
    const idx = text.toLowerCase().indexOf(query.toLowerCase());
    if (idx === -1) return <span>{text}</span>;
    return (
        <span>
            {text.slice(0, idx)}
            <mark className={styles.searchHighlight}>{text.slice(idx, idx + query.length)}</mark>
            {text.slice(idx + query.length)}
        </span>
    );
}

const PLACEHOLDER_TEXTS: Record<string, string[]> = {
    butcher: [
        'Search steaks…',
        'Search sausage…',
        'Search chicken…',
        'Search pork chops…',
        'Search deli meats…',
        'Search seafood…',
    ],
    depot: [
        'Search produce…',
        'Search cheese…',
        'Search pantry items…',
        'Search dairy…',
        'Search bread…',
        'Search snacks…',
    ],
};

const emptySubscribe = () => () => { };

const emptyFavoritesSet = new Set<string>();
let cachedFavoritesRaw: string | null = null;
let cachedFavoritesSet: Set<string> = emptyFavoritesSet;

function subscribeFavorites(callback: () => void) {
    if (typeof window === 'undefined') return () => { };
    window.addEventListener('storage', callback);
    window.addEventListener('hofherr_favorites_sync', callback);
    return () => {
        window.removeEventListener('storage', callback);
        window.removeEventListener('hofherr_favorites_sync', callback);
    };
}

function getFavoritesSnapshot(): Set<string> {
    if (typeof window === 'undefined') return emptyFavoritesSet;
    try {
        const raw = localStorage.getItem('hofherr_favorites') ?? '';
        if (raw !== cachedFavoritesRaw) {
            cachedFavoritesRaw = raw;
            cachedFavoritesSet = raw ? new Set(JSON.parse(raw)) : emptyFavoritesSet;
        }
        return cachedFavoritesSet;
    } catch {
        return cachedFavoritesSet;
    }
}

function getServerFavoritesSnapshot(): Set<string> {
    return emptyFavoritesSet;
}

const ITEM_MAX_QTY = 10;

type SkeletonBar = { x: number; y: number; w: number; h: number; kind: 'bar' | 'thumb' | 'btn' };
type SkeletonCard = { top: number; h: number; bars: SkeletonBar[] };

// Parts of a real product card that get a matching placeholder block
const SKELETON_PARTS: [string, SkeletonBar['kind']][] = [
    ['itemThumb', 'thumb'],
    ['itemName', 'bar'],
    ['itemDesc', 'bar'],
    ['itemAnchor', 'bar'],
    ['itemDisclosure', 'bar'],
    ['itemPriceWrap', 'bar'],
    ['addBtn', 'btn'],
];

export default function CustomOrdersPage({
    sanityButcher,
    sanityDepot,
    testRunMode = false,
}: {
    sanityButcher?: Category[];
    sanityDepot?: Category[];
    testRunMode?: boolean;
} = {}) {
    const butcherCategories = sanityButcher && sanityButcher.length > 0 ? sanityButcher : MAIN_CATEGORIES;
    const depotCategories = sanityDepot && sanityDepot.length > 0 ? sanityDepot : DEPOT_CATEGORIES;
    const categoryIconByItemName = useMemo(() => {
        const map = new Map<string, string>();
        for (const cat of [...butcherCategories, ...depotCategories]) {
            if (!cat.icon) continue;
            for (const it of cat.items) {
                if (!map.has(it.name)) {
                    map.set(it.name, cat.icon);
                }
            }
        }
        return map;
    }, [butcherCategories, depotCategories]);
    const router = useRouter();
    const { navigateTo } = usePageTransition();
    const searchParams = useSearchParams();
    const storeParam = searchParams.get('store');
    const quickOrderParam = searchParams.get('quickOrder') ?? '';
    const [dismissQuickOrder, setDismissQuickOrder] = useState(false);

    const [activeStore, setActiveStore] = useState<'butcher' | 'depot'>(
        storeParam === 'depot' ? 'depot' : 'butcher'
    );

    useEffect(() => {
        const store = searchParams.get('store');
        if (store === 'depot' || store === 'butcher') {
            setActiveStore(store);
            const categories = store === 'butcher' ? butcherCategories : depotCategories;
            setActiveCategory(categories[0]?.id ?? 'beef');
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    }, [searchParams, butcherCategories, depotCategories]);

    const [activeCategory, setActiveCategory] = useState(
        activeStore === 'butcher' ? (butcherCategories[0]?.id ?? 'beef') : (depotCategories[0]?.id ?? 'beef')
    );

    const quickOrderItems = useMemo(() => {
        if (!quickOrderParam.trim()) return [] as Item[];
        const queries = quickOrderParam
            .split(',')
            .map(s => s.trim().toLowerCase())
            .filter(Boolean);
        if (queries.length === 0) return [] as Item[];
        const storeCats = activeStore === 'depot' ? depotCategories : butcherCategories;
        const allItems = storeCats.flatMap(cat => cat.items);
        const matched: Item[] = [];
        const seen = new Set<string>();
        for (const q of queries) {
            const hit =
                allItems.find(it => it.inStock !== false && it.name.toLowerCase() === q) ??
                allItems.find(it => it.inStock !== false && it.name.toLowerCase().includes(q));
            if (hit && !seen.has(hit.name)) {
                seen.add(hit.name);
                matched.push(hit);
            }
        }
        return matched;
    }, [quickOrderParam, activeStore, butcherCategories, depotCategories]);
    const [searchQuery, setSearchQuery] = useState(() => searchParams.get('q') ?? '');
    const [searchFocused, setSearchFocused] = useState(false);
    const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
    const [hideOutOfStock, setHideOutOfStock] = useState(true);
    const [recentSearches, setRecentSearches] = useState<string[]>([]);
    const [placeholderIdx, setPlaceholderIdx] = useState(0);
    const [restockOpen, setRestockOpen] = useState<string | null>(null);
    const [restockQty, setRestockQty] = useState(1);
    const [restockSubmitted, setRestockSubmitted] = useState<Set<string>>(new Set());
    const searchRef = useRef<HTMLInputElement>(null);
    const animCfg = useSyncExternalStore(
        subscribeAddToOrderAnimConfig,
        getAddToOrderAnimConfig,
        () => DEFAULT_ADD_TO_ORDER_ANIM_CONFIG
    );
    const [orderNote, setOrderNote] = useState('');
    const [restockToast, setRestockToast] = useState(false);
    const [maxStockToast, setMaxStockToast] = useState<string | null>(null);

    useEffect(() => {
        if (!restockToast) return;
        const timer = setTimeout(() => setRestockToast(false), 4500);
        return () => clearTimeout(timer);
    }, [restockToast]);

    useEffect(() => {
        if (!maxStockToast) return;
        const timer = setTimeout(() => setMaxStockToast(null), 3500);
        return () => clearTimeout(timer);
    }, [maxStockToast]);

    const showMaxStockToast = useCallback((itemName: string) => {
        setMaxStockToast(`Maximum ${ITEM_MAX_QTY} of "${itemName}" per order to keep cuts fresh for everyone.`);
    }, []);

    useEffect(() => {
        const onDevOverlay = (ev: Event) => {
            const kind = (ev as CustomEvent<{ kind?: string }>).detail?.kind;
            if (!kind) return;
            if (kind === 'restock-auth') {
                setCheckoutClosing(false);
                setAuthMode('login');
                setAuthIntent('restock');
                setCheckoutOpen(true);
            } else if (kind === 'restock-toast') {
                setRestockToast(true);
            } else if (kind === 'max-stock-toast') {
                showMaxStockToast('Prime Ribeye');
            } else if (kind === 'cart-filled') {
                setCart(prev =>
                    prev.length > 0
                        ? prev
                        : [
                            { name: 'New York Strip', price: '$42.99/lb', qty: 2, note: '' },
                            { name: 'Al Pastor Sausage', price: '$13.99/lb', qty: 1, note: '' },
                            { name: 'Smoked Pork Chops', price: '$16.99/lb', qty: 1, note: '' },
                            { name: 'Bacon', price: '$14.99/lb', qty: 1, note: '' },
                            { name: 'Porchetta', price: '$28.99/lb', qty: 2, note: '' },
                            { name: 'Boneless Country Style Ribs', price: '$4.99/lb', qty: 1, note: '' },
                            { name: 'Bone-In Pork Shoulder', price: '$7.99/lb', qty: 1, note: '' },
                            { name: 'Boneless Pork Shoulder', price: '$8.99/lb', qty: 2, note: '' },
                        ]
                );
                setRailExpanded(true);
            } else if (kind === 'cart-empty') {
                setCart([]);
                setRailExpanded(false);
            }
        };
        window.addEventListener('hofherr-dev-shop-overlay', onDevOverlay);
        return () => window.removeEventListener('hofherr-dev-shop-overlay', onDevOverlay);
    }, [showMaxStockToast]);

    const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);

    // ── Favorites State ──────────────────────────────────────────────────
    const favorites = useSyncExternalStore(subscribeFavorites, getFavoritesSnapshot, getServerFavoritesSnapshot);
    const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);

    const toggleFavorite = useCallback((itemName: string) => {
        const current = getFavoritesSnapshot();
        const next = new Set(current);
        if (next.has(itemName)) next.delete(itemName); else next.add(itemName);
        try {
            const raw = JSON.stringify([...next]);
            localStorage.setItem('hofherr_favorites', raw);
            cachedFavoritesRaw = raw;
            cachedFavoritesSet = next;
            window.dispatchEvent(new Event('hofherr_favorites_sync'));
        } catch { }
    }, []);

    // ── Tip State ────────────────────────────────────────────────────────
    const [tipPercent, setTipPercent] = useState<number | null>(null);
    const [tipCustom, setTipCustom] = useState('');
    const [showTipCustom, setShowTipCustom] = useState(false);

    // ── Recently Ordered State ───────────────────────────────────────────
    const [recentlyOrdered, setRecentlyOrdered] = useState<{ name: string; price: string }[]>([]);
    const [showRecentlyOrdered, setShowRecentlyOrdered] = useState(true);

    // Load recently ordered items from localStorage
    useEffect(() => {
        try {
            const saved = localStorage.getItem('hofherr_order_history');
            if (saved) {
                const history: { items: { name: string; price: string }[] }[] = JSON.parse(saved);
                // Flatten and deduplicate, most recent first
                const seen = new Set<string>();
                const items: { name: string; price: string }[] = [];
                for (const order of history) {
                    for (const item of order.items) {
                        if (!seen.has(item.name)) {
                            seen.add(item.name);
                            items.push(item);
                        }
                        if (items.length >= 8) break;
                    }
                    if (items.length >= 8) break;
                }
                setRecentlyOrdered(items);
            }
        } catch { }
    }, []);

    const switchStore = (store: 'butcher' | 'depot') => {
        const audio = new Audio('/togglesound.mp3');
        audio.volume = 0.04;
        audio.play().catch(() => { });
        // Save current cart before switching
        try {
            const currentKey = activeStore === 'butcher' ? 'hofherr_cart_butcher' : 'hofherr_cart_depot';
            localStorage.setItem(currentKey, JSON.stringify(cart));
        } catch { }
        // Load the other store's cart
        try {
            const nextKey = store === 'butcher' ? 'hofherr_cart_butcher' : 'hofherr_cart_depot';
            const saved = localStorage.getItem(nextKey);
            const nextCart: CartItem[] = saved ? JSON.parse(saved) : [];
            setCart(nextCart);
        } catch {
            setCart([]);
        }
        const isMobileViewport = typeof window !== 'undefined' && window.innerWidth <= 820;
        const savedScrollY = isMobileViewport ? window.scrollY : 0;
        setActiveStore(store);
        try {
            localStorage.setItem('hofherr_active_store', store);
        } catch { }
        setSearchQuery('');
        const firstCat = store === 'butcher' ? butcherCategories[0].id : depotCategories[0].id;
        activeCatRef.current = firstCat;
        setActiveCategory(firstCat);
        if (isMobileViewport) {
            requestAnimationFrame(() => {
                window.scrollTo({ top: savedScrollY, behavior: 'instant' });
            });
        } else {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    };
    const [weightConsentAgreed, setWeightConsentAgreed] = useState(false);
    const [railExpanded, setRailExpanded] = useState(false);
    const [railExtrasOpen, setRailExtrasOpen] = useState(false);
    const [railUpsellOpen, setRailUpsellOpen] = useState(false);
    const cartRailRef = useRef<HTMLElement>(null);

    useEffect(() => {
        if (!railExpanded) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setRailUpsellOpen(false);
                setRailBurningOut(true);
            }
        };
        const onPointerDown = (e: PointerEvent) => {
            const target = e.target as HTMLElement | null;
            if (!target) return;
            if (cartRailRef.current?.contains(target)) return;
            if (target.closest('[data-cart-icon], [data-keep-cart-open]')) return;
            setRailUpsellOpen(false);
            setRailBurningOut(true);
        };
        window.addEventListener('keydown', onKeyDown);
        document.addEventListener('pointerdown', onPointerDown, true);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
            document.removeEventListener('pointerdown', onPointerDown, true);
        };
    }, [railExpanded]);
    const [testRunOpen, setTestRunOpen] = useState(false);
    const [checkoutCheering, setCheckoutCheering] = useState(false);
    const [railBurningOut, setRailBurningOut] = useState(false);
    const checkoutCheerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(() => () => {
        if (checkoutCheerTimerRef.current) clearTimeout(checkoutCheerTimerRef.current);
    }, []);
    const handleRailCheckout = useCallback(() => {
        if (checkoutCheering || railBurningOut) return;
        if (testRunMode) {
            setTestRunOpen(true);
        } else {
            try { localStorage.setItem('hofherr_active_store', activeStore); } catch { }
            setRailBurningOut(true);
            navigateTo(`/checkout?store=${activeStore}`);
        }
    }, [checkoutCheering, railBurningOut, testRunMode, activeStore, navigateTo]);
    const [checkoutOpen, setCheckoutOpen] = useState(false);
    const [checkoutClosing, setCheckoutClosing] = useState(false);
    const [form, setForm] = useState({ name: '', phone: '', email: '', pickup: '' });
    const [contactPref, setContactPref] = useState<'phone' | 'email'>('phone');
    const [paymentMethod, setPaymentMethod] = useState<'stripe' | 'instore'>('stripe');
    const [stripeError, setStripeError] = useState('');
    const [isPending, startTransition] = useTransition();

    const requestCloseCheckout = useCallback(() => {
        if (isPending) return;
        setCheckoutClosing(true);
        if (typeof window !== 'undefined' && (window.location.search.includes('login=true') || window.location.search.includes('signup=true'))) {
            window.history.replaceState(null, '', window.location.pathname);
        }
    }, [isPending]);
    const handleCheckoutBurnOutComplete = useCallback(() => {
        setCheckoutClosing(false);
        setCheckoutOpen(false);
    }, []);

    // No page scrolling behind the checkout modal.
    // Release scroll lock immediately when modal starts its burn-out exit.
    const overlayOpen = checkoutOpen && !checkoutClosing;
    useEffect(() => {
        if (!overlayOpen) return;
        return lockScroll();
    }, [overlayOpen]);

    useEffect(() => {
        if (!checkoutOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            if (!isPending) {
                setCheckoutClosing(true);
                if (typeof window !== 'undefined' && (window.location.search.includes('login=true') || window.location.search.includes('signup=true'))) {
                    window.history.replaceState(null, '', window.location.pathname);
                }
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [checkoutOpen, isPending]);

    // ── Auth & Customer States ────────────────────────────────────────────────
    const [user, setUser] = useState<{ id: string, name: string, email: string, phone?: string } | null>(null);
    const [authMode, setAuthMode] = useState<'login' | 'register' | 'forgot' | null>(null);
    const [authIntent, setAuthIntent] = useState<'checkout' | 'browse' | 'restock' | null>(null);
    const [pendingRestockItem, setPendingRestockItem] = useState<string | null>(null);
    const [authLoading, setAuthLoading] = useState(false);
    const [authError, setAuthError] = useState('');
    const [loginData, setLoginData] = useState({ email: '', password: '' });
    const [registerData, setRegisterData] = useState({ name: '', email: '', phone: '', address: '', password: '' });
    const [forgotEmail, setForgotEmail] = useState('');
    const [forgotSuccess, setForgotSuccess] = useState(false);

    const getAvailablePickupDates = useCallback(() => {
        const dates = [];
        const now = new Date();

        for (let i = 0; i < 14; i++) {
            const d = new Date(now);
            d.setDate(now.getDate() + i);
            const day = d.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat

            let isPast = false;
            // If it's today, check if we're past the last pickup slot
            if (i === 0) {
                let lastH = 18;
                if (activeStore === 'butcher') {
                    if (day === 6) lastH = 17;
                    if (day === 0) lastH = 16;
                } else {
                    lastH = 18;
                }
                // If current hour is >= last pickup hour, skip today
                if (now.getHours() >= lastH) isPast = true;
            }

            if (isPast) continue;

            if (activeStore === 'butcher') {
                if (day !== 1) dates.push(d); // No Mondays for Butcher
            } else {
                if (day !== 0 && day !== 6) dates.push(d); // Mon-Fri only for Depot
            }
        }
        return dates;
    }, [activeStore]);

    const getAvailableTimeSlots = useCallback((date: Date | null) => {
        if (!date) return [];
        const slots: { label: string, value: string, disabled: boolean }[] = [];
        const day = date.getDay();
        const now = new Date();
        const isToday = date.toDateString() === now.toDateString();

        if (activeStore === 'butcher' || activeStore === 'depot') {
            const start = 10;
            let startMin = 0; // starting minutes (0 = :00, 30 = :30)
            let end = 18; // 6pm
            if (activeStore === 'butcher') {
                if (day === 6) end = 17; // Sat 5pm
                if (day === 0) end = 16; // Sun 4pm
            } else {
                // Depot opens at 10:30am
                startMin = 30;
                end = 18;
            }

            for (let h = start; h < end; h++) {
                // Add :00 slot (skip if start is :30 and this is the first hour)
                if (!(h === start && startMin === 30)) {
                    const disabled00 = isToday && (h < now.getHours() || (h === now.getHours() && now.getMinutes() + 15 > 0));
                    slots.push({ label: '', value: `${h}:00`, disabled: disabled00 });
                }
                // Add :30 slot
                const disabled30 = isToday && (h < now.getHours() || (h === now.getHours() && now.getMinutes() + 15 > 30));
                slots.push({ label: '', value: `${h}:30`, disabled: disabled30 });
            }

            // Format to AM/PM
            let foundFirst = false;
            return slots.map((s) => {
                const [h, m] = s.value.split(':');
                const hh = parseInt(h);
                const period = hh >= 12 ? 'PM' : 'AM';
                let dispH = hh > 12 ? hh - 12 : hh;
                if (dispH === 0) dispH = 12;
                const timeStr = `${dispH}:${m} ${period}`;

                let label = timeStr;
                // If it's the first available slot today, and it's soon, mark it as ASAP
                if (isToday && !s.disabled && !foundFirst) {
                    label = `${timeStr} (ASAP)`;
                    foundFirst = true;
                }

                return { value: timeStr, label, disabled: s.disabled };
            });
        }
        return [];
    }, [activeStore]);

    const availableDates = useMemo(() => getAvailablePickupDates(), [getAvailablePickupDates]);
    const [selectedDateIdx, setSelectedDateIdx] = useState(0);
    const availableSlots = useMemo(() => getAvailableTimeSlots(availableDates[selectedDateIdx]), [getAvailableTimeSlots, availableDates, selectedDateIdx]);

    const selectedDateObj = availableDates[selectedDateIdx];
    useEffect(() => {
        if (!selectedDateObj) return;
        const prefix = selectedDateObj.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
        setForm(f => {
            if (f.pickup.startsWith(prefix)) return f;
            return { ...f, pickup: `${prefix} at ${f.pickup.split(' at ')[1] || ''}` };
        });
    }, [selectedDateObj]);

    // ── Session Sync ─────────────────────────────────────────────────────────
    const { data: session } = useSession();
    const authUser = useMemo(() => {
        if (session?.user) return session.user;
        return undefined;
    }, [session?.user]);
    const isLoggedIn = Boolean(authUser);

    useEffect(() => {
        if (authUser) {
            setUser(authUser as unknown as NonNullable<typeof user>);
            setForm(f => ({
                ...f,
                name: authUser.name || f.name || 'Hofherr Customer',
                email: authUser.email || f.email,
                phone: authUser.phone || f.phone,
            }));
        } else {
            setUser(null);
        }
    }, [authUser]);

    useEffect(() => {
        const login = searchParams.get('login') === 'true';
        const signup = searchParams.get('signup') === 'true';
        const openCart = searchParams.get('cart') === 'open';
        const devModal = searchParams.get('devModal');

        if (devModal === 'restock-auth') {
            setCheckoutClosing(false);
            setAuthMode('login');
            setAuthIntent('restock');
            setCheckoutOpen(true);
        } else if (devModal === 'restock-toast') {
            setRestockToast(true);
        } else if (devModal === 'max-stock-toast') {
            showMaxStockToast('Prime Ribeye');
        } else if (devModal === 'cart-filled') {
            setCart(prev =>
                prev.length > 0
                    ? prev
                    : [
                        { name: 'New York Strip', price: '$42.99/lb', qty: 2, note: '' },
                        { name: 'Al Pastor Sausage', price: '$13.99/lb', qty: 1, note: '' },
                        { name: 'Smoked Pork Chops', price: '$16.99/lb', qty: 1, note: '' },
                        { name: 'Bacon', price: '$14.99/lb', qty: 1, note: '' },
                        { name: 'Porchetta', price: '$28.99/lb', qty: 2, note: '' },
                        { name: 'Boneless Country Style Ribs', price: '$4.99/lb', qty: 1, note: '' },
                        { name: 'Bone-In Pork Shoulder', price: '$7.99/lb', qty: 1, note: '' },
                        { name: 'Boneless Pork Shoulder', price: '$8.99/lb', qty: 2, note: '' },
                    ]
            );
            setRailExpanded(true);
        } else if (devModal === 'cart-empty') {
            setCart([]);
            setRailExpanded(false);
        }

        if ((login || signup) && !isLoggedIn) {
            setCheckoutClosing(false);
            setCheckoutOpen(true);
            setAuthMode(signup ? 'register' : 'login');
            setAuthIntent('browse');
        } else if (!login && !signup && authIntent === 'browse') {
            setCheckoutOpen(false);
        }

        if (openCart) {
            setRailExpanded(true);
        }
    }, [searchParams, isLoggedIn, authIntent, showMaxStockToast]);

    const handleForgotSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setAuthError('');
        setForgotSuccess(false);

        if (!forgotEmail) {
            setAuthError('Email is required.');
            return;
        }

        setAuthLoading(true);
        try {
            const res = await fetch('/api/auth/forgot-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: forgotEmail })
            });

            const data = await res.json();
            if (!res.ok) {
                setAuthError(data.error || 'Failed to send reset link.');
            } else {
                setForgotSuccess(true);
                setAuthError('');
            }
        } catch (err) {
            setAuthError('An unexpected error occurred. Please try again.');
        } finally {
            setAuthLoading(false);
        }
    };

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setAuthError('');
        setAuthLoading(true);
        try {
            const res = await signIn('credentials', {
                email: loginData.email,
                password: loginData.password,
                redirect: false,
            });
            if (res?.error) throw new Error("Invalid email or password");

            if (authIntent === 'restock') {
                setCheckoutClosing(false);
                setCheckoutOpen(false);
                if (pendingRestockItem) {
                    setRestockOpen(pendingRestockItem);
                    setRestockQty(1);
                    setPendingRestockItem(null);
                }
                setAuthIntent(null);
            } else if (authIntent === 'browse' || cart.length === 0) {
                setCheckoutOpen(false);
                navigateTo('/dashboard');
            } else {
                setCheckoutOpen(false);
                navigateTo('/checkout');
            }
        } catch (err: unknown) {
            setAuthError(err instanceof Error ? err.message : "Something went wrong");
        } finally {
            setAuthLoading(false);
        }
    };

    const handleRegister = async (e: React.FormEvent) => {
        e.preventDefault();
        setAuthError('');
        setAuthLoading(true);
        try {
            // Create user in backend
            const res = await fetch('/api/auth/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(registerData),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Registration failed');

            // If email verification is required, show message instead of auto-login
            if (data.requiresVerification) {
                setAuthError('');
                setAuthLoading(false);
                alert('✅ Account created! Please check your email to verify your account before signing in.');
                setAuthMode('login');
                return;
            }

            // Fallback: Sign in immediately via NextAuth (if verification not required)
            const signInRes = await signIn('credentials', {
                email: registerData.email,
                password: registerData.password,
                redirect: false,
            });

            if (signInRes?.error) throw new Error("Could not automatically log in");

            if (authIntent === 'restock') {
                setCheckoutClosing(false);
                setCheckoutOpen(false);
                if (pendingRestockItem) {
                    setRestockOpen(pendingRestockItem);
                    setRestockQty(1);
                    setPendingRestockItem(null);
                }
                setAuthIntent(null);
            } else if (authIntent === 'browse' || cart.length === 0) {
                setCheckoutOpen(false);
                navigateTo('/dashboard');
            } else {
                setCheckoutOpen(false);
                navigateTo('/checkout');
            }
        } catch (err: unknown) {
            setAuthError(err instanceof Error ? err.message : "Something went wrong");
        } finally {
            setAuthLoading(false);
        }
    };

    const handleLogout = async () => {
        document.cookie = 'hofherr_god_mode=; path=/; max-age=0; SameSite=Lax';
        await signOut({ redirect: false });
        setForm({ name: '', phone: '', email: '', pickup: '' });
    };

    // ── Custom scrollbar state ──────────────────────────────────────────────
    const summaryRowsRef = useRef<HTMLDivElement>(null);
    const [thumbTop, setThumbTop] = useState(0);
    const [thumbHeight, setThumbHeight] = useState(0);

    const updateThumb = useCallback(() => {
        const el = summaryRowsRef.current;
        if (!el) return;
        const { scrollTop, scrollHeight, clientHeight } = el;
        if (scrollHeight <= clientHeight) { setThumbHeight(0); return; }
        const ratio = clientHeight / scrollHeight;
        setThumbHeight(Math.max(ratio * clientHeight, 24));
        setThumbTop((scrollTop / (scrollHeight - clientHeight)) * (clientHeight - Math.max(ratio * clientHeight, 24)));
    }, []);

    // ── Sidebar custom scrollbar state ──
    const sidebarScrollRef = useRef<HTMLDivElement>(null);
    const sideThumbRef = useRef<HTMLDivElement>(null);

    const updateSideThumb = useCallback(() => {
        const el = sidebarScrollRef.current;
        const thumb = sideThumbRef.current;
        if (!el || !thumb) return;
        const { scrollTop, scrollHeight, clientHeight } = el;
        if (scrollHeight <= clientHeight) {
            thumb.style.display = 'none';
            return;
        }
        thumb.style.display = 'block';
        const ratio = clientHeight / scrollHeight;
        const thumbH = Math.max(ratio * clientHeight, 24);
        const thumbTop = (scrollTop / (scrollHeight - clientHeight)) * (clientHeight - thumbH);
        thumb.style.height = thumbH + 'px';
        thumb.style.top = thumbTop + 'px';
    }, []);

    // ── Horizontal custom scrollbar state (mobile category nav) ──
    const hScrollRef = useRef<HTMLDivElement>(null);
    const [hThumbLeft, setHThumbLeft] = useState(0);
    const [hThumbWidth, setHThumbWidth] = useState(0);

    // ── Horizontal custom scrollbar state (pickup dates in modal) ──
    const dateScrollRef = useRef<HTMLDivElement>(null);
    const dateThumbRef = useRef<HTMLDivElement>(null);
    const [dateThumbLeft, setDateThumbLeft] = useState(0);
    const [dateThumbWidth, setDateThumbWidth] = useState(0);
    const [isCatSticky, setIsCatSticky] = useState(false);
    const [navbarHeight, setNavbarHeight] = useState(0);
    const [headerHeight, setHeaderHeight] = useState(0);
    const [stickyOffset, setStickyOffset] = useState(0);
    const catSentinelRef = useRef<HTMLDivElement>(null);
    const searchRowRef = useRef<HTMLDivElement>(null);
    const mobileHeaderRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const sentinel = catSentinelRef.current;
        if (!sentinel) return;
        // Measure navbar height
        const nav = document.querySelector('header');
        const navH = nav ? nav.getBoundingClientRect().height : 0;
        setNavbarHeight(navH);
        // Measure search row height for category bar offset
        const searchEl = searchRowRef.current;
        const searchH = searchEl ? searchEl.getBoundingClientRect().height + 16 : 52; // 16px for padding
        setStickyOffset(navH + searchH);
        // Measure mobileHeader height for spacer
        const headerEl = mobileHeaderRef.current;
        if (headerEl) setHeaderHeight(headerEl.getBoundingClientRect().height);
        const observer = new IntersectionObserver(
            ([entry]) => setIsCatSticky(!entry.isIntersecting),
            { threshold: 0, rootMargin: `-${navH}px 0px 0px 0px` }
        );
        observer.observe(sentinel);
        return () => observer.disconnect();
    }, []);

    const updateHThumb = useCallback(() => {
        const el = hScrollRef.current;
        if (!el) return;
        const { scrollLeft, scrollWidth, clientWidth } = el;
        if (scrollWidth <= clientWidth) { setHThumbWidth(0); return; }
        const ratio = clientWidth / scrollWidth;
        const thumbW = Math.max(ratio * clientWidth, 30);
        setHThumbWidth(thumbW);
        setHThumbLeft((scrollLeft / (scrollWidth - clientWidth)) * (clientWidth - thumbW));
    }, []);

    const updateDateThumb = useCallback(() => {
        const el = dateScrollRef.current;
        if (!el) return;
        const { scrollLeft, scrollWidth, clientWidth } = el;
        if (scrollWidth <= clientWidth) { setDateThumbWidth(0); return; }
        const ratio = clientWidth / scrollWidth;
        const thumbW = Math.max(ratio * clientWidth, 30);
        setDateThumbWidth(thumbW);
        setDateThumbLeft((scrollLeft / (scrollWidth - clientWidth)) * (clientWidth - thumbW));
    }, []);

    // Update custom scrollbars on mount & resize
    useEffect(() => {
        updateHThumb();
        updateDateThumb();
        updateSideThumb();
        window.addEventListener('resize', updateHThumb);
        window.addEventListener('resize', updateDateThumb);
        window.addEventListener('resize', updateSideThumb);
        return () => {
            window.removeEventListener('resize', updateHThumb);
            window.removeEventListener('resize', updateDateThumb);
            window.removeEventListener('resize', updateSideThumb);
        };
    }, [updateHThumb, updateDateThumb, updateSideThumb]);

    const { setCount, registerCartOpener, triggerFlyAnimation, setActiveStore: setGlobalActiveStore } = useCartCount();

    useEffect(() => {
        setGlobalActiveStore(activeStore);
        try {
            localStorage.setItem('hofherr_active_store', activeStore);
        } catch { }
    }, [activeStore, setGlobalActiveStore]);


    // ── Load cart from localStorage on first render (per-store) ──
    const [cart, setCart] = useState<CartItem[]>(() => {
        if (typeof window === 'undefined') return [];
        try {
            // Use storeParam from top level of component
            const targetStore = storeParam === 'depot' ? 'depot' : 'butcher';
            const key = targetStore === 'butcher' ? 'hofherr_cart_butcher' : 'hofherr_cart_depot';
            const saved = localStorage.getItem(key);
            if (!saved) {
                const legacy = localStorage.getItem('hofherr_cart');
                if (legacy && targetStore === 'butcher') return JSON.parse(legacy);
            }
            return saved ? JSON.parse(saved) : [];
        } catch {
            return [];
        }
    });

    // ── Save cart to localStorage whenever it changes (per-store) ──
    useEffect(() => {
        try {
            const key = activeStore === 'butcher' ? 'hofherr_cart_butcher' : 'hofherr_cart_depot';
            localStorage.setItem(key, JSON.stringify(cart));
            // Keep legacy key & active store pointer in sync so /checkout never mixes stores
            localStorage.setItem('hofherr_cart', JSON.stringify(cart));
            if (cart.length > 0) {
                localStorage.setItem('hofherr_active_store', activeStore);
            }
        } catch { /* storage full or unavailable */ }
    }, [cart, activeStore]);

    // ── Tip Amount (computed after cart is declared) ─────────────────────
    const tipAmount = useMemo(() => {
        const subtotal = cart.reduce((s: number, i: CartItem) => s + parseItemPrice(i.price) * i.qty, 0);
        if (showTipCustom && tipCustom) return parseFloat(tipCustom) || 0;
        if (tipPercent !== null) return Math.round(subtotal * tipPercent) / 100;
        return 0;
    }, [cart, tipPercent, tipCustom, showTipCustom]);

    // ── Load restock submissions from localStorage after hydration ──
    useEffect(() => {
        try {
            const saved = localStorage.getItem('hofherr_restock_requests');
            if (saved) {
                const parsed = JSON.parse(saved) as { item: string }[];
                setRestockSubmitted(new Set(parsed.map(r => r.item)));
            }
        } catch { }
    }, []);

    // ── Register cart opener so navbar shopping bag icon toggles the Right Cart Rail ──
    const switchStoreRef = useRef(switchStore);
    useEffect(() => {
        switchStoreRef.current = switchStore;
    });

    useEffect(() => {
        registerCartOpener(() => {
            setRailBurningOut(false);
            if (cart.length === 0) {
                const otherStore: 'butcher' | 'depot' = activeStore === 'butcher' ? 'depot' : 'butcher';
                try {
                    const otherKey = otherStore === 'butcher' ? 'hofherr_cart_butcher' : 'hofherr_cart_depot';
                    const saved = localStorage.getItem(otherKey);
                    const otherItems = saved ? JSON.parse(saved) : [];
                    if (Array.isArray(otherItems) && otherItems.length > 0) {
                        switchStoreRef.current(otherStore);
                        setRailExpanded(true);
                        return;
                    }
                } catch {
                    /* ignore */
                }
            }
            setRailExpanded((prev) => !prev);
        });
        return () => registerCartOpener(null);
    }, [registerCartOpener, cart.length, activeStore]);

    useEffect(() => {
        setCount(cart.reduce((s, i) => s + i.qty, 0));
    }, [cart, setCount]);

    // Recompute custom scrollbar whenever modal opens or cart changes
    useEffect(() => {
        if (!checkoutOpen) return;
        const timers = [100, 300, 600].map(ms => setTimeout(updateThumb, ms));
        return () => timers.forEach(t => clearTimeout(t));
    }, [checkoutOpen, updateThumb]);

    // ── Scroll-synced sidebar via IntersectionObserver ──
    const isScrollingTo = useRef(false);
    const categories = activeStore === 'butcher' ? butcherCategories : depotCategories;

    const activeCatRef = useRef(activeCategory);

    useEffect(() => {
        const ids = categories.map(c => c.id);

        const handleScroll = () => {
            if (isScrollingTo.current) return;

            const sections = ids.map(id => document.getElementById(id)).filter(Boolean) as HTMLElement[];
            if (!sections.length) return;

            // Calculate top offset: navbar + sticky mobile header (mobile only — sidebar sits beside menu on desktop)
            const navEl = document.querySelector('header');
            const navH = navEl?.getBoundingClientRect().height ?? 0;
            const mobileH =
                window.innerWidth <= 820
                    ? (mobileHeaderRef.current?.getBoundingClientRect().height ?? 0)
                    : 0;
            const topOffset = navH + mobileH + 40;

            // Find the last section whose top has scrolled past the offset
            let active = ids[0];
            for (let i = 0; i < sections.length; i++) {
                const rect = sections[i].getBoundingClientRect();
                if (rect.top <= topOffset) {
                    active = sections[i].id;
                }
            }
            // Only update if changed
            if (active !== activeCatRef.current) {
                activeCatRef.current = active;
                setActiveCategory(active);
            }
        };

        window.addEventListener('scroll', handleScroll, { passive: true });
        handleScroll(); // set initial state

        return () => window.removeEventListener('scroll', handleScroll);
    }, [categories, activeStore, searchQuery]);

    // Auto-scroll active category button into view (horizontal bar on mobile)
    useEffect(() => {
        const wrap = hScrollRef.current;
        if (!wrap) return;
        const btn = wrap.querySelector(`.${styles.sideLinkActive}`) as HTMLElement;
        if (btn) {
            // Only scroll the horizontal bar, not the page
            const btnLeft = btn.offsetLeft;
            const btnWidth = btn.offsetWidth;
            const wrapWidth = wrap.offsetWidth;
            const scrollTarget = btnLeft - (wrapWidth / 2) + (btnWidth / 2);
            wrap.scrollTo({ left: scrollTarget, behavior: 'smooth' });
        }
    }, [activeCategory]);

    const [fadeJumping, setFadeJumping] = useState(false);
    const [skeletonCat, setSkeletonCat] = useState<string | null>(null);
    const [skeletonBox, setSkeletonBox] = useState({ left: 0, width: 0, top: 0 });
    const [skeletonCards, setSkeletonCards] = useState<SkeletonCard[]>([]);
    const mainRef = useRef<HTMLElement>(null);

    const scrollTo = (id: string) => {
        activeCatRef.current = id;
        setActiveCategory(id);
        isScrollingTo.current = true;

        const performScroll = () => {
            const el = document.getElementById(id);
            if (!el) return;
            const navEl = document.querySelector('header');
            const navH = navEl?.getBoundingClientRect().height ?? 0;
            const isStackedHeader = window.innerWidth <= 820;
            const headerEl = mobileHeaderRef.current;
            const mobileH = isStackedHeader && headerEl ? headerEl.getBoundingClientRect().height : 0;
            const offset = navH + mobileH + 16;
            const targetTop = Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY - offset));
            const lenis = (window as unknown as { lenis?: { scrollTo: (t: number, opts?: { duration?: number; immediate?: boolean }) => void } }).lenis;
            const jumpTo = (top: number) => {
                if (lenis) {
                    lenis.scrollTo(top, { immediate: true });
                } else {
                    window.scrollTo({ top, behavior: 'auto' });
                }
            };
            const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
            const landedTop = offset + (targetTop - Math.min(targetTop, maxScroll));
            // Content above the section can change height once it scrolls into range (late images),
            // so re-check where the section actually landed and nudge it cleanly into position
            const settle = () => {
                const landed = document.getElementById(id)?.getBoundingClientRect().top;
                if (landed === undefined) return;
                const drift = landed - landedTop;
                if (Math.abs(drift) > 1) jumpTo(Math.max(0, window.scrollY + drift));
            };

            if (isStackedHeader) {
                // Mobile: no skeleton placeholder cards — just a clean fade out, jump, and fade back in
                setSkeletonCards([]);
                setSkeletonCat(null);
                setFadeJumping(true);
                window.setTimeout(() => jumpTo(targetTop), 140);
                window.setTimeout(() => {
                    settle();
                    setFadeJumping(false);
                }, 190);
                window.setTimeout(settle, 320);
                return;
            }

            // Desktop: fade jump with skeleton placeholder cards in the store's theme colour
            // Measure the real section so the placeholder cards sit exactly where the real ones will
            const secRect = el.getBoundingClientRect();
            const visibleH = window.innerHeight - landedTop;
            const listEl = el.getElementsByClassName(styles.itemList)[0];
            const measured: SkeletonCard[] = [];
            if (listEl) {
                for (const card of Array.from(listEl.children).slice(0, 14)) {
                    const cr = card.getBoundingClientRect();
                    const top = cr.top - secRect.top;
                    if (top > visibleH) break;
                    const bars: SkeletonBar[] = [];
                    for (const [cls, kind] of SKELETON_PARTS) {
                        const part = card.getElementsByClassName(styles[cls])[0];
                        if (!part) continue;
                        let r = part.getBoundingClientRect();
                        if (kind === 'bar') {
                            const range = document.createRange();
                            range.selectNodeContents(part);
                            const tr = range.getBoundingClientRect();
                            if (tr.width > 0) r = tr;
                        }
                        if (r.width < 2 || r.height < 2) continue;
                        bars.push({ x: r.left - cr.left, y: r.top - cr.top, w: r.width, h: r.height, kind });
                    }
                    measured.push({ top, h: cr.height, bars });
                }
            }
            setSkeletonCards(measured);
            setSkeletonBox({ left: secRect.left, width: secRect.width, top: landedTop });
            setSkeletonCat(id);
            setFadeJumping(true);
            window.setTimeout(() => jumpTo(targetTop), 180);
            window.setTimeout(settle, 330);
            window.setTimeout(settle, 450);
            window.setTimeout(() => {
                settle();
                setFadeJumping(false);
            }, 520);
        };

        if (!document.getElementById(id) && (showFavoritesOnly || searchQuery)) {
            if (showFavoritesOnly) setShowFavoritesOnly(false);
            if (searchQuery) setSearchQuery('');
            requestAnimationFrame(() => requestAnimationFrame(performScroll));
        } else {
            performScroll();
        }

        // Re-enable observer after scroll completes
        const onEnd = () => { isScrollingTo.current = false; window.removeEventListener('scrollend', onEnd); };
        window.addEventListener('scrollend', onEnd, { once: true });
        // Fallback timeout in case scrollend isn't supported (e.g. iOS Safari)
        setTimeout(() => { isScrollingTo.current = false; }, 1000);
    };

    const handleBulkAddItems = useCallback(
        (incoming: ReorderItem[], sourceEl?: HTMLElement | null) => {
            setCart((prev) => {
                const next = [...prev];
                for (const item of incoming) {
                    const idx = next.findIndex((i) => i.name === item.name);
                    if (idx >= 0) {
                        const updatedItem = {
                            ...next[idx],
                            qty: Math.min(ITEM_MAX_QTY, next[idx].qty + item.qty),
                            note: item.note || next[idx].note,
                        };
                        next.splice(idx, 1);
                        next.unshift(updatedItem);
                    } else {
                        next.unshift({
                            name: item.name,
                            price: item.price,
                            qty: Math.min(ITEM_MAX_QTY, item.qty),
                            note: item.note,
                        });
                    }
                }
                return next;
            });

            if (sourceEl && incoming.length > 0) {
                const rect = sourceEl.getBoundingClientRect();
                const arrivingQty = incoming.reduce((sum, it) => sum + it.qty, 0);
                triggerFlyAnimation({
                    x: rect.left + rect.width / 2,
                    y: rect.top + rect.height / 2,
                    itemName: incoming[0].name,
                    categoryIcon: categoryIconByItemName.get(incoming[0].name),
                    arrivingQty,
                });
            }
        },
        [triggerFlyAnimation, categoryIconByItemName]
    );

    const autoAddedKeyRef = useRef<string | null>(null);
    useEffect(() => {
        if (!mounted) return;
        const addName = searchParams.get('add')?.trim();
        if (!addName) return;
        const targetStore = searchParams.get('store') === 'depot' ? 'depot' : searchParams.get('store') === 'butcher' ? 'butcher' : activeStore;
        if (activeStore !== targetStore) return;
        const dedupeKey = `${targetStore}:${addName}`;
        if (autoAddedKeyRef.current === dedupeKey) return;
        autoAddedKeyRef.current = dedupeKey;

        const itemPrice = searchParams.get('price')?.trim() || '$14.99';
        handleBulkAddItems([{ name: addName, price: itemPrice, qty: 1, note: '' }]);
        setRailExpanded(true);
        try {
            const nextParams = new URLSearchParams(window.location.search);
            nextParams.delete('add');
            nextParams.delete('price');
            const qs = nextParams.toString();
            window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`);
        } catch {
            /* ignore */
        }
    }, [mounted, searchParams, activeStore, handleBulkAddItems]);

    const [expandedNoteItem, setExpandedNoteItem] = useState<string | null>(null);

    const updateItemNote = useCallback((name: string, note: string) => {
        setCart(prev => prev.map(i => (i.name === name ? { ...i, note } : i)));
    }, []);

    const handleQuickUpsellAdd = useCallback((upsell: MiniCartUpsell) => {
        setCart(prev => {
            const existingIndex = prev.findIndex(i => i.name === upsell.name);
            if (existingIndex >= 0) {
                const updatedItem = {
                    ...prev[existingIndex],
                    qty: Math.min(ITEM_MAX_QTY, prev[existingIndex].qty + 1),
                };
                return [updatedItem, ...prev.filter((_, idx) => idx !== existingIndex)];
            }
            return [{ name: upsell.name, price: upsell.price, qty: 1, note: '' }, ...prev];
        });
    }, []);

    const handleRowAddClick = useCallback((item: Item, e: React.MouseEvent<HTMLButtonElement>) => {
        const effectivePrice = item.salePrice || item.price;
        if (!effectivePrice || /call|quote|market\s*price|ask|tbd|varies/i.test(effectivePrice) || parseItemPrice(effectivePrice) <= 0) {
            return;
        }
        const existingItem = cart.find(i => i.name === item.name);
        if (!existingItem && cart.length >= 50) {
            setMaxStockToast('Cart limit reached (50 different items per online order). Check out or remove an item first.');
            return;
        }
        const currentQty = existingItem ? existingItem.qty : 0;
        if (currentQty + 1 >= ITEM_MAX_QTY) {
            showMaxStockToast(item.name);
        }
        const nextQty = Math.min(ITEM_MAX_QTY, currentQty + 1);
        const addedDelta = Math.max(0, nextQty - currentQty);

        setCart(prev => {
            const existingIndex = prev.findIndex(i => i.name === item.name);
            if (existingIndex >= 0) {
                const updatedItem = {
                    ...prev[existingIndex],
                    qty: Math.min(ITEM_MAX_QTY, prev[existingIndex].qty + 1),
                };
                return [updatedItem, ...prev.filter((_, idx) => idx !== existingIndex)];
            }
            return [{ ...item, qty: 1, note: '' }, ...prev];
        });

        const rect = e.currentTarget.getBoundingClientRect();
        triggerFlyAnimation({
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
            itemName: item.name,
            imageSrc: item.image,
            categoryIcon: categoryIconByItemName.get(item.name),
            arrivingQty: addedDelta,
        });
    }, [cart, showMaxStockToast, triggerFlyAnimation, categoryIconByItemName]);

    const removeItem = (name: string) => setCart(prev => prev.filter(i => i.name !== name));
    const changeQty = (name: string, delta: number) => {
        const target = cart.find(i => i.name === name);
        const catalogItem = categories.flatMap(c => c.items).find(it => it.name === name);
        const effectiveCap =
            typeof catalogItem?.maxPerOrder === 'number' && catalogItem.maxPerOrder > 0
                ? Math.min(ITEM_MAX_QTY, catalogItem.maxPerOrder)
                : ITEM_MAX_QTY;
        if (delta > 0 && target && target.qty >= effectiveCap) {
            showMaxStockToast(name);
            return;
        }
        setCart(prev =>
            prev.flatMap(i => {
                if (i.name !== name) return [i];
                const nextQty = i.qty + delta;
                if (nextQty <= 0) return [];
                return [{ ...i, qty: Math.min(effectiveCap, nextQty) }];
            })
        );
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        setStripeError('');
        startTransition(async () => {
            try {
                const res = await fetch('/api/checkout', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        items: cart,
                        contact: form,
                        orderNote,
                        customerId: user?.id,
                        storeId: activeStore,
                        paymentMethod,
                        tipAmount: tipAmount,
                    }),
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.error ?? 'Checkout failed');

                // Save order to history for "Recently Ordered" feature
                try {
                    const historyKey = 'hofherr_order_history';
                    const saved = localStorage.getItem(historyKey);
                    const history = saved ? JSON.parse(saved) : [];
                    history.unshift({
                        items: cart.map(i => ({ name: i.name, price: i.price, qty: i.qty })),
                        date: new Date().toISOString(),
                        store: activeStore,
                    });
                    // Keep only last 10 orders
                    localStorage.setItem(historyKey, JSON.stringify(history.slice(0, 10)));
                } catch { /* ignore */ }

                // Clear cart from localStorage on successful checkout
                try {
                    const cartKey = activeStore === 'butcher' ? 'hofherr_cart_butcher' : 'hofherr_cart_depot';
                    localStorage.removeItem(cartKey);
                    localStorage.removeItem('hofherr_cart');
                } catch { /* ignore */ }

                // Send order confirmation email
                try {
                    await fetch('/api/order-confirmation', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            items: cart.map(i => ({ name: i.name, price: i.price, qty: i.qty, note: i.note })),
                            contact: form,
                            orderNote,
                            storeId: activeStore,
                            tipAmount,
                        }),
                    });
                } catch { /* non-blocking */ }

                if (data.url) {
                    window.location.href = data.url; // redirect to Stripe
                } else {
                    navigateTo(`/order/success?instore=true&pickupTime=${encodeURIComponent(form.pickup)}&name=${encodeURIComponent(form.name)}&storeId=${activeStore}&summary=${encodeURIComponent(cart.map(i => `${i.name} x${i.qty}`).join(', '))}`);
                }
            } catch (err) {
                setStripeError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
            }
        });
    };

    const baseCategories = activeStore === 'butcher' ? butcherCategories : depotCategories;

    const catalogLookup = useMemo(() => {
        const map: Record<string, CatalogItemMeta> = {};
        for (const cat of [...butcherCategories, ...depotCategories]) {
            for (const item of cat.items) {
                const key = item.name.toLowerCase();
                if (!map[key]) {
                    map[key] = {
                        price: item.salePrice || item.price,
                        desc: item.desc,
                        image: item.image,
                        stockStatus: item.stockStatus,
                        isNew: item.isNew,
                        origin: item.origin,
                    };
                }
            }
        }
        return map;
    }, [butcherCategories, depotCategories]);

    // Pull 2 real, existing in-stock companion items from the active store's catalog (zero invented items or price changes)
    const cartRailUpsells = useMemo(() => {
        const inCartNames = new Set(cart.map(c => c.name));
        const preferredIds = ['pantry', 'soups-stocks', 'prepared', 'bread', 'beverages'];
        const preferred = baseCategories.filter(c => preferredIds.includes(c.id));
        const pool = preferred.length > 0 ? preferred : baseCategories;
        const picks: Item[] = [];
        for (const cat of pool) {
            for (const it of cat.items) {
                if (it.inStock === false || inCartNames.has(it.name)) continue;
                const p = parseItemPrice(it.price);
                if (p > 0 && p <= 24) {
                    picks.push(it);
                    break; // 1 per companion category for variety
                }
            }
            if (picks.length >= 2) break;
        }
        return picks;
    }, [baseCategories, cart]);
    const filteredBySearch = searchQuery.trim()
        ? baseCategories
            .map(cat => ({
                ...cat,
                items: cat.items.filter(item =>
                    fuzzyMatch(item.name, searchQuery)
                ),
            }))
            .filter(cat => cat.items.length > 0)
        : baseCategories;

    // Apply favorites filter
    const filteredByFavorites = showFavoritesOnly
        ? filteredBySearch.map(cat => ({
            ...cat,
            items: cat.items.filter(item => favorites.has(item.name)),
        })).filter(cat => cat.items.length > 0)
        : filteredBySearch;

    const hiddenCount = filteredByFavorites.reduce((sum, cat) =>
        sum + cat.items.filter(item => item.inStock === false).length, 0
    );

    const visibleCategories = filteredByFavorites.map(cat => hideOutOfStock
        ? { ...cat, items: cat.items.filter(item => item.inStock !== false) }
        : cat
    ).filter(cat => cat.items.length > 0);

    // Total result count
    const totalResults = visibleCategories.reduce((sum, cat) => sum + cat.items.length, 0);

    // Autocomplete suggestions (top 5 matches)
    const suggestions = useMemo(() => {
        if (!searchQuery.trim() || searchQuery.length < 2) return [];
        const matches: string[] = [];
        for (const cat of baseCategories) {
            for (const item of cat.items) {
                if (fuzzyMatch(item.name, searchQuery)) matches.push(item.name);
                if (matches.length >= 5) break;
            }
            if (matches.length >= 5) break;
        }
        return matches;
    }, [searchQuery, baseCategories]);

    const recentSearchesRef = useRef(recentSearches);
    useEffect(() => {
        recentSearchesRef.current = recentSearches;
    }, [recentSearches]);

    // Save to recent searches when user clears or blurs with a query
    const saveRecentSearch = useCallback((q: string) => {
        if (!q.trim()) return;
        const updated = [q, ...recentSearchesRef.current.filter(s => s !== q)].slice(0, 5);
        recentSearchesRef.current = updated;
        setRecentSearches(updated);
        try { localStorage.setItem('hofherr-recent-searches', JSON.stringify(updated)); } catch { }
    }, []);

    // Load recent searches from localStorage on mount
    useEffect(() => {
        try {
            const saved = localStorage.getItem('hofherr-recent-searches');
            if (saved) setRecentSearches(JSON.parse(saved));
        } catch { }
    }, []);

    // ⌘K / Ctrl+K keyboard shortcut
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
                e.preventDefault();
                searchRef.current?.focus();
            }
            if (e.key === '/' && !['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)) {
                e.preventDefault();
                searchRef.current?.focus();
            }
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, []);

    // Animated placeholder rotation
    useEffect(() => {
        if (searchFocused || searchQuery) return;
        const interval = setInterval(() => {
            setPlaceholderIdx(i => (i + 1) % PLACEHOLDER_TEXTS[activeStore].length);
        }, 2500);
        return () => clearInterval(interval);
    }, [searchFocused, searchQuery, activeStore]);

    // Recalculate sidebar scrollbar when categories change
    useEffect(() => {
        const timer = setTimeout(updateSideThumb, 50);
        return () => clearTimeout(timer);
    }, [activeStore, updateSideThumb]);

    // ── Capture mouse-wheel on the sidebar — never let it bubble to the page ──
    useEffect(() => {
        const el = sidebarScrollRef.current;
        if (!el) return;
        const handler = (e: WheelEvent) => {
            // Always prevent the page from scrolling when cursor is over sidebar
            e.preventDefault();
            e.stopPropagation();

            // Normalize delta across deltaMode (pixel=0, line=1, page=2)
            const { clientHeight } = el;
            let delta = e.deltaY;
            if (e.deltaMode === 1) delta *= 24;  // line mode
            if (e.deltaMode === 2) delta *= clientHeight; // page mode

            el.scrollBy({ top: delta, behavior: 'instant' });
        };
        el.addEventListener('wheel', handler, { passive: false });
        return () => el.removeEventListener('wheel', handler);
    }, []);


    // ── JSON-LD structured data for Google rich results (linked to #business & #depot) ──
    const buildMenuSections = (categories: Category[]) =>
        categories.map(cat => ({
            '@type': 'MenuSection',
            name: cat.label,
            ...(cat.sub ? { description: cat.sub } : {}),
            hasMenuItem: cat.items.map(item => {
                const numericPrice = item.price.match(/\d+(?:\.\d+)?/)?.[0];
                return {
                    '@type': 'MenuItem',
                    name: item.name,
                    ...(item.desc ? { description: item.desc } : {}),
                    offers: {
                        '@type': 'Offer',
                        ...(numericPrice
                            ? { price: numericPrice, priceCurrency: 'USD' }
                            : {}),
                        availability: item.inStock === false
                            ? 'https://schema.org/OutOfStock'
                            : 'https://schema.org/InStock',
                    },
                };
            }),
        }));

    const menuJsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'FoodEstablishment',
                '@id': 'https://hofherrmeatco.com/#business',
                hasMenu: {
                    '@type': 'Menu',
                    '@id': 'https://hofherrmeatco.com/online-orders#butcher-menu',
                    name: 'The Butcher Shop Menu — Northfield',
                    url: 'https://hofherrmeatco.com/online-orders?store=butcher',
                    hasMenuSection: buildMenuSections(butcherCategories),
                },
            },
            {
                '@type': 'FoodEstablishment',
                '@id': 'https://hofherrmeatco.com/#depot',
                hasMenu: {
                    '@type': 'Menu',
                    '@id': 'https://hofherrmeatco.com/online-orders#depot-menu',
                    name: 'The Depot Menu — Winnetka',
                    url: 'https://hofherrmeatco.com/online-orders?store=depot',
                    hasMenuSection: buildMenuSections(depotCategories),
                },
            },
        ],
    };

    return (
        <div className={`${styles.page} ${activeStore === 'depot' ? styles.depotTheme : styles.butcherTheme}`}>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(menuJsonLd).replace(/</g, '\\u003c') }}
            />

            {/* Location Hero Banner */}
            <header className={styles.locationHero}>
                <img
                    src={activeStore === 'butcher' ? '/images/visit/northfield-butcher-shop-signage.jpg' : '/images/visit/winnetka-depot-red-awning.jpg'}
                    alt={activeStore === 'butcher' ? 'The Butcher Shop — Northfield' : 'The Depot — Winnetka'}
                    className={styles.locationHeroImg}
                />
                <div
                    className={styles.locationHeroBlackOverlay}
                    aria-hidden="true"
                />
                <div className={styles.locationHeroOverlay}>
                    <div className={`container ${styles.locationHeroContent}`}>
                        <h1 className={styles.locationHeroTitle}>
                            {activeStore === 'butcher' ? 'The Butcher Shop' : 'The Depot'}
                        </h1>
                        <span className={styles.locationHeroSub}>
                            {activeStore === 'butcher' ? '300 Happ Rd · Northfield, IL' : '754 Elm St · Winnetka Metra Station'}
                        </span>
                    </div>
                </div>
            </header>

            {/* ── Online Ordering Hours Banner ── */}
            <div className={styles.hoursNotice}>
                <div className={`container ${styles.hoursNoticeInner}`}>
                    {activeStore === 'butcher' ? (
                        <>
                            <div className={styles.hoursNoticeLeft}>
                                <span className={styles.hoursNoticeIcon}>🕙</span>
                                <div>
                                    <div className={styles.hoursNoticeTitle}>Pickup Hours (Northfield)</div>
                                    <div className={styles.hoursNoticeTime}>Tue–Fri 10am–6pm · Sat 10am–5pm · Sun 10am–4pm</div>
                                </div>
                            </div>
                            <div className={styles.hoursNoticeDivider} />
                            <div className={styles.hoursNoticeRight}>
                                <span className={styles.hoursNoticeBadge}>Order Online Anytime (24/7)</span>
                                <span className={styles.hoursNoticeSchedule}>Orders placed after cutoff (2 hrs before close) or after hours are ready next business day</span>
                            </div>
                        </>
                    ) : (
                        <>
                            <div className={styles.hoursNoticeLeft}>
                                <span className={styles.hoursNoticeIcon}>🕙</span>
                                <div>
                                    <div className={styles.hoursNoticeTitle}>Depot Pickup Hours (Winnetka)</div>
                                    <div className={styles.hoursNoticeTime}>Mon–Fri 10:30am – 6:00pm</div>
                                </div>
                            </div>
                            <div className={styles.hoursNoticeDivider} />
                            <div className={styles.hoursNoticeRight}>
                                <span className={styles.hoursNoticeBadge}>Order Online Anytime (24/7)</span>
                                <span className={styles.hoursNoticeSchedule}>Order by 1:30pm for same-day pickup — later orders are ready next business day</span>
                            </div>
                        </>
                    )}
                </div>
            </div>

            {/* ── Ordering Instructions Full-Width Strip ── */}
            <div className={activeStore === 'depot' ? styles.depotInfoNotice : styles.butcherInfoNotice}>
                <div className={`container ${styles.orderingNoticeInner}`}>
                    <div className={styles.depotInfoIcon}>{activeStore === 'depot' ? '🏪' : '🥩'}</div>
                    <div className={styles.depotInfoBody}>
                        <div className={activeStore === 'depot' ? styles.depotInfoTitle : styles.butcherInfoTitle}>
                            {activeStore === 'depot' ? 'Depot Ordering Instructions' : 'Ordering Instructions'}
                        </div>
                        <p className={styles.depotInfoText}>
                            {activeStore === 'depot' ? (
                                <>
                                    Order by <strong>1:30pm</strong> for same-day pickup. Add weight or prep requests in <strong>item notes</strong> — final total is weighed at pickup.
                                </>
                            ) : (
                                <>
                                    Order steaks by the <strong>piece</strong>, sausages by the <strong>pack</strong>, and roasts/ground cuts by the <strong>lb</strong>. Add thickness or exact weight in <strong>item notes</strong> — final total is weighed at pickup.
                                </>
                            )}
                        </p>
                    </div>
                </div>
            </div>

            <div className={`container ${styles.layout} ${activeStore === 'depot' ? styles.layoutDepotGlow : styles.layoutButcherGlow} ${mounted && cart.length > 0 && railExpanded ? styles.layoutWithRail : ''}`}>

                {/* Sidebar */}
                <aside className={styles.sidebar}>
                    <div ref={catSentinelRef} style={{ height: 0 }} />
                    <div
                        ref={mobileHeaderRef}
                        className={`${styles.mobileHeader} ${isCatSticky ? styles.stickyHeader : ''}`}
                        style={{ '--mobile-header-top': `${Math.max(0, Math.floor(navbarHeight) - 3)}px` } as React.CSSProperties}
                    >


                        <div className={`${styles.mobileCommandCard} ${mobileSearchOpen || searchQuery ? styles.mobileCommandCardSearchOpen : ''}`}>
                            <div className={styles.storeSwitch} role="group" aria-label="Select pickup store">
                                <button
                                    type="button"
                                    aria-pressed={activeStore === 'butcher'}
                                    className={`${styles.storeSwitchBtn} ${activeStore === 'butcher' ? styles.storeSwitchBtnButcherActive : ''}`}
                                    onClick={() => switchStore('butcher')}
                                >
                                    🥩 Butcher
                                </button>
                                <button
                                    type="button"
                                    aria-pressed={activeStore === 'depot'}
                                    className={`${styles.storeSwitchBtn} ${activeStore === 'depot' ? styles.storeSwitchBtnDepotActive : ''}`}
                                    onClick={() => switchStore('depot')}
                                >
                                    🏪 Depot
                                </button>
                            </div>

                            {/* Unified Search Row */}
                            <div className={styles.searchRow} ref={searchRowRef}>
                                <div className={`${styles.searchWrap} ${searchFocused ? styles.searchWrapFocused : ''} ${mobileSearchOpen || searchQuery ? styles.searchWrapMobileOpen : ''}`}>
                                    <svg className={styles.searchIcon} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
                                    <input
                                        ref={searchRef}
                                        type="text"
                                        placeholder={PLACEHOLDER_TEXTS[activeStore][placeholderIdx % PLACEHOLDER_TEXTS[activeStore].length]}
                                        value={searchQuery}
                                        onChange={e => setSearchQuery(e.target.value)}
                                        onFocus={() => setSearchFocused(true)}
                                        onBlur={() => { setTimeout(() => setSearchFocused(false), 200); saveRecentSearch(searchQuery); }}
                                        onKeyDown={e => {
                                            if (e.key === 'Escape') {
                                                setMobileSearchOpen(false);
                                                searchRef.current?.blur();
                                                return;
                                            }
                                            if ((e.key === 'Tab' || e.key === 'ArrowRight') && suggestions[0] && searchQuery) {
                                                const s = suggestions[0];
                                                if (s.toLowerCase().startsWith(searchQuery.toLowerCase())) {
                                                    e.preventDefault();
                                                    setSearchQuery(s);
                                                }
                                            }
                                        }}
                                        className={styles.searchInput}
                                    />
                                    {/* Inline ghost autocomplete */}
                                    {searchQuery && suggestions[0] && suggestions[0].toLowerCase().startsWith(searchQuery.toLowerCase()) && (
                                        <span className={styles.searchGhost} aria-hidden="true">
                                            <span className={styles.searchGhostHidden}>{searchQuery}</span>{suggestions[0].slice(searchQuery.length)}
                                        </span>
                                    )}
                                    {searchQuery && (
                                        <>
                                            <span className={styles.searchCount}>{totalResults}</span>
                                            <button className={styles.searchClear} onClick={() => { saveRecentSearch(searchQuery); setSearchQuery(''); setActiveCategory(baseCategories[0].id); window.scrollTo({ top: 0, behavior: 'smooth' }); }} type="button" aria-label="Clear search">
                                                ✕
                                            </button>
                                        </>
                                    )}
                                    {/* Dropdown */}
                                    {searchFocused && (suggestions.length > 0 || (!searchQuery && recentSearches.length > 0)) && (
                                        <div className={styles.searchDropdown}>
                                            {!searchQuery && recentSearches.length > 0 && (
                                                <>
                                                    <div className={styles.searchDropLabel}>Recent</div>
                                                    {recentSearches.map(s => (
                                                        <button key={s} className={styles.searchDropItem} onMouseDown={() => setSearchQuery(s)}>
                                                            <span className={styles.searchDropRecent}>🕑</span> {s}
                                                        </button>
                                                    ))}
                                                </>
                                            )}
                                            {searchQuery && suggestions.length > 0 && (
                                                <>
                                                    <div className={styles.searchDropLabel}>Suggestions</div>
                                                    {suggestions.map(s => (
                                                        <button key={s} className={styles.searchDropItem} onMouseDown={() => setSearchQuery(s)}>
                                                            <HighlightText text={s} query={searchQuery} />
                                                        </button>
                                                    ))}
                                                </>
                                            )}
                                        </div>
                                    )}
                                </div>
                                <div className={styles.filterPillsRow}>
                                    <button
                                        type="button"
                                        className={`${styles.mobileSearchToggleBtn} ${mobileSearchOpen || searchQuery ? styles.mobileSearchToggleBtnActive : ''}`}
                                        aria-label={mobileSearchOpen || searchQuery ? 'Close search' : 'Open search'}
                                        aria-expanded={mobileSearchOpen || Boolean(searchQuery)}
                                        onClick={() => {
                                            const next = !(mobileSearchOpen || Boolean(searchQuery));
                                            if (!next && searchQuery) {
                                                setSearchQuery('');
                                            }
                                            setMobileSearchOpen(next);
                                            if (next) {
                                                requestAnimationFrame(() => searchRef.current?.focus());
                                            }
                                        }}
                                    >
                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                            <circle cx="11" cy="11" r="8" />
                                            <path d="m21 21-4.3-4.3" />
                                        </svg>
                                    </button>
                                    <button
                                        className={`${styles.hideOosBtn} ${hideOutOfStock ? styles.hideOosBtnActive : ''}`}
                                        onClick={() => setHideOutOfStock(h => !h)}
                                        aria-pressed={hideOutOfStock}
                                        type="button"
                                    >
                                        <span className={styles.favDesktopText}>
                                            {hideOutOfStock
                                                ? hiddenCount > 0
                                                    ? `✓ IN STOCK (+${hiddenCount} OOS)`
                                                    : '✓ IN STOCK ONLY'
                                                : 'ONLY SHOW IN STOCK'}
                                        </span>
                                        <span className={styles.favMobileText}>
                                            {hideOutOfStock ? 'IN STOCK' : 'ONLY IN STOCK'}
                                        </span>
                                    </button>
                                    <button
                                        className={`${styles.favFilterBtn} ${showFavoritesOnly ? styles.favFilterBtnActive : ''}`}
                                        onClick={() => setShowFavoritesOnly(f => !f)}
                                        type="button"
                                        disabled={favorites.size === 0 && !showFavoritesOnly}
                                        title={favorites.size === 0 && !showFavoritesOnly ? 'No favorites yet. Tap the flame on any product to save one.' : undefined}
                                        aria-label={showFavoritesOnly ? 'Showing favorites' : `Filter favorites (${favorites.size})`}
                                    >
                                        <span className={styles.favDesktopText}>
                                            {showFavoritesOnly ? '🔥 SHOWING FAVORITES' : `🔥 FAVORITES (${favorites.size})`}
                                        </span>
                                        <span className={styles.favMobileText}>
                                            🔥 {favorites.size}
                                        </span>
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Horizontal custom scrollbar (mobile) */}
                        <div className={styles.hScrollTrack}>
                            {hThumbWidth > 0 && (
                                <div
                                    className={styles.hScrollThumb}
                                    style={{ width: hThumbWidth, left: hThumbLeft }}
                                />
                            )}
                        </div>
                        <div className={styles.sidebarScrollWrap} ref={hScrollRef} onScroll={updateHThumb}>
                            <div
                                className={styles.sidebarInner}
                                ref={sidebarScrollRef}
                                onScroll={updateSideThumb}
                            >
                                {baseCategories.map(cat => {
                                    const totalItems = cat.items.length;
                                    const outOfStockCount = cat.items.filter(it => it.inStock === false).length;
                                    const allOutOfStock = totalItems > 0 && outOfStockCount === totalItems;
                                    return (
                                        <button
                                            key={cat.id}
                                            type="button"
                                            className={`${styles.sideLink} ${activeCategory === cat.id ? styles.sideLinkActive : ''} ${allOutOfStock ? styles.sideLinkSoldOut : ''}`}
                                            onClick={() => scrollTo(cat.id)}
                                            title={
                                                allOutOfStock
                                                    ? `${cat.label} — all items currently out of stock`
                                                    : outOfStockCount > 0
                                                        ? `${cat.label} — ${outOfStockCount} of ${totalItems} items out of stock`
                                                        : undefined
                                            }
                                        >
                                            {cat.icon
                                                ? <img src={cat.icon} alt={cat.label} className={styles.sideIcon} />
                                                : <span>{cat.emoji}</span>
                                            }
                                            <span className={styles.sideLabel}>{cat.label}</span>
                                            {allOutOfStock ? (
                                                <span className={styles.sideStockSoldOut}>Sold Out</span>
                                            ) : outOfStockCount > 0 ? (
                                                <span className={styles.sideStockBadge}>{outOfStockCount} Out</span>
                                            ) : null}
                                        </button>
                                    );
                                })}
                            </div>
                            <div className={styles.customScrollTrack}>
                                <div
                                    ref={sideThumbRef}
                                    className={styles.customScrollThumb}
                                    style={{ display: 'none' }}
                                />
                            </div>
                        </div>
                    </div>
                </aside>

                {/* Section skeleton shown while jumping between categories */}
                <div
                    className={`${styles.sectionSkeleton} ${activeStore === 'depot' ? styles.sectionSkeletonDepot : ''} ${fadeJumping ? styles.sectionSkeletonVisible : ''}`}
                    style={{ '--sk-left': `${skeletonBox.left}px`, '--sk-width': `${skeletonBox.width}px`, '--sk-top': `${skeletonBox.top}px` } as React.CSSProperties}
                    aria-hidden="true"
                >
                    {(() => {
                        const skCat = baseCategories.find(c => c.id === skeletonCat);
                        return (
                            <div className={styles.catHeader}>
                                {skCat?.icon
                                    ? <img src={skCat.icon} alt="" className={styles.catIcon} />
                                    : <span className={styles.catEmoji}>{skCat?.emoji}</span>}
                                <div>
                                    <p className={`${styles.catTitle} ${styles.skeletonTitle}`}>{skCat?.label}</p>
                                    {skCat?.sub && <p className={styles.catSub}>{skCat.sub}</p>}
                                </div>
                            </div>
                        );
                    })()}
                    {skeletonCards.map((card, i) => (
                        <div
                            key={i}
                            className={styles.skeletonCard}
                            style={{ '--sk-t': `${card.top}px`, '--sk-h': `${card.h}px` } as React.CSSProperties}
                        >
                            {card.bars.map((bar, j) => (
                                <span
                                    key={j}
                                    className={`${styles.skeletonBar} ${bar.kind === 'btn' ? styles.skeletonBtn : ''} ${bar.kind === 'thumb' ? styles.skeletonThumb : ''}`}
                                    style={{ '--sk-x': `${bar.x}px`, '--sk-y': `${bar.y}px`, '--sk-w': `${bar.w}px`, '--sk-bh': `${bar.h}px` } as React.CSSProperties}
                                />
                            ))}
                        </div>
                    ))}
                </div>

                {/* Main */}
                <main ref={mainRef} className={`${styles.main} ${fadeJumping ? styles.mainFadeJump : ''}`}>

                    {/* ── Email QR Quick-Order Strip ── */}
                    {!dismissQuickOrder && quickOrderItems.length > 0 && (
                        <section className={styles.emailQuickOrderCard} aria-label="Featured items from your email">
                            <div className={styles.emailQuickOrderHead}>
                                <div>
                                    <span className={styles.emailQuickOrderKicker}>⚡ FROM YOUR EMAIL · 1-TAP PICKUP</span>
                                    <h2 className={styles.emailQuickOrderTitle}>Quick-Order Featured Cuts</h2>
                                </div>
                                <div className={styles.emailQuickOrderActions}>
                                    <button
                                        type="button"
                                        className={styles.emailQuickOrderAllBtn}
                                        onClick={() =>
                                            handleBulkAddItems(
                                                quickOrderItems.map(it => ({
                                                    name: it.name,
                                                    price: it.price,
                                                    qty: 1,
                                                    note: '',
                                                }))
                                            )
                                        }
                                    >
                                        + Add All ({quickOrderItems.length})
                                    </button>
                                    <button
                                        type="button"
                                        className={styles.emailQuickOrderClose}
                                        onClick={() => setDismissQuickOrder(true)}
                                        aria-label="Dismiss quick-order strip"
                                    >
                                        ×
                                    </button>
                                </div>
                            </div>
                            <div className={styles.emailQuickOrderGrid}>
                                {quickOrderItems.map(it => {
                                    const inCart = cart.find(c => c.name === it.name);
                                    return (
                                        <div key={it.name} className={styles.emailQuickOrderItem}>
                                            <div className={styles.emailQuickOrderItemInfo}>
                                                <span className={styles.emailQuickOrderItemName}>{it.name}</span>
                                                <span className={styles.emailQuickOrderItemPrice}>{it.price}</span>
                                            </div>
                                            {inCart ? (
                                                <div className={styles.emailQuickOrderStepper}>
                                                    <button
                                                        type="button"
                                                        className={styles.emailQuickOrderStepBtn}
                                                        onClick={() => changeQty(it.name, -1)}
                                                        aria-label={`Remove one ${it.name}`}
                                                    >
                                                        −
                                                    </button>
                                                    <span className={styles.emailQuickOrderStepQty}>{inCart.qty}</span>
                                                    <button
                                                        type="button"
                                                        className={styles.emailQuickOrderStepBtn}
                                                        onClick={e => handleRowAddClick(it, e)}
                                                        aria-label={`Add one more ${it.name}`}
                                                    >
                                                        +
                                                    </button>
                                                </div>
                                            ) : (
                                                <button
                                                    type="button"
                                                    className={styles.emailQuickOrderAddBtn}
                                                    onClick={e => handleRowAddClick(it, e)}
                                                >
                                                    + Add
                                                </button>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </section>
                    )}

                    {/* ── Storefront Top Strip (Butcher: Buy Again + Holiday · Depot: Grab & Go Sandwiches & Drinks) ── */}
                    {!searchQuery.trim() && !showFavoritesOnly && (
                        <StorefrontEnhancements
                            activeStore={activeStore}
                            isLoggedIn={isLoggedIn}
                            onAddItems={handleBulkAddItems}
                            catalogLookup={catalogLookup}
                        />
                    )}

                    {/* ── Recently Ordered Section (filtered to active store catalog) ── */}
                    {recentlyOrdered.filter(item => Boolean(catalogLookup[item.name.toLowerCase()])).length > 0 && !searchQuery.trim() && !showFavoritesOnly && showRecentlyOrdered && (
                        <div className={styles.recentlyOrdered}>
                            <div className={styles.recentlyOrderedHeader}>
                                <div className={styles.recentlyOrderedTitle}>
                                    🔄 Order Again
                                </div>
                                <button className={styles.recentlyOrderedToggle} onClick={() => setShowRecentlyOrdered(false)}>Hide</button>
                            </div>
                            <div className={styles.recentlyOrderedItems}>
                                {recentlyOrdered
                                    .filter(item => Boolean(catalogLookup[item.name.toLowerCase()]))
                                    .map(item => (
                                    <div key={item.name} className={styles.recentlyOrderedItem}>
                                        <div className={styles.recentlyOrderedItemInfo}>
                                            <div className={styles.recentlyOrderedItemName}>{item.name}</div>
                                            <div className={styles.recentlyOrderedItemPrice}>{item.price}</div>
                                        </div>
                                        <button
                                            type="button"
                                            className={styles.recentlyOrderedAddBtn}
                                            onClick={(e) => handleRowAddClick({ name: item.name, price: item.price }, e)}
                                        >
                                            + Add
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    <div className={styles.productsWrap}>
                        {searchQuery.trim() && visibleCategories.length === 0 && (
                            <div className={styles.noResults}>
                                <span className={styles.noResultsIcon}>🥩</span>
                                <p className={styles.noResultsTitle}>No meat found. Not even the mystery cuts.</p>
                                <p className={styles.noResultsHint}>Try searching something else!</p>
                                <button className={styles.noResultsClear} onClick={() => { setSearchQuery(''); setActiveCategory(baseCategories[0].id); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Clear Search</button>
                            </div>
                        )}
                        {visibleCategories.map(cat => (
                            <section key={cat.id} id={cat.id} aria-labelledby={`${cat.id}-heading`} className={styles.catSection}>
                                <div className={styles.catHeader}>
                                    {cat.icon
                                        ? <img src={cat.icon} alt={cat.label} className={styles.catIcon} />
                                        : <span className={styles.catEmoji}>{cat.emoji}</span>
                                    }
                                    <div>
                                        <h2 id={`${cat.id}-heading`} className={styles.catTitle}>{cat.label}</h2>
                                        {cat.sub && <p className={styles.catSub}>{cat.sub}</p>}
                                    </div>
                                    {cat.id === 'catering' && (
                                        <Link href="/catering#build-your-package" className={styles.catCtaBtn}>
                                            Schedule Your Event Today
                                        </Link>
                                    )}
                                </div>
                                {cat.id === 'beef' && (
                                    <div className={styles.beefValueBanner}>
                                        <strong>Why Craft Butcher Beef ≠ Supermarket Beef:</strong>{' '}
                                        100% USDA Prime &amp; named Midwest family farms, dry-aged &amp; hand-trimmed to
                                        order — zero water-weight shrinkage, at a fraction of North Shore steakhouse
                                        prices.
                                    </div>
                                )}
                                <div className={styles.itemList}>
                                    {(() => {
                                        let flagshipBeefName: string | null = null;
                                        if (cat.id === 'beef') {
                                            let maxPrice = 0;
                                            for (const candidate of cat.items) {
                                                if (candidate.inStock === false) continue;
                                                const val = parseItemPrice(candidate.price);
                                                if (val > maxPrice) {
                                                    maxPrice = val;
                                                    flagshipBeefName = candidate.name;
                                                }
                                            }
                                        }
                                        return cat.items.map(item => (
                                            <div key={item.name} className={`${styles.item} ${item.image ? styles.itemHasImg : ''} ${item.inStock === false ? styles.itemOut : ''} ${flagshipBeefName === item.name ? styles.itemFlagship : ''}`}>
                                                <div className={styles.itemMain}>
                                                    {/* Favorite Flame */}
                                                    <button
                                                        className={`${styles.favBtn} ${favorites.has(item.name) ? styles.favBtnActive : ''}`}
                                                        onClick={() => toggleFavorite(item.name)}
                                                        aria-label={favorites.has(item.name) ? 'Remove from favorites' : 'Add to favorites'}
                                                        data-keep-cart-open
                                                        type="button"
                                                    >
                                                        <FavoriteFlameLottie active={favorites.has(item.name)} size={22} />
                                                    </button>
                                                    {item.image && (
                                                        <img
                                                            src={item.image}
                                                            alt={
                                                                item.desc
                                                                    ? `${item.name} — ${item.desc} at Hofherr Meat Co.`
                                                                    : `${item.name} craft butcher cut — Hofherr Meat Co., Northfield IL`
                                                            }
                                                            className={styles.itemThumb}
                                                        />
                                                    )}
                                                    <div className={styles.itemInfo}>
                                                        <div className={styles.itemName}>
                                                            <HighlightText text={item.name} query={searchQuery} />
                                                            <button
                                                                className={`${styles.favBtn} ${styles.favBtnInline} ${favorites.has(item.name) ? styles.favBtnActive : ''}`}
                                                                onClick={() => toggleFavorite(item.name)}
                                                                aria-label={favorites.has(item.name) ? 'Remove from favorites' : 'Add to favorites'}
                                                                data-keep-cart-open
                                                                type="button"
                                                            >
                                                                <FavoriteFlameLottie active={favorites.has(item.name)} size={22} />
                                                            </button>
                                                            {flagshipBeefName === item.name && <span className={styles.flagshipBadge}>★ Butcher&apos;s Reserve</span>}
                                                            {item.isNew && <span className={styles.stockBadge} data-status="new">✨ NEW</span>}
                                                            {/* Counts are not shown until they come from the shop's real inventory (in-store
                                                                sales don't update them yet), so a shopper only sees "Available today" or "Sold out". */}
                                                            {item.inStock === false || item.stockQuantity === 0 ? (
                                                                <span className={styles.stockBadge} data-status="soldout">
                                                                    Sold out
                                                                </span>
                                                            ) : item.stockStatus === 'low-stock' ||
                                                              (typeof item.stockQuantity === 'number' &&
                                                                  item.stockQuantity <= (item.lowStockThreshold || 5)) ? (
                                                                <span className={styles.stockBadge} data-status="available">
                                                                    Available today
                                                                </span>
                                                            ) : null}
                                                            {typeof item.maxPerOrder === 'number' && item.maxPerOrder > 0 && (
                                                                <span className={styles.stockBadge} data-status="preorder">
                                                                    Limit {item.maxPerOrder}/order
                                                                </span>
                                                            )}
                                                            {item.stockStatus === 'pre-order' && <span className={styles.stockBadge} data-status="preorder">📦 Pre-Order</span>}
                                                            {item.stockStatus === 'seasonal' && <span className={styles.stockBadge} data-status="seasonal">🌿 Seasonal</span>}
                                                        </div>
                                                        {item.desc && <div className={styles.itemDesc}><HighlightText text={item.desc} query={searchQuery} /></div>}
                                                        {(() => {
                                                            const safety = getProductFoodSafety(item.name, item.ingredients, item.allergens);
                                                            if (!safety.ingredients && safety.allergens.length === 0) return null;
                                                            return (
                                                                <div className={styles.itemDesc}>
                                                                    {safety.allergens.length > 0 && (
                                                                        <div>
                                                                            <strong>Contains:</strong>{' '}
                                                                            {safety.allergens.map(a => ALLERGEN_LABELS[a] ?? a).join(', ')}
                                                                        </div>
                                                                    )}
                                                                    {safety.ingredients && (
                                                                        <div>
                                                                            <strong>Ingredients:</strong> {safety.ingredients}
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            );
                                                        })()}
                                                        {item.origin && <div className={styles.itemOrigin}>{item.origin}</div>}
                                                    </div>
                                                </div>
                                                {(() => {
                                                    const anchor = getSteakhouseAnchor(item.name);
                                                    return anchor ? (
                                                        <div className={styles.itemAnchor}>{anchor}</div>
                                                    ) : null;
                                                })()}
                                                <div className={styles.itemRight} data-keep-cart-open>
                                                    {item.inStock !== false && (() => {
                                                        const inCartItem = mounted ? cart.find(i => i.name === item.name) : undefined;
                                                        if (!inCartItem) return null;
                                                        const isNoteOpen = expandedNoteItem === item.name;
                                                        return (
                                                            <button
                                                                type="button"
                                                                className={`${styles.inlineNoteBtn} ${inCartItem.note ? styles.inlineNoteBtnSaved : ''}`}
                                                                onClick={() => setExpandedNoteItem(isNoteOpen ? null : item.name)}
                                                                aria-expanded={isNoteOpen}
                                                            >
                                                                {inCartItem.note ? '✓ Note' : '+ Note'}
                                                            </button>
                                                        );
                                                    })()}
                                                    {(() => {
                                                        // Per-lb items show what a typical piece costs next to the $/lb price.
                                                        const estEach = formatEstimateEach(item.salePrice || item.price, item.name, item.desc);
                                                        return item.salePrice ? (
                                                            <div className={styles.itemPriceWrap}>
                                                                <span className={styles.itemPriceOld}>{formatDisplayPrice(item.price)}</span>
                                                                <span className={styles.itemPriceSale}>{formatDisplayPrice(item.salePrice)}</span>
                                                                {estEach && <span className={styles.itemPriceEst}>{estEach}</span>}
                                                            </div>
                                                        ) : estEach ? (
                                                            <div className={styles.itemPriceWrap}>
                                                                <span className={styles.itemPrice}>{formatDisplayPrice(item.price)}</span>
                                                                <span className={styles.itemPriceEst}>{estEach}</span>
                                                            </div>
                                                        ) : (
                                                            <span className={styles.itemPrice}>{formatDisplayPrice(item.price)}</span>
                                                        );
                                                    })()}
                                                    {item.inStock === false ? (
                                                        <div className={styles.restockWrap}>
                                                            {restockSubmitted.has(item.name) ? (
                                                                <span className={styles.restockDone}>Requested ✓</span>
                                                            ) : restockOpen === item.name && isLoggedIn ? (() => {
                                                                const signedInName = (user?.name || authUser?.name || '').trim() || 'Hofherr Customer';
                                                                const signedInPhone = (user?.phone || authUser?.phone || form.phone || '').trim();
                                                                const signedInEmail = (user?.email || authUser?.email || form.email || '').trim();
                                                                const effectiveContactType: 'phone' | 'email' = signedInPhone ? 'phone' : 'email';
                                                                const effectiveContact = signedInPhone || signedInEmail;

                                                                return (
                                                                    <div className={styles.restockForm}>
                                                                        <button className={styles.restockClose} onClick={() => setRestockOpen(null)} aria-label="Close">×</button>
                                                                        <div className={styles.restockItemName}>{item.name}</div>
                                                                        <p className={styles.restockDesc}>
                                                                            We will notify you by email ({signedInEmail || effectiveContact}) and on your profile page as soon as we have restocked this item.
                                                                        </p>
                                                                        <div className={styles.restockQtyRow}>
                                                                            <span className={styles.restockQtyLabel}>Qty:</span>
                                                                            <button className={styles.restockQtyBtn} onClick={() => setRestockQty(q => Math.max(1, q - 1))}>−</button>
                                                                            <span className={styles.restockQtyVal}>{restockQty}</span>
                                                                            <button className={styles.restockQtyBtn} onClick={() => setRestockQty(q => q + 1)}>+</button>
                                                                        </div>
                                                                        <button
                                                                            className={styles.restockSubmit}
                                                                            disabled={!effectiveContact}
                                                                            onClick={() => {
                                                                                const localId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
                                                                                const nowIso = new Date().toISOString();
                                                                                const request = {
                                                                                    _id: localId,
                                                                                    name: signedInName,
                                                                                    customerName: signedInName,
                                                                                    customerEmail: signedInEmail,
                                                                                    contactType: effectiveContactType,
                                                                                    contact: effectiveContact,
                                                                                    contactValue: effectiveContact,
                                                                                    item: item.name,
                                                                                    price: item.price,
                                                                                    qty: restockQty,
                                                                                    store: activeStore,
                                                                                    status: 'pending' as const,
                                                                                    createdAt: nowIso,
                                                                                    timestamp: nowIso,
                                                                                };
                                                                                try {
                                                                                    const saved = localStorage.getItem('hofherr_restock_requests');
                                                                                    const existing = saved ? JSON.parse(saved) : [];
                                                                                    const filtered = Array.isArray(existing)
                                                                                        ? existing.filter((r: { item?: string; store?: string }) => !(r.item === item.name && r.store === activeStore))
                                                                                        : [];
                                                                                    filtered.unshift(request);
                                                                                    localStorage.setItem('hofherr_restock_requests', JSON.stringify(filtered));
                                                                                } catch { }

                                                                                fetch('/api/restock-request', {
                                                                                    method: 'POST',
                                                                                    headers: { 'Content-Type': 'application/json' },
                                                                                    body: JSON.stringify(request),
                                                                                })
                                                                                    .then(async res => {
                                                                                        if (!res.ok) return;
                                                                                        const data = await res.json();
                                                                                        if (data?.id) {
                                                                                            try {
                                                                                                const saved = localStorage.getItem('hofherr_restock_requests');
                                                                                                const list = saved ? JSON.parse(saved) : [];
                                                                                                if (Array.isArray(list)) {
                                                                                                    const updated = list.map((r: { _id?: string }) =>
                                                                                                        r._id === localId ? { ...r, _id: data.id } : r
                                                                                                    );
                                                                                                    localStorage.setItem('hofherr_restock_requests', JSON.stringify(updated));
                                                                                                }
                                                                                            } catch { }
                                                                                        }
                                                                                    })
                                                                                    .catch(() => { });

                                                                                setRestockSubmitted(prev => new Set(prev).add(item.name));
                                                                                setRestockOpen(null);
                                                                                setRestockQty(1);
                                                                                setRestockToast(true);
                                                                                setTimeout(() => setRestockToast(false), 3000);
                                                                            }}
                                                                        >
                                                                            Submit Request
                                                                        </button>
                                                                    </div>
                                                                );
                                                            })() : isLoggedIn ? (
                                                                <button
                                                                    type="button"
                                                                    className={styles.restockBtn}
                                                                    onClick={() => {
                                                                        setRestockOpen(item.name);
                                                                        setRestockQty(1);
                                                                    }}
                                                                >
                                                                    Request Restock
                                                                </button>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    className={styles.restockAuthBtn}
                                                                    onClick={() => {
                                                                        setPendingRestockItem(item.name);
                                                                        setAuthIntent('restock');
                                                                        setAuthMode('login');
                                                                        setCheckoutClosing(false);
                                                                        setCheckoutOpen(true);
                                                                    }}
                                                                >
                                                                    Sign up or sign in to request restock
                                                                </button>
                                                            )}
                                                        </div>
                                                    ) : (() => {
                                                        if (isCallToOrderItem(item.name, item.callToOrder)) {
                                                            return (
                                                                <a
                                                                    href={SITE_CONTACT.phoneHref}
                                                                    className={styles.restockBtn}
                                                                    aria-label={`Call ${SITE_CONTACT.phoneDisplay} to order ${item.name}`}
                                                                >
                                                                    📞 Call to order
                                                                </a>
                                                            );
                                                        }
                                                        const effectivePrice = item.salePrice || item.price;
                                                        const isQuoteOnly =
                                                            !effectivePrice ||
                                                            /call|quote|market\s*price|ask|tbd|varies/i.test(effectivePrice) ||
                                                            parseItemPrice(effectivePrice) <= 0;
                                                        if (isQuoteOnly) {
                                                            return (
                                                                <a
                                                                    href="tel:8474416328"
                                                                    className={styles.restockBtn}
                                                                    aria-label={`Call (847) 441-MEAT for quote on ${item.name}`}
                                                                >
                                                                    📞 Call for Quote
                                                                </a>
                                                            );
                                                        }
                                                        const inCartItem = mounted ? cart.find(i => i.name === item.name) : undefined;
                                                        const isNoteOpen = expandedNoteItem === item.name;
                                                        return (
                                                            <div className={styles.ctrlSlot}>
                                                                {!inCartItem ? (
                                                                    <button
                                                                        type="button"
                                                                        className={styles.addBtn}
                                                                        onClick={(e) => handleRowAddClick(item, e)}
                                                                    >
                                                                        Add to Cart
                                                                    </button>
                                                                ) : (
                                                                    <div className={styles.inlineStepper}>
                                                                        <button
                                                                            type="button"
                                                                            className={styles.inlineStepBtn}
                                                                            onClick={() => {
                                                                                if (inCartItem.qty <= 1 && isNoteOpen) {
                                                                                    setExpandedNoteItem(null);
                                                                                }
                                                                                changeQty(item.name, -1);
                                                                            }}
                                                                            aria-label={`Decrease ${item.name} quantity`}
                                                                        >
                                                                            −
                                                                        </button>
                                                                        <span className={styles.inlineStepVal}>{inCartItem.qty}</span>
                                                                        <button
                                                                            type="button"
                                                                            className={styles.inlineStepBtn}
                                                                            onClick={(e) => handleRowAddClick(item, e)}
                                                                            aria-label={`Increase ${item.name} quantity`}
                                                                        >
                                                                            +
                                                                        </button>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    })()}
                                                </div>
                                                {expandedNoteItem === item.name && (() => {
                                                    const inCartItem = cart.find(i => i.name === item.name);
                                                    if (!inCartItem) return null;
                                                    return (
                                                        <div className={styles.inlineNoteRow} data-keep-cart-open>
                                                            <textarea
                                                                rows={3}
                                                                className={styles.inlineNoteInput}
                                                                placeholder="Special instructions (e.g. 1.5&quot; thick, 2 lbs, trimmed)…"
                                                                value={inCartItem.note}
                                                                onChange={(e) => updateItemNote(item.name, e.target.value)}
                                                                maxLength={250}
                                                            />
                                                            <button
                                                                type="button"
                                                                className={styles.inlineNoteDone}
                                                                onClick={() => setExpandedNoteItem(null)}
                                                            >
                                                                Done
                                                            </button>
                                                        </div>
                                                    );
                                                })()}
                                                {item.inStock !== false && isWeightedPrice(item.salePrice || item.price) && (() => {
                                                    const unitPrice = parseItemPrice(item.salePrice || item.price);
                                                    if (!(unitPrice > 0)) return null;
                                                    const stdLb = estimateStandardLb(item.name, item.desc);
                                                    const inCartItem = mounted ? cart.find(i => i.name === item.name) : undefined;
                                                    if (inCartItem) {
                                                        const orderedLb = round2(inCartItem.qty * stdLb);
                                                        const maxLb = round2(orderedLb * (1 + WEIGHT_TOLERANCE));
                                                        const estTotal = round2(orderedLb * unitPrice);
                                                        const maxPrice = round2(maxLb * unitPrice);
                                                        return (
                                                            <p className={styles.itemDisclosure}>
                                                                {inCartItem.qty} × ≈ {formatPounds(orderedLb)} · est. ${estTotal.toFixed(2)}. You pay actual weight after we cut it, up to {formatPounds(maxLb)} (${maxPrice.toFixed(2)} max).
                                                            </p>
                                                        );
                                                    }
                                                    const minLb = round2(stdLb * 0.95);
                                                    const maxLb = round2(stdLb * (1 + WEIGHT_TOLERANCE));
                                                    const estEach = round2(stdLb * unitPrice);
                                                    const maxEach = round2(maxLb * unitPrice);
                                                    return (
                                                        <p className={styles.itemDisclosure}>
                                                            Typically {formatPounds(minLb)}–{formatPounds(maxLb)} each (~${estEach.toFixed(2)} · est. max ${maxEach.toFixed(2)}). Final price is set by actual net weight after we cut it.
                                                        </p>
                                                    );
                                                })()}
                                            </div>
                                        ));
                                    })()}
                                </div>
                            </section>
                        ))}
                    </div>
                </main>
            </div>

            {/* ── Fixed Right-Edge Mini Cart List (shown when cart has items or rail is opened) ── */}
            {mounted && (cart.length > 0 || railExpanded) && createPortal((() => {
                const railLineMeta = cart.map(item => {
                    const unitPrice = parseItemPrice(item.price);
                    const weighted = isWeightedPrice(item.price);
                    const stdLb = weighted ? estimateStandardLb(item.name, item.desc) : 0;
                    const orderedLb = weighted ? round2(item.qty * stdLb) : 0;
                    const maxLb = weighted ? round2(orderedLb * (1 + WEIGHT_TOLERANCE)) : 0;
                    const estimate = weighted ? round2(orderedLb * unitPrice) : round2(item.qty * unitPrice);
                    const maxPrice = weighted ? round2(maxLb * unitPrice) : estimate;
                    return { item, weighted, orderedLb, maxLb, estimate, maxPrice };
                });
                const railSubtotal = round2(railLineMeta.reduce((s, m) => s + m.estimate, 0));
                const railTaxBreakdown = computeOrderTax(
                    railLineMeta.map((m) => ({
                        name: m.item.name,
                        desc: m.item.desc,
                        amount: m.estimate,
                        taxCategory: m.item.taxCategory,
                    })),
                    activeStore
                );
                const railTax = railTaxBreakdown.tax;
                const railEstTotal = round2(railSubtotal + railTax);
                const railRawMax = round2(railLineMeta.reduce((s, m) => s + m.maxPrice, 0));
                const railMaxSubtotal = capOrderMaxTotal(railSubtotal, railRawMax);
                const railMaxTotal = round2(
                    railMaxSubtotal +
                        computeMaxTax(
                            railTaxBreakdown,
                            railSubtotal,
                            railMaxSubtotal,
                            railLineMeta.filter((m) => m.weighted).map((m) => m.item)
                        )
                );
                const hasWeightedInCart = railLineMeta.some(m => m.weighted);
                const depositInfo = getDepositSummary(railSubtotal);
                const railEstBalance = round2(Math.max(0, railEstTotal - depositInfo.deposit));
                const cartNames = new Set(cart.map(i => i.name));
                const availableUpsells = MINI_CART_UPSELLS.filter(u => !cartNames.has(u.name)).map(u => ({
                    ...u,
                    price: catalogLookup[u.name.toLowerCase()]?.price || u.price,
                }));

                if (!railExpanded) {
                    const tabTheme = activeStore === 'depot' ? styles.depotTheme : styles.butcherTheme;
                    return (
                        <button
                            type="button"
                            className={`${styles.cartRailPill} ${tabTheme}`}
                            onClick={() => {
                                setRailBurningOut(false);
                                setRailExpanded(true);
                            }}
                        >
                            <span className={styles.cartRailCount}>{totalItems(cart)}</span>
                            <span className={styles.cartRailPillInfo}>
                                <span className={styles.cartRailTabTitle}>Your Order</span>
                                <span className={styles.cartRailTabTotal}>${railEstTotal.toFixed(2)}</span>
                            </span>
                            <span className={styles.cartRailPillCta}>Open →</span>
                        </button>
                    );
                }

                return (
                    <BurnPanel
                        className={`${styles.cartRail} ${activeStore === 'depot' ? styles.depotTheme : styles.butcherTheme}`}
                        direction="right-to-left"
                        closing={railBurningOut}
                        zIndex={1200}
                        onCloseComplete={() => {
                            setRailBurningOut(false);
                            setRailExpanded(false);
                            setRailUpsellOpen(false);
                        }}
                    >
                        <aside
                            ref={cartRailRef}
                            className={styles.cartRailInner}
                            aria-label="Live cart summary"
                            data-lenis-prevent
                            onWheel={(e) => e.stopPropagation()}
                        >
                            <div className={styles.cartRailHeader}>
                                <div className={styles.cartRailTitleRow}>
                                    <div className={styles.cartRailTitleGroup}>
                                        <span className={styles.cartRailTitle}>Your Order</span>
                                        <span className={styles.cartRailCount}>{totalItems(cart)}</span>
                                    </div>
                                    <button
                                        type="button"
                                        className={styles.cartRailCollapseBtn}
                                        onClick={() => { setRailUpsellOpen(false); setRailBurningOut(true); }}
                                        aria-label="Hide Your Order sidebar"
                                    >
                                        Hide
                                    </button>
                                </div>
                                <span className={styles.cartRailStore}>
                                    {activeStore === 'butcher' ? '300 Happ Rd · Northfield' : '754 Elm St · Winnetka Depot'}
                                </span>
                            </div>

                            <div className={styles.cartRailListHeader}>
                                <span className={styles.cartRailListTitle}>Items in Your Order</span>
                                <span className={styles.cartRailListBadge}>
                                    {cart.reduce((s, i) => s + i.qty, 0)}
                                </span>
                            </div>

                            <ul className={styles.cartRailList} data-lenis-prevent>
                                {railLineMeta.map(({ item, weighted, orderedLb, maxLb }) => (
                                    <li key={item.name} className={styles.cartRailItem}>
                                        <div className={styles.cartRailItemTop}>
                                            <span className={styles.cartRailItemName}>{item.name}</span>
                                        </div>
                                        <div className={styles.cartRailItemWeight}>
                                            {weighted
                                                ? `about ${formatPounds(orderedLb)} · up to ${formatPounds(maxLb)}`
                                                : 'fixed price'}
                                        </div>
                                        {item.note && (
                                            <div className={styles.cartRailItemNote}>{item.note}</div>
                                        )}
                                        <div className={styles.cartRailItemBottom}>
                                            <span className={styles.cartRailItemPrice}>{formatDisplayPrice(item.price)}</span>
                                            <div className={styles.cartRailQtyGroup}>
                                                <div className={styles.cartRailQty}>
                                                    <button
                                                        type="button"
                                                        className={styles.cartRailQtyBtn}
                                                        onClick={() => changeQty(item.name, -1)}
                                                        aria-label={`Decrease ${item.name} quantity`}
                                                    >
                                                        −
                                                    </button>
                                                    <span className={styles.cartRailQtyVal}>{item.qty}</span>
                                                    <button
                                                        type="button"
                                                        className={styles.cartRailQtyBtn}
                                                        onClick={(e) => {
                                                            changeQty(item.name, 1);
                                                            const rect = e.currentTarget.getBoundingClientRect();
                                                            triggerFlyAnimation({
                                                                x: rect.left + rect.width / 2,
                                                                y: rect.top + rect.height / 2,
                                                                itemName: item.name,
                                                                categoryIcon: categoryIconByItemName.get(item.name),
                                                                arrivingQty: 1,
                                                            });
                                                        }}
                                                        aria-label={`Increase ${item.name} quantity`}
                                                    >
                                                        +
                                                    </button>
                                                </div>
                                                <button
                                                    type="button"
                                                    className={styles.cartRailTrashBtn}
                                                    onClick={() => removeItem(item.name)}
                                                    aria-label={`Remove all ${item.name} from order`}
                                                    title={`Remove all ${item.name}`}
                                                >
                                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                        <polyline points="3 6 5 6 21 6" />
                                                        <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                                                        <path d="M10 11v6" />
                                                        <path d="M14 11v6" />
                                                        <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                                                    </svg>
                                                </button>
                                            </div>
                                        </div>
                                    </li>
                                ))}
                            </ul>

                            <div className={styles.cartRailFooter}>
                                <div className={styles.cartRailTotals}>
                                    <div className={styles.cartRailTotalRow}>
                                        <span className={styles.cartRailTotalLabel}>Est. Subtotal</span>
                                        <span className={styles.cartRailTotalVal}>
                                            {formatDisplayPrice(`$${railSubtotal.toFixed(2)}`)}
                                        </span>
                                    </div>
                                </div>

                                <div className={styles.cartRailActions}>
                                    <button
                                        type="button"
                                        className={styles.cartRailCheckoutBtn}
                                        disabled={checkoutCheering}
                                        onClick={handleRailCheckout}
                                    >
                                        Proceed to Checkout →
                                    </button>
                                </div>
                                <p className={styles.cartRailGuarantee}>
                                    Tax, deposit credit &amp; exact weights calculated at checkout. Food
                                    allergy? Call (847) 441-MEAT before ordering.
                                </p>
                            </div>
                        </aside>
                    </BurnPanel>
                );
            })(), document.body)}

            {/* ── Interactive Test Run Checkout Modal (shown only on /buy-test) ── */}
            {mounted && testRunMode && testRunOpen && createPortal(
                <TestRunCheckoutModal
                    store={activeStore}
                    items={cart}
                    onClose={() => setTestRunOpen(false)}
                />,
                document.body
            )}

            {/* ── Checkout Modal ── */}
            {
                mounted && checkoutOpen && createPortal((
                    <div
                        className={`${styles.overlay} ${checkoutClosing ? styles.overlayClosing : ''}`}
                        data-pt-portal
                        data-lenis-prevent={checkoutClosing ? undefined : true}
                        onClick={requestCloseCheckout}
                    >
                        <BurnModalShell
                            className={`${styles.modal} ${styles.checkoutAuthModal}`}
                            maxWidth={480}
                            closing={checkoutClosing}
                            onCloseComplete={handleCheckoutBurnOutComplete}
                            onClick={e => e.stopPropagation()}
                        >
                            <div className={styles.choiceView}>
                                <div className={styles.choiceSocialHeader} style={{ textAlign: 'center', marginBottom: '4px' }}>
                                    <h3 className={styles.choiceAuthHeading}>
                                        {authMode === 'forgot' ? 'Reset Password' : authMode === 'register' ? 'Create An Account' : 'Welcome Back'}
                                    </h3>
                                    <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '2px 0 6px' }}>
                                        {authMode === 'forgot'
                                            ? 'We will send you a reset link'
                                            : authMode === 'register'
                                                ? (authIntent === 'restock' ? 'Create an account to request restock alerts' : 'Join for faster checkout & rewards')
                                                : (authIntent === 'restock' ? 'Sign in to request restock alerts for this item' : 'Sign in to continue to checkout')}
                                    </p>
                                </div>

                                <div className={`${styles.choiceLayout} ${styles.choiceFocused}`}>
                                    {(authMode === 'register') && (
                                        <div className={styles.choiceColGuest}>
                                            {authMode === 'register' ? (
                                                <div className={styles.guestContent}>
                                                    <form className={styles.loginFields} onSubmit={handleRegister}>
                                                        <div className={styles.authRow}>
                                                            <div className={styles.authField}><label htmlFor="reg-name">Full Name</label><input required type="text" id="reg-name" name="name" autoComplete="name" className={styles.authInput} placeholder="John Doe" value={registerData.name} onChange={e => setRegisterData(d => ({ ...d, name: e.target.value }))} /></div>
                                                            <div className={styles.authField}><label htmlFor="reg-phone">Phone</label><input required type="tel" id="reg-phone" name="tel" autoComplete="tel" className={styles.authInput} placeholder="555-555-5555" value={registerData.phone} onChange={e => setRegisterData(d => ({ ...d, phone: formatPhoneNumber(e.target.value) }))} /></div>
                                                        </div>
                                                        <div className={styles.authRow}>
                                                            <div className={styles.authField}><label htmlFor="reg-email">Email</label><input required type="email" id="reg-email" name="email" autoComplete="email" className={styles.authInput} placeholder="your@email.com" value={registerData.email} onChange={e => setRegisterData(d => ({ ...d, email: e.target.value }))} /></div>
                                                            <div className={styles.authField}><label htmlFor="reg-password">Password</label><input required type="password" id="reg-password" name="new-password" autoComplete="new-password" className={styles.authInput} placeholder="••••••••" value={registerData.password} onChange={e => setRegisterData(d => ({ ...d, password: e.target.value }))} /></div>
                                                        </div>

                                                        {authError && authMode === 'register' && <p className={styles.authErrorLine}>⚠️ {authError}</p>}
                                                        <button type="submit" className={styles.loginBtn} style={{ marginTop: '4px', padding: '12px' }} disabled={authLoading}>{authLoading ? 'Creating...' : 'Create Account'}</button>
                                                    </form>

                                                    <div className={styles.dividerOr}><span>or sign up with</span></div>

                                                    <div className={styles.socialGrid}>
                                                        <button type="button" className={styles.socialBtnFlat} onClick={() => signIn('google', { callbackUrl: '/online-orders' })}>
                                                            <svg width="18" height="18" viewBox="0 0 24 24"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" /><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" /><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" /><path d="M12 5.38c1.62 0 3.06 0.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c0.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" /></svg>
                                                            Google
                                                        </button>
                                                        {process.env.NEXT_PUBLIC_APPLE_SIGNIN === 'true' && (
                                                        <button type="button" className={styles.socialBtnFlat} onClick={() => signIn('apple', { callbackUrl: '/online-orders' })}>
                                                            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M16.92 14c-.03-2.93 2.4-4.34 2.5-4.4-1.36-2-3.48-2.26-4.22-2.3-1.8-.18-3.52 1.05-4.44 1.05-.9 0-2.32-1-3.8-1-1.92 0-3.68 1.1-4.66 2.82C.3 13.62 1.55 19.38 3.5 22.18c1 1.44 2.18 3.03 3.75 3 1.5-.04 2.1-.96 3.9-.96 1.8 0 2.34.96 3.9.92 1.6-.04 2.6-1.46 3.56-2.88 1.12-1.62 1.58-3.2 1.6-3.28-.02-.02-2.3-1.02-2.3-3.98zm-3.3-8.8c.84-1 1.4-2.4 1.25-3.8-1.2.05-2.65.8-3.5 1.8-.75.86-1.4 2.3-1.2 3.66 1.34.1 2.6-.66 3.45-1.66z" /></svg>
                                                            Apple
                                                        </button>
                                                        )}
                                                    </div>

                                                    <div className={styles.switchAuth} style={{ textAlign: 'center' }}>
                                                        Already have an account? <button type="button" onClick={() => setAuthMode('login')} style={{ background: 'none', border: 'none', padding: 0, color: 'inherit', textDecoration: 'underline', cursor: 'pointer', font: 'inherit' }}>Log In</button>
                                                    </div>
                                                    {!user && (
                                                        <button
                                                            type="button"
                                                            className={styles.secondaryBtn}
                                                            onClick={() => { setCheckoutOpen(false); setAuthMode(null); navigateTo('/checkout'); }}
                                                        >
                                                            Checkout as Guest instead
                                                        </button>
                                                    )}
                                                </div>
                                            ) : (
                                                <div className={styles.guestContent}>
                                                    <h3>Guest Checkout</h3>
                                                    <p>Proceed without an account</p>
                                                    <button type="button" className={styles.guestBtn} onClick={() => { setCheckoutOpen(false); navigateTo('/checkout'); }}>Continue As Guest</button>
                                                    <div className={styles.dividerOr}><span>or</span></div>
                                                    <button type="button" className={styles.createBtn} onClick={() => { setAuthMode('register'); setAuthError(''); }}>Create An Account</button>
                                                </div>
                                            )}
                                        </div>
                                    )}



                                    {(authMode === 'forgot') && (
                                        <div className={styles.choiceColLogin}>
                                            {forgotSuccess ? (
                                                <div style={{ textAlign: 'center', padding: '20px 0' }}>
                                                    <h4 style={{ color: 'var(--red)', marginBottom: '8px' }}>Check Your Email</h4>
                                                    <p style={{ color: 'var(--text-muted)' }}>If an account exists for that email, we&apos;ve sent a password reset link.</p>
                                                    <button
                                                        type="button"
                                                        className={styles.loginBtn}
                                                        onClick={() => setAuthMode('login')}
                                                        style={{ marginTop: '24px' }}>
                                                        Back to Login
                                                    </button>
                                                </div>
                                            ) : (
                                                <form className={styles.loginFields} onSubmit={handleForgotSubmit}>
                                                    <div className={styles.authField}>
                                                        <label htmlFor="forgot-email">Email Address</label>
                                                        <input type="email" id="forgot-email" className={styles.authInput} placeholder="your@email.com" value={forgotEmail} onChange={e => setForgotEmail(e.target.value)} required />
                                                    </div>
                                                    {authError && authMode === 'forgot' && <p className={styles.authErrorLine}>⚠️ {authError}</p>}
                                                    <button type="submit" className={styles.loginBtn} disabled={authLoading}>{authLoading ? 'Sending...' : 'Send Reset Link'}</button>
                                                    <div className={styles.forgotPass} style={{ marginTop: '12px', textAlign: 'center' }}>
                                                        <button type="button" onClick={() => { setAuthMode('login'); setAuthError(''); }} style={{ background: 'none', border: 'none', padding: 0, color: 'inherit', textDecoration: 'underline', cursor: 'pointer', font: 'inherit' }}>Nevermind, I remember it</button>
                                                    </div>
                                                </form>
                                            )}
                                        </div>
                                    )}

                                    {(authMode === 'login') && (
                                        <div className={styles.choiceColLogin}>
                                            <form className={styles.loginFields} onSubmit={handleLogin}>
                                                <div className={styles.authField}><label htmlFor="login-email">Email Address</label><input type="email" id="login-email" name="email" autoComplete="email" className={styles.authInput} placeholder="your@email.com" value={loginData.email} onChange={e => setLoginData(d => ({ ...d, email: e.target.value }))} /></div>
                                                <div className={styles.authField}><label htmlFor="login-password">Password</label><input type="password" id="login-password" name="password" autoComplete="current-password" className={styles.authInput} placeholder="••••••••" value={loginData.password} onChange={e => setLoginData(d => ({ ...d, password: e.target.value }))} /></div>
                                                <div className={styles.forgotPass}><button type="button" onClick={() => { setAuthMode('forgot'); setAuthError(''); }} style={{ background: 'none', border: 'none', padding: 0, color: 'inherit', textDecoration: 'underline', cursor: 'pointer', font: 'inherit' }}>Forgot password?</button></div>
                                                {authError && authMode === 'login' && <p className={styles.authErrorLine}>⚠️ {authError}</p>}
                                                <button type="submit" className={styles.loginBtn} disabled={authLoading}>{authLoading ? 'Logging in...' : 'Log In'}</button>
                                            </form>

                                            <div className={styles.dividerOr}><span>or sign in with</span></div>

                                            <div className={styles.socialGrid}>
                                                <button type="button" className={styles.socialBtnFlat} onClick={() => signIn('google', { callbackUrl: '/online-orders' })}>
                                                    <svg width="18" height="18" viewBox="0 0 24 24"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" /><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" /><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" /><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" /></svg>
                                                    Google
                                                </button>
                                                {process.env.NEXT_PUBLIC_APPLE_SIGNIN === 'true' && (
                                                <button type="button" className={styles.socialBtnFlat} onClick={() => signIn('apple', { callbackUrl: '/online-orders' })}>
                                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M16.92 14c-.03-2.93 2.4-4.34 2.5-4.4-1.36-2-3.48-2.26-4.22-2.3-1.8-.18-3.52 1.05-4.44 1.05-.9 0-2.32-1-3.8-1-1.92 0-3.68 1.1-4.66 2.82C.3 13.62 1.55 19.38 3.5 22.18c1 1.44 2.18 3.03 3.75 3 1.5-.04 2.1-.96 3.9-.96 1.8 0 2.34.96 3.9.92 1.6-.04 2.6-1.46 3.56-2.88 1.12-1.62 1.58-3.2 1.6-3.28-.02-.02-2.3-1.02-2.3-3.98zm-3.3-8.8c.84-1 1.4-2.4 1.25-3.8-1.2.05-2.65.8-3.5 1.8-.75.86-1.4 2.3-1.2 3.66 1.34.1 2.6-.66 3.45-1.66z" /></svg>
                                                    Apple
                                                </button>
                                                )}
                                            </div>

                                            <div className={styles.switchAuth} style={{ textAlign: 'center' }}>
                                                Don&apos;t have an account? <button type="button" onClick={() => { setAuthMode('register'); setAuthError(''); }} style={{ background: 'none', border: 'none', padding: 0, color: 'inherit', textDecoration: 'underline', cursor: 'pointer', font: 'inherit' }}>Sign Up</button>
                                            </div>
                                            {!user && authIntent !== 'restock' && authIntent !== 'browse' && (
                                                <button
                                                    type="button"
                                                    className={styles.secondaryBtn}
                                                    onClick={() => { setCheckoutOpen(false); setAuthMode(null); navigateTo('/checkout'); }}
                                                >
                                                    Checkout as Guest instead
                                                </button>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </BurnModalShell>
                    </div>
                ), document.body)
            }
            <HelpOrdering />
            {/* Restock success toast */}
            {
                mounted && createPortal(
                    <>
                        <div className={`${styles.restockToast} ${restockToast ? styles.restockToastShow : ''}`}>
                            Restock request sent ✓
                        </div>
                        {maxStockToast && (
                            <div className={styles.maxStockToast} role="alert">
                                <span className={styles.maxStockToastIcon}>🥩</span>
                                <span>{maxStockToast}</span>
                            </div>
                        )}
                    </>,
                    document.body
                )
            }
        </div >
    );
}

'use client';

import React, { useCallback, useEffect, useState, useMemo, useRef, useSyncExternalStore } from 'react';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import styles from './admin.module.css';
import './admin-touch.css';
import Pagination from '@/components/shared/Pagination';
import { usePageTransition } from '@/components/PageTransition';
import SubscribersPanel from '@/components/admin/SubscribersPanel';
import WeighAtPickupPanel from './WeighAtPickupPanel';
import CounterPickupTab from './CounterPickupTab';
import InStorePosDrawer from '@/components/admin/InStorePosDrawer';
import StaffPinLockScreen from '@/components/admin/StaffPinLockScreen';
import SystemHealthBadge from '@/components/admin/SystemHealthBadge';
import PickupWindowLoad from '@/components/admin/PickupWindowLoad';
import {
    clearStaffPinSession,
    getClientStaffPinSnapshot,
    getServerStaffPinSnapshot,
    isStaffPinIdleExpired,
    saveStaffPinSession,
    subscribeStaffPinSession,
    touchStaffPinActivity,
} from '@/lib/staffPinSession';
import { getDepositSummary } from '@/app/online-orders/storefrontData';

const loadPrintStudio = () => import('@/components/admin/print-studio/PrintStudioClient');
const loadProductIdentity = () => import('@/app/product-identity/ProductIdentityClient');
const loadGoogleSeo = () => import('@/components/admin/GoogleSeoEditorPanel');
const loadTransactionalEmails = () => import('@/components/admin/TransactionalEmailsSection');
const loadSmsTemplates = () => import('@/components/admin/SmsTemplatesSection');
const loadStaffAudit = () => import('@/components/admin/StaffAuditPanel');
const loadSafetyAlerts = () => import('@/components/admin/SafetyAlertsPanel');
const loadCloseOut = () => import('@/components/admin/CloseOutPanel');

const PrintStudioInline = dynamic(loadPrintStudio, {
    ssr: false,
    loading: () => <div className={styles.tabPanelInner}>Loading 1:1 Print &amp; Sizes Studio…</div>,
});

const ProductIdentityInline = dynamic(loadProductIdentity, {
    ssr: false,
    loading: () => <div className={styles.tabPanelInner}>Loading Product Identity Hub…</div>,
});

const GoogleSeoEditorInline = dynamic(loadGoogleSeo, {
    ssr: false,
    loading: () => <div className={styles.tabPanelInner}>Loading Google SEO Editor &amp; Preview…</div>,
});

const TransactionalEmailsInline = dynamic(loadTransactionalEmails, {
    ssr: false,
    loading: () => <div className={styles.tabPanelInner}>Loading Automated Transactional Emails…</div>,
});

const SmsTemplatesInline = dynamic(loadSmsTemplates, {
    ssr: false,
    loading: () => <div className={styles.tabPanelInner}>Loading Order Text Messages…</div>,
});

const StaffAuditInline = dynamic(loadStaffAudit, {
    ssr: false,
    loading: () => <div className={styles.tabPanelInner}>Loading Staff PINs &amp; Audit Log…</div>,
});

const SafetyAlertsInline = dynamic(loadSafetyAlerts, {
    ssr: false,
    loading: () => <div className={styles.tabPanelInner}>Loading Safety, Prevention &amp; Live Alerts…</div>,
});

const CloseOutInline = dynamic(loadCloseOut, {
    ssr: false,
    loading: () => <div className={styles.tabPanelInner}>Loading End-of-Day Close-Out &amp; Reports…</div>,
});

interface OrderItem {
    name: string;
    qty?: number;
    quantity?: number;
    price?: number | string;
    note?: string;
}

interface Order {
    _id: string;
    orderNumber: string;
    customer: { name: string; email: string; phone?: string };
    total: number;
    status: string;
    createdAt: string;
    pickedUpAt?: string;
    items: OrderItem[];
    pickupTime?: string;
    minutesBehind?: number;
    behindReason?: string;
    stripeSessionId?: string;
    consent?: { depositAmount?: number; maxTotalCapped?: number; paymentMethod?: string };
    balancePayment?: {
        status?: string;
        failureMessage?: string;
        amountCents?: number;
        finalTotalCents?: number;
        splitCashCents?: number;
        splitMethod?: string;
    };
    weighedData?: {
        weights?: Record<string, string>;
        weightsJson?: string;
        finalTotal?: number;
        subtotal?: number;
        groceryTax?: number;
        generalTax?: number;
        weighedAt?: string;
    };
    refunds?: {
        refundId?: string;
        amountCents?: number;
        action?: string;
        reason?: string;
        createdAt?: string;
    }[];
    metadata?: {
        store_id?: string;
        customer_name?: string;
        customer_email?: string;
        customer_phone?: string;
        order_note?: string;
    };
    noShow?: {
        markedAt?: string;
        disposition?: 'restocked' | 'spoilage';
        feeAction?: 'credit_retained' | 'waived';
        reminderSentAt?: string;
        note?: string;
    };
    /** First-touch campaign the customer arrived through. See docs/attribution-links.md. */
    attribution?: {
        source?: string;
        medium?: string;
        campaign?: string;
        content?: string;
        firstSeen?: string;
        landingPath?: string;
    };
}

interface User {
    _id: string;
    name: string;
    email: string;
    phone: string;
    isAdmin: boolean;
    createdAt: string;
    address?: string;
    hasPassword?: boolean;
    newsletter?: boolean;
    marketingEmailOptOut?: boolean;
    favoriteCut?: string;
    orderCount?: number;
}

interface ProductItem {
    _id: string;
    name: string;
    category?: { name?: string };
}

interface RestockRequestItem {
    _id: string;
    createdAt: string;
    item: string;
    qty: number;
    store: string;
    customerName: string;
    customerEmail?: string;
    contactType: string;
    contactValue?: string;
    status?: string;
    notifiedAt?: string;
}

export interface AdminInitialData {
    orders: Order[];
    products: ProductItem[];
    restocks: RestockRequestItem[];
    users: User[];
    activeOperator?: { name: string; role: string };
}

export interface CustomerSpendBadge {
    tierKey: 'vip' | 'gold' | 'regular' | 'first';
    stars: string;
    hasGoldStar: boolean;
    label: string;
    shortLabel: string;
    lifetimeDollars: number;
    orderCount: number;
}

function getCustomerSpendBadge(lifetimeDollars: number, orderCount: number): CustomerSpendBadge {
    if (lifetimeDollars >= 1000 || orderCount >= 10) {
        return {
            tierKey: 'vip',
            stars: '★★★',
            hasGoldStar: true,
            label: '★ Gold Star VIP · Master Patron',
            shortLabel: '★ VIP Master',
            lifetimeDollars,
            orderCount,
        };
    }
    if (lifetimeDollars >= 400 || orderCount >= 4) {
        return {
            tierKey: 'gold',
            stars: '★★',
            hasGoldStar: true,
            label: '★ Gold Star · Prime Regular',
            shortLabel: '★ Gold Star Customer',
            lifetimeDollars,
            orderCount,
        };
    }
    if (lifetimeDollars >= 150 || orderCount >= 2) {
        return {
            tierKey: 'regular',
            stars: '★',
            hasGoldStar: true,
            label: '★ Valued Repeat Customer',
            shortLabel: '★ Good Customer',
            lifetimeDollars,
            orderCount,
        };
    }
    return {
        tierKey: 'first',
        stars: '✦',
        hasGoldStar: false,
        label: 'New / First-Time Customer',
        shortLabel: 'New Customer',
        lifetimeDollars,
        orderCount,
    };
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatAdminDate(isoStr: string): string {
    if (!isoStr) return '—';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '—';
    return `${MONTHS_SHORT[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

function formatAdminTime(isoStr: string): string {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '';
    const hours24 = d.getUTCHours();
    const mins = String(d.getUTCMinutes()).padStart(2, '0');
    const period = hours24 >= 12 ? 'PM' : 'AM';
    const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
    return `${hours12}:${mins} ${period}`;
}

function formatCurrency(amountDollars: number): string {
    return `$${amountDollars.toFixed(2)}`;
}

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const INITIAL_ADMIN_NOW_MS = Date.now();
export const ARCHIVED_INVENTORY_ORDERS_STORAGE_KEY = 'hofherr_archived_inventory_orders_v1';
const OFFLINE_QUEUE_CACHE_KEY = 'hofherr_offline_queue_v1';

function subscribeBrowserOnline(cb: () => void) {
    window.addEventListener('online', cb);
    window.addEventListener('offline', cb);
    return () => {
        window.removeEventListener('online', cb);
        window.removeEventListener('offline', cb);
    };
}
function getClientOnlineSnapshot() {
    return typeof navigator === 'undefined' ? true : navigator.onLine;
}
function getServerOnlineSnapshot() {
    return true;
}

export interface ArchivedInventoryOrderRecord {
    _id: string;
    orderNumber: string;
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    storeName: string;
    items: Array<{ name: string; qty: number; price: string | null }>;
    totalDollars: number;
    pickedUpAt: string;
    archivedAt: string;
}

function getOrderPickedUpTimestamp(order: Order): number {
    const raw = order.pickedUpAt || order.createdAt;
    const ts = new Date(raw).getTime();
    return Number.isNaN(ts) ? INITIAL_ADMIN_NOW_MS : ts;
}

function isOrderExpiredToInventoryHistory(order: Order): boolean {
    if (order.status !== 'completed') return false;
    return INITIAL_ADMIN_NOW_MS - getOrderPickedUpTimestamp(order) >= ONE_DAY_MS;
}

function getHoursUntilArchive(order: Order): number {
    const elapsed = INITIAL_ADMIN_NOW_MS - getOrderPickedUpTimestamp(order);
    const remainingMs = Math.max(0, ONE_DAY_MS - elapsed);
    return Math.max(1, Math.ceil(remainingMs / (60 * 60 * 1000)));
}

function getHoursSincePickedUp(order: Order): number {
    const elapsed = Math.max(0, INITIAL_ADMIN_NOW_MS - getOrderPickedUpTimestamp(order));
    return Math.max(0, Math.floor(elapsed / (60 * 60 * 1000)));
}

function toArchivedInventoryRecord(order: Order): ArchivedInventoryOrderRecord {
    const storeKey = order.metadata?.store_id === 'depot' ? 'depot' : 'butcher';
    return {
        _id: order._id,
        orderNumber: order.orderNumber || 'HM-0000',
        customerName: order.customer?.name || order.metadata?.customer_name || 'Guest',
        customerEmail: order.customer?.email || order.metadata?.customer_email || '',
        customerPhone: order.customer?.phone || order.metadata?.customer_phone || '',
        storeName: ADMIN_STORE_INFO[storeKey]?.name || 'The Butcher Shop',
        items: (order.items || []).map(item => ({
            name: item.name || 'Butcher Cut',
            qty: item.qty || item.quantity || 1,
            price:
                typeof item.price === 'number'
                    ? `$${item.price.toFixed(2)}`
                    : item.price || null,
        })),
        totalDollars: (order.total || 0) / 100,
        pickedUpAt: order.pickedUpAt || order.createdAt,
        archivedAt: new Date(getOrderPickedUpTimestamp(order) + ONE_DAY_MS).toISOString(),
    };
}

function isOrderInProgress(status: string): boolean {
    return (
        status === 'pending' ||
        status === 'paid' ||
        status === 'processing' ||
        status === 'ready_paid' ||
        status === 'ready_pending'
    );
}

function getStageIndex(status: string): number {
    if (status === 'pending' || status === 'paid') return 0;
    if (status === 'processing') return 1;
    if (status === 'ready_paid' || status === 'ready_pending') return 2;
    if (status === 'completed') return 3;
    return 0;
}

const ADMIN_TRACKER_STAGES = [
    {
        key: 'placed',
        stepNum: '01',
        short: 'Placed',
        title: 'Order Placed',
        stepName: 'Ticket Verified',
        stepDetail: 'Ticket printed at counter & queued for trimming.',
        targetStatus: 'paid',
    },
    {
        key: 'cutting',
        stepNum: '02',
        short: 'Cutting',
        title: 'On the Block',
        stepName: 'On the Block',
        stepDetail: 'Hand-cut, weighed on scale & wrapped in kraft paper.',
        targetStatus: 'processing',
    },
    {
        key: 'ready',
        stepNum: '03',
        short: 'Ready',
        title: 'Ready for Pickup',
        stepName: 'Ready for Pickup',
        stepDetail: 'Twine-tied parcel waiting in the cold case.',
        targetStatus: 'ready_paid',
    },
    {
        key: 'done',
        stepNum: '04',
        short: 'Picked Up',
        title: 'Picked Up',
        stepName: 'Picked Up',
        stepDetail: 'Picked up & logged in customer Butcher Guide.',
        targetStatus: 'completed',
    },
] as const;

const ADMIN_STORE_INFO: Record<string, { name: string; address: string; mapsUrl: string }> = {
    butcher: {
        name: 'The Butcher Shop',
        address: '300 Happ Rd, Northfield, IL 60093',
        mapsUrl: 'https://www.google.com/maps/dir/?api=1&destination=300+Happ+Rd,+Northfield,+IL+60093',
    },
    depot: {
        name: 'The Depot',
        address: '754 Elm St, Winnetka, IL 60093',
        mapsUrl: 'https://www.google.com/maps/dir/?api=1&destination=754+Elm+St,+Winnetka,+IL+60093',
    },
};

interface PendingStageMove {
    targetStatus: string;
    targetLabel: string;
    expiresAt: number;
}

const STAGE_MOVE_DELAY_MS = 10_000;

function getStageMoveLabel(status: string): string {
    if (status === 'pending' || status === 'paid') return 'Step 1 · Order Placed';
    if (status === 'processing') return 'Step 2 · Cutting (On the Block)';
    if (status === 'ready_paid' || status === 'ready_pending') return 'Step 3 · Ready for Pickup';
    if (status === 'completed') return 'Step 4 · Picked Up';
    return status;
}

export default function AdminDashboard({
    username,
    initialData,
}: {
    username?: string;
    initialData?: AdminInitialData;
} = {}) {
    const hasInitialData = Boolean(initialData);
    const [loading, setLoading] = useState(!hasInitialData);
    const [rawOrders, setRawOrders] = useState<Order[]>(() => {
        if (initialData?.orders && initialData.orders.length > 0) return initialData.orders;
        if (typeof window !== 'undefined') {
            try {
                const cached = localStorage.getItem(OFFLINE_QUEUE_CACHE_KEY);
                if (cached) {
                    const parsed = JSON.parse(cached) as { orders?: Order[] };
                    if (Array.isArray(parsed.orders)) return parsed.orders;
                }
            } catch {
                // ignore corrupt cache
            }
        }
        return initialData?.orders ?? [];
    });
    const isBrowserOnline = useSyncExternalStore(
        subscribeBrowserOnline,
        getClientOnlineSnapshot,
        getServerOnlineSnapshot
    );
    useEffect(() => {
        if (rawOrders.length === 0) return;
        try {
            localStorage.setItem(
                OFFLINE_QUEUE_CACHE_KEY,
                JSON.stringify({ savedAt: new Date().toISOString(), orders: rawOrders.slice(0, 60) })
            );
        } catch {
            // ignore storage quota errors
        }
    }, [rawOrders]);
    const refreshOrders = useCallback(async () => {
        try {
            const res = await fetch('/api/admin/data');
            if (!res.ok) return;
            const data = await res.json();
            if (Array.isArray(data.orders)) setRawOrders(data.orders);
        } catch {
            /* the next page load will refresh the list */
        }
    }, []);
    const [users, setUsers] = useState<User[]>(() => initialData?.users ?? []);
    // People who joined the email list on the website without creating an account
    const [listSignups, setListSignups] = useState<{ _id: string; name?: string; email: string; createdAt?: string }[]>([]);
    useEffect(() => {
        const controller = new AbortController();
        let cancelled = false;
        async function loadSubscribers() {
            try {
                const res = await fetch('/api/admin/newsletter/subscribers', { signal: controller.signal });
                const data = res.ok ? await res.json() : { subscribers: [] };
                if (!cancelled) {
                    setListSignups(Array.isArray(data.subscribers) ? data.subscribers : []);
                }
            } catch {
                // Ignore abort or transient fetch failures
            }
        }
        void loadSubscribers();
        return () => {
            cancelled = true;
            controller.abort();
        };
    }, []);
    const [products, setProducts] = useState<ProductItem[]>(() => initialData?.products ?? []);
    const [restocks, setRestocks] = useState<RestockRequestItem[]>(() => initialData?.restocks ?? []);
    const [noShowOrder, setNoShowOrder] = useState<Order | null>(null);
    const [noShowDisposition, setNoShowDisposition] = useState<'restocked' | 'spoilage'>('spoilage');
    const [noShowFeeAction, setNoShowFeeAction] = useState<'credit_retained' | 'waived'>('credit_retained');
    const [noShowNote, setNoShowNote] = useState('');
    const [noShowBusy, setNoShowBusy] = useState<'remind' | 'confirm' | null>(null);
    const [noShowFeedback, setNoShowFeedback] = useState<string | null>(null);
    const [pendingMoves, setPendingMoves] = useState<Record<string, PendingStageMove>>({});
    const [moveClockMs, setMoveClockMs] = useState<number>(0);
    const moveTimersRef = useRef<Map<string, number>>(new Map());
    const searchParams = useSearchParams();
    const [activeTab, setActiveTab] = useState<'pickup' | 'orders' | 'users' | 'restocks' | 'subscribers' | 'emails' | 'sms' | 'print' | 'identity' | 'google' | 'staff' | 'safety' | 'closeout' | 'walkin'>('pickup');
    // Persists across /admin <-> /admin/inventory navigation; auto-locks after 10 min idle
    const activeOperator = useSyncExternalStore(
        subscribeStaffPinSession,
        getClientStaffPinSnapshot,
        getServerStaffPinSnapshot
    );

    const handleUnlockedOperator = (actor: { name: string; role: string }) => {
        saveStaffPinSession(actor);
        if (actor.role !== 'owner') {
            setActiveTab(prev =>
                prev === 'pickup' || prev === 'walkin' || prev === 'orders' || prev === 'users' || prev === 'restocks' || prev === 'closeout'
                    ? prev
                    : 'pickup'
            );
        }
    };

    const handleLockRegister = useCallback(async () => {
        clearStaffPinSession();
        await fetch('/api/admin/staff-audit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'lock_register' }),
        }).catch(() => undefined);
    }, []);

    // Sliding 10-minute idle auto-lock watcher
    useEffect(() => {
        if (!activeOperator) return;
        touchStaffPinActivity();
        const onActivity = () => touchStaffPinActivity();
        window.addEventListener('pointerdown', onActivity, { passive: true });
        window.addEventListener('keydown', onActivity, { passive: true });
        window.addEventListener('touchstart', onActivity, { passive: true });

        const intervalId = window.setInterval(() => {
            if (isStaffPinIdleExpired()) {
                void handleLockRegister();
            }
        }, 30_000);

        return () => {
            window.removeEventListener('pointerdown', onActivity);
            window.removeEventListener('keydown', onActivity);
            window.removeEventListener('touchstart', onActivity);
            window.clearInterval(intervalId);
        };
    }, [activeOperator, handleLockRegister]);

    useEffect(() => {
        const tabParam = searchParams.get('tab');
        if (
            tabParam === 'orders' ||
            tabParam === 'pickup' ||
            tabParam === 'users' ||
            tabParam === 'restocks' ||
            tabParam === 'subscribers' ||
            tabParam === 'emails' ||
            tabParam === 'sms' ||
            tabParam === 'print' ||
            tabParam === 'identity' ||
            tabParam === 'google' ||
            tabParam === 'staff' ||
            tabParam === 'safety' ||
            tabParam === 'closeout' ||
            tabParam === 'walkin'
        ) {
            setActiveTab(tabParam);
        }
    }, [searchParams]);
    const [orderFilter, setOrderFilter] = useState<string>('all');
    const [inProgressStageFilter, setInProgressStageFilter] = useState<'all' | 'behind' | 'placed' | 'cutting' | 'ready' | 'done' | 'no_show'>('all');
    const [progressSortBy, setProgressSortBy] = useState<'stage_asc' | 'stage_desc' | 'urgent_first' | 'total_desc' | 'newest'>('stage_asc');
    const [storeFilter, setStoreFilter] = useState<'butcher' | 'depot'>('butcher');
    const { data: session, status: sessionStatus } = useSession();
    const [sessionExpired, setSessionExpired] = useState(false);
    const isAdminSessionExpired =
        sessionExpired ||
        sessionStatus === 'unauthenticated' ||
        (sessionStatus === 'authenticated' && !session?.user?.isAdmin);
    const isRestrictedAdmin =
        session?.user?.email === 'butcher@hofherrmeats.com' ||
        session?.user?.email === 'depot@hofherrmeats.com';

    useEffect(() => {
        let cancelled = false;
        const warmTabs = () => {
            if (cancelled) return;
            void loadProductIdentity();
            void loadPrintStudio();
            void loadGoogleSeo();
        };
        const timerId = window.setTimeout(warmTabs, 1200);
        return () => {
            cancelled = true;
            window.clearTimeout(timerId);
        };
    }, []);

    useEffect(() => {
        if (session?.user?.email === 'butcher@hofherrmeats.com') setStoreFilter('butcher');
        else if (session?.user?.email === 'depot@hofherrmeats.com') setStoreFilter('depot');
    }, [session]);

    const orders = useMemo(() => {
        return rawOrders.filter(o => (o.metadata?.store_id || 'butcher') === storeFilter);
    }, [rawOrders, storeFilter]);

    const { butcherOpenCount, depotOpenCount } = useMemo(() => {
        let butcher = 0;
        let depot = 0;
        for (const o of rawOrders) {
            if (o.status === 'completed' || o.status === 'no_show' || o.status === 'cancelled') continue;
            if (o.metadata?.store_id === 'depot') depot += 1;
            else butcher += 1;
        }
        return { butcherOpenCount: butcher, depotOpenCount: depot };
    }, [rawOrders]);

    const [sortField, setSortField] = useState<'orderNumber' | 'customer' | 'createdAt' | 'items' | 'total' | 'status'>('status');
    const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
    const [customerSearchQuery, setCustomerSearchQuery] = useState('');
    const [customerSearchPage, setCustomerSearchPage] = useState(1);
    const [orderPage, setOrderPage] = useState(1);
    const [orderSearchQuery, setOrderSearchQuery] = useState('');
    const { navigateTo } = usePageTransition();
    const skipInitialCustomersFetchRef = useRef(hasInitialData);

    useEffect(() => {
        if (hasInitialData) return;
        let cancelled = false;
        const checkAuth = async () => {
            try {
                const res = await fetch('/api/admin/data');
                if (cancelled) return;
                if (res.status === 401 || res.status === 403) {
                    clearStaffPinSession();
                    setSessionExpired(true);
                    return;
                }
                if (!res.ok) {
                    return;
                }
                const data = await res.json();
                if (cancelled) return;
                const apiOrders: Order[] = Array.isArray(data.orders) ? data.orders : [];
                setRawOrders(apiOrders);
                setProducts(data.products || []);
                setRestocks(data.restocks || []);
            } catch (err) {
                console.error('Admin init error:', err);
                if (!cancelled) window.location.replace('/admin/login');
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        checkAuth();
        return () => {
            cancelled = true;
        };
    }, [hasInitialData]);

    useEffect(() => {
        if (skipInitialCustomersFetchRef.current && customerSearchPage === 1 && customerSearchQuery === '') {
            skipInitialCustomersFetchRef.current = false;
            return;
        }
        skipInitialCustomersFetchRef.current = false;
        let cancelled = false;
        const fetchCustomers = async () => {
            try {
                const res = await fetch(
                    `/api/admin/customers?page=${customerSearchPage}&limit=50&query=${encodeURIComponent(customerSearchQuery)}`
                );
                if (res.ok && !cancelled) {
                    const data = await res.json();
                    if (cancelled) return;
                    setUsers(data.users || []);
                }
            } catch (err) {
                console.error('Customer fetch error:', err);
            }
        };
        fetchCustomers();
        return () => {
            cancelled = true;
        };
    }, [customerSearchPage, customerSearchQuery]);

    const handleStatusChange = async (orderId: string, newStatus: string, clearBehind = false) => {
        setRawOrders(prev =>
            prev.map(o => {
                if (o._id !== orderId) return o;
                const shouldClearBehind =
                    clearBehind ||
                    newStatus === 'ready_paid' ||
                    newStatus === 'ready_pending' ||
                    newStatus === 'completed' ||
                    newStatus === 'cancelled';
                return {
                    ...o,
                    status: newStatus,
                    pickedUpAt:
                        newStatus === 'completed'
                            ? new Date(INITIAL_ADMIN_NOW_MS - 60 * 60 * 1000).toISOString()
                            : undefined,
                    minutesBehind: shouldClearBehind ? undefined : o.minutesBehind,
                };
            })
        );

        if (orderId.startsWith('demo-')) {
            return;
        }

        try {
            const res = await fetch('/api/admin/order-status', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderId, status: newStatus }),
            });
            if (!res.ok) {
                console.error('Failed to persist order status to Sanity');
            }
        } catch (err) {
            console.error('Update status error:', err);
        }
    };

    const pendingMoveCount = Object.keys(pendingMoves).length;

    useEffect(() => {
        if (pendingMoveCount === 0) return;
        const intervalId = window.setInterval(() => {
            setMoveClockMs(Date.now());
        }, 250);
        return () => window.clearInterval(intervalId);
    }, [pendingMoveCount]);

    useEffect(() => {
        const timers = moveTimersRef.current;
        return () => {
            timers.forEach((timerId) => window.clearTimeout(timerId));
            timers.clear();
        };
    }, []);

    const cancelPendingMove = (orderId: string) => {
        const existingTimer = moveTimersRef.current.get(orderId);
        if (existingTimer !== undefined) {
            window.clearTimeout(existingTimer);
            moveTimersRef.current.delete(orderId);
        }
        setPendingMoves(prev => {
            if (!prev[orderId]) return prev;
            const next = { ...prev };
            delete next[orderId];
            return next;
        });
    };

    const updateOrderItems = async (
        orderId: string,
        nextItems: OrderItem[],
        summaryNote: string
    ) => {
        const previousItems = rawOrders.find(o => o._id === orderId)?.items;
        // Optimistic update: reflect the new item on screen in 0ms while Sanity saves in the background
        setRawOrders(prev =>
            prev.map(o => (o._id === orderId ? { ...o, items: nextItems } : o))
        );
        try {
            const res = await fetch('/api/admin/order-items', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderId, items: nextItems, summaryNote }),
            });
            if (!res.ok && previousItems) {
                setRawOrders(prev =>
                    prev.map(o => (o._id === orderId ? { ...o, items: previousItems } : o))
                );
            }
        } catch {
            if (previousItems) {
                setRawOrders(prev =>
                    prev.map(o => (o._id === orderId ? { ...o, items: previousItems } : o))
                );
            }
        }
    };

    const parseWeighedWeights = (wd?: Order['weighedData']): Record<string, string> => {
        if (!wd) return {};
        if (typeof wd.weightsJson === 'string' && wd.weightsJson.trim()) {
            try {
                const parsed = JSON.parse(wd.weightsJson);
                if (parsed && typeof parsed === 'object') return parsed as Record<string, string>;
            } catch {
                // fall through
            }
        }
        return wd.weights && typeof wd.weights === 'object' ? wd.weights : {};
    };

    const saveWeightAndMarkReady = async (
        orderId: string,
        weights: Record<string, string>,
        finalTotal: number
    ) => {
        cancelPendingMove(orderId);
        const weighedAt = new Date().toISOString();
        const res = await fetch('/api/admin/order-status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                orderId,
                status: 'ready_paid',
                weighedData: { weights, finalTotal, weighedAt },
            }),
        });
        if (!res.ok) {
            const errBody: { error?: string } = await res.json().catch(() => ({}));
            throw new Error(errBody.error || `Could not save weights (HTTP ${res.status}). Please try again.`);
        }
        setRawOrders(prev =>
            prev.map(o =>
                o._id === orderId
                    ? {
                          ...o,
                          status: 'ready_paid',
                          weighedData: { weights, weightsJson: JSON.stringify(weights), finalTotal, weighedAt },
                      }
                    : o
            )
        );
    };

    const completeOrderWithSettlement = (
        orderId: string,
        settled?: {
            weighedData?: Order['weighedData'];
            balancePayment?: Order['balancePayment'];
        }
    ) => {
        if (settled?.weighedData || settled?.balancePayment) {
            setRawOrders(prev =>
                prev.map(o =>
                    o._id === orderId
                        ? {
                              ...o,
                              status: 'completed',
                              ...(settled.weighedData ? { weighedData: settled.weighedData } : {}),
                              ...(settled.balancePayment
                                  ? { balancePayment: { ...(o.balancePayment || {}), ...settled.balancePayment } }
                                  : {}),
                          }
                        : o
                )
            );
            return;
        }
        scheduleStageMove(orderId, 'completed');
    };

    const appendOrderRefunds = (
        orderId: string,
        newRefunds: NonNullable<Order['refunds']>,
        voided?: boolean
    ) => {
        if (!newRefunds.length && !voided) return;
        setRawOrders(prev =>
            prev.map(o =>
                o._id === orderId
                    ? {
                          ...o,
                          ...(voided ? { status: 'cancelled' } : {}),
                          refunds: [...(o.refunds || []), ...newRefunds],
                      }
                    : o
            )
        );
    };

    const scheduleStageMove = (orderId: string, targetStatus: string) => {
        if (targetStatus === 'completed') {
            cancelPendingMove(orderId);
            void handleStatusChange(orderId, 'completed', true);
            return;
        }
        const existingTimer = moveTimersRef.current.get(orderId);
        if (existingTimer !== undefined) {
            window.clearTimeout(existingTimer);
        }
        const now = Date.now();
        setMoveClockMs(now);
        setPendingMoves(prev => ({
            ...prev,
            [orderId]: {
                targetStatus,
                targetLabel: getStageMoveLabel(targetStatus),
                expiresAt: now + STAGE_MOVE_DELAY_MS,
            },
        }));
        const timerId = window.setTimeout(() => {
            moveTimersRef.current.delete(orderId);
            setPendingMoves(prev => {
                if (!prev[orderId]) return prev;
                const next = { ...prev };
                delete next[orderId];
                return next;
            });
            void handleStatusChange(orderId, targetStatus, true);
        }, STAGE_MOVE_DELAY_MS);
        moveTimersRef.current.set(orderId, timerId);
    };

    const commitPendingMoveNow = (orderId: string) => {
        const pending = pendingMoves[orderId];
        if (!pending) return;
        cancelPendingMove(orderId);
        void handleStatusChange(orderId, pending.targetStatus, true);
    };

    const handleOpenNoShowModal = (order: Order) => {
        const orderDollars = (order.total || 0) / 100;
        const depositInfo = getDepositSummary(orderDollars);
        setNoShowOrder(order);
        setNoShowDisposition('spoilage');
        setNoShowFeeAction(depositInfo.deposit > 0 ? 'credit_retained' : 'waived');
        setNoShowNote(order.noShow?.note || '');
        setNoShowFeedback(null);
    };

    const handleSendNoShowReminder = async () => {
        if (!noShowOrder || noShowBusy) return;
        setNoShowBusy('remind');
        setNoShowFeedback(null);
        const storeId = noShowOrder.metadata?.store_id === 'depot' ? 'depot' : 'butcher';
        const storeName = ADMIN_STORE_INFO[storeId]?.name || 'The Butcher Shop';
        try {
            const res = await fetch('/api/admin/order-noshow', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'remind',
                    orderId: noShowOrder._id,
                    orderNumber: noShowOrder.orderNumber,
                    customerName: noShowOrder.customer?.name || noShowOrder.metadata?.customer_name || '',
                    customerEmail: noShowOrder.customer?.email || noShowOrder.metadata?.customer_email || '',
                    customerPhone: noShowOrder.customer?.phone || noShowOrder.metadata?.customer_phone || '',
                    storeName,
                }),
            });
            if (!res.ok) {
                setNoShowFeedback('Could not send pickup reminder. Please try again.');
                return;
            }
            const data = await res.json();
            const channels: string[] = [];
            if (data.notifications?.smsSent) channels.push('SMS');
            if (data.notifications?.emailSent) channels.push('Email');
            const channelText = channels.length > 0 ? ` via ${channels.join(' + ')}` : '';
            setNoShowFeedback(`✓ Closing pickup reminder sent${channelText}.`);
            const sentAt = data.reminderSentAt || new Date().toISOString();
            setRawOrders(prev =>
                prev.map(o =>
                    o._id === noShowOrder._id
                        ? { ...o, noShow: { ...(o.noShow || {}), reminderSentAt: sentAt } }
                        : o
                )
            );
            setNoShowOrder(prev =>
                prev ? { ...prev, noShow: { ...(prev.noShow || {}), reminderSentAt: sentAt } } : null
            );
        } catch {
            setNoShowFeedback('Network error sending pickup reminder.');
        } finally {
            setNoShowBusy(null);
        }
    };

    const handleConfirmNoShow = async () => {
        if (!noShowOrder || noShowBusy) return;
        setNoShowBusy('confirm');
        setNoShowFeedback(null);
        try {
            const res = await fetch('/api/admin/order-noshow', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'mark_no_show',
                    orderId: noShowOrder._id,
                    orderNumber: noShowOrder.orderNumber,
                    disposition: noShowDisposition,
                    feeAction: noShowFeeAction,
                    note: noShowNote,
                    items: noShowOrder.items || [],
                }),
            });
            if (!res.ok) {
                setNoShowFeedback('Could not save no-show record. Please try again.');
                return;
            }
            const data = await res.json();
            const markedAt = data.markedAt || new Date().toISOString();
            setRawOrders(prev =>
                prev.map(o =>
                    o._id === noShowOrder._id
                        ? {
                            ...o,
                            status: 'no_show',
                            minutesBehind: undefined,
                            noShow: {
                                ...(o.noShow || {}),
                                markedAt,
                                disposition: noShowDisposition,
                                feeAction: noShowFeeAction,
                                note: noShowNote.trim() || undefined,
                            },
                        }
                        : o
                )
            );
            setNoShowOrder(null);
        } catch {
            setNoShowFeedback('Network error saving no-show record.');
        } finally {
            setNoShowBusy(null);
        }
    };

    const handleExpireOrderToInventory = (orderId: string) => {
        const expiredTimestamp = new Date(INITIAL_ADMIN_NOW_MS - 26 * 60 * 60 * 1000).toISOString();
        const nextOrders = rawOrders.map(o => {
            if (o._id !== orderId) return o;
            return {
                ...o,
                status: 'completed',
                pickedUpAt: expiredTimestamp,
                minutesBehind: undefined,
            };
        });
        try {
            const expiredRecords = nextOrders
                .filter(o => isOrderExpiredToInventoryHistory(o))
                .map(toArchivedInventoryRecord);
            window.localStorage.setItem(
                ARCHIVED_INVENTORY_ORDERS_STORAGE_KEY,
                JSON.stringify(expiredRecords)
            );
        } catch {
            // ignore storage write failures
        }
        setRawOrders(nextOrders);
    };

    const handleFillRestock = async (reqItem: RestockRequestItem) => {
        try {
            const res = await fetch('/api/restock-request', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    id: reqItem._id,
                    item: reqItem.item,
                    customerName: reqItem.customerName,
                    customerEmail: reqItem.customerEmail,
                    qty: reqItem.qty,
                    store: reqItem.store,
                }),
            });
            if (res.ok) {
                const data = await res.json();
                setRestocks(prev =>
                    prev.map(r =>
                        r._id === reqItem._id
                            ? { ...r, status: 'notified', notifiedAt: data.notifiedAt || new Date().toISOString() }
                            : r
                    )
                );
            }
        } catch (error) {
            console.error(error);
        }
    };

    const handleDeleteRestock = async (id: string) => {
        if (!confirm('Remove this restock request from the list?')) return;
        try {
            const res = await fetch(`/api/restock-request?id=${id}`, { method: 'DELETE' });
            if (res.ok) {
                setRestocks(prev => prev.filter(r => r._id !== id));
            }
        } catch (error) {
            console.error(error);
        }
    };

    // ── Active In-Progress & Running Behind Queues ──
    const runningBehindOrders = useMemo(
        () =>
            orders
                .filter(o => isOrderInProgress(o.status) && (o.minutesBehind || 0) > 0)
                .sort((a, b) => (b.minutesBehind || 0) - (a.minutesBehind || 0)),
        [orders]
    );

    const recentPickedUpOrders = useMemo(
        () => orders.filter(o => o.status === 'completed' && !isOrderExpiredToInventoryHistory(o)),
        [orders]
    );

    const expiredToInventoryOrders = useMemo(
        () => orders.filter(o => isOrderExpiredToInventoryHistory(o)),
        [orders]
    );

    const activeBoardOrders = useMemo(
        () => orders.filter(o => !isOrderExpiredToInventoryHistory(o) && o.status !== 'no_show' && o.status !== 'cancelled'),
        [orders]
    );

    const placedCount = orders.filter(o => o.status === 'pending' || o.status === 'paid').length;
    const allInProgressCount = orders.filter(o => isOrderInProgress(o.status)).length;
    const onTheBlockCount = orders.filter(o => o.status === 'processing').length;
    const readyForPickupCount = orders.filter(
        o => o.status === 'ready_paid' || o.status === 'ready_pending'
    ).length;
    const pickedUpCount = recentPickedUpOrders.length;
    const noShowOrders = useMemo(
        () => orders.filter(o => o.status === 'no_show'),
        [orders]
    );

    const handleSelectProgressFilter = (
        stageKey: 'all' | 'behind' | 'placed' | 'cutting' | 'ready' | 'done' | 'no_show'
    ) => {
        setInProgressStageFilter(stageKey);
        if (stageKey === 'all') setOrderFilter('all');
        else if (stageKey === 'behind') setOrderFilter('behind');
        else if (stageKey === 'placed') setOrderFilter('placed');
        else if (stageKey === 'cutting') setOrderFilter('processing');
        else if (stageKey === 'ready') setOrderFilter('ready');
        else if (stageKey === 'done') setOrderFilter('completed');
        else if (stageKey === 'no_show') setOrderFilter('no_show');
        setOrderPage(1);
    };

    const activeInProgressOrders = useMemo(() => {
        let baseList: Order[] = activeBoardOrders;
        if (inProgressStageFilter === 'behind') {
            baseList = runningBehindOrders;
        } else if (inProgressStageFilter === 'placed') {
            baseList = activeBoardOrders.filter(o => o.status === 'pending' || o.status === 'paid');
        } else if (inProgressStageFilter === 'cutting') {
            baseList = activeBoardOrders.filter(o => o.status === 'processing');
        } else if (inProgressStageFilter === 'ready') {
            baseList = activeBoardOrders.filter(
                o => o.status === 'ready_paid' || o.status === 'ready_pending'
            );
        } else if (inProgressStageFilter === 'done') {
            baseList = recentPickedUpOrders;
        } else if (inProgressStageFilter === 'no_show') {
            baseList = noShowOrders;
        }

        return [...baseList].sort((a, b) => {
            if (progressSortBy === 'stage_asc') {
                const diff = getStageIndex(a.status) - getStageIndex(b.status);
                if (diff !== 0) return diff;
                return (b.minutesBehind || 0) - (a.minutesBehind || 0);
            }
            if (progressSortBy === 'stage_desc') {
                const diff = getStageIndex(b.status) - getStageIndex(a.status);
                if (diff !== 0) return diff;
                return (b.minutesBehind || 0) - (a.minutesBehind || 0);
            }
            if (progressSortBy === 'urgent_first') {
                const behindDiff = (b.minutesBehind || 0) - (a.minutesBehind || 0);
                if (behindDiff !== 0) return behindDiff;
                return getStageIndex(a.status) - getStageIndex(b.status);
            }
            if (progressSortBy === 'total_desc') {
                return (b.total || 0) - (a.total || 0);
            }
            return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        });
    }, [activeBoardOrders, inProgressStageFilter, noShowOrders, progressSortBy, recentPickedUpOrders, runningBehindOrders]);

    const groupedStageSections = useMemo(() => {
        const stageDefs = [
            {
                stageIndex: 0,
                key: 'placed' as const,
                stepBadge: 'STEP 01 OF 04',
                title: '1 · Order Placed — Ticket Verified & In Queue',
                subtitle: 'Tickets printed at counter waiting for a butcher to bring to the block.',
                accent: 'placed',
                orders: activeInProgressOrders.filter(o => getStageIndex(o.status) === 0),
            },
            {
                stageIndex: 1,
                key: 'cutting' as const,
                stepBadge: 'STEP 02 OF 04',
                title: '2 · Cutting — On the Block',
                subtitle: 'Being hand-cut, trimmed, weighed on the scale, and wrapped in kraft butcher paper.',
                accent: 'cutting',
                orders: activeInProgressOrders.filter(o => getStageIndex(o.status) === 1),
            },
            {
                stageIndex: 2,
                key: 'ready' as const,
                stepBadge: 'STEP 03 OF 04',
                title: '3 · Ready for Pickup — Cold Case Counter',
                subtitle: 'Twine-tied parcels tagged and waiting in the cold case for customer arrival.',
                accent: 'ready',
                orders: activeInProgressOrders.filter(o => getStageIndex(o.status) === 2),
            },
            {
                stageIndex: 3,
                key: 'done' as const,
                stepBadge: 'STEP 04 OF 04 • THEME GREEN',
                title: '4 · Picked Up (<24h Retention Before Inventory Archive)',
                subtitle: 'Completed pickups stay visible in green for 24 hours before auto-archiving to Inventory History.',
                accent: 'done',
                orders: activeInProgressOrders.filter(o => getStageIndex(o.status) === 3),
            },
        ];
        if (progressSortBy === 'stage_desc') {
            return [...stageDefs].reverse().filter(g => g.orders.length > 0);
        }
        return stageDefs.filter(g => g.orders.length > 0);
    }, [activeInProgressOrders, progressSortBy]);

    const totalRevenue = orders.reduce((acc, o) => acc + (o.total || 0), 0) / 100;

    const handleSort = (field: 'orderNumber' | 'customer' | 'createdAt' | 'items' | 'total' | 'status') => {
        if (sortField === field) {
            setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
        } else {
            setSortField(field);
            setSortDirection('desc');
        }
        setOrderPage(1);
    };

    const filteredOrders = activeBoardOrders.filter(o => {
        let matchesStatus = true;
        if (orderFilter !== 'all') {
            if (orderFilter === 'behind') {
                matchesStatus = isOrderInProgress(o.status) && (o.minutesBehind || 0) > 0;
            } else if (orderFilter === 'in_progress') {
                matchesStatus = isOrderInProgress(o.status);
            } else if (orderFilter === 'placed') {
                matchesStatus = o.status === 'pending' || o.status === 'paid';
            } else if (orderFilter === 'ready') {
                matchesStatus = o.status === 'ready_paid' || o.status === 'ready_pending';
            } else {
                matchesStatus = o.status === orderFilter;
            }
        }
        let matchesSearch = true;
        if (orderSearchQuery) {
            const query = orderSearchQuery.toLowerCase();
            const nameMatches = (o.customer?.name || o.metadata?.customer_name || '')
                .toLowerCase()
                .includes(query);
            const emailMatches = (o.customer?.email || o.metadata?.customer_email || '')
                .toLowerCase()
                .includes(query);
            const orderNumMatches = (o.orderNumber || '').toString().toLowerCase().includes(query);
            matchesSearch = nameMatches || emailMatches || orderNumMatches;
        }
        return matchesStatus && matchesSearch;
    });

    const sortedOrders = [...filteredOrders].sort((a, b) => {
        let valA: string | number;
        let valB: string | number;
        switch (sortField) {
            case 'orderNumber':
                valA = a.orderNumber?.toString() || '';
                valB = b.orderNumber?.toString() || '';
                break;
            case 'customer':
                valA = (a.customer?.name || 'Guest').toLowerCase();
                valB = (b.customer?.name || 'Guest').toLowerCase();
                break;
            case 'createdAt':
                valA = new Date(a.createdAt).getTime();
                valB = new Date(b.createdAt).getTime();
                break;
            case 'items':
                valA = a.items?.length || 0;
                valB = b.items?.length || 0;
                break;
            case 'total':
                valA = a.total || 0;
                valB = b.total || 0;
                break;
            case 'status':
                valA = getStageIndex(a.status || 'pending');
                valB = getStageIndex(b.status || 'pending');
                if (valA === valB) {
                    return (b.minutesBehind || 0) - (a.minutesBehind || 0);
                }
                break;
            default:
                valA = new Date(a.createdAt).getTime();
                valB = new Date(b.createdAt).getTime();
                break;
        }
        if (valA < valB) return sortDirection === 'asc' ? -1 : 1;
        if (valA > valB) return sortDirection === 'asc' ? 1 : -1;
        return 0;
    });

    const searchableCustomers = useMemo(() => {
        const customerMap = new Map<
            string,
            {
                email: string;
                name: string;
                phone: string;
                orders: Order[];
                lifetimeSpend: number;
                lastOrderDate: string;
                isRegistered: boolean;
                _id: string;
                firstDate: string;
                hasPassword?: boolean;
                newsletter?: boolean;
                marketingEmailOptOut?: boolean;
            }
        >();
        const restockCountByEmail = new Map<string, number>();
        restocks.forEach(r => {
            if (r.status === 'fulfilled') return;
            const em = r.customerEmail?.toLowerCase();
            if (!em) return;
            restockCountByEmail.set(em, (restockCountByEmail.get(em) || 0) + 1);
        });
        orders.forEach(o => {
            const email = (o.customer?.email || o.metadata?.customer_email || '').toLowerCase();
            if (!email) return;
            let c = customerMap.get(email);
            if (!c) {
                c = {
                    email,
                    name: o.customer?.name || o.metadata?.customer_name || 'Guest',
                    phone: o.customer?.phone || o.metadata?.customer_phone || '',
                    orders: [],
                    lifetimeSpend: 0,
                    lastOrderDate: o.createdAt,
                    isRegistered: false,
                    _id: 'guest-' + email,
                    firstDate: o.createdAt,
                };
                customerMap.set(email, c);
            }
            c.orders.push(o);
            c.lifetimeSpend += (o.total || 0) / 100;
            if (new Date(o.createdAt) > new Date(c.lastOrderDate)) {
                c.lastOrderDate = o.createdAt;
            }
            if (new Date(o.createdAt) < new Date(c.firstDate || o.createdAt)) {
                c.firstDate = o.createdAt;
            }
        });
        users.forEach(u => {
            const email = u.email?.toLowerCase();
            if (!email) return;
            let c = customerMap.get(email);
            if (!c) {
                c = {
                    email,
                    name: u.name,
                    phone: u.phone || '',
                    orders: [],
                    lifetimeSpend: 0,
                    lastOrderDate: u.createdAt || '',
                    isRegistered: true,
                    _id: u._id,
                    firstDate: u.createdAt,
                    hasPassword: u.hasPassword,
                    newsletter: u.newsletter,
                    marketingEmailOptOut: u.marketingEmailOptOut,
                };
                customerMap.set(email, c);
            } else {
                c.isRegistered = true;
                c._id = u._id;
                c.phone = u.phone || c.phone;
                c.hasPassword = u.hasPassword;
                c.newsletter = u.newsletter;
                c.marketingEmailOptOut = u.marketingEmailOptOut;
                if (u.createdAt && new Date(u.createdAt) < new Date(c.firstDate)) {
                    c.firstDate = u.createdAt;
                }
            }
        });
        const result = Array.from(customerMap.values()).map(c => {
            const totalLifetimeSpend = c.lifetimeSpend;
            const totalOrderCount = c.orders.length;
            const avgOrderValue = totalOrderCount > 0 ? totalLifetimeSpend / totalOrderCount : 0;
            const spendBadge = getCustomerSpendBadge(totalLifetimeSpend, totalOrderCount);
            const points = totalLifetimeSpend + 50;
            let tierName = 'Sausage';
            if (points >= 1000) tierName = 'Master';
            else if (points >= 500) tierName = 'Ribeye';
            else if (points >= 200) tierName = 'Chop';

            let butcherOrders = 0;
            let depotOrders = 0;
            let noShowCount = 0;
            c.orders.forEach(order => {
                if (order.metadata?.store_id === 'depot') depotOrders += 1;
                else butcherOrders += 1;
                if (order.status === 'no_show') noShowCount += 1;
            });
            const preferredShop =
                totalOrderCount === 0
                    ? null
                    : depotOrders > butcherOrders
                      ? 'The Depot'
                      : 'Northfield Butcher Shop';
            const activeRestockCount = restockCountByEmail.get(c.email) || 0;

            const itemAggregation = c.orders.reduce((acc, order) => {
                (order.items || []).forEach(item => {
                    const name = item.name || 'Unknown';
                    const qty = item.qty || item.quantity || 1;
                    acc[name] = (acc[name] || 0) + qty;
                });
                return acc;
            }, {} as Record<string, number>);
            const itemStrings = Object.entries(itemAggregation).map(([name, qty]) => `${qty}x ${name}`);
            return {
                ...c,
                lifetimeSpend: totalLifetimeSpend,
                totalOrderCount,
                avgOrderValue,
                preferredShop,
                activeRestockCount,
                noShowCount,
                spendBadge,
                points,
                tierName,
                itemStrings,
            };
        });

        let finalResult = result;
        if (customerSearchQuery) {
            const q = customerSearchQuery.toLowerCase();
            finalResult = finalResult.filter(
                c =>
                    c.name.toLowerCase().includes(q) ||
                    c.email.toLowerCase().includes(q) ||
                    c.phone.toLowerCase().includes(q)
            );
        }
        return finalResult.sort(
            (a, b) =>
                b.lifetimeSpend - a.lifetimeSpend ||
                new Date(b.firstDate || 0).getTime() - new Date(a.firstDate || 0).getTime()
        );
    }, [orders, users, restocks, customerSearchQuery]);

    const totalPages = Math.max(1, Math.ceil(searchableCustomers.length / 50));
    const paginatedCustomers = searchableCustomers.slice(
        (customerSearchPage - 1) * 50,
        customerSearchPage * 50
    );

    const totalOrderPages = Math.max(1, Math.ceil(sortedOrders.length / 50));
    const paginatedOrders = sortedOrders.slice((orderPage - 1) * 50, orderPage * 50);

    const customerNoShowByEmail = useMemo(() => {
        const counts = new Map<string, number>();
        rawOrders.forEach(o => {
            if (o.status !== 'no_show') return;
            const em = (o.customer?.email || o.metadata?.customer_email || '').toLowerCase();
            if (!em) return;
            counts.set(em, (counts.get(em) || 0) + 1);
        });
        return counts;
    }, [rawOrders]);

    const customerSpendByEmail = useMemo(() => {
        const map = new Map<string, CustomerSpendBadge>();
        const agg = new Map<string, { spendCents: number; count: number }>();
        rawOrders.forEach(o => {
            const em = (o.customer?.email || o.metadata?.customer_email || '').toLowerCase();
            if (!em) return;
            const prev = agg.get(em) || { spendCents: 0, count: 0 };
            prev.spendCents += o.total || 0;
            prev.count += 1;
            agg.set(em, prev);
        });
        agg.forEach((val, em) => {
            const lifetimeDollars = val.spendCents / 100;
            const orderCount = val.count;
            map.set(em, getCustomerSpendBadge(lifetimeDollars, orderCount));
        });
        return map;
    }, [rawOrders]);

    const getOrderCustomerBadge = (order: Order): CustomerSpendBadge => {
        const em = (order.customer?.email || order.metadata?.customer_email || '').toLowerCase();
        if (em && customerSpendByEmail.has(em)) {
            return customerSpendByEmail.get(em)!;
        }
        return getCustomerSpendBadge((order.total || 0) / 100, 1);
    };

    const renderOrderTrackerCard = (order: Order, isUrgentCard = false) => {
        const pendingMove = pendingMoves[order._id];
        const effectiveStatus = pendingMove?.targetStatus || order.status;
        const stageIdx = getStageIndex(effectiveStatus);
        const stageObj = ADMIN_TRACKER_STAGES[stageIdx] || ADMIN_TRACKER_STAGES[0];
        const storeKey = order.metadata?.store_id === 'depot' ? 'depot' : 'butcher';
        const storeInfo = ADMIN_STORE_INFO[storeKey];
        const isBehind = (order.minutesBehind || 0) > 0;
        const phoneStr = order.customer?.phone || order.metadata?.customer_phone || '';
        const emailStr = order.customer?.email || order.metadata?.customer_email || '';
        const customerName = order.customer?.name || order.metadata?.customer_name || 'Guest';
        const customerBadge = getOrderCustomerBadge(order);

        let etaText = order.pickupTime ? `Pickup · ${order.pickupTime}` : 'In Queue';
        if (stageIdx === 1 && order.pickupTime) {
            etaText = `~12 MINS · ${order.pickupTime}`;
        } else if (stageIdx === 0 && order.pickupTime) {
            etaText = `~25 MINS · ${order.pickupTime}`;
        } else if (stageIdx === 2) {
            etaText = 'READY NOW';
        } else if (stageIdx === 3) {
            etaText = 'PICKED UP ✓';
        }

        return (
            <article
                key={`${isUrgentCard ? 'urgent' : 'active'}-${order._id}`}
                className={`${styles.trackerCard} ${isBehind ? styles.trackerCardBehind : ''} ${stageIdx === 2 ? styles.trackerCardReady : ''
                    } ${stageIdx === 3 ? styles.trackerCardCompleted : ''}`}
            >
                <div className={styles.trackerTop}>
                    <div>
                        <div className={styles.trackerKickerRow}>
                            <span
                                className={`${styles.trackerDot} ${isBehind
                                    ? styles.trackerDotUrgent
                                    : stageIdx === 2 || stageIdx === 3
                                        ? styles.trackerDotReady
                                        : ''
                                    }`}
                                aria-hidden="true"
                            />
                            <span className={styles.trackerKicker}>
                                {stageIdx === 3 ? 'COMPLETED' : 'ACTIVE'} ORDER #{order.orderNumber} • STEP {stageIdx + 1} OF 4
                            </span>
                            {isBehind && (
                                <span className={styles.overduePill}>
                                    ⚠ +{order.minutesBehind}M BEHIND
                                </span>
                            )}
                            {stageIdx === 2 && !isBehind && (
                                <span className={styles.readyPickupBadge}>
                                    📦 WRAPPED &amp; READY AT COUNTER
                                </span>
                            )}
                            {stageIdx === 3 && (
                                <span className={styles.pickedUpBadge}>
                                    ✓ HANDED OFF &amp; LOGGED IN BUTCHER GUIDE
                                </span>
                            )}
                        </div>
                        <h3 className={styles.trackerStageTitle}>{stageObj.title}</h3>
                    </div>
                    <div className={styles.trackerEtaBox}>
                        <div className={styles.trackerKicker}>
                            {isBehind
                                ? 'SLA OVERDUE TARGET'
                                : stageIdx === 2
                                    ? 'PICKUP STATUS'
                                    : stageIdx === 3
                                        ? 'HANDOFF STATUS'
                                        : 'ESTIMATED READY TIME'}
                        </div>
                        <div
                            className={`${styles.trackerEtaValue} ${isBehind
                                ? styles.trackerEtaUrgent
                                : stageIdx === 2 || stageIdx === 3
                                    ? styles.trackerEtaReady
                                    : ''
                                }`}
                        >
                            {etaText}
                        </div>
                    </div>
                </div>

                {/* ── Ordered By: Customer Name, Gold Star Spend Tier, Phone & Email Strip ── */}
                <div className={styles.trackerCustomerStrip}>
                    <div className={styles.trackerCustomerIdentity}>
                        <div className={styles.trackerCustomerTopRow}>
                            <span className={styles.trackerCustomerLabel}>ORDERED BY</span>
                            <span
                                className={`${styles.customerTierPill} ${styles[`customerTier_${customerBadge.tierKey}`]
                                    }`}
                                title={`${customerBadge.label} • ${formatCurrency(customerBadge.lifetimeDollars)} lifetime spend across ${customerBadge.orderCount} orders`}
                            >
                                <span className={styles.goldStarIcon} aria-hidden="true">
                                    {customerBadge.stars}
                                </span>{' '}
                                {customerBadge.label}
                            </span>
                            {(customerNoShowByEmail.get(emailStr.toLowerCase()) || 0) > 0 && (
                                <span
                                    className={styles.noShowStrikePill}
                                    title="This customer has prior unclaimed / no-show orders"
                                >
                                    ⚠ {customerNoShowByEmail.get(emailStr.toLowerCase())} Prior No-Show
                                </span>
                            )}
                        </div>
                        <div className={styles.trackerCustomerNameRow}>
                            <span className={styles.trackerCustomerName}>
                                {customerBadge.hasGoldStar && (
                                    <span className={styles.customerNameGoldStar} title="Gold Star Valued Customer">
                                        ★
                                    </span>
                                )}{' '}
                                {customerName}
                            </span>
                            <span className={styles.trackerCustomerSpendMeta}>
                                {formatCurrency(customerBadge.lifetimeDollars)} spent • {customerBadge.orderCount}{' '}
                                {customerBadge.orderCount === 1 ? 'order' : 'orders'}
                            </span>
                        </div>
                    </div>
                    <div className={styles.trackerCustomerContacts}>
                        {phoneStr && (
                            <a
                                href={`tel:${phoneStr.replace(/\D/g, '')}`}
                                className={styles.trackerContactPill}
                                title={`Call ${customerName} at ${phoneStr}`}
                            >
                                📞 {phoneStr}
                            </a>
                        )}
                        {emailStr && (
                            <a
                                href={`mailto:${emailStr}`}
                                className={styles.trackerContactPill}
                                title={`Email ${customerName} at ${emailStr}`}
                            >
                                ✉️ {emailStr}
                            </a>
                        )}
                    </div>
                </div>

                {order.attribution?.source && (
                    <p className={styles.trackerAttribution}>
                        <span className={styles.trackerAttributionLabel}>Came from</span>
                        {[order.attribution.source, order.attribution.medium]
                            .filter(Boolean)
                            .join(' · ')}
                        {order.attribution.content ? ` — ${order.attribution.content}` : ''}
                        {order.attribution.campaign ? ` (${order.attribution.campaign})` : ''}
                    </p>
                )}

                {/* 4-Stage Interactive Pill Progress Bar (matches /dashboard tracker) */}
                <ol
                    className={`${styles.trackerBar} ${effectiveStatus === 'completed' ? styles.trackerBarPickedUp : ''
                        }`}
                    aria-label={`Order ${order.orderNumber} progress`}
                >
                    {ADMIN_TRACKER_STAGES.map((stage, i) => {
                        const finished = effectiveStatus === 'completed';
                        const done = i < stageIdx || finished;
                        const active = !finished && i === stageIdx;
                        const stateClass = finished
                            ? styles.trackerSegPickedUp
                            : done
                                ? styles.trackerSegDone
                                : active
                                    ? styles.trackerSegActive
                                    : styles.trackerSegTodo;
                        return (
                            <li key={stage.key} className={styles.trackerSegItem}>
                                <button
                                    type="button"
                                    className={`${styles.trackerSeg} ${stateClass}`}
                                    onClick={() =>
                                        scheduleStageMove(order._id, stage.targetStatus)
                                    }
                                >
                                    <span className={styles.trackerSegFill} aria-hidden="true" />
                                    <span className={styles.trackerSegNum} aria-hidden="true">
                                        {done ? '✓' : i + 1}
                                    </span>
                                    <span className={styles.trackerSegLabel}>{stage.short}</span>
                                </button>
                            </li>
                        );
                    })}
                </ol>

                {isBehind && order.behindReason && (
                    <div className={styles.urgentReasonBanner}>
                        <strong>⚠ Running Behind:</strong> {order.behindReason}
                    </div>
                )}

                {stageIdx === 2 && !isBehind && (
                    <div className={styles.readyPickupBanner}>
                        <strong>📦 Ready for Pickup:</strong> Twine-tied parcel is wrapped in kraft butcher paper and waiting in the cold case at <strong>{storeInfo.name}</strong>{order.pickupTime ? ` (Scheduled pickup: ${order.pickupTime})` : ''}.
                    </div>
                )}

                {stageIdx === 3 && (
                    <div className={styles.pickedUpLifecycleStack}>
                        <div className={styles.readyPickupBanner}>
                            <strong>✓ Order Picked Up &amp; Complete:</strong> Handed off to <strong>{customerName}</strong> at <strong>{storeInfo.name}</strong>. Primal cuts from this ticket have been unlocked in their Butcher Guide.
                        </div>
                        <div className={styles.expiryCountdownStrip}>
                            <div className={styles.expiryCountdownCopy}>
                                <span className={styles.expiryCountdownBadge}>
                                    ⏳ EXPIRES IN {getHoursUntilArchive(order)}H (1 DAY RETENTION)
                                </span>
                                <span className={styles.expiryCountdownText}>
                                    Picked up {getHoursSincePickedUp(order) <= 1 ? '1h' : `${getHoursSincePickedUp(order)}h`} ago • Automatically expires from this live board after <strong>24 hours</strong> and archives into <strong>Inventory History</strong> so completed orders don&apos;t clutter the counter queue.
                                </span>
                            </div>
                        </div>
                    </div>
                )}

                {/* ── 4-Step Order Tracking Process Cards (Admin / Butcher Control) ── */}
                <div className={styles.adminStepsGrid} role="group" aria-label={`4-step tracking control for order ${order.orderNumber}`}>
                    {ADMIN_TRACKER_STAGES.map((stage, i) => {
                        const finished = effectiveStatus === 'completed';
                        const done = i < stageIdx || finished;
                        const active = !finished && i === stageIdx;
                        return (
                            <button
                                key={`admin-step-${order._id}-${stage.key}`}
                                type="button"
                                onClick={() => scheduleStageMove(order._id, stage.targetStatus)}
                                className={`${styles.adminStepCard} ${done
                                    ? styles.adminStepCardDone
                                    : active
                                        ? styles.adminStepCardActive
                                        : ''
                                    }`}
                            >
                                <div className={styles.adminStepTop}>
                                    <span className={styles.adminStepNum}>Step {stage.stepNum}</span>
                                    <span className={styles.adminStepStatus}>
                                        {done ? '✓ Done' : active ? '● Active' : 'Pending'}
                                    </span>
                                </div>
                                <div className={styles.adminStepName}>{stage.stepName}</div>
                                <div className={styles.adminStepDesc}>{stage.stepDetail}</div>
                            </button>
                        );
                    })}
                </div>

                {pendingMoves[order._id] && (() => {
                    const pending = pendingMoves[order._id];
                    const secsLeft = Math.max(
                        1,
                        Math.ceil((pending.expiresAt - (moveClockMs || pending.expiresAt - STAGE_MOVE_DELAY_MS)) / 1000)
                    );
                    return (
                        <div className={styles.pendingMoveBanner} role="status" aria-live="polite">
                            <span className={styles.pendingMoveText}>
                                ⏳ Moving to <strong>{pending.targetLabel}</strong> in{' '}
                                <strong>{secsLeft}s</strong>…
                            </span>
                            <div className={styles.pendingMoveActions}>
                                <button
                                    type="button"
                                    className={styles.pendingMoveUndoBtn}
                                    onClick={() => cancelPendingMove(order._id)}
                                >
                                    Undo
                                </button>
                                <button
                                    type="button"
                                    className={styles.pendingMoveNowBtn}
                                    onClick={() => commitPendingMoveNow(order._id)}
                                >
                                    Move Now
                                </button>
                            </div>
                        </div>
                    );
                })()}

                <WeighAtPickupPanel
                    key={`${order._id}-${order.weighedData?.weighedAt || ''}`}
                    orderId={order._id}
                    orderNumber={order.orderNumber || order._id.slice(-6).toUpperCase()}
                    storeName={storeInfo.name}
                    storeId={order.metadata?.store_id}
                    status={effectiveStatus}
                    items={order.items || []}
                    orderNote={order.metadata?.order_note}
                    cardOnFile={Boolean(order.stripeSessionId)}
                    depositPaid={order.consent?.depositAmount}
                    balancePayment={order.balancePayment}
                    refunds={order.refunds}
                    initialWeights={parseWeighedWeights(order.weighedData)}
                    onRefundRecorded={(newRefunds, voided) => appendOrderRefunds(order._id, newRefunds, voided)}
                    onSaveWeightAndReady={(weights, finalTotal) =>
                        saveWeightAndMarkReady(order._id, weights, finalTotal)
                    }
                    onUpdateItems={(nextItems, summaryNote) =>
                        updateOrderItems(
                            order._id,
                            nextItems.map(it => ({
                                name: it.name || 'Item',
                                qty: it.qty ?? it.quantity ?? 1,
                                price: it.price,
                                note: it.note,
                            })),
                            summaryNote
                        )
                    }
                    onStartCutting={() => scheduleStageMove(order._id, 'processing')}
                    onMarkReady={() => scheduleStageMove(order._id, 'ready_paid')}
                    onCompleteOrder={(settled) => completeOrderWithSettlement(order._id, settled)}
                />

                {effectiveStatus !== 'processing' && (
                <div className={styles.urgentActionsRow}>
                    {(effectiveStatus === 'pending' || effectiveStatus === 'paid') && (
                        <button
                            type="button"
                            className={styles.actionBtnPrimary}
                            onClick={() => scheduleStageMove(order._id, 'processing')}
                        >
                            🔪 Move to Block (Step 2 · Cutting)
                        </button>
                    )}
                    {(effectiveStatus === 'ready_paid' || effectiveStatus === 'ready_pending') && (
                        <>
                            <button
                                type="button"
                                className={styles.actionBtnPrimary}
                                onClick={() => scheduleStageMove(order._id, 'completed')}
                            >
                                ✓ Confirm Picked Up (Step 4 · Complete)
                            </button>
                            <button
                                type="button"
                                className={styles.actionBtnNoShow}
                                onClick={() => handleOpenNoShowModal(order)}
                            >
                                🚫 No-Show / Unclaimed
                            </button>
                        </>
                    )}
                    {effectiveStatus === 'completed' && (
                        <>
                            <button
                                type="button"
                                className={styles.actionBtnCompleted}
                                onClick={() => scheduleStageMove(order._id, 'ready_paid')}
                            >
                                ✓ Order Picked Up (Click to Reopen Step 3)
                            </button>
                            <button
                                type="button"
                                className={styles.actionBtnArchiveNow}
                                onClick={() => handleExpireOrderToInventory(order._id)}
                            >
                                📦 Expire 1 Day → Archive to Inventory History
                            </button>
                        </>
                    )}
                    <select
                        aria-label={`Change status for order ${order.orderNumber}`}
                        value={effectiveStatus || 'pending'}
                        onChange={e => handleStatusChange(order._id, e.target.value, true)}
                        className={`${styles.statusDropdown} ${styles[`status_${effectiveStatus || 'pending'}`]
                            }`}
                    >
                        <option value="pending">Pending (Unpaid)</option>
                        <option value="paid">Placed (Paid)</option>
                        <option value="processing">Cutting (On the Block)</option>
                        <option value="ready_paid">Ready for Pickup (Paid)</option>
                        <option value="ready_pending">Ready (Pay at Counter)</option>
                        <option value="completed">Picked Up (Completed)</option>
                        <option value="no_show">No-Show (Unclaimed)</option>
                        <option value="cancelled">Cancelled</option>
                    </select>
                </div>
                )}
            </article>
        );
    };

    if (loading) {
        return <div className="route-loading" aria-busy="true" />;
    }

    if (isAdminSessionExpired) {
        return (
            <main className={styles.adminContainer}>
                <div className={styles.sessionExpiredWrap} role="alert" aria-live="assertive">
                    <div className={styles.sessionExpiredCard}>
                        <span className={styles.sessionExpiredIcon} aria-hidden="true">🔒</span>
                        <h1 className={styles.sessionExpiredTitle}>Admin Session Expired</h1>
                        <p className={styles.sessionExpiredBody}>
                            Your counter admin session has expired for security. Please sign in again before weighing
                            cuts or charging cards.
                        </p>
                        <button
                            type="button"
                            className={styles.sessionExpiredBtn}
                            onClick={() => window.location.assign('/admin/login')}
                        >
                            Sign In Again →
                        </button>
                    </div>
                </div>
            </main>
        );
    }

    if (!activeOperator) {
        return (
            <main className={styles.adminContainer}>
                <StaffPinLockScreen onUnlocked={handleUnlockedOperator} />
            </main>
        );
    }

    return (
        <main className={`${styles.adminContainer} admin-touch`}>
            {/* ── Header ── */}
            <header className={styles.header}>
                <div className={styles.headerTitleGroup}>
                    <div className={styles.headerTitleRow}>
                        <h1>
                            Hofherr Meat Co. <span className={styles.headerTitleAccent}>| Admin Console</span>
                        </h1>
                    </div>
                    <div className={styles.headerSub}>
                        <span className={styles.signedInInline}>
                            <span className={styles.signedInDot} aria-hidden="true" />
                            Signed in as <strong>{activeOperator.name}</strong> ({activeOperator.role})
                            {username ? ` · @${username}` : ''}
                        </span>
                        <span className={styles.headerSubSep} aria-hidden="true">·</span>
                        <SystemHealthBadge />
                        <span className={styles.headerSubSep} aria-hidden="true">·</span>
                        <span>Live Butcher Block Queue &amp; Store Operations</span>
                    </div>
                </div>
                <div className={styles.headerActions}>
                    <button
                        type="button"
                        onClick={() => navigateTo('/admin/inventory')}
                        className={styles.headerBtn}
                    >
                        📦 Inventory
                    </button>
                    {(() => {
                        const isOnlineOrderSection =
                            activeTab === 'pickup' ||
                            activeTab === 'walkin' ||
                            activeTab === 'orders' ||
                            activeTab === 'users' ||
                            activeTab === 'restocks' ||
                            activeTab === 'closeout';
                        const isAdminToolsSection =
                            activeTab === 'print' ||
                            activeTab === 'identity' ||
                            activeTab === 'google' ||
                            activeTab === 'staff' ||
                            activeTab === 'safety' ||
                            activeTab === 'emails' ||
                            activeTab === 'sms' ||
                            activeTab === 'subscribers';
                        return (
                            <>
                                <button
                                    type="button"
                                    onClick={() => setActiveTab('pickup')}
                                    aria-current={isOnlineOrderSection ? 'page' : undefined}
                                    className={`${styles.headerBtn} ${isOnlineOrderSection ? styles.headerBtnGold : ''}`}
                                >
                                    {isOnlineOrderSection && <span className={styles.headerActiveDot} aria-hidden="true" />}
                                    🧾 Online Order System
                                </button>
                                {activeOperator.role === 'owner' && (
                                    <button
                                        type="button"
                                        onClick={() => setActiveTab('print')}
                                        onMouseEnter={() => { void loadPrintStudio(); }}
                                        onFocus={() => { void loadPrintStudio(); }}
                                        aria-current={isAdminToolsSection ? 'page' : undefined}
                                        className={`${styles.headerBtn} ${isAdminToolsSection ? styles.headerBtnGold : ''}`}
                                    >
                                        {isAdminToolsSection && <span className={styles.headerActiveDot} aria-hidden="true" />}
                                        🛠️ Admin Tools
                                    </button>
                                )}
                            </>
                        );
                    })()}
                    <button
                        type="button"
                        onClick={() => void handleLockRegister()}
                        className={styles.headerBtn}
                    >
                        👤 Switch Employee
                    </button>
                </div>
            </header>

            {!isBrowserOnline && (
                <div className={styles.offlineQueueBanner} role="alert">
                    <span>
                        <strong>📡 Store Internet Offline — Cached Counter Queue Active.</strong> You can still view
                        today&apos;s cached tickets and print scale slips; switch to Paper Mode for new sales and
                        backfill when internet returns.
                    </span>
                    <button
                        type="button"
                        className={styles.offlinePaperBtn}
                        onClick={() => navigateTo('/admin/paper-mode')}
                    >
                        🖨️ Paper Mode Sheet
                    </button>
                </div>
            )}

            {/* ── Store Switcher & Contextual Sub-Tabs ── */}
            <div className={styles.topBarRow}>
                {!isRestrictedAdmin && (
                    <div className={styles.storeSwitcher}>
                        <button
                            type="button"
                            onClick={() => setStoreFilter('butcher')}
                            className={`${styles.storeSwitchBtn} ${storeFilter === 'butcher' ? styles.storeSwitchBtnActiveButcher : ''}`}
                        >
                            <Image src="/icons/cow.png" alt="" width={18} height={18} className={styles.storeSwitchIcon} />
                            <span>The Butcher Shop</span>
                            {butcherOpenCount > 0 && <span className={styles.storeSwitchCount}>{butcherOpenCount}</span>}
                        </button>
                        <button
                            type="button"
                            onClick={() => setStoreFilter('depot')}
                            className={`${styles.storeSwitchBtn} ${storeFilter === 'depot' ? styles.storeSwitchBtnActiveDepot : ''}`}
                        >
                            <Image src="/icons/depot-pin.png" alt="" width={18} height={18} className={styles.storeSwitchIcon} />
                            <span>The Depot</span>
                            {depotOpenCount > 0 && <span className={styles.storeSwitchCount}>{depotOpenCount}</span>}
                        </button>
                    </div>
                )}

                <div className={styles.tabs}>
                    {activeTab === 'print' ||
                    activeTab === 'identity' ||
                    activeTab === 'google' ||
                    activeTab === 'staff' ||
                    activeTab === 'safety' ||
                    activeTab === 'emails' ||
                    activeTab === 'sms' ||
                    activeTab === 'subscribers' ? (
                        <>
                            <button
                                type="button"
                                className={`${styles.tab} ${activeTab === 'print' ? styles.activeTab : ''}`}
                                onClick={() => setActiveTab('print')}
                                onMouseEnter={() => { void loadPrintStudio(); }}
                                onFocus={() => { void loadPrintStudio(); }}
                            >
                                🖨️ Print &amp; Sizes
                            </button>
                            <button
                                type="button"
                                className={`${styles.tab} ${activeTab === 'identity' ? styles.activeTab : ''}`}
                                onClick={() => setActiveTab('identity')}
                                onMouseEnter={() => { void loadProductIdentity(); }}
                                onFocus={() => { void loadProductIdentity(); }}
                            >
                                🏷️ Product Identity
                            </button>
                            <button
                                type="button"
                                className={`${styles.tab} ${activeTab === 'google' ? styles.activeTab : ''}`}
                                onClick={() => setActiveTab('google')}
                                onMouseEnter={() => { void loadGoogleSeo(); }}
                                onFocus={() => { void loadGoogleSeo(); }}
                            >
                                🔍 Google SEO
                            </button>
                            <button
                                type="button"
                                className={`${styles.tab} ${activeTab === 'staff' ? styles.activeTab : ''}`}
                                onClick={() => setActiveTab('staff')}
                                onMouseEnter={() => { void loadStaffAudit(); }}
                                onFocus={() => { void loadStaffAudit(); }}
                            >
                                👥 Staff &amp; Audit
                            </button>
                            <button
                                type="button"
                                className={`${styles.tab} ${activeTab === 'safety' ? styles.activeTab : ''}`}
                                onClick={() => setActiveTab('safety')}
                                onMouseEnter={() => { void loadSafetyAlerts(); }}
                                onFocus={() => { void loadSafetyAlerts(); }}
                            >
                                🛡️ Safety &amp; Alerts
                            </button>
                            <button
                                type="button"
                                className={`${styles.tab} ${activeTab === 'emails' ? styles.activeTab : ''}`}
                                onClick={() => setActiveTab('emails')}
                                onMouseEnter={() => { void loadTransactionalEmails(); }}
                                onFocus={() => { void loadTransactionalEmails(); }}
                            >
                                ✉️ Emails (10)
                            </button>
                            <button
                                type="button"
                                className={`${styles.tab} ${activeTab === 'sms' ? styles.activeTab : ''}`}
                                onClick={() => setActiveTab('sms')}
                                onMouseEnter={() => { void loadSmsTemplates(); }}
                                onFocus={() => { void loadSmsTemplates(); }}
                            >
                                💬 SMS (2)
                            </button>
                            <button
                                type="button"
                                className={`${styles.tab} ${activeTab === 'subscribers' ? styles.activeTab : ''}`}
                                onClick={() => setActiveTab('subscribers')}
                            >
                                📬 Subscribers &amp; Outreach ({users.filter(u => u.newsletter).length + listSignups.filter(sub => !users.some(u => u.newsletter && u.email?.toLowerCase() === sub.email.toLowerCase())).length})
                            </button>
                            {activeOperator.role === 'owner' && (
                                <>
                                    <a
                                        href="/api/admin/backup"
                                        download
                                        className={`${styles.tab} ${styles.tabExportBtn}`}
                                    >
                                        💾 Download All Data
                                    </a>
                                    <button
                                        type="button"
                                        onClick={() => navigateTo('/admin/paper-mode')}
                                        className={`${styles.tab} ${styles.tabExportBtn}`}
                                    >
                                        🖨️ Paper Mode Sheet
                                    </button>
                                </>
                            )}
                        </>
                    ) : (
                        <>
                            <button
                                type="button"
                                className={`${styles.tab} ${styles.tabPrimary} ${activeTab === 'pickup' ? (storeFilter === 'depot' ? styles.tabPrimaryActiveDepot : styles.tabPrimaryActive) : ''}`}
                                onClick={() => setActiveTab('pickup')}
                            >
                                <Image src="/images/pos-icons/card-tap.png" alt="" width={24} height={24} className={styles.tabIconBadge} />
                                {storeFilter === 'depot' ? 'Pickup & Pay · Depot' : 'Pickup & Pay · Butcher'}
                                {(() => {
                                    const openCount = storeFilter === 'depot' ? depotOpenCount : butcherOpenCount;
                                    return (
                                        <span
                                            className={
                                                openCount > 0 ? styles.tabCountBadge : styles.tabCountBadgeMuted
                                            }
                                        >
                                            {openCount}
                                        </span>
                                    );
                                })()}
                            </button>
                            <button
                                type="button"
                                className={`${styles.tab} ${styles.tabPrimary} ${styles.tabPrimaryGap} ${activeTab === 'walkin' ? (storeFilter === 'depot' ? styles.tabPrimaryActiveDepot : styles.tabPrimaryActive) : ''}`}
                                onClick={() => setActiveTab('walkin')}
                            >
                                <Image src="/images/pos-icons/walkin-ticket.png" alt="" width={24} height={24} className={styles.tabIconBadge} />
                                Walk-In
                            </button>
                            <button
                                type="button"
                                className={`${styles.tab} ${activeTab === 'orders' ? styles.activeTab : ''}`}
                                onClick={() => setActiveTab('orders')}
                            >
                                Live Orders &amp; Queue
                                {runningBehindOrders.length > 0 && (
                                    <span className={styles.tabCountBadgeWarn}>
                                        {runningBehindOrders.length} Behind
                                    </span>
                                )}
                            </button>
                            <button
                                type="button"
                                className={`${styles.tab} ${activeTab === 'users' ? styles.activeTab : ''}`}
                                onClick={() => setActiveTab('users')}
                            >
                                Customers ({searchableCustomers.length})
                            </button>
                            <button
                                type="button"
                                className={`${styles.tab} ${activeTab === 'restocks' ? styles.activeTab : ''}`}
                                onClick={() => setActiveTab('restocks')}
                            >
                                Restock Requests
                                {(() => {
                                    const pendingRestocks = restocks.filter(r => r.status === 'pending').length;
                                    return (
                                        <span
                                            className={
                                                pendingRestocks > 0 ? styles.tabCountBadge : styles.tabCountBadgeMuted
                                            }
                                        >
                                            {pendingRestocks}
                                        </span>
                                    );
                                })()}
                            </button>
                            <button
                                type="button"
                                className={`${styles.tab} ${activeTab === 'closeout' ? styles.activeTab : ''}`}
                                onClick={() => setActiveTab('closeout')}
                                onMouseEnter={() => { void loadCloseOut(); }}
                                onFocus={() => { void loadCloseOut(); }}
                            >
                                📊 Close-Out &amp; Schedule
                            </button>
                        </>
                    )}
                </div>
            </div>

            {/* ── KPI Summary Row (Interactive Progress Filters — hidden on Pickup & Pay / Staff tabs for clean view) ── */}
            {activeTab !== 'pickup' && activeTab !== 'walkin' && activeTab !== 'staff' && activeTab !== 'safety' && activeTab !== 'closeout' && (
            <div className={styles.statsGrid}>
                <button
                    type="button"
                    onClick={() => handleSelectProgressFilter('behind')}
                    className={`${styles.statCard} ${styles.statCardClickable} ${runningBehindOrders.length > 0 ? styles.statCardAlert : ''
                        } ${inProgressStageFilter === 'behind' ? styles.statCardSelected : ''}`}
                >
                    <span className={styles.statLabel}>🚨 Running Behind SLA</span>
                    <span className={`${styles.statValue} ${runningBehindOrders.length > 0 ? styles.statValueDanger : ''}`}>
                        {runningBehindOrders.length} {runningBehindOrders.length === 1 ? 'Order' : 'Orders'}
                    </span>
                    <span className={styles.statSub}>Click to isolate overdue orders</span>
                </button>
                <button
                    type="button"
                    onClick={() => handleSelectProgressFilter('placed')}
                    className={`${styles.statCard} ${styles.statCardClickable} ${inProgressStageFilter === 'placed' ? styles.statCardSelected : ''
                        }`}
                >
                    <span className={styles.statLabel}>01 · Order Placed</span>
                    <span className={styles.statValue}>{placedCount} Orders</span>
                    <span className={styles.statSub}>Ticket verified &amp; waiting in queue</span>
                </button>
                <button
                    type="button"
                    onClick={() => handleSelectProgressFilter('cutting')}
                    className={`${styles.statCard} ${styles.statCardActive} ${styles.statCardClickable} ${inProgressStageFilter === 'cutting' ? styles.statCardSelected : ''
                        }`}
                >
                    <span className={styles.statLabel}>02 · Cutting (On the Block)</span>
                    <span className={`${styles.statValue} ${styles.statValueGold}`}>
                        {onTheBlockCount} Orders
                    </span>
                    <span className={styles.statSub}>Hand-cutting, weighing &amp; wrapping</span>
                </button>
                <button
                    type="button"
                    onClick={() => handleSelectProgressFilter('ready')}
                    className={`${styles.statCard} ${styles.statCardClickable} ${inProgressStageFilter === 'ready' ? styles.statCardSelected : ''
                        }`}
                >
                    <span className={styles.statLabel}>03 · Ready for Pickup</span>
                    <span className={styles.statValue}>{readyForPickupCount} Orders</span>
                    <span className={styles.statSub}>Wrapped &amp; waiting at cold case</span>
                </button>
                <button
                    type="button"
                    onClick={() => handleSelectProgressFilter('done')}
                    className={`${styles.statCard} ${styles.statCardGreen} ${styles.statCardClickable} ${inProgressStageFilter === 'done' ? styles.statCardSelectedGreen : ''
                        }`}
                >
                    <span className={styles.statLabel}>04 · Picked Up (&lt;24h)</span>
                    <span className={`${styles.statValue} ${styles.statValueGreen}`}>
                        {pickedUpCount} {pickedUpCount === 1 ? 'Order' : 'Orders'}
                    </span>
                    <span className={styles.statSub}>Green bar • Auto-archives after 1 day</span>
                </button>
            </div>
            )}

            {activeTab === 'orders' && (
                <>
                    {/* ── ⏱ THE DAY BY PICKUP WINDOW ── */}
                    <PickupWindowLoad
                        orders={orders}
                        storeId={storeFilter}
                        storeName={ADMIN_STORE_INFO[storeFilter]?.name || 'The Butcher Shop'}
                    />

                    {/* ── 🔪 ALL ORDERS SORTED BY PROGRESS STAGE ── */}
                    <section className={styles.inProgressSection} aria-labelledby="in-progress-heading">
                        <div className={styles.sectionHeaderRow}>
                            <div className={styles.sectionTitleWrap}>
                                <h2 id="in-progress-heading" className={styles.sectionHeading}>
                                    {inProgressStageFilter === 'all' &&
                                        `All Orders Sorted by Progress Stage (${activeInProgressOrders.length})`}
                                    {inProgressStageFilter === 'behind' &&
                                        `🚨 Filtered: Orders Running Behind (${activeInProgressOrders.length})`}
                                    {inProgressStageFilter === 'placed' &&
                                        `01 · Filtered: Order Placed — Ticket Verified (${activeInProgressOrders.length})`}
                                    {inProgressStageFilter === 'cutting' &&
                                        `02 · Filtered: Cutting — On the Block (${activeInProgressOrders.length})`}
                                    {inProgressStageFilter === 'ready' &&
                                        `03 · Filtered: Ready for Pickup (${activeInProgressOrders.length})`}
                                    {inProgressStageFilter === 'done' &&
                                        `04 · Filtered: Picked Up <24h — Theme Green (${activeInProgressOrders.length})`}
                                    {inProgressStageFilter === 'no_show' &&
                                        `🚫 Filtered: No-Show / Unclaimed Orders (${activeInProgressOrders.length})`}
                                </h2>
                                <p className={styles.sectionSubtext}>
                                    Live 4-stage progress trackers sorted out by stage (Step 1 Placed → Step 2 Cutting → Step 3 Ready → Step 4 Picked Up). Click any filter tab above or step on a bar to update its stage.
                                </p>
                            </div>
                            <div className={styles.stageFilterRow} role="tablist" aria-label="Filter orders by progress stage">
                                {[
                                    { key: 'all', label: 'All Stages', count: activeBoardOrders.length },
                                    { key: 'behind', label: 'Behind', count: runningBehindOrders.length },
                                    { key: 'placed', label: '1 · Placed', count: placedCount },
                                    { key: 'cutting', label: '2 · Cutting', count: onTheBlockCount },
                                    { key: 'ready', label: '3 · Ready', count: readyForPickupCount },
                                    { key: 'done', label: '4 · Picked Up', count: pickedUpCount },
                                    { key: 'no_show', label: 'No-Show', count: noShowOrders.length },
                                ].map(tab => {
                                    const isActive = inProgressStageFilter === tab.key;
                                    const activeClass = isActive
                                        ? tab.key === 'done'
                                            ? styles.stageFilterBtnActiveGreen
                                            : tab.key === 'behind'
                                                ? styles.stageFilterBtnActiveBehind
                                                : tab.key === 'no_show'
                                                    ? styles.stageFilterBtnActiveNoShow
                                                    : styles.stageFilterBtnActive
                                        : '';
                                    return (
                                        <button
                                            key={tab.key}
                                            type="button"
                                            role="tab"
                                            aria-selected={isActive}
                                            onClick={() =>
                                                handleSelectProgressFilter(
                                                    tab.key as
                                                    | 'all'
                                                    | 'behind'
                                                    | 'placed'
                                                    | 'cutting'
                                                    | 'ready'
                                                    | 'done'
                                                    | 'no_show'
                                                )
                                            }
                                            className={`${styles.stageFilterBtn} ${activeClass}`}
                                        >
                                            <span>{tab.label}</span>
                                            <span
                                                className={`${styles.stageFilterCount} ${isActive ? styles.stageFilterCountActive : ''}`}
                                            >
                                                {tab.count}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {activeInProgressOrders.length > 0 ? (
                            inProgressStageFilter === 'all' &&
                                (progressSortBy === 'stage_asc' || progressSortBy === 'stage_desc') ? (
                                <div className={styles.stageGroupsStack}>
                                    {groupedStageSections.map(group => (
                                        <div
                                            key={group.key}
                                            className={`${styles.stageGroupBlock} ${group.accent === 'done' ? styles.stageGroupBlockGreen : ''
                                                }`}
                                        >
                                            <div className={styles.stageGroupHeader}>
                                                <div className={styles.stageGroupHeaderLeft}>
                                                    <div>
                                                        <h3 className={styles.stageGroupTitle}>
                                                            {group.title}{' '}
                                                            <span className={styles.stageGroupCountInline}>
                                                                ({group.orders.length}{' '}
                                                                {group.orders.length === 1 ? 'Order' : 'Orders'})
                                                            </span>
                                                        </h3>
                                                        <p className={styles.stageGroupSubtitle}>
                                                            {group.subtitle}
                                                        </p>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className={styles.trackerCardsGrid}>
                                                {group.orders.map(order =>
                                                    renderOrderTrackerCard(order, false)
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className={styles.trackerCardsGrid}>
                                    {activeInProgressOrders.map(order =>
                                        renderOrderTrackerCard(order, inProgressStageFilter === 'behind')
                                    )}
                                </div>
                            )
                        ) : null}
                    </section>
                </>
            )}

            {/* ── 3. FULL-WIDTH ADMIN STUDIO WORKSPACES (NO TABLE BOX) ── */}
            {activeTab === 'subscribers' ? (
                <div className={styles.tabPanelInner}>
                    <SubscribersPanel
                        subscribers={[
                            ...users
                                .filter(u => u.newsletter)
                                .map(u => ({
                                    _id: u._id,
                                    name: u.name,
                                    email: u.email,
                                    phone: u.phone,
                                    favoriteCut: u.favoriteCut,
                                    createdAt: u.createdAt,
                                    orderCount: u.orderCount ?? 0,
                                })),
                            // Website signups without an account (skipping anyone already listed above)
                            ...listSignups
                                .filter(
                                    sub =>
                                        !users.some(
                                            u => u.newsletter && u.email?.toLowerCase() === sub.email.toLowerCase()
                                        )
                                )
                                .map(sub => ({
                                    _id: sub._id,
                                    name: sub.name || sub.email,
                                    email: sub.email,
                                    createdAt: sub.createdAt,
                                    orderCount: 0,
                                })),
                        ]}
                        totalCustomers={users.length}
                        products={products}
                    />
                </div>
            ) : activeTab === 'emails' ? (
                <div className={styles.tabPanelInner}>
                    <TransactionalEmailsInline />
                </div>
            ) : activeTab === 'sms' ? (
                <div className={styles.tabPanelInner}>
                    <SmsTemplatesInline />
                </div>
            ) : activeTab === 'print' ? (
                <PrintStudioInline embedded />
            ) : activeTab === 'identity' ? (
                <ProductIdentityInline />
            ) : activeTab === 'walkin' ? (
                <div className={styles.tabPanelInner}>
                    <InStorePosDrawer
                        alwaysOpen
                        defaultStoreId={storeFilter === 'depot' ? 'depot' : 'butcher'}
                        onSaleComplete={refreshOrders}
                    />
                </div>
            ) : activeTab === 'pickup' ? (
                <div className={styles.tabPanelInner}>
                    <CounterPickupTab
                        isOwner={activeOperator.role === 'owner'}
                        orders={orders}
                        storeFilter={storeFilter}
                        onStoreFilterChange={setStoreFilter}
                        isStoreLocked={isRestrictedAdmin}
                        butcherOpenCount={butcherOpenCount}
                        depotOpenCount={depotOpenCount}
                        onMarkReady={(orderId) => scheduleStageMove(orderId, 'ready_paid')}
                        onCompleteOrder={(orderId, settled) => completeOrderWithSettlement(orderId, settled)}
                        onRefundRecorded={appendOrderRefunds}
                        onSaveWeightAndReady={saveWeightAndMarkReady}
                        onUpdateOrderItems={updateOrderItems}
                        onWalkInComplete={refreshOrders}
                    />
                </div>
            ) : activeTab === 'google' ? (
                <GoogleSeoEditorInline />
            ) : activeTab === 'staff' ? (
                <div className={styles.tabPanelInner}>
                    <StaffAuditInline />
                </div>
            ) : activeTab === 'safety' ? (
                <div className={styles.tabPanelInner}>
                    <SafetyAlertsInline
                        onOpenStaffAudit={() => setActiveTab('staff')}
                        onOpenPaperMode={() => navigateTo('/admin/paper-mode')}
                    />
                </div>
            ) : activeTab === 'closeout' ? (
                <div className={styles.tabPanelInner}>
                    <CloseOutInline orders={rawOrders} />
                </div>
            ) : (
                <div className={styles.tableContainer}>
                    {activeTab === 'orders' ? (
                        <>
                            <div className={styles.tableSectionHeader}>
                                <h2 className={styles.sectionHeading}>All Orders Log ({filteredOrders.length})</h2>
                                {expiredToInventoryOrders.length > 0 && (
                                    <button
                                        type="button"
                                        className={styles.archiveHeaderPillBtn}
                                        onClick={() => navigateTo('/admin/inventory?tab=purchases')}
                                    >
                                        📦 {expiredToInventoryOrders.length} Picked-Up {expiredToInventoryOrders.length === 1 ? 'Order' : 'Orders'} Expired (&gt;24h) → Moved to Inventory History
                                    </button>
                                )}
                            </div>
                            <div className={styles.filterContainer}>
                                <div className={styles.searchInputWrapper}>
                                    <input
                                        type="text"
                                        placeholder="Search order #, customer name, or email..."
                                        value={orderSearchQuery}
                                        onChange={e => {
                                            setOrderSearchQuery(e.target.value);
                                            setOrderPage(1);
                                        }}
                                        className={styles.searchInput}
                                    />
                                </div>
                                <div className={styles.filterTabs}>
                                    {[
                                        {
                                            key: 'all',
                                            stageKey: 'all' as const,
                                            label: `All Active & Recent (${activeBoardOrders.length})`,
                                        },
                                        {
                                            key: 'behind',
                                            stageKey: 'behind' as const,
                                            label: `🚨 Running Behind (${runningBehindOrders.length})`,
                                        },
                                        {
                                            key: 'placed',
                                            stageKey: 'placed' as const,
                                            label: `1 · Placed (${placedCount})`,
                                        },
                                        {
                                            key: 'processing',
                                            stageKey: 'cutting' as const,
                                            label: `2 · Cutting / Block (${onTheBlockCount})`,
                                        },
                                        {
                                            key: 'ready',
                                            stageKey: 'ready' as const,
                                            label: `3 · Ready (${readyForPickupCount})`,
                                        },
                                        {
                                            key: 'completed',
                                            stageKey: 'done' as const,
                                            label: `4 · Picked Up <24h (${pickedUpCount})`,
                                        },
                                    ].map(f => (
                                        <button
                                            key={f.key}
                                            type="button"
                                            onClick={() => {
                                                handleSelectProgressFilter(f.stageKey);
                                            }}
                                            className={`${styles.filterPillBtn} ${orderFilter === f.key
                                                ? f.key === 'completed'
                                                    ? styles.filterPillBtnActiveGreen
                                                    : styles.filterPillBtnActive
                                                : ''
                                                }`}
                                        >
                                            {f.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div className={styles.tableScrollArea}>
                                <table className={styles.table}>
                                    <thead>
                                        <tr>
                                            {(
                                                [
                                                    ['orderNumber', 'Order #'],
                                                    ['customer', 'Customer'],
                                                    ['createdAt', 'Placed / Pickup'],
                                                    ['items', 'Items'],
                                                    ['total', 'Total'],
                                                    ['status', 'Stage / Status'],
                                                ] as const
                                            ).map(([f, label]) => (
                                                <th
                                                    key={f}
                                                    onClick={() => handleSort(f)}
                                                    className={styles.sortableTh}
                                                >
                                                    {label} {sortField === f && (sortDirection === 'asc' ? '↑' : '↓')}
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {paginatedOrders.map(order => {
                                            const isBehind =
                                                isOrderInProgress(order.status) && (order.minutesBehind || 0) > 0;
                                            const rowBadge = getOrderCustomerBadge(order);
                                            return (
                                                <tr
                                                    key={order._id}
                                                    className={isBehind ? styles.rowBehind : undefined}
                                                >
                                                    <td>
                                                        <strong>#{order.orderNumber}</strong>
                                                        {isBehind && (
                                                            <span className={styles.inlineOverdueTag}>
                                                                +{order.minutesBehind}m Behind
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td>
                                                        <div className={styles.tableCustomerRow}>
                                                            <span>
                                                                {rowBadge.hasGoldStar && (
                                                                    <span className={styles.customerNameGoldStar}>
                                                                        ★{' '}
                                                                    </span>
                                                                )}
                                                                {order.customer?.name ||
                                                                    order.metadata?.customer_name ||
                                                                    'Guest'}
                                                            </span>
                                                            <span
                                                                className={`${styles.customerTierPillSm} ${styles[`customerTier_${rowBadge.tierKey}`]
                                                                    }`}
                                                            >
                                                                {rowBadge.shortLabel}
                                                            </span>
                                                        </div>
                                                        <a
                                                            href={`mailto:${order.customer?.email || order.metadata?.customer_email}`}
                                                            className={styles.tableLink}
                                                            onClick={e => e.stopPropagation()}
                                                        >
                                                            {order.customer?.email || order.metadata?.customer_email}
                                                        </a>
                                                        {(order.customer?.phone || order.metadata?.customer_phone) && (
                                                            <div>
                                                                <a
                                                                    href={`tel:${(order.customer?.phone || order.metadata?.customer_phone)?.replace(/\D/g, '')}`}
                                                                    className={styles.tableLink}
                                                                    onClick={e => e.stopPropagation()}
                                                                >
                                                                    📞{' '}
                                                                    {order.customer?.phone ||
                                                                        order.metadata?.customer_phone}
                                                                </a>
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td>
                                                        <div className={styles.datePrimary}>
                                                            {formatAdminDate(order.createdAt)}
                                                        </div>
                                                        <div className={styles.dateSecondary}>
                                                            {order.pickupTime
                                                                ? `Pickup: ${order.pickupTime}`
                                                                : formatAdminTime(order.createdAt)}
                                                        </div>
                                                    </td>
                                                    <td>{order.items?.length || 0} items</td>
                                                    <td>{formatCurrency((order.total || 0) / 100)}</td>
                                                    <td onClick={e => e.stopPropagation()}>
                                                        <select
                                                            aria-label={`Status for order ${order.orderNumber}`}
                                                            value={order.status || 'pending'}
                                                            onChange={e =>
                                                                handleStatusChange(order._id, e.target.value, true)
                                                            }
                                                            className={`${styles.statusDropdown} ${styles[`status_${order.status || 'pending'}`]
                                                                }`}
                                                        >
                                                            <option value="pending">Pending (Unpaid)</option>
                                                            <option value="paid">Placed (Paid)</option>
                                                            <option value="processing">On the Block (Cutting)</option>
                                                            <option value="ready_paid">Ready (Paid)</option>
                                                            <option value="ready_pending">Ready (Unpaid)</option>
                                                            <option value="completed">Completed</option>
                                                            <option value="no_show">No-Show (Unclaimed)</option>
                                                            <option value="cancelled">Cancelled</option>
                                                        </select>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            <Pagination
                                currentPage={orderPage}
                                totalPages={totalOrderPages}
                                onPageChange={setOrderPage}
                            />
                        </>
                    ) : activeTab === 'users' ? (
                        <div className={styles.tabPanelInner}>
                            <div className={styles.filterContainer}>
                                <div className={styles.searchInputWrapper}>
                                    <input
                                        type="text"
                                        placeholder="Search customers by name, email, or phone..."
                                        value={customerSearchQuery}
                                        onChange={e => {
                                            setCustomerSearchQuery(e.target.value);
                                            setCustomerSearchPage(1);
                                        }}
                                        className={styles.searchInput}
                                    />
                                </div>
                            </div>
                            <div className={styles.tableScrollArea}>
                                <table className={styles.table}>
                                    <thead>
                                        <tr>
                                            <th>Customer Info</th>
                                            <th>Account &amp; Activity</th>
                                            <th>Spend &amp; Shop</th>
                                            <th>Auth &amp; Marketing</th>
                                            <th>Alerts &amp; History</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {paginatedCustomers.length > 0 ? (
                                            paginatedCustomers.map(customer => {
                                                const ageStr = customer.firstDate
                                                    ? customer.firstDate.slice(0, 10)
                                                    : '—';
                                                const lastOrderStr =
                                                    customer.orders.length > 0 && customer.lastOrderDate
                                                        ? customer.lastOrderDate.slice(0, 10)
                                                        : null;
                                                return (
                                                    <tr key={customer._id}>
                                                        <td>
                                                            <div className={styles.tableCustomerRow}>
                                                                <span className={styles.customerNameCell}>
                                                                    {customer.spendBadge?.hasGoldStar && (
                                                                        <span className={styles.customerNameGoldStar}>
                                                                            ★{' '}
                                                                        </span>
                                                                    )}
                                                                    {customer.name}
                                                                </span>
                                                                {customer.spendBadge && (
                                                                    <span
                                                                        className={`${styles.customerTierPillSm} ${styles[`customerTier_${customer.spendBadge.tierKey}`]
                                                                            }`}
                                                                    >
                                                                        {customer.spendBadge.shortLabel}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className={styles.modalContactStack}>
                                                                <a
                                                                    href={`mailto:${customer.email}`}
                                                                    className={styles.tableLink}
                                                                >
                                                                    {customer.email}
                                                                </a>
                                                                {customer.phone && (
                                                                    <a
                                                                        href={`tel:${customer.phone}`}
                                                                        className={styles.tableLink}
                                                                    >
                                                                        📞 {customer.phone}
                                                                    </a>
                                                                )}
                                                            </div>
                                                        </td>
                                                        <td>
                                                            <span className={styles.customerAgeText}>
                                                                Since {ageStr}
                                                            </span>
                                                            <div className={styles.customerOrderCountSub}>
                                                                {lastOrderStr ? `Last order ${lastOrderStr}` : 'No orders yet'}
                                                            </div>
                                                        </td>
                                                        <td className={styles.customerSpendCell}>
                                                            {formatCurrency(customer.lifetimeSpend)}
                                                            <div className={styles.customerOrderCountSub}>
                                                                {customer.orders.length}{' '}
                                                                {customer.orders.length === 1 ? 'Order' : 'Orders'}
                                                                {customer.orders.length > 0
                                                                    ? ` · Avg ${formatCurrency(customer.avgOrderValue)}`
                                                                    : ''}
                                                            </div>
                                                            {customer.preferredShop && (
                                                                <div className={styles.customerOrderCountSub}>
                                                                    {customer.preferredShop === 'The Depot'
                                                                        ? '🚉 The Depot'
                                                                        : '🥩 Northfield Butcher Shop'}
                                                                </div>
                                                            )}
                                                        </td>
                                                        <td>
                                                            {customer.isRegistered ? (
                                                                <div className={styles.authStatusStack}>
                                                                    <span className={styles.memberBadge}>MEMBER</span>
                                                                    {customer.hasPassword ? (
                                                                        <span className={styles.passwordOkText}>
                                                                            ✓ Password Set
                                                                        </span>
                                                                    ) : (
                                                                        <span className={styles.passwordOkText}>
                                                                            ✓ Google Sign-In
                                                                        </span>
                                                                    )}
                                                                    <span
                                                                        className={
                                                                            customer.marketingEmailOptOut
                                                                                ? styles.passwordWarnText
                                                                                : customer.newsletter
                                                                                  ? styles.passwordOkText
                                                                                  : styles.customerOrderCountSub
                                                                        }
                                                                    >
                                                                        {customer.marketingEmailOptOut
                                                                            ? 'Opted Out'
                                                                            : customer.newsletter
                                                                              ? '✓ Newsletter'
                                                                              : 'Not Subscribed'}
                                                                    </span>
                                                                </div>
                                                            ) : (
                                                                <span className={styles.guestBadge}>GUEST</span>
                                                            )}
                                                        </td>
                                                        <td className={styles.itemHistoryCell}>
                                                            {(customer.activeRestockCount > 0 || customer.noShowCount > 0) && (
                                                                <div className={styles.tableCustomerRow}>
                                                                    {customer.activeRestockCount > 0 && (
                                                                        <span className={styles.customerOrderCountSub}>
                                                                            🔔 {customer.activeRestockCount} Restock{' '}
                                                                            {customer.activeRestockCount === 1 ? 'Alert' : 'Alerts'}
                                                                        </span>
                                                                    )}
                                                                    {customer.noShowCount > 0 && (
                                                                        <span className={styles.passwordWarnText}>
                                                                            ⚠ {customer.noShowCount} Prior{' '}
                                                                            {customer.noShowCount === 1 ? 'No-Show' : 'No-Shows'}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            )}
                                                            {customer.itemStrings && customer.itemStrings.length > 0 ? (
                                                                <>
                                                                    {customer.itemStrings.slice(0, 3).join(', ')}
                                                                    {customer.itemStrings.length > 3 ? '...' : ''}
                                                                </>
                                                            ) : (
                                                                customer.activeRestockCount === 0 &&
                                                                customer.noShowCount === 0 && (
                                                                    <span className={styles.customerOrderCountSub}>—</span>
                                                                )
                                                            )}
                                                        </td>
                                                    </tr>
                                                );
                                            })
                                        ) : (
                                            <tr>
                                                <td colSpan={5} className={styles.emptyTableCell}>
                                                    No customers found.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                            <Pagination
                                currentPage={customerSearchPage}
                                totalPages={totalPages}
                                onPageChange={setCustomerSearchPage}
                            />
                        </div>
                    ) : (
                        <div className={styles.tabPanelInner}>
                            <div className={styles.tableScrollArea}>
                                <table className={styles.table}>
                                    <thead>
                                        <tr>
                                            <th>Date Submitted</th>
                                            <th>Requested Item</th>
                                            <th>Qty</th>
                                            <th>Store</th>
                                            <th>Customer Contact</th>
                                            <th>Status</th>
                                            <th className={styles.alignRight}>Action</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {restocks.length > 0 ? (
                                            restocks.map(r => {
                                                const isNotified = r.status === 'notified';
                                                return (
                                                    <tr key={r._id}>
                                                        <td>{formatAdminDate(r.createdAt)}</td>
                                                        <td>
                                                            <strong>{r.item}</strong>
                                                        </td>
                                                        <td>{r.qty}</td>
                                                        <td>
                                                            <span
                                                                className={
                                                                    r.store === 'depot'
                                                                        ? styles.storePillDepot
                                                                        : styles.storePillButcher
                                                                }
                                                            >
                                                                {r.store}
                                                            </span>
                                                        </td>
                                                        <td>
                                                            <div className={styles.customerNameCell}>
                                                                {r.customerName}
                                                            </div>
                                                            <div className={styles.dateSecondary}>
                                                                {r.contactType}: {r.contactValue || 'N/A'}
                                                                {r.customerEmail && r.customerEmail !== r.contactValue
                                                                    ? ` • ${r.customerEmail}`
                                                                    : ''}
                                                            </div>
                                                        </td>
                                                        <td>
                                                            <span
                                                                className={
                                                                    isNotified
                                                                        ? styles.restockStatusFilled
                                                                        : styles.restockStatusPending
                                                                }
                                                            >
                                                                {isNotified ? '✓ Filled & Emailed' : '⏳ Pending'}
                                                            </span>
                                                        </td>
                                                        <td className={styles.alignRight}>
                                                            <div className={styles.restockActionGroup}>
                                                                {!isNotified && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleFillRestock(r)}
                                                                        className={styles.fillRestockBtn}
                                                                    >
                                                                        ✓ Fill &amp; Notify
                                                                    </button>
                                                                )}
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleDeleteRestock(r._id)}
                                                                    className={styles.deleteRestockBtn}
                                                                >
                                                                    ✕ Remove
                                                                </button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                );
                                            })
                                        ) : (
                                            <tr>
                                                <td colSpan={7} className={styles.emptyTableCell}>
                                                    No restock requests yet.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {activeTab === 'orders' && expiredToInventoryOrders.length > 0 && (
                <div className={styles.inventoryArchiveNotice}>
                    <div className={styles.inventoryArchiveNoticeLeft}>
                        <span className={styles.inventoryArchivePill}>
                            📦 AUTO-ARCHIVED TO INVENTORY HISTORY (&gt;24H POST-PICKUP)
                        </span>
                        <p className={styles.inventoryArchiveText}>
                            <strong>
                                {expiredToInventoryOrders.length}{' '}
                                {expiredToInventoryOrders.length === 1 ? 'picked-up order' : 'picked-up orders'}
                            </strong>{' '}
                            ({expiredToInventoryOrders.map(o => `#${o.orderNumber} ${o.customer?.name || o.metadata?.customer_name || 'Guest'}`).join(' • ')}) expired after 1 day and moved to Inventory History so they are no longer shown on this active board.
                        </p>
                    </div>
                    <button
                        type="button"
                        className={styles.archiveGoInventoryBtn}
                        onClick={() => navigateTo('/admin/inventory?tab=purchases')}
                    >
                        🧾 Open Inventory History ({expiredToInventoryOrders.length}) →
                    </button>
                </div>
            )}

            {/* ── No-Show / Unclaimed Order Modal ── */}
            {noShowOrder && (() => {
                const orderDollars = (noShowOrder.total || 0) / 100;
                const depositInfo = getDepositSummary(orderDollars);
                const customerName =
                    noShowOrder.customer?.name || noShowOrder.metadata?.customer_name || 'Guest';
                const customerEmail =
                    noShowOrder.customer?.email || noShowOrder.metadata?.customer_email || '';
                const customerPhone =
                    noShowOrder.customer?.phone || noShowOrder.metadata?.customer_phone || '';
                const priorStrikes = customerNoShowByEmail.get(customerEmail.toLowerCase()) || 0;
                return (
                    <dialog
                        open
                        className={styles.modalOverlay}
                        aria-label={`Handle unclaimed order ${noShowOrder.orderNumber}`}
                        onCancel={(e) => {
                            e.preventDefault();
                            setNoShowOrder(null);
                        }}
                    >
                        <div className={styles.modalContent}>
                            <div className={styles.modalHeader}>
                                <div>
                                    <h2 className={styles.modalTitle}>
                                        Unclaimed / No-Show — #{noShowOrder.orderNumber}
                                    </h2>
                                    <p className={styles.noShowModalSub}>
                                        {customerName}
                                        {customerPhone ? ` · ${customerPhone}` : ''}
                                        {priorStrikes > 0 ? ` · ⚠ ${priorStrikes} prior no-show` : ''}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    className={styles.modalClose}
                                    aria-label="Close modal"
                                    onClick={() => setNoShowOrder(null)}
                                >
                                    &times;
                                </button>
                            </div>

                            <div className={styles.noShowSection}>
                                <div className={styles.noShowSectionTitle}>1. Ping Customer Before Closing</div>
                                <p className={styles.noShowSectionDesc}>
                                    Sends a final pickup reminder via SMS &amp; email letting them know the parcel is waiting in the cold case.
                                </p>
                                <button
                                    type="button"
                                    className={styles.noShowRemindBtn}
                                    disabled={noShowBusy !== null || (!customerPhone && !customerEmail)}
                                    onClick={handleSendNoShowReminder}
                                >
                                    {noShowBusy === 'remind'
                                        ? 'Sending reminder…'
                                        : '📱 Send Closing Reminder (SMS + Email)'}
                                </button>
                                {noShowOrder.noShow?.reminderSentAt && (
                                    <div className={styles.noShowSentHint}>
                                        Last reminder sent at {formatAdminTime(noShowOrder.noShow.reminderSentAt)}
                                    </div>
                                )}
                                {noShowFeedback && (
                                    <div className={styles.noShowFeedbackMsg}>{noShowFeedback}</div>
                                )}
                            </div>

                            <div className={styles.noShowSection}>
                                <div className={styles.noShowSectionTitle}>2. Butcher Counter Credit</div>
                                <p className={styles.noShowSectionDesc}>
                                    {depositInfo.deposit > 0
                                        ? `Order total ~${formatCurrency(orderDollars)} — ${formatCurrency(depositInfo.deposit)} Butcher Counter Credit was collected upfront per Terms.`
                                        : `Order under $50 (~${formatCurrency(orderDollars)}) — card vaulted on file ($0 collected upfront).`}
                                </p>
                                <div className={styles.noShowChoiceGrid}>
                                    <button
                                        type="button"
                                        className={`${styles.noShowChoiceBtn} ${noShowFeeAction === 'credit_retained' ? styles.noShowChoiceBtnActive : ''}`}
                                        onClick={() => setNoShowFeeAction('credit_retained')}
                                    >
                                        <strong>
                                            {depositInfo.deposit > 0
                                                ? `Retain ${formatCurrency(depositInfo.deposit)} Credit`
                                                : 'Log Unclaimed Strike'}
                                        </strong>
                                        <span>Covers prep &amp; perishable loss</span>
                                    </button>
                                    <button
                                        type="button"
                                        className={`${styles.noShowChoiceBtn} ${noShowFeeAction === 'waived' ? styles.noShowChoiceBtnActive : ''}`}
                                        onClick={() => setNoShowFeeAction('waived')}
                                    >
                                        <strong>Waive / Hold Next Day</strong>
                                        <span>Goodwill exception (no forfeiture)</span>
                                    </button>
                                </div>
                            </div>

                            <div className={styles.noShowSection}>
                                <div className={styles.noShowSectionTitle}>3. Inventory Disposition</div>
                                <div className={styles.noShowChoiceGrid}>
                                    <button
                                        type="button"
                                        className={`${styles.noShowChoiceBtn} ${noShowDisposition === 'restocked' ? styles.noShowChoiceBtnActive : ''}`}
                                        onClick={() => setNoShowDisposition('restocked')}
                                    >
                                        <strong>Return to Cold Case (+Stock)</strong>
                                        <span>Adds qty back to Sanity inventory</span>
                                    </button>
                                    <button
                                        type="button"
                                        className={`${styles.noShowChoiceBtn} ${noShowDisposition === 'spoilage' ? styles.noShowChoiceBtnActive : ''}`}
                                        onClick={() => setNoShowDisposition('spoilage')}
                                    >
                                        <strong>Spoilage / Custom Cut Loss</strong>
                                        <span>Cannot be returned to retail case</span>
                                    </button>
                                </div>
                                <input
                                    type="text"
                                    className={styles.noShowNoteInput}
                                    placeholder="Optional staff note (e.g. called twice, no answer)..."
                                    value={noShowNote}
                                    onChange={(e) => setNoShowNote(e.target.value)}
                                />
                            </div>

                            <div className={styles.noShowFooter}>
                                <button
                                    type="button"
                                    className={styles.actionBtnSecondary}
                                    onClick={() => setNoShowOrder(null)}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    className={styles.noShowConfirmBtn}
                                    disabled={noShowBusy !== null}
                                    onClick={handleConfirmNoShow}
                                >
                                    {noShowBusy === 'confirm' ? 'Saving…' : '🚫 Confirm No-Show'}
                                </button>
                            </div>
                        </div>
                    </dialog>
                );
            })()}
        </main>
    );
}

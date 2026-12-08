'use client';
import React, { useState, useMemo, useEffect } from 'react';
import Image from 'next/image';
import { signOut, useSession } from 'next-auth/react';
import FireBorder from '@/components/TestimonialWall/FireBorder';
import styles from './dashboard.module.css';
import { usePageTransition } from '@/components/PageTransition';
import CutCollector from '@/components/dashboard/CutCollector';
import { ANIMAL_IDS, CUT_MAP_DATA, type AnimalId } from '@/data/cutMap';
import {
    calculateCutProgress,
} from '@/lib/cutCollector';
import { useCartCount } from '@/context/CartContext';
import RestockAlertsShowcase from './RestockAlertsShowcase';
import StandingOrdersSection from '@/components/StandingOrdersSection';
import ClaimCounterOrders from '@/components/ClaimCounterOrders';
import { computeOrderTax } from '@/lib/tax';
import { estimateStandardLb, getDepositSummary } from '@/app/online-orders/storefrontData';

const ANIMAL_REWARD_META: Record<AnimalId, { emoji: string; short: string }> = {
    beef: { emoji: '🐄', short: 'Beef' },
    pork: { emoji: '🐖', short: 'Pork' },
    chicken: { emoji: '🐓', short: 'Chicken' },
    lamb: { emoji: '🐑', short: 'Lamb' },
    veal: { emoji: '🐂', short: 'Veal' },
    turkey: { emoji: '🦃', short: 'Turkey' },
    duck: { emoji: '🦆', short: 'Duck' },
};

const ORDER_REWARD_MILESTONES = [1, 3, 5, 10, 25] as const;

interface OrderRewardTier {
    minOrders: number;
    title: string;
    badge: string;
    nextAt: number | null;
    perk: string;
}

const ORDER_REWARD_TIERS: readonly OrderRewardTier[] = [
    {
        minOrders: 0,
        title: 'Guild Initiate',
        badge: '🥩',
        nextAt: 1,
        perk: 'Place your 1st order to earn the Apprentice Butcher Seal',
    },
    {
        minOrders: 1,
        title: 'Apprentice',
        badge: '🔪',
        nextAt: 3,
        perk: 'Priority Counter Cut Queue Unlocked',
    },
    {
        minOrders: 3,
        title: 'Journeyman',
        badge: '🔥',
        nextAt: 5,
        perk: 'Early Access to Weekend Smokehouse Drops',
    },
    {
        minOrders: 5,
        title: 'Artisan Cutter',
        badge: '🏅',
        nextAt: 10,
        perk: 'Custom Thickness & Dry-Age Locker Priority',
    },
    {
        minOrders: 10,
        title: 'Pitmaster',
        badge: '👑',
        nextAt: 25,
        perk: 'VIP Holiday Roast Reservation & Reserve Cuts',
    },
    {
        minOrders: 25,
        title: 'Grand Butcher',
        badge: '🏆',
        nextAt: null,
        perk: 'Lifetime Hofherr Master Guild Honor',
    },
];

function getOrderRewardTier(orderCount: number): OrderRewardTier {
    let activeTier = ORDER_REWARD_TIERS[0];
    for (const tier of ORDER_REWARD_TIERS) {
        if (orderCount >= tier.minOrders) {
            activeTier = tier;
        }
    }
    return activeTier;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
    const rad = (angleDeg * Math.PI) / 180;
    return {
        x: cx + r * Math.cos(rad),
        y: cy + r * Math.sin(rad),
    };
}

function describeHaloArc(cx: number, cy: number, r: number, startAngleDeg: number, endAngleDeg: number): string {
    const start = polarToCartesian(cx, cy, r, startAngleDeg);
    const end = polarToCartesian(cx, cy, r, endAngleDeg);
    const largeArcFlag = endAngleDeg - startAngleDeg <= 180 ? '0' : '1';
    return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

const HALO_ARC_SEGMENTS: { animalId: AnimalId; d: string; index: number }[] = (() => {
    const startBase = 135;
    const totalSpan = 270;
    const gapDeg = 5;
    const count = ANIMAL_IDS.length; // 7
    const arcSpan = (totalSpan - gapDeg * (count - 1)) / count;
    return ANIMAL_IDS.map((animalId, index) => {
        const segStart = startBase + index * (arcSpan + gapDeg);
        const segEnd = segStart + arcSpan;
        return {
            animalId,
            index,
            d: describeHaloArc(110, 110, 80, segStart, segEnd),
        };
    });
})();

type TrackerStatus =
    | 'pending'
    | 'paid'
    | 'processing'
    | 'ready_paid'
    | 'ready_pending'
    | 'completed'
    | 'cancelled';

type TrackerStoreId = 'butcher' | 'depot';

const TRACKER_STATUS_OPTIONS: { value: TrackerStatus; label: string }[] = [
    { value: 'pending', label: 'Pending (pay at pickup)' },
    { value: 'paid', label: 'Order Placed (preparing)' },
    { value: 'processing', label: 'Cutting (On the Block)' },
    { value: 'ready_paid', label: 'Ready for Pickup' },
    { value: 'ready_pending', label: 'Ready (pickup counter)' },
    { value: 'completed', label: 'Picked Up (Completed)' },
    { value: 'cancelled', label: 'Cancelled' },
];

const TRACKER_STAGES = [
    {
        key: 'placed',
        stepNum: '01',
        short: 'Placed',
        stepName: 'Ticket Verified',
        stepDetail: 'Ticket printed at counter & queued for trimming.',
        title: 'Order Placed · In Butcher Queue',
        statuses: ['pending', 'paid'],
        etaText: 'In Queue',
        defaultStatus: 'paid' as TrackerStatus,
    },
    {
        key: 'prep',
        stepNum: '02',
        short: 'Cutting',
        stepName: 'On the Block',
        stepDetail: 'Hand-cut, weighed on scale & wrapped in kraft paper.',
        title: 'On the Block · Hand-Cutting & Wrapping',
        statuses: ['processing'],
        etaText: 'Being Cut',
        defaultStatus: 'processing' as TrackerStatus,
    },
    {
        key: 'ready',
        stepNum: '03',
        short: 'Ready',
        stepName: 'Ready for Pickup',
        stepDetail: 'Twine-tied parcel waiting in the cold case.',
        title: 'Ready for Pickup · Wrapped at Counter',
        statuses: ['ready_paid', 'ready_pending'],
        etaText: 'Ready Now',
        defaultStatus: 'ready_paid' as TrackerStatus,
    },
    {
        key: 'done',
        stepNum: '04',
        short: 'Picked Up',
        stepName: 'Picked Up',
        stepDetail: 'Picked up & logged in your Butcher Guide history.',
        title: 'Picked Up · Complete',
        statuses: ['completed'],
        etaText: 'Picked Up',
        defaultStatus: 'completed' as TrackerStatus,
    },
] as const;

const TRACKER_STORES: Record<TrackerStoreId, { name: string; address: string; mapsUrl: string }> = {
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

// Shop line customers call to change or cancel once an order is on the block.
const TRACKER_SHOP_PHONE = { label: '(847) 441-6328', href: 'tel:+18474416328' };

function parseItemPriceDollars(price?: number | string): number {
    if (typeof price === 'number' && Number.isFinite(price)) {
        return price;
    }
    if (typeof price === 'string') {
        const cleaned = parseFloat(price.replace(/[^0-9.]/g, ''));
        return Number.isFinite(cleaned) ? cleaned : 0;
    }
    return 0;
}

function getTrackerStageIndex(status: TrackerStatus): number {
    return TRACKER_STAGES.findIndex(s => (s.statuses as readonly string[]).includes(status));
}

function getTrackerStageMessage(status: TrackerStatus, storeName: string): string {
    switch (status) {
        case 'pending':
            return 'We have your ticket. A butcher will start on it shortly — see you at pickup.';
        case 'paid':
            return 'Order confirmed and your ticket is in the queue. A master butcher will start trimming shortly.';
        case 'processing':
            return 'Your order is on the block — being custom-cut, trimmed, and wrapped in butcher paper to order.';
        case 'ready_paid':
            return `Wrapped and waiting for you at ${storeName}. Just give your name or phone number at the counter.`;
        case 'ready_pending':
            return `Wrapped and waiting for you at ${storeName}. Ready at the pickup counter.`;
        case 'completed':
            return 'Picked up. Thanks for shopping with Hofherr Meat Co. — enjoy!';
        case 'cancelled':
            return 'This order was cancelled. Call the shop if you need assistance.';
    }
}

interface OrderItemData {
    name: string;
    price?: number | string;
    qty?: number;
    quantity?: number;
    estLb?: number;
    note?: string;
    desc?: string;
}

interface OrderData {
    _id: string;
    orderNumber: string;
    status?: string;
    total?: number;
    pickupTime?: string;
    weighedData?: {
        finalTotal?: number;
        subtotal?: number;
        groceryTax?: number;
        generalTax?: number;
    };
    consent?: {
        depositAmount?: number;
        maxTotalCapped?: number;
    };
    balancePayment?: {
        status?: string;
        finalTotalCents?: number;
        amountCents?: number;
    };
    createdAt: string;
    metadata?: {
        store_id?: string;
        pickup?: string;
        pickup_time?: string;
    };
    items: OrderItemData[];
}

interface SpecialData {
    _id: string;
    badge?: string;
    image?: string;
    title: string;
    description?: string;
    regularPrice?: string;
    salePrice?: string;
    savings?: string;
}

interface RestockRequestData {
    _id: string;
    customerName?: string;
    customerEmail?: string;
    contactType?: 'phone' | 'email' | string;
    contactValue?: string;
    contact?: string;
    item: string;
    price?: number | string;
    qty: number;
    store: 'butcher' | 'depot' | string;
    status?: 'pending' | 'notified' | string;
    createdAt?: string;
    timestamp?: string;
    notifiedAt?: string;
}

interface PreviousPurchaseItem {
    name: string;
    priceCents: number;
    priceFormatted: string;
    totalQty: number;
    lastOrderedAt: string;
    storeId: 'butcher' | 'depot';
    desc: string;
}

const CART_KEYS = {
    butcher: 'hofherr_cart_butcher',
    depot: 'hofherr_cart_depot',
    default: 'hofherr_cart',
} as const;

function writeStorage(key: string, value: unknown) {
    try {
        window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Ignore storage quota errors
    }
}

function formatPhone(val: string) {
    const d = (val || '').replace(/\D/g, '');
    if (d.length < 4) return d;
    if (d.length < 7) return `${d.slice(0, 3)}-${d.slice(3)}`;
    return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6, 10)}`;
}

function parsePriceToCents(price: number | string | undefined): number {
    if (typeof price === 'number') return price;
    if (typeof price === 'string') {
        const cleaned = parseFloat(price.replace(/[^0-9.]/g, ''));
        return Number.isNaN(cleaned) ? 0 : Math.round(cleaned * 100);
    }
    return 0;
}

function formatCents(cents: number): string {
    return `$${(cents / 100).toFixed(2)}`;
}

function StoreBadge({ storeId }: { storeId?: string }) {
    if (!storeId) return null;
    const isDepot = storeId === 'depot';
    return (
        <span
            className={`${styles.storeBadgeFloating} ${
                isDepot ? styles.storeTagDepot : styles.storeTagButcher
            }`}
        >
            {isDepot ? '🏪 The Depot' : '🥩 Butcher Shop'}
        </span>
    );
}

const AVATAR_OPTIONS = [
    '/assets/avatars/avatar-angus-bull.jpg',
    '/assets/avatars/avatar-berkshire-boar.jpg',
    '/assets/avatars/avatar-suffolk-ram.jpg',
    '/assets/avatars/avatar-heritage-rooster.jpg',
    '/assets/avatars/avatar-mallard-drake.jpg',
    '/assets/avatars/avatar-bronze-turkey.jpg',
    '/assets/avatars/avatar-red-stag.jpg',
    '/assets/avatars/avatar-alpine-goat.jpg',
    '/avatars/avator-cow.png',
    '/avatars/avator-pig.png',
    '/avatars/avator-chickin.png',
    '/avatars/avator-sheep.png',
];

const EMPTY_RESTOCK_REQUESTS: RestockRequestData[] = [];

export default function DashboardClient({
    userName,
    username = '',
    email,
    phone,
    address,
    initial,
    initialOrders,
    specials = [],
    avatar = '',
    birthday = '',
    newsletter = false,
    preferredPickupTime = '',
    bio = '',
    favoriteCut = '',
    initialRestockRequests = EMPTY_RESTOCK_REQUESTS,
}: {
    userName: string;
    username?: string;
    email: string;
    phone: string;
    address: string;
    initial: string;
    initialOrders: OrderData[];
    specials?: SpecialData[];
    avatar?: string;
    birthday?: string;
    newsletter?: boolean;
    preferredPickupTime?: string;
    bio?: string;
    favoriteCut?: string;
    memberSince?: string;
    initialRestockRequests?: RestockRequestData[];
}) {
    const { navigateTo } = usePageTransition();
    const { data: sessionData, update: updateSession } = useSession();
    const isAdmin = Boolean(sessionData?.user?.isAdmin);
    const handleLogout = async () => {
        document.cookie = 'hofherr_god_mode=; path=/; max-age=0; SameSite=Lax';
        await signOut({ callbackUrl: '/' });
    };

    // ── Profile state ──
    const [isEditing, setIsEditing] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [saveMessage, setSaveMessage] = useState('');
    const [editName, setEditName] = useState(userName);
    const [editEmail, setEditEmail] = useState(() => email);
    const [savedEmailOverride, setSavedEmailOverride] = useState<string | null>(null);
    const currentEmail = savedEmailOverride ?? email;
    const [editUsername, setEditUsername] = useState(username || '');
    const [displayUsername, setDisplayUsername] = useState(username || '');
    const [editBio, setEditBio] = useState(bio || '');
    const [displayBio, setDisplayBio] = useState(bio || '');
    const [editFavoriteCut, setEditFavoriteCut] = useState(favoriteCut || '');
    const [displayFavoriteCut, setDisplayFavoriteCut] = useState(favoriteCut || '');
    const [copiedProfileLink, setCopiedProfileLink] = useState(false);
    const [editPhone, setEditPhone] = useState(() => formatPhone(phone));
    const [editAddress, setEditAddress] = useState(address);
    const [editBirthday, setEditBirthday] = useState(birthday);
    const [editNewsletter, setEditNewsletter] = useState(newsletter);
    const [editPickupTime, setEditPickupTime] = useState(preferredPickupTime);
    const [displayName, setDisplayName] = useState(userName);
    const [displayPhone, setDisplayPhone] = useState(() => formatPhone(phone));
    const [displayAddress, setDisplayAddress] = useState(address);
    const [displayBirthday, setDisplayBirthday] = useState(birthday);
    const [displayNewsletter, setDisplayNewsletter] = useState(newsletter);
    const [displayPickupTime, setDisplayPickupTime] = useState(preferredPickupTime);
    const [avatarUrl, setAvatarUrl] = useState(avatar);
    const [editAvatar, setEditAvatar] = useState(avatar);
    const [isAvatarPickerOpen, setIsAvatarPickerOpen] = useState(false);

    useEffect(() => {
        try {
            if (avatar) {
                window.localStorage.setItem('hofherr_user_avatar_v1', avatar);
                window.dispatchEvent(
                    new CustomEvent('avatar-updated', { detail: { avatar } })
                );
            }
        } catch {
            // ignore storage errors
        }
    }, [avatar]);

    // ── Interaction state ──
    const [storeFilter, setStoreFilter] = useState<'all' | 'butcher' | 'depot'>('all');
    const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);
    const [verifiedOverlayState, setVerifiedOverlayState] = useState<'hidden' | 'showing' | 'fading'>('hidden');

    useEffect(() => {
        if (new URLSearchParams(window.location.search).get('verified') !== '1') return;
        window.history.replaceState(null, '', window.location.pathname);
        const showTimer = window.setTimeout(() => setVerifiedOverlayState('showing'), 0);
        const fadeTimer = window.setTimeout(() => setVerifiedOverlayState('fading'), 2000);
        const hideTimer = window.setTimeout(() => setVerifiedOverlayState('hidden'), 2450);
        return () => {
            window.clearTimeout(showTimer);
            window.clearTimeout(fadeTimer);
            window.clearTimeout(hideTimer);
        };
    }, []);

    // ── Restock Requests & Back-in-Stock Notifications ──
    const [restockRequests, setRestockRequests] = useState<RestockRequestData[]>(initialRestockRequests);
    const [restockNoticeBanner, setRestockNoticeBanner] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        const controller = new AbortController();
        const syncRestockRequests = async () => {
            if (!email) return;
            let serverItems: RestockRequestData[] = initialRestockRequests;
            try {
                const res = await fetch(
                    `/api/restock-request?email=${encodeURIComponent(email)}`,
                    { cache: 'no-store', signal: controller.signal }
                );
                if (cancelled) return;
                if (res.ok) {
                    const data = await res.json();
                    if (cancelled) return;
                    if (Array.isArray(data.requests)) {
                        serverItems = data.requests;
                    }
                }
            } catch {
                // fallback to initialRestockRequests
            }

            if (cancelled) return;

            const sortedList = [...serverItems].sort((a, b) => {
                if (a.status === 'notified' && b.status !== 'notified') return -1;
                if (b.status === 'notified' && a.status !== 'notified') return 1;
                return (
                    new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
                );
            });

            setRestockRequests(sortedList);
        };

        void syncRestockRequests();
        return () => {
            cancelled = true;
            controller.abort();
        };
    }, [email, initialRestockRequests]);

    const handleDismissRestockRequest = async (reqItem: RestockRequestData) => {
        const nextList = restockRequests.filter(
            r => !(r._id === reqItem._id || (r.item === reqItem.item && r.store === reqItem.store))
        );
        setRestockRequests(nextList);
        try {
            window.localStorage.setItem('hofherr_restock_requests', JSON.stringify(nextList));
        } catch {}

        if (reqItem._id && !reqItem._id.startsWith('local-')) {
            try {
                const res = await fetch(
                    `/api/restock-request?id=${encodeURIComponent(reqItem._id)}`,
                    { method: 'DELETE' }
                );
                if (!res.ok) {
                    console.error('Failed to delete restock request on server');
                }
            } catch {}
        }
    };

    // ── Live Order Tracker (synced with latest Sanity order + Admin status updates) ──
    const latestOrder = initialOrders[0] ?? null;
    const initialTrackerStatus = ((): TrackerStatus => {
        const s = latestOrder?.status;
        if (
            s === 'pending' ||
            s === 'paid' ||
            s === 'processing' ||
            s === 'ready_paid' ||
            s === 'ready_pending' ||
            s === 'completed' ||
            s === 'cancelled'
        ) {
            return s;
        }
        return 'paid';
    })();
    const [trackerStatus, setTrackerStatus] = useState<TrackerStatus>(initialTrackerStatus);
    const [trackerStore] = useState<TrackerStoreId>(
        latestOrder?.metadata?.store_id === 'depot' ? 'depot' : 'butcher'
    );
    // Holds the status the customer was at when they asked to cancel, so the
    // confirm prompt closes by itself if the order moves on to another step.
    const [trackerCancelConfirmFor, setTrackerCancelConfirmFor] = useState<TrackerStatus | null>(null);
    const [trackerCancelling, setTrackerCancelling] = useState(false);
    const [trackerActionError, setTrackerActionError] = useState<string | null>(null);
    const [curbsideVehicle, setCurbsideVehicle] = useState('');
    const [curbsideSubmitting, setCurbsideSubmitting] = useState(false);
    const [curbsideCheckedInAt, setCurbsideCheckedInAt] = useState<string | null>(null);

    const latestOrderNumber = latestOrder?.orderNumber ?? null;

    useEffect(() => {
        if (!latestOrderNumber) return;
        if (trackerStatus === 'completed' || trackerStatus === 'cancelled') return;

        let cancelled = false;
        const controller = new AbortController();
        const pollOrderStatus = async () => {
            if (cancelled || (typeof document !== 'undefined' && document.hidden)) return;
            try {
                const res = await fetch(
                    `/api/orders/status?order_number=${encodeURIComponent(latestOrderNumber)}`,
                    { cache: 'no-store', signal: controller.signal }
                );
                if (cancelled || !res.ok) return;
                const data = (await res.json()) as { found?: boolean; status?: TrackerStatus };
                if (cancelled) return;
                if (data.found && data.status) {
                    setTrackerStatus(data.status);
                }
            } catch {
                // Keep last known status on transient network hiccup or abort
            }
        };

        const intervalId = window.setInterval(pollOrderStatus, 15_000);
        const handleVisibility = () => {
            if (!document.hidden) void pollOrderStatus();
        };
        document.addEventListener('visibilitychange', handleVisibility);

        return () => {
            cancelled = true;
            controller.abort();
            window.clearInterval(intervalId);
            document.removeEventListener('visibilitychange', handleVisibility);
        };
    }, [latestOrderNumber, trackerStatus]);

    const trackerCancelled = trackerStatus === 'cancelled';
    const trackerActiveIndex = getTrackerStageIndex(trackerStatus);
    const trackerActiveStage = trackerActiveIndex >= 0 ? TRACKER_STAGES[trackerActiveIndex] : null;
    const trackerStoreInfo = TRACKER_STORES[trackerStore];
    const rawPickup =
        initialOrders[0]?.pickupTime ||
        initialOrders[0]?.metadata?.pickup_time ||
        initialOrders[0]?.metadata?.pickup ||
        '';
    const pickupTimePart = /[·•]/.test(rawPickup)
        ? rawPickup.split(/[·•]/).pop()?.replace(/\s*window$/i, '').trim()
        : rawPickup.replace(/\s*window$/i, '').trim();
    const activePickupWindow = pickupTimePart || 'Scheduled at checkout';
    const trackerEtaLabel =
        trackerCancelled
            ? 'Status'
            : trackerActiveStage?.key === 'ready' || trackerActiveStage?.key === 'done'
              ? 'Pickup Status'
              : 'Scheduled Pickup';
    const trackerEtaValue = trackerCancelled
        ? 'Cancelled'
        : trackerActiveStage?.key === 'ready' || trackerActiveStage?.key === 'done'
          ? trackerActiveStage.etaText
          : activePickupWindow;

    const trackerCanSelfCancel = !trackerCancelled && trackerActiveStage?.key === 'placed';
    const trackerCancelConfirmOpen = trackerCanSelfCancel && trackerCancelConfirmFor === trackerStatus;

    const handleCancelTrackerOrder = async () => {
        if (trackerCancelling || !latestOrder) return;
        setTrackerCancelling(true);
        setTrackerActionError(null);
        try {
            const res = await fetch('/api/orders/self-cancel', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    orderId: latestOrder._id,
                    orderNumber: latestOrder.orderNumber,
                }),
            });
            if (!res.ok) {
                const errData = (await res.json().catch(() => ({}))) as { error?: string };
                setTrackerActionError(errData.error || 'Could not cancel order online. Please call (847) 441-MEAT.');
                setTrackerCancelConfirmFor(null);
                return;
            }
            setTrackerCancelConfirmFor(null);
            setTrackerStatus('cancelled');
        } catch {
            setTrackerActionError('Network error — please call (847) 441-MEAT to cancel.');
        } finally {
            setTrackerCancelling(false);
        }
    };

    const handleCurbsideCheckIn = async () => {
        if (curbsideSubmitting || !latestOrder) return;
        setCurbsideSubmitting(true);
        setTrackerActionError(null);
        try {
            const res = await fetch('/api/orders/curbside-checkin', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    orderId: latestOrder._id,
                    orderNumber: latestOrder.orderNumber,
                    vehicle: curbsideVehicle.trim(),
                }),
            });
            if (!res.ok) {
                const errData = (await res.json().catch(() => ({}))) as { error?: string };
                setTrackerActionError(errData.error || 'Could not check in. Please call (847) 441-MEAT from the lot.');
                return;
            }
            const data = (await res.json().catch(() => ({}))) as { arrivedAt?: string };
            const d = new Date(data.arrivedAt || Date.now());
            const h = d.getHours();
            const m = String(d.getMinutes()).padStart(2, '0');
            const period = h >= 12 ? 'PM' : 'AM';
            const h12 = h % 12 === 0 ? 12 : h % 12;
            setCurbsideCheckedInAt(`${h12}:${m} ${period}`);
        } catch {
            setTrackerActionError('Network error — please call (847) 441-MEAT from the lot.');
        } finally {
            setCurbsideSubmitting(false);
        }
    };

    const effectiveOrders = initialOrders;
    const effectiveRestocks = restockRequests;
    const effectiveDisplayPhone = displayPhone;

    // ── Computed stats & Previous Purchases catalog ──
    const totalCutsOrdered = effectiveOrders.reduce(
        (acc, o) => acc + (o.items || []).reduce((sum, i) => sum + (i.qty || i.quantity || 1), 0),
        0
    );

    const storeCounts = { butcher: 0, depot: 0 };
    effectiveOrders.forEach(o => {
        if (o.metadata?.store_id === 'depot') storeCounts.depot++;
        else storeCounts.butcher++;
    });
    const favoriteStore = storeCounts.depot > storeCounts.butcher ? 'depot' : 'butcher';

    const previousPurchases = useMemo<PreviousPurchaseItem[]>(() => {
        const map = new Map<string, PreviousPurchaseItem>();
        for (const order of effectiveOrders) {
            const storeId: 'butcher' | 'depot' =
                order.metadata?.store_id === 'depot' ? 'depot' : 'butcher';
            for (const item of order.items || []) {
                const qty = item.qty || item.quantity || 1;
                const priceCents = parsePriceToCents(item.price);
                const existing = map.get(item.name);
                if (existing) {
                    existing.totalQty += qty;
                    if (new Date(order.createdAt).getTime() > new Date(existing.lastOrderedAt).getTime()) {
                        existing.lastOrderedAt = order.createdAt;
                    }
                } else {
                    map.set(item.name, {
                        name: item.name,
                        priceCents,
                        priceFormatted: formatCents(priceCents),
                        totalQty: qty,
                        lastOrderedAt: order.createdAt,
                        storeId,
                        desc: item.desc || '',
                    });
                }
            }
        }
        return Array.from(map.values()).sort((a, b) => b.totalQty - a.totalQty);
    }, [effectiveOrders]);

    const signatureCut = previousPurchases[0] || null;
    const lastOrder = effectiveOrders[0] || null;

    const filteredOrders = useMemo(
        () =>
            storeFilter === 'all'
                ? effectiveOrders
                : effectiveOrders.filter(o => o.metadata?.store_id === storeFilter),
        [effectiveOrders, storeFilter]
    );

    // ── Handlers ──
    const formatDate = (dateStr: string) => {
        const d = new Date(dateStr);
        const iso = d.toISOString();
        return `${iso.slice(0, 10)} at ${iso.slice(11, 16)} UTC`;
    };
    const formatDateShort = (dateStr: string) => {
        const d = new Date(dateStr);
        return d.toISOString().slice(0, 10);
    };

    const handleCopyOrderId = (orderNumber: string) => {
        navigator.clipboard.writeText(orderNumber).catch(() => {});
        setCopiedOrderId(orderNumber);
        setTimeout(() => setCopiedOrderId(null), 2000);
    };

    const { items: liveCartItems, setCount: setGlobalCartCount, openCart } = useCartCount();

    const handleReorder = (order: OrderData) => {
        const cartItems = (order.items || []).map(item => ({
            name: item.name,
            price: formatCents(parsePriceToCents(item.price)),
            qty: item.qty || item.quantity || 1,
            note: item.note || '',
            desc: item.desc || '',
        }));
        const storeId = order.metadata?.store_id;
        if (storeId === 'butcher') writeStorage(CART_KEYS.butcher, cartItems);
        else if (storeId === 'depot') writeStorage(CART_KEYS.depot, cartItems);
        if (storeId) {
            try {
                window.localStorage.setItem('hofherr_active_store', storeId);
            } catch {}
        }
        writeStorage(CART_KEYS.default, cartItems);
        setGlobalCartCount(cartItems.reduce((sum, i) => sum + i.qty, 0));
        openCart();
    };

    const handleBuySingleItemAgain = (
        item: { name: string; price?: number | string; desc?: string; note?: string },
        storeId: 'butcher' | 'depot' = favoriteStore
    ) => {
        const cartItem = {
            name: item.name,
            price: formatCents(parsePriceToCents(item.price)),
            qty: 1,
            note: item.note || '',
            desc: item.desc || '',
        };
        const targetKey = storeId === 'depot' ? CART_KEYS.depot : CART_KEYS.butcher;
        writeStorage(targetKey, [cartItem]);
        writeStorage(CART_KEYS.default, [cartItem]);
        try {
            window.localStorage.setItem('hofherr_active_store', storeId);
        } catch {}
        setGlobalCartCount(1);
        openCart();
    };

    const handleSaveProfile = async () => {
        setIsSaving(true);
        setSaveMessage('');
        try {
            const res = await fetch('/api/profile', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: editName,
                    email: editEmail,
                    username: editUsername,
                    bio: editBio,
                    favoriteCut: editFavoriteCut,
                    phone: editPhone,
                    address: editAddress,
                    avatar: editAvatar,
                    birthday: editBirthday,
                    newsletter: editNewsletter,
                    preferredPickupTime: editPickupTime,
                }),
            });
            const data = await res.json();
            if (res.ok) {
                setDisplayName(editName);
                setSavedEmailOverride(editEmail.toLowerCase().trim());
                if (data.updated?.username) {
                    setDisplayUsername(data.updated.username);
                    setEditUsername(data.updated.username);
                }
                setDisplayBio(editBio);
                setDisplayFavoriteCut(editFavoriteCut);
                setDisplayPhone(editPhone);
                setDisplayAddress(editAddress);
                setAvatarUrl(editAvatar);
                setDisplayBirthday(editBirthday);
                setDisplayNewsletter(editNewsletter);
                setDisplayPickupTime(editPickupTime);
                await updateSession({
                    user: { name: editName, email: editEmail.toLowerCase().trim(), phone: editPhone, avatar: editAvatar },
                });
                window.dispatchEvent(new CustomEvent('avatar-updated', { detail: { avatar: editAvatar } }));
                setIsEditing(false);
                setSaveMessage('Profile saved successfully');
                setTimeout(() => setSaveMessage(''), 3000);
            } else {
                setSaveMessage(data.error || 'Failed to save profile. Please try again.');
            }
        } catch {
            setSaveMessage('Something went wrong while saving.');
        } finally {
            setIsSaving(false);
        }
    };

    const handleToggleNewsletterDirect = async () => {
        const nextVal = !displayNewsletter;
        setDisplayNewsletter(nextVal);
        setEditNewsletter(nextVal);
        try {
            const res = await fetch('/api/profile', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ newsletter: nextVal }),
            });
            if (!res.ok) {
                console.error('Failed to update newsletter preference');
            }
        } catch {
            // Keep optimistic state in demo mode
        }
    };

    const handleCancelEdit = () => {
        setEditName(displayName);
        setEditEmail(currentEmail);
        setEditUsername(displayUsername);
        setEditBio(displayBio);
        setEditFavoriteCut(displayFavoriteCut);
        setEditPhone(displayPhone);
        setEditAddress(displayAddress);
        setEditAvatar(avatarUrl);
        setEditBirthday(displayBirthday);
        setEditNewsletter(displayNewsletter);
        setEditPickupTime(displayPickupTime);
        setSaveMessage('');
        setIsEditing(false);
    };

    const effectiveOrdersForRewards = useMemo(() => {
        const merged = [...effectiveOrders];
        if (liveCartItems.length > 0) {
            merged.push({
                _id: 'live-cart-reward-preview',
                orderNumber: 'LIVE-CART-BAG',
                status: 'completed',
                createdAt: new Date().toISOString(),
                items: liveCartItems.map(item => ({ name: item.name, qty: item.qty })),
            });
        }
        return merged;
    }, [effectiveOrders, liveCartItems]);

    const cutProgress = useMemo(
        () => calculateCutProgress(effectiveOrdersForRewards),
        [effectiveOrdersForRewards]
    );

    const completedAnimalsCount = useMemo(
        () => ANIMAL_IDS.filter(id => cutProgress.animals[id]?.isComplete).length,
        [cutProgress]
    );

    const totalRewardOrders = Math.max(effectiveOrders.length, cutProgress.qualifyingOrderCount);
    const activeOrderTier = getOrderRewardTier(totalRewardOrders);
    const orderMilestoneProgressPct = activeOrderTier.nextAt
        ? Math.min(100, Math.round((totalRewardOrders / activeOrderTier.nextAt) * 100))
        : 100;

    const handleSelectAnimalFromProfile = (animalId: AnimalId) => {
        window.dispatchEvent(new CustomEvent('select-cut-animal', { detail: { animalId } }));
        const chartEl = document.getElementById('cut-collection');
        if (chartEl) {
            chartEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    };

    const activeAvatar = isEditing ? editAvatar : avatarUrl;

    return (
        <div className={styles.dashboardContainer}>
            {verifiedOverlayState !== 'hidden' && (
                <div
                    className={`${styles.verifiedOverlay} ${
                        verifiedOverlayState === 'fading' ? styles.verifiedOverlayOut : ''
                    }`}
                    role="status"
                    aria-live="polite"
                >
                    <div className={styles.verifiedCard}>
                        <FireBorder active radius={20} />
                        <div className={styles.verifiedSealWrap}>
                            <Image
                                src="/assets/identity/hofherr-stamp-circular-crimson.svg"
                                alt="Hofherr Meat Co. Northfield Seal"
                                width={88}
                                height={88}
                                priority
                                className={styles.verifiedSealImg}
                            />
                            <span className={styles.verifiedCheckBadge} aria-hidden="true">
                                ✓
                            </span>
                        </div>
                        <div className={styles.verifiedTitle}>
                            EMAIL <em>VERIFIED!</em>
                        </div>
                    </div>
                </div>
            )}
            <main className={`container ${styles.mainCanvas}`}>
                {/* ── Profile & Order History (At the Top of the Page) ── */}
                <div className={styles.contentGrid}>
                    {/* ── Left Column ── */}
                    <div className={styles.sideColumn}>
                        {/* ── Profile Hero Card ── */}
                        <div className={styles.dashProfileCard}>
                            <div
                                className={`${styles.dashAvatarShowcase} ${
                                    completedAnimalsCount === ANIMAL_IDS.length
                                        ? styles.dashAvatarShowcaseAllComplete
                                        : ''
                                }`}
                            >
                                {/* 7-Animal Segmented Mastery Halo Ring */}
                                <svg
                                    className={styles.dashAvatarHaloSvg}
                                    viewBox="0 0 220 220"
                                    aria-hidden="true"
                                >
                                    {HALO_ARC_SEGMENTS.map(({ animalId, d }) => {
                                        const animalProg = cutProgress.animals[animalId];
                                        const isComplete = animalProg?.isComplete;
                                        const hasParts = (animalProg?.collectedCount || 0) > 0;
                                        return (
                                            <g key={animalId}>
                                                <path
                                                    d={d}
                                                    className={styles.dashHaloTrackArc}
                                                />
                                                {hasParts && (
                                                    <path
                                                        d={d}
                                                        pathLength={100}
                                                        strokeDasharray={`${animalProg.percent} 100`}
                                                        className={`${styles.dashHaloFillArc} ${
                                                            isComplete
                                                                ? styles.dashHaloFillArcComplete
                                                                : styles.dashHaloFillArcPartial
                                                        }`}
                                                    />
                                                )}
                                            </g>
                                        );
                                    })}
                                </svg>

                                {/* 7 Orbital Animal Part Completion Badges */}
                                {HALO_ARC_SEGMENTS.map(({ animalId, index }) => {
                                    const animalProg = cutProgress.animals[animalId];
                                    const animalDef = CUT_MAP_DATA[animalId];
                                    const meta = ANIMAL_REWARD_META[animalId];
                                    const isComplete = animalProg.isComplete;
                                    const hasParts = animalProg.collectedCount > 0;
                                    const posClass = styles[`dashOrbitalPos${index}`] || '';
                                    const stateClass = isComplete
                                        ? styles.dashOrbitalComplete
                                        : hasParts
                                          ? styles.dashOrbitalPartial
                                          : styles.dashOrbitalEmpty;

                                    return (
                                        <button
                                            key={animalId}
                                            type="button"
                                            className={`${styles.dashOrbitalBadge} ${posClass} ${stateClass}`}
                                            onClick={() => handleSelectAnimalFromProfile(animalId)}
                                            aria-label={`${animalDef.name}: ${animalProg.collectedCount} of ${animalProg.totalCount} parts collected (${animalProg.percent}%). Click to view chart.`}
                                            title={`${animalDef.name}: ${animalProg.collectedCount}/${animalProg.totalCount} parts (${animalProg.percent}%)`}
                                        >
                                            <span className={styles.dashOrbitalEmoji} aria-hidden="true">
                                                {meta.emoji}
                                            </span>
                                            <span className={styles.dashOrbitalCount}>
                                                {isComplete
                                                    ? '✓'
                                                    : `${animalProg.collectedCount}/${animalProg.totalCount}`}
                                            </span>
                                            <span className={styles.dashOrbitalTooltip} role="tooltip">
                                                <strong>{animalDef.name}</strong> ·{' '}
                                                {isComplete
                                                    ? 'All Parts Mastered! ★'
                                                    : `${animalProg.collectedCount}/${animalProg.totalCount} Parts (${animalProg.percent}%)`}
                                            </span>
                                        </button>
                                    );
                                })}

                                {/* Inner Circular Avatar Frame */}
                                <div className={styles.dashAvatarFrame}>
                                    {activeAvatar ? (
                                        <img
                                            src={activeAvatar}
                                            alt={displayName}
                                            className={styles.dashAvatarImg}
                                        />
                                    ) : (
                                        <div className={styles.dashAvatarFallback}>{initial}</div>
                                    )}
                                    <button
                                        type="button"
                                        className={styles.dashAvatarEditBtn}
                                        aria-expanded={isAvatarPickerOpen}
                                        aria-label={isAvatarPickerOpen ? 'Close avatar picker' : 'Change avatar'}
                                        title={isAvatarPickerOpen ? 'Close avatar picker' : 'Change avatar'}
                                        onClick={() => setIsAvatarPickerOpen(prev => !prev)}
                                    >
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                            <path d="M12 20h9" />
                                            <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                                        </svg>
                                    </button>
                                </div>
                            </div>

                            {isAvatarPickerOpen && (
                                <div className={styles.avatarPicker}>
                                    <p className={`${styles.infoLabel} ${styles.avatarPickerLabel}`}>
                                        Choose your butcher avatar
                                    </p>
                                    <div className={styles.avatarGrid}>
                                        {AVATAR_OPTIONS.map(src => (
                                            <button
                                                key={src}
                                                type="button"
                                                className={`${styles.avatarOption} ${activeAvatar === src ? styles.avatarOptionActive : ''}`}
                                                onClick={() => {
                                                    setEditAvatar(src);
                                                    setAvatarUrl(src);
                                                    try {
                                                        window.localStorage.setItem('hofherr_user_avatar_v1', src);
                                                    } catch {}
                                                    window.dispatchEvent(new CustomEvent('avatar-updated', { detail: { avatar: src } }));
                                                    updateSession({ user: { avatar: src } }).catch(() => {});
                                                    fetch('/api/profile', {
                                                        method: 'PATCH',
                                                        headers: { 'Content-Type': 'application/json' },
                                                        body: JSON.stringify({ avatar: src }),
                                                    }).catch(() => {});
                                                }}
                                            >
                                                <img src={src} alt="" />
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <h1 className={styles.dashProfileName}>{displayName}</h1>

                            <div className={styles.dashTextActionRow}>
                                {!isEditing && (
                                    <>
                                        <button
                                            type="button"
                                            onClick={() => setIsEditing(true)}
                                            className={styles.dashTextActionBtn}
                                        >
                                            Edit
                                        </button>
                                        <span className={styles.dashTextActionSep} aria-hidden="true">·</span>
                                    </>
                                )}
                                {isAdmin && (
                                    <>
                                        <button
                                            type="button"
                                            onClick={() => navigateTo('/admin-dashboard/admin')}
                                            className={styles.dashTextActionBtn}
                                        >
                                            Admin Console
                                        </button>
                                        <span className={styles.dashTextActionSep} aria-hidden="true">·</span>
                                    </>
                                )}
                                <button
                                    type="button"
                                    onClick={handleLogout}
                                    className={`${styles.dashTextActionBtn} ${styles.dashTextActionBtnDanger}`}
                                >
                                    Sign Out
                                </button>
                            </div>

                            <div className={styles.dashHandleRow}>
                                <span className={styles.dashHandleBadge}>{currentEmail}</span>
                                {effectiveDisplayPhone ? (
                                    <span className={styles.dashHandleBadge}>{formatPhone(effectiveDisplayPhone)}</span>
                                ) : (
                                    <button
                                        type="button"
                                        className={styles.dashAddPhoneBtn}
                                        onClick={() => {
                                            setIsEditing(true);
                                            window.setTimeout(
                                                () => document.getElementById('dash-edit-phone')?.focus(),
                                                60
                                            );
                                        }}
                                    >
                                        + Add mobile for pickup SMS
                                    </button>
                                )}
                                {isAdmin && <span className={styles.dashAdminBadge}>👑 Master Admin</span>}
                            </div>

                            {/* Edit Profile Form (shown only when editing) */}
                            {isEditing && (
                                <div className={styles.dashRewardPanel}>
                                    <div className={styles.dashContactDetailsSection}>
                                        <div className={styles.dashMergedDetailsStack}>
                                            <div className={styles.infoItem}>
                                                <label htmlFor="dash-edit-name" className={styles.infoLabel}>
                                                    Full Name
                                                </label>
                                                <input
                                                    id="dash-edit-name"
                                                    className={styles.editInput}
                                                    value={editName}
                                                    onChange={e => setEditName(e.target.value)}
                                                    placeholder="Your name"
                                                />
                                            </div>
                                            <div className={styles.infoItem}>
                                                <label htmlFor="dash-edit-email" className={styles.infoLabel}>
                                                    Email Address
                                                </label>
                                                <input
                                                    id="dash-edit-email"
                                                    type="email"
                                                    className={styles.editInput}
                                                    value={editEmail}
                                                    onChange={e => setEditEmail(e.target.value)}
                                                    placeholder="you@example.com"
                                                />
                                            </div>
                                            <div className={styles.infoItem}>
                                                <label htmlFor="dash-edit-phone" className={styles.infoLabel}>
                                                    Primary Phone
                                                </label>
                                                <input
                                                    id="dash-edit-phone"
                                                    className={styles.editInput}
                                                    value={editPhone}
                                                    onChange={e => setEditPhone(formatPhone(e.target.value))}
                                                    placeholder="555-555-5555"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {isEditing && (
                                <div className={styles.dashActionRow}>
                                    <button
                                        type="button"
                                        onClick={handleCancelEdit}
                                        className={styles.dashCancelBtn}
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleSaveProfile}
                                        className={styles.dashSaveBtn}
                                        disabled={isSaving}
                                    >
                                        {isSaving ? 'Saving…' : 'Save Changes'}
                                    </button>
                                </div>
                            )}

                            {saveMessage && <p className={styles.statTrend}>{saveMessage}</p>}
                        </div>

                        {/* ── Gift Card ── */}
                        <div className={`${styles.giftCardCard} ${styles.giftCardTopOffset}`}>
                            <img
                                src="/assets/packaging/hofherr-gift-cards-duo.png"
                                alt="Hofherr Meat Co. physical gift cards"
                                className={styles.giftCardFloatingImg}
                            />
                            <span className={`${styles.statLabel} ${styles.giftCardLabel}`}>
                                Share the Tradition
                            </span>
                            <div className={styles.giftCardBody}>
                                <h3 className={styles.giftCardHeading}>Hofherr Gift Cards</h3>
                                <p className={styles.giftCardDesc}>
                                    Give the gift of premium cuts to friends and family.
                                </p>
                            </div>
                            <a
                                href="https://www.giftly.com/gift-card/hofherr-meat-northfield"
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`${styles.giftCardBtn} ${styles.giftCardLinkBlock}`}
                            >
                                Send a Giftly Card
                            </a>
                        </div>
                    </div>

                    {/* ── Right Column ── */}
                    <div className={styles.mainColumn}>
                        {effectiveOrders.length === 0 ? (
                            <section className={styles.freshEmptyCard} aria-labelledby="fresh-welcome-heading">
                                <h2 id="fresh-welcome-heading" className={styles.freshEmptyTitle}>
                                    Welcome to the Counter, {displayName.split(' ')[0]}
                                </h2>
                                <p className={styles.freshEmptySub}>
                                    You haven&apos;t placed your first order yet. Start with hand-cut USDA Prime steaks
                                    from The Butcher Shop in Northfield or hot Italian beef and smoked meats from The
                                    Depot in Winnetka — your live order tracker, restock alerts, and butcher cut map
                                    will come alive as soon as you order.
                                </p>
                                <div className={styles.freshEmptyActions}>
                                    <button
                                        type="button"
                                        onClick={() => navigateTo('/online-orders?store=butcher')}
                                        className={styles.freshBtnButcher}
                                    >
                                        Shop The Butcher Shop
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => navigateTo('/online-orders?store=depot')}
                                        className={styles.freshBtnDepot}
                                    >
                                        Shop The Depot
                                    </button>
                                </div>
                                <div className={styles.freshEmptySteps}>
                                    <div className={styles.freshStepItem}>
                                        <span className={styles.freshStepNum}>01 · Hand-Cut</span>
                                        <span className={styles.freshStepTitle}>Weighed on Our Scale</span>
                                        <span className={styles.freshStepDesc}>
                                            Custom cuts are trimmed to your exact thickness and weighed before pickup.
                                        </span>
                                    </div>
                                    <div className={styles.freshStepItem}>
                                        <span className={styles.freshStepNum}>02 · Live Updates</span>
                                        <span className={styles.freshStepTitle}>Block-to-Counter Tracker</span>
                                        <span className={styles.freshStepDesc}>
                                            Follow your ticket from Placed to Cutting to Ready right here.
                                        </span>
                                    </div>
                                    <div className={styles.freshStepItem}>
                                        <span className={styles.freshStepNum}>03 · Cut Collector</span>
                                        <span className={styles.freshStepTitle}>Unlock All 7 Animals</span>
                                        <span className={styles.freshStepDesc}>
                                            Every cut you order lights up your interactive butcher chart below.
                                        </span>
                                    </div>
                                </div>
                            </section>
                        ) : (
                        <>
                        {/* ── Active Order Tracker ── */}
                        <section
                            className={`${styles.liveTrackerCard} ${
                                trackerCancelled ? styles.liveTrackerCancelled : ''
                            } ${
                                trackerStatus === 'ready_paid' ||
                                trackerStatus === 'ready_pending' ||
                                trackerStatus === 'completed'
                                    ? styles.liveTrackerCardGreen
                                    : ''
                            }`}
                            aria-labelledby="live-tracker-heading"
                        >
                            <div className={styles.liveTrackerTop}>
                                <div>
                                    <div className={styles.liveTrackerKickerRow}>
                                        <span
                                            className={`${styles.liveTrackerPulseDot} ${
                                                trackerStatus === 'ready_paid' ||
                                                trackerStatus === 'ready_pending' ||
                                                trackerStatus === 'completed'
                                                    ? styles.liveTrackerPulseDotGreen
                                                    : ''
                                            }`}
                                            aria-hidden="true"
                                        />
                                        <span className={styles.liveTrackerKicker}>
                                            {trackerCancelled
                                                ? `Active Order #${latestOrder?.orderNumber ?? ''} • Order Update`
                                                : `Active Order #${latestOrder?.orderNumber ?? ''} • Step ${trackerActiveIndex + 1} of ${TRACKER_STAGES.length}`}
                                        </span>
                                    </div>
                                    <h2 id="live-tracker-heading" className={styles.liveTrackerStageTitle}>
                                        {trackerCancelled ? 'Order Cancelled' : trackerActiveStage?.title}
                                    </h2>
                                </div>
                                <div className={styles.liveTrackerEta}>
                                    <div className={styles.liveTrackerKicker}>{trackerEtaLabel}</div>
                                    <div
                                        className={`${styles.liveTrackerEtaValue} ${
                                            trackerStatus === 'ready_paid' ||
                                            trackerStatus === 'ready_pending' ||
                                            trackerStatus === 'completed'
                                                ? styles.liveTrackerEtaValueGreen
                                                : ''
                                        }`}
                                    >
                                        {trackerEtaValue}
                                    </div>
                                </div>
                            </div>

                            <ol
                                className={`${styles.liveTrackerBar} ${
                                    trackerStatus === 'completed' ? styles.liveTrackerBarPickedUp : ''
                                }`}
                                aria-label="Order tracking progress"
                            >
                                {TRACKER_STAGES.map((stage, i) => {
                                    const finished = trackerStatus === 'completed';
                                    const done = !trackerCancelled && (i < trackerActiveIndex || finished);
                                    const active =
                                        !trackerCancelled && !finished && i === trackerActiveIndex;
                                    const stateClass = finished
                                        ? styles.liveSegPickedUp
                                        : done
                                          ? styles.liveSegDone
                                          : active
                                            ? styles.liveSegActive
                                            : styles.liveSegTodo;
                                    return (
                                        <li
                                            key={stage.key}
                                            className={styles.liveSegItem}
                                            aria-current={
                                                active || (finished && i === trackerActiveIndex)
                                                    ? 'step'
                                                    : undefined
                                            }
                                        >
                                            <div className={`${styles.liveSeg} ${stateClass}`}>
                                                <span className={styles.liveSegFill} aria-hidden="true" />
                                                <span className={styles.liveSegNum} aria-hidden="true">
                                                    {done ? '✓' : i + 1}
                                                </span>
                                                <span className={styles.liveSegLabel}>{stage.short}</span>
                                            </div>
                                        </li>
                                    );
                                })}
                            </ol>

                            <p className={styles.liveTrackerMessage} aria-live="polite">
                                {getTrackerStageMessage(trackerStatus, trackerStoreInfo.name)}
                            </p>

                            {/* ── 4-Step Order Tracking Process Breakdown Cards ── */}
                            <div className={styles.trackerStepsGrid} role="group" aria-label="4-step order tracking process details">
                                {TRACKER_STAGES.map((stage, i) => {
                                    const finished = trackerStatus === 'completed';
                                    const done = !trackerCancelled && (i < trackerActiveIndex || finished);
                                    const active = !trackerCancelled && !finished && i === trackerActiveIndex;
                                    return (
                                        <div
                                            key={`acct-step-${stage.key}`}
                                            className={`${styles.trackerStepCard} ${
                                                done
                                                    ? styles.trackerStepCardDone
                                                    : active
                                                      ? styles.trackerStepCardActive
                                                      : ''
                                            }`}
                                        >
                                            <div className={styles.trackerStepTop}>
                                                <span className={styles.trackerStepNum}>
                                                    Step {stage.stepNum}
                                                </span>
                                                <span className={styles.trackerStepStatus}>
                                                    {done ? '✓ Done' : active ? '● Active' : 'Pending'}
                                                </span>
                                            </div>
                                            <div className={styles.trackerStepName}>{stage.stepName}</div>
                                            <div className={styles.trackerStepDesc}>{stage.stepDetail}</div>
                                        </div>
                                    );
                                })}
                            </div>

                            {latestOrder && (() => {
                                const isFinalWeighed =
                                    trackerStatus === 'ready_paid' ||
                                    trackerStatus === 'ready_pending' ||
                                    trackerStatus === 'completed';
                                const realItems = (latestOrder.items || []).map((item, idx) => {
                                    const qty = item.qty || item.quantity || 1;
                                    const unitPrice = parseItemPriceDollars(item.price);
                                    const isWeighed = typeof item.price === 'string' && /\/lb/i.test(item.price);
                                    const estLb = isWeighed ? (item.estLb || estimateStandardLb(item.name)) : 1;
                                    const linePrice = Number((unitPrice * estLb * qty).toFixed(2));
                                    return {
                                        key: `${item.name}-${idx}`,
                                        name: item.name,
                                        qty,
                                        note: item.note,
                                        isWeighed,
                                        price: linePrice,
                                    };
                                });
                                const computedSubtotal = realItems.reduce((sum, i) => sum + i.price, 0);
                                const tax =
                                    typeof latestOrder.weighedData?.groceryTax === 'number' ||
                                    typeof latestOrder.weighedData?.generalTax === 'number'
                                        ? Number(
                                              (
                                                  (latestOrder.weighedData?.groceryTax || 0) +
                                                  (latestOrder.weighedData?.generalTax || 0)
                                              ).toFixed(2)
                                          )
                                        : computeOrderTax(
                                              realItems.map(i => ({ name: i.name, amount: i.price })),
                                              trackerStore
                                          ).tax;
                                const storedTotalDollars =
                                    typeof latestOrder.weighedData?.finalTotal === 'number' &&
                                    latestOrder.weighedData.finalTotal > 0
                                        ? latestOrder.weighedData.finalTotal
                                        : typeof latestOrder.balancePayment?.finalTotalCents === 'number' &&
                                            latestOrder.balancePayment.finalTotalCents > 0
                                          ? Number((latestOrder.balancePayment.finalTotalCents / 100).toFixed(2))
                                          : typeof latestOrder.total === 'number' && latestOrder.total > 0
                                            ? Number((latestOrder.total / 100).toFixed(2))
                                            : Number((computedSubtotal + tax).toFixed(2));
                                const total = Number(storedTotalDollars.toFixed(2));
                                const subtotal =
                                    typeof latestOrder.weighedData?.subtotal === 'number' &&
                                    latestOrder.weighedData.subtotal > 0
                                        ? latestOrder.weighedData.subtotal
                                        : computedSubtotal > 0
                                          ? computedSubtotal
                                          : Number(Math.max(0, total - tax).toFixed(2));
                                const credit =
                                    typeof latestOrder.consent?.depositAmount === 'number'
                                        ? latestOrder.consent.depositAmount
                                        : getDepositSummary(subtotal).deposit;
                                const balance = Math.max(0, Number((total - credit).toFixed(2)));
                                const approxPrefix = isFinalWeighed ? '' : '≈ ';

                                return (
                                    <div className={styles.trackerBreakdownGrid}>
                                        {/* Left Card: Structured Items Table + Pickup Info */}
                                        <div className={styles.trackerPanelCard}>
                                            <div className={styles.trackerPanelHead}>
                                                <span>
                                                    <strong>Order #{latestOrder.orderNumber}</strong>{' '}
                                                    <span className={styles.trackerPanelStore}>
                                                        · {trackerStoreInfo.name}
                                                    </span>
                                                </span>
                                                <span
                                                    className={`${styles.trackerStatusTag} ${
                                                        isFinalWeighed
                                                            ? styles.trackerStatusTagFinal
                                                            : styles.trackerStatusTagProgress
                                                    }`}
                                                >
                                                    {isFinalWeighed ? 'Weighed · Final' : 'In Process · Not Final'}
                                                </span>
                                            </div>

                                            <div className={styles.trackerTableWrap}>
                                                <table className={styles.trackerItemsTable}>
                                                    <thead>
                                                        <tr>
                                                            <th>Item</th>
                                                            <th>Ordered</th>
                                                            <th>Weight</th>
                                                            <th>Price</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {realItems.map(item => (
                                                            <tr key={item.key}>
                                                                <td>
                                                                    <span className={styles.trackerItemTitle}>
                                                                        {item.qty} × {item.name}
                                                                    </span>
                                                                    {item.note && (
                                                                        <span className={styles.trackerItemSubNote}>
                                                                            Note: {item.note}
                                                                        </span>
                                                                    )}
                                                                </td>
                                                                <td>{item.qty}</td>
                                                                <td>
                                                                    {item.isWeighed ? (
                                                                        <span className={styles.trackerWeightMuted}>
                                                                            {isFinalWeighed ? 'weighed at block' : 'on scale at block'}
                                                                        </span>
                                                                    ) : (
                                                                        <span className={styles.trackerWeightMuted}>
                                                                            fixed · no weighing
                                                                        </span>
                                                                    )}
                                                                </td>
                                                                <td>
                                                                    <span className={styles.trackerPriceVal}>
                                                                        ${item.price.toFixed(2)}
                                                                    </span>
                                                                    <span
                                                                        className={
                                                                            item.isWeighed && !isFinalWeighed
                                                                                ? styles.trackerPriceTagEst
                                                                                : styles.trackerPriceTagFixed
                                                                        }
                                                                    >
                                                                        {item.isWeighed
                                                                            ? isFinalWeighed
                                                                                ? 'Weighed'
                                                                                : 'Est'
                                                                            : 'Fixed'}
                                                                    </span>
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>

                                            <div className={styles.trackerButcherNoteBox}>
                                                <strong>Pickup:</strong>{' '}
                                                {latestOrder.metadata?.pickup ? `${latestOrder.metadata.pickup} · ` : ''}
                                                <a
                                                    className={styles.liveTrackerDetailLink}
                                                    href={trackerStoreInfo.mapsUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                >
                                                    {trackerStoreInfo.address}
                                                </a>
                                                .
                                            </div>
                                        </div>

                                        {/* Right Card: Payment Summary */}
                                        <div className={styles.trackerPanelCard}>
                                            <span className={styles.trackerPayKicker}>
                                                {isFinalWeighed
                                                    ? 'Payment · Final Weight Confirmed'
                                                    : 'Payment · Not Final Yet'}
                                            </span>

                                            <div className={styles.trackerPayRows}>
                                                <div className={styles.trackerPayRow}>
                                                    <span>{isFinalWeighed ? 'Subtotal' : 'Estimated subtotal'}</span>
                                                    <span className={styles.trackerPayVal}>
                                                        {approxPrefix}${subtotal.toFixed(2)}
                                                    </span>
                                                </div>
                                                <div className={styles.trackerPayRow}>
                                                    <span>Sales tax</span>
                                                    <span className={styles.trackerPayVal}>
                                                        {approxPrefix}${tax.toFixed(2)}
                                                    </span>
                                                </div>
                                                <div className={styles.trackerPayRow}>
                                                    <span>{isFinalWeighed ? 'Total' : 'Estimated total'}</span>
                                                    <span className={styles.trackerPayVal}>
                                                        {approxPrefix}${total.toFixed(2)}
                                                    </span>
                                                </div>
                                                <div className={styles.trackerPayRow}>
                                                    <span>Butcher Counter Credit</span>
                                                    <span className={styles.trackerPayVal}>
                                                        − ${credit.toFixed(2)}
                                                    </span>
                                                </div>

                                                <hr className={styles.trackerPayRule} />

                                                <div className={styles.trackerBalanceRow}>
                                                    <span className={styles.trackerBalanceLabel}>
                                                        {isFinalWeighed ? 'Final balance' : 'Estimated balance'}
                                                    </span>
                                                    <span
                                                        className={`${styles.trackerBalanceBox} ${
                                                            isFinalWeighed ? styles.trackerBalanceBoxFinal : ''
                                                        }`}
                                                    >
                                                        {approxPrefix}${balance.toFixed(2)}
                                                    </span>
                                                </div>
                                            </div>

                                            <p className={styles.trackerPayHint}>
                                                {isFinalWeighed
                                                    ? 'Final weight has been confirmed on our scale. Ready for pickup at the counter.'
                                                    : 'Final balance updates automatically once your custom cuts are weighed on the block.'}
                                            </p>

                                            <a
                                                className={styles.trackerDirectionsBtn}
                                                href={trackerStoreInfo.mapsUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            >
                                                Directions to {trackerStoreInfo.name} ↗
                                            </a>
                                        </div>
                                    </div>
                                );
                            })()}

                            {/* ── Curbside "I'm Here" Check-In ── */}
                            {!trackerCancelled && trackerActiveStage?.key !== 'done' && latestOrder && (
                                <div className={styles.liveTrackerHelp}>
                                    {curbsideCheckedInAt ? (
                                        <p className={styles.liveTrackerHelpText}>
                                            <strong>🚗 Checked in at {curbsideCheckedInAt}</strong>
                                            {curbsideVehicle.trim() ? ` (${curbsideVehicle.trim()})` : ''} — our butcher has been notified and will bring your order out shortly.
                                        </p>
                                    ) : (
                                        <div className={styles.liveTrackerHelpRow}>
                                            <p className={styles.liveTrackerHelpText}>
                                                <strong>🚗 Curbside Pickup:</strong> In the lot? Check in and we&apos;ll bring your order right to your trunk.
                                            </p>
                                            <div className={styles.liveTrackerHelpActions}>
                                                <input
                                                    type="text"
                                                    className={styles.dashInput}
                                                    aria-label="Vehicle description or parking spot (optional)"
                                                    placeholder="Car / spot (e.g. Silver Subaru)"
                                                    value={curbsideVehicle}
                                                    onChange={e => setCurbsideVehicle(e.target.value)}
                                                />
                                                <button
                                                    type="button"
                                                    className={styles.liveTrackerCancelBtn}
                                                    disabled={curbsideSubmitting}
                                                    onClick={() => void handleCurbsideCheckIn()}
                                                >
                                                    {curbsideSubmitting ? 'Checking in…' : "🚗 I'm Here"}
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                    {trackerActionError && (
                                        <p className={styles.liveTrackerHelpText}>⚠️ {trackerActionError}</p>
                                    )}
                                </div>
                            )}

                            {/* ── Change or Cancel ── */}
                            <div className={styles.liveTrackerHelp}>
                                {trackerCancelled ? (
                                    <p className={styles.liveTrackerHelpText}>
                                        Cancelled by mistake? Call the shop at{' '}
                                        <a className={styles.liveTrackerDetailLink} href={TRACKER_SHOP_PHONE.href}>
                                            {TRACKER_SHOP_PHONE.label}
                                        </a>{' '}
                                        and we&apos;ll sort it out.
                                    </p>
                                ) : trackerCancelConfirmOpen ? (
                                    <div
                                        className={styles.liveTrackerHelpRow}
                                        role="group"
                                        aria-label="Confirm order cancellation"
                                    >
                                        <p className={styles.liveTrackerHelpText}>
                                            <strong>Cancel order #{latestOrder?.orderNumber ?? ''}?</strong> This can&apos;t be undone.
                                        </p>
                                        <div className={styles.liveTrackerHelpActions}>
                                            <button
                                                type="button"
                                                className={styles.liveTrackerCancelBtn}
                                                onClick={() => setTrackerCancelConfirmFor(null)}
                                            >
                                                Keep order
                                            </button>
                                            <button
                                                type="button"
                                                className={`${styles.liveTrackerCancelBtn} ${styles.liveTrackerCancelBtnDanger}`}
                                                disabled={trackerCancelling}
                                                onClick={() => void handleCancelTrackerOrder()}
                                            >
                                                {trackerCancelling ? 'Cancelling…' : 'Yes, cancel order'}
                                            </button>
                                        </div>
                                    </div>
                                ) : trackerCanSelfCancel ? (
                                    <div className={styles.liveTrackerHelpRow}>
                                        <p className={styles.liveTrackerHelpText}>
                                            Need to cancel? You can cancel online until we start cutting.
                                        </p>
                                        <button
                                            type="button"
                                            className={styles.liveTrackerCancelBtn}
                                            onClick={() => setTrackerCancelConfirmFor(trackerStatus)}
                                        >
                                            Cancel order
                                        </button>
                                    </div>
                                ) : trackerActiveStage?.key === 'done' ? (
                                    <p className={styles.liveTrackerHelpText}>
                                        Problem with your order? Call the shop at{' '}
                                        <a className={styles.liveTrackerDetailLink} href={TRACKER_SHOP_PHONE.href}>
                                            {TRACKER_SHOP_PHONE.label}
                                        </a>
                                        .
                                    </p>
                                ) : (
                                    <p className={styles.liveTrackerHelpText}>
                                        {trackerActiveStage?.key === 'ready'
                                            ? 'Your order is cut and wrapped, so it can no longer be cancelled online.'
                                            : 'Your order is on the block, so it can no longer be cancelled online.'}{' '}
                                        To change or cancel, call the shop at{' '}
                                        <a className={styles.liveTrackerDetailLink} href={TRACKER_SHOP_PHONE.href}>
                                            {TRACKER_SHOP_PHONE.label}
                                        </a>
                                        .
                                    </p>
                                )}
                            </div>
                        </section>

                        {/* ── Restock Alerts & Requested Cuts ── */}
                        <RestockAlertsShowcase
                            items={effectiveRestocks}
                            email={email}
                            noticeBanner={restockNoticeBanner}
                            onAddToOrder={reqItem => {
                                handleBuySingleItemAgain(
                                    {
                                        name: reqItem.item,
                                        price: reqItem.price || 1299,
                                    },
                                    reqItem.store === 'depot' ? 'depot' : 'butcher'
                                );
                            }}
                            onDismiss={reqItem => {
                                const match = restockRequests.find(
                                    r => r._id === reqItem._id && r.item === reqItem.item
                                );
                                if (match) {
                                    handleDismissRestockRequest(match);
                                }
                            }}
                        />

                        {/* ── Quick Reorder (Last Order) ── */}
                        {lastOrder && (
                            <div className={`${styles.statCard} ${styles.quickReorderCard}`}>
                                <StoreBadge storeId={lastOrder.metadata?.store_id} />
                                <div className={styles.quickReorderTop}>
                                    <div>
                                        <span className={styles.statLabel}>Quick Reorder</span>
                                        <h3 className={styles.quickReorderTitle}>Your Last Purchase</h3>
                                        <p className={styles.quickReorderMeta}>
                                            Order #{lastOrder.orderNumber} • {formatDate(lastOrder.createdAt)}
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => handleReorder(lastOrder)}
                                        className={`${styles.primaryActionBtn} ${styles.noTopMarginBtn}`}
                                    >
                                        Repurchase Entire Order
                                    </button>
                                </div>
                                <div className={styles.quickReorderItems}>
                                    {lastOrder.items.map(item => (
                                        <div
                                            key={`${item.name}-${item.note || ''}`}
                                            className={styles.orderItemActionPill}
                                        >
                                            <span>
                                                {item.qty || item.quantity || 1}x {item.name}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    handleBuySingleItemAgain(
                                                        item,
                                                        lastOrder.metadata?.store_id === 'depot'
                                                            ? 'depot'
                                                            : 'butcher'
                                                    )
                                                }
                                                className={styles.orderItemBuyBtn}
                                            >
                                                + Buy Again
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        <ClaimCounterOrders />

                        {/* ── My Usual & Standing Orders (Weekly / Biweekly / Monthly) ── */}
                        <StandingOrdersSection
                            pastOrders={effectiveOrders.map(o => ({
                                _id: o._id,
                                orderNumber: o.orderNumber,
                                storeId: o.metadata?.store_id,
                                items: (o.items || []).map(it => ({
                                    name: it.name,
                                    price: it.price,
                                    qty: it.qty,
                                    note: it.note,
                                })),
                            }))}
                        />

                        {/* ── Buy It Again: Previous Purchases Shelf ── */}
                        {previousPurchases.length > 0 && (
                            <section className={styles.buyAgainSection} aria-labelledby="buy-again-heading">
                                <div className={styles.buyAgainHeader}>
                                    <h2
                                        id="buy-again-heading"
                                        className={`${styles.sectionTitle} ${styles.noMarginTitle}`}
                                    >
                                        🥩 Buy It Again ({previousPurchases.length})
                                    </h2>
                                    <p className={styles.buyAgainSubtitle}>
                                        Your previously purchased cuts — add any item back to your cart in one click
                                    </p>
                                </div>
                                <div className={styles.buyAgainGrid}>
                                    {previousPurchases.map(item => (
                                        <div
                                            key={item.name}
                                            className={`${styles.buyAgainCard} ${
                                                item.storeId === 'depot'
                                                    ? styles.buyAgainCardDepot
                                                    : styles.buyAgainCardButcher
                                            }`}
                                        >
                                            <div className={styles.buyAgainCardTop}>
                                                <div className={styles.buyAgainMetaRow}>
                                                    <span
                                                        className={`${styles.storeTag} ${
                                                            item.storeId === 'depot'
                                                                ? styles.storeTagDepot
                                                                : styles.storeTagButcher
                                                        }`}
                                                    >
                                                        {item.storeId === 'depot'
                                                            ? '🏪 The Depot'
                                                            : '🥩 Butcher Shop'}
                                                    </span>
                                                    <span className={styles.buyAgainCountBadge}>
                                                        Ordered {item.totalQty}×
                                                    </span>
                                                </div>
                                                <h3 className={styles.buyAgainItemName}>{item.name}</h3>
                                                {item.desc && (
                                                    <p className={styles.buyAgainItemDesc}>{item.desc}</p>
                                                )}
                                            </div>
                                            <div className={styles.buyAgainFooter}>
                                                <span className={styles.buyAgainLastDate}>
                                                    Last ordered {formatDateShort(item.lastOrderedAt)}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        handleBuySingleItemAgain(
                                                            {
                                                                name: item.name,
                                                                price: item.priceCents,
                                                                desc: item.desc,
                                                            },
                                                            item.storeId
                                                        )
                                                    }
                                                    className={styles.buyAgainBtn}
                                                >
                                                    + Buy Again
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </section>
                        )}
                        </>
                        )}

                        {/* ── Cut Collection Gamified Butcher Chart ── */}
                        <CutCollector
                            orders={effectiveOrders}
                            userName={displayName}
                            isAuthenticated={true}
                        />
                    </div>
                </div>
            </main>
        </div>
    );
}

'use client';

import { useState, useEffect, useCallback, useMemo, useRef, useTransition, useSyncExternalStore, type CSSProperties } from 'react';
import { useSession, signIn } from 'next-auth/react';
import Link from 'next/link';
import Image from 'next/image';
import { loadStripe } from '@stripe/stripe-js';
import { usePageTransition } from '@/components/PageTransition';
import { useCartCount } from '@/context/CartContext';
import StripePaymentElementBox from './StripePaymentElementBox';
import {
    buildCardConsentText,
    DEPOSIT_TIERS,
    MAX_OVERAGE_CAP,
    WEIGHT_TOLERANCE,
    capOrderMaxTotal,
    estimateStandardLb,
    getDepositSummary,
    getUpfrontDeposit,
    cartHasHolidayItem,
    isWeightedPrice,
    round2,
} from '@/app/online-orders/storefrontData';
import styles from './checkout.module.css';
import { EMAIL_MARKETING_CONSENT_TEXT, SMS_MARKETING_CONSENT_TEXT } from '@/lib/smsConsent';
import { computeMaxTax, computeOrderTax } from '@/lib/tax';
import { STORE_LOCATIONS } from '@/lib/siteContact';

// ── Constants ──────────────────────────────────────────────────────────────
const CUTOFF_BUFFER_HOURS = 2; // Stop same-day orders 2 hours before store closing
const STORAGE_VERSION = 'v1';
const STRIPE_PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || '';
const stripePromise = STRIPE_PUBLISHABLE_KEY ? loadStripe(STRIPE_PUBLISHABLE_KEY) : null;

// ── Types ──────────────────────────────────────────────────────────────────
type StoreId = 'butcher' | 'depot';

type CartItem = {
    name: string;
    price: string | number;
    qty: number;
    note?: string;
    desc?: string;
    taxCategory?: 'grocery' | 'general';
    prepTimeMinutes?: number;
};

type DaySchedule = {
    isClosed: boolean;
    openHour: number;
    openMin: number;
    closeHour: number;
    cutoffHour: number;
    cutoffMin: number;
    openLabel: string;
    closeLabel: string;
    cutoffLabel: string;
};

type WeeklyScheduleGroup = {
    daysLabel: string;
    dayNums: number[];
    hoursLabel: string;
    cutoffLabel: string;
    isClosed: boolean;
};

const STORE_WEEKLY_GROUPS: Record<StoreId, WeeklyScheduleGroup[]> = {
    butcher: [
        {
            daysLabel: 'Tue – Fri',
            dayNums: [2, 3, 4, 5],
            hoursLabel: '10:00 AM – 6:00 PM',
            cutoffLabel: 'Cutoff 4:00 PM',
            isClosed: false,
        },
        {
            daysLabel: 'Saturday',
            dayNums: [6],
            hoursLabel: '10:00 AM – 5:00 PM',
            cutoffLabel: 'Cutoff 3:00 PM',
            isClosed: false,
        },
        {
            daysLabel: 'Sunday',
            dayNums: [0],
            hoursLabel: '10:00 AM – 4:00 PM',
            cutoffLabel: 'Cutoff 2:00 PM',
            isClosed: false,
        },
        {
            daysLabel: 'Monday',
            dayNums: [1],
            hoursLabel: 'Closed',
            cutoffLabel: 'Ready Tue 10:00 AM',
            isClosed: true,
        },
    ],
    depot: [
        {
            daysLabel: 'Mon – Fri',
            dayNums: [1, 2, 3, 4, 5],
            hoursLabel: '10:30 AM – 6:00 PM',
            cutoffLabel: 'Cutoff 1:30 PM',
            isClosed: false,
        },
        {
            daysLabel: 'Sat – Sun',
            dayNums: [6, 0],
            hoursLabel: 'Closed',
            cutoffLabel: 'Ready Mon 10:30 AM',
            isClosed: true,
        },
    ],
};

// ── Helpers ────────────────────────────────────────────────────────────────
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatShortDate(d: Date): string {
    return `${WEEKDAYS_SHORT[d.getDay()]}, ${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`;
}

function formatLongWeekdayDate(d: Date): string {
    return `${WEEKDAYS_LONG[d.getDay()]}, ${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`;
}

function parseItemPrice(price: string | number): number {
    if (typeof price === 'number') return price;
    const m = String(price).match(/\$([\d.]+)/);
    return m ? parseFloat(m[1]) : parseFloat(String(price)) || 0;
}

function fmtTotal(n: number): string {
    return '$' + n.toFixed(2);
}

function formatPhoneNumber(value: string) {
    const digits = value.replace(/\D/g, '').slice(0, 10);
    if (digits.length <= 3) return digits;
    if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

function formatHour12(hour24: number, min = 0): string {
    const period = hour24 >= 12 ? 'PM' : 'AM';
    let dispH = hour24 > 12 ? hour24 - 12 : hour24;
    if (dispH === 0) dispH = 12;
    const minStr = min === 0 ? '00' : String(min).padStart(2, '0');
    return `${dispH}:${minStr} ${period}`;
}

function formatIsoTime12(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return formatHour12(d.getHours(), d.getMinutes());
}

function formatDurationMinutes(totalMins: number): string {
    const clamped = Math.max(1, Math.ceil(totalMins));
    const hrs = Math.floor(clamped / 60);
    const mins = clamped % 60;
    if (hrs > 0 && mins > 0) return `${hrs} hr ${mins} min`;
    if (hrs > 0) return `${hrs} ${hrs === 1 ? 'hour' : 'hours'}`;
    return `${mins} min`;
}

function getStoreHoursForDay(dayOfWeek: number, activeStore: StoreId): DaySchedule {
    if (activeStore === 'butcher') {
        if (dayOfWeek === 1) {
            return {
                isClosed: true,
                openHour: 10,
                openMin: 0,
                closeHour: 18,
                cutoffHour: 16,
                cutoffMin: 0,
                openLabel: '',
                closeLabel: '',
                cutoffLabel: '',
            };
        }
        const closeHour = dayOfWeek === 6 ? 17 : dayOfWeek === 0 ? 16 : 18;
        const cutoffHour = closeHour - CUTOFF_BUFFER_HOURS;
        return {
            isClosed: false,
            openHour: 10,
            openMin: 0,
            closeHour,
            cutoffHour,
            cutoffMin: 0,
            openLabel: '10:00 AM',
            closeLabel: formatHour12(closeHour, 0),
            cutoffLabel: formatHour12(cutoffHour, 0),
        };
    }

    // The Depot (Winnetka) — Mon–Fri 10:30 AM – 6:00 PM (1:30 PM same-day cutoff)
    if (dayOfWeek === 0 || dayOfWeek === 6) {
        return {
            isClosed: true,
            openHour: 10,
            openMin: 30,
            closeHour: 18,
            cutoffHour: 13,
            cutoffMin: 30,
            openLabel: '',
            closeLabel: '',
            cutoffLabel: '',
        };
    }
    const closeHour = 18;
    const cutoffHour = 13;
    const cutoffMin = 30;
    return {
        isClosed: false,
        openHour: 10,
        openMin: 30,
        closeHour,
        cutoffHour,
        cutoffMin,
        openLabel: '10:30 AM',
        closeLabel: formatHour12(closeHour, 0),
        cutoffLabel: formatHour12(cutoffHour, cutoffMin),
    };
}

interface BlackoutDateLike {
    date: string;
    label?: string;
    repeatYearly?: boolean;
}

function isBlackoutDay(d: Date, blackouts: BlackoutDateLike[]): boolean {
    if (!blackouts.length) return false;
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const full = `${yyyy}-${mm}-${dd}`;
    const mmdd = `${mm}-${dd}`;
    return blackouts.some(b => (b.repeatYearly ? b.date.slice(5) === mmdd : b.date === full));
}

// ── Date / time helpers ────────────────────────────────────────────────────
function getAvailablePickupDates(
    activeStore: StoreId,
    now: Date,
    dailyCutoffMinutesBeforeClose = 120,
    maxDaysAhead = 14,
    blackoutDates: BlackoutDateLike[] = [],
    leadTimeMinutes = 30
): Date[] {
    const dates: Date[] = [];
    const windowDays = Math.max(1, Math.min(60, Math.round(maxDaysAhead)));
    const earliestPickupMs = now.getTime() + Math.max(15, leadTimeMinutes) * 60_000;
    for (let i = 0; i < windowDays; i++) {
        const d = new Date(now);
        d.setDate(now.getDate() + i);
        const sched = getStoreHoursForDay(d.getDay(), activeStore);
        if (sched.isClosed) continue;
        if (isBlackoutDay(d, blackoutDates)) continue;

        // Enforce same-day cutoff (1:30 PM at The Depot; configurable buffer before close at The Butcher Shop)
        if (i === 0) {
            const closeTotalMins = sched.closeHour * 60;
            const schedCutoffMins = sched.cutoffHour * 60 + sched.cutoffMin;
            const bufferCutoffMins = closeTotalMins - Math.max(0, dailyCutoffMinutesBeforeClose);
            const cutoffTotalMins =
                activeStore === 'depot' ? Math.min(schedCutoffMins, bufferCutoffMins) : bufferCutoffMins;
            const nowTotalMins = now.getHours() * 60 + now.getMinutes();
            if (nowTotalMins >= cutoffTotalMins) {
                continue;
            }
        }
        // Skip any day whose last pickup slot (30m before close) is earlier than the required lead / per-item prep time
        const lastSlotMs = new Date(d.getFullYear(), d.getMonth(), d.getDate(), sched.closeHour - 1, 30).getTime();
        if (lastSlotMs < earliestPickupMs) {
            continue;
        }
        dates.push(d);
    }
    return dates;
}

function getAvailableTimeSlots(
    date: Date | null,
    activeStore: StoreId,
    now: Date,
    leadTimeMinutes = 30
) {
    if (!date) return [];
    const slots: { label: string; value: string; disabled: boolean }[] = [];
    const sched = getStoreHoursForDay(date.getDay(), activeStore);
    if (sched.isClosed) return [];

    const isToday = date.toDateString() === now.toDateString();
    const start = sched.openHour;
    const startMin = sched.openMin;
    const end = sched.closeHour;
    const earliestPickupMs = now.getTime() + Math.max(15, leadTimeMinutes) * 60_000;

    for (let h = start; h < end; h++) {
        if (!(h === start && startMin === 30)) {
            const slotMs = new Date(date.getFullYear(), date.getMonth(), date.getDate(), h, 0).getTime();
            const dis = slotMs < earliestPickupMs;
            slots.push({ label: '', value: `${h}:00`, disabled: dis });
        }
        const slot30Ms = new Date(date.getFullYear(), date.getMonth(), date.getDate(), h, 30).getTime();
        const dis30 = slot30Ms < earliestPickupMs;
        slots.push({ label: '', value: `${h}:30`, disabled: dis30 });
    }
    let foundFirst = false;
    return slots.map(s => {
        const [h, m] = s.value.split(':');
        const hh = parseInt(h, 10);
        const period = hh >= 12 ? 'PM' : 'AM';
        let dispH = hh > 12 ? hh - 12 : hh;
        if (dispH === 0) dispH = 12;
        const timeStr = `${dispH}:${m} ${period}`;
        let label = timeStr;
        if (isToday && !s.disabled && !foundFirst) {
            label = `${timeStr} (ASAP)`;
            foundFirst = true;
        }
        return { value: timeStr, label, disabled: s.disabled };
    });
}

function formatCompactCountdown(totalMins: number): string {
    const clamped = Math.max(1, Math.ceil(totalMins));
    const hrs = Math.floor(clamped / 60);
    const mins = clamped % 60;
    if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
    if (hrs > 0) return `${hrs}h`;
    return `${mins}m`;
}

function getCutoffStatusInfo(activeStore: StoreId, now: Date, firstAvailableDate: Date | undefined) {
    const todaySched = getStoreHoursForDay(now.getDay(), activeStore);
    const nextDateLabel = firstAvailableDate
        ? formatLongWeekdayDate(firstAvailableDate)
        : 'next business day';
    const nextSched = firstAvailableDate
        ? getStoreHoursForDay(firstAvailableDate.getDay(), activeStore)
        : todaySched;
    const nextOpenLabel = nextSched.openLabel || (activeStore === 'butcher' ? '10:00 AM' : '10:30 AM');

    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const openMinutes = todaySched.openHour * 60 + todaySched.openMin;
    const cutoffMinutes = todaySched.cutoffHour * 60 + todaySched.cutoffMin;
    const closeMinutes = todaySched.closeHour * 60;

    if (todaySched.isClosed) {
        return {
            state: 'closed' as const,
            badgeText: 'Store Closed Today · Next Business Day Pickup',
            todayTag: 'Today: Closed',
            countdownLabel: null as string | null,
            countdownUrgency: 'calm' as 'calm' | 'soon' | 'urgent',
            headline: `We're closed today — your order will be ready next business day (${nextDateLabel} starting at ${nextOpenLabel}).`,
            isSameDayAvailable: false,
            nextDateLabel,
            nextOpenLabel,
        };
    }

    if (nowMinutes < cutoffMinutes) {
        const minsToCutoff = cutoffMinutes - nowMinutes;
        const minsToClose = closeMinutes - nowMinutes;
        const cutoffCountdown = formatDurationMinutes(minsToCutoff);
        const closeCountdown = formatDurationMinutes(minsToClose);

        const isBeforeOpen = nowMinutes < openMinutes;
        const headline = isBeforeOpen
            ? activeStore === 'depot'
                ? `Opens today at ${todaySched.openLabel} — order by ${todaySched.cutoffLabel} for same-day pickup (open until ${todaySched.closeLabel}).`
                : `Opens today at ${todaySched.openLabel} — same-day orders close at ${todaySched.cutoffLabel} (${CUTOFF_BUFFER_HOURS} hours before our ${todaySched.closeLabel} close).`
            : `You have ${cutoffCountdown} left to order for same-day pickup (${closeCountdown} until store closes at ${todaySched.closeLabel}).`;

        const countdownLabel = isBeforeOpen
            ? `Same-day cutoff ${todaySched.cutoffLabel}`
            : `${formatCompactCountdown(minsToCutoff)} left for today’s pickup`;

        const countdownUrgency: 'calm' | 'soon' | 'urgent' = isBeforeOpen
            ? 'calm'
            : minsToCutoff <= 45
                ? 'urgent'
                : minsToCutoff <= 180
                    ? 'soon'
                    : 'calm';

        return {
            state: 'open' as const,
            badgeText: 'Same-Day Pickup Open',
            todayTag: `Today: ${todaySched.openLabel} – ${todaySched.closeLabel}`,
            countdownLabel,
            countdownUrgency,
            headline,
            isSameDayAvailable: true,
            nextDateLabel,
            nextOpenLabel,
        };
    }

    if (nowMinutes < closeMinutes) {
        const minsToClose = closeMinutes - nowMinutes;
        const closeCountdown = formatDurationMinutes(minsToClose);

        return {
            state: 'buffer' as const,
            badgeText: 'Same-Day Cutoff Passed · Next Business Day',
            todayTag: `Today: ${todaySched.openLabel} – ${todaySched.closeLabel}`,
            countdownLabel: null as string | null,
            countdownUrgency: 'calm' as 'calm' | 'soon' | 'urgent',
            headline: `Only ${closeCountdown} until close (${todaySched.closeLabel}) — same-day cutoff was ${todaySched.cutoffLabel}. Earliest pickup: ${nextDateLabel} at ${nextOpenLabel}.`,
            isSameDayAvailable: false,
            nextDateLabel,
            nextOpenLabel,
        };
    }

    return {
        state: 'closed' as const,
        badgeText: 'Closed · Next Business Day Pickup',
        todayTag: `Hours: ${todaySched.openLabel} – ${todaySched.closeLabel}`,
        countdownLabel: null as string | null,
        countdownUrgency: 'calm' as 'calm' | 'soon' | 'urgent',
        headline: `Closed for the evening — earliest pickup is ${nextDateLabel} starting at ${nextOpenLabel}.`,
        isSameDayAvailable: false,
        nextDateLabel,
        nextOpenLabel,
    };
}

function readStoreCart(store: StoreId): CartItem[] {
    const key = store === 'butcher' ? 'hofherr_cart_butcher' : 'hofherr_cart_depot';
    for (const candidate of [`${key}_${STORAGE_VERSION}`, key]) {
        try {
            const raw = localStorage.getItem(candidate);
            if (!raw) continue;
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) return parsed as CartItem[];
        } catch {
            // ignore malformed storage
        }
    }
    return [];
}

function readInitialCheckoutState(): { store: StoreId; items: CartItem[] } {
    if (typeof window === 'undefined') {
        return { store: 'butcher', items: [] };
    }
    try {
        const urlStore = new URLSearchParams(window.location.search).get('store');
        const rawStore =
            urlStore === 'depot' || urlStore === 'butcher'
                ? urlStore
                : localStorage.getItem('hofherr_active_store');
        const preferred: StoreId = rawStore === 'depot' ? 'depot' : 'butcher';
        const other: StoreId = preferred === 'depot' ? 'butcher' : 'depot';

        const preferredItems = readStoreCart(preferred);
        if (preferredItems.length > 0) {
            try {
                localStorage.setItem('hofherr_active_store', preferred);
            } catch {
                // ignore storage errors
            }
            return { store: preferred, items: preferredItems };
        }
        const otherItems = readStoreCart(other);
        if (otherItems.length > 0) {
            try {
                localStorage.setItem('hofherr_active_store', other);
            } catch {
                // ignore storage errors
            }
            return { store: other, items: otherItems };
        }
        const legacyRaw = localStorage.getItem('hofherr_cart');
        const legacyItems: CartItem[] = legacyRaw ? JSON.parse(legacyRaw) : [];
        return { store: 'butcher', items: Array.isArray(legacyItems) ? legacyItems : [] };
    } catch {
        return { store: 'butcher', items: [] };
    }
}

// ── Component ──────────────────────────────────────────────────────────────
export default function CheckoutClient() {
    const { data: session, status } = useSession();
    const { navigateTo } = usePageTransition();
    const { clearCart } = useCartCount();
    const isStaffSession = Boolean((session?.user as { isAdmin?: boolean } | undefined)?.isAdmin);
    const [isPending, startTransition] = useTransition();

    const [now, setNow] = useState<Date>(() => new Date());
    const [activeStore, setActiveStore] = useState<StoreId>(() => readInitialCheckoutState().store);
    const [cart, setCart] = useState<CartItem[]>(() => readInitialCheckoutState().items);

    const hydrated = useSyncExternalStore(
        () => () => { },
        () => true,
        () => false
    );
    const sessionUser = useMemo(() => {
        if (session?.user) {
            return session.user as { id?: string; name?: string | null; email?: string | null; phone?: string | null };
        }
        return undefined;
    }, [session?.user]);

    const isAuthenticated = Boolean(sessionUser);
    const [guestProceeded, setGuestProceeded] = useState(false);
    const step: 'auth' | 'form' = isAuthenticated || guestProceeded ? 'form' : 'auth';

    // Form state
    const [nameInput, setNameInput] = useState('');
    const [phoneInput, setPhoneInput] = useState('');
    const [emailInput, setEmailInput] = useState('');
    const [selectedSlotValue, setSelectedSlotValue] = useState('');
    const [contactPref, setContactPref] = useState<'phone' | 'email'>('phone');
    const [paymentMethod, setPaymentMethod] = useState<'stripe' | 'instore'>('stripe');
    const [weightConsentAgreed, setWeightConsentAgreed] = useState(false);
    const [smsMarketingOptIn, setSmsMarketingOptIn] = useState(false);
    const [emailMarketingOptIn, setEmailMarketingOptIn] = useState(false);
    const [orderNote, setOrderNote] = useState('');
    const [stripeError, setStripeError] = useState('');
    const [giftCardInput, setGiftCardInput] = useState('');
    const [appliedGiftCard, setAppliedGiftCard] = useState<{ code: string; balanceFormatted: string; balanceCents: number } | null>(null);
    const [giftCardError, setGiftCardError] = useState('');
    const [giftCardChecking, setGiftCardChecking] = useState(false);
    const [promoInput, setPromoInput] = useState('');
    const [appliedPromo, setAppliedPromo] = useState<{ code: string; label: string; discountCents: number; discountFormatted: string } | null>(null);
    const [promoError, setPromoError] = useState('');
    const [promoChecking, setPromoChecking] = useState(false);
    const [kitchenStatus, setKitchenStatus] = useState<{
        kitchenLoad: 'normal' | 'busy' | 'paused';
        prepMinutes: number;
        maxOrdersPerSlot: number;
        maxItemsPerSlot: number;
        largeOrderItemThreshold: number;
        leadTimeMinutes: number;
        dailyCutoffMinutesBeforeClose: number;
        maxDaysAhead: number;
        blackoutDates: BlackoutDateLike[];
        holidayPreOrder?: {
            enabled: boolean;
            name: string;
            orderCutoffDate: string;
            pickupStartDate: string;
            pickupEndDate: string;
            depositDollars: number;
        };
        itemPrepRules: { keyword: string; prepMinutes: number }[];
        pauseUntil: string | null;
        slotCounts: Record<string, number>;
        slotItemCounts: Record<string, number>;
    }>({
        kitchenLoad: 'normal',
        prepMinutes: 30,
        maxOrdersPerSlot: 8,
        maxItemsPerSlot: 40,
        largeOrderItemThreshold: 12,
        leadTimeMinutes: 30,
        dailyCutoffMinutesBeforeClose: 120,
        maxDaysAhead: 14,
        blackoutDates: [],
        itemPrepRules: [],
        pauseUntil: null,
        slotCounts: {},
        slotItemCounts: {},
    });

    useEffect(() => {
        const controller = new AbortController();
        fetch(`/api/kitchen-status?store=${activeStore}`, { signal: controller.signal })
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
                if (controller.signal.aborted || !data?.kitchenLoad) return;
                setKitchenStatus({
                    kitchenLoad: data.kitchenLoad,
                    prepMinutes: typeof data.prepMinutes === 'number' ? data.prepMinutes : 30,
                    maxOrdersPerSlot: typeof data.maxOrdersPerSlot === 'number' ? data.maxOrdersPerSlot : 8,
                    maxItemsPerSlot: typeof data.maxItemsPerSlot === 'number' ? data.maxItemsPerSlot : 40,
                    largeOrderItemThreshold:
                        typeof data.largeOrderItemThreshold === 'number' ? data.largeOrderItemThreshold : 12,
                    leadTimeMinutes: typeof data.leadTimeMinutes === 'number' ? data.leadTimeMinutes : 30,
                    dailyCutoffMinutesBeforeClose:
                        typeof data.dailyCutoffMinutesBeforeClose === 'number'
                            ? data.dailyCutoffMinutesBeforeClose
                            : 120,
                    maxDaysAhead: typeof data.maxDaysAhead === 'number' ? data.maxDaysAhead : 14,
                    blackoutDates: Array.isArray(data.blackoutDates) ? data.blackoutDates : [],
                    holidayPreOrder: data.holidayPreOrder ?? undefined,
                    itemPrepRules: Array.isArray(data.itemPrepRules) ? data.itemPrepRules : [],
                    pauseUntil: typeof data.pauseUntil === 'string' ? data.pauseUntil : null,
                    slotCounts: data.slotCounts ?? {},
                    slotItemCounts: data.slotItemCounts ?? {},
                });
            })
            .catch(() => {
                // non-fatal or aborted
            });
        return () => controller.abort();
    }, [activeStore]);

    const handleApplyGiftCard = async () => {
        if (!giftCardInput.trim()) return;
        setGiftCardChecking(true);
        setGiftCardError('');
        try {
            const res = await fetch('/api/gift-cards/validate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ code: giftCardInput.trim() }),
            });
            const data = await res.json();
            if (!res.ok || !data.valid) {
                setAppliedGiftCard(null);
                setGiftCardError(data.error || 'Invalid gift card code.');
            } else {
                setAppliedGiftCard({
                    code: data.code,
                    balanceFormatted: data.balanceFormatted,
                    balanceCents: data.balanceCents,
                });
            }
        } catch {
            setGiftCardError('Network error — please try again.');
        } finally {
            setGiftCardChecking(false);
        }
    };

    // Auth state
    const [paymentSession, setPaymentSession] = useState<{
        clientSecret: string;
        intentType: 'payment' | 'setup';
        depositAmount: number;
    } | null>(null);
    const [authMode, setAuthMode] = useState<'login' | 'register' | 'forgot'>('login');
    const [authLoading, setAuthLoading] = useState(false);
    const [authError, setAuthError] = useState('');
    const [authNotice, setAuthNotice] = useState('');
    const [loginData, setLoginData] = useState({ email: '', password: '' });
    const [registerData, setRegisterData] = useState({ name: '', email: '', phone: '', address: '', postalCode: '', password: '' });
    const [forgotEmail, setForgotEmail] = useState('');
    const [forgotSuccess, setForgotSuccess] = useState(false);

    // Date / time
    const [selectedDateIdx, setSelectedDateIdx] = useState(0);
    const dateScrollRef = useRef<HTMLDivElement>(null);
    const dateThumbRef = useRef<HTMLDivElement>(null);
    const [dateThumbLeft, setDateThumbLeft] = useState(0);
    const [dateThumbWidth, setDateThumbWidth] = useState(0);

    // Keep live clock ticked every 30s so countdowns & 2-hour cutoff stay accurate
    useEffect(() => {
        const interval = setInterval(() => {
            setNow(new Date());
        }, 30000);
        return () => clearInterval(interval);
    }, []);

    // Redirect to orders if cart is empty
    useEffect(() => {
        if (cart.length === 0 && status !== 'loading') {
            const t = setTimeout(() => {
                navigateTo('/online-orders');
            }, 1500);
            return () => clearTimeout(t);
        }
    }, [cart.length, status, navigateTo]);

    const cartItemCount = useMemo(() => cart.reduce((s, i) => s + i.qty, 0), [cart]);
    const isLargeOrder = cartItemCount >= kitchenStatus.largeOrderItemThreshold;
    const baseLeadMinutes = kitchenStatus.prepMinutes + (isLargeOrder ? 60 : 0);

    // Per-item prep time: check both Sanity product.prepTimeMinutes and Admin itemPrepRules
    const itemPrepRequirement = useMemo(() => {
        let maxMinutes = 0;
        let itemName = '';
        for (const item of cart) {
            let itemMins = typeof item.prepTimeMinutes === 'number' && item.prepTimeMinutes > 0 ? item.prepTimeMinutes : 0;
            const lowerName = item.name.toLowerCase();
            for (const rule of kitchenStatus.itemPrepRules) {
                if (rule.keyword && lowerName.includes(rule.keyword.toLowerCase())) {
                    if (rule.prepMinutes > itemMins) {
                        itemMins = rule.prepMinutes;
                    }
                }
            }
            if (itemMins > maxMinutes) {
                maxMinutes = itemMins;
                itemName = item.name;
            }
        }
        return { maxMinutes, itemName };
    }, [cart, kitchenStatus.itemPrepRules]);

    const effectiveLeadMinutes = Math.max(baseLeadMinutes, itemPrepRequirement.maxMinutes);
    const hasExtendedItemPrep = itemPrepRequirement.maxMinutes > baseLeadMinutes && Boolean(itemPrepRequirement.itemName);

    // Dates & slots (driven by live Admin pickup schedule, per-item prep times & item-pacing rules)
    const availableDates = useMemo(
        () =>
            getAvailablePickupDates(
                activeStore,
                now,
                kitchenStatus.dailyCutoffMinutesBeforeClose,
                kitchenStatus.maxDaysAhead,
                kitchenStatus.blackoutDates,
                effectiveLeadMinutes
            ),
        [
            activeStore,
            now,
            kitchenStatus.dailyCutoffMinutesBeforeClose,
            kitchenStatus.maxDaysAhead,
            kitchenStatus.blackoutDates,
            effectiveLeadMinutes,
        ]
    );
    const activeDate = availableDates[selectedDateIdx] ?? availableDates[0] ?? null;
    const availableSlots = useMemo(
        () => getAvailableTimeSlots(activeDate, activeStore, now, effectiveLeadMinutes),
        [activeDate, activeStore, now, effectiveLeadMinutes]
    );
    const cutoffInfo = useMemo(
        () => getCutoffStatusInfo(activeStore, now, availableDates[0]),
        [activeStore, now, availableDates]
    );

    const effectiveSlotValue =
        selectedSlotValue && availableSlots.some(s => !s.disabled && s.value === selectedSlotValue)
            ? selectedSlotValue
            : '';

    const activeDateLabel = activeDate ? formatShortDate(activeDate) : '';
    const pickupString = activeDateLabel && effectiveSlotValue ? `${activeDateLabel} at ${effectiveSlotValue}` : '';

    const resolvedName = nameInput || sessionUser?.name || (isAuthenticated ? 'Hofherr Customer' : '');
    const resolvedEmail = emailInput || sessionUser?.email || '';
    const resolvedPhone = phoneInput || (sessionUser?.phone ? formatPhoneNumber(sessionUser.phone) : '');
    const hasValidPhone = resolvedPhone.replace(/\D/g, '').length >= 10;
    const needsAccountPhone = isAuthenticated && !(sessionUser?.phone && sessionUser.phone.replace(/\D/g, '').length >= 10);

    // Custom scrollbar for date strip
    const updateDateThumb = useCallback(() => {
        const el = dateScrollRef.current;
        if (!el) return;
        const { scrollLeft, scrollWidth, clientWidth } = el;
        if (scrollWidth <= clientWidth) {
            setDateThumbWidth(0);
            return;
        }
        const ratio = clientWidth / scrollWidth;
        const tw = Math.max(ratio * clientWidth, 32);
        const tl = (scrollLeft / (scrollWidth - clientWidth)) * (clientWidth - tw);
        setDateThumbWidth(tw);
        setDateThumbLeft(tl);
    }, []);

    useEffect(() => {
        updateDateThumb();
        window.addEventListener('resize', updateDateThumb);
        return () => window.removeEventListener('resize', updateDateThumb);
    }, [updateDateThumb, availableDates]);

    // ── Auth handlers ──────────────────────────────────────────────────────
    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setAuthError('');
        setAuthNotice('');
        setAuthLoading(true);
        try {
            const res = await signIn('credentials', {
                email: loginData.email,
                password: loginData.password,
                redirect: false,
            });
            if (res?.error) throw new Error('Invalid email or password');
            setGuestProceeded(true);
        } catch (err: unknown) {
            setAuthError(err instanceof Error ? err.message : 'Sign-in failed');
        } finally {
            setAuthLoading(false);
        }
    };

    const handleRegister = async (e: React.FormEvent) => {
        e.preventDefault();
        setAuthError('');
        setAuthNotice('');
        setAuthLoading(true);
        try {
            const res = await fetch('/api/auth/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(registerData),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Registration failed');

            if (data.requiresVerification) {
                setAuthError('');
                setAuthNotice('Account created! Please check your email to verify your account before signing in.');
                setAuthLoading(false);
                setAuthMode('login');
                return;
            }

            const sr = await signIn('credentials', {
                email: registerData.email,
                password: registerData.password,
                redirect: false,
            });
            if (sr?.error) throw new Error('Could not auto-login after registration');
            setGuestProceeded(true);
        } catch (err: unknown) {
            setAuthError(err instanceof Error ? err.message : 'Registration failed');
        } finally {
            setAuthLoading(false);
        }
    };

    const handleForgot = async (e: React.FormEvent) => {
        e.preventDefault();
        setAuthError('');
        setAuthNotice('');
        setAuthLoading(true);
        try {
            const res = await fetch('/api/auth/forgot-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: forgotEmail }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Failed to send reset link.');
            setForgotSuccess(true);
        } catch (err: unknown) {
            setAuthError(err instanceof Error ? err.message : 'Failed to send reset link.');
        } finally {
            setAuthLoading(false);
        }
    };

    // ── Submit ─────────────────────────────────────────────────────────────
    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        setStripeError('');
        if (!hasValidPhone) {
            setStripeError('Please enter a valid 10-digit mobile number for pickup SMS updates.');
            return;
        }
        const contactPayload = {
            name: resolvedName,
            phone: resolvedPhone,
            email: resolvedEmail,
            pickup: pickupString,
            pickupIsoDate: activeDate ? activeDate.toISOString().slice(0, 10) : undefined,
        };
        const combinedOrderNote = orderNote.trim();

        let savedConsent: { agreedAt?: string; checkboxText?: string } | null = null;
        try {
            const raw = localStorage.getItem('hofherr_checkout_consent_v1');
            if (raw) savedConsent = JSON.parse(raw);
        } catch {
            /* ignore */
        }
        const defaultConsentText =
            paymentMethod === 'instore'
                ? `Pay at Store · Final total based on exact scale weight at pickup (est. ${fmtTotal(total)}, max ${fmtTotal(maxTotalCapped)}).`
                : buildCardConsentText(effectiveUpfrontDeposit, fmtTotal(maxTotalCapped));

        startTransition(async () => {
            try {
                const res = await fetch('/api/checkout', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        items: cart,
                        contact: contactPayload,
                        orderNote: combinedOrderNote,
                        customerId: sessionUser?.id,
                        giftCardCode: appliedGiftCard?.code ?? null,
                        promoCode: appliedPromo?.code ?? null,
                        storeId: activeStore,
                        paymentMethod,
                        paymentElement: paymentMethod === 'stripe' && Boolean(stripePromise),
                        consent: {
                            agreedAt: savedConsent?.agreedAt || new Date().toISOString(),
                            checkboxText:
                                paymentMethod === 'instore'
                                    ? defaultConsentText
                                    : savedConsent?.checkboxText || defaultConsentText,
                            depositAmount: paymentMethod === 'instore' ? 0 : effectiveUpfrontDeposit,
                            maxTotalCapped,
                            estimatedTotal: total,
                        },
                        smsMarketingOptIn,
                        emailMarketingOptIn,
                    }),
                });
                const data = await res.json();
                // The server looked up every price itself. If one changed since it went in the cart,
                // update the cart so the totals on screen are the real ones, then ask to confirm again.
                if (res.status === 409 && Array.isArray(data.priceUpdates)) {
                    const updates = new Map<string, string>(
                        (data.priceUpdates as { name: string; price: string }[]).map(u => [u.name, u.price])
                    );
                    const nextCart = cart.map(i => (updates.has(i.name) ? { ...i, price: updates.get(i.name) as string } : i));
                    setCart(nextCart);
                    setWeightConsentAgreed(false);
                    try {
                        const key = activeStore === 'butcher' ? 'hofherr_cart_butcher' : 'hofherr_cart_depot';
                        localStorage.setItem(`${key}_${STORAGE_VERSION}`, JSON.stringify(nextCart));
                        localStorage.removeItem('hofherr_checkout_consent_v1');
                    } catch {
                        // ignore storage errors
                    }
                }
                if (!res.ok) throw new Error(data.error ?? 'Checkout failed');
                try {
                    // Save recent items for 1-click "Buy Again" on /online-orders
                    localStorage.setItem(
                        'hofherr_recent_order_items_v1',
                        JSON.stringify(cart.slice(0, 10))
                    );
                } catch {
                    // ignore storage errors
                }
                if (data.clientSecret && stripePromise) {
                    setPaymentSession({
                        clientSecret: data.clientSecret,
                        intentType: data.intentType === 'setup' ? 'setup' : 'payment',
                        depositAmount: typeof data.depositAmount === 'number' ? data.depositAmount : effectiveUpfrontDeposit,
                    });
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                    return;
                }
                try {
                    const key = activeStore === 'butcher' ? 'hofherr_cart_butcher' : 'hofherr_cart_depot';
                    localStorage.removeItem(`${key}_${STORAGE_VERSION}`);
                    localStorage.removeItem(key);
                    localStorage.removeItem('hofherr_cart');
                } catch {
                    // ignore storage errors
                }
                if (data.url) {
                    clearCart();
                    window.location.href = data.url;
                } else {
                    const instoreOrderNumber = typeof data.orderNumber === 'string' ? data.orderNumber : '';
                    const instorePayload = {
                        name: resolvedName,
                        orderNumber: instoreOrderNumber,
                        pickupTime: pickupString,
                        storeId: activeStore,
                        summary: cart.map(i => `${i.name} x${i.qty} (${i.price})`).join(', '),
                        taxAmount: tax.toFixed(2),
                        totalAmount: total.toFixed(2),
                    };
                    try {
                        sessionStorage.setItem('hofherr_last_instore_order_v1', JSON.stringify(instorePayload));
                    } catch {
                        // ignore storage errors
                    }
                    clearCart();
                    const orderNumParam = instoreOrderNumber
                        ? `&orderNumber=${encodeURIComponent(instoreOrderNumber)}`
                        : '';
                    navigateTo(`/order/success?instore=true${orderNumParam}&storeId=${activeStore}`);
                }
            } catch (err) {
                setStripeError(err instanceof Error ? err.message : 'Something went wrong.');
            }
        });
    };

    // ── Derived ────────────────────────────────────────────────────────────
    const estimateLineAmount = (i: CartItem) => {
        const unit = parseItemPrice(i.price);
        if (!isWeightedPrice(String(i.price ?? ''))) return round2(unit * i.qty);
        return round2(unit * estimateStandardLb(i.name, i.desc) * i.qty);
    };
    const subtotal = round2(cart.reduce((s, i) => s + estimateLineAmount(i), 0));
    const promoDiscountDollars = appliedPromo ? Math.min(subtotal, round2(appliedPromo.discountCents / 100)) : 0;
    // Per-item, per-location Illinois sales tax (groceries vs prepared food & other items).
    const taxBreakdown = computeOrderTax(
        cart.map((i) => ({
            name: i.name,
            desc: i.desc,
            amount: estimateLineAmount(i),
            taxCategory: i.taxCategory,
        })),
        activeStore
    );
    const tax = taxBreakdown.tax;
    const total = round2(Math.max(0, subtotal - promoDiscountDollars) + tax);

    const handleApplyPromo = async () => {
        if (!promoInput.trim() || promoChecking) return;
        setPromoChecking(true);
        setPromoError('');
        try {
            const res = await fetch('/api/promo-codes/validate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ code: promoInput.trim(), subtotalCents: Math.round(subtotal * 100) }),
            });
            if (!res.ok) {
                const errBody: { error?: string } = await res.json().catch(() => ({}));
                setAppliedPromo(null);
                setPromoError(errBody.error || 'Invalid promo code.');
                return;
            }
            const data: { code?: string; label?: string; discountCents?: number; discountFormatted?: string } =
                await res.json();
            if (data.code && typeof data.discountCents === 'number') {
                setAppliedPromo({
                    code: data.code,
                    label: data.label || data.discountFormatted || '',
                    discountCents: data.discountCents,
                    discountFormatted: data.discountFormatted || `$${(data.discountCents / 100).toFixed(2)}`,
                });
                setPromoInput('');
            }
        } catch {
            setPromoError('Could not validate promo code right now.');
        } finally {
            setPromoChecking(false);
        }
    };
    const hasWeightedItems = cart.some((i) => isWeightedPrice(String(i.price ?? '')));
    const rawMaxSubtotal = round2(
        cart.reduce((s, i) => {
            const unit = parseItemPrice(i.price);
            const weighted = isWeightedPrice(String(i.price ?? ''));
            if (!weighted) return s + unit * i.qty;
            const lb = estimateStandardLb(i.name, i.desc);
            return s + unit * lb * i.qty * (1 + WEIGHT_TOLERANCE);
        }, 0)
    );
    const maxSubtotalCapped = capOrderMaxTotal(subtotal, rawMaxSubtotal);
    const maxTotalCapped = round2(
        maxSubtotalCapped +
            computeMaxTax(
                taxBreakdown,
                subtotal,
                maxSubtotalCapped,
                cart.filter((i) => isWeightedPrice(String(i.price ?? '')))
            )
    );
    const hasHolidayItem = useMemo(() => cartHasHolidayItem(cart.map(i => i.name)), [cart]);
    const holidayActive = Boolean(kitchenStatus.holidayPreOrder?.enabled && hasHolidayItem);
    const holidayCutoffPassed = Boolean(
        holidayActive &&
            kitchenStatus.holidayPreOrder?.orderCutoffDate &&
            now.toISOString().slice(0, 10) > kitchenStatus.holidayPreOrder.orderCutoffDate
    );

    const depositInfo = getDepositSummary(subtotal);
    // Same rule as the checkout server: a real deposit on every card order (holiday deposit when holiday
    // pre-orders are on), never more than the estimate, with the card saved for the weighed balance.
    const effectiveUpfrontDeposit =
        paymentMethod === 'instore'
            ? 0
            : getUpfrontDeposit(subtotal, holidayActive ? kitchenStatus.holidayPreOrder?.depositDollars ?? 50 : null);
    const hasUpfrontDeposit = effectiveUpfrontDeposit >= 0.5;
    const estBalanceWithTax = round2(Math.max(0, total - effectiveUpfrontDeposit));

    const thumbVars = {
        '--thumb-left': `${dateThumbLeft}px`,
        '--thumb-width': `${dateThumbWidth}px`,
    } as CSSProperties;

    const cutoffCardClass =
        cutoffInfo.state === 'open'
            ? `${styles.hoursCutoffCard} ${styles.hoursCutoffCardOpen}`
            : cutoffInfo.state === 'buffer'
                ? `${styles.hoursCutoffCard} ${styles.hoursCutoffCardBuffer}`
                : `${styles.hoursCutoffCard} ${styles.hoursCutoffCardClosed}`;

    const badgeClass =
        cutoffInfo.state === 'open'
            ? `${styles.statusBadge} ${styles.statusBadgeOpen}`
            : cutoffInfo.state === 'buffer'
                ? `${styles.statusBadge} ${styles.statusBadgeBuffer}`
                : `${styles.statusBadge} ${styles.statusBadgeClosed}`;

    if (!hydrated) {
        return <main className={styles.page} aria-busy="true" />;
    }

    return (
        <main className={styles.page}>
            {/* Back link */}
            <Link href="/online-orders" className={styles.backLink}>
                ← Back to Shop
            </Link>

            <div className={styles.layout}>
                {/* ── Left: Form ── */}
                <div className={styles.formCol}>
                    <h1 className={styles.heading}>Complete Your Order</h1>

                    {/* Store pickup banner (locked to the store the customer shopped from) */}
                    <div className={`${styles.storeBanner} ${activeStore === 'depot' ? styles.storeBannerDepot : ''}`}>
                        <span className={styles.storeBannerLocation}>
                            📍 Pickup at: {activeStore === 'butcher' ? 'The Butcher Shop (300 Happ Rd, Northfield)' : 'The Depot (754 Elm St, Winnetka)'}
                        </span>
                    </div>

                    {cart.length > 50 && (
                        <div className={styles.errorBox} role="alert">
                            ⚠️ Your cart has <strong>{cart.length}</strong> different items (maximum 50 per online order).
                            Please remove {cart.length - 50} {cart.length - 50 === 1 ? 'item' : 'items'} in your cart
                            before completing checkout.
                        </div>
                    )}

                    {/* ── Store Hours & 2-Hour Same-Day Cutoff Buffer Card ── */}
                    <section aria-labelledby="checkout-hours-heading" className={cutoffCardClass}>
                        <div className={styles.cutoffTopRow}>
                            <span id="checkout-hours-heading" className={badgeClass}>
                                {cutoffInfo.badgeText}
                            </span>
                            {cutoffInfo.countdownLabel ? (
                                <span
                                    className={`${styles.cutoffClockPill} ${
                                        cutoffInfo.countdownUrgency === 'urgent'
                                            ? styles.cutoffClockUrgent
                                            : cutoffInfo.countdownUrgency === 'soon'
                                                ? styles.cutoffClockSoon
                                                : styles.cutoffClockCalm
                                    }`}
                                >
                                    <span aria-hidden="true">⏱</span>
                                    {cutoffInfo.countdownLabel}
                                </span>
                            ) : (
                                <span className={styles.todayHoursTag}>{cutoffInfo.todayTag}</span>
                            )}
                        </div>

                        <p className={styles.cutoffHeadline}>{cutoffInfo.headline}</p>

                        <div className={styles.hoursScheduleGrid}>
                            {STORE_WEEKLY_GROUPS[activeStore].map(group => {
                                const isTodayGroup = group.dayNums.includes(now.getDay());
                                return (
                                    <div
                                        key={group.daysLabel}
                                        className={`${styles.hoursScheduleItem} ${isTodayGroup ? styles.hoursScheduleItemToday : ''}`}
                                    >
                                        <span className={styles.scheduleDay}>
                                            {group.daysLabel}
                                            {isTodayGroup && <span className={styles.todayPill}>TODAY</span>}
                                        </span>
                                        {group.isClosed ? (
                                            <span className={styles.scheduleClosed}>{group.hoursLabel}</span>
                                        ) : (
                                            <span className={styles.scheduleHours}>{group.hoursLabel}</span>
                                        )}
                                        <span className={styles.scheduleCutoff}>{group.cutoffLabel}</span>
                                    </div>
                                );
                            })}
                        </div>
                        <p className={styles.cutoffHeadline}>
                            <strong>Pickup Instructions ({STORE_LOCATIONS[activeStore].shortName}):</strong>{' '}
                            {STORE_LOCATIONS[activeStore].pickupInstructions}
                        </p>
                    </section>

                    {/* ── AUTH STEP ── */}
                    {step === 'auth' && (
                        <div className={styles.authBox}>
                            <h2 className={styles.authTitle}>
                                {authMode === 'forgot' ? 'Reset Password' : authMode === 'register' ? 'Create Account' : 'Sign In to Checkout'}
                            </h2>
                            <p className={styles.authSub}>
                                {authMode === 'forgot' ? "We'll send you a reset link." : authMode === 'register' ? 'Join for faster checkout & rewards.' : 'Sign in to continue.'}
                            </p>

                            {authNotice && <p className={styles.successMsg}>✅ {authNotice}</p>}

                            {/* Social buttons */}
                            {authMode !== 'forgot' && (
                                <div className={styles.socialRow}>
                                    <button type="button" className={styles.socialBtn} onClick={() => signIn('google', { callbackUrl: '/checkout' })}>
                                        <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 01-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" fill="#4285F4" /><path d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 009 18z" fill="#34A853" /><path d="M3.964 10.71A5.41 5.41 0 013.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 000 9c0 1.452.348 2.827.957 4.042l3.007-2.332z" fill="#FBBC05" /><path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 00.957 4.958L3.964 6.29C4.672 4.163 6.656 3.58 9 3.58z" fill="#EA4335" /></svg>
                                        Google
                                    </button>
                                </div>
                            )}

                            {authMode !== 'forgot' && <div className={styles.dividerOr}><span>or continue with email</span></div>}

                            {/* Forgot */}
                            {authMode === 'forgot' && (
                                <form onSubmit={handleForgot} className={styles.authForm}>
                                    {forgotSuccess ? (
                                        <p className={styles.successMsg}>✅ Reset link sent! Check your inbox.</p>
                                    ) : (
                                        <>
                                            <input className={styles.authInput} type="email" aria-label="Email address for password reset" placeholder="Your email" value={forgotEmail} onChange={e => setForgotEmail(e.target.value)} required autoComplete="email" />
                                            {authError && <p className={styles.authError}>⚠️ {authError}</p>}
                                            <button type="submit" className={styles.authBtn} disabled={authLoading}>{authLoading ? 'Sending…' : 'Send Reset Link'}</button>
                                        </>
                                    )}
                                    <button type="button" className={styles.switchLink} onClick={() => setAuthMode('login')}>← Back to sign in</button>
                                </form>
                            )}

                            {/* Register */}
                            {authMode === 'register' && (
                                <form onSubmit={handleRegister} className={styles.authForm}>
                                    <div className={styles.authGrid}>
                                        <input className={styles.authInput} type="text" aria-label="Full Name" placeholder="Full Name" value={registerData.name} onChange={e => setRegisterData(d => ({ ...d, name: e.target.value }))} required autoComplete="name" />
                                        <input className={styles.authInput} type="tel" aria-label="Phone" placeholder="Phone" value={registerData.phone} onChange={e => setRegisterData(d => ({ ...d, phone: formatPhoneNumber(e.target.value) }))} required autoComplete="tel" />
                                        <input className={styles.authInput} type="email" aria-label="Email" placeholder="Email" value={registerData.email} onChange={e => setRegisterData(d => ({ ...d, email: e.target.value }))} required autoComplete="email" />
                                        <input className={styles.authInput} type="password" aria-label="Password" placeholder="Password" value={registerData.password} onChange={e => setRegisterData(d => ({ ...d, password: e.target.value }))} required autoComplete="new-password" />
                                    </div>
                                    <div className={styles.authGrid}>
                                        <input className={styles.authInput} type="text" aria-label="Street Address" placeholder="Street Address" value={registerData.address} onChange={e => setRegisterData(d => ({ ...d, address: e.target.value }))} required autoComplete="address-line1" />
                                        <input className={styles.authInput} type="text" aria-label="ZIP or Postal Code" placeholder="ZIP / Postal Code" value={registerData.postalCode} onChange={e => setRegisterData(d => ({ ...d, postalCode: e.target.value }))} autoComplete="postal-code" />
                                    </div>
                                    {authError && <p className={styles.authError}>⚠️ {authError}</p>}
                                    <button type="submit" className={styles.authBtn} disabled={authLoading}>{authLoading ? 'Creating…' : 'Create Account'}</button>
                                    <div className={styles.switchRow}>
                                        <span>Already have an account?</span>
                                        <button type="button" className={styles.switchLink} onClick={() => setAuthMode('login')}>Sign in</button>
                                    </div>
                                </form>
                            )}

                            {/* Login */}
                            {authMode === 'login' && (
                                <form onSubmit={handleLogin} className={styles.authForm}>
                                    <input className={styles.authInput} type="email" aria-label="Email" placeholder="Email" value={loginData.email} onChange={e => setLoginData(d => ({ ...d, email: e.target.value }))} required autoComplete="email" />
                                    <input className={styles.authInput} type="password" aria-label="Password" placeholder="Password" value={loginData.password} onChange={e => setLoginData(d => ({ ...d, password: e.target.value }))} required autoComplete="current-password" />
                                    {authError && <p className={styles.authError}>⚠️ {authError}</p>}
                                    <button type="submit" className={styles.authBtn} disabled={authLoading}>{authLoading ? 'Signing in…' : 'Sign In'}</button>
                                    <div className={styles.switchRow}>
                                        <button type="button" className={styles.switchLink} onClick={() => setAuthMode('forgot')}>Forgot password?</button>
                                        <button type="button" className={styles.switchLink} onClick={() => setAuthMode('register')}>Create account</button>
                                    </div>
                                    <div className={styles.dividerOr}><span>or</span></div>
                                    <button type="button" className={styles.guestBtn} onClick={() => setGuestProceeded(true)}>Continue as Guest →</button>
                                </form>
                            )}
                        </div>
                    )}

                    {/* ── DARK-THEMED IN-PAGE STRIPE PAYMENT ELEMENT ── */}
                    {step === 'form' && paymentSession && stripePromise && (
                        <StripePaymentElementBox
                            stripePromise={stripePromise}
                            clientSecret={paymentSession.clientSecret}
                            intentType={paymentSession.intentType}
                            depositAmount={paymentSession.depositAmount}
                            estimatedTotalFormatted={fmtTotal(total)}
                            customerName={resolvedName}
                            customerEmail={resolvedEmail}
                            customerPhone={resolvedPhone}
                            onBack={() => setPaymentSession(null)}
                        />
                    )}

                    {/* ── FORM STEP ── */}
                    {step === 'form' && !paymentSession && (
                        <form onSubmit={handleSubmit} className={styles.checkoutForm}>
                            {/* Contact info (guests only — signed-in account card sits in Order Summary) */}
                            {!isAuthenticated && (
                            <div className={styles.section}>
                                    <div className={styles.contactGrid}>
                                        <div className={styles.contactLeft}>
                                            <input
                                                required
                                                name="name"
                                                id="checkout-name"
                                                aria-label="Full Name"
                                                autoComplete="name"
                                                className={styles.input}
                                                placeholder="Full Name"
                                                value={resolvedName}
                                                onChange={e => setNameInput(e.target.value)}
                                            />
                                            <div className={styles.inputRow}>
                                                <input
                                                    required
                                                    name="tel"
                                                    id="checkout-phone"
                                                    aria-label="Mobile phone number (required)"
                                                    autoComplete="tel"
                                                    type="tel"
                                                    className={`${styles.input} ${contactPref === 'phone' ? styles.inputPreferred : ''}`}
                                                    placeholder="(847) 555-0100 (Required)"
                                                    value={resolvedPhone}
                                                    onChange={e => setPhoneInput(formatPhoneNumber(e.target.value))}
                                                />
                                                <input
                                                    required
                                                    name="email"
                                                    id="checkout-email"
                                                    aria-label="Email Address (required)"
                                                    autoComplete="email"
                                                    type="email"
                                                    className={`${styles.input} ${contactPref === 'email' ? styles.inputPreferred : ''}`}
                                                    placeholder="Email Address (Required)"
                                                    value={resolvedEmail}
                                                    onChange={e => setEmailInput(e.target.value)}
                                                />
                                            </div>
                                        </div>
                                        <div className={styles.contactRight}>
                                            <p className={styles.reachLabel}>HOW SHOULD WE REACH YOU?</p>
                                            <div className={styles.prefRow}>
                                                <button
                                                    type="button"
                                                    aria-pressed={contactPref === 'phone'}
                                                    className={`${styles.prefBtn} ${contactPref === 'phone' ? styles.prefBtnActive : ''}`}
                                                    onClick={() => setContactPref('phone')}
                                                >
                                                    📞 Call Me
                                                </button>
                                                <button
                                                    type="button"
                                                    aria-pressed={contactPref === 'email'}
                                                    className={`${styles.prefBtn} ${contactPref === 'email' ? styles.prefBtnActive : ''}`}
                                                    onClick={() => setContactPref('email')}
                                                >
                                                    ✉️ Email Me
                                                </button>
                                            </div>
                                            <p className={styles.prefHint}>
                                                {contactPref === 'phone'
                                                    ? "We'll call your phone when your cuts are ready."
                                                    : "We'll email your inbox when your cuts are ready."}
                                            </p>
                                        </div>
                                    </div>
                            </div>
                            )}

                            {/* Note: Curbside Trunk Drop-Off is paused because customers pay inside at the counter;
                                re-enable only once a handheld tablet/phone card reader or card-on-file balance charging is active. */}
                            {/* Date & time picker */}
                            <div className={styles.section}>
                                <h2 className={styles.sectionLabel}>SELECT PICKUP DAY &amp; TIME</h2>

                                {!cutoffInfo.isSameDayAvailable && (
                                    <div className={styles.nextBizBanner}>
                                        📅 <strong>Scheduled for Next Business Day:</strong> Because today&apos;s{' '}
                                        {activeStore === 'depot'
                                            ? '1:30 PM same-day cutoff'
                                            : `${CUTOFF_BUFFER_HOURS}-hour closing cutoff`}{' '}
                                        has passed (or the store is closed), your earliest pickup is{' '}
                                        <strong>{cutoffInfo.nextDateLabel} starting at {cutoffInfo.nextOpenLabel}</strong>.
                                    </div>
                                )}

                                <div
                                    className={
                                        kitchenStatus.kitchenLoad === 'paused'
                                            ? styles.kitchenBannerPaused
                                            : kitchenStatus.kitchenLoad === 'busy'
                                                ? styles.kitchenBannerBusy
                                                : styles.kitchenBannerNormal
                                    }
                                >
                                    {holidayActive && kitchenStatus.holidayPreOrder && (
                                        <div className={styles.cutoffBanner}>
                                            🦃 <strong>{kitchenStatus.holidayPreOrder.name}:</strong>{' '}
                                            {holidayCutoffPassed
                                                ? `Pre-order cutoff (${kitchenStatus.holidayPreOrder.orderCutoffDate}) has passed — call (847) 441-MEAT for counter availability.`
                                                : `Pickup window ${kitchenStatus.holidayPreOrder.pickupStartDate} – ${kitchenStatus.holidayPreOrder.pickupEndDate} · $${kitchenStatus.holidayPreOrder.depositDollars} holiday deposit applied at pickup.`}
                                        </div>
                                    )}
                                    {hasExtendedItemPrep && (
                                        <div className={styles.cutoffBanner}>
                                            ⏱️ <strong>Item Prep Time:</strong> {itemPrepRequirement.itemName} requires{' '}
                                            {formatDurationMinutes(itemPrepRequirement.maxMinutes)} advance prep — earliest pickup adjusted automatically.
                                        </div>
                                    )}
                                    {kitchenStatus.kitchenLoad === 'paused'
                                        ? `🔴 Online Ordering Snoozed${kitchenStatus.pauseUntil ? ` until ${formatIsoTime12(kitchenStatus.pauseUntil)}` : ''} · Schedule a later pickup window`
                                        : kitchenStatus.kitchenLoad === 'busy'
                                            ? `🟡 Rush Active · ${effectiveLeadMinutes} min lead time · Max ${kitchenStatus.maxOrdersPerSlot}/slot · ${kitchenStatus.maxDaysAhead}-day window`
                                            : `🟢 Pickup Open · ${effectiveLeadMinutes} min lead time · ${activeStore === 'depot' ? '1:30 PM same-day cutoff' : `${Math.round(kitchenStatus.dailyCutoffMinutesBeforeClose / 60 * 10) / 10}h closing cutoff`} · Book up to ${kitchenStatus.maxDaysAhead} days ahead`}
                                </div>

                                {/* Step 1: Pick a Day */}
                                <div className={styles.pickupStepRow}>
                                    <span className={styles.pickupStepLabel}>
                                        <span className={styles.pickupStepNum} aria-hidden="true">1</span>
                                        Choose a Pickup Day
                                    </span>
                                    {activeDateLabel && (
                                        <span className={styles.pickupStepSelected}>✓ {activeDateLabel}</span>
                                    )}
                                </div>

                                {/* Date scroll */}
                                <div className={styles.dateSelectorContainer}>
                                    <div className={styles.dateScrollTrack}>
                                        {dateThumbWidth > 0 && (
                                            <div ref={dateThumbRef} className={styles.dateScrollThumb} style={thumbVars} />
                                        )}
                                    </div>
                                    <div
                                        ref={dateScrollRef}
                                        onScroll={updateDateThumb}
                                        className={styles.dateScrollViewport}
                                    >
                                        <div className={styles.dateScrollRow} role="group" aria-label="Select pickup day">
                                            {availableDates.map((date, idx) => {
                                                const isDateToday = date.toDateString() === now.toDateString();
                                                const isSelectedDay = selectedDateIdx === idx;
                                                return (
                                                    <button
                                                        key={date.toISOString()}
                                                        type="button"
                                                        aria-pressed={isSelectedDay}
                                                        className={`${styles.dateBtn} ${isSelectedDay ? styles.dateBtnActive : ''}`}
                                                        onClick={() => {
                                                            setSelectedDateIdx(idx);
                                                            setSelectedSlotValue('');
                                                        }}
                                                    >
                                                        <span className={styles.dateDay}>{WEEKDAYS_SHORT[date.getDay()]}</span>
                                                        <span className={styles.dateNum}>{date.getDate()}</span>
                                                        {idx === 0 && (
                                                            <span className={styles.dateTag}>
                                                                {isDateToday ? 'TODAY' : 'NEXT BIZ'}
                                                            </span>
                                                        )}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </div>

                                {/* Step 2: Pick a Time Window */}
                                <div className={styles.pickupStepRow}>
                                    <span className={styles.pickupStepLabel}>
                                        <span className={styles.pickupStepNum} aria-hidden="true">2</span>
                                        Choose a Pickup Time Window
                                    </span>
                                    <span className={effectiveSlotValue ? styles.pickupStepSelected : styles.pickupStepHint}>
                                        {effectiveSlotValue ? `✓ ${effectiveSlotValue}` : 'Tap an available time below'}
                                    </span>
                                </div>

                                {/* Time slots */}
                                <div className={styles.timeGrid} role="group" aria-label="Select pickup time">
                                    {availableSlots.length > 0 ? (
                                        availableSlots.map((slot, slotIdx) => {
                                            const isActive = effectiveSlotValue === slot.value;
                                            const slotKey = `${activeDateLabel} at ${slot.value}`;
                                            const booked = kitchenStatus.slotCounts[slotKey] ?? 0;
                                            const bookedItems = kitchenStatus.slotItemCounts[slotKey] ?? 0;
                                            const remaining = Math.max(0, kitchenStatus.maxOrdersPerSlot - booked);
                                            const exceedsItemCap =
                                                bookedItems > 0 && bookedItems + cartItemCount > kitchenStatus.maxItemsPerSlot;
                                            const isActiveDateToday = activeDate?.toDateString() === now.toDateString();
                                            const isRushDelayed =
                                                isActiveDateToday &&
                                                ((kitchenStatus.kitchenLoad === 'busy' && slotIdx === 0) ||
                                                    (kitchenStatus.kitchenLoad === 'paused' && slotIdx < 2));
                                            const isFull = remaining === 0 || exceedsItemCap;

                                            if (slot.disabled || isFull || isRushDelayed) {
                                                return (
                                                    <button key={slot.value} type="button" disabled className={styles.timeSlotBtnDisabled}>
                                                        <span>{slot.label || slot.value}</span>
                                                        {isFull && <span className={styles.slotCapTag}>Full</span>}
                                                        {!isFull && isRushDelayed && <span className={styles.slotCapTag}>Rush</span>}
                                                    </button>
                                                );
                                            }
                                            return (
                                                <button
                                                    key={slot.value}
                                                    type="button"
                                                    aria-pressed={isActive}
                                                    className={`${styles.timeSlotBtn} ${isActive ? styles.timeSlotBtnActive : ''}`}
                                                    onClick={() => setSelectedSlotValue(slot.value)}
                                                >
                                                    <span>{slot.label || slot.value}</span>
                                                    {remaining <= 3 && (
                                                        <span className={styles.slotCapTag}>{remaining} left</span>
                                                    )}
                                                </button>
                                            );
                                        })
                                    ) : (
                                        <p className={styles.noSlots}>No slots available for this day.</p>
                                    )}
                                </div>
                            </div>

                            {/* Cut & Prep Quick Options + Special Instructions */}
                            <div className={styles.section}>
                                <div className={styles.contactPrefLabel}>Cut Thickness, Count vs. Weight &amp; Butcher Notes</div>
                                <div className={styles.contactPrefRow} role="group" aria-label="Quick cut and prep modifiers">
                                    {['1" thick', '1.5" thick', '2" thick', 'Trimmed', 'Butterflied', 'Order by count', 'Order by exact weight'].map(chip => (
                                        <button
                                            key={chip}
                                            type="button"
                                            className={styles.contactPrefBtn}
                                            onClick={() =>
                                                setOrderNote(prev => {
                                                    const trimmed = prev.trim();
                                                    if (trimmed.toLowerCase().includes(chip.toLowerCase())) return prev;
                                                    return trimmed ? `${trimmed}, ${chip}` : chip;
                                                })
                                            }
                                        >
                                            + {chip}
                                        </button>
                                    ))}
                                </div>
                                <textarea
                                    className={styles.noteArea}
                                    aria-label="Special instructions (optional)"
                                    placeholder='Thickness (e.g. 1.5" ribeyes), count vs. exact weight, trim/tie instructions (optional)…'
                                    value={orderNote}
                                    onChange={e => setOrderNote(e.target.value)}
                                    rows={2}
                                />
                            </div>

                            {/* Gift Card Redemption */}
                            <div className={styles.section}>
                                <div className={styles.giftCardRow}>
                                    <input
                                        type="text"
                                        value={giftCardInput}
                                        onChange={(e) => setGiftCardInput(e.target.value)}
                                        placeholder="Hofherr Gift Card code (optional)"
                                        aria-label="Hofherr Gift Card code"
                                        className={styles.giftCardInput}
                                    />
                                    <button
                                        type="button"
                                        className={styles.giftCardBtn}
                                        disabled={giftCardChecking || !giftCardInput.trim()}
                                        onClick={() => void handleApplyGiftCard()}
                                    >
                                        {giftCardChecking ? 'Checking…' : 'Apply'}
                                    </button>
                                </div>
                                {appliedGiftCard && (
                                    <p className={styles.giftCardOk}>
                                        ✓ Gift card <strong>{appliedGiftCard.code}</strong> applied (up to {appliedGiftCard.balanceFormatted} deducted at payment).
                                    </p>
                                )}
                                {giftCardError && <p className={styles.stripeError}>⚠️ {giftCardError}</p>}
                            </div>

                            {/* Promo / Coupon Code */}
                            <div className={styles.section}>
                                <div className={styles.giftCardRow}>
                                    <input
                                        type="text"
                                        value={promoInput}
                                        onChange={e => setPromoInput(e.target.value)}
                                        placeholder="Promo / coupon code (optional)"
                                        aria-label="Promo or coupon code"
                                        className={styles.giftCardInput}
                                    />
                                    <button
                                        type="button"
                                        className={styles.giftCardBtn}
                                        disabled={promoChecking || !promoInput.trim()}
                                        onClick={() => void handleApplyPromo()}
                                    >
                                        {promoChecking ? 'Checking…' : 'Apply'}
                                    </button>
                                </div>
                                {appliedPromo && (
                                    <p className={styles.giftCardOk}>
                                        ✓ Promo <strong>{appliedPromo.code}</strong> ({appliedPromo.label}) applied: −{fmtTotal(promoDiscountDollars)}.{' '}
                                        <button
                                            type="button"
                                            className={styles.giftCardBtn}
                                            onClick={() => setAppliedPromo(null)}
                                        >
                                            Remove
                                        </button>
                                    </p>
                                )}
                                {promoError && <p className={styles.stripeError}>⚠️ {promoError}</p>}
                            </div>

                            {/* Signed-in users without a saved phone (e.g. Google/Apple OAuth) must add a mobile number for pickup SMS */}
                            {needsAccountPhone && (
                                <div className={styles.section}>
                                    <h2 className={styles.sectionLabel}>MOBILE NUMBER FOR PICKUP SMS (REQUIRED)</h2>
                                    <input
                                        required
                                        name="tel"
                                        id="checkout-account-phone"
                                        aria-label="Mobile number for pickup SMS (required)"
                                        autoComplete="tel"
                                        type="tel"
                                        className={`${styles.input} ${styles.inputPreferred}`}
                                        placeholder="(847) 555-0100"
                                        aria-describedby="checkout-phone-hint"
                                        aria-invalid={resolvedPhone.length > 0 && !hasValidPhone}
                                        value={resolvedPhone}
                                        onChange={e => setPhoneInput(formatPhoneNumber(e.target.value))}
                                    />
                                    <p id="checkout-phone-hint" className={styles.prefHint}>
                                        {process.env.NEXT_PUBLIC_SMS_ENABLED === 'true'
                                            ? "We'll text you about this order only (confirmation and the moment your cuts are weighed & ready), and save this number to your account. Msg & data rates may apply. Reply STOP to opt out or HELP for help."
                                            : 'Used only if our butchers need to call you about your order or substitutions. Order confirmations and ready notices are sent by email.'}
                                    </p>
                                    {process.env.NEXT_PUBLIC_SMS_ENABLED === 'true' && (
                                        <label className={styles.consentCheck}>
                                            <input
                                                type="checkbox"
                                                checked={smsMarketingOptIn}
                                                onChange={e => setSmsMarketingOptIn(e.target.checked)}
                                            />
                                            <span>Optional SMS specials: {SMS_MARKETING_CONSENT_TEXT}</span>
                                        </label>
                                    )}
                                    <label className={styles.consentCheck}>
                                        <input
                                            type="checkbox"
                                            checked={emailMarketingOptIn}
                                            onChange={e => setEmailMarketingOptIn(e.target.checked)}
                                        />
                                        <span>Optional weekly specials email: {EMAIL_MARKETING_CONSENT_TEXT}</span>
                                    </label>
                                </div>
                            )}

                            {/* Payment method */}
                            <div className={styles.section}>
                                <div className={styles.payRow} role="radiogroup" aria-label="Payment method">
                                    <label className={`${styles.payBtn} ${paymentMethod === 'instore' ? styles.payBtnActive : ''}`}>
                                        <input type="radio" name="paymentMethod" value="instore" checked={paymentMethod === 'instore'} onChange={() => setPaymentMethod('instore')} className={styles.hiddenRadio} />
                                        🏪 Pay at Store (No Online Card Fee)
                                    </label>
                                    <label className={`${styles.payBtn} ${paymentMethod === 'stripe' ? styles.payBtnActive : ''}`}>
                                        <input type="radio" name="paymentMethod" value="stripe" checked={paymentMethod === 'stripe'} onChange={() => setPaymentMethod('stripe')} className={styles.hiddenRadio} />
                                        💳 Pay Online (Card / Apple Pay / Google Pay)
                                    </label>
                                </div>
                            </div>

                            {paymentMethod === 'stripe' && (
                                <label className={styles.consentCheck}>
                                    <input
                                        type="checkbox"
                                        required
                                        aria-required="true"
                                        aria-describedby="checkout-consent-desc"
                                        checked={weightConsentAgreed}
                                        onChange={(e) => {
                                            const checked = e.target.checked;
                                            setWeightConsentAgreed(checked);
                                            if (checked) {
                                                try {
                                                    const checkboxText = buildCardConsentText(effectiveUpfrontDeposit, fmtTotal(maxTotalCapped));
                                                    localStorage.setItem(
                                                        'hofherr_checkout_consent_v1',
                                                        JSON.stringify({
                                                            agreedAt: new Date().toISOString(),
                                                            checkboxText,
                                                        })
                                                    );
                                                } catch {
                                                    /* ignore */
                                                }
                                            }
                                        }}
                                    />
                                    <span id="checkout-consent-desc">
                                        {buildCardConsentText(effectiveUpfrontDeposit, fmtTotal(maxTotalCapped))}{' '}
                                        <Link href="/card-on-file-policy" target="_blank" rel="noopener noreferrer">
                                            Read Card-on-File &amp; Weight Policy
                                        </Link>
                                    </span>
                                </label>
                            )}

                            {stripeError && (
                                <p className={styles.stripeError} role="alert" aria-live="assertive">
                                    ⚠️ {stripeError}
                                </p>
                            )}

                            {isStaffSession && (
                                <p className={styles.stripeError} role="alert">
                                    ⚠️ You are signed in as staff. Staff and admin accounts cannot place online orders. Sign out of the admin console to order as a customer, or use the Walk-In tab at the counter.
                                </p>
                            )}

                            {paymentMethod === 'stripe' && (
                                <dl className={styles.payDisclosure} aria-label="What you pay today and at pickup">
                                    <div className={styles.payDisclosureRow}>
                                        <dt>Estimated order total</dt>
                                        <dd>
                                            {hasWeightedItems
                                                ? `About ${fmtTotal(total)} (never more than ${fmtTotal(maxTotalCapped)})`
                                                : fmtTotal(total)}
                                        </dd>
                                    </div>
                                    <div className={styles.payDisclosureRow}>
                                        <dt>Deposit due today</dt>
                                        <dd>{fmtTotal(effectiveUpfrontDeposit)}</dd>
                                    </div>
                                    <div className={styles.payDisclosureRow}>
                                        <dt>Estimated balance at pickup</dt>
                                        <dd>About {fmtTotal(estBalanceWithTax)}, paid at the counter or charged to your saved card</dd>
                                    </div>
                                    {hasWeightedItems && (
                                        <div className={styles.payDisclosureRow}>
                                            <dt>How the balance is set</dt>
                                            <dd>
                                                Actual net weight × posted price per lb, plus tax, minus your deposit. You&apos;re never charged for
                                                more than {Math.round(WEIGHT_TOLERANCE * 100)}% over the weight you ordered (and never more than ${MAX_OVERAGE_CAP} extra).
                                            </dd>
                                        </div>
                                    )}
                                    <div className={styles.payDisclosureRow}>
                                        <dt>Deposit terms</dt>
                                        <dd>100% applied to your order · refundable until cutting begins</dd>
                                    </div>
                                </dl>
                            )}

                            <div className={styles.formActions}>
                                {!isAuthenticated && (
                                    <button type="button" className={styles.backBtn} onClick={() => setGuestProceeded(false)}>← Back</button>
                                )}
                                <button
                                    type="submit"
                                    className={styles.submitBtn}
                                    disabled={isStaffSession || isPending || holidayCutoffPassed || !pickupString || !hasValidPhone || (paymentMethod === 'stripe' && !weightConsentAgreed)}
                                >
                                    {isPending
                                        ? 'Processing…'
                                        : paymentMethod === 'instore'
                                          ? 'Place Order — Pay at Store'
                                          : hasUpfrontDeposit
                                            ? `Pay ${fmtTotal(effectiveUpfrontDeposit)} Deposit · Place Order`
                                            : 'Save Card · Pay After Weighing'}
                                </button>
                            </div>
                            <p className={styles.secureNote}>
                                {paymentMethod === 'instore'
                                    ? '🏪 Reserve now, pay at the counter when you pick up — $0 online card fees · weighed cuts priced accurately at the block'
                                    : '🔒 Encrypted online checkout · Apple Pay, Google Pay & major cards accepted · 256-bit SSL'}
                            </p>
                        </form>
                    )}
                </div>

                {/* ── Right: Order Summary ── */}
                <aside className={styles.summaryCol} aria-label="Order Summary">
                    <div className={styles.summaryCard} data-lenis-prevent>
                        <h2 className={styles.summaryTitle}>Order Summary</h2>
                        <div className={styles.summaryItems}>
                            {cart.map((item) => (
                                <div key={`${item.name}-${item.note || ''}`} className={styles.summaryItem}>
                                    <div className={styles.summaryItemLeft}>
                                        <span className={styles.summaryItemName}>{item.name}</span>
                                        {item.note && <span className={styles.summaryItemNote}>📝 {item.note}</span>}
                                    </div>
                                    <div className={styles.summaryItemRight}>
                                        <span className={styles.summaryItemQty}>×{item.qty}</span>
                                        <span className={styles.summaryItemPrice}>{fmtTotal(estimateLineAmount(item))}</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                        <div className={styles.summaryDivider} />
                        <div className={styles.summaryRow}><span>Subtotal</span><span>{fmtTotal(subtotal)}</span></div>
                        {promoDiscountDollars > 0 && appliedPromo && (
                            <div className={styles.summaryRow}>
                                <span>Promo ({appliedPromo.code})</span>
                                <span>−{fmtTotal(promoDiscountDollars)}</span>
                            </div>
                        )}
                        {taxBreakdown.buckets.length === 0 ? (
                            <div className={styles.summaryRow}><span>Est. sales tax</span><span>{fmtTotal(0)}</span></div>
                        ) : (
                            taxBreakdown.buckets.map((b) => (
                                <div key={b.category} className={styles.summaryRow}>
                                    <span>Est. {b.label.charAt(0).toLowerCase() + b.label.slice(1)}</span>
                                    <span>{fmtTotal(b.tax)}</span>
                                </div>
                            ))
                        )}
                        <div className={styles.summaryTotal}><span>Est. Total</span><span>{fmtTotal(total)}</span></div>
                        {hasWeightedItems && (
                            <div className={styles.summaryCapRow}>
                                <span>Most you could pay (+5% cap, max +$15)</span>
                                <span>{fmtTotal(maxTotalCapped)}</span>
                            </div>
                        )}
                        {paymentMethod !== 'instore' && !holidayActive && (
                            <ul className={styles.summaryTierList} aria-label="Butcher Counter Credit schedule">
                                {DEPOSIT_TIERS.map((t) => (
                                    <li
                                        key={t.label}
                                        className={t.label === depositInfo.tier.label ? styles.summaryTierActive : ''}
                                    >
                                        <span>{t.label}</span>
                                        <span>{t.deposit > 0 ? `$${t.deposit} deposit` : 'None, card saved'}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <div className={styles.summaryDepositBox}>
                            <div className={styles.summaryDepositMain}>
                                <span>
                                    <strong>
                                        {paymentMethod === 'instore'
                                            ? 'Pay at Store · $0 Due Online'
                                            : holidayActive
                                              ? 'Holiday Pre-Order Deposit (Applied to Order)'
                                              : 'Order Deposit (Applied to Order)'}
                                    </strong>
                                    <span className={styles.summaryDepositRule}>
                                        {paymentMethod === 'instore'
                                            ? 'Pay exact scale weight at pickup · no online card fee'
                                            : '100% applied to your order · card saved for the weighed balance'}
                                    </span>
                                </span>
                                <span className={styles.summaryDepositVal}>
                                    {fmtTotal(effectiveUpfrontDeposit)}
                                </span>
                            </div>
                            <div className={styles.summaryDepositSub}>
                                <span>
                                    {paymentMethod === 'instore'
                                        ? 'Est. total at counter'
                                        : 'Est. balance after deposit & weighing'}
                                </span>
                                <span>
                                    {paymentMethod === 'instore' ? fmtTotal(total) : fmtTotal(estBalanceWithTax)}
                                </span>
                            </div>
                        </div>
                        <p className={styles.summaryNote}>
                            {paymentMethod === 'instore'
                                ? '*Final total based on exact scale weight at pickup.'
                                : '*Order deposit is 100% applied to your order · refundable until cutting begins. No card holds: the weighed balance is a new charge at pickup.'}
                        </p>
                        {pickupString && (
                            <div className={styles.pickupSummaryBar} role="status" aria-live="polite">
                                <div className={styles.pickupSummaryHeader}>
                                    <span className={styles.pickupSummaryCheck} aria-hidden="true">✓</span>
                                    <span className={styles.pickupSummaryEyebrow}>Your Pickup Window Is Set</span>
                                </div>
                                <div className={styles.pickupSummaryGrid}>
                                    <div className={styles.pickupSummaryCell}>
                                        <span className={styles.pickupSummaryField}>Date</span>
                                        <strong className={styles.pickupSummaryValue}>{activeDateLabel}</strong>
                                    </div>
                                    <div className={styles.pickupSummaryCell}>
                                        <span className={styles.pickupSummaryField}>Time</span>
                                        <strong className={styles.pickupSummaryTimeVal}>{effectiveSlotValue}</strong>
                                    </div>
                                    <div className={styles.pickupSummaryCell}>
                                        <span className={styles.pickupSummaryField}>Where</span>
                                        <strong className={styles.pickupSummaryValue}>
                                            {activeStore === 'butcher'
                                                ? 'Northfield · Counter'
                                                : 'Winnetka · The Depot'}
                                        </strong>
                                    </div>
                                </div>
                            </div>
                        )}
                        {isAuthenticated && (
                            <div className={`${styles.signedInCard} ${styles.summarySignedInCard}`}>
                                <div className={styles.signedInInfo}>
                                    <span className={styles.signedInTag}>Signed In Account</span>
                                    <span className={styles.signedInName}>{resolvedName}</span>
                                    <span className={styles.signedInDetails}>
                                        {[resolvedEmail, resolvedPhone].filter(Boolean).join(' · ')}
                                    </span>
                                </div>
                                <div className={styles.contactRight}>
                                    <p className={styles.reachLabel}>HOW SHOULD WE REACH YOU?</p>
                                    <div className={styles.prefRow}>
                                        <button
                                            type="button"
                                            aria-pressed={contactPref === 'phone'}
                                            className={`${styles.prefBtn} ${contactPref === 'phone' ? styles.prefBtnActive : ''}`}
                                            onClick={() => setContactPref('phone')}
                                        >
                                            📞 Call Me
                                        </button>
                                        <button
                                            type="button"
                                            aria-pressed={contactPref === 'email'}
                                            className={`${styles.prefBtn} ${contactPref === 'email' ? styles.prefBtnActive : ''}`}
                                            onClick={() => setContactPref('email')}
                                        >
                                            ✉️ Email Me
                                        </button>
                                    </div>
                                    <p className={styles.prefHint}>
                                        {contactPref === 'phone'
                                            ? `We'll call ${resolvedPhone || 'your phone'} with order updates.`
                                            : `We'll email ${resolvedEmail || 'your inbox'} with order updates.`}
                                    </p>
                                </div>
                            </div>
                        )}
                        <div className={styles.summaryAssure}>
                            <span className={styles.summaryAssureAvatar}>
                                <Image
                                    src="/assets/team/sean-hofherr-safety-seal.webp"
                                    alt="Sean Hofherr, owner and butcher at Hofherr Meat Co."
                                    width={80}
                                    height={106}
                                />
                            </span>
                            <p className={styles.summaryAssureText}>
                                <strong>Sean Hofherr &amp; his butchers cut this fresh.</strong>
                                <span>
                                    {activeStore === 'butcher' ? 'Northfield Butcher Shop' : 'Winnetka Depot'}
                                </span>
                            </p>
                        </div>
                    </div>
                </aside>
            </div>
        </main>
    );
}

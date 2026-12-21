import { readAttribution, toAnalyticsParams } from './attribution';

type GtagFn = (command: string, eventName: string, params?: Record<string, unknown>) => void;

function getGtag(): GtagFn | null {
    if (typeof window === 'undefined') return null;
    const candidate = (window as unknown as { gtag?: GtagFn }).gtag;
    return typeof candidate === 'function' ? candidate : null;
}

export type PurchasePayload = {
    orderId: string;
    /** Order total in dollars. */
    value: number;
    /** 'butcher' | 'depot' — which shop the order is for. */
    store?: string;
};

/**
 * Fires the GA4 purchase event with the first-touch campaign attached.
 *
 * This is what turns "the Depot reel got 4,000 views" into "the Depot reel
 * produced N orders worth $X": without a purchase event GA4 can report
 * sessions by campaign but never revenue.
 */
export function trackPurchase({ orderId, value, store }: PurchasePayload): void {
    const gtag = getGtag();
    if (!gtag) return;

    gtag('event', 'purchase', {
        transaction_id: orderId,
        value,
        currency: 'USD',
        ...(store ? { store } : {}),
        ...toAnalyticsParams(readAttribution()),
    });
}

/* First-touch campaign attribution.
 *
 * Why first-touch: someone sees the Depot reel on Instagram, lands on the site,
 * leaves, and comes back two days later by typing the address. Last-touch would
 * credit "direct" and the reel would look like it did nothing. First-touch keeps
 * the credit with whatever actually introduced them, for a 30-day window.
 *
 * Stored in a cookie rather than localStorage so the value is also readable
 * server-side on the order route if we ever want it stamped onto the order
 * record itself.
 */

/** Versioned so the shape can change later without reading stale cookies. */
export const ATTRIBUTION_COOKIE = 'hmc_attr_v1';
const MAX_AGE_DAYS = 30;

export type Attribution = {
    source: string;
    medium: string;
    campaign: string;
    content?: string;
    /** Which shop the link pointed at, when the link said. */
    store?: string;
    /** ISO date of first touch. */
    firstSeen: string;
    /** Where they first landed. */
    landingPath: string;
};

const FIELDS: Record<string, keyof Attribution> = {
    utm_source: 'source',
    utm_medium: 'medium',
    utm_campaign: 'campaign',
    utm_content: 'content',
};

/** Pulls campaign params out of a query string. Returns null when none are present. */
export function parseAttribution(search: string, landingPath: string): Attribution | null {
    const params = new URLSearchParams(search);
    if (!params.get('utm_source') && !params.get('utm_campaign')) return null;

    const out: Attribution = {
        source: params.get('utm_source') ?? 'unknown',
        medium: params.get('utm_medium') ?? 'unknown',
        campaign: params.get('utm_campaign') ?? 'unknown',
        firstSeen: new Date().toISOString().slice(0, 10),
        landingPath,
    };
    const content = params.get('utm_content');
    if (content) out.content = content;
    const store = params.get('store');
    if (store) out.store = store;

    for (const key of Object.keys(FIELDS)) {
        const raw = params.get(key);
        if (raw && raw.length > 120) return null; // junk / injection guard
    }
    return out;
}

export function readAttribution(): Attribution | null {
    if (typeof document === 'undefined') return null;
    const match = document.cookie.split('; ').find(c => c.startsWith(`${ATTRIBUTION_COOKIE}=`));
    if (!match) return null;
    try {
        const parsed: unknown = JSON.parse(decodeURIComponent(match.slice(ATTRIBUTION_COOKIE.length + 1)));
        if (parsed && typeof parsed === 'object' && 'source' in parsed) {
            return parsed as Attribution;
        }
        return null;
    } catch {
        return null;
    }
}

/** Writes only if nothing is stored yet, so the first touch is the one that sticks. */
export function persistFirstTouch(attribution: Attribution): boolean {
    if (typeof document === 'undefined') return false;
    if (readAttribution()) return false;
    const value = encodeURIComponent(JSON.stringify(attribution));
    const maxAge = MAX_AGE_DAYS * 24 * 60 * 60;
    document.cookie = `${ATTRIBUTION_COOKIE}=${value}; path=/; max-age=${maxAge}; SameSite=Lax`;
    return true;
}

/** Flattens to the custom dimensions sent alongside a GA4 event. */
export function toAnalyticsParams(a: Attribution | null): Record<string, string> {
    if (!a) return {};
    return {
        first_touch_source: a.source,
        first_touch_medium: a.medium,
        first_touch_campaign: a.campaign,
        ...(a.content ? { first_touch_content: a.content } : {}),
        ...(a.store ? { first_touch_store: a.store } : {}),
        first_touch_date: a.firstSeen,
    };
}

/* ── Server side ──────────────────────────────────────────────────────────── */

/** Reads the first-touch cookie from a request's Cookie header. */
export function parseAttributionCookie(cookieHeader: string | null): Attribution | null {
    if (!cookieHeader) return null;
    const match = cookieHeader.split('; ').find(c => c.startsWith(`${ATTRIBUTION_COOKIE}=`));
    if (!match) return null;
    try {
        const parsed: unknown = JSON.parse(decodeURIComponent(match.slice(ATTRIBUTION_COOKIE.length + 1)));
        if (!parsed || typeof parsed !== 'object' || !('source' in parsed)) return null;
        const a = parsed as Partial<Attribution>;
        if (typeof a.source !== 'string') return null;
        /* Re-clamp on the way in: the cookie is client-writable, so nothing from it
           is trusted at face value before it lands on an order record. */
        const clamp = (v: unknown) => (typeof v === 'string' ? v.slice(0, 120) : undefined);
        return {
            source: clamp(a.source) ?? 'unknown',
            medium: clamp(a.medium) ?? 'unknown',
            campaign: clamp(a.campaign) ?? 'unknown',
            content: clamp(a.content),
            store: clamp(a.store),
            firstSeen: clamp(a.firstSeen) ?? '',
            landingPath: clamp(a.landingPath) ?? '',
        };
    } catch {
        return null;
    }
}

/** Flattens to Stripe session metadata (string values only), so the webhook can read it back. */
export function attributionToMetadata(a: Attribution | null): Record<string, string> {
    if (!a) return {};
    return {
        attr_source: a.source,
        attr_medium: a.medium,
        attr_campaign: a.campaign,
        attr_content: a.content ?? '',
        attr_first_seen: a.firstSeen,
        attr_landing: a.landingPath.slice(0, 120),
    };
}

/** Rebuilds attribution from Stripe session metadata. */
export function attributionFromMetadata(meta: Record<string, string>): Attribution | null {
    if (!meta.attr_source && !meta.attr_campaign) return null;
    return {
        source: meta.attr_source || 'unknown',
        medium: meta.attr_medium || 'unknown',
        campaign: meta.attr_campaign || 'unknown',
        content: meta.attr_content || undefined,
        store: meta.attr_store || undefined,
        firstSeen: meta.attr_first_seen || '',
        landingPath: meta.attr_landing || '',
    };
}

/** Shape written onto the Sanity order document. */
export function attributionToOrderField(a: Attribution | null) {
    if (!a) return undefined;
    return {
        source: a.source,
        medium: a.medium,
        campaign: a.campaign,
        ...(a.content ? { content: a.content } : {}),
        ...(a.firstSeen ? { firstSeen: a.firstSeen } : {}),
        ...(a.landingPath ? { landingPath: a.landingPath } : {}),
    };
}

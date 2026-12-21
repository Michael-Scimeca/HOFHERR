/**
 * Local delivery (planned). Illinois only: North Shore ZIPs near the
 * Northfield shop. Not live yet; the site only checks a ZIP and takes
 * sign-ups for the launch. Minimum and fee are placeholders until the shop
 * sets them.
 */

export const DELIVERY_LIVE = false;
export const DELIVERY_MINIMUM = 75;

export const DELIVERY_ZIPS: Readonly<Record<string, string>> = {
    '60093': 'Northfield / Winnetka',
    '60043': 'Kenilworth',
    '60091': 'Wilmette',
    '60022': 'Glencoe',
    '60062': 'Northbrook',
    '60025': 'Glenview',
    '60026': 'Glenview',
    '60029': 'Golf',
    '60035': 'Highland Park',
    '60015': 'Deerfield',
    '60201': 'Evanston',
    '60202': 'Evanston',
    '60203': 'Evanston',
    '60076': 'Skokie',
    '60077': 'Skokie',
    '60053': 'Morton Grove',
};

export type DeliveryZipResult =
    | { ok: true; zip: string; area: string }
    | { ok: false; zip: string; reason: 'invalid' | 'outside' };

export function checkDeliveryZip(raw: string): DeliveryZipResult {
    const zip = (raw || '').trim().slice(0, 5);
    if (!/^\d{5}$/.test(zip)) return { ok: false, zip, reason: 'invalid' };
    const area = DELIVERY_ZIPS[zip];
    return area ? { ok: true, zip, area } : { ok: false, zip, reason: 'outside' };
}

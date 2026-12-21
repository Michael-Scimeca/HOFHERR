/**
 * Server-side price lookup for checkout.
 *
 * The browser's cart is never trusted for prices. For every item the checkout:
 *   1. looks the product up in the product database (Sanity) — sale price first, then regular price;
 *   2. if the database has no such product (or is unreachable), falls back to the site's own
 *      built-in lists (fallback catalog, bundles, cart add-ons, recipe shopping lists);
 *   3. refuses the item if it is in neither place.
 */
import { adminClient } from '@/sanity/adminClient';
import { BUTCHER_SHOP_CATEGORIES } from '@/app/online-orders/butcherCatalogData';
import { DEPOT_CATEGORIES, MAIN_CATEGORIES } from '@/app/online-orders/fallbackCatalogData';
import {
    CURATED_BUNDLES,
    DEPOT_GRAB_AND_GO_ITEMS,
    HOLIDAY_CHRISTMAS_ITEMS,
    MINI_CART_UPSELLS,
    isCallToOrderItem,
} from '@/app/online-orders/storefrontData';
import { BUNDLES, RECIPES } from '@/app/recipes/recipes';

export interface ServerPrice {
    /** Canonical display price, e.g. "$42.99/lb" or "$12.99". */
    price: string;
    source: 'database' | 'built-in';
    /** Taken by phone only, so checkout refuses it. */
    callToOrder?: boolean;
}

export function priceKey(name: string): string {
    return String(name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/** "$42.99/lb" → { cents: 4299, weighted: true }. null when there is no plain dollar amount. */
export function parsePrice(price: string | undefined | null): { cents: number; weighted: boolean } | null {
    const text = String(price ?? '');
    const match = text.match(/\$\s*(\d+(?:\.\d{1,2})?)/);
    if (!match) return null;
    return { cents: Math.round(Number.parseFloat(match[1]) * 100), weighted: /\/\s*lb\b/i.test(text) };
}

/** True when a price can actually be charged online (not "Call for Quote", "From $16/person", "Market Price"). */
export function isOrderableOnline(price: string | undefined | null): boolean {
    const text = String(price ?? '');
    if (/\b(from|call|quote|market|inquire|tbd)\b/i.test(text)) return false;
    if (/\/\s*(person|guest|p)\b/i.test(text)) return false;
    const parsed = parsePrice(text);
    return parsed !== null && parsed.cents > 0;
}

export function samePrice(a: string | undefined | null, b: string | undefined | null): boolean {
    const pa = parsePrice(a);
    const pb = parsePrice(b);
    return pa !== null && pb !== null && pa.cents === pb.cents && pa.weighted === pb.weighted;
}

let builtInCache: Map<string, string> | null = null;

/** Walks any nested data and records every { name, price } pair it finds (first one wins). */
function collect(node: unknown, into: Map<string, string>, depth = 0): void {
    if (!node || typeof node !== 'object' || depth > 8) return;
    if (Array.isArray(node)) {
        for (const child of node) collect(child, into, depth + 1);
        return;
    }
    const record = node as Record<string, unknown>;
    if (typeof record.name === 'string' && typeof record.price === 'string') {
        const key = priceKey(record.name);
        if (key && !into.has(key)) into.set(key, record.price);
    }
    for (const value of Object.values(record)) {
        if (value && typeof value === 'object') collect(value, into, depth + 1);
    }
}

function builtInPrices(): Map<string, string> {
    if (builtInCache) return builtInCache;
    const map = new Map<string, string>();
    // Order matters: the product catalogs win over bundles, add-ons and recipe lists.
    collect(BUTCHER_SHOP_CATEGORIES, map);
    collect(MAIN_CATEGORIES, map);
    collect(DEPOT_CATEGORIES, map);
    collect(HOLIDAY_CHRISTMAS_ITEMS, map);
    collect(DEPOT_GRAB_AND_GO_ITEMS, map);
    collect(CURATED_BUNDLES, map);
    collect(MINI_CART_UPSELLS, map);
    collect(BUNDLES, map);
    collect(RECIPES, map);
    builtInCache = map;
    return map;
}

/**
 * Resolve the authoritative price for each product name.
 * Keys of the returned map are `priceKey(name)`. A name missing from the map is not sold online.
 */
export async function resolveServerPrices(names: string[]): Promise<Map<string, ServerPrice>> {
    const keys = [...new Set(names.map(priceKey).filter(Boolean))];
    const resolved = new Map<string, ServerPrice>();
    if (keys.length === 0) return resolved;

    try {
        const rows = await adminClient.fetch<{ name?: string; price?: string; salePrice?: string; callToOrder?: boolean }[]>(
            `*[_type == "product" && lower(name) in $names && hiddenFromShop != true]{ name, price, salePrice, callToOrder }`,
            { names: keys }
        );
        for (const row of rows ?? []) {
            const key = priceKey(row.name ?? '');
            if (!key || resolved.has(key)) continue;
            const price = parsePrice(row.salePrice) ? row.salePrice : row.price;
            if (typeof price === 'string' && price.trim()) {
                resolved.set(key, {
                    price: price.trim(),
                    source: 'database',
                    callToOrder: isCallToOrderItem(row.name ?? '', row.callToOrder),
                });
            }
        }
    } catch (err) {
        console.error('[serverPrices] Product database lookup failed — using built-in prices only:', err);
    }

    const builtIn = builtInPrices();
    for (const key of keys) {
        if (resolved.has(key)) continue;
        const price = builtIn.get(key);
        if (price) resolved.set(key, { price, source: 'built-in', callToOrder: isCallToOrderItem(key) });
    }
    return resolved;
}

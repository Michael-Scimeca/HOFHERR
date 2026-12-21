/* Canonical geo coordinates for the two Hofherr Meat Co. locations.
 *
 * These are the single source of truth. Never hardcode lat/lng anywhere else —
 * the footer map, the Visit page, the JSON-LD structured data and the Google
 * SERP preview all import from here, so a bad pin can only ever be wrong once.
 *
 * Verified against OpenStreetMap Nominatim geocoding of the street addresses
 * (2026-12-16). Google Business Profile is the tiebreaker if it ever disagrees:
 * the pin Google shows users should match the pin we publish in schema.
 */

export type StoreGeo = {
    /** Matches the branchCode used in the LocalBusiness schema. */
    id: 'butcher' | 'depot';
    address: string;
    latitude: number;
    longitude: number;
};

/** The Butcher Shop — 300 Happ Rd, Northfield, IL 60093 */
export const BUTCHER_GEO: StoreGeo = {
    id: 'butcher',
    address: '300 Happ Rd, Northfield, IL 60093',
    latitude: 42.098935,
    longitude: -87.768542,
};

/** The Depot — 754 Elm St, Winnetka, IL 60093 (inside the Winnetka Metra station) */
export const DEPOT_GEO: StoreGeo = {
    id: 'depot',
    address: '754 Elm St, Winnetka, IL 60093',
    latitude: 42.1051464,
    longitude: -87.7328733,
};

export const STORE_GEO: Record<StoreGeo['id'], StoreGeo> = {
    butcher: BUTCHER_GEO,
    depot: DEPOT_GEO,
};

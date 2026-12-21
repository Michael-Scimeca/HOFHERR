/**
 * Freezer beef shares (quarter / half / whole).
 *
 * Weights are typical ranges, not promises. Price per lb of hanging weight is
 * set by the shop each season; leave it null until confirmed and the page
 * shows "Call for this season's price" instead of a number.
 *
 * Illinois bulk-meat sales over 50 lb need, in writing before the sale:
 * the hanging weight, the estimated cutting loss, and the price per lb, plus a
 * 3-business-day right to cancel. The page and the request form both say so.
 */

export interface FreezerShare {
    id: 'quarter' | 'half' | 'whole';
    name: string;
    hangingLb: [number, number];
    /** Typical take-home share of hanging weight, after bone, fat and trim. */
    yieldPct: [number, number];
    freezerCuFt: number;
    pricePerHangingLb: number | null;
    feeds: string;
}

export const FREEZER_SHARES: readonly FreezerShare[] = [
    {
        id: 'quarter',
        name: 'Quarter Beef',
        hangingLb: [180, 220],
        yieldPct: [60, 70],
        freezerCuFt: 4,
        pricePerHangingLb: null,
        feeds: 'A family of four for about 3 months',
    },
    {
        id: 'half',
        name: 'Half Beef',
        hangingLb: [360, 440],
        yieldPct: [60, 70],
        freezerCuFt: 8,
        pricePerHangingLb: null,
        feeds: 'A family of four for about 6 months',
    },
    {
        id: 'whole',
        name: 'Whole Beef',
        hangingLb: [720, 880],
        yieldPct: [60, 70],
        freezerCuFt: 16,
        pricePerHangingLb: null,
        feeds: 'Split between families, or a full year',
    },
];

export function takeHomeRange(share: FreezerShare): [number, number] {
    const [lo, hi] = share.hangingLb;
    const [ylo, yhi] = share.yieldPct;
    return [Math.round((lo * ylo) / 100), Math.round((hi * yhi) / 100)];
}

export function cuttingLossRange(share: FreezerShare): [number, number] {
    return [100 - share.yieldPct[1], 100 - share.yieldPct[0]];
}

export const CUT_SHEET_OPTIONS = {
    steakThickness: ['1 inch', '1.25 inch', '1.5 inch', '2 inch'],
    roasts: ['Keep as roasts (chuck, rump)', 'Grind most roasts', 'Half and half'],
    ground: ['1 lb packs', '2 lb packs', 'Patties (1/3 lb)'],
    extras: ['Soup bones', 'Short ribs', 'Brisket whole', 'Organ meat', 'Suet / fat'],
} as const;

export const CANCELLATION_DAYS = 3;

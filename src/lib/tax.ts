/**
 * Hofherr Meat Co. — sales tax engine (single source of truth).
 *
 * Illinois taxes food at two very different rates, and the rate depends on
 * WHAT the item is, WHERE it is picked up and WHEN the sale happens:
 *
 *   • "grocery"  — qualifying food for home consumption (raw meat, deli by
 *                  weight, cold/unheated prepared food, take-home bakery,
 *                  produce, dairy, pantry). No state tax since Jan 1 2026;
 *                  1.00% village grocery tax + NITA (formerly RTA) tax.
 *   • "general"  — everything else: hot food, made-to-order sandwiches,
 *                  coffee/tea drinks, soft drinks, candy, catering and
 *                  merchandise. 6.25% state + 1.75% Cook County + NITA +
 *                  1.00% village home-rule tax.
 *
 * Sources: 86 Ill. Adm. Code 130.310; IDOR Bulletins FY 2026-11, FY 2026-26-A,
 * FY 2026-34; IDOR Compliance Alert CA-2026-01.
 *
 * ⚠️  Rates change (usually Jan 1 and Jul 1, sometimes off-cycle). Before every
 * release that touches tax, verify both addresses in the MyTax Illinois Tax
 * Rate Finder and add a new dated row below. Never edit an old row — past
 * orders and refunds need the rate that applied on their sale date.
 */

export type TaxStore = 'northfield' | 'winnetka';
export type TaxCategory = 'grocery' | 'general';

interface DatedRate {
    /** First day (America/Chicago, YYYY-MM-DD) this rate applies. */
    from: string;
    rate: number;
    /** Municipal local grocery tax portion reported on its own ST-1 line (effective Jan 1, 2026 in IL). */
    localGroceryRate?: number;
}

const RATE_SCHEDULE: Record<TaxStore, Record<TaxCategory, DatedRate[]>> = {
    // 300 Happ Road, Northfield, IL 60093
    northfield: {
        grocery: [
            { from: '2018-07-01', rate: 0.0225, localGroceryRate: 0 }, // Pre-2026: 1.00% State + 1.25% RTA Transit
            { from: '2026-01-01', rate: 0.0225, localGroceryRate: 0.01 }, // Jan 2026: 1.00% Municipal Local Grocery + 1.25% RTA Transit
            { from: '2026-08-01', rate: 0.025, localGroceryRate: 0.01 }, // Aug 1, 2026 (IDOR FY 2026-34): 1.00% Municipal Local Grocery + 1.50% NITA/RTA Transit
        ],
        general: [
            { from: '2018-07-01', rate: 0.1 }, // 6.25 + 1.75 Cook + 1.00 RTA + 1.00 home rule
            { from: '2026-08-01', rate: 0.1025 }, // NITA +0.25%
        ],
    },
    // The Depot — 754 Elm Street, Winnetka, IL 60093
    winnetka: {
        grocery: [
            { from: '2018-07-01', rate: 0.0225, localGroceryRate: 0 }, // Pre-2026: 1.00% State + 1.25% RTA Transit
            { from: '2026-01-01', rate: 0.0225, localGroceryRate: 0.01 }, // Jan 2026: 1.00% Municipal Local Grocery + 1.25% RTA Transit
            { from: '2026-08-01', rate: 0.025, localGroceryRate: 0.01 }, // Aug 1, 2026 (IDOR FY 2026-34): 1.00% Municipal Local Grocery + 1.50% NITA/RTA Transit
        ],
        general: [
            { from: '2018-07-01', rate: 0.09 },
            { from: '2026-07-01', rate: 0.1 }, // Winnetka 1.00% home-rule tax begins
            { from: '2026-08-01', rate: 0.1025 }, // NITA 1.25%
        ],
    },
};

/**
 * If The Depot offers its own seating / eating area, Illinois presumes ALL of
 * its food sales are high-rate unless the eating area is separated from the
 * grocery area and the two kinds of sales are recorded separately
 * (86 Ill. Adm. Code 130.310(d)(2)). Set to true if the shop's accountant
 * says the presumption applies. Default: item-by-item.
 */
export const DEPOT_ALL_FOOD_AT_GENERAL_RATE = false;

export function resolveTaxStore(storeId?: string | null): TaxStore {
    const id = String(storeId ?? '').toLowerCase();
    return id === 'depot' || id === 'winnetka' ? 'winnetka' : 'northfield';
}

const CHICAGO_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

function chicagoDateString(at: Date): string {
    try {
        // en-CA formats as YYYY-MM-DD
        return CHICAGO_DATE_FORMATTER.format(at);
    } catch {
        return at.toISOString().slice(0, 10);
    }
}

/** Rate in effect for a store + category on a given sale date (default: now). */
export function getTaxRate(
    storeId: string | null | undefined,
    category: TaxCategory,
    at: Date | string = new Date()
): number {
    const date = typeof at === 'string' ? new Date(at) : at;
    const day = chicagoDateString(Number.isNaN(date.getTime()) ? new Date() : date);
    const rows = RATE_SCHEDULE[resolveTaxStore(storeId)][category];
    let rate = rows[0].rate;
    for (const row of rows) {
        if (row.from <= day) rate = row.rate;
    }
    return rate;
}

/** Municipal local grocery tax rate in effect on a given sale date (1.00% in IL starting Jan 1, 2026). */
export function getLocalGroceryTaxRate(
    storeId: string | null | undefined,
    at: Date | string = new Date()
): number {
    const date = typeof at === 'string' ? new Date(at) : at;
    const day = chicagoDateString(Number.isNaN(date.getTime()) ? new Date() : date);
    const rows = RATE_SCHEDULE[resolveTaxStore(storeId)].grocery;
    let localRate = rows[0].localGroceryRate ?? 0;
    for (const row of rows) {
        if (row.from <= day) localRate = row.localGroceryRate ?? 0;
    }
    return localRate;
}

/** "2.50%" / "10.25%" */
export function formatTaxRate(rate: number): string {
    return `${(rate * 100).toFixed(2)}%`;
}

/* ── Item classification ───────────────────────────────────────────────── */

export interface TaxableItemLike {
    name: string;
    desc?: string;
    /** Explicit override (set per product in the CMS). Wins over name rules. */
    taxCategory?: TaxCategory | null;
}

// Non-food merchandise → always general rate.
const MERCH_RE =
    /\b(hat|cap|shirt|tee|t-shirt|hoodie|sweatshirt|koozie|apron|tote|mug|tumbler|sticker|charcoal|bar-b-qubes|mojobricks|wood chunks?|knife|knives|cutting board|gift (?:box|crate|basket))\b/i;

// Sold hot / prepared foods department / ready-to-eat / catering → full general rate.
const HOT_PREPARED_RE =
    /\b(italian beef|rotisserie|sandwich(?:es)?|combo|hot lunch|lunch special|plate lunch|catering|pig roast|beef bar|chicken dinner|cooked beef tenderloin|hot soup|soup of the day|by the cup|by the bowl|pot pie|baked beans|mac\s*(?:&|and)\s*cheese|pulled pork|pulled chicken|rib tips|meatballs|tetrazzini|chicken salad|tuna salad|potato salad|coleslaw|slaw|chili|lasagna|meatloaf|shepherd'?s pie|beef bourguignon|braised short rib|smoked turkey breast|charcuterie tray)\b/i;

// Drinks the shop prepares (hot or cold) → general rate.
const PREPARED_DRINK_RE =
    /\b(coffee\s*\d+\s*oz|drip coffee|latte|cappuccino|espresso|americano|cortado|macchiato|mocha|cold brew|iced coffee|iced tea|hot chocolate|hot cocoa|rare tea|chai)\b/i;
const PACKAGED_COFFEE_RE = /\b(beans?|whole bean|ground|bag|k-?cups?)\b/i;

// Sweetened soft drinks (incl. diet) → general rate. Unsweetened water is grocery.
const SOFT_DRINK_RE =
    /\b(soda|root beer|ginger ale|ginger beer|cola|coke|coca[- ]cola|pepsi|sprite|faygo|wisco pop|dr\.? pepper|mountain dew|gatorade|powerade|lemonade|joe tea|sweet tea|energy drink|red bull)\b/i;

// Candy (sweetened, no flour) → general rate.
const CANDY_RE = /\b(candy|candies|chocolate bars?|gumm(?:y|ies)|lollipops?|caramels|toffee)\b/i;

// Things that look hot/prepared by name but are raw or shelf groceries.
const GROCERY_EXCEPTION_RE =
    /\b(hot italian sausage|hot dog buns?|hot sauce|hot link(?:s)?(?! combo)|hot giardiniera|ready to heat|heat (?:&|and) (?:serve|eat)|frozen|take[- ]and[- ]bake|sandwich (?:bread|buns?|rolls?|loaf|pickles?|slices?|steaks?))\b/i;

/**
 * Classify one item. Raw meat and ordinary groceries are the default; an item
 * is "general" only when it is clearly hot/prepared, a prepared or sweetened
 * drink, candy, catering or merchandise.
 *
 * NOTE: the same product can be either rate depending on how it is sold
 * (a hot rotisserie chicken is 10.25%; the same bird sold cold from the
 * cooler is 2.50%). When that distinction matters, set `taxCategory` on the
 * product explicitly instead of relying on the name.
 */
export function getTaxCategory(item: TaxableItemLike, storeId?: string | null): TaxCategory {
    if (item.taxCategory === 'grocery' || item.taxCategory === 'general') return item.taxCategory;

    const name = String(item.name ?? '');

    if (MERCH_RE.test(name)) return 'general';
    if (CANDY_RE.test(name)) return 'general';
    if (SOFT_DRINK_RE.test(name)) return 'general';
    if (PREPARED_DRINK_RE.test(name) && !PACKAGED_COFFEE_RE.test(name)) return 'general';
    if (HOT_PREPARED_RE.test(name) && !GROCERY_EXCEPTION_RE.test(name)) return 'general';

    if (DEPOT_ALL_FOOD_AT_GENERAL_RATE && resolveTaxStore(storeId) === 'winnetka') return 'general';
    return 'grocery';
}

/* ── Order-level calculation ───────────────────────────────────────────── */

export interface TaxLineInput extends TaxableItemLike {
    /** Extended line amount in DOLLARS (unit price × qty or × weight). */
    amount: number;
}

export interface TaxBucket {
    category: TaxCategory;
    /** Customer-facing label, e.g. "Sales tax · groceries (2.50%)". */
    label: string;
    shortLabel: string;
    rate: number;
    base: number;
    tax: number;
}

export interface TaxBreakdown {
    store: TaxStore;
    groceryRate: number;
    localGroceryRate: number;
    generalRate: number;
    groceryBase: number;
    generalBase: number;
    groceryTax: number;
    /** Municipal 1.00% local grocery tax (subset of groceryTax, reported on its own IL ST-1/ST-2 local grocery line). */
    localGroceryTax: number;
    /** Remaining RTA / NITA transit grocery tax portion (1.25% in Cook County; Cook County itself levies 0% grocery tax). */
    countyTransitGroceryTax: number;
    generalTax: number;
    /** Total tax in dollars (sum of the per-category amounts). */
    tax: number;
    /** Only the buckets that actually have taxable sales, grocery first. */
    buckets: TaxBucket[];
}

function toCents(dollars: number): number {
    return Math.round((Number.isFinite(dollars) ? dollars : 0) * 100);
}

/**
 * Tax is computed per rate category on the whole order and rounded half-up to
 * the cent (not per item). Gift cards and Butcher Counter Credit are PAYMENTS:
 * subtract them after this, never before.
 */
export function computeOrderTax(
    lines: TaxLineInput[],
    storeId?: string | null,
    at: Date | string = new Date()
): TaxBreakdown {
    const store = resolveTaxStore(storeId);
    const groceryRate = getTaxRate(store, 'grocery', at);
    const localGroceryRate = getLocalGroceryTaxRate(store, at);
    const generalRate = getTaxRate(store, 'general', at);

    let groceryCents = 0;
    let generalCents = 0;
    for (const line of lines) {
        const cents = Math.max(0, toCents(line.amount));
        if (getTaxCategory(line, store) === 'general') generalCents += cents;
        else groceryCents += cents;
    }

    const groceryTaxCents = Math.round(groceryCents * groceryRate);
    const localGroceryTaxCents = Math.min(groceryTaxCents, Math.round(groceryCents * localGroceryRate));
    const countyTransitGroceryTaxCents = Math.max(0, groceryTaxCents - localGroceryTaxCents);
    const generalTaxCents = Math.round(generalCents * generalRate);

    const buckets: TaxBucket[] = [];
    if (groceryCents > 0) {
        buckets.push({
            category: 'grocery',
            label: `Sales tax · groceries (${formatTaxRate(groceryRate)})`,
            shortLabel: `Grocery tax ${formatTaxRate(groceryRate)}`,
            rate: groceryRate,
            base: groceryCents / 100,
            tax: groceryTaxCents / 100,
        });
    }
    if (generalCents > 0) {
        buckets.push({
            category: 'general',
            label: `Sales tax · prepared food & other items (${formatTaxRate(generalRate)})`,
            shortLabel: `Prepared/other tax ${formatTaxRate(generalRate)}`,
            rate: generalRate,
            base: generalCents / 100,
            tax: generalTaxCents / 100,
        });
    }

    return {
        store,
        groceryRate,
        localGroceryRate,
        generalRate,
        groceryBase: groceryCents / 100,
        generalBase: generalCents / 100,
        groceryTax: groceryTaxCents / 100,
        localGroceryTax: localGroceryTaxCents / 100,
        countyTransitGroceryTax: countyTransitGroceryTaxCents / 100,
        generalTax: generalTaxCents / 100,
        tax: (groceryTaxCents + generalTaxCents) / 100,
        buckets,
    };
}

/**
 * Upper bound on tax if the weighed subtotal grows from `subtotal` to
 * `maxSubtotal` (the "+5%, max +$15" cap). The growth is taxed at the highest
 * rate among the by-the-pound lines so the consented maximum is never
 * understated.
 */
export function computeMaxTax(
    breakdown: TaxBreakdown,
    subtotal: number,
    maxSubtotal: number,
    weightedLines: TaxableItemLike[] = []
): number {
    const growth = Math.max(0, maxSubtotal - subtotal);
    if (growth === 0) return breakdown.tax;
    const anyGeneral = weightedLines.some((l) => getTaxCategory(l, breakdown.store) === 'general');
    const rate = anyGeneral ? breakdown.generalRate : breakdown.groceryRate;
    return Math.round((breakdown.tax + growth * rate) * 100 + 0.4999) / 100;
}

/** One-line plain-text description for emails, SMS and Terms. */
export function describeTaxRates(storeId?: string | null, at: Date | string = new Date()): string {
    const g = formatTaxRate(getTaxRate(storeId, 'grocery', at));
    const h = formatTaxRate(getTaxRate(storeId, 'general', at));
    return `${g} on groceries (raw meat, deli, cold prepared foods) and ${h} on hot/prepared food, drinks, catering and merchandise`;
}

/** Sentence for catering / BBQ quotes (prepared food is always the general rate). */
export function cateringTaxNote(storeId?: string | null, at: Date | string = new Date()): string {
    return `Prices do not include Illinois sales tax (currently ${formatTaxRate(getTaxRate(storeId, 'general', at))} on prepared and catered food), which is added to your final invoice.`;
}

export function toProductSlug(name: string): string {
    return name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

export interface CuratedBundle {
    id: string;
    title: string;
    badge: string;
    serves: string;
    description: string;
    items: { name: string; price: string; qty: number; note: string }[];
}

export const CURATED_BUNDLES: CuratedBundle[] = [
    {
        id: 'steakhouse-date-night',
        title: 'Steakhouse Date Night Kit',
        badge: "Butcher's Pick",
        serves: 'Serves 2',
        description: 'Two prime 1.5" ribeyes paired with rich beef tallow for a cast-iron crust that beats a downtown steakhouse.',
        items: [
            { name: 'Boneless Ribeye', price: '$40.99/lb', qty: 2, note: 'Cut 1.5" thick for cast-iron sear' },
            { name: 'Beef Tallow', price: '$6.99/lb', qty: 1, note: 'For steakhouse basting' },
        ],
    },
    {
        id: 'north-shore-grill-pack',
        title: 'North Shore Grill Pack',
        badge: 'Most Popular',
        serves: 'Serves 6–8',
        description: 'Our legendary house-marinated skirt steak, house bratwurst, and sirloin burgers — ready for the charcoal grill.',
        items: [
            { name: 'Marinated Skirt Steak', price: '$30.99/lb', qty: 2, note: 'House marinade' },
            { name: 'House Bratwurst', price: '$8.99/lb', qty: 2, note: 'Fresh links' },
            { name: 'Sirloin Burger', price: '$12.99/lb', qty: 4, note: 'Hand-pattied' },
        ],
    },
    {
        id: 'sunday-pitmaster-pack',
        title: 'Sunday Pitmaster Pack',
        badge: 'Low & Slow',
        serves: 'Serves 8–10',
        description: 'Full St. Louis ribs, Berkshire pork chops, and house-linked andouille sausage built for a weekend smoke.',
        items: [
            { name: 'St. Louis Style Ribs', price: '$10.99/lb', qty: 2, note: 'Membrane removed' },
            { name: 'Berkshire Bone-In Pork Chop', price: '$12.99/lb', qty: 2, note: 'Cut 1.25" thick' },
            { name: 'Andouille Sausage', price: '$11.99/lb', qty: 1, note: 'House-smoked links' },
        ],
    },
];

export interface RecipePairing {
    title: string;
    href: string;
    tip: string;
}

export const PARCEL_SHEET_PAIRINGS: Record<string, RecipePairing> = {
    'bone-in-ribeye': {
        title: 'Reverse-Seared Ribeye Parcel Sheet',
        href: '/recipes/sheets',
        tip: 'Pull at 122°F internal, rest 10 min, then sear 60 sec/side in screaming-hot cast iron.',
    },
    'boneless-ribeye': {
        title: 'Cast-Iron Ribeye Parcel Sheet',
        href: '/recipes/sheets',
        tip: 'Dry-brine uncovered overnight on a wire rack for a dark steakhouse crust.',
    },
    'dry-aged-ribeye': {
        title: 'Dry-Aged Steakhouse Parcel Sheet',
        href: '/recipes/sheets',
        tip: 'Keep seasoning simple — coarse kosher salt & cracked black pepper only.',
    },
    'new-york-strip': {
        title: 'Pan-Basted NY Strip Parcel Sheet',
        href: '/recipes/sheets',
        tip: 'Render the fat cap vertically for 90 seconds before laying flat.',
    },
    'filet-mignon': {
        title: 'Garlic-Thyme Filet Mignon Parcel Sheet',
        href: '/recipes/sheets',
        tip: 'Baste with butter, crushed garlic, and thyme; pull at 125°F for medium-rare.',
    },
    'skirt-steak': {
        title: 'Charcoal Skirt Steak Parcel Sheet',
        href: '/recipes/sheets',
        tip: 'Sear hot & fast (2–3 min/side) and always slice thin against the grain.',
    },
    'marinated-skirt-steak': {
        title: 'House-Marinated Skirt Steak Parcel Sheet',
        href: '/recipes/sheets',
        tip: 'Pat excess marinade lightly before hitting high heat for crisp charred edges.',
    },
    'berkshire-bone-in-pork-chop': {
        title: 'Heritage Pork Chop Parcel Sheet',
        href: '/recipes/sheets',
        tip: 'Pull at 140°F and rest 5 minutes for juicy, blushing Berkshire pork.',
    },
    'berkshire-pork-tenderloin': {
        title: 'Roasted Pork Tenderloin Parcel Sheet',
        href: '/recipes/sheets',
        tip: 'Sear all sides, finish at 400°F until 142°F internal.',
    },
    'house-bratwurst': {
        title: 'Sheboygan Beer Brats Parcel Sheet',
        href: '/recipes/sheets',
        tip: 'Simmer gently in pilsner & onions first, then kiss with direct charcoal heat.',
    },
    'whole-brisket': {
        title: 'Post-Oak Smoked Brisket Parcel Sheet',
        href: '/recipes/sheets',
        tip: 'Smoke at 250°F, wrap in butcher paper at 165°F, rest minimum 2 hours.',
    },
};

export interface CutSocialProof {
    badge: string;
    rating: string;
    weeklyOrders: number;
    quote: string;
    reviewer: string;
}

export const CUT_SOCIAL_PROOF: Record<string, CutSocialProof> = {
    'marinated-skirt-steak': {
        badge: 'Most Popular',
        rating: '5.0',
        weeklyOrders: 64,
        quote: 'The best house marinated skirt steaks I have had so far.',
        reviewer: 'Matt G. · Verified Buyer',
    },
    'bone-in-ribeye': {
        badge: "Butcher's Pick",
        rating: '4.9',
        weeklyOrders: 48,
        quote: 'Dry-aged marbling that beats any Chicago steakhouse.',
        reviewer: 'Joe D. · Verified Buyer',
    },
    'boneless-ribeye': {
        badge: 'Top Rated',
        rating: '4.9',
        weeklyOrders: 52,
        quote: 'Cut to order every time — unbeatable crust and tenderness.',
        reviewer: 'Jack S. · Verified Buyer',
    },
    'new-york-strip': {
        badge: 'Popular Cut',
        rating: '4.9',
        weeklyOrders: 41,
        quote: 'Prime, dry-aged, and trimmed cleanly right behind the counter.',
        reviewer: 'Dave C. · Verified Buyer',
    },
    'filet-mignon': {
        badge: 'Customer Favorite',
        rating: '5.0',
        weeklyOrders: 39,
        quote: 'Butter-tender Prime center-cut filet — zero waste.',
        reviewer: 'Barbara S. · Verified Buyer',
    },
    'berkshire-bone-in-pork-chop': {
        badge: "Butcher's Pick",
        rating: '5.0',
        weeklyOrders: 34,
        quote: 'Bone-in pork chop — BEYOND AMAZING.',
        reviewer: 'Marianne V. · Verified Buyer',
    },
    'house-bratwurst': {
        badge: 'Best in Show',
        rating: '5.0',
        weeklyOrders: 57,
        quote: 'Hofherr’s best-in-show sausages are 10/10 delicious.',
        reviewer: 'Kath H. · Verified Buyer',
    },
    'whole-brisket': {
        badge: 'Pitmaster Choice',
        rating: '4.9',
        weeklyOrders: 29,
        quote: 'Emily even wrote down smoking directions for my first brisket!',
        reviewer: 'Jonathan W. · Verified Buyer',
    },
};

export function getRecipePairing(name: string): RecipePairing | null {
    return PARCEL_SHEET_PAIRINGS[toProductSlug(name)] ?? null;
}

export function getSocialProof(name: string): CutSocialProof | null {
    return CUT_SOCIAL_PROOF[toProductSlug(name)] ?? null;
}

/**
 * Syllable-length & visual fluency cleanup (Coulter et al., 2012):
 * Drops trailing ".00" on whole-dollar prices ("$150.00" -> "$150", "$180.00/lb" -> "$180/lb")
 * while keeping charm prices like "$40.99/lb" untouched.
 */
export function formatDisplayPrice(price: string): string {
    return price.replace(/\$(\d[\d,]*)\.00\b/g, '$$$1');
}

/**
 * Per-serving & steakhouse price anchors (Ariely 2008; Gourville 1998)
 * keyed by product slug to neutralize supermarket sticker shock on flagship cuts.
 */
export const STEAKHOUSE_ANCHORS: Record<string, string> = {
    'prime-bone-in-ribeye': '~$17/serving vs. $68 steakhouse',
    'bone-in-ribeye': '~$17/serving vs. $68 steakhouse',
    'prime-boneless-ribeye': '~$16/serving vs. $68 steakhouse',
    'boneless-ribeye': '~$16/serving vs. $68 steakhouse',
    'dry-aged-ribeye': '~$18/serving vs. $74 steakhouse',
    'prime-beef-tenderloin': '~$16/serving · trimmed & tied free',
    'filet-mignon': '~$25 per 8oz filet vs. $64 steakhouse',
    'prime-porterhouse': '~$20/serving · feeds 2',
    'prime-t-bone': '~$19/serving vs. $62 steakhouse',
    'bone-in-prime-rib': '~$20/guest · 1 rib feeds 2',
    'wagyu-tomahawk-ribeye': 'Showstopper centerpiece · feeds 3–4',
    'prime-tomahawk-ribeye': 'Showstopper centerpiece · feeds 3–4',
    'a5-miyazaki-wagyu-new-york-strip': 'Authentic Japanese A5 · $190+/4oz in steakhouses',
    'glazed-spiral-sliced-ham': '~$10/guest · serves 10+ adults',
};

export function getSteakhouseAnchor(name: string): string | null {
    return STEAKHOUSE_ANCHORS[toProductSlug(name)] ?? null;
}

/**
 * Zero-Price Effect threshold (Shampanier, Mazar & Ariely, 2007)
 * & McDonald's "Complete the Plate" 1-tap Mini Cart Rail cross-sells.
 */
export const FREE_GIFT_THRESHOLD = 125;
export const FREE_GIFT_NAME = 'Free House Compound Butter';

export interface MiniCartUpsell {
    name: string;
    price: string;
    tag: string;
}

export const MINI_CART_UPSELLS: MiniCartUpsell[] = [
    { name: 'House Compound Butter', price: '$6.99', tag: 'Steak Finish' },
    { name: 'TALO Beef Tallow', price: '$19.95', tag: 'Cast-Iron Sear' },
    { name: "Uncle Dougie's Rub", price: '$8.99', tag: 'Pitmaster Rub' },
    { name: 'House Giardiniera', price: '$7.99', tag: 'Chicago Classic' },
];

/**
 * Deposit-now, pay-the-scale-later pricing helpers (brought from /buy-test).
 * +5% weight buffer on cut-to-order items, capped at +$15 max over estimate per order.
 */
export const WEIGHT_TOLERANCE = 0.05;
export const MAX_OVERAGE_CAP = 15;

export function capOrderMaxTotal(estimate: number, rawMax: number): number {
    return round2(Math.min(rawMax, estimate + MAX_OVERAGE_CAP));
}

export interface DepositTier {
    under: number;
    deposit: number;
    label: string;
}

export const DEPOSIT_TIERS: DepositTier[] = [
    // Every card order takes a real, captured deposit (capped at the order estimate) and saves the
    // card for the weighed balance. No authorization holds: they expire before most pickups.
    { under: 50, deposit: 10, label: 'Under $50 subtotal' },
    { under: 100, deposit: 20, label: '$50–$100 subtotal' },
    { under: 200, deposit: 40, label: '$100–$200 subtotal' },
    { under: 400, deposit: 75, label: '$200–$400 subtotal' },
    { under: Infinity, deposit: 100, label: 'Over $400 subtotal' },
];

/**
 * Card-on-file consent shown beside the checkout checkbox and stored with every order.
 * Card networks require the customer to agree, at the first charge, to: how the saved card will
 * be used, how the later amount is calculated, the most it can be, and where the refund terms are.
 * Keep the checkbox, the stored record and the server fallback on this one wording.
 */
export function buildCardConsentText(deposit: number, maxTotalFormatted: string): string {
    const depositText = `$${deposit.toFixed(2).replace(/\.00$/, '')}`;
    return (
        `I authorize Hofherr Meat Co. to charge a ${depositText} deposit today (100% applied to my order) and to save my card ` +
        `with Stripe so the shop can charge the remaining balance after weighing: actual net weight × posted price per lb, ` +
        `plus tax, minus my deposit, on or after my pickup date — never more than ${maxTotalFormatted} in total. ` +
        `If I pay the balance at the counter instead, my saved card is not charged again. The deposit is refundable until ` +
        `cutting begins (cancel in my dashboard or at (847) 441-MEAT).`
    );
}

/** Stored with every order's consent record. Bump it whenever buildCardConsentText changes. */
export const CARD_CONSENT_POLICY_VERSION = 'cof-2026-12-18';

/**
 * Items that take the holiday pre-order deposit when the shop turns holiday pre-orders on in settings.
 * Shared by the checkout page and the checkout server so both charge the same deposit.
 */
export const HOLIDAY_ITEM_PATTERN =
    /turkey|prime\s*rib|standing\s*rib|crown\s*roast|holiday\s*ham|spiral\s*ham|tenderloin\s*roast|goose|capon/i;

export function cartHasHolidayItem(names: string[]): boolean {
    return names.some((n) => HOLIDAY_ITEM_PATTERN.test(n));
}

/**
 * The deposit actually charged today. Holiday pre-orders use the shop's holiday deposit; everything else
 * uses the subtotal tier. Never more than the estimate itself, so a very small order is simply paid in full.
 */
export function getUpfrontDeposit(estimate: number, holidayDeposit: number | null): number {
    if (!(estimate > 0)) return 0;
    const base =
        holidayDeposit !== null && holidayDeposit > 0 ? holidayDeposit : getDepositSummary(estimate).deposit;
    return round2(Math.min(base, estimate));
}

export function round2(n: number): number {
    return Math.round(n * 100) / 100;
}

export function isWeightedPrice(price: string): boolean {
    return /\/\s*lb\b/i.test(price);
}

/**
 * Estimates standard weight in pounds from product name/description hints
 * (e.g. "8oz" -> 0.5, "approx. 2 lbs" -> 2, "1.5 lb" -> 1.5), defaulting to 1 lb.
 */
export function estimateStandardLb(name: string, desc?: string): number {
    return knownStandardLb(name, desc) ?? 1;
}

/** The standard weight when the name or description says it ("1.5 lb", "8oz", whole brisket), else null. */
export function knownStandardLb(name: string, desc?: string): number | null {
    const haystack = `${name} ${desc ?? ''}`;
    const lbMatch = haystack.match(/(\d+(?:\.\d+)?)\s*(?:[-–—]\s*\d+(?:\.\d+)?)?\s*lbs?\b/i);
    if (lbMatch) {
        const val = Number.parseFloat(lbMatch[1]);
        if (val > 0 && val <= 30) return round2(val);
    }
    const ozMatch = haystack.match(/(\d+(?:\.\d+)?)\s*oz\b/i);
    if (ozMatch) {
        const val = Number.parseFloat(ozMatch[1]);
        if (val > 0 && val <= 64) return round2(val / 16);
    }
    // Butcher-cut standard weights when the menu item name alone doesn't include "lb"
    if (/baby\s*back|spare\s*ribs|st\.?\s*louis|pork\s*ribs|rack\s+of\s+ribs|rib\s*rack|beef\s+(?:back|plate|dino)\s*ribs/i.test(haystack)) {
        return 2.5;
    }
    if (/whole\s+brisket/i.test(haystack)) return 12;
    if (/pork\s+(?:butt|shoulder)|boston\s+butt/i.test(haystack)) return 4;
    if (/whole\s+(?:chicken|roaster|fryer)/i.test(haystack)) return 4;
    return null;
}

export function formatPounds(lb: number): string {
    return `${round2(lb)} lb`;
}

export function getDepositSummary(estimate: number): {
    deposit: number;
    tier: DepositTier;
    hasDeposit: boolean;
    rule: string;
    estBalance: number;
    tierHeadroom: number | null;
    isTopTier: boolean;
} {
    const tier = DEPOSIT_TIERS.find((t) => estimate < t.under) ?? DEPOSIT_TIERS[DEPOSIT_TIERS.length - 1];
    const deposit = estimate > 0 ? round2(Math.min(tier.deposit, estimate)) : 0;
    const hasDeposit = deposit > 0;
    const isTopTier = hasDeposit && !Number.isFinite(tier.under);
    const tierHeadroom =
        hasDeposit && Number.isFinite(tier.under) ? Math.max(0, Math.floor(tier.under - estimate)) : null;
    const rule = hasDeposit
        ? `100% applied to your pickup ticket (${tier.label.toLowerCase()})`
        : 'Card saved only · $0 charged until weighed';
    return {
        deposit,
        tier,
        hasDeposit,
        rule,
        estBalance: round2(Math.max(0, estimate - deposit)),
        tierHeadroom,
        isTopTier,
    };
}

/**
 * Featured quick-add rows on the storefront (holiday roasts, Depot grab & go). Kept in this plain
 * data file so the checkout server can read their prices too (see src/lib/serverPrices.ts).
 */
export interface StorefrontQuickItem {
    name: string;
    price: string;
    qty: number;
    note: string;
    subtitle: string;
    /** Lead-time tag shown on the card, e.g. "48hr notice". */
    leadTime?: string;
    /** Taken by phone only (the live site says "Do not place order online"); shows "Call to order". */
    callToOrder?: boolean;
    /** Most units the shop can cut per pickup day (holiday capacity). Checked at checkout. */
    dailyCap?: number;
}

/**
 * Items the shop takes by phone only. The storefront shows "Call to order" in place of the add button and the
 * checkout server refuses them. Products in the database can also be marked with the `callToOrder` field.
 */
export const CALL_TO_ORDER_ITEMS: readonly string[] = ['Prime Standing Rib Roast'];

export function isCallToOrderItem(name: string, flag?: boolean | null): boolean {
    if (flag) return true;
    const key = name.trim().toLowerCase();
    return CALL_TO_ORDER_ITEMS.some((n) => n.toLowerCase() === key);
}

/**
 * Estimated price of one typical piece of a per-lb item, when its typical weight is known ("$24/lb" + ~1.5 lb → 36). null for fixed-price items.
 * Uses the same standard weight the cart and checkout use, so the number matches the cart estimate.
 */
export function estimateEachPrice(price: string, name: string, desc?: string): number | null {
    if (!isWeightedPrice(price)) return null;
    const match = price.match(/\$\s*(\d+(?:\.\d{1,2})?)/);
    if (!match) return null;
    const unit = Number.parseFloat(match[1]);
    if (!(unit > 0)) return null;
    // Only when the typical weight is actually known; a guessed 1 lb would mislead on roasts.
    const lb = knownStandardLb(name, desc);
    return lb === null ? null : round2(unit * lb);
}

/** "about $36" next to a per-lb price, or null for fixed-price items. */
export function formatEstimateEach(price: string, name: string, desc?: string): string | null {
    const each = estimateEachPrice(price, name, desc);
    if (each === null) return null;
    return `about $${each >= 100 ? Math.round(each) : each.toFixed(2).replace(/\.00$/, '')}`;
}

export const HOLIDAY_CHRISTMAS_ITEMS: StorefrontQuickItem[] = [
    {
        name: 'Cooked & Sliced Prime Beef Tenderloin',
        price: '$90.00/lb',
        qty: 1,
        note: 'Holiday order · Medium-rare (48hr notice)',
        subtitle: 'Medium-rare, serve room temp or reheated · Order by the lb',
        leadTime: '48hr notice',
    },
    {
        name: 'Prime Standing Rib Roast',
        price: '$39.99/lb',
        qty: 1,
        note: 'Christmas roast · Trimmed & tied',
        subtitle: 'Bone-in Christmas centerpiece, trimmed & tied · Tell us the rib count when you call',
        callToOrder: true,
    },
    {
        name: 'Prime Beef Tenderloin',
        price: '$48.99/lb',
        qty: 1,
        note: 'Trimmed & tied whole roast',
        subtitle: '3.5–5 lb whole prime tenderloin, trimmed & tied ready for the oven',
    },
    {
        name: 'Crown Roast of Pork',
        price: '$250.00',
        qty: 1,
        note: 'Heritage Berkshire crown roast (48hr notice)',
        subtitle: 'Heritage Berkshire center-cut crown roast · Pre-order',
        leadTime: '48hr notice',
    },
    {
        name: 'Frenched Rack of Lamb',
        price: '$34.99/lb',
        qty: 1,
        note: '8-rib frenched rack for roasting',
        subtitle: '8-rib domestic rack, frenched & ready for herbs and the oven',
    },
    {
        name: 'Heritage Glazed Holiday Ham',
        price: '$9.99/lb',
        qty: 1,
        note: 'Holiday ham · Bone-in',
        subtitle: 'Bone-in heritage ham ready to glaze and warm for Christmas dinner',
    },
    {
        name: 'Large Charcuterie Tray',
        price: '$150.00',
        qty: 1,
        note: 'Holiday entertaining (24hr notice)',
        subtitle: 'Serves 15–20 · artisanal meats, cheeses, olives & crackers',
        leadTime: '24hr notice',
    },
    {
        name: 'Duck Breast (Holiday Roast)',
        price: '$26.99/lb',
        qty: 2,
        note: 'Scored skin-on duck breasts',
        subtitle: 'Rich, crispy-skin holiday alternative · Order by the piece',
    },
];

export const DEPOT_GRAB_AND_GO_ITEMS: StorefrontQuickItem[] = [
    {
        name: 'Italian Beef Sandwich',
        price: '$14.99',
        qty: 1,
        note: 'Grab & go · Dipped with giardiniera',
        subtitle: 'House-roasted thin-sliced beef, au jus & giardiniera on a crusty roll',
    },
    {
        name: 'Smoked Turkey & Bacon Sandwich',
        price: '$13.99',
        qty: 1,
        note: 'Grab & go · House bacon & dijonnaise',
        subtitle: 'House-smoked turkey, crispy Hofherr bacon & bacon-fat dijonnaise',
    },
    {
        name: 'Rotisserie Chicken',
        price: '$22.99',
        qty: 1,
        note: 'Hot & ready for dinner',
        subtitle: 'Hot & carved-ready whole rotisserie chicken straight to the dinner table',
    },
    {
        name: 'Sparrow Coffee 16oz',
        price: '$3.91',
        qty: 1,
        note: 'Regular (specify decaf in notes)',
        subtitle: 'Fresh-brewed Sparrow Coffee · Regular or Decaf',
    },
    {
        name: 'Joe Tea Peach Glass Bottle',
        price: '$4.00',
        qty: 1,
        note: 'Ice cold',
        subtitle: 'Chilled grab-and-go craft iced tea',
    },
    {
        name: 'Pulled Pork',
        price: '$14.99',
        qty: 1,
        note: 'Ready to heat & serve',
        subtitle: 'Slow-smoked pulled pork — easy weeknight dinner off the train',
    },
    {
        name: "Filbert's Regular Root Beer",
        price: '$1.99',
        qty: 1,
        note: 'Ice cold',
        subtitle: 'Classic Chicago craft root beer, chilled & ready',
    },
    {
        name: 'Joe Tea Strawberry Lemonade Glass Bottle',
        price: '$4.00',
        qty: 1,
        note: 'Ice cold',
        subtitle: 'Chilled glass bottle, ready to grab on your walk home',
    },
];

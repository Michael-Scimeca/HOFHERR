/**
 * Default packaging tare weights per product type for Illinois net-weight pricing compliance.
 * Used when counter scales are not already pre-tared for butcher paper, foam trays, or deli tubs.
 */
export interface TarePreset {
    lbs: number;
    label: string;
}

export const PACKAGING_TARE_PRESETS = {
    scaleTared: { lbs: 0, label: 'Scale Tared (0.00 lb)' },
    butcherPaper: { lbs: 0.04, label: 'Butcher Paper (0.04 lb)' },
    foamTray: { lbs: 0.06, label: 'Foam Tray (0.06 lb)' },
    deliTub: { lbs: 0.08, label: 'Deli Tub (0.08 lb)' },
} as const;

const DELI_TUB_PATTERN =
    /\b(soup|chili|stew|sauce|jus|gravy|salad|coleslaw|slaw|mac|beans|giardiniera|marinade|broth|stock|dip|butter|tall?ow|lard|bone broth)\b/i;

const FOAM_TRAY_PATTERN =
    /\b(ground|burger|patt(y|ies)|sausage|brat|bratwurst|link|italian beef|pulled pork|wings|drumstick|thigh|tender|kabob|skewer|meatball|chorizo|bacon)\b/i;

const BUTCHER_PAPER_PATTERN =
    /\b(steak|ribeye|rib eye|filet|tenderloin|strip|porterhouse|t-bone|sirloin|flank|skirt|hanger|bavette|tri-?tip|brisket|roast|chuck|short rib|chop|rack|loin|shank|picanha|tomahawk|chicken|turkey|duck|lamb|veal|pork|salmon|fish|wagyu|prime)\b/i;

/** Returns the recommended packaging tare preset for a given product name. */
export function getDefaultTarePreset(productName?: string): TarePreset {
    const name = (productName || '').trim();
    if (!name) return PACKAGING_TARE_PRESETS.scaleTared;
    if (DELI_TUB_PATTERN.test(name)) return PACKAGING_TARE_PRESETS.deliTub;
    if (FOAM_TRAY_PATTERN.test(name)) return PACKAGING_TARE_PRESETS.foamTray;
    if (BUTCHER_PAPER_PATTERN.test(name)) return PACKAGING_TARE_PRESETS.butcherPaper;
    return PACKAGING_TARE_PRESETS.butcherPaper;
}

/**
 * Walk-in (counter) sale pricing. Shared by the counter screen (live preview) and the server routes
 * (the authoritative total). Prices are computed here once so the card reader is only ever asked to
 * collect an amount the server worked out itself.
 *
 * Weighed items: a price-embedded label printed by a certified (NTEP) label scale is scanned and the price on
 * the label is used as-is. We never turn a typed or USB-scale weight into a price here. That keeps the app out of
 * the weighing step (NIST Handbook 44 "point-of-sale system"): see the Walk-In section of /checkout-details.
 */
import { computeOrderTax, getTaxCategory, type TaxBreakdown, type TaxCategory } from '@/lib/tax';
import { parseScaleBarcode } from '@/lib/scaleReader';

export interface WalkInLineInput {
    name: string;
    /** "$40.99/lb" or "$14.99". Staff-entered or from the quick list. */
    unitPrice: string;
    qty?: number;
    /** Weight in pounds for by-the-pound cuts entered at the counter scale. */
    lbs?: number;
    /** Raw scanned label-scale barcode (UPC-A starting with 2). When present the label's price is used. */
    barcode?: string;
    taxCategory?: TaxCategory;
}

export interface WalkInLine {
    name: string;
    unitPrice: string;
    qty: number;
    /** Net pounds decoded from a scanned label, if any. */
    lbs?: number;
    plu?: string;
    fromLabel: boolean;
    taxCategory: TaxCategory;
    amountCents: number;
}

export interface WalkInTotals {
    lines: WalkInLine[];
    subtotalCents: number;
    taxCents: number;
    totalCents: number;
    tax: TaxBreakdown;
}

export function parseUnitPrice(raw: string): { dollars: number; perLb: boolean } {
    const m = String(raw ?? '').match(/(\d+(?:\.\d+)?)/);
    return { dollars: m ? Number.parseFloat(m[1]) : 0, perLb: /\/\s*lb/i.test(String(raw ?? '')) };
}

export function priceWalkInLines(
    inputs: WalkInLineInput[],
    storeId?: string | null
): { ok: true; totals: WalkInTotals } | { ok: false; error: string } {
    const lines: WalkInLine[] = [];
    for (const input of inputs.slice(0, 60)) {
        const name = String(input?.name ?? '').trim().slice(0, 120);
        if (!name) continue;
        const unitPrice = String(input?.unitPrice ?? '$0.00').trim().slice(0, 32);
        const { dollars, perLb } = parseUnitPrice(unitPrice);
        const taxCategory = input.taxCategory ?? getTaxCategory({ name }, storeId);

        if (input.barcode) {
            const parsed = parseScaleBarcode(input.barcode, 'price', perLb ? dollars : undefined);
            if (!parsed || parsed.mode !== 'price') {
                return { ok: false, error: `Could not read the scale label for ${name}. Rescan it, or pick the item again.` };
            }
            if (parsed.priceCheckVerified === false) {
                return { ok: false, error: `The label price for ${name} failed its check digit. Reprint the label on the scale.` };
            }
            lines.push({
                name,
                unitPrice,
                qty: 1,
                lbs: perLb ? parsed.pounds : undefined,
                plu: parsed.plu,
                fromLabel: true,
                taxCategory,
                amountCents: Math.round(parsed.embeddedValue * 100),
            });
            continue;
        }

        if (perLb) {
            const rawLbs = Number(input.lbs);
            if (!Number.isFinite(rawLbs) || rawLbs <= 0 || rawLbs > 100) {
                return {
                    ok: false,
                    error: `Enter the weight in lb or scan the scale label for ${name}.`,
                };
            }
            const lbs = Math.round(rawLbs * 100) / 100;
            const qty = Math.max(1, Math.min(50, Math.floor(Number(input.qty) || 1)));
            lines.push({
                name,
                unitPrice,
                qty,
                lbs,
                fromLabel: false,
                taxCategory,
                amountCents: Math.round(dollars * lbs * 100),
            });
            continue;
        }
        const qty = Math.max(1, Math.min(50, Math.floor(Number(input.qty) || 1)));
        lines.push({
            name,
            unitPrice,
            qty,
            fromLabel: false,
            taxCategory,
            amountCents: Math.round(dollars * 100) * qty,
        });
    }
    if (lines.length === 0) return { ok: false, error: 'Add at least one item.' };

    const tax = computeOrderTax(
        lines.map(l => ({ name: l.name, taxCategory: l.taxCategory, amount: l.amountCents / 100 })),
        storeId
    );
    const subtotalCents = lines.reduce((s, l) => s + l.amountCents, 0);
    const taxCents = Math.round(tax.tax * 100);
    return { ok: true, totals: { lines, subtotalCents, taxCents, totalCents: subtotalCents + taxCents, tax } };
}

export function formatCents(cents: number): string {
    return `$${(cents / 100).toFixed(2)}`;
}

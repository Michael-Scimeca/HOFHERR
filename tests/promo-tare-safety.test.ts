import { describe, it, expect } from 'vitest';
import { evaluatePromoCode } from '@/lib/promoCodes';
import { getDefaultTarePreset, PACKAGING_TARE_PRESETS } from '@/lib/tarePresets';
import { buildFinalReceiptEmail } from '@/lib/email-templates';

describe('Promo & Coupon Code validation', () => {
    it('applies percentage discount accurately', () => {
        const res = evaluatePromoCode(
            { code: 'STEAK10', discountType: 'percent', value: 10, active: true },
            12500
        );
        expect(res.ok).toBe(true);
        expect(res.discountCents).toBe(1250);
        expect(res.code).toBe('STEAK10');
    });

    it('applies fixed dollar discount and caps at subtotal', () => {
        const res = evaluatePromoCode(
            { code: 'SAVE50', discountType: 'fixed', value: 50, active: true },
            3200
        );
        expect(res.ok).toBe(true);
        expect(res.discountCents).toBe(3200);
    });

    it('rejects expired, maxed-out, inactive, or below-minimum promo codes', () => {
        expect(
            evaluatePromoCode(
                { code: 'OLD', discountType: 'percent', value: 10, active: true, expiresAt: '2020-01-01T00:00:00Z' },
                5000,
                Date.parse('2026-12-08T00:00:00Z')
            ).ok
        ).toBe(false);

        expect(
            evaluatePromoCode(
                { code: 'LIMITED', discountType: 'fixed', value: 10, active: true, maxUses: 5, usedCount: 5 },
                5000
            ).ok
        ).toBe(false);

        expect(
            evaluatePromoCode(
                { code: 'BIGORDER', discountType: 'fixed', value: 15, active: true, minOrderCents: 10000 },
                5000
            ).ok
        ).toBe(false);

        expect(evaluatePromoCode({ code: 'OFF', discountType: 'percent', value: 10, active: false }, 5000).ok).toBe(
            false
        );
    });
});

describe('Default Packaging Tare Presets', () => {
    it('selects Deli Tub (0.08 lb) for soups, salads & sauces', () => {
        expect(getDefaultTarePreset('Chicken Tortilla Soup')).toEqual(PACKAGING_TARE_PRESETS.deliTub);
        expect(getDefaultTarePreset('House Giardiniera')).toEqual(PACKAGING_TARE_PRESETS.deliTub);
    });

    it('selects Foam Tray (0.06 lb) for ground meat & house sausages', () => {
        expect(getDefaultTarePreset('Andouille Sausage')).toEqual(PACKAGING_TARE_PRESETS.foamTray);
        expect(getDefaultTarePreset('80/20 Ground Chuck')).toEqual(PACKAGING_TARE_PRESETS.foamTray);
    });

    it('selects Butcher Paper (0.04 lb) for whole steaks & roasts', () => {
        expect(getDefaultTarePreset('Prime Bone-In Ribeye')).toEqual(PACKAGING_TARE_PRESETS.butcherPaper);
        expect(getDefaultTarePreset('Whole Beef Brisket')).toEqual(PACKAGING_TARE_PRESETS.butcherPaper);
    });
});

describe('Final Weighed Receipt — Cooking Guide & Gift Card Split', () => {
    it('includes tailored Butcher Cooking & Temp Guide and gift card split tender', () => {
        const email = buildFinalReceiptEmail({
            orderNumber: 'HM-TEST99',
            customerName: 'Tony Carbone',
            storeId: 'butcher',
            lines: [
                { name: 'Prime Boneless Ribeye', qty: 2, weightLabel: '2.10 lb', unitPrice: '$34.99/lb', lineTotal: 73.48 },
                { name: 'House Bratwurst', qty: 1, weightLabel: '1.05 lb', unitPrice: '$10.99/lb', lineTotal: 11.54 },
            ],
            subtotal: 85.02,
            taxLines: [{ label: 'Grocery tax (2.25%)', tax: 1.91 }],
            finalTotal: 86.93,
            depositApplied: 40.0,
            balanceSettled: 26.93,
            paymentMethodLabel: 'Card on file charged',
            splitTender: { label: 'Gift Card at Counter', amount: 20.0 },
            baseUrl: 'https://hofherrmeatco.com',
        });

        expect(email.html).toContain('BUTCHER&apos;S COOKING &amp; TEMP GUIDE');
        expect(email.html).toContain('Beef Steaks &amp; Roasts');
        expect(email.html).toContain('Ground Meats &amp; Sausages');
        expect(email.html).toContain('Gift Card at Counter');
        expect(email.text).toContain('160°F USDA safe');
        expect(email.text).toContain('Gift Card at Counter: $20.00');
    });
});

import { describe, expect, it } from 'vitest';
import {
    buildCardConsentText,
    cartHasHolidayItem,
    estimateEachPrice,
    formatEstimateEach,
    getUpfrontDeposit,
    isCallToOrderItem,
} from '@/app/online-orders/storefrontData';

describe('upfront deposit', () => {
    it('charges a real deposit on every card order, by subtotal tier', () => {
        expect(getUpfrontDeposit(30, null)).toBe(10);
        expect(getUpfrontDeposit(75, null)).toBe(20);
        expect(getUpfrontDeposit(150, null)).toBe(40);
        expect(getUpfrontDeposit(500, null)).toBe(100);
    });

    it('never charges more than the estimate', () => {
        expect(getUpfrontDeposit(6.5, null)).toBe(6.5);
        expect(getUpfrontDeposit(0, null)).toBe(0);
    });

    it('uses the holiday deposit when holiday pre-orders apply', () => {
        expect(getUpfrontDeposit(180, 50)).toBe(50);
        expect(getUpfrontDeposit(30, 50)).toBe(30);
    });

    it('spots holiday items', () => {
        expect(cartHasHolidayItem(['Ribeye', 'Crown Roast of Pork'])).toBe(true);
        expect(cartHasHolidayItem(['Ribeye'])).toBe(false);
    });

    it('consent states how the balance is worked out', () => {
        const text = buildCardConsentText(10, '$46.20');
        expect(text).toContain('$10 deposit today');
        expect(text).toContain('actual net weight × posted price per lb');
        expect(text).toContain('minus my deposit');
        expect(text).not.toMatch(/hold/i);
    });
});

describe('estimated price per piece', () => {
    it('multiplies $/lb by the standard weight', () => {
        expect(estimateEachPrice('$24.00/lb', 'Flank Steak', 'Approx. 1.5 lbs.')).toBe(36);
        expect(formatEstimateEach('$24.00/lb', 'Flank Steak', 'Approx. 1.5 lbs.')).toBe('about $36');
        expect(formatEstimateEach('$12.99/lb', 'Whole Chicken')).toBe('about $51.96');
        // No typical weight on record: show nothing rather than guess 1 lb.
        expect(formatEstimateEach('$39.99/lb', 'Prime Standing Rib Roast')).toBeNull();
    });

    it('skips fixed-price items', () => {
        expect(formatEstimateEach('$14.99', 'Italian Beef Sandwich')).toBeNull();
    });
});

describe('call to order', () => {
    it('flags phone-only items by name or database flag', () => {
        expect(isCallToOrderItem('Prime Standing Rib Roast')).toBe(true);
        expect(isCallToOrderItem('prime standing rib roast ')).toBe(true);
        expect(isCallToOrderItem('Ribeye')).toBe(false);
        expect(isCallToOrderItem('Ribeye', true)).toBe(true);
    });
});

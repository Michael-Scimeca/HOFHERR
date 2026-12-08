import { describe, expect, it } from 'vitest';
import { computeMaxTax, computeOrderTax, getTaxCategory, getTaxRate } from '@/lib/tax';

const DEC_2026 = new Date('2026-12-06T18:00:00Z');

describe('Illinois sales tax', () => {
    it('uses the dated rate schedule for each store', () => {
        expect(getTaxRate('butcher', 'grocery', '2026-07-15T18:00:00Z')).toBe(0.0225);
        expect(getTaxRate('butcher', 'grocery', DEC_2026)).toBe(0.025);
        expect(getTaxRate('depot', 'grocery', DEC_2026)).toBe(0.025);
        expect(getTaxRate('butcher', 'general', '2026-07-15T18:00:00Z')).toBe(0.1);
        expect(getTaxRate('butcher', 'general', DEC_2026)).toBe(0.1025);
        expect(getTaxRate('depot', 'general', '2026-06-30T18:00:00Z')).toBe(0.09);
        expect(getTaxRate('depot', 'general', '2026-07-15T18:00:00Z')).toBe(0.1);
        expect(getTaxRate('depot', 'general', DEC_2026)).toBe(0.1025);
    });

    it('treats raw meat and take-home groceries as grocery', () => {
        for (const name of [
            'New York Strip',
            'Hot Italian Sausage',
            'Hot Dog Buns',
            'Marinated Pork Chops',
            'Pork Rillettes',
            'Smoked Brisket (Prepared)',
            'Nirvana Water',
            'Pop Daddy Beer Cheese Pretzels',
            'Deli Style Gluten Free Sourdough Sandwich Bread',
        ]) {
            expect(getTaxCategory({ name }), name).toBe('grocery');
        }
    });

    it('treats hot food, prepared drinks, soft drinks, catering and merchandise as general', () => {
        for (const name of [
            'Italian Beef Sandwich',
            'Rotisserie Chicken',
            'Sparrow Coffee 16oz',
            'Hot Chocolate',
            'Coke',
            "Filbert's Diet Root Beer",
            'Hofherr Meat Co. Hat',
            'Rockwood 20lb Bag of Charcoal',
            'BBQ Catering — 20+ Guests',
        ]) {
            expect(getTaxCategory({ name }), name).toBe('general');
        }
    });

    it('lets the CMS override the name rules', () => {
        expect(getTaxCategory({ name: 'Rotisserie Chicken', taxCategory: 'grocery' })).toBe('grocery');
    });

    it('taxes each rate category separately and rounds per category', () => {
        const b = computeOrderTax(
            [
                { name: 'New York Strip', amount: 42.99 },
                { name: 'Italian Beef Sandwich', amount: 12 },
                { name: 'Sparrow Coffee 16oz', amount: 3.91 },
                { name: 'Hofherr Meat Co. Hat', amount: 30 },
                { name: 'Coke', amount: 1.5 },
            ],
            'depot',
            DEC_2026
        );
        expect(b.groceryBase).toBe(42.99);
        expect(b.groceryTax).toBe(1.07);
        expect(b.localGroceryTax).toBe(0.43);
        expect(b.countyTransitGroceryTax).toBe(0.64);
        expect(b.generalBase).toBe(47.41);
        expect(b.generalTax).toBe(4.86);
        expect(b.tax).toBe(5.93);
    });

    it('never understates the consented maximum', () => {
        const b = computeOrderTax([{ name: 'Bone-In Ribeye', amount: 183.93 }], 'butcher', DEC_2026);
        expect(b.tax).toBe(4.6);
        expect(computeMaxTax(b, 183.93, 193.13, [{ name: 'Bone-In Ribeye' }])).toBeGreaterThanOrEqual(4.83);
    });
});

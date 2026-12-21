import { describe, expect, it } from 'vitest';
import { evaluateCapacity, pickupDayOf } from '@/lib/pickupCapacity';

const slot = 'Thu, Dec 24 at 10:00 AM';
const order = (pickup: string, items: { name: string; qty: number }[], storeId = 'butcher') => ({ pickup, storeId, items });

describe('pickup capacity', () => {
    it('reads the day from a pickup string', () => {
        expect(pickupDayOf(slot)).toBe('Thu, Dec 24');
    });

    it('refuses a full slot', () => {
        const orders = [order(slot, []), order(slot, [])];
        const res = evaluateCapacity({ storeId: 'butcher', pickup: slot, items: [] }, orders, {
            maxOrdersPerSlot: 2,
            dailyCaps: new Map(),
        });
        expect(res.ok).toBe(false);
    });

    it('only counts the same store', () => {
        const orders = [order(slot, [], 'depot'), order(slot, [], 'depot')];
        const res = evaluateCapacity({ storeId: 'butcher', pickup: slot, items: [] }, orders, {
            maxOrdersPerSlot: 2,
            dailyCaps: new Map(),
        });
        expect(res.ok).toBe(true);
    });

    it('caps an item across the whole pickup day', () => {
        const orders = [
            order('Thu, Dec 24 at 9:00 AM', [{ name: 'Crown Roast of Pork', qty: 2 }]),
            order('Thu, Dec 24 at 1:00 PM', [{ name: 'Crown Roast of Pork', qty: 1 }]),
            order('Wed, Dec 23 at 1:00 PM', [{ name: 'Crown Roast of Pork', qty: 5 }]),
        ];
        const limits = { maxOrdersPerSlot: 8, dailyCaps: new Map([['crown roast of pork', 4]]) };
        const ok = evaluateCapacity({ storeId: 'butcher', pickup: slot, items: [{ name: 'Crown Roast of Pork', qty: 1 }] }, orders, limits);
        expect(ok.ok).toBe(true);
        const tooMany = evaluateCapacity({ storeId: 'butcher', pickup: slot, items: [{ name: 'Crown Roast of Pork', qty: 2 }] }, orders, limits);
        expect(tooMany).toMatchObject({ ok: false, reason: 'item_cap', remaining: 1 });
    });
});

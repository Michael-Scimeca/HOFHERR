import { describe, expect, it } from 'vitest';
import {
    computeCountVariance,
    computeIllinoisRteDateMark,
    computeItemMargin,
    computeStockAvailability,
} from '@/lib/stockInventory';

describe('stockInventory engine', () => {
    it('computes On Hand, Committed, and Available for pieces and pounds', () => {
        const res = computeStockAvailability({
            onHand: 12,
            committed: 3,
            onHandLbs: 18.5,
            avgWeightLb: 1.5,
        });
        expect(res.onHand).toBe(12);
        expect(res.committed).toBe(3);
        expect(res.available).toBe(9);
        expect(res.onHandLbs).toBe(18.5);
        expect(res.committedLbs).toBe(4.5);
        expect(res.availableLbs).toBe(14);
    });

    it('clamps Available at 0 when Committed exceeds On Hand', () => {
        const res = computeStockAvailability({ onHand: 2, committed: 5 });
        expect(res.available).toBe(0);
    });

    it('enforces Illinois 7-day RTE date marking (Day 1 = prep day, discard on Day 7)', () => {
        const day1 = computeIllinoisRteDateMark('2026-12-01', '2026-12-01');
        expect(day1?.dayNumber).toBe(1);
        expect(day1?.discardByDate).toBe('2026-12-07');
        expect(day1?.severity).toBe('ok');

        const day6 = computeIllinoisRteDateMark('2026-12-01', '2026-12-06');
        expect(day6?.dayNumber).toBe(6);
        expect(day6?.severity).toBe('warning');

        const day7 = computeIllinoisRteDateMark('2026-12-01', '2026-12-07');
        expect(day7?.dayNumber).toBe(7);
        expect(day7?.daysRemaining).toBe(0);
        expect(day7?.severity).toBe('warning');

        const day8 = computeIllinoisRteDateMark('2026-12-01', '2026-12-08');
        expect(day8?.dayNumber).toBe(8);
        expect(day8?.severity).toBe('expired');
    });

    it('calculates unit margin % and inventory value on hand', () => {
        const m = computeItemMargin({
            price: '$29.99/lb',
            unitCost: 18.0,
            stockQuantity: 10,
            stockLbs: 15.5,
            stockUnit: 'lb',
        });
        expect(m.sellPrice).toBe(29.99);
        expect(m.marginDollars).toBe(11.99);
        expect(m.marginPercent).toBe(39.98);
        expect(m.valueOnHand).toBe(279);
    });

    it('calculates cycle count variance in units, pounds, and dollars', () => {
        const v = computeCountVariance({
            expectedQty: 10,
            countedQty: 8,
            avgWeightLb: 1.25,
            unitCost: 12,
            sellPrice: 24,
        });
        expect(v.diffQty).toBe(-2);
        expect(v.diffLbs).toBe(-2.5);
        expect(v.diffCostDollars).toBe(-24);
        expect(v.diffRetailDollars).toBe(-48);
    });
});

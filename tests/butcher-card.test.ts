import { describe, expect, it } from 'vitest';
import { getButcherCardState, STAMPS_PER_CARD, WELCOME_STAMPS } from '@/lib/butcherCard';

describe('butcher card', () => {
    it('starts new customers with the welcome stamps', () => {
        const s = getButcherCardState(0);
        expect(s.stamps).toBe(WELCOME_STAMPS);
        expect(s.giftedStamps).toBe(WELCOME_STAMPS);
        expect(s.toNextReward).toBe(STAMPS_PER_CARD - WELCOME_STAMPS);
        expect(s.rewardsEarned).toBe(0);
    });

    it('earns a reward and restarts the card right away', () => {
        const s = getButcherCardState(STAMPS_PER_CARD - WELCOME_STAMPS);
        expect(s.rewardsEarned).toBe(1);
        expect(s.stamps).toBe(0);
        expect(s.giftedStamps).toBe(0);
        expect(s.toNextReward).toBe(STAMPS_PER_CARD);
    });

    it('carries extra stamps over', () => {
        const s = getButcherCardState(STAMPS_PER_CARD - WELCOME_STAMPS + 3);
        expect(s.stamps).toBe(3);
        expect(s.rewardsEarned).toBe(1);
    });

    it('treats bad input as zero orders', () => {
        expect(getButcherCardState(Number.NaN).stamps).toBe(WELCOME_STAMPS);
        expect(getButcherCardState(-4).stamps).toBe(WELCOME_STAMPS);
    });
});

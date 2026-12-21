/**
 * Butcher Card: a plain punch card that pays out a real reward.
 *
 * - Every new account starts with WELCOME_STAMPS already punched (a real
 *   gift, not a fake head start: they count toward the first reward).
 * - Each paid or completed order adds one stamp.
 * - At STAMPS_PER_CARD the reward is earned and a fresh card starts at once;
 *   extra stamps carry over.
 * - Stamps never expire and there are no streaks to lose.
 *
 * The reward value is a placeholder until the shop confirms it.
 */

export const STAMPS_PER_CARD = 10;
export const WELCOME_STAMPS = 2;
export const BUTCHER_CARD_REWARD = {
    label: '$15 off',
    detail: '$15 off any order. Show your card at the counter or it applies at online checkout.',
} as const;

export interface ButcherCardState {
    /** Stamps punched on the current card, 0..STAMPS_PER_CARD-1. */
    stamps: number;
    stampsPerCard: number;
    /** Stamps still needed for the next reward. */
    toNextReward: number;
    /** Rewards earned so far across all cards. */
    rewardsEarned: number;
    /** Which stamps on the current card are welcome gifts (first card only). */
    giftedStamps: number;
}

export function getButcherCardState(qualifyingOrderCount: number): ButcherCardState {
    const orders = Math.max(0, Math.floor(qualifyingOrderCount || 0));
    const total = WELCOME_STAMPS + orders;
    const rewardsEarned = Math.floor(total / STAMPS_PER_CARD);
    const stamps = total % STAMPS_PER_CARD;
    return {
        stamps,
        stampsPerCard: STAMPS_PER_CARD,
        toNextReward: STAMPS_PER_CARD - stamps,
        rewardsEarned,
        giftedStamps: rewardsEarned === 0 ? WELCOME_STAMPS : 0,
    };
}

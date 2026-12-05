import { describe, it, expect, vi } from 'vitest';
import type Stripe from 'stripe';
import {
    TEST_CARD_PAYMENT_METHODS,
    chargeOffSession,
    classifyCardError,
    settleOrderBalance,
} from '../src/lib/chargeOrderBalance';

/**
 * Card failures when the pickup balance is charged to the saved card.
 * Stripe is faked here, so these run offline. For the same checks against the real
 * Stripe sandbox, run: npx tsx scripts/test-card-failures.ts
 */

// The error shapes Stripe really sends for each test card
const STRIPE_ERRORS = {
    card_declined: { type: 'StripeCardError', code: 'card_declined', decline_code: 'generic_decline' },
    insufficient_funds: { type: 'StripeCardError', code: 'card_declined', decline_code: 'insufficient_funds' },
    expired_card: { type: 'StripeCardError', code: 'expired_card', decline_code: 'expired_card' },
    authentication_required: {
        type: 'StripeCardError',
        code: 'authentication_required',
        decline_code: 'authentication_required',
        payment_intent: { id: 'pi_needs_auth' },
    },
} as const;

function fakeStripe(opts: { createError?: unknown; mode?: 'payment' | 'setup'; intentStatus?: string } = {}) {
    const create = opts.createError
        ? vi.fn().mockRejectedValue(opts.createError)
        : vi.fn().mockResolvedValue({ id: 'pi_balance', status: opts.intentStatus ?? 'succeeded' });
    const cancel = vi.fn().mockResolvedValue({});
    const refund = vi.fn().mockResolvedValue({ id: 're_1' });
    const session =
        opts.mode === 'setup'
            ? { customer: 'cus_1', payment_intent: null, setup_intent: { id: 'seti_1', payment_method: 'pm_saved' } }
            : { customer: 'cus_1', payment_intent: { id: 'pi_deposit', payment_method: 'pm_saved' }, setup_intent: null };
    const stripe = {
        paymentIntents: { create, cancel },
        refunds: { create: refund },
        checkout: { sessions: { retrieve: vi.fn().mockResolvedValue(session) } },
    } as unknown as Stripe;
    return { stripe, create, cancel, refund };
}

const baseInput = { sessionId: 'cs_test_1', orderId: 'order-cs_test_1', orderNumber: 'ABC12345' };

describe('classifyCardError', () => {
    it.each([
        ['card_declined', 'card_declined'],
        ['insufficient_funds', 'insufficient_funds'],
        ['expired_card', 'expired_card'],
        ['authentication_required', 'authentication_required'],
    ] as const)('recognises %s', (key, kind) => {
        const failure = classifyCardError(STRIPE_ERRORS[key]);
        expect(failure.kind).toBe(kind);
        expect(failure.staffMessage.length).toBeGreaterThan(20);
    });

    it('gives each failure its own staff message', () => {
        const messages = Object.values(STRIPE_ERRORS).map(e => classifyCardError(e).staffMessage);
        expect(new Set(messages).size).toBe(messages.length);
    });

    it('treats unknown errors as a processing problem that can be retried', () => {
        const failure = classifyCardError(new Error('network down'));
        expect(failure.kind).toBe('processing_error');
        expect(failure.canRetry).toBe(true);
    });

    it('does not suggest retrying an expired card or one that needs 3D Secure', () => {
        expect(classifyCardError(STRIPE_ERRORS.expired_card).canRetry).toBe(false);
        expect(classifyCardError(STRIPE_ERRORS.authentication_required).canRetry).toBe(false);
    });
});

describe('settleOrderBalance: card failures', () => {
    it.each(['card_declined', 'insufficient_funds', 'expired_card', 'authentication_required'] as const)(
        'returns a failed result for %s instead of throwing',
        async key => {
            const { stripe } = fakeStripe({ createError: STRIPE_ERRORS[key] });
            const result = await settleOrderBalance(stripe, { ...baseInput, balanceCents: 4310 });
            expect(result.outcome).toBe('failed');
            if (result.outcome === 'failed') {
                expect(result.failure.kind).toBe(key);
                expect(result.amountCents).toBe(4310);
            }
        }
    );

    it('cancels the half-open payment when 3D Secure is required', async () => {
        const { stripe, cancel } = fakeStripe({ createError: STRIPE_ERRORS.authentication_required });
        await settleOrderBalance(stripe, { ...baseInput, balanceCents: 4310 });
        expect(cancel).toHaveBeenCalledWith('pi_needs_auth');
    });

    it('treats a payment left waiting on the customer as 3D Secure required', async () => {
        const { stripe, cancel } = fakeStripe({ intentStatus: 'requires_action' });
        const result = await settleOrderBalance(stripe, { ...baseInput, balanceCents: 4310 });
        expect(result.outcome).toBe('failed');
        if (result.outcome === 'failed') expect(result.failure.kind).toBe('authentication_required');
        expect(cancel).toHaveBeenCalledWith('pi_balance');
    });

    it('uses a new idempotency key for each retry so a retry is a real new attempt', async () => {
        const { stripe, create } = fakeStripe({ createError: STRIPE_ERRORS.card_declined });
        await settleOrderBalance(stripe, { ...baseInput, balanceCents: 4310, priorAttempts: 0 });
        await settleOrderBalance(stripe, { ...baseInput, balanceCents: 4310, priorAttempts: 1 });
        const keys = create.mock.calls.map(call => call[1].idempotencyKey);
        expect(keys[0]).not.toBe(keys[1]);
    });
});

describe('settleOrderBalance: successful paths', () => {
    it('charges the saved card off-session for the balance', async () => {
        const { stripe, create } = fakeStripe();
        const result = await settleOrderBalance(stripe, { ...baseInput, balanceCents: 4310 });
        expect(result).toEqual({ outcome: 'charged', amountCents: 4310, paymentIntentId: 'pi_balance' });
        expect(create.mock.calls[0][0]).toMatchObject({
            amount: 4310,
            currency: 'usd',
            customer: 'cus_1',
            payment_method: 'pm_saved',
            off_session: true,
            confirm: true,
        });
    });

    it('uses the card saved by a $0 card-save checkout (orders under the deposit threshold)', async () => {
        const { stripe, create } = fakeStripe({ mode: 'setup' });
        const result = await settleOrderBalance(stripe, { ...baseInput, balanceCents: 2599 });
        expect(result.outcome).toBe('charged');
        expect(create.mock.calls[0][0].payment_method).toBe('pm_saved');
    });

    it('refunds part of the deposit when the order weighs in under it', async () => {
        const { stripe, refund, create } = fakeStripe();
        const result = await settleOrderBalance(stripe, { ...baseInput, balanceCents: -725 });
        expect(result).toEqual({ outcome: 'refunded', amountCents: 725, refundId: 're_1' });
        expect(refund.mock.calls[0][0]).toMatchObject({ payment_intent: 'pi_deposit', amount: 725 });
        expect(create).not.toHaveBeenCalled();
    });

    it('charges nothing when the deposit covers the order exactly', async () => {
        const { stripe, create } = fakeStripe();
        expect(await settleOrderBalance(stripe, { ...baseInput, balanceCents: 0 })).toEqual({ outcome: 'nothing_due' });
        expect(create).not.toHaveBeenCalled();
    });

    it('does not try to charge a balance under Stripe\'s 50 cent minimum', async () => {
        const { stripe, create } = fakeStripe();
        const result = await settleOrderBalance(stripe, { ...baseInput, balanceCents: 31 });
        expect(result.outcome).toBe('below_minimum');
        expect(create).not.toHaveBeenCalled();
    });
});

describe('forced test cards (localhost + sandbox only)', () => {
    it('charges the chosen Stripe test card instead of the saved card', async () => {
        const { stripe, create } = fakeStripe({ createError: STRIPE_ERRORS.insufficient_funds });
        await settleOrderBalance(stripe, { ...baseInput, balanceCents: 4310, testCard: 'insufficient_funds' });
        const params = create.mock.calls[0][0];
        expect(params.payment_method).toBe(TEST_CARD_PAYMENT_METHODS.insufficient_funds);
        expect(params.customer).toBeUndefined();
    });

    it('chargeOffSession never throws for a card problem', async () => {
        const { stripe } = fakeStripe({ createError: STRIPE_ERRORS.expired_card });
        await expect(
            chargeOffSession(stripe, { amountCents: 1000, paymentMethod: 'pm_x' })
        ).resolves.toMatchObject({ outcome: 'failed' });
    });
});

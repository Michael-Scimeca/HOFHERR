import type Stripe from 'stripe';

/**
 * Charging the pickup balance to the card a customer saved at checkout.
 *
 * The customer is at the counter and not on the website when this runs, so the charge is
 * "off session". Four things can go wrong with the card, and each one gets its own plain
 * message for staff:
 *   - card_declined            the bank said no without a specific reason
 *   - insufficient_funds       not enough money on the card
 *   - expired_card             the saved card has expired since checkout
 *   - authentication_required  the bank wants the customer to approve it (3D Secure),
 *                              which can't happen from the admin screen
 *
 * This file imports nothing from the app (no `@/` paths) so the sandbox script in
 * scripts/test-card-failures.ts can run it directly.
 */

export type CardFailureKind =
    | 'card_declined'
    | 'insufficient_funds'
    | 'expired_card'
    | 'authentication_required'
    | 'processing_error';

export interface CardFailure {
    kind: CardFailureKind;
    /** Stripe's own error code, kept for the order record */
    code?: string;
    declineCode?: string;
    /** What the person at the counter should read */
    staffMessage: string;
    /** Whether pressing "Try card again" could reasonably work */
    canRetry: boolean;
}

export type BalanceResult =
    | { outcome: 'charged'; amountCents: number; paymentIntentId: string; holdReleasedCents?: number }
    | { outcome: 'refunded'; amountCents: number; refundId: string }
    | { outcome: 'nothing_due' }
    | { outcome: 'below_minimum'; amountCents: number; message: string }
    | { outcome: 'no_card'; message: string }
    | { outcome: 'failed'; amountCents: number; failure: CardFailure; paymentIntentId?: string };

/** Stripe will not charge a card less than 50 cents (USD). */
export const STRIPE_MIN_CHARGE_CENTS = 50;

/** Test cards from Stripe's docs, used only on localhost with sandbox keys. */
export const TEST_CARD_PAYMENT_METHODS = {
    success: 'pm_card_visa',
    card_declined: 'pm_card_chargeDeclined',
    insufficient_funds: 'pm_card_chargeDeclinedInsufficientFunds',
    expired_card: 'pm_card_chargeDeclinedExpiredCard',
    authentication_required: 'pm_card_authenticationRequired',
} as const;

export type TestCardKey = keyof typeof TEST_CARD_PAYMENT_METHODS;

export function isTestCardKey(value: unknown): value is TestCardKey {
    return typeof value === 'string' && Object.hasOwn(TEST_CARD_PAYMENT_METHODS, value);
}

const STAFF_MESSAGES: Record<CardFailureKind, string> = {
    card_declined:
        'The card on file was declined by the bank. Ask the customer for another way to pay at the counter.',
    insufficient_funds:
        'The card on file does not have enough funds for the balance. Ask the customer for another way to pay at the counter.',
    expired_card:
        'The card on file has expired. Ask the customer for another way to pay at the counter.',
    authentication_required:
        "The customer's bank needs them to approve this charge (3D Secure), which can't be done from this screen. Take payment at the counter instead.",
    processing_error:
        'The charge did not go through because of a processing problem. Try the card again, or take payment at the counter.',
};

interface StripeErrorLike {
    code?: string;
    decline_code?: string;
    payment_intent?: { id?: string } | null;
}

function asStripeError(err: unknown): StripeErrorLike {
    return typeof err === 'object' && err !== null ? (err as StripeErrorLike) : {};
}

/** Turn whatever Stripe threw into one of the five failure kinds. */
export function classifyCardError(err: unknown): CardFailure {
    const { code, decline_code: declineCode } = asStripeError(err);

    let kind: CardFailureKind = 'processing_error';
    if (code === 'authentication_required' || declineCode === 'authentication_required') {
        kind = 'authentication_required';
    } else if (code === 'expired_card' || declineCode === 'expired_card') {
        kind = 'expired_card';
    } else if (code === 'insufficient_funds' || declineCode === 'insufficient_funds') {
        kind = 'insufficient_funds';
    } else if (code === 'card_declined') {
        kind = 'card_declined';
    }

    return {
        kind,
        code,
        declineCode,
        staffMessage: STAFF_MESSAGES[kind],
        // Only a processing hiccup is worth an immediate retry; the others need a different card
        canRetry: kind === 'processing_error' || kind === 'card_declined',
    };
}

export interface OffSessionChargeInput {
    amountCents: number;
    paymentMethod: string;
    /** Left out when charging one of Stripe's test cards, which belong to no customer */
    customer?: string;
    description?: string;
    /** Stripe emails an itemized receipt for the later (merchant-initiated) charge to this address. */
    receiptEmail?: string;
    metadata?: Record<string, string>;
    /** Stops a double-click from charging twice. Must change between real retries. */
    idempotencyKey?: string;
    /** Store-specific statement descriptor suffix (e.g. HOFHERR MEAT or HOFHERR DEPOT). */
    statementDescriptorSuffix?: string;
}

/** One off-session charge. Never throws for a card problem: it returns a `failed` result. */
export async function chargeOffSession(stripe: Stripe, input: OffSessionChargeInput): Promise<BalanceResult> {
    const { amountCents } = input;
    try {
        const intent = await stripe.paymentIntents.create(
            {
                amount: amountCents,
                currency: 'usd',
                payment_method: input.paymentMethod,
                ...(input.customer ? { customer: input.customer } : {}),
                off_session: true,
                confirm: true,
                statement_descriptor_suffix: input.statementDescriptorSuffix || 'HOFHERR MEAT',
                description: input.description,
                ...(input.receiptEmail ? { receipt_email: input.receiptEmail } : {}),
                metadata: {
                    stored_credential_usage: 'unscheduled',
                    ...(input.metadata || {}),
                },
            },
            input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : undefined
        );

        if (intent.status === 'succeeded') {
            return { outcome: 'charged', amountCents, paymentIntentId: intent.id };
        }

        // Anything else means the money has not moved. Cancel so nothing is left half-open.
        await stripe.paymentIntents.cancel(intent.id).catch(() => undefined);
        const failure =
            intent.status === 'requires_action'
                ? classifyCardError({ code: 'authentication_required' })
                : classifyCardError({});
        return { outcome: 'failed', amountCents, failure, paymentIntentId: intent.id };
    } catch (err) {
        const failure = classifyCardError(err);
        const intentId = asStripeError(err).payment_intent?.id;
        if (intentId) {
            await stripe.paymentIntents.cancel(intentId).catch(() => undefined);
        }
        return { outcome: 'failed', amountCents, failure, paymentIntentId: intentId };
    }
}

function idOf(value: string | { id: string } | null | undefined): string | undefined {
    if (!value) return undefined;
    return typeof value === 'string' ? value : value.id;
}

export interface SettleBalanceInput {
    /** The Stripe Checkout session (`cs_...`), PaymentIntent (`pi_...`), or SetupIntent (`seti_...`) saved on the order */
    sessionId: string;
    orderId: string;
    orderNumber?: string;
    /** Fallback customer email for Stripe's off-session charge receipt */
    receiptEmail?: string;
    /** Final total minus the deposit already paid. Negative means the customer is owed money. */
    balanceCents: number;
    /** How many charges have already failed for this order (keeps retries from being de-duplicated) */
    priorAttempts?: number;
    /** Localhost + sandbox only: charge this Stripe test card instead of the saved one */
    testCard?: TestCardKey;
}

/**
 * Settle an order once it has been weighed: charge the saved card for what is still owed,
 * or refund part of the deposit when the final weight came in under it.
 */
export async function settleOrderBalance(stripe: Stripe, input: SettleBalanceInput): Promise<BalanceResult> {
    const { balanceCents, orderId } = input;
    if (!Number.isInteger(balanceCents)) {
        throw new Error('balanceCents must be a whole number of cents');
    }
    if (balanceCents === 0) return { outcome: 'nothing_due' };

    let depositIntent: Stripe.PaymentIntent | null = null;
    let setupIntent: Stripe.SetupIntent | null = null;
    let customer: string | undefined;
    let paymentMethod: string | undefined;
    let receiptEmail: string | undefined = input.receiptEmail;

    const sid = input.sessionId.trim();
    if (input.testCard) {
        const description = `Hofherr Meat Co. pickup balance${input.orderNumber ? ` — order ${input.orderNumber}` : ''} (test card: ${input.testCard})`;
        const metadata = { order_id: orderId, kind: 'pickup_balance', checkout_session: input.sessionId };
        const idempotencyKey = `pickup-balance-${orderId}-${balanceCents}-${input.priorAttempts ?? 0}-${input.testCard}`;
        return chargeOffSession(stripe, {
            amountCents: Math.max(STRIPE_MIN_CHARGE_CENTS, Math.abs(balanceCents)),
            paymentMethod: TEST_CARD_PAYMENT_METHODS[input.testCard],
            description,
            metadata,
            idempotencyKey,
        });
    }

    if (sid.startsWith('pi_')) {
        depositIntent = await stripe.paymentIntents.retrieve(sid, { expand: ['latest_charge'] });
        customer = idOf(depositIntent.customer);
        paymentMethod = idOf(depositIntent.payment_method);
        receiptEmail = depositIntent.receipt_email || depositIntent.metadata?.customer_email || receiptEmail;
    } else if (sid.startsWith('seti_')) {
        setupIntent = await stripe.setupIntents.retrieve(sid);
        customer = idOf(setupIntent.customer);
        paymentMethod = idOf(setupIntent.payment_method);
        receiptEmail = setupIntent.metadata?.customer_email || receiptEmail;
    } else if (sid.startsWith('cs_')) {
        const session = await stripe.checkout.sessions.retrieve(sid, {
            expand: ['payment_intent', 'setup_intent'],
        });
        depositIntent =
            session.payment_intent && typeof session.payment_intent !== 'string' ? session.payment_intent : null;
        setupIntent =
            session.setup_intent && typeof session.setup_intent !== 'string' ? session.setup_intent : null;
        customer = idOf(session.customer) ?? idOf(depositIntent?.customer) ?? idOf(setupIntent?.customer);
        paymentMethod = idOf(depositIntent?.payment_method) ?? idOf(setupIntent?.payment_method);
        receiptEmail =
            session.customer_details?.email ||
            session.customer_email ||
            session.metadata?.customer_email ||
            receiptEmail;
    } else {
        return {
            outcome: 'no_card',
            message: 'Unrecognized saved-card reference on this order. Take payment at the counter instead.',
        };
    }

    // ── Pre-authorization hold (`capture_method: 'manual'`): check capture_before & capture exact weighed total ──
    const latestCharge =
        depositIntent?.latest_charge && typeof depositIntent.latest_charge !== 'string'
            ? depositIntent.latest_charge
            : null;
    const captureBeforeUnix = latestCharge?.payment_method_details?.card?.capture_before ?? null;
    const holdIsExpired = typeof captureBeforeUnix === 'number' && Date.now() / 1000 >= captureBeforeUnix;

    if (depositIntent && depositIntent.capture_method === 'manual' && depositIntent.status === 'requires_capture' && !holdIsExpired) {
        if (balanceCents <= 0) {
            await stripe.paymentIntents.cancel(depositIntent.id).catch(() => undefined);
            return { outcome: 'nothing_due' };
        }
        if (balanceCents < STRIPE_MIN_CHARGE_CENTS) {
            return {
                outcome: 'below_minimum',
                amountCents: balanceCents,
                message: 'The balance is under $0.50, which is too small to capture. Collect it at the counter or waive it.',
            };
        }
        try {
            if (balanceCents <= depositIntent.amount) {
                const captured = await stripe.paymentIntents.capture(depositIntent.id, {
                    amount_to_capture: balanceCents,
                });
                const holdReleasedCents = Math.max(0, depositIntent.amount - balanceCents);
                return { outcome: 'charged', amountCents: balanceCents, paymentIntentId: captured.id, holdReleasedCents };
            }
            // Counter add-ons exceeded the original hold: capture the full hold and charge the delta off-session
            await stripe.paymentIntents.capture(depositIntent.id, {
                amount_to_capture: depositIntent.amount,
            });
            const extraCents = balanceCents - depositIntent.amount;
            if (extraCents >= STRIPE_MIN_CHARGE_CENTS && customer && paymentMethod) {
                const extraRes = await chargeOffSession(stripe, {
                    amountCents: extraCents,
                    paymentMethod,
                    customer,
                    description: `Hofherr Meat Co. counter add-ons${input.orderNumber ? ` — order ${input.orderNumber}` : ''}`,
                    receiptEmail,
                    metadata: { order_id: orderId, kind: 'pickup_addons_delta', hold_intent: depositIntent.id },
                    idempotencyKey: `pickup-addons-${orderId}-${extraCents}-${input.priorAttempts ?? 0}`,
                });
                if (extraRes.outcome === 'charged') {
                    return { outcome: 'charged', amountCents: balanceCents, paymentIntentId: depositIntent.id };
                }
                return extraRes;
            }
            return { outcome: 'charged', amountCents: depositIntent.amount, paymentIntentId: depositIntent.id };
        } catch (err) {
            return {
                outcome: 'failed',
                amountCents: balanceCents,
                failure: classifyCardError(err),
                paymentIntentId: depositIntent.id,
            };
        }
    }

    // ── Weighed under the deposit: give the difference back ────────────────────
    if (balanceCents < 0) {
        const refundCents = Math.abs(balanceCents);
        if (!depositIntent) {
            return { outcome: 'no_card', message: 'No deposit payment was found to refund. Refund the customer at the counter.' };
        }
        const refund = await stripe.refunds.create(
            { payment_intent: depositIntent.id, amount: refundCents, metadata: { order_id: orderId, kind: 'pickup_refund' } },
            { idempotencyKey: `pickup-refund-${orderId}-${refundCents}` }
        );
        return { outcome: 'refunded', amountCents: refundCents, refundId: refund.id };
    }

    if (balanceCents < STRIPE_MIN_CHARGE_CENTS) {
        return {
            outcome: 'below_minimum',
            amountCents: balanceCents,
            message: 'The balance is under $0.50, which is too small to charge to a card. Collect it at the counter or waive it.',
        };
    }

    const description = `Hofherr Meat Co. pickup balance${input.orderNumber ? ` — order ${input.orderNumber}` : ''}`;
    const metadata = { order_id: orderId, kind: 'pickup_balance', checkout_session: input.sessionId };
    const idempotencyKey = `pickup-balance-${orderId}-${balanceCents}-${input.priorAttempts ?? 0}`;

    if (!customer || !paymentMethod) {
        return { outcome: 'no_card', message: 'No saved card was found for this order. Take payment at the counter.' };
    }

    const storeIdFromStripe =
        depositIntent?.metadata?.store_id ||
        (typeof depositIntent?.description === 'string' && depositIntent.description.toLowerCase().includes('depot')
            ? 'depot'
            : undefined);
    const statementDescriptorSuffix = storeIdFromStripe === 'depot' ? 'HOFHERR DEPOT' : 'HOFHERR MEAT';

    // Card-network rules for a saved-card charge made while the customer is not on the site:
    // always send a receipt for it.
    return chargeOffSession(stripe, {
        amountCents: balanceCents,
        paymentMethod,
        customer,
        description,
        receiptEmail,
        metadata,
        idempotencyKey,
        statementDescriptorSuffix,
    });
}

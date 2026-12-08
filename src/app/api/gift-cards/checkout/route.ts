import Stripe from 'stripe';
import { NextResponse } from 'next/server';
import { getBaseUrl } from '@/lib/getBaseUrl';
import { staffPurchaseBlocked } from '@/lib/staffPurchaseGuard';

const MIN_GIFT_CARD_DOLLARS = 25;
const MAX_GIFT_CARD_DOLLARS = 1000;

function sanitize(raw: unknown, maxLen: number): string {
    return typeof raw === 'string' ? raw.trim().slice(0, maxLen) : '';
}

/**
 * POST /api/gift-cards/checkout
 * Creates a Stripe Checkout Session for an instant Hofherr Meat Co. digital e-gift card.
 * Sales tax is NOT charged on gift card purchases (Illinois taxes at redemption).
 */
export async function POST(req: Request) {
    const staffBlock = await staffPurchaseBlocked();
    if (staffBlock) return staffBlock;

    try {
        const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
        if (!stripeKey) {
            return NextResponse.json(
                { error: 'Online gift card checkout is not configured yet.' },
                { status: 503 }
            );
        }

        const body = await req.json();
        const amountDollars = Number(body?.amountDollars);
        const recipientName = sanitize(body?.recipientName, 80);
        const recipientEmail = sanitize(body?.recipientEmail, 120);
        const senderName = sanitize(body?.senderName, 80);
        const senderEmail = sanitize(body?.senderEmail, 120);
        const personalMessage = sanitize(body?.personalMessage, 260);

        if (
            !Number.isFinite(amountDollars) ||
            amountDollars < MIN_GIFT_CARD_DOLLARS ||
            amountDollars > MAX_GIFT_CARD_DOLLARS
        ) {
            return NextResponse.json(
                { error: `Choose a gift card amount between $${MIN_GIFT_CARD_DOLLARS} and $${MAX_GIFT_CARD_DOLLARS}.` },
                { status: 400 }
            );
        }

        if (!recipientEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
            return NextResponse.json({ error: 'Please enter a valid recipient email address.' }, { status: 400 });
        }

        if (senderEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail)) {
            return NextResponse.json({ error: 'Please enter a valid sender email address.' }, { status: 400 });
        }

        const amountCents = Math.round(amountDollars * 100);
        const baseUrl = getBaseUrl(req);
        const origin = req.headers.get('origin');
        const redirectBase = origin && origin.startsWith('http://localhost') ? origin : baseUrl;

        const stripe = new Stripe(stripeKey);
        const session = await stripe.checkout.sessions.create({
            mode: 'payment',
            customer_email: senderEmail || recipientEmail,
            line_items: [
                {
                    quantity: 1,
                    price_data: {
                        currency: 'usd',
                        unit_amount: amountCents,
                        product_data: {
                            name: `Hofherr Meat Co. Digital eGift Card ($${(amountCents / 100).toFixed(2)})`,
                            description: `For ${recipientName || recipientEmail} · Redeemable online & at both counters · Never expires`,
                        },
                    },
                },
            ],
            payment_intent_data: {
                statement_descriptor_suffix: 'HOFHERR GIFT',
            },
            metadata: {
                type: 'egift_card_purchase',
                amount_cents: String(amountCents),
                recipient_name: recipientName || 'Friend',
                recipient_email: recipientEmail,
                sender_name: senderName || 'A Hofherr Fan',
                sender_email: senderEmail || recipientEmail,
                personal_message: personalMessage,
            },
            success_url: `${redirectBase}/gift-cards?purchased=1&session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${redirectBase}/gift-cards`,
        });

        if (!session.url) {
            return NextResponse.json({ error: 'Stripe did not return a checkout URL.' }, { status: 502 });
        }

        return NextResponse.json({ url: session.url, sessionId: session.id });
    } catch (err) {
        console.error('[GiftCard Checkout] Error:', err);
        return NextResponse.json({ error: 'Unable to start gift card checkout right now.' }, { status: 500 });
    }
}


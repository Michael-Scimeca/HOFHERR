import Stripe from 'stripe';
import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { fulfillStripeOrder, isSessionConfirmed } from '@/lib/fulfillStripeOrder';

// App Router route handlers use Web Request API (`await req.text()`) for raw body verification
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
    const rawBody = await req.text();
    const headersList = await headers();
    const sig = headersList.get('stripe-signature');

    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    const stripeKey = process.env.STRIPE_SECRET_KEY;
    if (!stripeKey) {
        return NextResponse.json({ error: 'Stripe not configured' }, { status: 503 });
    }

    // In production, always require webhook secret to prevent forged events
    const isLocalDev = process.env.NODE_ENV === 'development';
    if (!webhookSecret && !isLocalDev) {
        console.error('[Webhook] STRIPE_WEBHOOK_SECRET not set in production — rejecting');
        return NextResponse.json({ error: 'Webhook secret not configured' }, { status: 503 });
    }

    const stripe = new Stripe(stripeKey);

    // ── Verify Stripe signature ───────────────────────────────────────────────
    let event: Stripe.Event;
    try {
        if (webhookSecret && sig) {
            event = stripe.webhooks.constructEvent(rawBody, sig, webhookSecret);
        } else if (isLocalDev) {
            // Local dev only — parse without verification
            console.warn('[Webhook] DEV MODE: Skipping signature verification');
            event = JSON.parse(rawBody) as Stripe.Event;
        } else {
            return NextResponse.json({ error: 'Missing signature' }, { status: 400 });
        }
    } catch (err) {
        console.error('[Webhook] Signature verification failed:', err);
        return NextResponse.json({ error: 'Webhook signature invalid' }, { status: 400 });
    }

    if (event.type !== 'checkout.session.completed') {
        return NextResponse.json({ received: true });
    }

    // Re-read the session from Stripe so we act on its current state, not just the event payload
    const eventSession = event.data.object as Stripe.Checkout.Session;
    let session: Stripe.Checkout.Session;
    try {
        session = await stripe.checkout.sessions.retrieve(eventSession.id);
    } catch (err) {
        console.error('[Webhook] Could not retrieve session:', err);
        return NextResponse.json({ error: 'Session lookup failed' }, { status: 500 });
    }

    if (!isSessionConfirmed(session)) {
        return NextResponse.json({ received: true });
    }

    // Saves the order, decrements stock, and sends the confirmation email + texts.
    // Runs once per session — if the "Order Received" page already did it, this is a no-op.
    try {
        const result = await fulfillStripeOrder(stripe, session);
        console.log(`[Webhook] Order processed: ${session.id}${result.alreadyFulfilled ? ' (already fulfilled)' : ''}`);
    } catch (err) {
        console.error('[Webhook] Order fulfillment failed:', err);
    }

    return NextResponse.json({ received: true });
}

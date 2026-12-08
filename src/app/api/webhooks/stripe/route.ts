import Stripe from 'stripe';
import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { fulfillStripeOrder, isSessionConfirmed } from '@/lib/fulfillStripeOrder';
import { sendEmail } from '@/lib/email';
import { eventAlreadyHandled, markEventHandled } from '@/lib/webhookDedupe';

// App Router route handlers use Web Request API (`await req.text()`) for raw body verification
export const dynamic = 'force-dynamic';

async function notifyWebhookAlert(subject: string, details: string) {
    const alertTo =
        process.env.ALERT_EMAIL?.trim() ||
        process.env.SHOP_EMAIL?.trim() ||
        process.env.ADMIN_EMAIL?.trim();
    if (!alertTo) return;
    await sendEmail({
        to: alertTo,
        subject: `[Hofherr Alert] ${subject}`,
        text: `${subject}\n\n${details}\n\nTimestamp: ${new Date().toISOString()}`,
        html: `<p><strong>${subject}</strong></p><pre style="font-family:monospace;font-size:12px;">${details.replace(/</g, '&lt;')}</pre><p>Timestamp: ${new Date().toISOString()}</p>`,
    }).catch((err) => console.error('[Webhook Alert] Failed to email alert:', err));
}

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

    if (await eventAlreadyHandled(event.id)) {
        return NextResponse.json({ received: true, duplicate: true });
    }

    if (event.type === 'payment_intent.payment_failed') {
        const failedPi = event.data.object as Stripe.PaymentIntent;
        const reason = failedPi.last_payment_error?.message || failedPi.last_payment_error?.code || 'Card declined';
        await notifyWebhookAlert(
            `Payment Failed (${failedPi.id})`,
            `Event: ${event.id}\nPaymentIntent: ${failedPi.id}\nAmount: $${(failedPi.amount / 100).toFixed(2)}\nReason: ${reason}\nCustomer Email: ${failedPi.receipt_email || 'N/A'}`
        );
        await markEventHandled(event.id, event.type);
        return NextResponse.json({ received: true });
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
        await notifyWebhookAlert(
            `Stripe Webhook Session Lookup Failed (${eventSession.id})`,
            `Event: ${event.id}\nSession: ${eventSession.id}\nError: ${err instanceof Error ? err.message : String(err)}`
        );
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
        await notifyWebhookAlert(
            `Order Fulfillment Failed (${session.id})`,
            `Event: ${event.id}\nSession: ${session.id}\nCustomer: ${session.customer_email || 'N/A'}\nError: ${err instanceof Error ? err.message : String(err)}`
        );
        return NextResponse.json({ error: 'Order fulfillment failed — Stripe will retry' }, { status: 500 });
    }

    await markEventHandled(event.id, event.type);
    return NextResponse.json({ received: true });
}

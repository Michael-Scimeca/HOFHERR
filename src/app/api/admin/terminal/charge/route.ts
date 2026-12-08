import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { getStripe, isTestMode, requireCounterAdmin } from '@/lib/terminal';

/**
 * POST /api/admin/terminal/charge { orderId, readerId }
 * Creates a card-present PaymentIntent for the amount the SERVER saved on the walk-in order, then sends it to the
 * reader. The browser never supplies an amount.
 */
export async function POST(req: Request) {
    if (!(await requireCounterAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    try {
        const { orderId, readerId } = await req.json();
        if (typeof orderId !== 'string' || typeof readerId !== 'string') {
            return NextResponse.json({ error: 'Pick a card reader first.' }, { status: 400 });
        }
        const order = await adminClient.fetch<{
            _id: string;
            orderNumber?: string;
            status?: string;
            total?: number;
            source?: string;
            walkIn?: { paymentIntentId?: string };
        } | null>(`*[_type == "order" && _id == $id][0]{ _id, orderNumber, status, total, source, walkIn }`, { id: orderId });

        if (!order || order.source !== 'instore_pos') return NextResponse.json({ error: 'Walk-in order not found.' }, { status: 404 });
        if (order.status !== 'awaiting_payment') {
            return NextResponse.json({ error: 'This sale is not waiting for payment.' }, { status: 409 });
        }
        const amount = Math.round(Number(order.total) || 0);
        if (amount < 50) return NextResponse.json({ error: 'Card sales must be at least $0.50.' }, { status: 400 });

        const stripe = getStripe();
        // Reuse the open PaymentIntent on a retry so one sale can never be charged twice.
        let pi = order.walkIn?.paymentIntentId ? await stripe.paymentIntents.retrieve(order.walkIn.paymentIntentId) : null;
        if (pi && (pi.status === 'succeeded' || pi.status === 'canceled')) pi = null;
        if (!pi) {
            pi = await stripe.paymentIntents.create(
                {
                    amount,
                    currency: 'usd',
                    payment_method_types: ['card_present'],
                    capture_method: 'automatic',
                    description: `Hofherr walk-in ${order.orderNumber ?? order._id}`,
                    metadata: { orderId: order._id, orderNumber: order.orderNumber ?? '', channel: 'walk_in' },
                },
                { idempotencyKey: `walkin-${order._id}-${order.walkIn?.paymentIntentId ?? 'first'}` }
            );
        }
        await adminClient.patch(order._id).set({ 'walkIn.paymentIntentId': pi.id, 'walkIn.readerId': readerId }).commit();

        const stripeReaders = stripe.terminal.readers;
        await stripeReaders.processPaymentIntent(readerId, { payment_intent: pi.id });

        // Test mode + simulated reader: present a test card automatically so the flow works with no hardware.
        if (isTestMode() && readerId) {
            try {
                await stripe.testHelpers.terminal.readers.presentPaymentMethod(readerId, {});
            } catch {
                /* a real reader (not simulated) rejects this helper; that is expected */
            }
        }
        return NextResponse.json({ ok: true, paymentIntentId: pi.id });
    } catch (err) {
        console.error('[Terminal charge]', err);
        const message = err instanceof Error ? err.message : 'Could not start the card payment.';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}

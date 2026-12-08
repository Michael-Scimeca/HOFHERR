import Stripe from 'stripe';
import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { adminClient } from '@/sanity/adminClient';

const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;

interface CancelableOrderDoc {
    _id: string;
    orderNumber?: string;
    status?: string;
    stripeSessionId?: string;
    customer?: { _ref?: string };
    metadata?: {
        customer_email?: string;
    };
}

/**
 * POST /api/orders/self-cancel
 * Allows a signed-in customer to cancel their own order BEFORE the butcher starts cutting
 * (status === 'pending' or 'paid'). Automatically voids any uncaptured Stripe pre-auth hold.
 */
export async function POST(req: Request) {
    try {
        const session = await auth();
        if (!session?.user) {
            return NextResponse.json({ error: 'Please sign in to cancel your order.' }, { status: 401 });
        }

        const body = await req.json().catch(() => ({}));
        const orderId = typeof body?.orderId === 'string' ? body.orderId.trim() : '';
        const orderNumber = typeof body?.orderNumber === 'string' ? body.orderNumber.trim() : '';

        if (!orderId && !orderNumber) {
            return NextResponse.json({ error: 'Missing orderId or orderNumber.' }, { status: 400 });
        }

        const order = await adminClient.fetch<CancelableOrderDoc | null>(
            orderId
                ? `*[_type == "order" && _id == $orderId][0]{ _id, orderNumber, status, stripeSessionId, customer, metadata { customer_email } }`
                : `*[_type == "order" && orderNumber == $orderNumber][0]{ _id, orderNumber, status, stripeSessionId, customer, metadata { customer_email } }`,
            orderId ? { orderId } : { orderNumber }
        );

        if (!order) {
            return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
        }

        // Verify customer owns this order (or is an admin)
        const userId = session.user.id || '';
        const userEmail = (session.user.email || '').toLowerCase();
        const ownsById = Boolean(userId && order.customer?._ref === userId);
        const ownsByEmail = Boolean(
            userEmail && order.metadata?.customer_email?.toLowerCase() === userEmail
        );
        if (!ownsById && !ownsByEmail && !session.user.isAdmin) {
            return NextResponse.json({ error: 'You are not authorized to cancel this order.' }, { status: 403 });
        }

        // Only allow self-cancel before the butcher starts cutting (placed / pending / paid)
        const status = (order.status || 'pending').toLowerCase();
        if (status === 'cancelled') {
            return NextResponse.json({ ok: true, status: 'cancelled', alreadyCancelled: true });
        }
        if (status !== 'pending' && status !== 'paid') {
            return NextResponse.json(
                {
                    error: 'Your order is already being cut or ready for pickup. Please call (847) 441-MEAT to make changes.',
                },
                { status: 409 }
            );
        }

        // Release any uncaptured Stripe pre-authorization hold OR refund any paid Order Deposit automatically
        let holdReleased = false;
        let depositRefunded = false;
        let refundRecord: {
            refundId: string;
            amountCents: number;
            action: string;
            reason: string;
            createdAt: string;
        } | null = null;
        const nowIso = new Date().toISOString();

        const stripeRef = order.stripeSessionId || '';
        if (stripe && (stripeRef.startsWith('pi_') || stripeRef.startsWith('cs_'))) {
            try {
                let piId = stripeRef.startsWith('pi_') ? stripeRef : '';
                if (stripeRef.startsWith('cs_')) {
                    const sess = await stripe.checkout.sessions.retrieve(stripeRef);
                    if (typeof sess.payment_intent === 'string') {
                        piId = sess.payment_intent;
                    }
                }
                if (piId) {
                    const pi = await stripe.paymentIntents.retrieve(piId);
                    if (
                        pi.status === 'requires_capture' ||
                        pi.status === 'requires_confirmation' ||
                        pi.status === 'requires_payment_method'
                    ) {
                        await stripe.paymentIntents.cancel(piId, {
                            cancellation_reason: 'requested_by_customer',
                        });
                        holdReleased = true;
                    } else if (pi.status === 'succeeded' && pi.amount_received > 0) {
                        const refund = await stripe.refunds.create(
                            {
                                payment_intent: piId,
                                reason: 'requested_by_customer',
                                metadata: {
                                    order_id: order._id,
                                    order_number: order.orderNumber || '',
                                    source: 'customer_self_cancel',
                                },
                            },
                            { idempotencyKey: `self-cancel-refund-${order._id}` }
                        );
                        depositRefunded = true;
                        refundRecord = {
                            refundId: refund.id,
                            amountCents: refund.amount,
                            action: 'customer_self_cancel_refund',
                            reason: 'Customer cancelled order before cutting began',
                            createdAt: nowIso,
                        };
                    }
                }
            } catch (stripeErr) {
                console.warn('[SelfCancel] Stripe hold release / deposit refund warning:', stripeErr);
            }
        }

        const patch = adminClient
            .patch(order._id)
            .set({
                status: 'cancelled',
                'metadata.cancelled_by': 'customer_self_service',
                'metadata.cancelled_at': nowIso,
            });
        if (refundRecord) {
            patch.setIfMissing({ refunds: [] }).append('refunds', [refundRecord]);
        }
        await patch.commit();

        return NextResponse.json({
            ok: true,
            orderId: order._id,
            orderNumber: order.orderNumber,
            status: 'cancelled',
            holdReleased,
            depositRefunded,
            refundId: refundRecord?.refundId || null,
            cancelledAt: nowIso,
        });
    } catch (err) {
        console.error('[SelfCancel] Error:', err);
        return NextResponse.json({ error: 'Failed to cancel order.' }, { status: 500 });
    }
}

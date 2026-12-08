import { joinOrderSummaryMeta } from '@/lib/orderSummaryMeta';
import Stripe from 'stripe';
import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { fulfillStripeOrder, isSessionConfirmed, type FulfillResult } from '@/lib/fulfillStripeOrder';

export async function GET(req: Request) {
    const { searchParams } = new URL(req.url);
    const sessionId = searchParams.get('session_id');
    const paymentIntentId = searchParams.get('payment_intent');
    const setupIntentId = searchParams.get('setup_intent');

    const hasValidId =
        Boolean(sessionId && sessionId.startsWith('cs_')) ||
        Boolean(paymentIntentId && paymentIntentId.startsWith('pi_')) ||
        Boolean(setupIntentId && setupIntentId.startsWith('seti_'));

    if (!hasValidId) {
        return NextResponse.json({ paid: false, error: 'Invalid Stripe verification ID' }, { status: 400 });
    }

    const stripeKey = process.env.STRIPE_SECRET_KEY;
    if (!stripeKey) {
        return NextResponse.json({ paid: false, error: 'Not configured' }, { status: 503 });
    }

    try {
        const stripe = new Stripe(stripeKey);
        let sessionLike: Stripe.Checkout.Session;

        if (sessionId && sessionId.startsWith('cs_')) {
            sessionLike = await stripe.checkout.sessions.retrieve(sessionId);
        } else if (paymentIntentId && paymentIntentId.startsWith('pi_')) {
            const pi = await stripe.paymentIntents.retrieve(paymentIntentId);
            const succeeded =
                pi.status === 'succeeded' || pi.status === 'processing' || pi.status === 'requires_capture';
            sessionLike = {
                id: pi.id,
                mode: 'payment',
                status: succeeded ? 'complete' : 'open',
                payment_status: succeeded ? 'paid' : 'unpaid',
                amount_total: pi.amount,
                customer_email: pi.receipt_email ?? pi.metadata?.customer_email ?? null,
                customer_details: {
                    name: pi.metadata?.customer_name ?? null,
                    email: pi.receipt_email ?? pi.metadata?.customer_email ?? null,
                    phone: pi.metadata?.customer_phone ?? null,
                },
                metadata: pi.metadata ?? {},
            } as unknown as Stripe.Checkout.Session;
        } else {
            const si = await stripe.setupIntents.retrieve(setupIntentId!);
            const succeeded = si.status === 'succeeded';
            sessionLike = {
                id: si.id,
                mode: 'setup',
                status: succeeded ? 'complete' : 'open',
                payment_status: 'no_payment_required',
                amount_total: 0,
                customer_email: si.metadata?.customer_email ?? null,
                customer_details: {
                    name: si.metadata?.customer_name ?? null,
                    email: si.metadata?.customer_email ?? null,
                    phone: si.metadata?.customer_phone ?? null,
                },
                metadata: si.metadata ?? {},
            } as unknown as Stripe.Checkout.Session;
        }

        const isConfirmed = isSessionConfirmed(sessionLike);
        const isDev = process.env.NODE_ENV === 'development';

        let fulfillment: FulfillResult | null = null;
        let sanityOrder: { status?: string; orderNumber?: string } | null = null;
        if (isConfirmed) {
            try {
                const resendNotifications = isDev && searchParams.get('resend') === '1';
                fulfillment = await fulfillStripeOrder(stripe, sessionLike, { resendNotifications });
            } catch (err) {
                console.error('[Verify] Order fulfillment failed:', err);
            }
            try {
                sanityOrder = await adminClient.fetch<{ status?: string; orderNumber?: string } | null>(
                    `*[_type == "order" && (_id == $docId || stripeSessionId == $stripeId)][0]{
                        orderNumber,
                        status
                    }`,
                    { docId: `order-${sessionLike.id}`, stripeId: sessionLike.id }
                );
            } catch (err) {
                console.error('[Verify] Sanity status lookup failed:', err);
            }
        }

        return NextResponse.json(
            {
                paid: isConfirmed,
                orderNumber: sanityOrder?.orderNumber ?? sessionLike.id.slice(-8).toUpperCase(),
                orderStatus: sanityOrder?.status ?? (sessionLike.payment_status === 'paid' ? 'paid' : 'pending'),
                customerName: sessionLike.metadata?.customer_name ?? '',
                orderSummary: joinOrderSummaryMeta(sessionLike.metadata),
                taxAmount: sessionLike.metadata?.tax_amount ?? '0.00',
                totalAmount: sessionLike.metadata?.total_amount ?? '0.00',
                depositAmount: Number.parseFloat(sessionLike.metadata?.deposit_amount ?? '0') || 0,
                paymentFlow: sessionLike.metadata?.payment_flow ?? '',
                storeId: sessionLike.metadata?.store_id ?? 'butcher',
                pickupTime: sessionLike.metadata?.pickup_time ?? '',
                emailSent: fulfillment?.emailSent ?? false,
                smsSent: fulfillment?.smsSent ?? false,
                alreadyFulfilled: fulfillment?.alreadyFulfilled ?? false,
                ...(isDev
                    ? {
                          emailError: fulfillment?.emailError,
                          smsError: fulfillment?.smsError,
                          orderSaved: fulfillment?.orderSaved,
                      }
                    : {}),
            },
            { headers: { 'Cache-Control': 'no-store' } }
        );
    } catch (err) {
        console.error('Stripe verify error:', err);
        return NextResponse.json({ paid: false, error: 'Verification failed' }, { status: 500 });
    }
}

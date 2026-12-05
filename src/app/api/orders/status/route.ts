import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';

export const dynamic = 'force-dynamic';

interface OrderStatusDoc {
    _id: string;
    orderNumber?: string;
    status?: string;
    metadata?: {
        pickup_time?: string;
        store_id?: string;
    };
}

/**
 * Lightweight live status endpoint for the customer order tracker (/order/success).
 * Returns ONLY non-PII status metadata straight from Sanity (non-CDN) so updates
 * made in /admin appear automatically on the customer's confirmation page.
 */
export async function GET(req: Request) {
    const { searchParams } = new URL(req.url);
    const sessionId = searchParams.get('session_id');
    const paymentIntentId = searchParams.get('payment_intent');
    const setupIntentId = searchParams.get('setup_intent');
    const orderNumber = searchParams.get('order_number');

    const stripeId =
        (sessionId && sessionId.startsWith('cs_') ? sessionId : null) ||
        (paymentIntentId && paymentIntentId.startsWith('pi_') ? paymentIntentId : null) ||
        (setupIntentId && setupIntentId.startsWith('seti_') ? setupIntentId : null);

    const cleanOrderNumber = orderNumber ? orderNumber.trim().toUpperCase() : null;

    if (!stripeId && !cleanOrderNumber) {
        return NextResponse.json(
            { found: false, error: 'Missing order lookup parameter' },
            { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
    }

    try {
        const doc = stripeId
            ? await adminClient.fetch<OrderStatusDoc | null>(
                  `*[_type == "order" && (_id == $docId || stripeSessionId == $stripeId)][0]{
                      _id,
                      orderNumber,
                      status,
                      metadata { pickup_time, store_id }
                  }`,
                  { docId: `order-${stripeId}`, stripeId }
              )
            : await adminClient.fetch<OrderStatusDoc | null>(
                  `*[_type == "order" && upper(orderNumber) == $orderNumber] | order(createdAt desc)[0]{
                      _id,
                      orderNumber,
                      status,
                      metadata { pickup_time, store_id }
                  }`,
                  { orderNumber: cleanOrderNumber }
              );

        if (!doc) {
            return NextResponse.json(
                { found: false },
                { status: 200, headers: { 'Cache-Control': 'no-store' } }
            );
        }

        return NextResponse.json(
            {
                found: true,
                orderNumber: doc.orderNumber ?? '',
                status: doc.status ?? 'pending',
                pickupTime: doc.metadata?.pickup_time ?? '',
                storeId: doc.metadata?.store_id ?? 'butcher',
            },
            { status: 200, headers: { 'Cache-Control': 'no-store' } }
        );
    } catch (err) {
        console.error('[OrderStatus] Failed to fetch order status:', err);
        return NextResponse.json(
            { found: false, error: 'Status lookup failed' },
            { status: 500, headers: { 'Cache-Control': 'no-store' } }
        );
    }
}


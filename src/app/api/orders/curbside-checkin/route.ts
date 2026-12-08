import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { adminClient } from '@/sanity/adminClient';

interface CheckInOrderDoc {
    _id: string;
    orderNumber?: string;
    status?: string;
    customer?: { _ref?: string };
    metadata?: {
        customer_email?: string;
        store_id?: string;
    };
}

/**
 * POST /api/orders/curbside-checkin
 * Customer "I'm Here" curbside check-in — records arrival time and vehicle description
 * on the order in Sanity so counter staff immediately see the customer is waiting outside.
 */
export async function POST(req: Request) {
    try {
        const session = await auth();
        if (!session?.user) {
            return NextResponse.json({ error: 'Please sign in to check in for curbside pickup.' }, { status: 401 });
        }

        const body = await req.json().catch(() => ({}));
        const orderId = typeof body?.orderId === 'string' ? body.orderId.trim() : '';
        const orderNumber = typeof body?.orderNumber === 'string' ? body.orderNumber.trim() : '';
        const vehicle =
            typeof body?.vehicle === 'string'
                ? body.vehicle.replace(/[<>]/g, '').trim().slice(0, 120)
                : '';

        if (!orderId && !orderNumber) {
            return NextResponse.json({ error: 'Missing orderId or orderNumber.' }, { status: 400 });
        }

        const order = await adminClient.fetch<CheckInOrderDoc | null>(
            orderId
                ? `*[_type == "order" && _id == $orderId][0]{ _id, orderNumber, status, customer, metadata { customer_email, store_id } }`
                : `*[_type == "order" && orderNumber == $orderNumber][0]{ _id, orderNumber, status, customer, metadata { customer_email, store_id } }`,
            orderId ? { orderId } : { orderNumber }
        );

        if (!order) {
            return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
        }

        const userId = session.user.id || '';
        const userEmail = (session.user.email || '').toLowerCase();
        const ownsById = Boolean(userId && order.customer?._ref === userId);
        const ownsByEmail = Boolean(
            userEmail && order.metadata?.customer_email?.toLowerCase() === userEmail
        );
        if (!ownsById && !ownsByEmail && !session.user.isAdmin) {
            return NextResponse.json({ error: 'You are not authorized to check in for this order.' }, { status: 403 });
        }

        const status = (order.status || 'pending').toLowerCase();
        if (status === 'cancelled' || status === 'completed') {
            return NextResponse.json(
                { error: 'This order is already completed or cancelled.' },
                { status: 409 }
            );
        }

        const arrivedAt = new Date().toISOString();
        await adminClient
            .patch(order._id)
            .set({
                'metadata.curbside_arrived_at': arrivedAt,
                'metadata.curbside_vehicle': vehicle || 'Waiting in pickup lot',
            })
            .commit();

        return NextResponse.json({
            ok: true,
            orderId: order._id,
            orderNumber: order.orderNumber,
            arrivedAt,
            vehicle: vehicle || 'Waiting in pickup lot',
        });
    } catch (err) {
        console.error('[CurbsideCheckIn] Error:', err);
        return NextResponse.json({ error: 'Failed to record curbside check-in.' }, { status: 500 });
    }
}

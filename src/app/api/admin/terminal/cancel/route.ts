import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { getStripe, requireCounterAdmin } from '@/lib/terminal';

/** POST /api/admin/terminal/cancel { orderId } clears the reader screen and voids an unpaid walk-in sale. */
export async function POST(req: Request) {
    if (!(await requireCounterAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    try {
        const { orderId } = await req.json();
        const order = await adminClient.fetch<{
            _id: string;
            status?: string;
            walkIn?: { paymentIntentId?: string; readerId?: string };
        } | null>(`*[_type == "order" && _id == $id && source == "instore_pos"][0]{ _id, status, walkIn }`, { id: String(orderId ?? '') });
        if (!order) return NextResponse.json({ error: 'Walk-in order not found.' }, { status: 404 });
        if (order.status === 'completed') {
            return NextResponse.json({ error: 'This sale is already paid. Use Refund instead.' }, { status: 409 });
        }
        const stripe = getStripe();
        if (order.walkIn?.readerId) await stripe.terminal.readers.cancelAction(order.walkIn.readerId).catch(() => {});
        if (order.walkIn?.paymentIntentId) await stripe.paymentIntents.cancel(order.walkIn.paymentIntentId).catch(() => {});
        await adminClient.patch(order._id).set({ status: 'cancelled' }).commit();
        return NextResponse.json({ ok: true });
    } catch (err) {
        console.error('[Terminal cancel]', err);
        return NextResponse.json({ error: 'Could not cancel the sale.' }, { status: 500 });
    }
}

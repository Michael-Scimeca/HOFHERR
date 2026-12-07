import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { auth } from '@/auth';
import { getActiveStaffActor, logAdminAudit } from '@/lib/adminAudit';

/**
 * POST /api/admin/order-items
 * Admin-only endpoint to add counter add-ons, adjust quantities, or remove items
 * on an open order before settling the balance.
 */

interface IncomingItem {
    name?: unknown;
    price?: unknown;
    qty?: unknown;
    quantity?: unknown;
    note?: unknown;
}

export async function POST(req: Request) {
    const session = await auth();
    if (!session?.user?.isAdmin) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    let body: { orderId?: unknown; items?: unknown; summaryNote?: unknown };
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    }

    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
    const rawItems = Array.isArray(body.items) ? (body.items as IncomingItem[]) : null;
    const summaryNote = typeof body.summaryNote === 'string' ? body.summaryNote.trim().slice(0, 200) : '';

    if (!orderId || !rawItems || rawItems.length === 0) {
        return NextResponse.json({ error: 'orderId and at least one item are required' }, { status: 400 });
    }

    const cleanedItems = rawItems
        .map((it, idx) => {
            const name = typeof it.name === 'string' ? it.name.trim().slice(0, 120) : '';
            if (!name) return null;
            const qtyRaw = Number(it.qty ?? it.quantity ?? 1);
            const qty = Number.isFinite(qtyRaw) ? Math.max(1, Math.min(99, Math.round(qtyRaw))) : 1;
            const price =
                typeof it.price === 'string'
                    ? it.price.trim().slice(0, 32)
                    : typeof it.price === 'number' && Number.isFinite(it.price)
                      ? `$${it.price.toFixed(2)}`
                      : '$0.00';
            const note = typeof it.note === 'string' ? it.note.trim().slice(0, 200) : '';
            return {
                _key: `item-${Date.now()}-${idx}`,
                name,
                qty,
                price,
                ...(note ? { note } : {}),
            };
        })
        .filter((it): it is NonNullable<typeof it> => it !== null);

    if (cleanedItems.length === 0) {
        return NextResponse.json({ error: 'At least one valid item is required' }, { status: 400 });
    }

    try {
        const existing = await adminClient.fetch<{ _id: string; orderNumber?: string } | null>(
            `*[_type == "order" && _id == $orderId][0]{ _id, orderNumber }`,
            { orderId }
        );
        if (!existing) {
            return NextResponse.json({ error: 'Order not found' }, { status: 404 });
        }

        await adminClient.patch(orderId).set({ items: cleanedItems }).commit();

        const actor = await getActiveStaffActor(session.user.name || session.user.email);
        await logAdminAudit({
            actor,
            action: 'order_items_updated',
            target: `Order #${existing.orderNumber || orderId.slice(-6).toUpperCase()}`,
            details: summaryNote || `Updated ticket (${cleanedItems.length} ${cleanedItems.length === 1 ? 'line' : 'lines'})`,
        });

        return NextResponse.json({
            success: true,
            items: cleanedItems,
        });
    } catch (err) {
        console.error('[order-items] Error:', err);
        return NextResponse.json({ error: 'Failed to update order items' }, { status: 500 });
    }
}

import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { adminClient } from '@/sanity/adminClient';

interface StandingOrderItem {
    name: string;
    price: string;
    qty: number;
    note?: string;
}

const VALID_CADENCES = new Set(['weekly', 'biweekly', 'monthly']);
const VALID_DAYS = new Set(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);

/**
 * GET /api/standing-orders — list signed-in customer's saved standing orders ("My Usual").
 */
export async function GET() {
    const session = await auth();
    const email = session?.user?.email?.trim().toLowerCase();
    if (!email) {
        return NextResponse.json({ error: 'Sign in to view standing orders.' }, { status: 401 });
    }
    try {
        const standingOrders = await adminClient.fetch(
            `*[_type == "standingOrder" && lower(customerEmail) == $email] | order(createdAt desc) {
                _id, label, cadence, pickupDay, storeId, active, items, createdAt
            }`,
            { email }
        );
        return NextResponse.json({ standingOrders: standingOrders || [] });
    } catch (err) {
        console.error('[StandingOrders GET] Error:', err);
        return NextResponse.json({ error: 'Failed to load standing orders' }, { status: 500 });
    }
}

/**
 * POST /api/standing-orders — save a recurring standing order from order history.
 */
export async function POST(req: Request) {
    const session = await auth();
    const email = session?.user?.email?.trim().toLowerCase();
    if (!email) {
        return NextResponse.json({ error: 'Sign in to save a standing order.' }, { status: 401 });
    }

    try {
        const body = await req.json();
        const label = typeof body?.label === 'string' && body.label.trim() ? body.label.trim().slice(0, 80) : 'My Usual';
        const cadence = VALID_CADENCES.has(body?.cadence) ? body.cadence : 'weekly';
        const pickupDay = VALID_DAYS.has(body?.pickupDay) ? body.pickupDay : 'Friday';
        const storeId = body?.storeId === 'depot' ? 'depot' : 'butcher';
        const rawItems = Array.isArray(body?.items) ? (body.items as StandingOrderItem[]) : [];

        const items = rawItems
            .filter(it => typeof it?.name === 'string' && it.name.trim())
            .slice(0, 30)
            .map((it, idx) => ({
                _key: `so-${idx}-${Date.now()}`,
                name: it.name.trim().slice(0, 120),
                price: String(it.price || '$0.00').slice(0, 32),
                qty: Math.max(1, Math.min(20, Math.round(Number(it.qty) || 1))),
                ...(it.note ? { note: String(it.note).trim().slice(0, 160) } : {}),
            }));

        if (items.length === 0) {
            return NextResponse.json({ error: 'At least one item is required for a standing order.' }, { status: 400 });
        }

        const created = await adminClient.create({
            _type: 'standingOrder',
            customerEmail: email,
            customerName: session?.user?.name || '',
            label,
            cadence,
            pickupDay,
            storeId,
            active: true,
            items,
            createdAt: new Date().toISOString(),
        });

        return NextResponse.json({ success: true, standingOrder: created });
    } catch (err) {
        console.error('[StandingOrders POST] Error:', err);
        return NextResponse.json({ error: 'Failed to save standing order' }, { status: 500 });
    }
}

/**
 * PATCH /api/standing-orders — pause/resume or change cadence/pickup day.
 */
export async function PATCH(req: Request) {
    const session = await auth();
    const email = session?.user?.email?.trim().toLowerCase();
    if (!email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    try {
        const body = await req.json();
        const id = typeof body?.id === 'string' ? body.id.trim() : '';
        if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

        const doc = await adminClient.fetch<{ _id: string; customerEmail?: string } | null>(
            `*[_id == $id && _type == "standingOrder"][0]{ _id, customerEmail }`,
            { id }
        );
        if (!doc || doc.customerEmail?.toLowerCase() !== email) {
            return NextResponse.json({ error: 'Standing order not found' }, { status: 404 });
        }

        const patch: Record<string, unknown> = {};
        if (typeof body.active === 'boolean') patch.active = body.active;
        if (VALID_CADENCES.has(body.cadence)) patch.cadence = body.cadence;
        if (VALID_DAYS.has(body.pickupDay)) patch.pickupDay = body.pickupDay;
        if (typeof body.label === 'string' && body.label.trim()) patch.label = body.label.trim().slice(0, 80);

        await adminClient.patch(id).set(patch).commit();
        return NextResponse.json({ success: true });
    } catch (err) {
        console.error('[StandingOrders PATCH] Error:', err);
        return NextResponse.json({ error: 'Failed to update standing order' }, { status: 500 });
    }
}

/**
 * DELETE /api/standing-orders?id=... — delete a standing order.
 */
export async function DELETE(req: Request) {
    const session = await auth();
    const email = session?.user?.email?.trim().toLowerCase();
    if (!email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const { searchParams } = new URL(req.url);
    const id = (searchParams.get('id') || '').trim();
    if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

    try {
        const doc = await adminClient.fetch<{ _id: string; customerEmail?: string } | null>(
            `*[_id == $id && _type == "standingOrder"][0]{ _id, customerEmail }`,
            { id }
        );
        if (!doc || doc.customerEmail?.toLowerCase() !== email) {
            return NextResponse.json({ error: 'Standing order not found' }, { status: 404 });
        }
        await adminClient.delete(id);
        return NextResponse.json({ success: true });
    } catch (err) {
        console.error('[StandingOrders DELETE] Error:', err);
        return NextResponse.json({ error: 'Failed to delete standing order' }, { status: 500 });
    }
}


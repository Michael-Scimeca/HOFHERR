import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { auth } from '@/auth';
import { getActiveStaffActor, logAdminAudit } from '@/lib/adminAudit';
import { computeOrderTax } from '@/lib/tax';
import {
    estimateStandardLb,
    getDepositSummary,
    isWeightedPrice,
    round2,
    WEIGHT_TOLERANCE,
} from '@/app/online-orders/storefrontData';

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
    taxCategory?: unknown;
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
            const taxCategory: 'grocery' | 'general' | undefined =
                it.taxCategory === 'grocery' || it.taxCategory === 'general' ? it.taxCategory : undefined;
            return {
                _key: `item-${Date.now()}-${idx}`,
                name,
                qty,
                price,
                ...(note ? { note } : {}),
                ...(taxCategory ? { taxCategory } : {}),
            };
        })
        .filter((it): it is NonNullable<typeof it> => it !== null);

    if (cleanedItems.length === 0) {
        return NextResponse.json({ error: 'At least one valid item is required' }, { status: 400 });
    }

    try {
        const existing = await adminClient.fetch<{
            _id: string;
            orderNumber?: string;
            items?: { name?: string; qty?: number; quantity?: number; price?: string | number }[];
            consent?: { depositAmount?: number; maxTotalCapped?: number };
            metadata?: { store_id?: string };
        } | null>(
            `*[_type == "order" && _id == $orderId][0]{ _id, orderNumber, items, consent, metadata }`,
            { orderId }
        );
        if (!existing) {
            return NextResponse.json({ error: 'Order not found' }, { status: 404 });
        }

        const parseNum = (raw?: string | number) => {
            if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
            const m = String(raw ?? '').match(/(\d+(?:\.\d+)?)/);
            return m ? Number.parseFloat(m[1]) : 0;
        };
        const storeId = existing.metadata?.store_id === 'depot' ? 'depot' : 'butcher';

        // Freeze the originally paid deposit if not already recorded on consent
        let frozenDeposit = existing.consent?.depositAmount;
        if (typeof frozenDeposit !== 'number' || !Number.isFinite(frozenDeposit)) {
            const origSub = round2(
                (existing.items || []).reduce((sum, it) => {
                    const unit = parseNum(it.price);
                    const qty = it.qty ?? it.quantity ?? 1;
                    const mult = isWeightedPrice(String(it.price ?? '')) ? estimateStandardLb(it.name || '') : 1;
                    return sum + round2(unit * mult * qty);
                }, 0)
            );
            frozenDeposit = getDepositSummary(origSub).deposit;
        }

        // Recompute the max billable cap (with +5% tolerance on weighted cuts + Illinois tax) so counter add-ons are billable
        const newTaxLines = cleanedItems.map(it => {
            const unit = parseNum(it.price);
            if (isWeightedPrice(it.price) && unit > 0) {
                const maxLb = round2(it.qty * estimateStandardLb(it.name) * (1 + WEIGHT_TOLERANCE));
                return { name: it.name, amount: round2(maxLb * unit), taxCategory: it.taxCategory };
            }
            return { name: it.name, amount: round2(unit * it.qty), taxCategory: it.taxCategory };
        });
        const newMaxSubtotal = round2(newTaxLines.reduce((s, l) => s + l.amount, 0));
        const newMaxTax = computeOrderTax(newTaxLines, storeId).tax;
        const newMaxTotalCapped = round2(newMaxSubtotal + newMaxTax);

        await adminClient
            .patch(orderId)
            .set({
                items: cleanedItems,
                consent: {
                    ...(existing.consent || {}),
                    depositAmount: frozenDeposit,
                    maxTotalCapped: Math.max(existing.consent?.maxTotalCapped ?? 0, newMaxTotalCapped),
                },
            })
            .commit();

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

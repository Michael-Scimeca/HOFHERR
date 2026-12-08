import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { auth } from '@/auth';
import { adminClient } from '@/sanity/adminClient';
import { normalizePhone, formatPhoneDisplay } from '@/lib/phone';
import { decrementStock } from '@/lib/decrementStock';
import { getActiveStaffActor, logAdminAudit } from '@/lib/adminAudit';
import { priceWalkInLines, formatCents } from '@/lib/walkIn';
import { isGodModeActive } from '@/lib/godMode';

async function requireAdmin(req: Request) {
    const [session, cookieStore] = await Promise.all([auth(), cookies()]);
    const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
    if (isGodModeActive(host, cookieStore.get('hofherr_god_mode')?.value)) return true;
    return Boolean(session?.user?.isAdmin);
}

/**
 * GET /api/admin/instore-order?phone=8475550142
 * Instant counter lookup of an existing customer profile by phone number.
 */
export async function GET(req: Request) {
    try {
        if (!(await requireAdmin(req))) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { searchParams } = new URL(req.url);
        const normalized = normalizePhone(searchParams.get('phone') ?? '');
        if (normalized.length < 10) {
            return NextResponse.json({ customer: null });
        }

        // Match either stored phoneNormalized or raw phone digits
        const customers = await adminClient.fetch<
            { _id: string; name?: string; email?: string; phone?: string; phoneNormalized?: string }[]
        >(`*[_type == "customer" && (phoneNormalized == $normalized || defined(phone))]{ _id, name, email, phone, phoneNormalized }`, {
            normalized,
        });

        const match = (customers ?? []).find(
            (c) => c.phoneNormalized === normalized || normalizePhone(c.phone) === normalized
        );

        // Counter-only history for people without a profile yet (last 5 orders; no card data is stored on orders).
        const history = await adminClient.fetch<{ orderNumber: string; createdAt: string; total: number; store?: string }[]>(
            `*[_type == "order" && channel == "walk_in" && customerPhoneNormalized == $p && status != "cancelled"] | order(createdAt desc)[0...5]{ orderNumber, createdAt, total, "store": metadata.store_id }`,
            { p: normalized }
        );
        if ((history?.length ?? 0) > 0 || match) {
            // Every staff lookup that finds a person is logged, so we can see who looked up whom.
            getActiveStaffActor()
                .then(actor => logAdminAudit({ actor, action: 'customer_lookup', target: `phone …${normalized.slice(-4)}`, details: match ? 'profile found' : 'counter history found' }))
                .catch(() => {});
        }

        if (!match) {
            return NextResponse.json({
                customer: null,
                phoneNormalized: normalized,
                guestHistory: (history ?? []).map(h => ({ orderNumber: h.orderNumber, createdAt: h.createdAt, totalCents: h.total, store: h.store ?? '' })),
            });
        }

        const orderCount = await adminClient.fetch<number>(
            `count(*[_type == "order" && customer._ref == $id])`,
            { id: match._id }
        );

        return NextResponse.json({
            customer: {
                _id: match._id,
                name: match.name || 'Hofherr Customer',
                email: match.email || '',
                phone: match.phone || formatPhoneDisplay(normalized),
                orderCount: typeof orderCount === 'number' ? orderCount : 0,
            },
            phoneNormalized: normalized,
        });
    } catch (err) {
        console.error('[InStore POS GET] Error:', err);
        return NextResponse.json({ customer: null }, { status: 500 });
    }
}

/**
 * POST /api/admin/instore-order
 * Rings up a walk-in counter sale. The SERVER prices every line and works out tax with the same engine the online
 * checkout uses, so the total the card reader collects is never a number typed in a browser.
 *
 *   tender "cash"  → sale is completed immediately, change is recorded.
 *   tender "card"  → sale is saved as "awaiting_payment"; the counter then calls /api/admin/terminal/charge and polls
 *                    /api/admin/terminal/status until Stripe confirms the card was approved.
 *
 * A phone number is optional. When it matches a customer the sale is linked to their profile.
 */
export async function POST(req: Request) {
    try {
        if (!(await requireAdmin(req))) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await req.json();
        const normalizedPhone = normalizePhone(body?.phone);
        const hasPhone = normalizedPhone.length >= 10;
        const customerName = typeof body?.customerName === 'string' ? body.customerName.trim().slice(0, 120) : '';
        const storeId = body?.storeId === 'depot' ? 'depot' : 'butcher';
        const tender = body?.tender === 'cash' ? 'cash' : 'card';
        const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 300) : '';
        const rawItems = Array.isArray(body?.items) ? body.items : [];

        // Paper-ticket backfill: a sale already rung up on a numbered paper ticket while the system was down.
        // It is saved as completed at the ticket's original time, never charges a card, and is tagged for the audit trail.
        const isBackfill = body?.backfill === true;
        const paperTicket = typeof body?.paperTicketNumber === 'string' ? body.paperTicketNumber.trim().slice(0, 40) : '';
        let occurredAtIso = '';
        let existingPiId = '';
        if (isBackfill) {
            if (!paperTicket) return NextResponse.json({ error: 'Enter the paper ticket number.' }, { status: 400 });
            const when = Date.parse(String(body?.occurredAt ?? ''));
            const now = Date.now();
            if (!Number.isFinite(when) || when > now + 5 * 60 * 1000 || now - when > 14 * 24 * 3600 * 1000) {
                return NextResponse.json({ error: 'Enter the ticket date and time (within the last 14 days).' }, { status: 400 });
            }
            occurredAtIso = new Date(when).toISOString();
            existingPiId = typeof body?.stripePaymentId === 'string' ? body.stripePaymentId.trim().slice(0, 80) : '';
            if (existingPiId && !/^pi_[A-Za-z0-9]+$/.test(existingPiId)) {
                return NextResponse.json({ error: 'The Stripe payment ID should start with pi_.' }, { status: 400 });
            }
            const dup = await adminClient.fetch<number>(
                `count(*[_type == "order" && (paperTicketNumber == $t || ($pi != "" && walkIn.paymentIntentId == $pi))])`,
                { t: paperTicket, pi: existingPiId }
            );
            if (dup > 0) {
                return NextResponse.json({ error: 'That paper ticket (or card payment) is already in the system.' }, { status: 409 });
            }
        }

        if (normalizedPhone.length > 0 && !hasPhone) {
            return NextResponse.json({ error: 'Phone number must be 10 digits, or leave it blank.' }, { status: 400 });
        }

        const priced = priceWalkInLines(
            rawItems.map((it: Record<string, unknown>) => ({
                name: String(it?.name ?? ''),
                unitPrice: String(it?.unitPrice ?? it?.price ?? '$0.00'),
                qty: Number(it?.qty) || 1,
                barcode: typeof it?.barcode === 'string' ? it.barcode : undefined,
            })),
            storeId === 'depot' ? 'winnetka' : 'northfield'
        );
        if (!priced.ok) return NextResponse.json({ error: priced.error }, { status: 400 });
        const { totals } = priced;

        let cashTenderedCents = 0;
        let changeCents = 0;
        if (tender === 'cash' && isBackfill) {
            cashTenderedCents = totals.totalCents;
        } else if (tender === 'cash') {
            cashTenderedCents = Math.round((Number(body?.cashTendered) || 0) * 100);
            if (cashTenderedCents < totals.totalCents) {
                return NextResponse.json({ error: 'Cash received is less than the total.' }, { status: 400 });
            }
            changeCents = cashTenderedCents - totals.totalCents;
        }

        const items = totals.lines.map(l => ({
            _key: Math.random().toString(36).slice(2, 10),
            name: l.name,
            qty: l.qty,
            price: l.unitPrice,
            note: l.fromLabel ? `Scale label${l.plu ? ` PLU ${l.plu}` : ''}${l.lbs ? ` · ${l.lbs.toFixed(2)} lb net` : ''}` : '',
            lbs: l.lbs,
            plu: l.plu,
            lineCents: l.amountCents,
            taxCategory: l.taxCategory,
        }));

        let matchedCustomer:
            | { _id: string; name?: string; email?: string; phone?: string; phoneNormalized?: string }
            | undefined;
        if (hasPhone) {
            const customers = await adminClient.fetch<
                { _id: string; name?: string; email?: string; phone?: string; phoneNormalized?: string }[]
            >(`*[_type == "customer" && (phoneNormalized == $normalized || defined(phone))]{ _id, name, email, phone, phoneNormalized }`, {
                normalized: normalizedPhone,
            });
            matchedCustomer = (customers ?? []).find(
                (c) => c.phoneNormalized === normalizedPhone || normalizePhone(c.phone) === normalizedPhone
            );
        }

        const orderNumber = isBackfill
            ? `PAP-${paperTicket.replace(/[^A-Za-z0-9-]/g, '').slice(0, 24) || Math.floor(100000 + Math.random() * 900000)}`
            : `POS-${Math.floor(100000 + Math.random() * 900000)}`;
        const resolvedName =
            matchedCustomer?.name || customerName || (hasPhone ? `Walk-In (${formatPhoneDisplay(normalizedPhone)})` : 'Walk-In Customer');
        const nowIso = isBackfill ? occurredAtIso : new Date().toISOString();
        const actor = await getActiveStaffActor();
        const paidNow = tender === 'cash' || isBackfill;

        const orderDoc: Record<string, unknown> = {
            _type: 'order',
            orderNumber,
            total: totals.totalCents,
            subtotalCents: totals.subtotalCents,
            taxCents: totals.taxCents,
            taxBreakdown: JSON.stringify({
                groceryBase: totals.tax.groceryBase,
                groceryTax: totals.tax.groceryTax,
                localGroceryTax: totals.tax.localGroceryTax,
                countyTransitGroceryTax: totals.tax.countyTransitGroceryTax,
                generalBase: totals.tax.generalBase,
                generalTax: totals.tax.generalTax,
            }),
            status: paidNow ? 'completed' : 'awaiting_payment',
            source: 'instore_pos',
            channel: 'walk_in',
            items,
            createdAt: nowIso,
            ...(paidNow ? { pickedUpAt: nowIso } : {}),
            ...(isBackfill ? { paperTicketNumber: paperTicket, enteredLateAt: new Date().toISOString() } : {}),
            walkIn: {
                tender,
                cashierName: actor.name,
                ...(paidNow && tender === 'cash' ? { cashTenderedCents, changeCents, paidAt: nowIso } : {}),
                ...(isBackfill && tender === 'card' ? { paidAt: nowIso, ...(existingPiId ? { paymentIntentId: existingPiId } : {}) } : {}),
            },
            metadata: {
                customer_name: resolvedName,
                customer_email: matchedCustomer?.email || '',
                customer_phone: hasPhone ? formatPhoneDisplay(normalizedPhone) : '',
                customer_phone_normalized: hasPhone ? normalizedPhone : '',
                pickup_time: 'In-Store Counter',
                store_id: storeId,
                payment_tender: tender,
                order_note: note,
            },
        };
        if (hasPhone) orderDoc.customerPhoneNormalized = normalizedPhone;

        if (matchedCustomer?._id) {
            orderDoc.customer = { _type: 'reference', _ref: matchedCustomer._id };
            if (matchedCustomer.phoneNormalized !== normalizedPhone) {
                adminClient.patch(matchedCustomer._id).set({ phoneNormalized: normalizedPhone }).commit().catch(() => {});
            }
        }

        const created = await adminClient.create(orderDoc as { _type: string });

        if (paidNow) {
            await decrementStock(totals.lines.map(l => ({ name: l.name, qty: l.qty })), { storeId, orderNumber }).catch((err) =>
                console.error('[InStore POS] Stock decrement error:', err)
            );
            await logAdminAudit({
                actor,
                action: isBackfill ? 'walk_in_paper_backfill' : 'walk_in_cash_sale',
                target: orderNumber,
                details: isBackfill
                    ? `Paper ticket ${paperTicket} entered late: ${tender} ${formatCents(totals.totalCents)}, sale time ${occurredAtIso}${existingPiId ? `, Stripe ${existingPiId}` : ''}`
                    : `Cash sale ${formatCents(totals.totalCents)}, change ${formatCents(changeCents)}`,
            });
        }

        return NextResponse.json({
            ok: true,
            orderId: created._id,
            orderNumber,
            awaitingPayment: !paidNow,
            linkedToProfile: Boolean(matchedCustomer?._id),
            customerName: resolvedName,
            totals: {
                subtotalCents: totals.subtotalCents,
                taxCents: totals.taxCents,
                totalCents: totals.totalCents,
                changeCents,
            },
            totalFormatted: formatCents(totals.totalCents),
        });
    } catch (err) {
        console.error('[InStore POS POST] Error:', err);
        return NextResponse.json({ error: 'Failed to log in-store order.' }, { status: 500 });
    }
}

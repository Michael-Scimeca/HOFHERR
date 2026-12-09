import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { adminClient } from '@/sanity/adminClient';
import { getActiveStaffActor, logAdminAudit } from '@/lib/adminAudit';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/dispute-packet?orderId=<sanityId>
 * Exports a single-order chargeback / Stripe dispute evidence packet containing:
 *  - Customer MIT / card-on-file consent wording, timestamp & IP
 *  - Deposit / card-hold & balance settlement details
 *  - Every weighed package & tax breakdown
 *  - Full staff audit trail for this order
 *
 * Restricted to Owner and Manager roles; every export is logged.
 */
export async function GET(req: Request) {
    const session = await auth();
    if (!session?.user?.isAdmin) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const actor = await getActiveStaffActor(session.user.name || session.user.email);
    if (actor.role !== 'owner' && actor.role !== 'manager') {
        return NextResponse.json(
            { error: 'Owner or Manager role required to export a chargeback dispute packet.' },
            { status: 403 }
        );
    }

    const orderId = new URL(req.url).searchParams.get('orderId')?.trim() || '';
    if (!orderId) {
        return NextResponse.json({ error: 'orderId query parameter is required.' }, { status: 400 });
    }

    const order = await adminClient.fetch<Record<string, unknown> | null>(
        `*[_type == "order" && (_id == $id || orderNumber == $id)][0]{
            _id,
            orderNumber,
            channel,
            source,
            status,
            createdAt,
            pickedUpAt,
            total,
            subtotalCents,
            taxCents,
            taxBreakdown,
            stripeSessionId,
            stripePaymentIntentId,
            consent,
            weighedData,
            balancePayment,
            walkIn,
            refunds,
            items,
            metadata,
            "customer": customer->{ _id, name, email, phone }
        }`,
        { id: orderId }
    );

    if (!order) {
        return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }

    const orderNum = String(order.orderNumber || order._id);
    const auditTrail = await adminClient
        .fetch<
            Array<{
                actorName?: string;
                actorRole?: string;
                action?: string;
                target?: string;
                details?: string;
                createdAt?: string;
            }>
        >(
            `*[_type == "adminAuditLog" && (target match $num || target == $id || details match $num)] | order(createdAt asc) {
                actorName, actorRole, action, target, details, createdAt
            }`,
            { num: `*${orderNum}*`, id: String(order._id) }
        )
        .catch(() => []);

    const generatedAt = new Date().toISOString();
    const packet = {
        packetVersion: '1.0',
        generatedAt,
        generatedBy: `${actor.name} (${actor.role})`,
        merchant: {
            name: 'Hofherr Meat Co.',
            locations: [
                'The Butcher Shop — 300 Happ Rd, Northfield, IL 60093 · (847) 441-6328',
                'The Depot — 754 Elm St, Winnetka, IL 60093 · (847) 441-5262',
            ],
            policies: {
                termsUrl: 'https://hofherrmeatco.com/terms',
                cardOnFilePolicyUrl: 'https://hofherrmeatco.com/card-on-file-policy',
                privacyUrl: 'https://hofherrmeatco.com/privacy',
            },
        },
        order,
        staffAuditTrail: auditTrail,
    };

    await logAdminAudit({
        actor,
        action: 'dispute_packet_exported',
        target: `Order #${orderNum}`,
        details: `Exported Stripe chargeback evidence packet (${auditTrail.length} audit events)`,
    });

    const safeFile = orderNum.replace(/[^A-Za-z0-9_-]/g, '');
    return new NextResponse(JSON.stringify(packet, null, 2), {
        status: 200,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': `attachment; filename="hofherr-dispute-packet-${safeFile}.json"`,
            'Cache-Control': 'no-store',
        },
    });
}

import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { adminClient } from '@/sanity/adminClient';
import { getActiveStaffActor, logAdminAudit } from '@/lib/adminAudit';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/orders/dispute-evidence?orderId=<sanityOrderId>
 * Generates a structured JSON chargeback / dispute evidence packet containing:
 * - Order & customer details
 * - Recorded MIT Card-on-File consent (text, policy version, timestamp, IP, max cap)
 * - Scale-weighed net weights, tare, and final tax/total calculation
 * - Stripe session/payment IDs, capture status, refunds, and staff audit trail
 */
export async function GET(req: Request) {
    const session = await auth();
    if (!session?.user?.isAdmin) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const orderId = searchParams.get('orderId')?.trim();
    if (!orderId) {
        return NextResponse.json({ error: 'Missing orderId query parameter.' }, { status: 400 });
    }

    try {
        const order = await adminClient.fetch<Record<string, unknown> | null>(
            `*[_type == "order" && (_id == $orderId || orderNumber == $orderId)][0]`,
            { orderId }
        );
        if (!order) {
            return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
        }

        const orderNumber = String(order.orderNumber || order._id || orderId);
        const auditLogs = await adminClient.fetch<Record<string, unknown>[]>(
            `*[_type == "adminAuditLog" && (target == $orderNumber || target == $orderId || details match $orderNumber)] | order(createdAt asc)`,
            { orderNumber, orderId: String(order._id) }
        );

        const packet = {
            schemaVersion: '1.0',
            generatedAt: new Date().toISOString(),
            merchant: {
                name: 'Hofherr Meat Co.',
                locations: [
                    '300 Happ Rd, Northfield, IL 60093',
                    '754 Elm St, Winnetka, IL 60093',
                ],
                phone: '(847) 441-6328',
                policyUrls: {
                    terms: 'https://hofherrmeatco.com/terms',
                    cardOnFilePolicy: 'https://hofherrmeatco.com/card-on-file-policy',
                    privacy: 'https://hofherrmeatco.com/privacy',
                },
            },
            order: {
                _id: order._id,
                orderNumber,
                status: order.status,
                createdAt: order.createdAt,
                pickupTime: order.pickupTime,
                customer: order.customer,
                items: order.items,
                total: order.total,
                stripeSessionId: order.stripeSessionId,
                metadata: order.metadata,
            },
            consentRecord: order.consent || null,
            scaleWeighingRecord: order.weighedData || null,
            balancePayment: order.balancePayment || null,
            refunds: order.refunds || [],
            staffAuditTrail: auditLogs || [],
        };

        const actor = await getActiveStaffActor(session.user.name || session.user.email);
        await logAdminAudit({
            actor,
            action: 'dispute_evidence_exported',
            target: orderNumber,
            details: `Exported chargeback/dispute evidence packet for order ${orderNumber}`,
        });

        return new NextResponse(JSON.stringify(packet, null, 2), {
            status: 200,
            headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Content-Disposition': `attachment; filename="hofherr-dispute-evidence-${orderNumber}.json"`,
                'Cache-Control': 'no-store',
            },
        });
    } catch (err) {
        console.error('[Dispute Evidence] Export failed:', err);
        return NextResponse.json({ error: 'Failed to export dispute evidence packet.' }, { status: 500 });
    }
}


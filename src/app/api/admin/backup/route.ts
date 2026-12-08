import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { adminClient } from '@/sanity/adminClient';
import { getActiveStaffActor, logAdminAudit } from '@/lib/adminAudit';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/backup
 * Downloads a timestamped JSON snapshot of core Sanity business data for
 * off-site backups and restore verification. Admin-authenticated only.
 */
export async function GET() {
    const session = await auth();
    if (!session?.user?.isAdmin) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Full exports contain customer details, so only the owner role may download one.
    const exporter = await getActiveStaffActor(session.user.name || session.user.email);
    if (exporter.role !== 'owner') {
        return NextResponse.json({ error: 'Only the owner can download a full data export.' }, { status: 403 });
    }

    try {
        const [
            orders,
            customers,
            products,
            giftCards,
            standingOrders,
            customCutRequests,
            wholesaleAccounts,
            wholesaleInvoices,
            staffMembers,
            stockLedger,
            auditLog,
        ] = await Promise.all([
            adminClient.fetch(`*[_type == "order"] | order(createdAt desc)`),
            adminClient.fetch(`*[_type == "customer"]{ _id, _createdAt, name, email, phone, isAdmin, avatar, emailVerified, smsMarketingOptIn }`),
            adminClient.fetch(`*[_type == "product"]`),
            adminClient.fetch(`*[_type == "giftCard"]`),
            adminClient.fetch(`*[_type == "standingOrder"]`),
            adminClient.fetch(`*[_type == "customCutRequest"]`),
            adminClient.fetch(`*[_type == "wholesaleAccount"]`),
            adminClient.fetch(`*[_type == "wholesaleInvoice"]`),
            // PIN hashes are never exported.
            adminClient.fetch(`*[_type == "staffMember"]{ _id, name, username, role, store, active, photoUrl, createdAt }`),
            adminClient.fetch(`*[_type == "stockLedger"]`),
            adminClient.fetch(`*[_type == "adminAuditLog"]`),
        ]);

        const exportedAt = new Date().toISOString();
        const snapshot = {
            version: '1.0',
            exportedAt,
            counts: {
                orders: orders.length,
                customers: customers.length,
                products: products.length,
                giftCards: giftCards.length,
                standingOrders: standingOrders.length,
                customCutRequests: customCutRequests.length,
                wholesaleAccounts: wholesaleAccounts.length,
                wholesaleInvoices: wholesaleInvoices.length,
                staffMembers: staffMembers.length,
                stockLedger: stockLedger.length,
                auditLog: auditLog.length,
            },
            data: {
                orders,
                customers,
                products,
                giftCards,
                standingOrders,
                customCutRequests,
                wholesaleAccounts,
                wholesaleInvoices,
                staffMembers,
                stockLedger,
                auditLog,
            },
        };

        const actor = await getActiveStaffActor(session.user.name || session.user.email);
        await logAdminAudit({
            actor,
            action: 'backup_exported',
            target: `hofherr-backup-${exportedAt.slice(0, 10)}.json`,
            details: `Exported ${orders.length} orders, ${customers.length} customers, ${products.length} products, ${giftCards.length} gift cards`,
        });

        return new NextResponse(JSON.stringify(snapshot, null, 2), {
            status: 200,
            headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Content-Disposition': `attachment; filename="hofherr-backup-${exportedAt.slice(0, 10)}.json"`,
                'Cache-Control': 'no-store',
            },
        });
    } catch (err) {
        console.error('[Backup Export] Error:', err);
        return NextResponse.json({ error: 'Failed to export backup snapshot.' }, { status: 500 });
    }
}


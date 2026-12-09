import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { adminClient } from '@/sanity/adminClient';
import { getActiveStaffActor, logAdminAudit } from '@/lib/adminAudit';

/**
 * Retention job: 24 months after a counter sale, if the buyer never made an account, remove their name and phone
 * from the order. The sale itself (items, weights, tax, tender) stays for tax records.
 *
 * POST /api/cron/anonymize-guests            (Bearer CRON_SECRET, or a signed-in Owner/Manager)
 * POST /api/cron/anonymize-guests?dryRun=1   (counts only, changes nothing)
 */
const RETENTION_MONTHS = 24;

export async function POST(req: Request) {
    const secret = process.env.CRON_SECRET;
    const bearer = req.headers.get('authorization') === `Bearer ${secret}` && !!secret;
    let actor: { name: string; role: 'owner' | 'manager' | 'butcher' | 'cashier' } = {
        name: 'Retention job',
        role: 'owner',
    };
    if (!bearer) {
        const session = await auth().catch(() => null);
        if (!session?.user?.isAdmin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        actor = await getActiveStaffActor(session.user.name || session.user.email);
        if (actor.role !== 'owner' && actor.role !== 'manager') {
            return NextResponse.json({ error: 'Owner or Manager role required.' }, { status: 403 });
        }
    }
    const dryRun = new URL(req.url).searchParams.get('dryRun') === '1';
    const cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - RETENTION_MONTHS);
    const cutoffIso = cutoff.toISOString();

    const rows = await adminClient.fetch<{ _id: string }[]>(
        `*[_type == "order" && channel == "walk_in" && !defined(customer) && !defined(anonymizedAt) && createdAt < $cutoff && (defined(customerPhoneNormalized) || (defined(metadata.customer_phone) && metadata.customer_phone != "") || (defined(metadata.customer_name) && !(metadata.customer_name match "Walk-In*")))][0...200]{ _id }`,
        { cutoff: cutoffIso }
    );

    if (!dryRun && rows.length > 0) {
        let tx = adminClient.transaction();
        for (const r of rows) {
            tx = tx.patch(r._id, p =>
                p
                    .set({
                        anonymizedAt: new Date().toISOString(),
                        'metadata.customer_name': 'Walk-In Customer',
                        'metadata.customer_phone': '',
                        'metadata.customer_phone_normalized': '',
                    })
                    .unset(['customerPhoneNormalized'])
            );
        }
        await tx.commit();
        await logAdminAudit({
            actor,
            action: 'guest_orders_anonymized',
            target: `${rows.length} orders`,
            details: `Removed name and phone from counter orders older than ${RETENTION_MONTHS} months`,
        });
    }
    return NextResponse.json({
        dryRun,
        matched: rows.length,
        more: rows.length === 200,
        cutoffDate: cutoffIso.slice(0, 10),
        retentionMonths: RETENTION_MONTHS,
        cronSecretConfigured: Boolean(secret),
    });
}

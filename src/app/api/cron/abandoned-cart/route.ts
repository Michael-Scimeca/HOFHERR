import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { adminClient } from '@/sanity/adminClient';
import { sendEmail } from '@/lib/email';
import { buildAbandonedCartEmail } from '@/lib/email-templates';
import { getBaseUrl } from '@/lib/getBaseUrl';

interface AbandonedCartCustomer {
    _id: string;
    name?: string;
    email?: string;
    savedCart?: { name: string; price?: string; qty: number }[];
    savedCartUpdatedAt?: string;
    abandonedCartEmailedAt?: string;
}

/**
 * POST /api/cron/abandoned-cart
 * Finds logged-in customers with items left in their cloud cart for 2–24 hours
 * who have not placed an order since and haven't been emailed in the last 48 hours,
 * and sends a gentle abandoned-cart recovery email via Resend.
 *
 * Protected by Authorization: Bearer <CRON_SECRET> or an active Admin session.
 */
export async function POST(req: Request) {
    try {
        const cronSecret = process.env.CRON_SECRET || '';
        const authHeader = req.headers.get('authorization') || '';
        const hasValidCronSecret = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);

        if (!hasValidCronSecret) {
            const session = await auth();
            if (process.env.NODE_ENV !== 'development' && !session?.user?.isAdmin) {
                return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
            }
        }

        const nowMs = Date.now();
        const twoHoursAgo = new Date(nowMs - 2 * 60 * 60 * 1000).toISOString();
        const twentyFourHoursAgo = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
        const fortyEightHoursAgoMs = nowMs - 48 * 60 * 60 * 1000;

        const candidates = await adminClient.fetch<AbandonedCartCustomer[]>(
            `*[_type == "customer" && defined(email) && count(savedCart) > 0 && savedCartUpdatedAt <= $twoHoursAgo && savedCartUpdatedAt >= $twentyFourHoursAgo][0...25]{
                _id, name, email, savedCart, savedCartUpdatedAt, abandonedCartEmailedAt
            }`,
            { twoHoursAgo, twentyFourHoursAgo }
        );

        const baseUrl = getBaseUrl(req);
        let sentCount = 0;
        const skipped: string[] = [];

        for (const cust of candidates ?? []) {
            if (!cust.email || !Array.isArray(cust.savedCart) || cust.savedCart.length === 0) continue;

            if (cust.abandonedCartEmailedAt) {
                const lastEmailedMs = new Date(cust.abandonedCartEmailedAt).getTime();
                if (!Number.isNaN(lastEmailedMs) && lastEmailedMs > fortyEightHoursAgoMs) {
                    skipped.push(cust.email);
                    continue;
                }
            }

            // Skip if customer already placed an order after the cart was last updated
            const recentOrder = await adminClient
                .fetch<{ _id: string } | null>(
                    `*[_type == "order" && (customer._ref == $custId || lower(metadata.customer_email) == $email) && createdAt >= $since][0]{ _id }`,
                    {
                        custId: cust._id,
                        email: cust.email.toLowerCase(),
                        since: cust.savedCartUpdatedAt || twentyFourHoursAgo,
                    }
                )
                .catch(() => null);

            if (recentOrder) {
                skipped.push(cust.email);
                continue;
            }

            const emailPayload = buildAbandonedCartEmail({
                customerName: cust.name || 'Neighbor',
                items: cust.savedCart.map((i) => ({
                    name: i.name,
                    qty: i.qty || 1,
                    price: i.price,
                })),
                baseUrl,
            });

            await sendEmail({
                to: cust.email,
                subject: emailPayload.subject,
                html: emailPayload.html,
                text: emailPayload.text,
            });

            await adminClient
                .patch(cust._id)
                .set({ abandonedCartEmailedAt: new Date().toISOString() })
                .commit();

            sentCount += 1;
        }

        return NextResponse.json({
            ok: true,
            checked: (candidates ?? []).length,
            sent: sentCount,
            skipped: skipped.length,
        });
    } catch (err) {
        console.error('[AbandonedCart Cron] Error:', err);
        return NextResponse.json({ error: 'Failed to process abandoned carts.' }, { status: 500 });
    }
}

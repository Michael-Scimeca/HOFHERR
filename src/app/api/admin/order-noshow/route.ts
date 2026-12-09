import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { auth } from '@/auth';
import { getActiveStaffActor, logAdminAudit } from '@/lib/adminAudit';
import { sendEmail } from '@/lib/email';
import { sendOrderSms } from '@/lib/sms';

interface NoShowRequestBody {
    action: 'remind' | 'mark_no_show';
    orderId: string;
    orderNumber?: string;
    customerName?: string;
    customerEmail?: string;
    customerPhone?: string;
    storeName?: string;
    disposition?: 'restocked' | 'spoilage';
    feeAction?: 'credit_retained' | 'waived';
    note?: string;
    items?: { name: string; qty?: number; quantity?: number }[];
}

export async function POST(req: Request) {
    try {
        const session = await auth();
        if (!session?.user?.isAdmin) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        const body = (await req.json()) as NoShowRequestBody;
        const { action, orderId } = body;

        if (!orderId || (action !== 'remind' && action !== 'mark_no_show')) {
            return NextResponse.json({ error: 'Valid action and orderId required' }, { status: 400 });
        }

        const isDemo = orderId.startsWith('demo-');
        const orderLabel = body.orderNumber ? `#${body.orderNumber}` : `#${orderId.slice(-6).toUpperCase()}`;
        const customerName = body.customerName || 'there';
        const storeName = body.storeName || 'Hofherr Meat Co.';
        const nowIso = new Date().toISOString();

        if (action === 'remind') {
            let smsSent = false;
            let emailSent = false;

            const smsText = `Hofherr Meat Co.: Hi ${customerName}, your order ${orderLabel} is wrapped and waiting in the cold case at ${storeName}. Please swing by before closing or call (847) 441-MEAT to arrange a next-day hold.`;

            const emailSubject = `Pickup Reminder: Order ${orderLabel} is waiting at ${storeName}`;
            const emailText = `Hi ${customerName},\n\nYour Hofherr Meat Co. order ${orderLabel} is wrapped and waiting in the cold case at ${storeName}.\n\nPlease pick it up before closing today, or call us at (847) 441-MEAT if you need us to hold it for tomorrow.\n\n— Hofherr Meat Co. · 300 Happ Road, Northfield, IL 60093 · (847) 441-MEAT`;
            const emailHtml = `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#111;color:#f5f0e8;border-radius:10px;border:1px solid #2b2620;">
                <p style="font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#d4bc8b;margin:0 0 8px;">Hofherr Meat Co. · Pickup Reminder</p>
                <h2 style="margin:0 0 12px;font-size:20px;color:#fff;">Order ${orderLabel} is Waiting at ${storeName}</h2>
                <p style="margin:0 0 14px;line-height:1.55;color:#d6d0c7;">Hi ${customerName}, your cuts are wrapped in kraft butcher paper and waiting in the cold case.</p>
                <p style="margin:0 0 14px;line-height:1.55;color:#d6d0c7;">Please pick up before closing today, or call us at <strong>(847) 441-MEAT</strong> to arrange a next-day hold so your order isn&rsquo;t marked unclaimed.</p>
                <p style="margin:16px 0 0;font-size:12px;color:#8e867c;">Per our Terms, unclaimed custom-cut orders may be restocked at closing with the Butcher Counter Credit retained.</p>
                <p style="margin:14px 0 0;padding-top:12px;border-top:1px solid #2b2620;font-size:11px;color:#8e867c;">Hofherr Meat Co. · 300 Happ Road, Northfield, IL 60093 · 754 Elm St, Winnetka, IL 60093 · (847) 441-MEAT</p>
            </div>`;

            const tasks: Promise<void>[] = [];

            if (body.customerPhone) {
                tasks.push(
                    sendOrderSms(body.customerPhone, smsText)
                        .then(r => {
                            smsSent = r.success;
                        })
                        .catch(err => console.error('[No-Show Reminder] SMS failed:', err))
                );
            }

            if (body.customerEmail) {
                tasks.push(
                    sendEmail({
                        to: body.customerEmail,
                        subject: emailSubject,
                        text: emailText,
                        html: emailHtml,
                    })
                        .then(r => {
                            emailSent = r.success;
                        })
                        .catch(err => console.error('[No-Show Reminder] Email failed:', err))
                );
            }

            if (!isDemo) {
                tasks.push(
                    adminClient
                        .patch(orderId)
                        .set({ 'noShow.reminderSentAt': nowIso })
                        .commit()
                        .then(() => undefined)
                        .catch(err => console.error('[No-Show Reminder] Sanity patch failed:', err))
                );
            }

            await Promise.all(tasks);

            return NextResponse.json({
                success: true,
                reminderSentAt: nowIso,
                notifications: { smsSent, emailSent },
            });
        }

        // action === 'mark_no_show'
        const actor = await getActiveStaffActor(session.user.name || session.user.email);
        if (actor.role !== 'owner' && actor.role !== 'manager') {
            return NextResponse.json(
                { error: `Manager or Owner PIN required to mark No-Show (current operator: ${actor.name}, ${actor.role}).` },
                { status: 403 }
            );
        }

        const disposition = body.disposition === 'restocked' ? 'restocked' : 'spoilage';
        const feeAction = body.feeAction === 'waived' ? 'waived' : 'credit_retained';
        const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';

        let restockedItemsCount = 0;

        if (!isDemo) {
            await adminClient
                .patch(orderId)
                .set({
                    status: 'no_show',
                    noShow: {
                        markedAt: nowIso,
                        markedBy: `${actor.name} (${actor.role})`,
                        disposition,
                        feeAction,
                        note,
                    },
                })
                .commit();

            if (disposition === 'restocked' && Array.isArray(body.items) && body.items.length > 0) {
                for (const item of body.items) {
                    const qty = Math.max(1, Number(item.qty ?? item.quantity ?? 1));
                    if (!item.name) continue;
                    try {
                        const matched = await adminClient.fetch<{ _id: string; stockQuantity?: number } | null>(
                            `*[_type == "product" && lower(name) == lower($name)][0]{ _id, stockQuantity }`,
                            { name: item.name }
                        );
                        if (matched?._id) {
                            const nextStock = (typeof matched.stockQuantity === 'number' ? matched.stockQuantity : 0) + qty;
                            await adminClient
                                .patch(matched._id)
                                .set({ stockQuantity: nextStock, stockStatus: 'in-stock' })
                                .commit();
                            restockedItemsCount += qty;
                        }
                    } catch (err) {
                        console.error('[No-Show Restock] Product patch failed:', item.name, err);
                    }
                }
            }

            await logAdminAudit({
                actor,
                action: 'order_no_show',
                target: `Order ${orderLabel}`,
                details: `Disposition: ${disposition}, deposit: ${feeAction}${restockedItemsCount > 0 ? `, restocked ${restockedItemsCount} unit(s)` : ''}${note ? ` — ${note}` : ''}`,
            });
        }

        return NextResponse.json({
            success: true,
            status: 'no_show',
            markedAt: nowIso,
            disposition,
            feeAction,
            restockedItemsCount,
        });
    } catch (error: unknown) {
        console.error('[No-Show API] Error:', error);
        return NextResponse.json({ error: 'Failed to process no-show action' }, { status: 500 });
    }
}


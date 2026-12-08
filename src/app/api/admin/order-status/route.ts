import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { auth } from '@/auth';
import { getActiveStaffActor, logAdminAudit } from '@/lib/adminAudit';
import { sendEmail } from '@/lib/email';
import { buildOrderReadyEmail } from '@/lib/email-templates';
import { buildOrderReadySmsLive, sendOrderSms } from '@/lib/sms';
import { estimateStandardLb, getDepositSummary, isWeightedPrice, round2 } from '@/app/online-orders/storefrontData';

interface OrderNotificationDoc {
    _id: string;
    orderNumber?: string;
    status?: string;
    items?: { name: string; qty: number; price?: string }[];
    consent?: {
        depositAmount?: number;
        maxTotalCapped?: number;
        paymentMethod?: string;
    };
    metadata?: {
        customer_name?: string;
        customer_email?: string;
        customer_phone?: string;
        store_id?: string;
    };
    customer?: {
        name?: string;
        email?: string;
        phone?: string;
    };
}

export async function POST(req: Request) {
    try {
        const session = await auth();

        if (!session?.user?.isAdmin) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        const { orderId, status, weighedData } = await req.json();

        if (!orderId || !status) {
            return NextResponse.json({ error: 'Order ID and Status required' }, { status: 400 });
        }

        // Fetch existing order + linked customer contact info before patching
        const existing = await adminClient.fetch<OrderNotificationDoc | null>(
            `*[_type == "order" && _id == $orderId][0]{
                _id,
                orderNumber,
                status,
                items[]{ name, qty, price },
                consent,
                metadata,
                customer->{ name, email, phone }
            }`,
            { orderId }
        );

        const actor = await getActiveStaffActor(session.user.name || session.user.email);
        const patchFields: Record<string, unknown> = { status };
        if (status === 'completed') {
            patchFields['metadata.completed_by'] = `${actor.name} (${actor.role})`;
            patchFields['metadata.completed_at'] = new Date().toISOString();
        }
        if (weighedData && typeof weighedData === 'object') {
            const rawWeights =
                weighedData.weights && typeof weighedData.weights === 'object'
                    ? (weighedData.weights as Record<string, string>)
                    : {};
            patchFields.weighedData = {
                weightsJson: JSON.stringify(rawWeights),
                finalTotal: Number(weighedData.finalTotal) || 0,
                weighedAt: new Date().toISOString(),
            };
        }

        const updatedOrder = await adminClient
            .patch(orderId)
            .set(patchFields)
            .commit();

        const weightList =
            weighedData && weighedData.weights && typeof weighedData.weights === 'object'
                ? Object.entries(weighedData.weights as Record<string, string>)
                      .filter(([, v]) => typeof v === 'string' && v.trim())
                      .map(([k, v]) => `${k.replace(/^\d+-/, '')}: ${v.trim()} lb`)
                      .join(', ')
                : '';

        await logAdminAudit({
            actor,
            action: weighedData ? 'weigh_and_ready' : 'order_status',
            target: `Order #${existing?.orderNumber || orderId.slice(-6).toUpperCase()}`,
            details: weighedData
                ? `Saved scale weights (final $${Number(weighedData.finalTotal || 0).toFixed(2)})${weightList ? ` · ${weightList}` : ''} → ${status}`
                : `Status changed → ${status}`,
        });

        const isNowReady = status === 'ready_paid' || status === 'ready_pending';
        const wasAlreadyReady = existing?.status === 'ready_paid' || existing?.status === 'ready_pending';

        let emailSent = false;
        let smsSent = false;

        // Fire BOTH Order Ready email + Order Ready text message when transitioning into Ready
        if (isNowReady && !wasAlreadyReady && existing) {
            const customerName = existing.metadata?.customer_name || existing.customer?.name || '';
            const customerEmail = existing.metadata?.customer_email || existing.customer?.email || '';
            const customerPhone = existing.metadata?.customer_phone || existing.customer?.phone || '';
            const storeId = existing.metadata?.store_id || 'butcher';
            const isPaid = status === 'ready_paid';

            const tasks: Promise<void>[] = [];

            const estSubtotal =
                existing.items && existing.items.length > 0
                    ? round2(
                          existing.items.reduce((sum, item) => {
                              const m = String(item.price || '').match(/\$([\d.]+)/);
                              const unit = m ? Number.parseFloat(m[1]) : 0;
                              if (!unit) return sum;
                              const lb = isWeightedPrice(item.price || '') ? estimateStandardLb(item.name) : 1;
                              return sum + unit * lb * item.qty;
                          }, 0)
                      )
                    : 0;
            const depositAmount =
                typeof existing.consent?.depositAmount === 'number' && Number.isFinite(existing.consent.depositAmount)
                    ? existing.consent.depositAmount
                    : estSubtotal > 0
                      ? getDepositSummary(estSubtotal).deposit
                      : 0;

            if (customerEmail) {
                const weighedFinalTotal =
                    weighedData && typeof weighedData.finalTotal === 'number' && weighedData.finalTotal > 0
                        ? weighedData.finalTotal
                        : undefined;
                const { subject, html, text } = buildOrderReadyEmail({
                    customerName,
                    orderNumber: existing.orderNumber,
                    storeId,
                    isPaid,
                    depositAmount,
                    finalTotal: weighedFinalTotal,
                    items: existing.items,
                });
                tasks.push(
                    sendEmail({ to: customerEmail, subject, html, text })
                        .then((r) => {
                            emailSent = r.success;
                        })
                        .catch((err) => console.error('[Order Ready] Email failed:', err))
                );
            }

            if (customerPhone) {
                const smsBody = await buildOrderReadySmsLive({
                    orderNumber: existing.orderNumber,
                    customerName,
                    storeId,
                    isPaid,
                    depositAmount,
                });
                tasks.push(
                    sendOrderSms(customerPhone, smsBody)
                        .then((r) => {
                            smsSent = r.success;
                        })
                        .catch((err) => console.error('[Order Ready] SMS failed:', err))
                );
            }

            await Promise.all(tasks);
        }

        return NextResponse.json({
            success: true,
            order: updatedOrder,
            notifications: { emailSent, smsSent },
        });
    } catch (error: unknown) {
        console.error('Update status error:', error);
        const detail = error instanceof Error ? error.message : 'Failed to update order status';
        return NextResponse.json({ error: detail }, { status: 500 });
    }
}

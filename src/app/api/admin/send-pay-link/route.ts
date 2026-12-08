import Stripe from 'stripe';
import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { auth } from '@/auth';
import { getActiveStaffActor, logAdminAudit } from '@/lib/adminAudit';
import { sendEmail } from '@/lib/email';
import { sendOrderSms } from '@/lib/sms';
import { getBaseUrl } from '@/lib/getBaseUrl';

/**
 * POST /api/admin/send-pay-link
 * Creates a hosted Stripe Checkout payment link for the remaining balance when a saved card
 * declines (or needs 3D Secure), marks the order `payment_failed`, and texts + emails the link.
 */
export async function POST(req: Request) {
    const session = await auth();
    if (!session?.user?.isAdmin) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    let body: { orderId?: unknown; balanceDollars?: unknown };
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    }

    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
    const balanceDollars = typeof body.balanceDollars === 'number' ? body.balanceDollars : Number.NaN;
    if (!orderId || !Number.isFinite(balanceDollars) || balanceDollars < 0.5) {
        return NextResponse.json({ error: 'Valid orderId and balance >= $0.50 are required' }, { status: 400 });
    }

    const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
    if (!stripeKey) {
        return NextResponse.json({ error: 'Stripe is not configured on this server.' }, { status: 500 });
    }

    try {
        const order = await adminClient.fetch<{
            _id: string;
            orderNumber?: string;
            status?: string;
            balancePayment?: { status?: string; payLinkSessionId?: string };
            metadata?: { customer_name?: string; customer_email?: string; customer_phone?: string; store_id?: string };
            customer?: { name?: string; email?: string; phone?: string };
        } | null>(
            `*[_type == "order" && _id == $orderId][0]{
                _id, orderNumber, status, balancePayment, metadata, customer->{ name, email, phone }
            }`,
            { orderId }
        );
        if (!order) {
            return NextResponse.json({ error: 'Order not found' }, { status: 404 });
        }

        const SETTLED = new Set(['succeeded', 'refunded', 'counter', 'nothing_due']);
        if (
            order.status === 'completed' ||
            order.status === 'cancelled' ||
            (order.balancePayment?.status && SETTLED.has(order.balancePayment.status))
        ) {
            return NextResponse.json(
                { error: 'This order is already settled or cancelled — cannot send a payment link.' },
                { status: 409 }
            );
        }

        const orderNum = order.orderNumber || orderId.slice(-6).toUpperCase();
        const customerName = order.metadata?.customer_name || order.customer?.name || 'Customer';
        const customerEmail = order.metadata?.customer_email || order.customer?.email || '';
        const customerPhone = order.metadata?.customer_phone || order.customer?.phone || '';
        const amountCents = Math.round(balanceDollars * 100);
        const baseUrl = getBaseUrl(req);

        const stripe = new Stripe(stripeKey);

        // Expire any previous open pay link on this order so the customer can never pay an old amount twice
        if (order.balancePayment?.payLinkSessionId) {
            await stripe.checkout.sessions
                .expire(order.balancePayment.payLinkSessionId)
                .catch(() => {});
        }
        const checkoutSession = await stripe.checkout.sessions.create({
            mode: 'payment',
            ...(customerEmail ? { customer_email: customerEmail } : {}),
            line_items: [
                {
                    quantity: 1,
                    price_data: {
                        currency: 'usd',
                        unit_amount: amountCents,
                        product_data: {
                            name: `Hofherr Meat Co. — Remaining Balance (Order #${orderNum})`,
                            description: 'Final weighed pickup balance',
                        },
                    },
                },
            ],
            metadata: {
                orderId,
                orderNumber: orderNum,
                type: 'pickup_balance_pay_link',
            },
            success_url: `${baseUrl}/order/success?order=${encodeURIComponent(orderNum)}`,
            cancel_url: `${baseUrl}/dashboard`,
        });

        const payUrl = checkoutSession.url;
        if (!payUrl) {
            return NextResponse.json({ error: 'Stripe did not return a payment link.' }, { status: 502 });
        }

        await adminClient
            .patch(orderId)
            .set({
                status: 'payment_failed',
                'balancePayment.status': 'failed',
                'balancePayment.payLinkUrl': payUrl,
                'balancePayment.payLinkSessionId': checkoutSession.id,
                'balancePayment.payLinkSentAt': new Date().toISOString(),
            })
            .commit();

        const actor = await getActiveStaffActor(session.user.name || session.user.email);
        const amountStr = `$${balanceDollars.toFixed(2)}`;
        let emailSent = false;
        let smsSent = false;

        const deliveryTasks: Promise<unknown>[] = [];

        if (customerPhone) {
            const smsText = `Hofherr Meat Co.: Your saved card declined for Order #${orderNum} (${amountStr} balance). Pay with another card or Apple Pay here: ${payUrl} — Reply STOP to opt out.`;
            deliveryTasks.push(
                sendOrderSms(customerPhone, smsText)
                    .then(r => {
                        smsSent = r.success && r.provider !== 'dry-run';
                    })
                    .catch(err => console.error('[send-pay-link] SMS failed:', err))
            );
        }

        if (customerEmail) {
            const subject = `Complete Payment (${amountStr}) — Hofherr Meat Co. Order #${orderNum}`;
            const html = `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#111;color:#f5f0e8;border-radius:10px;border:1px solid #2b2620;">
                <p style="font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#d4bc8b;margin:0 0 8px;">Hofherr Meat Co. · Payment Link</p>
                <h2 style="margin:0 0 12px;font-size:22px;color:#fff;">Complete Balance for Order #${orderNum}</h2>
                <p style="margin:0 0 14px;line-height:1.55;color:#d6d0c7;">Hi ${customerName}, your card on file could not be charged for the remaining weighed balance of <strong>${amountStr}</strong>.</p>
                <p style="margin:0 0 18px;line-height:1.55;color:#d6d0c7;">Use the secure Stripe link below to pay with another card, Apple Pay, or Google Pay:</p>
                <a href="${payUrl}" style="display:inline-block;padding:13px 24px;background:#cc0e1d;color:#fff;text-decoration:none;border-radius:6px;font-weight:800;text-transform:uppercase;">Pay ${amountStr} Now →</a>
                <p style="margin:18px 0 0;padding-top:12px;border-top:1px solid #2b2620;font-size:11px;color:#8e867c;">Hofherr Meat Co. · 300 Happ Road, Northfield, IL 60093 · (847) 441-MEAT</p>
            </div>`;
            const text = `Hi ${customerName},\n\nYour card on file could not be charged for the remaining balance of ${amountStr} on Order #${orderNum}.\n\nPay securely here: ${payUrl}\n\n— Hofherr Meat Co. · 300 Happ Road, Northfield, IL 60093 · (847) 441-MEAT`;
            deliveryTasks.push(
                sendEmail({ to: customerEmail, subject, html, text })
                    .then(r => {
                        emailSent = r.success;
                    })
                    .catch(err => console.error('[send-pay-link] Email failed:', err))
            );
        }

        await Promise.all(deliveryTasks);

        // Log only the channels that actually succeeded
        const deliveredChannels = [smsSent ? 'SMS' : null, emailSent ? 'Email' : null].filter(Boolean);
        const deliveredLabel =
            deliveredChannels.length > 0 ? deliveredChannels.join(' + ') : 'link generated only';
        await logAdminAudit({
            actor,
            action: 'pay_link_sent',
            target: `Order #${orderNum}`,
            details: `Sent Stripe Pay Link for ${amountStr} (${deliveredLabel})`,
        });

        return NextResponse.json({
            success: true,
            payUrl,
            notifications: { emailSent, smsSent },
            message: `Payment link (${amountStr}) sent${smsSent ? ' via SMS' : ''}${smsSent && emailSent ? ' & ' : ''}${emailSent ? ' via Email' : ''}.`,
        });
    } catch (err) {
        console.error('[send-pay-link] Error:', err);
        return NextResponse.json(
            { error: err instanceof Error ? err.message : 'Failed to create payment link' },
            { status: 500 }
        );
    }
}

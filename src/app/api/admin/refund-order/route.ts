import Stripe from 'stripe';
import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { auth } from '@/auth';
import { getActiveStaffActor, logAdminAudit } from '@/lib/adminAudit';
import { sendEmail } from '@/lib/email';
import { buildRefundConfirmationEmail } from '@/lib/email-templates';
import { sendOrderSms } from '@/lib/sms';

/**
 * POST /api/admin/refund-order
 * Admin-only endpoint for full refunds, partial refunds, and order voids/cancellations.
 *
 * Body:
 *   orderId        Sanity order _id
 *   action         'void' | 'full_refund' | 'partial_refund'
 *   amountDollars  Required when action === 'partial_refund' (e.g. 15.00)
 *   reason         Optional staff note (logged on Sanity order.refunds)
 */

interface RefundOrderDoc {
    _id: string;
    orderNumber?: string;
    status?: string;
    stripeSessionId?: string;
    customer?: {
        name?: string;
        email?: string;
        phone?: string;
    };
    metadata?: {
        customer_name?: string;
        customer_email?: string;
        customer_phone?: string;
    };
    balancePayment?: {
        status?: string;
        paymentIntentId?: string;
        amountCents?: number;
        payLinkSessionId?: string;
    };
    refunds?: {
        refundId?: string;
        amountCents?: number;
        action?: string;
        reason?: string;
        createdAt?: string;
    }[];
}

async function resolveRefundablePaymentIntents(
    stripe: Stripe,
    order: RefundOrderDoc
): Promise<{ id: string; refundableCents: number }[]> {
    const candidateIds: string[] = [];

    // Refund balance charge first, then initial deposit/credit charge
    if (order.balancePayment?.paymentIntentId?.startsWith('pi_')) {
        candidateIds.push(order.balancePayment.paymentIntentId);
    }

    const ref = order.stripeSessionId || '';
    if (ref.startsWith('pi_')) {
        if (!candidateIds.includes(ref)) candidateIds.push(ref);
    } else if (ref.startsWith('cs_')) {
        try {
            const session = await stripe.checkout.sessions.retrieve(ref);
            const piId =
                typeof session.payment_intent === 'string'
                    ? session.payment_intent
                    : session.payment_intent?.id;
            if (piId && !candidateIds.includes(piId)) {
                candidateIds.push(piId);
            }
        } catch (err) {
            console.error('[refund-order] Could not retrieve Checkout Session:', err);
        }
    }

    const inspected = await Promise.all(
        candidateIds.map(async piId => {
            try {
                const pi = await stripe.paymentIntents.retrieve(piId, { expand: ['latest_charge'] });
                if (pi.status === 'requires_capture') {
                    // Release uncaptured pre-auth hold cleanly so $0 is charged to the customer
                    await stripe.paymentIntents.cancel(pi.id).catch(() => undefined);
                    return null;
                }
                if (pi.status !== 'succeeded') return null;
                const charge =
                    typeof pi.latest_charge === 'object' && pi.latest_charge ? pi.latest_charge : null;
                const amountCaptured = charge ? charge.amount_captured : pi.amount_received;
                const amountRefunded = charge ? charge.amount_refunded : 0;
                const refundableCents = Math.max(0, amountCaptured - amountRefunded);
                return refundableCents > 0 ? { id: pi.id, refundableCents } : null;
            } catch (err) {
                console.error(`[refund-order] Could not inspect PaymentIntent ${piId}:`, err);
                return null;
            }
        })
    );
    return inspected.filter((item): item is { id: string; refundableCents: number } => item !== null);
}

export async function POST(req: Request) {
    const session = await auth();
    if (!session?.user?.isAdmin) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const actor = await getActiveStaffActor(session.user.name || session.user.email);
    if (actor.role !== 'owner' && actor.role !== 'manager') {
        return NextResponse.json(
            { error: `Manager or Owner PIN required for refunds & voids (current operator: ${actor.name}, ${actor.role}).` },
            { status: 403 }
        );
    }

    let body: {
        orderId?: unknown;
        action?: unknown;
        amountDollars?: unknown;
        reason?: unknown;
    };
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
    const action =
        body.action === 'void' || body.action === 'full_refund' || body.action === 'partial_refund'
            ? body.action
            : null;
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 240) : '';
    const requestedDollars =
        typeof body.amountDollars === 'number'
            ? body.amountDollars
            : typeof body.amountDollars === 'string'
              ? Number.parseFloat(body.amountDollars)
              : Number.NaN;

    if (!orderId || !action) {
        return NextResponse.json({ error: 'orderId and valid action are required' }, { status: 400 });
    }

    if (action === 'partial_refund' && (!Number.isFinite(requestedDollars) || requestedDollars <= 0)) {
        return NextResponse.json({ error: 'Enter a valid partial refund amount greater than $0.00' }, { status: 400 });
    }

    try {
        const order = await adminClient.fetch<RefundOrderDoc | null>(
            `*[_type == "order" && _id == $orderId][0]{
                _id, orderNumber, status, stripeSessionId, balancePayment, refunds, metadata,
                customer->{ name, email, phone }
            }`,
            { orderId }
        );
        if (!order) {
            return NextResponse.json({ error: 'Order not found' }, { status: 404 });
        }

        const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
        const createdRefunds: {
            refundId: string;
            amountCents: number;
            action: string;
            reason: string;
            createdAt: string;
        }[] = [];
        let totalRefundedCents = 0;

        if (stripeKey && (order.stripeSessionId || order.balancePayment?.paymentIntentId)) {
            const stripe = new Stripe(stripeKey);
            const refundablePis = await resolveRefundablePaymentIntents(stripe, order);
            const totalAvailableCents = refundablePis.reduce((sum, p) => sum + p.refundableCents, 0);

            if (action === 'partial_refund') {
                const targetCents = Math.round(requestedDollars * 100);
                if (totalAvailableCents === 0) {
                    return NextResponse.json(
                        { error: 'No refundable Stripe payment was found on this order.' },
                        { status: 400 }
                    );
                }
                if (targetCents > totalAvailableCents) {
                    return NextResponse.json(
                        {
                            error: `Requested refund ($${(targetCents / 100).toFixed(2)}) exceeds the refundable amount ($${(totalAvailableCents / 100).toFixed(2)}).`,
                        },
                        { status: 400 }
                    );
                }

                const allocations: { piId: string; take: number }[] = [];
                let remaining = targetCents;
                for (const pi of refundablePis) {
                    if (remaining <= 0) break;
                    const take = Math.min(remaining, pi.refundableCents);
                    allocations.push({ piId: pi.id, take });
                    remaining -= take;
                }
                const partialResults = await Promise.all(
                    allocations.map(async ({ piId, take }) => {
                        const refund = await stripe.refunds.create({
                            payment_intent: piId,
                            amount: take,
                            reason: 'requested_by_customer',
                            metadata: {
                                orderId,
                                orderNumber: order.orderNumber || '',
                                staffNote: reason || 'Partial refund from Admin',
                            },
                        });
                        return {
                            refundId: refund.id,
                            amountCents: take,
                            action,
                            reason: reason || 'Partial refund',
                            createdAt: new Date().toISOString(),
                        };
                    })
                );
                createdRefunds.push(...partialResults);
                totalRefundedCents += partialResults.reduce((sum, r) => sum + r.amountCents, 0);
            } else {
                // 'void' or 'full_refund': refund every refundable PaymentIntent in full
                const fullResults = await Promise.all(
                    refundablePis.map(async pi => {
                        const refund = await stripe.refunds.create({
                            payment_intent: pi.id,
                            amount: pi.refundableCents,
                            reason: 'requested_by_customer',
                            metadata: {
                                orderId,
                                orderNumber: order.orderNumber || '',
                                staffNote: reason || (action === 'void' ? 'Order voided' : 'Full refund'),
                            },
                        });
                        return {
                            refundId: refund.id,
                            amountCents: pi.refundableCents,
                            action,
                            reason: reason || (action === 'void' ? 'Order voided' : 'Full refund'),
                            createdAt: new Date().toISOString(),
                        };
                    })
                );
                createdRefunds.push(...fullResults);
                totalRefundedCents += fullResults.reduce((sum, r) => sum + r.amountCents, 0);
            }
        } else if (action === 'partial_refund') {
            return NextResponse.json(
                { error: 'This order has no Stripe card payment to refund online.' },
                { status: 400 }
            );
        }

        const existingRefunds = Array.isArray(order.refunds) ? order.refunds : [];
        const patchFields: Record<string, unknown> = {
            refunds: [...existingRefunds, ...createdRefunds],
        };
        if (action === 'void') {
            patchFields.status = 'cancelled';
        }
        if (totalRefundedCents > 0 && action !== 'partial_refund') {
            patchFields.balancePayment = {
                ...(order.balancePayment || {}),
                status: 'refunded',
                settledAt: new Date().toISOString(),
            };
        }

        if (action === 'void' && stripeKey && order.balancePayment?.payLinkSessionId) {
            const stripe = new Stripe(stripeKey);
            await stripe.checkout.sessions
                .expire(order.balancePayment.payLinkSessionId)
                .catch(() => {});
        }

        await adminClient.patch(orderId).set(patchFields).commit();

        await logAdminAudit({
            actor,
            action,
            target: `Order #${order.orderNumber || orderId.slice(-6).toUpperCase()}`,
            details:
                totalRefundedCents > 0
                    ? `Refunded $${(totalRefundedCents / 100).toFixed(2)}${reason ? ` — ${reason}` : ''}`
                    : `Voided ($0 online)${reason ? ` — ${reason}` : ''}`,
        });

        // Send customer Refund / Void confirmation Email + SMS in parallel
        const customerName = order.metadata?.customer_name || order.customer?.name || '';
        const customerEmail = order.metadata?.customer_email || order.customer?.email || '';
        const customerPhone = order.metadata?.customer_phone || order.customer?.phone || '';
        const refundedDollars = Math.round(totalRefundedCents) / 100;
        const orderNum = order.orderNumber || orderId.slice(-6).toUpperCase();

        const notifyTasks: Promise<unknown>[] = [];
        let emailSent = false;
        let smsSent = false;

        if (customerEmail) {
            const { subject, html, text } = buildRefundConfirmationEmail({
                customerName,
                orderNumber: orderNum,
                action,
                refundedDollars,
                reason: reason || undefined,
            });
            notifyTasks.push(
                sendEmail({ to: customerEmail, subject, html, text })
                    .then(r => {
                        emailSent = r.success;
                    })
                    .catch(err => console.error('[refund-order] Email failed:', err))
            );
        }

        if (customerPhone) {
            const smsText =
                refundedDollars > 0
                    ? `Hofherr Meat Co.: ${action === 'void' ? `Order #${orderNum} has been cancelled and your ` : `Your ${action === 'partial_refund' ? 'partial ' : ''}`}refund of $${refundedDollars.toFixed(2)} for Order #${orderNum} has been processed back to your card (allow 5-10 business days). Questions? Call (847) 441-MEAT. Reply STOP to opt out.`
                    : `Hofherr Meat Co.: Your Order #${orderNum} has been cancelled with $0.00 charged. Questions? Call (847) 441-MEAT. Reply STOP to opt out.`;
            notifyTasks.push(
                sendOrderSms(customerPhone, smsText)
                    .then(r => {
                        smsSent = r.success;
                    })
                    .catch(err => console.error('[refund-order] SMS failed:', err))
            );
        }

        if (notifyTasks.length > 0) {
            await Promise.all(notifyTasks);
        }

        return NextResponse.json({
            success: true,
            action,
            refundedCents: totalRefundedCents,
            refunds: createdRefunds,
            notifications: { emailSent, smsSent },
            message:
                totalRefundedCents > 0
                    ? `${action === 'void' ? 'Order voided and ' : ''}Refunded $${(totalRefundedCents / 100).toFixed(2)} to the customer's card${emailSent || smsSent ? ' (receipt sent)' : ''}.`
                    : `Order voided and marked cancelled ($0 charged online)${emailSent || smsSent ? ' (notice sent)' : ''}.`,
        });
    } catch (err) {
        console.error('[refund-order] Error:', err);
        const msg = err instanceof Error ? err.message : 'Refund failed';
        return NextResponse.json({ error: msg }, { status: 500 });
    }
}

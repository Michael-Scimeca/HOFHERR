import Stripe from 'stripe';
import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { auth } from '@/auth';
import { getActiveStaffActor, logAdminAudit } from '@/lib/adminAudit';
import { sendEmail } from '@/lib/email';
import { buildFinalReceiptEmail, type FinalReceiptLine } from '@/lib/email-templates';
import { isTestCardKey, settleOrderBalance, type BalanceResult, type TestCardKey } from '@/lib/chargeOrderBalance';
import { computeOrderTax } from '@/lib/tax';
import { trueUpWeighedStock } from '@/lib/stockInventory';
import { estimateStandardLb, isWeightedPrice, round2, WEIGHT_TOLERANCE } from '@/app/online-orders/storefrontData';

/**
 * Settles a weighed order from the admin dashboard: charges the card saved at checkout for
 * the balance (or refunds part of the deposit), and records what happened on the order.
 *
 * POST { orderId, finalTotal, action?: 'charge' | 'counter', testCard? }
 *   finalTotal  final weighed total in dollars, tax included
 *   action      'counter' records that the customer paid at the register instead
 *   testCard    localhost + sandbox keys only: force a declined / insufficient funds /
 *               expired / 3D Secure result so each failure can be seen on the dashboard
 */

interface OrderForCharge {
    _id: string;
    orderNumber?: string;
    stripeSessionId?: string;
    customer?: { name?: string; email?: string };
    metadata?: { store_id?: string; customer_name?: string; customer_email?: string };
    items?: {
        name?: string;
        qty?: number;
        quantity?: number;
        price?: string | number;
        taxCategory?: 'grocery' | 'general';
        estLb?: number;
    }[];
    consent?: { depositAmount?: number; maxTotalCapped?: number; estimatedTotal?: number };
    balancePayment?: { status?: string; attempts?: number; payLinkSessionId?: string };
}

const SETTLED = new Set(['succeeded', 'refunded', 'counter', 'nothing_due']);

function toCents(dollars: number): number {
    return Math.round(dollars * 100);
}

function parsePriceNum(raw?: string | number): number {
    if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
    const m = String(raw ?? '').match(/(\d+(?:\.\d+)?)/);
    return m ? Number.parseFloat(m[1]) : 0;
}

/** Max billable total (tax included) for the current ticket items, respecting the +5% cap per weighted cut. */
function computeTicketMaxCents(
    items:
        | {
              name?: string;
              qty?: number;
              quantity?: number;
              price?: string | number;
              taxCategory?: 'grocery' | 'general';
              estLb?: number;
          }[]
        | undefined,
    storeId?: string
): number {
    if (!items || items.length === 0) return 0;
    const taxLines = items.map(it => {
        const name = it.name || 'Item';
        const qty = it.qty ?? it.quantity ?? 1;
        const unit = parsePriceNum(it.price);
        const priceStr = String(it.price ?? '');
        if (isWeightedPrice(priceStr) && unit > 0) {
            const stdLb = typeof it.estLb === 'number' && it.estLb > 0 ? it.estLb : estimateStandardLb(name);
            const maxLb = round2(qty * stdLb * (1 + WEIGHT_TOLERANCE));
            return { name, amount: round2(maxLb * unit), taxCategory: it.taxCategory };
        }
        return { name, amount: round2(unit * qty), taxCategory: it.taxCategory };
    });
    const subtotal = round2(taxLines.reduce((s, l) => s + l.amount, 0));
    const taxBreak = computeOrderTax(taxLines, storeId === 'depot' ? 'depot' : 'butcher');
    return toCents(round2(subtotal + taxBreak.tax));
}

/** Immediately expire any previously sent Stripe Pay Link so a settled order can never be paid twice. */
async function expireOpenPayLink(payLinkSessionId?: string): Promise<void> {
    const id = payLinkSessionId?.trim();
    const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
    if (!id || !stripeKey) return;
    try {
        const stripe = new Stripe(stripeKey);
        await stripe.checkout.sessions.expire(id);
    } catch (err) {
        // Non-fatal: session may already be expired or completed
        console.warn(`[Charge Balance] Could not expire pay link ${id}:`, err instanceof Error ? err.message : err);
    }
}

export async function POST(req: Request) {
    const session = await auth();
    if (!session?.user?.isAdmin) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    let body: {
        orderId?: unknown;
        finalTotal?: unknown;
        action?: unknown;
        testCard?: unknown;
        splitCashDollars?: unknown;
        splitMethod?: unknown;
        trimToCap?: unknown;
        weights?: Record<string, string>;
        receipt?: {
            lines?: FinalReceiptLine[];
            subtotal?: number;
            taxLines?: { label: string; tax: number }[];
            depositApplied?: number;
            groceryTax?: number;
            generalTax?: number;
        };
    };
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    }

    const orderId = typeof body.orderId === 'string' ? body.orderId : '';
    const finalTotal = typeof body.finalTotal === 'number' ? body.finalTotal : Number.NaN;
    const action = body.action === 'counter' ? 'counter' : 'charge';
    if (!orderId || !Number.isFinite(finalTotal) || finalTotal < 0 || finalTotal > 100000) {
        return NextResponse.json({ error: 'Order ID and a valid final total are required' }, { status: 400 });
    }

    try {
        const order = await adminClient.fetch<OrderForCharge | null>(
            `*[_type == "order" && _id == $orderId][0]{
                _id, orderNumber, stripeSessionId, consent, balancePayment, metadata, items,
                customer->{ name, email }
            }`,
            { orderId }
        );
        if (!order) {
            return NextResponse.json({ error: 'Order not found' }, { status: 404 });
        }
        if (order.balancePayment?.status && SETTLED.has(order.balancePayment.status)) {
            return NextResponse.json(
                { error: 'This order has already been settled.', outcome: 'already_settled' },
                { status: 409 }
            );
        }

        const splitCashDollars =
            typeof body.splitCashDollars === 'number' && Number.isFinite(body.splitCashDollars) && body.splitCashDollars > 0
                ? body.splitCashDollars
                : 0;
        const splitMethod = body.splitMethod === 'gift_card' ? 'gift_card' : 'cash';
        const splitCashCents = toCents(splitCashDollars);

        // Strictly enforce the customer's signed checkout cap when present (prevents charging above consented max)
        const depositCents = toCents(order.consent?.depositAmount ?? 0);
        const storedCapCents = toCents(order.consent?.maxTotalCapped ?? 0);
        const currentTicketMaxCents = computeTicketMaxCents(order.items, order.metadata?.store_id);
        const capCents = storedCapCents > 0 ? storedCapCents : currentTicketMaxCents;
        const requestedCents = toCents(finalTotal);

        // Compute split tender applied in person FIRST so the online card-on-file cap is checked
        // against what is actually billed to the customer's card (deposit + card balance), not cash.
        const rawRequestedBalanceCents = Math.max(0, requestedCents - depositCents);
        const appliedSplitCents = Math.min(rawRequestedBalanceCents, splitCashCents);
        const cardTotalCents = Math.max(0, requestedCents - appliedSplitCents);

        // Hard block on charging a card above the customer's authorized cap unless staff explicitly trims to cap or settles at counter
        if (action !== 'counter' && capCents > 0 && cardTotalCents > capCents && body.trimToCap !== true) {
            return NextResponse.json(
                {
                    success: false,
                    outcome: 'over_cap',
                    capCents,
                    requestedCents: cardTotalCents,
                    error: `Card total ($${(cardTotalCents / 100).toFixed(2)}) exceeds the customer's authorized cap ($${(capCents / 100).toFixed(2)}). Either trim to cap, apply counter cash/gift card, or send a Customer Approval Pay Link.`,
                },
                { status: 409 }
            );
        }

        // Counter settlement records the exact in-person total; trimmed card charges cap only the card portion
        const cappedAtMax = action !== 'counter' && capCents > 0 && cardTotalCents > capCents;
        const totalCents = cappedAtMax ? capCents + appliedSplitCents : requestedCents;
        const rawBalanceCents = totalCents - depositCents;
        const balanceCents = rawBalanceCents - appliedSplitCents;
        const priorAttempts = order.balancePayment?.attempts ?? 0;
        const now = new Date().toISOString();

        const cleanWeights: Record<string, string> = {};
        if (body.weights && typeof body.weights === 'object') {
            for (const [k, v] of Object.entries(body.weights)) {
                if (typeof v === 'string' && v.trim()) {
                    cleanWeights[k] = v.trim();
                }
            }
        }
        const weightSummaryList = Object.entries(cleanWeights)
            .map(([k, v]) => `${k.replace(/^\d+-/, '')}: ${v} lb`)
            .join(', ');
        const hasWeights = Object.keys(cleanWeights).length > 0;
        const persistedWeighedData = hasWeights
            ? {
                  weightsJson: JSON.stringify(cleanWeights),
                  finalTotal: totalCents / 100,
                  subtotal: typeof body.receipt?.subtotal === 'number' ? body.receipt.subtotal : undefined,
                  groceryTax: typeof body.receipt?.groceryTax === 'number' ? body.receipt.groceryTax : undefined,
                  generalTax: typeof body.receipt?.generalTax === 'number' ? body.receipt.generalTax : undefined,
                  weighedAt: now,
              }
            : undefined;

        const sendFinalReceipt = async (
            paymentMethodLabel: string,
            settledCents: number,
            holdReleasedCents = 0
        ) => {
            const customerEmail = order.metadata?.customer_email || order.customer?.email || '';
            if (!customerEmail) return;
            const customerName = order.metadata?.customer_name || order.customer?.name || '';
            const receipt = body.receipt;
            const lines: FinalReceiptLine[] =
                Array.isArray(receipt?.lines) && receipt.lines.length > 0
                    ? receipt.lines
                    : (order.items || []).map(it => ({
                          name: it.name || 'Item',
                          qty: it.qty ?? it.quantity ?? 1,
                          weightLabel: 'weighed at pickup',
                          unitPrice: String(it.price ?? ''),
                          lineTotal: 0,
                      }));
            const subtotalVal = typeof receipt?.subtotal === 'number' ? receipt.subtotal : totalCents / 100;
            const taxLinesVal = Array.isArray(receipt?.taxLines) ? receipt.taxLines : [];
            const depositVal =
                typeof receipt?.depositApplied === 'number' ? receipt.depositApplied : depositCents / 100;
            const estimatedTotalVal =
                typeof order.consent?.estimatedTotal === 'number' && order.consent.estimatedTotal > 0
                    ? order.consent.estimatedTotal
                    : undefined;
            const { subject, html, text } = buildFinalReceiptEmail({
                customerName,
                orderNumber: order.orderNumber || orderId.slice(-6).toUpperCase(),
                storeId: order.metadata?.store_id,
                lines,
                subtotal: subtotalVal,
                taxLines: taxLinesVal,
                finalTotal: totalCents / 100,
                estimatedTotal: estimatedTotalVal,
                depositApplied: depositVal,
                holdReleased: holdReleasedCents > 0 ? holdReleasedCents / 100 : undefined,
                splitTender:
                    appliedSplitCents > 0
                        ? {
                              label: splitMethod === 'gift_card' ? 'Gift Card Applied at Counter' : 'Cash Paid at Counter',
                              amount: appliedSplitCents / 100,
                          }
                        : undefined,
                balanceSettled: settledCents / 100,
                paymentMethodLabel,
            });
            await sendEmail({ to: customerEmail, subject, html, text }).catch(err =>
                console.error('[Charge Balance] Final receipt email failed:', err)
            );
        };

        // ── Customer paid at the register instead ─────────────────────────────
        if (action === 'counter') {
            const counterRecord = {
                status: 'counter',
                amountCents: Math.max(0, balanceCents),
                finalTotalCents: totalCents,
                attempts: priorAttempts,
                settledAt: now,
            };
            const actor = await getActiveStaffActor(session.user.name || session.user.email);
            await adminClient
                .patch(orderId)
                .set({
                    status: 'completed',
                    balancePayment: counterRecord,
                    'metadata.completed_by': `${actor.name} (${actor.role})`,
                    'metadata.completed_at': now,
                    ...(persistedWeighedData ? { weighedData: persistedWeighedData } : {}),
                })
                .commit();
            await Promise.all([
                expireOpenPayLink(order.balancePayment?.payLinkSessionId),
                hasWeights && order.items
                    ? trueUpWeighedStock({
                          items: order.items,
                          weights: cleanWeights,
                          storeId: order.metadata?.store_id,
                          actor: actor.name,
                          orderNumber: order.orderNumber || orderId.slice(-6).toUpperCase(),
                      })
                    : Promise.resolve(),
                logAdminAudit({
                    actor,
                    action: 'counter_payment',
                    target: `Order #${order.orderNumber || orderId.slice(-6).toUpperCase()}`,
                    details: `Settled $${(Math.max(0, balanceCents) / 100).toFixed(2)} at counter (final total $${(totalCents / 100).toFixed(2)})${weightSummaryList ? ` · Scale weights: ${weightSummaryList}` : ''}`,
                }),
                sendFinalReceipt('Paid at Counter', Math.max(0, balanceCents)),
            ]);
            return NextResponse.json({
                success: true,
                outcome: 'counter',
                amountCents: Math.max(0, balanceCents),
                balancePayment: counterRecord,
                weighedData: persistedWeighedData,
            });
        }

        if (!order.stripeSessionId) {
            return NextResponse.json(
                { success: false, outcome: 'no_card', message: 'No saved card on this order. Take payment at the counter.' },
                { status: 409 }
            );
        }

        const stripeKey = process.env.STRIPE_SECRET_KEY;
        if (!stripeKey) {
            return NextResponse.json({ error: 'Card payments are not configured.' }, { status: 503 });
        }

        // Forced test results are only honoured on a local dev server using sandbox keys
        const isSandboxDev = process.env.NODE_ENV === 'development' && /^(sk|rk)_test_/.test(stripeKey);
        const testCard: TestCardKey | undefined =
            isSandboxDev && isTestCardKey(body.testCard) ? body.testCard : undefined;

        const stripe = new Stripe(stripeKey);
        const result: BalanceResult = await settleOrderBalance(stripe, {
            sessionId: order.stripeSessionId,
            orderId,
            orderNumber: order.orderNumber,
            receiptEmail: order.metadata?.customer_email || order.customer?.email || undefined,
            balanceCents,
            priorAttempts,
            testCard,
        });

        // ── Record the result on the order (including split cash/gift card so Close-Out reconciles) ──
        const record: Record<string, unknown> = {
            finalTotalCents: totalCents,
            lastAttemptAt: now,
            ...(appliedSplitCents > 0 ? { splitCashCents: appliedSplitCents, splitMethod } : {}),
        };
        if (result.outcome === 'charged') {
            Object.assign(record, {
                status: 'succeeded',
                amountCents: result.amountCents,
                paymentIntentId: result.paymentIntentId,
                attempts: priorAttempts + 1,
                settledAt: now,
            });
        } else if (result.outcome === 'refunded') {
            Object.assign(record, {
                status: 'refunded',
                amountCents: result.amountCents,
                refundId: result.refundId,
                attempts: priorAttempts,
                settledAt: now,
            });
        } else if (result.outcome === 'nothing_due') {
            Object.assign(record, { status: 'nothing_due', amountCents: 0, attempts: priorAttempts, settledAt: now });
        } else if (result.outcome === 'failed') {
            Object.assign(record, {
                status: 'failed',
                amountCents: result.amountCents,
                failureKind: result.failure.kind,
                failureCode: result.failure.declineCode || result.failure.code || '',
                failureMessage: result.failure.staffMessage,
                attempts: priorAttempts + 1,
            });
        } else {
            Object.assign(record, { status: 'needs_counter', attempts: priorAttempts });
        }
        if (appliedSplitCents > 0) {
            Object.assign(record, { splitCashCents: appliedSplitCents, splitMethod });
        }
        const isSettledOutcome =
            result.outcome === 'charged' || result.outcome === 'refunded' || result.outcome === 'nothing_due';
        const statusPatch = isSettledOutcome
            ? { status: 'completed' }
            : result.outcome === 'failed'
              ? { status: 'payment_failed' }
              : {};
        try {
            await adminClient
                .patch(orderId)
                .set({
                    balancePayment: record,
                    ...statusPatch,
                    ...(isSettledOutcome && persistedWeighedData ? { weighedData: persistedWeighedData } : {}),
                })
                .commit();
        } catch (patchErr) {
            console.error('[Charge Balance] Primary patch failed, retrying without weighedData:', patchErr);
            await adminClient
                .patch(orderId)
                .set({
                    balancePayment: record,
                    ...statusPatch,
                })
                .commit();
        }

        if (isSettledOutcome) {
            const actor = await getActiveStaffActor(session.user.name || session.user.email);
            await adminClient
                .patch(orderId)
                .set({
                    'metadata.completed_by': `${actor.name} (${actor.role})`,
                    'metadata.completed_at': now,
                })
                .commit()
                .catch(() => undefined);
            const settledCents = 'amountCents' in result ? result.amountCents : 0;
            const splitLabel =
                appliedSplitCents > 0
                    ? ` + $${(appliedSplitCents / 100).toFixed(2)} ${splitMethod === 'gift_card' ? 'Gift Card' : 'Cash'}`
                    : '';
            const receiptMethodLabel =
                result.outcome === 'charged'
                    ? 'Charged to Card on File'
                    : result.outcome === 'refunded'
                      ? 'Overpayment Refunded to Card'
                      : appliedSplitCents > 0
                        ? 'Remaining Card Balance'
                        : 'Covered by Counter Credit';
            const weightDetailSuffix = weightSummaryList ? ` · Scale weights: ${weightSummaryList}` : '';
            await Promise.all([
                expireOpenPayLink(order.balancePayment?.payLinkSessionId),
                hasWeights && order.items
                    ? trueUpWeighedStock({
                          items: order.items,
                          weights: cleanWeights,
                          storeId: order.metadata?.store_id,
                          actor: actor.name,
                          orderNumber: order.orderNumber || orderId.slice(-6).toUpperCase(),
                      })
                    : Promise.resolve(),
                logAdminAudit({
                    actor,
                    action: result.outcome === 'refunded' ? 'balance_refund' : 'charge_balance',
                    target: `Order #${order.orderNumber || orderId.slice(-6).toUpperCase()}`,
                    details:
                        result.outcome === 'charged'
                            ? `Charged saved card $${(settledCents / 100).toFixed(2)}${splitLabel} (final total $${(totalCents / 100).toFixed(2)})${weightDetailSuffix}`
                            : result.outcome === 'refunded'
                              ? `Refunded overpayment $${(settledCents / 100).toFixed(2)} to saved card${weightDetailSuffix}`
                              : appliedSplitCents > 0
                                ? `Paid $${(appliedSplitCents / 100).toFixed(2)} ${splitMethod === 'gift_card' ? 'Gift Card' : 'Cash'} at counter (final total $${(totalCents / 100).toFixed(2)})${weightDetailSuffix}`
                                : `Exact credit covered order ($0.00 balance due)${weightDetailSuffix}`,
                }),
                sendFinalReceipt(
                    receiptMethodLabel,
                    settledCents,
                    result.outcome === 'charged' ? result.holdReleasedCents ?? 0 : 0
                ),
            ]);
            return NextResponse.json({
                success: true,
                outcome: result.outcome,
                amountCents: settledCents,
                cappedAtMax,
                balancePayment: record,
                weighedData: persistedWeighedData,
            });
        }

        if (result.outcome === 'failed') {
            console.warn(`[Charge Balance] ${orderId} failed: ${result.failure.kind}`);
            const actor = await getActiveStaffActor(session.user.name || session.user.email);
            await logAdminAudit({
                actor,
                action: 'charge_failed',
                target: `Order #${order.orderNumber || orderId.slice(-6).toUpperCase()}`,
                details: `Card charge failed ($${(result.amountCents / 100).toFixed(2)}): ${result.failure.kind}${result.failure.declineCode ? ` (${result.failure.declineCode})` : ''} — ${result.failure.staffMessage}`,
            });
            // 402 Payment Required: the request was fine, the card was not
            return NextResponse.json(
                {
                    success: false,
                    outcome: 'failed',
                    amountCents: result.amountCents,
                    failureKind: result.failure.kind,
                    message: result.failure.staffMessage,
                    canRetry: result.failure.canRetry,
                },
                { status: 402 }
            );
        }

        return NextResponse.json(
            { success: false, outcome: result.outcome, message: result.message },
            { status: 409 }
        );
    } catch (err) {
        console.error('[Charge Balance] Error:', err);
        const errMsg = err instanceof Error ? err.message : 'Unexpected payment processor error';
        const actor = await getActiveStaffActor(session.user.name || session.user.email);
        await logAdminAudit({
            actor,
            action: 'charge_failed',
            target: `Order #${orderId.slice(-6).toUpperCase()}`,
            details: `Processor error while charging $${finalTotal.toFixed(2)}: ${errMsg.slice(0, 180)}`,
        });
        return NextResponse.json(
            { error: 'Could not reach the payment processor. Try again, or take payment at the counter.' },
            { status: 500 }
        );
    }
}

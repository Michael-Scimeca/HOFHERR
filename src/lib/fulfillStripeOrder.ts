import { joinOrderSummaryMeta } from '@/lib/orderSummaryMeta';
import type Stripe from 'stripe';
import { adminClient } from '@/sanity/adminClient';
import { decrementStock } from '@/lib/decrementStock';
import { buildOrderConfirmationEmail } from '@/lib/email-templates';
import { sendEmail } from '@/lib/email';
import { buildOrderConfirmedSmsLive, sendOrderSms } from '@/lib/sms';
import { getBaseUrl } from '@/lib/getBaseUrl';
import { getTaxCategory, type TaxCategory } from '@/lib/tax';
import { estimateStandardLb, isWeightedPrice } from '@/app/online-orders/storefrontData';
import { attributionFromMetadata, attributionToOrderField } from './attribution';

/**
 * Everything that has to happen once after a Stripe Checkout session is confirmed:
 * save the order, decrement stock, email + text the customer, and text the shop.
 *
 * It is called from two places and runs only once per session:
 *   1. /api/checkout/verify  — the "Order Received" page, so it works on localhost
 *      and whenever Stripe's webhook is late or not configured.
 *   2. /api/webhooks/stripe  — Stripe's own callback, as the backstop if the customer
 *      closes the tab before the success page loads.
 *
 * The once-only guard is the order document itself: it is created with an _id derived
 * from the Stripe session id, so a second create fails with a conflict and we stop.
 */

export interface FulfillResult {
    alreadyFulfilled: boolean;
    orderSaved: boolean;
    emailSent: boolean;
    smsSent: boolean;
    emailError?: string;
    smsError?: string;
}

export interface ParsedOrderItem {
    name: string;
    qty: number;
    price: string;
    note?: string;
    taxCategory?: TaxCategory;
    estLb?: number;
}

/** A paid deposit, or a completed card-save (only when an order has no deposit, e.g. a $0 estimate). */
export function isSessionConfirmed(session: Stripe.Checkout.Session): boolean {
    return session.payment_status === 'paid' || (session.mode === 'setup' && session.status === 'complete');
}

/**
 * Parse the order_summary metadata string into items.
 * Format: "New York Strip x2 ($42.99/lb), Ground Chuck x1 ($9.99/lb)"
 */
export function parseOrderSummary(summary: string): ParsedOrderItem[] {
    if (!summary) return [];
    const items: ParsedOrderItem[] = [];
    for (const seg of summary.split(',').map(s => s.trim()).filter(Boolean)) {
        const match = seg.match(/^(.+?)\s+x(\d+)\s*\(([^)]*)\)/);
        if (match) {
            items.push({ name: match[1].trim(), qty: Number.parseInt(match[2], 10) || 1, price: match[3].trim() });
        }
    }
    return items;
}

function isConflict(err: unknown): boolean {
    return typeof err === 'object' && err !== null && (err as { statusCode?: number }).statusCode === 409;
}

export async function fulfillStripeOrder(
    stripe: Stripe,
    session: Stripe.Checkout.Session,
    opts: { resendNotifications?: boolean } = {}
): Promise<FulfillResult> {
    // resendNotifications (local development only): re-send the customer's email + text for an
    // order that was already handled, without saving it again, touching stock or texting the shop
    const resend = opts.resendNotifications === true;
    const result: FulfillResult = { alreadyFulfilled: false, orderSaved: false, emailSent: false, smsSent: false };
    const meta = session.metadata ?? {};

    if (!isSessionConfirmed(session)) return result;

    // Fallback guard (covers the case where the order could not be written to Sanity)
    if (meta.confirmation_sent === '1' && !resend) {
        return { ...result, alreadyFulfilled: true };
    }

    const orderNumber = session.id.slice(-8).toUpperCase();
    const orderSummary = joinOrderSummaryMeta(meta);
    // Prefer the full structured checkout payload saved in Sanity (avoids Stripe's 500-char metadata limit on 15–50 item orders)
    const payloadDocId = `checkout-payload-${session.id}`;
    const storedPayload = await adminClient
        .fetch<{ items?: ParsedOrderItem[] } | null>(`*[_id == $id][0]{ items }`, { id: payloadDocId })
        .catch(() => null);
    const parsedItems: ParsedOrderItem[] =
        Array.isArray(storedPayload?.items) && storedPayload.items.length > 0
            ? storedPayload.items.map(i => ({
                  name: i.name,
                  qty: i.qty || 1,
                  price: i.price,
                  note: i.note || '',
                  taxCategory: i.taxCategory,
                  estLb: i.estLb,
              }))
            : parseOrderSummary(orderSummary);
    const customerName = meta.customer_name || session.customer_details?.name || 'Customer';
    const customerEmail = session.customer_details?.email || session.customer_email || meta.customer_email || '';
    // Prefer the phone the customer typed on Stripe's page, then the one on their account
    const customerPhone = session.customer_details?.phone || meta.customer_phone || '';
    const pickupTime = meta.pickup_time ?? '';
    const orderNote = meta.order_note ?? '';
    const storeId = meta.store_id || 'butcher';
    const estimatedTotal = Number.parseFloat(meta.total_amount || '0') || 0;
    const depositAmount = Number.parseFloat(meta.deposit_amount || '0') || 0;
    const isPaid = session.payment_status === 'paid';

    // Look up CMS taxCategory & description only for items missing stored values
    const cmsTaxCategories: Record<string, TaxCategory> = {};
    const cmsDescriptions: Record<string, string> = {};
    const namesMissingMeta = parsedItems.filter(i => !i.taxCategory || (isWeightedPrice(i.price) && !i.estLb)).map(i => i.name);
    if (namesMissingMeta.length > 0) {
        try {
            const rows = await adminClient.fetch<{ name: string; taxCategory?: string; description?: string }[]>(
                `*[_type == "product" && name in $names]{ name, taxCategory, description }`,
                { names: namesMissingMeta }
            );
            for (const row of rows ?? []) {
                if (row.taxCategory === 'grocery' || row.taxCategory === 'general') {
                    cmsTaxCategories[row.name] = row.taxCategory;
                }
                if (typeof row.description === 'string' && row.description.trim()) {
                    cmsDescriptions[row.name] = row.description.trim();
                }
            }
        } catch (err) {
            console.error('[Fulfill] Product metadata lookup failed (falling back to name rules):', err);
        }
    }
    const enrichedItems: ParsedOrderItem[] = parsedItems.map(i => ({
        ...i,
        taxCategory: i.taxCategory || getTaxCategory({ name: i.name, taxCategory: cmsTaxCategories[i.name] }, storeId),
        ...(isWeightedPrice(i.price)
            ? { estLb: typeof i.estLb === 'number' && i.estLb > 0 ? i.estLb : estimateStandardLb(i.name, cmsDescriptions[i.name]) }
            : {}),
    }));

    // ── 1. Save the order (this create is also the once-only lock) ─────────────
    const fallbackPrice = `$${((session.amount_total ?? 0) / 100).toFixed(2)}`;
    /* First-touch campaign, carried through Stripe session metadata because the
       webhook has no access to the browser's cookies. See docs/attribution-links.md. */
    const attributionField = attributionToOrderField(attributionFromMetadata(meta));

    const orderDoc: Record<string, unknown> = {
        _id: `order-${session.id}`,
        _type: 'order',
        orderNumber,
        total: estimatedTotal > 0 ? Math.round(estimatedTotal * 100) : session.amount_total || 0,
        status: isPaid ? 'paid' : 'pending',
        items:
            enrichedItems.length > 0
                ? enrichedItems.map((i, idx) => ({
                      _key: `item-${idx}`,
                      name: i.name,
                      qty: i.qty,
                      price: i.price,
                      note: i.note || '',
                      taxCategory: i.taxCategory,
                      ...(typeof i.estLb === 'number' && i.estLb > 0 ? { estLb: i.estLb } : {}),
                  }))
                : [{ _key: 'item-0', name: orderSummary, qty: 1, price: fallbackPrice, note: '' }],
        stripeSessionId: session.id,
        consent: {
            agreedAt: meta.consent_agreed_at || new Date().toISOString(),
            checkboxText: meta.consent_text || '',
            depositAmount,
            maxTotalCapped: Number.parseFloat(meta.max_total_capped || '0') || 0,
            estimatedTotal: Number.parseFloat(meta.estimated_total || '0') || estimatedTotal,
            paymentMethod: 'stripe',
        },
        metadata: {
            customer_name: customerName,
            customer_email: customerEmail,
            customer_phone: customerPhone,
            pickup_time: pickupTime,
            store_id: storeId,
            order_note: orderNote,
        },
        ...(attributionField ? { attribution: attributionField } : {}),
        createdAt: new Date().toISOString(),
    };

    if (meta.customer_id) {
        const existingCustomerId = await adminClient
            .fetch<string | null>(`*[_type == "customer" && _id == $id][0]._id`, { id: meta.customer_id })
            .catch(() => null);
        if (existingCustomerId) {
            orderDoc.customer = { _type: 'reference', _ref: existingCustomerId };
        }
    }

    try {
        await adminClient.create(orderDoc as { _type: string });
        result.orderSaved = true;
        console.log('[Fulfill] Order saved to Sanity:', orderNumber);
    } catch (err) {
        if (isConflict(err)) {
            // Someone (webhook or the success page) already handled this session
            if (!resend) return { ...result, alreadyFulfilled: true, orderSaved: true };
            result.alreadyFulfilled = true;
            result.orderSaved = true;
        } else {
            console.error('[Fulfill] Sanity order save failed:', err);
        }
        // Carry on so the customer still gets their confirmation
    }

    // ── 2. Decrement stock (batched transaction — fast even on 50-item orders) ──
    if (enrichedItems.length > 0 && !result.alreadyFulfilled) {
        await decrementStock(
            enrichedItems.map(i => ({ name: i.name, qty: i.qty, price: i.price })),
            { storeId, orderNumber }
        )
            .then(r => console.log(`[Fulfill] Stock decremented: ${r.updated} products`))
            .catch(err => console.error('[Fulfill] Stock decrement error:', err));
        if (storedPayload) {
            void adminClient.delete(payloadDocId).catch(() => {});
        }
    }

    // ── 3. Confirmation email → customer ───────────────────────────────────────
    if (customerEmail) {
        try {
            const baseUrl = getBaseUrl();
            const { subject, html, text } = buildOrderConfirmationEmail({
                orderNumber,
                items: enrichedItems.length > 0 ? enrichedItems : [{ name: orderSummary || 'Your order', qty: 1, price: fallbackPrice }],
                contact: { name: customerName, email: customerEmail, phone: customerPhone, pickup: pickupTime },
                orderNote,
                storeId,
                depositAmount,
                baseUrl,
            });
            const emailResult = await sendEmail({ to: customerEmail, subject, html, text });
            result.emailSent = emailResult.success;
            if (!emailResult.success) result.emailError = emailResult.error;
        } catch (err) {
            result.emailError = err instanceof Error ? err.message : 'Email failed';
            console.error('[Fulfill] Confirmation email failed:', err);
        }
    } else {
        result.emailError = 'No customer email on the order';
    }

    // ── 4. Confirmation text → customer ────────────────────────────────────────
    if (customerPhone) {
        try {
            const smsBody = await buildOrderConfirmedSmsLive({
                orderNumber,
                customerName,
                storeId,
                pickupTime,
                totalFormatted: estimatedTotal > 0 ? `$${estimatedTotal.toFixed(2)}` : undefined,
                depositAmount,
            });
            const smsResult = await sendOrderSms(customerPhone, smsBody);
            result.smsSent = smsResult.success;
            if (!smsResult.success) result.smsError = smsResult.error;
        } catch (err) {
            result.smsError = err instanceof Error ? err.message : 'SMS failed';
            console.error('[Fulfill] Confirmation SMS failed:', err);
        }
    } else {
        result.smsError = 'No customer phone on the order';
    }

    // ── 5. New-order text → shop ───────────────────────────────────────────────
    const seanPhone = process.env.SEAN_PHONE_NUMBER ?? '';
    if (seanPhone && !result.alreadyFulfilled) {
        const charged = isPaid ? `$${((session.amount_total ?? 0) / 100).toFixed(2)}` : '$0.00 (card saved)';
        const storeSMS = [
            '🛒 NEW ORDER — Hofherr Website',
            '',
            `👤 ${customerName}`,
            customerPhone ? `📞 ${customerPhone}` : null,
            customerEmail ? `✉️  ${customerEmail}` : null,
            '',
            '📋 Items:',
            ...orderSummary.split(',').map((i: string) => `  • ${i.trim()}`).slice(0, 15),
            '',
            `📅 Pickup: ${pickupTime || 'Not specified'}`,
            orderNote ? `📝 Note: ${orderNote}` : null,
            '',
            `💰 Charged: ${charged} (est. — per-lb items finalized at pickup)`,
            `🔗 Stripe: ${session.id}`,
        ]
            .filter(s => s !== null)
            .join('\n');
        await sendOrderSms(seanPhone, storeSMS).catch(err => console.error('[Fulfill] Shop SMS failed:', err));
    }

    // ── 6. Mark the Stripe session/intent so a retry never re-sends ────────────
    try {
        if (session.id.startsWith('cs_')) {
            await stripe.checkout.sessions.update(session.id, { metadata: { ...meta, confirmation_sent: '1' } });
        } else if (session.id.startsWith('pi_')) {
            await stripe.paymentIntents.update(session.id, { metadata: { ...meta, confirmation_sent: '1' } });
        } else if (session.id.startsWith('seti_')) {
            await stripe.setupIntents.update(session.id, { metadata: { ...meta, confirmation_sent: '1' } });
        }
    } catch (err) {
        console.warn('[Fulfill] Could not flag Stripe object as fulfilled:', err);
    }

    console.log(
        `[Fulfill] ${session.id} — ${customerName} · order saved: ${result.orderSaved} · email: ${result.emailSent}${result.emailError ? ` (${result.emailError})` : ''} · sms: ${result.smsSent}${result.smsError ? ` (${result.smsError})` : ''}`
    );
    return result;
}

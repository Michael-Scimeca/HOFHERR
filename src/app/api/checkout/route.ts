import Stripe from 'stripe';
import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { auth } from '@/auth';
import { decrementStock } from '@/lib/decrementStock';
import { sendEmail } from '@/lib/email';
import { buildOrderConfirmationEmail } from '@/lib/email-templates';
import { getBaseUrl } from '@/lib/getBaseUrl';
import { staffPurchaseBlocked } from '@/lib/staffPurchaseGuard';
import { rateLimited } from '@/lib/rateLimit';
import { splitOrderSummaryMeta } from '@/lib/orderSummaryMeta';
import { buildOrderConfirmedSmsLive, sendOrderSms } from '@/lib/sms';
import { recordMarketingOptIn } from '@/lib/marketingConsent';
import {
    WEIGHT_TOLERANCE,
    buildCardConsentText,
    capOrderMaxTotal,
    estimateStandardLb,
    getDepositSummary,
    isWeightedPrice,
    round2,
} from '@/app/online-orders/storefrontData';
import { computeMaxTax, computeOrderTax, formatTaxRate, getTaxCategory, type TaxCategory } from '@/lib/tax';
import { isOrderableOnline, priceKey, resolveServerPrices, samePrice } from '@/lib/serverPrices';
import { evaluatePromoCode, type PromoCodeRecord } from '@/lib/promoCodes';

type CartItem = { name: string; price: string; qty: number; note?: string };

/** Parse "$42.99/lb", "$12.99" → cents */
function parsePriceCents(price: string): number | null {
    const match = price.match(/\$(\d+(?:\.\d+)?)/);
    if (!match) return null;
    return Math.round(parseFloat(match[1]) * 100);
}

/** Validate & sanitize a string input */
function sanitize(s: unknown, max = 200): string {
    if (typeof s !== 'string') return '';
    return s.trim().slice(0, max);
}

export async function POST(req: Request) {
    // ── Origin check (basic CSRF guard) ──────────────────────────────────────
    const origin = req.headers.get('origin') ?? '';
    const baseUrl = getBaseUrl(req);
    if (origin && !origin.startsWith(baseUrl) && !origin.startsWith('http://localhost')) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const staffBlock = await staffPurchaseBlocked();
    if (staffBlock) return staffBlock;

    // ── Rate limit checkout attempts (20 per 10 min per IP — blocks card-testing bots) ──
    if (await rateLimited(req, 'checkout', 20, 10 * 60 * 1000)) {
        return NextResponse.json(
            { error: 'Too many checkout attempts. Please wait a few minutes and try again.' },
            { status: 429 }
        );
    }

    try {
        const body = await req.json();

        // ── Validate body shape ───────────────────────────────────────────────
        const rawItems = body?.items;
        const contact = body?.contact;
        const orderNote = sanitize(body?.orderNote, 500);
        const substitutionPreference =
            body?.substitutionPreference === 'butcher_choice' || body?.substitutionPreference === 'no_sub'
                ? body.substitutionPreference
                : 'contact';
        const customerId = body?.customerId;
        const giftCardCodeInput = sanitize(body?.giftCardCode, 40).toUpperCase();
        const promoCodeInput = sanitize(body?.promoCode, 40).toUpperCase();
        const storeId = sanitize(body?.storeId) || 'butcher'; // 'butcher' or 'depot'
        const paymentMethod = body?.paymentMethod || 'stripe';
        const useEmbedded = body?.embedded === true;
        const usePaymentElement = body?.paymentElement === true;
        const tipAmount = typeof body?.tipAmount === 'number' ? Math.max(0, Math.round(body.tipAmount * 100)) : 0; // in cents

        if (!Array.isArray(rawItems) || rawItems.length === 0) {
            return NextResponse.json({ error: 'Cart is empty' }, { status: 400 });
        }
        if (rawItems.length > 50) {
            return NextResponse.json({ error: 'Too many items in cart' }, { status: 400 });
        }

        // Validate contact — require name + at least one of email or phone
        const name = sanitize(contact?.name);
        const email = sanitize(contact?.email, 254);
        const phone = sanitize(contact?.phone, 20);
        const pickup = sanitize(contact?.pickup);
        const phoneDigits = phone.replace(/\D/g, '');
        if (!name || phoneDigits.length < 10) {
            return NextResponse.json(
                { error: 'A valid 10-digit mobile number is required for pickup updates.' },
                { status: 400 }
            );
        }

        // Auto-save phone number to signed-in OAuth/customer profile if not yet saved
        try {
            const session = await auth();
            const sessionEmail = session?.user?.email?.toLowerCase().trim();
            if (sessionEmail) {
                const existingCustomer = await adminClient.fetch(
                    `*[_type == "customer" && lower(email) == $email][0]{ _id, phone }`,
                    { email: sessionEmail }
                );
                if (existingCustomer?._id && !existingCustomer.phone) {
                    await adminClient.patch(existingCustomer._id).set({ phone }).commit();
                }
            }
        } catch (err) {
            console.error('[checkout] Auto-save phone failed:', err);
        }

        // ── Server-side price validation ──────────────────────────────────────
        // Every price is looked up on the server (product database first, then the site's built-in
        // lists). A price sent by the browser is NEVER used to charge anyone.
        const cleaned: { name: string; qty: number; note: string; clientPrice: string }[] = [];
        for (const raw of rawItems) {
            const itemName = sanitize(raw?.name);
            if (!itemName) continue;
            cleaned.push({
                name: itemName,
                qty: Math.max(1, Math.min(99, parseInt(raw?.qty) || 1)),
                note: sanitize(raw?.note, 200),
                clientPrice: sanitize(raw?.price, 30),
            });
        }
        const serverPrices = await resolveServerPrices(cleaned.map(c => c.name));

        const items: CartItem[] = [];
        const unavailable: string[] = [];
        const priceUpdates: { name: string; price: string }[] = [];
        for (const c of cleaned) {
            const found = serverPrices.get(priceKey(c.name));
            if (!found || !isOrderableOnline(found.price)) {
                unavailable.push(c.name);
                continue;
            }
            if (!samePrice(found.price, c.clientPrice)) {
                priceUpdates.push({ name: c.name, price: found.price });
            }
            items.push({ name: c.name, price: found.price, qty: c.qty, note: c.note });
        }

        if (unavailable.length > 0) {
            return NextResponse.json(
                {
                    error: `${unavailable.join(', ')} can’t be ordered online right now. Please remove ${unavailable.length === 1 ? 'it' : 'them'} from your cart, or call (847) 441-MEAT and we’ll take care of you.`,
                    unavailable,
                },
                { status: 400 }
            );
        }
        // The customer agreed to totals built from the prices on their screen. If any price has
        // changed since they added it, stop and show them the current price before charging anything.
        if (priceUpdates.length > 0) {
            return NextResponse.json(
                {
                    error: `A price changed since you added ${priceUpdates.length === 1 ? 'an item' : 'some items'} to your cart: ${priceUpdates.map(u => `${u.name} is now ${u.price}`).join('; ')}. We’ve updated your cart — please review the new total and place your order again.`,
                    priceUpdates,
                },
                { status: 409 }
            );
        }

        if (items.length === 0) {
            return NextResponse.json({ error: 'No valid items in cart' }, { status: 400 });
        }

        // ── Build Stripe line items ───────────────────────────────────────────
        const estimateItemLineDollars = (item: { name: string; price: string; qty: number }) => {
            const cents = parsePriceCents(item.price) || 0;
            const unit = cents / 100;
            if (!isWeightedPrice(item.price)) return round2(unit * item.qty);
            return round2(unit * estimateStandardLb(item.name) * item.qty);
        };

        const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = items.map(item => {
            const cents = parsePriceCents(item.price);
            const isPerLb = isWeightedPrice(item.price);
            const stdLb = isPerLb ? estimateStandardLb(item.name) : 1;
            const isVariable = cents === null;
            const unitCentsForStripe = isVariable
                ? 100
                : Math.round(((cents ?? 100) * stdLb));
            return {
                price_data: {
                    currency: 'usd',
                    product_data: {
                        name: item.name,
                        description: [
                            item.price,
                            isPerLb ? `Est. ${stdLb} lb each — final weight confirmed at pickup` : undefined,
                            item.note ? `Note: ${item.note}` : undefined,
                        ].filter(Boolean).join(' · '),
                    },
                    unit_amount: unitCentsForStripe,
                },
                quantity: item.qty,
            };
        });

        // ── Totals & Tax Logic ───────────────────────────────────────────────
        const subtotalDollarsCalc = round2(items.reduce((s, i) => s + estimateItemLineDollars(i), 0));
        const subtotalCents = Math.round(subtotalDollarsCalc * 100);
        const discountedSubtotal = subtotalCents;
        // Illinois sales tax is per item and per pickup location: qualifying groceries vs
        // prepared/hot food, drinks, catering and merchandise (see src/lib/tax.ts). The server
        // classifies every line itself — nothing tax-related is trusted from the client.
        // This is an ESTIMATE shown at checkout; the tax actually charged is recalculated on the
        // final weighed total at pickup.
        // A product's tax category can be set explicitly in the CMS (e.g. a rotisserie chicken sold hot
        // vs cold); otherwise it is decided from the product name.
        const cmsTaxCategories: Record<string, TaxCategory> = {};
        const cmsDescriptions: Record<string, string> = {};
        try {
            const rows = await adminClient.fetch<{ name: string; taxCategory?: string; description?: string }[]>(
                `*[_type == "product" && name in $names]{ name, taxCategory, description }`,
                { names: items.map(i => i.name) }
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
            console.error('[checkout] Product metadata lookup failed (falling back to name rules):', err);
        }
        const getItemEstLb = (item: { name: string; price: string }) =>
            isWeightedPrice(item.price) ? estimateStandardLb(item.name, cmsDescriptions[item.name]) : 1;
        const estimateItemDollarsWithDesc = (item: { name: string; price: string; qty: number }) => {
            const unitCents = parsePriceCents(item.price) || 0;
            const unit = unitCents / 100;
            if (!isWeightedPrice(item.price)) return round2(unit * item.qty);
            return round2(unit * getItemEstLb(item) * item.qty);
        };
        const taxBreakdown = computeOrderTax(
            items.map(i => ({
                name: i.name,
                amount: estimateItemDollarsWithDesc(i),
                taxCategory: cmsTaxCategories[i.name],
            })),
            storeId
        );
        const taxCents = Math.round(taxBreakdown.tax * 100);

        // ── Optional Server-Validated Promo / Coupon Code ──
        let validatedPromoCode: string | null = null;
        let promoDiscountCents = 0;
        let promoDocId: string | null = null;
        const rawSubtotalCentsForPromo = Math.round(
            round2(items.reduce((s, item) => s + estimateItemDollarsWithDesc(item), 0)) * 100
        );
        if (promoCodeInput) {
            const promoDoc = await adminClient
                .fetch<PromoCodeRecord | null>(
                    `*[_type == "promoCode" && upper(code) == $code][0]{
                        _id, code, label, discountType, value, valueCents, minOrderCents, maxUses, usedCount, expiresAt, active
                    }`,
                    { code: promoCodeInput }
                )
                .catch(() => null);
            const promoCheck = evaluatePromoCode(promoDoc, rawSubtotalCentsForPromo);
            if (promoCheck.ok && promoCheck.discountCents > 0) {
                validatedPromoCode = promoCheck.code || promoCodeInput;
                promoDiscountCents = promoCheck.discountCents;
                promoDocId = promoDoc?._id ?? null;
            }
        }

        // ── Optional Server-Validated Gift Card Redemption ──
        let validatedGiftCardCode: string | null = null;
        let giftCardAppliedCents = 0;
        let giftCardDocId: string | null = null;
        let giftCardRemainingAfterCents = 0;

        if (giftCardCodeInput) {
            const gc = await adminClient.fetch<{
                _id: string;
                code: string;
                balanceCents?: number;
                balance?: number;
                active?: boolean;
            } | null>(
                `*[_type == "giftCard" && upper(code) == $code][0]{ _id, code, balanceCents, balance, active }`,
                { code: giftCardCodeInput }
            );
            // Paid gift cards never expire under Federal CARD Act & Illinois 815 ILCS 505/2SS.
            // Sales tax is computed on the item subtotal above, BEFORE the gift card is applied: a gift card is a
            // form of payment, not a discount (taxed at redemption, not at gift card purchase).
            if (gc && gc.active !== false) {
                const availCents =
                    typeof gc.balanceCents === 'number'
                        ? Math.max(0, Math.round(gc.balanceCents))
                        : typeof gc.balance === 'number'
                          ? Math.max(0, Math.round(gc.balance * 100))
                          : 0;
                const preGiftTotal = discountedSubtotal + taxCents + tipAmount;
                giftCardAppliedCents = Math.min(availCents, preGiftTotal);
                if (giftCardAppliedCents > 0) {
                    validatedGiftCardCode = gc.code || giftCardCodeInput;
                    giftCardDocId = gc._id;
                    giftCardRemainingAfterCents = Math.max(0, availCents - giftCardAppliedCents);
                    lineItems.push({
                        price_data: {
                            currency: 'usd',
                            product_data: {
                                name: `Gift Card (${validatedGiftCardCode})`,
                            },
                            unit_amount: -giftCardAppliedCents,
                        },
                        quantity: 1,
                    });
                }
            }
        }

        // ── Authoritative Counter Credit / Deposit & Max Cap Proof of Consent ──
        const subtotalDollars = round2(items.reduce((s, item) => s + estimateItemDollarsWithDesc(item), 0));
        const serverDiscountedSubtotalCents = Math.max(
            0,
            Math.round(subtotalDollars * 100) - (subtotalCents - discountedSubtotal) - promoDiscountCents
        );
        const totalCents = Math.max(0, serverDiscountedSubtotalCents + taxCents + tipAmount - giftCardAppliedCents);
        const estimatedTotalDollars = round2((serverDiscountedSubtotalCents + taxCents) / 100);
        const rawMaxSubtotalDollars = round2(
            items.reduce((s, item) => {
                const unitCents = parsePriceCents(item.price) || 0;
                const unit = unitCents / 100;
                if (!isWeightedPrice(item.price)) return s + unit * item.qty;
                const lb = getItemEstLb(item);
                return s + unit * lb * item.qty * (1 + WEIGHT_TOLERANCE);
            }, 0)
        );
        const maxSubtotalCappedDollars = capOrderMaxTotal(subtotalDollars, rawMaxSubtotalDollars);
        const maxTotalCappedDollars = round2(
            maxSubtotalCappedDollars +
                computeMaxTax(
                    taxBreakdown,
                    subtotalDollars,
                    maxSubtotalCappedDollars,
                    items
                        .filter(i => isWeightedPrice(i.price))
                        .map(i => ({ name: i.name, taxCategory: cmsTaxCategories[i.name] }))
                )
        );
        const depositSummary = getDepositSummary(subtotalDollars);
        const rawConsent = body?.consent && typeof body.consent === 'object' ? body.consent : null;
        const parsedAgreedAt =
            typeof rawConsent?.agreedAt === 'string' && !Number.isNaN(Date.parse(rawConsent.agreedAt))
                ? new Date(rawConsent.agreedAt).toISOString()
                : new Date().toISOString();
        const fallbackConsentText =
            paymentMethod === 'instore'
                ? `Pay at Store · Final total based on exact scale weight at pickup (est. $${estimatedTotalDollars.toFixed(2)}, max $${maxTotalCappedDollars.toFixed(2)}).`
                : buildCardConsentText(depositSummary.deposit, `$${maxTotalCappedDollars.toFixed(2)}`);
        const clientIp =
            req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
            req.headers.get('x-real-ip')?.trim() ||
            'unknown';
        const consentRecord = {
            agreedAt: parsedAgreedAt,
            ipAddress: clientIp.slice(0, 64),
            policyVersion: 'cof-2026-12-07',
            policyUrl: '/card-on-file-policy',
            checkboxText: sanitize(rawConsent?.checkboxText, 480) || fallbackConsentText,
            depositAmount: paymentMethod === 'instore' ? 0 : depositSummary.deposit,
            maxTotalCapped: maxTotalCappedDollars,
            estimatedTotal: estimatedTotalDollars,
            paymentMethod,
        };

        if (giftCardDocId && giftCardAppliedCents > 0) {
            await adminClient
                .patch(giftCardDocId)
                .set({
                    balanceCents: giftCardRemainingAfterCents,
                    balance: Number((giftCardRemainingAfterCents / 100).toFixed(2)),
                })
                .commit()
                .catch((err) => console.error('[Checkout] Gift card balance patch failed:', err));
        }

        for (const bucket of taxBreakdown.buckets) {
            const bucketCents = Math.round(bucket.tax * 100);
            if (bucketCents <= 0) continue;
            lineItems.push({
                price_data: {
                    currency: 'usd',
                    product_data: {
                        name: `Estimated ${bucket.label}`,
                    },
                    unit_amount: bucketCents,
                },
                quantity: 1,
            });
        }

        // Add tip as a line item if present
        if (tipAmount > 0) {
            lineItems.push({
                price_data: {
                    currency: 'usd',
                    product_data: {
                        name: 'Tip for the Team 💝',
                    },
                    unit_amount: tipAmount,
                },
                quantity: 1,
            });
        }

        // ── Order summary for metadata ────────────────────────────────────────
        const orderSummary = items.map(i =>
            `${i.name} x${i.qty} (${i.price})${i.note ? ` [${i.note}]` : ''}`
        ).join(', ');

        // ── Handle In-Store Payment ───────────────────────────────────────────
        if (paymentMethod === 'instore') {
            const orderNumber = Math.floor(0x10000000 + Math.random() * 0xEFFFFFFF).toString(16).toUpperCase();
            const orderDoc: { _type: string; [k: string]: unknown } = {
                _type: 'order',
                orderNumber,
                total: totalCents,
                status: 'pending', // Pending means pay at pickup
                items: items.map(i => ({
                    name: i.name,
                    qty: i.qty,
                    price: i.price,
                    note: i.note || '',
                    taxCategory: getTaxCategory({ name: i.name, taxCategory: cmsTaxCategories[i.name] }, storeId),
                    ...(isWeightedPrice(i.price) ? { estLb: getItemEstLb(i) } : {}),
                })),
                consent: consentRecord,
                createdAt: new Date().toISOString(),
                metadata: {
                    customer_name: name,
                    customer_email: email,
                    customer_phone: phone,
                    pickup_time: pickup,
                    store_id: storeId,
                    sms_marketing_opt_in: body.smsMarketingOptIn === true ? 'true' : 'false',
                    email_marketing_opt_in: body.emailMarketingOptIn === true ? 'true' : 'false',
                    ...(validatedPromoCode
                        ? { promo_code: validatedPromoCode, promo_discount: (promoDiscountCents / 100).toFixed(2) }
                        : {}),
                    substitution_preference: substitutionPreference,
                    order_note: orderNote.slice(0, 500),
                    tip_amount: (tipAmount / 100).toFixed(2),
                    tax_amount: (taxCents / 100).toFixed(2),
                    tax_grocery_amount: taxBreakdown.groceryTax.toFixed(2),
                    tax_grocery_rate: formatTaxRate(taxBreakdown.groceryRate),
                    tax_general_amount: taxBreakdown.generalTax.toFixed(2),
                    tax_general_rate: formatTaxRate(taxBreakdown.generalRate),
                    tax_store: taxBreakdown.store,
                }
            };

            if (customerId && typeof customerId === 'string') {
                const existingCustomerId = await adminClient
                    .fetch<string | null>(`*[_type == "customer" && _id == $id][0]._id`, { id: customerId })
                    .catch(() => null);
                if (existingCustomerId) {
                    orderDoc.customer = {
                        _type: 'reference',
                        _ref: existingCustomerId,
                    };
                }
            }

            try {
                await adminClient.create(orderDoc);
                console.log('[Checkout] Instore order saved to Sanity:', orderNumber);
            } catch (err) {
                console.error('[Checkout] Sanity sync failed for instore order:', err);
                return NextResponse.json({ error: 'Failed to save order to database' }, { status: 500 });
            }

            // ── Auto-decrement stock for in-store orders (awaited for serverless) ──
            await decrementStock(items.map(i => ({ name: i.name, qty: i.qty })))
                .then(r => console.log(`[Checkout] Stock decremented: ${r.updated} products`))
                .catch(err => console.error('[Checkout] Stock decrement error:', err));

            // ── Send Order Confirmed Email + Text Message ──
            const notifyTasks: Promise<unknown>[] = [];
            if (email) {
                const { subject, html, text } = buildOrderConfirmationEmail({
                    orderNumber,
                    contact: { name, email, phone, pickup },
                    items: items.map(i => ({
                        ...i,
                        taxCategory: getTaxCategory({ name: i.name, taxCategory: cmsTaxCategories[i.name] }, storeId),
                        ...(isWeightedPrice(i.price) ? { estLb: getItemEstLb(i) } : {}),
                    })),
                    orderNote,
                    tipAmount: tipAmount / 100,
                    depositAmount: 0,
                    storeId,
                    baseUrl,
                });
                notifyTasks.push(
                    sendEmail({ to: email, subject, html, text }).catch((err) =>
                        console.error('[Checkout] Confirmation email failed:', err)
                    )
                );
            }
            if (phone) {
                const smsBody = await buildOrderConfirmedSmsLive({
                    orderNumber,
                    customerName: name,
                    storeId,
                    pickupTime: pickup,
                    totalFormatted: `$${(totalCents / 100).toFixed(2)}`,
                    payAtStore: true,
                });
                notifyTasks.push(
                    sendOrderSms(phone, smsBody).catch((err) =>
                        console.error('[Checkout] Confirmation SMS failed:', err)
                    )
                );
            }
            // Increment promo code redemption count when applied
            if (promoDocId) {
                notifyTasks.push(
                    adminClient
                        .patch(promoDocId)
                        .setIfMissing({ usedCount: 0 })
                        .inc({ usedCount: 1 })
                        .commit()
                        .catch(err => console.error('[Checkout] Promo count increment failed:', err))
                );
            }
            // ── Record explicit separate marketing opt-ins (only if unchecked boxes were ticked) ──
            if (body.smsMarketingOptIn === true || body.emailMarketingOptIn === true) {
                notifyTasks.push(
                    recordMarketingOptIn({
                        email,
                        phone,
                        name,
                        smsOptIn: body.smsMarketingOptIn === true,
                        emailOptIn: body.emailMarketingOptIn === true,
                        source: 'online-checkout-instore',
                        ip: consentRecord.ipAddress,
                    })
                );
            }
            if (notifyTasks.length > 0) {
                await Promise.all(notifyTasks);
            }

            // Return false URL to direct client to success page immediately
            return NextResponse.json({ url: false, orderNumber });
        }

        // ── Online card checkout requires processor key ───────────────────────
        const stripeKey = process.env.STRIPE_SECRET_KEY;
        if (!stripeKey) {
            return NextResponse.json(
                { error: 'Online card checkout is not configured yet. Please choose Pay at Store or add live payment keys.' },
                { status: 503 }
            );
        }
        const stripe = new Stripe(stripeKey);
        const redirectBase =
            origin && origin.startsWith('http://localhost') ? origin : baseUrl;

        const sessionMetadata: Record<string, string> = {
            customer_name: name,
            customer_email: email,
            customer_phone: phone,
            pickup_time: pickup,
            customer_id: customerId || '',
            store_id: storeId,
            sms_marketing_opt_in: body.smsMarketingOptIn === true ? 'true' : 'false',
            email_marketing_opt_in: body.emailMarketingOptIn === true ? 'true' : 'false',
            ...(validatedPromoCode
                ? { promo_code: validatedPromoCode, promo_discount: (promoDiscountCents / 100).toFixed(2) }
                : {}),
            substitution_preference: substitutionPreference,
            tax_amount: (taxCents / 100).toFixed(2),
            tax_grocery_amount: taxBreakdown.groceryTax.toFixed(2),
            tax_grocery_rate: formatTaxRate(taxBreakdown.groceryRate),
            tax_general_amount: taxBreakdown.generalTax.toFixed(2),
            tax_general_rate: formatTaxRate(taxBreakdown.generalRate),
            tax_store: taxBreakdown.store,
            tip_amount: (tipAmount / 100).toFixed(2),
            total_amount: (totalCents / 100).toFixed(2),
            order_note: orderNote.slice(0, 500),
            ...splitOrderSummaryMeta(orderSummary),
            consent_agreed_at: consentRecord.agreedAt,
            consent_ip: consentRecord.ipAddress,
            consent_policy_version: consentRecord.policyVersion,
            consent_text: consentRecord.checkboxText.slice(0, 500),
            deposit_amount: consentRecord.depositAmount.toFixed(2),
            // Matches the Terms: the Butcher Counter Credit is an untaxed prepayment and sales tax is
            // calculated and collected on the final weighed total at pickup. (Have the shop's accountant
            // confirm in which period the deposit is reported — 86 Ill. Adm. Code 130.430.)
            tax_timing: 'at_pickup_on_final_weight',
            max_total_capped: consentRecord.maxTotalCapped.toFixed(2),
            estimated_total: consentRecord.estimatedTotal.toFixed(2),
        };

        if (body.smsMarketingOptIn === true || body.emailMarketingOptIn === true) {
            await recordMarketingOptIn({
                email,
                phone,
                name,
                smsOptIn: body.smsMarketingOptIn === true,
                emailOptIn: body.emailMarketingOptIn === true,
                source: 'online-checkout-stripe',
                ip: consentRecord.ipAddress,
            });
        }

        const fullStructuredItems = items.map((i, idx) => ({
            _key: `item-${idx}`,
            name: i.name,
            qty: i.qty,
            price: i.price,
            note: i.note || '',
            taxCategory: getTaxCategory({ name: i.name, taxCategory: cmsTaxCategories[i.name] }, storeId),
            ...(isWeightedPrice(i.price) ? { estLb: getItemEstLb(i) } : {}),
        }));
        // Persist the complete item list in Sanity keyed by Stripe ID so orders with 15–50 items
        // are never truncated by Stripe's 500-character metadata limit.
        const saveCheckoutPayload = async (stripeObjId: string) => {
            try {
                await adminClient.createOrReplace({
                    _id: `checkout-payload-${stripeObjId}`,
                    _type: 'checkoutPayload',
                    stripeId: stripeObjId,
                    storeId,
                    items: fullStructuredItems,
                    createdAt: new Date().toISOString(),
                });
            } catch (err) {
                console.error('[Checkout] Failed to persist full checkout payload:', err);
            }
        };

        // ── Dark-themed in-page Stripe PaymentElement (Pre-Auth Hold <=5d / Deposit >5d) ──
        if (usePaymentElement) {
            const stripeCustomer = await stripe.customers.create({
                name: name || undefined,
                email: email || undefined,
                phone: phone || undefined,
                metadata: { customer_id: customerId || '', store_id: storeId },
            });

            // Use Stripe manual-capture pre-authorization hold for pickups within 4 days
            // (Visa MIT holds expire around 5 days, so pickups >4 days out switch to an
            // upfront order deposit or saved card to keep a safe 24h+ margin before expiry).
            const isWithinHoldWindow = (() => {
                const iso = typeof contact?.pickupIsoDate === 'string' ? contact.pickupIsoDate.trim() : '';
                if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
                    const pickupMs = Date.parse(`${iso}T12:00:00Z`);
                    if (!Number.isNaN(pickupMs)) {
                        const diffDays = (pickupMs - Date.now()) / (1000 * 60 * 60 * 24);
                        return diffDays <= 4.5;
                    }
                }
                const raw = String(pickup || '').trim();
                if (!raw || /asap|today|tomorrow/i.test(raw)) return true;
                const monthDay = raw.match(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})/i);
                if (monthDay) {
                    const nowDate = new Date();
                    let year = nowDate.getUTCFullYear();
                    let candidate = Date.parse(`${monthDay[1]} ${monthDay[2]}, ${year} 12:00:00 UTC`);
                    if (!Number.isNaN(candidate) && candidate < Date.now() - 180 * 86400 * 1000) {
                        year += 1;
                        candidate = Date.parse(`${monthDay[1]} ${monthDay[2]}, ${year} 12:00:00 UTC`);
                    }
                    if (!Number.isNaN(candidate)) {
                        const diffDays = (candidate - Date.now()) / (1000 * 60 * 60 * 24);
                        return diffDays <= 4.5;
                    }
                }
                return true;
            })();

            const descriptorSuffix = storeId === 'depot' ? 'HOFHERR DEPOT' : 'HOFHERR MEAT';
            const holdCents = Math.round(consentRecord.maxTotalCapped * 100);
            // All $50+ orders charge the flat Order Deposit ($20/$40/$75/$100) + vault card off-session.
            // Orders under $50 place a temporary manual-capture hold (<=4d) or SetupIntent (5+d).
            if (!depositSummary.hasDeposit && isWithinHoldWindow && holdCents >= 50) {
                const pi = await stripe.paymentIntents.create({
                    amount: holdCents,
                    currency: 'usd',
                    customer: stripeCustomer.id,
                    capture_method: 'manual',
                    setup_future_usage: 'off_session',
                    statement_descriptor_suffix: descriptorSuffix,
                    automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
                    receipt_email: email || undefined,
                    description: `Hofherr Meat Co. Pickup Hold (Max $${consentRecord.maxTotalCapped.toFixed(2)}) — ${name}`,
                    metadata: {
                        ...sessionMetadata,
                        payment_flow: 'manual_capture_hold',
                        hold_amount: consentRecord.maxTotalCapped.toFixed(2),
                        deposit_amount: '0.00',
                    },
                });
                await saveCheckoutPayload(pi.id);
                return NextResponse.json({
                    clientSecret: pi.client_secret,
                    intentId: pi.id,
                    intentType: 'payment',
                    paymentFlow: 'manual_capture_hold',
                    holdAmount: consentRecord.maxTotalCapped,
                    depositAmount: 0,
                });
            }

            if (depositSummary.hasDeposit) {
                const pi = await stripe.paymentIntents.create({
                    amount: Math.round(depositSummary.deposit * 100),
                    currency: 'usd',
                    customer: stripeCustomer.id,
                    setup_future_usage: 'off_session',
                    statement_descriptor_suffix: descriptorSuffix,
                    automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
                    receipt_email: email || undefined,
                    description: `Hofherr Meat Co. Order Deposit ($${depositSummary.deposit}) — ${name}`,
                    metadata: sessionMetadata,
                });
                await saveCheckoutPayload(pi.id);
                return NextResponse.json({
                    clientSecret: pi.client_secret,
                    intentId: pi.id,
                    intentType: 'payment',
                    depositAmount: depositSummary.deposit,
                });
            }

            const si = await stripe.setupIntents.create({
                customer: stripeCustomer.id,
                usage: 'off_session',
                automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
                description: `Hofherr Meat Co. Card Save ($0 Today) — ${name}`,
                metadata: sessionMetadata,
            });
            await saveCheckoutPayload(si.id);
            return NextResponse.json({
                clientSecret: si.client_secret,
                intentId: si.id,
                intentType: 'setup',
                depositAmount: 0,
            });
        }

        // ── Create Stripe session: flat Butcher Counter Credit ($50+) or $0 card-save (<$50) ──
        const redirectFields: Partial<Stripe.Checkout.SessionCreateParams> = useEmbedded
            ? {
                  ui_mode: 'embedded',
                  return_url: `${redirectBase}/order/success?session_id={CHECKOUT_SESSION_ID}`,
              }
            : {
                  success_url: `${redirectBase}/order/success?session_id={CHECKOUT_SESSION_ID}`,
                  cancel_url: `${redirectBase}/checkout`,
              };

        const sessionParams: Stripe.Checkout.SessionCreateParams = depositSummary.hasDeposit
            ? {
                  mode: 'payment',
                  line_items: [
                      {
                          price_data: {
                              currency: 'usd',
                              product_data: {
                                  name: `Hofherr Meat Co. Order Deposit ($${depositSummary.deposit})`,
                                  description: [
                                      `100% applied to your pickup ticket (${depositSummary.tier.label})`,
                                      `Est. total $${estimatedTotalDollars.toFixed(2)} (max $${maxTotalCappedDollars.toFixed(2)})`,
                                      `Items: ${orderSummary.slice(0, 260)}`,
                                  ].join(' · '),
                              },
                              unit_amount: Math.round(depositSummary.deposit * 100),
                          },
                          quantity: 1,
                      },
                  ],
                  customer_email: email || undefined,
                  customer_creation: 'always',
                  payment_intent_data: {
                      setup_future_usage: 'off_session',
                      receipt_email: email || undefined,
                      description: `Hofherr Meat Co. Butcher Counter Credit — ${name}`,
                  },
                  phone_number_collection: { enabled: true },
                  custom_fields: [
                      {
                          key: 'pickup_notes',
                          label: { type: 'custom', custom: 'Pickup Notes / Special Instructions' },
                          type: 'text',
                          optional: true,
                      },
                  ],
                  metadata: sessionMetadata,
                  ...redirectFields,
              }
            : {
                  mode: 'setup',
                  currency: 'usd',
                  customer_email: email || undefined,
                  customer_creation: 'always',
                  // No phone_number_collection or custom_fields here: Stripe only allows them in
                  // payment/subscription mode. The phone comes from the customer's account
                  // (metadata.customer_phone) and pickup notes from metadata.order_note.
                  metadata: sessionMetadata,
                  ...redirectFields,
              };

        const session = await stripe.checkout.sessions.create(sessionParams);
        await saveCheckoutPayload(session.id);

        if (useEmbedded) {
            return NextResponse.json({
                clientSecret: session.client_secret,
                sessionId: session.id,
            });
        }

        return NextResponse.json({ url: session.url });

    } catch (err) {
        console.error('Stripe checkout error:', err);
        const message = err instanceof Error ? err.message : 'Unknown error';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}

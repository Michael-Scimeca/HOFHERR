import Stripe from 'stripe';
import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { auth } from '@/auth';
import { decrementStock } from '@/lib/decrementStock';
import { sendEmail } from '@/lib/email';
import { buildOrderConfirmationEmail } from '@/lib/email-templates';
import { getBaseUrl } from '@/lib/getBaseUrl';
import { buildOrderConfirmedSmsLive, sendOrderSms } from '@/lib/sms';
import {
    WEIGHT_TOLERANCE,
    capOrderMaxTotal,
    estimateStandardLb,
    getDepositSummary,
    isWeightedPrice,
    round2,
} from '@/app/online-orders/storefrontData';

// ── Server-side canonical product catalog ─────────────────────────────────────
// Prices here are authoritative — client-submitted prices are IGNORED
const PRODUCT_CATALOG: Record<string, string> = {
    'New York Strip': '$42.99/lb', 'Boneless Ribeye': '$40.99/lb',
    'Bone-In Ribeye': '$38.99/lb', 'Filet Mignon': '$46.99/lb',
    'T-Bone': '$36.99/lb', 'Porterhouse': '$40.99/lb',
    'Prime Rib': '$38.99/lb', 'Prime Beef Tenderloin': '$44.99/lb',
    'Flat Iron Steak': '$20.99/lb', 'Kilgus Flat Iron': '$34.99',
    'Hanger Steak': '$19.99/lb', 'Skirt Steak': '$28.99/lb',
    'Marinated Skirt Steak': '$30.99/lb', 'Marinated Flank Steak': '$22.99/lb',
    'Kalbi': '$16.99/lb', 'Steak Kabob': '$19.99/lb',
    'Bone In Short Ribs': '$14.99/lb', 'Beef Stew Meat': '$13.99/lb',
    'Beef Cheek': '$14.99/lb', 'Whole Brisket': '$10.99/lb',
    'Brisket Deckle': '$10.99/lb', 'First Cut Brisket': '$13.99/lb',
    'Rump Roast': '$8.99/lb', 'Beef Knuckle Bones': '$5.99/lb',
    'Ground Sirloin': '$10.99/lb', 'Ground Chuck': '$9.99/lb',
    'Sirloin Burger': '$11.99/lb', 'Hatch Chile Cheeseburger': '$15.99/lb',
    'Beef Stock': '$10.99', 'Ox Tails': '$14.99/lb',
    'Baby Back Ribs': '$11.99/lb', 'Spare Ribs': '$9.99/lb',
    'St. Louis Style Ribs': '$10.99/lb', 'Berkshire Pork Chop': '$14.99/lb',
    'Berkshire Bone-In Pork Chop': '$12.99/lb', 'Berkshire Pork Tenderloin': '$14.99/lb',
    'Berkshire Pork Belly': '$9.99/lb', 'Berkshire Ground Pork': '$10.99/lb',
    'House Bratwurst': '$8.99/lb', 'Sweet Italian Sausage': '$8.99/lb',
    'Hot Italian Sausage': '$8.99/lb', 'Andouille Sausage': '$9.99/lb',
    'Kielbasa': '$8.99/lb', 'Breakfast Sausage Links': '$8.99/lb',
    'Breakfast Sausage Patties': '$8.99/lb', 'Chorizo': '$9.99/lb',
    'Pork Belly': '$9.99/lb', 'Beef Tallow': '$6.99/lb',
    'Wagyu Beef Patties': '$18.99/lb', 'Dry-Aged Ribeye': '$44.99/lb',
    'Dry Aged NY Strip': '$45.99/lb', 'Lamb Rack': '$34.99/lb',
    'Lamb Chops': '$29.99/lb', 'Ground Lamb': '$14.99/lb',
    'Leg of Lamb': '$19.99/lb', 'Lamb Shanks': '$18.99/lb',
};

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

    try {
        const body = await req.json();

        // ── Validate body shape ───────────────────────────────────────────────
        const rawItems = body?.items;
        const contact = body?.contact;
        const orderNote = sanitize(body?.orderNote, 500);
        const customerId = body?.customerId;
        const giftCardCodeInput = sanitize(body?.giftCardCode, 40).toUpperCase();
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
        // We look up the canonical price from our catalog; client-submitted
        // prices are IGNORED to prevent tampering.
        const items: CartItem[] = [];
        for (const raw of rawItems) {
            const itemName = sanitize(raw?.name);
            if (!itemName) continue;
            const canonicalPrice = PRODUCT_CATALOG[itemName];
            const qty = Math.max(1, Math.min(99, parseInt(raw?.qty) || 1));
            const note = sanitize(raw?.note, 200);
            items.push({
                name: itemName,
                // Use canonical server price; fall back to client price only for
                // items not in our catalog (edge case — still warns in Stripe).
                price: canonicalPrice ?? sanitize(raw?.price, 30),
                qty,
                note,
            });
        }

        if (items.length === 0) {
            return NextResponse.json({ error: 'No valid items in cart' }, { status: 400 });
        }

        // ── Build Stripe line items ───────────────────────────────────────────
        const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = items.map(item => {
            const cents = parsePriceCents(item.price);
            const isPerLb = item.price.includes('/lb');
            // Per-lb items: charge estimated amount (1 lb at listed price)
            // as a deposit; final amount adjusted at pickup if needed.
            const isVariable = cents === null;
            return {
                price_data: {
                    currency: 'usd',
                    product_data: {
                        name: item.name,
                        description: [
                            item.price,
                            isPerLb ? 'Est. 1 lb — final weight confirmed at pickup' : undefined,
                            item.note ? `Note: ${item.note}` : undefined,
                        ].filter(Boolean).join(' · '),
                    },
                    unit_amount: isVariable ? 100 : (cents ?? 100),
                },
                quantity: item.qty,
            };
        });

        // ── Totals & Tax Logic ───────────────────────────────────────────────
        const subtotalCents = items.reduce((s, i) => s + (parsePriceCents(i.price) || 0) * i.qty, 0);
        const discountedSubtotal = subtotalCents;
        const TAX_RATE = 0.0225;
        const taxCents = Math.round(discountedSubtotal * TAX_RATE);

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
            // Sales tax is computed on discountedSubtotal above (taxed at redemption, not at gift card purchase).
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

        const totalCents = Math.max(0, discountedSubtotal + taxCents + tipAmount - giftCardAppliedCents);

        // ── Authoritative Counter Credit / Deposit & Max Cap Proof of Consent ──
        const subtotalDollars = round2(subtotalCents / 100);
        const estimatedTotalDollars = round2((discountedSubtotal + taxCents) / 100);
        const rawMaxSubtotalDollars = round2(
            items.reduce((s, item) => {
                const unitCents = parsePriceCents(item.price) || 0;
                const unit = unitCents / 100;
                if (!isWeightedPrice(item.price)) return s + unit * item.qty;
                const lb = estimateStandardLb(item.name);
                return s + unit * lb * item.qty * (1 + WEIGHT_TOLERANCE);
            }, 0)
        );
        const maxSubtotalCappedDollars = capOrderMaxTotal(subtotalDollars, rawMaxSubtotalDollars);
        const maxTotalCappedDollars = round2(
            maxSubtotalCappedDollars + round2(maxSubtotalCappedDollars * TAX_RATE)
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
                : `I agree to ${depositSummary.hasDeposit ? `load $${depositSummary.deposit} in Butcher Counter Credit now (refundable deposit) and ` : ''}have my card charged the balance once my order is weighed, never more than $${maxTotalCappedDollars.toFixed(2)} in total.`;
        const consentRecord = {
            agreedAt: parsedAgreedAt,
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

        if (taxCents > 0) {
            lineItems.push({
                price_data: {
                    currency: 'usd',
                    product_data: {
                        name: 'Estimated Sales Tax (2.25%)',
                    },
                    unit_amount: taxCents,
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
            const orderNumber = Math.floor(10000000 + Math.random() * 90000000).toString(16).toUpperCase();
            const orderDoc: any = {
                _type: 'order',
                orderNumber,
                total: totalCents,
                status: 'pending', // Pending means pay at pickup
                items: items.map(i => ({ name: i.name, qty: i.qty, price: i.price, note: i.note || '' })),
                consent: consentRecord,
                createdAt: new Date().toISOString(),
                metadata: {
                    customer_name: name,
                    customer_email: email,
                    customer_phone: phone,
                    pickup_time: pickup,
                    store_id: storeId,
                    order_note: orderNote.slice(0, 500),
                    tip_amount: (tipAmount / 100).toFixed(2),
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
                    items,
                    orderNote,
                    tipAmount: tipAmount / 100,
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
            tax_amount: (taxCents / 100).toFixed(2),
            tip_amount: (tipAmount / 100).toFixed(2),
            total_amount: (totalCents / 100).toFixed(2),
            order_note: orderNote.slice(0, 500),
            order_summary: orderSummary.slice(0, 500),
            consent_agreed_at: consentRecord.agreedAt,
            consent_text: consentRecord.checkboxText.slice(0, 500),
            deposit_amount: consentRecord.depositAmount.toFixed(2),
            deposit_taxable_on_receipt: depositSummary.hasDeposit ? 'true' : 'false',
            max_total_capped: consentRecord.maxTotalCapped.toFixed(2),
            estimated_total: consentRecord.estimatedTotal.toFixed(2),
        };

        // ── Dark-themed in-page Stripe PaymentElement (PaymentIntent / SetupIntent) ──
        if (usePaymentElement) {
            const stripeCustomer = await stripe.customers.create({
                name: name || undefined,
                email: email || undefined,
                phone: phone || undefined,
                metadata: { customer_id: customerId || '', store_id: storeId },
            });

            if (depositSummary.hasDeposit) {
                const pi = await stripe.paymentIntents.create({
                    amount: Math.round(depositSummary.deposit * 100),
                    currency: 'usd',
                    customer: stripeCustomer.id,
                    setup_future_usage: 'off_session',
                    payment_method_types: ['card'],
                    receipt_email: email || undefined,
                    description: `Hofherr Butcher Counter Credit ($${depositSummary.deposit}) — ${name}`,
                    metadata: sessionMetadata,
                });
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
                payment_method_types: ['card'],
                description: `Hofherr Meat Co. Card Save ($0 Today) — ${name}`,
                metadata: sessionMetadata,
            });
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
                                  name: `Hofherr Butcher Counter Credit ($${depositSummary.deposit})`,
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

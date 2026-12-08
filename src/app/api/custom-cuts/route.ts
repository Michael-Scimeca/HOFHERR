import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { sendEmail } from '@/lib/email';

function clean(raw: unknown, max: number): string {
    return typeof raw === 'string' ? raw.trim().slice(0, max) : '';
}

function esc(raw: string): string {
    return raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * POST /api/custom-cuts
 * Handles both:
 *   1. Custom-cut / dry-age special order requests (`kind: 'custom_cut'`)
 *   2. Wholesale / house account applications (`kind: 'wholesale'`)
 */
export async function POST(req: Request) {
    try {
        const body = await req.json();
        const kind = body?.kind === 'wholesale' ? 'wholesale' : 'custom_cut';
        const contactName = clean(body?.contactName, 80);
        const email = clean(body?.email, 120);
        const phone = clean(body?.phone, 40);

        if (!contactName || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return NextResponse.json({ error: 'Name and a valid email address are required.' }, { status: 400 });
        }

        const shopEmail = process.env.SHOP_ALERT_EMAIL || process.env.ADMIN_EMAIL || 'butcher@hofherrmeatco.com';
        const now = new Date().toISOString();

        if (kind === 'wholesale') {
            const businessName = clean(body?.businessName, 120);
            const businessType = clean(body?.businessType, 60) || 'Restaurant';
            const taxExemptId = clean(body?.taxExemptId, 60);
            const weeklyVolume = clean(body?.weeklyVolume, 60);
            const paymentTerms = clean(body?.paymentTerms, 40) || 'Net 15';
            const cutsNeeded = clean(body?.cutsNeeded, 500);

            if (!businessName) {
                return NextResponse.json({ error: 'Business name is required for wholesale accounts.' }, { status: 400 });
            }

            const doc = await adminClient.create({
                _type: 'wholesaleAccount',
                businessName,
                businessType,
                contactName,
                email,
                phone,
                taxExemptId,
                weeklyVolume,
                paymentTerms,
                cutsNeeded,
                status: 'pending_review',
                createdAt: now,
            });

            await Promise.all([
                sendEmail({
                    to: shopEmail,
                    subject: `New Wholesale / House Account Inquiry — ${businessName}`,
                    html: `<div style="font-family:system-ui,sans-serif;max-width:560px;padding:24px;background:#111;color:#f5f0e8;border-radius:10px;">
                        <h2 style="margin:0 0 12px;color:#fff;">Wholesale Account Inquiry: ${esc(businessName)}</h2>
                        <p><strong>Type:</strong> ${esc(businessType)} · <strong>Terms:</strong> ${esc(paymentTerms)}</p>
                        <p><strong>Contact:</strong> ${esc(contactName)} · ${esc(email)} · ${esc(phone || 'N/A')}</p>
                        ${taxExemptId ? `<p><strong>Resale / Tax-Exempt #:</strong> ${esc(taxExemptId)}</p>` : ''}
                        ${weeklyVolume ? `<p><strong>Est. Weekly Volume:</strong> ${esc(weeklyVolume)}</p>` : ''}
                        ${cutsNeeded ? `<p><strong>Cuts Needed:</strong> ${esc(cutsNeeded)}</p>` : ''}
                    </div>`,
                    text: `Wholesale Inquiry: ${businessName} (${businessType})\nContact: ${contactName} / ${email} / ${phone}\nTerms: ${paymentTerms}\nTax-Exempt: ${taxExemptId || 'None'}\nVolume: ${weeklyVolume || 'N/A'}\nCuts: ${cutsNeeded}`,
                }).catch(() => {}),
                sendEmail({
                    to: email,
                    subject: `Wholesale Inquiry Received — Hofherr Meat Co.`,
                    html: `<div style="font-family:system-ui,sans-serif;max-width:560px;padding:24px;background:#111;color:#f5f0e8;border-radius:10px;">
                        <h2 style="margin:0 0 12px;color:#fff;">We Got Your House Account Request</h2>
                        <p>Hi ${esc(contactName)}, thanks for reaching out on behalf of <strong>${esc(businessName)}</strong>. Sean and our wholesale team will review your cuts list and follow up within 1 business day with pricing and Stripe Net/ACH invoicing setup.</p>
                        <p style="color:#a3a3a3;font-size:12px;">Questions? Call (847) 441-MEAT · 300 Happ Rd, Northfield, IL 60093</p>
                    </div>`,
                    text: `Hi ${contactName}, we received your wholesale/house account request for ${businessName}. Our team will follow up within 1 business day. — Hofherr Meat Co. (847) 441-MEAT`,
                }).catch(() => {}),
            ]);

            return NextResponse.json({ success: true, id: doc._id });
        }

        // Custom-cut / dry-age special order
        const cutName = clean(body?.cutName, 100);
        const thickness = clean(body?.thickness, 60);
        const trimStyle = clean(body?.trimStyle, 80);
        const dryAge = clean(body?.dryAge, 60) || 'Fresh';
        const targetWeight = clean(body?.targetWeight, 60);
        const targetDate = clean(body?.targetDate, 40);
        const storeId = body?.storeId === 'depot' ? 'depot' : 'butcher';
        const notes = clean(body?.notes, 500);

        if (!cutName) {
            return NextResponse.json({ error: 'Please specify the cut or primal you are requesting.' }, { status: 400 });
        }

        const doc = await adminClient.create({
            _type: 'customCutRequest',
            contactName,
            email,
            phone,
            cutName,
            thickness,
            trimStyle,
            dryAge,
            targetWeight,
            targetDate,
            storeId,
            notes,
            status: 'new',
            createdAt: now,
        });

        await Promise.all([
            sendEmail({
                to: shopEmail,
                subject: `Custom Cut Request: ${cutName} — ${contactName}`,
                html: `<div style="font-family:system-ui,sans-serif;max-width:560px;padding:24px;background:#111;color:#f5f0e8;border-radius:10px;">
                    <h2 style="margin:0 0 12px;color:#fff;">Custom Cut Request: ${esc(cutName)}</h2>
                    <p><strong>Customer:</strong> ${esc(contactName)} · ${esc(email)} · ${esc(phone || 'N/A')}</p>
                    <p><strong>Specs:</strong> ${esc(thickness || 'Standard')} · ${esc(trimStyle || 'Standard')} · ${esc(dryAge)}</p>
                    <p><strong>Target Qty/Weight:</strong> ${esc(targetWeight || 'TBD')} · <strong>Pickup:</strong> ${esc(targetDate || 'Flexible')} (${storeId === 'depot' ? 'The Depot' : 'Northfield Butcher Shop'})</p>
                    ${notes ? `<p><strong>Butcher Notes:</strong> ${esc(notes)}</p>` : ''}
                </div>`,
                text: `Custom Cut Request: ${cutName}\nCustomer: ${contactName} / ${email} / ${phone}\nThickness: ${thickness} | Trim: ${trimStyle} | Dry-Age: ${dryAge}\nWeight/Qty: ${targetWeight} | Date: ${targetDate}\nNotes: ${notes}`,
            }).catch(() => {}),
            sendEmail({
                to: email,
                subject: `Custom Cut Request Received (${cutName}) — Hofherr Meat Co.`,
                html: `<div style="font-family:system-ui,sans-serif;max-width:560px;padding:24px;background:#111;color:#f5f0e8;border-radius:10px;">
                    <h2 style="margin:0 0 12px;color:#fff;">Our Butchers Have Your Request</h2>
                    <p>Hi ${esc(contactName)}, we received your custom cut request for <strong>${esc(cutName)}</strong> (${esc(thickness || 'standard cut')}, ${esc(dryAge)}). A butcher will confirm availability, pricing, and pickup timing shortly.</p>
                    <p style="color:#a3a3a3;font-size:12px;">Hofherr Meat Co. · 300 Happ Rd, Northfield, IL 60093 · (847) 441-MEAT</p>
                </div>`,
                text: `Hi ${contactName}, we received your custom cut request for ${cutName}. A butcher will confirm availability and pricing shortly. — Hofherr Meat Co. (847) 441-MEAT`,
            }).catch(() => {}),
        ]);

        return NextResponse.json({ success: true, id: doc._id });
    } catch (err) {
        console.error('[CustomCuts POST] Error:', err);
        return NextResponse.json({ error: 'Unable to submit request right now.' }, { status: 500 });
    }
}


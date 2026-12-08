import crypto from 'node:crypto';
import Stripe from 'stripe';
import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { sendEmail } from '@/lib/email';
import { getBaseUrl } from '@/lib/getBaseUrl';

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function generateGiftCardCode(): string {
    const bytes = crypto.randomBytes(8);
    let part1 = '';
    let part2 = '';
    for (let i = 0; i < 4; i++) {
        part1 += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
        part2 += CODE_ALPHABET[bytes[i + 4] % CODE_ALPHABET.length];
    }
    return `HMC-${part1}-${part2}`;
}

function escHtml(raw: string): string {
    return raw
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

/**
 * GET /api/gift-cards/verify?session_id=cs_...
 * Idempotently verifies a completed Stripe eGift Card purchase, creates the Sanity `giftCard`
 * document (once per Stripe session), and emails the digital gift card to the recipient.
 */
export async function GET(req: Request) {
    const { searchParams } = new URL(req.url);
    const sessionId = (searchParams.get('session_id') || '').trim();
    if (!sessionId.startsWith('cs_')) {
        return NextResponse.json({ issued: false, error: 'Invalid session_id' }, { status: 400 });
    }

    const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
    if (!stripeKey) {
        return NextResponse.json({ issued: false, error: 'Stripe not configured' }, { status: 503 });
    }

    try {
        const stripe = new Stripe(stripeKey);
        const session = await stripe.checkout.sessions.retrieve(sessionId);
        if (session.payment_status !== 'paid' || session.metadata?.type !== 'egift_card_purchase') {
            return NextResponse.json({ issued: false, error: 'Gift card payment not confirmed' }, { status: 402 });
        }

        const docId = `giftcard-${session.id}`;
        const existing = await adminClient.fetch<{
            _id: string;
            code: string;
            balanceCents?: number;
            recipientName?: string;
            recipientEmail?: string;
        } | null>(
            `*[_id == $id][0]{ _id, code, balanceCents, recipientName, recipientEmail }`,
            { id: docId }
        );

        if (existing) {
            const cents = existing.balanceCents ?? session.amount_total ?? 0;
            return NextResponse.json({
                issued: true,
                alreadyIssued: true,
                code: existing.code,
                balanceCents: cents,
                balanceFormatted: `$${(cents / 100).toFixed(2)}`,
                recipientName: existing.recipientName || session.metadata?.recipient_name || 'Friend',
                recipientEmail: existing.recipientEmail || session.metadata?.recipient_email || '',
            });
        }

        const amountCents = Number.parseInt(session.metadata?.amount_cents || '', 10) || session.amount_total || 0;
        const code = generateGiftCardCode();
        const recipientName = session.metadata?.recipient_name || 'Friend';
        const recipientEmail = session.metadata?.recipient_email || session.customer_details?.email || '';
        const senderName = session.metadata?.sender_name || session.customer_details?.name || 'A Hofherr Fan';
        const senderEmail = session.metadata?.sender_email || session.customer_details?.email || '';
        const personalMessage = session.metadata?.personal_message || '';
        const now = new Date().toISOString();

        // Once-only creation lock via deterministic _id
        await adminClient.create({
            _id: docId,
            _type: 'giftCard',
            code,
            balanceCents: amountCents,
            initialBalanceCents: amountCents,
            balance: Number((amountCents / 100).toFixed(2)),
            active: true,
            recipientName,
            recipientEmail,
            senderName,
            senderEmail,
            personalMessage,
            stripeSessionId: session.id,
            createdAt: now,
        });

        const amountFormatted = `$${(amountCents / 100).toFixed(2)}`;
        const baseUrl = getBaseUrl(req);
        const emailTasks: Promise<unknown>[] = [];

        if (recipientEmail) {
            const msgBlock = personalMessage
                ? `<blockquote style="margin:14px 0;padding:12px 16px;border-left:3px solid #c9a96e;background:#1a1815;color:#f5f0e8;font-style:italic;">“${escHtml(personalMessage)}”<br/><span style="font-style:normal;font-size:12px;color:#c9a96e;">— ${escHtml(senderName)}</span></blockquote>`
                : '';
            const html = `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:28px;background:#111;color:#f5f0e8;border-radius:12px;border:1px solid #2b2620;">
                <p style="font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#c9a96e;margin:0 0 8px;">Hofherr Meat Co. · Digital eGift Card</p>
                <h2 style="margin:0 0 12px;font-size:26px;color:#fff;">You Received a ${amountFormatted} Gift Card!</h2>
                <p style="margin:0 0 14px;line-height:1.55;color:#d6d0c7;">Hi ${escHtml(recipientName)}, <strong>${escHtml(senderName)}</strong> sent you a Hofherr Meat Co. digital gift card.</p>
                ${msgBlock}
                <div style="margin:20px 0;padding:18px;background:#1a1412;border:1px solid #c9a96e;border-radius:8px;text-align:center;">
                    <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#c9a96e;margin-bottom:6px;">Your Gift Card Code</div>
                    <div style="font-size:26px;font-weight:900;letter-spacing:0.12em;color:#fff;font-family:ui-monospace,Menlo,monospace;">${code}</div>
                    <div style="font-size:13px;color:#d6d0c7;margin-top:6px;">Balance: <strong>${amountFormatted}</strong> · Never expires</div>
                </div>
                <p style="margin:0 0 18px;font-size:13px;line-height:1.55;color:#b8b2a8;">Enter this code at online checkout or show this email at The Butcher Shop (Northfield) or The Depot (Winnetka).</p>
                <a href="${baseUrl}/online-orders" style="display:inline-block;padding:13px 24px;background:#cc0e1d;color:#fff;text-decoration:none;border-radius:6px;font-weight:800;text-transform:uppercase;">Shop Online Now →</a>
                <p style="margin:20px 0 0;padding-top:12px;border-top:1px solid #2b2620;font-size:11px;color:#8e867c;">Hofherr Meat Co. · 300 Happ Road, Northfield, IL 60093 · (847) 441-MEAT</p>
            </div>`;
            const text = `Hi ${recipientName},\n\n${senderName} sent you a ${amountFormatted} Hofherr Meat Co. Digital eGift Card!\n\nCode: ${code}\nBalance: ${amountFormatted} (never expires)\n${personalMessage ? `Message: "${personalMessage}"\n` : ''}\nRedeem at ${baseUrl}/online-orders or in-store at Northfield or Winnetka.\n\n— Hofherr Meat Co. · (847) 441-MEAT`;
            emailTasks.push(
                sendEmail({
                    to: recipientEmail,
                    subject: `You received a ${amountFormatted} Hofherr Meat Co. eGift Card!`,
                    html,
                    text,
                }).catch(err => console.error('[GiftCard Verify] Recipient email failed:', err))
            );
        }

        if (senderEmail && senderEmail.toLowerCase() !== recipientEmail.toLowerCase()) {
            const html = `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:540px;margin:0 auto;padding:24px;background:#111;color:#f5f0e8;border-radius:10px;border:1px solid #2b2620;">
                <p style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#c9a96e;margin:0 0 8px;">Hofherr Meat Co. · Receipt</p>
                <h2 style="margin:0 0 12px;font-size:22px;color:#fff;">eGift Card Sent (${amountFormatted})</h2>
                <p style="margin:0 0 12px;line-height:1.55;color:#d6d0c7;">Thanks, ${escHtml(senderName)}! Your <strong>${amountFormatted}</strong> digital gift card (code <strong>${code}</strong>) has been emailed to <strong>${escHtml(recipientName)}</strong> (${escHtml(recipientEmail)}).</p>
                <p style="margin:16px 0 0;padding-top:12px;border-top:1px solid #2b2620;font-size:11px;color:#8e867c;">Hofherr Meat Co. · 300 Happ Road, Northfield, IL 60093 · (847) 441-MEAT</p>
            </div>`;
            const text = `Thanks, ${senderName}! Your ${amountFormatted} Hofherr Meat Co. eGift Card (${code}) was emailed to ${recipientName} (${recipientEmail}).`;
            emailTasks.push(
                sendEmail({
                    to: senderEmail,
                    subject: `Receipt: ${amountFormatted} Hofherr Meat Co. eGift Card sent to ${recipientName}`,
                    html,
                    text,
                }).catch(err => console.error('[GiftCard Verify] Sender receipt failed:', err))
            );
        }

        if (emailTasks.length > 0) await Promise.all(emailTasks);

        return NextResponse.json({
            issued: true,
            alreadyIssued: false,
            code,
            balanceCents: amountCents,
            balanceFormatted: amountFormatted,
            recipientName,
            recipientEmail,
        });
    } catch (err) {
        console.error('[GiftCard Verify] Error:', err);
        return NextResponse.json({ issued: false, error: 'Could not verify gift card purchase.' }, { status: 500 });
    }
}


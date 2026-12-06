import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { normalizeEmail, subscriberDocId, suppressionDocId, verifyUnsubscribeToken } from '@/lib/unsubscribe';

function renderHtmlPage(title: string, body: string, status = 200) {
    return new NextResponse(
        `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><meta name="robots" content="noindex"/><title>${title} — Hofherr Meat Co.</title></head><body style="margin:0;background:#0a0a0a;color:#f2f2f2;font-family:Arial,Helvetica,sans-serif;"><main style="max-width:520px;margin:12vh auto;padding:32px;border:1px solid #262626;border-radius:12px;"><h1 style="margin:0 0 12px;font-size:24px;">${title}</h1><div style="line-height:1.6;color:#c9c9c9;">${body}</div><p style="margin-top:24px;font-size:12px;color:#8a8a8a;">Hofherr Meat Co. · 300 Happ Road, Northfield, IL 60093 · (847) 441-MEAT</p></main></body></html>`,
        { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
}

/**
 * GET /api/unsubscribe?e=<email>&t=<token>
 * Verifies the signed token (read-only — safe against email link scanners) and
 * presents a one-click POST confirmation button to complete the opt-out.
 */
export async function GET(req: Request) {
    const url = new URL(req.url);
    const email = normalizeEmail(url.searchParams.get('e') ?? '');
    const token = url.searchParams.get('t') ?? '';

    if (!email || !verifyUnsubscribeToken(email, token)) {
        return renderHtmlPage(
            'This link is not valid',
            '<p>We could not verify this unsubscribe link. Reply to any of our emails or call (847) 441-MEAT and we will remove you right away.</p>',
            400
        );
    }

    const actionUrl = `/api/unsubscribe?e=${encodeURIComponent(email)}&t=${encodeURIComponent(token)}`;
    return renderHtmlPage(
        'Unsubscribe from marketing emails?',
        `<p>Click below to immediately opt out of marketing emails from Hofherr Meat Co. You will still receive transactional emails for orders you place.</p><form method="POST" action="${actionUrl}" style="margin-top:20px;"><button type="submit" style="background:#cc0e1d;color:#fff;border:0;border-radius:8px;padding:12px 20px;font-size:14px;font-weight:700;cursor:pointer;">Confirm Unsubscribe</button></form>`
    );
}

/**
 * POST /api/unsubscribe?e=<email>&t=<token>
 * Handles both RFC 8058 one-click unsubscribe (List-Unsubscribe-Post) and the
 * confirmation button above. Records suppression, turns off newsletter flags,
 * and removes the address from the website signup list.
 */
export async function POST(req: Request) {
    const url = new URL(req.url);
    const email = normalizeEmail(url.searchParams.get('e') ?? '');
    const token = url.searchParams.get('t') ?? '';

    if (!email || !verifyUnsubscribeToken(email, token)) {
        return renderHtmlPage(
            'This link is not valid',
            '<p>We could not verify this unsubscribe link. Reply to any of our emails or call (847) 441-MEAT and we will remove you right away.</p>',
            400
        );
    }

    try {
        const [, customerIds] = await Promise.all([
            adminClient.createOrReplace({
                _id: suppressionDocId(email),
                _type: 'emailSuppression',
                email,
                unsubscribedAt: new Date().toISOString(),
            }),
            adminClient.fetch<string[]>(
                `*[_type == "customer" && lower(email) == $email]._id`,
                { email }
            ),
            adminClient.delete(subscriberDocId(email)).catch(() => undefined),
        ]);
        await Promise.all(
            customerIds.map((id) =>
                adminClient.patch(id).set({ newsletter: false, marketingEmailOptOut: true }).commit()
            )
        );
    } catch (err) {
        console.error('[unsubscribe] Could not record suppression:', err);
        return renderHtmlPage(
            'Something went wrong',
            '<p>We could not save your request just now. Please try the link again, or call (847) 441-MEAT and we will remove you right away.</p>',
            500
        );
    }

    return renderHtmlPage(
        'You are unsubscribed',
        '<p>You will not get any more marketing emails from Hofherr Meat Co. You will still get emails about orders you place (confirmations, ready-for-pickup notices and receipts).</p>'
    );
}

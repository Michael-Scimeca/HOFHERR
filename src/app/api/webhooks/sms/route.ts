import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { normalizeUsPhone, sendOrderSms } from '@/lib/sms';
import { logAdminAudit } from '@/lib/adminAudit';

/**
 * POST /api/webhooks/sms
 * Inbound SMS compliance webhook (Bird Platform v1 JSON + Twilio form-encoded).
 * Handles mandatory 10DLC / CTIA keywords: STOP, STOPALL, UNSUBSCRIBE, CANCEL, END, QUIT, HELP, INFO, START, UNSTOP, YES.
 */

const STOP_KEYWORDS = new Set(['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT']);
const HELP_KEYWORDS = new Set(['HELP', 'INFO']);
const START_KEYWORDS = new Set(['START', 'UNSTOP', 'YES']);

function optOutDocId(e164: string): string {
    return `sms-optout-${e164.replace(/\D/g, '')}`;
}

async function extractInboundMessage(req: Request): Promise<{ from: string | null; text: string }> {
    const ct = req.headers.get('content-type') || '';
    if (ct.includes('application/x-www-form-urlencoded')) {
        const raw = await req.text();
        const params = new URLSearchParams(raw);
        return {
            from: params.get('From') || params.get('from'),
            text: (params.get('Body') || params.get('text') || '').trim(),
        };
    }
    const json = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const payload = (json.payload && typeof json.payload === 'object' ? json.payload : json) as Record<string, unknown>;
    const sender =
        (payload.sender && typeof payload.sender === 'object'
            ? (payload.sender as Record<string, unknown>).contact
            : null) as Record<string, unknown> | null;
    const bodyObj =
        payload.body && typeof payload.body === 'object'
            ? (payload.body as Record<string, unknown>)
            : null;
    const textObj =
        bodyObj?.text && typeof bodyObj.text === 'object'
            ? (bodyObj.text as Record<string, unknown>)
            : null;

    const from =
        (typeof payload.from === 'string' && payload.from) ||
        (typeof sender?.identifierValue === 'string' && sender.identifierValue) ||
        (typeof json.from === 'string' && json.from) ||
        null;
    const text =
        (typeof textObj?.text === 'string' && textObj.text) ||
        (typeof payload.text === 'string' && payload.text) ||
        (typeof payload.body === 'string' && payload.body) ||
        (typeof json.text === 'string' && json.text) ||
        '';
    return { from, text: text.trim() };
}

export async function POST(req: Request) {
    try {
        const { from, text } = await extractInboundMessage(req);
        const phone = normalizeUsPhone(from);
        if (!phone || !text) {
            return NextResponse.json({ ok: true, ignored: true });
        }

        const keyword = text.trim().split(/\s+/)[0].toUpperCase().replace(/[^A-Z]/g, '');
        const docId = optOutDocId(phone);
        const now = new Date().toISOString();

        if (STOP_KEYWORDS.has(keyword)) {
            await adminClient.createOrReplace({
                _id: docId,
                _type: 'smsOptOut',
                phone,
                optedOut: true,
                keyword,
                updatedAt: now,
            });
            const customers = await adminClient
                .fetch<{ _id: string }[]>(`*[_type == "customer" && phone match $tail]{ _id }`, {
                    tail: `*${phone.slice(-4)}`,
                })
                .catch(() => []);
            await Promise.all([
                ...customers.map(c =>
                    adminClient
                        .patch(c._id)
                        .set({ smsOptOut: true, smsMarketingConsent: false, smsOptOutAt: now })
                        .commit()
                        .catch(() => undefined)
                ),
                sendOrderSms(
                    phone,
                    'Hofherr Meat Co.: You have been unsubscribed from SMS messages. No further texts will be sent. Reply START to re-subscribe or call (847) 441-MEAT.',
                    { bypassOptOut: true }
                ),
                logAdminAudit({
                    actor: { name: 'SMS Compliance Webhook', role: 'owner' },
                    action: 'sms_opt_out',
                    target: phone,
                    details: `Customer replied ${keyword} — opted out of all SMS`,
                }),
            ]);
            return NextResponse.json({ ok: true, action: 'opted_out', phone });
        }

        if (START_KEYWORDS.has(keyword)) {
            await adminClient.createOrReplace({
                _id: docId,
                _type: 'smsOptOut',
                phone,
                optedOut: false,
                keyword,
                updatedAt: now,
            });
            const customers = await adminClient
                .fetch<{ _id: string }[]>(`*[_type == "customer" && phone match $tail]{ _id }`, {
                    tail: `*${phone.slice(-4)}`,
                })
                .catch(() => []);
            await Promise.all([
                ...customers.map(c =>
                    adminClient
                        .patch(c._id)
                        .set({ smsOptOut: false, smsOptOutAt: null })
                        .commit()
                        .catch(() => undefined)
                ),
                sendOrderSms(
                    phone,
                    'Hofherr Meat Co.: You are re-subscribed to order & pickup SMS updates. Msg & data rates may apply. Reply STOP at any time to opt out.',
                    { bypassOptOut: true }
                ),
                logAdminAudit({
                    actor: { name: 'SMS Compliance Webhook', role: 'owner' },
                    action: 'sms_opt_in',
                    target: phone,
                    details: `Customer replied ${keyword} — re-subscribed to SMS`,
                }),
            ]);
            return NextResponse.json({ ok: true, action: 'opted_in', phone });
        }

        if (HELP_KEYWORDS.has(keyword)) {
            await sendOrderSms(
                phone,
                'Hofherr Meat Co. (300 Happ Rd, Northfield & 754 Elm St, Winnetka): For order help call (847) 441-MEAT or visit hofherrmeatco.com. Msg & data rates may apply. Reply STOP to opt out.',
                { bypassOptOut: true }
            );
            return NextResponse.json({ ok: true, action: 'help_sent', phone });
        }

        return NextResponse.json({ ok: true, action: 'unhandled_keyword', keyword });
    } catch (err) {
        console.error('[SMS Webhook] Error:', err);
        return NextResponse.json({ error: 'Failed to process inbound SMS' }, { status: 500 });
    }
}

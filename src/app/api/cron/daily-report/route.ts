import Stripe from 'stripe';
import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { adminClient } from '@/sanity/adminClient';
import { sendEmail } from '@/lib/email';

export const dynamic = 'force-dynamic';

interface OrderRow {
    _id: string;
    orderNumber?: string;
    channel?: string;
    status?: string;
    subtotalCents?: number;
    taxCents?: number;
    stripeSessionId?: string;
    walkIn?: { tender?: string; paymentIntentId?: string };
    balancePayment?: { paymentIntentId?: string };
}

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/**
 * POST /api/cron/daily-report?hours=24
 * Emails the owner a daily close-out copy (card vs cash walk-in sales, tax) and checks Stripe against the
 * orders saved in Sanity. Any card payment Stripe took that has no order is listed, because that is a customer
 * who paid for something we may not have recorded.
 * Protected by Authorization: Bearer <CRON_SECRET> or an active Admin session.
 */
export async function POST(req: Request) {
    try {
        const cronSecret = process.env.CRON_SECRET || '';
        const okCron = Boolean(cronSecret && (req.headers.get('authorization') || '') === `Bearer ${cronSecret}`);
        if (!okCron) {
            const session = await auth();
            if (!session?.user?.isAdmin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const stripeKey = (process.env.STRIPE_SECRET_KEY || '').trim().replace(/^["']|["']$/g, '');
        if (!stripeKey) return NextResponse.json({ error: 'Stripe not configured' }, { status: 503 });
        const stripe = new Stripe(stripeKey);

        const hours = Math.min(72, Math.max(1, Number(new URL(req.url).searchParams.get('hours')) || 24));
        const since = new Date(Date.now() - hours * 3600 * 1000);

        const orders = await adminClient.fetch<OrderRow[]>(
            `*[_type == "order" && createdAt >= $since]{ _id, orderNumber, channel, status, subtotalCents, taxCents, stripeSessionId, walkIn{tender, paymentIntentId}, balancePayment{paymentIntentId} }`,
            { since: since.toISOString() }
        );

        const knownPis = new Set<string>();
        const knownSessions = new Set<string>();
        let cashCents = 0, cardCents = 0, taxCents = 0, walkIns = 0, online = 0;
        for (const o of orders) {
            if (o.walkIn?.paymentIntentId) knownPis.add(o.walkIn.paymentIntentId);
            if (o.balancePayment?.paymentIntentId) knownPis.add(o.balancePayment.paymentIntentId);
            if (o.stripeSessionId) knownSessions.add(o.stripeSessionId);
            if (o.channel === 'walk_in') {
                walkIns += 1;
                const total = (o.subtotalCents ?? 0) + (o.taxCents ?? 0);
                taxCents += o.taxCents ?? 0;
                if (o.walkIn?.tender === 'cash') cashCents += total;
                else cardCents += total;
            } else {
                online += 1;
            }
        }

        const candidates: { id: string; amount: number; created: string; sessionId: string }[] = [];
        for await (const pi of stripe.paymentIntents.list({ created: { gte: Math.floor(since.getTime() / 1000) }, limit: 100 })) {
            if (pi.status !== 'succeeded' || knownPis.has(pi.id)) continue;
            const sessions = await stripe.checkout.sessions.list({ payment_intent: pi.id, limit: 1 });
            if (sessions.data[0] && knownSessions.has(sessions.data[0].id)) continue;
            candidates.push({ id: pi.id, amount: pi.amount_received || pi.amount, created: new Date(pi.created * 1000).toISOString(), sessionId: sessions.data[0]?.id ?? '' });
        }

        // Double-check each candidate against ALL orders (not just the last day) so a payment whose order was saved
        // earlier or later than the window is not reported by mistake.
        let unmatched = candidates;
        if (candidates.length > 0) {
            const found = await adminClient.fetch<OrderRow[]>(
                `*[_type == "order" && (stripeSessionId in $s || walkIn.paymentIntentId in $p || balancePayment.paymentIntentId in $p)]{ stripeSessionId, walkIn{paymentIntentId}, balancePayment{paymentIntentId} }`,
                { s: candidates.map(c => c.sessionId).filter(Boolean), p: candidates.map(c => c.id) }
            );
            const have = new Set<string>();
            for (const o of found) {
                if (o.stripeSessionId) have.add(o.stripeSessionId);
                if (o.walkIn?.paymentIntentId) have.add(o.walkIn.paymentIntentId);
                if (o.balancePayment?.paymentIntentId) have.add(o.balancePayment.paymentIntentId);
            }
            unmatched = candidates.filter(c => !have.has(c.id) && !(c.sessionId && have.has(c.sessionId)));
        }

        const flag = unmatched.length > 0;
        const lines = [
            `Daily report for the last ${hours} hours`,
            `Counter sales: ${walkIns} (card ${money(cardCents)}, cash ${money(cashCents)}, tax ${money(taxCents)})`,
            `Online orders: ${online}`,
            flag
                ? `CHECK: ${unmatched.length} card payment(s) in Stripe have no matching order:\n` +
                  unmatched.map(u => `  ${u.id}  ${money(u.amount)}  ${u.created}${u.sessionId ? `  ${u.sessionId}` : ''}`).join('\n')
                : 'Stripe and the saved orders agree.',
        ];
        const alertTo = process.env.ALERT_EMAIL?.trim() || process.env.SHOP_EMAIL?.trim() || process.env.ADMIN_EMAIL?.trim();
        if (alertTo) {
            await sendEmail({
                to: alertTo,
                subject: `${flag ? '[Hofherr CHECK] ' : '[Hofherr] '}Daily report`,
                text: lines.join('\n'),
                html: `<pre style="font-family:monospace;font-size:13px;">${esc(lines.join('\n'))}</pre>`,
            });
        }
        return NextResponse.json({ ok: true, walkIns, online, cashCents, cardCents, unmatched, emailed: Boolean(alertTo) });
    } catch (err) {
        console.error('[daily-report] failed', err);
        const e = err as { type?: string; code?: string; statusCode?: number; message?: string };
        return NextResponse.json(
            {
                error: 'Report failed',
                type: e?.type || 'unknown',
                code: e?.code || null,
                statusCode: e?.statusCode || null,
                detail: (e?.message || 'Unexpected error').replace(/([sr]k_(?:live|test)_[A-Za-z0-9]+)/g, '***'),
            },
            { status: 500 }
        );
    }
}

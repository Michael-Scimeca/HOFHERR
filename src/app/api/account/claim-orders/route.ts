import { NextResponse } from 'next/server';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { auth } from '@/auth';
import { adminClient } from '@/sanity/adminClient';
import { normalizePhone, formatPhoneDisplay } from '@/lib/phone';
import { sendOrderSms } from '@/lib/sms';
import { rateLimited } from '@/lib/rateLimit';

/**
 * Link earlier counter (walk-in) orders to a signed-in customer's account, but only after they prove they control
 * the phone number by entering a code we text to it.
 *
 *   POST { action: 'start',   phone? }   texts a 6-digit code (valid 10 min, 5 tries)
 *   POST { action: 'verify',  code }     checks the code; returns how many earlier orders were found (no details)
 *   POST { action: 'confirm' }           links those orders to the account (must follow a verify within 15 min)
 *   POST { action: 'decline' }           discards the pending claim
 *
 * Only counter orders from the last 24 months are offered (older ones are anonymized by the retention job anyway).
 */
const CODE_TTL_MS = 10 * 60 * 1000;
const CONFIRM_TTL_MS = 15 * 60 * 1000;
const MAX_TRIES = 5;
const LOOKBACK_MONTHS = 24;

function hashCode(code: string, docId: string) {
    const salt = process.env.NEXTAUTH_SECRET || 'hofherr-claim-v1';
    return createHash('sha256').update(`${salt}:${docId}:${code}`).digest('hex');
}

function lookbackIso() {
    const d = new Date();
    d.setMonth(d.getMonth() - LOOKBACK_MONTHS);
    return d.toISOString();
}

async function findUnlinked(phone: string) {
    return adminClient.fetch<{ _id: string; createdAt: string }[]>(
        `*[_type == "order" && channel == "walk_in" && !defined(customer) && customerPhoneNormalized == $p && createdAt >= $since] | order(createdAt desc){ _id, createdAt }`,
        { p: phone, since: lookbackIso() }
    );
}

export async function POST(req: Request) {
    try {
        const session = await auth();
        const email = session?.user?.email?.toLowerCase().trim();
        if (!email) return NextResponse.json({ error: 'Please sign in first.' }, { status: 401 });

        const customer = await adminClient.fetch<{ _id: string; phone?: string; phoneNormalized?: string } | null>(
            `*[_type == "customer" && email == $email][0]{ _id, phone, phoneNormalized }`,
            { email }
        );
        if (!customer?._id) return NextResponse.json({ error: 'Account not found.' }, { status: 404 });

        const body = await req.json().catch(() => ({}));
        const action = String(body?.action ?? '');
        const docId = `phoneClaim.${customer._id}`;

        if (action === 'start') {
            if (await rateLimited(req, 'claimStart', 6, 60 * 60 * 1000)) {
                return NextResponse.json({ error: 'Too many tries. Please wait an hour and try again.' }, { status: 429 });
            }
            const phone = normalizePhone(body?.phone) || customer.phoneNormalized || normalizePhone(customer.phone);
            if (!phone || phone.length !== 10) {
                return NextResponse.json({ error: 'Enter a valid 10-digit phone number.' }, { status: 400 });
            }
            const existing = await adminClient.getDocument<{ lastSentAt?: string }>(docId);
            if (existing?.lastSentAt && Date.now() - Date.parse(existing.lastSentAt) < 45 * 1000) {
                return NextResponse.json({ error: 'A code was just sent. Please wait a moment.' }, { status: 429 });
            }
            const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
            const sms = await sendOrderSms(phone, `Hofherr Meat Co.: your code is ${code}. It expires in 10 minutes. Don't share it.`);
            const dev = process.env.NODE_ENV === 'development' && sms.provider === 'dry-run';
            if (!sms.success && !dev) {
                return NextResponse.json(
                    { error: sms.error?.includes('opted out') ? 'This number has opted out of texts. Reply START to our number to turn them back on.' : 'We could not send the text. Please try again.' },
                    { status: 502 }
                );
            }
            await adminClient.createOrReplace({
                _id: docId,
                _type: 'pinThrottle',
                kind: 'phoneClaim',
                phone,
                codeHash: hashCode(code, docId),
                expiresAt: new Date(Date.now() + CODE_TTL_MS).toISOString(),
                lastSentAt: new Date().toISOString(),
                attempts: 0,
                failures: 0,
            });
            return NextResponse.json({ sent: true, phoneDisplay: formatPhoneDisplay(phone), ...(dev ? { devCode: code } : {}) });
        }

        const doc = await adminClient.getDocument<{
            phone?: string; codeHash?: string; expiresAt?: string; attempts?: number; verifiedAt?: string;
        }>(docId);

        if (action === 'decline') {
            if (doc) await adminClient.delete(docId).catch(() => {});
            return NextResponse.json({ ok: true });
        }

        if (action === 'verify') {
            if (!doc?.codeHash || !doc.phone) return NextResponse.json({ error: 'Request a new code first.' }, { status: 400 });
            if (!doc.expiresAt || Date.parse(doc.expiresAt) < Date.now()) {
                return NextResponse.json({ error: 'That code expired. Request a new one.' }, { status: 400 });
            }
            if ((doc.attempts ?? 0) >= MAX_TRIES) {
                return NextResponse.json({ error: 'Too many wrong codes. Request a new one.' }, { status: 429 });
            }
            const given = String(body?.code ?? '').replace(/\D/g, '').slice(0, 6);
            const a = Buffer.from(hashCode(given, docId));
            const b = Buffer.from(doc.codeHash);
            const ok = a.length === b.length && timingSafeEqual(a, b);
            if (!ok) {
                await adminClient.patch(docId).set({ attempts: (doc.attempts ?? 0) + 1 }).commit().catch(() => {});
                return NextResponse.json({ error: 'That code is not right.' }, { status: 400 });
            }
            await adminClient.patch(docId).set({ verifiedAt: new Date().toISOString() }).unset(['codeHash']).commit();
            const found = await findUnlinked(doc.phone);
            return NextResponse.json({
                verified: true,
                count: found.length,
                mostRecent: found[0]?.createdAt ?? null,
            });
        }

        if (action === 'confirm') {
            if (!doc?.verifiedAt || !doc.phone || Date.now() - Date.parse(doc.verifiedAt) > CONFIRM_TTL_MS) {
                return NextResponse.json({ error: 'Please verify your phone again.' }, { status: 400 });
            }
            const found = await findUnlinked(doc.phone);
            if (found.length > 0) {
                let tx = adminClient.transaction();
                for (const o of found) {
                    tx = tx.patch(o._id, p => p.set({ customer: { _type: 'reference', _ref: customer._id }, linkedAt: new Date().toISOString(), linkedBy: 'phone_code' }));
                }
                await tx.commit();
            }
            await adminClient
                .patch(customer._id)
                .set({ phoneNormalized: doc.phone, phoneVerifiedAt: new Date().toISOString() })
                .commit();
            await adminClient.create({
                _type: 'adminAuditLog',
                actorName: 'Customer (self-service)',
                actorRole: 'cashier',
                action: 'guest_orders_linked',
                target: customer._id,
                details: `Linked ${found.length} counter order(s) after phone code check (…${doc.phone.slice(-4)})`,
                createdAt: new Date().toISOString(),
            }).catch(() => {});
            await adminClient.delete(docId).catch(() => {});
            return NextResponse.json({ linked: found.length });
        }

        return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
    } catch (err) {
        console.error('[claim-orders] error', err);
        return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
    }
}

import { NextResponse } from 'next/server';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { adminClient } from '@/sanity/adminClient';
import { formatPhoneDisplay, normalizePhone } from '@/lib/phone';
import { sendOrderSms } from '@/lib/sms';
import { rateLimited } from '@/lib/rateLimit';
import { logAdminAudit } from '@/lib/adminAudit';
import { normalizeEmail, subscriberDocId } from '@/lib/unsubscribe';

/**
 * Self-service customer privacy portal (Data Export & Personal Info Deletion).
 *
 *   POST { action: 'start',  phone }               texts a 6-digit code (10 min, 5 tries)
 *   POST { action: 'verify', phone, code }         verifies code; returns counts of matching records
 *   POST { action: 'export', phone }               returns downloadable JSON of profile, orders, & consents
 *   POST { action: 'delete', phone, confirm:true } scrubs name/phone/email from orders & profile while
 *                                                  preserving itemized totals/weights/tax for IL tax records
 */
const CODE_TTL_MS = 10 * 60 * 1000;
const VERIFY_TTL_MS = 15 * 60 * 1000;
const MAX_TRIES = 5;

function hashCode(code: string, docId: string) {
    const salt = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET || 'hofherr-privacy-v1';
    return createHash('sha256').update(`${salt}:${docId}:${code}`).digest('hex');
}

interface PrivacyThrottleDoc {
    phone?: string;
    codeHash?: string;
    expiresAt?: string;
    lastSentAt?: string;
    attempts?: number;
    verifiedAt?: string;
}

interface MatchedCustomerDoc {
    _id: string;
    name?: string;
    email?: string;
    phone?: string;
    phoneNormalized?: string;
    favoriteCut?: string;
    address?: string;
    createdAt?: string;
    _createdAt?: string;
}

interface MatchedOrderDoc {
    _id: string;
    orderNumber?: string;
    channel?: string;
    status?: string;
    createdAt?: string;
    total?: number;
    subtotalCents?: number;
    taxCents?: number;
    items?: Array<{ name?: string; qty?: number; price?: string; lbs?: number }>;
    metadata?: {
        store_id?: string;
        customer_name?: string;
        customer_email?: string;
        customer_phone?: string;
    };
}

async function findCustomerRecordsByPhone(digits: string) {
    const e164 = `+1${digits}`;
    const formatted = formatPhoneDisplay(digits);

    const allPhoneCustomers = await adminClient.fetch<MatchedCustomerDoc[]>(
        `*[_type == "customer" && (phoneNormalized == $d || defined(phone))]{
            _id, name, email, phone, phoneNormalized, favoriteCut, address, _createdAt
        }`,
        { d: digits }
    );
    const customers = (allPhoneCustomers ?? []).filter(
        c => c.phoneNormalized === digits || normalizePhone(c.phone) === digits
    );
    const customerIds = customers.map(c => c._id);
    const emails = Array.from(
        new Set(
            customers
                .map(c => (c.email ? normalizeEmail(c.email) : ''))
                .filter(Boolean)
        )
    );

    const [orders, smsConsents, newsletters] = await Promise.all([
        adminClient.fetch<MatchedOrderDoc[]>(
            `*[_type == "order" && (
                customerPhoneNormalized == $d ||
                metadata.customer_phone_normalized == $d ||
                metadata.customer_phone == $formatted ||
                metadata.customer_phone == $d ||
                customer._ref in $ids
            )] | order(createdAt desc) {
                _id, orderNumber, channel, status, createdAt, total, subtotalCents, taxCents,
                items[] { name, qty, price, lbs },
                metadata { store_id, customer_name, customer_email, customer_phone }
            }`,
            { d: digits, formatted, ids: customerIds }
        ),
        adminClient.fetch<{ _id: string; phone?: string; program?: string; consentedAt?: string; source?: string }[]>(
            `*[_type == "smsConsent" && (phone == $e164 || phoneNormalized == $d)]{
                _id, phone, program, consentedAt, source
            }`,
            { e164, d: digits }
        ),
        emails.length > 0
            ? adminClient.fetch<{ _id: string; email?: string; subscribedAt?: string; source?: string }[]>(
                  `*[_type == "newsletterSubscriber" && email in $emails]{
                      _id, email, subscribedAt, source
                  }`,
                  { emails }
              )
            : Promise.resolve([]),
    ]);

    return {
        customers,
        customerIds,
        emails,
        orders: orders ?? [],
        smsConsents: smsConsents ?? [],
        newsletters: newsletters ?? [],
    };
}

export async function POST(req: Request) {
    try {
        const body = await req.json().catch(() => ({}));
        const action = String(body?.action ?? '');
        const digits = normalizePhone(body?.phone);

        if (!digits || digits.length !== 10) {
            return NextResponse.json({ error: 'Enter a valid 10-digit US phone number.' }, { status: 400 });
        }

        const docId = `privacyReq.${digits}`;

        if (action === 'start') {
            if (await rateLimited(req, 'privacyRequest', 6, 60 * 60 * 1000)) {
                return NextResponse.json(
                    { error: 'Too many requests. Please wait an hour and try again.' },
                    { status: 429 }
                );
            }
            const existing = await adminClient.getDocument<PrivacyThrottleDoc>(docId);
            if (existing?.lastSentAt && Date.now() - Date.parse(existing.lastSentAt) < 45 * 1000) {
                return NextResponse.json({ error: 'A code was just sent. Please wait a moment.' }, { status: 429 });
            }

            const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
            const sms = await sendOrderSms(
                digits,
                `Hofherr Meat Co. privacy code: ${code}. Expires in 10 minutes. Don't share this code.`
            );
            const dev = process.env.NODE_ENV === 'development' && sms.provider === 'dry-run';
            if (!sms.success && !dev) {
                return NextResponse.json(
                    {
                        error: sms.error?.includes('opted out')
                            ? 'This number has opted out of texts. Reply START to our number, or email info@hofherrmeatco.com for manual assistance.'
                            : 'We could not send the verification text right now. Please try again or email info@hofherrmeatco.com.',
                    },
                    { status: 502 }
                );
            }

            await adminClient.createOrReplace({
                _id: docId,
                _type: 'pinThrottle',
                kind: 'privacyRequest',
                phone: digits,
                codeHash: hashCode(code, docId),
                expiresAt: new Date(Date.now() + CODE_TTL_MS).toISOString(),
                lastSentAt: new Date().toISOString(),
                attempts: 0,
                failures: 0,
            });

            return NextResponse.json({
                sent: true,
                phoneDisplay: formatPhoneDisplay(digits),
                ...(dev ? { devCode: code } : {}),
            });
        }

        const doc = await adminClient.getDocument<PrivacyThrottleDoc>(docId);

        if (action === 'verify') {
            if (!doc?.codeHash) {
                return NextResponse.json({ error: 'Request a new verification code first.' }, { status: 400 });
            }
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
                await adminClient
                    .patch(docId)
                    .set({ attempts: (doc.attempts ?? 0) + 1 })
                    .commit()
                    .catch(() => {});
                return NextResponse.json({ error: 'That code does not match. Please try again.' }, { status: 400 });
            }

            await adminClient
                .patch(docId)
                .set({ verifiedAt: new Date().toISOString() })
                .unset(['codeHash'])
                .commit();

            const records = await findCustomerRecordsByPhone(digits);
            return NextResponse.json({
                verified: true,
                phoneDisplay: formatPhoneDisplay(digits),
                summary: {
                    orderCount: records.orders.length,
                    hasProfile: records.customers.length > 0,
                    smsConsentCount: records.smsConsents.length,
                    newsletterCount: records.newsletters.length,
                },
            });
        }

        const isRecentlyVerified =
            Boolean(doc?.verifiedAt) && Date.now() - Date.parse(doc?.verifiedAt ?? '') <= VERIFY_TTL_MS;
        if (!isRecentlyVerified) {
            return NextResponse.json(
                { error: 'Your verification timed out. Please request a fresh 6-digit code.' },
                { status: 401 }
            );
        }

        if (action === 'export') {
            const records = await findCustomerRecordsByPhone(digits);
            const exportedAt = new Date().toISOString();

            await logAdminAudit({
                actor: { name: 'Customer (self-service)', role: 'cashier' },
                action: 'customer_data_exported',
                target: `phone …${digits.slice(-4)}`,
                details: `Self-service export: ${records.orders.length} order(s), ${records.customers.length} profile(s)`,
            });

            return NextResponse.json({
                exportedAt,
                phone: formatPhoneDisplay(digits),
                profiles: records.customers.map(c => ({
                    name: c.name || '',
                    email: c.email || '',
                    phone: c.phone || formatPhoneDisplay(digits),
                    favoriteCut: c.favoriteCut || '',
                    address: c.address || '',
                    createdAt: c._createdAt || '',
                })),
                orders: records.orders.map(o => ({
                    orderNumber: o.orderNumber || '',
                    date: o.createdAt || '',
                    channel: o.channel || 'online',
                    store: o.metadata?.store_id === 'depot' ? 'The Depot (Winnetka)' : 'The Butcher Shop (Northfield)',
                    status: o.status || '',
                    totalDollars: typeof o.total === 'number' ? Number((o.total / 100).toFixed(2)) : null,
                    taxDollars: typeof o.taxCents === 'number' ? Number((o.taxCents / 100).toFixed(2)) : null,
                    items: o.items ?? [],
                })),
                marketingConsents: {
                    sms: records.smsConsents.map(s => ({
                        program: s.program || 'Hofherr Meat Co. Text Alerts',
                        consentedAt: s.consentedAt || '',
                        source: s.source || '',
                    })),
                    email: records.newsletters.map(n => ({
                        email: n.email || '',
                        subscribedAt: n.subscribedAt || '',
                        source: n.source || '',
                    })),
                },
            });
        }

        if (action === 'delete') {
            if (body?.confirm !== true) {
                return NextResponse.json(
                    { error: 'Please confirm that you want to remove your personal information.' },
                    { status: 400 }
                );
            }

            const records = await findCustomerRecordsByPhone(digits);
            const nowIso = new Date().toISOString();

            // Batch in chunks of 100 so Sanity transactions stay compact and atomic
            const allOps: Array<(tx: ReturnType<typeof adminClient.transaction>) => ReturnType<typeof adminClient.transaction>> = [];

            for (const o of records.orders) {
                allOps.push(tx =>
                    tx.patch(o._id, p =>
                        p
                            .set({
                                anonymizedAt: nowIso,
                                anonymizedBy: 'customer_self_delete',
                                'metadata.customer_name': 'Deleted Customer',
                                'metadata.customer_phone': '',
                                'metadata.customer_phone_normalized': '',
                                'metadata.customer_email': '',
                            })
                            .unset(['customerPhoneNormalized', 'customer'])
                    )
                );
            }

            for (const c of records.customers) {
                allOps.push(tx =>
                    tx.patch(c._id, p =>
                        p
                            .set({
                                name: 'Deleted Customer',
                                deletedAt: nowIso,
                                newsletter: false,
                                smsMarketingOptIn: false,
                            })
                            .unset(['phone', 'phoneNormalized', 'address', 'favoriteCut', 'password', 'email'])
                    )
                );
            }

            for (const s of records.smsConsents) {
                allOps.push(tx => tx.delete(s._id));
            }

            for (const n of records.newsletters) {
                allOps.push(tx => tx.delete(n._id));
            }
            for (const em of records.emails) {
                allOps.push(tx => tx.delete(subscriberDocId(em)));
            }

            for (let i = 0; i < allOps.length; i += 80) {
                let tx = adminClient.transaction();
                for (const fn of allOps.slice(i, i + 80)) {
                    tx = fn(tx);
                }
                await tx.commit();
            }

            await logAdminAudit({
                actor: { name: 'Customer (self-service)', role: 'cashier' },
                action: 'customer_data_deleted',
                target: `phone …${digits.slice(-4)}`,
                details: `Scrubbed name/phone/email from ${records.orders.length} order(s) (kept tax records) & ${records.customers.length} profile(s); removed ${records.smsConsents.length + records.newsletters.length} marketing consent(s)`,
            });

            await adminClient.delete(docId).catch(() => {});

            return NextResponse.json({
                deleted: true,
                ordersAnonymized: records.orders.length,
                profilesAnonymized: records.customers.length,
                consentsRemoved: records.smsConsents.length + records.newsletters.length,
            });
        }

        return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
    } catch (err) {
        console.error('[privacy/data-request] error:', err);
        return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
    }
}

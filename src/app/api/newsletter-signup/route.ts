import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { normalizeEmail, subscriberDocId, suppressionDocId } from '@/lib/unsubscribe';
import { isRateLimited, getClientIp } from '@/lib/security';
import { EMAIL_MARKETING_CONSENT_TEXT, EMAIL_PROGRAM_NAME, parseAlertTopics } from '@/lib/smsConsent';

/**
 * POST /api/newsletter-signup
 * Body: { email: string, name?: string, consent: true, source?: string }
 *
 * Requires an explicit unchecked opt-in checkbox (`consent: true`) and records
 * exact consent wording, timestamp, source, and IP in Sanity.
 */
export async function POST(request: Request) {
    try {
        // Rate limit: 5 signups per minute per IP
        const ip = getClientIp(request);
        if (isRateLimited('newsletter', ip, 5)) {
            return NextResponse.json({ error: 'Too many requests. Please try again later.' }, { status: 429 });
        }

        const body = await request.json();
        const { email, name, consent, source } = body ?? {};
        const topics = parseAlertTopics(body?.topics);

        if (consent !== true) {
            return NextResponse.json(
                {
                    error: 'Please check the box to agree to receive promotional emails.',
                    consentText: EMAIL_MARKETING_CONSENT_TEXT,
                },
                { status: 400 }
            );
        }

        if (!email || typeof email !== 'string' || !email.includes('@')) {
            return NextResponse.json({ error: 'A valid email address is required.' }, { status: 400 });
        }

        // The email list lives on the site itself (Sanity); emails are sent through Resend.
        const cleanEmail = normalizeEmail(email);
        const cleanName = typeof name === 'string' ? name.trim().slice(0, 80) : '';
        const cleanSource =
            typeof source === 'string' && source.trim()
                ? source.trim().slice(0, 64)
                : 'website-newsletter-signup';
        const nowIso = new Date().toISOString();
        try {
            await adminClient.createOrReplace({
                _id: subscriberDocId(cleanEmail),
                _type: 'newsletterSubscriber',
                email: cleanEmail,
                ...(cleanName ? { name: cleanName } : {}),
                program: EMAIL_PROGRAM_NAME,
                subscribedAt: nowIso,
                consentedAt: nowIso,
                consentText: EMAIL_MARKETING_CONSENT_TEXT,
                ...(topics.length > 0 ? { topics } : {}),
                source: cleanSource,
                ip,
            });
            // A fresh signup is a fresh opt-in: clear any earlier unsubscribe for this address.
            await adminClient.delete(suppressionDocId(cleanEmail)).catch(() => undefined);
        } catch (saveErr) {
            console.error('[newsletter-signup] Could not save subscriber:', saveErr);
            return NextResponse.json(
                { error: 'We could not save your signup just now. Please try again.' },
                { status: 500 }
            );
        }

        // Send confirmation email (awaited so Netlify serverless doesn't terminate mid-send)
        try {
            const [
                { sendEmail },
                { buildNewsletterWelcomeEmail },
                { buildUnsubscribeUrl },
                { getBaseUrl },
            ] = await Promise.all([
                import('@/lib/email'),
                import('@/lib/email-templates'),
                import('@/lib/unsubscribe'),
                import('@/lib/getBaseUrl'),
            ]);
            const unsubscribeUrl = buildUnsubscribeUrl(getBaseUrl(request), email);
            const { subject, html, text } = buildNewsletterWelcomeEmail(email, name, unsubscribeUrl);
            const emailResult = await sendEmail({
                to: email.trim().toLowerCase(),
                subject,
                html,
                text,
                unsubscribeUrl,
            });
            console.log(
                '[Newsletter] Confirmation email:',
                emailResult.success ? `sent via ${emailResult.provider}` : `failed: ${emailResult.error}`
            );
        } catch (emailErr) {
            console.error('[Newsletter] Could not send confirmation email:', emailErr);
        }

        return NextResponse.json({ success: true });
    } catch (error: unknown) {
        console.error('[newsletter-signup] Error:', error);
        return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
    }
}

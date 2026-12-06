import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { normalizeEmail, subscriberDocId, suppressionDocId } from '@/lib/unsubscribe';
import { isRateLimited, getClientIp } from '@/lib/security';

/**
 * POST /api/newsletter-signup
 * Body: { email: string, name?: string }
 *
 * Called from the homepage Newsletter component's Email List tab.
 * Saves the address to the site's own email list (Sanity) and optionally
 * sets the FNAME merge field.
 */
export async function POST(request: Request) {
    try {
        // Rate limit: 5 signups per minute per IP
        const ip = getClientIp(request);
        if (isRateLimited('newsletter', ip, 5)) {
            return NextResponse.json({ error: 'Too many requests. Please try again later.' }, { status: 429 });
        }

        const { email, name } = await request.json();

        if (!email || typeof email !== 'string' || !email.includes('@')) {
            return NextResponse.json({ error: 'A valid email address is required.' }, { status: 400 });
        }

        // The email list lives on the site itself (Sanity); emails are sent through Resend.
        const cleanEmail = normalizeEmail(email);
        const cleanName = typeof name === 'string' ? name.trim().slice(0, 80) : '';
        try {
            await adminClient.createOrReplace({
                _id: subscriberDocId(cleanEmail),
                _type: 'newsletterSubscriber',
                email: cleanEmail,
                ...(cleanName ? { name: cleanName } : {}),
                subscribedAt: new Date().toISOString(),
                source: 'website-newsletter-signup',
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
                { buildUnsubscribeUrl, marketingFooterText },
                { getBaseUrl },
            ] = await Promise.all([
                import('@/lib/email'),
                import('@/lib/email-templates'),
                import('@/lib/unsubscribe'),
                import('@/lib/getBaseUrl'),
            ]);
            const unsubscribeUrl = buildUnsubscribeUrl(getBaseUrl(request), email);
            const welcome = buildNewsletterWelcomeEmail(email, name, unsubscribeUrl);
            const { subject, html } = welcome;
            const text = welcome.text + marketingFooterText(unsubscribeUrl);
            const emailResult = await sendEmail({ to: email.trim().toLowerCase(), subject, html, text });
            console.log(
                '[Newsletter] Confirmation email:',
                emailResult.success ? `sent via ${emailResult.provider}` : `failed: ${emailResult.error}`
            );
        } catch (emailErr) {
            console.error('[Newsletter] Could not send confirmation email:', emailErr);
        }

        return NextResponse.json({ success: true });
    } catch (error: any) {
        console.error('[newsletter-signup] Error:', error);
        return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
    }
}

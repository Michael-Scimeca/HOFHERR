import { NextResponse } from 'next/server';
import { syncMailchimpSubscription } from '@/lib/mailchimp';
import { isRateLimited, getClientIp } from '@/lib/security';

/**
 * POST /api/newsletter-signup
 * Body: { email: string, name?: string }
 *
 * Called from the homepage Newsletter component's Email List tab.
 * Subscribes the address to the Mailchimp audience and optionally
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

        // Use the shared Mailchimp helper — it gracefully warns if creds aren't set yet
        await syncMailchimpSubscription(email.trim().toLowerCase(), true, name?.trim() || undefined);

        // Send confirmation email (awaited so Netlify serverless doesn't terminate mid-send)
        try {
            const [{ sendEmail }, { buildNewsletterWelcomeEmail }] = await Promise.all([
                import('@/lib/email'),
                import('@/lib/email-templates'),
            ]);
            const { subject, html, text } = buildNewsletterWelcomeEmail(email, name);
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

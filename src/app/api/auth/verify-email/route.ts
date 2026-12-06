import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { adminClient } from '@/sanity/adminClient';
import { getBaseUrl } from '@/lib/getBaseUrl';

/**
 * GET /api/auth/verify-email?token=xxx
 *
 * Called when the user clicks the verification link in their email.
 * Looks up the customer by token, checks expiry, marks emailVerified = true,
 * clears the token, and redirects to a success page.
 */
export async function GET(req: Request) {
    const baseUrl = getBaseUrl(req);
    try {
        const { searchParams } = new URL(req.url);
        const token = searchParams.get('token');

        if (!token) {
            return NextResponse.redirect(new URL('/verify-email?status=invalid', baseUrl));
        }

        // Look up customer by verification token
        const customer = await adminClient.fetch(
            `*[_type == "customer" && verifyToken == $token][0]{ _id, email, name, emailVerified, verifyTokenExpiry }`,
            { token } as any
        );

        if (!customer) {
            return NextResponse.redirect(new URL('/verify-email?status=invalid', baseUrl));
        }

        // Check if already verified
        if (customer.emailVerified) {
            return NextResponse.redirect(new URL('/verify-email?status=already', baseUrl));
        }

        // Check expiry
        if (customer.verifyTokenExpiry && new Date(customer.verifyTokenExpiry) < new Date()) {
            return NextResponse.redirect(new URL('/verify-email?status=expired', baseUrl));
        }

        // Mark as verified, clear verify token, and mint a single-use 2-min auto-sign-in token
        const autoSignInToken = crypto.randomBytes(32).toString('hex');
        const autoSignInExpiry = new Date(Date.now() + 2 * 60 * 1000).toISOString();
        await adminClient
            .patch(customer._id)
            .set({
                emailVerified: true,
                verifyToken: '',
                verifyTokenExpiry: '',
                autoSignInToken,
                autoSignInExpiry,
            })
            .commit();

        console.log(`[Verify Email] ✅ Verified: ${customer.email}`);

        // Now send the welcome email since verification is complete (awaited for serverless)
        try {
            const [{ sendEmail }, { buildWelcomeEmail }] = await Promise.all([
                import('@/lib/email'),
                import('@/lib/email-templates'),
            ]);
            const { subject, html, text } = buildWelcomeEmail(customer.name || '', customer.email);
            const emailResult = await sendEmail({ to: customer.email, subject, html, text });
            console.log(
                '[Verify Email] Welcome email:',
                emailResult.success ? `sent via ${emailResult.provider}` : `failed: ${emailResult.error}`
            );
        } catch (emailErr) {
            console.error('[Verify Email] Could not send welcome email:', emailErr);
        }

        return NextResponse.redirect(
            new URL(`/verify-email?status=success&auto=${encodeURIComponent(autoSignInToken)}`, baseUrl)
        );

    } catch (err) {
        console.error('[Verify Email] Error:', err);
        return NextResponse.redirect(new URL('/verify-email?status=error', baseUrl));
    }
}

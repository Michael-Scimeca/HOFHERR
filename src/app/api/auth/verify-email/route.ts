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
            `*[_type == "customer" && verifyToken == $token][0]{ _id, email, name, phone, emailVerified, verifyTokenExpiry }`,
            { token } as never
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

        // Now send the welcome email + welcome SMS in parallel (awaited for serverless)
        try {
            const [
                { sendEmail },
                { buildWelcomeEmail },
                { sendOrderSms },
                { buildUnsubscribeUrl },
                { getBaseUrl },
            ] = await Promise.all([
                import('@/lib/email'),
                import('@/lib/email-templates'),
                import('@/lib/sms'),
                import('@/lib/unsubscribe'),
                import('@/lib/getBaseUrl'),
            ]);
            const unsubscribeUrl = buildUnsubscribeUrl(getBaseUrl(req), customer.email);
            const { subject, html, text } = buildWelcomeEmail(customer.name || '', customer.email, unsubscribeUrl);
            const notifyTasks: Promise<unknown>[] = [
                sendEmail({ to: customer.email, subject, html, text, unsubscribeUrl }).then((r) =>
                    console.log(
                        '[Verify Email] Welcome email:',
                        r.success ? `sent via ${r.provider}` : `failed: ${r.error}`
                    )
                ),
            ];

            if (customer.phone) {
                const firstName = String(customer.name || '').trim().split(/\s+/)[0];
                const welcomeSms = `${firstName ? `Welcome to Hofherr Meat Co., ${firstName}!` : 'Welcome to Hofherr Meat Co.!'} Your account is active — we'll text this number when your cuts are weighed & ready for pickup. Reply STOP to opt out.`;
                notifyTasks.push(
                    sendOrderSms(customer.phone, welcomeSms).then((r) =>
                        console.log(
                            '[Verify Email] Welcome SMS:',
                            r.success ? 'sent' : `failed: ${r.error}`
                        )
                    )
                );
            }

            await Promise.all(notifyTasks);
        } catch (notifyErr) {
            console.error('[Verify Email] Welcome notification error:', notifyErr);
        }

        return NextResponse.redirect(
            new URL(`/verify-email?status=success&auto=${encodeURIComponent(autoSignInToken)}`, baseUrl)
        );

    } catch (err) {
        console.error('[Verify Email] Error:', err);
        return NextResponse.redirect(new URL('/verify-email?status=error', baseUrl));
    }
}

import { NextResponse } from 'next/server';
import { buildOrderConfirmationEmail, OrderConfirmationEmailPayload } from '@/lib/email-templates';
import { buildOrderConfirmedSmsLive, sendOrderSms } from '@/lib/sms';
import { getBaseUrl } from '@/lib/getBaseUrl';

/**
 * Order Confirmation Email + SMS API
 * Sends a branded HTML confirmation email (Resend) and confirmation text message (Twilio)
 * to the customer after order placement, including the Butcher's Guide cuts unlocked.
 */

export async function POST(req: Request) {
    try {
        // Require authentication to prevent abuse (phishing via spoofed order emails)
        const { auth } = await import('@/auth');
        const session = await auth();
        if (!session?.user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const payload: OrderConfirmationEmailPayload & { payAtStore?: boolean; total?: number } = await req.json();

        if (!payload.contact?.email && !payload.contact?.phone) {
            return NextResponse.json({ error: 'No email or phone provided' }, { status: 400 });
        }

        // Only allow sending to the authenticated user's own email (or admin can send to anyone)
        if (
            payload.contact?.email &&
            !session.user.isAdmin &&
            payload.contact.email.toLowerCase() !== session.user.email?.toLowerCase()
        ) {
            return NextResponse.json({ error: 'Email mismatch' }, { status: 403 });
        }

        const baseUrl = getBaseUrl(req);
        const { subject, html, text, cutPieces } = buildOrderConfirmationEmail({
            ...payload,
            baseUrl,
        });

        // 1. Send confirmation email (if email provided)
        let emailSent = false;
        if (payload.contact?.email) {
            const { sendEmail } = await import('@/lib/email');
            const result = await sendEmail({
                to: payload.contact.email,
                subject,
                html,
                text,
                from: undefined,
            });
            emailSent = result.success;
        }

        // 2. Send confirmation SMS (if phone provided)
        let smsSent = false;
        if (payload.contact?.phone) {
            const smsBody = await buildOrderConfirmedSmsLive({
                orderNumber: payload.orderNumber,
                customerName: payload.contact.name,
                storeId: payload.storeId,
                pickupTime: payload.contact.pickup,
                totalFormatted: typeof payload.total === 'number' ? `$${payload.total.toFixed(2)}` : undefined,
                payAtStore: payload.payAtStore,
            });
            const smsResult = await sendOrderSms(payload.contact.phone, smsBody);
            smsSent = smsResult.success;
        }

        return NextResponse.json({
            success: true,
            emailSent,
            smsSent,
            unlockedCuts: cutPieces.length,
        });
    } catch (err) {
        console.error('[Order Confirmation] Error:', err);
        return NextResponse.json({ error: 'Failed to send confirmation' }, { status: 500 });
    }
}

import { NextRequest, NextResponse } from 'next/server';
import twilio from 'twilio';
import { isRateLimited, getClientIp } from '@/lib/security';
import { SMS_MARKETING_CONSENT_TEXT, SMS_PROGRAM_NAME, SMS_WELCOME_MESSAGE, parseAlertTopics } from '@/lib/smsConsent';

// ─── Twilio client (lazy — only created when route is hit) ───────────────────
function getClient() {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const token = process.env.TWILIO_AUTH_TOKEN;

    if (!sid || !token || sid.startsWith('AC')) {
        // Credentials not yet configured — still return a stub so the UI works
        return null;
    }
    return twilio(sid, token);
}

// ─── Helpers ─────────────────────────────────────────────────────────────────
function normalizePhone(raw: string): string {
    // Strip everything except digits and leading +
    const digits = raw.replace(/[^\d]/g, '');
    if (digits.length === 10) return `+1${digits}`;
    if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
    return `+${digits}`;
}

function isValidPhone(phone: string): boolean {
    return /^\+1\d{10}$/.test(phone);
}

// ─── Route handler ────────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
    try {
        // Rate limit: 5 signups per minute per IP to prevent Twilio cost abuse
        const ip = getClientIp(req);
        if (isRateLimited('sms-signup', ip, 5)) {
            return NextResponse.json({ error: 'Too many requests. Please try again later.' }, { status: 429 });
        }

        const body = await req.json();
        const { phone, name } = body;

        // TCPA / CTIA: marketing texts need prior express written consent — an unchecked box the
        // customer ticked next to SMS_MARKETING_CONSENT_TEXT. No consent, no texts.
        if (body?.consent !== true) {
            return NextResponse.json(
                {
                    error: 'Please check the box to agree to receive text messages.',
                    consentText: SMS_MARKETING_CONSENT_TEXT,
                },
                { status: 400 }
            );
        }

        // Validate
        if (!phone) {
            return NextResponse.json({ error: 'Phone number is required.' }, { status: 400 });
        }

        const normalized = normalizePhone(phone);
        if (!isValidPhone(normalized)) {
            return NextResponse.json(
                { error: 'Please enter a valid US phone number.' },
                { status: 400 }
            );
        }

        // Keep proof of consent: number, exact wording shown, time and IP.
        try {
            const { adminClient } = await import('@/sanity/adminClient');
            await adminClient.create({
                _type: 'smsConsent',
                phone: normalized,
                name: typeof name === 'string' ? name.trim().slice(0, 80) : undefined,
                program: SMS_PROGRAM_NAME,
                consentText: SMS_MARKETING_CONSENT_TEXT,
                consentedAt: new Date().toISOString(),
                ip,
                topics: parseAlertTopics(body?.topics),
                source:
                    typeof body?.source === 'string' && body.source.trim()
                        ? body.source.trim().slice(0, 64)
                        : 'website-sms-signup',
            });
        } catch (logErr) {
            console.error('[SMS Signup] Could not store consent record:', logErr);
            return NextResponse.json(
                { error: 'We could not save your signup just now. Please try again.' },
                { status: 500 }
            );
        }

        // Try to send welcome text
        const client = getClient();

        if (!client) {
            // Twilio not yet configured — simulate success so UI can be tested
            console.log(`[SMS Signup — dev mode] Would text ${normalized}${name ? ` (${name})` : ''}`);
            return NextResponse.json({
                success: true,
                dev: true,
                message: 'Signup recorded (Twilio credentials not yet configured).',
                phone: normalized,
            });
        }

        const from =
            process.env.TWILIO_MESSAGING_SERVICE_SID
                ? undefined
                : process.env.TWILIO_PHONE_NUMBER || process.env.TWILIO_FROM_NUMBER;

        const messagingServiceSid = process.env.TWILIO_MESSAGING_SERVICE_SID;

        await client.messages.create({
            body: SMS_WELCOME_MESSAGE,
            to: normalized,
            ...(messagingServiceSid
                ? { messagingServiceSid }
                : { from }),
        });

        return NextResponse.json({ success: true, phone: normalized });
    } catch (err: unknown) {
        console.error('[SMS Signup Error]', err);

        // Surface friendly Twilio errors
        const twilioErr = err as { code?: number; message?: string };
        if (twilioErr.code === 21211) {
            return NextResponse.json({ error: 'Invalid phone number.' }, { status: 400 });
        }
        if (twilioErr.code === 21614) {
            return NextResponse.json(
                { error: 'This number cannot receive SMS messages.' },
                { status: 400 }
            );
        }

        return NextResponse.json(
            { error: 'Something went wrong. Please try again.' },
            { status: 500 }
        );
    }
}

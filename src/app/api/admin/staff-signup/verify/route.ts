import { randomInt } from 'node:crypto';
import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { hashStaffPin, logAdminAudit, type StaffRole } from '@/lib/adminAudit';
import { sendEmail } from '@/lib/email';
import { buildStaffWelcomePinEmail } from '@/lib/email-templates';
import { sendOrderSms } from '@/lib/sms';

interface VerificationDoc {
    _id: string;
    name: string;
    username: string;
    email: string;
    phone: string;
    role: StaffRole;
    store: string;
    approvedBy?: string;
    emailCodeHash: string;
    smsCodeHash: string;
    attempts?: number;
    consumed?: boolean;
    expiresAt: string;
}

const TRIVIAL_PINS = new Set([
    '0000',
    '1111',
    '2222',
    '3333',
    '4444',
    '5555',
    '6666',
    '7777',
    '8888',
    '9999',
    '1234',
    '4321',
    '2580',
]);

async function generateUniqueStaffPin(): Promise<{ pin: string; pinHash: string }> {
    const existingHashes = new Set(
        await adminClient.fetch<string[]>(`*[_type == "staffMember" && defined(pinHash)].pinHash`)
    );
    for (let i = 0; i < 40; i++) {
        const pin = String(randomInt(1000, 9999));
        if (TRIVIAL_PINS.has(pin)) continue;
        const pinHash = hashStaffPin(pin);
        if (!existingHashes.has(pinHash)) {
            return { pin, pinHash };
        }
    }
    const fallbackPin = String(randomInt(100000, 999999));
    return { pin: fallbackPin, pinHash: hashStaffPin(fallbackPin) };
}

export async function POST(req: Request) {
    let body: {
        verificationId?: unknown;
        emailCode?: unknown;
        smsCode?: unknown;
    };
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const verificationId = typeof body.verificationId === 'string' ? body.verificationId.trim() : '';
    const emailCode = typeof body.emailCode === 'string' ? body.emailCode.replace(/\D/g, '') : '';
    const smsCode = typeof body.smsCode === 'string' ? body.smsCode.replace(/\D/g, '') : '';

    if (!verificationId || emailCode.length !== 6 || smsCode.length !== 6) {
        return NextResponse.json(
            { error: 'Enter both the 6-digit email code and the 6-digit text message code.' },
            { status: 400 }
        );
    }

    try {
        const doc = await adminClient.fetch<VerificationDoc | null>(
            `*[_type == "staffSignupVerification" && _id == $verificationId][0]`,
            { verificationId }
        );
        if (!doc) {
            return NextResponse.json({ error: 'Verification session not found. Please start again.' }, { status: 404 });
        }
        if (doc.consumed) {
            return NextResponse.json({ error: 'This verification has already been completed.' }, { status: 409 });
        }
        if (new Date(doc.expiresAt).getTime() < Date.now()) {
            return NextResponse.json(
                { error: 'Verification codes expired. Please request a fresh code.' },
                { status: 410 }
            );
        }
        const attempts = doc.attempts ?? 0;
        if (attempts >= 5) {
            return NextResponse.json(
                { error: 'Too many failed attempts. Please request new verification codes.' },
                { status: 429 }
            );
        }

        const emailMatches = hashStaffPin(emailCode) === doc.emailCodeHash;
        const smsMatches = hashStaffPin(smsCode) === doc.smsCodeHash;

        if (!emailMatches || !smsMatches) {
            await adminClient
                .patch(doc._id)
                .set({ attempts: attempts + 1 })
                .commit();
            const msg =
                !emailMatches && !smsMatches
                    ? 'Both the email code and text message code did not match.'
                    : !emailMatches
                      ? 'The 6-digit email verification code did not match.'
                      : 'The 6-digit text message verification code did not match.';
            return NextResponse.json({ error: msg }, { status: 400 });
        }

        // Re-check uniqueness right before creation
        const existingUser = await adminClient.fetch<{ _id: string } | null>(
            `*[_type == "staffMember" && (lower(username) == $username || lower(email) == $email)][0]{ _id }`,
            { username: doc.username.toLowerCase(), email: doc.email.toLowerCase() }
        );
        if (existingUser) {
            return NextResponse.json(
                { error: 'That username or email is already registered.' },
                { status: 409 }
            );
        }

        const { pin, pinHash } = await generateUniqueStaffPin();
        const now = new Date().toISOString();

        await adminClient.create({
            _type: 'staffMember',
            name: doc.name,
            username: doc.username,
            email: doc.email,
            phone: doc.phone,
            role: doc.role,
            store: doc.store,
            pinHash,
            active: true,
            emailVerified: true,
            phoneVerified: true,
            approvedBy: doc.approvedBy || 'Manager Approval',
            createdAt: now,
        });

        await adminClient.patch(doc._id).set({ consumed: true, verifiedAt: now }).commit();

        const { subject, html, text } = buildStaffWelcomePinEmail({
            employeeName: doc.name,
            username: doc.username,
            pin,
            role: doc.role,
            store: doc.store,
        });

        const welcomeSms = `Hofherr Meat Co.: Welcome ${doc.name}! Your staff account @${doc.username} is active. Check your email (${doc.email}) for your private 4-digit counter PIN.`;

        const [emailResult, smsResult] = await Promise.all([
            sendEmail({ to: doc.email, subject, html, text }).catch(() => ({ success: false })),
            sendOrderSms(doc.phone, welcomeSms).catch(() => ({ success: false })),
            logAdminAudit({
                actor: { name: doc.name, role: doc.role },
                action: 'staff_signup_completed',
                target: `${doc.name} (@${doc.username})`,
                details: `Verified email & SMS · approved by ${doc.approvedBy || 'Manager'} · PIN emailed to ${doc.email}`,
            }),
        ]);

        return NextResponse.json({
            success: true,
            name: doc.name,
            username: doc.username,
            email: doc.email,
            role: doc.role,
            store: doc.store,
            pinEmailed: Boolean(emailResult?.success),
            smsConfirmed: Boolean(smsResult?.success),
        });
    } catch (err) {
        console.error('[staff-signup/verify] Error:', err);
        return NextResponse.json({ error: 'Could not complete employee account creation.' }, { status: 500 });
    }
}

import { randomInt } from 'node:crypto';
import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { hashStaffPin, verifyStaffInviteToken } from '@/lib/adminAudit';
import { sendEmail } from '@/lib/email';
import { buildStaffVerificationEmail } from '@/lib/email-templates';
import { sendOrderSms } from '@/lib/sms';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_ROLES = new Set(['butcher', 'cashier']);
const ALLOWED_STORES = new Set(['butcher', 'depot', 'all']);

function normalizeUsPhone(raw: string): string | null {
    const digits = raw.replace(/\D/g, '');
    if (digits.length === 10) return `+1${digits}`;
    if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
    return null;
}

function maskEmail(email: string): string {
    const [local, domain] = email.split('@');
    if (!local || !domain) return email;
    return `${local.slice(0, 2)}***@${domain}`;
}

function maskPhone(e164: string): string {
    return `***-***-${e164.slice(-4)}`;
}

export async function POST(req: Request) {
    let body: {
        name?: unknown;
        username?: unknown;
        email?: unknown;
        phone?: unknown;
        role?: unknown;
        store?: unknown;
        managerPin?: unknown;
        inviteToken?: unknown;
    };
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
    const rawUser =
        typeof body.username === 'string' && body.username.trim()
            ? body.username.trim()
            : name.split(/\s+/)[0] || '';
    const username = rawUser
        .toLowerCase()
        .replace(/[^a-z0-9._-]/g, '')
        .slice(0, 32);
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 120) : '';
    const phoneRaw = typeof body.phone === 'string' ? body.phone.trim() : '';
    const phone = normalizeUsPhone(phoneRaw);
    const role = typeof body.role === 'string' && ALLOWED_ROLES.has(body.role) ? body.role : 'butcher';
    const store = typeof body.store === 'string' && ALLOWED_STORES.has(body.store) ? body.store : 'all';
    const managerPin = typeof body.managerPin === 'string' ? body.managerPin.replace(/\D/g, '') : '';
    const inviteToken = typeof body.inviteToken === 'string' ? body.inviteToken.trim() : '';

    if (name.length < 2) {
        return NextResponse.json({ error: 'Enter your full name.' }, { status: 400 });
    }
    if (!username || username.length < 2) {
        return NextResponse.json({ error: 'Enter a valid username (letters/numbers).' }, { status: 400 });
    }
    if (!EMAIL_RE.test(email)) {
        return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
    }
    if (!phone) {
        return NextResponse.json({ error: 'Enter a valid 10-digit mobile phone number.' }, { status: 400 });
    }

    try {
        // Verify authorization: either a valid signed invite link OR an active Owner/Manager PIN
        let approvedBy = verifyStaffInviteToken(inviteToken);
        if (!approvedBy) {
            if (managerPin.length < 4 || managerPin.length > 6) {
                return NextResponse.json(
                    {
                        error: 'Enter an Owner or Manager approval PIN (or open the invite link from Staff & Audit).',
                    },
                    { status: 403 }
                );
            }
            const managerHash = hashStaffPin(managerPin);
            const approver = await adminClient.fetch<{ name: string; role: string } | null>(
                `*[_type == "staffMember" && pinHash == $managerHash && active != false && role in ["owner", "manager"]][0]{ name, role }`,
                { managerHash }
            );
            if (!approver) {
                return NextResponse.json(
                    { error: 'Invalid Manager/Owner approval PIN. Ask Sean or your shift manager.' },
                    { status: 403 }
                );
            }
            approvedBy = `${approver.name} (${approver.role})`;
        }

        // Check uniqueness for username & email
        const [existingUser, existingEmail] = await Promise.all([
            adminClient.fetch<{ _id: string } | null>(
                `*[_type == "staffMember" && lower(username) == $username][0]{ _id }`,
                { username }
            ),
            adminClient.fetch<{ _id: string } | null>(
                `*[_type == "staffMember" && lower(email) == $email][0]{ _id }`,
                { email }
            ),
        ]);
        if (existingUser) {
            return NextResponse.json(
                { error: `Username "@${username}" is already taken. Choose another username.` },
                { status: 409 }
            );
        }
        if (existingEmail) {
            return NextResponse.json(
                { error: 'An employee account with that email address already exists.' },
                { status: 409 }
            );
        }

        const emailCode = String(randomInt(100000, 999999));
        const smsCode = String(randomInt(100000, 999999));
        const now = new Date();
        const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();

        const verification = await adminClient.create({
            _type: 'staffSignupVerification',
            name,
            username,
            email,
            phone,
            role,
            store,
            approvedBy,
            emailCodeHash: hashStaffPin(emailCode),
            smsCodeHash: hashStaffPin(smsCode),
            attempts: 0,
            consumed: false,
            createdAt: now.toISOString(),
            expiresAt,
        });

        const { subject, html, text } = buildStaffVerificationEmail({
            employeeName: name,
            emailCode,
            expiresMinutes: 15,
        });
        const smsBody = `Hofherr Meat Co.: Your employee sign-up text verification code is ${smsCode}. Enter it along with the code emailed to you. Expires in 15 minutes.`;

        const [emailResult, smsResult] = await Promise.all([
            sendEmail({ to: email, subject, html, text }).catch(() => ({ success: false })),
            sendOrderSms(phone, smsBody).catch(() => ({ success: false })),
        ]);

        const emailSent = Boolean(emailResult?.success);
        const smsSent = Boolean(smsResult?.success);

        if (!emailSent && !smsSent) {
            return NextResponse.json(
                { error: 'Could not send verification email or SMS. Please verify your contact info and try again.' },
                { status: 502 }
            );
        }

        return NextResponse.json({
            success: true,
            verificationId: verification._id,
            emailSent,
            smsSent,
            maskedEmail: maskEmail(email),
            maskedPhone: maskPhone(phone),
        });
    } catch (err) {
        console.error('[staff-signup/start] Error:', err);
        return NextResponse.json({ error: 'Failed to start employee verification.' }, { status: 500 });
    }
}

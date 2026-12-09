import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { auth } from '@/auth';
import { adminClient } from '@/sanity/adminClient';
import { isGodModeActive } from '@/lib/godMode';
import { getActiveStaffActor, logAdminAudit } from '@/lib/adminAudit';
import { sendEmail } from '@/lib/email';

export const dynamic = 'force-dynamic';

interface PinThrottleRow {
    _id: string;
    failures?: number;
    lastFailureAt?: string;
    lockedUntil?: string;
    lockCount?: number;
}

interface AuditAlertRow {
    _id: string;
    actorName?: string;
    actorRole?: string;
    action?: string;
    target?: string;
    details?: string;
    createdAt?: string;
}

async function isAuthorized(req: Request): Promise<{ ok: boolean; email?: string; name?: string }> {
    const [session, cookieStore] = await Promise.all([auth(), cookies()]);
    const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
    const godBypass = isGodModeActive(host, cookieStore.get('hofherr_god_mode')?.value);
    if (session?.user?.isAdmin) {
        return { ok: true, email: session.user.email || undefined, name: session.user.name || undefined };
    }
    if (godBypass) {
        return { ok: true, email: 'owner@hofherrmeatco.com', name: 'Master Owner' };
    }
    return { ok: false };
}

async function pingSanity(): Promise<{ ok: boolean; ms: number }> {
    const start = Date.now();
    try {
        await adminClient.fetch(`count(*[_type == "product"])`);
        return { ok: true, ms: Date.now() - start };
    } catch {
        return { ok: false, ms: Date.now() - start };
    }
}

async function pingStripe(): Promise<{ ok: boolean; ms: number; mode: 'live' | 'test' | 'missing' }> {
    const key = (process.env.STRIPE_SECRET_KEY || '').trim();
    const mode = key.startsWith('sk_live_') || key.startsWith('rk_live_') ? 'live' : key ? 'test' : 'missing';
    if (!key) return { ok: false, ms: 0, mode };
    const start = Date.now();
    try {
        const res = await fetch('https://api.stripe.com/v1/balance', {
            headers: { Authorization: `Bearer ${key}` },
            cache: 'no-store',
        });
        return { ok: res.ok, ms: Date.now() - start, mode };
    } catch {
        return { ok: false, ms: Date.now() - start, mode };
    }
}

export async function GET(req: Request) {
    const access = await isAuthorized(req);
    if (!access.ok) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const since7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

    const [sanityPing, stripePing, throttles, lastBackup, sensitiveEvents, staffCount, failedPayments7d] =
        await Promise.all([
            pingSanity(),
            pingStripe(),
            adminClient
                .fetch<PinThrottleRow[]>(
                    `*[_type == "pinThrottle"] | order(lastFailureAt desc)[0...10]{ _id, failures, lastFailureAt, lockedUntil, lockCount }`
                )
                .catch(() => [] as PinThrottleRow[]),
            adminClient
                .fetch<{ createdAt?: string; actorName?: string } | null>(
                    `*[_type == "adminAuditLog" && action == "backup_export"] | order(createdAt desc)[0]{ createdAt, actorName }`
                )
                .catch(() => null),
            adminClient
                .fetch<AuditAlertRow[]>(
                    `*[_type == "adminAuditLog" && createdAt >= $since && action in ["refund_issued", "order_voided", "backup_export", "manual_weight_override", "staff_created", "staff_deactivated", "staff_pin_changed"]] | order(createdAt desc)[0...25]{ _id, actorName, actorRole, action, target, details, createdAt }`,
                    { since: since7d }
                )
                .catch(() => [] as AuditAlertRow[]),
            adminClient
                .fetch<number>(`count(*[_type == "staffMember" && active != false])`)
                .catch(() => 0),
            adminClient
                .fetch<number>(
                    `count(*[_type == "order" && createdAt >= $since && (status == "payment_failed" || balancePayment.status == "failed")])`,
                    { since: since7d }
                )
                .catch(() => 0),
        ]);

    const now = Date.now();
    const activeLockouts = throttles.filter(t => t.lockedUntil && Date.parse(t.lockedUntil) > now);
    const totalRecentPinFailures = throttles.reduce((sum, t) => sum + (t.failures || 0), 0);
    const lastBackupAgeDays = lastBackup?.createdAt
        ? Math.floor((now - Date.parse(lastBackup.createdAt)) / (24 * 60 * 60 * 1000))
        : null;

    const envChecks = {
        masterPinSet: Boolean((process.env.MASTER_STAFF_PIN || '').replace(/\D/g, '').length >= 4),
        pinPepperSet: Boolean(
            (process.env.STAFF_PIN_PEPPER || process.env.STAFF_PIN_SALT || process.env.AUTH_SECRET || '').trim()
        ),
        stripeWebhookSecretSet: Boolean((process.env.STRIPE_WEBHOOK_SECRET || '').trim()),
        cronSecretSet: Boolean((process.env.CRON_SECRET || '').trim()),
        emailAlertsReady: Boolean((process.env.RESEND_API_KEY || process.env.SENDGRID_API_KEY || '').trim()),
        smsAlertsReady: Boolean((process.env.BIRD_ACCESS_KEY || process.env.BIRD_API_KEY || '').trim()),
        stripeMode: stripePing.mode,
    };

    const alertEmailTarget =
        (process.env.ADMIN_ALERT_EMAIL || process.env.OWNER_EMAIL || access.email || 'butcher@hofherrmeatco.com').trim();

    return NextResponse.json({
        checkedAt: new Date(now).toISOString(),
        services: {
            sanity: sanityPing,
            stripe: { ok: stripePing.ok, ms: stripePing.ms, mode: stripePing.mode },
        },
        backup: {
            lastBackupAt: lastBackup?.createdAt || null,
            lastBackupBy: lastBackup?.actorName || null,
            ageDays: lastBackupAgeDays,
            stale: lastBackupAgeDays === null || lastBackupAgeDays >= 7,
        },
        security: {
            activeLockouts: activeLockouts.length,
            totalRecentPinFailures,
            throttles: throttles.slice(0, 5),
            activeStaffCount: typeof staffCount === 'number' ? staffCount : 0,
            failedPayments7d: typeof failedPayments7d === 'number' ? failedPayments7d : 0,
        },
        envChecks,
        alertEmailTarget,
        sensitiveEvents,
    });
}

export async function POST(req: Request) {
    const access = await isAuthorized(req);
    if (!access.ok) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    let body: { action?: unknown; email?: unknown };
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    }

    if (body.action === 'send_test_alert') {
        const to =
            typeof body.email === 'string' && body.email.includes('@')
                ? body.email.trim()
                : (process.env.ADMIN_ALERT_EMAIL || process.env.OWNER_EMAIL || access.email || '').trim();
        if (!to) {
            return NextResponse.json({ error: 'Enter an alert email address first.' }, { status: 400 });
        }

        const nowLabel = new Date().toLocaleString('en-US', {
            timeZone: 'America/Chicago',
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
        });

        const result = await sendEmail({
            to,
            subject: 'Hofherr Meat Co. — Safety & Outage Alert Test OK',
            text: `Your Hofherr Meat Co. Admin Safety & Outage Alerts are connected.\n\nSent: ${nowLabel} CT\nServices checked: Sanity CMS & Stripe Payments.\nYou can download a full backup anytime from Admin Tools → Download All Data.`,
            html: `<div style="font-family:Arial,sans-serif;max-width:560px;padding:20px;background:#111;color:#f5f5f5;border-radius:10px;border:1px solid #333;">
                <h2 style="margin:0 0 10px;color:#d4af37;">Hofherr Meat Co. — Safety Alert Test</h2>
                <p style="margin:0 0 12px;line-height:1.5;">Your Admin Safety &amp; Outage alert delivery is working.</p>
                <p style="margin:0 0 12px;font-size:13px;color:#ccc;"><strong>Sent:</strong> ${nowLabel} CT</p>
                <p style="margin:0;font-size:13px;color:#ccc;">If Sanity, Stripe, backups, or PIN lockouts trigger a warning, your team can act immediately from <strong>/admin → Admin Tools → Safety &amp; Alerts</strong>.</p>
            </div>`,
        });

        const actor = await getActiveStaffActor(access.name || access.email);
        await logAdminAudit({
            actor,
            action: 'safety_test_alert',
            target: to,
            details: result.success ? `Sent via ${result.provider || 'email'}` : `Failed: ${result.error || 'unknown'}`,
        });

        if (!result.success) {
            return NextResponse.json(
                { error: result.error || 'Email provider not configured yet.' },
                { status: 502 }
            );
        }

        return NextResponse.json({
            success: true,
            message: `Test alert sent to ${to} via ${result.provider || 'email'}.`,
        });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}

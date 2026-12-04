import { NextResponse } from 'next/server';
import { sendEmail } from '@/lib/email';

interface ErrorReportBody {
    url?: string;
    pathname?: string;
    referrer?: string;
    message?: string;
    digest?: string;
    stack?: string;
    userAgent?: string;
    viewport?: string;
    screen?: string;
    language?: string;
    timezone?: string;
}

const DEDUP_WINDOW_MS = 5 * 60 * 1000; // 5 min per identical error + route
const MAX_EMAILS_PER_HOUR = 15;
const CHICAGO_TIME_FORMATTER = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    dateStyle: 'medium',
    timeStyle: 'medium',
});
const recentFingerprints = new Map<string, number>();
let hourlyWindowStart = Date.now();
let hourlyCount = 0;

function escapeHtml(input: string): string {
    return input
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function clamp(val: unknown, maxLen: number): string {
    if (typeof val !== 'string') return '';
    return val.trim().slice(0, maxLen);
}

function parseBrowserSummary(ua: string): string {
    if (!ua) return 'Unknown browser';
    const browser =
        /Edg\/([\d.]+)/.exec(ua)?.[0].replace('Edg/', 'Edge ') ||
        /CriOS\/([\d.]+)/.exec(ua)?.[0].replace('CriOS/', 'Chrome (iOS) ') ||
        /Chrome\/([\d.]+)/.exec(ua)?.[0].replace('Chrome/', 'Chrome ') ||
        /Firefox\/([\d.]+)/.exec(ua)?.[0].replace('Firefox/', 'Firefox ') ||
        (/Safari\//.test(ua) && /Version\/([\d.]+)/.exec(ua)?.[1]
            ? `Safari ${/Version\/([\d.]+)/.exec(ua)?.[1]}`
            : null) ||
        'Other browser';

    const os = /iPhone/.test(ua)
        ? 'iPhone (iOS)'
        : /iPad/.test(ua)
          ? 'iPad (iPadOS)'
          : /Android/.test(ua)
            ? 'Android'
            : /Mac OS X/.test(ua)
              ? 'macOS'
              : /Windows/.test(ua)
                ? 'Windows'
                : /Linux/.test(ua)
                  ? 'Linux'
                  : 'Unknown OS';

    return `${browser} on ${os}`;
}

export async function POST(req: Request) {
    let body: ErrorReportBody;
    try {
        body = (await req.json()) as ErrorReportBody;
    } catch {
        return NextResponse.json({ ok: false, error: 'Invalid JSON' }, { status: 400 });
    }

    const url = clamp(body.url, 500);
    const pathname = clamp(body.pathname, 200) || '(unknown path)';
    const referrer = clamp(body.referrer, 500) || 'Direct / none';
    const message = clamp(body.message, 600) || 'Unknown runtime error';
    const digest = clamp(body.digest, 120);
    const stack = clamp(body.stack, 3000);
    const userAgent = clamp(body.userAgent || req.headers.get('user-agent') || '', 400);
    const viewport = clamp(body.viewport, 40) || 'unknown';
    const screen = clamp(body.screen, 40) || 'unknown';
    const language = clamp(body.language, 40) || 'unknown';
    const timezone = clamp(body.timezone, 80) || 'unknown';
    const browserSummary = parseBrowserSummary(userAgent);

    const now = Date.now();

    // Reset hourly budget window
    if (now - hourlyWindowStart > 60 * 60 * 1000) {
        hourlyWindowStart = now;
        hourlyCount = 0;
    }

    // Deduplicate identical error + route within 5 minutes
    const fingerprint = `${pathname}::${message.slice(0, 120)}`;
    const lastSent = recentFingerprints.get(fingerprint);
    if (lastSent && now - lastSent < DEDUP_WINDOW_MS) {
        return NextResponse.json({ ok: true, deduped: true });
    }

    if (hourlyCount >= MAX_EMAILS_PER_HOUR) {
        return NextResponse.json({ ok: true, rateLimited: true });
    }

    const timestampChicago = CHICAGO_TIME_FORMATTER.format(new Date(now));

    // Skip emailing during local development unless explicitly opted in
    const isDev = process.env.NODE_ENV !== 'production';
    if (isDev && process.env.FORCE_ERROR_EMAILS !== 'true') {
        console.warn('[Error Report API] Dev mode — skipped email send:', {
            pathname,
            message,
            browserSummary,
            viewport,
            timestampChicago,
        });
        return NextResponse.json({ ok: true, skippedInDev: true });
    }

    const recipient =
        process.env.ERROR_ALERT_EMAIL?.trim() ||
        process.env.ADMIN_EMAIL?.trim() ||
        'admin@hofherrmeats.com';

    recentFingerprints.set(fingerprint, now);
    hourlyCount += 1;

    const subject = `[Hofherr Site Snag] ${pathname} — ${message.slice(0, 60)}`;

    const html = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0d0d0d; color: #f0ece4; padding: 24px; border-radius: 12px; max-width: 680px;">
            <h2 style="margin: 0 0 6px; color: #cc0e1d; letter-spacing: 0.04em; text-transform: uppercase;">Hofherr Meat Co. — Page Hit a Snag</h2>
            <p style="margin: 0 0 18px; color: #c8c0b4; font-size: 13px;">A visitor hit the error boundary on the live site (${escapeHtml(timestampChicago)} CT).</p>
            <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 16px;">
                <tr><td style="padding: 8px 10px; color: #d4a853; font-weight: 700; border-bottom: 1px solid #242424; width: 140px;">Page</td><td style="padding: 8px 10px; border-bottom: 1px solid #242424;">${escapeHtml(url || pathname)}</td></tr>
                <tr><td style="padding: 8px 10px; color: #d4a853; font-weight: 700; border-bottom: 1px solid #242424;">Referrer</td><td style="padding: 8px 10px; border-bottom: 1px solid #242424;">${escapeHtml(referrer)}</td></tr>
                <tr><td style="padding: 8px 10px; color: #d4a853; font-weight: 700; border-bottom: 1px solid #242424;">Browser / OS</td><td style="padding: 8px 10px; border-bottom: 1px solid #242424;">${escapeHtml(browserSummary)}</td></tr>
                <tr><td style="padding: 8px 10px; color: #d4a853; font-weight: 700; border-bottom: 1px solid #242424;">Viewport / Screen</td><td style="padding: 8px 10px; border-bottom: 1px solid #242424;">${escapeHtml(viewport)} (screen ${escapeHtml(screen)})</td></tr>
                <tr><td style="padding: 8px 10px; color: #d4a853; font-weight: 700; border-bottom: 1px solid #242424;">Language / TZ</td><td style="padding: 8px 10px; border-bottom: 1px solid #242424;">${escapeHtml(language)} · ${escapeHtml(timezone)}</td></tr>
                <tr><td style="padding: 8px 10px; color: #d4a853; font-weight: 700; border-bottom: 1px solid #242424;">Error</td><td style="padding: 8px 10px; border-bottom: 1px solid #242424; color: #fca5a5;">${escapeHtml(message)}</td></tr>
                ${digest ? `<tr><td style="padding: 8px 10px; color: #d4a853; font-weight: 700; border-bottom: 1px solid #242424;">Digest</td><td style="padding: 8px 10px; border-bottom: 1px solid #242424; font-family: monospace;">${escapeHtml(digest)}</td></tr>` : ''}
            </table>
            <div style="font-size: 11px; color: #888; margin-bottom: 10px;"><strong>User-Agent:</strong> ${escapeHtml(userAgent)}</div>
            ${stack ? `<pre style="background: #161616; border: 1px solid #2a2a2a; border-radius: 8px; padding: 12px; font-size: 11px; color: #d4d4d4; overflow-x: auto; white-space: pre-wrap;">${escapeHtml(stack)}</pre>` : ''}
        </div>
    `;

    const text = [
        `Hofherr Meat Co. — Page Hit a Snag (${timestampChicago} CT)`,
        `Page: ${url || pathname}`,
        `Referrer: ${referrer}`,
        `Browser / OS: ${browserSummary}`,
        `Viewport / Screen: ${viewport} (screen ${screen})`,
        `Language / TZ: ${language} · ${timezone}`,
        `Error: ${message}`,
        digest ? `Digest: ${digest}` : '',
        `User-Agent: ${userAgent}`,
        stack ? `\nStack:\n${stack}` : '',
    ]
        .filter(Boolean)
        .join('\n');

    const result = await sendEmail({ to: recipient, subject, html, text });
    return NextResponse.json({ ok: result.success, provider: result.provider });
}


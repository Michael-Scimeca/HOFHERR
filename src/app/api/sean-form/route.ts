import { NextResponse } from 'next/server';
import { cookies, headers } from 'next/headers';
import { auth } from '@/auth';
import { isGodModeActive } from '@/lib/godMode';
import { sendEmail } from '@/lib/email';
import { adminClient } from '@/sanity/adminClient';
import { ALL_FIELDS, SECTIONS } from '@/app/checkout-details/seanFormData';

export const dynamic = 'force-dynamic';

const DOC_ID = 'seanFormAnswers';
const MAX_KEYS = 200;
const MAX_VALUE = 4000;

const escHtml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Same rule the /checkout-details page uses: an admin, or God Mode on the staging host. */
async function allowed(): Promise<boolean> {
    const h = await headers();
    const c = await cookies();
    const host = h.get('x-forwarded-host') || h.get('host');
    if (isGodModeActive(host, c.get('hofherr_god_mode')?.value)) return true;
    const session = await auth();
    return Boolean(session?.user?.isAdmin);
}

export async function GET() {
    if (!(await allowed())) return NextResponse.json({ error: 'Not allowed' }, { status: 401 });
    try {
        const doc = await adminClient.fetch<{ answersJson?: string; updatedAt?: string; submittedAt?: string } | null>(
            `*[_id == $id][0]{answersJson, updatedAt, submittedAt}`,
            { id: DOC_ID }
        );
        let answers: Record<string, string> = {};
        try {
            answers = doc?.answersJson ? JSON.parse(doc.answersJson) : {};
        } catch {
            answers = {};
        }
        return NextResponse.json({ answers, updatedAt: doc?.updatedAt ?? null, submittedAt: doc?.submittedAt ?? null });
    } catch {
        return NextResponse.json({ error: 'Could not load' }, { status: 500 });
    }
}

export async function POST(request: Request) {
    if (!(await allowed())) return NextResponse.json({ error: 'Not allowed' }, { status: 401 });
    let body: { answers?: unknown; submit?: unknown };
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: 'Bad request' }, { status: 400 });
    }
    if (!body.answers || typeof body.answers !== 'object' || Array.isArray(body.answers)) {
        return NextResponse.json({ error: 'Bad request' }, { status: 400 });
    }
    const clean: Record<string, string> = {};
    for (const [key, value] of Object.entries(body.answers as Record<string, unknown>).slice(0, MAX_KEYS)) {
        if (typeof value !== 'string' || key.length > 60) continue;
        clean[key] = value.slice(0, MAX_VALUE);
    }
    const now = new Date().toISOString();
    try {
        await adminClient.createIfNotExists({ _id: DOC_ID, _type: 'seanFormAnswers' });
        const set: Record<string, string> = { answersJson: JSON.stringify(clean), updatedAt: now };
        if (body.submit === true) set.submittedAt = now;
        await adminClient.patch(DOC_ID).set(set).commit();

        let emailed = false;
        if (body.submit === true) {
            const alertTo =
                process.env.ALERT_EMAIL?.trim() ||
                process.env.SHOP_EMAIL?.trim() ||
                process.env.ADMIN_EMAIL?.trim();
            if (alertTo) {
                const filledCount = ALL_FIELDS.filter(f => Boolean(clean[f.id]?.trim())).length;
                const h = await headers();
                const host = h.get('x-forwarded-host') || h.get('host') || 'meat-hofherr.netlify.app';
                const proto = host.startsWith('localhost') ? 'http' : 'https';
                const answersUrl = `${proto}://${host}/checkout-details/answers`;

                const textSummary = SECTIONS.map(sec => {
                    const rows = sec.fields
                        .map(f => `  - ${f.label}: ${clean[f.id]?.trim() || '(blank)'}`)
                        .join('\n');
                    return `${sec.title}\n${rows}`;
                }).join('\n\n');

                const htmlSections = SECTIONS.map(sec => {
                    const rows = sec.fields
                        .map(f => {
                            const val = clean[f.id]?.trim();
                            return `<tr><td style="padding:6px 10px;border-bottom:1px solid #eee;color:#444;vertical-align:top;width:48%;">${escHtml(f.label)}</td><td style="padding:6px 10px;border-bottom:1px solid #eee;font-weight:${val ? '600' : '400'};color:${val ? '#111' : '#999'};">${val ? escHtml(val).replace(/\n/g, '<br/>') : 'Not answered'}</td></tr>`;
                        })
                        .join('');
                    return `<h3 style="margin:20px 0 8px;font-size:15px;color:#8b1e24;">${escHtml(sec.title)}</h3><table style="width:100%;border-collapse:collapse;font-size:13px;">${rows}</table>`;
                }).join('');

                try {
                    const result = await sendEmail({
                        to: alertTo,
                        subject: `[Hofherr] Sean submitted his Go-Live form (${filledCount}/${ALL_FIELDS.length} answered)`,
                        text: `Sean just submitted his Go-Live checklist (${filledCount} of ${ALL_FIELDS.length} answered).\n\nView live page: ${answersUrl}\n\n${textSummary}`,
                        html: `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:720px;margin:0 auto;color:#111;">
                            <h2 style="margin:0 0 8px;">Sean submitted his Go-Live answers</h2>
                            <p style="margin:0 0 16px;color:#444;"><strong>${filledCount} of ${ALL_FIELDS.length}</strong> questions answered. <a href="${escHtml(answersUrl)}" style="color:#8b1e24;font-weight:700;">Open saved answers page →</a></p>
                            ${htmlSections}
                        </div>`,
                    });
                    emailed = result.success;
                } catch (err) {
                    console.error('[sean-form] email notification failed', err);
                }
            }
        }

        return NextResponse.json({
            ok: true,
            updatedAt: now,
            submittedAt: body.submit === true ? now : undefined,
            emailed,
        });
    } catch {
        return NextResponse.json({ error: 'Could not save' }, { status: 500 });
    }
}

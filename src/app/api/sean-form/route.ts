import { NextResponse } from 'next/server';
import { cookies, headers } from 'next/headers';
import { auth } from '@/auth';
import { isGodModeActive } from '@/lib/godMode';
import { adminClient } from '@/sanity/adminClient';

export const dynamic = 'force-dynamic';

const DOC_ID = 'seanFormAnswers';
const MAX_KEYS = 200;
const MAX_VALUE = 4000;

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
        return NextResponse.json({ ok: true, updatedAt: now, submittedAt: body.submit === true ? now : undefined });
    } catch {
        return NextResponse.json({ error: 'Could not save' }, { status: 500 });
    }
}

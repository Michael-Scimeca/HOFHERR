import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { adminClient } from '@/sanity/adminClient';

export const dynamic = 'force-dynamic';

/**
 * GET /api/health
 * Cheap, public status check for uptime monitors and the counter's downtime banner.
 * It reports only ok/failed per dependency, never keys, counts, names or error text.
 *   Sanity: one tiny read.   Stripe: one balance read (only if a key is set).
 * HTTP 200 when everything is ok, 503 when anything is down so monitors page someone.
 */
async function withTimeout<T>(p: Promise<T>, ms = 4000): Promise<T> {
    return await Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

export async function GET() {
    const checks: Record<string, 'ok' | 'down' | 'not_configured'> = {};

    try {
        await withTimeout(adminClient.fetch(`count(*[_type == "order"][0...1])`));
        checks.sanity = 'ok';
    } catch {
        checks.sanity = 'down';
    }

    const key = (process.env.STRIPE_SECRET_KEY || '').trim().replace(/^["']|["']$/g, '');
    if (key) {
        try {
            await withTimeout(new Stripe(key).balance.retrieve());
            checks.stripe = 'ok';
        } catch {
            checks.stripe = 'down';
        }
    } else {
        checks.stripe = 'not_configured';
    }

    const down = Object.values(checks).includes('down');
    return NextResponse.json(
        { status: down ? 'degraded' : 'ok', checks, time: new Date().toISOString() },
        { status: down ? 503 : 200, headers: { 'Cache-Control': 'no-store' } }
    );
}

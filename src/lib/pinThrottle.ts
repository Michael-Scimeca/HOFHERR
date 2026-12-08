import { createHash } from 'node:crypto';
import { adminClient } from '@/sanity/adminClient';

/**
 * Counter PIN guessing protection that survives serverless restarts (state lives in Sanity, not in memory).
 * After MAX_FAILURES wrong PINs from one network address the counter is locked for a growing wait
 * (5 min, then 15, then 60). A correct PIN clears the counter. Fails open if Sanity cannot be reached,
 * so a Sanity outage never stops the counter from clocking in.
 */
const MAX_FAILURES = 8;
const LOCK_STEPS_MS = [5, 15, 60].map(m => m * 60 * 1000);
const WINDOW_MS = 30 * 60 * 1000;

interface ThrottleDoc {
    failures?: number;
    lastFailureAt?: string;
    lockedUntil?: string;
    lockCount?: number;
}

function keyFor(req: Request): string {
    const ip = req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    return `pinThrottle.${createHash('sha256').update(ip).digest('hex').slice(0, 24)}`;
}

/** Returns minutes left if this address is locked out, otherwise 0. */
export async function pinLockMinutesLeft(req: Request): Promise<number> {
    try {
        const doc = await adminClient.getDocument<ThrottleDoc>(keyFor(req));
        const until = doc?.lockedUntil ? Date.parse(doc.lockedUntil) : 0;
        return until > Date.now() ? Math.ceil((until - Date.now()) / 60000) : 0;
    } catch {
        return 0;
    }
}

export async function recordPinFailure(req: Request): Promise<void> {
    try {
        const id = keyFor(req);
        const doc = await adminClient.getDocument<ThrottleDoc>(id);
        const now = Date.now();
        const stale = !doc?.lastFailureAt || now - Date.parse(doc.lastFailureAt) > WINDOW_MS;
        const failures = (stale ? 0 : doc?.failures ?? 0) + 1;
        let lockCount = doc?.lockCount ?? 0;
        let lockedUntil: string | undefined;
        let nextFailures = failures;
        if (failures >= MAX_FAILURES) {
            lockedUntil = new Date(now + LOCK_STEPS_MS[Math.min(lockCount, LOCK_STEPS_MS.length - 1)]).toISOString();
            lockCount += 1;
            nextFailures = 0;
        }
        await adminClient.createOrReplace({
            _id: id,
            _type: 'pinThrottle',
            failures: nextFailures,
            lastFailureAt: new Date(now).toISOString(),
            lockCount,
            ...(lockedUntil ? { lockedUntil } : {}),
        });
    } catch (err) {
        console.error('[pinThrottle] could not record failure', err);
    }
}

export async function clearPinFailures(req: Request): Promise<void> {
    try {
        const id = keyFor(req);
        const doc = await adminClient.getDocument<ThrottleDoc>(id);
        if (doc) await adminClient.delete(id);
    } catch {
        /* best effort */
    }
}

export function lockedResponseBody(minutes: number) {
    return { error: `Too many wrong PINs. This counter is locked for about ${minutes} minute${minutes === 1 ? '' : 's'}. Ask a manager.` };
}

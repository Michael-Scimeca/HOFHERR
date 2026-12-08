import { createHash } from 'node:crypto';
import { adminClient } from '@/sanity/adminClient';

/**
 * Small request limiter that survives serverless restarts (state lives in Sanity).
 * Allows `max` requests per `windowMs` per network address and bucket name.
 * Fails open if Sanity cannot be reached, so an outage never blocks real customers.
 */
export async function rateLimited(req: Request, bucket: string, max: number, windowMs: number): Promise<boolean> {
    try {
        const ip =
            req.headers.get('x-nf-client-connection-ip') ||
            req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
            'unknown';
        const id = `rateLimit.${bucket}.${createHash('sha256').update(ip).digest('hex').slice(0, 24)}`;
        const doc = await adminClient.getDocument<{ count?: number; windowStart?: string }>(id);
        const now = Date.now();
        const fresh = !doc?.windowStart || now - Date.parse(doc.windowStart) > windowMs;
        const count = (fresh ? 0 : doc?.count ?? 0) + 1;
        await adminClient.createOrReplace({
            _id: id,
            _type: 'pinThrottle',
            failures: count,
            count,
            windowStart: fresh ? new Date(now).toISOString() : doc?.windowStart,
            lastFailureAt: new Date(now).toISOString(),
        });
        return count > max;
    } catch (err) {
        console.error('[rateLimit] check failed, allowing request', err);
        return false;
    }
}

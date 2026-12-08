import { adminClient } from '@/sanity/adminClient';

/**
 * Stripe can send the same event more than once (it retries for up to three days).
 * We record each event ID once it has been fully handled and skip repeats.
 * Fails open: if Sanity cannot be reached we process the event (fulfillment is already safe to repeat).
 */
const idFor = (eventId: string) => `stripeEvent.${eventId.replace(/[^A-Za-z0-9_.-]/g, '_')}`;

export async function eventAlreadyHandled(eventId: string): Promise<boolean> {
    try {
        return Boolean(await adminClient.getDocument(idFor(eventId)));
    } catch {
        return false;
    }
}

export async function markEventHandled(eventId: string, type: string): Promise<void> {
    try {
        await adminClient.createIfNotExists({
            _id: idFor(eventId),
            _type: 'pinThrottle',
            failures: 0,
            lastFailureAt: new Date().toISOString(),
            eventType: type,
            handledAt: new Date().toISOString(),
        });
    } catch (err) {
        console.error('[webhookDedupe] could not record event', err);
    }
}

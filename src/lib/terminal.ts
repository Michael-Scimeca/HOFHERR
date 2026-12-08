/**
 * Stripe Terminal (server-driven) helpers for the walk-in counter.
 * No extra npm package: the `stripe` server SDK already covers readers, locations and PaymentIntents.
 * Card entry happens only on the reader, so card numbers never touch this app (PCI SAQ C / P2PE scope).
 */
import Stripe from 'stripe';
import { adminClient } from '@/sanity/adminClient';
import { auth } from '@/auth';
import { decrementStock } from '@/lib/decrementStock';
import { getActiveStaffActor, logAdminAudit } from '@/lib/adminAudit';

export type CounterStore = 'butcher' | 'depot';

export function getStripe(): Stripe {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) throw new Error('STRIPE_SECRET_KEY is not set');
    return new Stripe(key);
}

export function isTestMode(): boolean {
    const k = process.env.STRIPE_SECRET_KEY || '';
    return k.startsWith('sk_test_') || k.startsWith('rk_test_');
}

/** Real session in production. On localhost the check is only skipped when Stripe is in test mode. */
export async function requireCounterAdmin(): Promise<boolean> {
    if (process.env.NODE_ENV === 'development' && isTestMode()) return true;
    const session = await auth();
    return Boolean(session?.user?.isAdmin);
}

const LOCATIONS: Record<CounterStore, { name: string; address: Stripe.Terminal.LocationCreateParams['address'] }> = {
    butcher: {
        name: 'Hofherr Meat Co. Northfield (The Butcher Shop)',
        address: { line1: '300 Happ Rd', city: 'Northfield', state: 'IL', postal_code: '60093', country: 'US' },
    },
    depot: {
        name: 'Hofherr Meat Co. Winnetka (The Depot)',
        address: { line1: '754 Elm St', city: 'Winnetka', state: 'IL', postal_code: '60093', country: 'US' },
    },
};

/** One Terminal Location per store keeps card sales and reports separate (ST-2 sites). */
export async function ensureLocation(store: CounterStore): Promise<string> {
    const envId = process.env[store === 'depot' ? 'STRIPE_TERMINAL_LOCATION_DEPOT' : 'STRIPE_TERMINAL_LOCATION_BUTCHER'];
    if (envId) return envId;
    const stripe = getStripe();
    const wanted = LOCATIONS[store];
    const existing = await stripe.terminal.locations.list({ limit: 100 });
    const hit = existing.data.find(l => l.display_name === wanted.name);
    if (hit) return hit.id;
    const created = await stripe.terminal.locations.create({ display_name: wanted.name, address: wanted.address! });
    return created.id;
}

interface WalkInOrderDoc {
    _id: string;
    _rev: string;
    orderNumber?: string;
    status?: string;
    total?: number;
    metadata?: { store_id?: string };
    items?: { name?: string; qty?: number }[];
    walkIn?: { paymentIntentId?: string; readerId?: string };
}

/**
 * Marks a card walk-in sale paid once Stripe says the PaymentIntent succeeded. Safe to call many times.
 * Returns the PaymentIntent status so the counter screen can poll.
 */
export async function finalizeCardSale(orderId: string): Promise<{ state: string; message?: string }> {
    const order = await adminClient.fetch<WalkInOrderDoc | null>(
        `*[_type == "order" && _id == $id][0]{ _id, _rev, orderNumber, status, total, metadata, items, walkIn }`,
        { id: orderId }
    );
    if (!order) return { state: 'missing', message: 'Order not found.' };
    if (order.status === 'completed') return { state: 'succeeded' };
    const piId = order.walkIn?.paymentIntentId;
    if (!piId) return { state: 'awaiting_reader' };

    const stripe = getStripe();
    const pi = await stripe.paymentIntents.retrieve(piId);

    if (pi.status === 'succeeded') {
        const claimed = await adminClient
            .patch(order._id)
            .ifRevisionId(order._rev)
            .set({
                status: 'completed',
                pickedUpAt: new Date().toISOString(),
                'walkIn.paidAt': new Date().toISOString(),
                'walkIn.chargeId': typeof pi.latest_charge === 'string' ? pi.latest_charge : undefined,
            })
            .commit()
            .then(() => true)
            .catch(() => false);
        if (claimed) {
            await decrementStock(
                (order.items ?? []).map(i => ({ name: String(i.name ?? ''), qty: Math.max(1, Number(i.qty) || 1) }))
            ).catch(err => console.error('[Terminal] stock decrement failed:', err));
            const actor = await getActiveStaffActor();
            await logAdminAudit({
                actor,
                action: 'walk_in_card_sale',
                target: order.orderNumber || order._id,
                details: `Card sale ${(pi.amount / 100).toFixed(2)} via reader ${order.walkIn?.readerId ?? ''}`,
            });
        }
        return { state: 'succeeded' };
    }
    if (pi.status === 'canceled') return { state: 'canceled' };
    if (pi.last_payment_error) {
        return { state: 'failed', message: pi.last_payment_error.message || 'Card was declined.' };
    }
    return { state: pi.status === 'requires_payment_method' ? 'waiting_for_card' : pi.status };
}

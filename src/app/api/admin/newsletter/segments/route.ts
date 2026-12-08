import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { auth } from '@/auth';
import { adminClient } from '@/sanity/adminClient';
import { suppressionDocId } from '@/lib/unsubscribe';
import { isGodModeActive } from '@/lib/godMode';

export interface CustomerSegment {
    id: string;
    label: string;
    desc: string;
    emails: string[];
    count: number;
}

interface OrderHistoryRow {
    createdAt?: string;
    total?: number;
    status?: string;
    items?: { name?: string }[];
    customer?: { email?: string };
    metadata?: { customer_email?: string; store_id?: string };
}

/**
 * GET /api/admin/newsletter/segments?item=brisket
 * Computes live order-history email segments from Sanity orders (automatically filtering
 * out CAN-SPAM unsubscribed addresses in `emailSuppression`).
 */
export async function GET(req: Request) {
    const [session, cookieStore] = await Promise.all([auth(), cookies()]);
    const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
    const isGodMode = isGodModeActive(host, cookieStore.get('hofherr_god_mode')?.value);

    if (!session?.user?.isAdmin && !isGodMode) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const customItem = (searchParams.get('item') || '').trim().toLowerCase();

    try {
        const [orders, suppressedIds] = await Promise.all([
            adminClient.fetch<OrderHistoryRow[]>(
                `*[_type == "order" && status != "cancelled"]{
                    createdAt, total, status,
                    items[]{ name },
                    customer->{ email },
                    metadata{ customer_email, store_id }
                }`
            ),
            adminClient.fetch<string[]>(`*[_type == "emailSuppression"]._id`).catch(() => []),
        ]);

        const suppressed = new Set(suppressedIds || []);
        const nowMs = Date.now();
        const thirtyDaysAgoMs = nowMs - 30 * 86_400_000;

        // Aggregate per customer email
        const byEmail = new Map<
            string,
            {
                orders: number;
                spendCents: number;
                lastOrderMs: number;
                stores: Set<string>;
                itemNames: string[];
            }
        >();

        for (const o of orders || []) {
            const rawEmail = (o.metadata?.customer_email || o.customer?.email || '').trim().toLowerCase();
            if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) continue;
            if (suppressed.has(suppressionDocId(rawEmail))) continue;

            const rec = byEmail.get(rawEmail) || {
                orders: 0,
                spendCents: 0,
                lastOrderMs: 0,
                stores: new Set<string>(),
                itemNames: [],
            };
            rec.orders += 1;
            rec.spendCents += typeof o.total === 'number' ? o.total : 0;
            const ts = o.createdAt ? Date.parse(o.createdAt) : 0;
            if (Number.isFinite(ts) && ts > rec.lastOrderMs) rec.lastOrderMs = ts;
            rec.stores.add(o.metadata?.store_id === 'depot' ? 'depot' : 'butcher');
            for (const it of o.items || []) {
                if (it?.name) rec.itemNames.push(it.name.toLowerCase());
            }
            byEmail.set(rawEmail, rec);
        }

        const collect = (predicate: (r: NonNullable<ReturnType<typeof byEmail.get>>) => boolean): string[] => {
            const out: string[] = [];
            for (const [email, rec] of byEmail.entries()) {
                if (predicate(rec)) out.push(email);
            }
            return out;
        };

        const segments: CustomerSegment[] = [
            {
                id: 'all_buyers',
                label: 'All Past Buyers',
                desc: 'Every customer who has placed an online order (unsubscribes excluded)',
                emails: collect(() => true),
                count: 0,
            },
            {
                id: 'butcher_buyers',
                label: 'Northfield Butcher Buyers',
                desc: 'Ordered from 300 Happ Rd',
                emails: collect(r => r.stores.has('butcher')),
                count: 0,
            },
            {
                id: 'depot_buyers',
                label: 'Winnetka Depot Buyers',
                desc: 'Ordered from 754 Elm St (great for lunch & pastry promos)',
                emails: collect(r => r.stores.has('depot')),
                count: 0,
            },
            {
                id: 'vip_repeat',
                label: 'VIP Repeat Buyers',
                desc: '2+ orders or $250+ lifetime spend',
                emails: collect(r => r.orders >= 2 || r.spendCents >= 25_000),
                count: 0,
            },
            {
                id: 'brisket_roast',
                label: 'Brisket, Steak & Holiday Roasts',
                desc: 'Bought brisket, ribeye, prime rib, tenderloin, or holiday roasts',
                emails: collect(r =>
                    r.itemNames.some(n =>
                        /brisket|ribeye|prime\s*rib|tenderloin|filet|roast|turkey|strip/i.test(n)
                    )
                ),
                count: 0,
            },
            {
                id: 'sausage_pork',
                label: 'House Sausages & Pork',
                desc: 'Bought house sausages, bacon, pork chops, or ribs',
                emails: collect(r =>
                    r.itemNames.some(n => /sausage|brat|bacon|pork|rib|chorizo|andouille/i.test(n))
                ),
                count: 0,
            },
            {
                id: 'lapsed_30d',
                label: 'Lapsed (30+ Days)',
                desc: 'Ordered before, but not in the last 30 days — ideal for win-back',
                emails: collect(r => r.lastOrderMs > 0 && r.lastOrderMs < thirtyDaysAgoMs),
                count: 0,
            },
        ];

        if (customItem) {
            segments.unshift({
                id: `custom_${customItem}`,
                label: `Bought "${customItem}"`,
                desc: `Customers whose order history includes "${customItem}"`,
                emails: collect(r => r.itemNames.some(n => n.includes(customItem))),
                count: 0,
            });
        }

        for (const seg of segments) {
            seg.count = seg.emails.length;
        }

        return NextResponse.json({ segments });
    } catch (err) {
        console.error('[Newsletter Segments] Error:', err);
        return NextResponse.json({ error: 'Failed to compute segments' }, { status: 500 });
    }
}


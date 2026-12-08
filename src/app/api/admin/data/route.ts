import { NextResponse } from 'next/server';
import { cookies, headers } from 'next/headers';
import { adminClient } from '@/sanity/adminClient';
import { auth } from '@/auth';
import { estimateStandardLb, isWeightedPrice } from '@/app/online-orders/storefrontData';
import { isGodModeActive } from '@/lib/godMode';

export async function GET() {
    try {
        const [session, cookieStore, hdrs] = await Promise.all([auth(), cookies(), headers()]);
        const host = hdrs.get('x-forwarded-host') || hdrs.get('host');
        const isGodMode = isGodModeActive(host, cookieStore.get('hofherr_god_mode')?.value);

        if (!session?.user && !isGodMode) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // Secure check: Must be an admin
        if (!session?.user?.isAdmin && !isGodMode) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        const [orders, categories, products, restocks] = await Promise.all([
            adminClient.fetch(`*[_type == "order"] | order(createdAt desc) {
                _id,
                orderNumber,
                customer->{name, email, phone},
                items,
                total,
                status,
                createdAt,
                pickupTime,
                metadata,
                noShow,
                stripeSessionId,
                consent,
                balancePayment,
                weighedData,
                refunds,
                source,
                subtotalCents,
                taxCents,
                taxBreakdown,
                walkIn{tender,cashTenderedCents,changeCents}
            }`),
            adminClient.fetch(`*[_type == "category"]`),
            adminClient.fetch(`*[_type == "product"] { _id, name, taxCategory, description, category->{name} }`),
            adminClient.fetch(`*[_type == "restockRequest"] | order(createdAt desc)`)
        ]);

        // Backfill CMS taxCategory & estLb onto any legacy order items so Counter & Close-Out always match Checkout
        const productTaxMap = new Map<string, 'grocery' | 'general'>();
        const productDescMap = new Map<string, string>();
        for (const p of (products || []) as { name?: string; taxCategory?: string; description?: string }[]) {
            if (p.name && (p.taxCategory === 'grocery' || p.taxCategory === 'general')) {
                productTaxMap.set(p.name, p.taxCategory);
            }
            if (p.name && typeof p.description === 'string' && p.description.trim()) {
                productDescMap.set(p.name, p.description.trim());
            }
        }
        const enrichedOrders = ((orders || []) as {
            items?: { name?: string; price?: string | number; taxCategory?: string; estLb?: number }[];
        }[]).map(o => ({
            ...o,
            items: Array.isArray(o.items)
                ? o.items.map(it => {
                      const next = { ...it };
                      if (next.taxCategory !== 'grocery' && next.taxCategory !== 'general') {
                          const cmsCat = next.name ? productTaxMap.get(next.name) : undefined;
                          if (cmsCat) next.taxCategory = cmsCat;
                      }
                      if (
                          (typeof next.estLb !== 'number' || next.estLb <= 0) &&
                          next.name &&
                          isWeightedPrice(String(next.price ?? ''))
                      ) {
                          next.estLb = estimateStandardLb(next.name, productDescMap.get(next.name));
                      }
                      return next;
                  })
                : o.items,
        }));

        return NextResponse.json({ orders: enrichedOrders, categories, products, restocks });

    } catch (error: unknown) {
        console.error('Admin data fetch error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

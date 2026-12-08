import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { adminClient } from '@/sanity/adminClient';
import { auth } from '@/auth';

export async function GET() {
    try {
        const session = await auth();
        const cookieStore = await cookies();
        const isGodMode =
            process.env.NODE_ENV !== 'production' &&
            cookieStore.get('hofherr_god_mode')?.value === 'true';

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
                refunds
            }`),
            adminClient.fetch(`*[_type == "category"]`),
            adminClient.fetch(`*[_type == "product"] { _id, name, taxCategory, category->{name} }`),
            adminClient.fetch(`*[_type == "restockRequest"] | order(createdAt desc)`)
        ]);

        // Backfill CMS taxCategory onto any legacy order items that were saved before per-item taxCategory persistence
        const productTaxMap = new Map<string, 'grocery' | 'general'>();
        for (const p of (products || []) as { name?: string; taxCategory?: string }[]) {
            if (p.name && (p.taxCategory === 'grocery' || p.taxCategory === 'general')) {
                productTaxMap.set(p.name, p.taxCategory);
            }
        }
        const enrichedOrders = ((orders || []) as { items?: { name?: string; taxCategory?: string }[] }[]).map(o => ({
            ...o,
            items: Array.isArray(o.items)
                ? o.items.map(it => {
                      if (it.taxCategory === 'grocery' || it.taxCategory === 'general') return it;
                      const cmsCat = it.name ? productTaxMap.get(it.name) : undefined;
                      return cmsCat ? { ...it, taxCategory: cmsCat } : it;
                  })
                : o.items,
        }));

        return NextResponse.json({ orders: enrichedOrders, categories, products, restocks });

    } catch (error: any) {
        console.error('Admin data fetch error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

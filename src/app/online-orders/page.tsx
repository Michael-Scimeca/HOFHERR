import type { Metadata } from 'next';
import { Suspense } from 'react';
import { draftMode } from 'next/headers';
import { getClient } from '@/sanity/client';
import { adminClient } from '@/sanity/adminClient';
import { CATEGORIES_QUERY } from '@/sanity/queries';
import CustomOrdersPage from './OnlineOrdersClient';
import { BUTCHER_SHOP_CATEGORIES } from './butcherCatalogData';
import { toProductSlug } from './storefrontData';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
    title: 'Order Online | Hofherr Meat Co. — Butcher Shop & Winnetka Depot',
    description:
        'Order dry-aged prime steaks, custom butcher cuts, house sausages, and Winnetka Depot prepared foods online for pickup — pay at the counter with zero online card fees.',
};

const DESIGN_SYSTEM_ICONS: Record<string, string> = {
    specials: '/icons/onsale.svg',
    beef: '/icons/cow.svg',
    pork: '/icons/pig.svg',
    chicken: '/icons/chicken.svg',
    sausage: '/icons/suage.svg',
    deli: '/icons/hamcheese.svg',
    prepared: '/icons/prepared.svg',
    lamb: '/icons/lamb.svg',
    seafood: '/icons/fish.svg',
    veal: '/icons/veal.svg',
    turkey: '/icons/turkey.svg',
    duck: '/icons/duck.svg',
    game: '/icons/game.svg',
    soups: '/icons/stocksoup.svg',
    'soups-stocks': '/icons/stocksoup.svg',
    catering: '/icons/catering.svg',
    pastries: '/icons/pastries.svg',
    'hot-beverages': '/icons/hotbeverage.svg',
    'grab-go': '/icons/grabgo.svg',
    produce: '/icons/produce.svg',
    dairy: '/icons/dairy.svg',
    cheese: '/icons/cheese.svg',
    pantry: '/icons/pantry.svg',
    bread: '/icons/bread.svg',
    beverages: '/icons/coldbeverage.svg',
    swag: '/icons/swag.svg',
    festival: '/icons/festival.svg',
};

function applyDesignSystemIcons<T extends { id?: string; icon?: string }>(categories: T[]): T[] {
    return categories.map(cat => ({
        ...cat,
        icon: (cat.id && DESIGN_SYSTEM_ICONS[cat.id]) || cat.icon,
    }));
}

export async function OnlineOrdersView({ testRunMode = false }: { testRunMode?: boolean }) {
    const { isEnabled: preview } = await draftMode();
    const sanityClient = preview ? getClient(true) : adminClient;

    let sanityButcher = [];
    let sanityDepot = [];

    try {
        [sanityButcher, sanityDepot] = await Promise.all([
            sanityClient.fetch(CATEGORIES_QUERY, { store: 'butcher' }, { cache: 'no-store' }),
            sanityClient.fetch(CATEGORIES_QUERY, { store: 'depot' }, { cache: 'no-store' }),
        ]);
    } catch (e) {
        console.warn('Sanity fetch failed, using fallback data:', e);
    }

    // Use live Sanity categories & products for Northfield Butcher so /admin/inventory
    // (stock, prices, salePrice, Visible/Featured/New flags) stays 100% in sync with /online-orders.
    // Fall back to static BUTCHER_SHOP_CATEGORIES only if Sanity is unreachable/empty.
    const syncedButcher =
        Array.isArray(sanityButcher) && sanityButcher.length > 0
            ? sanityButcher
            : BUTCHER_SHOP_CATEGORIES;

    const allCategories = [...syncedButcher, ...(Array.isArray(sanityDepot) ? sanityDepot : [])];
    const productSchemaItems = allCategories.flatMap((cat: { items?: { name?: string; price?: string; desc?: string; image?: string; stockStatus?: string }[] }) =>
        (cat.items ?? []).map((item) => {
            const priceMatch = typeof item.price === 'string' ? item.price.match(/(\d+(?:\.\d+)?)/) : null;
            const slug = item.name ? toProductSlug(item.name) : '';
            return {
                '@type': 'Product',
                name: item.name,
                description: item.desc || `${item.name} — cut to order at Hofherr Meat Co., Northfield IL.`,
                ...(item.image ? { image: item.image.startsWith('http') ? item.image : `https://hofherrmeatco.com${item.image}` } : {}),
                url: `https://hofherrmeatco.com/online-orders?item=${slug}`,
                offers: {
                    '@type': 'Offer',
                    priceCurrency: 'USD',
                    ...(priceMatch ? { price: priceMatch[1] } : {}),
                    // Per-lb items: say the price is per pound, so search engines don't read "$42.99" as the item price.
                    ...(priceMatch && typeof item.price === 'string' && /\/\s*lb\b/i.test(item.price)
                        ? {
                              priceSpecification: {
                                  '@type': 'UnitPriceSpecification',
                                  price: priceMatch[1],
                                  priceCurrency: 'USD',
                                  unitCode: 'LBR',
                                  referenceQuantity: { '@type': 'QuantitativeValue', value: 1, unitCode: 'LBR' },
                              },
                          }
                        : {}),
                    availability:
                        item.stockStatus === 'out-of-stock' || item.stockStatus === 'out_of_stock'
                            ? 'https://schema.org/OutOfStock'
                            : 'https://schema.org/InStock',
                },
            };
        })
    ).slice(0, 80);

    const catalogJsonLd = {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: 'Hofherr Meat Co. Online Butcher & Depot Menu',
        itemListElement: productSchemaItems.map((product, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            item: product,
        })),
    };

    return (
        <>
            {productSchemaItems.length > 0 && (
                <script
                    type="application/ld+json"
                    dangerouslySetInnerHTML={{
                        __html: JSON.stringify(catalogJsonLd).replace(/</g, '\\u003c'),
                    }}
                />
            )}
            <Suspense fallback={<div className="route-loading" aria-busy="true" />}>
                <CustomOrdersPage
                    sanityButcher={applyDesignSystemIcons(syncedButcher)}
                    sanityDepot={applyDesignSystemIcons(sanityDepot)}
                    testRunMode={testRunMode}
                />
            </Suspense>
        </>
    );
}

export default function OnlineOrdersPage() {
    return <OnlineOrdersView />;
}

'use client';

import { useEffect, useState } from 'react';
import styles from './StorefrontEnhancements.module.css';
import {
    CURATED_BUNDLES,
    estimateStandardLb,
    formatPounds,
    isWeightedPrice,
    type CuratedBundle,
} from './storefrontData';

export interface ReorderItem {
    name: string;
    price: string;
    qty: number;
    note: string;
}

export interface CatalogItemMeta {
    desc?: string;
    image?: string;
    stockStatus?: string;
    isNew?: boolean;
    origin?: string;
}

interface StorefrontEnhancementsProps {
    activeStore: 'butcher' | 'depot';
    isLoggedIn: boolean;
    onAddItems: (items: ReorderItem[], sourceEl?: HTMLElement | null) => void;
    catalogLookup?: Record<string, CatalogItemMeta>;
}

const RECENT_ORDERS_KEY = 'hofherr_recent_order_items_v1';

const HOLIDAY_CHRISTMAS_ITEMS: (ReorderItem & { subtitle: string })[] = [
    {
        name: 'Cooked & Sliced Prime Beef Tenderloin',
        price: '$90.00/lb',
        qty: 1,
        note: 'Holiday order · Medium-rare (48hr notice)',
        subtitle: 'Medium-rare, serve room temp or reheated · Order by the lb (48hr notice)',
    },
    {
        name: 'Prime Standing Rib Roast',
        price: '$39.99/lb',
        qty: 1,
        note: 'Christmas roast · Trimmed & tied',
        subtitle: 'Bone-in Christmas centerpiece, trimmed & tied · Specify rib count in notes',
    },
    {
        name: 'Prime Beef Tenderloin',
        price: '$44.99/lb',
        qty: 1,
        note: 'Trimmed & tied whole roast',
        subtitle: '3.5–5 lb whole prime tenderloin, trimmed & tied ready for the oven',
    },
    {
        name: 'Crown Roast of Pork',
        price: '$13.99/lb',
        qty: 1,
        note: 'Heritage Berkshire crown roast (48hr notice)',
        subtitle: 'Heritage Berkshire center-cut crown roast · Pre-order (48hr notice)',
    },
    {
        name: 'Frenched Rack of Lamb',
        price: '$34.99/lb',
        qty: 1,
        note: '8-rib frenched rack for roasting',
        subtitle: '8-rib domestic rack, frenched & ready for herbs and the oven',
    },
    {
        name: 'Heritage Glazed Holiday Ham',
        price: '$9.99/lb',
        qty: 1,
        note: 'Holiday ham · Bone-in',
        subtitle: 'Bone-in heritage ham ready to glaze and warm for Christmas dinner',
    },
    {
        name: 'Large Charcuterie Tray',
        price: '$150.00',
        qty: 1,
        note: 'Holiday entertaining (24hr notice)',
        subtitle: 'Serves 15–20 · artisanal meats, cheeses, olives & crackers (24hr notice)',
    },
    {
        name: 'Duck Breast (Holiday Roast)',
        price: '$26.99/lb',
        qty: 2,
        note: 'Scored skin-on duck breasts',
        subtitle: 'Rich, crispy-skin holiday alternative · Order by the piece',
    },
];

const DEPOT_GRAB_AND_GO_ITEMS: (ReorderItem & { subtitle: string })[] = [
    {
        name: 'Italian Beef Sandwich',
        price: '$14.99',
        qty: 1,
        note: 'Grab & go · Dipped with giardiniera',
        subtitle: 'House-roasted thin-sliced beef, au jus & giardiniera on a crusty roll',
    },
    {
        name: 'Smoked Turkey & Bacon Sandwich',
        price: '$13.99',
        qty: 1,
        note: 'Grab & go · House bacon & dijonnaise',
        subtitle: 'House-smoked turkey, crispy Hofherr bacon & bacon-fat dijonnaise',
    },
    {
        name: 'Rotisserie Chicken',
        price: '$22.99',
        qty: 1,
        note: 'Hot & ready for dinner',
        subtitle: 'Hot & carved-ready whole rotisserie chicken straight to the dinner table',
    },
    {
        name: 'Sparrow Coffee 16oz',
        price: '$3.91',
        qty: 1,
        note: 'Regular (specify decaf in notes)',
        subtitle: 'Fresh-brewed Sparrow Coffee · Regular or Decaf',
    },
    {
        name: 'Joe Tea Peach Glass Bottle',
        price: '$4.00',
        qty: 1,
        note: 'Ice cold',
        subtitle: 'Chilled grab-and-go craft iced tea',
    },
    {
        name: 'Pulled Pork',
        price: '$14.99',
        qty: 1,
        note: 'Ready to heat & serve',
        subtitle: 'Slow-smoked pulled pork — easy weeknight dinner off the train',
    },
    {
        name: "Filbert's Regular Root Beer",
        price: '$1.99',
        qty: 1,
        note: 'Ice cold',
        subtitle: 'Classic Chicago craft root beer, chilled & ready',
    },
    {
        name: 'Joe Tea Strawberry Lemonade Glass Bottle',
        price: '$4.00',
        qty: 1,
        note: 'Ice cold',
        subtitle: 'Chilled glass bottle, ready to grab on your walk home',
    },
];

const INITIAL_VISIBLE_COUNT = 5;

let buyAgainCache: { isLoggedIn: boolean; items: ReorderItem[] } | null = null;

export default function StorefrontEnhancements({
    activeStore,
    isLoggedIn,
    onAddItems,
    catalogLookup,
}: StorefrontEnhancementsProps) {
    const [buyAgainItems, setBuyAgainItems] = useState<ReorderItem[]>(() =>
        buyAgainCache && buyAgainCache.isLoggedIn === isLoggedIn ? buyAgainCache.items : []
    );
    const [buyAgainLoading, setBuyAgainLoading] = useState<boolean>(
        () => isLoggedIn && !(buyAgainCache && buyAgainCache.isLoggedIn === isLoggedIn)
    );
    const [addedReorderName, setAddedReorderName] = useState<string | null>(null);
    const [addedBundleId, setAddedBundleId] = useState<string | null>(null);
    const [buyAgainExpanded, setBuyAgainExpanded] = useState(false);
    const [holidayExpanded, setHolidayExpanded] = useState(false);
    const [depotGrabExpanded, setDepotGrabExpanded] = useState(false);

    useEffect(() => {
        if (buyAgainCache && buyAgainCache.isLoggedIn === isLoggedIn) {
            setBuyAgainLoading(false);
            return;
        }
        let cancelled = false;
        if (isLoggedIn) {
            setBuyAgainLoading(true);
        }

        async function loadPreviousItems() {
            const collected: ReorderItem[] = [];
            const seen = new Set<string>();

            // 1. Pull real past orders from API when signed in
            if (isLoggedIn) {
                try {
                    const res = await fetch('/api/orders');
                    if (res.ok) {
                        const data = await res.json();
                        const orders = Array.isArray(data?.orders) ? data.orders : [];
                        for (const ord of orders) {
                            const items = Array.isArray(ord?.items) ? ord.items : [];
                            for (const it of items) {
                                if (!it?.name || seen.has(it.name)) continue;
                                seen.add(it.name);
                                collected.push({
                                    name: it.name,
                                    price: typeof it.price === 'string' ? it.price : '',
                                    qty: Math.max(1, Number(it.qty) || 1),
                                    note: typeof it.note === 'string' ? it.note : '',
                                });
                                if (collected.length >= 6) break;
                            }
                            if (collected.length >= 6) break;
                        }
                    }
                } catch {
                    // non-fatal
                }
            }

            // 2. For logged-out guests only, fall back to browser-local recent order history
            // (Signed-in accounts strictly use their own Sanity /api/orders history so new users start clean)
            if (!isLoggedIn && collected.length < 4 && typeof window !== 'undefined') {
                try {
                    const raw = window.localStorage.getItem(RECENT_ORDERS_KEY);
                    if (raw) {
                        const parsed = JSON.parse(raw);
                        if (Array.isArray(parsed)) {
                            for (const it of parsed) {
                                if (!it?.name || seen.has(it.name)) continue;
                                seen.add(it.name);
                                collected.push({
                                    name: String(it.name),
                                    price: String(it.price ?? ''),
                                    qty: Math.max(1, Number(it.qty) || 1),
                                    note: String(it.note ?? ''),
                                });
                                if (collected.length >= 6) break;
                            }
                        }
                    }
                } catch {
                    // ignore malformed storage
                }
            }

            if (!cancelled) {
                buyAgainCache = { isLoggedIn, items: collected };
                setBuyAgainItems(collected);
                setBuyAgainLoading(false);
            }
        }

        void loadPreviousItems();
        return () => {
            cancelled = true;
        };
    }, [isLoggedIn]);

    const handleReorderAdd = (item: ReorderItem, sourceEl?: HTMLElement | null) => {
        onAddItems([item], sourceEl);
        setAddedReorderName(item.name);
        setTimeout(() => setAddedReorderName((prev) => (prev === item.name ? null : prev)), 1600);
    };

    const handleBundleAdd = (bundle: CuratedBundle, sourceEl?: HTMLElement | null) => {
        onAddItems(bundle.items, sourceEl);
        setAddedBundleId(bundle.id);
        setTimeout(() => setAddedBundleId((prev) => (prev === bundle.id ? null : prev)), 1800);
    };

    const visibleBuyAgain = buyAgainExpanded
        ? buyAgainItems
        : buyAgainItems.slice(0, INITIAL_VISIBLE_COUNT);
    const hiddenBuyAgainCount = Math.max(0, buyAgainItems.length - INITIAL_VISIBLE_COUNT);

    const visibleHoliday = holidayExpanded
        ? HOLIDAY_CHRISTMAS_ITEMS
        : HOLIDAY_CHRISTMAS_ITEMS.slice(0, INITIAL_VISIBLE_COUNT);
    const hiddenHolidayCount = Math.max(0, HOLIDAY_CHRISTMAS_ITEMS.length - INITIAL_VISIBLE_COUNT);

    const visibleDepotGrab = depotGrabExpanded
        ? DEPOT_GRAB_AND_GO_ITEMS
        : DEPOT_GRAB_AND_GO_ITEMS.slice(0, INITIAL_VISIBLE_COUNT);
    const hiddenDepotGrabCount = Math.max(0, DEPOT_GRAB_AND_GO_ITEMS.length - INITIAL_VISIBLE_COUNT);

    const isDepot = activeStore === 'depot';

    return (
        <div className={styles.enhancementsWrap}>
            {(buyAgainLoading || buyAgainItems.length > 0) && (
                <section className={styles.block} aria-label="Order Again from Past Orders" aria-busy={buyAgainLoading}>
                    <div className={styles.blockHead}>
                        <h2 className={styles.blockTitle}>
                            {isDepot ? 'Buy Again · Your Usual Depot Picks' : 'Buy Again · Your Usual Cuts'}
                        </h2>
                        <span className={styles.blockSub}>
                            {isDepot
                                ? '1-click reorder your regular sandwiches, coffee & dinner picks'
                                : '1-click reorder with your saved cut thickness & butcher notes'}
                        </span>
                        {!buyAgainLoading && hiddenBuyAgainCount > 0 && (
                            <button
                                type="button"
                                data-keep-cart-open
                                className={styles.expandBtn}
                                aria-expanded={buyAgainExpanded}
                                onClick={() => setBuyAgainExpanded((prev) => !prev)}
                            >
                                {buyAgainExpanded
                                    ? 'Show Less ▴'
                                    : `Show ${hiddenBuyAgainCount} More ▾`}
                            </button>
                        )}
                    </div>
                    <div className={styles.reorderStrip}>
                        {buyAgainLoading
                            ? [0].map((idx) => (
                                  <div
                                      key={`buy-again-skel-${idx}`}
                                      className={`${styles.reorderCard} ${styles.reorderCardBuyAgain} ${styles.reorderCardSkeleton}`}
                                      aria-hidden="true"
                                  >
                                      <div className={styles.skelLineWide} />
                                      <div className={styles.skelLineShort} />
                                      <div className={styles.skelBtn} />
                                  </div>
                              ))
                            : visibleBuyAgain.map((item) => {
                                  const meta = catalogLookup?.[item.name.toLowerCase()];
                                  const weighted = isWeightedPrice(item.price);
                                  const stdLb = weighted ? estimateStandardLb(item.name, meta?.desc) : 0;
                                  return (
                                      <div key={item.name} className={`${styles.reorderCard} ${styles.reorderCardBuyAgain} ${styles.reorderCardFadeIn}`}>
                                          <div className={styles.reorderHeadRow}>
                                              {meta?.image && (
                                                  <img
                                                      src={meta.image}
                                                      alt={item.name}
                                                      className={styles.reorderThumb}
                                                      loading="lazy"
                                                  />
                                              )}
                                              <div className={styles.reorderHeadText}>
                                                  <div className={styles.reorderTop}>
                                                      <span className={styles.reorderName}>{item.name}</span>
                                                      {item.price && <span className={styles.reorderPrice}>{item.price}</span>}
                                                  </div>
                                                  {(meta?.isNew || meta?.stockStatus === 'low-stock' || meta?.stockStatus === 'pre-order' || meta?.stockStatus === 'seasonal') && (
                                                      <div className={styles.reorderBadgeRow}>
                                                          {meta?.isNew && <span className={styles.reorderBadge} data-status="new">✨ NEW</span>}
                                                          {meta?.stockStatus === 'low-stock' && <span className={styles.reorderBadge} data-status="low">🔥 Almost Gone</span>}
                                                          {meta?.stockStatus === 'pre-order' && <span className={styles.reorderBadge} data-status="preorder">📦 Pre-Order</span>}
                                                          {meta?.stockStatus === 'seasonal' && <span className={styles.reorderBadge} data-status="seasonal">🌿 Seasonal</span>}
                                                      </div>
                                                  )}
                                              </div>
                                          </div>
                                          {meta?.desc && <p className={styles.reorderDesc}>{meta.desc}</p>}
                                          {item.note && <p className={styles.reorderNote}>&ldquo;{item.note}&rdquo;</p>}
                                          {weighted && (
                                              <p className={styles.reorderWeight}>
                                                  Approx. {formatPounds(stdLb)} each · final price by actual weight
                                              </p>
                                          )}
                                          <button
                                              type="button"
                                              data-keep-cart-open
                                              className={`${styles.reorderBtn} ${isDepot ? styles.reorderBtnDepot : ''}`}
                                              onClick={(e) => handleReorderAdd(item, e.currentTarget)}
                                          >
                                              {addedReorderName === item.name
                                                  ? '✓ Added to Order'
                                                  : `+ Reorder (${item.qty})`}
                                          </button>
                                      </div>
                                  );
                              })}
                    </div>
                </section>
            )}

            {isDepot ? (
                <section className={styles.block} aria-label="Grab and Go Sandwiches and Drinks for the Ride Home">
                    <div className={styles.blockHead}>
                        <h2 className={styles.blockTitle}>Grab &amp; Go · Sandwiches &amp; Drinks</h2>
                        <span className={styles.blockSub}>
                            Ready to pick up on your way home from Winnetka Metra — sandwiches, hot dinner &amp; cold drinks
                        </span>
                        {hiddenDepotGrabCount > 0 && (
                            <button
                                type="button"
                                data-keep-cart-open
                                className={styles.expandBtn}
                                aria-expanded={depotGrabExpanded}
                                onClick={() => setDepotGrabExpanded((prev) => !prev)}
                            >
                                {depotGrabExpanded
                                    ? 'Show Less ▴'
                                    : `Show ${hiddenDepotGrabCount} More ▾`}
                            </button>
                        )}
                    </div>
                    <div className={styles.reorderStrip}>
                        {visibleDepotGrab.map((item) => (
                            <div key={item.name} className={styles.reorderCard}>
                                <div className={styles.reorderTop}>
                                    <span className={styles.reorderName}>{item.name}</span>
                                    <span className={styles.reorderPrice}>{item.price}</span>
                                </div>
                                <p className={styles.reorderNote}>{item.subtitle}</p>
                                <button
                                    type="button"
                                    data-keep-cart-open
                                    className={`${styles.reorderBtn} ${styles.reorderBtnDepot}`}
                                    onClick={(e) =>
                                        handleReorderAdd(
                                            {
                                                name: item.name,
                                                price: item.price,
                                                qty: item.qty,
                                                note: item.note,
                                            },
                                            e.currentTarget
                                        )
                                    }
                                >
                                    {addedReorderName === item.name
                                        ? '✓ Added to Order'
                                        : '+ Add to Order'}
                                </button>
                            </div>
                        ))}
                    </div>
                </section>
            ) : (
                <section className={styles.block} aria-label="Christmas & Holiday Roasts">
                    <div className={styles.blockHead}>
                        <h2 className={styles.blockTitle}>Christmas &amp; Holiday Roasts</h2>
                        <span className={styles.blockSub}>
                            Seasonal holiday centerpieces — pre-order for Christmas Eve &amp; holiday hosting
                        </span>
                        {hiddenHolidayCount > 0 && (
                            <button
                                type="button"
                                data-keep-cart-open
                                className={styles.expandBtn}
                                aria-expanded={holidayExpanded}
                                onClick={() => setHolidayExpanded((prev) => !prev)}
                            >
                                {holidayExpanded
                                    ? 'Show Less ▴'
                                    : `Show ${hiddenHolidayCount} More ▾`}
                            </button>
                        )}
                    </div>
                    <div className={styles.reorderStrip}>
                        {visibleHoliday.map((item) => (
                            <div key={item.name} className={styles.reorderCard}>
                                <div className={styles.reorderTop}>
                                    <span className={styles.reorderName}>{item.name}</span>
                                    <span className={styles.reorderPrice}>{item.price}</span>
                                </div>
                                <p className={styles.reorderNote}>{item.subtitle}</p>
                                <button
                                    type="button"
                                    data-keep-cart-open
                                    className={styles.reorderBtn}
                                    onClick={(e) =>
                                        handleReorderAdd(
                                            {
                                                name: item.name,
                                                price: item.price,
                                                qty: item.qty,
                                                note: item.note,
                                            },
                                            e.currentTarget
                                        )
                                    }
                                >
                                    {addedReorderName === item.name
                                        ? '✓ Added to Order'
                                        : '+ Add to Order'}
                                </button>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {!isDepot && (
                <section className={styles.block} aria-label="Curated Butcher Bundles">
                    <div className={styles.blockHead}>
                        <h2 className={styles.blockTitle}>Curated Butcher Bundles</h2>
                        <span className={styles.blockSub}>
                            Skip decision overload — 1-click butcher-picked boxes ready for the cast iron or grill
                        </span>
                    </div>
                    <div className={styles.bundleGrid}>
                        {CURATED_BUNDLES.map((bundle) => {
                            const added = addedBundleId === bundle.id;
                            return (
                                <article key={bundle.id} className={styles.bundleCard}>
                                    <div className={styles.bundleHead}>
                                        <span className={styles.bundleBadge}>{bundle.badge}</span>
                                        <span className={styles.bundleServes}>{bundle.serves}</span>
                                    </div>
                                    <h3 className={styles.bundleTitle}>{bundle.title}</h3>
                                    <p className={styles.bundleDesc}>{bundle.description}</p>
                                    <ul className={styles.bundleItems}>
                                        {bundle.items.map((it) => (
                                            <li key={`${bundle.id}-${it.name}`}>
                                                {it.qty}× {it.name} · {it.price}
                                            </li>
                                        ))}
                                    </ul>
                                    <button
                                        type="button"
                                        data-keep-cart-open
                                        className={`${styles.bundleBtn} ${added ? styles.bundleBtnDone : ''}`}
                                        onClick={(e) => handleBundleAdd(bundle, e.currentTarget)}
                                    >
                                        {added ? '✓ Bundle Added to Order' : '+ Add Full Bundle'}
                                    </button>
                                </article>
                            );
                        })}
                    </div>
                </section>
            )}
        </div>
    );
}


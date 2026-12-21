'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import styles from './StorefrontEnhancements.module.css';
import { SITE_CONTACT } from '@/lib/siteContact';
import {
    CURATED_BUNDLES,
    DEPOT_GRAB_AND_GO_ITEMS,
    HOLIDAY_CHRISTMAS_ITEMS,
    estimateStandardLb,
    formatEstimateEach,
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
    price?: string;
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
                                if (collected.length >= 24) break;
                            }
                            if (collected.length >= 24) break;
                        }
                    }
                } catch {
                    // non-fatal
                }
            }

            // Only show Buy Again for signed-in customers with real past orders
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

    const resolveLivePrice = (name: string, fallbackPrice: string) =>
        catalogLookup?.[name.toLowerCase()]?.price || fallbackPrice;

    const handleReorderAdd = (item: ReorderItem, sourceEl?: HTMLElement | null) => {
        onAddItems([{ ...item, price: resolveLivePrice(item.name, item.price) }], sourceEl);
        setAddedReorderName(item.name);
        setTimeout(() => setAddedReorderName((prev) => (prev === item.name ? null : prev)), 1600);
    };

    const handleBundleAdd = (bundle: CuratedBundle, sourceEl?: HTMLElement | null) => {
        onAddItems(
            bundle.items.map((it) => ({ ...it, price: resolveLivePrice(it.name, it.price) })),
            sourceEl
        );
        setAddedBundleId(bundle.id);
        setTimeout(() => setAddedBundleId((prev) => (prev === bundle.id ? null : prev)), 1800);
    };

    const filteredBuyAgainItems = buyAgainItems.filter(item =>
        catalogLookup ? Boolean(catalogLookup[item.name.toLowerCase()]) : true
    );
    const visibleBuyAgain = buyAgainExpanded
        ? filteredBuyAgainItems
        : filteredBuyAgainItems.slice(0, INITIAL_VISIBLE_COUNT);
    const hiddenBuyAgainCount = Math.max(0, filteredBuyAgainItems.length - INITIAL_VISIBLE_COUNT);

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
            {(buyAgainLoading || filteredBuyAgainItems.length > 0) && (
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
                                  const displayPrice = meta?.price || item.price;
                                  const weighted = isWeightedPrice(displayPrice);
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
                                                      {displayPrice && (
                                                          <span className={styles.reorderPrice}>
                                                              {displayPrice}
                                                              {weighted && formatEstimateEach(displayPrice, item.name, meta?.desc) && (
                                                                  <span className={styles.reorderPriceEst}>
                                                                      {formatEstimateEach(displayPrice, item.name, meta?.desc)}
                                                                  </span>
                                                              )}
                                                          </span>
                                                      )}
                                                  </div>
                                                  {(meta?.isNew || meta?.stockStatus === 'low-stock' || meta?.stockStatus === 'pre-order' || meta?.stockStatus === 'seasonal') && (
                                                      <div className={styles.reorderBadgeRow}>
                                                          {meta?.isNew && <span className={styles.reorderBadge} data-status="new">✨ NEW</span>}
                                                          {meta?.stockStatus === 'low-stock' && <span className={styles.reorderBadge} data-status="seasonal">Available today</span>}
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
                        {visibleDepotGrab.map((item) => {
                            const displayPrice = resolveLivePrice(item.name, item.price);
                            return (
                            <div key={item.name} className={styles.reorderCard}>
                                <div className={styles.reorderTop}>
                                    <span className={styles.reorderName}>{item.name}</span>
                                    <span className={styles.reorderPrice}>{displayPrice}</span>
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
                                                price: displayPrice,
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
                            );
                        })}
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
                        {visibleHoliday.map((item) => {
                            const displayPrice = resolveLivePrice(item.name, item.price);
                            const estEach = formatEstimateEach(displayPrice, item.name, item.subtitle);
                            return (
                            <div key={item.name} className={styles.reorderCard}>
                                <div className={styles.reorderTop}>
                                    <span className={styles.reorderName}>{item.name}</span>
                                    <span className={styles.reorderPrice}>
                                        {displayPrice}
                                        {estEach && <span className={styles.reorderPriceEst}>{estEach}</span>}
                                    </span>
                                </div>
                                {(item.leadTime || item.callToOrder) && (
                                    <div className={styles.reorderBadgeRow}>
                                        {item.leadTime && (
                                            <span className={styles.reorderBadge} data-status="preorder">
                                                {item.leadTime}
                                            </span>
                                        )}
                                        {item.callToOrder && (
                                            <span className={styles.reorderBadge} data-status="preorder">
                                                Phone orders only
                                            </span>
                                        )}
                                    </div>
                                )}
                                <p className={styles.reorderNote}>{item.subtitle}</p>
                                {item.callToOrder ? (
                                    <a
                                        href={SITE_CONTACT.phoneHref}
                                        className={styles.reorderBtn}
                                        aria-label={`Call ${SITE_CONTACT.phoneDisplay} to order ${item.name}`}
                                    >
                                        📞 Call to order
                                    </a>
                                ) : (
                                <button
                                    type="button"
                                    data-keep-cart-open
                                    className={styles.reorderBtn}
                                    onClick={(e) =>
                                        handleReorderAdd(
                                            {
                                                name: item.name,
                                                price: displayPrice,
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
                                )}
                            </div>
                            );
                        })}
                        <div className={styles.reorderCard}>
                            <div className={styles.reorderTop}>
                                <span className={styles.reorderName}>Hofherr Gift Cards</span>
                                <span className={styles.reorderPrice}>$25 to $1,000</span>
                            </div>
                            <p className={styles.reorderNote}>
                                Instant eGift cards by email, or physical cards mailed free. They never expire.
                            </p>
                            <Link href="/gift-cards" className={styles.reorderBtn}>
                                Give a gift card
                            </Link>
                        </div>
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
                                                {it.qty}× {it.name} · {resolveLivePrice(it.name, it.price)}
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


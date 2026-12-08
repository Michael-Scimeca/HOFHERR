'use client';

import type { CSSProperties } from 'react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import { useCartCount } from '@/context/CartContext';
import { usePageTransition } from '@/components/PageTransition';
import { BurnPanel } from '@/components/BurnModalShell';
import styles from '@/app/online-orders/page.module.css';
import {
    DEPOSIT_TIERS,
    FREE_GIFT_NAME,
    FREE_GIFT_THRESHOLD,
    MINI_CART_UPSELLS,
    WEIGHT_TOLERANCE,
    capOrderMaxTotal,
    estimateStandardLb,
    formatDisplayPrice,
    formatPounds,
    getDepositSummary,
    isWeightedPrice,
    round2,
    type MiniCartUpsell,
} from '@/app/online-orders/storefrontData';
import { computeMaxTax, computeOrderTax } from '@/lib/tax';

const emptySubscribe = () => () => {};

function parseItemPrice(price: string | number): number {
    if (typeof price === 'number') return price;
    const m = String(price).match(/\$([\d.]+)/);
    return m ? parseFloat(m[1]) : parseFloat(String(price)) || 0;
}

export default function GlobalCartDrawer() {
    const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
    const {
        items: cart,
        addItem,
        removeItem,
        changeQty,
        isCartOpen,
        closeCart,
        activeStore,
    } = useCartCount();
    const { navigateTo } = usePageTransition();

    const [railUpsellOpen, setRailUpsellOpen] = useState(false);
    const [railExtrasOpen, setRailExtrasOpen] = useState(false);
    const [orderNote, setOrderNote] = useState('');
    const [weightConsentAgreed, setWeightConsentAgreed] = useState(false);
    const [burningOut, setBurningOut] = useState(false);
    const railRef = useRef<HTMLElement>(null);

    useEffect(() => {
        if (!isCartOpen || burningOut) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setRailUpsellOpen(false);
                setBurningOut(true);
            }
        };
        const onPointerDown = (e: PointerEvent) => {
            const target = e.target as HTMLElement | null;
            if (!target) return;
            if (railRef.current?.contains(target)) return;
            if (target.closest('[data-cart-icon]')) return;
            setRailUpsellOpen(false);
            setBurningOut(true);
        };
        window.addEventListener('keydown', onKeyDown);
        document.addEventListener('pointerdown', onPointerDown, true);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
            document.removeEventListener('pointerdown', onPointerDown, true);
        };
    }, [isCartOpen, burningOut]);

    if (!mounted || !isCartOpen) return null;

    const handleClose = () => {
        setRailUpsellOpen(false);
        closeCart();
    };

    const requestClose = () => {
        if (burningOut) return;
        setRailUpsellOpen(false);
        setBurningOut(true);
    };

    const handleQuickUpsellAdd = (upsell: MiniCartUpsell) => {
        addItem({ name: upsell.name, price: upsell.price, qty: 1, note: '' });
    };

    const totalItems = cart.reduce((sum, item) => sum + item.qty, 0);
    const railLineMeta = cart.map((item) => {
        const unitPrice = parseItemPrice(item.price);
        const weighted = isWeightedPrice(item.price);
        const stdLb = weighted ? estimateStandardLb(item.name) : 0;
        const orderedLb = weighted ? round2(item.qty * stdLb) : 0;
        const maxLb = weighted ? round2(orderedLb * (1 + WEIGHT_TOLERANCE)) : 0;
        const estimate = weighted ? round2(orderedLb * unitPrice) : round2(item.qty * unitPrice);
        const maxPrice = weighted ? round2(maxLb * unitPrice) : estimate;
        return { item, weighted, orderedLb, maxLb, estimate, maxPrice };
    });

    const railSubtotal = round2(railLineMeta.reduce((s, m) => s + m.estimate, 0));
    const railTaxBreakdown = computeOrderTax(
        railLineMeta.map((m) => ({
            name: m.item.name,
            desc: m.item.desc,
            amount: m.estimate,
            taxCategory: m.item.taxCategory,
        })),
        activeStore
    );
    const railTax = railTaxBreakdown.tax;
    const railEstTotal = round2(railSubtotal + railTax);
    const railRawMax = round2(railLineMeta.reduce((s, m) => s + m.maxPrice, 0));
    const railMaxSubtotal = capOrderMaxTotal(railSubtotal, railRawMax);
    const railMaxTotal = round2(
        railMaxSubtotal +
            computeMaxTax(
                railTaxBreakdown,
                railSubtotal,
                railMaxSubtotal,
                railLineMeta.filter((m) => m.weighted).map((m) => m.item)
            )
    );
    const hasWeightedInCart = railLineMeta.some((m) => m.weighted);
    const depositInfo = getDepositSummary(railSubtotal);
    const railEstBalance = round2(Math.max(0, railEstTotal - depositInfo.deposit));
    const freeGap = round2(Math.max(0, FREE_GIFT_THRESHOLD - railSubtotal));
    const freeRemaining = Math.max(0, Math.ceil(freeGap));
    const freeProgressPct = Math.min(100, Math.round((railSubtotal / FREE_GIFT_THRESHOLD) * 100));
    const freeUnlocked = freeRemaining === 0;
    const cartNames = new Set(cart.map((i) => i.name));
    const availableUpsells = MINI_CART_UPSELLS.filter((u) => !cartNames.has(u.name));
    const tabTheme = activeStore === 'depot' ? styles.depotTheme : styles.butcherTheme;
    const perkFillStyle = { '--free-pct': `${freeProgressPct}%` } as CSSProperties;

    return createPortal(
        <BurnPanel
            className={`${styles.cartRail} ${tabTheme}`}
            direction="right-to-left"
            closing={burningOut}
            zIndex={1200}
            onCloseComplete={() => {
                setBurningOut(false);
                handleClose();
            }}
        >
        <aside
            ref={railRef}
            className={styles.cartRailInner}
            aria-label="Your Order"
            data-lenis-prevent
            data-pt-portal
            onWheel={(e) => e.stopPropagation()}
        >
            <div className={styles.cartRailHeader}>
                <div className={styles.cartRailTitleRow}>
                    <div className={styles.cartRailTitleGroup}>
                        <span className={styles.cartRailTitle}>Your Order</span>
                        <span className={styles.cartRailCount}>{totalItems}</span>
                    </div>
                    <button
                        type="button"
                        className={styles.cartRailCollapseBtn}
                        onClick={requestClose}
                        aria-label="Hide Your Order"
                    >
                        Hide
                    </button>
                </div>
                <span className={styles.cartRailStore}>
                    {activeStore === 'depot' ? '754 Elm St · Winnetka Depot' : '300 Happ Rd · Northfield'}
                </span>
            </div>

            {cart.length === 0 ? (
                <div className={styles.cartRailFooter}>
                    <p className={styles.emptyCart}>Your order is empty.</p>
                    <button
                        type="button"
                        className={styles.cartRailCheckoutBtn}
                        onClick={() => {
                            handleClose();
                            navigateTo('/online-orders');
                        }}
                    >
                        Browse the Butcher Case →
                    </button>
                </div>
            ) : (
                <>
                    {/* Zero-Price Effect Free Gift Progress Bar */}
                    <div className={`${styles.cartRailPerk} ${freeUnlocked ? styles.cartRailPerkUnlocked : ''}`}>
                        <span className={styles.cartRailPerkText}>
                            {freeUnlocked ? (
                                <>✓ <strong>{FREE_GIFT_NAME}</strong> unlocked, on us</>
                            ) : (
                                <>Add <strong>${freeRemaining}</strong> more for <strong>{FREE_GIFT_NAME}</strong></>
                            )}
                        </span>
                        <div className={styles.cartRailPerkTrack} aria-hidden="true">
                            <div className={styles.cartRailPerkFill} style={perkFillStyle} />
                        </div>
                    </div>

                    <div className={styles.cartRailListHeader}>
                        <span className={styles.cartRailListTitle}>Items in Your Order</span>
                        <span className={styles.cartRailListBadge}>{totalItems}</span>
                    </div>

                    <ul className={styles.cartRailList} data-lenis-prevent>
                        {railLineMeta.map(({ item, weighted, orderedLb, maxLb }) => (
                            <li key={item.name} className={styles.cartRailItem}>
                                <div className={styles.cartRailItemTop}>
                                    <span className={styles.cartRailItemName}>{item.name}</span>
                                </div>
                                <div className={styles.cartRailItemWeight}>
                                    {weighted
                                        ? `about ${formatPounds(orderedLb)} · up to ${formatPounds(maxLb)}`
                                        : 'fixed price'}
                                </div>
                                {item.note && (
                                    <div className={styles.cartRailItemNote}>{item.note}</div>
                                )}
                                <div className={styles.cartRailItemControls}>
                                    <span className={styles.cartRailItemPrice}>{formatDisplayPrice(item.price)}</span>
                                    <div className={styles.cartRailQtyWrap}>
                                        <div className={styles.cartRailQty}>
                                            <button
                                                type="button"
                                                className={styles.cartRailQtyBtn}
                                                onClick={() => changeQty(item.name, -1)}
                                                aria-label={`Decrease ${item.name} quantity`}
                                            >
                                                −
                                            </button>
                                            <span className={styles.cartRailQtyVal}>{item.qty}</span>
                                            <button
                                                type="button"
                                                className={styles.cartRailQtyBtn}
                                                onClick={() => changeQty(item.name, 1)}
                                                aria-label={`Increase ${item.name} quantity`}
                                            >
                                                +
                                            </button>
                                        </div>
                                        <button
                                            type="button"
                                            className={styles.cartRailTrashBtn}
                                            onClick={() => removeItem(item.name)}
                                            aria-label={`Remove ${item.name} from order`}
                                            title="Remove all"
                                        >
                                            <svg
                                                width="14"
                                                height="14"
                                                viewBox="0 0 24 24"
                                                fill="none"
                                                stroke="currentColor"
                                                strokeWidth="2"
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                                aria-hidden="true"
                                            >
                                                <polyline points="3 6 5 6 21 6" />
                                                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                                                <path d="M10 11v6" />
                                                <path d="M14 11v6" />
                                                <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                                            </svg>
                                        </button>
                                    </div>
                                </div>
                            </li>
                        ))}
                    </ul>

                    <div className={styles.cartRailFooter}>
                        <div className={styles.cartRailTotals}>
                            <div className={styles.cartRailTotalRow}>
                                <span className={styles.cartRailTotalLabel}>Est. Subtotal</span>
                                <span className={styles.cartRailTotalVal}>${railSubtotal.toFixed(2)}</span>
                            </div>
                        </div>

                        <button
                            type="button"
                            className={styles.cartRailCheckoutBtn}
                            disabled={burningOut}
                            onClick={() => {
                                try {
                                    localStorage.setItem('hofherr_active_store', activeStore);
                                } catch {
                                    // ignore storage errors
                                }
                                setBurningOut(true);
                                navigateTo(`/checkout?store=${activeStore}`);
                            }}
                        >
                            Proceed to Checkout →
                        </button>
                        <p className={styles.cartRailGuarantee}>
                            Tax, deposit credit &amp; exact weights calculated at checkout. Food allergy? Call
                            (847) 441-MEAT before ordering.
                        </p>
                    </div>
                </>
            )}
        </aside>
        </BurnPanel>,
        document.body
    );
}

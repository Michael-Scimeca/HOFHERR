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

const TAX_RATE = 0.0225;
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
    const railTax = round2(railSubtotal * TAX_RATE);
    const railEstTotal = round2(railSubtotal + railTax);
    const railRawMax = round2(railLineMeta.reduce((s, m) => s + m.maxPrice, 0));
    const railMaxSubtotal = capOrderMaxTotal(railSubtotal, railRawMax);
    const railMaxTotal = round2(railMaxSubtotal + round2(railMaxSubtotal * TAX_RATE));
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

                    {/* Collapsible "Goes With Your Order" Cross-Sell */}
                    {availableUpsells.length > 0 && (
                        <div className={styles.cartRailUpsell}>
                            <button
                                type="button"
                                className={styles.cartRailUpsellToggle}
                                aria-expanded={railUpsellOpen}
                                onClick={() => setRailUpsellOpen((o) => !o)}
                            >
                                <span className={styles.cartRailUpsellLabel}>
                                    Goes With Your Order ({availableUpsells.length})
                                </span>
                                <span className={styles.cartRailUpsellChevron}>
                                    {railUpsellOpen ? '▲' : '▼'}
                                </span>
                            </button>
                            {railUpsellOpen && (
                                <div className={styles.cartRailUpsellList} data-lenis-prevent>
                                    {availableUpsells.map((upsell) => {
                                        const upPrice = parseItemPrice(upsell.price);
                                        const unlocksFree = !freeUnlocked && upPrice >= freeGap;
                                        const toGoAfter = round2(Math.max(0, freeGap - upPrice));
                                        return (
                                            <div key={upsell.name} className={styles.cartRailUpsellRow}>
                                                <div className={styles.cartRailUpsellInfo}>
                                                    <span className={styles.cartRailUpsellName}>{upsell.name}</span>
                                                    <span className={styles.cartRailUpsellPrice}>
                                                        {formatDisplayPrice(upsell.price)} · {upsell.tag}
                                                        {!freeUnlocked && (
                                                            unlocksFree ? (
                                                                <span className={styles.cartRailUpsellUnlock}> · unlocks free gift</span>
                                                            ) : (
                                                                <span> · ${toGoAfter.toFixed(0)} to go</span>
                                                            )
                                                        )}
                                                    </span>
                                                </div>
                                                <button
                                                    type="button"
                                                    className={styles.cartRailUpsellBtn}
                                                    onClick={() => handleQuickUpsellAdd(upsell)}
                                                    aria-label={`Add ${upsell.name} to cart`}
                                                >
                                                    + {formatDisplayPrice(upsell.price)}
                                                </button>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}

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
                        {/* Collapsible Order Note */}
                        <div className={styles.cartRailExtrasWrap}>
                            <button
                                type="button"
                                className={styles.cartRailExtrasToggle}
                                aria-expanded={railExtrasOpen}
                                onClick={() => setRailExtrasOpen((o) => !o)}
                            >
                                <span>
                                    📝 Order Note
                                    {orderNote.trim() ? ' ✓' : ''}
                                </span>
                                <span className={styles.cartRailUpsellChevron}>
                                    {railExtrasOpen ? '▲' : '▼'}
                                </span>
                            </button>
                            {railExtrasOpen && (
                                <div className={styles.cartRailExtrasBody}>
                                    <textarea
                                        rows={2}
                                        className={styles.cartRailNoteInput}
                                        placeholder="Whole-order instructions (e.g. call before cutting, vacuum seal)…"
                                        value={orderNote}
                                        onChange={(e) => setOrderNote(e.target.value)}
                                        maxLength={300}
                                    />
                                </div>
                            )}
                        </div>

                        <div className={styles.cartRailTotals}>
                            <div className={styles.cartRailCapRow}>
                                <span>Subtotal</span>
                                <span>${railSubtotal.toFixed(2)}</span>
                            </div>
                            <div className={styles.cartRailCapRow}>
                                <span>Est. Tax (2.25%)</span>
                                <span>${railTax.toFixed(2)}</span>
                            </div>
                            <div className={styles.cartRailTotalRow}>
                                <span className={styles.cartRailTotalLabel}>Estimated Total</span>
                                <span className={styles.cartRailTotalVal}>${railEstTotal.toFixed(2)}</span>
                            </div>
                            {hasWeightedInCart && (
                                <div className={styles.cartRailCapRow}>
                                    <span>Most you could pay</span>
                                    <span>${railMaxTotal.toFixed(2)}</span>
                                </div>
                            )}
                            <ul className={styles.cartRailTierList} aria-label="Butcher Counter Credit schedule">
                                {DEPOSIT_TIERS.map((t) => (
                                    <li
                                        key={t.label}
                                        className={t.label === depositInfo.tier.label ? styles.cartRailTierActive : ''}
                                    >
                                        <span>{t.label}</span>
                                        <span>{t.deposit > 0 ? `$${t.deposit} credit` : 'None, card saved'}</span>
                                    </li>
                                ))}
                            </ul>
                            <div className={styles.cartRailDepositBox}>
                                <div className={styles.cartRailDepositMain}>
                                    <span>
                                        <strong>
                                            {depositInfo.hasDeposit
                                                ? 'Butcher Counter Credit'
                                                : 'No upfront credit needed'}
                                        </strong>
                                        <span className={styles.cartRailDepositRule}>{depositInfo.rule}</span>
                                    </span>
                                    <span className={styles.cartRailDepositVal}>
                                        ${depositInfo.deposit.toFixed(2)}
                                    </span>
                                </div>
                                <div className={styles.cartRailDepositSub}>
                                    <span>
                                        {depositInfo.hasDeposit
                                            ? 'Est. balance after credit & weighing'
                                            : 'Est. balance after we weigh it'}
                                    </span>
                                    <span>${railEstBalance.toFixed(2)}</span>
                                </div>
                                {depositInfo.hasDeposit &&
                                    (depositInfo.isTopTier || (depositInfo.tierHeadroom !== null && depositInfo.tierHeadroom >= 5)) && (
                                        <p className={styles.cartRailHeadroom}>
                                            {depositInfo.isTopTier
                                                ? `✨ $${depositInfo.deposit} max credit locked in — add anything else with $0 extra due today.`
                                                : `✨ $${depositInfo.deposit} credit locked in — add up to $${depositInfo.tierHeadroom} more with $0 extra due today.`}
                                        </p>
                                    )}
                            </div>
                        </div>

                        <label className={styles.cartRailConsent}>
                            <input
                                type="checkbox"
                                checked={weightConsentAgreed}
                                onChange={(e) => {
                                    const checked = e.target.checked;
                                    setWeightConsentAgreed(checked);
                                    if (checked) {
                                        try {
                                            const checkboxText = `I agree to ${depositInfo.hasDeposit ? `load $${depositInfo.deposit} in Butcher Counter Credit now (refundable deposit) and ` : ''}have my card charged the balance once my order is weighed, never more than $${railMaxTotal.toFixed(2)} in total.`;
                                            localStorage.setItem(
                                                'hofherr_checkout_consent_v1',
                                                JSON.stringify({
                                                    agreedAt: new Date().toISOString(),
                                                    checkboxText,
                                                })
                                            );
                                        } catch {
                                            /* ignore */
                                        }
                                    }
                                }}
                            />
                            <span>
                                I agree to{' '}
                                {depositInfo.hasDeposit
                                    ? `load $${depositInfo.deposit} in Butcher Counter Credit now (refundable deposit) and `
                                    : ''}
                                have my card charged the balance once my order is weighed, never more than $
                                {railMaxTotal.toFixed(2)} in total.
                            </span>
                        </label>

                        <div className={styles.cartRailAssure}>
                            <span className={styles.cartRailAssureAvatar}>
                                <Image
                                    src="/assets/team/sean-hofherr-safety-seal.webp"
                                    alt="Sean Hofherr, owner and butcher at Hofherr Meat Co."
                                    width={80}
                                    height={106}
                                />
                            </span>
                            <p className={styles.cartRailAssureText}>
                                <strong>Sean Hofherr &amp; his butchers cut this fresh.</strong>
                                <span>
                                    {activeStore === 'butcher' ? 'Northfield Butcher Shop' : 'Winnetka Depot'}
                                </span>
                            </p>
                        </div>

                        <button
                            type="button"
                            className={styles.cartRailCheckoutBtn}
                            disabled={!weightConsentAgreed || burningOut}
                            onClick={() => {
                                try {
                                    localStorage.setItem('hofherr_active_store', activeStore);
                                    if (orderNote.trim()) {
                                        localStorage.setItem('hofherr_order_note', orderNote.trim());
                                    }
                                } catch {
                                    // ignore storage errors
                                }
                                setBurningOut(true);
                                navigateTo('/checkout');
                            }}
                        >
                            {depositInfo.hasDeposit
                                ? `Load $${depositInfo.deposit} Counter Credit · Checkout →`
                                : 'Checkout · Pay After Weighing →'}
                        </button>
                        <p className={styles.cartRailGuarantee}>
                            {depositInfo.hasDeposit
                                ? '100% applied to your ticket · refundable until we start cutting.'
                                : 'Nothing is charged until your order is weighed.'}
                        </p>
                    </div>
                </>
            )}
        </aside>
        </BurnPanel>,
        document.body
    );
}

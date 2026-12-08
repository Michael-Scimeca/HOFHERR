'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import { isWeightedPrice } from '@/app/online-orders/storefrontData';
import WeighAtPickupPanel from './WeighAtPickupPanel';
import styles from './CounterPickupTab.module.css';
import layoutStyles from './counter-pickup-layouts.module.css';

const LAYOUT_STORAGE_KEY = 'hofherr_counter_pickup_layout_v1';
const LAYOUT_CHANGE_EVENT = 'hofherr:counter-pickup-layout-change';

function subscribeCounterLayout(callback: () => void): () => void {
    window.addEventListener('storage', callback);
    window.addEventListener(LAYOUT_CHANGE_EVENT, callback);
    return () => {
        window.removeEventListener('storage', callback);
        window.removeEventListener(LAYOUT_CHANGE_EVENT, callback);
    };
}

function readCounterLayoutSnapshot(): number {
    try {
        const raw = Number.parseInt(localStorage.getItem(LAYOUT_STORAGE_KEY) || '1', 10);
        return raw >= 1 && raw <= COUNTER_LAYOUTS.length ? raw : 1;
    } catch {
        return 1;
    }
}

function getServerCounterLayoutSnapshot(): number {
    return 1;
}

interface CounterLayoutOption {
    id: number;
    name: string;
    desc: string;
}

const COUNTER_LAYOUTS: CounterLayoutOption[] = [
    { id: 1, name: 'Classic Pill Strip', desc: 'Top search bar, wrapping order pills, open editorial customer header.' },
    { id: 2, name: 'Left Sidebar Queue', desc: '300px POS order queue rail on the left; weigh workstation on the right.' },
    { id: 3, name: 'Right Sidebar Queue', desc: 'Weigh workstation on the left; live pickup queue rail on the right.' },
    { id: 4, name: 'Compact Ribbon', desc: 'Single-line search + horizontal scroll chips + 1-line customer strip.' },
    { id: 5, name: 'Butcher Ticket Board', desc: 'Numbered paper-style ticket cards with red (Butcher) / gold (Depot) top stripes.' },
    { id: 6, name: 'Split Store Lanes', desc: 'Orders separated into Butcher Shop vs. The Depot lanes above the workstation.' },
    { id: 7, name: 'Touch Kiosk Tiles', desc: 'Large iPad-friendly grid tiles built for quick taps behind the counter.' },
    { id: 8, name: 'Dense POS Table', desc: 'Compact spreadsheet-style queue table above the active weigh ticket.' },
    { id: 9, name: 'Dropdown Switcher', desc: 'Clean 1-row order dropdown with Prev/Next arrows — zero queue clutter.' },
    { id: 10, name: 'Framed Dossier Card', desc: 'Elevated charcoal customer dossier card with gold left accent bar.' },
    { id: 11, name: 'Steakhouse Hero Banner', desc: 'Full-width dark gradient banner with bold order # badge and contact bar.' },
    { id: 12, name: 'Sticky Command Bar', desc: 'Sticky top search + horizontal order carousel that stays pinned as you scroll.' },
    { id: 13, name: 'Wide Master-Detail', desc: '370px rich order cards on the left showing phone, store & payment badges.' },
    { id: 14, name: 'Status Kanban Strip', desc: 'Orders grouped into Awaiting · Ready · Completed columns above the ticket.' },
    { id: 15, name: 'Minimal Butcher Block', desc: 'Borderless hairline search bar and open breathing room for the active ticket.' },
    { id: 16, name: 'Command KPI Grid', desc: 'Live counter KPI strip (Awaiting, Ready, Card on File, Depot) + order strip.' },
    { id: 17, name: 'High-Contrast Counter', desc: 'Oversized 52px customer name, gold border & big phone for reading 4ft away.' },
    { id: 18, name: 'Collapsible Queue Bar', desc: 'Compact bar with expandable Queue drawer so the order grid hides when not needed.' },
    { id: 19, name: 'Slim Rail + Sheet', desc: '224px slim vertical order rail paired with a crisp bordered ticket sheet.' },
    { id: 20, name: 'Focus Mode Pager', desc: 'Distraction-free single-ticket mode with large ← Prev / Next → counter pager.' },
];

export interface CounterPickupOrder {
    _id: string;
    orderNumber: string;
    customer: { name: string; email: string; phone?: string };
    total: number;
    status: string;
    createdAt: string;
    pickupTime?: string;
    stripeSessionId?: string;
    consent?: { depositAmount?: number; maxTotalCapped?: number };
    balancePayment?: {
        status?: string;
        failureMessage?: string;
        amountCents?: number;
        finalTotalCents?: number;
        splitCashCents?: number;
        splitMethod?: string;
    };
    weighedData?: {
        weights?: Record<string, string>;
        weightsJson?: string;
        finalTotal?: number;
        subtotal?: number;
        groceryTax?: number;
        generalTax?: number;
        weighedAt?: string;
    };
    refunds?: {
        refundId?: string;
        amountCents?: number;
        action?: string;
        reason?: string;
        createdAt?: string;
    }[];
    items: {
        name: string;
        qty?: number;
        quantity?: number;
        price?: number | string;
        note?: string;
    }[];
    metadata?: {
        store_id?: string;
        order_note?: string;
        customer_name?: string;
        customer_phone?: string;
        customer_email?: string;
        curbside_arrived_at?: string;
        curbside_vehicle?: string;
        substitution_preference?: string;
    };
}

interface CounterPickupTabProps {
    orders: CounterPickupOrder[];
    onMarkReady: (orderId: string) => void;
    onCompleteOrder: (
        orderId: string,
        settled?: {
            weighedData?: CounterPickupOrder['weighedData'];
            balancePayment?: CounterPickupOrder['balancePayment'];
        }
    ) => void;
    onRefundRecorded?: (
        orderId: string,
        newRefunds: NonNullable<CounterPickupOrder['refunds']>,
        voided?: boolean
    ) => void;
    onSaveWeightAndReady: (orderId: string, weights: Record<string, string>, finalTotal: number) => Promise<void>;
    onUpdateOrderItems: (
        orderId: string,
        nextItems: CounterPickupOrder['items'],
        summaryNote: string
    ) => Promise<void>;
}

function parseSavedWeights(wd?: CounterPickupOrder['weighedData']): Record<string, string> {
    if (!wd) return {};
    if (typeof wd.weightsJson === 'string' && wd.weightsJson.trim()) {
        try {
            const parsed = JSON.parse(wd.weightsJson);
            if (parsed && typeof parsed === 'object') return parsed as Record<string, string>;
        } catch {
            // fall through
        }
    }
    return wd.weights && typeof wd.weights === 'object' ? wd.weights : {};
}

function getWeightStatus(order: CounterPickupOrder): {
    hasWeighted: boolean;
    weightComplete: boolean;
    savedFinalTotal: number | null;
} {
    const weightedIndices = (order.items || [])
        .map((it, idx) => (isWeightedPrice(String(it.price ?? '')) ? idx : -1))
        .filter(idx => idx >= 0);

    if (weightedIndices.length === 0) {
        return {
            hasWeighted: false,
            weightComplete: true,
            savedFinalTotal: order.weighedData?.finalTotal ?? null,
        };
    }

    const savedWeights = parseSavedWeights(order.weighedData);
    const allWeighed = weightedIndices.every(idx => {
        const itemName = order.items[idx]?.name || `Item ${idx + 1}`;
        const raw = savedWeights[`${idx}-${itemName}`] || savedWeights[`line-${idx}`] || '';
        const val = Number.parseFloat(raw);
        return Number.isFinite(val) && val > 0;
    });

    return {
        hasWeighted: true,
        weightComplete: allWeighed,
        savedFinalTotal: allWeighed && order.weighedData?.finalTotal ? order.weighedData.finalTotal : null,
    };
}

function digitsOnly(raw?: string): string {
    return String(raw || '').replace(/\D/g, '');
}

function formatStatusLabel(status: string): string {
    switch (status) {
        case 'completed':
            return 'Picked Up';
        case 'ready_paid':
        case 'ready_unpaid':
            return 'Ready';
        case 'processing':
            return 'Cutting';
        case 'no_show':
            return 'No-Show';
        case 'payment_failed':
            return '⚠️ Payment Failed';
        case 'cancelled':
            return '🚫 Cancelled';
        default:
            return 'Placed';
    }
}

export default function CounterPickupTab({
    orders,
    onMarkReady,
    onCompleteOrder,
    onRefundRecorded,
    onSaveWeightAndReady,
    onUpdateOrderItems,
}: CounterPickupTabProps) {
    const [query, setQuery] = useState('');
    const [statusView, setStatusView] = useState<'open' | 'failed' | 'all'>('open');
    const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const layoutId = useSyncExternalStore(
        subscribeCounterLayout,
        readCounterLayoutSnapshot,
        getServerCounterLayoutSnapshot
    );

    const selectLayout = (nextId: number) => {
        const clamped = ((nextId - 1 + COUNTER_LAYOUTS.length) % COUNTER_LAYOUTS.length) + 1;
        try {
            localStorage.setItem(LAYOUT_STORAGE_KEY, String(clamped));
            window.dispatchEvent(new Event(LAYOUT_CHANGE_EVENT));
        } catch {
            // ignore storage errors
        }
    };

    const activeLayout = COUNTER_LAYOUTS.find(l => l.id === layoutId) || COUNTER_LAYOUTS[0];
    const failedCount = useMemo(
        () => orders.filter(o => o.status === 'payment_failed' || o.balancePayment?.status === 'failed').length,
        [orders]
    );
    const awaitingCount = useMemo(
        () => orders.filter(o => o.status !== 'completed' && o.status !== 'no_show' && o.status !== 'cancelled').length,
        [orders]
    );
    const readyCount = useMemo(
        () => orders.filter(o => o.status === 'ready_paid' || o.status === 'ready_unpaid').length,
        [orders]
    );
    const cardOnFileCount = useMemo(() => orders.filter(o => Boolean(o.stripeSessionId)).length, [orders]);
    const depotCount = useMemo(() => orders.filter(o => o.metadata?.store_id === 'depot').length, [orders]);

    const filteredOrders = useMemo(() => {
        const q = query.trim().toLowerCase();
        const qDigits = digitsOnly(q);

        return orders
            .filter(order => {
                if (
                    statusView === 'open' &&
                    (order.status === 'completed' || order.status === 'no_show' || order.status === 'cancelled')
                ) {
                    return false;
                }
                if (
                    statusView === 'failed' &&
                    order.status !== 'payment_failed' &&
                    order.balancePayment?.status !== 'failed'
                ) {
                    return false;
                }
                if (!q) return true;

                const name = (order.metadata?.customer_name || order.customer?.name || '').toLowerCase();
                const email = (order.customer?.email || order.metadata?.customer_email || '').toLowerCase();
                const phone = order.customer?.phone || order.metadata?.customer_phone || '';
                const phoneDigits = digitsOnly(phone);
                const orderNum = (order.orderNumber || order._id.slice(-6)).toLowerCase();

                if (name.includes(q) || email.includes(q) || orderNum.includes(q)) {
                    return true;
                }
                if (qDigits.length >= 2 && phoneDigits.includes(qDigits)) {
                    return true;
                }
                return false;
            })
            .sort((a, b) => {
                const aDone = a.status === 'completed' ? 1 : 0;
                const bDone = b.status === 'completed' ? 1 : 0;
                if (aDone !== bDone) return aDone - bDone;
                return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
            });
    }, [orders, query, statusView]);

    const activeOrder = useMemo(() => {
        if (filteredOrders.length === 0) return null;
        if (selectedOrderId) {
            const found = filteredOrders.find(o => o._id === selectedOrderId);
            if (found) return found;
        }
        return filteredOrders[0];
    }, [filteredOrders, selectedOrderId]);

    const activeIndex = activeOrder ? Math.max(0, filteredOrders.findIndex(o => o._id === activeOrder._id)) : 0;

    const selectAdjacentOrder = (delta: number) => {
        if (filteredOrders.length === 0) return;
        const nextIdx = (activeIndex + delta + filteredOrders.length) % filteredOrders.length;
        setSelectedOrderId(filteredOrders[nextIdx]._id);
    };

    const getOrderItemCount = (order: CounterPickupOrder) =>
        (order.items || []).reduce((sum, i) => sum + (Number(i.qty ?? i.quantity ?? 1) || 1), 0);

    const getOrderDotClass = (order: CounterPickupOrder) => {
        if (order.status === 'payment_failed' || order.balancePayment?.status === 'failed') {
            return layoutStyles.dotFailed;
        }
        if (order.status === 'completed') return layoutStyles.dotDone;
        return layoutStyles.dotOpen;
    };

    const renderSearchBar = (variantClass: string = styles.searchBar) => (
        <div className={variantClass}>
            <div className={styles.searchInputWrap}>
                <span className={styles.searchIcon} aria-hidden="true">📞</span>
                <input
                    type="search"
                    className={styles.searchInput}
                    aria-label="Search orders by phone number, customer name, email, or order number"
                    placeholder="Search by phone number (e.g. 947-508-9516 or 9516), name, email, or order #…"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                />
                {query && (
                    <button
                        type="button"
                        className={styles.clearBtn}
                        onClick={() => setQuery('')}
                    >
                        Clear
                    </button>
                )}
            </div>

            <div className={styles.filterGroup} role="group" aria-label="Order status filter">
                <button
                    type="button"
                    className={`${styles.filterBtn} ${statusView === 'open' ? styles.filterBtnActive : ''}`}
                    onClick={() => setStatusView('open')}
                >
                    Awaiting Pickup ({awaitingCount})
                </button>
                {failedCount > 0 && (
                    <button
                        type="button"
                        className={`${styles.filterBtn} ${statusView === 'failed' ? styles.filterBtnActive : ''}`}
                        onClick={() => setStatusView('failed')}
                    >
                        ⚠️ Payment Failed ({failedCount})
                    </button>
                )}
                <button
                    type="button"
                    className={`${styles.filterBtn} ${statusView === 'all' ? styles.filterBtnActive : ''}`}
                    onClick={() => setStatusView('all')}
                >
                    All Orders ({orders.length})
                </button>
            </div>
        </div>
    );

    const renderPillStrip = (horizontal = false) =>
        filteredOrders.length > 1 ? (
            <div
                className={horizontal ? layoutStyles.horizontalScrollStrip : styles.orderStrip}
                role="tablist"
                aria-label="Matching pickup orders"
            >
                {filteredOrders.map(order => {
                    const isSelected = activeOrder?._id === order._id;
                    const itemCount = getOrderItemCount(order);
                    return (
                        <button
                            key={order._id}
                            type="button"
                            role="tab"
                            aria-selected={isSelected}
                            className={`${styles.orderPill} ${isSelected ? styles.orderPillSelected : ''}`}
                            onClick={() => setSelectedOrderId(order._id)}
                        >
                            <span>{order.metadata?.customer_name || order.customer?.name || 'Guest'}</span>
                            <span className={styles.orderPillMeta}>
                                #{order.orderNumber || order._id.slice(-6).toUpperCase()} · {itemCount}{' '}
                                {itemCount === 1 ? 'item' : 'items'}
                            </span>
                            {order.metadata?.curbside_arrived_at && (
                                <span className={styles.readinessPillReady}>🚗</span>
                            )}
                        </button>
                    );
                })}
            </div>
        ) : null;

    const renderSidebarQueue = (mode: 'standard' | 'wide' | 'slim') => (
        <aside className={layoutStyles.sidebarRail} aria-label="Pickup order queue">
            <div className={layoutStyles.sidebarRailHeader}>
                <span>Pickup Queue</span>
                <span>{filteredOrders.length}</span>
            </div>
            {filteredOrders.map(order => {
                const isSelected = activeOrder?._id === order._id;
                const itemCount = getOrderItemCount(order);
                const orderNum = order.orderNumber || order._id.slice(-6).toUpperCase();
                const name = order.metadata?.customer_name || order.customer?.name || 'Guest';
                const phone = order.customer?.phone || order.metadata?.customer_phone || '';
                const isDepot = order.metadata?.store_id === 'depot';

                if (mode === 'slim') {
                    return (
                        <button
                            key={order._id}
                            type="button"
                            className={`${layoutStyles.slimItem} ${isSelected ? layoutStyles.slimItemActive : ''}`}
                            onClick={() => setSelectedOrderId(order._id)}
                        >
                            <span>
                                <span className={getOrderDotClass(order)} /> {name}
                            </span>
                            <span className={styles.orderPillMeta}>#{orderNum.slice(-4)}</span>
                        </button>
                    );
                }

                return (
                    <button
                        key={order._id}
                        type="button"
                        className={`${layoutStyles.sidebarCard} ${isSelected ? layoutStyles.sidebarCardActive : ''}`}
                        onClick={() => setSelectedOrderId(order._id)}
                    >
                        <div className={layoutStyles.sidebarCardTop}>
                            <span className={layoutStyles.sidebarCardName}>{name}</span>
                            <span className={getOrderDotClass(order)} />
                        </div>
                        <div className={layoutStyles.sidebarCardMeta}>
                            <span>#{orderNum}</span>
                            <span>·</span>
                            <span>
                                {itemCount} {itemCount === 1 ? 'item' : 'items'}
                            </span>
                            <span>·</span>
                            <span>{isDepot ? 'Depot' : 'Butcher'}</span>
                        </div>
                        {mode === 'wide' && (
                            <div className={layoutStyles.sidebarCardMeta}>
                                {phone && <span>📞 {phone}</span>}
                                <span>{formatStatusLabel(order.status)}</span>
                                <span>{order.stripeSessionId ? '💳 Card' : '🏪 Counter'}</span>
                            </div>
                        )}
                    </button>
                );
            })}
        </aside>
    );

    const renderOrderDetail = () => {
        if (!activeOrder) return null;
        const phone = activeOrder.customer?.phone || activeOrder.metadata?.customer_phone || '';
        const email = activeOrder.customer?.email || activeOrder.metadata?.customer_email || '';
        const isDepot = activeOrder.metadata?.store_id === 'depot';
        const storeName = isDepot ? 'The Depot (Winnetka)' : 'The Butcher Shop (Northfield)';
        const orderNum = activeOrder.orderNumber || activeOrder._id.slice(-6).toUpperCase();
        const hasCard = Boolean(activeOrder.stripeSessionId);
        const weighStatus = activeOrder.status === 'completed' ? 'completed' : 'ready_paid';
        const weightInfo = getWeightStatus(activeOrder);
        const isOrderReady = activeOrder.status === 'ready_paid' || activeOrder.status === 'ready_unpaid';
        const customerName = activeOrder.metadata?.customer_name || activeOrder.customer?.name || 'Guest Customer';

        const renderHeader = () => {
            if (layoutId === 4) {
                return (
                    <div className={layoutStyles.compactHeaderStrip}>
                        <div className={layoutStyles.compactHeaderLeft}>
                            <span className={styles.detailKicker}>#{orderNum}</span>
                            <h3 className={layoutStyles.compactTitle}>{customerName}</h3>
                            {phone && (
                                <a href={`tel:${digitsOnly(phone)}`} className={styles.contactPill}>
                                    📞 {phone}
                                </a>
                            )}
                            {email && (
                                <a href={`mailto:${email}`} className={styles.contactPill}>
                                    ✉️ {email}
                                </a>
                            )}
                        </div>
                        <div className={layoutStyles.compactHeaderLeft}>
                            <strong>{storeName}</strong>
                            {hasCard ? (
                                <span className={styles.cardTag}>💳 Card Saved</span>
                            ) : (
                                <span className={styles.counterTag}>🏪 Counter</span>
                            )}
                        </div>
                    </div>
                );
            }

            if (layoutId === 10) {
                return (
                    <div className={layoutStyles.dossierCard}>
                        <div className={styles.detailIdentity}>
                            <span className={styles.detailKicker}>CUSTOMER DOSSIER · #{orderNum}</span>
                            <h3 className={styles.detailTitle}>{customerName}</h3>
                            <div className={styles.detailContacts}>
                                {phone && (
                                    <a href={`tel:${digitsOnly(phone)}`} className={styles.contactPill}>
                                        📞 {phone}
                                    </a>
                                )}
                                {email && (
                                    <a href={`mailto:${email}`} className={styles.contactPill}>
                                        ✉️ {email}
                                    </a>
                                )}
                            </div>
                        </div>
                        <div className={styles.detailMetaCol}>
                            <strong>{storeName}</strong>
                            {activeOrder.pickupTime && <span>Pickup: {activeOrder.pickupTime}</span>}
                            {hasCard ? (
                                <span className={styles.cardTag}>💳 Card Saved on File</span>
                            ) : (
                                <span className={styles.counterTag}>🏪 Pay at Counter</span>
                            )}
                        </div>
                    </div>
                );
            }

            if (layoutId === 11) {
                return (
                    <div className={layoutStyles.heroBanner}>
                        <div className={styles.detailIdentity}>
                            <span className={layoutStyles.heroOrderBig}>ORDER #{orderNum}</span>
                            <h3 className={styles.detailTitle}>{customerName}</h3>
                            <div className={styles.detailContacts}>
                                {phone && (
                                    <a href={`tel:${digitsOnly(phone)}`} className={styles.contactPill}>
                                        📞 {phone}
                                    </a>
                                )}
                                {email && (
                                    <a href={`mailto:${email}`} className={styles.contactPill}>
                                        ✉️ {email}
                                    </a>
                                )}
                            </div>
                        </div>
                        <div className={styles.detailMetaCol}>
                            <strong>{storeName}</strong>
                            {activeOrder.pickupTime && <span>Pickup: {activeOrder.pickupTime}</span>}
                            {hasCard ? (
                                <span className={styles.cardTag}>💳 Card Saved on File</span>
                            ) : (
                                <span className={styles.counterTag}>🏪 Pay at Counter</span>
                            )}
                        </div>
                    </div>
                );
            }

            if (layoutId === 17) {
                return (
                    <div className={layoutStyles.highContrastHeader}>
                        <div className={styles.detailIdentity}>
                            <span className={styles.detailKicker}>TICKET #{orderNum} · {storeName}</span>
                            <h3 className={layoutStyles.highContrastName}>{customerName}</h3>
                            <div className={styles.detailContacts}>
                                {phone && (
                                    <a href={`tel:${digitsOnly(phone)}`} className={layoutStyles.highContrastPhone}>
                                        📞 {phone}
                                    </a>
                                )}
                                {email && (
                                    <a href={`mailto:${email}`} className={styles.contactPill}>
                                        ✉️ {email}
                                    </a>
                                )}
                            </div>
                        </div>
                        <div className={styles.detailMetaCol}>
                            {activeOrder.pickupTime && <span>Pickup: {activeOrder.pickupTime}</span>}
                            {hasCard ? (
                                <span className={styles.cardTag}>💳 Card Saved on File</span>
                            ) : (
                                <span className={styles.counterTag}>🏪 Pay at Counter</span>
                            )}
                        </div>
                    </div>
                );
            }

            return (
                <div className={styles.detailHeader}>
                    <div className={styles.detailIdentity}>
                        <span className={styles.detailKicker}>
                            COUNTER PICKUP &amp; SETTLE BILL · #{orderNum}
                        </span>
                        <h3 className={styles.detailTitle}>{customerName}</h3>
                        <div className={styles.detailContacts}>
                            {phone && (
                                <a href={`tel:${digitsOnly(phone)}`} className={styles.contactPill}>
                                    📞 {phone}
                                </a>
                            )}
                            {email && (
                                <a href={`mailto:${email}`} className={styles.contactPill}>
                                    ✉️ {email}
                                </a>
                            )}
                        </div>
                    </div>

                    <div className={styles.detailMetaCol}>
                        <strong>{storeName}</strong>
                        {activeOrder.pickupTime && <span>Pickup: {activeOrder.pickupTime}</span>}
                        {hasCard ? (
                            <span className={styles.cardTag}>💳 Card Saved on File</span>
                        ) : (
                            <span className={styles.counterTag}>🏪 Pay at Counter</span>
                        )}
                    </div>
                </div>
            );
        };

        return (
            <div className={layoutId === 19 ? layoutStyles.ticketSheet : styles.detailPane}>
                {renderHeader()}

                {activeOrder.status !== 'completed' && weightInfo.weightComplete && (
                    <div className={styles.readinessBannerReady}>
                        <strong>✓ Weight Complete{isOrderReady ? ' & Ready for Pickup' : ''}:</strong>{' '}
                        {weightInfo.hasWeighted
                            ? 'All scale weights are already entered and the exact final price is calculated below — ready to charge the customer.'
                            : 'Fixed-price order (no scale weight needed) — exact final price is ready to charge below.'}
                    </div>
                )}

                {activeOrder.metadata?.curbside_arrived_at && (
                    <div className={styles.readinessBannerReady}>
                        <strong>🚗 CURBSIDE ARRIVED:</strong> Customer checked in outside
                        {activeOrder.metadata.curbside_vehicle
                            ? ` — ${activeOrder.metadata.curbside_vehicle}`
                            : ''}
                        .
                    </div>
                )}

                {activeOrder.metadata?.substitution_preference && (
                    <div className={styles.orderNoteBox}>
                        <strong>If Out of Stock:</strong>{' '}
                        {activeOrder.metadata.substitution_preference === 'butcher_choice'
                            ? '🔪 Butcher’s Best Comparable Cut (same or lower price)'
                            : activeOrder.metadata.substitution_preference === 'no_sub'
                              ? '🚫 No Substitutions — Refund / Remove Item'
                              : '💬 Text / Call Customer for Approval'}
                    </div>
                )}

                {activeOrder.metadata?.order_note && (
                    <div className={styles.orderNoteBox}>
                        <strong>Order Note:</strong> {activeOrder.metadata.order_note}
                    </div>
                )}

                <WeighAtPickupPanel
                    key={`${activeOrder._id}-${activeOrder.weighedData?.weighedAt || ''}`}
                    orderId={activeOrder._id}
                    orderNumber={orderNum}
                    storeName={storeName}
                    storeId={activeOrder.metadata?.store_id}
                    status={weighStatus}
                    items={activeOrder.items || []}
                    orderNote={activeOrder.metadata?.order_note}
                    cardOnFile={hasCard}
                    depositPaid={activeOrder.consent?.depositAmount}
                    balancePayment={activeOrder.balancePayment}
                    refunds={activeOrder.refunds}
                    initialWeights={parseSavedWeights(activeOrder.weighedData)}
                    onRefundRecorded={
                        onRefundRecorded
                            ? (newRefunds, voided) => onRefundRecorded(activeOrder._id, newRefunds, voided)
                            : undefined
                    }
                    onSaveWeightAndReady={
                        activeOrder.status !== 'completed'
                            ? (weights, finalTotal) =>
                                  onSaveWeightAndReady(activeOrder._id, weights, finalTotal)
                            : undefined
                    }
                    onUpdateItems={
                        activeOrder.status !== 'completed'
                            ? (nextItems, summaryNote) =>
                                  onUpdateOrderItems(
                                      activeOrder._id,
                                      nextItems.map(it => ({
                                          name: it.name || 'Item',
                                          qty: it.qty ?? it.quantity ?? 1,
                                          price: it.price,
                                          note: it.note,
                                      })),
                                      summaryNote
                                  )
                            : undefined
                    }
                    onMarkReady={() => onMarkReady(activeOrder._id)}
                    onCompleteOrder={(settled) => onCompleteOrder(activeOrder._id, settled)}
                />
            </div>
        );
    };

    const renderLayoutBody = () => {
        if (filteredOrders.length === 0) {
            return (
                <>
                    {renderSearchBar()}
                    <div className={styles.emptyState}>
                        {query
                            ? `No orders found matching "${query}". Try searching by the last 4 digits of their phone number or switch to "All Orders".`
                            : 'No orders awaiting pickup right now.'}
                    </div>
                </>
            );
        }

        // #2 Left Sidebar Queue
        if (layoutId === 2) {
            return (
                <>
                    {renderSearchBar()}
                    <div className={layoutStyles.shellSidebarLeft}>
                        {renderSidebarQueue('standard')}
                        {renderOrderDetail()}
                    </div>
                </>
            );
        }

        // #3 Right Sidebar Queue
        if (layoutId === 3) {
            return (
                <>
                    {renderSearchBar()}
                    <div className={layoutStyles.shellSidebarRight}>
                        {renderOrderDetail()}
                        {renderSidebarQueue('standard')}
                    </div>
                </>
            );
        }

        // #4 Compact Single-Line Ribbon
        if (layoutId === 4) {
            return (
                <div className={layoutStyles.shellStack}>
                    {renderSearchBar(layoutStyles.ribbonTop)}
                    {renderPillStrip(true)}
                    {renderOrderDetail()}
                </div>
            );
        }

        // #5 Butcher Ticket Board
        if (layoutId === 5) {
            return (
                <div className={layoutStyles.shellStack}>
                    {renderSearchBar()}
                    <div className={layoutStyles.ticketGrid}>
                        {filteredOrders.map((order, idx) => {
                            const isSelected = activeOrder?._id === order._id;
                            const isDepot = order.metadata?.store_id === 'depot';
                            const itemCount = getOrderItemCount(order);
                            return (
                                <button
                                    key={order._id}
                                    type="button"
                                    className={`${layoutStyles.ticketCard} ${isDepot ? layoutStyles.ticketCardDepot : ''} ${isSelected ? layoutStyles.ticketCardActive : ''}`}
                                    onClick={() => setSelectedOrderId(order._id)}
                                >
                                    <div className={layoutStyles.ticketNumRow}>
                                        <span>TICKET #{String(idx + 1).padStart(2, '0')}</span>
                                        <span>{isDepot ? 'DEPOT' : 'BUTCHER'}</span>
                                    </div>
                                    <span className={layoutStyles.sidebarCardName}>
                                        {order.metadata?.customer_name || order.customer?.name || 'Guest'}
                                    </span>
                                    <span className={styles.orderPillMeta}>
                                        #{order.orderNumber || order._id.slice(-6).toUpperCase()} · {itemCount}{' '}
                                        {itemCount === 1 ? 'item' : 'items'}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                    {renderOrderDetail()}
                </div>
            );
        }

        // #6 Split Store Lanes
        if (layoutId === 6) {
            const butcherOrders = filteredOrders.filter(o => o.metadata?.store_id !== 'depot');
            const depotOrders = filteredOrders.filter(o => o.metadata?.store_id === 'depot');
            return (
                <div className={layoutStyles.shellStack}>
                    {renderSearchBar()}
                    <div className={layoutStyles.storeLanesGrid}>
                        <div className={layoutStyles.storeLaneBox}>
                            <span className={layoutStyles.storeLaneTitleButcher}>
                                The Butcher Shop · Northfield ({butcherOrders.length})
                            </span>
                            <div className={layoutStyles.storeLanePills}>
                                {butcherOrders.map(order => (
                                    <button
                                        key={order._id}
                                        type="button"
                                        className={`${styles.orderPill} ${activeOrder?._id === order._id ? styles.orderPillSelected : ''}`}
                                        onClick={() => setSelectedOrderId(order._id)}
                                    >
                                        <span>{order.metadata?.customer_name || order.customer?.name || 'Guest'}</span>
                                        <span className={styles.orderPillMeta}>#{order.orderNumber}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div className={layoutStyles.storeLaneBox}>
                            <span className={layoutStyles.storeLaneTitleDepot}>
                                The Depot · Winnetka ({depotOrders.length})
                            </span>
                            <div className={layoutStyles.storeLanePills}>
                                {depotOrders.map(order => (
                                    <button
                                        key={order._id}
                                        type="button"
                                        className={`${styles.orderPill} ${activeOrder?._id === order._id ? styles.orderPillSelected : ''}`}
                                        onClick={() => setSelectedOrderId(order._id)}
                                    >
                                        <span>{order.metadata?.customer_name || order.customer?.name || 'Guest'}</span>
                                        <span className={styles.orderPillMeta}>#{order.orderNumber}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>
                    {renderOrderDetail()}
                </div>
            );
        }

        // #7 Touch Kiosk Tiles
        if (layoutId === 7) {
            return (
                <div className={layoutStyles.shellStack}>
                    {renderSearchBar()}
                    <div className={layoutStyles.kioskGrid}>
                        {filteredOrders.map(order => {
                            const isSelected = activeOrder?._id === order._id;
                            const itemCount = getOrderItemCount(order);
                            return (
                                <button
                                    key={order._id}
                                    type="button"
                                    className={`${layoutStyles.kioskTile} ${isSelected ? layoutStyles.kioskTileActive : ''}`}
                                    onClick={() => setSelectedOrderId(order._id)}
                                >
                                    <span className={layoutStyles.kioskName}>
                                        {order.metadata?.customer_name || order.customer?.name || 'Guest'}
                                    </span>
                                    <div className={layoutStyles.kioskFooter}>
                                        <span>#{order.orderNumber || order._id.slice(-6).toUpperCase()}</span>
                                        <span>
                                            {itemCount} {itemCount === 1 ? 'item' : 'items'}
                                        </span>
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                    {renderOrderDetail()}
                </div>
            );
        }

        // #8 Dense POS Table
        if (layoutId === 8) {
            return (
                <div className={layoutStyles.shellStack}>
                    {renderSearchBar()}
                    <div className={layoutStyles.tableWrap}>
                        <table className={layoutStyles.posTable}>
                            <thead>
                                <tr>
                                    <th>Customer</th>
                                    <th>Order #</th>
                                    <th>Store</th>
                                    <th>Items</th>
                                    <th>Payment</th>
                                    <th>Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredOrders.map(order => {
                                    const isSelected = activeOrder?._id === order._id;
                                    const isDepot = order.metadata?.store_id === 'depot';
                                    return (
                                        <tr
                                            key={order._id}
                                            className={`${layoutStyles.posRow} ${isSelected ? layoutStyles.posRowActive : ''}`}
                                            onClick={() => setSelectedOrderId(order._id)}
                                        >
                                            <td>{order.metadata?.customer_name || order.customer?.name || 'Guest'}</td>
                                            <td>#{order.orderNumber || order._id.slice(-6).toUpperCase()}</td>
                                            <td>{isDepot ? 'The Depot' : 'Butcher Shop'}</td>
                                            <td>{getOrderItemCount(order)}</td>
                                            <td>{order.stripeSessionId ? '💳 Card' : '🏪 Counter'}</td>
                                            <td>{formatStatusLabel(order.status)}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                    {renderOrderDetail()}
                </div>
            );
        }

        // #9 Dropdown Quick-Switcher
        if (layoutId === 9) {
            return (
                <div className={layoutStyles.shellStack}>
                    <div className={layoutStyles.dropdownRow}>
                        <select
                            aria-label="Select pickup order"
                            className={layoutStyles.orderSelect}
                            value={activeOrder?._id || ''}
                            onChange={e => setSelectedOrderId(e.target.value)}
                        >
                            {filteredOrders.map(order => (
                                <option key={order._id} value={order._id}>
                                    {order.metadata?.customer_name || order.customer?.name || 'Guest'} — #
                                    {order.orderNumber || order._id.slice(-6).toUpperCase()} ({getOrderItemCount(order)}{' '}
                                    items · {formatStatusLabel(order.status)})
                                </option>
                            ))}
                        </select>
                        <button
                            type="button"
                            className={layoutStyles.switcherNavBtn}
                            onClick={() => selectAdjacentOrder(-1)}
                        >
                            ← Prev
                        </button>
                        <button
                            type="button"
                            className={layoutStyles.switcherNavBtn}
                            onClick={() => selectAdjacentOrder(1)}
                        >
                            Next →
                        </button>
                    </div>
                    {renderOrderDetail()}
                </div>
            );
        }

        // #12 Sticky Command Bar
        if (layoutId === 12) {
            return (
                <div className={layoutStyles.shellStack}>
                    <div className={layoutStyles.stickyCommand}>
                        {renderSearchBar(layoutStyles.ribbonTop)}
                        {renderPillStrip(true)}
                    </div>
                    {renderOrderDetail()}
                </div>
            );
        }

        // #13 Wide Master-Detail
        if (layoutId === 13) {
            return (
                <>
                    {renderSearchBar()}
                    <div className={layoutStyles.shellWideSidebarLeft}>
                        {renderSidebarQueue('wide')}
                        {renderOrderDetail()}
                    </div>
                </>
            );
        }

        // #14 Status Kanban Strip
        if (layoutId === 14) {
            const awaitingList = filteredOrders.filter(
                o => o.status !== 'completed' && o.status !== 'ready_paid' && o.status !== 'ready_unpaid'
            );
            const readyList = filteredOrders.filter(o => o.status === 'ready_paid' || o.status === 'ready_unpaid');
            const doneList = filteredOrders.filter(o => o.status === 'completed');
            const renderCol = (title: string, list: CounterPickupOrder[]) => (
                <div className={layoutStyles.kanbanCol}>
                    <span className={layoutStyles.kanbanColTitle}>
                        {title} ({list.length})
                    </span>
                    {list.map(order => (
                        <button
                            key={order._id}
                            type="button"
                            className={`${layoutStyles.slimItem} ${activeOrder?._id === order._id ? layoutStyles.slimItemActive : ''}`}
                            onClick={() => setSelectedOrderId(order._id)}
                        >
                            <span>{order.metadata?.customer_name || order.customer?.name || 'Guest'}</span>
                            <span className={styles.orderPillMeta}>#{order.orderNumber}</span>
                        </button>
                    ))}
                </div>
            );
            return (
                <div className={layoutStyles.shellStack}>
                    {renderSearchBar()}
                    <div className={layoutStyles.kanbanGrid}>
                        {renderCol('Awaiting / Open', awaitingList)}
                        {renderCol('Ready for Pickup', readyList)}
                        {renderCol('Completed', doneList)}
                    </div>
                    {renderOrderDetail()}
                </div>
            );
        }

        // #15 Minimal Butcher Block
        if (layoutId === 15) {
            return (
                <div className={layoutStyles.shellStack}>
                    {renderSearchBar(layoutStyles.minimalSearch)}
                    {renderPillStrip(false)}
                    {renderOrderDetail()}
                </div>
            );
        }

        // #16 Command Center KPI Grid
        if (layoutId === 16) {
            return (
                <div className={layoutStyles.shellStack}>
                    <div className={layoutStyles.kpiStrip}>
                        <div className={layoutStyles.kpiCard}>
                            <span className={layoutStyles.kpiLabel}>Awaiting Pickup</span>
                            <span className={layoutStyles.kpiValue}>{awaitingCount}</span>
                        </div>
                        <div className={layoutStyles.kpiCard}>
                            <span className={layoutStyles.kpiLabel}>Weighed &amp; Ready</span>
                            <span className={layoutStyles.kpiValue}>{readyCount}</span>
                        </div>
                        <div className={layoutStyles.kpiCard}>
                            <span className={layoutStyles.kpiLabel}>Card on File</span>
                            <span className={layoutStyles.kpiValue}>{cardOnFileCount}</span>
                        </div>
                        <div className={layoutStyles.kpiCard}>
                            <span className={layoutStyles.kpiLabel}>Depot Orders</span>
                            <span className={layoutStyles.kpiValue}>{depotCount}</span>
                        </div>
                    </div>
                    {renderSearchBar()}
                    {renderPillStrip(false)}
                    {renderOrderDetail()}
                </div>
            );
        }

        // #18 Collapsible Queue Bar
        if (layoutId === 18) {
            return (
                <div className={layoutStyles.shellStack}>
                    <div className={layoutStyles.drawerToggleBar}>
                        <button
                            type="button"
                            className={layoutStyles.drawerToggleBtn}
                            onClick={() => setDrawerOpen(prev => !prev)}
                        >
                            {drawerOpen ? `Hide Queue (${filteredOrders.length}) ▴` : `Open Queue (${filteredOrders.length}) ▾`}
                        </button>
                        <div className={layoutStyles.focusPagerControls}>
                            <button
                                type="button"
                                className={layoutStyles.switcherNavBtn}
                                onClick={() => selectAdjacentOrder(-1)}
                            >
                                ← Prev
                            </button>
                            <span className={layoutStyles.focusPagerCounter}>
                                {activeIndex + 1} / {filteredOrders.length}
                            </span>
                            <button
                                type="button"
                                className={layoutStyles.switcherNavBtn}
                                onClick={() => selectAdjacentOrder(1)}
                            >
                                Next →
                            </button>
                        </div>
                    </div>
                    {drawerOpen && (
                        <>
                            {renderSearchBar()}
                            {renderPillStrip(false)}
                        </>
                    )}
                    {renderOrderDetail()}
                </div>
            );
        }

        // #19 Slim Rail + Ticket Sheet
        if (layoutId === 19) {
            return (
                <>
                    {renderSearchBar()}
                    <div className={layoutStyles.shellSlimSidebarLeft}>
                        {renderSidebarQueue('slim')}
                        {renderOrderDetail()}
                    </div>
                </>
            );
        }

        // #20 Focus Mode Pager
        if (layoutId === 20) {
            return (
                <div className={layoutStyles.shellStack}>
                    <div className={layoutStyles.focusPagerBar}>
                        <div className={styles.searchInputWrap}>
                            <span className={styles.searchIcon} aria-hidden="true">📞</span>
                            <input
                                type="search"
                                className={styles.searchInput}
                                aria-label="Quick search orders"
                                placeholder="Jump to phone, name, or order #…"
                                value={query}
                                onChange={e => setQuery(e.target.value)}
                            />
                        </div>
                        <div className={layoutStyles.focusPagerControls}>
                            <button
                                type="button"
                                className={layoutStyles.focusPagerBtn}
                                onClick={() => selectAdjacentOrder(-1)}
                            >
                                ← Prev Order
                            </button>
                            <span className={layoutStyles.focusPagerCounter}>
                                {activeIndex + 1} of {filteredOrders.length}
                            </span>
                            <button
                                type="button"
                                className={layoutStyles.focusPagerBtn}
                                onClick={() => selectAdjacentOrder(1)}
                            >
                                Next Order →
                            </button>
                        </div>
                    </div>
                    {renderOrderDetail()}
                </div>
            );
        }

        // #1 Classic, #10 Framed Dossier, #11 Hero Banner, #17 High-Contrast Counter
        return (
            <>
                {renderSearchBar()}
                <div className={styles.splitGrid}>
                    {renderPillStrip(false)}
                    {renderOrderDetail()}
                </div>
            </>
        );
    };

    return (
        <div className={styles.pickupWrap}>
            <div className={layoutStyles.switcherBar} role="region" aria-label="Counter pickup layout previewer">
                <div className={layoutStyles.switcherTop}>
                    <div className={layoutStyles.switcherMeta}>
                        <span className={layoutStyles.switcherBadge}>
                            Layout #{activeLayout.id} / {COUNTER_LAYOUTS.length}
                        </span>
                        <span className={layoutStyles.switcherTitle}>{activeLayout.name}</span>
                        <span className={layoutStyles.switcherDesc}>{activeLayout.desc}</span>
                    </div>
                    <div className={layoutStyles.switcherNav}>
                        <button
                            type="button"
                            className={layoutStyles.switcherNavBtn}
                            onClick={() => selectLayout(layoutId - 1)}
                        >
                            ← Prev
                        </button>
                        <button
                            type="button"
                            className={layoutStyles.switcherNavBtn}
                            onClick={() => selectLayout(layoutId + 1)}
                        >
                            Next →
                        </button>
                    </div>
                </div>
                <div className={layoutStyles.switcherGrid}>
                    {COUNTER_LAYOUTS.map(opt => (
                        <button
                            key={opt.id}
                            type="button"
                            className={`${layoutStyles.switcherChip} ${layoutId === opt.id ? layoutStyles.switcherChipActive : ''}`}
                            onClick={() => selectLayout(opt.id)}
                        >
                            #{opt.id} {opt.name}
                        </button>
                    ))}
                </div>
            </div>

            {renderLayoutBody()}
        </div>
    );
}

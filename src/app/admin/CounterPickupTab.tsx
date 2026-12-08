'use client';

import { useMemo, useState } from 'react';
import Image from 'next/image';
import { isWeightedPrice } from '@/app/online-orders/storefrontData';
import InStorePosDrawer from '@/components/admin/InStorePosDrawer';
import WeighAtPickupPanel from './WeighAtPickupPanel';
import styles from './CounterPickupTab.module.css';
import layoutStyles from './counter-pickup-layouts.module.css';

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
        completed_by?: string;
        completed_at?: string;
    };
}

interface CounterPickupTabProps {
    orders: CounterPickupOrder[];
    isOwner?: boolean;
    storeFilter?: 'butcher' | 'depot';
    onStoreFilterChange?: (store: 'butcher' | 'depot') => void;
    isStoreLocked?: boolean;
    butcherOpenCount?: number;
    depotOpenCount?: number;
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
    onWalkInComplete?: () => void;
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

const COMPLETED_AT_FORMATTER = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
});

function formatCompletedAt(iso?: string): string {
    if (!iso) return '';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : COMPLETED_AT_FORMATTER.format(d);
}

function digitsOnly(raw?: string): string {
    return String(raw || '').replace(/\D/g, '');
}

export default function CounterPickupTab({
    orders,
    isOwner = false,
    storeFilter = 'butcher',
    onStoreFilterChange,
    isStoreLocked = false,
    butcherOpenCount,
    depotOpenCount,
    onMarkReady,
    onCompleteOrder,
    onRefundRecorded,
    onSaveWeightAndReady,
    onUpdateOrderItems,
    onWalkInComplete,
}: CounterPickupTabProps) {
    const [query, setQuery] = useState('');
    const [walkInMode, setWalkInMode] = useState(false);
    const [statusView, setStatusView] = useState<'open' | 'failed' | 'all'>('open');
    const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
    const [mobileQueueOpen, setMobileQueueOpen] = useState(false);

    const failedCount = useMemo(
        () => orders.filter(o => o.status === 'payment_failed' || o.balancePayment?.status === 'failed').length,
        [orders]
    );
    const awaitingCount = useMemo(
        () => orders.filter(o => o.status !== 'completed' && o.status !== 'no_show' && o.status !== 'cancelled').length,
        [orders]
    );
    const openButcher =
        butcherOpenCount ??
        orders.filter(
            o =>
                o.status !== 'completed' &&
                o.status !== 'no_show' &&
                o.status !== 'cancelled' &&
                (o.metadata?.store_id || 'butcher') === 'butcher'
        ).length;
    const openDepot =
        depotOpenCount ??
        orders.filter(
            o =>
                o.status !== 'completed' &&
                o.status !== 'no_show' &&
                o.status !== 'cancelled' &&
                o.metadata?.store_id === 'depot'
        ).length;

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
                const isClosed = (s?: string) => s === 'completed' || s === 'cancelled' || s === 'no_show';
                const aDone = isClosed(a.status) ? 1 : 0;
                const bDone = isClosed(b.status) ? 1 : 0;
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

    const getOrderItemCount = (order: CounterPickupOrder) =>
        (order.items || []).reduce((sum, i) => sum + (Number(i.qty ?? i.quantity ?? 1) || 1), 0);

    const getOrderDotClass = (order: CounterPickupOrder) => {
        if (order.status === 'payment_failed' || order.balancePayment?.status === 'failed') {
            return layoutStyles.dotFailed;
        }
        if (order.status === 'completed') return layoutStyles.dotDone;
        if (order.status === 'cancelled' || order.status === 'no_show') return layoutStyles.dotCancelled;
        return layoutStyles.dotOpen;
    };

    const getOrderStatusTag = (order: CounterPickupOrder): string => {
        if (order.status === 'payment_failed' || order.balancePayment?.status === 'failed') return 'Failed';
        if (order.status === 'completed') return 'Completed';
        if (order.status === 'cancelled') return 'Cancelled';
        if (order.status === 'no_show') return 'No-Show';
        if (order.status === 'ready' || order.status === 'ready_paid') return 'Ready';
        return 'Open';
    };

    const activePhone = activeOrder?.customer?.phone || activeOrder?.metadata?.customer_phone || '';
    const activeEmail = activeOrder?.customer?.email || activeOrder?.metadata?.customer_email || '';
    const activeIsDepot = activeOrder?.metadata?.store_id === 'depot';
    const activeStoreName = activeIsDepot ? 'The Depot (Winnetka)' : 'The Butcher Shop (Northfield)';
    const activeOrderNum = activeOrder ? activeOrder.orderNumber || activeOrder._id.slice(-6).toUpperCase() : '';
    const activeHasCard = Boolean(activeOrder?.stripeSessionId);
    const activeWeighStatus = activeOrder?.status === 'completed' ? 'completed' : 'ready_paid';
    const activeWeightInfo = activeOrder ? getWeightStatus(activeOrder) : null;
    const activeIsOrderReady = activeOrder?.status === 'ready_paid' || activeOrder?.status === 'ready_unpaid';
    const activeCustomerName = activeOrder?.metadata?.customer_name || activeOrder?.customer?.name || 'Guest Customer';

    return (
        <div className={styles.pickupWrap}>
            <div className={styles.searchBar}>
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
                        <button type="button" className={styles.clearBtn} onClick={() => setQuery('')}>
                            Clear
                        </button>
                    )}
                </div>

                <div className={styles.filterGroup} role="group" aria-label="Order status filter">
                    <button
                        type="button"
                        className={`${styles.filterBtn} ${statusView === 'open' && !walkInMode ? styles.filterBtnActive : ''}`}
                        onClick={() => {
                            setWalkInMode(false);
                            setStatusView('open');
                        }}
                    >
                        Not Completed ({awaitingCount})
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
                        className={`${styles.filterBtn} ${statusView === 'all' && !walkInMode ? styles.filterBtnActive : ''}`}
                        onClick={() => {
                            setWalkInMode(false);
                            setStatusView('all');
                        }}
                    >
                        All Orders ({orders.length})
                    </button>
                    <button
                        type="button"
                        className={`${styles.walkInLaunchBtn} ${walkInMode ? styles.walkInLaunchBtnActive : ''}`}
                        onClick={() => setWalkInMode(prev => !prev)}
                    >
                        <Image src="/images/pos-icons/walkin-ticket.png" alt="" width={20} height={20} className={styles.walkInLaunchIcon} />
                        {walkInMode ? 'Back to Pickup Ticket' : '+ New Walk-In Sale'}
                    </button>
                </div>
            </div>

            {filteredOrders.length === 0 && !walkInMode ? (
                <div className={styles.emptyState}>
                    {query ? (
                        `No orders found matching "${query}". Try searching by the last 4 digits of their phone number or switch to "All Orders".`
                    ) : (
                        <>
                            <span>
                                No{' '}
                                {storeFilter === 'butcher'
                                    ? 'Butcher Shop'
                                    : storeFilter === 'depot'
                                      ? 'Depot'
                                      : ''}{' '}
                                orders awaiting pickup right now. Click &ldquo;+ New Walk-In Sale&rdquo; above to ring up a counter customer.
                            </span>
                            {onStoreFilterChange && !isStoreLocked && storeFilter === 'depot' && openButcher > 0 && (
                                <button
                                    type="button"
                                    className={styles.emptySwitchBtn}
                                    onClick={() => onStoreFilterChange('butcher')}
                                >
                                    View {openButcher} open Butcher Shop {openButcher === 1 ? 'order' : 'orders'} →
                                </button>
                            )}
                            {onStoreFilterChange && !isStoreLocked && storeFilter === 'butcher' && openDepot > 0 && (
                                <button
                                    type="button"
                                    className={styles.emptySwitchBtn}
                                    onClick={() => onStoreFilterChange('depot')}
                                >
                                    View {openDepot} open Depot {openDepot === 1 ? 'order' : 'orders'} →
                                </button>
                            )}
                        </>
                    )}
                </div>
            ) : (
                <div className={layoutStyles.shellSidebarLeft}>
                    <aside className={layoutStyles.sidebarRail} aria-label="Pickup order queue" data-lenis-prevent>
                        <div className={layoutStyles.sidebarRailHeader}>
                            <span>Pickup Queue</span>
                            <span>{filteredOrders.length}</span>
                        </div>
                        <button
                            type="button"
                            className={layoutStyles.sidebarMobileToggle}
                            aria-expanded={mobileQueueOpen}
                            onClick={() => setMobileQueueOpen(prev => !prev)}
                        >
                            <span className={layoutStyles.sidebarMobileLeft}>
                                <span className={layoutStyles.sidebarMobileKicker}>Pickup Queue</span>
                                <span className={layoutStyles.sidebarMobileCount}>{filteredOrders.length}</span>
                                <span className={layoutStyles.sidebarMobileCurrent}>
                                    {walkInMode
                                        ? 'Walk-In Sale'
                                        : activeOrder
                                          ? `${activeCustomerName} · #${activeOrderNum}`
                                          : 'Select an order'}
                                </span>
                            </span>
                            <span className={layoutStyles.sidebarMobileChevron} aria-hidden="true">
                                {mobileQueueOpen ? '▲ Hide' : '▼ Switch Order'}
                            </span>
                        </button>
                        <div
                            className={`${layoutStyles.sidebarCardsList} ${
                                mobileQueueOpen ? layoutStyles.sidebarCardsListOpen : ''
                            }`}
                        >
                        {filteredOrders.map(order => {
                            const isSelected = !walkInMode && activeOrder?._id === order._id;
                            const itemCount = getOrderItemCount(order);
                            const orderNum = order.orderNumber || order._id.slice(-6).toUpperCase();
                            const name = order.metadata?.customer_name || order.customer?.name || 'Guest';
                            const isDepot = order.metadata?.store_id === 'depot';

                            return (
                                <button
                                    key={order._id}
                                    type="button"
                                    className={`${layoutStyles.sidebarCard} ${isSelected ? layoutStyles.sidebarCardActive : ''}`}
                                    onClick={() => {
                                        setWalkInMode(false);
                                        setSelectedOrderId(order._id);
                                        setMobileQueueOpen(false);
                                    }}
                                >
                                    <div className={layoutStyles.sidebarCardTop}>
                                        <span className={layoutStyles.sidebarCardName}>{name}</span>
                                        <span className={layoutStyles.sidebarStatusWrap}>
                                            <span className={layoutStyles.sidebarStatusTag}>{getOrderStatusTag(order)}</span>
                                            <span className={getOrderDotClass(order)} />
                                        </span>
                                    </div>
                                    <div className={layoutStyles.sidebarCardMeta}>
                                        <span>#{orderNum}</span>
                                        <span>·</span>
                                        <span>
                                            {itemCount} {itemCount === 1 ? 'item' : 'items'}
                                        </span>
                                        <span>·</span>
                                        <span className={isDepot ? layoutStyles.storeTagDepot : layoutStyles.storeTagButcher}>
                                            {isDepot ? 'The Depot' : 'Butcher Shop'}
                                        </span>
                                        {order.metadata?.curbside_arrived_at && <span>· 🚗</span>}
                                    </div>
                                </button>
                            );
                        })}
                        </div>
                    </aside>

                    {walkInMode ? (
                        <div className={styles.detailPane}>
                            <InStorePosDrawer
                                alwaysOpen
                                defaultStoreId={storeFilter === 'depot' ? 'depot' : 'butcher'}
                                onSaleComplete={onWalkInComplete}
                            />
                        </div>
                    ) : activeOrder && activeWeightInfo && (
                        <div className={styles.detailPane}>
                            <div className={styles.detailHeader}>
                                <div className={styles.detailIdentity}>
                                    <span className={styles.detailKicker}>
                                        COUNTER PICKUP &amp; SETTLE BILL · #{activeOrderNum}
                                    </span>
                                    <h3 className={styles.detailTitle}>{activeCustomerName}</h3>
                                    <div className={styles.detailContacts}>
                                        {activePhone && (
                                            <a href={`tel:${digitsOnly(activePhone)}`} className={styles.contactPill}>
                                                📞 {activePhone}
                                            </a>
                                        )}
                                        {activeEmail && (
                                            <a href={`mailto:${activeEmail}`} className={styles.contactPill}>
                                                ✉️ {activeEmail}
                                            </a>
                                        )}
                                    </div>
                                </div>

                                <div className={styles.detailMetaCol}>
                                    <strong>{activeStoreName}</strong>
                                    {activeOrder.pickupTime && <span>Pickup: {activeOrder.pickupTime}</span>}
                                    {activeHasCard ? (
                                        <span className={styles.cardTag}>💳 Card Saved on File</span>
                                    ) : (
                                        <span className={styles.counterTag}>🏪 Pay at Counter</span>
                                    )}
                                </div>
                            </div>

                            {activeOrder.status !== 'completed' && activeWeightInfo.weightComplete && (
                                <div className={styles.readinessBannerReady}>
                                    <strong>✓ Weight Complete{activeIsOrderReady ? ' & Ready for Pickup' : ''}:</strong>{' '}
                                    {activeWeightInfo.hasWeighted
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

                            {isOwner && activeOrder.metadata?.completed_by && (
                                <div className={styles.orderNoteBox}>
                                    <strong>🛡️ Finished By (Owner View):</strong> {activeOrder.metadata.completed_by}
                                    {activeOrder.metadata.completed_at
                                        ? ` · ${formatCompletedAt(activeOrder.metadata.completed_at)}`
                                        : ''}
                                </div>
                            )}

                            {(() => {
                                const cleanedNote = (activeOrder.metadata?.order_note || '')
                                    .replace(/\[Reach via:[^\]]*\]/gi, '')
                                    .replace(/\[If out of stock:[^\]]*\]/gi, '')
                                    .trim();
                                return cleanedNote ? (
                                    <div className={styles.orderNoteBox}>
                                        <strong>Order Note:</strong> {cleanedNote}
                                    </div>
                                ) : null;
                            })()}

                            <WeighAtPickupPanel
                                key={`${activeOrder._id}-${activeOrder.weighedData?.weighedAt || ''}`}
                                orderId={activeOrder._id}
                                orderNumber={activeOrderNum}
                                storeName={activeStoreName}
                                storeId={activeOrder.metadata?.store_id}
                                status={activeWeighStatus}
                                items={activeOrder.items || []}
                                orderNote={activeOrder.metadata?.order_note}
                                cardOnFile={activeHasCard}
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
                                onCompleteOrder={settled => onCompleteOrder(activeOrder._id, settled)}
                            />
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

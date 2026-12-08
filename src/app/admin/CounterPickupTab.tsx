'use client';

import { useMemo, useState } from 'react';
import { isWeightedPrice } from '@/app/online-orders/storefrontData';
import WeighAtPickupPanel from './WeighAtPickupPanel';
import styles from './CounterPickupTab.module.css';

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
        newRefunds: NonNullable<CounterPickupOrder['refunds']>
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
    const failedCount = useMemo(
        () => orders.filter(o => o.status === 'payment_failed' || o.balancePayment?.status === 'failed').length,
        [orders]
    );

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
                        Awaiting Pickup (
                        {
                            orders.filter(
                                o => o.status !== 'completed' && o.status !== 'no_show' && o.status !== 'cancelled'
                            ).length
                        }
                        )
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

            {filteredOrders.length === 0 ? (
                <div className={styles.emptyState}>
                    {query
                        ? `No orders found matching "${query}". Try searching by the last 4 digits of their phone number or switch to "All Orders".`
                        : 'No orders awaiting pickup right now.'}
                </div>
            ) : (
                <div className={styles.splitGrid}>
                    <div className={styles.orderList}>
                        <div className={styles.listMeta}>
                            {filteredOrders.length} {filteredOrders.length === 1 ? 'Matching Order' : 'Matching Orders'}
                        </div>
                        {filteredOrders.map(order => {
                            const phone = order.customer?.phone || order.metadata?.customer_phone || '';
                            const isSelected = activeOrder?._id === order._id;
                            const isReady = order.status === 'ready_paid' || order.status === 'ready_unpaid';
                            const isDone = order.status === 'completed';
                            const storeLabel = order.metadata?.store_id === 'depot' ? 'The Depot' : 'Butcher Shop';
                            const itemCount = (order.items || []).reduce((sum, i) => sum + (i.qty ?? i.quantity ?? 1), 0);
                            const hasCard = Boolean(order.stripeSessionId);
                            const weightInfo = getWeightStatus(order);

                            return (
                                <button
                                    key={order._id}
                                    type="button"
                                    className={`${styles.orderRow} ${isSelected ? styles.orderRowSelected : ''}`}
                                    onClick={() => setSelectedOrderId(order._id)}
                                >
                                    <div className={styles.rowTop}>
                                        <span className={styles.rowName}>
                                            {order.metadata?.customer_name || order.customer?.name || 'Guest Customer'}
                                        </span>
                                        <span
                                            className={`${styles.statusBadge} ${
                                                isDone ? styles.statusBadgeDone : isReady ? styles.statusBadgeReady : ''
                                            }`}
                                        >
                                            {formatStatusLabel(order.status)}
                                        </span>
                                    </div>
                                    <div className={styles.rowPhone}>
                                        {phone ? `📞 ${phone}` : 'No phone on file'}
                                    </div>
                                    <div className={styles.rowSub}>
                                        <span>#{order.orderNumber || order._id.slice(-6).toUpperCase()}</span>
                                        <span>·</span>
                                        <span>{storeLabel}</span>
                                        <span>·</span>
                                        <span>{itemCount} {itemCount === 1 ? 'item' : 'items'}</span>
                                        {order.pickupTime && (
                                            <>
                                                <span>·</span>
                                                <span>{order.pickupTime}</span>
                                            </>
                                        )}
                                    </div>
                                    <div className={styles.readinessRow}>
                                        {order.metadata?.curbside_arrived_at && (
                                            <span className={styles.readinessPillReady}>🚗 Curbside Here</span>
                                        )}
                                        {!isDone && (
                                            weightInfo.weightComplete ? (
                                                <span className={styles.weightReadyBadge}>
                                                    ✓ Weight Complete{weightInfo.savedFinalTotal ? ` · $${weightInfo.savedFinalTotal.toFixed(2)}` : ''}
                                                </span>
                                            ) : (
                                                <span className={styles.weightNeededBadge}>
                                                    ⚖️ Needs Weight
                                                </span>
                                            )
                                        )}
                                        {hasCard ? (
                                            <span className={styles.cardTag}>💳 Card on File</span>
                                        ) : (
                                            <span className={styles.counterTag}>🏪 Pay at Counter</span>
                                        )}
                                    </div>
                                </button>
                            );
                        })}
                    </div>

                    {activeOrder && (() => {
                        const phone = activeOrder.customer?.phone || activeOrder.metadata?.customer_phone || '';
                        const email = activeOrder.customer?.email || activeOrder.metadata?.customer_email || '';
                        const isDepot = activeOrder.metadata?.store_id === 'depot';
                        const storeName = isDepot ? 'The Depot (Winnetka)' : 'The Butcher Shop (Northfield)';
                        const orderNum = activeOrder.orderNumber || activeOrder._id.slice(-6).toUpperCase();
                        const hasCard = Boolean(activeOrder.stripeSessionId);
                        const weighStatus = activeOrder.status === 'completed' ? 'completed' : 'ready_paid';
                        const weightInfo = getWeightStatus(activeOrder);
                        const isOrderReady = activeOrder.status === 'ready_paid' || activeOrder.status === 'ready_unpaid';

                        return (
                            <div className={styles.detailPane}>
                                <div className={styles.detailHeader}>
                                    <div className={styles.detailIdentity}>
                                        <span className={styles.detailKicker}>
                                            COUNTER PICKUP &amp; SETTLE BILL · #{orderNum}
                                        </span>
                                        <h3 className={styles.detailTitle}>
                                            {activeOrder.metadata?.customer_name || activeOrder.customer?.name || 'Guest Customer'}
                                        </h3>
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

                                {activeOrder.status !== 'completed' && (
                                    weightInfo.weightComplete ? (
                                        <div className={styles.readinessBannerReady}>
                                            <strong>✓ Weight Complete{isOrderReady ? ' & Ready for Pickup' : ''}:</strong>{' '}
                                            {weightInfo.hasWeighted
                                                ? 'All scale weights are already entered and the exact final price is calculated below — ready to charge the customer.'
                                                : 'Fixed-price order (no scale weight needed) — exact final price is ready to charge below.'}
                                        </div>
                                    ) : (
                                        <div className={styles.readinessBannerNeeded}>
                                            <strong>⚖️ Needs Weight on Scale:</strong> Enter the actual net weight (lb) for each cut below to calculate the final price, then either <strong>Charge &amp; Complete</strong> now or <strong>Save Weight &amp; Mark Ready</strong> for pickup.
                                        </div>
                                    )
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
                                            ? (newRefunds) => onRefundRecorded(activeOrder._id, newRefunds)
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
                    })()}
                </div>
            )}
        </div>
    );
}

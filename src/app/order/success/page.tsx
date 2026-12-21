'use client';

import { useEffect, useMemo, useRef, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import FireBorder from '@/components/TestimonialWall/FireBorder';
import OrderPickupQr from '@/components/shared/OrderPickupQr';
import { useCartCount } from '@/context/CartContext';
import { trackPurchase } from '@/lib/analytics';
import styles from './page.module.css';

const DEV_SAMPLE_ORDER = {
    summary: 'USDA Prime Bone-In Ribeye x2, Whole Brisket x1, Pork Belly x1, Duck Breast x2',
    taxAmount: '3.62',
    totalAmount: '164.56',
};

type TrackerStageKey = 'placed' | 'ready' | 'done';

const TRACKER_STAGES: {
    key: TrackerStageKey;
    stepNum: string;
    pillLabel: string;
    short: string;
    title: string;
    statusCode: string;
    etaLabel: string;
    etaValue: string;
    stepDetail: string;
    message: string;
}[] = [
    {
        key: 'placed',
        stepNum: '01',
        pillLabel: 'Placed',
        short: 'Ticket Verified',
        title: 'Order Placed · In Butcher Queue',
        statusCode: 'paid / pending',
        etaLabel: 'Estimated Ready Time',
        etaValue: '~25 Mins · Butcher Queue',
        stepDetail: 'Ticket printed at counter & queued for trimming.',
        message: 'Your ticket is verified and printed at the counter. A butcher will start trimming your cuts shortly.',
    },
    {
        key: 'ready',
        stepNum: '02',
        pillLabel: 'Ready',
        short: 'Ready for Pickup',
        title: 'Wrapped & Waiting at Counter',
        statusCode: 'ready_paid',
        etaLabel: 'Pickup Status',
        etaValue: 'Ready Now at Counter',
        stepDetail: 'Hand-cut, weighed & waiting in the cold case.',
        message: 'Your kraft-wrapped parcel is twine-tied and waiting in the cold case. Give your name at the butcher counter.',
    },
    {
        key: 'done',
        stepNum: '03',
        pillLabel: 'Picked Up',
        short: 'Picked Up',
        title: 'Picked Up · Complete',
        statusCode: 'completed',
        etaLabel: 'Pickup Status',
        etaValue: 'Picked Up · Complete',
        stepDetail: 'Picked up & logged in your Butcher Guide history.',
        message: 'Order picked up and logged in your Hofherr Meat Co. account order history.',
    },
];

type BackendOrderStatus =
    | 'pending'
    | 'paid'
    | 'processing'
    | 'ready_paid'
    | 'ready_pending'
    | 'completed'
    | 'cancelled';

function mapBackendStatusToStageIdx(orderStatus: BackendOrderStatus): number {
    if (orderStatus === 'completed') return 2;
    if (orderStatus === 'ready_paid' || orderStatus === 'ready_pending') return 1;
    return 0;
}

function SuccessContent() {
    const params = useSearchParams();
    const { clearCart } = useCartCount();
    const purchaseTrackedFor = useRef<string | null>(null);
    const sessionId = params.get('session_id');
    const paymentIntentId = params.get('payment_intent');
    const setupIntentId = params.get('setup_intent');
    const orderNumberParam = params.get('orderNumber');
    const stageParam = params.get('stage');
    const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading');
    const [liveOrderStatus, setLiveOrderStatus] = useState<BackendOrderStatus>(() => {
        if (stageParam === 'done') return 'completed';
        if (stageParam === 'ready') return 'ready_paid';
        return 'paid';
    });
    const [orderDetails, setOrderDetails] = useState<{
        name: string;
        summary: string;
        orderNumber?: string;
        taxAmount?: string;
        totalAmount?: string;
        depositAmount?: number;
        paymentFlow?: string;
        pickupTime?: string;
        storeId?: string;
    } | null>(null);

    const statusPollQuery = useMemo(() => {
        if (sessionId && sessionId.startsWith('cs_')) {
            return `session_id=${encodeURIComponent(sessionId)}`;
        }
        if (paymentIntentId && paymentIntentId.startsWith('pi_')) {
            return `payment_intent=${encodeURIComponent(paymentIntentId)}`;
        }
        if (setupIntentId && setupIntentId.startsWith('seti_')) {
            return `setup_intent=${encodeURIComponent(setupIntentId)}`;
        }
        const effectiveOrderNumber = orderDetails?.orderNumber || orderNumberParam;
        if (effectiveOrderNumber) {
            return `order_number=${encodeURIComponent(effectiveOrderNumber)}`;
        }
        return null;
    }, [sessionId, paymentIntentId, setupIntentId, orderDetails?.orderNumber, orderNumberParam]);

    useEffect(() => {
        const isInstore = params.get('instore') === 'true';

        if (isInstore) {
            setStatus('ok');
            setLiveOrderStatus('pending');
            let stored: {
                name?: string;
                summary?: string;
                orderNumber?: string;
                taxAmount?: string;
                totalAmount?: string;
                pickupTime?: string;
                storeId?: string;
            } | null = null;
            try {
                const raw = sessionStorage.getItem('hofherr_last_instore_order_v1');
                if (raw) stored = JSON.parse(raw);
            } catch {
                // ignore storage errors
            }
            setOrderDetails({
                name: stored?.name || params.get('name') || 'Guest',
                summary: stored?.summary || params.get('summary') || DEV_SAMPLE_ORDER.summary,
                orderNumber: stored?.orderNumber || orderNumberParam || undefined,
                taxAmount: stored?.taxAmount,
                totalAmount: stored?.totalAmount,
                pickupTime: stored?.pickupTime || params.get('pickupTime') || 'Ready during hours',
                storeId: stored?.storeId || params.get('storeId') || 'butcher',
            });
            clearCart();
            return;
        }

        const verifyQuery = sessionId
            ? `session_id=${encodeURIComponent(sessionId)}`
            : paymentIntentId
              ? `payment_intent=${encodeURIComponent(paymentIntentId)}`
              : setupIntentId
                ? `setup_intent=${encodeURIComponent(setupIntentId)}`
                : null;

        if (!verifyQuery) {
            if (process.env.NODE_ENV === 'development') {
                setStatus('ok');
                setOrderDetails({
                    name: params.get('name') || 'Hofherr Master Butcher',
                    summary: params.get('summary') || DEV_SAMPLE_ORDER.summary,
                    taxAmount: DEV_SAMPLE_ORDER.taxAmount,
                    totalAmount: DEV_SAMPLE_ORDER.totalAmount,
                    pickupTime: 'Ready during shop hours',
                    storeId: params.get('storeId') || 'butcher',
                });
                return;
            }
            setStatus('error');
            return;
        }

        fetch(`/api/checkout/verify?${verifyQuery}`, { cache: 'no-store' })
            .then((r) => {
                if (!r.ok) throw new Error('Verification request failed');
                return r.json();
            })
            .then((d) => {
                if (d.paid) {
                    setStatus('ok');
                    if (d.orderStatus) {
                        setLiveOrderStatus(d.orderStatus as BackendOrderStatus);
                    }
                    setOrderDetails({
                        name: d.customerName,
                        summary: d.orderSummary,
                        orderNumber: d.orderNumber,
                        taxAmount: d.taxAmount,
                        totalAmount: d.totalAmount,
                        depositAmount: typeof d.depositAmount === 'number' ? d.depositAmount : 0,
                        paymentFlow: typeof d.paymentFlow === 'string' ? d.paymentFlow : '',
                        pickupTime: d.pickupTime,
                        storeId: d.storeId,
                    });
                } else {
                    setStatus('error');
                }
            })
            .catch(() => setStatus('error'));

        clearCart();
    }, [sessionId, paymentIntentId, setupIntentId, orderNumberParam, params, clearCart]);

    /* Report the sale to GA4 once per order, with the campaign that first brought
       them here. Without this GA4 can show sessions per campaign but no revenue,
       so a reel's actual contribution stays invisible. */
    useEffect(() => {
        if (status !== 'ok' || !orderDetails) return;

        const orderId = orderDetails.orderNumber ?? sessionId ?? paymentIntentId ?? setupIntentId;
        if (!orderId || purchaseTrackedFor.current === orderId) return;

        const value = Number.parseFloat(orderDetails.totalAmount ?? '');
        if (!Number.isFinite(value)) return;

        purchaseTrackedFor.current = orderId;
        trackPurchase({ orderId, value, store: orderDetails.storeId });
    }, [status, orderDetails, sessionId, paymentIntentId, setupIntentId]);

    // Live-sync order progress with Admin updates in Sanity every 10s
    useEffect(() => {
        if (status !== 'ok' || !statusPollQuery) return;
        if (liveOrderStatus === 'completed' || liveOrderStatus === 'cancelled') return;

        let cancelled = false;
        const controller = new AbortController();

        const syncStatus = async () => {
            if (cancelled || (typeof document !== 'undefined' && document.hidden)) return;
            try {
                const res = await fetch(`/api/orders/status?${statusPollQuery}`, {
                    cache: 'no-store',
                    signal: controller.signal,
                });
                if (cancelled || !res.ok) return;
                const data = (await res.json()) as {
                    found?: boolean;
                    status?: BackendOrderStatus;
                };
                if (cancelled) return;
                if (data.found && data.status) {
                    setLiveOrderStatus(data.status);
                }
            } catch {
                // Keep last known status on transient network hiccup or abort
            }
        };

        void syncStatus();
        const intervalId = window.setInterval(syncStatus, 10_000);
        const handleVisibility = () => {
            if (!document.hidden) void syncStatus();
        };
        document.addEventListener('visibilitychange', handleVisibility);

        return () => {
            cancelled = true;
            controller.abort();
            window.clearInterval(intervalId);
            document.removeEventListener('visibilitychange', handleVisibility);
        };
    }, [status, statusPollQuery, liveOrderStatus]);

    const items = useMemo(() => {
        if (!orderDetails?.summary) return [];
        return orderDetails.summary
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
    }, [orderDetails?.summary]);

    if (status === 'loading') {
        return (
            <div className={styles.splitLayout}>
                <div className={styles.leftPane}>
                    <div className={styles.loadingState}>
                        <div className={styles.spinner} />
                        <p className={styles.loadingText}>Verifying your butcher counter ticket…</p>
                    </div>
                </div>
                <div className={styles.rightPane}>
                    <div className={styles.imageSticky}>
                        <Image
                            src="/assets/identity/butcher-complete-packaging-suite-10-icons.jpg"
                            alt="Hofherr Meat Co. kraft butcher paper parcel and packaging suite"
                            fill
                            sizes="(max-width: 1000px) 100vw, 48vw"
                            className={styles.heroImg}
                        />
                    </div>
                </div>
            </div>
        );
    }

    if (status === 'error') {
        return (
            <div className={styles.splitLayout}>
                <div className={styles.leftPane}>
                    <div className={styles.contentWrapper}>
                        <div className={styles.ticketCard}>
                            <FireBorder active radius={0} />
                            <div className={styles.sealHeader}>
                                <Image
                                    src="/assets/identity/hofherr-stamp-circular-crimson.svg"
                                    alt="Hofherr Meat Co. Northfield Seal"
                                    width={72}
                                    height={72}
                                    className={styles.sealImg}
                                />
                            </div>
                            <h1 className={styles.headline}>We Couldn&apos;t Verify Your Ticket</h1>
                            <p className={styles.sub}>
                                Please call our butcher counter directly at <strong>(847) 441-6328</strong> so we can confirm your order right away.
                            </p>
                            <div className={styles.actionsRow}>
                                <Link href="/online-orders" className={`btn btn-primary ${styles.primaryBtn}`}>
                                    Back to Online Orders
                                </Link>
                                <a href="tel:8474416328" className={`btn btn-secondary ${styles.secondaryBtn}`}>
                                    Call (847) 441-MEAT
                                </a>
                            </div>
                        </div>
                    </div>
                </div>
                <div className={styles.rightPane}>
                    <div className={styles.imageSticky}>
                        <Image
                            src="/assets/identity/butcher-complete-packaging-suite-10-icons.jpg"
                            alt="Hofherr Meat Co. kraft butcher paper parcel and packaging suite"
                            fill
                            sizes="(max-width: 1000px) 100vw, 48vw"
                            className={styles.heroImg}
                        />
                    </div>
                </div>
            </div>
        );
    }

    const isDepot = orderDetails?.storeId === 'depot';
    const isCancelled = liveOrderStatus === 'cancelled';
    const isProcessing = liveOrderStatus === 'processing';
    const stageIdx = isCancelled ? -1 : mapBackendStatusToStageIdx(liveOrderStatus);
    const currentStage = TRACKER_STAGES[Math.max(0, stageIdx)] ?? TRACKER_STAGES[0];
    const trackerTitle = isCancelled
        ? 'Order Cancelled'
        : isProcessing
          ? 'Butcher Cutting & Trimming'
          : currentStage.title;
    const trackerEtaLabel = isCancelled
        ? 'Order Status'
        : isProcessing
          ? 'Butcher Counter Status'
          : currentStage.etaLabel;
    const trackerEtaValue = isCancelled
        ? 'Cancelled'
        : isProcessing
          ? 'In Progress · On the Block'
          : stageIdx === 0 && orderDetails?.pickupTime
            ? orderDetails.pickupTime
            : currentStage.etaValue;

    return (
        <div className={styles.splitLayout}>
            {/* Ticket Pane (Right Side via row-reverse) */}
            <div className={styles.leftPane}>
                <div className={styles.contentWrapper}>
                    <div className={styles.ticketCard}>
                        <FireBorder active radius={0} />

                        <div className={styles.headlineGroup}>
                            <h1 className={styles.headline}>
                                Order <em>Received!</em>
                            </h1>
                            <p className={styles.sub}>
                                Thank you{orderDetails?.name ? <> <strong>{orderDetails.name}</strong></> : ''} — our butchers have your ticket and will hand-cut and wrap your order in kraft butcher paper for pickup. <strong>Please check your email</strong> for your order confirmation and receipt.
                            </p>
                        </div>

                        {/* ── Scannable Counter Pickup QR Pass ── */}
                        {(orderDetails?.orderNumber || orderNumberParam) && (
                            <OrderPickupQr orderNumber={orderDetails?.orderNumber || orderNumberParam || ''} />
                        )}

                        {/* ── Live Order Progress Tracker (4 Stages) ── */}
                        <div className={styles.liveTrackerBox}>
                            <div className={styles.liveTrackerHeader}>
                                <div>
                                    <span className={styles.liveTrackerKicker}>
                                        {isCancelled
                                            ? 'LIVE ORDER TRACKING · CANCELLED'
                                            : `LIVE ORDER TRACKING PROCESS · STEP ${stageIdx + 1} OF ${TRACKER_STAGES.length}`}
                                    </span>
                                    <div className={styles.liveTrackerTitle}>{trackerTitle}</div>
                                </div>
                                <div className={styles.liveTrackerRight}>
                                    <div className={styles.etaBox}>
                                        <span className={styles.etaLabel}>{trackerEtaLabel}</span>
                                        <div className={styles.etaValue}>{trackerEtaValue}</div>
                                    </div>
                                </div>
                            </div>

                            <ol className={styles.progressBar} aria-label="Order progress stages">
                                {TRACKER_STAGES.map((stage, i) => {
                                    const finished = !isCancelled && stageIdx === TRACKER_STAGES.length - 1;
                                    const isDone = !isCancelled && (i < stageIdx || finished);
                                    const isActive = !isCancelled && i === stageIdx && !finished;
                                    const segState = finished
                                        ? styles.segPickedUp
                                        : isDone
                                          ? styles.segDone
                                          : isActive
                                            ? styles.segActive
                                            : styles.segTodo;
                                    return (
                                        <li key={stage.key} className={styles.progressItem}>
                                            <div
                                                className={`${styles.segBtn} ${segState}`}
                                                aria-current={!isCancelled && i === stageIdx ? 'step' : undefined}
                                            >
                                                <span className={styles.segFill} aria-hidden="true" />
                                                <span className={styles.segNum} aria-hidden="true">
                                                    {isDone ? '✓' : stage.stepNum}
                                                </span>
                                                <span className={styles.segLabel}>{stage.pillLabel}</span>
                                            </div>
                                        </li>
                                    );
                                })}
                            </ol>

                            <div className={styles.processStepsList} role="group" aria-label="3-step order tracking process details">
                                {TRACKER_STAGES.map((stage, i) => {
                                    const isDone = !isCancelled && (i < stageIdx || stageIdx === TRACKER_STAGES.length - 1);
                                    const isActive = !isCancelled && i === stageIdx && stageIdx < TRACKER_STAGES.length - 1;
                                    const stepDetail =
                                        i === 0 && isProcessing
                                            ? 'Butcher is hand-cutting & trimming your cuts right now.'
                                            : stage.stepDetail;
                                    return (
                                        <div
                                            key={`step-card-${stage.key}`}
                                            className={`${styles.processStepCard} ${
                                                isDone
                                                    ? styles.processStepCardDone
                                                    : isActive
                                                      ? styles.processStepCardActive
                                                      : ''
                                            }`}
                                        >
                                            <div className={styles.processStepTop}>
                                                <span className={styles.processStepBadge}>
                                                    Step {stage.stepNum}
                                                </span>
                                                <span className={styles.processStepEta}>
                                                    {isCancelled
                                                        ? 'Cancelled'
                                                        : isDone
                                                          ? '✓ Done'
                                                          : isActive
                                                            ? '● Active'
                                                            : 'Pending'}
                                                </span>
                                            </div>
                                            <div className={styles.processStepName}>{stage.short}</div>
                                            <div className={styles.processStepDesc}>{stepDetail}</div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {items.length > 0 && (
                            <div className={styles.scaleTicket}>
                                <div className={styles.scaleTicketInner}>
                                    <div className={styles.scaleHeader}>
                                        <span className={styles.scaleBrand}>HOFHERR&apos;S MEATS · SCALE TICKET</span>
                                        <span className={styles.scaleDept}>
                                            {isDepot ? 'WINNETKA DEPOT' : 'NORTHFIELD SHOP'}
                                        </span>
                                    </div>

                                    <div className={styles.summaryList}>
                                        {items.map((item) => {
                                            const lastSplit = item.lastIndexOf(' x');
                                            const name = lastSplit !== -1 ? item.slice(0, lastSplit) : item;
                                            const qty = lastSplit !== -1 ? `×${item.slice(lastSplit + 2)}` : '1 pk';
                                            return (
                                                <div key={item} className={styles.summaryItem}>
                                                    <span className={styles.itemName}>{name}</span>
                                                    <span className={styles.itemQty}>{qty}</span>
                                                </div>
                                            );
                                        })}
                                    </div>

                                    {(orderDetails?.taxAmount || orderDetails?.totalAmount) && (
                                        <div className={styles.financials}>
                                            {orderDetails.taxAmount && (
                                                <div className={styles.taxRow}>
                                                    <span>Estimated Sales Tax</span>
                                                    <span>${orderDetails.taxAmount}</span>
                                                </div>
                                            )}
                                            {orderDetails.totalAmount && (
                                                <div className={styles.totalRow}>
                                                    <span>Estimated Total</span>
                                                    <span>${orderDetails.totalAmount}</span>
                                                </div>
                                            )}
                                            {orderDetails.totalAmount && (() => {
                                                const actualDeposit = typeof orderDetails.depositAmount === 'number' ? orderDetails.depositAmount : 0;
                                                if (actualDeposit > 0) {
                                                    return (
                                                        <div className={styles.creditBanner}>
                                                            <div className={styles.creditBannerTop}>
                                                                <span>Butcher Counter Credit Loaded</span>
                                                                <span>${actualDeposit.toFixed(2)}</span>
                                                            </div>
                                                            <p className={styles.creditBannerNote}>
                                                                Already applied to your ticket — grab extra rubs, sausages,
                                                                or sides from the case at pickup and we&apos;ll add them
                                                                right to your tab.
                                                            </p>
                                                        </div>
                                                    );
                                                }
                                                if (orderDetails.paymentFlow === 'manual_capture_hold') {
                                                    return (
                                                        <div className={styles.creditBanner}>
                                                            <div className={styles.creditBannerTop}>
                                                                <span>Card Hold Only · $0.00 Charged Today</span>
                                                                <span>$0.00</span>
                                                            </div>
                                                            <p className={styles.creditBannerNote}>
                                                                Your card has a temporary hold only — we will charge only the
                                                                exact scale-weighed total at pickup and release any unused hold.
                                                            </p>
                                                        </div>
                                                    );
                                                }
                                                return null;
                                            })()}
                                        </div>
                                    )}

                                    <div className={styles.scaleFooter}>
                                        <span>PACKED IN UNBLEACHED KRAFT · TWINE TIED</span>
                                        <span>USDA PRIME &amp; HERITAGE FARMS</span>
                                    </div>
                                </div>
                            </div>
                        )}

                        <div className={styles.infoBox}>
                            <div className={styles.infoCard}>
                                <div className={styles.infoHeader}>
                                    <svg className={styles.infoIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                                        <path d="M12 21s-7-6.5-7-12a7 7 0 1 1 14 0c0 5.5-7 12-7 12z" />
                                        <circle cx="12" cy="9" r="2.5" />
                                    </svg>
                                    <span className={styles.infoLabel}>Pickup Location</span>
                                </div>
                                {isDepot ? (
                                    <a
                                        href="https://maps.google.com/?q=754+Elm+St,+Winnetka,+IL+60093"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className={styles.infoValue}
                                    >
                                        The Depot · Winnetka<br />754 Elm St, Winnetka, IL
                                    </a>
                                ) : (
                                    <a
                                        href="https://maps.google.com/?q=300+Happ+Rd,+Northfield,+IL+60093"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className={styles.infoValue}
                                    >
                                        Hofherr Meat Co. · Butcher Shop<br />300 Happ Rd, Northfield, IL
                                    </a>
                                )}
                            </div>

                            <div className={`${styles.infoCard} ${styles.infoCardPickupGlow}`}>
                                <div className={styles.infoHeader}>
                                    <svg className={styles.infoIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                                        <circle cx="12" cy="12" r="9" />
                                        <path d="M12 7v5l3 2" />
                                    </svg>
                                    <span className={styles.infoLabel}>Pickup Window</span>
                                </div>
                                <span className={`${styles.infoValue} ${styles.pickupWindowValue}`}>
                                    {orderDetails?.pickupTime || 'Ready during shop hours'}
                                </span>
                            </div>

                            <div className={styles.infoCard}>
                                <div className={styles.infoHeader}>
                                    <svg className={styles.infoIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                                        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
                                    </svg>
                                    <span className={styles.infoLabel}>Butcher Counter</span>
                                </div>
                                <a href="tel:8474416328" className={styles.infoValue}>
                                    (847) 441-MEAT · (847) 441-6328
                                </a>
                            </div>

                            <div className={`${styles.infoCard} ${styles.infoCardHighlight}`}>
                                <div className={styles.infoHeader}>
                                    <svg className={styles.infoIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                                        <rect x="3" y="5" width="18" height="14" rx="2" />
                                        <path d="m3 7 9 6 9-6" />
                                    </svg>
                                    <span className={styles.infoLabel}>Check Your Email</span>
                                </div>
                                <span className={styles.infoValue}>
                                    Check your email inbox for your order confirmation &amp; butcher counter receipt.
                                </span>
                            </div>
                        </div>

                        <p className={styles.note}>
                            Per-pound cuts are weighed on our certified butcher scale at pickup for exact final pricing.
                        </p>

                        <div className={styles.actionsRow}>
                            <Link href="/online-orders" className={`btn btn-primary ${styles.primaryBtn}`}>
                                Continue Shopping
                            </Link>
                            <Link href="/dashboard" className={`btn btn-secondary ${styles.secondaryBtn}`}>
                                My Account · Orders
                            </Link>
                        </div>
                    </div>
                </div>
            </div>

            {/* Visual Pane (Left Side via row-reverse): Hofherr Butcher Packaging Suite */}
            <div className={styles.rightPane}>
                <div className={styles.imageSticky}>
                    <Image
                        src="/assets/identity/butcher-complete-packaging-suite-10-icons.jpg"
                        alt="Hofherr Meat Co. kraft butcher paper parcel, twine wrap, and stamped carry-out bag"
                        fill
                        priority
                        sizes="(max-width: 1000px) 100vw, 48vw"
                        className={styles.heroImg}
                    />
                    <div className={styles.overlayText}>
                        <h2>
                            Hand-cut.<br />
                            Wrapped in kraft.
                            {currentStage.key === 'ready' && (
                                <>
                                    <br />
                                    <span className={styles.readyPickupLine}>Ready for pickup.</span>
                                </>
                            )}
                        </h2>
                        <p>300 Happ Rd · Northfield &amp; 754 Elm St · Winnetka Depot</p>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function OrderSuccessPage() {
    return (
        <main className={styles.page}>
            <Suspense
                fallback={
                    <div className={styles.loadingState}>
                        <div className={styles.spinner} />
                    </div>
                }
            >
                <SuccessContent />
            </Suspense>
        </main>
    );
}

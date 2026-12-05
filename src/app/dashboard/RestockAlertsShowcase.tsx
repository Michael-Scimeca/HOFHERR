'use client';

import React from 'react';
import styles from './RestockAlertsShowcase.module.css';

export interface RestockItem {
    _id: string;
    item: string;
    qty?: number;
    store?: string;
    status?: string;
    price?: string | number;
}

interface Props {
    items: RestockItem[];
    email: string;
    noticeBanner?: string | null;
    onAddToOrder: (item: RestockItem) => void;
    onDismiss: (item: RestockItem) => void;
}

function getStoreShort(store?: string) {
    return store === 'depot' ? 'The Depot (Winnetka)' : 'The Butcher Shop (Northfield)';
}

export default function RestockAlertsShowcase({
    items,
    email,
    noticeBanner,
    onAddToOrder,
    onDismiss,
}: Props) {
    if (items.length === 0) return null;

    const filledCount = items.filter(r => r.status === 'notified').length;
    const waitingCount = items.length - filledCount;

    return (
        <section className={styles.shell} aria-labelledby="restock-notifications-heading">
            {noticeBanner && (
                <div className={styles.toastBanner} role="status">
                    {noticeBanner}
                </div>
            )}

            <div className={styles.header}>
                <h2 id="restock-notifications-heading" className={styles.title}>
                    Restock Alerts &amp; Requested Cuts
                </h2>
                <span className={styles.count}>
                    {filledCount} filled · {waitingCount} waiting · {email}
                </span>
            </div>

            <div className={styles.track}>
                {items.map(reqItem => {
                    const isFilled = reqItem.status === 'notified';
                    return (
                        <div key={`${reqItem._id}-${reqItem.item}`} className={styles.item}>
                            <span
                                className={`${styles.node} ${isFilled ? styles.nodeReady : ''}`}
                                aria-hidden="true"
                            />
                            <div className={styles.itemContent}>
                                <div className={styles.itemTop}>
                                    <h3 className={styles.itemCut}>
                                        {reqItem.qty ?? 1}× {reqItem.item}
                                    </h3>
                                    <span
                                        className={
                                            isFilled ? styles.itemStateReady : styles.itemStateWait
                                        }
                                    >
                                        {isFilled ? 'Ready to Order' : 'Waiting on Butcher'}
                                    </span>
                                </div>
                                <p className={styles.itemMeta}>
                                    {getStoreShort(reqItem.store)}
                                    {isFilled
                                        ? ` · Alert emailed to ${email}`
                                        : ' · We will notify you once restocked'}
                                </p>
                            </div>
                            <div className={styles.actions}>
                                {isFilled ? (
                                    <>
                                        <button
                                            type="button"
                                            onClick={() => onAddToOrder(reqItem)}
                                            className={styles.btnPrimary}
                                        >
                                            Add to Order
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => onDismiss(reqItem)}
                                            className={styles.btnLink}
                                        >
                                            Dismiss
                                        </button>
                                    </>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => onDismiss(reqItem)}
                                        className={styles.btnGhost}
                                    >
                                        Cancel Request
                                    </button>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
        </section>
    );
}

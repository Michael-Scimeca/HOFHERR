'use client';

import { useCallback, useEffect, useState } from 'react';
import styles from './OrderSegmentsCard.module.css';

interface CustomerSegment {
    id: string;
    label: string;
    desc: string;
    emails: string[];
    count: number;
}

interface OrderSegmentsCardProps {
    activeSegmentId: string | null;
    onSelectSegment: (segment: { id: string; label: string; emails: string[] } | null) => void;
}

const GBP_LINKS = [
    {
        id: 'butcher',
        label: 'Northfield Butcher Shop (GBP Order Online URL)',
        url: 'https://hofherrmeatco.com/online-orders?store=butcher&utm_source=google&utm_medium=gbp&utm_campaign=order_online',
    },
    {
        id: 'depot',
        label: 'Winnetka Depot (GBP Order Online URL)',
        url: 'https://hofherrmeatco.com/online-orders?store=depot&utm_source=google&utm_medium=gbp&utm_campaign=order_online',
    },
] as const;

export default function OrderSegmentsCard({ activeSegmentId, onSelectSegment }: OrderSegmentsCardProps) {
    const [segments, setSegments] = useState<CustomerSegment[]>([]);
    const [itemFilter, setItemFilter] = useState('');
    const [copiedKey, setCopiedKey] = useState<string | null>(null);

    const loadSegments = useCallback(async (keyword: string) => {
        try {
            const qs = keyword.trim() ? `?item=${encodeURIComponent(keyword.trim())}` : '';
            const res = await fetch(`/api/admin/newsletter/segments${qs}`);
            if (!res.ok) return;
            const data = (await res.json()) as { segments?: CustomerSegment[] };
            if (Array.isArray(data.segments)) {
                setSegments(data.segments);
            }
        } catch {
            // ignore
        }
    }, []);

    useEffect(() => {
        const timer = window.setTimeout(() => {
            void loadSegments(itemFilter);
        }, 250);
        return () => window.clearTimeout(timer);
    }, [itemFilter, loadSegments]);

    const handleCopy = async (key: string, url: string) => {
        try {
            await navigator.clipboard.writeText(url);
            setCopiedKey(key);
            window.setTimeout(() => setCopiedKey(null), 2000);
        } catch {
            // ignore
        }
    };

    return (
        <div className={styles.wrap}>
            <div className={styles.topRow}>
                <div>
                    <h4 className={styles.title}>🎯 Order-History Audience Segments</h4>
                    <p className={styles.sub}>
                        Target campaigns by what customers actually bought (e.g., brisket, Depot, VIPs) — unsubscribes
                        auto-excluded.
                    </p>
                </div>
                <div className={styles.searchRow}>
                    <input
                        type="search"
                        aria-label="Filter buyers by past purchased item"
                        className={styles.searchInput}
                        placeholder='Filter by cut (e.g. "brisket", "ribeye")…'
                        value={itemFilter}
                        onChange={e => setItemFilter(e.target.value)}
                    />
                </div>
            </div>

            <div className={styles.chipGrid} role="group" aria-label="Order history segments">
                <button
                    type="button"
                    className={`${styles.segChip} ${activeSegmentId === null ? styles.segChipActive : ''}`}
                    onClick={() => onSelectSegment(null)}
                >
                    <span>All Newsletter Subscribers</span>
                </button>
                {segments.map(seg => (
                    <button
                        key={seg.id}
                        type="button"
                        title={seg.desc}
                        className={`${styles.segChip} ${activeSegmentId === seg.id ? styles.segChipActive : ''}`}
                        onClick={() => onSelectSegment({ id: seg.id, label: seg.label, emails: seg.emails })}
                    >
                        <span>{seg.label}</span>
                        <span className={styles.segCount}>{seg.count}</span>
                    </button>
                ))}
            </div>

            <div className={styles.gbpBox}>
                <div>
                    <h4 className={styles.title}>📍 Google Business Profile “Order Online” Links</h4>
                    <p className={styles.sub}>
                        Paste into each store&apos;s Google Business Profile → Ordering link (LocalBusiness OrderAction
                        JSON-LD is already live on both locations).
                    </p>
                </div>
                {GBP_LINKS.map(link => (
                    <div key={link.id} className={styles.gbpRow}>
                        <div>
                            <div className={styles.sub}>{link.label}</div>
                            <div className={styles.gbpUrl}>{link.url}</div>
                        </div>
                        <button
                            type="button"
                            className={styles.copyBtn}
                            onClick={() => handleCopy(link.id, link.url)}
                        >
                            {copiedKey === link.id ? 'Copied ✓' : 'Copy Link'}
                        </button>
                    </div>
                ))}
            </div>
        </div>
    );
}


'use client';

import { useEffect, useState } from 'react';
import styles from './SystemHealthBadge.module.css';

interface HealthState {
    status: 'checking' | 'ok' | 'degraded';
    downServices: string[];
    checkedAt: string;
}

export default function SystemHealthBadge() {
    const [health, setHealth] = useState<HealthState>({
        status: 'checking',
        downServices: [],
        checkedAt: '',
    });

    useEffect(() => {
        let cancelled = false;
        const poll = async () => {
            try {
                const res = await fetch('/api/health', { cache: 'no-store' });
                if (!res.ok) {
                    const errData = await res.json().catch(() => null);
                    if (cancelled) return;
                    const bad = errData?.checks
                        ? Object.entries(errData.checks)
                              .filter(([, v]) => v === 'down')
                              .map(([k]) => k.charAt(0).toUpperCase() + k.slice(1))
                        : ['Server'];
                    setHealth({
                        status: 'degraded',
                        downServices: bad.length ? bad : ['Server'],
                        checkedAt: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
                    });
                    return;
                }
                const data = await res.json().catch(() => null);
                if (cancelled) return;
                const bad = data?.checks
                    ? Object.entries(data.checks)
                          .filter(([, v]) => v === 'down')
                          .map(([k]) => k.charAt(0).toUpperCase() + k.slice(1))
                    : [];
                setHealth({
                    status: bad.length === 0 ? 'ok' : 'degraded',
                    downServices: bad,
                    checkedAt: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
                });
            } catch {
                if (cancelled) return;
                setHealth({
                    status: 'degraded',
                    downServices: ['Internet'],
                    checkedAt: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
                });
            }
        };
        void poll();
        const timer = setInterval(poll, 60000);
        return () => {
            cancelled = true;
            clearInterval(timer);
        };
    }, []);

    if (health.status === 'checking') {
        return (
            <span className={styles.pill} title="Checking Sanity and Stripe connectivity">
                <span className={styles.dotIdle} aria-hidden="true" />
                Checking systems…
            </span>
        );
    }

    if (health.status === 'degraded') {
        return (
            <span
                className={`${styles.pill} ${styles.pillDown}`}
                role="alert"
                title={`Last checked ${health.checkedAt}. Switch to Paper Mode until connectivity returns.`}
            >
                <span className={styles.dotDown} aria-hidden="true" />
                {health.downServices.join(' &amp; ')} Down — Use Paper Mode
            </span>
        );
    }

    return (
        <span
            className={`${styles.pill} ${styles.pillOk}`}
            title={`Sanity & Stripe responding normally (checked ${health.checkedAt})`}
        >
            <span className={styles.dotOk} aria-hidden="true" />
            Sanity &amp; Stripe OK
        </span>
    );
}

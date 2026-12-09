'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import styles from './CheckoutDetailsNav.module.css';

export interface NavSectionItem {
    id: string;
    shortLabel: string;
    label: string;
    icon: string;
}

const SECTIONS: NavSectionItem[] = [
    { id: 'walkthrough', shortLabel: 'Video Tour', label: '01 · Watch the ordering flow', icon: '🎬' },
    { id: 'deposit', shortLabel: 'Deposits', label: '02 · How payment & deposits work', icon: '💳' },
    { id: 'tax', shortLabel: 'Sales Tax', label: '03 · Illinois sales tax', icon: '🧾' },
    { id: 'prices', shortLabel: 'Price Lock', label: '04 · Server-side price protection', icon: '🔒' },
    { id: 'psychology', shortLabel: 'Why It Works', label: '05 · Checkout design rationale', icon: '🧠' },
    { id: 'walk-in', shortLabel: 'Walk-In POS', label: '06 · In-store Walk-In counter', icon: '🏪' },
    { id: 'recovery', shortLabel: 'Backups & Ops', label: '07 · Backups, recovery & security', icon: '🛡️' },
    { id: 'small-stuff', shortLabel: 'Small Trips', label: '08 · Small-stuff counter trips', icon: '🛒' },
    { id: 'email', shortLabel: 'Email Setup', label: '09 · Shop email setup', icon: '✉️' },
    { id: 'depot-social-video', shortLabel: 'Promo Videos', label: '10 · Social media & QR videos', icon: '📱' },
    { id: 'confirm', shortLabel: 'Pre-Launch', label: '11 · To confirm before launch', icon: '✅' },
    { id: 'from-sean', shortLabel: 'From Sean', label: '11b · What I need from Sean', icon: '🤝' },
    { id: 'go-live', shortLabel: 'Go Live', label: '11c · What to figure out to go live', icon: '🚀' },
    { id: 'sean-form', shortLabel: 'Sean’s Form', label: '11d · Form for Sean to fill out', icon: '📝' },
    { id: 'what-if', shortLabel: 'What If Table', label: '12 · "What if" recovery table', icon: '❓' },
    { id: 'risks-ranked', shortLabel: '14 Risks', label: '13 · What could go wrong, ranked', icon: '🚨' },
    { id: 'legal', shortLabel: 'Consent', label: '14 · What the customer agrees to', icon: '⚖️' },
];

export default function CheckoutDetailsNav() {
    const [activeId, setActiveId] = useState<string>(SECTIONS[0].id);
    const [progress, setProgress] = useState<number>(0);
    const [showTop, setShowTop] = useState<boolean>(false);
    const railRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const els = SECTIONS.map(s => document.getElementById(s.id)).filter(
            (el): el is HTMLElement => el !== null
        );
        if (els.length === 0) return;

        const observer = new IntersectionObserver(
            entries => {
                const visible = entries
                    .filter(e => e.isIntersecting)
                    .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
                if (visible.length > 0) {
                    setActiveId(visible[0].target.id);
                }
            },
            {
                rootMargin: '-140px 0px -60% 0px',
                threshold: [0, 0.15, 0.5],
            }
        );

        for (const el of els) observer.observe(el);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        const onScroll = () => {
            const doc = document.documentElement;
            const max = Math.max(1, doc.scrollHeight - window.innerHeight);
            const pct = Math.min(100, Math.max(0, (window.scrollY / max) * 100));
            setProgress(pct);
            setShowTop(window.scrollY > 420);
        };
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    // Keep the active pill smoothly centered in the horizontal rail
    useEffect(() => {
        const rail = railRef.current;
        if (!rail) return;
        const activeBtn = rail.querySelector<HTMLElement>(`[data-sec-id="${activeId}"]`);
        if (!activeBtn) return;
        const left = activeBtn.offsetLeft - rail.clientWidth / 2 + activeBtn.clientWidth / 2;
        rail.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
    }, [activeId]);

    const jumpTo = (id: string) => {
        const el = document.getElementById(id);
        if (!el) return;
        setActiveId(id);
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    const activeIdx = Math.max(0, SECTIONS.findIndex(s => s.id === activeId));
    const prevSec = activeIdx > 0 ? SECTIONS[activeIdx - 1] : null;
    const nextSec = activeIdx < SECTIONS.length - 1 ? SECTIONS[activeIdx + 1] : null;

    const progressStyle = { '--read-progress': `${progress.toFixed(1)}%` } as CSSProperties;

    return (
        <>
            <nav className={styles.stickyBar} aria-label="Checkout details sections">
                <div className={`container ${styles.inner}`}>
                    <div className={styles.controlsLeft}>
                        <label htmlFor="checkout-details-jump" className={styles.srOnly}>
                            Jump to section
                        </label>
                        <select
                            id="checkout-details-jump"
                            className={styles.jumpSelect}
                            value={activeId}
                            onChange={e => jumpTo(e.target.value)}
                            aria-label="Jump to section"
                        >
                            {SECTIONS.map(sec => (
                                <option key={sec.id} value={sec.id}>
                                    {sec.icon} {sec.label}
                                </option>
                            ))}
                        </select>
                        <div className={styles.stepBtns}>
                            <button
                                type="button"
                                className={styles.stepBtn}
                                disabled={!prevSec}
                                onClick={() => prevSec && jumpTo(prevSec.id)}
                                aria-label={prevSec ? `Previous section: ${prevSec.shortLabel}` : 'No previous section'}
                                title={prevSec ? `Previous: ${prevSec.shortLabel}` : 'At first section'}
                            >
                                ↑
                            </button>
                            <button
                                type="button"
                                className={styles.stepBtn}
                                disabled={!nextSec}
                                onClick={() => nextSec && jumpTo(nextSec.id)}
                                aria-label={nextSec ? `Next section: ${nextSec.shortLabel}` : 'No next section'}
                                title={nextSec ? `Next: ${nextSec.shortLabel}` : 'At last section'}
                            >
                                ↓
                            </button>
                        </div>
                    </div>

                    <div ref={railRef} className={styles.pillRail} data-lenis-prevent>
                        {SECTIONS.map(sec => {
                            const isActive = sec.id === activeId;
                            return (
                                <a
                                    key={sec.id}
                                    href={`#${sec.id}`}
                                    data-sec-id={sec.id}
                                    aria-current={isActive ? 'location' : undefined}
                                    className={`${styles.pill} ${isActive ? styles.pillActive : ''}`}
                                    onClick={() => setActiveId(sec.id)}
                                >
                                    <span aria-hidden="true">{sec.icon}</span>
                                    <span>{sec.shortLabel}</span>
                                </a>
                            );
                        })}
                    </div>

                    <Link href="/admin?tab=safety" className={styles.adminQuickBtn}>
                        🛡️ Admin Safety
                    </Link>
                </div>
                <div className={styles.progressTrack} aria-hidden="true">
                    <div className={styles.progressFill} style={progressStyle} />
                </div>
            </nav>

            {showTop && (
                <button
                    type="button"
                    className={styles.backToTop}
                    onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                    aria-label="Back to top"
                >
                    ↑ Top
                </button>
            )}
        </>
    );
}

'use client';

import type { CSSProperties } from 'react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { AnimationItem } from 'lottie-web';
import styles from './FavoriteFlameLottie.module.css';

type FavoriteFlameLottieProps = {
    active: boolean;
    size?: number;
};

const LOTTIE_JSON_URL = '/assets/icons/favorite-flame-lottie.json';

let cachedAnimationData: Record<string, unknown> | null = null;
let pendingFetch: Promise<Record<string, unknown> | null> | null = null;

function loadFlameJson(): Promise<Record<string, unknown> | null> {
    if (cachedAnimationData) return Promise.resolve(cachedAnimationData);
    if (!pendingFetch) {
        pendingFetch = fetch(LOTTIE_JSON_URL)
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
                if (data && typeof data === 'object') {
                    cachedAnimationData = data as Record<string, unknown>;
                }
                return cachedAnimationData;
            })
            .catch(() => null);
    }
    return pendingFetch;
}

function ActiveFlamePlayer({ onReady }: { onReady: () => void }) {
    const stageRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const container = stageRef.current;
        if (!container) return;

        const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        if (mediaQuery.matches) return;

        let cancelled = false;
        let anim: AnimationItem | null = null;

        const handleMotionChange = (event: MediaQueryListEvent) => {
            if (!anim) return;
            if (event.matches) {
                anim.pause();
            } else {
                anim.play();
            }
        };

        mediaQuery.addEventListener('change', handleMotionChange);

        Promise.all([
            import('lottie-web/build/player/lottie_light'),
            loadFlameJson(),
        ])
            .then(([mod, jsonData]) => {
                if (cancelled || !stageRef.current || !jsonData) return;

                const clonedData = structuredClone(jsonData);
                const lottie = mod.default;
                anim = lottie.loadAnimation({
                    container: stageRef.current,
                    renderer: 'svg',
                    loop: true,
                    autoplay: true,
                    animationData: clonedData,
                    rendererSettings: {
                        preserveAspectRatio: 'xMidYMid meet',
                        progressiveLoad: false,
                    },
                });

                onReady();
            })
            .catch(() => {
                // Static SVG fallback stays visible
            });

        return () => {
            cancelled = true;
            mediaQuery.removeEventListener('change', handleMotionChange);
            if (anim) {
                anim.destroy();
                anim = null;
            }
        };
    }, [onReady]);

    return <div ref={stageRef} className={styles.flameStage} />;
}

export default function FavoriteFlameLottie({
    active,
    size = 22,
}: FavoriteFlameLottieProps) {
    const uid = useId();
    const [lottieReady, setLottieReady] = useState(false);
    const handleReady = useCallback(() => setLottieReady(true), []);

    const outerId = `${uid}-outer`;
    const midId = `${uid}-mid`;
    const coreId = `${uid}-core`;
    const wrapStyle = { '--flame-size': `${size}px` } as CSSProperties;
    const hideStatic = active && lottieReady;

    return (
        <span className={styles.flameWrap} style={wrapStyle} aria-hidden="true">
            <svg
                className={`${styles.flameStatic} ${hideStatic ? styles.flameHidden : ''}`}
                viewBox="0 0 100 100"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
            >
                <defs>
                    <linearGradient id={outerId} x1="50" y1="92" x2="50" y2="12" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stopColor="#ff9900" />
                        <stop offset="40%" stopColor="#ff4800" />
                        <stop offset="80%" stopColor="#e62208" />
                        <stop offset="100%" stopColor="#b81408" />
                    </linearGradient>
                    <linearGradient id={midId} x1="50" y1="90" x2="50" y2="28" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stopColor="#fff29c" />
                        <stop offset="45%" stopColor="#ffb800" />
                        <stop offset="100%" stopColor="#ff5500" />
                    </linearGradient>
                    <radialGradient id={coreId} cx="50%" cy="80%" r="42%">
                        <stop offset="0%" stopColor="#ffffff" />
                        <stop offset="50%" stopColor="#fff5b8" />
                        <stop offset="100%" stopColor="#ffcf33" />
                    </radialGradient>
                </defs>
                <path
                    d="M27 39C25.2 39 23.8 36.8 24.3 34.4C24.9 31.8 27.6 30.2 28.4 28.5C29.4 31.2 30.4 33.4 29.8 36C29.4 37.8 28.3 39 27 39Z"
                    fill="#ff4b12"
                />
                <path
                    d="M50 91C36 91 26.5 82 24 72C21.5 62 20 55 21.5 49C23.5 52.5 28.5 55.5 33.5 53C36 44 41.5 24 46.5 12C56 24.5 62 39 64.5 49.5C68 51.5 72.5 50 76.5 48C79.5 57 78 65.5 75.5 73C72.5 83 64 91 50 91Z"
                    fill={`url(#${outerId})`}
                />
                <path
                    d="M50 90C38.5 90 32.5 82.5 30.5 74C29 67.5 30 61 31.5 56.5C34 59 37 60.5 40 59C42 51.5 46.5 38 51 29C57.5 39 60 50 61.5 57.5C64 59 66.5 59.5 68.5 58.5C70.5 64 70.5 69.5 69 74.5C66.5 83 61.5 90 50 90Z"
                    fill={`url(#${midId})`}
                />
                <path
                    d="M50 89C41.5 89 37.5 83.5 37.5 77.5C37.5 70.5 44.5 62 50 55.5C55.5 62 62.5 70.5 62.5 77.5C62.5 83.5 58.5 89 50 89Z"
                    fill={`url(#${coreId})`}
                />
            </svg>
            {active && <ActiveFlamePlayer onReady={handleReady} />}
        </span>
    );
}

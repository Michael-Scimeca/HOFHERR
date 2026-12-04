'use client';

import { createContext, useContext, useCallback, useMemo, useRef, useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { waitForPageAssets } from '@/lib/waitForPageAssets';
import { isLowPowerPreloaderSkip, shouldSkipPreloaderOnClient } from '@/lib/preloaderGate';
import {
    PRELOADER_STEPS,
    PRESETS,
    SLIDERS,
    POSITION_SLIDERS,
    FLARE_PRESETS,
    FLARE_SLIDERS,
    FIVE_FLAME_DEFAULTS,
    DEFAULT_FLAME_SETTINGS,
    FLAME_STORAGE_KEY,
    type FlameSettings,
    type FlameSlot,
} from '@/app/fire-test/fireConfig';
import {
    BurnTransitionOverlay,
    DEFAULT_SITE_BURN_ENTER_MS,
    DEFAULT_SITE_BURN_EXIT_MS,
    DEFAULT_SITE_BURN_MODE,
    type BurnOverlayHandle,
} from './BurnTransitionOverlay';
import {
    TRANSFORM_PIVOTS,
    getPageTransitionConfig,
    hydratePageTransitionConfig,
    subscribePageTransitionConfig,
    type PageTransitionRuntimeConfig,
} from '@/lib/pageTransitionConfig';
import styles from './PageTransition.module.css';

/* ─── Context ─── */
interface TransitionContextType {
    navigateTo: (href: string) => void;
    isTransitioning: boolean;
}

const TransitionContext = createContext<TransitionContextType>({
    navigateTo: () => { },
    isTransitioning: false,
});

export const usePageTransition = () => useContext(TransitionContext);

export const MELT_TIMELINE_STEPS = [
    {
        id: 1,
        num: '01',
        label: 'Melt Out (Exit)',
        timing: '0 → 380ms',
        desc: 'Current page & modals blur (0.9rem), spike contrast (12×), scale (1.02), and dissolve to 0%.',
    },
    {
        id: 2,
        num: '02',
        label: 'Asset Decode Gate',
        timing: '380ms',
        desc: 'Scroll resets to 0px, route swaps, and all <img>, CSS backgrounds, fonts & maps GPU-decode before reveal.',
    },
    {
        id: 3,
        num: '03',
        label: 'Melt In (Enter)',
        timing: '380 → 1060ms',
        desc: 'New page, Navbar & any modal melt together from molten blur(0.9rem) contrast(12×) into crisp focus.',
    },
    {
        id: 4,
        num: '04',
        label: 'Crisp & Live',
        timing: '1060ms (100%)',
        desc: 'All filters and transforms clear (blur 0, contrast 1, scale 1); page is 100% crisp and interactive.',
    },
] as const;

const PRELOADER_SKIP_ROUTES = ['/studio', '/admin', '/dashboard', '/fire-test'];
const MELT_STORAGE_KEY = 'hofherr_melt_settings_v2';

interface MeltConfig {
    exitMs: number;
    enterMs: number;
    meltAmount: number; // 0..200 (%)
    meltY: number;      // -80..80 (px)
    meltScale: number;  // 0..10 (%)
    maxBlur: number;    // 0..2.5 (rem)
    maxContrast: number;// 1..24 (×)
}

const DEFAULT_MELT_CONFIG: MeltConfig = {
    exitMs: DEFAULT_SITE_BURN_EXIT_MS,
    enterMs: DEFAULT_SITE_BURN_ENTER_MS,
    meltAmount: 100,
    meltY: 12,
    meltScale: 2,
    maxBlur: 0.9,
    maxContrast: 12,
};

const QUICK_ROUTES = [
    { label: 'Home', href: '/' },
    { label: 'Specials', href: '/specials' },
    { label: 'BBQ & Catering', href: '/catering' },
    { label: 'Visit', href: '/visit' },
    { label: 'Order Online', href: '/online-orders' },
    { label: 'Sign In (?login=true)', href: '/online-orders?login=true' },
] as const;

/* ─── Provider: wraps the entire layout (including Navbar) ─── */
export function TransitionProvider({ children }: { children: React.ReactNode }) {
    const router = useRouter();
    const pathname = usePathname();
    const [isTransitioning, setIsTransitioning] = useState(false);
    const isTransitioningRef = useRef(false);
    const pendingHref = useRef<string | null>(null);
    const prevPathnameRef = useRef<string>(pathname);
    const timeoutRef = useRef<NodeJS.Timeout | null>(null);
    const safetyRef = useRef<NodeJS.Timeout | null>(null);
    const exitDoneHandlerRef = useRef<(() => void) | null>(null);
    const exitMsRef = useRef(DEFAULT_SITE_BURN_EXIT_MS);
    const enterMsRef = useRef(DEFAULT_SITE_BURN_ENTER_MS);

    // Sync custom durations from HUD sliders
    useEffect(() => {
        const onTimingUpdate = (e: Event) => {
            const detail = (e as CustomEvent<{ exitMs?: number; enterMs?: number }>).detail;
            if (typeof detail?.exitMs === 'number') exitMsRef.current = detail.exitMs;
            if (typeof detail?.enterMs === 'number') enterMsRef.current = detail.enterMs;
        };
        window.addEventListener('pt-timing-update', onTimingUpdate);
        return () => window.removeEventListener('pt-timing-update', onTimingUpdate);
    }, []);

    // Aggressively reset scroll — hits Lenis, native, and raw DOM (respecting #hash anchors)
    const forceScrollTop = useCallback(() => {
        const lenis = (window as unknown as { lenis?: { scrollTo?: (y: number, opts: { immediate: boolean; force: boolean }) => void } }).lenis;
        const hash = window.location.hash ? window.location.hash.slice(1) : '';
        let targetY = 0;

        if (hash) {
            const targetEl = document.getElementById(decodeURIComponent(hash));
            if (targetEl) {
                const headerH = document.querySelector('header')?.getBoundingClientRect().height ?? 96;
                targetY = Math.max(0, Math.round(targetEl.getBoundingClientRect().top + window.scrollY - headerH - 16));
            }
        }

        if (lenis?.scrollTo) {
            lenis.scrollTo(targetY, { immediate: true, force: true });
        }
        window.scrollTo({ top: targetY, behavior: 'instant' });
        document.documentElement.scrollTop = targetY;
        document.body.scrollTop = targetY;
    }, []);

    const enterTimersRef = useRef<{
        t1: ReturnType<typeof setTimeout> | null;
        t2: ReturnType<typeof setTimeout> | null;
        tDone: ReturnType<typeof setTimeout> | null;
        rafId1: number | null;
        rafId2: number | null;
    }>({ t1: null, t2: null, tDone: null, rafId1: null, rafId2: null });

    const clearRevealSequence = useCallback(() => {
        const timers = enterTimersRef.current;
        if (timers.rafId1 !== null) cancelAnimationFrame(timers.rafId1);
        if (timers.rafId2 !== null) cancelAnimationFrame(timers.rafId2);
        if (timers.t1) clearTimeout(timers.t1);
        if (timers.t2) clearTimeout(timers.t2);
        if (timers.tDone) clearTimeout(timers.tDone);
    }, []);

    const runRevealSequence = useCallback(() => {
        if (safetyRef.current) {
            clearTimeout(safetyRef.current);
            safetyRef.current = null;
        }
        clearRevealSequence();
        const timers = enterTimersRef.current;
        forceScrollTop();

        // Wait 2 animation frames while held in .pt-waiting (opacity: 0) so the browser
        // finishes laying out and rasterizing the newly mounted route BEFORE frame 1 of Melt In!
        timers.rafId1 = requestAnimationFrame(() => {
            forceScrollTop();
            timers.rafId2 = requestAnimationFrame(() => {
                forceScrollTop();
                window.dispatchEvent(new CustomEvent('page-transition-enter'));
                timers.tDone = setTimeout(() => {
                    isTransitioningRef.current = false;
                    setIsTransitioning(false);
                }, enterMsRef.current + 120);
            });
        });
    }, [forceScrollTop, clearRevealSequence]);

    // Navigate: run frame-clamped exit first, THEN push route
    const navigateTo = useCallback((href: string) => {
        if (typeof window === 'undefined') return;
        if (isTransitioningRef.current) return;

        let targetUrl: URL;
        try {
            targetUrl = new URL(href, window.location.origin);
        } catch {
            return;
        }

        const samePath = targetUrl.pathname === window.location.pathname;
        const sameSearch = targetUrl.search === window.location.search;
        const isAlreadyOnAdminDashboard =
            (targetUrl.pathname === '/admin' || targetUrl.pathname === '/admin-dashboard') &&
            window.location.pathname.startsWith('/admin-dashboard/');

        if ((samePath || isAlreadyOnAdminDashboard) && sameSearch) return;

        isTransitioningRef.current = true;
        setIsTransitioning(true);
        const dest = targetUrl.pathname + targetUrl.search + targetUrl.hash;
        pendingHref.current = dest;

        if (timeoutRef.current) clearTimeout(timeoutRef.current);
        if (exitDoneHandlerRef.current) {
            window.removeEventListener('page-transition-exit-done', exitDoneHandlerRef.current);
            exitDoneHandlerRef.current = null;
        }

        let pushed = false;
        const proceedAfterExit = () => {
            if (pushed) return;
            pushed = true;
            if (timeoutRef.current) {
                clearTimeout(timeoutRef.current);
                timeoutRef.current = null;
            }
            if (exitDoneHandlerRef.current) {
                window.removeEventListener('page-transition-exit-done', exitDoneHandlerRef.current);
                exitDoneHandlerRef.current = null;
            }

            window.dispatchEvent(new CustomEvent('page-transition-waiting'));
            forceScrollTop();
            router.push(dest);

            if (samePath) {
                pendingHref.current = null;
                // Allow searchParams / portaled modal to mount before decoding & revealing
                setTimeout(() => {
                    void waitForPageAssets(600).then(() => {
                        runRevealSequence();
                    });
                }, 40);
            } else {
                if (safetyRef.current) clearTimeout(safetyRef.current);
                // Hard anti-lockup safety: guarantee page always reveals & unlocks even on slow/interrupted iPad navigations
                safetyRef.current = setTimeout(() => {
                    pendingHref.current = null;
                    runRevealSequence();
                }, 2200);
            }
        };

        exitDoneHandlerRef.current = proceedAfterExit;
        window.addEventListener('page-transition-exit-done', proceedAfterExit, { once: true });
        timeoutRef.current = setTimeout(proceedAfterExit, exitMsRef.current + 280);

        window.dispatchEvent(new CustomEvent('page-transition-nav-start', { detail: { dest: targetUrl.pathname } }));
        window.dispatchEvent(new CustomEvent('page-transition-exit'));
    }, [router, forceScrollTop, runRevealSequence]);

    // Unlock transitioning lock immediately when enter finishes, and recover cleanly from Safari BFCache / back-swipe
    useEffect(() => {
        const unlock = () => {
            isTransitioningRef.current = false;
            setIsTransitioning(false);
        };
        const onPageShow = (e: PageTransitionEvent) => {
            if (e.persisted) {
                clearRevealSequence();
                if (timeoutRef.current) clearTimeout(timeoutRef.current);
                if (safetyRef.current) clearTimeout(safetyRef.current);
                pendingHref.current = null;
                unlock();
                window.dispatchEvent(new CustomEvent('page-transition-force-clear'));
            }
        };
        window.addEventListener('page-transition-enter-done', unlock);
        window.addEventListener('pageshow', onPageShow);
        return () => {
            window.removeEventListener('page-transition-enter-done', unlock);
            window.removeEventListener('pageshow', onPageShow);
        };
    }, [clearRevealSequence]);

    // Warm the busiest destination so "Order Online" doesn't wait on the server.
    useEffect(() => {
        const warm = () => router.prefetch('/online-orders');
        const w = window as unknown as {
            requestIdleCallback?: (cb: () => void) => number;
            cancelIdleCallback?: (id: number) => void;
        };
        if (w.requestIdleCallback) {
            const idleId = w.requestIdleCallback(warm);
            return () => w.cancelIdleCallback?.(idleId);
        }
        const timerId = setTimeout(warm, 1500);
        return () => clearTimeout(timerId);
    }, [router]);

    useEffect(() => {
        (window as unknown as { __hofherrNavigate?: (href: string) => void }).__hofherrNavigate = navigateTo;
        return () => {
            delete (window as unknown as { __hofherrNavigate?: (href: string) => void }).__hofherrNavigate;
        };
    }, [navigateTo]);

    // Globally intercept all internal <a> / <Link> clicks so every page link melts out & in
    useEffect(() => {
        const handleDocumentClick = (e: MouseEvent) => {
            if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            const target = e.target as HTMLElement | null;
            const anchor = target?.closest?.('a');
            if (!anchor) return;

            if (anchor.target && anchor.target !== '_self') return;
            if (anchor.hasAttribute('download') || anchor.hasAttribute('data-no-transition')) return;

            const rawHref = anchor.getAttribute('href');
            if (!rawHref) return;
            if (
                rawHref.startsWith('#') ||
                rawHref.startsWith('mailto:') ||
                rawHref.startsWith('tel:') ||
                rawHref.startsWith('sms:') ||
                rawHref.startsWith('javascript:')
            ) {
                return;
            }

            let url: URL;
            try {
                url = new URL(rawHref, window.location.origin);
            } catch {
                return;
            }

            if (url.origin !== window.location.origin) return;

            const isAlreadyOnAdminDashboard =
                (url.pathname === '/admin' || url.pathname === '/admin-dashboard') &&
                window.location.pathname.startsWith('/admin-dashboard/');

            if ((url.pathname === window.location.pathname || isAlreadyOnAdminDashboard) && url.search === window.location.search) {
                return;
            }

            e.preventDefault();
            navigateTo(url.pathname + url.search + url.hash);
        };

        window.addEventListener('click', handleDocumentClick, true);
        return () => window.removeEventListener('click', handleDocumentClick, true);
    }, [navigateTo]);

    // When pathname changes, trigger enter animation once all images, assets, and map are ready
    useEffect(() => {
        if (prevPathnameRef.current === pathname && !pendingHref.current) return;
        prevPathnameRef.current = pathname;

        const targetHref = pendingHref.current ?? pathname;
        pendingHref.current = null;

        let cancelled = false;
        let revealed = false;

        const revealPage = () => {
            if (revealed || cancelled) return;
            revealed = true;
            clearTimeout(tFallback);
            runRevealSequence();
        };

        const mapAlreadyWarm = Boolean((window as unknown as { __hofherrMapReady?: boolean }).__hofherrMapReady);
        const needsMap = targetHref.startsWith('/visit') && !mapAlreadyWarm;

        const mapPromise = needsMap
            ? new Promise<void>(res => {
                window.addEventListener('visit-map-ready', () => res(), { once: true });
            })
            : Promise.resolve();

        // Dynamic routes (e.g. /online-orders fetching Sanity) first render the blank root
        // loading.tsx placeholder. Wait for the real page to replace it, THEN wait for its assets,
        // so the melt-in never starts on an empty shell and content never pops in mid-animation.
        const waitForRouteContent = (maxMs: number) => new Promise<void>(res => {
            const start = performance.now();
            const check = () => {
                if (cancelled) return res();
                if (!document.querySelector('.route-loading') || performance.now() - start > maxMs) return res();
                requestAnimationFrame(check);
            };
            check();
        });

        void waitForRouteContent(4000)
            .then(() => new Promise<void>(r => requestAnimationFrame(() => r())))
            .then(() => Promise.all([waitForPageAssets(1500), mapPromise]))
            .then(() => {
                revealPage();
            });

        const tFallback = setTimeout(revealPage, 5600);

        return () => {
            cancelled = true;
            clearTimeout(tFallback);
            clearRevealSequence();
        };
    }, [pathname, runRevealSequence, clearRevealSequence]);

    useEffect(() => {
        return () => {
            if (timeoutRef.current) clearTimeout(timeoutRef.current);
            if (safetyRef.current) clearTimeout(safetyRef.current);
            if (exitDoneHandlerRef.current) {
                window.removeEventListener('page-transition-exit-done', exitDoneHandlerRef.current);
            }
        };
    }, []);

    const contextValue = useMemo(() => ({ navigateTo, isTransitioning }), [navigateTo, isTransitioning]);

    return (
        <TransitionContext.Provider value={contextValue}>
            {children}
        </TransitionContext.Provider>
    );
}

/* ─── Animation Wrapper + Live Page Melt & Flame Editor HUD ─── */
export default function PageTransition({ children }: { children: React.ReactNode }) {
    const pathname = usePathname();
    const { navigateTo } = usePageTransition();
    const wrapRef = useRef<HTMLDivElement>(null);
    const burnRef = useRef<BurnOverlayHandle | null>(null);
    const burnActiveRef = useRef(false);
    const scrubberInputRef = useRef<HTMLInputElement>(null);
    const timelineReadoutRef = useRef<HTMLSpanElement>(null);

    // Left HUD State (Page Melt & Preloader Timeline)
    const [minimized, setMinimized] = useState(true);
    const [tab, setTab] = useState<'melt' | 'preloader'>('melt');
    const [meltStep, setMeltStep] = useState<number>(4);
    const [phaseLabel, setPhaseLabel] = useState<string>('READY');
    const [scrubPct, setScrubPct] = useState<number>(100);
    const [exitMs, setExitMs] = useState<number>(DEFAULT_MELT_CONFIG.exitMs);
    const [enterMs, setEnterMs] = useState<number>(DEFAULT_MELT_CONFIG.enterMs);
    const [meltAmount, setMeltAmount] = useState<number>(DEFAULT_MELT_CONFIG.meltAmount);
    const [meltY, setMeltY] = useState<number>(DEFAULT_MELT_CONFIG.meltY);
    const [meltScale, setMeltScale] = useState<number>(DEFAULT_MELT_CONFIG.meltScale);
    const [maxBlur, setMaxBlur] = useState<number>(DEFAULT_MELT_CONFIG.maxBlur);
    const [maxContrast, setMaxContrast] = useState<number>(DEFAULT_MELT_CONFIG.maxContrast);

    // Standalone Flame Studio UI State (in its own dedicated right-hand UI)
    const [flameHudMinimized, setFlameHudMinimized] = useState<boolean>(false);
    const [flameSubTab, setFlameSubTab] = useState<'all' | 'burst' | 'shape' | 'pos'>('all');
    const [flameSettings, setFlameSettings] = useState<FlameSettings>(DEFAULT_FLAME_SETTINGS);
    const [flamePreset, setFlamePreset] = useState<string | null>('campfire');
    const [flarePreset, setFlarePreset] = useState<string | null>('custom');
    const [flameVisibleOnPage, setFlameVisibleOnPage] = useState<boolean>(false);
    const [flameDragOnPage, setFlameDragOnPage] = useState<boolean>(false);
    const [flameOrbitMode, setFlameOrbitMode] = useState<boolean>(false);
    const [flameDarkStage, setFlameDarkStage] = useState<boolean>(false);

    // Preloader state mirrored into Tab 2
    const [preloaderStep, setPreloaderStep] = useState<number>(6);
    const [preloaderPct, setPreloaderPct] = useState<number>(100);
    const [preloaderPaused, setPreloaderPaused] = useState<boolean>(false);

    const animRafRef = useRef<number | null>(null);
    const loopWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const paramsRef = useRef<MeltConfig>(DEFAULT_MELT_CONFIG);
    const smokeTurbRef = useRef<SVGFETurbulenceElement | null>(null);
    const smokeOffsetRef = useRef<SVGFEOffsetElement | null>(null);
    const smokeDispRef = useRef<SVGFEDisplacementMapElement | null>(null);
    const smokeErodeRef = useRef<SVGFEFuncAElement | null>(null);

    // Load saved flame & melt settings on mount, and sync canvas drag events
    useEffect(() => {
        try {
            const rawFlame = localStorage.getItem(FLAME_STORAGE_KEY);
            if (rawFlame) {
                const parsed = JSON.parse(rawFlame) as Partial<FlameSettings>;
                const validFlames = Array.isArray(parsed.flames) && parsed.flames.length === 5
                    ? parsed.flames
                    : FIVE_FLAME_DEFAULTS.map(f => ({ ...f }));
                const selIdx = typeof parsed.selectedIndex === 'number' ? parsed.selectedIndex : 0;
                setFlameSettings(prev => ({
                    ...prev,
                    ...parsed,
                    ...(validFlames[selIdx] ?? validFlames[0]),
                    showAll5: false,
                    selectedIndex: selIdx,
                    flames: validFlames,
                }));
            }
            const rawMelt = localStorage.getItem(MELT_STORAGE_KEY);
            if (rawMelt) {
                const parsedMelt = JSON.parse(rawMelt) as Partial<MeltConfig>;
                if (typeof parsedMelt.exitMs === 'number') setExitMs(parsedMelt.exitMs);
                if (typeof parsedMelt.enterMs === 'number') setEnterMs(parsedMelt.enterMs);
                if (typeof parsedMelt.meltAmount === 'number') setMeltAmount(parsedMelt.meltAmount);
                if (typeof parsedMelt.meltY === 'number') setMeltY(parsedMelt.meltY);
                if (typeof parsedMelt.meltScale === 'number') setMeltScale(parsedMelt.meltScale);
                if (typeof parsedMelt.maxBlur === 'number') setMaxBlur(parsedMelt.maxBlur);
                if (typeof parsedMelt.maxContrast === 'number') setMaxContrast(parsedMelt.maxContrast);
            }
        } catch { /* ignore */ }

        const onCanvasDrag = (e: Event) => {
            const detail = (e as CustomEvent<FlameSettings>).detail;
            if (detail) {
                setFlameSettings(detail);
            }
        };
        window.addEventListener('flame-settings-from-canvas', onCanvasDrag);
        return () => window.removeEventListener('flame-settings-from-canvas', onCanvasDrag);
    }, []);

    // Broadcast flame settings whenever adjusted in the standalone Flame Studio UI
    const updateFlame = useCallback((
        patch: Partial<FlameSlot> & Partial<Pick<FlameSettings, 'showAll5' | 'selectedIndex' | 'autoLoopBurst'>>,
        presetId?: string | null,
        triggerFlare = false,
        cancelFlare = false
    ) => {
        const curSlots = flameSettings.flames ?? FIVE_FLAME_DEFAULTS;
        const nextSelIdx = typeof patch.selectedIndex === 'number' ? patch.selectedIndex : (flameSettings.selectedIndex ?? 0);
        const nextAutoLoop = typeof patch.autoLoopBurst === 'boolean' ? patch.autoLoopBurst : Boolean(flameSettings.autoLoopBurst);

        const { showAll5: _s, selectedIndex: _i, autoLoopBurst: _a, ...slotPatch } = patch;
        const hasSlotPatch = Object.keys(slotPatch).length > 0;

        const nextSlots = curSlots.map((slot, idx) =>
            hasSlotPatch && idx === nextSelIdx ? { ...slot, ...slotPatch } : slot
        );

        const activeSlot = nextSlots[nextSelIdx] ?? curSlots[0];
        const next: FlameSettings = {
            ...flameSettings,
            ...activeSlot,
            showAll5: false,
            selectedIndex: nextSelIdx,
            autoLoopBurst: nextAutoLoop,
            flames: nextSlots,
        };
        setFlameSettings(next);
        try {
            localStorage.setItem(FLAME_STORAGE_KEY, JSON.stringify(next));
        } catch { /* ignore */ }
        window.dispatchEvent(new CustomEvent('flame-settings-external', {
            detail: {
                settings: next,
                alwaysShow: true,
                ...(triggerFlare ? { flare: true } : {}),
                ...(cancelFlare ? { cancelFlare: true } : {}),
            },
        }));
        if (presetId !== undefined) setFlamePreset(presetId);
    }, [flameSettings]);

    const showFlameForEditing = useCallback((show: boolean, dark = flameDarkStage) => {
        setFlameVisibleOnPage(show);
        if (show) {
            window.dispatchEvent(new CustomEvent('preloader-hud-command', { detail: { editFlame: true, darkStage: dark } }));
        } else {
            setFlameDragOnPage(false);
            window.dispatchEvent(new CustomEvent('preloader-hud-command', { detail: { hideFlame: true } }));
        }
    }, [flameDarkStage]);

    // Keep CSS custom variables & localStorage synced on documentElement so both .pt-wrap and [data-pt-portal] use them
    useEffect(() => {
        const cfg: MeltConfig = { exitMs, enterMs, meltAmount, meltY, meltScale, maxBlur, maxContrast };
        paramsRef.current = cfg;
        try {
            localStorage.setItem(MELT_STORAGE_KEY, JSON.stringify(cfg));
        } catch { /* ignore */ }
        const amt = meltAmount / 100;
        const effBlur = +(maxBlur * amt).toFixed(3);
        const effContrast = Math.max(1, +(1 + (maxContrast - 1) * amt).toFixed(2));
        const root = document.documentElement;
        root.style.setProperty('--pt-exit-ms', `${exitMs}ms`);
        root.style.setProperty('--pt-enter-ms', `${enterMs}ms`);
        root.style.setProperty('--pt-max-blur', `${effBlur}rem`);
        root.style.setProperty('--pt-mid-blur', `${(effBlur * 0.5).toFixed(2)}rem`);
        root.style.setProperty('--pt-max-contrast', `${effContrast}`);
        root.style.setProperty('--pt-mid-contrast', `${Math.max(1, Math.round(effContrast * 0.6))}`);
        window.dispatchEvent(new CustomEvent('pt-timing-update', { detail: { exitMs, enterMs } }));
    }, [exitMs, enterMs, meltAmount, meltY, meltScale, maxBlur, maxContrast]);

    // Listen to Preloader step reports
    useEffect(() => {
        const onReport = (e: Event) => {
            const detail = (e as CustomEvent<{ step: number; pct: number }>).detail;
            if (detail) {
                setPreloaderStep(detail.step);
                setPreloaderPct(detail.pct);
            }
        };
        window.addEventListener('preloader-step-report', onReport);
        return () => window.removeEventListener('preloader-step-report', onReport);
    }, []);

    // Updates HUD scrubber DOM nodes directly without triggering React re-renders during 60fps animation
    const syncScrubberDom = useCallback((pct: number) => {
        const { exitMs: ex, enterMs: en } = paramsRef.current;
        const tot = ex + en;
        const curMs = Math.round((pct / 100) * tot);
        if (scrubberInputRef.current) {
            scrubberInputRef.current.value = String(pct);
        }
        if (timelineReadoutRef.current) {
            timelineReadoutRef.current.textContent = `${curMs}ms / ${tot}ms (${pct}%)`;
        }
    }, []);

    // Applies exact filter/opacity/transform styles for a given phase and progress (0..1)
    const paintMeltStyle = useCallback((
        phase: 'exit' | 'enter' | 'clear',
        progress01: number,
        includeHeader = false,
        overrideCfg?: Partial<MeltConfig>
    ) => {
        const el = wrapRef.current;
        if (!el) return;
        const cfg = { ...paramsRef.current, ...overrideCfg };
        const amt = cfg.meltAmount / 100;
        const mBlur = cfg.maxBlur * amt;
        const mCon = 1 + (cfg.maxContrast - 1) * amt;
        const yPx = cfg.meltY * amt;
        const scaleDelta = (cfg.meltScale / 100) * amt;

        const portals = document.querySelectorAll<HTMLElement>('[data-pt-portal]');
        const siteHeader = includeHeader ? document.querySelector<HTMLElement>('header') : null;

        if (phase === 'clear') {
            el.style.filter = '';
            el.style.opacity = '';
            el.style.transform = '';
            portals.forEach(p => {
                p.style.filter = '';
                p.style.opacity = '';
                p.style.transform = '';
            });
            if (siteHeader) {
                siteHeader.style.filter = '';
                siteHeader.style.opacity = '1';
                siteHeader.style.transform = '';
                siteHeader.style.animation = '';
            }
            return;
        }

        let blurRem = 0;
        let contrastVal = 1;
        let brightnessVal = 1;
        let opacityVal = 1;
        let scaleVal = 1;
        let translateY = 0;

        if (phase === 'exit') {
            // Melt Out: blur & contrast ramp up quickly while still visible, then dissolve to 0
            const p = Math.min(1, Math.max(0, progress01));
            const blurCurve = Math.pow(p, 0.72);
            const conCurve = Math.pow(p, 0.82);
            blurRem = blurCurve * mBlur;
            contrastVal = 1 + conCurve * (mCon - 1);
            opacityVal = Math.max(0, 1 - Math.pow(p, 1.55));
            scaleVal = 1 + scaleDelta * (p * p);
            translateY = -yPx * (p * p);
        } else {
            // Melt In: synchronized 0..1 with the center logo burn-out so the real page
            // visibly melts in from molten blur to 100% crisp focus at the exact same time the logo burns away
            const p = Math.min(1, Math.max(0, progress01));
            if (includeHeader) {
                const easeOut = 1 - Math.pow(1 - p, 2.2);
                const meltRem = Math.pow(1 - p, 1.8);
                blurRem = meltRem * Math.max(0.45, mBlur * 0.75);
                contrastVal = 1 + meltRem * 0.35;
                brightnessVal = 1 + meltRem * 0.1;
                opacityVal = Math.min(1, Math.pow(p, 0.35));
                scaleVal = (1 - scaleDelta) + scaleDelta * easeOut;
                translateY = (1 - easeOut) * yPx;
            } else {
                const easeOut = 1 - Math.pow(1 - p, 2.6);
                const meltRem = Math.pow(1 - p, 2.2);
                blurRem = meltRem * mBlur;
                contrastVal = 1 + meltRem * Math.min(2.8, (mCon - 1) * 0.28);
                brightnessVal = 0.85 + 0.15 * easeOut;
                opacityVal = Math.min(1, Math.pow(p, 0.35));
                scaleVal = (1 - scaleDelta) + scaleDelta * easeOut;
                translateY = (1 - easeOut) * yPx;
            }
        }

        const filterStr = blurRem <= 0.004 && contrastVal <= 1.02 && Math.abs(brightnessVal - 1) <= 0.015
            ? 'none'
            : `blur(${blurRem.toFixed(3)}rem) contrast(${contrastVal.toFixed(2)}) brightness(${brightnessVal.toFixed(2)})`;
        const opacityStr = opacityVal.toFixed(3);
        const transformStr = Math.abs(scaleVal - 1) <= 0.0005 && Math.abs(translateY) <= 0.05
            ? 'none'
            : `scale(${scaleVal.toFixed(4)}) translateY(${translateY.toFixed(2)}px)`;

        el.style.filter = filterStr;
        el.style.opacity = opacityStr;
        el.style.transform = transformStr;

        portals.forEach(p => {
            p.style.filter = filterStr;
            p.style.opacity = opacityStr;
            p.style.transform = transformStr;
        });

        if (siteHeader) {
            siteHeader.style.filter = '';
            siteHeader.style.opacity = opacityStr;
            siteHeader.style.transform = '';
        }
    }, []);

    // Helper to apply manual scrub state (0..100 across Exit and Enter)
    const applyScrubVisual = useCallback((pct: number, overrideCfg?: Partial<MeltConfig>) => {
        const el = wrapRef.current;
        if (!el) return;
        if (animRafRef.current) {
            cancelAnimationFrame(animRafRef.current);
            animRafRef.current = null;
        }
        el.classList.remove('pt-exit', 'pt-waiting', 'pt-enter');

        const split = (exitMs / (exitMs + enterMs)) * 100;
        if (pct < split) {
            const p = split > 0 ? pct / split : 1;
            setMeltStep(p < 0.9 ? 1 : 2);
            setPhaseLabel('SCRUB EXIT');
            paintMeltStyle('exit', p, false, overrideCfg);
        } else if (pct < 100) {
            const p = (pct - split) / Math.max(1, 100 - split);
            setMeltStep(3);
            setPhaseLabel('SCRUB ENTER');
            paintMeltStyle('enter', p, false, overrideCfg);
        } else {
            setMeltStep(4);
            setPhaseLabel('READY');
            paintMeltStyle('clear', 1, true, overrideCfg);
        }
        syncScrubberDom(pct);
    }, [exitMs, enterMs, paintMeltStyle, syncScrubberDom]);

    // Live preview when dragging a Melt parameter slider so the user sees the change immediately
    const previewMeltAdjustment = useCallback((overrideCfg: Partial<MeltConfig>) => {
        if (scrubPct < 100) {
            applyScrubVisual(scrubPct, overrideCfg);
            return;
        }
        if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
        setPhaseLabel('PREVIEW MELT');
        paintMeltStyle('enter', 0.32, false, overrideCfg);
        previewTimerRef.current = setTimeout(() => {
            paintMeltStyle('clear', 1, false, overrideCfg);
            setPhaseLabel('READY');
        }, 550);
    }, [scrubPct, applyScrubVisual, paintMeltStyle]);

    const clearWatchdog = useCallback(() => {
        if (loopWatchdogRef.current !== null) {
            clearTimeout(loopWatchdogRef.current);
            loopWatchdogRef.current = null;
        }
    }, []);

    const scheduleWatchdog = useCallback((fn: () => void, ms: number) => {
        if (loopWatchdogRef.current !== null) {
            clearTimeout(loopWatchdogRef.current);
        }
        loopWatchdogRef.current = setTimeout(() => {
            loopWatchdogRef.current = null;
            fn();
        }, ms);
    }, []);

    const clearInlineScrub = useCallback(() => {
        paintMeltStyle('clear', 1, true);
    }, [paintMeltStyle]);

    useEffect(() => {
        const el = wrapRef.current;
        if (!el) return;

        const cancelLoop = () => {
            if (animRafRef.current !== null) {
                cancelAnimationFrame(animRafRef.current);
                animRafRef.current = null;
            }
            clearWatchdog();
        };

        const prefersReducedMotion = () =>
            typeof window !== 'undefined' &&
            Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

        // Safari / iOS / iPadOS WebKit freezes or drops to <5fps when animating SVG url(#...) filters
        // on full-page DOM trees. Use pure GPU-composited layers (transform/opacity/mask + WebGL) there.
        const isWebKitOrTouch = () => {
            if (typeof navigator === 'undefined') return false;
            const ua = navigator.userAgent || '';
            return (
                /iPad|iPhone|iPod/i.test(ua) ||
                (navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua)) ||
                /^((?!chrome|android).)*safari/i.test(ua) ||
                Boolean(window.matchMedia?.('(pointer: coarse)').matches)
            );
        };

        let cachedElRect: { left: number; top: number; vw: number; vh: number } | null = null;
        let lastSvgFreqKey = '';
        let lastMaskKey = '';
        const captureElRect = () => {
            const rect = el.getBoundingClientRect();
            cachedElRect = {
                left: rect.left,
                top: rect.top,
                vw: window.innerWidth,
                vh: window.innerHeight,
            };
        };

        const applyPageBurnMask = (burnP: number | null) => {
            const portals = document.querySelectorAll<HTMLElement>('[data-pt-portal]');
            if (burnP === null || burnP <= 0.002) {
                lastMaskKey = '';
                el.style.maskImage = '';
                el.style.webkitMaskImage = '';
                el.style.maskSize = '';
                el.style.webkitMaskSize = '';
                el.style.maskPosition = '';
                el.style.webkitMaskPosition = '';
                el.style.maskRepeat = '';
                el.style.webkitMaskRepeat = '';
                el.style.opacity = '';
                portals.forEach(p => {
                    p.style.maskImage = '';
                    p.style.webkitMaskImage = '';
                    p.style.maskSize = '';
                    p.style.webkitMaskSize = '';
                    p.style.maskPosition = '';
                    p.style.webkitMaskPosition = '';
                    p.style.maskRepeat = '';
                    p.style.webkitMaskRepeat = '';
                    p.style.opacity = '';
                });
                return;
            }
            // Match #24 Smokehouse Draft Swirl's exact shader front: ndist = 1.06 - 1.286 * burnP
            // so 100% of page content is completely consumed before the flame endFade (0.88..1.0).
            const frontNdist = 1.06 - 1.286 * burnP;
            if (frontNdist <= -0.04) {
                el.style.maskImage = '';
                el.style.webkitMaskImage = '';
                el.style.opacity = '0';
                portals.forEach(p => {
                    p.style.maskImage = '';
                    p.style.webkitMaskImage = '';
                    p.style.opacity = '0';
                });
                return;
            }
            const rect = el.getBoundingClientRect();
            const cx = Math.round(window.innerWidth * 0.5 - rect.left);
            const cy = Math.round(window.innerHeight * 0.5 - rect.top);
            const maxR = Math.hypot(window.innerWidth * 0.5, window.innerHeight * 0.5);
            const innerR = Math.max(0, Math.round(maxR * (frontNdist - 0.08)));
            const outerR = Math.max(innerR + 1, Math.round(maxR * (frontNdist + 0.06)));
            const mask = `radial-gradient(circle at ${cx}px ${cy}px, #000 ${innerR}px, transparent ${outerR}px)`;
            el.style.opacity = '1';
            el.style.maskImage = mask;
            el.style.webkitMaskImage = mask;

            const portalMask = `radial-gradient(circle at 50vw 50vh, #000 ${innerR}px, transparent ${outerR}px)`;
            portals.forEach(p => {
                p.style.opacity = '1';
                p.style.maskImage = portalMask;
                p.style.webkitMaskImage = portalMask;
            });
        };

        const applySmokeDissolveStyle = (
            phase: 'exit' | 'enter' | 'clear',
            progress01: number,
            cfg?: PageTransitionRuntimeConfig
        ) => {
            if (phase === 'clear' || !cfg || (!cfg.enableSmokeDissolve && !cfg.enableMelt)) {
                el.style.filter = '';
                if (smokeDispRef.current) smokeDispRef.current.setAttribute('scale', '0');
                if (smokeErodeRef.current) smokeErodeRef.current.setAttribute('intercept', '4');
                return;
            }
            const p = Math.min(1, Math.max(0, progress01));
            // k = 0 (clean content) -> 1 (fully burned up / melted)
            const k = phase === 'exit' ? p : 1 - p;
            if (k <= 0.005) {
                el.style.filter = '';
                if (smokeDispRef.current) smokeDispRef.current.setAttribute('scale', '0');
                if (smokeErodeRef.current) smokeErodeRef.current.setAttribute('intercept', '4');
                return;
            }

            const parts: string[] = [];

            // 1. Content Burn / Up in Smoke filter layer
            // Skip heavy SVG url(#pt-smoke-dissolve) on iOS/iPadOS/Safari WebKit to prevent main-thread lockups
            const allowSvgFilter = !isWebKitOrTouch();
            if (cfg.enableSmokeDissolve && allowSvgFilter) {
                const easeSmoke = Math.pow(k, 1.3);
                const burnStyle = cfg.contentBurnStyle ?? 'ember-smoke';
                const freqMult = Math.max(0.25, (cfg.smokeFreq ?? 3.5) / 3.5);
                const warpPx = cfg.smokeWarp * easeSmoke;
                const erodeStrength = Math.max(0, Math.min(1, (cfg.burnErode ?? 85) / 100));

                if (smokeDispRef.current) {
                    smokeDispRef.current.setAttribute('scale', warpPx.toFixed(1));
                }
                if (smokeErodeRef.current) {
                    if (erodeStrength <= 0.01) {
                        smokeErodeRef.current.setAttribute('intercept', '4');
                    } else {
                        // Sweep intercept from +2.0 (100% solid) -> -12.5 (100% eaten away in jagged burn holes)
                        const erodeK = Math.pow(k, 0.92) * erodeStrength;
                        const intercept = 2.0 - erodeK * 14.5;
                        smokeErodeRef.current.setAttribute('intercept', intercept.toFixed(2));
                    }
                }
                if (smokeTurbRef.current) {
                    // Keep baseFrequency static per style/grain so Chrome caches the Perlin noise texture instead of rebuilding it 60x/sec
                    let baseX = 0.018;
                    let baseY = 0.028;
                    if (burnStyle === 'ash-dissolve') {
                        baseX = 0.062;
                        baseY = 0.062;
                    } else if (burnStyle === 'heat-melt') {
                        baseX = 0.012;
                        baseY = 0.048;
                    } else if (burnStyle === 'smokehouse-veil') {
                        baseX = 0.009;
                        baseY = 0.014;
                    }
                    const fx = Math.min(0.28, baseX * freqMult).toFixed(4);
                    const fy = Math.min(0.28, baseY * freqMult).toFixed(4);
                    const freqKey = `${fx} ${fy}`;
                    if (freqKey !== lastSvgFreqKey) {
                        lastSvgFreqKey = freqKey;
                        smokeTurbRef.current.setAttribute('baseFrequency', freqKey);
                    }
                }
                if (smokeOffsetRef.current) {
                    const driftSign = cfg.exitSlideY > 0 ? 1 : -1;
                    const driftY = driftSign * easeSmoke * 48;
                    smokeOffsetRef.current.setAttribute('dy', driftY.toFixed(1));
                }

                const scorch = Math.max(0, Math.min(1, cfg.scorchAmount / 100));
                const flashAmt = Math.max(0, Math.min(1, (cfg.emberFlash ?? 60) / 100));
                if (warpPx > 0.4 || erodeStrength > 0.01) {
                    parts.push('url(#pt-smoke-dissolve)');
                }
                if (cfg.smokeBlurPx > 0) {
                    parts.push(`blur(${(cfg.smokeBlurPx * easeSmoke).toFixed(2)}px)`);
                }
                if (scorch > 0.01 || flashAmt > 0.01) {
                    const midFlash = Math.sin(k * Math.PI);
                    if (burnStyle === 'ash-dissolve') {
                        const gray = (easeSmoke * 0.92 * scorch).toFixed(2);
                        const contrast = (1 + easeSmoke * 1.15 * scorch).toFixed(2);
                        const bright = Math.max(
                            0.14,
                            1 + midFlash * 0.35 * flashAmt - Math.pow(k, 1.75) * 0.78 * scorch
                        ).toFixed(2);
                        parts.push(`grayscale(${gray})`, `contrast(${contrast})`, `brightness(${bright})`);
                    } else if (burnStyle === 'white-hot-flash') {
                        const sepia = (easeSmoke * 0.85 * scorch).toFixed(2);
                        const sat = (1 + easeSmoke * 3.0 * scorch).toFixed(2);
                        const hue = (-12 * easeSmoke * scorch).toFixed(1);
                        const bright = Math.max(
                            0.3,
                            1 + midFlash * 1.45 * flashAmt - Math.pow(k, 2.8) * 0.45 * scorch
                        ).toFixed(2);
                        parts.push(`sepia(${sepia})`, `saturate(${sat})`, `hue-rotate(${hue}deg)`, `brightness(${bright})`);
                    } else if (burnStyle === 'heat-melt') {
                        const sepia = (easeSmoke * 0.9 * scorch).toFixed(2);
                        const sat = (1 + easeSmoke * 2.8 * scorch).toFixed(2);
                        const hue = (-24 * easeSmoke * scorch).toFixed(1);
                        const contrast = (1 + easeSmoke * 0.65 * scorch).toFixed(2);
                        const bright = Math.max(
                            0.22,
                            1 + midFlash * 0.55 * flashAmt - Math.pow(k, 2.2) * 0.55 * scorch
                        ).toFixed(2);
                        parts.push(
                            `sepia(${sepia})`,
                            `saturate(${sat})`,
                            `hue-rotate(${hue}deg)`,
                            `contrast(${contrast})`,
                            `brightness(${bright})`
                        );
                    } else if (burnStyle === 'smokehouse-veil') {
                        const sepia = (easeSmoke * 0.45 * scorch).toFixed(2);
                        const contrast = (1 + easeSmoke * 0.35 * scorch).toFixed(2);
                        const bright = Math.max(
                            0.15,
                            1 + midFlash * 0.15 * flashAmt - Math.pow(k, 1.6) * 0.72 * scorch
                        ).toFixed(2);
                        parts.push(`sepia(${sepia})`, `contrast(${contrast})`, `brightness(${bright})`);
                    } else {
                        const sepia = (easeSmoke * 0.95 * scorch).toFixed(2);
                        const sat = (1 + easeSmoke * 2.6 * scorch).toFixed(2);
                        const hue = (-18 * easeSmoke * scorch).toFixed(1);
                        const contrast = (1 + easeSmoke * 0.55 * scorch).toFixed(2);
                        const bright = Math.max(
                            0.18,
                            1 + midFlash * 0.5 * flashAmt - Math.pow(k, 2.1) * 0.68 * scorch
                        ).toFixed(2);
                        parts.push(
                            `sepia(${sepia})`,
                            `saturate(${sat})`,
                            `hue-rotate(${hue}deg)`,
                            `contrast(${contrast})`,
                            `brightness(${bright})`
                        );
                    }
                }
            } else if (smokeDispRef.current) {
                smokeDispRef.current.setAttribute('scale', '0');
            }

            // 2. Stackable Page Melt filter layer (blur + contrast liquefy)
            if (cfg.enableMelt) {
                const amt = (cfg.meltAmount ?? 80) / 100;
                const meltCurve = Math.pow(k, 0.85);
                const blurRem = meltCurve * (cfg.meltBlur ?? 1.2) * amt;
                const conVal = 1 + meltCurve * Math.max(0, (cfg.meltContrast ?? 4.5) - 1) * amt;
                if (blurRem > 0.005) parts.push(`blur(${blurRem.toFixed(3)}rem)`);
                if (conVal > 1.02) parts.push(`contrast(${conVal.toFixed(2)})`);
            }

            el.style.filter = parts.join(' ');
        };

        const applyCardGlideStyle = (
            phase: 'exit' | 'enter' | 'clear',
            progress01: number,
            cfg?: PageTransitionRuntimeConfig
        ) => {
            if (phase === 'clear') {
                el.style.transform = '';
                el.style.opacity = '';
                el.style.transformOrigin = '';
                el.style.willChange = '';
                applySmokeDissolveStyle('clear', 1);
                return;
            }
            const c = cfg ?? getPageTransitionConfig();
            applySmokeDissolveStyle(phase, progress01, c);

            if (!c.enableCardGlide && !c.enableSmokeDissolve && !c.enableMelt) {
                el.style.transform = '';
                el.style.opacity = '';
                el.style.transformOrigin = '';
                el.style.willChange = '';
                return;
            }

            const p = Math.min(1, Math.max(0, progress01));
            // Exit keeps moving continuously all the way through 100% with the fire/smoke (no early brake);
            // Enter glides smoothly into place.
            const k = phase === 'exit' ? Math.pow(p, 1.25) : Math.pow(1 - p, 2.2);
            const kFade = phase === 'exit' ? Math.pow(p, 1.35) : Math.pow(1 - p, 1.35);

            const pivotObj = TRANSFORM_PIVOTS.find((pv) => pv.id === c.transformPivot) ?? TRANSFORM_PIVOTS[0];
            el.style.transformOrigin = pivotObj.origin;
            el.style.willChange = (c.enableSmokeDissolve || c.enableMelt) ? 'transform, opacity, filter' : 'transform, opacity';

            let tx = 0;
            let ty = 0;
            let rot = 0;
            let scaleX = 1;
            let scaleY = 1;
            let fadeMult = 0;

            if (c.enableCardGlide) {
                if (phase === 'exit') {
                    tx = c.exitSlideX * k;
                    ty = c.exitSlideY * k;
                    rot = c.exitTiltDeg * k;
                    const s = 1 + (c.exitScalePct / 100) * k;
                    scaleX *= s;
                    scaleY *= s;
                    fadeMult = c.exitFade / 100;
                } else {
                    const enX = c.mirrorEnter ? -c.exitSlideX : c.enterSlideX;
                    const enY = c.mirrorEnter ? -c.exitSlideY : c.enterSlideY;
                    const enTilt = c.mirrorEnter ? -c.exitTiltDeg : c.enterTiltDeg;
                    const enScale = c.mirrorEnter ? c.exitScalePct : c.enterScalePct;
                    const enFade = c.mirrorEnter ? c.exitFade : c.enterFade;
                    tx = enX * k;
                    ty = enY * k;
                    rot = enTilt * k;
                    const s = 1 + (enScale / 100) * k;
                    scaleX *= s;
                    scaleY *= s;
                    fadeMult = enFade / 100;
                }
            } else if (c.enableSmokeDissolve || c.enableMelt) {
                fadeMult = 0.92;
            }

            // Stack melt vertical stretch + directional melt drift on top
            if (c.enableMelt) {
                const amt = (c.meltAmount ?? 80) / 100;
                const meltK = phase === 'exit' ? p * p : Math.pow(1 - p, 2);
                const dirSign = c.meltDirection === 'up' ? -1 : c.meltDirection === 'down' ? 1 : 0;
                const phaseSign = phase === 'exit' ? 1 : -1;
                ty += dirSign * phaseSign * (c.meltDropPx ?? 28) * amt * meltK;
                scaleY *= 1 + ((c.meltStretchY ?? 8) / 100) * amt * meltK;
            }

            const op = Math.max(0, 1 - kFade * fadeMult);
            el.style.transform = `translate3d(${tx.toFixed(2)}%, ${ty.toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg) scale(${scaleX.toFixed(4)}, ${scaleY.toFixed(4)})`;
            el.style.opacity = op.toFixed(3);
        };

        const applyDiagonalBurnMask = (
            phase: 'exit' | 'enter',
            progress01: number,
            cfg: PageTransitionRuntimeConfig
        ) => {
            const portals = document.querySelectorAll<HTMLElement>('[data-pt-portal]');
            const p = Math.min(1, Math.max(0, progress01));
            // 35deg = bottom-left -> top-right (exact match to smoke-32-chimney-updraft)
            const baseAngle = cfg.maskAngleDeg ?? 35;
            const angle = cfg.sweepReverse ? (baseAngle + 180) % 360 : baseAngle;
            const dir = `${angle}deg`;
            const feather = Math.max(0.02, Math.min(0.25, (cfg.maskFeather ?? 10) / 100));
            const offset = (cfg.maskOffset ?? 0) / 100;

            const r = cachedElRect ?? {
                left: el.getBoundingClientRect().left,
                top: el.getBoundingClientRect().top,
                vw: window.innerWidth,
                vh: window.innerHeight,
            };

            if (phase === 'exit') {
                if (p <= 0.002) {
                    applyPageBurnMask(null);
                    return;
                }
                const front = -0.08 + 1.24 * p - offset;
                if (front >= 1.0 + feather) {
                    applyPageBurnMask(null);
                    el.style.opacity = '0';
                    portals.forEach(pt => {
                        pt.style.opacity = '0';
                    });
                    return;
                }
            } else {
                if (p >= 0.998) {
                    applyPageBurnMask(null);
                    return;
                }
                const front = -0.08 + 1.24 * p + offset;
                if (front >= 1.0 + feather) {
                    applyPageBurnMask(null);
                    return;
                }
            }

            // Build static 3x viewport gradient ONCE per phase/angle/feather, then slide only maskPosition per frame
            const fSpan = (feather * 33.3).toFixed(2);
            const stopA = (50 - Number(fSpan)).toFixed(2);
            const stopB = (50 + Number(fSpan)).toFixed(2);
            const maskKey = `${phase}|${dir}|${stopA}|${stopB}|${r.vw}x${r.vh}`;
            const maskW = r.vw * 3;
            const maskH = r.vh * 3;
            const maskSize = `${maskW}px ${maskH}px`;

            if (maskKey !== lastMaskKey) {
                lastMaskKey = maskKey;
                const mask =
                    phase === 'exit'
                        ? `linear-gradient(${dir}, transparent ${stopA}%, #000 ${stopB}%)`
                        : `linear-gradient(${dir}, #000 ${stopA}%, transparent ${stopB}%)`;
                el.style.maskImage = mask;
                el.style.webkitMaskImage = mask;
                el.style.maskSize = maskSize;
                el.style.webkitMaskSize = maskSize;
                el.style.maskRepeat = 'no-repeat';
                el.style.webkitMaskRepeat = 'no-repeat';
                portals.forEach(pt => {
                    pt.style.opacity = '1';
                    pt.style.maskImage = mask;
                    pt.style.webkitMaskImage = mask;
                    pt.style.maskSize = maskSize;
                    pt.style.webkitMaskSize = maskSize;
                    pt.style.maskRepeat = 'no-repeat';
                    pt.style.webkitMaskRepeat = 'no-repeat';
                });
            }

            // Slide the 3x gradient box along the wipe angle vector (0 -> 1 sweeps across the viewport)
            const front = phase === 'exit' ? -0.08 + 1.24 * p - offset : -0.08 + 1.24 * p + offset;
            const shift = front - 0.5;
            const rad = (angle * Math.PI) / 180;
            const ux = Math.sin(rad);
            const uy = -Math.cos(rad);
            const posX = Math.round(-r.left - r.vw + ux * shift * r.vw);
            const posY = Math.round(-r.top - r.vh + uy * shift * r.vh);
            const maskPos = `${posX}px ${posY}px`;
            el.style.maskPosition = maskPos;
            el.style.webkitMaskPosition = maskPos;

            const portalPos = `${Math.round(-r.vw + ux * shift * r.vw)}px ${Math.round(-r.vh + uy * shift * r.vh)}px`;
            portals.forEach(pt => {
                pt.style.maskPosition = portalPos;
                pt.style.webkitMaskPosition = portalPos;
            });
        };

        const renderTransitionFrame = (phase: 'exit' | 'enter', p: number, cfg: PageTransitionRuntimeConfig) => {
            applyCardGlideStyle(
                cfg.enableCardGlide || cfg.enableSmokeDissolve || cfg.enableMelt ? phase : 'clear',
                p,
                cfg
            );
            if (cfg.enableBurnMask) {
                applyDiagonalBurnMask(phase, p, cfg);
            } else {
                applyPageBurnMask(null);
            }
            if (cfg.enableFire) {
                const burnP = phase === 'exit' ? p : 1 - p;
                const shaderReverse = phase === 'exit' ? cfg.sweepReverse : !cfg.sweepReverse;
                burnRef.current?.renderFrame(burnP, DEFAULT_SITE_BURN_MODE, {
                    heatBoost: cfg.heatBoost,
                    bandScale: cfg.bandScale,
                    smokeScale: cfg.smokeScale,
                    turbScale: cfg.turbScale,
                    sparkScale: cfg.sparkScale,
                    flowSpeed: cfg.flowSpeed,
                    reverse: shaderReverse,
                    transparentVoid: true,
                });
            } else {
                burnRef.current?.clear();
            }
        };

        const handleExit = () => {
            cancelLoop();
            hydratePageTransitionConfig();
            const ptCfg = getPageTransitionConfig();
            const dur = ptCfg.exitMs || paramsRef.current.exitMs;
            const en = ptCfg.enterMs || paramsRef.current.enterMs;
            const split = Math.round((dur / Math.max(1, dur + en)) * 100);

            if (prefersReducedMotion()) {
                burnActiveRef.current = false;
                burnRef.current?.clear();
                applyPageBurnMask(null);
                applyCardGlideStyle('clear', 1);
                el.classList.remove('pt-enter', 'pt-waiting', 'pt-exit');
                paintMeltStyle('clear', 1, false);
                setScrubPct(split);
                syncScrubberDom(split);
                window.dispatchEvent(new CustomEvent('page-transition-exit-done'));
                return;
            }

            burnActiveRef.current = true;
            el.classList.remove('pt-enter', 'pt-waiting');
            el.classList.add('pt-exit');
            paintMeltStyle('clear', 1, false);
            captureElRect();
            renderTransitionFrame('exit', 0, ptCfg);

            setMeltStep(1);
            setPhaseLabel('BURNING OUT');
            setScrubPct(0);
            syncScrubberDom(0);

            const startNow = performance.now();
            let exitCompleted = false;
            const finishExit = () => {
                if (exitCompleted) return;
                exitCompleted = true;
                cancelLoop();
                cachedElRect = null;
                const liveCfg = getPageTransitionConfig();
                applyCardGlideStyle('exit', 1, liveCfg);
                if (liveCfg.enableBurnMask) {
                    applyDiagonalBurnMask('exit', 1, liveCfg);
                }
                burnRef.current?.clear();
                setScrubPct(split);
                window.dispatchEvent(new CustomEvent('page-transition-exit-done'));
            };

            const tick = (now: number) => {
                if (exitCompleted) return;
                const elapsed = Math.max(0, now - startNow);
                const p = Math.min(1, elapsed / Math.max(1, dur));
                const liveCfg = getPageTransitionConfig();

                renderTransitionFrame('exit', p, liveCfg);
                syncScrubberDom(Math.round(p * split));
                window.dispatchEvent(
                    new CustomEvent('page-transition-nav-progress', { detail: { progress: p * 0.55, phase: 'exit' } })
                );

                if (p < 1) {
                    animRafRef.current = requestAnimationFrame(tick);
                } else {
                    finishExit();
                }
            };

            scheduleWatchdog(finishExit, dur + 200);
            animRafRef.current = requestAnimationFrame(tick);
        };

        const handleWaiting = () => {
            cancelLoop();
            const ptCfg = getPageTransitionConfig();
            const ex = ptCfg.exitMs || paramsRef.current.exitMs;
            const en = ptCfg.enterMs || paramsRef.current.enterMs;
            const split = Math.round((ex / Math.max(1, ex + en)) * 100);
            el.classList.remove('pt-exit', 'pt-enter');
            el.classList.add('pt-waiting');
            if (burnActiveRef.current) {
                applyCardGlideStyle('exit', 1, ptCfg);
                if (ptCfg.enableBurnMask) {
                    applyDiagonalBurnMask('exit', 1, ptCfg);
                }
                burnRef.current?.clear();
            } else {
                paintMeltStyle('enter', 0, false);
            }
            setMeltStep(2);
            setPhaseLabel('DECODING ASSETS');
            setScrubPct(split);
            syncScrubberDom(split);
            window.dispatchEvent(
                new CustomEvent('page-transition-nav-progress', { detail: { progress: 0.55, phase: 'waiting' } })
            );
        };

        const handleEnter = (e: Event) => {
            cancelLoop();
            hydratePageTransitionConfig();
            const ptCfg = getPageTransitionConfig();
            const detail = (e as CustomEvent<{ includeHeader?: boolean; durationMs?: number }>).detail;
            const includeHeader = Boolean(detail?.includeHeader);
            const useBurn = burnActiveRef.current && !includeHeader;
            const ex = ptCfg.exitMs || paramsRef.current.exitMs;
            const cfgDur = ptCfg.enterMs || paramsRef.current.enterMs;
            const dur = typeof detail?.durationMs === 'number'
                ? detail.durationMs
                : useBurn
                    ? cfgDur
                    : includeHeader
                        ? Math.min(560, cfgDur)
                        : cfgDur;
            const split = Math.round((ex / Math.max(1, ex + dur)) * 100);

            if (prefersReducedMotion()) {
                burnActiveRef.current = false;
                burnRef.current?.clear();
                applyPageBurnMask(null);
                applyCardGlideStyle('clear', 1);
                el.classList.remove('pt-exit', 'pt-waiting', 'pt-enter');
                paintMeltStyle('clear', 1, includeHeader);
                setMeltStep(4);
                setPhaseLabel('READY');
                setScrubPct(100);
                syncScrubberDom(100);
                window.dispatchEvent(new CustomEvent('page-transition-enter-done'));
                return;
            }

            if (useBurn) {
                paintMeltStyle('clear', 1, false);
                el.classList.remove('pt-exit', 'pt-waiting', 'pt-enter');
                captureElRect();
                renderTransitionFrame('enter', 0, ptCfg);

                setMeltStep(3);
                setPhaseLabel('BURNING IN');
                setScrubPct(split);
                syncScrubberDom(split);

                const startNow = performance.now();
                let enterCompleted = false;
                const finishEnter = () => {
                    if (enterCompleted) return;
                    enterCompleted = true;
                    cancelLoop();
                    cachedElRect = null;
                    burnActiveRef.current = false;
                    applyPageBurnMask(null);
                    applyCardGlideStyle('clear', 1);
                    burnRef.current?.clear();
                    el.classList.remove('pt-exit', 'pt-waiting', 'pt-enter');
                    setMeltStep(4);
                    setPhaseLabel('READY');
                    setScrubPct(100);
                    syncScrubberDom(100);
                    window.dispatchEvent(
                        new CustomEvent('page-transition-nav-progress', { detail: { progress: 1, phase: 'done' } })
                    );
                    window.dispatchEvent(new CustomEvent('page-transition-enter-done'));
                };

                const tick = (now: number) => {
                    if (enterCompleted) return;
                    const elapsed = Math.max(0, now - startNow);
                    const p = Math.min(1, elapsed / Math.max(1, dur));
                    const liveCfg = getPageTransitionConfig();

                    renderTransitionFrame('enter', p, liveCfg);
                    syncScrubberDom(Math.round(split + p * (100 - split)));
                    window.dispatchEvent(
                        new CustomEvent('page-transition-nav-progress', {
                            detail: { progress: 0.8 + p * 0.2, phase: 'enter' },
                        })
                    );

                    if (p < 1) {
                        animRafRef.current = requestAnimationFrame(tick);
                    } else {
                        finishEnter();
                    }
                };

                scheduleWatchdog(finishEnter, dur + 250);
                animRafRef.current = requestAnimationFrame(tick);
                return;
            }

            burnActiveRef.current = false;
            applyPageBurnMask(null);
            burnRef.current?.clear();
            // Apply initial 0% melted styles BEFORE removing .pt-waiting so there is zero flash
            paintMeltStyle('enter', 0, includeHeader);
            el.classList.remove('pt-exit', 'pt-waiting');
            el.classList.add('pt-enter');
            setMeltStep(3);
            setPhaseLabel('MELTING IN');
            setScrubPct(split);
            syncScrubberDom(split);

            let elapsed = 0;
            let lastNow = 0;

            const tick = (now: number) => {
                // Frame-clamped delta (max 28ms per frame) guarantees every visual frame of
                // the melt-in renders smoothly even if frame 1 after route mount was heavy
                const dt = lastNow === 0 ? 0 : Math.min(now - lastNow, 28);
                lastNow = now;
                elapsed += dt;
                const p = Math.min(1, elapsed / Math.max(1, dur));

                paintMeltStyle('enter', p, includeHeader);
                syncScrubberDom(Math.round(split + p * (100 - split)));

                if (p < 1) {
                    animRafRef.current = requestAnimationFrame(tick);
                } else {
                    animRafRef.current = null;
                    el.classList.remove('pt-enter');
                    paintMeltStyle('clear', 1, includeHeader);
                    setMeltStep(4);
                    setPhaseLabel('READY');
                    setScrubPct(100);
                    syncScrubberDom(100);
                    window.dispatchEvent(new CustomEvent('page-transition-enter-done'));
                }
            };

            animRafRef.current = requestAnimationFrame(tick);
        };

        const handlePreloaderProgress = (e: Event) => {
            cancelLoop();
            const detail = (e as CustomEvent<{ progress?: number }>).detail;
            const p = Math.min(1, Math.max(0, detail?.progress ?? 0));
            const { exitMs: ex, enterMs: cfgDur } = paramsRef.current;
            const split = Math.round((ex / (ex + cfgDur)) * 100);
            el.classList.remove('pt-exit', 'pt-waiting');
            if (p < 1) {
                el.classList.add('pt-enter');
                paintMeltStyle('enter', p, true);
                syncScrubberDom(Math.round(split + p * (100 - split)));
            } else {
                el.classList.remove('pt-enter');
                paintMeltStyle('clear', 1, true);
                setMeltStep(4);
                setPhaseLabel('READY');
                setScrubPct(100);
                syncScrubberDom(100);
            }
        };

        let scrubRafId: number | null = null;
        let isScrubbingNow = false;

        const stopScrubLoop = () => {
            if (scrubRafId !== null) {
                cancelAnimationFrame(scrubRafId);
                scrubRafId = null;
            }
        };

        const syncLiveScrub = (cfg: PageTransitionRuntimeConfig) => {
            if (cfg.scrubPct === null) {
                if (isScrubbingNow) {
                    isScrubbingNow = false;
                    stopScrubLoop();
                    burnActiveRef.current = false;
                    applyPageBurnMask(null);
                    burnRef.current?.clear();
                    applyCardGlideStyle('clear', 1);
                    el.classList.remove('pt-exit', 'pt-waiting', 'pt-enter');
                }
                return;
            }

            cancelLoop();
            stopScrubLoop();
            isScrubbingNow = true;
            burnActiveRef.current = true;
            paintMeltStyle('clear', 1, false);
            el.classList.remove('pt-waiting');

            const pct = Math.max(0, Math.min(100, cfg.scrubPct));
            const phase: 'exit' | 'enter' = pct <= 50 ? 'exit' : 'enter';
            const localP = pct <= 50 ? pct / 50 : (pct - 50) / 50;
            el.classList.toggle('pt-exit', phase === 'exit');
            el.classList.toggle('pt-enter', phase === 'enter');

            const paintScrub = () => {
                const latest = getPageTransitionConfig();
                if (latest.scrubPct === null) {
                    stopScrubLoop();
                    return;
                }
                const lp = Math.max(0, Math.min(100, latest.scrubPct));
                const ph: 'exit' | 'enter' = lp <= 50 ? 'exit' : 'enter';
                const p = lp <= 50 ? lp / 50 : (lp - 50) / 50;
                renderTransitionFrame(ph, p, latest);
                if (latest.enableFire) {
                    scrubRafId = requestAnimationFrame(paintScrub);
                } else {
                    scrubRafId = null;
                }
            };

            renderTransitionFrame(phase, localP, cfg);
            if (cfg.enableFire) {
                scrubRafId = requestAnimationFrame(paintScrub);
            }
        };

        const unsubPtCfg = subscribePageTransitionConfig(() => {
            syncLiveScrub(getPageTransitionConfig());
        });

        const handleForceClear = () => {
            cancelLoop();
            stopScrubLoop();
            cachedElRect = null;
            burnActiveRef.current = false;
            applyPageBurnMask(null);
            applyCardGlideStyle('clear', 1);
            burnRef.current?.clear();
            paintMeltStyle('clear', 1, true);
            el.classList.remove('pt-exit', 'pt-waiting', 'pt-enter');
            setMeltStep(4);
            setPhaseLabel('READY');
            setScrubPct(100);
            syncScrubberDom(100);
            window.dispatchEvent(
                new CustomEvent('page-transition-nav-progress', { detail: { progress: 1, phase: 'done' } })
            );
        };

        window.addEventListener('page-transition-exit', handleExit);
        window.addEventListener('page-transition-waiting', handleWaiting);
        window.addEventListener('page-transition-enter', handleEnter);
        window.addEventListener('page-transition-preloader-progress', handlePreloaderProgress);
        window.addEventListener('page-transition-force-clear', handleForceClear);

        return () => {
            clearWatchdog();
            cancelLoop();
            stopScrubLoop();
            unsubPtCfg();
            window.removeEventListener('page-transition-exit', handleExit);
            window.removeEventListener('page-transition-waiting', handleWaiting);
            window.removeEventListener('page-transition-enter', handleEnter);
            window.removeEventListener('page-transition-preloader-progress', handlePreloaderProgress);
            window.removeEventListener('page-transition-force-clear', handleForceClear);
        };
    }, [paintMeltStyle, syncScrubberDom, clearWatchdog, scheduleWatchdog]);

    // Initial mount (registered AFTER event listeners above): hold .pt-wrap in .pt-waiting when
    // Preloader is active so it melts in at Step 5; on routes that skip Preloader (such as
    // /admin-dashboard/* and /dashboard/*), wait for route content & assets then run Melt-In.
    useEffect(() => {
        const el = wrapRef.current;
        if (!el) return;
        const isSheetRoute =
            pathname === '/recipes/sheets' || Boolean(pathname?.endsWith('/sheet'));
        // Also true when the preloader already played in this tab's session or is skipped on touch/mobile (see Preloader.tsx)
        const skipsPreloader =
            PRELOADER_SKIP_ROUTES.some(p => pathname?.startsWith(p)) ||
            isSheetRoute ||
            shouldSkipPreloaderOnClient();
        if (!skipsPreloader) {
            el.classList.add('pt-waiting');
            setMeltStep(2);
            setPhaseLabel('PRELOADER');
            return;
        }

        // On mobile/tablet touch devices or reduced-motion, show the page immediately with zero opacity-0 hold
        if (pathname?.startsWith('/studio') || pathname?.startsWith('/fire-test') || isSheetRoute || isLowPowerPreloaderSkip()) {
            return;
        }

        let cancelled = false;
        let revealed = false;
        let raf1: number | null = null;
        let raf2: number | null = null;

        el.classList.add('pt-waiting');
        paintMeltStyle('enter', 0, false);
        setMeltStep(2);
        setPhaseLabel('DECODING ASSETS');

        const revealInitial = () => {
            if (cancelled || revealed) return;
            revealed = true;
            clearTimeout(fallbackTimer);
            raf1 = requestAnimationFrame(() => {
                raf2 = requestAnimationFrame(() => {
                    if (!cancelled) {
                        window.dispatchEvent(new CustomEvent('page-transition-enter'));
                    }
                });
            });
        };

        const waitForInitialContent = (maxMs: number) =>
            new Promise<void>(res => {
                const start = performance.now();
                const check = () => {
                    if (cancelled) return res();
                    if (!document.querySelector('.route-loading') || performance.now() - start > maxMs) {
                        return res();
                    }
                    requestAnimationFrame(check);
                };
                check();
            });

        void waitForInitialContent(4000)
            .then(() => waitForPageAssets(1200))
            .then(revealInitial);

        const fallbackTimer = setTimeout(revealInitial, 4500);

        return () => {
            cancelled = true;
            clearTimeout(fallbackTimer);
            if (raf1 !== null) cancelAnimationFrame(raf1);
            if (raf2 !== null) cancelAnimationFrame(raf2);
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Manual triggers from HUD buttons
    const playFullMeltOnPage = () => {
        const onExitDone = () => {
            window.dispatchEvent(new CustomEvent('page-transition-waiting'));
            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    window.dispatchEvent(new CustomEvent('page-transition-enter'));
                });
            });
        };
        window.addEventListener('page-transition-exit-done', onExitDone, { once: true });
        window.dispatchEvent(new CustomEvent('page-transition-exit'));
    };

    const triggerMeltOutOnly = () => {
        const split = Math.round((exitMs / (exitMs + enterMs)) * 100);
        setScrubPct(split);
        applyScrubVisual(split);
    };

    const triggerMeltInOnly = () => {
        window.dispatchEvent(new CustomEvent('page-transition-enter'));
    };

    const jumpToMeltStep = (stepId: number) => {
        const split = Math.round((exitMs / (exitMs + enterMs)) * 100);
        if (stepId === 1) {
            const p = Math.round(split * 0.55);
            setScrubPct(p);
            applyScrubVisual(p);
        } else if (stepId === 2) {
            setScrubPct(split);
            applyScrubVisual(split);
        } else if (stepId === 3) {
            const p = Math.round(split + (100 - split) * 0.45);
            setScrubPct(p);
            applyScrubVisual(p);
        } else {
            setScrubPct(100);
            applyScrubVisual(100);
        }
    };

    const resetMeltDefaults = () => {
        setExitMs(DEFAULT_MELT_CONFIG.exitMs);
        setEnterMs(DEFAULT_MELT_CONFIG.enterMs);
        setMeltAmount(DEFAULT_MELT_CONFIG.meltAmount);
        setMeltY(DEFAULT_MELT_CONFIG.meltY);
        setMeltScale(DEFAULT_MELT_CONFIG.meltScale);
        setMaxBlur(DEFAULT_MELT_CONFIG.maxBlur);
        setMaxContrast(DEFAULT_MELT_CONFIG.maxContrast);
        setScrubPct(100);
        clearInlineScrub();
        wrapRef.current?.classList.remove('pt-exit', 'pt-waiting', 'pt-enter');
        setMeltStep(4);
        setPhaseLabel('READY');
    };

    const currentMeltStepObj = MELT_TIMELINE_STEPS.find(s => s.id === meltStep) ?? MELT_TIMELINE_STEPS[3];
    const currentPreloaderObj = PRELOADER_STEPS.find(s => s.id === preloaderStep) ?? PRELOADER_STEPS[5];
    const totalMs = exitMs + enterMs;
    const currentMs = Math.round((scrubPct / 100) * totalMs);

    return (
        <>
            <div ref={wrapRef} className="pt-wrap">
                {children}
            </div>
            <BurnTransitionOverlay ref={burnRef} />
            <svg className={styles.svgFilterHost} aria-hidden="true">
                <defs>
                    <filter id="pt-smoke-dissolve" x="-15%" y="-15%" width="130%" height="130%" colorInterpolationFilters="sRGB">
                        <feTurbulence
                            ref={smokeTurbRef}
                            type="fractalNoise"
                            baseFrequency="0.018 0.028"
                            numOctaves={2}
                            seed={7}
                            result="noise"
                        />
                        <feOffset ref={smokeOffsetRef} in="noise" dx="0" dy="0" result="driftingNoise" />
                        <feDisplacementMap
                            ref={smokeDispRef}
                            in="SourceGraphic"
                            in2="driftingNoise"
                            scale={0}
                            xChannelSelector="R"
                            yChannelSelector="G"
                            result="warped"
                        />
                        <feColorMatrix
                            in="driftingNoise"
                            type="matrix"
                            values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0"
                            result="noiseAlpha"
                        />
                        <feComponentTransfer in="noiseAlpha" result="burnMask">
                            <feFuncA ref={smokeErodeRef} type="linear" slope={12} intercept={4} />
                        </feComponentTransfer>
                        <feComposite in="warped" in2="burnMask" operator="in" />
                    </filter>
                </defs>
            </svg>

                {/* Left HUD: Dedicated Page Melt & Preloader Timeline UI (hidden) */}
                {false && (
                <aside className={styles.hud} aria-label="Page transition and preloader timeline controls">
                    {minimized ? (
                        <button
                            type="button"
                            className={styles.minimizedPill}
                            onClick={() => setMinimized(false)}
                        >
                            <span className={styles.pillBadge}>{currentMeltStepObj.num}</span>
                            <span className={styles.pillText}>💧 Page Melt UI · {phaseLabel}</span>
                        </button>
                    ) : (
                    <div className={styles.card}>
                        <div className={styles.header}>
                            <div className={styles.titleWrap}>
                                <span className={styles.title}>Page Melt UI</span>
                                <span className={styles.phaseBadge}>{phaseLabel}</span>
                            </div>
                            <div className={styles.headerActions}>
                                <span className={styles.routeTag} title={pathname || '/'}>{pathname || '/'}</span>
                                <button
                                    type="button"
                                    className={styles.iconBtn}
                                    onClick={() => setMinimized(true)}
                                    aria-label="Minimize melt controls"
                                >
                                    −
                                </button>
                            </div>
                        </div>

                        <div className={styles.tabs} role="tablist" aria-label="Transition control mode">
                            <button
                                type="button"
                                role="tab"
                                aria-selected={tab === 'melt'}
                                className={`${styles.tabBtn} ${tab === 'melt' ? styles.tabBtnActive : ''}`}
                                onClick={() => setTab('melt')}
                            >
                                💧 Melt UI
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={tab === 'preloader'}
                                className={`${styles.tabBtn} ${tab === 'preloader' ? styles.tabBtnActive : ''}`}
                                onClick={() => setTab('preloader')}
                            >
                                Preloader
                            </button>
                        </div>

                        {tab === 'melt' ? (
                            <>
                                {/* Live Timeline Scrubber */}
                                <div className={styles.timelineBox}>
                                    <div className={styles.timelineLabels}>
                                        <span>0ms (Exit)</span>
                                        <span ref={timelineReadoutRef} className={styles.timelineReadout}>{currentMs}ms / {totalMs}ms ({scrubPct}%)</span>
                                        <span>{totalMs}ms (Live)</span>
                                    </div>
                                    <div className={styles.trackBar} aria-hidden="true">
                                        <div className={styles.zoneExit} />
                                        <div className={styles.zoneEnter} />
                                    </div>
                                    <input
                                        ref={scrubberInputRef}
                                        type="range"
                                        min={0}
                                        max={100}
                                        step={1}
                                        value={scrubPct}
                                        aria-label="Scrub page melt transition timeline"
                                        className={styles.scrubberInput}
                                        onChange={e => {
                                            const val = parseInt(e.target.value, 10);
                                            setScrubPct(val);
                                            applyScrubVisual(val);
                                        }}
                                    />
                                </div>

                                {/* 4-Step Melt Timeline Pills */}
                                <div className={styles.stepsGrid} role="group" aria-label="Page melt timeline steps">
                                    {MELT_TIMELINE_STEPS.map(step => {
                                        const isCurrent = meltStep === step.id;
                                        const isDone = meltStep > step.id;
                                        return (
                                            <button
                                                key={step.id}
                                                type="button"
                                                className={`${styles.stepPill} ${isCurrent ? styles.stepPillActive : ''} ${isDone ? styles.stepPillDone : ''}`}
                                                aria-pressed={isCurrent}
                                                onClick={() => jumpToMeltStep(step.id)}
                                            >
                                                <span className={styles.stepNum}>{step.num}</span>
                                                <span className={styles.stepName}>{step.label}</span>
                                            </button>
                                        );
                                    })}
                                </div>

                                {/* Playback Controls */}
                                <div className={styles.actionsRow}>
                                    <button
                                        type="button"
                                        className={`${styles.actionBtn} ${styles.actionBtnPrimary}`}
                                        onClick={playFullMeltOnPage}
                                    >
                                        🔥 Melt Out → In
                                    </button>
                                    <button
                                        type="button"
                                        className={styles.actionBtn}
                                        onClick={triggerMeltOutOnly}
                                    >
                                        ↘ Hold Out
                                    </button>
                                    <button
                                        type="button"
                                        className={styles.actionBtn}
                                        onClick={triggerMeltInOnly}
                                    >
                                        ↗ Melt In
                                    </button>
                                    <button
                                        type="button"
                                        className={styles.actionBtn}
                                        onClick={resetMeltDefaults}
                                        aria-label="Reset melt settings"
                                    >
                                        ↺
                                    </button>
                                </div>

                                {/* Live Melt Amount, Translate Y, Scale, Blur, Contrast & Timing Sliders */}
                                <div className={styles.slidersGrid}>
                                    <div className={styles.sliderCtl}>
                                        <label htmlFor="pt-melt-amount">
                                            Melt Amount <output>{meltAmount}%</output>
                                        </label>
                                        <input
                                            id="pt-melt-amount"
                                            type="range"
                                            min={0}
                                            max={200}
                                            step={5}
                                            value={meltAmount}
                                            onChange={e => {
                                                const v = parseInt(e.target.value, 10);
                                                setMeltAmount(v);
                                                previewMeltAdjustment({ meltAmount: v });
                                            }}
                                        />
                                    </div>
                                    <div className={styles.sliderCtl}>
                                        <label htmlFor="pt-melt-y">
                                            Translate Y <output>{meltY > 0 ? `+${meltY}px` : `${meltY}px`}</output>
                                        </label>
                                        <input
                                            id="pt-melt-y"
                                            type="range"
                                            min={-80}
                                            max={80}
                                            step={2}
                                            value={meltY}
                                            onChange={e => {
                                                const v = parseInt(e.target.value, 10);
                                                setMeltY(v);
                                                previewMeltAdjustment({ meltY: v });
                                            }}
                                        />
                                    </div>
                                    <div className={styles.sliderCtl}>
                                        <label htmlFor="pt-blur">
                                            Melt Blur <output>{maxBlur.toFixed(1)}rem</output>
                                        </label>
                                        <input
                                            id="pt-blur"
                                            type="range"
                                            min={0}
                                            max={2.5}
                                            step={0.1}
                                            value={maxBlur}
                                            onChange={e => {
                                                const v = parseFloat(e.target.value);
                                                setMaxBlur(v);
                                                previewMeltAdjustment({ maxBlur: v });
                                            }}
                                        />
                                    </div>
                                    <div className={styles.sliderCtl}>
                                        <label htmlFor="pt-contrast">
                                            Contrast <output>{maxContrast}×</output>
                                        </label>
                                        <input
                                            id="pt-contrast"
                                            type="range"
                                            min={1}
                                            max={24}
                                            step={1}
                                            value={maxContrast}
                                            onChange={e => {
                                                const v = parseInt(e.target.value, 10);
                                                setMaxContrast(v);
                                                previewMeltAdjustment({ maxContrast: v });
                                            }}
                                        />
                                    </div>
                                    <div className={styles.sliderCtl}>
                                        <label htmlFor="pt-melt-scale">
                                            Melt Scale <output>{meltScale}%</output>
                                        </label>
                                        <input
                                            id="pt-melt-scale"
                                            type="range"
                                            min={0}
                                            max={10}
                                            step={0.5}
                                            value={meltScale}
                                            onChange={e => {
                                                const v = parseFloat(e.target.value);
                                                setMeltScale(v);
                                                previewMeltAdjustment({ meltScale: v });
                                            }}
                                        />
                                    </div>
                                    <div className={styles.sliderCtl}>
                                        <label htmlFor="pt-exit-ms">
                                            Melt Out <output>{exitMs}ms</output>
                                        </label>
                                        <input
                                            id="pt-exit-ms"
                                            type="range"
                                            min={80}
                                            max={1000}
                                            step={20}
                                            value={exitMs}
                                            onChange={e => setExitMs(parseInt(e.target.value, 10))}
                                        />
                                    </div>
                                    <div className={styles.sliderCtl}>
                                        <label htmlFor="pt-enter-ms">
                                            Melt In <output>{enterMs}ms</output>
                                        </label>
                                        <input
                                            id="pt-enter-ms"
                                            type="range"
                                            min={120}
                                            max={1400}
                                            step={20}
                                            value={enterMs}
                                            onChange={e => setEnterMs(parseInt(e.target.value, 10))}
                                        />
                                    </div>
                                </div>

                                {/* Quick Page Melt Navigation Tester */}
                                <div className={styles.quickJumpWrap}>
                                    <span className={styles.quickJumpTitle}>Test Melt Across Pages:</span>
                                    <div className={styles.quickJumpRow}>
                                        {QUICK_ROUTES.map(r => (
                                            <button
                                                key={r.href}
                                                type="button"
                                                className={`${styles.jumpPill} ${pathname === r.href ? styles.jumpPillActive : ''}`}
                                                onClick={() => navigateTo(r.href)}
                                            >
                                                {r.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <p className={styles.descLine}>
                                    <strong>{currentMeltStepObj.num} {currentMeltStepObj.label}:</strong> {currentMeltStepObj.desc}
                                </p>
                            </>
                        ) : (
                            <>
                                {/* Tab 3: 6-Stage Initial Preloader Controls */}
                                <div className={styles.timelineBox}>
                                    <div className={styles.timelineLabels}>
                                        <span>0% (Curtain)</span>
                                        <span className={styles.timelineReadout}>Preloader {preloaderPct}% · Step 0{preloaderStep}</span>
                                        <span>100% (Live)</span>
                                    </div>
                                </div>

                                <div className={styles.stepsGrid} role="group" aria-label="Preloader sequence steps">
                                    {PRELOADER_STEPS.map(step => {
                                        const isCurrent = preloaderStep === step.id;
                                        const isDone = preloaderStep > step.id;
                                        return (
                                            <button
                                                key={step.id}
                                                type="button"
                                                className={`${styles.stepPill} ${isCurrent ? styles.stepPillActive : ''} ${isDone ? styles.stepPillDone : ''}`}
                                                aria-pressed={isCurrent}
                                                onClick={() => {
                                                    setPreloaderStep(step.id);
                                                    window.dispatchEvent(new CustomEvent('preloader-hud-command', { detail: { step: step.id } }));
                                                }}
                                            >
                                                <span className={styles.stepNum}>{step.num}</span>
                                                <span className={styles.stepName}>{step.label}</span>
                                            </button>
                                        );
                                    })}
                                </div>

                                <div className={styles.actionsRow}>
                                    <button
                                        type="button"
                                        className={`${styles.actionBtn} ${styles.actionBtnPrimary}`}
                                        onClick={() => {
                                            setPreloaderPaused(false);
                                            setPreloaderStep(1);
                                            window.dispatchEvent(new CustomEvent('preloader-hud-command', { detail: { replay: true } }));
                                        }}
                                    >
                                        ↻ Replay Preloader
                                    </button>
                                    <button
                                        type="button"
                                        className={styles.actionBtn}
                                        onClick={() => {
                                            const next = !preloaderPaused;
                                            setPreloaderPaused(next);
                                            window.dispatchEvent(new CustomEvent('preloader-hud-command', { detail: { togglePause: next } }));
                                        }}
                                    >
                                        {preloaderPaused ? '▶ Play' : '⏸ Pause'}
                                    </button>
                                </div>

                                <p className={styles.descLine}>
                                    <strong>{currentPreloaderObj.num} {currentPreloaderObj.label}:</strong> {currentPreloaderObj.desc}
                                </p>
                            </>
                        )}
                    </div>
                )}
            </aside>
                )}

            {/* Right HUD: Standalone Flame Control Studio UI (hidden) */}
            {false && (
            <aside className={styles.flameHud} aria-label="Flame Studio Controls">
                {flameHudMinimized ? (
                    <button
                        type="button"
                        className={styles.minimizedPill}
                        onClick={() => {
                            setFlameHudMinimized(false);
                            if (!flameVisibleOnPage && pathname !== '/fire-test') showFlameForEditing(true);
                        }}
                    >
                        <span className={styles.pillBadge}>🔥 0{(flameSettings.selectedIndex ?? 0) + 1}</span>
                        <span className={styles.pillText}>
                            Flame Studio · {(flameSettings.flames ?? FIVE_FLAME_DEFAULTS)[flameSettings.selectedIndex ?? 0]?.label ?? '01 Gas Whoosh'}
                        </span>
                    </button>
                ) : (
                    <div className={styles.flameCard}>
                        {/* Header */}
                        <div className={styles.header}>
                            <div className={styles.titleWrap}>
                                <span className={styles.title}>🔥 Flame Studio</span>
                                <span className={styles.phaseBadge}>
                                    {flameSettings.autoLoopBurst
                                        ? 'AUTO-BURST'
                                        : ((flameSettings.flames ?? FIVE_FLAME_DEFAULTS)[flameSettings.selectedIndex ?? 0]?.label ?? '01 GAS WHOOSH')}
                                </span>
                            </div>
                            <div className={styles.headerActions}>
                                <button
                                    type="button"
                                    className={`${styles.jumpPill} ${flameVisibleOnPage ? styles.jumpPillActive : ''}`}
                                    onClick={() => showFlameForEditing(!flameVisibleOnPage)}
                                    title="Show or hide the 3D flame stage on screen"
                                >
                                    {flameVisibleOnPage ? '🔥 Flame On' : '🚫 Flame Off'}
                                </button>
                                <button
                                    type="button"
                                    className={styles.iconBtn}
                                    onClick={() => setFlameHudMinimized(true)}
                                    aria-label="Minimize Flame Studio"
                                >
                                    −
                                </button>
                            </div>
                        </div>

                        {/* Gas-on-Fire Burst & Preloader Build Hero Bar */}
                        <div className={styles.burstHeroRow}>
                            <button
                                type="button"
                                className={`${styles.actionBtn} ${styles.actionBtnPrimary}`}
                                onClick={() => {
                                    setFlameVisibleOnPage(false);
                                    setPreloaderPaused(false);
                                    setPreloaderStep(1);
                                    window.dispatchEvent(new CustomEvent('preloader-hud-command', { detail: { replay: true } }));
                                }}
                                title="Replay the 0% → 100% preloader: flame builds as it loads, then flames out"
                            >
                                🔥 Build 0→100% &amp; Flame Out
                            </button>
                            <button
                                type="button"
                                className={`${styles.actionBtn} ${flameSettings.autoLoopBurst ? styles.actionBtnPrimary : ''}`}
                                onClick={() => {
                                    if (!flameVisibleOnPage && pathname !== '/fire-test') showFlameForEditing(true);
                                    const nextLoop = !flameSettings.autoLoopBurst;
                                    updateFlame({ autoLoopBurst: nextLoop }, undefined, nextLoop, !nextLoop);
                                }}
                                title="Automatically repeat the gas-on-fire burst every ~1.6s while you tune sliders"
                            >
                                {flameSettings.autoLoopBurst ? '🔄 Auto-Loop: ON' : '⛽ Gas Burst / Loop'}
                            </button>
                        </div>

                        {/* Stage Environment & Interaction Tools */}
                        <div className={styles.stageToolsRow}>
                            <button
                                type="button"
                                className={`${styles.actionBtn} ${flameDarkStage ? styles.actionBtnPrimary : ''}`}
                                onClick={() => {
                                    const next = !flameDarkStage;
                                    setFlameDarkStage(next);
                                    if (!flameVisibleOnPage && pathname !== '/fire-test') {
                                        showFlameForEditing(true, next);
                                    } else {
                                        window.dispatchEvent(new CustomEvent('preloader-hud-command', { detail: { darkStage: next } }));
                                    }
                                }}
                                title="Toggle solid black stage backdrop vs transparent live page backdrop"
                            >
                                {flameDarkStage ? '🌑 Black BG' : '🪟 Page BG'}
                            </button>
                            <button
                                type="button"
                                className={`${styles.actionBtn} ${flameDragOnPage && !flameOrbitMode ? styles.actionBtnPrimary : ''}`}
                                onClick={() => {
                                    const next = !(flameDragOnPage && !flameOrbitMode);
                                    if (next && !flameVisibleOnPage && pathname !== '/fire-test') showFlameForEditing(true);
                                    setFlameDragOnPage(next);
                                    setFlameOrbitMode(false);
                                    window.dispatchEvent(new CustomEvent('preloader-hud-command', { detail: { dragFlame: next } }));
                                    window.dispatchEvent(new CustomEvent('flame-settings-external', { detail: { dragMode: 'move' } }));
                                }}
                                title="Click and drag the flame directly on screen"
                            >
                                {flameDragOnPage && !flameOrbitMode ? '✋ Dragging' : '✋ Drag Pos'}
                            </button>
                            <button
                                type="button"
                                className={`${styles.actionBtn} ${flameOrbitMode ? styles.actionBtnPrimary : ''}`}
                                onClick={() => {
                                    const next = !flameOrbitMode;
                                    if (next && !flameVisibleOnPage && pathname !== '/fire-test') showFlameForEditing(true);
                                    setFlameOrbitMode(next);
                                    setFlameDragOnPage(next);
                                    window.dispatchEvent(new CustomEvent('preloader-hud-command', { detail: { dragFlame: next } }));
                                    window.dispatchEvent(new CustomEvent('flame-settings-external', { detail: { dragMode: next ? 'orbit' : 'move' } }));
                                }}
                                title="Orbit and zoom the 3D camera around the flame"
                            >
                                {flameOrbitMode ? '🎥 3D Orbiting' : '🎥 3D Orbit'}
                            </button>
                            <button
                                type="button"
                                className={styles.actionBtn}
                                onClick={() => {
                                    if (!flameVisibleOnPage && pathname !== '/fire-test') showFlameForEditing(true);
                                    const selIdx = flameSettings.selectedIndex ?? 0;
                                    const def = FIVE_FLAME_DEFAULTS[selIdx] ?? FIVE_FLAME_DEFAULTS[0];
                                    updateFlame({ ...def, posX: 0, posY: -1.66 }, def.presetId, true, false);
                                }}
                                title="Reset active flame to factory default"
                            >
                                ↺ Reset
                            </button>
                        </div>

                        {/* 5 Different Flame Options Selector (Switches the Single Flame) */}
                        <div className={styles.quickJumpWrap}>
                            <span className={styles.quickJumpTitle}>
                                Choose 1 of 5 Flame Styles (Click to Switch &amp; Burst):
                            </span>
                            <div className={styles.flameSlotsGrid} role="group" aria-label="Choose one of the 5 flame styles">
                                {(flameSettings.flames ?? FIVE_FLAME_DEFAULTS).map((slot, idx) => {
                                    const isSelected = (flameSettings.selectedIndex ?? 0) === idx;
                                    const shortName = slot.label.replace(/^0\d\s+/, '');
                                    return (
                                        <button
                                            key={slot.label}
                                            type="button"
                                            className={`${styles.flameSlotBtn} ${isSelected ? styles.flameSlotBtnActive : ''}`}
                                            aria-pressed={isSelected}
                                            onClick={() => {
                                                if (!flameVisibleOnPage && pathname !== '/fire-test') showFlameForEditing(true);
                                                updateFlame({ selectedIndex: idx, showAll5: false }, slot.presetId, true, false);
                                            }}
                                        >
                                            <span className={styles.flameSlotNum}>🔥 0{idx + 1}</span>
                                            <span className={styles.flameSlotName}>{shortName}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Primary Preloader Build Control: Height at 100% */}
                        <div className={styles.sliderCtl}>
                            <label htmlFor="studio-top-height-100">
                                🔥 Height at 100% (0% → 100% Growth Peak){' '}
                                <output>{Math.round(Number(flameSettings.idle ?? 0.48) * 100)}%</output>
                            </label>
                            <input
                                id="studio-top-height-100"
                                type="range"
                                min={0.1}
                                max={2.0}
                                step={0.02}
                                value={Number(flameSettings.idle ?? 0.48)}
                                onChange={e => {
                                    if (!flameVisibleOnPage && pathname !== '/fire-test') showFlameForEditing(true);
                                    const val = parseFloat(e.target.value);
                                    updateFlame({ idle: val }, null, false, true);
                                }}
                            />
                        </div>

                        {/* Category Filter Sub-Tabs inside the 5-Flame Studio */}
                        <div className={styles.subTabs} role="tablist" aria-label="Flame parameter categories">
                            <button
                                type="button"
                                role="tab"
                                aria-selected={flameSubTab === 'all'}
                                className={`${styles.tabBtn} ${flameSubTab === 'all' ? styles.tabBtnActive : ''}`}
                                onClick={() => setFlameSubTab('all')}
                            >
                                All (23)
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={flameSubTab === 'burst'}
                                className={`${styles.tabBtn} ${flameSubTab === 'burst' ? styles.tabBtnActive : ''}`}
                                onClick={() => setFlameSubTab('burst')}
                            >
                                💥 Burst
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={flameSubTab === 'shape'}
                                className={`${styles.tabBtn} ${flameSubTab === 'shape' ? styles.tabBtnActive : ''}`}
                                onClick={() => setFlameSubTab('shape')}
                            >
                                🔥 Shape
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={flameSubTab === 'pos'}
                                className={`${styles.tabBtn} ${flameSubTab === 'pos' ? styles.tabBtnActive : ''}`}
                                onClick={() => setFlameSubTab('pos')}
                            >
                                📐 Pos
                            </button>
                        </div>

                        {/* SECTION 1: Gas-on-Fire Burst & Die-Down Controls */}
                        {(flameSubTab === 'all' || flameSubTab === 'burst') && (
                            <>
                                <div className={styles.quickJumpWrap}>
                                    <span className={styles.quickJumpTitle}>Gas-on-Fire Burst Presets (Click to Fire):</span>
                                    <div className={styles.presetsGrid} role="group" aria-label="Flare-up and die-down presets">
                                        {FLARE_PRESETS.map(fp => (
                                            <button
                                                key={fp.id}
                                                type="button"
                                                className={`${styles.presetBtn} ${flarePreset === fp.id ? styles.presetBtnActive : ''}`}
                                                aria-pressed={flarePreset === fp.id}
                                                title={fp.desc}
                                                onClick={() => {
                                                    if (!flameVisibleOnPage && pathname !== '/fire-test') showFlameForEditing(true);
                                                    setFlarePreset(fp.id);
                                                    updateFlame(
                                                        {
                                                            flareRise: fp.flareRise,
                                                            flareHold: fp.flareHold,
                                                            flareDecay: fp.flareDecay,
                                                            flareEndHeight: fp.flareEndHeight,
                                                            flarePeakHeight: fp.flarePeakHeight,
                                                            flareBelly: fp.flareBelly,
                                                            flareSpeedBoost: fp.flareSpeedBoost,
                                                        },
                                                        undefined,
                                                        true,
                                                        false
                                                    );
                                                }}
                                            >
                                                {fp.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className={styles.slidersGrid}>
                                    {FLARE_SLIDERS.map(sl => {
                                        const numVal = Number(flameSettings[sl.key] ?? 0);
                                        return (
                                            <div className={styles.sliderCtl} key={sl.key}>
                                                <label htmlFor={`studio-flare-${sl.key}`}>
                                                    {sl.label} <output>{sl.fmt(numVal)}</output>
                                                </label>
                                                <input
                                                    id={`studio-flare-${sl.key}`}
                                                    type="range"
                                                    min={sl.min}
                                                    max={sl.max}
                                                    step={sl.step}
                                                    value={numVal}
                                                    onChange={e => {
                                                        if (!flameVisibleOnPage && pathname !== '/fire-test') showFlameForEditing(true);
                                                        setFlarePreset(null);
                                                        const val = parseFloat(e.target.value);
                                                        updateFlame({ [sl.key]: val }, undefined, true, false);
                                                    }}
                                                />
                                            </div>
                                        );
                                    })}
                                </div>
                            </>
                        )}

                        {/* SECTION 2: Flame Character Presets + Shape, Turbulence & Color Sliders */}
                        {(flameSubTab === 'all' || flameSubTab === 'shape') && (
                            <>
                                <div className={styles.quickJumpWrap}>
                                    <span className={styles.quickJumpTitle}>10 Flame Character Presets (Instant Live Look):</span>
                                    <div className={styles.presetsGrid} role="group" aria-label="Flame character presets">
                                        {PRESETS.map(p => (
                                            <button
                                                key={p.id}
                                                type="button"
                                                className={`${styles.presetBtn} ${flamePreset === p.id ? styles.presetBtnActive : ''}`}
                                                aria-pressed={flamePreset === p.id}
                                                onClick={() => {
                                                    if (!flameVisibleOnPage && pathname !== '/fire-test') showFlameForEditing(true);
                                                    updateFlame(
                                                        {
                                                            presetId: p.id,
                                                            magnitude: p.magnitude,
                                                            lacunarity: p.lacunarity,
                                                            gain: p.gain,
                                                            hue: p.hue,
                                                            intensity: p.intensity,
                                                            width: p.width,
                                                            speed: p.speed,
                                                            hueBase: p.hueBase,
                                                            idle: p.idle,
                                                        },
                                                        p.id,
                                                        false,
                                                        true
                                                    );
                                                }}
                                            >
                                                {p.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className={styles.slidersGrid}>
                                    {SLIDERS.slice(0, 9).map(sl => {
                                        const numVal = Number(flameSettings[sl.key] ?? 0);
                                        return (
                                            <div className={styles.sliderCtl} key={sl.key}>
                                                <label htmlFor={`studio-shape-${sl.key}`}>
                                                    {sl.label} <output>{sl.fmt(numVal)}</output>
                                                </label>
                                                <input
                                                    id={`studio-shape-${sl.key}`}
                                                    type="range"
                                                    min={sl.min}
                                                    max={sl.max}
                                                    step={sl.step}
                                                    value={numVal}
                                                    onChange={e => {
                                                        if (!flameVisibleOnPage && pathname !== '/fire-test') showFlameForEditing(true);
                                                        updateFlame({ [sl.key]: parseFloat(e.target.value) }, null, false, true);
                                                    }}
                                                />
                                            </div>
                                        );
                                    })}
                                </div>
                            </>
                        )}

                        {/* SECTION 3: Position, Scale & Rising Ember Sliders */}
                        {(flameSubTab === 'all' || flameSubTab === 'pos') && (
                            <div className={styles.slidersGrid}>
                                {POSITION_SLIDERS.map(sl => {
                                    const numVal = Number(flameSettings[sl.key] ?? 0);
                                    return (
                                        <div className={styles.sliderCtl} key={sl.key}>
                                            <label htmlFor={`studio-pos-${sl.key}`}>
                                                {sl.label} <output>{sl.fmt(numVal)}</output>
                                            </label>
                                            <input
                                                id={`studio-pos-${sl.key}`}
                                                type="range"
                                                min={sl.min}
                                                max={sl.max}
                                                step={sl.step}
                                                value={numVal}
                                                onChange={e => {
                                                    if (!flameVisibleOnPage && pathname !== '/fire-test') showFlameForEditing(true);
                                                    updateFlame({ [sl.key]: parseFloat(e.target.value) }, undefined, false, true);
                                                }}
                                            />
                                        </div>
                                    );
                                })}
                                {SLIDERS.slice(9).map(sl => {
                                    const numVal = Number(flameSettings[sl.key] ?? 0);
                                    return (
                                        <div className={styles.sliderCtl} key={sl.key}>
                                            <label htmlFor={`studio-ember-${sl.key}`}>
                                                {sl.label} <output>{sl.fmt(numVal)}</output>
                                            </label>
                                            <input
                                                id={`studio-ember-${sl.key}`}
                                                type="range"
                                                min={sl.min}
                                                max={sl.max}
                                                step={sl.step}
                                                value={numVal}
                                                onChange={e => {
                                                    if (!flameVisibleOnPage && pathname !== '/fire-test') showFlameForEditing(true);
                                                    updateFlame({ [sl.key]: parseFloat(e.target.value) }, undefined, false, true);
                                                }}
                                            />
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}
            </aside>
            )}
        </>
    );
}

'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useSession, signIn, signOut } from 'next-auth/react';
import { openAuthModal } from '@/components/AuthModal';
import { useCartCount } from '@/context/CartContext';
import { usePageTransition } from '@/components/PageTransition';
import SectionGapsOverlay from '@/components/SectionGapsOverlay';
import { getSectionGaps, getSectionGapsServer, subscribeSectionGaps, toggleSectionGaps } from '@/lib/sectionGapsStore';
import styles from './dev-nav.module.css';

type DevOverlayAction =
    | 'cart-filled'
    | 'cart-empty'
    | 'shop-restock-auth'
    | 'shop-restock-toast'
    | 'shop-max-stock-toast'
    | 'auth-login'
    | 'auth-register'
    | 'auth-forgot'
    | 'cut-popover'
    | 'admin-customer-modal'
    | 'admin-add-product-modal';

interface DevLinkItem {
    href: string;
    icon: string;
    label: string;
    action?: DevOverlayAction;
    children?: DevLinkItem[];
}

interface DevSection {
    label: string;
    category: 'modals' | 'pages';
    links: DevLinkItem[];
}

const SAMPLE_CART_ITEMS = [
    { name: 'New York Strip', price: '$42.99/lb', qty: 2, note: '' },
    { name: 'Al Pastor Sausage', price: '$13.99/lb', qty: 1, note: '' },
    { name: 'Smoked Pork Chops', price: '$16.99/lb', qty: 1, note: '' },
    { name: 'Bacon', price: '$14.99/lb', qty: 1, note: '' },
    { name: 'Porchetta', price: '$28.99/lb', qty: 2, note: '' },
    { name: 'Boneless Country Style Ribs', price: '$4.99/lb', qty: 1, note: '' },
    { name: 'Bone-In Pork Shoulder', price: '$7.99/lb', qty: 1, note: '' },
    { name: 'Boneless Pork Shoulder', price: '$8.99/lb', qty: 2, note: '' },
];

const SECTIONS: DevSection[] = [
    {
        label: 'Modals & Drawers · Order & Cart',
        category: 'modals',
        links: [
            { href: '/online-orders?devModal=cart-filled', icon: '🧺', label: 'Cart Drawer (Filled)', action: 'cart-filled' },
            { href: '/online-orders?devModal=cart-empty', icon: '🛒', label: 'Cart Drawer (Empty)', action: 'cart-empty' },
            { href: '/online-orders?devModal=restock-auth', icon: '🔔', label: 'Restock Alert Modal', action: 'shop-restock-auth' },
            { href: '/online-orders?devModal=restock-toast', icon: '✅', label: 'Restock Sent Toast', action: 'shop-restock-toast' },
            { href: '/online-orders?devModal=max-stock-toast', icon: '⚠️', label: 'Max Stock Alert Toast', action: 'shop-max-stock-toast' },
        ],
    },
    {
        label: 'Modals & Drawers · Auth & Global',
        category: 'modals',
        links: [
            { href: '#auth-login', icon: '🔑', label: 'Auth Modal (Sign In)', action: 'auth-login' },
            { href: '#auth-register', icon: '📝', label: 'Auth Modal (Sign Up)', action: 'auth-register' },
            { href: '#auth-forgot', icon: '🔐', label: 'Auth Modal (Forgot Pass)', action: 'auth-forgot' },
        ],
    },
    {
        label: 'Modals & Popovers · Admin & Cuts',
        category: 'modals',
        links: [
            { href: '/dashboard/michaelscimeca?devModal=popover', icon: '🔪', label: 'Cut Quick-Order Popover', action: 'cut-popover' },
            { href: '/admin-dashboard/admin?devModal=customer', icon: '👤', label: 'Admin Customer Modal', action: 'admin-customer-modal' },
            { href: '/admin/inventory?devModal=add', icon: '📦', label: 'Admin Add Product Modal', action: 'admin-add-product-modal' },
        ],
    },
    {
        label: 'Pages',
        category: 'pages',
        links: [
            { href: '/', icon: '🏠', label: 'Home' },
            { href: '/our-story', icon: '📖', label: 'Our Story' },
            { href: '/selections', icon: '🥓', label: 'Selections' },
            { href: '/visit', icon: '📍', label: 'Visit' },
            { href: '/jobs', icon: '💼', label: 'Jobs' },
            { href: '/faq', icon: '❓', label: 'FAQ' },
            { href: '/gift-cards', icon: '🎁', label: 'Gift Cards' },
            { href: '/sitemap-page', icon: '🗺️', label: 'Sitemap' },
            { href: '/specials', icon: '🔥', label: 'Specials' },
            { href: '/catering', icon: '🍖', label: 'BBQ & Catering' },
            { href: '/catering/holidays', icon: '📅', label: 'Holiday & Event Catering' },
            { href: '/cut-guide', icon: '🥩', label: 'Cut Guide' },
            { href: '/recipes', icon: '🍳', label: 'Recipes' },
            { href: '/recipes/sheets', icon: '📋', label: 'Recipe Sheets' },
        ],
    },
    {
        label: 'Order, Account & Legal',
        category: 'pages',
        links: [
            { href: '/online-orders', icon: '🛒', label: '1· Shop' },
            { href: '/checkout', icon: '💳', label: '2· Checkout Page' },
            { href: '/order/success', icon: '✅', label: '3· Order Success' },
            { href: '/custom-cuts', icon: '🥩', label: 'Custom Cuts & Wholesale' },
            { href: '/dashboard/michaelscimeca', icon: '👤', label: 'Customer Dashboard' },
            { href: '/dashboard/cut-collector', icon: '🐄', label: 'Cut Collector' },
            { href: '/login', icon: '🔑', label: 'Login Page' },
            { href: '/register', icon: '📝', label: 'Register Page' },
            { href: '/reset-password', icon: '🔐', label: 'Reset Password' },
            { href: '/verify-email', icon: '✅', label: 'Verify Email' },
            { href: '/privacy', icon: '📄', label: 'Privacy' },
            { href: '/terms', icon: '⚖️', label: 'Terms' },
            { href: '/card-on-file-policy', icon: '💳', label: 'Card-on-File & Weight Policy' },
        ],
    },
    {
        label: 'Admin, Identity & Dev',
        category: 'pages',
        links: [
            { href: '/admin/login', icon: '🔒', label: 'Admin Login' },
            { href: '/launch-checklist', icon: '🚀', label: 'All Features & What’s Left' },
            { href: '/checkout-details', icon: '🧾', label: 'Checkout & Deposit Details' },
            { href: '/customer-onboarding', icon: '📋', label: 'Customer Onboarding (Legal)' },
            { href: '/costs', icon: '💵', label: 'Hosting & Operating Costs' },
            { href: '/pitch-deck', icon: '📊', label: 'Pitch Deck' },
            {
                href: '/admin-dashboard/admin',
                icon: '📊',
                label: 'Admin Console',
                children: [
                    { href: '/admin', icon: '⚖️', label: 'Pickup & Pay Counter' },
                    { href: '/admin-dashboard/admin?tab=orders', icon: '📋', label: 'Live Orders & Queue' },
                    { href: '/admin-dashboard/admin?tab=closeout', icon: '🧾', label: 'Close-Out & Tax' },
                    { href: '/admin-dashboard/admin?tab=staff', icon: '🛡️', label: 'Staff & Audit' },
                    { href: '/admin-dashboard/admin?tab=users', icon: '👥', label: 'Customers' },
                    { href: '/admin-dashboard/admin?tab=restocks', icon: '🔔', label: 'Restock Requests' },
                    { href: '/admin-dashboard/admin?tab=subscribers', icon: '✉️', label: 'Subscribers & Segments' },
                    { href: '/admin-dashboard/admin?tab=print', icon: '🖨️', label: 'Print & Sizes' },
                    { href: '/admin-dashboard/admin?tab=identity', icon: '🏷️', label: 'Product Identity' },
                    { href: '/admin-dashboard/admin?tab=google', icon: '🔍', label: 'Google SEO' },
                    { href: '/admin/inventory', icon: '🗃️', label: 'Inventory' },
                ],
            },
            { href: '/sales-psychology', icon: '🧠', label: 'Sales Psychology' },
            { href: '/studio', icon: '🎨', label: 'Sanity Studio' },
            { href: '/design-system', icon: '🧩', label: 'Design System' },
        ],
    },
];

const ADMIN_ONLY_PREFIXES = [
    '/admin',
    '/admin-dashboard',
    '/admin-dashbaord',
    '/product-identity',
    '/pitch-deck',
    '/costs',
    '/sales-psychology',
    '/launch-checklist',
    '/design-system',
    '/customer-onboarding',
    '/sitemap-page',
    '/checkout-details',
    '/buy-test',
    '/cart-rail-lab',
    '/fire-test',
    '/google-preview',
    '/order-tracker-test',
    '/studio',
] as const;

const CUSTOMER_AUTH_PREFIXES = ['/dashboard'] as const;

function matchesPrefix(href: string, prefixes: readonly string[]): boolean {
    const path = href.split(/[?#]/)[0];
    return prefixes.some(prefix => path === prefix || path.startsWith(`${prefix}/`));
}

function isProtectedRoute(href: string): boolean {
    if (href === '/admin/login') return false;
    return matchesPrefix(href, ADMIN_ONLY_PREFIXES) || matchesPrefix(href, CUSTOMER_AUTH_PREFIXES);
}

function isNetlifyHost(): boolean {
    if (typeof window === 'undefined') return false;
    const h = window.location.hostname.toLowerCase();
    return h.endsWith('.netlify.app') && !h.includes('hofherrmeatco.com');
}

function setGodModeCookie(enabled: boolean) {
    if (typeof document === 'undefined') return;
    if (enabled) {
        document.cookie = 'hofherr_god_mode=true; path=/; max-age=86400; SameSite=Lax';
    } else if (isNetlifyHost()) {
        document.cookie = 'hofherr_god_mode=false; path=/; max-age=86400; SameSite=Lax';
    } else {
        document.cookie = 'hofherr_god_mode=; path=/; max-age=0; SameSite=Lax';
    }
}

function readGodModeCookie(): boolean {
    if (typeof document === 'undefined') return false;
    const cookies = document.cookie.split(';').map(c => c.trim());
    if (cookies.includes('hofherr_god_mode=false')) return false;
    if (cookies.includes('hofherr_god_mode=true')) return true;
    return isNetlifyHost();
}

const DevNav = () => {
    const [open, setOpen] = useState(false);
    const [filter, setFilter] = useState<'all' | 'modals' | 'pages'>('all');
    const [godBusy, setGodBusy] = useState(false);
    const [godCookieActive, setGodCookieActive] = useState(() => readGodModeCookie());
    const { data: session, update } = useSession();
    const { items: cartItems, addItem, removeItem, openCart } = useCartCount();
    const pathname = usePathname();
    const router = useRouter();
    const { navigateTo } = usePageTransition();
    const gapsOn = useSyncExternalStore(subscribeSectionGaps, getSectionGaps, getSectionGapsServer);

    // Alt+G toggles the section-gap overlay from any page
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.altKey && e.code === 'KeyG') toggleSectionGaps();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    const isGodMode = Boolean(session?.user?.isAdmin) || godCookieActive;
    // DevNav only renders in dev/staging; show all sections so switching between customer & admin
    // views (including Checkout & Deposit Details, Launch Checklist, and Admin Console) works in 1 click.
    const visibleSections = SECTIONS.filter(section => filter === 'all' || section.category === filter);

    const ensureGodModeAndNavigate = async (targetHref: string) => {
        if (!isGodMode && isProtectedRoute(targetHref)) {
            setGodBusy(true);
            try {
                setGodModeCookie(true);
                setGodCookieActive(true);
                await signIn('credentials', {
                    email: 'godmode@hofherrmeats.com',
                    password: 'hofherr-dev-god-mode',
                    redirect: false,
                });
                await update();
                router.refresh();
                navigateTo(targetHref);
            } finally {
                setGodBusy(false);
            }
        } else {
            navigateTo(targetHref);
        }
    };

    const handleToggleGodMode = async () => {
        setGodBusy(true);
        try {
            if (isGodMode) {
                setGodModeCookie(false);
                setGodCookieActive(false);
                await signOut({ redirect: false });
            } else {
                setGodModeCookie(true);
                setGodCookieActive(true);
                await signIn('credentials', {
                    email: 'godmode@hofherrmeats.com',
                    password: 'hofherr-dev-god-mode',
                    redirect: false,
                });
            }
            await update();
            router.refresh();
        } finally {
            setGodBusy(false);
        }
    };

    const handleOverlayAction = async (link: DevLinkItem) => {
        setOpen(false);
        switch (link.action) {
            case 'cart-filled': {
                if (pathname === '/online-orders') {
                    window.dispatchEvent(new CustomEvent('hofherr-dev-shop-overlay', { detail: { kind: 'cart-filled' } }));
                } else {
                    if (cartItems.length === 0) {
                        SAMPLE_CART_ITEMS.forEach(item => addItem(item));
                    }
                    openCart();
                }
                return;
            }
            case 'cart-empty': {
                if (pathname === '/online-orders') {
                    window.dispatchEvent(new CustomEvent('hofherr-dev-shop-overlay', { detail: { kind: 'cart-empty' } }));
                } else {
                    cartItems.forEach(item => removeItem(item.name));
                    openCart();
                }
                return;
            }
            case 'shop-restock-auth':
            case 'shop-restock-toast':
            case 'shop-max-stock-toast': {
                const kindMap: Record<string, string> = {
                    'shop-restock-auth': 'restock-auth',
                    'shop-restock-toast': 'restock-toast',
                    'shop-max-stock-toast': 'max-stock-toast',
                };
                if (pathname === '/online-orders') {
                    window.dispatchEvent(
                        new CustomEvent('hofherr-dev-shop-overlay', { detail: { kind: kindMap[link.action] } })
                    );
                } else {
                    navigateTo(link.href);
                }
                return;
            }
            case 'auth-login':
                openAuthModal('login', true);
                return;
            case 'auth-register':
                openAuthModal('register', true);
                return;
            case 'auth-forgot':
                openAuthModal('forgot', true);
                return;
            case 'cut-popover':
                if (pathname?.startsWith('/dashboard')) {
                    window.dispatchEvent(new CustomEvent('hofherr-dev-cut-popover'));
                } else {
                    navigateTo(link.href);
                }
                return;
            case 'admin-customer-modal':
                if (pathname === '/admin' || pathname?.startsWith('/admin-dashboard')) {
                    window.dispatchEvent(new CustomEvent('hofherr-dev-admin-modal'));
                } else {
                    await ensureGodModeAndNavigate(link.href);
                }
                return;
            case 'admin-add-product-modal':
                if (pathname === '/admin/inventory') {
                    window.dispatchEvent(new CustomEvent('hofherr-dev-add-product-modal'));
                } else {
                    await ensureGodModeAndNavigate(link.href);
                }
                return;
        }
    };

    const handleLinkClick = async (e: React.MouseEvent, link: DevLinkItem) => {
        setOpen(false);
        if (!isGodMode && isProtectedRoute(link.href)) {
            e.preventDefault();
            await ensureGodModeAndNavigate(link.href);
        }
    };

    return (
        <div className={styles.floatingNav}>
            {gapsOn && <SectionGapsOverlay />}
            <div className={styles.floatingBar}>
                <button
                    type="button"
                    className={styles.toggleBtn}
                    onClick={() => setOpen(o => !o)}
                    title="Dev Nav"
                >
                    <span className={styles.toggleIcon}>{open ? '✕' : '🧭'}</span>
                    <span className={styles.toggleLabel}>DEV</span>
                </button>
            </div>

            {open && (
                <div className={styles.panel} data-lenis-prevent>
                    <div className={styles.godBanner}>
                        <div className={styles.bannerControls}>
                            <div className={styles.filterGroup} role="group" aria-label="Filter dev navigation">
                                <button
                                    type="button"
                                    className={`${styles.filterBtn} ${filter === 'all' ? styles.filterBtnActive : ''}`}
                                    onClick={() => setFilter('all')}
                                >
                                    All
                                </button>
                                <button
                                    type="button"
                                    className={`${styles.filterBtn} ${filter === 'modals' ? styles.filterBtnActive : ''}`}
                                    onClick={() => setFilter('modals')}
                                >
                                    Modals &amp; Drawers
                                </button>
                                <button
                                    type="button"
                                    className={`${styles.filterBtn} ${filter === 'pages' ? styles.filterBtnActive : ''}`}
                                    onClick={() => setFilter('pages')}
                                >
                                    Pages
                                </button>
                            </div>
                        </div>
                        <div className={styles.bannerActions}>
                            {isGodMode && (
                                <Link
                                    href="/costs"
                                    className={`${styles.costsBannerBtn} ${pathname === '/costs' ? styles.costsBannerBtnActive : ''}`}
                                    onClick={() => setOpen(false)}
                                    title="Hosting & Operating Costs"
                                    aria-current={pathname === '/costs' ? 'page' : undefined}
                                >
                                    💵 Costs
                                </Link>
                            )}
                            <button
                                type="button"
                                className={`${styles.godBannerBtn} ${isGodMode ? styles.godBannerBtnActive : ''}`}
                                onClick={handleToggleGodMode}
                                disabled={godBusy}
                                title="Toggle God Mode (Bypass Login)"
                            >
                                {godBusy ? 'Wait…' : isGodMode ? '⚡ God Mode: ON' : '⚡ Enable God Mode'}
                            </button>
                        </div>
                    </div>
                    {(() => {
                        const modalSections = visibleSections.filter(s => s.category === 'modals');
                        const pageSections = visibleSections.filter(s => s.category === 'pages');
                        const renderSection = (section: DevSection) => (
                            <div key={section.label} className={styles.section}>
                                <div className={styles.sectionLabel}>{section.label}</div>
                                {section.links.map(link =>
                                    link.action ? (
                                        <button
                                            key={`${section.label}-${link.label}`}
                                            type="button"
                                            className={styles.navItem}
                                            onClick={() => handleOverlayAction(link)}
                                        >
                                            <span className={styles.navIcon}>{link.icon}</span>
                                            <span className={styles.navLabel}>{link.label}</span>
                                        </button>
                                    ) : (
                                        <div key={`${section.label}-${link.label}`}>
                                            <Link
                                                href={link.href}
                                                data-no-transition={!isGodMode && isProtectedRoute(link.href) ? '' : undefined}
                                                className={styles.navItem}
                                                onClick={e => handleLinkClick(e, link)}
                                            >
                                                <span className={styles.navIcon}>{link.icon}</span>
                                                <span className={styles.navText}>
                                                    <span className={styles.navLabel}>{link.label}</span>
                                                    <span className={styles.navPath}>{link.href}</span>
                                                </span>
                                            </Link>
                                            {link.children && link.children.length > 0 && (
                                                <div className={styles.subList}>
                                                    {link.children.map(child => (
                                                        <Link
                                                            key={`${section.label}-${link.label}-${child.label}`}
                                                            href={child.href}
                                                            data-no-transition={!isGodMode && isProtectedRoute(child.href) ? '' : undefined}
                                                            className={styles.subItem}
                                                            onClick={e => handleLinkClick(e, child)}
                                                        >
                                                            <span className={styles.subIcon}>{child.icon}</span>
                                                            <span className={styles.subLabel}>{child.label}</span>
                                                        </Link>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    )
                                )}
                            </div>
                        );

                        return (
                            <>
                                {modalSections.length > 0 && (
                                    <div className={styles.colStack}>{modalSections.map(renderSection)}</div>
                                )}
                                {pageSections.map(renderSection)}
                            </>
                        );
                    })()}
                </div>
            )}
        </div>
    );
};

export default DevNav;

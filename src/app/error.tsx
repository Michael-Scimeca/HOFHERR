'use client';

import { useEffect } from 'react';
import ActionButton from '@/components/ActionButton';
import ContactLink from '@/components/ContactLink';

/**
 * error.tsx — Catches runtime errors in any page (not layout).
 * Matches the visual language of not-found.tsx.
 */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
    useEffect(() => {
        console.error('[Hofherr Error Boundary]', error);

        const pathname = typeof window !== 'undefined' ? window.location.pathname : '';
        const fingerprint = `${pathname}::${(error?.message || '').slice(0, 100)}`;
        const storageKey = 'hofherr_err_reported_v1';

        try {
            if (window.sessionStorage.getItem(storageKey) === fingerprint) {
                return;
            }
            window.sessionStorage.setItem(storageKey, fingerprint);
        } catch {
            // ignore storage errors
        }

        const payload = {
            url: typeof window !== 'undefined' ? window.location.href : '',
            pathname,
            referrer: typeof document !== 'undefined' ? document.referrer : '',
            message: error?.message || 'Unknown runtime error',
            digest: error?.digest || '',
            stack: error?.stack || '',
            userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
            viewport: typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : '',
            screen: typeof window !== 'undefined' && window.screen ? `${window.screen.width}x${window.screen.height}` : '',
            language: typeof navigator !== 'undefined' ? navigator.language : '',
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
        };

        void fetch('/api/error-report', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            keepalive: true,
        })
            .then((res) => {
                if (!res.ok) {
                    console.warn('[Hofherr Error Boundary] Failed to send error alert:', res.status);
                }
            })
            .catch(() => {
                // never throw inside error boundary
            });
    }, [error]);

    return (
        <div className="notFoundPage">
            <div className="notFoundInner">
                <h1 className="notFoundHeadline">
                    We hit a<br />snag.
                </h1>

                <p className="notFoundSub">
                    Something unexpected happened while loading this page. Try again — if the problem persists, give us a call and we&apos;ll sort it out.
                </p>

                <div className="notFoundBtns">
                    <ActionButton variant="secondary" onClick={() => reset()}>
                        ↻ Try Again
                    </ActionButton>
                    <ActionButton href="/" variant="secondary">
                        ← Back to Home
                    </ActionButton>
                    <ActionButton href="/online-orders" variant="primary" fire>
                        Order Online
                    </ActionButton>
                </div>

                <div className="notFoundHours">
                    <span>Need help? Call us:</span>
                    <ContactLink kind="phone" />
                </div>
            </div>

            <div className="notFoundBigNum" aria-hidden>!</div>
        </div>
    );
}

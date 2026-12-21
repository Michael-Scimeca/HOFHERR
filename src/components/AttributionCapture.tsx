'use client';

import { useEffect } from 'react';
import { parseAttribution, persistFirstTouch } from '@/lib/attribution';

/**
 * Records the campaign that first brought someone to the site.
 *
 * Reads window.location directly rather than useSearchParams so this does not
 * force a Suspense boundary around the whole app shell. Runs once per mount;
 * persistFirstTouch is a no-op when a first touch is already stored.
 */
export default function AttributionCapture() {
    useEffect(() => {
        const attribution = parseAttribution(window.location.search, window.location.pathname);
        if (attribution) {
            persistFirstTouch(attribution);
        }
    }, []);

    return null;
}

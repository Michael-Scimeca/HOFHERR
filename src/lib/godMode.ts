/**
 * God Mode is allowed ONLY in local development, or on Netlify staging preview hosts
 * (*.netlify.app) when ALLOW_STAGING_GOD_MODE !== 'false'. It is strictly disabled on
 * the live production domain (hofherrmeatco.com) and any other custom domain.
 */
export function isGodModeAllowedForHost(host?: string | null): boolean {
    if (process.env.NODE_ENV !== 'production') return true;
    if (process.env.ALLOW_STAGING_GOD_MODE === 'false') return false;
    const h = (host || '').toLowerCase().split(':')[0].trim();
    if (h) {
        if (h.includes('hofherrmeatco.com')) return false;
        return h === 'localhost' || h === '127.0.0.1' || h.endsWith('.netlify.app');
    }
    const envUrl = (
        process.env.URL ||
        process.env.DEPLOY_PRIME_URL ||
        process.env.NEXT_PUBLIC_SITE_URL ||
        ''
    ).toLowerCase();
    if (envUrl.includes('hofherrmeatco.com')) return false;
    return envUrl.includes('.netlify.app') || envUrl.includes('localhost');
}

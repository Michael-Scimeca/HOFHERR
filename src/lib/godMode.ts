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

/**
 * True on Netlify staging hosts (*.netlify.app) where God Mode defaults ON for client preview
 * (strictly disabled on hofherrmeatco.com or when ALLOW_STAGING_GOD_MODE === 'false').
 */
export function isNetlifyStagingHost(host?: string | null): boolean {
    if (process.env.ALLOW_STAGING_GOD_MODE === 'false') return false;
    const h = (host || '').toLowerCase().split(':')[0].trim();
    if (h) {
        if (h.includes('hofherrmeatco.com')) return false;
        return h.endsWith('.netlify.app');
    }
    const envUrl = (
        process.env.URL ||
        process.env.DEPLOY_PRIME_URL ||
        process.env.NEXT_PUBLIC_SITE_URL ||
        ''
    ).toLowerCase();
    if (envUrl.includes('hofherrmeatco.com')) return false;
    return envUrl.includes('.netlify.app');
}

/**
 * Resolves whether God Mode is active for this request:
 * - Always false on production (hofherrmeatco.com).
 * - On *.netlify.app staging, automatically ON unless explicitly opted out via cookie `hofherr_god_mode=false`.
 * - On localhost, active when cookie `hofherr_god_mode=true`.
 */
export function isGodModeActive(host?: string | null, cookieValue?: string | null): boolean {
    if (!isGodModeAllowedForHost(host)) return false;
    if (cookieValue === 'false') return false;
    if (cookieValue === 'true') return true;
    return isNetlifyStagingHost(host);
}

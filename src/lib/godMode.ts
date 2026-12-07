/**
 * God Mode is allowed ONLY in local development or on Netlify staging preview hosts
 * (*.netlify.app), and is strictly disabled on the real live domain (hofherrmeatco.com).
 */
export function isGodModeAllowedForHost(host?: string | null): boolean {
    if (process.env.NODE_ENV !== 'production') return true;
    const h = (host || '').toLowerCase().split(':')[0].trim();
    if (h) {
        return h === 'localhost' || h === '127.0.0.1' || h.endsWith('.netlify.app');
    }
    const envUrl = (
        process.env.URL ||
        process.env.DEPLOY_PRIME_URL ||
        process.env.NEXT_PUBLIC_SITE_URL ||
        ''
    ).toLowerCase();
    return envUrl.includes('.netlify.app') || envUrl.includes('localhost');
}

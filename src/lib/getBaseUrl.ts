function isLocalhostOrigin(url: string): boolean {
    return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(url.trim());
}

/**
 * Resolves the canonical origin URL for the current environment — automatically
 * returning `http://localhost:2000` on local dev and `https://meat-hofherr.netlify.app`
 * (or the active custom domain / deploy preview) when hosted on Netlify.
 *
 * When a `Request` is passed (API routes), the incoming request host/proto takes
 * priority so links and redirects always match the exact origin the user is on.
 * In production, any accidentally copied `localhost` env var is ignored.
 */
export function getBaseUrl(req?: Request): string {
    const isProd = process.env.NODE_ENV === 'production';

    if (req) {
        const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
        const host = forwardedHost || req.headers.get('host')?.trim();
        if (host) {
            const isLocal =
                host.startsWith('localhost') ||
                host.startsWith('127.0.0.1') ||
                host.startsWith('[::1]');
            if (!isProd || !isLocal) {
                const forwardedProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
                const proto = forwardedProto || (isLocal ? 'http' : 'https');
                return `${proto}://${host}`.replace(/\/$/, '');
            }
        }
        try {
            const url = new URL(req.url);
            if (url.origin && url.origin !== 'null' && (!isProd || !isLocalhostOrigin(url.origin))) {
                return url.origin.replace(/\/$/, '');
            }
        } catch {
            // fall through to env vars
        }
    }

    const candidates = [
        process.env.NEXT_PUBLIC_SITE_URL,
        process.env.NEXT_PUBLIC_BASE_URL,
        process.env.URL,
        process.env.DEPLOY_PRIME_URL,
        process.env.AUTH_URL,
        process.env.NEXTAUTH_URL,
        process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
    ];

    for (const raw of candidates) {
        const trimmed = raw?.trim();
        if (!trimmed) continue;
        if (isProd && isLocalhostOrigin(trimmed)) continue;
        return trimmed.replace(/\/$/, '');
    }

    return isProd
        ? 'https://meat-hofherr.netlify.app'
        : 'http://localhost:2000';
}


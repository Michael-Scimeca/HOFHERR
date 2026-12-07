import { auth } from '@/auth';
import { isGodModeAllowedForHost } from '@/lib/godMode';

const INTERNAL_PROTECTED_PREFIXES = [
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
] as const;

function isProtectedPath(pathname: string): boolean {
  return INTERNAL_PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export default auth((req) => {
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  const isGodMode =
    isGodModeAllowedForHost(host) &&
    req.cookies.get('hofherr_god_mode')?.value === 'true';
  const isLoggedIn = !!req.auth;
  const isAdmin = req.auth?.user?.isAdmin || isGodMode;
  const path = req.nextUrl.pathname;
  const isLoginPage = path === '/admin/login';

  if (isProtectedPath(path) && !isLoginPage) {
    if ((!isLoggedIn && !isGodMode) || !isAdmin) {
      const loginUrl = new URL('/admin/login', req.nextUrl);
      loginUrl.searchParams.set('callbackUrl', `${path}${req.nextUrl.search}`);
      return Response.redirect(loginUrl);
    }
  }
});

export const config = {
  matcher: [
    '/admin/:path*',
    '/admin-dashboard/:path*',
    '/admin-dashbaord/:path*',
    '/product-identity/:path*',
    '/pitch-deck/:path*',
    '/costs/:path*',
    '/sales-psychology/:path*',
    '/launch-checklist/:path*',
    '/design-system/:path*',
    '/customer-onboarding/:path*',
    '/sitemap-page/:path*',
    '/checkout-details/:path*',
    '/buy-test/:path*',
    '/cart-rail-lab/:path*',
    '/fire-test/:path*',
    '/google-preview/:path*',
    '/order-tracker-test/:path*',
  ],
};

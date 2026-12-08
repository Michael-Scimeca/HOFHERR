import { cookies, headers } from 'next/headers';
import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { adminClient } from '@/sanity/adminClient';
import { CUSTOMER_BY_EMAIL_QUERY } from '@/sanity/queries';
import { isGodModeActive } from '@/lib/godMode';

export default async function DashboardIndexRedirectPage({
    searchParams,
}: {
    searchParams: Promise<{ verified?: string }>;
}) {
    const resolvedSearchParams = await searchParams;
    const verifiedSuffix = resolvedSearchParams?.verified === '1' ? '?verified=1' : '';
    const [session, cookieStore, hdrs] = await Promise.all([auth(), cookies(), headers()]);
    const host = hdrs.get('x-forwarded-host') || hdrs.get('host');
    const isGodMode = isGodModeActive(host, cookieStore.get('hofherr_god_mode')?.value);

    // If an admin navigates to /dashboard, redirect them to their admin dashboard
    if (session?.user?.isAdmin) {
        const adminEmail = (session.user.email || 'admin@hofherrmeats.com').toLowerCase().trim();
        const adminCustomer = await adminClient.fetch(CUSTOMER_BY_EMAIL_QUERY, { email: adminEmail }).catch(() => null);
        const adminUsername = adminCustomer?.username || 'admin';
        redirect(`/admin-dashboard/${encodeURIComponent(adminUsername)}${verifiedSuffix}`);
    }

    if ((!session || !session.user?.email) && !isGodMode) {
        redirect('/login');
    }

    const email = (session?.user?.email || 'mikeyscimeca@gmail.com').toLowerCase().trim();
    const customerRecord = await adminClient.fetch(CUSTOMER_BY_EMAIL_QUERY, { email }).catch(() => null);

    const username = customerRecord?.username || (email ? email.split('@')[0].toLowerCase().replace(/[^a-z0-9_-]/g, '') : 'michaelscimeca');

    redirect(`/dashboard/${encodeURIComponent(username)}${verifiedSuffix}`);
}

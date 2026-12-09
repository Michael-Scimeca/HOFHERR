import { cookies, headers } from 'next/headers';
import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { client } from '@/sanity/client';
import { CUSTOMER_BY_EMAIL_QUERY } from '@/sanity/queries';
import { isGodModeActive } from '@/lib/godMode';

const BUILTIN_ADMIN_USERNAMES: Record<string, string> = {
    'admin@hofherrmeats.com': 'admin',
    'butcher@hofherrmeats.com': 'butcher',
    'depot@hofherrmeats.com': 'depot',
    'godmode@hofherrmeats.com': 'admin',
};

export default async function AdminRedirectPage({
    searchParams,
}: {
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
    const [session, cookieStore, hdrs, sp] = await Promise.all([auth(), cookies(), headers(), searchParams]);
    const host = hdrs.get('x-forwarded-host') || hdrs.get('host');
    const isGodMode = isGodModeActive(host, cookieStore.get('hofherr_god_mode')?.value);

    if ((!session || !session.user) && !isGodMode) {
        redirect('/admin/login');
    }

    const email = (session?.user?.email || 'admin@hofherrmeats.com').toLowerCase().trim();
    let username = BUILTIN_ADMIN_USERNAMES[email] ?? '';

    if (!username && email) {
        if (email.endsWith('@staff.hofherrmeatco.com')) {
            username = email.split('@')[0].toLowerCase().replace(/[^a-z0-9_-]/g, '');
        } else {
            const customer = await client.fetch(CUSTOMER_BY_EMAIL_QUERY, { email }).catch(() => null);
            if (customer?.username) {
                username = customer.username;
            } else if (email.includes('@')) {
                username = email.split('@')[0].toLowerCase().replace(/[^a-z0-9_-]/g, '');
            }
        }
    }

    const query = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
        if (typeof v === 'string' && v) query.set(k, v);
    }
    const qs = query.toString();
    redirect(`/admin-dashboard/${encodeURIComponent(username || 'admin')}${qs ? `?${qs}` : ''}`);
}

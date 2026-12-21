import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { adminClient } from '@/sanity/adminClient';
import AdminDashboardClient, { type AdminInitialData } from '@/app/admin/AdminDashboardClient';
import { getClockedInStaffActor } from '@/lib/adminAudit';
import { isGodModeActive } from '@/lib/godMode';

export const metadata: Metadata = {
    title: 'Admin Console | Hofherr Meat Co.',
    description: 'Hofherr Meat Co. Butcher Block Command Center, Live Queues & Store Operations',
    robots: { index: false, follow: false },
};

interface Props {
    params: Promise<{ username: string }>;
}

export default async function AdminDashboardUserPage({ params }: Props) {
    const [{ username }, session, cookieStore, hdrs] = await Promise.all([
        params,
        auth(),
        cookies(),
        headers(),
    ]);
    const host = hdrs.get('x-forwarded-host') || hdrs.get('host');
    const isGodMode = isGodModeActive(host, cookieStore.get('hofherr_god_mode')?.value);

    if ((!session?.user || !session.user.isAdmin) && !isGodMode) {
        redirect('/admin/login');
    }

    const [orders, products, restocks, users, activeOperator] = await Promise.all([
        adminClient
            .fetch<AdminInitialData['orders']>(
                `*[_type == "order"] | order(createdAt desc) {
                    _id,
                    orderNumber,
                    customer->{name, email, phone},
                    items,
                    total,
                    status,
                    createdAt,
                    pickupTime,
                    metadata,
                    noShow,
                    stripeSessionId,
                    consent,
                    balancePayment,
                    weighedData,
                    refunds,
                    source,
                    attribution,
                    subtotalCents,
                    taxCents,
                    taxBreakdown,
                    walkIn{tender,cashTenderedCents,changeCents}
                }`
            )
            .catch(() => []),
        adminClient
            .fetch<AdminInitialData['products']>(`*[_type == "product"] { _id, name, category->{name} }`)
            .catch(() => []),
        adminClient
            .fetch<AdminInitialData['restocks']>(`*[_type == "restockRequest"] | order(createdAt desc)`)
            .catch(() => []),
        adminClient
            .fetch<AdminInitialData['users']>(
                `*[_type == "customer"] | order(_createdAt desc) [0..99] {
                    _id,
                    name,
                    email,
                    phone,
                    "isAdmin": coalesce(isAdmin, false),
                    "hasPassword": defined(password),
                    "newsletter": coalesce(newsletter, false),
                    "marketingEmailOptOut": coalesce(marketingEmailOptOut, false),
                    favoriteCut,
                    "orderCount": count(*[_type == "order" && customer._ref == ^._id]),
                    "createdAt": _createdAt,
                    address
                }`
            )
            .catch(() => []),
        getClockedInStaffActor(),
    ]);

    const initialData: AdminInitialData = {
        orders: Array.isArray(orders) ? orders : [],
        products: Array.isArray(products) ? products : [],
        restocks: Array.isArray(restocks) ? restocks : [],
        users: Array.isArray(users) ? users : [],
        activeOperator: activeOperator ?? undefined,
    };

    return (
        <Suspense fallback={<div className="route-loading" aria-busy="true" />}>
            <AdminDashboardClient username={username} initialData={initialData} />
        </Suspense>
    );
}

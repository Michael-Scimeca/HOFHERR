import { Suspense } from 'react';
import type { Metadata } from 'next';
import StaffSignupClient from './StaffSignupClient';

export const metadata: Metadata = {
    title: 'Employee Sign-Up | Hofherr Meat Co.',
    description: 'Hofherr Meat Co. staff onboarding with email & SMS verification.',
    robots: { index: false, follow: false },
};

export default function StaffSignupPage() {
    return (
        <Suspense fallback={<div className="route-loading" aria-busy="true" />}>
            <StaffSignupClient />
        </Suspense>
    );
}

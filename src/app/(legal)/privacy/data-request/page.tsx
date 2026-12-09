import type { Metadata } from 'next';
import PageHero from '@/components/PageHero';
import DataRequestClient from './DataRequestClient';

export const metadata: Metadata = {
    title: 'Download or Delete Your Data | Hofherr Meat Co.',
    description:
        'Verify your mobile number by 6-digit text code to download a copy of your Hofherr Meat Co. order history or remove your personal contact details.',
    robots: { index: false, follow: false },
};

export default function PrivacyDataRequestPage() {
    return (
        <main>
            <PageHero
                title={
                    <>
                        Your Data, <em>Your Call</em>
                    </>
                }
                lead="Verify your mobile number with a one-time 6-digit text code to download a copy of your order history or remove your name, phone, and email from our records."
            />
            <DataRequestClient />
        </main>
    );
}

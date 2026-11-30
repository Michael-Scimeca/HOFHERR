import type { Metadata } from 'next';
import CostsClient from './CostsClient';

export const metadata: Metadata = {
    title: 'Hosting & Operating Costs | Hofherr Meat Co.',
    description:
        'Transparent breakdown of ongoing hosting, Resend email, Pay at Store & Helcim online payment processing, and optional SMS/add-on costs for Hofherr Meat Co.',
    robots: {
        index: false,
        follow: false,
    },
};

export default function CostsPage() {
    return <CostsClient />;
}


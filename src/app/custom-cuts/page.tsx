import type { Metadata } from 'next';
import CustomCutsClient from './CustomCutsClient';

export const metadata: Metadata = {
    title: 'Custom Cuts & Wholesale House Accounts | Hofherr Meat Co.',
    description:
        'Request custom-thickness steaks, dry-aged primals, and tied holiday roasts, or open a restaurant/caterer wholesale house account with Hofherr Meat Co. in Northfield, IL.',
    alternates: { canonical: 'https://hofherrmeatco.com/custom-cuts' },
};

export default function CustomCutsPage() {
    return <CustomCutsClient />;
}


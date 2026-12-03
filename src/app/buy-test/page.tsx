import type { Metadata } from 'next';
import BuyTestClient from './BuyTestClient';

export const metadata: Metadata = {
    title: 'Deposit Checkout Test | Hofherr Meat Co.',
    description: 'Prototype of deposit-now, pay-by-the-scale-later online ordering.',
    robots: { index: false, follow: false },
};

export default function BuyTestPage() {
    return <BuyTestClient />;
}

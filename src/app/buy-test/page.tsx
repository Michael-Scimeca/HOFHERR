import type { Metadata } from 'next';
import { OnlineOrdersView } from '../online-orders/page';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
    title: 'Order Online (Test Run) | Hofherr Meat Co.',
    description: 'Live Hofherr Meat Co. online ordering storefront with interactive Quick Buy & Sign Up test run.',
    robots: { index: false, follow: false },
};

export default function BuyTestPage() {
    return <OnlineOrdersView testRunMode />;
}

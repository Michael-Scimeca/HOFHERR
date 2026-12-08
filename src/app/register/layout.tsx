import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Create Account | Hofherr Meat Co.',
    description: 'Join the Hofherr Meat Co. Butcher Guild for faster online pickup ordering, saved cuts, and holiday roast access.',
};

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
    return children;
}

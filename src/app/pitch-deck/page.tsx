import type { Metadata } from 'next';
import PitchDeckClient from './PitchDeckClient';

export const metadata: Metadata = {
    title: 'Strategic Growth Pitch Deck | Hofherr Meat Co.',
    description: 'Internal review audit and strategic growth deck for Hofherr Meat Co.',
    robots: { index: false, follow: false },
};

export default function PitchDeckPage() {
    return <PitchDeckClient />;
}

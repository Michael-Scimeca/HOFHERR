'use client';

import { useRouter } from 'next/navigation';
import { useCallback } from 'react';
import RecipeCard from '../RecipeCard';
import type { OccasionId, Recipe } from '../recipes';

type Props = {
    recipe: Recipe;
    /** YYYY-MM-DD from the server, so pickup dates match on both sides. */
    today: string;
};

/**
 * Renders a single recipe as its own page. RecipeCard is built for the accordion on
 * /recipes, so this supplies the always-open state and sends occasion clicks back to
 * the browser rather than toggling anything here.
 */
export default function RecipeDetailClient({ recipe, today }: Props) {
    const router = useRouter();

    const handlePickOccasion = useCallback(
        (id: OccasionId) => {
            router.push(`/recipes?occasion=${encodeURIComponent(id)}`);
        },
        [router]
    );

    const noop = useCallback(() => {}, []);

    return (
        <RecipeCard
            recipe={recipe}
            today={today}
            onPickOccasion={handlePickOccasion}
            open
            onToggle={noop}
            standalone
        />
    );
}

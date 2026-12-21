import { scaleIngredient } from '../scale';
import type { Recipe } from '../recipes';

/* "1 hr 20 min" → "PT1H20M". Anything after a comma ("10 min, plus 1 hr salting")
 * is resting/marinating prose rather than active time, so it is ignored. */
export function toIsoDuration(raw?: string): string | undefined {
    if (!raw) return undefined;
    const head = raw.split(',')[0];
    const hours = head.match(/(\d+)\s*hr/i);
    const minutes = head.match(/(\d+)\s*min/i);
    if (!hours && !minutes) return undefined;
    const h = hours ? Number(hours[1]) : 0;
    const m = minutes ? Number(minutes[1]) : 0;
    return `PT${h ? `${h}H` : ''}${m ? `${m}M` : ''}` || undefined;
}

/* "4 to 6" → "4 to 6 servings"; "12, about 5 cups" → "12 servings" */
export function toRecipeYield(serves: string): string {
    const head = serves.split(',')[0].trim();
    return /serv|portion|people/i.test(head) ? head : `${head} servings`;
}

const SITE = 'https://hofherrmeatco.com';

export function buildRecipeJsonLd(r: Recipe) {
    const ingredients = [
        ...r.buy.map(b => `${b.baseAmount} ${b.unit === 'lb' ? 'lb' : 'x'} ${b.name}`),
        ...r.ingredients.map(line => scaleIngredient(line, 1)),
        ...(r.extraIngredients?.items.map(line => scaleIngredient(line, 1)) ?? []),
    ];

    return {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'Recipe',
                '@id': `${SITE}/recipes/${r.slug}#recipe`,
                name: r.title,
                url: `${SITE}/recipes/${r.slug}`,
                description: r.intro,
                ...(r.image ? { image: [`${SITE}${r.image}`] } : {}),
                author: { '@id': `${SITE}/#organization` },
                publisher: { '@id': `${SITE}/#organization` },
                recipeYield: toRecipeYield(r.serves),
                recipeCategory: r.perfectFor,
                recipeCuisine: 'American',
                keywords: [r.cut, r.title, 'Hofherr Meat Co.', 'Northfield butcher'].join(', '),
                prepTime: toIsoDuration(r.prep),
                cookTime: toIsoDuration(r.cook),
                totalTime: toIsoDuration(r.total),
                recipeIngredient: ingredients,
                recipeInstructions: r.steps.map((step, i) => ({
                    '@type': 'HowToStep',
                    position: i + 1,
                    text: step,
                })),
                tool: r.tools.map(name => ({ '@type': 'HowToTool', name })),
                ...(r.note ? { comment: { '@type': 'Comment', text: r.note } } : {}),
                isPartOf: { '@id': `${SITE}/#website` },
            },
            {
                '@type': 'BreadcrumbList',
                '@id': `${SITE}/recipes/${r.slug}#breadcrumbs`,
                itemListElement: [
                    { '@type': 'ListItem', position: 1, name: 'Home', item: SITE },
                    { '@type': 'ListItem', position: 2, name: "Butcher's Cut Recipes", item: `${SITE}/recipes` },
                    { '@type': 'ListItem', position: 3, name: r.title },
                ],
            },
        ],
    };
}

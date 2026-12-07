/**
 * Hofherr Meat Co. — FDA Big 9 Allergens & House-Made Ingredient Disclosures.
 *
 * Used on:
 *  1. Storefront menu cards (`/online-orders`) so customers see allergens before adding to cart.
 *  2. 4"×2.6" package labels printed from Pickup & Pay (`WeighAtPickupPanel`).
 *
 * Sanity CMS `product.ingredients` and `product.allergens` always override the defaults below.
 */

export const FDA_BIG_9_ALLERGENS = [
    'Milk',
    'Eggs',
    'Fish',
    'Shellfish',
    'Tree Nuts',
    'Peanuts',
    'Wheat',
    'Soy',
    'Sesame',
] as const;

export type MajorAllergen = (typeof FDA_BIG_9_ALLERGENS)[number];

export interface ProductFoodSafety {
    ingredients?: string;
    allergens: string[];
}

interface DefaultRule {
    pattern: RegExp;
    ingredients: string;
    allergens: MajorAllergen[];
}

const HOUSE_DEFAULTS: DefaultRule[] = [
    {
        pattern: /sweet\s+italian\s+sausage/i,
        ingredients: 'Pork, water, kosher salt, fennel seed, black pepper, garlic, natural pork casing.',
        allergens: [],
    },
    {
        pattern: /hot\s+italian\s+sausage/i,
        ingredients: 'Pork, water, kosher salt, crushed red pepper, paprika, fennel seed, garlic, natural pork casing.',
        allergens: [],
    },
    {
        pattern: /bratwurst|beer\s+brat/i,
        ingredients: 'Pork, veal/beef, water, nonfat dry milk, kosher salt, white pepper, nutmeg, ginger, natural casing.',
        allergens: ['Milk'],
    },
    {
        pattern: /chorizo/i,
        ingredients: 'Pork, vinegar, ancho & guajillo chiles, garlic, oregano, cumin, kosher salt, paprika.',
        allergens: [],
    },
    {
        pattern: /breakfast\s+sausage|maple\s+sausage/i,
        ingredients: 'Pork, kosher salt, sage, black pepper, brown sugar, thyme, nutmeg.',
        allergens: [],
    },
    {
        pattern: /andouille|kielbasa|polish\s+sausage|smoked\s+sausage|cheddar\s+sausage|jalape[nñ]o\s+cheddar/i,
        ingredients: 'Pork, beef, water, kosher salt, garlic, paprika, black pepper, spices (cheddar varieties contain cultured milk).',
        allergens: [],
    },
    {
        pattern: /compound\s+butter|garlic\s+butter|herb\s+butter/i,
        ingredients: 'Cultured sweet cream butter (pasteurized cream, salt), roasted garlic, fresh herbs, black pepper.',
        allergens: ['Milk'],
    },
    {
        pattern: /giardiniera/i,
        ingredients: 'Sport peppers, celery, carrots, cauliflower, green olives, soybean oil, olive oil, vinegar, garlic, oregano, spices.',
        allergens: ['Soy'],
    },
    {
        pattern: /uncle\s+dougie|rub\b|seasoning/i,
        ingredients: 'Kosher salt, coarse black pepper, granulated garlic, onion powder, smoked paprika, brown sugar, spices.',
        allergens: [],
    },
    {
        pattern: /rotisserie\s+chicken/i,
        ingredients: 'Pasture-raised whole chicken, kosher salt, black pepper, garlic, lemon, rosemary, thyme, olive oil.',
        allergens: [],
    },
    {
        pattern: /italian\s+beef/i,
        ingredients: 'Slow-roasted USDA beef, beef jus (beef stock, garlic, oregano, basil, black pepper, bell pepper, soy-based seasoning).',
        allergens: ['Soy'],
    },
    {
        pattern: /pot\s+pie/i,
        ingredients: 'Poultry/beef, carrots, peas, celery, onion, cream, butter, enriched wheat flour, egg wash, herbs, salt, pepper.',
        allergens: ['Wheat', 'Milk', 'Eggs'],
    },
    {
        pattern: /mac\s*(?:&|and)\s*cheese/i,
        ingredients: 'Enriched wheat pasta, aged cheddar, Gruyère, whole milk, heavy cream, butter, wheat flour, mustard powder, salt.',
        allergens: ['Wheat', 'Milk'],
    },
    {
        pattern: /meatball/i,
        ingredients: 'Beef, pork, breadcrumbs (wheat), whole milk, eggs, Parmigiano-Reggiano (milk), garlic, parsley, salt, pepper.',
        allergens: ['Wheat', 'Milk', 'Eggs'],
    },
    {
        pattern: /chicken\s+salad|tuna\s+salad|potato\s+salad|coleslaw|slaw/i,
        ingredients: 'Prepared with mayonnaise (soybean oil, eggs, vinegar), celery, herbs, mustard, kosher salt, black pepper.',
        allergens: ['Eggs', 'Soy'],
    },
    {
        pattern: /teriyaki|soy\s+glaze|bulgogi|korean/i,
        ingredients: 'Soy sauce (water, wheat, soybeans, salt), brown sugar, garlic, ginger, sesame oil.',
        allergens: ['Soy', 'Wheat', 'Sesame'],
    },
];

/**
 * Resolve ingredient & FDA Big 9 allergen info for a product.
 * Prefers explicit Sanity CMS fields; falls back to Hofherr house-made defaults when matched.
 */
export function getProductFoodSafety(
    name: string,
    customIngredients?: string | null,
    customAllergens?: string[] | null
): ProductFoodSafety {
    const cleanedCustomIng = typeof customIngredients === 'string' ? customIngredients.trim() : '';
    const cleanedCustomAll = Array.isArray(customAllergens)
        ? customAllergens.map(a => String(a).trim()).filter(Boolean)
        : [];

    if (cleanedCustomIng || cleanedCustomAll.length > 0) {
        return {
            ingredients: cleanedCustomIng || undefined,
            allergens: cleanedCustomAll,
        };
    }

    const matched = HOUSE_DEFAULTS.find(rule => rule.pattern.test(name));
    if (matched) {
        const allergens = [...matched.allergens];
        if (/cheddar|parmesan|cheese|cream|butter/i.test(name) && !allergens.includes('Milk')) {
            allergens.push('Milk');
        }
        return {
            ingredients: matched.ingredients,
            allergens,
        };
    }

    return { allergens: [] };
}

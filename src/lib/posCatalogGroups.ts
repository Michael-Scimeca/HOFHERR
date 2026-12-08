import { DEPOT_CATEGORIES, MAIN_CATEGORIES, type FallbackCategory } from '@/app/online-orders/fallbackCatalogData';

export interface PosQuickItem {
    name: string;
    price: string;
    icon: string;
}

export interface PosQuickGroup {
    id: string;
    label: string;
    icon: string;
    items: PosQuickItem[];
}

function getBuyableItemsFromCategories(
    categories: FallbackCategory[],
    overrideIcon?: (name: string, categoryIcon: string) => string
): PosQuickGroup[] {
    return categories
        .map(c => {
            const fallbackIcon = c.icon || '/icons/pantry.png';
            const items: PosQuickItem[] = c.items
                .filter(i => i.inStock !== false && typeof i.price === 'string' && /\d/.test(i.price))
                .map(i => ({
                    name: i.name,
                    price: i.price as string,
                    icon: overrideIcon ? overrideIcon(i.name, fallbackIcon) : fallbackIcon,
                }));
            return {
                id: c.id,
                label: c.label,
                icon: fallbackIcon,
                items,
            };
        })
        .filter(g => g.items.length > 0);
}

function deduplicateItems(groups: PosQuickGroup[]): PosQuickItem[] {
    const seen = new Set<string>();
    const all: PosQuickItem[] = [];
    for (const g of groups) {
        for (const item of g.items) {
            const key = item.name.toLowerCase();
            if (seen.has(key)) continue;
            seen.add(key);
            all.push(item);
        }
    }
    return all;
}

function resolveButcherItemIcon(name: string, categoryIcon: string): string {
    const n = name.toLowerCase();
    if (n.includes('boneless ribeye')) return '/icons/boneless.png';
    if (n.includes('bone-in ribeye')) return '/icons/bonein.png';
    if (n.includes('skirt')) return '/icons/grilltonight.png';
    if (n.includes('burger') || n.includes('ground')) return '/icons/groundfresh.png';
    if (n.includes('bacon') || n.includes('smoked')) return '/icons/smoked.png';
    return categoryIcon;
}

export const BUTCHER_POPULAR_ITEMS: PosQuickItem[] = [
    { name: 'Boneless Ribeye', price: '$40.99/lb', icon: '/icons/boneless.png' },
    { name: 'New York Strip', price: '$42.99/lb', icon: '/icons/cow.png' },
    { name: 'Filet Mignon', price: '$46.99/lb', icon: '/icons/cow.png' },
    { name: 'Marinated Skirt Steak', price: '$30.99/lb', icon: '/icons/grilltonight.png' },
    { name: 'Sirloin Burger', price: '$11.99/lb', icon: '/icons/groundfresh.png' },
    { name: 'Ground Sirloin', price: '$10.99/lb', icon: '/icons/groundfresh.png' },
    { name: 'Bacon', price: '$14.99/lb', icon: '/icons/smoked.png' },
    { name: 'House Bratwurst', price: '$8.99/lb', icon: '/icons/suage.png' },
    { name: 'Boneless Skinless Chicken Breast', price: '$9.99/lb', icon: '/icons/chicken.png' },
    { name: 'Bone-In Ribeye', price: '$38.99/lb', icon: '/icons/bonein.png' },
    { name: 'Berkshire Bone-In Pork Chop', price: '$12.99/lb', icon: '/icons/pig.png' },
    { name: 'Beef Stock', price: '$10.99', icon: '/icons/stocksoup.png' },
];

const BUTCHER_CATEGORY_GROUPS = getBuyableItemsFromCategories(MAIN_CATEGORIES, resolveButcherItemIcon);
const BUTCHER_ALL_ITEMS = deduplicateItems(BUTCHER_CATEGORY_GROUPS);

export const BUTCHER_QUICK_GROUPS: PosQuickGroup[] = [
    { id: 'popular', label: 'Most Common', icon: '/images/pos-icons/most-common.png', items: BUTCHER_POPULAR_ITEMS },
    { id: 'all', label: `All Items (${BUTCHER_ALL_ITEMS.length})`, icon: '/icons/cow.png', items: BUTCHER_ALL_ITEMS },
    ...BUTCHER_CATEGORY_GROUPS,
];

export const DEPOT_POPULAR_ITEMS: PosQuickItem[] = [
    { name: 'Italian Beef Sandwich', price: '$14.99', icon: '/images/pos-icons/italian-beef.png' },
    { name: 'Rotisserie Chicken', price: '$22.99', icon: '/icons/grabgo.png' },
    { name: 'Sparrow Coffee 16oz', price: '$3.91', icon: '/icons/hotbeverage.png' },
    { name: 'Sparrow Coffee 10oz', price: '$3.42', icon: '/icons/hotbeverage.png' },
    { name: 'Croissant', price: '$4.00', icon: '/icons/pastries.png' },
    { name: 'Almond Croissant', price: '$7.00', icon: '/icons/pastries.png' },
    { name: 'Apple Fritter', price: '$6.00', icon: '/icons/pastries.png' },
    { name: 'Chicken Tortilla Soup', price: '$16.99', icon: '/icons/stocksoup.png' },
    { name: 'Posole Rojo', price: '$14.99', icon: '/icons/stocksoup.png' },
    { name: 'Pulled Pork', price: '$14.99', icon: '/icons/prepared.png' },
    { name: 'Kouign-Amann', price: '$5.00', icon: '/icons/pastries.png' },
    { name: 'Hot Chocolate', price: '$3.50', icon: '/icons/hotbeverage.png' },
];

const DEPOT_CATEGORY_GROUPS = getBuyableItemsFromCategories(DEPOT_CATEGORIES, (name, categoryIcon) =>
    name === 'Italian Beef Sandwich' ? '/images/pos-icons/italian-beef.png' : categoryIcon
);
const DEPOT_ALL_ITEMS = deduplicateItems(DEPOT_CATEGORY_GROUPS);

export const DEPOT_QUICK_GROUPS: PosQuickGroup[] = [
    { id: 'popular', label: 'Most Common', icon: '/images/pos-icons/most-common.png', items: DEPOT_POPULAR_ITEMS },
    { id: 'all', label: `All Items (${DEPOT_ALL_ITEMS.length})`, icon: '/icons/depot-pin.png', items: DEPOT_ALL_ITEMS },
    ...DEPOT_CATEGORY_GROUPS,
];

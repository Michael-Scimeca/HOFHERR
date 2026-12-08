import { defineField, defineType } from 'sanity';

export const productType = defineType({
    name: 'product',
    title: 'Product',
    type: 'document',
    groups: [
        { name: 'basic', title: 'Basic Info', default: true },
        { name: 'pricing', title: 'Pricing' },
        { name: 'inventory', title: 'Inventory' },
        { name: 'media', title: 'Media' },
        { name: 'details', title: 'Details' },
        { name: 'organization', title: 'Organization' },
    ],
    fields: [
        /* ── Basic Info ───────────────────────────────────────────────── */
        defineField({
            name: 'name',
            title: 'Name',
            type: 'string',
            group: 'basic',
            validation: (r) => r.required(),
        }),
        defineField({
            name: 'sku',
            title: 'SKU',
            type: 'string',
            group: 'basic',
            description: 'Unique product identifier (e.g. HMC-BEEF-001).',
        }),
        defineField({
            name: 'description',
            title: 'Short Description',
            type: 'text',
            group: 'basic',
            rows: 2,
        }),
        defineField({
            name: 'ingredients',
            title: 'Ingredients Statement',
            type: 'text',
            group: 'details',
            rows: 3,
            description:
                'Full ingredient list for house-made sausages, rubs, giardiniera, and prepared foods. Displayed on the menu and printed on 4"×2.6" package labels.',
        }),
        defineField({
            name: 'allergens',
            title: 'Contains Allergens (FDA Big 9)',
            type: 'array',
            group: 'details',
            of: [{ type: 'string' }],
            options: {
                list: [
                    { title: 'Milk', value: 'Milk' },
                    { title: 'Eggs', value: 'Eggs' },
                    { title: 'Fish', value: 'Fish' },
                    { title: 'Shellfish', value: 'Shellfish' },
                    { title: 'Tree Nuts', value: 'Tree Nuts' },
                    { title: 'Peanuts', value: 'Peanuts' },
                    { title: 'Wheat', value: 'Wheat' },
                    { title: 'Soy', value: 'Soy' },
                    { title: 'Sesame', value: 'Sesame' },
                ],
                layout: 'grid',
            },
            description: 'Checked allergens print in bold CONTAINS declarations on both the menu and package labels.',
        }),

        /* ── Pricing ──────────────────────────────────────────────────── */
        defineField({
            name: 'price',
            title: 'Regular Price',
            type: 'string',
            group: 'pricing',
            description: 'Display price (e.g. "$24.99/lb", "$12.99 ea", "Market Price").',
            validation: (r) => r.required(),
        }),
        defineField({
            name: 'salePrice',
            title: 'Sale Price',
            type: 'string',
            group: 'pricing',
            description: 'Optional promotional price. Leave blank for no sale.',
        }),
        defineField({
            name: 'taxCategory',
            title: 'Sales Tax Category',
            type: 'string',
            group: 'pricing',
            description:
                'Illinois taxes groceries and prepared food at very different rates. GROCERY (low rate): raw meat, deli by weight, cold/frozen prepared food, take-home bakery, produce, dairy, pantry. PREPARED / OTHER (high rate): anything sold hot, made-to-order sandwiches, coffee and prepared drinks, soft drinks, candy, catering, merchandise. Leave blank to let the website decide from the product name.',
            options: {
                list: [
                    { title: 'Grocery (low rate)', value: 'grocery' },
                    { title: 'Prepared / hot food, drinks, candy, catering, merchandise (high rate)', value: 'general' },
                ],
                layout: 'radio',
            },
        }),
        defineField({
            name: 'unit',
            title: 'Pricing Unit',
            type: 'string',
            group: 'pricing',
            options: {
                list: [
                    { title: 'Per Pound (/lb)', value: 'lb' },
                    { title: 'Each (ea)', value: 'ea' },
                    { title: 'Per Pack', value: 'pack' },
                    { title: 'Flat Price', value: 'flat' },
                    { title: 'Call for Quote', value: 'call' },
                ],
            },
            description: 'How this product is priced.',
        }),
        defineField({
            name: 'weight',
            title: 'Weight (lbs)',
            type: 'number',
            group: 'pricing',
            description: 'Approximate weight per unit, in pounds.',
        }),

        /* ── Inventory ────────────────────────────────────────────────── */
        defineField({
            name: 'stockStatus',
            title: 'Stock Status',
            type: 'string',
            group: 'inventory',
            options: {
                list: [
                    { title: '✅ In Stock', value: 'in-stock' },
                    { title: '🔥 Low Stock — Almost Gone', value: 'low-stock' },
                    { title: '🔴 Out of Stock', value: 'out-of-stock' },
                    { title: '📦 Pre-Order', value: 'pre-order' },
                    { title: '🌿 Seasonal — Limited', value: 'seasonal' },
                ],
                layout: 'dropdown',
            },
            initialValue: 'in-stock',
            validation: (r) => r.required(),
        }),
        defineField({
            name: 'stockQuantity',
            title: 'Stock Quantity',
            type: 'number',
            group: 'inventory',
            description: 'Approximate units available.',
            initialValue: 5,
            options: {
                list: Array.from({ length: 21 }, (_, i) => ({ title: `${i}`, value: i })),
            },
        }),
        defineField({
            name: 'prepTimeMinutes',
            title: 'Item Prep Time (Minutes)',
            type: 'number',
            group: 'inventory',
            description:
                'Optional item-level advance prep time in minutes (overrides the store minimum lead time when longer). E.g. 60 = 1 hr, 120 = 2 hrs, 1440 = 24 hrs, 2880 = 48 hrs.',
            options: {
                list: [
                    { title: 'Store Default (30 min)', value: 30 },
                    { title: '45 minutes', value: 45 },
                    { title: '1 hour (60 min)', value: 60 },
                    { title: '1.5 hours (90 min)', value: 90 },
                    { title: '2 hours (120 min)', value: 120 },
                    { title: '4 hours (240 min)', value: 240 },
                    { title: '24 hours advance prep (1440 min)', value: 1440 },
                    { title: '48 hours advance prep (2880 min)', value: 2880 },
                ],
            },
        }),
        defineField({
            name: 'hiddenFromShop',
            title: 'Hidden from Shop',
            type: 'boolean',
            group: 'inventory',
            description: 'When enabled, this product will not appear on the online ordering page.',
            initialValue: false,
        }),
        defineField({
            name: 'adminNotes',
            title: 'Admin Notes',
            type: 'text',
            group: 'inventory',
            description: 'Internal notes visible only on the inventory dashboard (e.g. supplier info, restock dates).',
            rows: 2,
        }),
        defineField({
            name: 'expiryDate',
            title: 'Expiry Date',
            type: 'date',
            group: 'inventory',
            description: 'Optional expiry/use-by date for perishable products. Visible on the inventory dashboard.',
            options: {
                dateFormat: 'YYYY-MM-DD',
            },
        }),
        defineField({
            name: 'category',
            title: 'Category',
            type: 'reference',
            group: 'inventory',
            to: [{ type: 'category' }],
            validation: (r) => r.required(),
        }),

        /* ── Media ────────────────────────────────────────────────────── */
        defineField({
            name: 'image',
            title: 'Product Image',
            type: 'image',
            group: 'media',
            options: { hotspot: true },
            description: 'Main product photo.',
        }),
        defineField({
            name: 'gallery',
            title: 'Gallery Images',
            type: 'array',
            group: 'media',
            of: [{ type: 'image', options: { hotspot: true } }],
            description: 'Additional product photos.',
        }),

        /* ── Details ──────────────────────────────────────────────────── */
        defineField({
            name: 'origin',
            title: 'Origin / Source',
            type: 'string',
            group: 'details',
            description: 'e.g. "Local Farm, IL", "USDA Certified", "Australian Wagyu".',
        }),
        defineField({
            name: 'grade',
            title: 'Grade',
            type: 'string',
            group: 'details',
            options: {
                list: [
                    { title: 'USDA Prime', value: 'prime' },
                    { title: 'USDA Choice', value: 'choice' },
                    { title: 'USDA Select', value: 'select' },
                    { title: 'Wagyu', value: 'wagyu' },
                    { title: 'Grass-Fed', value: 'grass-fed' },
                    { title: 'Organic', value: 'organic' },
                    { title: 'N/A', value: 'na' },
                ],
            },
        }),
        defineField({
            name: 'preparation',
            title: 'Preparation Options',
            type: 'array',
            group: 'details',
            of: [{ type: 'string' }],
            options: {
                list: [
                    { title: 'Bone-In', value: 'bone-in' },
                    { title: 'Boneless', value: 'boneless' },
                    { title: 'Trimmed', value: 'trimmed' },
                    { title: 'Marinated', value: 'marinated' },
                    { title: 'Ground', value: 'ground' },
                    { title: 'Sliced', value: 'sliced' },
                    { title: 'Cubed', value: 'cubed' },
                    { title: 'Whole', value: 'whole' },
                ],
            },
            description: 'Available preparation styles.',
        }),
        defineField({
            name: 'servingSize',
            title: 'Serving Size',
            type: 'string',
            group: 'details',
            description: 'e.g. "Serves 2-3", "4 oz portion".',
        }),
        defineField({
            name: 'cookingTip',
            title: 'Cooking Tip',
            type: 'text',
            group: 'details',
            rows: 2,
            description: 'Quick suggestion from the butcher.',
        }),
        defineField({
            name: 'allergens',
            title: 'Allergens',
            type: 'array',
            group: 'details',
            description: 'The nine major U.S. food allergens this product contains. Shown on the product card as "Contains: …".',
            of: [{ type: 'string' }],
            options: {
                list: [
                    { title: 'Milk / Dairy', value: 'dairy' },
                    { title: 'Eggs', value: 'eggs' },
                    { title: 'Wheat / Gluten', value: 'gluten' },
                    { title: 'Soy', value: 'soy' },
                    { title: 'Peanuts', value: 'peanuts' },
                    { title: 'Tree Nuts', value: 'nuts' },
                    { title: 'Fish', value: 'fish' },
                    { title: 'Shellfish', value: 'shellfish' },
                    { title: 'Sesame', value: 'sesame' },
                ],
            },
        }),
        defineField({
            name: 'isNew',
            title: 'New Product',
            type: 'boolean',
            group: 'details',
            description: 'Show a "NEW" badge on the product.',
            initialValue: false,
        }),
        defineField({
            name: 'isFeatured',
            title: 'Featured',
            type: 'boolean',
            group: 'details',
            description: 'Display on homepage featured section.',
            initialValue: false,
        }),

        /* ── Organization ─────────────────────────────────────────────── */
        defineField({
            name: 'tags',
            title: 'Tags',
            type: 'array',
            group: 'organization',
            of: [{ type: 'string' }],
            options: { layout: 'tags' },
            description: 'e.g. "bestseller", "seasonal", "dry-aged", "grill-ready".',
        }),
        defineField({
            name: 'sortOrder',
            title: 'Sort Order',
            type: 'number',
            group: 'organization',
            description: 'Lower numbers appear first within the category.',
            initialValue: 0,
        }),
    ],
    orderings: [
        { title: 'Sort Order', name: 'sortOrder', by: [{ field: 'sortOrder', direction: 'asc' }] },
        { title: 'Name', name: 'name', by: [{ field: 'name', direction: 'asc' }] },
    ],
    preview: {
        select: {
            title: 'name',
            subtitle: 'price',
            stockStatus: 'stockStatus',
            categoryLabel: 'category.label',
            salePrice: 'salePrice',
            media: 'image',
            categoryIcon: 'category.icon',
            hiddenFromShop: 'hiddenFromShop',
        },
        prepare({ title, subtitle, stockStatus, categoryLabel, salePrice, media, categoryIcon, hiddenFromShop }) {
            const statusIcon: Record<string, string> = {
                'in-stock': '',
                'low-stock': '🔥 ',
                'out-of-stock': '🔴 ',
                'pre-order': '📦 ',
                'seasonal': '🌿 ',
            };
            const icon = statusIcon[stockStatus ?? 'in-stock'] ?? '';
            const hiddenPrefix = hiddenFromShop ? '🚫 ' : '';
            const priceDisplay = salePrice ? `${salePrice} (was ${subtitle})` : subtitle;
            return {
                title: `${hiddenPrefix}${icon}${title}`,
                subtitle: `${priceDisplay} — ${categoryLabel ?? ''}${hiddenFromShop ? ' [HIDDEN]' : ''}`,
                media: media || categoryIcon,
            };
        },
    },
});

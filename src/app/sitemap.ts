import type { MetadataRoute } from 'next';
import { RECIPES } from './recipes/recipes';

export default function sitemap(): MetadataRoute.Sitemap {
    const base = 'https://hofherrmeatco.com';
    const now = new Date();

    return [
        {
            url: base,
            lastModified: now,
            changeFrequency: 'weekly',
            priority: 1.0,
        },
        {
            url: `${base}/online-orders`,
            lastModified: now,
            changeFrequency: 'weekly',
            priority: 0.95,
        },
        {
            url: `${base}/selections`,
            lastModified: now,
            changeFrequency: 'monthly',
            priority: 0.9,
        },
        {
            url: `${base}/specials`,
            lastModified: now,
            changeFrequency: 'weekly',
            priority: 0.9,
        },
        {
            url: `${base}/catering`,
            lastModified: now,
            changeFrequency: 'monthly',
            priority: 0.9,
        },
        {
            url: `${base}/visit`,
            lastModified: now,
            changeFrequency: 'monthly',
            priority: 0.85,
        },
        {
            url: `${base}/recipes`,
            lastModified: now,
            changeFrequency: 'monthly',
            priority: 0.75,
        },
        {
            url: `${base}/recipes/sheets`,
            lastModified: now,
            changeFrequency: 'monthly',
            priority: 0.5,
        },
        {
            url: `${base}/cut-guide`,
            lastModified: now,
            changeFrequency: 'monthly',
            priority: 0.8,
        },
        {
            url: `${base}/custom-cuts`,
            lastModified: now,
            changeFrequency: 'monthly',
            priority: 0.8,
        },
        {
            url: `${base}/freezer-beef`,
            lastModified: now,
            changeFrequency: 'monthly',
            priority: 0.7,
        },
        {
            url: `${base}/catering/holidays`,
            lastModified: now,
            changeFrequency: 'monthly',
            priority: 0.7,
        },
        {
            url: `${base}/our-story`,
            lastModified: now,
            changeFrequency: 'yearly',
            priority: 0.65,
        },
        {
            url: `${base}/faq`,
            lastModified: now,
            changeFrequency: 'monthly',
            priority: 0.65,
        },
        {
            url: `${base}/gift-cards`,
            lastModified: now,
            changeFrequency: 'yearly',
            priority: 0.6,
        },
        {
            url: `${base}/newsletter`,
            lastModified: now,
            changeFrequency: 'yearly',
            priority: 0.5,
        },
        {
            url: `${base}/jobs`,
            lastModified: now,
            changeFrequency: 'monthly',
            priority: 0.4,
        },
        // Legal pages
        {
            url: `${base}/privacy`,
            lastModified: now,
            changeFrequency: 'yearly',
            priority: 0.2,
        },
        {
            url: `${base}/terms`,
            lastModified: now,
            changeFrequency: 'yearly',
            priority: 0.2,
        },
        {
            url: `${base}/accessibility`,
            lastModified: now,
            changeFrequency: 'yearly',
            priority: 0.2,
        },
        {
            url: `${base}/card-on-file-policy`,
            lastModified: now,
            changeFrequency: 'yearly',
            priority: 0.2,
        },
        // HTML sitemap
        {
            url: `${base}/sitemap-page`,
            lastModified: now,
            changeFrequency: 'monthly',
            priority: 0.1,
        },
        /* One entry per recipe. These are the long-tail pages: people search the cut
         * ("pot roast chuck", "prime rib") far more than they search the shop. */
        ...RECIPES.map((r) => ({
            url: `${base}/recipes/${r.slug}`,
            lastModified: now,
            changeFrequency: 'monthly' as const,
            priority: 0.7,
        })),
    ];
}

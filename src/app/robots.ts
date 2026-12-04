import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
    // Keep search engines out while testing; set NEXT_PUBLIC_ALLOW_INDEXING=true at launch
    const allowIndexing = process.env.NEXT_PUBLIC_ALLOW_INDEXING === 'true';

    if (!allowIndexing) {
        return {
            rules: [
                {
                    userAgent: '*',
                    disallow: '/',
                },
            ],
        };
    }

    return {
        rules: [
            {
                userAgent: '*',
                allow: '/',
                disallow: [
                    '/admin',
                    '/admin-dashboard',
                    '/admin-dashbaord',
                    '/studio',
                    '/dashboard',
                    '/api/',
                    '/login',
                    '/register',
                    '/reset-password',
                    '/verify-email',
                    '/checkout',
                    '/order/',
                    '/design-system',
                    '/fire-test',
                    '/order-tracker-test',
                    '/launch-checklist',
                    '/customer-onboarding',
                    '/costs',
                    '/google-preview',
                    '/pitch-deck',
                    '/sales-psychology',
                    '/product-identity',
                ],
            },
        ],
        sitemap: 'https://hofherrmeatco.com/sitemap.xml',
        host: 'https://hofherrmeatco.com',
    };
}

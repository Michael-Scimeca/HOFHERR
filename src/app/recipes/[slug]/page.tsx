import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { RECIPES } from '../recipes';
import { hasCookingSheet } from '../sheets-data';
import RecipeDetailClient from './RecipeDetailClient';
import { buildRecipeJsonLd } from './recipeSchema';
import styles from '../page.module.css';

const SITE = 'https://hofherrmeatco.com';

type PageProps = {
    params: Promise<{ slug: string }>;
};

export function generateStaticParams() {
    return RECIPES.map(r => ({ slug: r.slug }));
}

function findRecipe(slug: string) {
    return RECIPES.find(r => r.slug === slug) ?? null;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { slug } = await params;
    const r = findRecipe(slug);
    if (!r) {
        return { title: 'Recipe Not Found | Hofherr Meat Co.' };
    }

    const url = `${SITE}/recipes/${r.slug}`;
    const description = `${r.intro.slice(0, 150).trim()}${r.intro.length > 150 ? '…' : ''} Order the ${r.cut.toLowerCase()} for pickup in Northfield or Winnetka, IL.`;

    return {
        title: `${r.title} — ${r.cut} Recipe | Hofherr Meat Co.`,
        description,
        alternates: { canonical: url },
        openGraph: {
            siteName: 'Hofherr Meat Co.',
            type: 'article',
            locale: 'en_US',
            title: `${r.title} | Hofherr Meat Co.`,
            description: r.intro,
            url,
            images: [
                {
                    url: r.image ?? '/OG/og-image.jpg',
                    width: 1200,
                    height: 630,
                    alt: `${r.title} — Hofherr Meat Co.`,
                },
            ],
        },
        twitter: {
            card: 'summary_large_image',
            title: `${r.title} | Hofherr Meat Co.`,
            description: `${r.total} · ${r.difficulty} · Serves ${r.serves}. Built around the ${r.cut.toLowerCase()} from the Hofherr counter.`,
        },
    };
}

export default async function RecipeDetailPage({ params }: PageProps) {
    const { slug } = await params;
    const recipe = findRecipe(slug);
    if (!recipe) {
        notFound();
    }

    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const parcelSheetAvailable = recipe.parcelFriendly && hasCookingSheet(recipe.slug);

    return (
        <main>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{
                    __html: JSON.stringify(buildRecipeJsonLd(recipe)).replace(/</g, '\\u003c'),
                }}
            />

            <div className={styles.page}>
                <nav className={styles.detailBreadcrumbs} aria-label="Breadcrumb">
                    <Link href="/recipes">← All Butcher&apos;s Cut Recipes</Link>
                    {parcelSheetAvailable && (
                        <Link href={`/recipes/${recipe.slug}/sheet`}>View parcel cooking sheet</Link>
                    )}
                </nav>

                <RecipeDetailClient recipe={recipe} today={today} />
            </div>
        </main>
    );
}

import { draftMode } from 'next/headers';
import { getClient } from '@/sanity/client';
import { FAQS_QUERY } from '@/sanity/queries';
import FaqClient from './FaqClient';
import { formatTaxRate, getTaxRate } from '@/lib/tax';
import { DEPOSIT_TIERS, MAX_OVERAGE_CAP, WEIGHT_TOLERANCE } from '@/app/online-orders/storefrontData';

/**
 * Payment, tax and policy answers live in code (not the CMS) so they can never drift from what the
 * checkout actually charges or from the Terms of Service. Rates come from src/lib/tax.ts.
 */
function buildPolicyFaqs(): { q: string; a: string }[] {
    const grocery = formatTaxRate(getTaxRate('butcher', 'grocery'));
    const prepared = formatTaxRate(getTaxRate('butcher', 'general'));
    const tiers = DEPOSIT_TIERS.map((t) => `${t.label}: ${t.deposit > 0 ? `$${t.deposit}` : 'no deposit (card saved only)'}`).join('; ');
    const pct = Math.round(WEIGHT_TOLERANCE * 100);
    return [
        {
            q: 'How is sales tax calculated on my order?',
            a: `Illinois and local sales tax is added at checkout and shown as its own line. Groceries you take home to cook or eat later (raw meat, poultry, seafood, sausages, deli items by the pound, cold or frozen prepared foods, bread, produce, dairy and pantry items) are taxed at ${grocery}. Hot or made-to-order food, coffee and other prepared drinks, soft drinks, candy, catering and merchandise are taxed at ${prepared}. The rate is set by the item and by the store you pick up from, and the tax you actually pay is figured on your final weighed total.`,
        },
        {
            q: 'What is the Butcher Counter Credit, and is it refundable?',
            a: `It is a deposit on online card orders that is applied 100% to your pickup ticket. The amount is based on your estimated subtotal — ${tiers}. It is fully refundable until we start cutting your order (when your tracker shows "On the Block"). After that it is non-refundable, because hand-cut meat cannot go back in the case. If you do not pick up your order on the scheduled day and have not called to arrange a hold, the credit may be kept to cover the loss.`,
        },
        {
            q: 'Why can my final total be different from the estimate?',
            a: `Cuts sold by the pound are priced on the exact weight from our certified scale, so the final price can land a little above or below the estimate. You are protected by a hard cap: we never charge more than ${pct}% over the estimated weight, and never more than $${MAX_OVERAGE_CAP} over your estimated subtotal (plus tax). The most you could pay is shown before you place the order. If your order weighs in under the estimate, you pay less — and any credit you over-paid is refunded to your card.`,
        },
        {
            q: 'When is my card charged?',
            a: 'For orders of $50 or more, the Butcher Counter Credit is charged when you place the order. The remaining balance is charged to the same card when your order is weighed at pickup. For orders under $50, your card is saved securely with Stripe and nothing is charged until the order is weighed. You get an emailed receipt for every charge. Prefer not to pay online? Choose Pay at Store and settle up at the counter.',
        },
        {
            q: 'Do gift cards expire or have fees? Can I cash one out?',
            a: 'Hofherr gift cards never expire and never have fees. Physical cards are redeemable in-store; eGift cards can be used in-store or applied at checkout online. Gift cards are not redeemable for cash except where the law requires it. There is no sales tax when you buy a gift card — tax applies to what you buy with it.',
        },
        {
            q: 'Do you have allergen information?',
            a: 'Yes. Our kitchens and counters handle milk, eggs, wheat, soy, sesame, fish, shellfish, tree nuts and peanuts, and cross-contact is possible on any item. Ingredient and allergen details are available for every house-made sausage, marinade, prepared food and bakery item — call (847) 441-MEAT or ask at the counter before you order if you have a food allergy.',
        },
        {
            q: 'What texts and emails will I get?',
            a: 'When you place an order we text and email you about that order only: the confirmation, a "weighed and ready" notice and your receipt. Marketing texts and the weekly email are only sent if you sign up for them. Reply STOP to any text to opt out, or use the unsubscribe link at the bottom of any marketing email. Message and data rates may apply to texts.',
        },
    ];
}

export const metadata = {
    title: 'FAQ | Hofherr Meat Co. — Ordering, Catering & Custom Cuts',
    description: 'Frequently asked questions about ordering, custom cuts, BBQ catering, gift cards, curbside pickup, and more at Hofherr Meat Co. in Northfield & Winnetka, IL.',
    alternates: { canonical: 'https://hofherrmeatco.com/faq' },
    openGraph: {
        siteName: 'Hofherr Meat Co.',
        type: 'website',
        locale: 'en_US',
        title: 'FAQ | Hofherr Meat Co.',
        description: 'Answers to common questions about orders, catering, custom cuts, and gift cards.',
        url: 'https://hofherrmeatco.com/faq',
        images: [{ url: '/OG/og-image.jpg', width: 1200, height: 630, alt: 'FAQ — Hofherr Meat Co.' }],
    },
    twitter: {
        card: 'summary_large_image',
        title: 'FAQ | Hofherr Meat Co.',
        description: 'Ordering, catering, custom cuts, gift cards — all your questions answered.',
    },
};

type SanityFaq = {
    _id: string;
    question: string;
    answer: { _type: string; children: { text: string }[] }[];
    faqCategory: string;
};

export default async function FaqPage() {
    const { isEnabled: preview } = await draftMode();
    const sanityClient = getClient(preview);

    let faqs: SanityFaq[] = [];
    try {
        faqs = await sanityClient.fetch(FAQS_QUERY);
    } catch {
        faqs = [];
    }

    const categoryLabels: Record<string, string> = {
        ordering: 'Shopping & Orders',
        products: 'Product & Quality',
        catering: 'BBQ Catering',
        delivery: 'Delivery & Pickup',
        general: 'Gift Cards & General',
    };

    const grouped = faqs.reduce(
        (acc, faq) => {
            const cat = faq.faqCategory ?? 'general';
            if (!acc[cat]) acc[cat] = [];
            const rawAnswer = faq.answer
                ?.map((block) => block.children?.map((c) => c.text).join(''))
                .join('\n') ?? '';
            const answerText = rawAnswer.replace(/741\s+Green\s+Bay\s+Rd/gi, '754 Elm St');
            acc[cat].push({ q: faq.question, a: answerText });
            return acc;
        },
        {} as Record<string, { q: string; a: string }[]>,
    );

    const policyFaqs = buildPolicyFaqs();
    const faqData = [
        ...Object.entries(grouped).map(([key, items]) => ({
            category: categoryLabels[key] ?? key,
            items,
        })),
        { category: 'Payment, Tax & Policies', items: policyFaqs },
    ];

    // ── FAQPage schema → powers Google "People Also Ask" rich results ─────────
    const faqSchema = {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: [
            ...faqs.map(faq => ({
                '@type': 'Question',
                name: faq.question,
                acceptedAnswer: {
                    '@type': 'Answer',
                    text: faq.answer
                        ?.map(block => block.children?.map(c => c.text).join(''))
                        .join(' ') ?? '',
                },
            })),
            ...policyFaqs.map(item => ({
                '@type': 'Question',
                name: item.q,
                acceptedAnswer: { '@type': 'Answer', text: item.a },
            })),
        ],
    };

    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema).replace(/</g, '\\u003c') }}
            />
            <FaqClient faqs={faqData} />
        </>
    );
}

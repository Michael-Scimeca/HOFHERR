import type React from 'react';
import { getClient } from '@/sanity/client';
import { SIGNATURE_PRODUCTS_QUERY, ROTISSERIE_STATUS_QUERY } from '@/sanity/queries';
import VideoCallout from '@/components/specials/VideoCalloutWrapper';
import ParallaxMedia from '@/components/ParallaxMedia';
import styles from './SignatureDishesSection.module.css';

export type SignatureProduct = {
    _id: string;
    title: string;
    sectionLabel?: string | null;
    emoji?: string | null;
    description?: string | null;
    calloutTitle?: string | null;
    calloutSub?: string | null;
    calloutColor?: string | null;
    chips?: string[] | null;
    links?: { label: string; url: string; isPrimary?: boolean }[] | null;
    layout?: string | null;
    image?: string | null;
    video?: string | null;
};

export type RotisserieStatus = {
    status: string;
    birdsLeft?: number | null;
    nextAvailable?: string | null;
    note?: string | null;
    lastUpdated?: string | null;
};

export const FALLBACK_SIGNATURES: SignatureProduct[] = [
    {
        _id: 'fb-1',
        title: "The World's Greatest Italian Beef",
        sectionLabel: 'Chicago Classic · Depot Exclusive',
        emoji: '🥩',
        image: '/assets/home/italian-beef.webp',
        description:
            "In November 2022, America's Test Kitchen challenged us to make the best Italian Beef sandwich in the city. We accepted, worked in secret for a month, and in December 2022 served the greatest beef Chicagoland has ever tasted — slow-roasted chuck eye sliced shabu-shabu style to order, piled on Turano bread with sweet peppers, house-made 3-year-aged Melrose pepper giardiniera, and rich jus.\n\nOur story became the season finale of their podcast, Proof on PBS — a deep dive from concept to first service. It's what happens when a 120-year-old butcher shop refuses to play it safe.\n\nThe sandwich is served exclusively at The Depot — our counter inside the Winnetka Elm St. Metra Station (754 Elm St) — Mon–Fri 10:30am–2:00pm & 4:00pm–6:00pm (and Saturdays 10:30am–1:00pm during the Winnetka Farmers Market) until we sell out. There is no substitute and no pre-order.\n\n🏪 Can't make it to The Depot? Order our house-roasted Italian beef by the pound and build the perfect sandwich at home.",
        calloutTitle: 'As Featured On',
        calloutSub: "America's Test Kitchen\nPodcast: Proof\nPBS Weekends",
        calloutColor: 'var(--red)',
        chips: ["America's Test Kitchen", '📻 Podcast: Proof', '📺 PBS Weekends'],
        links: [
            { label: 'Listen to the Podcast', url: 'http://bit.ly/3QTft4F', isPrimary: false },
            { label: 'Visit The Depot', url: '/visit#depot', isPrimary: false },
            { label: 'Order Beef by the Pound', url: '/online-orders', isPrimary: true },
        ],
        video: '/video-clips/beef.mp4',
        layout: 'callout-left',
    },
    {
        _id: 'fb-2',
        title: 'Rotisserie Chicken Dinners',
        sectionLabel: 'Ready Daily · Tue–Sun',
        emoji: '🍗',
        image: '/assets/home/rotisserie-chickens.webp',
        video: '/video-clips/chicken.mp4',
        description:
            'These tasty, pasture-raised chickens come hot and ready with roasted schmaltzy potatoes. Slow-roasted on our floor-to-ceiling rotisserie — simple seasoning, perfect every time.\n\nAvailable for curbside pickup Tuesday through Sunday at The Butcher Shop (300 Happ Rd, Northfield). Call ahead — they sell out most days.',
        calloutTitle: 'Hot & Ready',
        calloutSub: 'Tue–Sun\nStarting at noon\nWhile supplies last',
        calloutColor: '',
        chips: ['🐔 Pasture-Raised', '🥔 Schmaltzy Potatoes Included', '🚗 Curbside Pickup'],
        links: [{ label: '📞 Reserve at (847) 441-MEAT', url: 'tel:8474416328', isPrimary: true }],
        layout: 'callout-right',
    },
];

const HIGHLIGHT_TARGETS = [
    'Tuesday through Sunday',
    'Mon–Fri from 10:30am',
    'Mon-Fri from 10:30am',
    'Mon–Fri starting at 10:30am',
    'Mon-Fri starting at 10:30am',
] as const;

function normalizeQuotes(s: string) {
    return s.replace(/[\u2018\u2019\u201C\u201D]/g, (c) =>
        c === '\u2018' || c === '\u2019' ? "'" : '"',
    );
}

export function mergeSignatureFallbacks(rawSigs: SignatureProduct[]): SignatureProduct[] {
    return rawSigs.map((sig) => {
        const fallback = FALLBACK_SIGNATURES.find(
            (f) => normalizeQuotes(f.title) === normalizeQuotes(sig.title),
        );
        return {
            ...sig,
            image: sig.image || fallback?.image,
            video: sig.video || fallback?.video,
        };
    });
}

interface SignatureDishesSectionProps {
    signatures?: SignatureProduct[];
    rotisserie?: RotisserieStatus | null;
    preview?: boolean;
}

export default async function SignatureDishesSection({
    signatures: providedSignatures,
    rotisserie: providedRotisserie,
    preview = false,
}: SignatureDishesSectionProps) {
    let signatures = providedSignatures ?? FALLBACK_SIGNATURES;
    let rotisserie: RotisserieStatus | null = providedRotisserie ?? null;

    if (!providedSignatures) {
        try {
            const sanityClient = getClient(preview);
            const [rawSigs, rawRotisserie] = await Promise.all([
                sanityClient.fetch(SIGNATURE_PRODUCTS_QUERY),
                providedRotisserie === undefined
                    ? sanityClient.fetch(ROTISSERIE_STATUS_QUERY)
                    : Promise.resolve(providedRotisserie),
            ]);
            if (rawSigs?.length) {
                signatures = mergeSignatureFallbacks(rawSigs);
            }
            if (rawRotisserie?.status) {
                rotisserie = rawRotisserie;
            }
        } catch {
            // Fall back to static defaults above
        }
    }

    return (
        <>
            {signatures.map((product, idx) => {
                const isAlt = product.layout === 'callout-right';
                const sectionId = product.title
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/(^-|-$)/g, '');
                const headingId = `${sectionId}-heading`;
                const calloutVars = product.calloutColor
                    ? ({ '--callout-bg': product.calloutColor } as React.CSSProperties)
                    : undefined;

                const callout =
                    product.video && product.image ? (
                        <div className={styles.videoCalloutWrap}>
                            <VideoCallout
                                image={product.image}
                                video={product.video}
                                alt={product.title}
                                title={product.calloutTitle}
                                sub={product.calloutSub}
                            />
                        </div>
                    ) : product.image ? (
                        <div className={styles.imageCallout}>
                            <ParallaxMedia
                                src={product.image}
                                type="image"
                                alt={product.title}
                                className={styles.imageCalloutImg}
                            />
                        </div>
                    ) : (
                        <div
                            className={`${styles.featureCallout} ${product.calloutColor ? styles.featureCalloutColored : ''}`}
                            style={calloutVars}
                        >
                            {product.emoji && <div className={styles.calloutEmoji}>{product.emoji}</div>}
                            {product.calloutTitle && (
                                <div className={styles.calloutTitle}>{product.calloutTitle}</div>
                            )}
                            {product.calloutSub && (
                                <div className={styles.calloutSub}>
                                    {product.calloutSub.split('\n').map((line) => (
                                        <span key={line}>
                                            {line}
                                            <br />
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>
                    );

                const isChicken =
                    product._id === 'fb-2' || product.title?.toLowerCase().includes('rotisserie');
                const isBeef =
                    product._id === 'fb-1' || product.title?.toLowerCase().includes('italian beef');
                const rStatus = isChicken ? rotisserie : null;

                // Time-aware scarcity badge for The World's Greatest Italian Beef (served at The Depot until sold out)
                const getBeefScarcityBadge = (): { emoji: string; message: string; bg: string; border: string } | null => {
                    if (!isBeef) return null;
                    const nowChicago = new Date(
                        new Date().toLocaleString('en-US', { timeZone: 'America/Chicago' })
                    );
                    const day = nowChicago.getDay(); // 0=Sun, 6=Sat
                    const mins = nowChicago.getHours() * 60 + nowChicago.getMinutes();

                    const isWeekday = day >= 1 && day <= 5;
                    const isSat = day === 6;

                    if ((isWeekday && ((mins >= 630 && mins < 840) || (mins >= 960 && mins < 1080))) || (isSat && mins >= 630 && mins < 780)) {
                        return {
                            emoji: '🟡',
                            message: 'Serving hot now at The Depot — limited daily roast until sold out!',
                            bg: '#9a4a00',
                            border: '#d97706',
                        };
                    }
                    if (isWeekday && mins >= 840 && mins < 960) {
                        return {
                            emoji: '🟡',
                            message: 'Next hot batch at The Depot at 4:00pm — sells out fast!',
                            bg: '#9a4a00',
                            border: '#d97706',
                        };
                    }
                    return {
                        emoji: '🟡',
                        message: 'Limited daily roast at The Depot — sells out fast, no pre-orders!',
                        bg: '#9a4a00',
                        border: '#d97706',
                    };
                };
                const beefBadge = getBeefScarcityBadge();

                const stockBadgeColor =
                    rStatus?.status === 'available'
                        ? { bg: '#15803d', border: '#22c55e' }
                        : rStatus?.status === 'low'
                            ? { bg: '#9a4a00', border: '#d97706' }
                            : rStatus?.status === 'sold_out'
                                ? { bg: '#b91c1c', border: '#ef4444' }
                                : { bg: '#475569', border: '#334155' };

                const stockMessage = rStatus?.note
                    ? rStatus.note
                    : rStatus?.status === 'available'
                        ? rStatus.birdsLeft
                            ? `${rStatus.birdsLeft} bird${rStatus.birdsLeft !== 1 ? 's' : ''} left today — call to reserve!`
                            : 'Available today — call to reserve your bird'
                        : rStatus?.status === 'low'
                            ? rStatus.birdsLeft
                                ? `Only ${rStatus.birdsLeft} left — call now!`
                                : 'Almost sold out — call now!'
                            : rStatus?.status === 'sold_out'
                                ? `Sold out today${rStatus.nextAvailable ? ` · ${rStatus.nextAvailable}` : ''}`
                                : rStatus?.status === 'unavailable'
                                    ? `Not available today${rStatus.nextAvailable ? ` · ${rStatus.nextAvailable}` : ''}`
                                    : null;

                const text = (
                    <div className={styles.featureText}>
                        {product.sectionLabel && <div className="section-label">{product.sectionLabel}</div>}
                        <h2 id={headingId} className={styles.sectionTitle}>
                            {product.title}
                        </h2>
                        {product.description &&
                            product.description.split('\n\n').map((para) => {
                                const normalizedPara =
                                    para.startsWith('🏪') && para.includes('Winnetka')
                                        ? '🏪 The Depot: Mon–Fri from 10:30am until sold out · Winnetka Metra Station'
                                        : para;
                                let content: React.ReactNode = normalizedPara;

                                for (const target of HIGHLIGHT_TARGETS) {
                                    if (typeof content === 'string' && content.includes(target)) {
                                        const textStr: string = content;
                                        const chunks: string[] = textStr.split(target);
                                        content = (
                                            <>
                                                {chunks[0]}
                                                <strong className={styles.highlightWhite}>{target}</strong>
                                                {chunks[1]}
                                            </>
                                        );
                                    }
                                }

                                return (
                                    <p key={para} className={para.startsWith('🏪') ? styles.depotNote : undefined}>
                                        {content}
                                    </p>
                                );
                            })}
                        {product.chips && product.chips.length > 0 && (
                            <div className={styles.chipRow}>
                                {product.chips.map((chip) => (
                                    <span key={chip} className={styles.chip}>
                                        {chip}
                                    </span>
                                ))}
                            </div>
                        )}
                        {rStatus && stockMessage && (
                            <div
                                className={styles.stockBadgeLive}
                                style={
                                    {
                                        '--badge-bg': stockBadgeColor.bg,
                                        '--badge-border': stockBadgeColor.border,
                                    } as React.CSSProperties
                                }
                            >
                                <span className={styles.stockBadgeEmoji}>
                                    {rStatus.status === 'available'
                                        ? '🟢'
                                        : rStatus.status === 'low'
                                            ? '🟡'
                                            : '🔴'}
                                </span>
                                <span>{stockMessage}</span>
                            </div>
                        )}
                        {beefBadge && (
                            <div
                                className={styles.stockBadgeLive}
                                style={
                                    {
                                        '--badge-bg': beefBadge.bg,
                                        '--badge-border': beefBadge.border,
                                    } as React.CSSProperties
                                }
                            >
                                <span className={styles.stockBadgeEmoji}>{beefBadge.emoji}</span>
                                <span>{beefBadge.message}</span>
                            </div>
                        )}
                        {(product.links || []).length > 0 && (
                            <div className={styles.btnRow}>
                                {(() => {
                                    const lowerTitle = product.title.toLowerCase();
                                    const isDepotDish = lowerTitle.includes('beef');
                                    const isChickenDish = lowerTitle.includes('rotisserie') || lowerTitle.includes('chicken');
                                    const orderUrl = isDepotDish
                                        ? '/online-orders?store=depot&add=Italian+Beef+Sandwich&price=%2414.99'
                                        : isChickenDish
                                          ? '/online-orders?store=butcher&add=Rotisserie+Chicken&price=%2422.99'
                                          : '/online-orders';
                                    const otherLinks = (product.links || []).filter((link) => {
                                        const lower = link.label.toLowerCase();
                                        return !(
                                            lower.includes('chatbox') ||
                                            lower.includes('order online') ||
                                            lower.includes('order beef') ||
                                            link.url.startsWith('/online-orders')
                                        );
                                    });
                                    return [
                                        {
                                            label: 'Order Online',
                                            url: orderUrl,
                                            isPrimary: true,
                                        },
                                        ...otherLinks.map((link) => ({
                                            ...link,
                                            isPrimary: false,
                                        })),
                                    ];
                                })()
                                    .map((link) => {
                                        const isPodcast = link.label.toLowerCase().includes('podcast');
                                        return (
                                            <a
                                                key={link.url}
                                                href={link.url}
                                                target={link.url.startsWith('http') ? '_blank' : undefined}
                                                rel={link.url.startsWith('http') ? 'noopener noreferrer' : undefined}
                                                className="btn-hit"
                                            >
                                                <span
                                                    className={`btn ${
                                                        link.isPrimary
                                                            ? 'btn-primary'
                                                            : isPodcast
                                                              ? styles.podcastBtn
                                                              : 'btn-secondary'
                                                    }`}
                                                >
                                                    {isPodcast ? ' ' : ''}
                                                    {link.label
                                                        .replace(/[\u2190-\u21FF]|[\u2700-\u27BF]|[\u2B00-\u2BFF]|\uFE0F/g, '')
                                                        .trim()}
                                                </span>
                                            </a>
                                        );
                                    })}
                            </div>
                        )}
                    </div>
                );

                return (
                    <section
                        key={product._id}
                        id={sectionId}
                        aria-labelledby={headingId}
                        className={`section-sm ${idx % 2 === 0 ? styles.mainSection : styles.altSection}`}
                    >
                        <div className="container">
                            <div className={styles.featureGrid}>
                                {isAlt ? (
                                    <>
                                        {text}
                                        {callout}
                                    </>
                                ) : (
                                    <>
                                        {callout}
                                        {text}
                                    </>
                                )}
                            </div>
                        </div>
                    </section>
                );
            })}
        </>
    );
}

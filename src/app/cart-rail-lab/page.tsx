'use client';

import type { CSSProperties } from 'react';
import { useState } from 'react';
import styles from './page.module.css';

type PresetId = 'push' | 'spring' | 'overlay' | 'depth' | 'split' | 'ember';

interface PresetOption {
    id: PresetId;
    num: string;
    title: string;
    desc: string;
}

const PRESETS: PresetOption[] = [
    {
        id: 'push',
        num: '#1',
        title: 'Smooth Push & Reflow',
        desc: 'Storefront glides right padding open in sync as the rail slides in; cards smoothly reflow.',
    },
    {
        id: 'spring',
        num: '#2',
        title: 'Spring Slide + Card Stagger',
        desc: 'Snappy spring rail entry while storefront reflows and item cards cascade into place.',
    },
    {
        id: 'overlay',
        num: '#3',
        title: 'Glass Overlay (Zero Reflow)',
        desc: 'Item layout stays 100% locked with zero shift; page softly dims while rail glides over.',
    },
    {
        id: 'depth',
        num: '#4',
        title: 'Depth Scale-Back',
        desc: 'Storefront gently scales back (0.975) and shifts left for tactile spatial depth.',
    },
    {
        id: 'split',
        num: '#5',
        title: 'Split-Screen Grid Squeeze',
        desc: 'True 2-column CSS grid transition (1fr 0px → 1fr 330px) with zero overlap.',
    },
    {
        id: 'ember',
        num: '#6',
        title: 'Ember Clip Reveal + Kinetic Cards',
        desc: 'Clip-path wipe from the right edge with crimson glow flash while cards settle.',
    },
];

const SPEEDS = [
    { label: 'Fast (260ms)', ms: 260 },
    { label: 'Balanced (420ms)', ms: 420 },
    { label: 'Cinematic (620ms)', ms: 620 },
] as const;

const SAMPLE_ROASTS = [
    { name: 'Prime Standing Rib Roast', price: '$39.99/lb', desc: 'Bone-in Christmas centerpiece, trimmed & tied' },
    { name: 'Prime Beef Tenderloin', price: '$44.99/lb', desc: '3.5–5 lb whole prime tenderloin, oven-ready' },
    { name: 'Crown Roast of Pork', price: '$13.99/lb', desc: 'Heritage Berkshire center-cut crown roast' },
    { name: 'Frenched Rack of Lamb', price: '$34.99/lb', desc: '8-rib domestic rack, frenched & ready' },
    { name: 'Cooked Prime Tenderloin', price: '$90.00/lb', desc: 'Medium-rare, sliced to order (48hr notice)' },
];

const SAMPLE_ITEMS = [
    { name: 'Bone-In Ribeye', desc: 'Prime, dry-aged. Tomahawk cut available frozen.', price: '$38.99/lb', emoji: '🥩' },
    { name: 'New York Strip', desc: 'USDA Prime center-cut strip, hand-trimmed to spec.', price: '$42.99/lb', emoji: '🥩' },
    { name: 'Bone-In Pork Roast', desc: 'Heritage Berkshire pork roast, approx. 1 lb each.', price: '$12.99/lb', emoji: '🍖' },
];

export default function CartRailLabPage() {
    const [preset, setPreset] = useState<PresetId>('push');
    const [railOpen, setRailOpen] = useState(false);
    const [durationMs, setDurationMs] = useState<number>(420);
    const [animKey, setAnimKey] = useState(0);

    const toggleRail = () => {
        setRailOpen((prev) => !prev);
        setAnimKey((k) => k + 1);
    };

    const selectPreset = (next: PresetId) => {
        setPreset(next);
        setRailOpen(true);
        setAnimKey((k) => k + 1);
    };

    const stageStyle = { '--dur': `${durationMs}ms` } as CSSProperties;
    const isSplit = preset === 'split';
    const useStagger = (preset === 'spring' || preset === 'ember') && animKey > 0;

    const canvasClass = [
        styles.storefrontCanvas,
        !isSplit && railOpen && (preset === 'push' || preset === 'spring' || preset === 'ember') ? styles.canvasPushOpen : '',
        railOpen && preset === 'overlay' ? styles.canvasOverlayOpen : '',
        railOpen && preset === 'depth' ? styles.canvasDepthOpen : '',
        useStagger ? styles.staggerActive : '',
    ]
        .filter(Boolean)
        .join(' ');

    const railClass = [
        styles.rail,
        isSplit ? `${styles.railSplit} ${railOpen ? styles.railSplitOpen : ''}` : '',
        preset === 'push' ? `${styles.railPush} ${railOpen ? styles.railPushOpen : ''}` : '',
        preset === 'spring' ? `${styles.railSpring} ${railOpen ? styles.railSpringOpen : ''}` : '',
        preset === 'overlay' ? `${styles.railOverlay} ${railOpen ? styles.railOverlayOpen : ''}` : '',
        preset === 'depth' ? `${styles.railDepth} ${railOpen ? styles.railDepthOpen : ''}` : '',
        preset === 'ember' ? `${styles.railEmber} ${railOpen ? styles.railEmberOpen : ''}` : '',
    ]
        .filter(Boolean)
        .join(' ');

    const activeMeta = PRESETS.find((p) => p.id === preset);

    return (
        <main className={styles.page}>
            <div className="container">
                <header className={styles.header}>
                    <h1 className={styles.title}>Cart Rail &amp; Layout Transition Lab</h1>
                    <p className={styles.subtitle}>
                        Compare 6 ways for the <strong>Your Order</strong> rail to slide in/out and for the storefront
                        items to transition into their new layout. Pick your favorite # and I&apos;ll wire it into{' '}
                        <code>/online-orders</code> and the global cart rail.
                    </p>
                </header>

                <section aria-labelledby="presets-heading" className={styles.controlsSection}>
                    <h2 id="presets-heading" className="sr-only">Transition Presets</h2>
                    <div className={styles.presetGrid}>
                        {PRESETS.map((opt) => (
                            <button
                                key={opt.id}
                                type="button"
                                className={`${styles.presetBtn} ${preset === opt.id ? styles.presetBtnActive : ''}`}
                                onClick={() => selectPreset(opt.id)}
                            >
                                <span className={styles.presetTitle}>
                                    {opt.num} · {opt.title}
                                </span>
                                <span className={styles.presetDesc}>{opt.desc}</span>
                            </button>
                        ))}
                    </div>

                    <div className={styles.actionBar}>
                        <div className={styles.actionGroup}>
                            <button type="button" className={styles.primaryToggle} onClick={toggleRail}>
                                {railOpen ? 'Close Cart Rail →' : '← Open Cart Rail'}
                            </button>
                            {SPEEDS.map((sp) => (
                                <button
                                    key={sp.ms}
                                    type="button"
                                    className={`${styles.speedBtn} ${durationMs === sp.ms ? styles.speedBtnActive : ''}`}
                                    onClick={() => setDurationMs(sp.ms)}
                                >
                                    {sp.label}
                                </button>
                            ))}
                        </div>
                        <span className={styles.metaBadge}>
                            Active: {activeMeta?.num} {activeMeta?.title} · {durationMs}ms
                        </span>
                    </div>
                </section>

                <section aria-labelledby="preview-heading">
                    <h2 id="preview-heading" className="sr-only">Interactive Storefront Preview</h2>
                    <div
                        className={`${styles.stageWrap} ${isSplit ? styles.stageSplit : ''} ${isSplit && railOpen ? styles.stageSplitOpen : ''}`}
                        style={stageStyle}
                    >
                        {preset === 'overlay' && (
                            <div
                                className={`${styles.stageBackdrop} ${railOpen ? styles.stageBackdropOpen : ''}`}
                                onClick={() => setRailOpen(false)}
                                aria-hidden="true"
                            />
                        )}

                        <div key={useStagger ? animKey : 'static'} className={canvasClass}>
                            <div className={styles.mockStripHead}>
                                <h3 className={styles.mockStripTitle}>Christmas &amp; Holiday Roasts</h3>
                                <span className={styles.mockStripSub}>Watch how these cards reflow when the rail opens</span>
                            </div>
                            <div className={styles.roastGrid}>
                                {SAMPLE_ROASTS.map((r, idx) => (
                                    <div
                                        key={r.name}
                                        className={styles.roastCard}
                                        style={{ '--stagger-idx': idx } as CSSProperties}
                                    >
                                        <div className={styles.roastTop}>
                                            <span>{r.name}</span>
                                            <span className={styles.roastPrice}>{r.price}</span>
                                        </div>
                                        <p className={styles.roastDesc}>{r.desc}</p>
                                        <div className={styles.roastBtn}>+ Add to Order</div>
                                    </div>
                                ))}
                            </div>

                            <div className={styles.mockStripHead}>
                                <h3 className={styles.mockStripTitle}>Beef</h3>
                                <span className={styles.mockStripSub}>Full-width product rows</span>
                            </div>
                            <div className={styles.rowList}>
                                {SAMPLE_ITEMS.map((item, idx) => (
                                    <div
                                        key={item.name}
                                        className={styles.itemRow}
                                        style={{ '--stagger-idx': idx + 2 } as CSSProperties}
                                    >
                                        <div className={styles.itemThumbMock} aria-hidden="true">
                                            {item.emoji}
                                        </div>
                                        <div className={styles.itemMeta}>
                                            <span className={styles.itemName}>{item.name}</span>
                                            <span className={styles.itemDesc}>{item.desc}</span>
                                        </div>
                                        <div className={styles.itemRight}>
                                            <span className={styles.itemPrice}>{item.price}</span>
                                            <span className={styles.itemAddBtn}>Add to Cart</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <aside className={railClass} aria-label="Preview Your Order Rail">
                            <div className={styles.railHeader}>
                                <span className={styles.railTitle}>
                                    Your Order <span className={styles.railBadge}>3</span>
                                </span>
                                <button
                                    type="button"
                                    className={styles.railHideBtn}
                                    onClick={() => setRailOpen(false)}
                                >
                                    Hide
                                </button>
                            </div>

                            <div className={styles.railBody}>
                                <div className={styles.railItem}>
                                    <span>Pork Skin ×1</span>
                                    <span className={styles.railItemPrice}>$1.99/lb</span>
                                </div>
                                <div className={styles.railItem}>
                                    <span>Ground Lamb ×1</span>
                                    <span className={styles.railItemPrice}>$11.99/lb</span>
                                </div>
                                <div className={styles.railItem}>
                                    <span>Prime Beef Tenderloin ×1</span>
                                    <span className={styles.railItemPrice}>$44.99/lb</span>
                                </div>
                            </div>

                            <div>
                                <div className={styles.railDeposit}>
                                    <span>Deposit due today</span>
                                    <strong>$20.00</strong>
                                </div>
                                <button type="button" className={styles.railCta} onClick={() => setRailOpen(false)}>
                                    Pay $20 Deposit · Checkout →
                                </button>
                            </div>
                        </aside>
                    </div>
                </section>
            </div>
        </main>
    );
}

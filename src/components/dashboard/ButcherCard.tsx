import { BUTCHER_CARD_REWARD, getButcherCardState } from '@/lib/butcherCard';
import styles from './ButcherCard.module.css';

interface ButcherCardProps {
    qualifyingOrderCount: number;
}

/** Punch card on the dashboard: real reward, welcome stamps, no expiry. */
export default function ButcherCard({ qualifyingOrderCount }: ButcherCardProps) {
    const card = getButcherCardState(qualifyingOrderCount);
    const slots = Array.from({ length: card.stampsPerCard }, (_, i) => i);
    const plural = card.toNextReward === 1 ? 'order' : 'orders';

    return (
        <section id="butcher-card" aria-labelledby="butcher-card-heading" className="section-sm">
            <div className={styles.card}>
                <header className={styles.head}>
                    <h2 id="butcher-card-heading" className={styles.title}>
                        Butcher Card
                    </h2>
                    <p className={styles.sub}>
                        {card.toNextReward} more {plural} to {BUTCHER_CARD_REWARD.label}.
                        {card.rewardsEarned > 0 && ` Rewards earned so far: ${card.rewardsEarned}.`}
                    </p>
                </header>
                <ol
                    className={styles.stamps}
                    aria-label={`${card.stamps} of ${card.stampsPerCard} stamps`}
                >
                    {slots.map((i) => {
                        const punched = i < card.stamps;
                        const gifted = i < card.giftedStamps;
                        const isReward = i === card.stampsPerCard - 1;
                        const cls = [
                            styles.stamp,
                            punched ? styles.punched : '',
                            gifted ? styles.gifted : '',
                            isReward ? styles.reward : '',
                        ]
                            .filter(Boolean)
                            .join(' ');
                        return (
                            <li key={i} className={cls}>
                                <span className={styles.stampMark} aria-hidden="true">
                                    {isReward && !punched ? '$' : punched ? '✓' : ''}
                                </span>
                                <span className={styles.srOnly}>
                                    {punched ? (gifted ? 'Welcome stamp' : 'Stamped') : isReward ? 'Reward' : 'Open'}
                                </span>
                            </li>
                        );
                    })}
                </ol>
                <p className={styles.fine}>
                    {card.giftedStamps > 0 && `Your first ${card.giftedStamps} stamps are on us. `}
                    One stamp per paid order. {BUTCHER_CARD_REWARD.detail} Stamps never expire.
                </p>
            </div>
        </section>
    );
}

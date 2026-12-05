import styles from './dashboard.module.css';

export default function DashboardLoading() {
    return (
        <div className={styles.dashboardContainer} aria-busy="true" aria-label="Loading dashboard">
            <main className={`container ${styles.mainCanvas} ${styles.loadingCanvas}`}>
                <div className={styles.contentGrid}>
                    <div className={styles.sideColumn}>
                        <div className={styles.skeletonProfileWrap}>
                            <div className={styles.skeletonAvatar} />
                            <div className={styles.skeletonNameBar} />
                            <div className={styles.skeletonPillBar} />
                        </div>
                    </div>
                    <div className={styles.mainColumn}>
                        <div className={styles.skeletonHeroCard} />
                        <div className={styles.skeletonRowCard} />
                        <div className={styles.skeletonRowCard} />
                    </div>
                </div>
            </main>
        </div>
    );
}

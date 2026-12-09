'use client';

import Link from 'next/link';
import styles from './page.module.css';

export default function PrintPaperButton() {
    return (
        <div className={styles.toolbar}>
            <Link href="/admin" className={styles.backBtn}>
                ← Back to Admin Console
            </Link>
            <button
                type="button"
                className={styles.printBtn}
                onClick={() => window.print()}
            >
                🖨️ Print Paper Mode Sheet (1 Page)
            </button>
        </div>
    );
}

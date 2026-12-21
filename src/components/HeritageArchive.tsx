import Image from 'next/image';
import { HERITAGE_DOCUMENTS } from '@/lib/heritage';
import styles from './HeritageArchive.module.css';

/** "From the archive": dated primary documents, each with its source. */
export default function HeritageArchive() {
    return (
        <section id="archive" aria-labelledby="archive-heading" className="section-sm">
            <div className={`container ${styles.inner}`}>
                <header className={styles.head}>
                    <h2 id="archive-heading" className={styles.title}>
                        From the Archive
                    </h2>
                    <p className={styles.sub}>
                        Chicago butchers since the late 1800s. These are the records that show it.
                    </p>
                </header>
                <ol className={styles.grid}>
                    {HERITAGE_DOCUMENTS.map((doc) => (
                        <li key={doc.id} className={styles.card}>
                            {doc.image && (
                                <div className={styles.media}>
                                    <Image
                                        src={doc.image.src}
                                        alt={doc.image.alt}
                                        width={doc.image.width}
                                        height={doc.image.height}
                                        className={styles.img}
                                    />
                                </div>
                            )}
                            <span className={styles.when}>{doc.when}</span>
                            <h3 className={styles.cardTitle}>{doc.title}</h3>
                            <p className={styles.desc}>{doc.description}</p>
                            <a href={doc.source.url} target="_blank" rel="noopener noreferrer" className={styles.source}>
                                Source: {doc.source.label}
                            </a>
                        </li>
                    ))}
                </ol>
            </div>
        </section>
    );
}

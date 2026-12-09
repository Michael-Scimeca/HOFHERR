'use client';

import { useEffect, useRef, useState } from 'react';
import SeanForm from './SeanForm';
import styles from './SeanFormModal.module.css';

export default function SeanFormModal() {
    const [open, setOpen] = useState(false);
    const dialogRef = useRef<HTMLDialogElement>(null);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        if (open && !dialog.open) dialog.showModal();
        if (!open && dialog.open) dialog.close();
        const handleBackdropClick = (event: MouseEvent) => {
            if (event.target === dialog) setOpen(false);
        };
        dialog.addEventListener('click', handleBackdropClick);
        return () => dialog.removeEventListener('click', handleBackdropClick);
    }, [open]);

    return (
        <>
            <button type="button" className={styles.openBtn} onClick={() => setOpen(true)}>
                📝 Open the form for Sean
            </button>
            <dialog
                ref={dialogRef}
                className={styles.dialog}
                aria-labelledby="sean-form-modal-title"
                onClose={() => setOpen(false)}
            >
                <div className={styles.panel}>
                    <div className={styles.head}>
                        <h2 id="sean-form-modal-title" className={styles.title}>
                            Form for Sean to fill out
                        </h2>
                        <button type="button" className={styles.closeBtn} onClick={() => setOpen(false)} aria-label="Close form">
                            ✕
                        </button>
                    </div>
                    <div className={styles.body}>{open && <SeanForm />}</div>
                </div>
            </dialog>
        </>
    );
}

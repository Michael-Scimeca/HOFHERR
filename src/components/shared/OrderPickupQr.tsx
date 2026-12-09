'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import styles from './OrderPickupQr.module.css';

interface OrderPickupQrProps {
    orderNumber: string;
}

export default function OrderPickupQr({ orderNumber }: OrderPickupQrProps) {
    const [dataUrl, setDataUrl] = useState<string>('');

    useEffect(() => {
        if (!orderNumber) return;
        let cancelled = false;
        const origin = typeof window !== 'undefined' ? window.location.origin : 'https://hofherrmeatco.com';
        const target = `${origin}/admin?tab=pickup&order=${encodeURIComponent(orderNumber)}`;
        QRCode.toDataURL(target, {
            width: 140,
            margin: 1,
            color: { dark: '#111111', light: '#ffffff' },
        })
            .then(url => {
                if (!cancelled) setDataUrl(url);
            })
            .catch(() => {
                if (!cancelled) setDataUrl('');
            });
        return () => {
            cancelled = true;
        };
    }, [orderNumber]);

    if (!orderNumber || !dataUrl) return null;

    return (
        <div className={styles.qrCard} aria-label={`Pickup QR code for Order ${orderNumber}`}>
            <div className={styles.qrImgWrap}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                    src={dataUrl}
                    alt={`Scannable pickup QR code for order #${orderNumber}`}
                    width={112}
                    height={112}
                    className={styles.qrImg}
                />
            </div>
            <div className={styles.qrMeta}>
                <span className={styles.qrKicker}>FAST COUNTER PICKUP PASS</span>
                <strong className={styles.qrOrderNum}>Order #{orderNumber}</strong>
                <p className={styles.qrHint}>
                    Show this QR code at the butcher counter so our team can pull up your ticket in one scan.
                </p>
            </div>
        </div>
    );
}

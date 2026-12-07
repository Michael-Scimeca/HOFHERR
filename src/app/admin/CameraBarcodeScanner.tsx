'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './weigh-panel.module.css';

interface CameraBarcodeScannerProps {
    onDetected: (rawCode: string) => void;
    onClose: () => void;
}

export default function CameraBarcodeScanner({
    onDetected,
    onClose,
}: CameraBarcodeScannerProps) {
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const onDetectedRef = useRef(onDetected);
    const [status, setStatus] = useState<'starting' | 'scanning' | 'error'>('starting');
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    useEffect(() => {
        onDetectedRef.current = onDetected;
    }, [onDetected]);

    useEffect(() => {
        let cancelled = false;
        let stopControls: { stop: () => void } | null = null;

        const startScanner = async () => {
            if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
                setStatus('error');
                setErrorMsg('Camera access requires HTTPS and a browser with camera support (Safari on iPad/iPhone or Chrome).');
                return;
            }
            try {
                const { BrowserMultiFormatReader } = await import('@zxing/browser');
                if (cancelled || !videoRef.current) return;

                const reader = new BrowserMultiFormatReader();
                const controls = await reader.decodeFromConstraints(
                    {
                        audio: false,
                        video: {
                            facingMode: { ideal: 'environment' },
                            width: { ideal: 1280 },
                            height: { ideal: 720 },
                        },
                    },
                    videoRef.current,
                    (result) => {
                        if (cancelled || !result) return;
                        const text = result.getText().trim();
                        if (text) {
                            controls.stop();
                            onDetectedRef.current(text);
                        }
                    }
                );
                if (cancelled) {
                    controls.stop();
                    return;
                }
                stopControls = controls;
                setStatus('scanning');
            } catch (err) {
                if (cancelled) return;
                setStatus('error');
                const msg = err instanceof Error ? err.message : 'Could not access camera.';
                setErrorMsg(
                    /NotAllowedError|Permission/i.test(msg)
                        ? 'Camera permission was blocked. Allow camera access in Safari / Chrome settings and try again.'
                        : msg
                );
            }
        };

        void startScanner();

        return () => {
            cancelled = true;
            try {
                stopControls?.stop();
            } catch {
                // ignore cleanup errors
            }
        };
    }, []);

    return (
        <div className={styles.cameraScannerBox} role="region" aria-label="Camera barcode scanner">
            <div className={styles.cameraScannerHead}>
                <span className={styles.posKeypadTitle}>
                    📷 {status === 'starting' ? 'Opening Rear Camera…' : status === 'scanning' ? 'Hold Meat Sticker Barcode in Frame' : 'Camera Unavailable'}
                </span>
                <button type="button" className={styles.scaleBtn} onClick={onClose}>
                    Close Camera
                </button>
            </div>
            {errorMsg ? (
                <div className={styles.scaleError}>{errorMsg}</div>
            ) : (
                <div className={styles.cameraViewport}>
                    <video
                        ref={videoRef}
                        className={styles.cameraVideo}
                        playsInline
                        muted
                        autoPlay
                    />
                    <div className={styles.cameraLaser} aria-hidden="true" />
                </div>
            )}
        </div>
    );
}

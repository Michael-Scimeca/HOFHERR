/**
 * Browser-native commercial scale reader for Hofherr Meat Co. Admin.
 *
 * Supports two zero-install standards in Chrome / Edge:
 * 1. Web Serial API (USB-to-Serial / RS-232 scales: CAS PD-II/SW, Brecknell 6702U/6710U,
 *    Mettler Toledo Ariva-S/PS60, Hobart, Ohaus, Adam Equipment).
 * 2. WebHID API (USB HID Point-of-Sale Usage Page 0x8D scales: Dymo, Fairbanks,
 *    Brecknell/Mettler USB-HID mode).
 *
 * All readings are normalized to pounds (lb) rounded to 2 decimal places.
 */

export interface ScaleReading {
    /** Weight normalized to pounds (lb). */
    pounds: number;
    /** Raw unit reported by the scale. */
    unit: 'lb' | 'oz' | 'kg' | 'g';
    /** True when the scale reports a stable (settled) reading. */
    stable: boolean;
}

export interface ScaleConnection {
    mode: 'serial' | 'hid';
    label: string;
    disconnect: () => Promise<void>;
}

const OZ_PER_LB = 16;
const LB_PER_KG = 2.20462262;
const LB_PER_G = 0.00220462262;

function round2(n: number): number {
    return Math.round(n * 100) / 100;
}

/**
 * Parse common NTEP / commercial ASCII serial weight frames:
 *   "ST,GS,+  9.14lb"
 *   "US,NT,  2.35 lb"
 *   "09.14 LB"
 *   "14.62 oz"
 *   "4.150 kg"
 */
export function parseSerialWeightLine(rawLine: string): ScaleReading | null {
    const line = rawLine.trim();
    if (!line) return null;

    const match = line.match(/([+-]?\s*\d+(?:\.\d+)?)\s*(lbs?|oz|kg|g)\b/i);
    if (!match) return null;

    const value = Number.parseFloat(match[1].replace(/\s+/g, ''));
    if (!Number.isFinite(value) || value < 0) return null;

    const rawUnit = match[2].toLowerCase();
    const unit: ScaleReading['unit'] =
        rawUnit.startsWith('lb') ? 'lb' : rawUnit === 'oz' ? 'oz' : rawUnit === 'kg' ? 'kg' : 'g';

    let pounds = value;
    if (unit === 'oz') pounds = value / OZ_PER_LB;
    else if (unit === 'kg') pounds = value * LB_PER_KG;
    else if (unit === 'g') pounds = value * LB_PER_G;

    const unstable = /\b(US|M|MOTION|UNSTABLE)\b/i.test(line);
    return {
        pounds: round2(pounds),
        unit,
        stable: !unstable,
    };
}

/**
 * Parse standard USB HID Point-of-Sale Scale Input Report (Usage Page 0x8D).
 * Byte 0: Status (0x02 = zero, 0x03 = in motion, 0x04 = stable positive, 0x05 = under zero, 0x06 = over weight)
 * Byte 1: Unit (0x02 = g, 0x03 = kg, 0x0B = oz, 0x0C = lb)
 * Byte 2: Signed 8-bit scaling exponent (e.g. -2 => * 10^-2)
 * Bytes 3-4: Unsigned 16-bit little-endian weight
 */
export function parseHidScaleReport(data: DataView): ScaleReading | null {
    if (data.byteLength < 5) return null;
    const status = data.getUint8(0);
    const unitCode = data.getUint8(1);
    const exponent = data.getInt8(2);
    const rawWeight = data.getUint16(3, true);

    if (status === 0x05 || status === 0x06) return null; // under zero or overweight error
    const scaled = rawWeight * Math.pow(10, exponent);
    if (!Number.isFinite(scaled) || scaled < 0) return null;

    let unit: ScaleReading['unit'] = 'lb';
    let pounds = scaled;
    if (unitCode === 0x0b) {
        unit = 'oz';
        pounds = scaled / OZ_PER_LB;
    } else if (unitCode === 0x03) {
        unit = 'kg';
        pounds = scaled * LB_PER_KG;
    } else if (unitCode === 0x02) {
        unit = 'g';
        pounds = scaled * LB_PER_G;
    }

    return {
        pounds: round2(pounds),
        unit,
        stable: status === 0x04 || status === 0x02,
    };
}

export function isWebSerialSupported(): boolean {
    return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export function isWebHidSupported(): boolean {
    return typeof navigator !== 'undefined' && 'hid' in navigator;
}

/** Connect to a USB/RS-232 serial scale via Web Serial API (Chrome/Edge). */
export async function connectSerialScale(
    onReading: (reading: ScaleReading) => void,
    onError?: (message: string) => void
): Promise<ScaleConnection> {
    if (!isWebSerialSupported()) {
        throw new Error('Web Serial is not supported in this browser. Open Admin in Chrome or Edge on desktop.');
    }

    type SerialPortLike = {
        open: (opts: { baudRate: number }) => Promise<void>;
        close: () => Promise<void>;
        readable: ReadableStream<Uint8Array> | null;
    };
    const serial = (navigator as unknown as { serial: { requestPort: () => Promise<SerialPortLike> } }).serial;
    const port = await serial.requestPort();
    await port.open({ baudRate: 9600 });

    let stopped = false;
    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    const decoder = new TextDecoder();

    const readLoop = async () => {
        let buffer = '';
        try {
            while (!stopped && port.readable) {
                reader = port.readable.getReader();
                try {
                    while (!stopped) {
                        const { value, done } = await reader.read();
                        if (done) break;
                        if (value) {
                            buffer += decoder.decode(value, { stream: true });
                            const lines = buffer.split(/\r?\n|\r/);
                            buffer = lines.pop() ?? '';
                            for (const line of lines) {
                                const parsed = parseSerialWeightLine(line);
                                if (parsed) onReading(parsed);
                            }
                        }
                    }
                } finally {
                    reader.releaseLock();
                    reader = null;
                }
            }
        } catch (err) {
            if (!stopped && onError) {
                onError(err instanceof Error ? err.message : 'Serial scale disconnected.');
            }
        }
    };

    void readLoop();

    return {
        mode: 'serial',
        label: 'USB / Serial Scale',
        disconnect: async () => {
            stopped = true;
            try {
                await reader?.cancel();
            } catch {
                // ignore
            }
            try {
                await port.close();
            } catch {
                // ignore
            }
        },
    };
}

/** Connect to a USB HID Point-of-Sale scale via WebHID API (Chrome/Edge). */
export async function connectHidScale(
    onReading: (reading: ScaleReading) => void
): Promise<ScaleConnection> {
    if (!isWebHidSupported()) {
        throw new Error('WebHID is not supported in this browser. Open Admin in Chrome or Edge on desktop.');
    }

    type HidDeviceLike = {
        productName?: string;
        opened: boolean;
        open: () => Promise<void>;
        close: () => Promise<void>;
        addEventListener: (type: 'inputreport', cb: (e: { data: DataView }) => void) => void;
        removeEventListener: (type: 'inputreport', cb: (e: { data: DataView }) => void) => void;
    };
    const hid = (
        navigator as unknown as {
            hid: { requestDevice: (opts: { filters: { usagePage: number }[] }) => Promise<HidDeviceLike[]> };
        }
    ).hid;

    const devices = await hid.requestDevice({ filters: [{ usagePage: 0x8d }] });
    const device = devices[0];
    if (!device) {
        throw new Error('No USB HID scale selected.');
    }
    if (!device.opened) {
        await device.open();
    }

    const handleReport = (event: { data: DataView }) => {
        const parsed = parseHidScaleReport(event.data);
        if (parsed) onReading(parsed);
    };
    device.addEventListener('inputreport', handleReport);

    return {
        mode: 'hid',
        label: device.productName || 'USB HID Scale',
        disconnect: async () => {
            device.removeEventListener('inputreport', handleReport);
            try {
                await device.close();
            } catch {
                // ignore
            }
        },
    };
}

export interface ParsedScaleBarcode {
    plu: string;
    pounds: number;
    embeddedValue: number;
    mode: 'price' | 'weight';
    /** True when the GS1 UPC-A Type 2 4-digit price-verifier digit matched */
    priceCheckVerified?: boolean;
}

const GS1_W2_MINUS = [0, 2, 4, 6, 8, 9, 1, 3, 5, 7];
const GS1_W3 = [0, 3, 6, 9, 2, 5, 8, 1, 4, 7];
const GS1_W5_MINUS = [0, 5, 9, 4, 8, 3, 7, 2, 6, 1];

/** GS1 US 4-digit price-verifier digit for UPC-A Type 2 variable-measure labels (`2 PPPPP X VVVV C`). */
export function computeGs1PriceVerifierDigit(fourDigitPrice: string): number {
    if (!/^\d{4}$/.test(fourDigitPrice)) return -1;
    const d1 = Number(fourDigitPrice[0]);
    const d2 = Number(fourDigitPrice[1]);
    const d3 = Number(fourDigitPrice[2]);
    const d4 = Number(fourDigitPrice[3]);
    const sum = GS1_W2_MINUS[d1] + GS1_W2_MINUS[d2] + GS1_W3[d3] + GS1_W5_MINUS[d4];
    return (sum * 3) % 10;
}

/** Validate standard 12-digit UPC-A check digit. */
export function isValidUpcACheckDigit(code12: string): boolean {
    if (!/^\d{12}$/.test(code12)) return false;
    let oddSum = 0;
    let evenSum = 0;
    for (let i = 0; i < 11; i++) {
        const d = Number(code12[i]);
        if (i % 2 === 0) oddSum += d;
        else evenSum += d;
    }
    const expected = (10 - ((oddSum * 3 + evenSum) % 10)) % 10;
    return expected === Number(code12[11]);
}

/**
 * Parse US retail variable-measure meat/deli scale barcodes printed by Hobart, CAS,
 * Digi, Mettler Toledo, and Ishida label scales:
 *   - 12-digit UPC-A starting with "2": 2 [5-digit PLU] [X price-verifier + 4-digit price | 5-digit value] [C check]
 *   - 13-digit EAN-13 starting with "02" or "20"-"29"
 *
 * In 'price' mode (most US butcher scales), validates the GS1 4-digit price-verifier digit
 * so `$0.01–$99.99` labels never misread the verifier digit as hundreds of dollars.
 */
export function parseScaleBarcode(
    raw: string,
    mode: 'price' | 'weight',
    pricePerLb?: number
): ParsedScaleBarcode | null {
    const digits = String(raw || '').replace(/\D/g, '');
    let normalized = digits;

    // 13-digit EAN-13 starting with "02" is a standard 12-digit UPC-A "2..." with leading 0
    if (normalized.length === 13 && normalized.startsWith('02')) {
        normalized = normalized.slice(1);
    }

    let plu = '';
    let rawValStr = '';
    let priceCheckVerified = false;

    if (normalized.length === 12 && normalized.startsWith('2')) {
        plu = normalized.slice(1, 6);
        const fiveDigits = normalized.slice(6, 11);
        const verifierDigit = Number(fiveDigits[0]);
        const fourDigitPrice = fiveDigits.slice(1);
        if (mode === 'price' && computeGs1PriceVerifierDigit(fourDigitPrice) === verifierDigit) {
            rawValStr = fourDigitPrice;
            priceCheckVerified = true;
        } else {
            rawValStr = fiveDigits;
        }
    } else if (normalized.length === 13 && normalized.startsWith('2')) {
        // EAN-13 in-store 2X PPPP VVVVV C
        plu = normalized.slice(2, 7);
        rawValStr = normalized.slice(7, 12);
    } else {
        return null;
    }

    const centsOrHundredths = Number.parseInt(rawValStr, 10);
    if (!Number.isFinite(centsOrHundredths) || centsOrHundredths <= 0) return null;

    const embeddedValue = round2(centsOrHundredths / 100);

    if (mode === 'weight') {
        return {
            plu,
            pounds: embeddedValue,
            embeddedValue,
            mode: 'weight',
        };
    }

    if (!pricePerLb || pricePerLb <= 0) return null;
    const pounds = round2(embeddedValue / pricePerLb);
    if (!Number.isFinite(pounds) || pounds <= 0) return null;

    return {
        plu,
        pounds,
        embeddedValue,
        mode: 'price',
        priceCheckVerified,
    };
}

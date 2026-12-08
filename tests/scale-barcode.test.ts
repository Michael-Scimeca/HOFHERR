import { describe, expect, it } from 'vitest';
import {
    computeGs1PriceVerifierDigit,
    isValidUpcACheckDigit,
    parseScaleBarcode,
} from '@/lib/scaleReader';

describe('GS1 UPC-A Type 2 variable-measure scale barcodes', () => {
    it('computes the GS1 4-digit price-verifier digit accurately', () => {
        // $12.34 -> W2-(1)=2, W2-(2)=4, W3(3)=9, W5-(4)=8 -> sum=23 -> (23*3)%10 = 9
        expect(computeGs1PriceVerifierDigit('1234')).toBe(9);
        // $45.99 -> W2-(4)=8, W2-(5)=9, W3(9)=7, W5-(9)=1 -> sum=25 -> (25*3)%10 = 5
        expect(computeGs1PriceVerifierDigit('4599')).toBe(5);
    });

    it('strips verified GS1 price-verifier digit so $45.99 is not read as $545.99', () => {
        // 2 + PLU 12345 + verifier 5 + price 4599 + check digit 0
        const parsed = parseScaleBarcode('212345545990', 'price', 22.995);
        expect(parsed).not.toBeNull();
        expect(parsed?.priceCheckVerified).toBe(true);
        expect(parsed?.embeddedValue).toBe(45.99);
        expect(parsed?.pounds).toBe(2);
    });

    it('validates standard 12-digit UPC-A check digits', () => {
        expect(isValidUpcACheckDigit('036000291452')).toBe(true);
        expect(isValidUpcACheckDigit('036000291453')).toBe(false);
    });
});

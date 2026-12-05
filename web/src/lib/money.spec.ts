import { describe, expect, it } from 'vitest';
import {
	eurosToCents,
	formatCents,
	formatEuroTondi,
	formatPercent,
	parseAmountToCents
} from './money';

describe('parseAmountToCents', () => {
	it.each([
		['12,50', 1250],
		['12.50', 1250],
		['12,5', 1250],
		['3', 300],
		['€ 3,99', 399],
		['3,99 EUR', 399],
		['1.234,56', 123456],
		['1,234.56', 123456],
		['1.234', 123400],
		['1,234,567', 123456700],
		['-4,20', -420],
		['0,07', 7]
	])('%s → %i', (input, cents) => {
		expect(parseAmountToCents(input)).toBe(cents);
	});

	it.each(['', 'abc', '12,345', '12.', '1,2,3', '--3'])('"%s" non è un importo', (input) => {
		expect(parseAmountToCents(input)).toBeNull();
	});
});

describe('formatCents', () => {
	it('formatta in italiano', () => {
		expect(formatCents(123456, 'it').replace(/\s/g, ' ')).toBe('1234,56 €');
	});
	it('formatta in inglese', () => {
		expect(formatCents(1250, 'en')).toBe('€12.50');
	});
});

describe('eurosToCents', () => {
	it('arrotonda i float della v1', () => {
		expect(eurosToCents(19.99)).toBe(1999);
		expect(eurosToCents(0.1 + 0.2)).toBe(30);
	});

	it('formatta euro tondi e percentuali', () => {
		expect(formatEuroTondi(123_456, 'it')).toBe('1235\u00a0€');
		expect(formatEuroTondi(1_234_567, 'it')).toBe('12.346\u00a0€');
		expect(formatPercent(0.462, 'it')).toBe('46%');
	});
});

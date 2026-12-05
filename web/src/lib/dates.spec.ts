import { describe, expect, it } from 'vitest';
import {
	formatDay,
	formatMonth,
	formatMonthShort,
	fromYmd,
	toYmd,
	todayYmd,
	ymdLocale
} from './dates';

describe('date delle spese', () => {
	it('andata e ritorno senza spostamenti di fuso', () => {
		expect(fromYmd('2026-12-01')).toBe('2026-12-01 00:00:00.000Z');
		expect(toYmd(fromYmd('2026-12-01'))).toBe('2026-12-01');
	});
	it('rifiuta date malformate', () => {
		expect(() => fromYmd('01/12/2026')).toThrow();
	});
	it('oggi nel fuso locale', () => {
		expect(todayYmd(new Date(2026, 0, 9, 23, 59))).toBe('2026-01-09');
	});
	it('formatta giorno e mese', () => {
		expect(formatDay('2026-12-05', 'it')).toBe('5 dic 2026');
		expect(formatMonth('2026-12', 'it')).toBe('dicembre 2026');
		expect(formatMonth('2026-12', 'en')).toBe('December 2026');
		expect(formatMonthShort('2026-03', 'it')).toBe('mar');
		expect(formatMonthShort('2026-01', 'fr')).toBe('janv');
	});

	it('ricava il giorno locale da un istante di PocketBase', () => {
		expect(ymdLocale('2026-12-05 12:00:00.000Z')).toBe('2026-12-05');
		const sera = new Date(2026, 11, 5, 23, 30); // le 23:30 locali restano il 5 anche se in UTC è già il 6
		expect(ymdLocale(sera.toISOString().replace('T', ' '))).toBe('2026-12-05');
	});
});

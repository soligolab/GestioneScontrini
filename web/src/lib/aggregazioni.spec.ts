import { describe, expect, it } from 'vitest';
import { corrisponde, raggruppaPerMese, totale, totaliPer } from './aggregazioni';

const s = (data: string, importo_cent: number, chi = 'a') => ({
	data: `${data} 00:00:00.000Z`,
	importo_cent,
	chi
});

describe('raggruppaPerMese', () => {
	it('raggruppa dal mese più recente con i totali', () => {
		const gruppi = raggruppaPerMese([
			s('2026-11-30', 100),
			s('2026-12-01', 250),
			s('2026-12-15', 50),
			s('2025-12-31', 7)
		]);
		expect(gruppi.map((g) => [g.mese, g.totale_cent, g.voci.length])).toEqual([
			['2026-12', 300, 2],
			['2026-11', 100, 1],
			['2025-12', 7, 1]
		]);
	});
	it('elenco vuoto', () => {
		expect(raggruppaPerMese([])).toEqual([]);
	});
});

describe('totali', () => {
	it('somma in centesimi, senza errori di arrotondamento', () => {
		expect(totale([s('2026-01-01', 10), s('2026-01-01', 20)])).toBe(30);
	});
	it('per chiave, dal totale più alto', () => {
		const r = totaliPer(
			[s('2026-01-01', 10, 'x'), s('2026-01-02', 50, 'y'), s('2026-01-03', 5, 'x')],
			(v) => v.chi
		);
		expect(r).toEqual([
			{ chiave: 'y', totale_cent: 50, conteggio: 1 },
			{ chiave: 'x', totale_cent: 15, conteggio: 2 }
		]);
	});
});

describe('corrisponde', () => {
	it('tutte le parole, senza badare a maiuscole e accenti', () => {
		expect(corrisponde('caffe bar', ['Bar Centrale', 'Caffè e brioche'])).toBe(true);
		expect(corrisponde('caffe pizzeria', ['Bar Centrale', 'Caffè'])).toBe(false);
		expect(corrisponde('  ', ['qualsiasi'])).toBe(true);
	});
});

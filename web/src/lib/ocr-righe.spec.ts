import { describe, expect, it } from 'vitest';
import { righeDaParole, type Parola } from './ocr-righe';

const p = (testo: string, x: number, y: number, h = 20): Parola => ({
	testo,
	x,
	y,
	w: testo.length * 12,
	h
});

/** Come una foto storta: più a destra, più in basso. */
const storta = (parole: Parola[], pendenza: number) =>
	parole.map((q) => ({ ...q, y: q.y + (q.x + q.w / 2) * pendenza }));

const SCONTRINO = [
	// prima la colonna dei nomi, poi quella dei prezzi: l'ordine in cui le legge l'OCR
	...[p('PANE', 10, 100), p('COMUNE', 66, 100), p('LATTE', 10, 130), p('FRESCO', 80, 130)],
	...[p('TOTALE', 10, 160), p('COMPLESSIVO', 90, 160)],
	...[p('1,20', 600, 101), p('1,59', 600, 129), p('2,79', 600, 161)]
];
const ATTESO = ['PANE COMUNE   1,20', 'LATTE FRESCO   1,59', 'TOTALE COMPLESSIVO   2,79'];

describe('righe dalle coordinate', () => {
	it('riunisce nomi e prezzi letti come colonne separate', () => {
		expect(righeDaParole(SCONTRINO)).toEqual(ATTESO);
	});
	it('anche se la foto è storta', () => {
		const tante = [
			...SCONTRINO,
			...[p('VIA', 10, 40), p('DELLE', 54, 40), p('PROVE', 122, 40), p('DODICI', 190, 40)]
		];
		for (const pendenza of [0.05, -0.05])
			expect(righeDaParole(storta(tante, pendenza))).toEqual(['VIA DELLE PROVE DODICI', ...ATTESO]);
	});
	it('niente parole, niente righe', () => {
		expect(righeDaParole([])).toEqual([]);
		expect(righeDaParole([p(' ', 0, 0)])).toEqual([]);
	});
});

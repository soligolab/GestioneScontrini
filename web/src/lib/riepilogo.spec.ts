import { describe, expect, it } from 'vitest';
import {
	anniContinui,
	anniPresenti,
	colonne,
	esercentiPerAnno,
	mesiDaContare,
	mesiDellAnno,
	nellAnno,
	piuCaro,
	primiEAltri,
	tacche
} from './riepilogo';

const s = (data: string, importo_cent: number, chi = 'a', dove = 'x') => ({
	data: `${data} 00:00:00.000Z`,
	importo_cent,
	chi,
	dove
});

const spese = [
	s('2024-03-10', 1000, 'a', 'forno'),
	s('2024-03-20', 500, 'b', 'forno'),
	s('2024-11-02', 2000, 'a', 'bar'),
	s('2022-01-15', 300, 'b', 'bar')
];

describe('riepiloghi', () => {
	it('anni presenti e anni continui', () => {
		expect(anniPresenti(spese)).toEqual(['2024', '2022']);
		expect(anniContinui(spese)).toEqual(['2022', '2023', '2024']);
		expect(anniContinui([])).toEqual([]);
		expect(nellAnno(spese, '2022')).toHaveLength(1);
		expect(nellAnno(spese, null)).toHaveLength(4);
	});

	it('colonne per mese divise per serie', () => {
		const mesi = mesiDellAnno('2024');
		expect(mesi).toHaveLength(12);
		expect(mesi[0]).toBe('2024-01');
		const cols = colonne(nellAnno(spese, '2024'), mesi, (x) => x.chi);
		expect(cols[2]).toEqual({ periodo: '2024-03', valori: { a: 1000, b: 500 }, totale: 1500 });
		expect(cols[0].totale).toBe(0);
		expect(piuCaro(cols)?.periodo).toBe('2024-11');
		expect(piuCaro(colonne([], mesi, () => ''))).toBeNull();
	});

	it('colonne per anno, anche quelli vuoti', () => {
		const cols = colonne(spese, anniContinui(spese), (x) => x.chi);
		expect(cols.map((c) => c.totale)).toEqual([300, 0, 3500]);
	});

	it('tacche pulite', () => {
		expect(tacche(0)).toEqual([0]);
		expect(tacche(100_000)).toEqual([0, 25_000, 50_000, 75_000, 100_000]);
		expect(tacche(93_000)).toEqual([0, 25_000, 50_000, 75_000, 100_000]);
		expect(tacche(1_234)).toEqual([0, 500, 1_000, 1_500]);
		expect(tacche(70_000)).toEqual([0, 20_000, 40_000, 60_000, 80_000]);
	});

	it('primi e altri', () => {
		const voci = [5, 4, 3, 2, 1].map((t, i) => ({ chiave: `k${i}`, totale_cent: t, conteggio: 1 }));
		const r = primiEAltri(voci, 2);
		expect(r.primi.map((v) => v.chiave)).toEqual(['k0', 'k1']);
		expect(r.altri).toEqual({ chiave: '', totale_cent: 6, conteggio: 3 });
		expect(r.quanti).toBe(3);
		// un solo avanzo non diventa "altri (1)": si mostra e basta
		expect(primiEAltri(voci, 4).altri).toBeNull();
	});

	it('mesi su cui fare la media', () => {
		const oggi = new Date(2024, 10, 20); // novembre 2024
		expect(mesiDaContare(spese, '2024', oggi)).toBe(11);
		expect(mesiDaContare(spese, '2022', oggi)).toBe(12);
		expect(mesiDaContare(spese, null, oggi)).toBe(35); // gen 2022 → nov 2024
		expect(mesiDaContare(spese, null, new Date(2026, 0, 1))).toBe(35); // fino all'ultima spesa
		expect(mesiDaContare([], null, oggi)).toBe(0);
	});

	it('esercenti per anno', () => {
		const t = esercentiPerAnno(spese, (x) => x.dove, ['2022', '2023', '2024']);
		expect(t[0]).toEqual({
			chiave: 'bar',
			perAnno: { '2022': 300, '2023': 0, '2024': 2000 },
			totale: 2300
		});
		expect(t[1].chiave).toBe('forno');
	});
});

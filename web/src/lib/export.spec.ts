import { describe, expect, it } from 'vitest';
import { cellaCsv, csv, descriviFiltri, importoCsv, nomeFile, righeExport } from './export';
import { filtriVuoti, SENZA_CATEGORIA, SENZA_FONDO } from './filtri';

const spesa = (
	data: string,
	importo_cent: number,
	esercente: string,
	descrizione = '',
	ricevute: string[] = []
) => ({
	data: `${data} 00:00:00.000Z`,
	importo_cent,
	persona: 'p1',
	categoria: '',
	esercente: 'e1',
	descrizione,
	ricevute,
	expand: { esercente: { nome: esercente }, persona: { nome: 'Anna' } }
});

describe('export', () => {
	const conFondo = spesa('2024-03-10', 123456, 'Forno; Bianchi', 'pane "buono"', ['a.pdf']);
	const righe = righeExport([
		{ ...conFondo, expand: { ...conFondo.expand, fondo: { nome: 'Buoni' } } },
		spesa('2024-03-11', -250, 'Edicola', '=SOMMA(A1)')
	]);

	it('righe dalle spese', () => {
		expect(righe[0]).toEqual({
			data: '2024-03-10',
			esercente: 'Forno; Bianchi',
			persona: 'Anna',
			categoria: '',
			fondo: 'Buoni',
			descrizione: 'pane "buono"',
			importo_cent: 123456,
			ricevute: 1
		});
	});

	it('importi senza migliaia, con la virgola o il punto', () => {
		expect(importoCsv(123456, 'it')).toBe('1234,56');
		expect(importoCsv(-250, 'it')).toBe('-2,50');
		expect(importoCsv(123456, 'en')).toBe('1234.56');
	});

	it('celle: virgolette quando servono, niente formule', () => {
		expect(cellaCsv('semplice', ';')).toBe('semplice');
		expect(cellaCsv('a;b', ';')).toBe('"a;b"');
		expect(cellaCsv('a,b', ';')).toBe('a,b');
		expect(cellaCsv('di "lui"', ';')).toBe('"di ""lui"""');
		expect(cellaCsv('riga\nnuova', ';')).toBe('"riga\nnuova"');
		expect(cellaCsv('=1+1', ';')).toBe("'=1+1");
		expect(cellaCsv('-sconto', ';')).toBe("'-sconto");
	});

	it('CSV italiano completo, con BOM e totale', () => {
		const testo = csv(righe, 'it');
		expect(testo.startsWith('﻿')).toBe(true);
		const linee = testo.slice(1).trimEnd().split('\r\n');
		expect(linee).toEqual([
			'Data;Esercente;Persona;Categoria;Fondo;Descrizione;Importo;Scontrini allegati',
			'2024-03-10;"Forno; Bianchi";Anna;;Buoni;"pane ""buono""";1234,56;1',
			"2024-03-11;Edicola;Anna;;;'=SOMMA(A1);-2,50;0",
			'Totale;;;;;;1232,06;'
		]);
	});

	it('CSV inglese con la virgola come separatore', () => {
		expect(csv(righe, 'en').split('\r\n')[2]).toBe("2024-03-11,Edicola,Anna,,,'=SOMMA(A1),-2.50,0");
	});

	it('descrive i filtri a parole', () => {
		const nomi = {
			persone: [{ id: 'p1', nome: 'Anna' }],
			categorie: [{ id: 'c1', nome: 'Casa' }],
			esercenti: [{ id: 'e1', nome: 'Forno' }],
			fondi: [{ id: 'f1', nome: 'Buoni' }]
		};
		expect(descriviFiltri(filtriVuoti(), nomi, 'it')).toEqual([]);
		expect(
			descriviFiltri(
				{
					...filtriVuoti(),
					persone: ['p1'],
					categorie: ['c1', SENZA_CATEGORIA],
					fondi: ['f1', SENZA_FONDO],
					anni: ['2024', '2023'],
					mesi: ['04', '01'],
					da: '2024-01-01',
					min: 1000,
					testo: ' pane '
				},
				nomi,
				'it'
			)
		).toEqual([
			'Testo: «pane»',
			'Persone: Anna',
			'Categorie: Casa, Senza categoria',
			'Fondi: Buoni, Senza fondo',
			'Anni: 2023, 2024',
			'Mesi: gen, apr',
			'Dal 1 gen 2024',
			'Importo minimo: 10,00 €'
		]);
	});

	it('nome del file con la data di oggi', () => {
		expect(nomeFile('csv', new Date(2026, 11, 6))).toBe('spese-2026-12-06.csv');
	});
});

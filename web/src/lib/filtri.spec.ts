import { describe, expect, it } from 'vitest';
import {
	applica,
	daQuery,
	filtriVuoti,
	inQuery,
	ordina,
	quantiAttivi,
	SENZA_CATEGORIA,
	SENZA_FONDO,
	type Filtri
} from './filtri';

const s = (
	id: string,
	data: string,
	importo_cent: number,
	persona: string,
	categoria: string,
	esercente: string,
	descrizione = ''
) => ({
	id,
	data: `${data} 00:00:00.000Z`,
	importo_cent,
	persona,
	categoria,
	esercente,
	descrizione,
	created: `${data} 10:00:00.000Z`,
	expand: { esercente: { nome: esercente === 'e1' ? 'Forno Bianchi' : 'Edicola' } }
});

const spese = [
	s('1', '2023-12-31', 1000, 'anna', 'c1', 'e1', 'pane'),
	s('2', '2024-01-15', 2500, 'bruno', '', 'e2'),
	s('3', '2024-03-01', 500, 'anna', 'c2', 'e1'),
	s('4', '2024-03-20', -300, 'bruno', 'c1', 'e2', 'reso')
];

const con = (parziale: Partial<Filtri>): Filtri => ({ ...filtriVuoti(), ...parziale });
const ids = (l: { id: string }[]) => l.map((x) => x.id);

describe("filtri dell'analisi", () => {
	it('senza filtri passa tutto', () => {
		expect(applica(spese, filtriVuoti())).toHaveLength(4);
		expect(quantiAttivi(filtriVuoti())).toBe(0);
	});

	it('liste: dentro una lista "o", tra liste diverse "e"', () => {
		expect(ids(applica(spese, con({ persone: ['anna'] })))).toEqual(['1', '3']);
		expect(ids(applica(spese, con({ persone: ['anna', 'bruno'], esercenti: ['e2'] })))).toEqual([
			'2',
			'4'
		]);
		expect(ids(applica(spese, con({ categorie: [SENZA_CATEGORIA] })))).toEqual(['2']);
		expect(ids(applica(spese, con({ categorie: ['c1', SENZA_CATEGORIA] })))).toEqual([
			'1',
			'2',
			'4'
		]);
	});

	it('fondi, comprese le spese che non ce l’hanno, anche nell’indirizzo', () => {
		const conFondi = spese.map((x) => ({ ...x, fondo: x.id === '1' ? 'f1' : '' }));
		expect(ids(applica(conFondi, con({ fondi: ['f1'] })))).toEqual(['1']);
		expect(ids(applica(conFondi, con({ fondi: [SENZA_FONDO] })))).toEqual(['2', '3', '4']);
		const f = con({ fondi: ['f1', SENZA_FONDO] });
		expect(daQuery(inQuery(f))).toEqual(f);
		expect(quantiAttivi(f)).toBe(1);
	});

	it('anni, mesi e periodo (estremi compresi)', () => {
		expect(ids(applica(spese, con({ anni: ['2024'], mesi: ['03'] })))).toEqual(['3', '4']);
		expect(ids(applica(spese, con({ mesi: ['12', '01'] })))).toEqual(['1', '2']);
		expect(ids(applica(spese, con({ da: '2024-01-15', a: '2024-03-01' })))).toEqual(['2', '3']);
		expect(ids(applica(spese, con({ a: '2023-12-31' })))).toEqual(['1']);
	});

	it('importo minimo e massimo (estremi compresi, anche negativi)', () => {
		expect(ids(applica(spese, con({ min: 1000 })))).toEqual(['1', '2']);
		expect(ids(applica(spese, con({ max: 500 })))).toEqual(['3', '4']);
		expect(ids(applica(spese, con({ min: 0, max: 1000 })))).toEqual(['1', '3']);
	});

	it('testo libero su esercente e descrizione', () => {
		expect(ids(applica(spese, con({ testo: 'forno' })))).toEqual(['1', '3']);
		expect(ids(applica(spese, con({ testo: 'forno pane' })))).toEqual(['1']);
	});

	it('conta i filtri attivi', () => {
		expect(quantiAttivi(con({ persone: ['a', 'b'], min: 0, testo: '  ' }))).toBe(2);
	});

	it("andata e ritorno nell'indirizzo della pagina", () => {
		const f = con({
			persone: ['anna', 'bruno'],
			categorie: [SENZA_CATEGORIA],
			anni: ['2024'],
			mesi: ['03'],
			da: '2024-01-01',
			min: 0,
			max: 12550,
			testo: 'forno'
		});
		const q = inQuery(f);
		expect(q.toString()).toBe(
			'persona=anna&persona=bruno&categoria=-&anno=2024&mese=03&da=2024-01-01&min=0&max=12550&testo=forno'
		);
		expect(daQuery(new URLSearchParams(q.toString()))).toEqual(f);
	});

	it("dall'indirizzo scarta i valori non validi", () => {
		const f = daQuery(new URLSearchParams('anno=24&mese=13&mese=02&da=ieri&min=1,5&max=abc'));
		expect(f).toEqual(con({ mesi: ['02'] }));
	});

	it('ordina per data (poi inserimento) o per importo', () => {
		expect(ids(ordina(spese, 'data'))).toEqual(['4', '3', '2', '1']);
		expect(ids(ordina(spese, 'importo'))).toEqual(['2', '1', '3', '4']);
	});
});

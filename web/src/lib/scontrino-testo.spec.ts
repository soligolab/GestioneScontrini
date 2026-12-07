import { describe, expect, it } from 'vitest';
import { corrisponde } from './aggregazioni';
import { datiPerIA, maschera, testoPerRicerca, unisciPagine } from './scontrino-testo';

// Scontrini inventati: nomi, indirizzi, codici e importi non sono di nessuno.
const FOTO_1 = `
SUPERMERCATO ESEMPIO S.R.L.
VIA DELLE PROVE 12 - CITTAFINTA
C.F. e P.IVA 01234567890
DOCUMENTO COMMERCIALE
di vendita o prestazione
--------------------------
DESCRIZIONE        IVA   Prezzo(€)
PANNOLINI TG 4     22%   12,90
LATTE INTERO 1L    4%     1,29
2 x 0,85
YOGURT BIANCO      10%    1,70
MELE GOLDEN        4%     2,35`;
const FOTO_2 = `
YOGURT BIANC0      10%    1,70
MELE GOLDEN        4%     2,35
DETERSIVO PIATTI   22%    1,99
SCONTO SOCI               -0,50
TOTALE COMPLESSIVO       19,73
di cui IVA                3,10
Pagamento elettronico    19,73
CARTA **** **** **** 4321
CASSIERE: PAOLINA
TESSERA 2900123456789
COD. LOTTERIA ABCD1234
05-12-2026 18:42
DOCUMENTO N. 0123-0045`;

describe('più foto dello stesso scontrino', () => {
	it('le righe riprese due volte restano una volta sola, anche lette un po’ diverse', () => {
		const r = unisciPagine([FOTO_1, FOTO_2]);
		expect(r.filter((x) => x.startsWith('YOGURT'))).toHaveLength(1);
		expect(r.filter((x) => x.startsWith('MELE'))).toHaveLength(1);
		expect(r.findIndex((x) => x.startsWith('DETERSIVO'))).toBe(
			r.findIndex((x) => x.startsWith('MELE')) + 1
		);
	});

	it('una riga tagliata sul bordo della foto non impedisce di unirle', () => {
		expect(
			unisciPagine([
				'PANE 1,00\nLATTE 1,29\nUOVA 2,10\nBURR~ 2',
				'PANL 1,\nLATTE 1,29\nUOVA 2,10\nBURRO 2,40'
			])
		).toEqual(['PANE 1,00', 'LATTE 1,29', 'UOVA 2,10', 'BURRO 2,40']);
	});

	it('senza righe in comune non si perde niente', () => {
		expect(unisciPagine(['PANE 1,00\nLATTE 1,29', 'LATTE 1,29\nUOVA 2,10'])).toHaveLength(4);
		expect(unisciPagine([])).toEqual([]);
	});
});

describe('testo per la ricerca', () => {
	const testo = testoPerRicerca([FOTO_1, FOTO_2]);

	it('tiene tutto ciò che serve a ritrovare lo scontrino', () => {
		for (const cerca of [
			'pannolini',
			'supermercato esempio',
			'cittafinta',
			'detersivo piatti',
			'01234567890',
			'19,73',
			'0123-0045'
		])
			expect(corrisponde(cerca, [testo]), cerca).toBe(true);
	});

	it('non conserva carta, tessera, codice lotteria e cassiere', () => {
		for (const dato of ['4321', '2900123456789', 'ABCD1234', 'PAOLINA'])
			expect(testo, dato).not.toContain(dato);
	});

	it('maschera i dati personali e lascia stare il resto', () => {
		for (const riga of [
			'COD.FISC. RSSMRA80A01H501U',
			'Codice fiscale: RSSMRA80A01H501U',
			'C.F. RSSMRA80A01H501U',
			'RSSMRA80A01H501U',
			'RSSMRA8OAO1H5O1U', // zeri letti come O
			'RSSMRA 80A01 H501U'
		])
			expect(maschera(riga), riga).not.toMatch(/RSSMRA|H5/);
		expect(maschera('IBAN IT60X0542811101000000123456')).toBe('IBAN […]');
		expect(maschera('PAN 4000 1234 5678 9010')).toBe('PAN […]');
		expect(maschera('scrivi a mario@example.test')).not.toContain('mario');
		for (const riga of ['P.IVA 01234567890', 'PANNOLINI TG 4 22% 12,90', 'CARTA FORNO 1,50'])
			expect(maschera(riga)).toBe(riga);
	});
});

describe('testo letto male', () => {
	// come lo restituisce davvero Tesseract da una foto rumorosa
	const SPORCO = `PANNOLINI TG 4: ‘22% ‘12,90 sei
YOGURT BIANCO 10%. 1,70.
CARTA FORNO 22% 1,50
| TOTALE COMPLESSIVO: 16,10 n
CARTA Lai cgieriea CEI 4321 x u
(CASSIERE: PAOLINA
05-12-2026 18:42... "o
SERVIZIO CLIENTI 5,00`;

	it('le cifre della carta spariscono anche senza asterischi, la data resta', () => {
		const t = testoPerRicerca([SPORCO]);
		expect(t).not.toMatch(/4321|PAOLINA/);
		expect(t).toContain('05-12-2026 18:42');
		expect(t).toContain('CARTA FORNO 22% 1,50');
	});

	it("all'IA arrivano i prodotti ma niente di ciò che segue il totale", () => {
		expect(datiPerIA([SPORCO], 'Negozio').prodotti).toEqual(['PANNOLINI TG 4', 'YOGURT BIANCO']);
	});
});

describe("dati per l'IA", () => {
	it('escono solo il negozio e i nomi dei prodotti', () => {
		expect(datiPerIA([FOTO_1, FOTO_2], 'Supermercato Esempio')).toEqual({
			esercente: 'Supermercato Esempio',
			prodotti: [
				'PANNOLINI TG 4',
				'LATTE INTERO 1L',
				'YOGURT BIANCO',
				'MELE GOLDEN',
				'DETERSIVO PIATTI'
			]
		});
	});

	it('le spese sanitarie non mandano nessun prodotto', () => {
		const sciroppo = 'SCIROPPO TOSSE 10% 8,90\nTOTALE 8,90';
		expect(datiPerIA([sciroppo], 'Farmacia Inventata').prodotti).toEqual([]);
		expect(datiPerIA([`FARMACO DA BANCO 10% 5,00\n${sciroppo}`], 'Negozio').prodotti).toEqual([]);
	});

	it('scarta le righe con il nome di un familiare o un codice personale', () => {
		const r = datiPerIA(
			['TORTA AUGURI ANNA 25,00\nRSSMRA80A01H501U 1,00\nCANDELINE 2,00\nTOTALE 28,00'],
			'Pasticceria',
			['Anna']
		);
		expect(r.prodotti).toEqual(['CANDELINE']);
	});
});

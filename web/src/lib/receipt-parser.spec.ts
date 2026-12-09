// Documenti inventati che imitano la struttura di quelli veri: nomi, indirizzi, P.IVA e importi sono finti.
import { describe, expect, it } from 'vitest';
import {
	date,
	dividiDocumenti,
	ibanValido,
	importi,
	leggiDocumento,
	pivaValida,
	tipoDocumento,
	type Pagina
} from './receipt-parser';

const oggi = '2026-12-07';
const righe = (t: string) =>
	t
		.split('\n')
		.map((r) => r.trim())
		.filter(Boolean);
const leggi = (...letture: string[]) => leggiDocumento([letture.map(righe)], { oggi });

const SCONTRINO = `
	BOTTEGA ESEMPIO S.N.C.
	VIA DELLE PROVE, 12/C
	CITTAFINTA (XX)
	COD.FISC. PART.IVA E REG.IMP.
	C.C.I.A.A. XX - 01234567897
	DOCUMENTO COMMERCIALE
	di vendita o prestazione
	DESCRIZIONE   IVA   Prezzo(€)
	PANE COMUNE   4%   3,20
	DETERSIVO   22%   8,90
	Sconto   22%   -1,00
	SUBTOTALE   12,10
	TOTALE COMPLESSIVO   11,10
	di cui IVA   1,55
	Pagamento elettronico   11,10
	Importo pagato   11,10
	20-11-2026 18:42
	DOCUMENTO N. 0123-0045
	RT 99ABC123456`;

describe('importi, date e P.IVA', () => {
	it('importi', () => {
		expect(importi('TOTALE   1.234,56')).toEqual([123456]);
		expect(importi('2 x 1,20   2, 40')).toEqual([120, 240]);
		expect(importi('Sconto -1,50')).toEqual([-150]);
		expect(importi('PANE 22,00% 3.10')).toEqual([310]);
		expect(importi('20/11/2026 20.11.2026 01234567897')).toEqual([]);
	});
	it('date valide, non future', () => {
		expect(date('Data 20/11/2026 ora 18:42', oggi)).toEqual([
			{ data: '2026-11-20', conOra: true, ora: '18:42' }
		]);
		expect(date('20-11-26', oggi)).toEqual([{ data: '2026-11-20', conOra: false }]);
		expect(date('31/02/2026 e 08/12/2026 e 01/01/1999', oggi)).toEqual([]);
	});
	it('cifra di controllo della P.IVA', () => {
		expect(pivaValida('01234567897')).toBe(true);
		expect(pivaValida('01234567890')).toBe(false);
		expect(pivaValida('00000000000')).toBe(false);
	});
});

describe('scontrino', () => {
	it('legge i campi', () => {
		expect(leggi(SCONTRINO)).toMatchObject({
			tipo: 'scontrino',
			data: { valore: '2026-11-20' },
			totale_cent: { valore: 1110, sicuro: true },
			piva: { valore: '01234567897' },
			esercente: { valore: 'BOTTEGA ESEMPIO S.N.C.' }
		});
	});
	it('una lettura sbagliata perde contro le altre due', () => {
		const d = leggi(SCONTRINO, SCONTRINO.replaceAll('11,10', '17,10'), SCONTRINO);
		expect(d.totale_cent?.valore).toBe(1110);
		expect(d.data).toEqual({ valore: '2026-11-20', sicuro: true });
	});
	it('letture discordi: il totale non è sicuro', () => {
		const d = leggi(SCONTRINO, SCONTRINO.replaceAll('11,10', '17,10'));
		expect(d.totale_cent?.sicuro).toBe(false);
	});
	it('contanti con il resto: vale il totale, non la banconota', () => {
		const d = leggi(`
			DOCUMENTO COMMERCIALE
			TOTALE COMPLESSIVO   7,30
			Pagamento contante   50,00
			Importo pagato   7,30
			Resto   42,70`);
		expect(d.totale_cent?.valore).toBe(730);
	});
	it('documento gestionale con la ricevuta del POS', () => {
		const d = leggi(`
			DOCUMENTO GESTIONALE
			Pagamento Elettronico   35,90
			DATA 18/11/26 ORA 17:05
			35,90 EUR
			Transazione autorizzata`);
		expect(d).toMatchObject({
			tipo: 'scontrino',
			data: { valore: '2026-11-18' },
			totale_cent: { valore: 3590, sicuro: true }
		});
	});
	it('l’ora accanto alla data, o da sola sulla riga sotto; mai l’ora di un’altra data', () => {
		expect(
			leggi('TOTALE 7,30\nDATA 18/11/26 ORA 17:05', 'TOTALE 7,30\n18/11/2026 17.05').ora
		).toEqual({
			valore: '17:05',
			sicuro: true
		});
		expect(leggi('TOTALE 7,30\n18/11/2026\nORE 9:41').ora?.valore).toBe('09:41');
		expect(leggi('TOTALE 7,30\nDATA 18/11/2026').ora).toBeNull();
		// un orario sulla riga di un'altra data non è quello dello scontrino
		const d = leggi(
			'Data 18/11/2026 ore 10:00',
			'Data 18/11/2026',
			'Scadenza garanzia 18/11/2028 10:00'
		);
		expect(d.ora?.valore).toBe('10:00');
		expect(d.data?.valore).toBe('2026-11-18');
	});
	it('importo finito sulla riga sotto', () => {
		const d = leggi('DOCUMENTO COMMERCIALE\nTOTALE COMPLESSIVO\n7,30');
		expect(d.totale_cent).toEqual({ valore: 730, sicuro: false });
	});
	it('riconosce un esercente già in anagrafica, per P.IVA o per nome', () => {
		const esercenti = [
			{ id: 'a', nome: 'La Bottega', piva: '01234567897' },
			{ id: 'b', nome: 'Forno Bianchi', piva: '' }
		];
		const pagina = [righe(SCONTRINO)];
		expect(leggiDocumento([pagina], { oggi, esercenti }).esercente).toEqual({
			valore: 'La Bottega',
			id: 'a',
			sicuro: true
		});
		const forno = [righe('*F0RNO\nFORNO BIANCHI SRL\nDOCUMENTO COMMERCIALE\nTOTALE 2,00')];
		expect(leggiDocumento([forno], { oggi, esercenti }).esercente).toMatchObject({ id: 'b' });
	});
	it('non inventa quello che non c’è', () => {
		expect(leggi('qualcosa di illeggibile')).toMatchObject({
			tipo: 'altro',
			data: null,
			totale_cent: null,
			piva: null
		});
	});
});

describe('fatture e avvisi', () => {
	it('fattura: totale e data del documento, non scadenza e leggi citate', () => {
		const d = leggi(`
			STUDIO INVENTATO S.R.L.
			Partita IVA 01234567897
			Documento   Numero   Data
			FATTURA ACCOMPAGNATORIA   123/A   15/10/2026
			Totale imponibile   1.000,00
			Totale imposta   220,00
			esente ai sensi del DM 12/03/2020
			Scadenza 30/11/2026
			TOTALE FATTURA   € 1.220,00`);
		expect(d).toMatchObject({
			tipo: 'fattura',
			data: { valore: '2026-10-15' },
			totale_cent: { valore: 122000 }
		});
	});
	it('avviso di pagamento', () => {
		expect(tipoDocumento([[['AVVISO DI PAGAMENTO', 'Codice avviso 3010']]])).toBe('avviso');
		expect(leggi('AVVISO DI PAGAMENTO\n45,60 Euro   entro il 31/10/2026').totale_cent?.valore).toBe(
			4560
		);
	});
});

const ESTRATTO = `
	Data Estratto Conto:
	30/11/2026
	Riepilogo movimenti contabili
	SALDO PRECEDENTE A VS. DEBITO   80,00
	10/11/2026   10/11/2026 ADDEBITO IN C/C   80,00
	Carta N. 1234 **** **** 5678
	03/11/2026   04/11/2026 . LIBRERIA FINTA CITTAFINTA ITA   23,50
	12/11/2026   13/11/2026 | Negozio Online MILANO ITA   9,99
	30/11/2026   30/11/2026 SPESE INVIO E/C   1,10
	SALDO ATTUALE A VS. DEBITO   34,59
	Operazioni a debito: 34,59
	Operazioni a credito: 80,00
	Saldo finale: 34,59`;

describe('estratto conto della carta', () => {
	it('movimenti senza il pagamento del mese prima, e la somma torna', () => {
		const d = leggi(ESTRATTO);
		expect(d).toMatchObject({
			tipo: 'estratto',
			data: { valore: '2026-11-30' },
			totale_cent: { valore: 3459 },
			quadra: true
		});
		expect(d.movimenti).toEqual([
			{
				data: '2026-11-03',
				descrizione: 'LIBRERIA FINTA CITTAFINTA ITA',
				importo_cent: 2350,
				sicuro: true
			},
			{
				data: '2026-11-12',
				descrizione: 'Negozio Online MILANO ITA',
				importo_cent: 999,
				sicuro: true
			},
			{ data: '2026-11-30', descrizione: 'SPESE INVIO E/C', importo_cent: 110, sicuro: true }
		]);
	});
	it('virgola persa dall’OCR', () => {
		const d = leggi(ESTRATTO.replace('   23,50', '   2350'));
		expect(d.movimenti[0].importo_cent).toBe(2350);
		expect(d.quadra).toBe(true);
	});
	it('la somma della banca sceglie tra due letture diverse', () => {
		const storto = ESTRATTO.replace('   23,50', '   28,50');
		const d = leggi(storto, storto, ESTRATTO);
		expect(d.movimenti[0]).toMatchObject({ importo_cent: 2350, sicuro: true });
		expect(d.quadra).toBe(true);
	});
	it('un movimento perso: la somma non torna e lo dice', () => {
		const d = leggi(ESTRATTO.replace(/.*LIBRERIA.*/, ''));
		expect(d.movimenti).toHaveLength(2);
		expect(d.quadra).toBe(false);
		expect(d.movimenti.every((m) => !m.sicuro)).toBe(true);
	});
	it('segni sporchi attorno alla riga e puntini letti male', () => {
		const d = leggi(
			ESTRATTO.replace('03/11/2026   04/11/2026 .', '$   03/11/2026   04/11/2026 _').replace(
				'ITA   23,50',
				'ITA   è<   ;   23,50'
			)
		);
		expect(d.quadra).toBe(true);
		expect(d.movimenti[0].descrizione).toBe('LIBRERIA FINTA CITTAFINTA ITA');
	});
	it('un solo importo illeggibile: si propone la differenza, ma resta da controllare', () => {
		const senza = ESTRATTO.replace('   23,50', '').replace(
			'a debito: 34,59',
			'a debito: 34,59\n(numero: 3)'
		);
		expect(leggi(senza, senza)).toMatchObject({
			quadra: true,
			movimenti: [{ importo_cent: 2350, sicuro: false }, { sicuro: true }, { sicuro: true }]
		});
		// con una lettura sola gli altri non sono sicuri: resta vuoto
		expect(leggi(senza)).toMatchObject({
			quadra: false,
			movimenti: [{ importo_cent: null }, {}, {}]
		});
	});
	it('pagamento del mese prima con la descrizione illeggibile, e una riga che non è un movimento', () => {
		const d = leggi(
			ESTRATTO.replace('ADDEBITO IN C/C   80,00', 'A0OEB1T0 LN G7C   -80,00')
				.replace('a debito: 34,59', 'a debito: 34,59\n(numero: 3)')
				.replace('Carta N.', '30/11/2026 non comunicata\nCarta N.')
		);
		expect(d).toMatchObject({ quadra: true, movimenti: [{}, {}, {}] });
	});
	it('due acquisti uguali lo stesso giorno restano due', () => {
		const riga = '05/11/2026   06/11/2026 PARCHEGGIO FINTO ITA   2,00';
		const due = `Estratto conto\n${riga}\n${riga}\nOperazioni a debito: 4,00`;
		expect(leggi(due, due)).toMatchObject({ quadra: true, movimenti: [{}, {}] });
	});
});

describe('intestatario dell’estratto conto', () => {
	const conto = (...letture: string[]) => leggi(...letture).conto;
	const CARTA = 'Carta N. 1234 **** **** 5678';

	it('le ultime quattro cifre della carta, sicure se due letture concordano', () => {
		expect(conto(ESTRATTO)).toEqual({ valore: 'carta 5678', sicuro: false });
		expect(conto(ESTRATTO, ESTRATTO)).toEqual({ valore: 'carta 5678', sicuro: true });
	});
	it.each([
		'Carta N. 1234 ***"**:5678/',
		'Carta N. 1234   5678',
		'$ = 1234 **** *** 5678',
		'Carta N. 1234 0000 0000 5678'
	])('letta male: %s', (r) => {
		expect(conto(ESTRATTO.replace(CARTA, r))?.valore).toBe('carta 5678');
	});
	it('due carte nello stesso estratto: da controllare', () => {
		const due = ESTRATTO.replace(CARTA, `${CARTA}\nCarta N. 1234 **** **** 9999`);
		expect(conto(due, due)?.sicuro).toBe(false);
	});
	it('senza carta vale il conto corrente, ma solo con un IBAN giusto', () => {
		const iban = (n: string) => ESTRATTO.replace(CARTA, `IBAN ${n}`);
		expect(conto(iban('IT60 X054 2811 1010 0000 0123 456'))?.valore).toBe('conto 3456');
		expect(conto(iban('IT60 X054 2811 1010 0000 0123 457'))).toBeNull();
		expect(conto(ESTRATTO.replace(CARTA, 'Conto corrente n. 000012/34567'))?.valore).toBe(
			'conto 4567'
		);
		expect(conto(`${ESTRATTO}\nIBAN IT60X0542811101000000123456`)?.valore).toBe('carta 5678');
	});
	it('controllo dell’IBAN', () => {
		expect(ibanValido('IT60X0542811101000000123456')).toBe(true);
		expect(ibanValido('IT60X0542811101000000123465')).toBe(false);
	});
	it('la persona dal nome scritto accanto, solo se è in anagrafica', () => {
		const chi = (persone: string[]) =>
			leggiDocumento([[righe(`Cognome e nome:   Saldo\nPROVETTI PIPPA\n${ESTRATTO}`)]], {
				oggi,
				persone
			}).intestatario?.valore;
		expect(chi(['Pluto', 'Pippa'])).toBe('Pippa');
		expect(chi(['Pluto', 'Pip'])).toBeUndefined();
	});
	it('gli altri documenti non hanno né carta né intestatario', () => {
		expect(leggi(SCONTRINO)).toMatchObject({ conto: null, intestatario: null });
	});
});

describe('documenti fotografati di seguito', () => {
	const dividi = (...foto: string[]) =>
		dividiDocumenti(
			foto.map((t, i) => ({ i, p: [righe(t)] as Pagina })),
			(f) => f.p
		).map((g) => g.map((f) => f.i));
	const altro = SCONTRINO.replace('0123-0045', '0124-0001').replace('20-11-2026', '21-11-2026');

	it('intestazione nuova = documento nuovo; senza intestazione = seguito', () => {
		expect(dividi(SCONTRINO, 'TOTALE COMPLESSIVO 11,10\nImporto pagato 11,10', altro)).toEqual([
			[0, 1],
			[2]
		]);
	});
	it('stesso scontrino fotografato due volte', () => {
		expect(dividi(SCONTRINO, SCONTRINO, altro)).toEqual([[0, 1], [2]]);
	});
	it('scontrino ed estratti conto', () => {
		expect(dividi(SCONTRINO, ESTRATTO, ESTRATTO.replace('30/11', '31/10'))).toEqual([
			[0],
			[1],
			[2]
		]);
	});
});

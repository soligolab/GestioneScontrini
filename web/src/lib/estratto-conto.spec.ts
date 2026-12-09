// Liste movimenti inventate, con l'impaginazione di quelle vere: nomi, numeri e importi sono finti.
import { describe, expect, it } from 'vitest';
import { leggiListaMovimenti, proponi, type MovimentoConto } from './estratto-conto';

const sp = (n: number) => ' '.repeat(n);
const riga = (contabile: string, valuta: string, importo: string, descrizione: string) =>
	`${sp(6)}${contabile}${sp(7)}${valuta}${sp(32)}${importo.padStart(10)} ${descrizione}`;
const segue = (testo: string) => `${sp(76)}${testo}`;
const saldo = (data: string, importo: string, quale: string) =>
	`${sp(6)}${data}${sp(50)}${importo.padStart(10)} Saldo ${quale} al ${data}`;
const intestazione = [
	`${sp(66)}Banca di Prova - Filiale di Cittafinta`,
	'Movimenti conto',
	'Conto                01234 56789 000000004321 ROSSI ANNA',
	'IBAN                 IT60X0542811101000000123456',
	'Saldo contabile      1.234,56',
	'Movimenti',
	`${sp(4)}Data contabile    Data valuta${sp(34)}Importo        Descrizione`
];
const piede = `${sp(30)}Stampato da Banca di Prova il giorno data 09/12/2026 10.00.00        Pagina 1 di 2`;

const LISTA = [
	...intestazione,
	saldo('09/12/2026', '1.086,50', 'finale'),
	riga(
		'05/12/2026',
		'05/12/2026',
		'-12,50',
		'Pagamenti PagoBancomat DEL 04.12.26 18:42 FORNO BIANCHI'
	),
	segue('CITTAFINTA CARTA 000011112222'),
	riga(
		'03/12/2026',
		'03/12/2026',
		'1.500,00',
		'Emolumenti *DITTA FINTA S.R.L. 2026 11 30 01 STIPENDIO'
	),
	segue('MESE DI NOVEMBRE'),
	piede,
	...intestazione,
	riga(
		'02/12/2026',
		'02/12/2026',
		'-397,00',
		'Carta del Credito Cooperativo ************999 CCC DIRECT'
	),
	segue('ISSUING'),
	riga('01/12/2026', '01/12/2026', '-4,00-', 'Canone mensile tenuta conto'),
	saldo('01/12/2026', '0,00', 'iniziale')
].join('\n');

describe('leggiListaMovimenti', () => {
	it('legge movimenti, descrizioni su più righe e pagine, saldi e numero di conto', () => {
		const e = leggiListaMovimenti(LISTA.replace('-4,00-', '-4,00'))!;
		expect(e.numero).toBe('4321');
		expect(e.saldo_finale).toEqual({ data: '2026-12-09', cent: 108650 });
		expect(e.saldo_iniziale).toEqual({ data: '2026-12-01', cent: 0 });
		expect(e.movimenti.map((m) => [m.contabile, m.data, m.ora, m.importo_cent])).toEqual([
			['2026-12-01', '2026-12-01', null, -400],
			['2026-12-02', '2026-12-02', null, -39700],
			['2026-12-03', '2026-12-03', null, 150000],
			['2026-12-05', '2026-12-04', '18:42', -1250]
		]);
		expect(e.movimenti[3].descrizione).toBe(
			'Pagamenti PagoBancomat DEL 04.12.26 18:42 FORNO BIANCHI CITTAFINTA CARTA 000011112222'
		);
		expect(e.movimenti[1].descrizione).toMatch(/DIRECT ISSUING$/);
		expect(e.torna).toBe(true);
	});

	it('importo attaccato alla descrizione; se la somma non torna lo dice', () => {
		const attaccato = LISTA.replace('    -12,50 Pagamenti', '    -12,50Pagamenti').replace(
			'-4,00-',
			'-5,00'
		);
		const e = leggiListaMovimenti(attaccato)!;
		expect(e.movimenti).toHaveLength(4);
		expect(e.torna).toBe(false);
	});

	it('un testo qualsiasi non è una lista movimenti', () => {
		expect(leggiListaMovimenti('TOTALE EURO 3,50\nGRAZIE E ARRIVEDERCI')).toBeNull();
	});
});

const mov = (descrizione: string, importo_cent = -1000): MovimentoConto => ({
	...{ contabile: '2026-12-01', data: '2026-12-01', ora: null },
	...{ importo_cent, descrizione }
});

describe('proponi', () => {
	it.each([
		[
			'Pagamenti PagoBancomat DEL 04.12.26 18:42 FORNO BIANCHI CITTAFINTA CARTA 000011112222',
			-1250,
			'spesa',
			'pagamento',
			'FORNO BIANCHI CITTAFINTA'
		],
		[
			'Pagamento POS del Del 04.12.26 09:10 Carta *1234 BAR CENTRALE',
			-150,
			'spesa',
			'pagamento',
			'BAR CENTRALE'
		],
		[
			'SDD Utenze-Servizi-Richiesta Incasso Energia Finta Srl Pagamento fattura n. 1',
			-6000,
			'spesa',
			'addebito',
			'Energia Finta Srl Pagamento fattura n. 1'
		],
		[
			'SDD Core - Richiesta Incasso SEPA POLIZZA 12 DEL 01/12 Assicura Finta',
			-2000,
			'spesa',
			'addebito',
			'POLIZZA 12 DEL 01/12 Assicura Finta'
		],
		[
			'Bonifico a vs favore Info cliente Data 01/12/2026 Ragione sociale BIANCHI LUCA Indirizzo VIA FINTA 1',
			5000,
			'entrata',
			'bonifico',
			'BIANCHI LUCA'
		],
		[
			'Bonifico tramite Internet Banking *VERDI PAOLA AFFITTO DICEMBRE',
			-40000,
			'spesa',
			'bonifico',
			'VERDI PAOLA AFFITTO DICEMBRE'
		],
		[
			'Bonifico tramite Internet Banking *INSTANT DEL 01/12/2026 ORE 10:15 ID. AB12 NERI CARLO',
			-2500,
			'spesa',
			'bonifico',
			'NERI CARLO'
		],
		[
			'Emolumenti *DITTA FINTA S.R.L. 2026 11 30 01 STIPENDIO MESE DI NOVEMBRE',
			150000,
			'entrata',
			'stipendio',
			'DITTA FINTA S.R.L'
		],
		[
			'Addebito rata mutuo 0001 cap. 300,00 int. 90,00',
			-39000,
			'spesa',
			'mutuo',
			'Addebito rata mutuo 0001 cap. 300,00 int. 90,00'
		],
		['Canone mensile tenuta conto', -400, 'spesa', 'commissioni', 'Canone mensile tenuta conto'],
		[
			'Commissioni su bonifico tramite internet',
			-50,
			'spesa',
			'commissioni',
			'Commissioni su bonifico tramite internet'
		],
		[
			'Prelevamento bancomat presso sportello 12',
			-5000,
			'passaggio',
			'prelievo',
			'Prelevamento bancomat presso sportello 12'
		]
	] as const)('%s', (descrizione, importo, tipo, genere, controparte) => {
		expect(proponi(mov(descrizione, importo))).toEqual({ tipo, genere, controparte });
	});

	it("l'addebito della carta di credito è un passaggio verso la carta con quelle cifre", () => {
		expect(
			proponi(mov('Carta del Credito Cooperativo ************999 CCC DIRECT ISSUING', -39700))
		).toMatchObject({ tipo: 'passaggio', genere: 'carta', carta: '999' });
	});
});

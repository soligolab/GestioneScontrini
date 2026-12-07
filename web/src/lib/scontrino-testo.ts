// Dal testo letto dall'OCR (una o più foto, in ordine) a due testi diversi:
// - testoPerRicerca: tutto ciò che può servire a ritrovare lo scontrino. Resta in casa (spese.testo_ocr).
// - datiPerIA: il minimo per proporre una categoria. È l'unica cosa che può uscire verso un servizio esterno.
// Logica pura, provata in scontrino-testo.spec.ts con scontrini inventati.
import { normalizza } from './aggregazioni';
import { distanza } from './doppioni';

/** Limite del campo testo_ocr (server/pb_migrations). */
const MAX_TESTO = 50_000;

const compatta = (s: string) => normalizza(s).replace(/[^\p{L}\p{N}]/gu, '');

/** Righe pulite: spazi normalizzati, via le righe vuote o fatte solo di segni ("-----", "* * *"). */
function righe(testo: string): string[] {
	return testo
		.split(/\r?\n/)
		.map((r) => r.replace(/\s+/g, ' ').trim())
		.filter((r) => compatta(r).length > 1);
}

// --- più foto dello stesso scontrino ---

/** Quante righe tagliate a metà si accettano sul bordo di una foto. */
const BORDO = 2;

function stessaRiga(a: string, b: string): boolean {
	const limite = Math.floor(Math.max(a.length, b.length) * 0.2);
	return a === b || distanza(a, b, limite) <= limite;
}

/**
 * Unisce le foto di uno scontrino lungo togliendo le righe riprese due volte. Servono almeno due righe in
 * comune, di cui una identica: nel dubbio le righe restano (meglio una ripetuta che una persa).
 */
export function unisciPagine(pagine: string[]): string[] {
	let tutto: string[] = [];
	for (const pagina of pagine) {
		const nuove = righe(pagina);
		const a = tutto.map(compatta);
		const b = nuove.map(compatta);
		let migliore = { comuni: 1, fineA: a.length, inizioB: 0 };
		for (let sa = 0; sa <= BORDO; sa++)
			for (let sb = 0; sb <= BORDO; sb++) {
				const fineA = a.length - sa;
				for (let k = Math.min(fineA, b.length - sb); k > migliore.comuni; k--) {
					const coda = a.slice(fineA - k, fineA);
					const testa = b.slice(sb, sb + k);
					if (
						coda.every((r, i) => stessaRiga(r, testa[i])) &&
						coda.some((r, i) => r === testa[i])
					) {
						migliore = { comuni: k, fineA, inizioB: sb + k };
						break;
					}
				}
			}
		tutto = [...tutto.slice(0, migliore.fineA), ...nuove.slice(migliore.inizioB)];
	}
	return tutto;
}

// --- dati personali ---

const NASCOSTO = '[…]';

/** Etichette seguite da un dato di chi compra (o del cassiere): si tiene l'etichetta, non il valore. */
const ETICHETTE_PERSONALI =
	/\b(cod(?:ice|\.)? ?fisc(?:ale|\.)?|c\. ?f\.|cf(?= ?:)|(?:cod(?:ice|\.)? ?)?lotteria|cliente|intestatari[oa]|titolare|soci[oa]|tessera|fidelity|carta (?:fedelt[aà]'?|soci|punti|club)|cassier[ea]|operat(?:ore|rice)|addett[oa])(?![a-zà-ù])/i;

/** P.IVA del negozio: 11 cifre dopo la sua etichetta. È un dato pubblico e serve a riconoscerlo. */
const PIVA = /\b(?:p(?:art(?:ita|\.))?\.? ?i\.?v\.?a\.?)\D{0,12}\d{11}\b/i;

/**
 * Toglie da una riga i dati che identificano una persona: codice fiscale (anche letto male dall'OCR),
 * carte, IBAN, email, codice lotteria, tessera, nome del cliente o del cassiere.
 */
export function maschera(riga: string): string {
	const piva = PIVA.exec(riga)?.[0];
	// "C.F. e P.IVA 01234567890" è del negozio
	if (!piva) {
		const e = ETICHETTE_PERSONALI.exec(riga);
		if (e) return `${riga.slice(0, e.index + e[0].length).trim()} ${NASCOSTO}`;
	}
	return (
		riga
			.replace(/\S+@\S+/g, NASCOSTO)
			.replace(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}\b/g, NASCOSTO)
			// carte: "**** **** **** 1234", "XXXXXXXXXXXX1234", o 12 cifre e più anche a gruppi
			.replace(/(?:[*xX•#]{2,}[ -]?)+\d{2,6}\b/g, NASCOSTO)
			// (la prima alternativa salva le date: "05-12-2026 18:42" non è una carta)
			.replace(/\b\d{1,4}-\d{1,2}-\d{2,4}\b|\b\d(?:[ -]?\d){11,}\b/g, (t) =>
				t.replace(/\D/g, '').length < 12 ? t : NASCOSTO
			)
			// codice fiscale: 15-17 caratteri misti; largo di proposito, l'OCR scambia O/0, I/1, S/5
			.replace(/\b[A-Z0-9]{15,17}\b/gi, (t) => (/\d/.test(t) && /[a-z]/i.test(t) ? NASCOSTO : t))
			.replace(/\b[A-Z0-9]{6} [A-Z0-9]{5} [A-Z0-9]{5}\b/gi, (t) =>
				(t.match(/\d/g)?.length ?? 0) >= 4 ? NASCOSTO : t
			)
	);
}

/** Fine dei prodotti, anche se l'OCR sporca l'inizio della riga. */
const FINE_PRODOTTI =
	/\b(?:sub ?totale|totale|tot|importo|di cui iva|pagamento|contant[ei]|resto)\b/;

/** Dopo il totale, le righe del POS: gli asterischi della carta spesso l'OCR li legge come lettere a caso. */
const RIGA_POS =
	/\b(?:carta|bancomat|pagobancomat|visa|mastercard|maestro|amex|pan|aid|tml|acq|stan|aut|auth|autorizzazione)\b/;

/**
 * Il testo da salvare con la spesa: negozio, indirizzo, prodotti, sconti, totali, numero del documento
 * (serve per resi e garanzie). Senza i dati personali, che per cercare non servono.
 */
export function testoPerRicerca(pagine: string[]): string {
	let dopoTotale = false;
	return unisciPagine(pagine)
		.map((riga) => {
			const n = normalizza(riga);
			dopoTotale ||= FINE_PRODOTTI.test(n);
			const pulita = maschera(riga);
			return dopoTotale && RIGA_POS.test(n) ? pulita.replace(/\S*\d{4,}\S*/g, NASCOSTO) : pulita;
		})
		.join('\n')
		.slice(0, MAX_TESTO);
}

// --- il minimo per l'IA ---

/** Farmacie, visite, ottici…: i prodotti sono dati sulla salute e non escono mai. */
const SALUTE =
	/farmac|medic|\bticket\b|\baic\b|ospedal|\ba?ulss\b|\basl\b|\basst\b|\bcup\b|ambulator|clinic|dentist|odontoiatr|\bottic[ao]\b|sanitari[ao]|fisioterap|psicolog|analisi|terapi|detraibil/;

/** Righe con un prezzo che non sono prodotti. */
const NON_PRODOTTO =
	/\b(?:scont[oi]|iva|buon[oi]|punti|carta|tessera|bancomat|pagat[oa]|acconto|arrotondamento|reso|tel|via|viale|piazza|corso)\b/;

/** Il prezzo chiude la riga; dopo si tollera qualche carattere sporco dell'OCR. */
const PREZZO_IN_FONDO =
	/['‘’]?-?\d{1,4} ?[.,] ?\d{2}\d?[^\p{L}\p{N}]*(?:eur|\p{L}{1,3})?[^\p{L}\p{N}]*$/iu;

export interface DatiPerIA {
	esercente: string;
	/** nomi dei prodotti, senza prezzi, quantità e codici; vuoto per le spese sanitarie */
	prodotti: string[];
}

/**
 * L'unica parte dello scontrino che può uscire di casa. Non cancella i dati personali dal testo: prende
 * solo le righe riconosciute come prodotti e scarta tutto il resto (data, importi, pagamento, indirizzi).
 * `nomi`: i nomi dei familiari; una riga che ne contiene uno viene scartata.
 */
export function datiPerIA(pagine: string[], esercente: string, nomi: string[] = []): DatiPerIA {
	const tutte = unisciPagine(pagine);
	if (SALUTE.test(normalizza([esercente, ...tutte].join('\n')))) return { esercente, prodotti: [] };

	const vietate = new Set(
		nomi.flatMap((n) => normalizza(n).split(/[^\p{L}]+/u)).filter((n) => n.length > 2)
	);
	const prodotti = new Set<string>();
	for (const riga of tutte) {
		const n = normalizza(riga);
		if (FINE_PRODOTTI.test(n)) break;
		if (!PREZZO_IN_FONDO.test(riga) || NON_PRODOTTO.test(n) || maschera(riga) !== riga) continue;
		if (n.split(/[^\p{L}]+/u).some((p) => vietate.has(p))) continue;
		const nome = riga
			.replace(PREZZO_IN_FONDO, '')
			.replace(/\b\d+(?:[.,]\d+)? ?%/g, ' ') // aliquota IVA
			.replace(/\b\d+ ?[x*] ?(?:\d+[.,]\d{2})?/gi, ' ') // "2 x 1,20"
			.replace(/\S*\d{4,}\S*/g, ' ') // codici, telefoni
			.replace(/[^\p{L}\p{N}.,'/& ]/gu, ' ')
			.replace(/\s+/g, ' ')
			.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
		if ((nome.match(/\p{L}/gu)?.length ?? 0) >= 3) prodotti.add(nome);
	}
	return { esercente, prodotti: [...prodotti] };
}

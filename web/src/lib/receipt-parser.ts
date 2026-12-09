// Dal testo letto dall'OCR ai campi della spesa: tipo di documento, data, totale, P.IVA, esercente e, per gli
// estratti conto della carta, i singoli movimenti. Logica pura, provata in receipt-parser.spec.ts con
// documenti inventati. Non inventa: un campo che non si trova resta null.
//
// Ogni foto può essere letta in più modi (`Pagina` = una lista di righe per lettura). I valori trovati si
// contano come voti: se più letture o più etichette concordano il campo è sicuro, altrimenti va controllato.
import { normalizza } from './aggregazioni';
import { chiaveNome, distanza } from './doppioni';

export type Pagina = string[][];
export type TipoDocumento = 'scontrino' | 'fattura' | 'estratto' | 'avviso' | 'altro';

export interface Campo<T> {
	valore: T;
	sicuro: boolean;
}

export interface Movimento {
	data: string;
	descrizione: string;
	/** null: la riga c'è ma l'importo non si legge */
	importo_cent: number | null;
	sicuro: boolean;
}

export interface EsercenteNoto {
	id: string;
	nome: string;
	piva?: string;
}

export interface Documento {
	tipo: TipoDocumento;
	data: Campo<string> | null;
	/** "HH:MM" scritta accanto alla data, se c'è: serve ad abbinare lo scontrino al movimento del conto */
	ora: Campo<string> | null;
	totale_cent: Campo<number> | null;
	piva: Campo<string> | null;
	/** `id` se è un esercente già in anagrafica */
	esercente: (Campo<string> & { id?: string }) | null;
	/** solo estratti conto: gli acquisti e le spese, senza il pagamento del mese prima */
	movimenti: Movimento[];
	/** solo estratti conto: la somma dei movimenti è quella scritta dalla banca */
	quadra: boolean;
	/** solo estratti conto: "carta 1234" o "conto 1234", con le ultime quattro cifre */
	conto: Campo<string> | null;
	/** solo estratti conto: la persona (tra quelle note) il cui nome è scritto come intestatario */
	intestatario: Campo<string> | null;
}

// --- voti ---

class Voti<T> {
	#v = new Map<T, { peso: number; fonti: Set<string> }>();
	aggiungi(valore: T, peso: number, fonte: string) {
		const v = this.#v.get(valore) ?? { peso: 0, fonti: new Set() };
		v.peso += peso;
		v.fonti.add(fonte);
		this.#v.set(valore, v);
	}
	get classifica(): T[] {
		return [...this.#v].sort((a, b) => b[1].peso - a[1].peso).map(([v]) => v);
	}
	/** Sicuro: trovato in almeno due modi e con almeno il doppio dei voti del secondo. */
	get vincitore(): Campo<T> | null {
		const [primo, secondo] = [...this.#v].sort((a, b) => b[1].peso - a[1].peso);
		if (!primo) return null;
		const sicuro = primo[1].fonti.size >= 2 && primo[1].peso >= 2 * (secondo?.[1].peso ?? 0);
		return { valore: primo[0], sicuro };
	}
}

// --- importi ---

/** Importi con i centesimi: "12,50", "1.234,56", "12.50", "12, 50". Non date, percentuali o codici. */
const IMPORTO =
	/(?<![\d.,/-])(-? ?)(\d{1,3}(?:[. ]\d{3})+|\d{1,6}) ?[.,] ?(\d{2})(?![\d%/]|[.,]\d| ?%)/g;

export function importi(riga: string): number[] {
	return [...riga.matchAll(IMPORTO)].map(
		([, segno, interi, cent]) =>
			(segno.includes('-') ? -1 : 1) * (Number(interi.replace(/\D/g, '')) * 100 + Number(cent))
	);
}

// --- date ---

const DATA =
	/(?<![\d/.-])([0-3]?\d)([/.-]| )([01]?\d)\2(20\d\d|\d\d)(?!\d|[/.-]\d)(?:\D{0,6}([0-2]?\d[:.][0-5]\d))?/g;
const giorno = (a: number, m: number, g: number) =>
	`${a}-${String(m).padStart(2, '0')}-${String(g).padStart(2, '0')}`;

/** Le date valide di una riga, non future e non più vecchie di 15 anni rispetto a `oggi`. */
export function date(
	riga: string,
	oggi: string
): { data: string; conOra: boolean; ora?: string }[] {
	return [...riga.matchAll(DATA)].flatMap(([, g, , m, a, ora]) => {
		const anno = a.length === 2 ? 2000 + Number(a) : Number(a);
		const d = new Date(Date.UTC(anno, Number(m) - 1, Number(g)));
		const data = giorno(anno, Number(m), Number(g));
		const esiste = d.getUTCMonth() === Number(m) - 1 && d.getUTCDate() === Number(g);
		if (!esiste || data > oggi || anno < Number(oggi.slice(0, 4)) - 15) return [];
		const [h, min] = ora?.split(/[:.]/).map(Number) ?? [];
		const valida = ora !== undefined && h <= 23;
		return [
			{
				data,
				conOra: !!ora,
				...(valida && { ora: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}` })
			}
		];
	});
}

// --- P.IVA ---

/** Cifra di controllo della partita IVA italiana. */
export function pivaValida(p: string): boolean {
	if (!/^\d{11}$/.test(p) || /^0+$/.test(p)) return false;
	let somma = 0;
	for (let i = 0; i < 11; i++) {
		const c = Number(p[i]) * (i % 2 ? 2 : 1);
		somma += c > 9 ? c - 9 : c;
	}
	return somma % 10 === 0;
}

// --- tipo e inizio del documento ---

const TIPI: [TipoDocumento, RegExp][] = [
	['estratto', /estratto conto|riepilogo movimenti|saldo (?:attuale|precedente) a vs/],
	['avviso', /avviso di pagamento|codice avviso|\bcbill\b/],
	[
		'scontrino',
		/documento ?\.? ?(?:commerciale|gestionale)|scontrino fiscale|dettaglio forme di pagamento/
	],
	[
		'fattura',
		/\bfattura\b|\bparcella\b|ricevuta di pagamento|ricevuta (?:sanitaria|fiscale|n)|totale ricevuta/
	],
	[
		'scontrino',
		/transazione (?:eseguita|autorizzata|approvata)|pagamento elettronico|copia cliente|\bpagobancomat\b|importo pagato|totale complessivo/
	]
];

const testo = (righe: string[]) => normalizza(righe.join('\n')).replace(/[ \t]+/g, ' ');

export function tipoDocumento(pagine: Pagina[]): TipoDocumento {
	const letture = pagine.flat().map(testo);
	for (const [tipo, re] of TIPI) if (letture.some((t) => re.test(t))) return tipo;
	return 'altro';
}

/** La pagina ha l'intestazione di un documento: non è il seguito di uno scontrino lungo. */
const INIZIO =
	/documento ?\.? ?(?:commerciale|gestionale)|data estratto conto|avviso di pagamento|fattura (?:accompagnatoria|immediata|n)|tipo documento|ricevuta di pagamento/;

/** Numero del documento e, per gli estratti conto, il giorno: due pagine con lo stesso segno sono la stessa cosa. */
function segni(pagina: Pagina): Set<string> {
	const s = new Set<string>();
	for (const righe of pagina) {
		const t = testo(righe);
		for (const [, a, b] of t.matchAll(/documento n[.o°]? ?(\d{4}) ?- ?(\d{4})/g))
			s.add(`${a}-${b}`);
		for (const [d] of t.matchAll(/\b\d\d[-/]\d\d[-/]\d{2,4} \d\d:\d\d\b/g)) s.add(d);
	}
	return s;
}

/**
 * Divide in documenti le foto scattate di seguito: una foto con la sua intestazione comincia un documento
 * nuovo, a meno che abbia lo stesso numero o la stessa data e ora della precedente (stesso foglio rifotografato).
 */
export function dividiDocumenti<T>(foto: T[], pagina: (f: T) => Pagina): T[][] {
	const gruppi: T[][] = [];
	let visti = new Set<string>();
	for (const f of foto) {
		const p = pagina(f);
		const s = segni(p);
		const stesso = [...s].some((x) => visti.has(x));
		if (gruppi.length && (stesso || !p.some((r) => INIZIO.test(testo(r))))) {
			gruppi.at(-1)!.push(f);
			visti = new Set([...visti, ...s]);
		} else {
			gruppi.push([f]);
			visti = s;
		}
	}
	return gruppi;
}

// --- totale ---

/** Etichette del totale, dalla più affidabile. Vale la prima che corrisponde. */
const TOTALI: [RegExp, number][] = [
	[
		/sub ?totale|totale (?:non|iva|imponibil|impost|spese|merce|punti|sconti|detraibil|articoli|pezzi|parziale|esente)|non riscosso|\bresto\b/,
		0
	],
	[
		/totale (?:complessivo|fattura|documento|ricevuta|a pagare|da pagare|generale)|netto a pagare/,
		5
	],
	[/importo pagato|totale euro|^\W*totale\b/, 4],
	[/pagamento elettronico|importo (?:eur|euro)|quanto pagare/, 3],
	[/pagamento pos|^\W*(?:pago)?bancomat\b|^\W*importo\b|carta di (?:credito|debito)/, 2],
	[/\d ?[.,] ?\d{2} ?eur|\beuro? ?\d/, 2], // "12,50 EUR" sul POS, "Euro 12,50" sugli avvisi
	[/contant[ei]|\btotale\b|\btot\b/, 1]
];

function cercaTotale(letture: string[][]): Voti<number> {
	const voti = new Voti<number>();
	letture.forEach((righe, l) => {
		righe.forEach((riga, i) => {
			const n = normalizza(riga);
			const trovata = TOTALI.findIndex(([re]) => re.test(n));
			const peso = TOTALI[trovata]?.[1] ?? 0;
			if (!peso) return;
			const qui = importi(riga);
			// se sulla riga non c'è, l'importo può stare da solo sulla riga sotto
			const sotto = qui.length ? [] : importi(righe[i + 1] ?? '');
			const soloImporto = /^[^\p{L}]*(?:eur[^\p{L}]*)?$/iu.test(righe[i + 1] ?? '');
			const v = qui.at(-1) ?? (soloImporto ? sotto.at(-1) : undefined);
			if (v && v > 0) voti.aggiungi(v, qui.length ? peso : peso / 2, `${l}/${trovata}`);
		});
	});
	return voti;
}

// --- data ---

const DATA_ALTRUI =
	/scad|nat[oa] |nascita|dpr|d\.p\.r|d\.? ?lgs|\bd\.?m\.?\b|\bart\b|legge|autorizz|entro il|iscri|valuta/;

/** Un orario da solo su una riga ("ORE 17:05"), quando la data sta nella riga prima. */
const ORA_SOLA = /^\D{0,8}?\b([01]?\d|2[0-3])[:.]([0-5]\d)\b(?![.,]\d)/;

function cercaData(letture: string[][], oggi: string) {
	const voti = new Voti<string>();
	/** "AAAA-MM-GG HH:MM" */
	const ore = new Voti<string>();
	letture.forEach((righe, l) => {
		righe.forEach((riga, i) => {
			const n = normalizza(riga);
			if (DATA_ALTRUI.test(n)) return;
			const etichetta = /\bdata\b|emess[ao]|\bdel\b/;
			const vicina = etichetta.test(n) || etichetta.test(normalizza(righe[i - 1] ?? ''));
			for (const { data, conOra, ora } of date(riga, oggi)) {
				voti.aggiungi(data, 1 + (conOra ? 3 : 0) + (vicina ? 2 : 0), `${l}/${i}`);
				const sotto = conOra ? null : ORA_SOLA.exec(righe[i + 1] ?? '');
				const trovata = ora ?? (sotto && `${sotto[1].padStart(2, '0')}:${sotto[2]}`);
				if (trovata) ore.aggiungi(`${data} ${trovata}`, 1, `${l}/${i}`);
			}
		});
	});
	return { voti, ore };
}

/** L'ora scritta con la data scelta; se ne compaiono di diverse, la più votata e da controllare. */
function oraDi(data: Campo<string> | null, ore: Voti<string>): Campo<string> | null {
	if (!data) return null;
	const sue = ore.classifica.filter((o) => o.startsWith(data.valore + ' '));
	if (!sue.length) return null;
	return {
		valore: sue[0].slice(11),
		sicuro: sue.length === 1 && !!ore.vincitore?.sicuro && data.sicuro
	};
}

// --- negozio ---

function cercaPiva(letture: string[][]): Voti<string> {
	const voti = new Voti<string>();
	letture.forEach((righe, l) => {
		righe.forEach((riga, i) => {
			const n = normalizza(riga);
			if (/a\.?i\.?i\.?c|acquirer|destinatario|cliente/.test(n)) return; // codici della banca o di chi compra
			const vicina = normalizza((righe[i - 1] ?? '') + ' ' + riga);
			const etichetta = /iva|c\.? ?f\b|fiscale|reg\. ?imp/.test(vicina);
			for (const [p] of riga.replace(/(?<=\d)[ .](?=\d)/g, '').matchAll(/(?<!\d)\d{11}(?!\d)/g))
				if (pivaValida(p)) voti.aggiungi(p, (etichetta ? 4 : 1) + (i < 15 ? 1 : 0), String(l));
		});
	});
	return voti;
}

const FORMA =
	/\b(?:s\.? ?r\.? ?l\.?s?|s\.? ?p\.? ?a|s\.? ?n\.? ?c|s\.? ?a\.? ?s|soc(?:ieta)?\.? ?coop)\b/;
const NON_NOME =
	/^\W*(?:via|viale|piazza|p\.zza|corso|strada|tel|p\.? ?iva|part|cod|c\.? ?f)\b|documento|www|@|\b\d{5}\b|descrizione|prezzo|spett|intestat|cliente|fattura|pagamento|bancomat/;

function cercaEsercente(
	letture: string[][],
	piva: string | undefined,
	noti: EsercenteNoto[]
): Documento['esercente'] {
	const perPiva = piva && noti.find((e) => e.piva === piva);
	if (perPiva) return { valore: perPiva.nome, id: perPiva.id, sicuro: true };

	const conosciuti = new Voti<string>();
	const proposte = new Voti<string>();
	letture.forEach((righe, l) => {
		const testa = righe.slice(0, 14);
		const fine = testa.findIndex((r) =>
			/documento ?\.? ?commerciale|descrizione/.test(normalizza(r))
		);
		testa.slice(0, fine > 0 ? fine : undefined).forEach((riga, i) => {
			const chiave = chiaveNome(riga);
			for (const e of noti) {
				const k = chiaveNome(e.nome);
				if (k.length < 4) continue;
				const contiene = ` ${chiave} `.includes(` ${k} `);
				const limite = k.length >= 8 ? Math.floor(k.length / 8) : 0;
				if (contiene || (limite && distanza(chiave, k, limite) <= limite))
					conosciuti.aggiungi(e.id, k.length, String(l));
			}
			const n = normalizza(riga);
			const lettere = riga.match(/\p{L}/gu)?.length ?? 0;
			if (lettere < 5 || lettere < riga.replace(/\s/g, '').length * 0.7 || NON_NOME.test(n)) return;
			const nome = riga.replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.]+$/gu, '');
			proposte.aggiungi(nome, (FORMA.test(n) ? 6 : 1) + (i < 3 ? 1 : 0), String(l));
		});
	});
	const c = conosciuti.vincitore;
	const noto = c && noti.find((e) => e.id === c.valore);
	if (noto) return { valore: noto.nome, id: noto.id, sicuro: c.sicuro };
	const p = proposte.vincitore;
	return p && { valore: p.valore, sicuro: false };
}

// --- estratti conto della carta ---

/** Data di acquisto, data di registrazione (l'OCR a volte la perde), resto della riga. */
const RIGA_MOVIMENTO =
	/^.{0,8}?(?<!\d)(\d{2})\/(\d{2})\/(20\d{2})(?!\d)\W*(\d{2}\/\d{2}\/20\d{2,3}(?!\d))?(.*)$/u;
/** L'importo chiude la riga; "2350" senza virgola è un'ipotesi (le ultime due cifre sono i centesimi). */
const IMPORTO_FINALE =
	/(?:(?<![\d.,])(-? ?)(\d{1,3}(?:\.\d{3})*|\d{1,5}) ?[.,] ?(\d{2})|(?<=\s{2}|\s\W*)(-?)(\d{3,6}))(?: ?(-))?[^\p{L}\d]*$/u;
/** Il pagamento dell'estratto precedente: non è una spesa. */
const PAGAMENTO_SALDO =
	/^\W*addebito|^adde\w+ (?:in )?c|pagamento ricevuto|versamento|bonifico a favore/;

interface Riga {
	data: string;
	descrizione: string;
	cent: number | null;
	incerto: boolean;
	/** ha anche la data di registrazione: è davvero una riga della tabella */
	dueDate: boolean;
}

/** Tra descrizione e importo ci sono i puntini, che l'OCR legge come pezzetti a caso: si tolgono. */
function pulisciDescrizione(t: string): string {
	const pezzi = t
		.split(/\s{3,}/)
		.map((p) => p.replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})]+$/gu, ''));
	return pezzi.filter((p) => (p.match(/\p{L}/gu)?.length ?? 0) >= 3).join(' ');
}

function righeMovimenti(righe: string[], oggi: string): Riga[] {
	return righe.flatMap((r): Riga[] => {
		const t = RIGA_MOVIMENTO.exec(r);
		if (!t || !date(`${t[1]}/${t[2]}/${t[3]}`, oggi).length) return [];
		const i = IMPORTO_FINALE.exec(t[5]);
		const descrizione = pulisciDescrizione(i ? t[5].slice(0, i.index) : t[5]);
		if (!descrizione) return [];
		const data = `${t[3]}-${t[2]}-${t[1]}`;
		const dueDate = !!t[4];
		if (!i) return [{ data, descrizione, cent: null, incerto: true, dueDate }];
		const meno = (i[1] ?? '').includes('-') || !!i[4] || !!i[6];
		const cent = Number((i[2] ? i[2] + i[3] : i[5]).replace(/\D/g, ''));
		return [{ data, descrizione, cent: meno ? -cent : cent, incerto: !i[2], dueDate }];
	});
}

/** Quanto sono diverse due descrizioni, da 0 (uguali) a 1. */
function differenza(a: string, b: string): number {
	const [x, y] = [chiaveNome(a), chiaveNome(b)];
	const lunga = Math.max(x.length, y.length, 1);
	return distanza(x, y, lunga) / lunga;
}

type GruppoRighe = { data: string; righe: (Riga & { lettura: number })[] };

/** Mette insieme le letture della stessa riga, partendo dalla lettura che ne ha trovate di più. */
function allinea(pagina: Pagina, oggi: string): GruppoRighe[] {
	const gruppi: GruppoRighe[] = [];
	const letture = pagina
		.map((righe, lettura) => ({ lettura, righe: righeMovimenti(righe, oggi) }))
		.sort((a, b) => b.righe.length - a.righe.length);
	for (const { lettura, righe } of letture) {
		const liberi = new Set(gruppi);
		const coppie = righe
			.flatMap((r) =>
				gruppi
					.filter((g) => g.data === r.data)
					.map((g) => ({ r, g, d: differenza(g.righe[0].descrizione, r.descrizione) }))
			)
			.sort((a, b) => a.d - b.d);
		const messe = new Set<Riga>();
		for (const { r, g } of coppie)
			if (liberi.has(g) && !messe.has(r)) {
				g.righe.push({ ...r, lettura });
				liberi.delete(g);
				messe.add(r);
			}
		for (const r of righe)
			if (!messe.has(r)) gruppi.push({ data: r.data, righe: [{ ...r, lettura }] });
	}
	return gruppi;
}

/** Valori scritti nel riepilogo della banca, dal più votato. */
function riepilogo(letture: string[][], etichetta: RegExp, valore: (r: string[]) => number[]) {
	const voti = new Voti<number>();
	letture.forEach((righe, l) =>
		righe.forEach((r, i) => {
			if (!etichetta.test(normalizza(r))) return;
			for (const v of valore(righe.slice(i, i + 2)).slice(0, 1)) voti.aggiungi(v, 1, String(l));
		})
	);
	return voti.classifica;
}

/**
 * Sceglie gli importi. La banca scrive la somma e il numero degli addebiti: se con la prima scelta non torna
 * si provano le altre letture. Se manca un solo importo e tutti gli altri sono sicuri propone la differenza, ma
 * quell'importo non è stato letto: resta da controllare.
 */
function cercaMovimenti(pagine: Pagina[], oggi: string) {
	const letture = pagine.flat();
	const ultimo = ([r]: string[]) => importi(r).slice(-1);
	const somme = riepilogo(letture, /[io]ni a debito|\ba debito:/, ultimo);
	const quanti = riepilogo(letture, /[io]ni a debito|\ba debito:/, (r) => {
		const n = /numero\W*(\d{1,3})\b/.exec(normalizza(r.join(' ')))?.[1];
		return n ? [Number(n)] : [];
	})[0];
	const pagato = riepilogo(letture, /saldo precedente/, ultimo)[0];

	let righe = pagine
		.flatMap((p) => allinea(p, oggi))
		.filter((g) => g.righe.some((r) => r.dueDate))
		.filter((g) => !g.righe.some((r) => PAGAMENTO_SALDO.test(normalizza(r.descrizione))))
		.map((g) => {
			const voti = new Voti<number>();
			for (const r of g.righe)
				if (r.cent) voti.aggiungi(r.cent, r.incerto ? 0.5 : 1, String(r.lettura));
			const scelto: number | null = voti.classifica.at(0) ?? null;
			return { ...g, voti, scelto };
		})
		// il pagamento del mese prima, anche se la descrizione è illeggibile: è il saldo precedente, con il meno
		.filter((g) => !(pagato && g.righe.some((r) => r.cent === -pagato)));

	type Scelte = (number | null | undefined)[]; // undefined: la riga si scarta
	const addebiti = (v: Scelte) => v.reduce<number>((s, c) => s + Math.max(0, c ?? 0), 0);
	const numero = (v: Scelte) => v.filter((c) => c === null || (c && c > 0)).length;
	const torna = (v: Scelte) =>
		!v.includes(null) && somme.includes(addebiti(v)) && (!quanti || numero(v) === quanti);

	/** Prova le altre letture degli importi e, se le righe sono più di quelle della banca, a scartarne. */
	let giri = 0;
	const cerca = (i: number, presi: Scelte, daScartare: number): Scelte | null => {
		if (giri++ > 100_000) return null;
		if (i === righe.length) return torna(presi) ? presi : null;
		const scelte: Scelte = righe[i].voti.classifica.slice(0, 3);
		// si scarta solo una riga senza importo o vista da una lettura sola
		const debole = new Set(righe[i].righe.map((r) => r.lettura)).size === 1;
		if (daScartare > 0 && (debole || !scelte.length)) scelte.push(undefined);
		for (const c of scelte) {
			const ok = cerca(i + 1, [...presi, c], daScartare - (c === undefined ? 1 : 0));
			if (ok) return ok;
		}
		return null;
	};
	const scelti = righe.map((r) => r.scelto);
	const mancanti = scelti.filter((c) => c === null).length;
	let finali = somme.length
		? cerca(0, [], quanti ? Math.max(0, numero(scelti) - quanti) : 0)
		: null;
	if (!finali && mancanti === 1 && quanti && numero(scelti) === quanti) {
		const altriSicuri = righe.every((r) => r.scelto === null || r.voti.vincitore?.sicuro);
		const resto = (somme[0] ?? 0) - addebiti(scelti);
		if (altriSicuri && resto > 0) finali = scelti.map((c) => c ?? resto);
	}
	const quadra = !!finali && righe.length > 0;
	if (finali)
		righe = righe
			.map((r, i) => ({ ...r, scelto: finali[i] ?? null, via: finali[i] === undefined }))
			.filter((r) => !r.via);

	const movimenti = righe.map((g): Movimento => {
		const descrizioni = new Voti<string>();
		for (const r of g.righe)
			descrizioni.aggiungi(r.descrizione, r.cent === null ? 0.5 : 1, String(r.lettura));
		return {
			data: g.data,
			descrizione: descrizioni.classifica[0],
			importo_cent: g.scelto,
			// un importo ricavato per differenza non l'ha letto nessuno: va chiesto
			sicuro: !!g.voti.vincitore && (quadra || g.voti.vincitore.sicuro)
		};
	});
	movimenti.sort((a, b) => a.data.localeCompare(b.data));
	return { movimenti, quadra };
}

/** Controllo dell'IBAN (resto 97): un numero letto male non passa. */
export function ibanValido(iban: string): boolean {
	if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
	const cifre = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (c) =>
		String(c.charCodeAt(0) - 55)
	);
	return BigInt(cifre) % 97n === 1n;
}

/** "Carta N. 5555 **** **** 1234": la banca nasconde il resto, e qui bastano le ultime quattro cifre. */
const CARTA = /carta n\W*\d{4}\b.*?(\d{4})\D*$|(?<!\d)\d{4}\W*\*\W*(\d{4})(?!\d)/i;

/** La carta dell'estratto o, se non c'è, il conto corrente (su quello della carta l'IBAN è solo l'addebito). */
function cercaConto(letture: string[][]): Campo<string> | null {
	const carte = new Voti<string>();
	const conti = new Voti<string>();
	letture.forEach((righe, l) => {
		for (const r of righe) {
			const c = CARTA.exec(r);
			if (c) carte.aggiungi(`carta ${c[1] ?? c[2]}`, 1, String(l));
			for (const [iban] of r
				.toUpperCase()
				.replace(/\s/g, '')
				.matchAll(/IT\d{2}[A-Z]\d{10}[A-Z0-9]{12}/g))
				if (ibanValido(iban)) conti.aggiungi(`conto ${iban.slice(-4)}`, 2, String(l));
			const n = /(?:conto corrente|c\/c) n\S*\s*(\d[\d ./-]{4,}\d)/.exec(normalizza(r))?.[1];
			if (n) conti.aggiungi(`conto ${n.replace(/\D/g, '').slice(-4)}`, 1, String(l));
		}
	});
	return carte.vincitore ?? conti.vincitore;
}

function cercaIntestatario(letture: string[][], persone: string[]): Campo<string> | null {
	const voti = new Voti<string>();
	letture.forEach((righe, l) =>
		righe.forEach((r, i) => {
			if (!/cognome e nome|intestat/.test(normalizza(r))) return;
			const vicino = ` ${chiaveNome(righe.slice(i, i + 3).join(' '))} `;
			for (const p of persone)
				if (chiaveNome(p) && vicino.includes(` ${chiaveNome(p)} `)) voti.aggiungi(p, 1, String(l));
		})
	);
	return voti.vincitore;
}

// --- tutto insieme ---

export interface Opzioni {
	/** "AAAA-MM-GG": le date successive non sono valide */
	oggi: string;
	esercenti?: EsercenteNoto[];
	/** nomi delle persone in anagrafica, per riconoscere l'intestatario */
	persone?: string[];
}

export function leggiDocumento(
	pagine: Pagina[],
	{ oggi, esercenti = [], persone = [] }: Opzioni
): Documento {
	const letture = pagine.flat();
	const tipo = tipoDocumento(pagine);
	if (tipo === 'estratto') {
		const { movimenti, quadra } = cercaMovimenti(pagine, oggi);
		const dataEstratto = new Voti<string>();
		letture.forEach((righe, l) => {
			const i = righe.findIndex((r) => /data estratto conto/.test(normalizza(r)));
			const trovata = i >= 0 && date(righe.slice(i, i + 3).join(' \n '), oggi)[0];
			if (trovata) dataEstratto.aggiungi(trovata.data, 1, String(l));
		});
		const saldi = new Voti<number>();
		letture.forEach((righe, l) => {
			for (const r of righe)
				if (/saldo finale|saldo attuale a/.test(normalizza(r)))
					for (const v of importi(r).slice(-1)) saldi.aggiungi(v, 1, String(l));
		});
		return {
			tipo,
			data: dataEstratto.vincitore,
			ora: null,
			totale_cent: saldi.vincitore,
			piva: null,
			esercente: null,
			movimenti,
			quadra,
			conto: cercaConto(letture),
			intestatario: cercaIntestatario(letture, persone)
		};
	}
	const piva = cercaPiva(letture).vincitore;
	const trovate = cercaData(letture, oggi);
	const data = trovate.voti.vincitore;
	return {
		tipo,
		data,
		ora: oraDi(data, trovate.ore),
		totale_cent: cercaTotale(letture).vincitore,
		piva,
		esercente: cercaEsercente(letture, piva?.valore, esercenti),
		movimenti: [],
		quadra: false,
		conto: null,
		intestatario: null
	};
}

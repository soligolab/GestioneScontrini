// Calcoli dei riepiloghi: logica pura, provata in riepilogo.spec.ts.
import { toYmd } from './dates';
import type { ConImporto } from './aggregazioni';

const anno = (s: ConImporto) => toYmd(s.data).slice(0, 4);
const mese = (s: ConImporto) => toYmd(s.data).slice(0, 7);

/** Anni che hanno almeno una spesa, dal più recente. */
export function anniPresenti(spese: ConImporto[]): string[] {
	return [...new Set(spese.map(anno))].sort().reverse();
}

/** Le spese di un anno ("2024"), oppure tutte con `null`. */
export function nellAnno<T extends ConImporto>(spese: T[], a: string | null): T[] {
	return a ? spese.filter((s) => anno(s) === a) : spese;
}

/** "2024" → ["2024-01", …, "2024-12"] */
export function mesiDellAnno(a: string): string[] {
	return Array.from({ length: 12 }, (_, i) => `${a}-${String(i + 1).padStart(2, '0')}`);
}

/** Dal primo all'ultimo anno, compresi quelli senza spese (l'asse del tempo non salta). */
export function anniContinui(spese: ConImporto[]): string[] {
	const presenti = anniPresenti(spese);
	if (!presenti.length) return [];
	const da = Number(presenti.at(-1));
	const a = Number(presenti[0]);
	return Array.from({ length: a - da + 1 }, (_, i) => String(da + i));
}

export interface Colonna {
	periodo: string;
	/** centesimi per serie (es. per persona) */
	valori: Record<string, number>;
	totale: number;
}

/** Una colonna per periodo ("AAAA-MM" se i periodi sono mesi, "AAAA" se anni), divisa per serie. */
export function colonne<T extends ConImporto>(
	spese: T[],
	periodi: string[],
	serieDi: (s: T) => string
): Colonna[] {
	const perMese = periodi[0]?.length === 7;
	const mappa = new Map<string, Colonna>(
		periodi.map((p) => [p, { periodo: p, valori: {}, totale: 0 }])
	);
	for (const s of spese) {
		const c = mappa.get(perMese ? mese(s) : anno(s));
		if (!c) continue;
		const k = serieDi(s);
		c.valori[k] = (c.valori[k] ?? 0) + s.importo_cent;
		c.totale += s.importo_cent;
	}
	return [...mappa.values()];
}

/**
 * Tacche "pulite" per un asse che parte da zero: 1, 2, 2,5 o 5 per una potenza di dieci.
 * `massimo` e risultato sono nella stessa unità (centesimi).
 */
export function tacche(massimo: number, quante = 4): number[] {
	if (massimo <= 0) return [0];
	const grezzo = massimo / quante;
	const potenza = 10 ** Math.floor(Math.log10(grezzo));
	const passo = [1, 2, 2.5, 5, 10].map((f) => f * potenza).find((p) => p >= grezzo)!;
	const n = Math.ceil(massimo / passo - 1e-9);
	return Array.from({ length: n + 1 }, (_, i) => Math.round(i * passo));
}

export interface Voce {
	chiave: string;
	totale_cent: number;
	conteggio: number;
}

/** Le prime `n` voci; le restanti sommate in una voce "altri" (chiave vuota) con quante sono. */
export function primiEAltri(
	voci: Voce[],
	n: number
): { primi: Voce[]; altri: Voce | null; quanti: number } {
	if (voci.length <= n + 1) return { primi: voci, altri: null, quanti: 0 };
	const resto = voci.slice(n);
	return {
		primi: voci.slice(0, n),
		altri: {
			chiave: '',
			totale_cent: resto.reduce((a, v) => a + v.totale_cent, 0),
			conteggio: resto.reduce((a, v) => a + v.conteggio, 0)
		},
		quanti: resto.length
	};
}

/**
 * Mesi su cui fare la media: un anno passato conta 12 mesi, quello in corso i mesi trascorsi; "tutti gli
 * anni" va dal mese della prima spesa al mese dell'ultima (o a oggi, se è nell'anno in corso).
 */
export function mesiDaContare(spese: ConImporto[], a: string | null, oggi: Date): number {
	const annoCorrente = String(oggi.getFullYear());
	const meseCorrente = oggi.getMonth() + 1;
	if (a) return a === annoCorrente ? meseCorrente : 12;
	if (!spese.length) return 0;
	const mesi = spese.map(mese).sort();
	const indice = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7));
	const ultimo = mesi.at(-1)!.startsWith(annoCorrente)
		? Number(annoCorrente) * 12 + meseCorrente
		: indice(mesi.at(-1)!);
	return ultimo - indice(mesi[0]) + 1;
}

/** Il periodo con il totale più alto (null se non c'è nessuna spesa). */
export function piuCaro(cols: Colonna[]): Colonna | null {
	return cols.reduce<Colonna | null>((max, c) => (c.totale > (max?.totale ?? 0) ? c : max), null);
}

/** Tabella esercente × anno: righe ordinate dal totale complessivo, una cella per anno. */
export function esercentiPerAnno<T extends ConImporto>(
	spese: T[],
	esercenteDi: (s: T) => string,
	anni: string[]
): { chiave: string; perAnno: Record<string, number>; totale: number }[] {
	const righe = new Map<
		string,
		{ chiave: string; perAnno: Record<string, number>; totale: number }
	>();
	for (const s of spese) {
		const k = esercenteDi(s);
		const r = righe.get(k) ?? {
			chiave: k,
			perAnno: Object.fromEntries(anni.map((a) => [a, 0])),
			totale: 0
		};
		r.perAnno[anno(s)] = (r.perAnno[anno(s)] ?? 0) + s.importo_cent;
		r.totale += s.importo_cent;
		righe.set(k, r);
	}
	return [...righe.values()].sort((a, b) => b.totale - a.totale);
}

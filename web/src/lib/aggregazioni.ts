import { toYmd } from './dates';

/** Il minimo che serve per raggruppare: data (formato PocketBase) e importo in centesimi. */
export interface ConImporto {
	data: string;
	importo_cent: number;
}

export interface GruppoMese<T> {
	mese: string; // "AAAA-MM"
	totale_cent: number;
	voci: T[];
}

/** Raggruppa per mese, dal più recente; dentro il mese, l'ordine di partenza è mantenuto. */
export function raggruppaPerMese<T extends ConImporto>(spese: T[]): GruppoMese<T>[] {
	const mappa = new Map<string, GruppoMese<T>>();
	for (const s of spese) {
		const mese = toYmd(s.data).slice(0, 7);
		let g = mappa.get(mese);
		if (!g) {
			g = { mese, totale_cent: 0, voci: [] };
			mappa.set(mese, g);
		}
		g.totale_cent += s.importo_cent;
		g.voci.push(s);
	}
	return [...mappa.values()].sort((a, b) => b.mese.localeCompare(a.mese));
}

export function totale(spese: ConImporto[]): number {
	return spese.reduce((acc, s) => acc + s.importo_cent, 0);
}

/** Somma per chiave (es. persona, categoria, esercente), ordinata dal totale più alto. */
export function totaliPer<T extends ConImporto>(
	spese: T[],
	chiave: (s: T) => string
): { chiave: string; totale_cent: number; conteggio: number }[] {
	const mappa = new Map<string, { chiave: string; totale_cent: number; conteggio: number }>();
	for (const s of spese) {
		const k = chiave(s);
		const v = mappa.get(k) ?? { chiave: k, totale_cent: 0, conteggio: 0 };
		v.totale_cent += s.importo_cent;
		v.conteggio += 1;
		mappa.set(k, v);
	}
	return [...mappa.values()].sort((a, b) => b.totale_cent - a.totale_cent);
}

/** Normalizza un testo per la ricerca: minuscolo, senza accenti. */
export function normalizza(testo: string): string {
	return testo
		.toLowerCase()
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '');
}

/** Vero se tutte le parole cercate compaiono in almeno uno dei campi. */
export function corrisponde(cerca: string, campi: (string | undefined)[]): boolean {
	const parole = normalizza(cerca).split(/\s+/).filter(Boolean);
	if (parole.length === 0) return true;
	const testo = normalizza(campi.filter(Boolean).join(' '));
	return parole.every((p) => testo.includes(p));
}

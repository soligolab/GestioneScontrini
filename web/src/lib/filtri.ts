// Filtri combinati dell'analisi: logica pura, provata in filtri.spec.ts.
// La selezione vive nell'indirizzo della pagina (?persona=…&anno=…), così si conserva tornando indietro
// e l'export usa esattamente le stesse spese.
import { toYmd } from './dates';
import { corrisponde } from './aggregazioni';

/** Valore che, tra i fondi scelti, indica le spese senza fondo. */
export const SENZA_FONDO = '-';

/** Valore che, tra le categorie scelte, indica le spese senza categoria. */
export const SENZA_CATEGORIA = '-';

export interface Filtri {
	persone: string[];
	categorie: string[];
	esercenti: string[];
	fondi: string[];
	anni: string[];
	/** "01" … "12" */
	mesi: string[];
	/** "AAAA-MM-GG", compresi; vuoti = senza limite */
	da: string;
	a: string;
	/** centesimi, compresi; null = senza limite */
	min: number | null;
	max: number | null;
	testo: string;
}

export const filtriVuoti = (): Filtri => ({
	persone: [],
	categorie: [],
	esercenti: [],
	fondi: [],
	anni: [],
	mesi: [],
	da: '',
	a: '',
	min: null,
	max: null,
	testo: ''
});

/** Il minimo di una spesa che serve ai filtri. */
export interface Filtrabile {
	data: string;
	importo_cent: number;
	persona: string;
	categoria: string;
	esercente: string;
	fondo?: string;
	descrizione?: string;
	testo_ocr?: string;
	expand?: {
		persona?: { nome: string };
		categoria?: { nome: string };
		esercente?: { nome: string };
		fondo?: { nome: string };
	};
}

export function applica<T extends Filtrabile>(spese: T[], f: Filtri): T[] {
	const dentro = (scelti: string[], valore: string) => !scelti.length || scelti.includes(valore);
	return spese.filter((s) => {
		const giorno = toYmd(s.data);
		return (
			dentro(f.persone, s.persona) &&
			dentro(f.categorie, s.categoria || SENZA_CATEGORIA) &&
			dentro(f.esercenti, s.esercente) &&
			dentro(f.fondi, s.fondo || SENZA_FONDO) &&
			dentro(f.anni, giorno.slice(0, 4)) &&
			dentro(f.mesi, giorno.slice(5, 7)) &&
			(!f.da || giorno >= f.da) &&
			(!f.a || giorno <= f.a) &&
			(f.min === null || s.importo_cent >= f.min) &&
			(f.max === null || s.importo_cent <= f.max) &&
			corrisponde(f.testo, [
				s.expand?.esercente?.nome,
				s.expand?.persona?.nome,
				s.expand?.categoria?.nome,
				s.descrizione,
				s.testo_ocr
			])
		);
	});
}

/** Quanti filtri sono impostati (per il contatore sul pulsante "Filtri"). */
export function quantiAttivi(f: Filtri): number {
	return (
		[f.persone, f.categorie, f.esercenti, f.fondi, f.anni, f.mesi].filter((l) => l.length).length +
		[f.da, f.a, f.testo.trim()].filter(Boolean).length +
		[f.min, f.max].filter((v) => v !== null).length
	);
}

// --- indirizzo della pagina ---
const LISTE = {
	persona: 'persone',
	categoria: 'categorie',
	esercente: 'esercenti',
	fondo: 'fondi',
	anno: 'anni',
	mese: 'mesi'
} as const;

export function inQuery(f: Filtri): URLSearchParams {
	const q = new URLSearchParams();
	for (const [param, campo] of Object.entries(LISTE)) for (const v of f[campo]) q.append(param, v);
	if (f.da) q.set('da', f.da);
	if (f.a) q.set('a', f.a);
	if (f.min !== null) q.set('min', String(f.min));
	if (f.max !== null) q.set('max', String(f.max));
	if (f.testo.trim()) q.set('testo', f.testo.trim());
	return q;
}

export function daQuery(q: Pick<URLSearchParams, 'get' | 'getAll'>): Filtri {
	const f = filtriVuoti();
	for (const [param, campo] of Object.entries(LISTE)) f[campo] = q.getAll(param);
	const giorno = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
	const intero = (v: string | null) => (v && /^-?\d+$/.test(v) ? Number(v) : null);
	f.anni = f.anni.filter((a) => /^\d{4}$/.test(a));
	f.mesi = f.mesi.filter((m) => /^(0[1-9]|1[0-2])$/.test(m));
	f.da = giorno(q.get('da'));
	f.a = giorno(q.get('a'));
	f.min = intero(q.get('min'));
	f.max = intero(q.get('max'));
	f.testo = q.get('testo') ?? '';
	return f;
}

/** Ordinamento dei risultati. */
export type Ordine = 'data' | 'importo';

export function ordina<T extends Filtrabile & { created?: string }>(spese: T[], o: Ordine): T[] {
	const copia = [...spese];
	if (o === 'importo') return copia.sort((a, b) => b.importo_cent - a.importo_cent);
	return copia.sort(
		(a, b) => b.data.localeCompare(a.data) || (b.created ?? '').localeCompare(a.created ?? '')
	);
}

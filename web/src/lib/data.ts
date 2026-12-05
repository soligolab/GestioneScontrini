import { pb } from './pb.js';
import type { Categoria, Esercente, Persona, Spesa } from './types.js';

const EXPAND = 'persona,categoria,esercente';

/** Tutte le spese, dalla più recente. Sono poche centinaia l'anno: si filtrano nel browser. */
export function elencoSpese(): Promise<Spesa[]> {
	return pb.collection('spese').getFullList<Spesa>({
		sort: '-data,-created',
		expand: EXPAND,
		batch: 500
	});
}

export function leggiSpesa(id: string): Promise<Spesa> {
	return pb.collection('spese').getOne<Spesa>(id, { expand: EXPAND });
}

export function creaSpesa(dati: FormData): Promise<Spesa> {
	return pb.collection('spese').create<Spesa>(dati, { expand: EXPAND });
}

export function aggiornaSpesa(id: string, dati: FormData): Promise<Spesa> {
	return pb.collection('spese').update<Spesa>(id, dati, { expand: EXPAND });
}

export function eliminaSpesa(id: string): Promise<boolean> {
	return pb.collection('spese').delete(id);
}

export const persone = () => pb.collection('persone').getFullList<Persona>({ sort: 'nome' });
export const categorie = () => pb.collection('categorie').getFullList<Categoria>({ sort: 'nome' });
export const esercenti = () => pb.collection('esercenti').getFullList<Esercente>({ sort: 'nome' });

export const creaPersona = (nome: string) =>
	pb.collection('persone').create<Persona>({ nome, colore: coloreDa(nome), attiva: true });
export const creaCategoria = (nome: string) =>
	pb.collection('categorie').create<Categoria>({ nome, colore: coloreDa(nome) });
export const creaEsercente = (nome: string, extra: Partial<Esercente> = {}) =>
	pb.collection('esercenti').create<Esercente>({ nome, ...extra });

const TAVOLOZZA = [
	'#0f766e',
	'#2563eb',
	'#9333ea',
	'#db2777',
	'#ea580c',
	'#ca8a04',
	'#16a34a',
	'#0891b2',
	'#4f46e5',
	'#be123c'
];

/** Colore stabile ricavato dal nome, per persone e categorie create al volo. */
export function coloreDa(nome: string): string {
	let h = 0;
	for (const c of nome) h = (h * 31 + c.charCodeAt(0)) >>> 0;
	return TAVOLOZZA[h % TAVOLOZZA.length];
}

// --- File protetti delle ricevute: servono token temporanei ---
let token: { valore: string; scade: number } | null = null;

export async function tokenFile(): Promise<string> {
	if (token && token.scade > Date.now()) return token.valore;
	const valore = await pb.files.getToken();
	token = { valore, scade: Date.now() + 90_000 }; // i token PocketBase durano ~2 minuti
	return valore;
}

export function urlRicevuta(spesa: Spesa, file: string, tkn: string, thumb?: string): string {
	return pb.files.getURL(spesa, file, { token: tkn, ...(thumb ? { thumb } : {}) });
}

export const ePdf = (file: string) => file.toLowerCase().endsWith('.pdf');

/** PocketBase salva "fattura.pdf" come "fattura_ab12cd34ef.pdf": per mostrarlo si toglie il suffisso. */
export function nomeLeggibile(file: string): string {
	return file.replace(/_[a-z0-9]{10}(\.[^.]+)$/i, '$1');
}

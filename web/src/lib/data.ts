import { pb } from './pb.js';
import type { Categoria, Esercente, Fondo, Persona, Spesa, Utente } from './types.js';
import { SERIE } from './grafici/palette.js';

const EXPAND = 'persona,categoria,esercente,fondo,inserita_da';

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
export const fondi = () => pb.collection('fondi').getFullList<Fondo>({ sort: 'nome' });

export const creaPersona = (nome: string) =>
	pb.collection('persone').create<Persona>({ nome, colore: coloreDa(nome), attiva: true });
export const creaCategoria = (nome: string) =>
	pb.collection('categorie').create<Categoria>({ nome, colore: coloreDa(nome) });
export const creaEsercente = (nome: string, extra: Partial<Esercente> = {}) =>
	pb.collection('esercenti').create<Esercente>({ nome, ...extra });

export const creaFondo = (nome: string) =>
	pb.collection('fondi').create<Fondo>({ nome, colore: coloreDa(nome) });

// --- Gestione delle anagrafiche ---
/** Solo i riferimenti e gli importi delle spese: per contare quante ne ha ogni voce. */
export const riferimentiSpese = () =>
	pb
		.collection('spese')
		.getFullList<
			Pick<Spesa, 'id' | 'data' | 'importo_cent' | 'persona' | 'categoria' | 'esercente' | 'fondo'>
		>({ fields: 'id,data,importo_cent,persona,categoria,esercente,fondo', batch: 1000 });

export type TipoAnagrafica = 'persone' | 'categorie' | 'esercenti' | 'fondi';
type VoceAnagrafica = Persona | Categoria | Esercente | Fondo;

export const creaVoce = (tipo: TipoAnagrafica, dati: Partial<VoceAnagrafica>) =>
	pb.collection(tipo).create<VoceAnagrafica>(dati);
export const aggiornaVoce = (tipo: TipoAnagrafica, id: string, dati: Partial<VoceAnagrafica>) =>
	pb.collection(tipo).update<VoceAnagrafica>(id, dati);
export const eliminaVoce = (tipo: TipoAnagrafica, id: string) => pb.collection(tipo).delete(id);

/**
 * Unisce un doppione nella voce giusta: le spese (e gli altri riferimenti) passano ad `a`, `da` sparisce.
 * Lo fa il server in una transazione (server/pb_hooks/unisci.pb.js). Restituisce le spese spostate.
 */
export const unisciVoci = (tipo: TipoAnagrafica, da: string, a: string) =>
	pb
		.send<{ spese: number }>('/api/gs/unisci', { method: 'POST', body: { tipo, da, a } })
		.then((r) => r.spese);

// --- Famiglia: un database condiviso, un account per familiare ---
export const famiglia = () => pb.collection('users').getFullList<Utente>({ sort: 'name,created' });

/** Aggiorna il proprio account; l'SDK allinea da solo la sessione (e quindi `auth.user`). */
export const aggiornaProfilo = (id: string, dati: Partial<Pick<Utente, 'name' | 'persona'>>) =>
	pb.collection('users').update<Utente>(id, dati);

/** Nome da mostrare per un account: le email degli altri familiari non sono visibili. */
export const nomeUtente = (u: Partial<Utente> | undefined) =>
	u?.name?.trim() || u?.email?.split('@')[0] || '';

/**
 * Avvisa quando un familiare (o un altro dispositivo) cambia i dati: `aggiorna` viene chiamata una sola
 * volta per ogni raffica di modifiche. Restituisce la funzione che chiude l'ascolto.
 */
export function seguiModifiche(collezioni: string[], aggiorna: () => void, attesaMs = 300) {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let chiuso = false;
	const chiusure: (() => Promise<void>)[] = [];
	const evento = () => {
		clearTimeout(timer);
		timer = setTimeout(aggiorna, attesaMs);
	};
	for (const c of collezioni) {
		pb.collection(c)
			.subscribe('*', evento)
			.then((chiudi) => (chiuso ? void chiudi() : chiusure.push(chiudi)))
			.catch(() => {
				/* senza tempo reale l'app funziona lo stesso: i dati si aggiornano alla prossima apertura */
			});
	}
	return () => {
		chiuso = true;
		clearTimeout(timer);
		for (const chiudi of chiusure) void chiudi();
	};
}

const TAVOLOZZA = SERIE.map((s) => s.chiaro);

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

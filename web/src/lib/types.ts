// Tipi dei record PocketBase (vedi server/pb_migrations).
import type { RecordModel } from 'pocketbase';

export type Lingua = 'it' | 'en' | 'es' | 'fr';

export interface Utente extends RecordModel {
	email: string;
	name?: string;
	lingua?: Lingua | '';
	/** la persona che corrisponde a questo account: proposta nelle nuove spese */
	persona?: string;
}

export interface Persona extends RecordModel {
	nome: string;
	colore: string;
	attiva: boolean;
}

export interface Categoria extends RecordModel {
	nome: string;
	colore: string;
	icona: string;
}

export interface Esercente extends RecordModel {
	nome: string;
	piva: string;
	categoria_predefinita: string;
}

export interface Spesa extends RecordModel {
	data: string;
	importo_cent: number;
	persona: string;
	categoria: string;
	esercente: string;
	descrizione: string;
	ricevute: string[];
	testo_ocr: string;
	inserita_da: string;
	created: string;
	updated: string;
	expand?: {
		persona?: Persona;
		categoria?: Categoria;
		esercente?: Esercente;
		inserita_da?: Utente;
	};
}

/** I campi modificabili di una persona, categoria o esercente (pagina delle anagrafiche). */
export interface VoceModificabile {
	id: string;
	nome: string;
	colore?: string;
	attiva?: boolean;
	piva?: string;
	categoria_predefinita?: string;
}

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

/** Da dove escono i soldi: conto corrente, buoni e welfare, contanti… */
export interface Fondo extends RecordModel {
	nome: string;
	colore: string;
	/** l'intestatario; vuoto = di tutta la famiglia */
	persona: string;
}

export interface Spesa extends RecordModel {
	data: string;
	importo_cent: number;
	persona: string;
	categoria: string;
	esercente: string;
	/** facoltativo */
	fondo: string;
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
		fondo?: Fondo;
		inserita_da?: Utente;
	};
}

/** I campi modificabili di una persona, categoria, esercente o fondo (pagina delle anagrafiche). */
export interface VoceModificabile {
	id: string;
	nome: string;
	colore?: string;
	attiva?: boolean;
	piva?: string;
	categoria_predefinita?: string;
	persona?: string;
}

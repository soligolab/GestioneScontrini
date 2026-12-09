// Negozio, categoria e persona delle spese confermate: si chiedono una volta per negozio. Logica pura.
// Qui si propone soltanto: vale quello che viene confermato nella pagina.
import { chiaveNome, distanza, simili } from './app.ts';

export interface Spesa {
	/** cambia se si correggono data o importo: allora la spesa si richiede */
	chiave: string;
	/** il negozio come è scritto sul documento o nell'estratto conto */
	testo: string;
	/** movimento di una carta (persona e fondo possono essere quelli della carta), documento, o spesa già nel
	 * database a cui manca solo la categoria nuova */
	tipo: 'mov' | 'doc' | 'vec' | 'cc' | 'ce';
	/** di chi è secondo il codice fiscale stampato: si propone */
	di?: { persona: string; fondo: string };
	/** il negozio secondo le regole, se il testo cambia a ogni acquisto (codici d'ordine) */
	negozio?: string;
}

export interface Risposta {
	esercente: string;
	categoria: string;
	/** vuota: l'intestatario della carta */
	persona: string;
	/** vuoto: quello della carta o, per gli altri documenti, non indicato */
	fondo: string;
	/** le spese per cui è stata confermata */
	spese: string[];
	/** solo i movimenti dei conti: che cosa sono */
	cosa?: Cosa;
	/** solo le entrate: Stipendio, Rimborso… */
	fonte?: string;
}

export type Cosa = 'spesa' | 'entrata' | 'passaggio';

export interface NegozioNoto {
	nome: string;
	/** la predefinita o l'unica usata finora */
	categoria?: string;
}

export interface Gruppo<T extends Spesa> {
	chiave: string;
	spese: T[];
	/** nessuna spesa nuova dall'ultima conferma */
	confermato: boolean;
	valori: Omit<Risposta, 'spese' | 'cosa' | 'fonte'> & Pick<Risposta, 'cosa' | 'fonte'>;
}

/** Il negozio già in anagrafica con questo nome, o il cui nome compare nella descrizione del movimento. */
export function negozioNoto(testo: string, noti: NegozioNoto[]): NegozioNoto | undefined {
	const chiave = ` ${chiaveNome(testo)} `;
	const dentro = noti
		.filter((e) => chiaveNome(e.nome).length >= 4 && chiave.includes(` ${chiaveNome(e.nome)} `))
		.sort((a, b) => b.nome.length - a.nome.length);
	return noti.find((e) => e.nome === testo) ?? noti.find((e) => simili(e.nome, testo)) ?? dentro[0];
}

/** La risposta già data a un negozio scritto quasi uguale (l'OCR sbaglia qualche lettera). */
function rispostaVicina(chiave: string, risposte: Record<string, Risposta>): Risposta | undefined {
	const tipo = chiave.slice(0, 4);
	return Object.entries(risposte)
		.filter(([k]) => k.startsWith(tipo))
		.map(([k, r]) => ({ r, d: distanza(k, chiave, 99) / Math.max(k.length, chiave.length) }))
		.filter(({ d }) => d <= 0.2)
		.sort((a, b) => a.d - b.d)[0]?.r;
}

export function raggruppaPerNegozio<T extends Spesa>(
	spese: T[],
	risposte: Record<string, Risposta>,
	noti: NegozioNoto[],
	/** la categoria di un negozio secondo le regole scritte a mano, se ce n'è una */
	categoriaDi: (testo: string) => string | undefined = () => undefined
): Gruppo<T>[] {
	const gruppi = Map.groupBy(spese, (s) => {
		const chiave = (testo: string) => `${s.tipo} ${chiaveNome(testo) || testo}`;
		// una risposta già data resta valida
		const gia = risposte[chiave(s.testo)]?.spese.includes(s.chiave);
		const negozio = chiave(gia ? s.testo : (s.negozio ?? s.testo));
		// col codice fiscale stanno a parte, salvo quelle già confermate insieme alle altre
		return !s.di || risposte[negozio]?.spese.includes(s.chiave)
			? negozio
			: `${negozio} · ${s.di.persona}`;
	});
	return [...gruppi].map(([chiave, sue]) => {
		const { di, negozio, testo: scritto } = sue[0];
		const testo = negozio ?? scritto;
		const data = risposte[chiave];
		const vicina = data ?? rispostaVicina(chiave, risposte);
		const noto = negozioNoto(testo, noti);
		return {
			chiave,
			spese: sue,
			confermato: !!data && sue.every((s) => data.spese.includes(s.chiave)),
			valori: {
				esercente: vicina?.esercente ?? noto?.nome ?? testo,
				categoria: vicina?.categoria ?? categoriaDi(testo) ?? noto?.categoria ?? '',
				persona: (data ?? di ?? vicina)?.persona ?? '',
				fondo: (data ?? di ?? vicina)?.fondo ?? '',
				// solo i movimenti dei conti: che cosa sono e, per le entrate, la fonte
				...((data ?? vicina)?.cosa && { cosa: (data ?? vicina)!.cosa }),
				...((data ?? vicina)?.fonte && { fonte: (data ?? vicina)!.fonte })
			}
		};
	});
}

// Riscontri: quale movimento di un estratto (conto o carta) corrisponde a uno scontrino, e quali movimenti di due
// fondi sono lo stesso passaggio di soldi. Logica pura: propone, la pagina chiede conferma.

export interface Lato {
	/** identifica la voce tra un avvio e l'altro */
	rif: string;
	/** AAAA-MM-GG */
	data: string;
	/** "HH:MM", se si sa */
	ora?: string | null;
	/** soldi spesi, positivo; per i passaggi l'importo con il segno */
	cent: number;
}

export interface Proposta<D extends Lato, M extends Lato> {
	/** contiene date e importi: se uno cambia, la domanda si rifà */
	chiave: string;
	doc: D;
	mov: M;
	/** stesso giorno, stesso importo, orari a meno di un quarto d'ora, e nessun altro candidato */
	forte: boolean;
}

const GIORNO = 86_400_000;
const giorni = (a: string, b: string) =>
	Math.round(Math.abs(Date.parse(a) - Date.parse(b)) / GIORNO);
const minuti = (o: string) => Number(o.slice(0, 2)) * 60 + Number(o.slice(3, 5));
const chiaveDi = (a: Lato, b: Lato) =>
	[a, b].map((x) => `${x.rif} ${x.data} ${x.cent}`).join(' ↔ ');

/**
 * Scontrini e movimenti con lo stesso importo, al massimo `tolleranza(mov)` giorni di distanza (zero quando
 * tutti e due hanno l'ora). Ogni scontrino va con un movimento solo, e viceversa: prima le coppie più vicine.
 */
export function riscontri<D extends Lato, M extends Lato>(
	documenti: D[],
	movimenti: M[],
	tolleranza: (m: M) => number = () => 1,
	/** coppie già scartate: si cercano altri candidati */
	escluse: Set<string> = new Set()
): Proposta<D, M>[] {
	const candidate = documenti.flatMap((doc) =>
		movimenti
			.filter((mov) => mov.cent === doc.cent)
			.map((mov) => {
				const g = giorni(doc.data, mov.data);
				const conOra = !!doc.ora && !!mov.ora;
				const scarto = conOra ? Math.abs(minuti(doc.ora!) - minuti(mov.ora!)) : null;
				return { doc, mov, g, scarto, conOra };
			})
			.filter(({ g, conOra, mov }) => g <= (conOra ? 0 : tolleranza(mov)))
			.filter(({ doc, mov }) => !escluse.has(chiaveDi(doc, mov)))
	);
	const quante = (x: Lato, lato: 'doc' | 'mov') => candidate.filter((c) => c[lato] === x).length;
	const usati = new Set<Lato>();
	return candidate
		.sort((a, b) => a.g - b.g || (a.scarto ?? 999) - (b.scarto ?? 999))
		.flatMap(({ doc, mov, g, scarto }) => {
			if (usati.has(doc) || usati.has(mov)) return [];
			usati.add(doc).add(mov);
			const unica = quante(doc, 'doc') === 1 && quante(mov, 'mov') === 1;
			const forte = unica && g === 0 && scarto !== null && scarto <= 15;
			return [{ chiave: chiaveDi(doc, mov), doc, mov, forte }];
		});
}

export interface Movimento extends Lato {
	fondo: string;
}

/** Uscita da un fondo ed entrata uguale in un altro entro 3 giorni: probabilmente lo stesso passaggio. */
export function giroconti<M extends Movimento>(
	movimenti: M[]
): { chiave: string; esce: M; entra: M }[] {
	const usciti = movimenti.filter((m) => m.cent < 0);
	const entrati = movimenti.filter((m) => m.cent > 0);
	const coppie = usciti
		.flatMap((esce) =>
			entrati
				.filter((e) => e.fondo !== esce.fondo && e.cent === -esce.cent)
				.map((entra) => ({ esce, entra, g: giorni(esce.data, entra.data) }))
		)
		.filter(({ g }) => g <= 3)
		.sort((a, b) => a.g - b.g);
	const usati = new Set<M>();
	return coppie.flatMap(({ esce, entra }) => {
		if (usati.has(esce) || usati.has(entra)) return [];
		usati.add(esce).add(entra);
		return [{ chiave: chiaveDi(esce, entra), esce, entra }];
	});
}

/** I giorni [dal, al] coperti dagli estratti di un fondo. */
export type Periodi = [string, string][];

/**
 * Vero se in quel giorno ogni fondo con degli estratti ne ha uno che lo copre: solo allora uno scontrino senza
 * movimento è davvero "senza riscontro" (probabilmente pagato in contanti).
 */
export function coperto(data: string, perFondo: Periodi[]): boolean {
	const conEstratti = perFondo.filter((p) => p.length);
	return (
		conEstratti.length > 0 &&
		conEstratti.every((periodi) => periodi.some(([dal, al]) => dal <= data && data <= al))
	);
}

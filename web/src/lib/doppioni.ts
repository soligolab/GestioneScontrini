// Possibili doppioni tra esercenti (o categorie, persone): logica pura, provata in doppioni.spec.ts.
// Prudente di proposito: propone solo nomi che differiscono per maiuscole, accenti, punteggiatura, spazi,
// forma societaria ("srl", "S.p.A.") o una sola lettera sbagliata. Il resto si unisce a mano.
import { normalizza } from './aggregazioni';

const FORME_SOCIETARIE = new Set([
	'srl',
	'srls',
	'spa',
	'snc',
	'sas',
	'sapa',
	'scarl',
	'scrl',
	'ss',
	'sc',
	'ltd',
	'gmbh',
	'inc'
]);

/** "S.R.L. Forno  Bianchi" → "forno bianchi" */
export function chiaveNome(nome: string): string {
	const parole = normalizza(nome)
		.replace(/[.'’]/g, '')
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim()
		.split(' ')
		.filter(Boolean);
	const senzaForma = parole.filter((p) => !FORME_SOCIETARIE.has(p));
	return (senzaForma.length ? senzaForma : parole).join(' ');
}

/** Distanza di modifica, fermandosi appena supera `limite`. */
export function distanza(a: string, b: string, limite: number): number {
	if (Math.abs(a.length - b.length) > limite) return limite + 1;
	let prima = Array.from({ length: b.length + 1 }, (_, j) => j);
	for (let i = 1; i <= a.length; i++) {
		const riga = [i];
		let minimo = i;
		for (let j = 1; j <= b.length; j++) {
			const v = Math.min(
				prima[j] + 1,
				riga[j - 1] + 1,
				prima[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
			);
			riga.push(v);
			minimo = Math.min(minimo, v);
		}
		if (minimo > limite) return limite + 1;
		prima = riga;
	}
	return prima[b.length];
}

const cifre = (s: string) => s.replace(/\D/g, '');

/** Vero se i due nomi sembrano lo stesso negozio scritto in modo diverso. */
export function simili(a: string, b: string): boolean {
	const ka = chiaveNome(a);
	const kb = chiaveNome(b);
	if (ka === kb) return true;
	const ca = ka.replaceAll(' ', '');
	const cb = kb.replaceAll(' ', '');
	if (ca === cb) return true;
	// una lettera sbagliata, ma solo su nomi lunghi e senza numeri diversi ("Farmacia 225" ≠ "Farmacia 226")
	return Math.min(ca.length, cb.length) >= 6 && cifre(ca) === cifre(cb) && distanza(ca, cb, 1) <= 1;
}

export interface Voce {
	id: string;
	nome: string;
}

export interface Doppione<T extends Voce> {
	/** la voce da unire (sparisce) */
	da: T;
	/** la voce che resta */
	a: T;
}

const maiuscole = (s: string) => s.replace(/[^\p{Lu}]/gu, '').length;

/**
 * Coppie da unire: in ogni gruppo di nomi simili resta la voce con più spese; a parità, quella scritta con
 * meno maiuscole ("Forno Bianchi" invece di "FORNO BIANCHI"), poi la prima in ordine alfabetico.
 */
export function possibiliDoppioni<T extends Voce>(
	voci: T[],
	spesePer: (id: string) => number
): Doppione<T>[] {
	// gruppi per somiglianza (se A~B e B~C, stanno insieme)
	const capo = voci.map((_, i) => i);
	const trova = (i: number): number => (capo[i] === i ? i : (capo[i] = trova(capo[i])));
	for (let i = 0; i < voci.length; i++)
		for (let j = i + 1; j < voci.length; j++)
			if (trova(i) !== trova(j) && simili(voci[i].nome, voci[j].nome)) capo[trova(j)] = trova(i);

	const gruppi = Map.groupBy(voci, (_, i) => trova(i));
	const out: Doppione<T>[] = [];
	for (const gruppo of gruppi.values()) {
		if (gruppo.length < 2) continue;
		const [resta, ...altri] = [...gruppo].sort(
			(x, y) =>
				spesePer(y.id) - spesePer(x.id) ||
				maiuscole(x.nome) - maiuscole(y.nome) ||
				x.nome.localeCompare(y.nome)
		);
		for (const da of altri) out.push({ da, a: resta });
	}
	return out.sort((x, y) => x.a.nome.localeCompare(y.a.nome));
}

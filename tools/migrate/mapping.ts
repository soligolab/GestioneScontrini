// Logica pura della migrazione v1 → v2, separata dall'I/O per poterla provare.

export interface RigaV1 {
	id: number;
	familiare: string;
	date: string;
	amount: number;
	merchant: string;
	description: string | null;
	receipt: Uint8Array | null;
	receipt_filename: string | null;
}

export interface Mapping {
	/** valore di "familiare" della v1 → persona e categoria (vuota = nessuna) della v2 */
	familiare: Record<string, { persona: string; categoria: string }>;
	/** nome dell'esercente nella v1 → nome unico nella v2 (solo quelli da unire o correggere) */
	esercenti: Record<string, string>;
}

/** Euro con decimali → centesimi interi, senza errori di virgola mobile (12.35 → 1235, 1.005 → 101). */
export function centesimi(euro: number): number {
	return Math.round(Number((euro * 100).toFixed(6)));
}

const maiuscolaIniziale = (s: string) =>
	s ? s.charAt(0).toLocaleUpperCase('it') + s.slice(1).toLocaleLowerCase('it') : s;

/**
 * "Famiglia" → persona Famiglia; "Nome Personale" → persona Nome, categoria Personale.
 * La prima parola è la persona, il resto la categoria. È solo una proposta: il file si rivede a mano.
 */
export function proponiFamiliare(valore: string): { persona: string; categoria: string } {
	const [prima, ...resto] = valore.trim().split(/\s+/);
	const persona = prima === prima.toLocaleUpperCase('it') ? maiuscolaIniziale(prima) : prima;
	return { persona, categoria: resto.join(' ') };
}

/**
 * Esercenti scritti in modi diversi (spazi, maiuscole) diventano uno solo: vince la grafia più usata,
 * a parità quella con meno maiuscole. Restituisce solo i nomi che cambiano.
 */
export function unisciEsercenti(nomi: string[]): Record<string, string> {
	const gruppi = new Map<string, Map<string, number>>();
	for (const nome of nomi) {
		const chiave = nome.trim().replace(/\s+/g, ' ').toLocaleLowerCase('it');
		const g = gruppi.get(chiave) ?? new Map<string, number>();
		g.set(nome, (g.get(nome) ?? 0) + 1);
		gruppi.set(chiave, g);
	}
	const maiuscole = (s: string) => s.replace(/[^A-Z]/g, '').length;
	const out: Record<string, string> = {};
	for (const g of gruppi.values()) {
		const [scelto] = [...g.entries()]
			.sort((a, b) => b[1] - a[1] || maiuscole(a[0]) - maiuscole(b[0]))
			.map(([n]) => n.trim().replace(/\s+/g, ' '));
		for (const nome of g.keys()) if (nome !== scelto) out[nome] = scelto;
	}
	return out;
}

export function bozzaMapping(righe: RigaV1[]): Mapping {
	const familiare: Mapping['familiare'] = {};
	for (const valore of [...new Set(righe.map((r) => r.familiare))].sort()) {
		familiare[valore] = proponiFamiliare(valore);
	}
	return { familiare, esercenti: unisciEsercenti(righe.map((r) => r.merchant)) };
}

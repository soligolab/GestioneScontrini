// Possibili spese doppie: stessa data e stesso importo. Non decide: prepara le domande. Logica pura.

export interface Voce {
	/** identifica la voce tra un avvio e l'altro; "db:…" se è già nel database */
	rif: string;
	data: string;
	cent: number;
	/** letta da un documento e già importata */
	importata?: boolean;
}

const nelDb = (v: Voce) => v.rif.startsWith('db:') || !!v.importata;

export interface Coppia<T extends Voce> {
	/** contiene anche data e importo: se uno dei due viene corretto, la domanda si rifà */
	chiave: string;
	a: T;
	b: T;
}

/** Tutte le coppie da chiarire. Due spese già nel database non si toccano: le ha inserite qualcuno così. */
export function coppieDoppie<T extends Voce>(voci: T[]): Coppia<T>[] {
	const gruppi = Map.groupBy(voci, (v) => `${v.data} ${v.cent}`);
	return [...gruppi].flatMap(([uguali, gruppo]) =>
		gruppo.flatMap((a, i) =>
			gruppo
				.slice(i + 1)
				.filter((b) => !(nelDb(a) && nelDb(b)))
				.map((b) => ({ chiave: [uguali, ...[a.rif, b.rif].sort()].join(' | '), a, b }))
		)
	);
}

/**
 * Toglie le voci dichiarate la stessa spesa di un'altra. Resta quella già nel database, poi il documento
 * (ha la foto e i prodotti), poi il movimento della carta.
 */
export function senzaDoppie<T extends Voce>(
	voci: T[],
	risposte: Record<string, 'stessa' | 'diverse'>
): T[] {
	const peso = (v: Voce) => (nelDb(v) ? 0 : v.rif.startsWith('doc:') ? 1 : 2);
	const via = new Set<T>();
	for (const { chiave, a, b } of coppieDoppie(voci))
		if (risposte[chiave] === 'stessa') via.add(peso(a) <= peso(b) ? b : a);
	return voci.filter((v) => !via.has(v));
}

export interface Ripetuto {
	/** il documento che ripete l'altro: quello con meno righe, a parità quello col numero più alto */
	copia: number;
	originale: number;
	righe: number;
	/** le coppie che diventano "la stessa spesa", salvo una risposta diversa */
	chiavi: string[];
}

/**
 * Due foto dello stesso estratto della carta: ogni riga di uno ha la sua gemella nell'altro, una a una, con
 * stessa data e importo, sulla stessa carta. Ne bastano 3 per non scambiare due estratti brevi.
 */
export function estrattiRipetuti<T extends Voce & { n: number; conto: string }>(
	voci: T[],
	coppie: Coppia<T>[]
): Ripetuto[] {
	const estratto = (v: T) => v.rif.startsWith('mov:') && v.n > 0;
	const righe = Map.groupBy(voci.filter(estratto), (v) => v.n);
	const tra = Map.groupBy(
		coppie.filter(({ a, b }) => estratto(a) && estratto(b) && a.n !== b.n && a.conto === b.conto),
		({ a, b }) => (a.n < b.n ? `${a.n} ${b.n}` : `${b.n} ${a.n}`)
	);
	return [...tra].flatMap(([, suoe]) => {
		const [x, y] = [suoe[0].a.n, suoe[0].b.n].sort((p, q) => p - q);
		const [copia, originale] =
			(righe.get(x)?.length ?? 0) < (righe.get(y)?.length ?? 0) ? [x, y] : [y, x];
		const sue = righe.get(copia) ?? [];
		// ogni riga della copia ha la sua nell'originale: due righe uguali nella copia ne vogliono due
		const quante = (vs: T[]) => Map.groupBy(vs, (v) => `${v.data} ${v.cent}`);
		const dell = quante(righe.get(originale) ?? []);
		const unaAUna =
			sue.length >= 3 &&
			[...quante(sue)].every(([k, uguali]) => uguali.length <= (dell.get(k)?.length ?? 0));
		return unaAUna
			? [{ copia, originale, righe: sue.length, chiavi: suoe.map((c) => c.chiave) }]
			: [];
	});
}

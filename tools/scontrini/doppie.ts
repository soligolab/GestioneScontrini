// Possibili spese doppie: stessa data e stesso importo. Non decide: prepara le domande. Logica pura.

export interface Voce {
	/** identifica la voce tra un avvio e l'altro; "db:…" se è già nel database */
	rif: string;
	data: string;
	cent: number;
}

export interface Coppia<T extends Voce> {
	/** contiene anche data e importo: se uno dei due viene corretto, la domanda si rifà */
	chiave: string;
	a: T;
	b: T;
}

/** Tutte le coppie da chiarire. Due spese già nel database non si toccano: le ha inserite qualcuno così. */
export function coppieDoppie<T extends Voce>(voci: T[]): Coppia<T>[] {
	const gruppi = Map.groupBy(voci, (v) => `${v.data} ${v.cent}`);
	const nelDb = (v: Voce) => v.rif.startsWith('db:');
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
	const peso = (v: Voce) => ['db:', 'doc:', 'mov:'].findIndex((p) => v.rif.startsWith(p));
	const via = new Set<T>();
	for (const { chiave, a, b } of coppieDoppie(voci))
		if (risposte[chiave] === 'stessa') via.add(peso(a) <= peso(b) ? b : a);
	return voci.filter((v) => !via.has(v));
}

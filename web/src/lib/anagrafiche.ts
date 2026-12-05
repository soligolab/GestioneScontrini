import { categorie, esercenti, persone } from './data.js';

/** Persone, categorie ed esercenti, caricati insieme (servono ai moduli e ai filtri). */
export async function caricaAnagrafiche() {
	const [p, c, e] = await Promise.all([persone(), categorie(), esercenti()]);
	return { persone: p, categorie: c, esercenti: e };
}

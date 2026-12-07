import { categorie, esercenti, fondi, persone } from './data.js';

/** Persone, categorie, esercenti e fondi, caricati insieme (servono ai moduli e ai filtri). */
export async function caricaAnagrafiche() {
	const [p, c, e, f] = await Promise.all([persone(), categorie(), esercenti(), fondi()]);
	return { persone: p, categorie: c, esercenti: e, fondi: f };
}

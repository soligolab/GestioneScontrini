import { elencoSpese, persone } from '#lib/data.js';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ depends }) => {
	depends('app:spese');
	const [spese, elencoPersone] = await Promise.all([elencoSpese(), persone()]);
	return { spese, persone: elencoPersone };
};

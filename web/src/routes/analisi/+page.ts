import { caricaAnagrafiche } from '#lib/anagrafiche.js';
import { elencoSpese } from '#lib/data.js';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ depends }) => {
	depends('app:spese');
	const [spese, anagrafiche] = await Promise.all([elencoSpese(), caricaAnagrafiche()]);
	return { spese, ...anagrafiche };
};

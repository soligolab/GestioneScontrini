import { elencoSpese } from '#lib/data.js';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ depends }) => {
	depends('app:spese');
	return { spese: await elencoSpese() };
};

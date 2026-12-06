import { caricaAnagrafiche } from '#lib/anagrafiche.js';
import { riferimentiSpese } from '#lib/data.js';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ depends }) => {
	depends('app:anagrafiche');
	const [anagrafiche, spese] = await Promise.all([caricaAnagrafiche(), riferimentiSpese()]);
	return { ...anagrafiche, spese };
};

import { error } from '@sveltejs/kit';
import { ClientResponseError } from 'pocketbase';
import { caricaAnagrafiche } from '#lib/anagrafiche.js';
import { leggiSpesa } from '#lib/data.js';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ params }) => {
	try {
		const [spesa, anagrafiche] = await Promise.all([leggiSpesa(params.id), caricaAnagrafiche()]);
		return { spesa, ...anagrafiche };
	} catch (e) {
		if (e instanceof ClientResponseError && e.status === 404) error(404, 'Spesa non trovata');
		throw e;
	}
};

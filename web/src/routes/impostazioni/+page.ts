import { famiglia, persone } from '#lib/data.js';
import type { PageLoad } from './$types';

export const load: PageLoad = async () => {
	const [account, elencoPersone] = await Promise.all([famiglia(), persone()]);
	return { account, persone: elencoPersone };
};

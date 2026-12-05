import { caricaAnagrafiche } from '#lib/anagrafiche.js';
import type { PageLoad } from './$types';

export const load: PageLoad = () => caricaAnagrafiche();

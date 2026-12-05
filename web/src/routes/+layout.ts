import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { pb } from '#lib/pb.js';
import type { LayoutLoad } from './$types';

// SPA pura: niente rendering lato server né prerender (i dati arrivano da PocketBase nel browser).
export const ssr = false;
export const prerender = false;

const PAGINE_PUBBLICHE = ['/login'];

export const load: LayoutLoad = ({ url }) => {
	const pubblica = PAGINE_PUBBLICHE.includes(url.pathname);
	if (!pb.authStore.isValid && !pubblica) {
		const next = encodeURIComponent(url.pathname + url.search);
		redirect(307, `${resolve('/login')}?next=${next}`);
	}
	if (pb.authStore.isValid && pubblica) redirect(307, resolve('/'));
};

import PocketBase from 'pocketbase';
import type { Utente } from './types';

const SERVER_KEY = 'gs.serverUrl';

/**
 * Indirizzo del server. Nel browser è lo stesso sito (PocketBase serve l'interfaccia; in sviluppo Vite
 * fa da proxy verso /api). Nell'app Android viene impostato dall'utente e salvato sul dispositivo.
 */
export function getServerUrl(): string {
	return localStorage.getItem(SERVER_KEY) || window.location.origin;
}

export function setServerUrl(url: string | null) {
	if (url) localStorage.setItem(SERVER_KEY, url.replace(/\/+$/, ''));
	else localStorage.removeItem(SERVER_KEY);
	pb.baseURL = getServerUrl();
}

export const pb = new PocketBase(getServerUrl());
// Più richieste uguali in parallelo (es. componenti diversi) non devono annullarsi a vicenda
pb.autoCancellation(false);

export function currentUser(): Utente | null {
	return pb.authStore.isValid ? (pb.authStore.record as Utente) : null;
}

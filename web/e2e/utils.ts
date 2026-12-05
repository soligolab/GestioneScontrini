import { expect, type Page } from '@playwright/test';
import { PB_URL, UTENTE } from './pocketbase';

/** Accede con un utente di prova e aspetta di essere dentro l'app. */
export async function accedi(page: Page, utente: { email: string; password: string } = UTENTE) {
	await page.goto('/login');
	await page.getByLabel('Email').fill(utente.email);
	await page.getByLabel('Password').fill(utente.password);
	await page.getByRole('button', { name: 'Entra' }).click();
	await expect(page).not.toHaveURL(/\/login/);
}

/** Chiamata diretta all'API di PocketBase con un utente di prova (come farebbe un altro dispositivo). */
export async function apiComeUtente(utente: { email: string; password: string }) {
	const auth = (await fetch(`${PB_URL}/api/collections/users/auth-with-password`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ identity: utente.email, password: utente.password })
	}).then((r) => r.json())) as { token: string; record: { id: string } };
	const chiama = async <T>(metodo: string, percorso: string, corpo?: unknown): Promise<T> => {
		const res = await fetch(PB_URL + percorso, {
			method: metodo,
			headers: { 'Content-Type': 'application/json', Authorization: auth.token },
			body: corpo === undefined ? undefined : JSON.stringify(corpo)
		});
		if (!res.ok) throw new Error(`${metodo} ${percorso}: ${res.status} ${await res.text()}`);
		return (await res.json()) as T;
	};
	return { id: auth.record.id, chiama };
}

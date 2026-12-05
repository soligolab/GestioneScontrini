import { expect, type Page } from '@playwright/test';
import { UTENTE } from './pocketbase';

/** Accede con l'utente di prova e aspetta di essere dentro l'app. */
export async function accedi(page: Page) {
	await page.goto('/login');
	await page.getByLabel('Email').fill(UTENTE.email);
	await page.getByLabel('Password').fill(UTENTE.password);
	await page.getByRole('button', { name: 'Entra' }).click();
	await expect(page).not.toHaveURL(/\/login/);
}

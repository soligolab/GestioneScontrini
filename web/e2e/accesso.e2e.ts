import { expect, test } from '@playwright/test';
import { accedi } from './utils';
import { UTENTE } from './pocketbase';

test('senza accesso si finisce al login, ricordando la pagina richiesta', async ({ page }) => {
	await page.goto('/analisi');
	await expect(page).toHaveURL(/\/login\?next=%2Fanalisi$/);
	await expect(page.getByRole('heading', { name: 'Accedi' })).toBeVisible();
});

test('password sbagliata: messaggio di errore', async ({ page }) => {
	await page.goto('/login');
	await page.getByLabel('Email').fill(UTENTE.email);
	await page.getByLabel('Password').fill('sbagliata');
	await page.getByRole('button', { name: 'Entra' }).click();
	await expect(page.getByRole('alert')).toHaveText('Email o password non corretti.');
});

test('accesso, navigazione e uscita', async ({ page }, info) => {
	await page.goto('/analisi');
	await page.getByLabel('Email').fill(UTENTE.email);
	await page.getByLabel('Password').fill(UTENTE.password);
	await page.getByRole('button', { name: 'Entra' }).click();
	await expect(page).toHaveURL(/\/analisi$/);
	await expect(page.getByRole('heading', { name: 'Analisi' })).toBeVisible();

	await page.getByRole('link', { name: 'Impostazioni' }).filter({ visible: true }).click();
	await expect(page.getByText(`Accesso come ${UTENTE.email}`)).toBeVisible();
	await page.screenshot({
		path: `test-results/impostazioni-${info.project.name}.png`,
		fullPage: true
	});

	await page.getByRole('button', { name: 'Esci' }).click();
	await expect(page).toHaveURL(/\/login/);
});

test('la lingua scelta resta dopo il ricaricamento', async ({ page }) => {
	await accedi(page);
	await page.goto('/impostazioni');
	await page.getByRole('button', { name: 'English' }).click();
	await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
	// torna all'italiano per gli altri test (la preferenza è salvata anche sull'account)
	await page.getByRole('button', { name: 'Italiano' }).click();
	await expect(page.getByRole('heading', { name: 'Impostazioni' })).toBeVisible();
});

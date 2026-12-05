import { expect, test } from '@playwright/test';
import { UTENTE, UTENTE2 } from './pocketbase';
import { accedi, apiComeUtente } from './utils';

test('una spesa inserita da un familiare compare subito, con il suo nome', async ({
	page
}, info) => {
	const id = `${info.project.name}-${Date.now()}`;
	await accedi(page);
	await expect(page.getByRole('heading', { name: 'Spese', level: 1 })).toBeVisible();

	// Bruno, da un altro dispositivo, inserisce una spesa
	const bruno = await apiComeUtente(UTENTE2);
	const persona = await bruno.chiama<{ id: string }>('POST', '/api/collections/persone/records', {
		nome: `Bruno ${id}`,
		colore: '#2563eb',
		attiva: true
	});
	const esercente = await bruno.chiama<{ id: string }>(
		'POST',
		'/api/collections/esercenti/records',
		{
			nome: `Edicola ${id}`
		}
	);
	await bruno.chiama('POST', '/api/collections/spese/records', {
		data: '2026-11-20 00:00:00.000Z',
		importo_cent: 420,
		persona: persona.id,
		esercente: esercente.id,
		inserita_da: bruno.id
	});

	// senza ricaricare la pagina
	const riga = page.getByRole('link', { name: new RegExp(`Edicola ${id}`) });
	await expect(riga).toBeVisible();
	await riga.click();
	await expect(page.getByText(`Inserita da ${UTENTE2.name} il`)).toBeVisible();
});

test('ognuno sceglie chi è e il modulo propone la sua persona', async ({ page }, info) => {
	// modifica l'account condiviso tra i progetti: basta un progetto, per non pestarsi i piedi
	test.skip(info.project.name !== 'desktop', 'una volta sola');
	const id = `${info.project.name}-${Date.now()}`;
	// con Bruno: l'utente principale serve agli altri test, che si aspettano un'altra persona proposta
	const io = await apiComeUtente(UTENTE2);
	await io.chiama('POST', '/api/collections/persone/records', {
		nome: `Io ${id}`,
		colore: '#0f766e',
		attiva: true
	});
	await accedi(page, UTENTE2);
	await page.goto('/impostazioni');
	await expect(page.getByText(UTENTE.name, { exact: true })).toBeVisible(); // gli altri account
	await page.getByLabel('Chi sei tra le persone').selectOption({ label: `Io ${id}` });
	await expect(page.getByText('Salvato')).toBeVisible();

	await page.goto('/spese/nuova');
	await expect(page.getByRole('combobox', { name: 'Persona' })).toHaveValue(`Io ${id}`);
});

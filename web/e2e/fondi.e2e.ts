import { expect, test } from '@playwright/test';
import { accedi, apiComeUtente } from './utils';
import { UTENTE } from './pocketbase';

test('un fondo si crea dalla spesa, si intesta, si filtra e compare nei riepiloghi', async ({
	page
}, info) => {
	// un anno diverso per progetto: i due progetti girano insieme sullo stesso database
	const anno = info.project.name === 'desktop' ? '2011' : '2010';
	const id = `${info.project.name}-${Date.now()}`;
	const io = await apiComeUtente(UTENTE);
	const persona = `Titolare ${id}`;
	await io.chiama('POST', '/api/collections/persone/records', { nome: persona, attiva: true });
	await accedi(page);

	// --- creato al volo nel modulo della spesa ---
	await page.goto('/spese/nuova');
	await page.getByLabel('Importo').fill('20');
	await page.getByLabel('Data').fill(`${anno}-11-03`);
	await page.getByRole('combobox', { name: 'Esercente' }).fill(`Negozio ${id}`);
	await page.getByRole('combobox', { name: 'Persona' }).fill(persona);
	await page.getByRole('combobox', { name: /Fondo/ }).fill(`Buoni ${id}`);
	await page.getByRole('button', { name: 'Salva' }).click();
	await expect(page).toHaveURL(/\/$/);

	// --- riaperta, la spesa lo ricorda ---
	await page.getByRole('link', { name: new RegExp(`Negozio ${id}`) }).click();
	await expect(page.getByRole('combobox', { name: /Fondo/ })).toHaveValue(`Buoni ${id}`);

	// --- intestatario ---
	await page.goto('/impostazioni/anagrafiche');
	await page.getByRole('button', { name: /^Fondi/ }).click();
	const riga = page.getByRole('button', { name: new RegExp(`^Buoni ${id}`) });
	await riga.click();
	await expect(page.getByLabel('Intestatario')).toHaveValue(''); // tutta la famiglia
	await page.getByLabel('Intestatario').selectOption({ label: persona });
	await page.getByRole('button', { name: 'Salva' }).click();
	await expect(riga).toContainText(persona);

	// --- analisi e riepiloghi ---
	await page.goto(`/analisi?anno=${anno}`);
	if (info.project.name === 'telefono') await page.getByRole('button', { name: 'Filtri' }).click();
	const filtri = page.getByRole('region', { name: 'Filtri' });
	await filtri.getByRole('button', { name: `Buoni ${id}` }).click();
	await expect(page.getByTestId('conteggio-analisi')).toHaveText('1');
	await expect(page.getByTestId('totale-analisi')).toHaveText('20,00 €');
	await page.goto('/riepiloghi');
	await page.getByRole('button', { name: anno, exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Da dove sono usciti i soldi' })).toBeVisible();
	await expect(page.getByText(`Buoni ${id}`)).toBeVisible();
});

import { expect, test } from '@playwright/test';
import { UTENTE2 } from './pocketbase';
import { accedi, apiComeUtente } from './utils';

test('riepiloghi di un anno: totali, grafico, tabella ed esercenti', async ({ page }, info) => {
	// un anno diverso per progetto: i due progetti girano insieme sullo stesso database
	const anno = info.project.name === 'desktop' ? '2019' : '2018';
	const id = `${info.project.name}-${Date.now()}`;
	const bruno = await apiComeUtente(UTENTE2);
	const crea = <T>(c: string, corpo: object) =>
		bruno.chiama<T & { id: string }>('POST', `/api/collections/${c}/records`, corpo);
	const anna = await crea('persone', { nome: `Anna ${id}`, colore: '#257de0', attiva: true });
	const carlo = await crea('persone', { nome: `Carlo ${id}`, colore: '#f47230', attiva: true });
	const forno = await crea('esercenti', { nome: `Forno ${id}` });
	const bar = await crea('esercenti', { nome: `Bar ${id}` });
	for (const [data, cent, persona, esercente] of [
		[`${anno}-03-10`, 1250, anna.id, forno.id],
		[`${anno}-03-21`, 750, carlo.id, bar.id],
		[`${anno}-07-02`, 4000, anna.id, forno.id]
	] as const) {
		await crea('spese', {
			data: `${data} 00:00:00.000Z`,
			importo_cent: cent,
			persona,
			esercente,
			inserita_da: bruno.id
		});
	}

	await accedi(page);
	await page.goto('/riepiloghi');
	await page.getByRole('button', { name: anno, exact: true }).click();
	await expect(page.getByTestId('totale')).toHaveText('60 €');
	await expect(page.getByText('Luglio ' + anno)).toBeVisible(); // mese più caro

	// dettaglio di un mese dal grafico (con il tasto Tab, come da tastiera)
	await page.getByRole('button', { name: `marzo ${anno}: 20,00 €` }).focus();
	await expect(page.getByText(`Anna ${id}`).first()).toBeVisible();

	// stessa informazione in tabella
	await page.getByRole('button', { name: 'Tabella' }).click();
	const marzo = page.getByRole('row', { name: new RegExp(`marzo ${anno}`, 'i') });
	await expect(marzo).toContainText('12,50 €');
	await expect(marzo).toContainText('7,50 €');
	await expect(marzo).toContainText('20,00 €');

	// per persona e per esercente
	await expect(page.getByRole('listitem', { name: `Anna ${id}: 53 € (88%)` })).toBeAttached();
	await expect(page.getByText(`Forno ${id}`).first()).toBeVisible();
	await page.screenshot({
		path: `test-results/riepiloghi-${info.project.name}.png`,
		fullPage: true
	});
});

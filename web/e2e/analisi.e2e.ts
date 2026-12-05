import { expect, test } from '@playwright/test';
import { UTENTE2 } from './pocketbase';
import { accedi, apiComeUtente } from './utils';

test("analisi: filtri combinati, conservati nell'indirizzo", async ({ page }, info) => {
	// un anno diverso per progetto: i due progetti girano insieme sullo stesso database
	const anno = info.project.name === 'desktop' ? '2017' : '2016';
	const id = `${info.project.name}-${Date.now()}`;
	const bruno = await apiComeUtente(UTENTE2);
	const crea = <T>(c: string, corpo: object) =>
		bruno.chiama<T & { id: string }>('POST', `/api/collections/${c}/records`, corpo);
	const anna = await crea('persone', { nome: `Anna ${id}`, colore: '#257de0', attiva: true });
	const carlo = await crea('persone', { nome: `Carlo ${id}`, colore: '#f47230', attiva: true });
	const forno = await crea('esercenti', { nome: `Forno ${id}` });
	const bar = await crea('esercenti', { nome: `Bar ${id}` });
	for (const [data, cent, persona, esercente] of [
		[`${anno}-02-10`, 1250, anna.id, forno.id],
		[`${anno}-02-21`, 750, carlo.id, bar.id],
		[`${anno}-05-02`, 4000, anna.id, forno.id],
		[`${anno}-05-03`, 300, anna.id, bar.id]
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
	await page.goto('/analisi');
	const filtri = page.getByRole('region', { name: 'Filtri' });
	if (info.project.name === 'telefono') {
		await expect(filtri).toBeHidden(); // sul telefono si apre a richiesta
		await page.getByRole('button', { name: 'Filtri' }).click();
	}
	await filtri.getByRole('button', { name: anno, exact: true }).click();
	await expect(page.getByTestId('conteggio-analisi')).toHaveText('4');
	await expect(page.getByTestId('totale-analisi')).toHaveText('63,00 €');

	await filtri.getByRole('button', { name: `Anna ${id}` }).click();
	await expect(page.getByTestId('totale-analisi')).toHaveText('55,50 €');

	// esercente scelto cercandolo
	await filtri.getByRole('combobox', { name: 'Esercenti' }).fill(`Forno ${id}`);
	await page.getByRole('option', { name: `Forno ${id}` }).click();
	await expect(page.getByTestId('totale-analisi')).toHaveText('52,50 €');

	await filtri.getByLabel('Importo minimo').fill('20');
	await expect(page.getByTestId('conteggio-analisi')).toHaveText('1');
	await expect(page.getByRole('link', { name: new RegExp(`Forno ${id}`) })).toContainText('40,00');

	// la selezione è nell'indirizzo: ricaricando resta uguale
	await expect(page).toHaveURL(new RegExp(`anno=${anno}.*min=2000`));
	await page.reload();
	await expect(page.getByTestId('totale-analisi')).toHaveText('40,00 €');

	// azzera
	if (info.project.name === 'telefono') await page.getByRole('button', { name: 'Filtri' }).click();
	await filtri.getByRole('button', { name: 'Azzera' }).click();
	await expect(page).toHaveURL(/\/analisi$/);
});

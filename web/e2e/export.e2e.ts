import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { UTENTE2 } from './pocketbase';
import { accedi, apiComeUtente } from './utils';

test('export della selezione in CSV e PDF', async ({ page }, info) => {
	// un anno diverso per progetto: i due progetti girano insieme sullo stesso database
	const anno = info.project.name === 'desktop' ? '2015' : '2014';
	const id = `${info.project.name}-${Date.now()}`;
	const bruno = await apiComeUtente(UTENTE2);
	const crea = <T>(c: string, corpo: object) =>
		bruno.chiama<T & { id: string }>('POST', `/api/collections/${c}/records`, corpo);
	const anna = await crea('persone', { nome: `Anna ${id}`, colore: '#257de0', attiva: true });
	const forno = await crea('esercenti', { nome: `Forno; ${id}` });
	for (const [data, cent, descrizione] of [
		[`${anno}-06-01`, 123456, 'pane "buono"'],
		[`${anno}-06-02`, -250, 'reso']
	] as const) {
		await crea('spese', {
			data: `${data} 00:00:00.000Z`,
			importo_cent: cent,
			persona: anna.id,
			esercente: forno.id,
			descrizione,
			inserita_da: bruno.id
		});
	}

	await accedi(page);
	await page.goto(`/analisi?anno=${anno}`);
	await expect(page.getByTestId('conteggio-analisi')).toHaveText('2');

	const [csv] = await Promise.all([
		page.waitForEvent('download'),
		page.getByRole('button', { name: 'CSV' }).click()
	]);
	expect(csv.suggestedFilename()).toMatch(/^spese-\d{4}-\d{2}-\d{2}\.csv$/);
	const testo = (await readFile(await csv.path())).toString('utf8');
	expect(testo.startsWith('﻿')).toBe(true);
	const linee = testo.slice(1).trimEnd().split('\r\n');
	expect(linee[0]).toBe(
		'Data;Esercente;Persona;Categoria;Fondo;Descrizione;Importo;Scontrini allegati'
	);
	expect(linee[1]).toBe(`${anno}-06-02;"Forno; ${id}";Anna ${id};;;reso;-2,50;0`);
	expect(linee[2]).toBe(`${anno}-06-01;"Forno; ${id}";Anna ${id};;;"pane ""buono""";1234,56;0`);
	expect(linee.at(-1)).toBe('Totale;;;;;;1232,06;');

	const [pdf] = await Promise.all([
		page.waitForEvent('download'),
		page.getByRole('button', { name: 'PDF' }).click()
	]);
	expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
	const byte = await readFile(await pdf.path());
	expect(byte.subarray(0, 5).toString()).toBe('%PDF-');
	expect(byte.length).toBeGreaterThan(5_000);
	await expect(page.getByRole('button', { name: 'PDF' })).toBeEnabled();
});

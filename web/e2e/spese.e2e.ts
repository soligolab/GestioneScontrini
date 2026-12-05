import { expect, test } from '@playwright/test';
import { accedi } from './utils';

// PNG 1×1 valido e un PDF minimo, per gli allegati
const PNG = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
	'base64'
);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

test('inserimento, ricerca, modifica ed eliminazione di una spesa', async ({ page }, info) => {
	const id = `${info.project.name}-${Date.now()}`;
	const negozio = `Forno ${id}`;
	await accedi(page);

	// --- nuova spesa con anagrafiche create al volo e due allegati ---
	await page.goto('/spese/nuova');
	await page.getByLabel('Importo').fill('12,5');
	await expect(page.getByText('12,50 €')).toBeVisible(); // anteprima formattata
	await page.getByLabel('Data').fill('2026-11-03');
	await page.getByRole('combobox', { name: 'Esercente' }).fill(negozio);
	await expect(page.getByRole('option', { name: `Crea «${negozio}»` })).toBeVisible();
	await page.getByRole('combobox', { name: 'Persona' }).fill(`Anna ${id}`);
	// passando al campo successivo i suggerimenti dell'esercente si chiudono
	await expect(page.getByRole('option', { name: `Crea «${negozio}»` })).toBeHidden();
	await page.getByRole('combobox', { name: /Categoria/ }).fill(`Pane ${id}`);
	await page.getByLabel(/Descrizione/).fill('pane e focaccia');
	await page.getByLabel('Allega file').setInputFiles([
		{ name: 'scontrino.png', mimeType: 'image/png', buffer: PNG },
		{ name: 'fattura.pdf', mimeType: 'application/pdf', buffer: PDF }
	]);
	await expect(page.getByRole('button', { name: 'Rimuovi' })).toHaveCount(2);
	if (info.project.name === 'telefono')
		await page.screenshot({ path: 'test-results/nuova-spesa-telefono.png', fullPage: true });
	await page.getByRole('button', { name: 'Salva' }).click();

	// --- elenco: gruppo del mese, ricerca anche per descrizione ---
	await expect(page).toHaveURL(/\/$/);
	const riga = page.getByRole('link', { name: new RegExp(negozio) });
	await expect(riga).toBeVisible();
	await expect(riga).toContainText('12,50 €');
	await expect(riga).toContainText(`Anna ${id} · Pane ${id} · pane e focaccia`);
	await expect(page.getByRole('heading', { name: /novembre 2026/ })).toBeVisible();
	await page.getByRole('searchbox').fill('focaccia inesistente');
	await expect(riga).toHaveCount(0); // tutte le parole devono comparire
	await page.getByRole('searchbox').fill(`forno focaccia`);
	await expect(riga).toBeVisible();
	await page.screenshot({ path: `test-results/elenco-${info.project.name}.png`, fullPage: true });

	// --- modifica: importo nuovo, l'esercente esistente viene riconosciuto (niente doppioni) ---
	await riga.click();
	await expect(page.getByRole('heading', { name: 'Modifica spesa' })).toBeVisible();
	await expect(page.getByRole('combobox', { name: 'Esercente' })).toHaveValue(negozio);
	// la miniatura della foto arriva dal server (file protetto + token); il PDF ha un'icona
	const miniatura = page.locator('img[src*="thumb=120x120"]');
	await expect(miniatura).toHaveCount(1);
	await expect
		.poll(() => miniatura.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
		.toBeGreaterThan(0);
	await expect(page.getByText('fattura.pdf')).toBeVisible();
	await page.getByLabel('Importo').fill('13,00');
	await page.getByRole('button', { name: 'Salva' }).click();
	await expect(riga).toContainText('13,00 €');

	// --- eliminazione in due passi ---
	await riga.click();
	await page.getByRole('button', { name: 'Elimina' }).click();
	await page.getByRole('button', { name: 'Conferma eliminazione' }).click();
	await expect(page).toHaveURL(/\/$/);
	await expect(riga).toHaveCount(0);
});

test('importo non valido: errore e nessun salvataggio', async ({ page }) => {
	await accedi(page);
	await page.goto('/spese/nuova');
	await page.getByLabel('Importo').fill('12,345');
	await page.getByRole('button', { name: 'Salva' }).click();
	await expect(page.getByText('Importo non valido')).toBeVisible();
	await expect(page.getByText('Campo obbligatorio.').first()).toBeVisible();
	await expect(page).toHaveURL(/\/spese\/nuova$/);
});

test('con la persona già proposta, scriverne una nuova crea quella nuova', async ({
	page
}, info) => {
	const id = `${info.project.name}-${Date.now()}`;
	await accedi(page);
	const inserisci = async (persona: string, negozio: string) => {
		await page.goto('/spese/nuova');
		await page.getByLabel('Importo').fill('1');
		await page.getByRole('combobox', { name: 'Esercente' }).fill(negozio);
		await page.getByRole('combobox', { name: 'Persona' }).fill(persona);
		await page.getByRole('button', { name: 'Salva' }).click();
		await expect(page).toHaveURL(/\/$/);
	};
	await inserisci(`Primo ${id}`, `Edicola ${id}`);
	// la seconda volta il modulo propone "Primo" (ultima persona usata): la si sostituisce
	await page.goto('/spese/nuova');
	await expect(page.getByRole('combobox', { name: 'Persona' })).toHaveValue(`Primo ${id}`);
	await inserisci(`Secondo ${id}`, `Bar ${id}`);
	await expect(page.getByRole('link', { name: new RegExp(`Bar ${id}`) })).toContainText(
		`Secondo ${id}`
	);
});

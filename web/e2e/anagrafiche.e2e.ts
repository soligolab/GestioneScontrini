import { expect, test } from '@playwright/test';
import { UTENTE } from './pocketbase';
import { accedi, apiComeUtente } from './utils';

// Ogni test usa nomi con un suffisso unico: i progetti "telefono" e "desktop" girano insieme sullo stesso DB.
const unico = (progetto: string) => `${progetto}-${Date.now()}`;

test('un doppione proposto si unisce con un tocco e le spese passano alla voce giusta', async ({
	page
}, info) => {
	const id = unico(info.project.name);
	const io = await apiComeUtente(UTENTE);
	const crea = <T>(c: string, corpo: unknown) =>
		io.chiama<T & { id: string }>('POST', `/api/collections/${c}/records`, corpo);
	const persona = await crea('persone', { nome: `Persona ${id}`, attiva: true });
	const giusto = await crea('esercenti', { nome: `Forno Prova ${id}` });
	const doppio = await crea('esercenti', { nome: `FORNO PROVA ${id} srl`, piva: '01234567890' });
	const spesa = (esercente: string) =>
		crea('spese', {
			data: '2013-05-01 00:00:00.000Z',
			importo_cent: 300,
			persona: persona.id,
			esercente,
			inserita_da: io.id
		});
	await spesa(giusto.id);
	await spesa(giusto.id);
	const daSpostare = await spesa(doppio.id);

	await accedi(page);
	await page.goto('/impostazioni');
	await page.getByRole('link', { name: /Persone, categorie, esercenti e fondi/ }).click();
	const coppia = page
		.getByRole('listitem')
		.filter({ hasText: `FORNO PROVA ${id} srl` })
		.filter({
			has: page.getByRole('button', { name: 'Unisci' })
		});
	await expect(coppia).toContainText(`Forno Prova ${id}`);
	await coppia.getByRole('button', { name: 'Unisci' }).click();
	await expect(page.getByRole('status')).toHaveText(
		`Fatto: le spese (1) ora sono su «Forno Prova ${id}».`
	);
	await expect(coppia).toHaveCount(0);

	const ora = await io.chiama<{ esercente: string }>(
		'GET',
		`/api/collections/spese/records/${daSpostare.id}`
	);
	expect(ora.esercente).toBe(giusto.id);
	const resta = await io.chiama<{ piva: string }>(
		'GET',
		`/api/collections/esercenti/records/${giusto.id}`
	);
	expect(resta.piva).toBe('01234567890'); // presa dal doppione, che non l'aveva solo lui
});

test("una categoria si rinomina, cambia colore e un'altra le si unisce", async ({ page }, info) => {
	const id = unico(info.project.name);
	const io = await apiComeUtente(UTENTE);
	await io.chiama('POST', '/api/collections/categorie/records', {
		nome: `Svago ${id}`,
		colore: '#257de0'
	});
	await io.chiama('POST', '/api/collections/categorie/records', { nome: `Tempo libero ${id}` });

	await accedi(page);
	await page.goto('/impostazioni/anagrafiche');
	await page.getByRole('button', { name: /^Categorie/ }).click();
	await page.getByRole('searchbox', { name: 'Cerca…' }).fill(id);
	const elenco = page.getByRole('list', { name: 'Categorie' });
	await expect(elenco.getByRole('listitem')).toHaveCount(2);

	await elenco.getByRole('button', { name: new RegExp(`^Svago ${id}`) }).click();
	await page.getByLabel('Nome', { exact: true }).fill(`Svago e sport ${id}`);
	await page.getByTitle('Verde acqua').click(); // il cerchio colorato, come col dito
	await expect(page.getByRole('radio', { name: 'Verde acqua' })).toBeChecked();
	await page.getByRole('button', { name: 'Salva' }).click();
	await expect(
		elenco.getByRole('button', { name: new RegExp(`^Svago e sport ${id}`) })
	).toBeVisible();

	await elenco.getByRole('button', { name: new RegExp(`^Tempo libero ${id}`) }).click();
	await page.getByLabel('Unisci a…').selectOption({ label: `Svago e sport ${id}` });
	await expect(page.getByText(`passano a «Svago e sport ${id}»`)).toBeVisible();
	await page.getByRole('button', { name: 'Unisci', exact: true }).click();
	await expect(page.getByRole('status')).toContainText(`«Svago e sport ${id}»`);
	await expect(elenco.getByRole('listitem')).toHaveCount(1);

	const [cat] = (
		await io.chiama<{ items: { colore: string }[] }>(
			'GET',
			`/api/collections/categorie/records?filter=${encodeURIComponent(`nome="Svago e sport ${id}"`)}`
		)
	).items;
	expect(cat.colore).toBe('#00b894');
});

test('una persona nuova si aggiunge, un nome già usato viene segnalato, senza spese si elimina', async ({
	page
}, info) => {
	const id = unico(info.project.name);
	await accedi(page);
	await page.goto('/impostazioni/anagrafiche');
	await page.getByRole('button', { name: /^Persone/ }).click();
	const nuova = page.getByRole('textbox', { name: 'Nome della nuova voce' });
	await nuova.fill(`Zia ${id}`);
	await page.getByRole('button', { name: 'Aggiungi' }).click();
	const riga = page.getByRole('button', { name: new RegExp(`^Zia ${id}`) });
	await expect(riga).toBeVisible();
	await expect(nuova).toHaveValue('');

	await nuova.fill(`zia ${id}`);
	await page.getByRole('button', { name: 'Aggiungi' }).click();
	await expect(page.getByRole('alert')).toContainText('Esiste già una voce con questo nome');

	await riga.click();
	await page.getByRole('button', { name: 'Elimina' }).click();
	await page.getByRole('button', { name: 'Conferma eliminazione' }).click();
	await expect(riga).toHaveCount(0);
});

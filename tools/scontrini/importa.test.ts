// Importazione vera in un PocketBase temporaneo, con documenti inventati. Servono il binario
// (server/fetch-pocketbase.sh) e ImageMagick: senza, la prova si salta.
import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { accedi } from './pb.ts';

const SERVER = join(import.meta.dirname, '..', '..', 'server');
const BINARIO = join(SERVER, 'pocketbase');
const skip = !existsSync(BINARIO) && 'manca il binario di PocketBase';
const PORTA = 18600 + Math.floor(Math.random() * 300);
const ambiente = {
	PB_URL: `http://127.0.0.1:${PORTA}`,
	PB_ADMIN_EMAIL: 'admin@example.test',
	PB_ADMIN_PASSWORD: 'admin-password-123'
};
let cartella = '';
let archivio = '';
let server: ChildProcess | undefined;
let pb: NonNullable<Awaited<ReturnType<typeof accedi>>>;
let vecchia = '';

const scrivi = (nome: string, dati: unknown) =>
	writeFileSync(join(archivio, nome), JSON.stringify(dati));
const importa = (...opzioni: string[]) =>
	execFileSync(process.execPath, [join(import.meta.dirname, 'importa.ts'), archivio, ...opzioni], {
		encoding: 'utf8',
		env: { ...process.env, ...ambiente }
	});
interface Spesa {
	[campo: string]: unknown;
	id: string;
	importo_cent: number;
	ricevute: string[];
	testo_ocr: string;
	expand: Record<string, { nome: string; piva?: string }>;
}
const spese = async () =>
	(
		await pb.chiedi<{ items: Spesa[] }>(
			'GET',
			'collections/spese/records?sort=data&expand=persona,categoria,esercente,fondo'
		)
	).items;
const crea = async (collezione: string, dati: object) =>
	(await pb.chiedi<{ id: string }>('POST', `collections/${collezione}/records`, dati)).id;

const movimento = (data: string, importo: string, descrizione: string) => ({
	...{ data, importo, descrizione }
});
const risposta = (esercente: string, categoria: string, persona: string, spese: string[]) => ({
	...{ esercente, categoria, persona, fondo: '', spese }
});

before(async () => {
	if (skip) return;
	cartella = mkdtempSync(join(tmpdir(), 'gs-importa-test-'));
	const opzioni = [
		...['--dir', join(cartella, 'pb_data')],
		...['--migrationsDir', join(SERVER, 'pb_migrations'), '--hooksDir', join(SERVER, 'pb_hooks')]
	];
	const { PB_ADMIN_EMAIL: email, PB_ADMIN_PASSWORD: password } = ambiente;
	execFileSync(BINARIO, ['superuser', 'upsert', email, password, ...opzioni], { stdio: 'ignore' });
	server = spawn(BINARIO, ['serve', '--http', `127.0.0.1:${PORTA}`, ...opzioni], {
		stdio: 'ignore'
	});
	for (let i = 0; i < 100; i++) {
		if (await fetch(ambiente.PB_URL + '/api/health').catch(() => null)) break;
		await new Promise((r) => setTimeout(r, 100));
	}
	Object.assign(process.env, ambiente);
	pb = (await accedi())!;
	const anna = await crea('persone', { nome: 'Anna', attiva: true });
	await crea('persone', { nome: 'Bruno', attiva: true });
	await crea('fondi', { nome: 'Conto comune' });
	await crea('categorie', { nome: 'Alimentari' });
	const casa = await crea('categorie', { nome: 'Vecchia' });
	const esercente = await crea('esercenti', { nome: 'Forno Rossi' });
	vecchia = await crea('spese', {
		...{ data: '2024-01-10 00:00:00.000Z', importo_cent: 1000 },
		...{ persona: anna, categoria: casa, esercente }
	});

	archivio = join(cartella, 'archivio');
	mkdirSync(join(archivio, 'foto'), { recursive: true });
	mkdirSync(join(archivio, 'letture'));
	const foto = (file: string, scatto: number, righe: string[]) => {
		execFileSync('convert', ['-size', '60x30', 'xc:white', join(archivio, 'foto', file)]);
		scrivi(`letture/${file}.json`, { scatto, rotazione: 90, parole: 9, letture: [['x'], righe] });
	};
	foto('a.jpg', 1e12, ['FORNO ROSSI', 'PANE INTEGRALE 3,50', 'TOTALE EURO 3,50']);
	foto('b.jpg', 2e12, ['ESTRATTO CONTO CARTA DI CREDITO']);
	const base = { esito: 'giusto', piva: '', esercente: '', movimenti: [] };
	scrivi('verificati.json', {
		'a.jpg': {
			...base,
			...{ tipo: 'scontrino', data: '2026-01-05', totale: '3,50', foto: ['a.jpg'] },
			...{ esercente: 'FORNO ROSSI', piva: '12345678903' }
		},
		'b.jpg': {
			...base,
			...{ tipo: 'estratto', data: '2026-01-31', totale: '47,00', conto: 'carta 0000' },
			foto: ['b.jpg'],
			movimenti: [
				movimento('2026-01-06', '20,00', 'LIBRERIA BLU MILANO'),
				movimento('2026-01-07', '-5,00', 'LIBRERIA BLU MILANO'),
				movimento('2026-01-08', '32,00', 'MAI CONFERMATO')
			]
		}
	});
	scrivi('intestatari.json', { 'carta 0000': 'Bruno' });
	scrivi('fondi-carte.json', { 'carta 0000': 'Conto comune' });
	const [uno, due] = ['2026-01-06 2000 mov:b.jpg:1', '2026-01-07 -500 mov:b.jpg:1'];
	scrivi('negozi.json', {
		'doc forno rossi': risposta('Forno Rossi', 'Alimentari', 'Anna', ['2026-01-05 350 doc:a.jpg']),
		'mov libreria blu milano': risposta('Libreria Blu', 'Libri', '', [uno, due]),
		'vec forno rossi': risposta('', 'Alimentari', '', [`2024-01-10 1000 db:${vecchia}`])
	});
	scrivi('eccezioni.json', { [due]: { categoria: '', persona: 'Anna', fondo: '' } });
	scrivi('regole.json', { dismesse: ['Vecchia'] });
});

after(() => {
	server?.kill();
	if (cartella) rmSync(cartella, { recursive: true, force: true });
});

test('senza --scrivi non cambia nulla', { skip }, async () => {
	assert.match(importa(), /Spese nuove pronte: 3 \(18,50 €\)\n.*manca una risposta: 1\n/);
	assert.equal((await spese()).length, 1);
});

test('importa solo le spese confermate, con i valori confermati', { skip }, async () => {
	assert.match(importa('--scrivi'), /numero e somma tornano/);
	const tutte = await spese();
	const nomi = (s: Spesa) =>
		['esercente', 'categoria', 'persona', 'fondo'].map((c) => s.expand[c]?.nome ?? '');
	assert.deepEqual(
		tutte.map((s) => [String(s.data).slice(0, 10), s.importo_cent, ...nomi(s), s.descrizione]),
		[
			['2024-01-10', 1000, 'Forno Rossi', 'Alimentari', 'Anna', '', ''],
			['2026-01-05', 350, 'Forno Rossi', 'Alimentari', 'Anna', '', ''],
			['2026-01-06', 2000, 'Libreria Blu', 'Libri', 'Bruno', 'Conto comune', 'LIBRERIA BLU MILANO'],
			['2026-01-07', -500, 'Libreria Blu', 'Libri', 'Anna', 'Conto comune', 'LIBRERIA BLU MILANO']
		]
	);
	assert.deepEqual(
		tutte.map((s) => s.ricevute.length),
		[0, 1, 0, 0]
	);
	assert.match(tutte[1].testo_ocr, /PANE INTEGRALE/);
	assert.equal(tutte[1].expand.esercente.piva, '12345678903');
	const categorie = await pb.tutti<{ nome: string }>('categorie', 'nome');
	assert.deepEqual(categorie.map((c) => c.nome).sort(), ['Alimentari', 'Libri']);
	const backup = await pb.chiedi<{ key: string }[]>('GET', 'backups');
	assert.equal(backup.length, 1);
});

test('ripetuta non crea doppioni e non tocca le correzioni fatte nell’app', { skip }, async () => {
	const [, scontrino] = await spese();
	await pb.chiedi('PATCH', `collections/spese/records/${scontrino.id}`, { importo_cent: 360 });
	assert.match(
		importa('--scrivi'),
		/già importate da questi documenti: 3\n[^]*Niente da importare/
	);
	const tutte = await spese();
	assert.equal(tutte.length, 4);
	assert.equal(tutte[1].importo_cent, 360);
});

test('una possibile spesa doppia aspetta la risposta', { skip }, async () => {
	const persona = (await pb.tutti<{ id: string }>('persone', 'id'))[0].id;
	const esercente = (await pb.tutti<{ id: string }>('esercenti', 'id'))[0].id;
	await crea('spese', { data: '2026-01-08 00:00:00.000Z', importo_cent: 3200, persona, esercente });
	const negozi = {
		'mov mai confermato': risposta('Negozio', 'Libri', '', ['2026-01-08 3200 mov:b.jpg:1'])
	};
	scrivi('negozi.json', negozi);
	assert.match(importa(), /Spese nuove pronte: 0 .*\n.*manca una risposta: 1\n/);
});

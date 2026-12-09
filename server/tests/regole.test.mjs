// Test delle regole di accesso dello schema e delle route in pb_hooks: avvia un PocketBase temporaneo con
// le migrazioni e gli hook del repo.
// Uso: node --test "server/tests/*.test.mjs"   (serve il binario: server/fetch-pocketbase.sh)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const PB = join(SERVER_DIR, 'pocketbase');
const PORT = 18090 + Math.floor(Math.random() * 500);
const BASE = `http://127.0.0.1:${PORT}`;
const ADMIN = { email: 'admin@example.test', password: 'admin-password-123' };

let dataDir;
let proc;
let adminToken;
const utenti = {}; // nome -> { id, token }

async function api(method, path, { token, body, form } = {}) {
	const headers = {};
	if (token) headers.Authorization = token;
	let payload;
	if (form) payload = form;
	else if (body) {
		headers['Content-Type'] = 'application/json';
		payload = JSON.stringify(body);
	}
	const res = await fetch(BASE + path, { method, headers, body: payload });
	const text = await res.text();
	let json;
	try {
		json = JSON.parse(text);
	} catch {
		json = text;
	}
	return { status: res.status, json };
}

async function login(collection, email, password) {
	const r = await api('POST', `/api/collections/${collection}/auth-with-password`, {
		body: { identity: email, password }
	});
	assert.equal(r.status, 200, JSON.stringify(r.json));
	return r.json;
}

before(async () => {
	dataDir = mkdtempSync(join(tmpdir(), 'gs-pb-test-'));
	const common = [
		'--dir',
		join(dataDir, 'pb_data'),
		'--migrationsDir',
		join(SERVER_DIR, 'pb_migrations'),
		'--hooksDir',
		join(SERVER_DIR, 'pb_hooks')
	];
	execFileSync(PB, ['superuser', 'upsert', ADMIN.email, ADMIN.password, ...common], { stdio: 'ignore' });
	proc = spawn(PB, ['serve', '--http', `127.0.0.1:${PORT}`, ...common], { stdio: 'ignore' });
	for (let i = 0; i < 50; i++) {
		try {
			if ((await fetch(BASE + '/api/health')).ok) break;
		} catch {
			/* non ancora pronto */
		}
		await new Promise((r) => setTimeout(r, 100));
	}
	adminToken = (await login('_superusers', ADMIN.email, ADMIN.password)).token;
	for (const nome of ['anna', 'bruno']) {
		const email = `${nome}@example.test`;
		const password = `${nome}-password-123`;
		const r = await api('POST', '/api/collections/users/records', {
			token: adminToken,
			body: { email, password, passwordConfirm: password, lingua: 'it', name: nome }
		});
		assert.equal(r.status, 200, JSON.stringify(r.json));
		const auth = await login('users', email, password);
		utenti[nome] = { id: auth.record.id, token: auth.token };
	}
});

after(() => {
	proc?.kill();
	if (dataDir) rmSync(dataDir, { recursive: true, force: true });
});

async function creaAnagrafiche(token) {
	const persona = await api('POST', '/api/collections/persone/records', {
		token,
		body: { nome: `Persona ${Math.random()}`, colore: '#aabbcc', attiva: true }
	});
	assert.equal(persona.status, 200, JSON.stringify(persona.json));
	const esercente = await api('POST', '/api/collections/esercenti/records', {
		token,
		body: { nome: `Negozio ${Math.random()}`, piva: '01234567890' }
	});
	assert.equal(esercente.status, 200, JSON.stringify(esercente.json));
	return { persona: persona.json.id, esercente: esercente.json.id };
}

test('la registrazione pubblica è chiusa', async () => {
	const r = await api('POST', '/api/collections/users/records', {
		body: { email: 'x@example.test', password: 'qualcosa-123', passwordConfirm: 'qualcosa-123' }
	});
	assert.notEqual(r.status, 200);
});

test('un anonimo non vede né crea nulla', async () => {
	for (const c of [
		...['spese', 'persone', 'categorie', 'esercenti', 'fondi'],
		...['estratti', 'movimenti', 'entrate', 'trasferimenti']
	]) {
		const list = await api('GET', `/api/collections/${c}/records`);
		assert.ok(list.status !== 200 || list.json.items.length === 0, `${c}: ${JSON.stringify(list.json)}`);
	}
	const crea = await api('POST', '/api/collections/persone/records', { body: { nome: 'Intruso' } });
	assert.notEqual(crea.status, 200);
});

test('un utente crea una spesa a proprio nome e tutta la famiglia la vede', async () => {
	const { anna, bruno } = utenti;
	const { persona, esercente } = await creaAnagrafiche(anna.token);
	const spesa = await api('POST', '/api/collections/spese/records', {
		token: anna.token,
		body: { data: '2026-12-05', importo_cent: 1250, persona, esercente, inserita_da: anna.id }
	});
	assert.equal(spesa.status, 200, JSON.stringify(spesa.json));
	const vista = await api('GET', `/api/collections/spese/records/${spesa.json.id}`, { token: bruno.token });
	assert.equal(vista.status, 200);
	assert.equal(vista.json.importo_cent, 1250);
});

test('non si può inserire una spesa a nome di un altro', async () => {
	const { anna, bruno } = utenti;
	const { persona, esercente } = await creaAnagrafiche(anna.token);
	const r = await api('POST', '/api/collections/spese/records', {
		token: anna.token,
		body: { data: '2026-12-05', importo_cent: 100, persona, esercente, inserita_da: bruno.id }
	});
	assert.notEqual(r.status, 200);
});

test('inserita_da non si può cambiare, gli altri campi sì', async () => {
	const { anna, bruno } = utenti;
	const { persona, esercente } = await creaAnagrafiche(anna.token);
	const spesa = await api('POST', '/api/collections/spese/records', {
		token: anna.token,
		body: { data: '2026-12-05', importo_cent: 500, persona, esercente, inserita_da: anna.id }
	});
	const path = `/api/collections/spese/records/${spesa.json.id}`;
	const cambio = await api('PATCH', path, { token: bruno.token, body: { inserita_da: bruno.id } });
	assert.notEqual(cambio.status, 200);
	const ok = await api('PATCH', path, { token: bruno.token, body: { importo_cent: 550 } });
	assert.equal(ok.status, 200, JSON.stringify(ok.json));
	assert.equal(ok.json.inserita_da, anna.id);
});

test('le ricevute si scaricano solo con un token di file', async () => {
	const { anna } = utenti;
	const { persona, esercente } = await creaAnagrafiche(anna.token);
	const form = new FormData();
	form.set('data', '2026-12-05');
	form.set('importo_cent', '399');
	form.set('persona', persona);
	form.set('esercente', esercente);
	form.set('inserita_da', anna.id);
	form.set('ricevute', new Blob(['%PDF-1.4 finto'], { type: 'application/pdf' }), 'scontrino.pdf');
	const spesa = await api('POST', '/api/collections/spese/records', { token: anna.token, form });
	assert.equal(spesa.status, 200, JSON.stringify(spesa.json));
	const file = spesa.json.ricevute[0];
	const url = `${BASE}/api/files/spese/${spesa.json.id}/${file}`;
	assert.notEqual((await fetch(url)).status, 200);
	const { json } = await api('POST', '/api/files/token', { token: anna.token });
	assert.equal((await fetch(`${url}?token=${json.token}`)).status, 200);
});

test('importo_cent accetta solo interi', async () => {
	const { anna } = utenti;
	const { persona, esercente } = await creaAnagrafiche(anna.token);
	const r = await api('POST', '/api/collections/spese/records', {
		token: anna.token,
		body: { data: '2026-12-05', importo_cent: 12.5, persona, esercente, inserita_da: anna.id }
	});
	assert.notEqual(r.status, 200);
});

test('i familiari vedono i nomi degli altri account ma non le email', async () => {
	const { anna, bruno } = utenti;
	const r = await api('GET', '/api/collections/users/records', { token: bruno.token });
	assert.equal(r.status, 200);
	const a = r.json.items.find((u) => u.id === anna.id);
	assert.equal(a?.name, 'anna');
	assert.equal(a?.email, undefined);
	const anonimo = await api('GET', `/api/collections/users/records/${anna.id}`);
	assert.notEqual(anonimo.status, 200);
});

test('ognuno sceglie la propria persona, non quella degli altri', async () => {
	const { anna, bruno } = utenti;
	const { persona } = await creaAnagrafiche(anna.token);
	const mia = await api('PATCH', `/api/collections/users/records/${anna.id}`, {
		token: anna.token,
		body: { persona }
	});
	assert.equal(mia.status, 200, JSON.stringify(mia.json));
	assert.equal(mia.json.persona, persona);
	const altrui = await api('PATCH', `/api/collections/users/records/${anna.id}`, {
		token: bruno.token,
		body: { persona: '' }
	});
	assert.notEqual(altrui.status, 200);
});

// --- unione dei doppioni: POST /api/gs/unisci (pb_hooks/unisci.pb.js) ---

const nuovo = async (token, collezione, body) => {
	const r = await api('POST', `/api/collections/${collezione}/records`, { token, body });
	assert.equal(r.status, 200, JSON.stringify(r.json));
	return r.json;
};
const unisci = (token, body) => api('POST', '/api/gs/unisci', { token, body });

test('unire due esercenti sposta le spese, completa i dati mancanti ed elimina il doppione', async () => {
	const { anna, bruno } = utenti;
	const { persona } = await creaAnagrafiche(anna.token);
	const cat = await nuovo(anna.token, 'categorie', { nome: `Cat ${Math.random()}` });
	const giusto = await nuovo(anna.token, 'esercenti', { nome: `Forno ${Math.random()}` });
	const doppio = await nuovo(anna.token, 'esercenti', {
		nome: `FORNO ${Math.random()}`,
		piva: '09876543210',
		categoria_predefinita: cat.id
	});
	const spesa = (esercente) =>
		nuovo(anna.token, 'spese', {
			data: '2026-12-05',
			importo_cent: 100,
			persona,
			esercente,
			inserita_da: anna.id
		});
	const [s1, s2, s3] = [await spesa(doppio.id), await spesa(doppio.id), await spesa(giusto.id)];

	const r = await unisci(bruno.token, { tipo: 'esercenti', da: doppio.id, a: giusto.id });
	assert.equal(r.status, 200, JSON.stringify(r.json));
	assert.equal(r.json.spese, 2);
	for (const s of [s1, s2, s3]) {
		const v = await api('GET', `/api/collections/spese/records/${s.id}`, { token: anna.token });
		assert.equal(v.json.esercente, giusto.id);
	}
	const g = await api('GET', `/api/collections/esercenti/records/${giusto.id}`, { token: anna.token });
	assert.equal(g.json.piva, '09876543210');
	assert.equal(g.json.categoria_predefinita, cat.id);
	const d = await api('GET', `/api/collections/esercenti/records/${doppio.id}`, { token: anna.token });
	assert.equal(d.status, 404);
});

test('unire due persone aggiorna anche gli account degli altri familiari', async () => {
	const { anna, bruno } = utenti;
	const vecchia = await nuovo(anna.token, 'persone', { nome: `Vecchia ${Math.random()}`, attiva: true });
	const nuova = await nuovo(anna.token, 'persone', { nome: `Nuova ${Math.random()}`, attiva: true });
	await api('PATCH', `/api/collections/users/records/${anna.id}`, {
		token: anna.token,
		body: { persona: vecchia.id }
	});
	const r = await unisci(bruno.token, { tipo: 'persone', da: vecchia.id, a: nuova.id });
	assert.equal(r.status, 200, JSON.stringify(r.json));
	const io = await api('GET', `/api/collections/users/records/${anna.id}`, { token: anna.token });
	assert.equal(io.json.persona, nuova.id);
});

test('il fondo di una spesa è facoltativo; unire due fondi sposta le spese', async () => {
	const { anna } = utenti;
	const { persona, esercente } = await creaAnagrafiche(anna.token);
	const giusto = await nuovo(anna.token, 'fondi', { nome: `Buoni ${Math.random()}` });
	const doppio = await nuovo(anna.token, 'fondi', { nome: `Welfare ${Math.random()}`, persona });
	const base = { data: '2026-12-05', importo_cent: 100, persona, esercente, inserita_da: anna.id };
	assert.equal((await nuovo(anna.token, 'spese', base)).fondo, '');
	const s = await nuovo(anna.token, 'spese', { ...base, fondo: doppio.id });

	const r = await unisci(anna.token, { tipo: 'fondi', da: doppio.id, a: giusto.id });
	assert.equal(r.status, 200, JSON.stringify(r.json));
	assert.equal(r.json.spese, 1);
	const spesa = await api('GET', `/api/collections/spese/records/${s.id}`, { token: anna.token });
	assert.equal(spesa.json.fondo, giusto.id);
	const fondo = await api('GET', `/api/collections/fondi/records/${giusto.id}`, { token: anna.token });
	assert.equal(fondo.json.persona, persona);
});

test("l'unione rifiuta anonimi, tipi sconosciuti e voci inesistenti, senza toccare nulla", async () => {
	const { anna } = utenti;
	const a = await nuovo(anna.token, 'categorie', { nome: `A ${Math.random()}` });
	const b = await nuovo(anna.token, 'categorie', { nome: `B ${Math.random()}` });
	assert.equal((await unisci(undefined, { tipo: 'categorie', da: a.id, a: b.id })).status, 401);
	assert.equal((await unisci(anna.token, { tipo: 'spese', da: a.id, a: b.id })).status, 400);
	assert.equal((await unisci(anna.token, { tipo: 'categorie', da: a.id, a: a.id })).status, 400);
	const r = await unisci(anna.token, { tipo: 'categorie', da: a.id, a: 'inesistente1234' });
	assert.equal(r.status, 404, JSON.stringify(r.json));
	const ancora = await api('GET', `/api/collections/categorie/records/${a.id}`, { token: anna.token });
	assert.equal(ancora.status, 200);
});

async function conto(token, extra = {}) {
	return nuovo(token, 'fondi', { nome: `Conto ${Math.random()}`, tipo: 'conto', ...extra });
}

async function estratto(token, fondo) {
	return nuovo(token, 'estratti', {
		fondo,
		dal: '2026-01-01',
		al: '2026-01-31',
		chiave: `e${Math.random()}`
	});
}

test('un movimento si collega a una sola cosa; eliminata la spesa, il movimento resta', async () => {
	const { anna } = utenti;
	const { persona, esercente } = await creaAnagrafiche(anna.token);
	const c = await conto(anna.token);
	const e = await estratto(anna.token, c.id);
	const spesa = await nuovo(anna.token, 'spese', {
		...{ data: '2026-01-05', importo_cent: 1250, persona, esercente },
		...{ fondo: c.id, inserita_da: anna.id }
	});
	const entrata = await nuovo(anna.token, 'entrate', {
		...{ data: '2026-01-27', importo_cent: 150000, fondo: c.id, persona },
		...{ fonte: 'Stipendio', inserita_da: anna.id }
	});
	const base = { fondo: c.id, estratto: e.id, data: '2026-01-05', importo_cent: -1250 };
	const doppio = await api('POST', '/api/collections/movimenti/records', {
		token: anna.token,
		body: { ...base, chiave: `m${Math.random()}`, spesa: spesa.id, entrata: entrata.id }
	});
	assert.equal(doppio.status, 400);
	const m = await nuovo(anna.token, 'movimenti', {
		...{ ...base, ora: '18:42', chiave: `m${Math.random()}`, spesa: spesa.id }
	});
	const ripetuto = await api('POST', '/api/collections/movimenti/records', {
		token: anna.token,
		body: { ...base, chiave: m.chiave }
	});
	assert.equal(ripetuto.status, 400, 'la stessa chiave non entra due volte');

	const via = await api('DELETE', `/api/collections/spese/records/${spesa.id}`, { token: anna.token });
	assert.equal(via.status, 204, JSON.stringify(via.json));
	const resta = await api('GET', `/api/collections/movimenti/records/${m.id}`, { token: anna.token });
	assert.equal(resta.status, 200);
	assert.equal(resta.json.spesa, '');
});

test('entrate e passaggi: importo positivo, due fondi diversi, entrata a proprio nome', async () => {
	const { anna, bruno } = utenti;
	const a = await conto(anna.token);
	const b = await conto(anna.token);
	const crea = (collezione, body) =>
		api('POST', `/api/collections/${collezione}/records`, { token: anna.token, body });
	const passaggio = { data: '2026-01-10', importo_cent: 5000, da: a.id, a: b.id };
	assert.equal((await crea('trasferimenti', passaggio)).status, 200);
	assert.equal((await crea('trasferimenti', { ...passaggio, a: a.id })).status, 400);
	assert.equal((await crea('trasferimenti', { ...passaggio, importo_cent: -5000 })).status, 400);
	const entrata = { data: '2026-01-10', importo_cent: 100, fondo: a.id };
	assert.equal((await crea('entrate', { ...entrata, inserita_da: bruno.id })).status, 400);
	assert.equal((await crea('entrate', { ...entrata, importo_cent: 0, inserita_da: anna.id })).status, 400);
	assert.equal((await crea('entrate', { ...entrata, inserita_da: anna.id })).status, 200);
});

test('una carta si paga da un conto; unire due conti sposta tutto, i passaggi tra loro lo impediscono', async () => {
	const { anna } = utenti;
	const giusto = await conto(anna.token);
	const doppio = await conto(anna.token, { numero: '1234' });
	const carta = await conto(anna.token, { tipo: 'carta', paga_da: doppio.id });
	const se = await api('PATCH', `/api/collections/fondi/records/${carta.id}`, {
		token: anna.token,
		body: { paga_da: carta.id }
	});
	assert.equal(se.status, 400);
	const e = await estratto(anna.token, doppio.id);
	await nuovo(anna.token, 'movimenti', {
		...{ fondo: doppio.id, estratto: e.id, data: '2026-01-02', importo_cent: -900 },
		chiave: `m${Math.random()}`
	});
	const p = await nuovo(anna.token, 'trasferimenti', {
		...{ data: '2026-01-31', importo_cent: 900, da: doppio.id, a: carta.id }
	});

	const r = await unisci(anna.token, { tipo: 'fondi', da: doppio.id, a: giusto.id });
	assert.equal(r.status, 200, JSON.stringify(r.json));
	const leggi = (c, id) => api('GET', `/api/collections/${c}/records/${id}`, { token: anna.token });
	assert.equal((await leggi('fondi', carta.id)).json.paga_da, giusto.id);
	assert.equal((await leggi('trasferimenti', p.id)).json.da, giusto.id);
	assert.equal((await leggi('estratti', e.id)).json.fondo, giusto.id);
	assert.equal((await leggi('fondi', giusto.id)).json.numero, '1234');

	const no = await unisci(anna.token, { tipo: 'fondi', da: carta.id, a: giusto.id });
	assert.equal(no.status, 400, 'un passaggio dal fondo a se stesso');
	assert.equal((await leggi('fondi', carta.id)).status, 200);
});

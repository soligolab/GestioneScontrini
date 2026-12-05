// Importa le spese della v1 (Flask, SQLite `expenses`) in PocketBase.
//
//   node tools/migrate/importa-v1.ts bozza     → scrive mapping.local.json da rivedere a mano
//   node tools/migrate/importa-v1.ts importa   → crea persone, categorie, esercenti, spese e ricevute
//   node tools/migrate/importa-v1.ts verifica  → confronta numero di spese, somma e ricevute
//
// Legge sempre una COPIA del database (mai quello in produzione). Variabili d'ambiente:
//   V1_DB (default tools/migrate/data/expenses.db), V1_UPLOADS (default tools/migrate/data/uploads),
//   PB_URL (default http://127.0.0.1:8090), PB_ADMIN_EMAIL e PB_ADMIN_PASSWORD (un superuser).
// I dati di casa (copia del DB, ricevute, mapping) stanno in file ignorati da git.
import { DatabaseSync } from 'node:sqlite';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bozzaMapping, centesimi, type Mapping, type RigaV1 } from './mapping.ts';

const QUI = dirname(fileURLToPath(import.meta.url));
const DB = process.env.V1_DB ?? join(QUI, 'data', 'expenses.db');
const UPLOADS = process.env.V1_UPLOADS ?? join(QUI, 'data', 'uploads');
const MAPPING = join(QUI, 'mapping.local.json');
const PB_URL = (process.env.PB_URL ?? 'http://127.0.0.1:8090').replace(/\/$/, '');

function leggiV1(): RigaV1[] {
	const db = new DatabaseSync(DB, { readOnly: true });
	const righe = db
		.prepare(
			'SELECT id, familiare, date, amount, merchant, description, receipt, receipt_filename FROM expenses ORDER BY id'
		)
		.all() as unknown as RigaV1[];
	db.close();
	return righe;
}

// --- API PocketBase (fetch semplice: nessuna dipendenza) ---
let token = '';

async function api<T>(metodo: string, percorso: string, corpo?: unknown): Promise<T> {
	const headers: Record<string, string> = token ? { Authorization: token } : {};
	let body: BodyInit | undefined;
	if (corpo instanceof FormData) body = corpo;
	else if (corpo !== undefined) {
		headers['Content-Type'] = 'application/json';
		body = JSON.stringify(corpo);
	}
	const res = await fetch(PB_URL + percorso, { method: metodo, headers, body });
	const testo = await res.text();
	if (!res.ok) throw new Error(`${metodo} ${percorso}: ${res.status} ${testo}`);
	return (testo ? JSON.parse(testo) : undefined) as T;
}

async function accedi() {
	const email = process.env.PB_ADMIN_EMAIL;
	const password = process.env.PB_ADMIN_PASSWORD;
	if (!email || !password) throw new Error('Servono PB_ADMIN_EMAIL e PB_ADMIN_PASSWORD (un superuser).');
	const r = await api<{ token: string }>(
		'POST',
		'/api/collections/_superusers/auth-with-password',
		{ identity: email, password }
	);
	token = r.token;
}

interface Record_ {
	id: string;
	nome?: string;
	importo_cent?: number;
	ricevute?: string[];
}

async function tutti(collezione: string): Promise<Record_[]> {
	const out: Record_[] = [];
	for (let pagina = 1; ; pagina++) {
		const r = await api<{ items: Record_[]; totalPages: number }>(
			'GET',
			`/api/collections/${collezione}/records?perPage=500&page=${pagina}`
		);
		out.push(...r.items);
		if (pagina >= r.totalPages) return out;
	}
}

/** Trova per nome (senza badare alle maiuscole) o crea; restituisce l'id. */
async function trovaOCrea(
	collezione: string,
	cache: Map<string, string>,
	nome: string,
	extra: Record<string, unknown> = {}
): Promise<string> {
	const chiave = nome.toLocaleLowerCase('it');
	const id = cache.get(chiave);
	if (id) return id;
	const r = await api<Record_>('POST', `/api/collections/${collezione}/records`, { nome, ...extra });
	cache.set(chiave, r.id);
	return r.id;
}

async function cacheNomi(collezione: string) {
	return new Map((await tutti(collezione)).map((r) => [r.nome!.toLocaleLowerCase('it'), r.id]));
}

// le stesse tinte dei grafici dell'app (web/src/lib/grafici/palette.ts), nello stesso ordine
const TAVOLOZZA = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const colore = (i: number) => TAVOLOZZA[i % TAVOLOZZA.length];

async function importa() {
	if (!existsSync(MAPPING)) throw new Error(`Manca ${MAPPING}: esegui prima "bozza" e rivedilo.`);
	const mapping = JSON.parse(readFileSync(MAPPING, 'utf8')) as Mapping;
	const righe = leggiV1();
	await accedi();
	if ((await tutti('spese')).length > 0) {
		throw new Error('In PocketBase ci sono già delle spese: importa in un database vuoto.');
	}
	const persone = await cacheNomi('persone');
	const categorie = await cacheNomi('categorie');
	const esercenti = await cacheNomi('esercenti');

	let n = 0;
	for (const r of righe) {
		const voce = mapping.familiare[r.familiare];
		if (!voce) throw new Error(`Riga ${r.id}: "familiare" senza corrispondenza nel mapping.`);
		const persona = await trovaOCrea('persone', persone, voce.persona, {
			colore: colore(persone.size),
			attiva: true
		});
		const categoria = voce.categoria
			? await trovaOCrea('categorie', categorie, voce.categoria, { colore: colore(categorie.size) })
			: '';
		const nomeEsercente = mapping.esercenti[r.merchant] ?? r.merchant.trim();
		const esercente = await trovaOCrea('esercenti', esercenti, nomeEsercente);

		const form = new FormData();
		form.set('data', `${r.date} 00:00:00.000Z`);
		form.set('importo_cent', String(centesimi(r.amount)));
		form.set('persona', persona);
		form.set('categoria', categoria);
		form.set('esercente', esercente);
		form.set('descrizione', r.description ?? '');
		const ricevuta = leggiRicevuta(r);
		if (ricevuta) form.set('ricevute', ricevuta.blob, ricevuta.nome);
		await api('POST', '/api/collections/spese/records', form);
		n++;
		if (n % 50 === 0) console.log(`  ${n}/${righe.length}`);
	}
	console.log(
		`Importate ${n} spese: ${persone.size} persone, ${categorie.size} categorie, ${esercenti.size} esercenti.`
	);
	await verifica();
}

/** La ricevuta: dal file in uploads/ se c'è, altrimenti dal BLOB salvato nel database. */
function leggiRicevuta(r: RigaV1): { blob: Blob; nome: string } | null {
	const nome = r.receipt_filename ? basename(r.receipt_filename) : '';
	if (!nome && !r.receipt) return null;
	const nomeFile = nome || `ricevuta-${r.id}.pdf`;
	const tipo = nomeFile.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg';
	const percorso = join(UPLOADS, nomeFile);
	if (nome && existsSync(percorso)) return { blob: new Blob([readFileSync(percorso)], { type: tipo }), nome };
	if (r.receipt) return { blob: new Blob([r.receipt], { type: tipo }), nome: nomeFile };
	console.warn(`  riga ${r.id}: ricevuta ${nome} non trovata, importata senza`);
	return null;
}

async function verifica() {
	const righe = leggiV1();
	if (!token) await accedi();
	const spese = await tutti('spese');
	const attese = {
		spese: righe.length,
		somma_cent: righe.reduce((s, r) => s + centesimi(r.amount), 0),
		ricevute: righe.filter((r) => r.receipt_filename || r.receipt).length
	};
	const trovate = {
		spese: spese.length,
		somma_cent: spese.reduce((s, r) => s + (r.importo_cent ?? 0), 0),
		ricevute: spese.filter((r) => r.ricevute?.length).length
	};
	console.table({ v1: attese, pocketbase: trovate });
	const ok = JSON.stringify(attese) === JSON.stringify(trovate);
	console.log(ok ? 'Verifica superata.' : 'ATTENZIONE: i conteggi non coincidono.');
	if (!ok) process.exitCode = 1;
}

const comando = process.argv[2];
if (comando === 'bozza') {
	if (existsSync(MAPPING)) throw new Error(`${MAPPING} esiste già: non lo sovrascrivo.`);
	writeFileSync(MAPPING, JSON.stringify(bozzaMapping(leggiV1()), null, '\t') + '\n');
	console.log(`Scritto ${MAPPING}: controlla persone, categorie ed esercenti uniti, poi "importa".`);
} else if (comando === 'importa') {
	await importa();
} else if (comando === 'verifica') {
	await verifica();
} else {
	console.log('Uso: node tools/migrate/importa-v1.ts bozza | importa | verifica');
	process.exitCode = 2;
}

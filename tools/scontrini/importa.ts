// Porta nel database quello che è stato confermato nella pagina (verifica.ts).
//
//   node tools/scontrini/importa.ts <archivio>            dice cosa farebbe, senza scrivere nulla
//   node tools/scontrini/importa.ts <archivio> --scrivi   lo fa, dopo un backup di PocketBase
//
// Entrano solo le spese a cui non manca nessuna risposta; le altre aspettano la volta dopo. Si può ripetere:
// una spesa già importata non si crea due volte e non si tocca più (le correzioni si fanno nell'app).
// Stampa solo conteggi. Le stesse variabili d'ambiente di documenti.ts, qui obbligatorie.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { testoPerRicerca } from './app.ts';
import { datiNoti, documenti, testoFoto, type DocumentoLetto } from './documenti.ts';
import { accedi } from './pb.ts';
import { calcola, caricaRisposte, idSpesa, pronte, type Pronta } from './stato.ts';

const esegui = promisify(execFile);
// le stesse tinte dei grafici dell'app (web/src/lib/grafici/palette.ts)
const TINTE = '#257de0 #f47230 #00b894 #f2a600 #ee7fac #008a17 #6a4ce2 #ec4647'.split(' ');

const [archivio, opzione] = process.argv.slice(2);
if (!archivio || !existsSync(archivio) || (opzione && opzione !== '--scrivi')) {
	console.error('Uso: node tools/scontrini/importa.ts <archivio> [--scrivi]');
	process.exit(1);
}
const pb = await accedi();
if (!pb) {
	console.error('Servono PB_ADMIN_EMAIL e PB_ADMIN_PASSWORD (un superuser).');
	process.exit(1);
}

const risposte = caricaRisposte(archivio);
const noti = await datiNoti();
const letti = documenti(archivio, noti, Object.keys(risposte.regole.codici));
const stato = calcola(risposte, noti, letti);
const nuove = pronte(risposte, stato, stato.nuove);
const vecchie = pronte(risposte, stato, stato.vecchie);

const euro = (cent: number) => `${(cent / 100).toFixed(2).replace('.', ',')} €`;
const somma = (spese: { importo_cent: number }[]) => spese.reduce((t, s) => t + s.importo_cent, 0);
const importo = nuove.reduce((t, p) => t + p.spesa.cent, 0);
console.log(`Database: ${pb.url}, ${noti.spese.length} spese`);
console.log(`Spese nuove pronte: ${nuove.length} (${euro(importo)})`);
console.log(`Spese nuove a cui manca una risposta: ${stato.nuove.length - nuove.length}`);
console.log(`Spese già importate da questi documenti: ${stato.importate}`);
console.log(`Spese vecchie con la categoria nuova: ${vecchie.length}`);
console.log(`Spese vecchie a cui manca una risposta: ${stato.vecchie.length - vecchie.length}`);
console.log(
	`Documenti ancora da confermare: ${letti.filter((d) => !risposte.verificati[d.id]).length}`
);

if (opzione !== '--scrivi')
	console.log('Prova: non ho scritto nulla. Per importare aggiungi --scrivi.');
else if (!nuove.length && !vecchie.length) console.log('Niente da importare.');
else await scrivi(pb);

/** La foto dritta e senza posizione GPS; l'originale resta nell'archivio. */
async function ricevuta({ file, rotazione }: DocumentoLetto['foto'][number]): Promise<Blob> {
	const { stdout } = await esegui(
		'convert',
		[
			...[join(archivio, 'foto', file), '-auto-orient', '-rotate', String(rotazione)],
			...['-resize', '3000x3000>', '-strip', '-quality', '85', 'jpg:-']
		],
		{ encoding: 'buffer', maxBuffer: 1 << 26 }
	);
	return new Blob([new Uint8Array(stdout)], { type: 'image/jpeg' });
}

async function scrivi({ chiedi, tutti }: NonNullable<typeof pb>) {
	const adesso = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
	const backup = `prima_importazione_${adesso}.zip`;
	await chiedi('POST', 'backups', { name: backup });
	console.log(`Backup fatto: pb_data/backups/${backup}`);

	type Voce = { id: string; nome: string; piva?: string };
	/** L'id della voce con questo nome (maiuscole a parte); se manca la crea, solo dove è permesso. */
	async function anagrafica(collezione: string, nuova?: (quante: number) => object) {
		const voci = await tutti<Voce>(collezione, 'id,nome,piva');
		return async (nome: string): Promise<Voce> => {
			const uguale = (v: Voce) => v.nome.toLocaleLowerCase('it') === nome.toLocaleLowerCase('it');
			let voce = voci.find(uguale);
			if (!voce) {
				if (!nuova) throw new Error(`Una voce confermata non è più in "${collezione}"`);
				const dati = { nome, ...nuova(voci.length) };
				voce = await chiedi<Voce>('POST', `collections/${collezione}/records`, dati);
				voci.push(voce);
			}
			return voce;
		};
	}
	const persona = await anagrafica('persone');
	const fondo = await anagrafica('fondi');
	const categoria = await anagrafica('categorie', (n) => ({ colore: TINTE[n % TINTE.length] }));
	const esercente = await anagrafica('esercenti', () => ({}));

	async function crea({ spesa, ...p }: Pronta) {
		const negozio = await esercente(p.esercente);
		const form = new FormData();
		const campi = {
			id: idSpesa(spesa.chiave),
			data: `${spesa.data} 00:00:00.000Z`,
			importo_cent: String(spesa.cent),
			persona: (await persona(p.persona)).id,
			categoria: (await categoria(p.categoria)).id,
			esercente: negozio.id,
			fondo: p.fondo && (await fondo(p.fondo)).id,
			// com'è scritta sull'estratto conto, se dice qualcosa in più del negozio
			descrizione: spesa.tipo === 'mov' && spesa.testo !== p.esercente ? spesa.testo : ''
		};
		for (const [nome, valore] of Object.entries(campi)) form.set(nome, valore);
		if (spesa.tipo === 'doc') {
			const d = letti[spesa.n - 1];
			form.set('testo_ocr', testoPerRicerca(d.foto.map((f) => testoFoto(archivio, f.file))));
			for (const [i, f] of d.foto.entries())
				form.append('ricevute', await ricevuta(f), `documento-${spesa.data}-${i + 1}.jpg`);
		}
		await chiedi('POST', 'collections/spese/records', form);
		const piva = spesa.tipo === 'doc' ? risposte.verificati[letti[spesa.n - 1].id].piva : '';
		if (/^\d{11}$/.test(piva) && !negozio.piva) {
			await chiedi('PATCH', `collections/esercenti/records/${negozio.id}`, { piva });
			negozio.piva = piva;
		}
	}
	for (const p of nuove) await crea(p);
	for (const { spesa, categoria: nome } of vecchie)
		await chiedi('PATCH', `collections/spese/records/${spesa.rif.slice(3)}`, {
			categoria: (await categoria(nome)).id
		});

	// le categorie dismesse spariscono quando non le usa più nessuno
	const spese = await tutti<{ importo_cent: number; categoria: string }>(
		'spese',
		'importo_cent,categoria'
	);
	const negozi = await tutti<{ categoria_predefinita: string }>(
		'esercenti',
		'categoria_predefinita'
	);
	const usate = new Set([
		...spese.map((s) => s.categoria),
		...negozi.map((e) => e.categoria_predefinita)
	]);
	const vuote = (await tutti<Voce>('categorie', 'id,nome')).filter(
		(c) => risposte.regole.dismesse.includes(c.nome) && !usate.has(c.id)
	);
	for (const c of vuote) await chiedi('DELETE', `collections/categorie/records/${c.id}`);

	console.log(`Importate ${nuove.length} spese, ricatalogate ${vecchie.length}.`);
	console.log(`Categorie vecchie tolte perché vuote: ${vuote.length}`);
	const torna =
		spese.length === noti.spese.length + nuove.length &&
		somma(spese) === somma(noti.spese) + importo;
	console.log(
		`Adesso ci sono ${spese.length} spese: ${torna ? 'numero e somma tornano.' : 'ATTENZIONE, NUMERO O SOMMA NON TORNANO.'}`
	);
	if (!torna) process.exitCode = 1;
}

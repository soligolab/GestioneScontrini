// Foto di scontrini e documenti → testo, tutto sul PC (exiftool, ImageMagick, Tesseract con l'italiano).
//
//   node tools/scontrini/leggi.ts <arrivo> <archivio>
//   node tools/scontrini/leggi.ts --rileggi <archivio> [parte del nome]   rilegge le foto già in archivio
//
// Ogni foto di <arrivo> viene raddrizzata e letta in tre modi diversi (il parser li confronta). Poi:
//   <archivio>/letture/<foto>.json   le righe lette e l'orario dello scatto
//   <archivio>/foto/<foto>           l'originale, SPOSTATO qui senza modificarlo
// Così <arrivo> resta libera per altre foto. Le foto arrivate da meno di un minuto si lasciano lì: il
// trasferimento potrebbe essere in corso. A schermo escono solo conteggi, mai il contenuto.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';
import { componiRighe, type Parola } from '../../web/src/lib/ocr-righe.ts';
import { leggiListaMovimenti } from './app.ts';
import { impronta as improntaFile, testoPdf } from './conti.ts';
import { orarioScatto } from './raggruppa.ts';

const esegui = promisify(execFile);
const IMMAGINI = new Set(['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif']);
const INSIEME = 3;

export interface Lettura {
	scatto: number | null;
	/** gradi di cui è stata girata la foto per leggerla */
	rotazione: number;
	/** parole riconosciute con sicurezza: dice se la foto è leggibile */
	parole: number;
	/** le righe, una lista per ogni modo di lettura */
	letture: string[][];
}

async function tesseract(immagine: string, psm: string, soloQuesti?: string) {
	const limiti = soloQuesti ? ['-c', `tessedit_char_whitelist=${soloQuesti}`] : [];
	const argomenti = [immagine, '-', '-l', 'ita', '--psm', psm, ...limiti, 'tsv'];
	const { stdout } = await esegui('tesseract', argomenti, {
		maxBuffer: 1 << 26,
		// con più thread, su un PC già occupato Tesseract diventa decine di volte più lento
		env: { ...process.env, OMP_THREAD_LIMIT: '1' }
	});
	const parole: Parola[] = [];
	let sicure = 0;
	for (const riga of stdout.split('\n').slice(1)) {
		const c = riga.split('\t');
		if (c.length < 12 || c[0] !== '5' || !c[11].trim()) continue;
		const [x, y, w, h, fiducia] = c.slice(6, 11).map(Number);
		if (fiducia >= 70 && c[11].replace(/[^\p{L}\p{N}]/gu, '').length >= 3) sicure++;
		if (fiducia >= 10) parole.push({ testo: c[11].trim(), x, y, w, h });
	}
	return { parole, sicure };
}

async function leggi(origine: string): Promise<Omit<Lettura, 'scatto'>> {
	const tmp = mkdtempSync(join(tmpdir(), 'scontrino-'));
	try {
		// .pgm: grigio non compresso, molto più veloce da scrivere di .png
		const base = join(tmp, 'base.pgm');
		await esegui('convert', [origine, '-auto-orient', '-colorspace', 'Gray', base]);
		const prepara = async (nome: string, gradi: number, lato: number, altro: string[] = []) => {
			const uscita = join(tmp, nome + '.pgm');
			const misura = ['-resize', `${lato}x${lato}>`, '-rotate', String(gradi)];
			await esegui('convert', [base, ...misura, ...altro, uscita]);
			return uscita;
		};
		// il verso: fotografando dall'alto il telefono spesso lo sbaglia. Quello giusto ha molte più parole
		let [rotazione, parole] = [0, -1];
		for (const gradi of [0, 90, 180, 270]) {
			const { sicure } = await tesseract(await prepara('v' + gradi, gradi, 2000), '4');
			if (sicure > parole) [rotazione, parole] = [gradi, sicure];
		}
		const senzaOmbre = ['(', '+clone', '-resize', '10%', '-blur', '0x8', '-resize', '1000%', ')'];
		const modi: [string, string][] = [
			[
				await prepara('a', rotazione, 3000, [
					...senzaOmbre,
					...['+swap', '-compose', 'Divide_Src', '-composite']
				]),
				'4'
			],
			[await prepara('b', rotazione, 3000), '6'],
			[await prepara('c', rotazione, 4100), '4']
		];
		const letture: string[][] = [];
		for (const [immagine, psm] of modi) {
			const r = await tesseract(immagine, psm);
			parole = Math.max(parole, r.sicure);
			letture.push(componiRighe(r.parole).map((x) => x.testo));
			if (psm === '4') letture.push(...(await rileggiImporti(immagine, r.parole, tmp)));
		}
		return { rotazione, parole, letture };
	} finally {
		rmSync(tmp, { recursive: true });
	}
}

const DUE_DATE = /\d{2}\/\d{2}\/20\d{2}\D{0,12}\d{2}\/\d{2}\/20\d{2}/;
const PREZZO = /^-?\d{1,3}(?:\.?\d{3})*,\d{2}$/;
const mediana = (v: number[]) => v.toSorted((a, b) => a - b)[Math.floor(v.length / 2)];

/**
 * Tabelle degli estratti conto: i puntini tra descrizione e importo confondono l'OCR. Per ogni riga con due
 * date ritaglia solo la colonna degli importi e la rilegge cercando solo cifre, a due ingrandimenti.
 */
async function rileggiImporti(
	immagine: string,
	parole: Parola[],
	tmp: string
): Promise<string[][]> {
	const tutte = componiRighe(parole);
	const righe = tutte.filter((r) => DUE_DATE.test(r.testo));
	const prezzi = tutte.flatMap((r) => r.parole.slice(-1)).filter((p) => PREZZO.test(p.testo));
	if (righe.length < 2 || prezzi.length < 2) return [];
	const h = mediana(righe.flatMap((r) => r.parole.map((p) => p.h)));
	const destra = mediana(
		prezzi.map((p) => p.x + p.w).filter((x) => x > mediana(prezzi.map((p) => p.x)))
	);
	const uscite: string[][] = [[], []];
	for (const r of righe) {
		// la retta che passa per le parole sicure della riga, prolungata fino alla colonna degli importi
		const sinistra = r.parole.filter((p) => p.x + p.w < destra - 7 * h && p.h < 2 * h);
		if (sinistra.length < 3) continue;
		const xs = sinistra.map((p) => p.x + p.w / 2);
		const ys = sinistra.map((p) => p.y + p.h / 2);
		const mx = xs.reduce((a, b) => a + b) / xs.length;
		const my = ys.reduce((a, b) => a + b) / ys.length;
		const sxx = xs.reduce((t, x) => t + (x - mx) ** 2, 0);
		const pendenza = sxx ? xs.reduce((t, x, i) => t + (x - mx) * (ys[i] - my), 0) / sxx : 0;
		const largo = Math.round(6 * h);
		const x0 = Math.round(destra - largo + h * 0.7);
		const alto = Math.round(1.7 * h);
		const y0 = Math.round(my + pendenza * (x0 + largo / 2 - mx) - alto / 2);
		const testo = componiRighe(sinistra)[0].testo;
		for (const [i, scala] of [150, 250].entries()) {
			const ritaglio = join(tmp, 'r.pgm');
			await esegui('convert', [
				...[immagine, '-crop', `${largo}x${alto}+${x0}+${Math.max(0, y0)}`, '+repage'],
				...['-resize', `${scala}%`, '-bordercolor', 'white', '-border', '20', ritaglio]
			]);
			const { parole: cifre } = await tesseract(ritaglio, '7', '0123456789,.-');
			const prezzo = cifre
				.map((p) => p.testo)
				.join('')
				.match(/-?\d[\d.]*,\d{2}$/)?.[0];
			uscite[i].push(prezzo ? `${testo}   ${prezzo}` : testo);
		}
	}
	return uscite;
}

const impronta = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex');

async function leggiFoto(dir: string, f: string): Promise<Lettura> {
	const origine = join(dir, f);
	const { stdout } = await esegui('exiftool', [
		...['-q', '-json', '-DateTimeOriginal', '-SubSecTimeOriginal'],
		origine
	]);
	const e = JSON.parse(stdout)[0];
	const scatto = orarioScatto(f, e.DateTimeOriginal, e.SubSecTimeOriginal);
	return { scatto, ...(await leggi(origine)) };
}

const salva = (archivio: string, f: string, l: Lettura) =>
	writeFileSync(join(archivio, 'letture', f + '.json'), JSON.stringify(l, null, '\t'));

async function rileggi(archivio: string, filtro = '') {
	const dir = join(archivio, 'foto');
	const coda = readdirSync(dir).filter((f) => f.includes(filtro));
	const lavora = async () => {
		for (let f = coda.shift(); f; f = coda.shift()) {
			salva(archivio, f, await leggiFoto(dir, f));
			process.stdout.write('.');
		}
	};
	await Promise.all(Array.from({ length: INSIEME }, lavora));
	console.log(' rilette');
}

async function main() {
	const [arrivo, archivio] = process.argv.slice(2);
	if (arrivo === '--rileggi' && existsSync(archivio ?? ''))
		return rileggi(archivio, process.argv[4]);
	if (!arrivo || !archivio || !existsSync(arrivo)) {
		console.error('Uso: node tools/scontrini/leggi.ts <arrivo> <archivio>');
		process.exit(1);
	}
	const dirFoto = join(archivio, 'foto');
	const dirLetture = join(archivio, 'letture');
	mkdirSync(dirFoto, { recursive: true });
	mkdirSync(dirLetture, { recursive: true });

	const tutti = readdirSync(arrivo).filter((f) => statSync(join(arrivo, f)).isFile());
	const immagini = tutti.filter((f) => IMMAGINI.has(extname(f).toLowerCase())).sort();
	const pdf = spostaPdf(
		arrivo,
		archivio,
		tutti.filter((f) => extname(f).toLowerCase() === '.pdf')
	);
	const pronte = immagini.filter((f) => Date.now() - statSync(join(arrivo, f)).ctimeMs > 60_000);
	const conta = { lette: 0, scure: 0, doppie: 0, omonime: 0, errori: 0 };

	const coda = [...pronte];
	async function lavora() {
		for (let f = coda.shift(); f; f = coda.shift()) {
			const origine = join(arrivo, f);
			const destinazione = join(dirFoto, f);
			if (existsSync(destinazione)) {
				// mai sovrascrivere: resta in arrivo e lo si dice
				if (impronta(origine) === impronta(destinazione)) conta.doppie++;
				else conta.omonime++;
				continue;
			}
			try {
				const lettura = await leggiFoto(arrivo, f);
				salva(archivio, f, lettura);
				renameSync(origine, destinazione);
				conta.lette++;
				if (lettura.parole < 25) conta.scure++;
				process.stdout.write('.');
			} catch {
				conta.errori++;
			}
		}
	}
	await Promise.all(Array.from({ length: INSIEME }, lavora));

	console.log(`\n${conta.lette} foto lette e spostate in archivio`);
	const avvisi: [number, string][] = [
		[conta.scure, 'quasi illeggibili: conviene rifare la foto'],
		[conta.doppie, 'già in archivio, identiche: lasciate in arrivo'],
		[conta.omonime, 'con un nome già usato da un’altra foto: lasciate in arrivo'],
		[conta.errori, 'non lette per un errore: lasciate in arrivo'],
		[immagini.length - pronte.length + pdf.recenti, 'appena arrivati: rilancia tra un minuto'],
		[pdf.conti, 'liste movimenti di un conto spostate in archivio/conti'],
		[pdf.doppi, 'PDF già in archivio: lasciati in arrivo'],
		[
			pdf.altri,
			'PDF che non sono liste movimenti di un conto: non ancora gestiti, lasciati in arrivo'
		],
		[tutti.length - immagini.length - pdf.totale, 'file che non sono foto né PDF: ignorati']
	];
	for (const [n, testo] of avvisi) if (n) console.log(`${n} ${testo}`);
}

const listaMovimenti = (file: string) => {
	try {
		return !!leggiListaMovimenti(testoPdf(file));
	} catch {
		return false; // PDF rovinato o senza testo
	}
};

/** Le liste movimenti dei conti (PDF con il testo) vanno in <archivio>/conti; gli altri PDF restano dove sono. */
function spostaPdf(arrivo: string, archivio: string, file: string[]) {
	const dir = join(archivio, 'conti');
	mkdirSync(dir, { recursive: true });
	const conta = { conti: 0, doppi: 0, altri: 0, recenti: 0, totale: file.length };
	const giaQui = new Set(readdirSync(dir).map((f) => improntaFile(join(dir, f))));
	for (const f of file) {
		const origine = join(arrivo, f);
		if (giaQui.has(improntaFile(origine)) || existsSync(join(dir, f))) conta.doppi++;
		else if (Date.now() - statSync(origine).ctimeMs < 60_000) conta.recenti++;
		else if (listaMovimenti(origine)) {
			renameSync(origine, join(dir, f));
			conta.conti++;
		} else conta.altri++;
	}
	return conta;
}

if (import.meta.main) await main();

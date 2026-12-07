// Foto degli scontrini → testo, tutto sul PC (exiftool, ImageMagick, Tesseract con la lingua italiana).
//
//   node tools/scontrini/leggi.ts <cartella> gruppi   → mostra solo come ha diviso le foto
//   node tools/scontrini/leggi.ts <cartella>          → le legge e scrive testo/<scontrino>/1.txt, 2.txt…
//
// PAUSA=20 cambia i secondi oltre i quali comincia un altro scontrino. Le foto non vengono toccate.
// A schermo escono solo orari e conteggi, mai il contenuto degli scontrini.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { orarioScatto, PAUSA_SECONDI, raggruppa, type Foto } from './raggruppa.ts';

const TESTO = join(dirname(fileURLToPath(import.meta.url)), 'testo');
const IMMAGINI = new Set(['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif']);

const [cartella, comando = 'leggi'] = process.argv.slice(2);
const pausa = Number(process.env.PAUSA ?? PAUSA_SECONDI);
if (!cartella || !existsSync(cartella) || !['leggi', 'gruppi'].includes(comando) || !(pausa > 0)) {
	console.error('Uso: [PAUSA=secondi] node tools/scontrini/leggi.ts <cartella delle foto> [gruppi]');
	process.exit(1);
}

const file = readdirSync(cartella).filter((f) => IMMAGINI.has(extname(f).toLowerCase()));
if (!file.length) {
	console.log('Nessuna foto nella cartella.');
	process.exit(0);
}

const exif = JSON.parse(
	execFileSync(
		'exiftool',
		['-q', '-json', '-DateTimeOriginal', '-SubSecTimeOriginal', ...file.map((f) => join(cartella, f))],
		{ encoding: 'utf8', maxBuffer: 1 << 26 }
	)
) as { SourceFile: string; DateTimeOriginal?: string; SubSecTimeOriginal?: string | number }[];
const perFile = new Map(exif.map((e) => [e.SourceFile, e]));
const foto: Foto[] = file.map((f) => {
	const e = perFile.get(join(cartella, f));
	return { file: f, scatto: orarioScatto(f, e?.DateTimeOriginal, e?.SubSecTimeOriginal) };
});

/** Raddrizza secondo l'EXIF e toglie il colore, poi Tesseract. */
function ocr(origine: string): string {
	const tmp = mkdtempSync(join(tmpdir(), 'scontrino-'));
	try {
		const pulita = join(tmp, 'p.png');
		const passi = ['-auto-orient', '-colorspace', 'Gray', '-resize', '2400x4000>', '-strip'];
		execFileSync('convert', [origine, ...passi, pulita]);
		return execFileSync('tesseract', [pulita, '-', '-l', 'ita', '--psm', '4'], {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore'],
			// con più thread, su un PC già occupato Tesseract diventa decine di volte più lento
			env: { ...process.env, OMP_THREAD_LIMIT: '1' }
		});
	} finally {
		rmSync(tmp, { recursive: true });
	}
}

const gruppi = raggruppa(foto, pausa);
/** Indice dell'ultima lettura: chi usa testo/ parte da qui, così ignora i resti di divisioni precedenti. */
const indice: { nome: string; foto: string[] }[] = [];
console.log(`${foto.length} foto, ${gruppi.length} scontrini (pausa oltre ${pausa} s)`);
gruppi.forEach((g, i) => {
	const t = g[0].scatto;
	const nome =
		t === null
			? `senza-orario_${g[0].file.replace(/\W+/g, '-')}`
			: new Date(t).toISOString().slice(0, 19).replace('T', '_').replaceAll(':', '-');
	const pause = g.slice(1).map((f, j) => Math.round((f.scatto! - g[j].scatto!) / 1000) + ' s');
	const prima = gruppi[i - 1]?.at(-1)?.scatto;
	const stacco = t !== null && prima != null ? Math.round((t - prima) / 1000) : null;
	let riga = `${String(i + 1).padStart(3)}. ${nome}  foto: ${g.length}`;
	if (pause.length) riga += `  (a distanza di ${pause.join(', ')})`;
	if (stacco !== null && stacco <= pausa * 2) riga += `  ← DUBBIO: solo ${stacco} s dal precedente`;
	if (comando === 'leggi') {
		const dir = join(TESTO, nome);
		mkdirSync(dir, { recursive: true });
		const righe = g.map((f, j) => {
			const testo = ocr(join(cartella, f.file));
			writeFileSync(join(dir, `${j + 1}.txt`), testo);
			return testo.split('\n').filter((r) => r.trim()).length;
		});
		indice.push({ nome, foto: g.map((f) => f.file) });
		riga += `  righe lette: ${righe.join(' + ')}`;
	}
	console.log(riga);
});
if (comando === 'leggi')
	writeFileSync(join(TESTO, 'indice.json'), JSON.stringify(indice, null, '\t') + '\n');

// Le liste movimenti dei conti correnti (PDF con il testo dentro) che stanno in <archivio>/conti.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EstrattoConto } from '../../web/src/lib/estratto-conto.ts';
import { leggiListaMovimenti } from './app.ts';

export interface EstrattoLetto extends EstrattoConto {
	file: string;
	/** impronta del file: lo stesso estratto non si legge due volte */
	impronta: string;
}

export const testoPdf = (file: string) =>
	execFileSync('pdftotext', ['-layout', file, '-'], {
		encoding: 'utf8',
		maxBuffer: 1 << 26,
		stdio: ['ignore', 'pipe', 'ignore']
	});

export const impronta = (file: string) =>
	createHash('sha256').update(readFileSync(file)).digest('hex');

export function estrattiConto(archivio: string): EstrattoLetto[] {
	const dir = join(archivio, 'conti');
	if (!existsSync(dir)) return [];
	return readdirSync(dir)
		.filter((f) => f.toLowerCase().endsWith('.pdf'))
		.sort()
		.flatMap((file) => {
			const e = leggiListaMovimenti(testoPdf(join(dir, file)));
			return e ? [{ ...e, file, impronta: impronta(join(dir, file)) }] : [];
		});
}

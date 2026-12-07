// Dalle letture in archivio (leggi.ts) ai documenti: divide le foto e applica il parser dell'app.
//
//   node tools/scontrini/documenti.ts <archivio>
//
// Stampa solo quali campi ha trovato (✔ sicuro, ? da controllare, – non trovato), mai i valori.
// Con PB_ADMIN_EMAIL e PB_ADMIN_PASSWORD legge gli esercenti già in anagrafica (PB_URL, default locale).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import type { Documento, EsercenteNoto, Movimento } from '../../web/src/lib/receipt-parser.ts';
import type { Lettura } from './leggi.ts';
import { raggruppa, type Foto } from './raggruppa.ts';

// i moduli dell'app si importano tra loro senza estensione: Node da solo non li trova
registerHooks({
	resolve(nome, contesto, prossimo) {
		const locale = nome.startsWith('.') && !/\.[a-z]+$/.test(nome);
		return prossimo(locale ? nome + '.ts' : nome, contesto);
	}
});
const { dividiDocumenti, leggiDocumento } = await import('../../web/src/lib/receipt-parser.ts');

export interface DocumentoLetto extends Documento {
	/** la prima foto: identifica il documento */
	id: string;
	foto: { file: string; rotazione: number }[];
}
export type { Movimento };

export async function esercentiNoti(): Promise<EsercenteNoto[]> {
	const { PB_ADMIN_EMAIL: identity, PB_ADMIN_PASSWORD: password } = process.env;
	if (!identity || !password) return [];
	const url = (process.env.PB_URL ?? 'http://127.0.0.1:8090').replace(/\/$/, '');
	const chiedi = async (percorso: string, init: RequestInit) => {
		const r = await fetch(url + percorso, init);
		if (!r.ok) throw new Error(`PocketBase ha risposto ${r.status}`);
		return r.json();
	};
	const { token } = await chiedi('/api/collections/_superusers/auth-with-password', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ identity, password })
	});
	const { items } = await chiedi(
		'/api/collections/esercenti/records?perPage=1000&fields=id,nome,piva',
		{
			headers: { Authorization: token }
		}
	);
	return items;
}

export function documenti(archivio: string, esercenti: EsercenteNoto[]): DocumentoLetto[] {
	const dir = join(archivio, 'letture');
	const letture = new Map<string, Lettura>();
	if (existsSync(dir))
		for (const f of readdirSync(dir))
			if (f.endsWith('.json'))
				letture.set(f.slice(0, -5), JSON.parse(readFileSync(join(dir, f), 'utf8')));
	const foto: Foto[] = [...letture].map(([file, l]) => ({ file, scatto: l.scatto }));
	const oggi = new Date().toISOString().slice(0, 10);
	return raggruppa(foto)
		.flatMap((g) => dividiDocumenti(g, (f) => letture.get(f.file)!.letture))
		.map((g) => ({
			id: g[0].file,
			foto: g.map((f) => ({ file: f.file, rotazione: letture.get(f.file)!.rotazione })),
			...leggiDocumento(
				g.map((f) => letture.get(f.file)!.letture),
				{ oggi, esercenti }
			)
		}));
}

if (import.meta.main) {
	const archivio = process.argv[2];
	if (!archivio || !existsSync(archivio)) {
		console.error('Uso: node tools/scontrini/documenti.ts <archivio>');
		process.exit(1);
	}
	const segno = (c: { sicuro: boolean } | null) => (c ? (c.sicuro ? '✔' : '?') : '–');
	const tutti = documenti(archivio, await esercentiNoti());
	console.log('  n. tipo       foto  data  totale  P.IVA  esercente');
	tutti.forEach((d, i) => {
		let riga = `${String(i + 1).padStart(4)} ${d.tipo.padEnd(10)} ${String(d.foto.length).padStart(4)}`;
		riga += `  ${segno(d.data)}     ${segno(d.totale_cent)}       ${segno(d.piva)}      ${segno(d.esercente)}`;
		if (d.esercente?.id) riga += ' (già noto)';
		if (d.tipo === 'estratto')
			riga += `  movimenti: ${d.movimenti.length} (${d.movimenti.filter((m) => m.sicuro).length} sicuri), ${d.quadra ? 'la somma torna' : 'LA SOMMA NON TORNA'}`;
		console.log(riga);
	});
}

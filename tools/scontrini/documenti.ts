// Dalle letture in archivio (leggi.ts) ai documenti: divide le foto e applica il parser dell'app.
//
//   node tools/scontrini/documenti.ts <archivio>
//
// Stampa solo quali campi ha trovato (✔ sicuro, ? da controllare, – non trovato), mai i valori.
// Con PB_ADMIN_EMAIL e PB_ADMIN_PASSWORD legge esercenti, persone e spese già nel database (PB_URL, default locale).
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

/** Una spesa già nel database, quanto basta per riconoscere un doppione. */
export interface SpesaNota {
	id: string;
	data: string;
	importo_cent: number;
	descrizione: string;
	esercente: string;
	persona: string;
}
export interface Noti {
	esercenti: EsercenteNoto[];
	persone: string[];
	spese: SpesaNota[];
}

/** Quello che è già nel database; tutto vuoto senza le credenziali. Solo lettura. */
export async function datiNoti(): Promise<Noti> {
	const { PB_ADMIN_EMAIL: identity, PB_ADMIN_PASSWORD: password } = process.env;
	if (!identity || !password) return { esercenti: [], persone: [], spese: [] };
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
	const tutti = async <T>(collezione: string, campi: string): Promise<T[]> => {
		const out: T[] = [];
		for (let pagina = 1, pagine = 1; pagina <= pagine; pagina++) {
			const r = await chiedi(
				`/api/collections/${collezione}/records?perPage=500&page=${pagina}&sort=id&fields=${campi}`,
				{ headers: { Authorization: token } }
			);
			out.push(...r.items);
			pagine = r.totalPages;
		}
		return out;
	};
	const esercenti = await tutti<EsercenteNoto>('esercenti', 'id,nome,piva');
	const persone = await tutti<{ id: string; nome: string }>('persone', 'id,nome');
	const spese = await tutti<SpesaNota>(
		'spese',
		'id,data,importo_cent,descrizione,esercente,persona'
	);
	const nome = (voci: { id: string; nome: string }[], id: string) =>
		voci.find((v) => v.id === id)?.nome ?? '';
	return {
		esercenti,
		persone: persone.map((p) => p.nome).sort((a, b) => a.localeCompare(b)),
		spese: spese.map((s) => ({
			...s,
			data: s.data.slice(0, 10),
			esercente: nome(esercenti, s.esercente),
			persona: nome(persone, s.persona)
		}))
	};
}

export function documenti(
	archivio: string,
	{ esercenti, persone }: Pick<Noti, 'esercenti' | 'persone'>
): DocumentoLetto[] {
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
				{ oggi, esercenti, persone }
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
	const tutti = documenti(archivio, await datiNoti());
	console.log('  n. tipo       foto  data  totale  P.IVA  esercente');
	tutti.forEach((d, i) => {
		let riga = `${String(i + 1).padStart(4)} ${d.tipo.padEnd(10)} ${String(d.foto.length).padStart(4)}`;
		riga += `  ${segno(d.data)}     ${segno(d.totale_cent)}       ${segno(d.piva)}      ${segno(d.esercente)}`;
		if (d.esercente?.id) riga += ' (già noto)';
		if (d.tipo === 'estratto')
			riga += `  movimenti: ${d.movimenti.length} (${d.movimenti.filter((m) => m.sicuro).length} sicuri), ${d.quadra ? 'la somma torna' : 'LA SOMMA NON TORNA'}, carta o conto ${segno(d.conto)}, intestatario ${segno(d.intestatario)}`;
		console.log(riga);
	});
}

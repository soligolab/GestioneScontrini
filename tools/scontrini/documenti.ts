// Dalle letture in archivio (leggi.ts) ai documenti: divide le foto e applica il parser dell'app.
//
//   node tools/scontrini/documenti.ts <archivio>
//
// Stampa solo quali campi ha trovato (✔ sicuro, ? da controllare, – non trovato), mai i valori.
// Con PB_ADMIN_EMAIL e PB_ADMIN_PASSWORD legge esercenti, persone e spese già nel database (PB_URL, default locale).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Documento, EsercenteNoto, Movimento } from '../../web/src/lib/receipt-parser.ts';
import { dividiDocumenti, leggiDocumento } from './app.ts';
import { trovaCodice } from './codici.ts';
import type { Lettura } from './leggi.ts';
import { accedi } from './pb.ts';
import { raggruppa, type Foto } from './raggruppa.ts';

export interface DocumentoLetto extends Documento {
	/** la prima foto: identifica il documento */
	id: string;
	foto: { file: string; rotazione: number }[];
	/** il codice fiscale noto stampato sul documento */
	codice?: string;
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
	categoria: string;
	fondo: string;
}
export interface Noti {
	/** `categoria`: la predefinita o, se manca, l'unica usata finora per quel negozio */
	esercenti: (EsercenteNoto & { categoria?: string })[];
	persone: string[];
	categorie: string[];
	fondi: string[];
	/** i fondi con tipo, ultime cifre e intestatario */
	conti: { nome: string; tipo: string; numero: string; persona: string }[];
	spese: SpesaNota[];
	/** id dei movimenti degli estratti già nel database */
	movimenti: string[];
}

/** Quello che è già nel database; tutto vuoto senza le credenziali. Solo lettura. */
export async function datiNoti(): Promise<Noti> {
	const pb = await accedi();
	if (!pb)
		return {
			esercenti: [],
			persone: [],
			categorie: [],
			fondi: [],
			conti: [],
			spese: [],
			movimenti: []
		};
	const { tutti } = pb;
	const esercenti = await tutti<EsercenteNoto & { categoria_predefinita: string }>(
		'esercenti',
		'id,nome,piva,categoria_predefinita'
	);
	const categorie = await tutti<{ id: string; nome: string }>('categorie', 'id,nome');
	const persone = await tutti<{ id: string; nome: string }>('persone', 'id,nome');
	const fondi = await tutti<{
		id: string;
		nome: string;
		tipo: string;
		numero: string;
		persona: string;
	}>('fondi', 'id,nome,tipo,numero,persona');
	const movimenti = await tutti<{ id: string }>('movimenti', 'id');
	const spese = await tutti<SpesaNota>(
		'spese',
		'id,data,importo_cent,descrizione,esercente,persona,categoria,fondo'
	);
	const nome = (voci: { id: string; nome: string }[], id: string) =>
		voci.find((v) => v.id === id)?.nome ?? '';
	const nomi = (voci: { nome: string }[]) =>
		voci.map((v) => v.nome).sort((a, b) => a.localeCompare(b));
	const categoriaDi = (e: { id: string; categoria_predefinita: string }) => {
		const usate = new Set(spese.filter((s) => s.esercente === e.id).map((s) => s.categoria));
		return nome(categorie, e.categoria_predefinita || (usate.size === 1 ? [...usate][0] : ''));
	};
	return {
		esercenti: esercenti.map((e) => ({ ...e, categoria: categoriaDi(e) })),
		persone: nomi(persone),
		categorie: nomi(categorie),
		fondi: nomi(fondi),
		conti: fondi.map((f) => ({ ...f, persona: nome(persone, f.persona) })),
		movimenti: movimenti.map((m) => m.id),
		spese: spese.map((s) => ({
			...s,
			data: s.data.slice(0, 10),
			esercente: nome(esercenti, s.esercente),
			persona: nome(persone, s.persona),
			categoria: nome(categorie, s.categoria),
			fondo: nome(fondi, s.fondo)
		}))
	};
}

/** Il testo di una foto secondo la lettura con più parole vere. */
export function testoFoto(archivio: string, file: string): string {
	const { letture }: Lettura = JSON.parse(
		readFileSync(join(archivio, 'letture', file + '.json'), 'utf8')
	);
	const parole = (righe: string[]) => righe.join(' ').match(/\p{L}{3,}/gu)?.length ?? 0;
	return letture.reduce((a, b) => (parole(b) > parole(a) ? b : a), []).join('\n');
}

export function documenti(
	archivio: string,
	{ esercenti, persone }: Pick<Noti, 'esercenti' | 'persone'>,
	codici: string[] = []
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
			codice: trovaCodice(
				g.flatMap((f) => letture.get(f.file)!.letture.flat()),
				codici
			),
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

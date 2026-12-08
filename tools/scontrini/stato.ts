// Cosa è stato confermato nella pagina e cosa manca: lo usano la pagina (verifica.ts) e l'importazione
// (importa.ts), così decidono allo stesso modo. Legge i file dell'archivio, non scrive nulla.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chiaveNome } from './app.ts';
import { raggruppaPerNegozio, type Gruppo, type Risposta } from './dettagli.ts';
import type { DocumentoLetto, Noti, SpesaNota } from './documenti.ts';
import { coppieDoppie, senzaDoppie, type Voce } from './doppie.ts';

export interface Verificato {
	esito: 'giusto' | 'scartato';
	foto: string[];
	tipo: string;
	data: string;
	totale: string;
	piva: string;
	esercente: string;
	/** estratti conto: "carta 1234" o "conto 1234"; manca in quelli confermati prima che ci fosse */
	conto?: string;
	movimenti: { data: string; descrizione: string; importo: string }[];
}

export function caricaRisposte(archivio: string) {
	const carica = <T>(nome: string): Record<string, T> => {
		const file = join(archivio, nome);
		return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
	};
	return {
		verificati: carica<Verificato>('verificati.json'),
		/** di chi è ogni carta */
		intestatari: carica<string>('intestatari.json'),
		/** il fondo su cui è addebitata ogni carta */
		fondiCarte: carica<string>('fondi-carte.json'),
		doppioni: carica<'stessa' | 'diverse'>('doppioni.json'),
		negozi: carica<Risposta>('negozi.json'),
		/** campo vuoto: come il resto del negozio */
		eccezioni: carica<{ categoria: string; persona: string; fondo?: string }>('eccezioni.json'),
		// regole scritte a mano, fuori dal repo perché dicono in quali negozi va la famiglia
		regole: {
			/** [espressione, categoria]: vale la prima che corrisponde al nome del negozio */
			proposte: [] as [string, string][],
			/** [espressione, negozio]: riunisce i movimenti in cui il nome cambia ogni volta (codici d'ordine, OCR) */
			negozi: [] as [string, string][],
			/** categorie vecchie: non si propongono più e le loro spese si richiedono */
			dismesse: [] as string[],
			/** tra quelle dismesse, quelle di un'occasione: le loro spese restano separate dalle altre del negozio */
			occasioni: [] as string[],
			/** negozi che in realtà sono passaggi tra fondi (saldo della carta, prelievi): si vedranno con le entrate */
			passaggi: '',
			/** codice fiscale → di chi sono i documenti su cui è stampato e da quale fondo sono pagati */
			codici: {} as Record<string, { persona: string; fondo: string }>,
			...(carica('regole.json') as object)
		}
	};
}
export type Risposte = ReturnType<typeof caricaRisposte>;

/** Le spese confermate: un documento, o ogni movimento di un estratto conto. */
export interface Confermata extends Voce {
	/** cambia se si correggono data o importo */
	chiave: string;
	testo: string;
	/** numero del documento nella pagina */
	n: number;
	tipo: 'mov' | 'doc' | 'vec' | 'db';
	/** un avviso di pagamento: forse non è ancora stato pagato */
	avviso: boolean;
	/** la carta, per i movimenti */
	conto: string;
	/** per distinguere le spese vecchie dello stesso negozio */
	nota?: string;
	di?: { persona: string; fondo: string };
	negozio?: string;
}

/** L'id che la spesa avrà nel database: sempre lo stesso, così non si può importare due volte. */
export const idSpesa = (chiave: string) =>
	createHash('sha256').update(chiave).digest('hex').slice(0, 15);

const cent = (s: string) => Number(s.replace(',', ''));
export const contoDi = (d: DocumentoLetto, v?: Verificato) => v?.conto ?? d.conto?.valore ?? '';

/** Le spese di un documento, se è stato confermato. */
export function speseDi(d: DocumentoLetto, n: number, v: Verificato | undefined): Confermata[] {
	if (v?.esito !== 'giusto') return [];
	const spesa = (rif: string, data: string, importo: string, testo: string) => ({
		...{ rif, data, cent: cent(importo), testo, n },
		chiave: `${data} ${cent(importo)} ${rif}`
	});
	if (v.tipo !== 'estratto')
		return [
			{
				...spesa(`doc:${d.id}`, v.data, v.totale, v.esercente),
				...{ tipo: 'doc', avviso: v.tipo === 'avviso', conto: '' }
			}
		];
	const visti = new Map<string, number>();
	return v.movimenti.map((m) => {
		const uguale = `${m.data} ${m.importo}`;
		const volta = (visti.get(uguale) ?? 0) + 1;
		visti.set(uguale, volta);
		return {
			...spesa(`mov:${d.id}:${volta}`, m.data, m.importo, m.descrizione),
			...{ tipo: 'mov', avviso: false, conto: contoDi(d, v) }
		};
	});
}

export function calcola(risposte: Risposte, tutti: Noti, letti: DocumentoLetto[]) {
	const { verificati, doppioni, negozi, regole } = risposte;
	const dismessa = (c: string | undefined) => !!c && regole.dismesse.includes(c);
	const esercenti = tutti.esercenti.map((e) =>
		dismessa(e.categoria) ? { ...e, categoria: undefined } : e
	);

	const nelDatabase = new Set(tutti.spese.map((s) => s.id));
	const confermate = letti
		.flatMap((d, i) =>
			speseDi(d, i + 1, verificati[d.id]).map((s) => ({
				...s,
				di: s.tipo === 'doc' && d.codice ? regole.codici[d.codice] : undefined
			}))
		)
		.map((s) => ({ ...s, importata: nelDatabase.has(idSpesa(s.chiave)) }));
	const importate = new Set(confermate.map((s) => idSpesa(s.chiave)));
	const voci = [
		...confermate,
		...tutti.spese
			// quelle che vengono da qui ci sono già
			.filter((s) => !importate.has(s.id))
			.map((s): Confermata => ({
				...{ rif: `db:${s.id}`, chiave: '', data: s.data, cent: s.importo_cent },
				...{ n: 0, tipo: 'db', avviso: false, conto: '' },
				testo: [s.esercente, s.descrizione, s.persona].filter(Boolean).join(' · ')
			}))
	];

	// spese già nel database senza categoria o con una categoria dismessa
	const daRicatalogare = tutti.spese.filter((s) => !s.categoria || dismessa(s.categoria));
	const passaggi = regole.passaggi ? new RegExp(regole.passaggi) : null;
	const passaggio = (s: SpesaNota) => !!passaggi?.test(chiaveNome(s.esercente));

	const alias = regole.negozi.map(([re, nome]) => ({ re: new RegExp(re), nome }));
	const riunito = (s: Confermata) => {
		const negozio =
			s.tipo === 'mov' ? alias.find(({ re }) => re.test(chiaveNome(s.testo)))?.nome : undefined;
		return negozio ? { negozio, nota: s.testo } : {};
	};
	const proposte = regole.proposte.map(([re, categoria]) => ({ re: new RegExp(re), categoria }));
	return {
		/** senza le categorie dismesse */
		esercenti,
		coppie: coppieDoppie(voci),
		/** una volta sola, che nel database non ci sono ancora */
		nuove: senzaDoppie(voci, doppioni).filter((s) => s.tipo !== 'db' && !s.importata),
		importate: confermate.filter((s) => s.importata).length,
		vecchie: daRicatalogare
			.filter((s) => !passaggio(s))
			.map((s): Confermata => ({
				...{ rif: `db:${s.id}`, data: s.data, cent: s.importo_cent, n: 0 },
				...{
					chiave: `${s.data} ${s.importo_cent} db:${s.id}`,
					tipo: 'vec',
					avviso: false,
					conto: ''
				},
				// le spese di un'occasione restano separate dalle altre dello stesso negozio
				testo: regole.occasioni.includes(s.categoria)
					? `${s.esercente} (${s.categoria})`
					: s.esercente,
				nota: s.descrizione
			})),
		passaggi: daRicatalogare.filter(passaggio).length,
		categorie: tutti.categorie.filter((c) => !dismessa(c)),
		gruppi: (spese: Confermata[]) =>
			raggruppaPerNegozio(
				spese.map((s) => ({ ...s, ...riunito(s), tipo: s.tipo as 'mov' | 'doc' | 'vec' })),
				negozi,
				esercenti,
				(testo) => proposte.find(({ re }) => re.test(chiaveNome(testo)))?.categoria
			)
	};
}
export type Stato = ReturnType<typeof calcola>;

export interface Pronta {
	spesa: Confermata;
	/** vuoto per le spese già nel database: il negozio non cambia */
	esercente: string;
	categoria: string;
	persona: string;
	fondo: string;
}

/** Le spese a cui non manca nessuna risposta, con i valori confermati. Le altre aspettano. */
export function pronte(risposte: Risposte, stato: Stato, spese: Confermata[]): Pronta[] {
	const { negozi, eccezioni, intestatari, fondiCarte, doppioni } = risposte;
	const inDubbio = new Set(
		stato.coppie.filter((c) => !doppioni[c.chiave]).flatMap(({ a, b }) => [a.chiave, b.chiave])
	);
	return stato.gruppi(spese).flatMap((g: Gruppo<Confermata & { tipo: 'mov' | 'doc' | 'vec' }>) => {
		const r = negozi[g.chiave];
		return g.spese.flatMap((spesa) => {
			// conta solo quello che è stato confermato, mai le proposte
			if (!r?.spese.includes(spesa.chiave)) return [];
			const e = eccezioni[spesa.chiave];
			const mov = spesa.tipo === 'mov';
			const p = {
				spesa,
				esercente: r.esercente,
				categoria: e?.categoria || r.categoria,
				persona: e?.persona || r.persona || (mov && intestatari[spesa.conto]) || '',
				fondo: e?.fondo || r.fondo || (mov && fondiCarte[spesa.conto]) || ''
			};
			if (spesa.tipo === 'vec') return p.categoria ? [p] : [];
			const completa = p.esercente && p.categoria && p.persona && (p.fondo || !mov);
			return completa && !inDubbio.has(spesa.chiave) ? [p] : [];
		});
	});
}

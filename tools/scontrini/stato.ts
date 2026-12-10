// Cosa è stato confermato nella pagina e cosa manca: lo usano la pagina (verifica.ts) e l'importazione
// (importa.ts), così decidono allo stesso modo. Legge i file dell'archivio, non scrive nulla.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chiaveNome, proponi } from './app.ts';
import type { Proposta as PropostaConto } from '../../web/src/lib/estratto-conto.ts';
import { coperto, giroconti, riscontri, type Periodi } from './abbina.ts';
import type { EstrattoLetto } from './conti.ts';
import { raggruppaPerNegozio, type Cosa, type Gruppo, type Risposta } from './dettagli.ts';
import type { DocumentoLetto, Noti, SpesaNota } from './documenti.ts';
import { coppieDoppie, estrattiRipetuti, senzaDoppie, type Voce } from './doppie.ts';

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
		/** scontrino ↔ movimento del conto: "si" o "no" */
		riscontri: carica<'si' | 'no'>('riscontri.json'),
		/** scontrini senza riscontro pagati in contanti */
		contanti: carica<boolean>('contanti.json'),
		/** le spese vecchie che sembrano passaggi, decise una per una */
		valutate: carica<Valutata>('valutate.json'),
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

/** Una spesa vecchia che sembra un passaggio: resta spesa (con la categoria), diventa passaggio o si elimina. */
export interface Valutata {
	cosa: 'spesa' | 'passaggio' | 'elimina';
	categoria?: string;
	da?: string;
	a?: string;
}

/** Le spese confermate: un documento, o ogni movimento di un estratto conto. */
export interface Confermata extends Voce {
	/** cambia se si correggono data o importo */
	chiave: string;
	testo: string;
	/** numero del documento nella pagina */
	n: number;
	/** cc/ce: movimento di un conto corrente in uscita o in entrata */
	tipo: 'mov' | 'doc' | 'vec' | 'db' | 'cc' | 'ce';
	/** un avviso di pagamento: forse non è ancora stato pagato */
	avviso: boolean;
	/** la carta, per i movimenti */
	conto: string;
	/** per distinguere le spese vecchie dello stesso negozio */
	nota?: string;
	di?: { persona: string; fondo: string };
	negozio?: string;
	/** solo i documenti e i movimenti dei conti */
	ora?: string | null;
	/** solo i movimenti dei conti */
	proposta?: PropostaConto;
	descrizione?: string;
	/** impronta dell'estratto del conto */
	estratto?: string;
	importata?: boolean;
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

/** I movimenti delle liste dei conti, con la proposta di che cosa sono. */
export function movimentiConti(estratti: EstrattoLetto[], nelDb: Set<string>): Confermata[] {
	return estratti.flatMap((e) =>
		e.movimenti.map((m, i) => {
			const rif = `cc:${e.impronta.slice(0, 12)}:${i}`;
			const chiave = `${m.data} ${m.importo_cent} ${rif}`;
			const proposta = proponi(m);
			return {
				...{ rif, chiave, data: m.data, ora: m.ora, cent: m.importo_cent, n: 0 },
				tipo: m.importo_cent < 0 ? 'cc' : 'ce',
				...{ testo: proposta.controparte, avviso: false, conto: `conto ${e.numero}` },
				...{ proposta, descrizione: m.descrizione, estratto: e.impronta },
				importata: nelDb.has(idSpesa(chiave))
			};
		})
	);
}

const GIORNO = 86_400_000;
const giorniPrima = (data: string, n: number) =>
	new Date(Date.parse(data) - n * GIORNO).toISOString().slice(0, 10);

export function calcola(
	risposte: Risposte,
	tutti: Noti,
	letti: DocumentoLetto[],
	estratti: EstrattoLetto[] = []
) {
	const { verificati, negozi, regole } = risposte;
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

	const coppie = coppieDoppie(voci);
	// due foto dello stesso estratto della carta: le righe ripetute sono la stessa spesa, salvo risposta diversa
	const ripetuti = estrattiRipetuti(voci, coppie);
	const doppioni: Record<string, 'stessa' | 'diverse'> = {
		...Object.fromEntries(ripetuti.flatMap((r) => r.chiavi).map((k) => [k, 'stessa'])),
		...risposte.doppioni
	};

	// spese già nel database senza categoria o con una categoria dismessa
	const daRicatalogare = tutti.spese.filter((s) => !s.categoria || dismessa(s.categoria));
	const passaggi = regole.passaggi ? new RegExp(regole.passaggi) : null;
	const passaggio = (s: SpesaNota) => !!passaggi?.test(chiaveNome(s.esercente));

	const alias = regole.negozi.map(([re, nome]) => ({ re: new RegExp(re), nome }));
	const riunito = (s: Confermata) => {
		const negozio =
			// estratti della carta e movimenti dei conti; gli scontrini hanno già il loro negozio
			['mov', 'cc', 'ce'].includes(s.tipo)
				? alias.find(({ re }) => re.test(chiaveNome(s.testo)))?.nome
				: undefined;
		return negozio ? { negozio, nota: s.testo } : {};
	};
	const proposte = regole.proposte.map(([re, categoria]) => ({ re: new RegExp(re), categoria }));
	const gruppi = (spese: Confermata[]) =>
		raggruppaPerNegozio(
			spese.map((s) => ({
				...s,
				...riunito(s),
				tipo: s.tipo as 'mov' | 'doc' | 'vec' | 'cc' | 'ce'
			})),
			negozi,
			esercenti,
			(testo) => proposte.find(({ re }) => re.test(chiaveNome(testo)))?.categoria
		);

	// --- conti correnti ---
	const movimenti = movimentiConti(estratti, new Set(tutti.movimenti));
	const documentiConfermati = confermate
		.filter((s) => s.tipo === 'doc')
		.map((s) => ({ ...s, ora: letti[s.n - 1]?.ora?.valore ?? null }));
	const no = new Set(Object.keys(risposte.riscontri).filter((k) => risposte.riscontri[k] === 'no'));
	const proposteRiscontro = riscontri(
		documentiConfermati,
		movimenti.filter((m) => m.cent < 0).map((m) => ({ ...m, cent: -m.cent })),
		() => 1,
		no
	);
	const riscontrati = proposteRiscontro.filter((p) => risposte.riscontri[p.chiave] === 'si');
	const spiegati = new Set(riscontrati.map((p) => p.mov.rif));
	// il conto di ogni movimento è ancora da confermare: per i giroconti basta che i conti siano diversi
	const coppieGiro = giroconti(movimenti.map((m) => ({ ...m, fondo: m.conto })));
	const altroConto = new Map(
		coppieGiro.flatMap(({ esce, entra }) => [
			[esce.rif, entra.conto],
			[entra.rif, esce.conto]
		])
	);

	// i giorni coperti dagli estratti di ogni conto e di ogni carta
	const periodi = new Map<string, Periodi>();
	const periodo = (conto: string, dal: string, al: string) =>
		periodi.set(conto, [...(periodi.get(conto) ?? []), [dal, al]]);
	for (const e of estratti)
		if (e.saldo_iniziale && e.saldo_finale)
			periodo(`conto ${e.numero}`, e.saldo_iniziale.data, e.saldo_finale.data);
	for (const v of Object.values(verificati))
		if (v.esito === 'giusto' && v.tipo === 'estratto' && v.conto)
			periodo(v.conto, giorniPrima(v.data, 31), v.data);
	// uno scontrino che è la stessa spesa di un movimento della carta ha già il suo riscontro
	const conCarta = new Set(
		coppieDoppie(confermate)
			.filter((c) => doppioni[c.chiave] === 'stessa')
			.flatMap(({ a, b }) => [a.chiave, b.chiave])
	);
	const conRiscontro = new Set([...riscontrati.map((p) => p.doc.chiave), ...conCarta]);
	const senzaRiscontro = documentiConfermati.filter(
		(d) => !d.avviso && !conRiscontro.has(d.chiave) && coperto(d.data, [...periodi.values()])
	);

	return {
		/** senza le categorie dismesse */
		esercenti,
		coppie,
		/** le risposte sui doppioni, con quelle che vengono da un estratto fotografato due volte */
		doppioni,
		ripetuti,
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
		gruppi,
		/** le spese vecchie che sembrano passaggi tra fondi, da decidere una per una */
		daValutare: daRicatalogare.filter(passaggio),
		/** movimenti dei conti ancora da sistemare: non spiegati da uno scontrino e non ancora importati */
		conti: movimenti.filter((m) => !spiegati.has(m.rif) && !m.importata),
		movimenti,
		/** scontrino ↔ movimento del conto, da confermare */
		riscontri: proposteRiscontro,
		riscontrati,
		/** il conto dall'altra parte di un probabile giroconto */
		altroConto,
		senzaRiscontro
	};
}
export type Stato = ReturnType<typeof calcola>;

/** Il fondo proposto per un passaggio: la carta con quelle cifre, i contanti, l'altro conto di un giroconto. */
export function fondoProposto(
	m: Confermata,
	stato: Stato,
	noti: Noti,
	fondoDi: Record<string, string>
) {
	const p = m.proposta;
	if (p?.genere === 'carta')
		return noti.conti.find((f) => f.tipo === 'carta' && p.carta && f.numero.endsWith(p.carta))
			?.nome;
	if (p?.genere === 'prelievo') return noti.conti.find((f) => f.tipo === 'contanti')?.nome;
	const altro = stato.altroConto.get(m.rif);
	return altro ? fondoDi[altro] : undefined;
}

/** Un movimento di un conto con tutte le risposte. */
export interface MovimentoPronto {
	movimento: Confermata;
	cosa: Cosa;
	/** il conto del movimento */
	fondo: string;
	/** passaggi: il fondo dall'altra parte */
	altro: string;
	esercente: string;
	categoria: string;
	persona: string;
	fonte: string;
}

/** I movimenti dei conti a cui non manca nessuna risposta. */
export function movimentiPronti(risposte: Risposte, stato: Stato): MovimentoPronto[] {
	const { negozi, eccezioni, intestatari, fondiCarte } = risposte;
	return stato.gruppi(stato.conti).flatMap((g) => {
		const r = negozi[g.chiave];
		return g.spese.flatMap((movimento) => {
			if (!r?.cosa || !r.spese.includes(movimento.chiave)) return [];
			const e = eccezioni[movimento.chiave];
			const p: MovimentoPronto = {
				movimento,
				cosa: r.cosa,
				fondo: fondiCarte[movimento.conto] ?? '',
				altro: (r.cosa === 'passaggio' && (e?.fondo || r.fondo)) || '',
				esercente: r.esercente,
				categoria: e?.categoria || r.categoria,
				persona: e?.persona || r.persona || intestatari[movimento.conto] || '',
				fonte: r.fonte ?? ''
			};
			const completo =
				p.fondo &&
				(p.cosa === 'spesa'
					? p.esercente && p.categoria && p.persona
					: p.cosa === 'entrata'
						? p.persona
						: p.altro && p.altro !== p.fondo);
			return completo ? [p] : [];
		});
	});
}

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
	const { negozi, eccezioni, intestatari, fondiCarte } = risposte;
	const { doppioni } = stato;
	const inDubbio = new Set(
		stato.coppie.filter((c) => !doppioni[c.chiave]).flatMap(({ a, b }) => [a.chiave, b.chiave])
	);
	return stato
		.gruppi(spese)
		.flatMap((g: Gruppo<Confermata & { tipo: 'mov' | 'doc' | 'vec' | 'cc' | 'ce' }>) => {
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

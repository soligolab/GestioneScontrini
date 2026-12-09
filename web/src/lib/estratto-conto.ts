// Dalla "lista movimenti" di un conto corrente (PDF della banca con il testo dentro, letto con l'impaginazione:
// `pdftotext -layout` sul PC) ai movimenti. Logica pura, provata in estratto-conto.spec.ts con liste inventate.
//
// Ogni riga ha data contabile, data valuta, importo con il segno e una descrizione che può continuare sotto.
// In cima c'è il saldo finale e in fondo quello iniziale: la somma dei movimenti deve portare dall'uno all'altro.
// Qui si propone soltanto che cosa sia ogni movimento: lo conferma chi lo conosce.

export interface MovimentoConto {
	/** data contabile, AAAA-MM-GG */
	contabile: string;
	/** il giorno dell'operazione: scritto nella descrizione (pagamenti col bancomat), altrimenti la contabile */
	data: string;
	/** "HH:MM" dell'operazione, quando la banca la scrive */
	ora: string | null;
	/** negativo = soldi usciti */
	importo_cent: number;
	descrizione: string;
}

export interface Saldo {
	data: string;
	cent: number;
}

export interface EstrattoConto {
	/** ultime 4 cifre del numero di conto */
	numero: string | null;
	saldo_iniziale: Saldo | null;
	saldo_finale: Saldo | null;
	/** in ordine di data contabile */
	movimenti: MovimentoConto[];
	/** saldo iniziale + movimenti = saldo finale */
	torna: boolean;
}

const DATA = String.raw`(\d{2})/(\d{2})/(\d{4})`;
const IMPORTO = String.raw`(-?\d{1,3}(?:\.\d{3})*,\d{2})`;
const RIGA = new RegExp(String.raw`^(\s*)${DATA}\s+${DATA}\s+${IMPORTO}\s*(.*)$`);
const SALDO = new RegExp(String.raw`^\s*${DATA}\s+${IMPORTO}\s+Saldo (finale|iniziale)\b`, 'i');
const PIEDE = /\bPagina \d+ di \d+\s*$/i;

const giorno = (g: string, m: string, a: string) => `${a}-${m}-${g}`;
const cent = (s: string) => Number(s.replace(/\./g, '').replace(',', ''));

/** Giorno e ora dell'operazione scritti nella descrizione: "DEL 05.03.26 18:42" o "DEL 05/03/2026 ORE 18:42". */
function operazione(descrizione: string): { data: string; ora: string } | null {
	const breve = /\bDEL (\d{2})\.(\d{2})\.(\d{2}) ([01]\d|2[0-3]):([0-5]\d)\b/i.exec(descrizione);
	if (breve) {
		const [, g, m, a, h, min] = breve;
		return { data: giorno(g, m, `20${a}`), ora: `${h}:${min}` };
	}
	const lunga = /\bDEL (\d{2})\/(\d{2})\/(\d{4}) ORE ([01]\d|2[0-3]):([0-5]\d)\b/i.exec(
		descrizione
	);
	if (lunga) {
		const [, g, m, a, h, min] = lunga;
		return { data: giorno(g, m, a), ora: `${h}:${min}` };
	}
	return null;
}

/** null se il testo non è una lista movimenti di un conto. */
export function leggiListaMovimenti(testo: string): EstrattoConto | null {
	const righe = testo.split('\n');
	const movimenti: (MovimentoConto & { colonna: number })[] = [];
	const saldi: Record<string, Saldo> = {};
	let aperto: (MovimentoConto & { colonna: number }) | null = null;
	for (const riga of righe) {
		const s = SALDO.exec(riga);
		if (s) {
			const [, g, m, a, importo, quale] = s;
			saldi[quale.toLowerCase()] = { data: giorno(g, m, a), cent: cent(importo) };
			aperto = null;
			continue;
		}
		const r = RIGA.exec(riga);
		if (r) {
			const [, , g, m, a, , , , importo, descrizione] = r;
			aperto = {
				contabile: giorno(g, m, a),
				data: giorno(g, m, a),
				ora: null,
				importo_cent: cent(importo),
				descrizione: descrizione.trim(),
				colonna: riga.length - descrizione.length
			};
			movimenti.push(aperto);
			continue;
		}
		// la descrizione continua sotto, nella sua colonna; un'intestazione o il piè di pagina la chiudono
		const rientro = riga.length - riga.trimStart().length;
		if (aperto && riga.trim() && rientro >= aperto.colonna - 2 && !PIEDE.test(riga))
			aperto.descrizione += ' ' + riga.trim();
		else if (riga.trim()) aperto = null;
	}
	if (!movimenti.length && !saldi.finale) return null;

	const pulite = movimenti
		.map((m): MovimentoConto => ({
			contabile: m.contabile,
			data: m.data,
			ora: m.ora,
			importo_cent: m.importo_cent,
			descrizione: m.descrizione,
			...operazione(m.descrizione)
		}))
		.sort((a, b) => a.contabile.localeCompare(b.contabile));
	const numero = /^\s*Conto\s+(?:\d+\s+)*(\d{4,})\b/m.exec(testo)?.[1].slice(-4) ?? null;
	const iniziale = saldi.iniziale ?? null;
	const finale = saldi.finale ?? null;
	const somma = pulite.reduce((t, m) => t + m.importo_cent, 0);
	return {
		numero,
		saldo_iniziale: iniziale,
		saldo_finale: finale,
		movimenti: pulite,
		torna: !!iniziale && !!finale && iniziale.cent + somma === finale.cent
	};
}

// --- che cosa è ---

export type Genere =
	| 'pagamento'
	| 'addebito'
	| 'bonifico'
	| 'commissioni'
	| 'mutuo'
	| 'stipendio'
	| 'carta'
	| 'prelievo';

export interface Proposta {
	/** spesa, entrata o passaggio tra fondi */
	tipo: 'spesa' | 'entrata' | 'passaggio';
	genere: Genere;
	/** il negozio, il creditore, l'ordinante o il beneficiario, com'è scritto */
	controparte: string;
	/** solo per l'addebito della carta di credito: le ultime cifre stampate */
	carta?: string;
}

const pulisci = (s: string) => s.replace(/\s+/g, ' ').replace(/^[\s*.,:;-]+|[\s*.,:;-]+$/g, '');

/** Chi c'è dall'altra parte, dove la banca lo scrive. */
function controparte(d: string): string {
	const tra = (re: RegExp) => re.exec(d)?.[1];
	return pulisci(
		// pagamento col bancomat: tra l'ora e il numero della carta
		tra(/\d{2}:\d{2}\s+(.+?)\s+CARTA\s+\d+/i) ??
			// pagamento POS con la carta prima del negozio
			tra(/\d{2}:\d{2}\s+Carta\s+\*\d+\s+(.+)$/i) ??
			// bonifico ricevuto
			tra(/Ragione sociale\s+(.+?)(?:\s+Indirizzo\b|$)/i) ??
			// stipendio
			tra(/^Emolumenti\s+\*?(.+?)(?:\s+\d|$)/i) ??
			// bonifico disposto: istantaneo con identificativo, oppure il beneficiario dopo l'asterisco
			tra(/\*INSTANT\b.*?\bID\.\s*\S+\s+(.+)$/i) ??
			tra(/Internet Banking\s+\*(.+)$/i) ??
			// addebito diretto: quello che resta dopo la formula della banca
			tra(/^SDD\s+(?:Core\s*-\s*)?(?:Utenze-Servizi-)?Richiesta Incass?o?\s*(?:SEPA\s+)?(.+)$/i) ??
			d
	).slice(0, 120);
}

/** Che cosa sembra il movimento: da confermare. */
export function proponi(m: MovimentoConto): Proposta {
	const d = m.descrizione;
	const entra = m.importo_cent > 0;
	const con = (
		tipo: Proposta['tipo'],
		genere: Genere,
		extra: Partial<Proposta> = {}
	): Proposta => ({
		tipo,
		genere,
		controparte: controparte(d),
		...extra
	});
	const carta = /^Carta del\b.*?\*+(\d{3,4})\b/i.exec(d);
	if (carta) return con('passaggio', 'carta', { carta: carta[1] });
	if (/^Preleva(?:mento|to)|\bprelievo\b/i.test(d)) return con('passaggio', 'prelievo');
	if (/^Emolumenti\b|\bstipendio\b/i.test(d)) return con('entrata', 'stipendio');
	if (/\brata mutuo\b/i.test(d)) return con('spesa', 'mutuo');
	if (/^(?:Commissioni|Canone|Addebito Canone|Imposta di bollo|Competenze|Spese)\b/i.test(d))
		return con('spesa', 'commissioni');
	if (/^SDD\b/i.test(d)) return con('spesa', 'addebito');
	if (/^Bonifico\b/i.test(d)) return con(entra ? 'entrata' : 'spesa', 'bonifico');
	return con(entra ? 'entrata' : 'spesa', 'pagamento');
}

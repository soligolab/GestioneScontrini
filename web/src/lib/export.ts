// Export della selezione dell'analisi: righe, CSV e descrizione dei filtri. Logica pura (export.spec.ts);
// il PDF sta in export-pdf.ts, caricato solo quando serve.
import { m } from './paraglide/messages.js';
import { toYmd, formatDay, formatMonthShort } from './dates';
import { formatCents } from './money';
import { SENZA_CATEGORIA, SENZA_FONDO, type Filtri, type Filtrabile } from './filtri';

export interface RigaExport {
	/** "AAAA-MM-GG" */
	data: string;
	esercente: string;
	persona: string;
	categoria: string;
	fondo: string;
	descrizione: string;
	importo_cent: number;
	ricevute: number;
}

export function righeExport(spese: (Filtrabile & { ricevute?: string[] })[]): RigaExport[] {
	return spese.map((s) => ({
		data: toYmd(s.data),
		esercente: s.expand?.esercente?.nome ?? '',
		persona: s.expand?.persona?.nome ?? '',
		categoria: s.expand?.categoria?.nome ?? '',
		fondo: s.expand?.fondo?.nome ?? '',
		descrizione: s.descrizione ?? '',
		importo_cent: s.importo_cent,
		ricevute: s.ricevute?.length ?? 0
	}));
}

/** In inglese virgola come separatore e punto decimale; nelle altre lingue punto e virgola e virgola. */
const usaVirgolaDecimale = (locale: string) => locale !== 'en';

/** Importo per un foglio di calcolo: niente separatore delle migliaia né simbolo, "-12,50". */
export function importoCsv(cent: number, locale: string): string {
	const s = (cent / 100).toFixed(2);
	return usaVirgolaDecimale(locale) ? s.replace('.', ',') : s;
}

/** Testo sicuro per una cella CSV: virgolette se serve, e niente formule (=, +, -, @ all'inizio). */
export function cellaCsv(valore: string, separatore: string): string {
	let v = valore;
	if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
	if (v.includes(separatore) || /["\r\n]/.test(v) || v !== v.trim())
		v = `"${v.replaceAll('"', '""')}"`;
	return v;
}

/**
 * CSV pronto per Excel e LibreOffice: BOM UTF-8 (accenti corretti), righe CRLF, riga del totale alla fine.
 * Le date restano "AAAA-MM-GG", che i fogli di calcolo riconoscono in ogni lingua.
 */
export function csv(righe: RigaExport[], locale: string): string {
	const sep = usaVirgolaDecimale(locale) ? ';' : ',';
	const intestazione = [
		m.field_date(),
		m.field_merchant(),
		m.field_person(),
		m.field_category(),
		m.field_fund(),
		m.field_description(),
		m.field_amount(),
		m.export_receipts()
	];
	const testo = (v: string) => cellaCsv(v, sep);
	const linee = [
		intestazione.map(testo).join(sep),
		...righe.map((r) =>
			[
				r.data,
				testo(r.esercente),
				testo(r.persona),
				testo(r.categoria),
				testo(r.fondo),
				testo(r.descrizione),
				importoCsv(r.importo_cent, locale),
				String(r.ricevute)
			].join(sep)
		),
		[
			testo(m.total()),
			'',
			'',
			'',
			'',
			'',
			importoCsv(
				righe.reduce((a, r) => a + r.importo_cent, 0),
				locale
			),
			''
		].join(sep)
	];
	return '﻿' + linee.join('\r\n') + '\r\n';
}

export interface Nomi {
	persone: { id: string; nome: string }[];
	categorie: { id: string; nome: string }[];
	esercenti: { id: string; nome: string }[];
	fondi: { id: string; nome: string }[];
}

/** La selezione in parole, una voce per filtro ("Persone: Anna, Bruno"). Vuota = tutte le spese. */
export function descriviFiltri(f: Filtri, nomi: Nomi, locale: string): string[] {
	const nome = (elenco: { id: string; nome: string }[], id: string) =>
		id === SENZA_CATEGORIA
			? m.summary_no_category()
			: (elenco.find((x) => x.id === id)?.nome ?? id);
	const voci: string[] = [];
	const lista = (etichetta: string, valori: string[]) => {
		if (valori.length) voci.push(`${etichetta}: ${valori.join(', ')}`);
	};
	lista(m.filter_text(), f.testo.trim() ? [`«${f.testo.trim()}»`] : []);
	lista(
		m.filter_people(),
		f.persone.map((id) => nome(nomi.persone, id))
	);
	lista(
		m.filter_categories(),
		f.categorie.map((id) => nome(nomi.categorie, id))
	);
	lista(
		m.filter_merchants(),
		f.esercenti.map((id) => nome(nomi.esercenti, id))
	);
	lista(
		m.filter_funds(),
		f.fondi.map((id) => (id === SENZA_FONDO ? m.summary_no_fund() : nome(nomi.fondi, id)))
	);
	lista(m.filter_years(), [...f.anni].sort());
	lista(
		m.filter_months(),
		[...f.mesi].sort().map((mm) => formatMonthShort(`2000-${mm}`, locale))
	);
	if (f.da) voci.push(`${m.filter_from()} ${formatDay(f.da, locale)}`);
	if (f.a) voci.push(`${m.filter_to()} ${formatDay(f.a, locale)}`);
	if (f.min !== null) voci.push(`${m.filter_min()}: ${formatCents(f.min, locale)}`);
	if (f.max !== null) voci.push(`${m.filter_max()}: ${formatCents(f.max, locale)}`);
	return voci;
}

/** "spese-2026-12-06.csv" */
export const nomeFile = (estensione: string, oggi = new Date()) => {
	const due = (n: number) => String(n).padStart(2, '0');
	return `spese-${oggi.getFullYear()}-${due(oggi.getMonth() + 1)}-${due(oggi.getDate())}.${estensione}`;
};

/** Fa scaricare un file al browser. */
export function scarica(contenuto: Blob, nome: string) {
	const url = URL.createObjectURL(contenuto);
	const a = document.createElement('a');
	a.href = url;
	a.download = nome;
	document.body.append(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

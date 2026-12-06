// PDF della selezione dell'analisi, con pdfmake. Questo modulo (e pdfmake con i suoi font, ~1 MB) si
// carica solo quando si chiede il PDF: `const { creaPdf } = await import('#lib/export-pdf.js')`.
import pdfMake from 'pdfmake/build/pdfmake';
import vfs from 'pdfmake/build/vfs_fonts';
import type { Content, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces';
import { m } from './paraglide/messages.js';
import { formatDay } from './dates';
import { formatCents } from './money';
import type { RigaExport } from './export';

pdfMake.addVirtualFileSystem(vfs);

const GRIGIO = '#64748b';
const RIGA_ALTERNA = '#f1f5f9';
const BRAND = '#0f766e';

export interface DatiPdf {
	righe: RigaExport[];
	/** descrizione dei filtri, una voce per filtro (vuota = tutte le spese) */
	filtri: string[];
	locale: string;
	oggi?: Date;
}

export function definizionePdf({
	righe,
	filtri,
	locale,
	oggi = new Date()
}: DatiPdf): TDocumentDefinitions {
	const euro = (c: number) => formatCents(c, locale);
	const totale = righe.reduce((a, r) => a + r.importo_cent, 0);
	const giorno = (d: Date) =>
		`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

	const perPersona = [...Map.groupBy(righe, (r) => r.persona || '—')]
		.map(([nome, voci]) => ({ nome, totale: voci.reduce((a, r) => a + r.importo_cent, 0) }))
		.sort((a, b) => b.totale - a.totale);

	const intestazione: TableCell[] = [
		m.field_date(),
		m.field_merchant(),
		m.field_person(),
		m.field_category(),
		m.field_description(),
		m.field_amount()
	].map((text, i) => ({
		text,
		bold: true,
		color: GRIGIO,
		alignment: i === 5 ? ('right' as const) : ('left' as const)
	}));

	const tabella: Content = {
		table: {
			headerRows: 1,
			dontBreakRows: true,
			widths: ['auto', '*', 'auto', 'auto', '*', 'auto'],
			body: [
				intestazione,
				...righe.map((r) => [
					{ text: formatDay(r.data, locale), noWrap: true },
					r.esercente,
					r.persona,
					r.categoria,
					{ text: r.descrizione, color: GRIGIO },
					{ text: euro(r.importo_cent), alignment: 'right' as const, noWrap: true }
				]),
				[
					{ text: m.total(), bold: true, colSpan: 5 },
					{},
					{},
					{},
					{},
					{ text: euro(totale), bold: true, alignment: 'right' as const, noWrap: true }
				]
			]
		},
		layout: {
			hLineWidth: (i, node) => (i === 1 || i === node.table.body.length - 1 ? 0.75 : 0),
			hLineColor: () => '#cbd5e1',
			vLineWidth: () => 0,
			fillColor: (i, node) =>
				i > 0 && i < node.table.body.length - 1 && i % 2 === 0 ? RIGA_ALTERNA : null,
			paddingTop: () => 3,
			paddingBottom: () => 3
		}
	};

	return {
		pageSize: 'A4',
		pageOrientation: 'landscape',
		pageMargins: [36, 36, 36, 40],
		info: { title: `${m.export_title()} ${giorno(oggi)}`, creator: m.app_title() },
		defaultStyle: { fontSize: 9, lineHeight: 1.15 },
		footer: (pagina, pagine) => ({
			columns: [
				{ text: m.app_title(), color: GRIGIO },
				{ text: m.export_page({ page: pagina, pages: pagine }), alignment: 'right', color: GRIGIO }
			],
			margin: [36, 12, 36, 0],
			fontSize: 8
		}),
		content: [
			{
				columns: [
					{ text: m.export_title(), fontSize: 18, bold: true, color: BRAND },
					{
						text: m.export_printed({ date: formatDay(giorno(oggi), locale) }),
						alignment: 'right',
						color: GRIGIO,
						margin: [0, 6, 0, 0]
					}
				]
			},
			{
				text: filtri.length ? filtri.join('  ·  ') : m.export_all(),
				color: GRIGIO,
				margin: [0, 4, 0, 10]
			},
			{
				columns: [
					{
						stack: [
							{ text: m.total(), color: GRIGIO },
							{ text: euro(totale), fontSize: 16, bold: true }
						],
						width: 'auto'
					},
					{
						stack: [
							{ text: m.summary_count(), color: GRIGIO },
							{ text: String(righe.length), fontSize: 16, bold: true }
						],
						width: 'auto'
					},
					{
						text: perPersona.flatMap((p, i) => [
							{ text: `${p.nome} `, color: GRIGIO },
							{ text: euro(p.totale) + (i < perPersona.length - 1 ? '     ' : '') }
						]),
						margin: [0, 12, 0, 0]
					}
				],
				columnGap: 28,
				margin: [0, 0, 0, 12]
			},
			tabella
		]
	};
}

export function creaPdf(dati: DatiPdf): Promise<Blob> {
	return pdfMake.createPdf(definizionePdf(dati)).getBlob();
}

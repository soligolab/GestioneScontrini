// Colori delle serie (persone, categorie): 8 tinte in ordine fisso, validate per il daltonismo sulle
// superfici dell'app (bianco e slate-900). Ogni tinta ha un passo per il tema chiaro e uno per lo scuro.
export const SERIE = [
	{ chiaro: '#257de0', scuro: '#338ced' }, // blu
	{ chiaro: '#f47230', scuro: '#e76624' }, // arancio
	{ chiaro: '#00b894', scuro: '#00a888' }, // acqua
	{ chiaro: '#f2a600', scuro: '#d28e05' }, // giallo
	{ chiaro: '#ee7fac', scuro: '#e24d8b' }, // magenta
	{ chiaro: '#008a17', scuro: '#0aac23' }, // verde
	{ chiaro: '#6a4ce2', scuro: '#9887ef' }, // viola
	{ chiaro: '#ec4647', scuro: '#eb6263' } // rosso
] as const;

export interface SerieGrafico {
	id: string;
	nome: string;
	colore?: string;
}

/** Colore grigio per "altri" e "senza categoria". */
export const NEUTRO = { chiaro: '#94a3b8', scuro: '#64748b' };

/**
 * Colore CSS che segue il tema: se è una delle tinte della tavolozza usa anche il suo passo scuro
 * (`light-dark()` legge il `color-scheme` impostato su <html>). Gli altri colori restano come sono.
 */
export function coloreTema(colore: string | undefined): string {
	const c = colore?.toLowerCase();
	const t = SERIE.find((s) => s.chiaro === c || s.scuro === c);
	if (t) return `light-dark(${t.chiaro}, ${t.scuro})`;
	return c || `light-dark(${NEUTRO.chiaro}, ${NEUTRO.scuro})`;
}

/** Inchiostro per un testo dentro un riempimento colorato: bianco, o quasi nero sui colori chiari. */
export function inchiostroSu(colore: string | undefined): string {
	const hex = (colore ?? '').replace('#', '');
	if (!/^[0-9a-f]{6}$/i.test(hex)) return '#ffffff';
	const lin = (i: number) => {
		const v = parseInt(hex.slice(i, i + 2), 16) / 255;
		return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
	};
	const l = 0.2126 * lin(0) + 0.7152 * lin(2) + 0.0722 * lin(4);
	// il bianco serve finché ha almeno ~2,2:1; sotto (giallo) si passa al quasi nero
	return 1.05 / (l + 0.05) >= 2.2 ? '#ffffff' : '#0b0b0b';
}

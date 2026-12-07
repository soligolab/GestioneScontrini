// Dalle parole riconosciute con la loro posizione alle righe del documento. Serve perché l'OCR (Tesseract sul
// PC, ML Kit sul telefono) legge spesso la colonna dei prezzi staccata da quella dei nomi.
// Logica pura, provata in ocr-righe.spec.ts.

export interface Parola {
	testo: string;
	x: number;
	y: number;
	w: number;
	h: number;
}

const mediana = (v: number[]) => v.toSorted((a, b) => a - b)[Math.floor(v.length / 2)] ?? 0;
const centroX = (p: Parola) => p.x + p.w / 2;
const centroY = (p: Parola) => p.y + p.h / 2;

/** Inclinazione della foto: dislivello medio tra ogni parola e quella subito alla sua destra. */
function inclinazione(parole: Parola[], h: number): number {
	const pendenze: number[] = [];
	for (const p of parole) {
		let vicina: Parola | undefined;
		for (const q of parole) {
			const salto = q.x - (p.x + p.w);
			if (q === p || salto < -h * 0.3 || salto > h * 2) continue;
			if (Math.abs(centroY(q) - centroY(p)) > h * 0.6) continue;
			if (!vicina || q.x < vicina.x) vicina = q;
		}
		if (vicina)
			pendenze.push((centroY(vicina) - centroY(p)) / Math.max(1, centroX(vicina) - centroX(p)));
	}
	return pendenze.length >= 5 ? mediana(pendenze) : 0;
}

/**
 * Righe dall'alto in basso. Ogni parola, da sinistra a destra, continua la riga che finisce più vicino alla
 * sua altezza: così si segue anche la carta un po' curva. Gli spazi larghi (colonne) diventano tre spazi.
 */
export function componiRighe(tutte: Parola[]): { testo: string; parole: Parola[] }[] {
	const parole = tutte.filter((p) => p.testo.trim());
	if (!parole.length) return [];
	const h = mediana(parole.map((p) => p.h));
	const pendenza = inclinazione(parole, h);
	const quota = (p: Parola) => centroY(p) - pendenza * centroX(p);

	const righe: Parola[][] = [];
	for (const p of parole.toSorted((a, b) => a.x - b.x)) {
		let scelta: Parola[] | undefined;
		let scarto = Infinity;
		for (const r of righe) {
			const ultima = r.at(-1)!;
			if (p.x < ultima.x + ultima.w - h * 0.5) continue;
			const d = Math.abs(quota(p) - quota(ultima));
			const limite = 0.5 * Math.max(h, Math.min(p.h, ultima.h));
			if (d <= limite && d < scarto) [scelta, scarto] = [r, d];
		}
		if (scelta) scelta.push(p);
		else righe.push([p]);
	}
	return righe
		.map((r) => ({ r, y: mediana(r.map(quota)) }))
		.sort((a, b) => a.y - b.y)
		.map(({ r }) => ({
			parole: r,
			testo: r.reduce((testo, p, i) => {
				if (!i) return p.testo;
				const salto = p.x - (r[i - 1].x + r[i - 1].w);
				return testo + (salto > h * 2 ? '   ' : ' ') + p.testo;
			}, '')
		}));
}

export const righeDaParole = (parole: Parola[]) => componiRighe(parole).map((r) => r.testo);

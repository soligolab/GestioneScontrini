// Divide le foto in scontrini guardando l'orario dello scatto: pochi secondi tra una foto e la successiva
// = stesso scontrino. Logica pura, provata in raggruppa.test.ts.

export interface Foto {
	file: string;
	/** orario dello scatto in millisecondi; null se non si ricava */
	scatto: number | null;
}

/** Oltre questi secondi comincia un altro scontrino. */
export const PAUSA_SECONDI = 15;

/** Millisecondi da anno, mese… senza fuso orario: servono solo le differenze. */
function istante(parti: string[], millesimi = '0'): number | null {
	const [a, me, g, o, mi, s] = parti.map(Number);
	if (a < 2000 || me < 1 || me > 12 || g < 1 || g > 31 || o > 23 || mi > 59 || s > 59) return null;
	return Date.UTC(a, me - 1, g, o, mi, s, Number(millesimi.padEnd(3, '0').slice(0, 3)));
}

/**
 * Orario dello scatto: dai dati EXIF ("2026:12:07 10:15:30" più i decimi), altrimenti dal nome del file
 * (IMG_20261207_101530.jpg). La data del file non si usa: cambia con il trasferimento dal telefono.
 */
export function orarioScatto(file: string, exif?: string, decimi?: string | number): number | null {
	const e = exif?.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/);
	if (e) {
		const t = istante(e.slice(1), String(decimi ?? '0').trim());
		if (t !== null) return t;
	}
	const n = file.match(
		/(20\d\d)-?(\d\d)-?(\d\d)[-_ T]?(\d\d)[-.:]?(\d\d)[-.:]?(\d\d)(?:\.?(\d{3}))?(?!\d)/
	);
	return n ? istante(n.slice(1, 7), n[7]) : null;
}

/** Scontrini in ordine di scatto, ognuno con le sue foto in ordine. Senza orario, ogni foto sta da sola. */
export function raggruppa(foto: Foto[], pausaSecondi = PAUSA_SECONDI): Foto[][] {
	const perNome = (a: Foto, b: Foto) => a.file.localeCompare(b.file, 'it', { numeric: true });
	const datate = foto
		.filter((f) => f.scatto !== null)
		.sort((a, b) => a.scatto! - b.scatto! || perNome(a, b));
	const gruppi: Foto[][] = [];
	for (const f of datate) {
		const ultimo = gruppi.at(-1);
		if (ultimo && f.scatto! - ultimo.at(-1)!.scatto! <= pausaSecondi * 1000) ultimo.push(f);
		else gruppi.push([f]);
	}
	const senzaOrario = foto.filter((f) => f.scatto === null).sort(perNome);
	return [...gruppi, ...senzaOrario.map((f) => [f])];
}

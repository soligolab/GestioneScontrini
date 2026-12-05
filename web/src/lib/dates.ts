/**
 * Le spese hanno un giorno, non un'ora. PocketBase salva le date come "AAAA-MM-GG HH:MM:SS.sssZ":
 * scriviamo sempre mezzanotte UTC e leggiamo solo i primi 10 caratteri, senza conversioni di fuso
 * (altrimenti una spesa del 1° del mese potrebbe finire nel mese prima).
 */

/** "2026-12-05 00:00:00.000Z" → "2026-12-05" */
export function toYmd(pbDate: string): string {
	return pbDate.slice(0, 10);
}

/** Data locale (fuso del dispositivo) di un istante PocketBase come `created`: "2026-12-05 23:30:00.000Z" → "2026-12-06" in Italia. */
export function ymdLocale(pbDateTime: string): string {
	const d = new Date(pbDateTime.replace(' ', 'T'));
	const due = (n: number) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())}`;
}

/** "2026-12-05" → "2026-12-05 00:00:00.000Z" */
export function fromYmd(ymd: string): string {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) throw new Error(`Data non valida: ${ymd}`);
	return `${ymd} 00:00:00.000Z`;
}

/** Oggi nel fuso del dispositivo, come "AAAA-MM-GG". */
export function todayYmd(now = new Date()): string {
	const p = (n: number) => String(n).padStart(2, '0');
	return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

function localDate(ymd: string): Date {
	const [y, m, d] = ymd.split('-').map(Number);
	return new Date(y, m - 1, d);
}

/** "2026-12-05" → "5 dic 2026" (it) */
export function formatDay(ymd: string, locale: string): string {
	return new Intl.DateTimeFormat(locale, {
		day: 'numeric',
		month: 'short',
		year: 'numeric'
	}).format(localDate(ymd));
}

/** "2026-12" → "dicembre 2026" (it) */
/** "2024-03" → "mar" (senza il punto finale che alcune lingue aggiungono). */
export function formatMonthShort(ym: string, locale: string): string {
	return new Intl.DateTimeFormat(locale, { month: 'short' })
		.format(localDate(`${ym}-01`))
		.replace(/\.$/, '');
}

export function formatMonth(ym: string, locale: string): string {
	return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(
		localDate(`${ym}-01`)
	);
}

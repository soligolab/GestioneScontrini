/**
 * Importi in centesimi interi (niente errori di arrotondamento dei float).
 */

/**
 * Converte un importo scritto da una persona o letto da uno scontrino in centesimi.
 * Accetta "12,50", "12.50", "1.234,56", "1,234.56", "€ 3", "-4,2". Restituisce null se non è un importo.
 */
export function parseAmountToCents(input: string): number | null {
	let s = input.trim().replace(/[€\s]|EUR/gi, '');
	if (!s) return null;
	let sign = 1;
	if (s.startsWith('-')) {
		sign = -1;
		s = s.slice(1);
	}
	if (!/^[\d.,]+$/.test(s)) return null;

	const lastComma = s.lastIndexOf(',');
	const lastDot = s.lastIndexOf('.');
	const sepIndex = Math.max(lastComma, lastDot);
	let intPart = s;
	let decPart = '';
	if (sepIndex !== -1) {
		const decimals = s.length - sepIndex - 1;
		const sepChar = s[sepIndex];
		const onlyOneKind = !s.includes(sepChar === ',' ? '.' : ',');
		const repeated = s.indexOf(sepChar) !== sepIndex;
		// "1.234" o "1,234,567": separatore delle migliaia, non dei decimali
		const isThousands = onlyOneKind && decimals === 3 && (repeated || sepChar === '.');
		if (!isThousands) {
			if (decimals > 2 || decimals === 0) return null;
			intPart = s.slice(0, sepIndex);
			decPart = s.slice(sepIndex + 1);
		}
	}
	// Se ci sono separatori delle migliaia, i gruppi devono essere di 3 cifre: "1.234", non "1,2"
	if (/[.,]/.test(intPart) && !/^\d{1,3}([.,]\d{3})+$/.test(intPart)) return null;
	intPart = intPart.replace(/[.,]/g, '');
	if (!/^\d+$/.test(intPart || '0') || (decPart && !/^\d{1,2}$/.test(decPart))) return null;
	const cents = Number(intPart || '0') * 100 + Number(decPart.padEnd(2, '0') || '0');
	return sign * cents;
}

/** Formatta i centesimi come valuta nella lingua indicata, es. 1250 → "12,50 €" (it). */
export function formatCents(cents: number, locale = 'it', currency = 'EUR'): string {
	return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(cents / 100);
}

/** Importo arrotondato all'euro, per assi e totali grandi: "1.235 €". */
export function formatEuroTondi(cents: number, locale = 'it', currency = 'EUR'): string {
	return new Intl.NumberFormat(locale, {
		style: 'currency',
		currency,
		maximumFractionDigits: 0
	}).format(Math.round(cents / 100));
}

/** Quota come percentuale intera: 0.462 → "46%". */
export function formatPercent(quota: number, locale = 'it'): string {
	return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(
		quota
	);
}

/** Converte un importo in euro (float, come nella v1) in centesimi. */
export function eurosToCents(euros: number): number {
	return Math.round(euros * 100);
}

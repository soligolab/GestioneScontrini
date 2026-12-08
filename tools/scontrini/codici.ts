// Riconosce un codice fiscale noto nel testo di un documento. Logica pura.

/** L'OCR sbaglia qualche carattere; due codici di persone diverse ne hanno molti di più diversi. */
const ERRORI = 3;

/** Quale dei codici compare nelle righe, se è uno solo. */
export function trovaCodice(righe: string[], codici: string[]): string | undefined {
	const pulite = righe.map((r) => r.toUpperCase().replace(/[^A-Z0-9]/g, ''));
	const presente = (codice: string) =>
		pulite.some((r) => {
			for (let i = 0; i + codice.length <= r.length; i++) {
				let diversi = 0;
				for (let k = 0; k < codice.length && diversi <= ERRORI; k++)
					if (r[i + k] !== codice[k]) diversi++;
				if (diversi <= ERRORI) return true;
			}
			return false;
		});
	const trovati = codici.filter((c) => c.length === 16 && presente(c));
	return trovati.length === 1 ? trovati[0] : undefined;
}

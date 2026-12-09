// I moduli dell'app usati da questi strumenti. Si importano tra loro senza estensione: Node da solo non li trova.
import { registerHooks } from 'node:module';

registerHooks({
	resolve(nome, contesto, prossimo) {
		const locale = nome.startsWith('.') && !/\.[a-z]+$/.test(nome);
		return prossimo(locale ? nome + '.ts' : nome, contesto);
	}
});
export const { dividiDocumenti, leggiDocumento } =
	await import('../../web/src/lib/receipt-parser.ts');
export const { chiaveNome, distanza, simili } = await import('../../web/src/lib/doppioni.ts');
export const { leggiListaMovimenti, proponi } = await import('../../web/src/lib/estratto-conto.ts');
export const { testoPerRicerca } = await import('../../web/src/lib/scontrino-testo.ts');

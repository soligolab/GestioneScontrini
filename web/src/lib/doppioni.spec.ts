import { describe, expect, it } from 'vitest';
import { chiaveNome, possibiliDoppioni, simili } from './doppioni';

describe('possibili doppioni', () => {
	it('il nome si confronta senza maiuscole, accenti, punteggiatura e forma societaria', () => {
		expect(chiaveNome('Forno  Bianchi S.R.L.')).toBe('forno bianchi');
		expect(chiaveNome('CAFFÈ dell’Angolo')).toBe('caffe dellangolo');
		expect(chiaveNome('S.p.A.')).toBe('spa'); // se resta solo la forma, la si tiene
	});

	it('riconosce lo stesso negozio scritto in modo diverso', () => {
		expect(simili('Forno Bianchi', 'FORNO BIANCHI srl')).toBe(true);
		expect(simili('Euro Brico', 'EuroBrico')).toBe(true);
		expect(simili('Ferramenta Rossi', 'Feramenta Rossi')).toBe(true); // una lettera
		expect(simili('Caffè Centrale', 'Caffe Centrale')).toBe(true);
	});

	it('non confonde negozi diversi', () => {
		expect(simili('Luce Nord', 'Gas Nord')).toBe(false);
		expect(simili('Farmacia 225', 'Farmacia 226')).toBe(false);
		expect(simili('Bar Uno', 'Bar Duo')).toBe(false); // nomi corti: niente lettera di tolleranza
		expect(simili('Edicola', 'Parafarmacia Edicola')).toBe(false);
	});

	it('resta la voce con più spese, poi quella con meno maiuscole', () => {
		const voci = [
			{ id: '1', nome: 'FORNO BIANCHI' },
			{ id: '2', nome: 'Forno Bianchi srl' },
			{ id: '3', nome: 'Forno bianchi' },
			{ id: '4', nome: 'Edicola' },
			{ id: '5', nome: 'EDICOLA' }
		];
		const spese: Record<string, number> = { '1': 5, '2': 5, '3': 1, '4': 0, '5': 0 };
		const coppie = possibiliDoppioni(voci, (id) => spese[id]).map((d) => [d.da.id, d.a.id]);
		expect(coppie).toEqual([
			['5', '4'],
			['1', '2'],
			['3', '2']
		]);
	});

	it('nessun doppione, nessuna proposta', () => {
		expect(possibiliDoppioni([{ id: '1', nome: 'A' }], () => 0)).toEqual([]);
	});
});

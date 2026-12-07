import assert from 'node:assert/strict';
import { test } from 'node:test';
import { negozioNoto, raggruppaPerNegozio, type Risposta } from './dettagli.ts';

const mov = (chiave: string, testo: string) => ({ chiave, testo, tipo: 'mov' as const });
const doc = (chiave: string, testo: string) => ({ chiave, testo, tipo: 'doc' as const });
const NOTI = [{ nome: 'Libreria Finta', categoria: 'Libri' }, { nome: 'Forno Prova' }];
const risposta = (spese: string[], persona = ''): Risposta => ({
	esercente: 'Negozio Online',
	categoria: 'Casa',
	persona,
	fondo: '',
	spese
});

test('una domanda per negozio; scontrini e movimenti separati', () => {
	const g = raggruppaPerNegozio(
		[mov('1', 'NEGOZIO ONLINE'), mov('2', 'Negozio  Online'), doc('3', 'Negozio Online')],
		{},
		[]
	);
	assert.deepEqual(
		g.map((x) => x.spese.map((s) => s.chiave)),
		[['1', '2'], ['3']]
	);
	assert.ok(g.every((x) => !x.confermato && !x.valori.categoria && !x.valori.persona));
});

test('propone il negozio noto e la sua categoria, ma resta da confermare', () => {
	const [g] = raggruppaPerNegozio([mov('1', 'LIBRERIA FINTA CITTAFINTA ITA')], {}, NOTI);
	assert.deepEqual(g.valori, {
		esercente: 'Libreria Finta',
		categoria: 'Libri',
		persona: '',
		fondo: ''
	});
	assert.equal(g.confermato, false);
	assert.equal(negozioNoto('FORNO PROVA SRL', NOTI)?.nome, 'Forno Prova');
	assert.equal(negozioNoto('Fornace', NOTI), undefined);
});

test('una spesa nuova dello stesso negozio si richiede, con la risposta di prima come proposta', () => {
	const risposte = { 'mov negozio online': risposta(['1'], 'Pippa') };
	const una = raggruppaPerNegozio([mov('1', 'NEGOZIO ONLINE')], risposte, []);
	assert.equal(una[0].confermato, true);
	const due = raggruppaPerNegozio(
		[mov('1', 'NEGOZIO ONLINE'), mov('2', 'NEGOZIO ONLINE')],
		risposte,
		[]
	);
	assert.equal(due[0].confermato, false);
	assert.deepEqual(due[0].valori, {
		esercente: 'Negozio Online',
		categoria: 'Casa',
		persona: 'Pippa',
		fondo: ''
	});
});

test('nome letto quasi uguale: propone la stessa risposta, non la conferma', () => {
	const risposte = { 'mov negozio online': risposta(['1']) };
	const [g] = raggruppaPerNegozio([mov('2', 'NEG0ZIO ONLINE')], risposte, []);
	assert.deepEqual([g.valori.esercente, g.confermato], ['Negozio Online', false]);
	const [altro] = raggruppaPerNegozio([mov('3', 'FERRAMENTA')], risposte, []);
	assert.equal(altro.valori.categoria, '');
});

test('le regole scritte a mano vincono sulla categoria usata finora, la risposta data vince su tutto', () => {
	const regola = (t: string) => (/libreria/i.test(t) ? 'Tempo libero' : undefined);
	const chiedi = (risposte: Record<string, Risposta>) =>
		raggruppaPerNegozio([mov('1', 'LIBRERIA FINTA')], risposte, NOTI, regola)[0].valori.categoria;
	assert.equal(chiedi({}), 'Tempo libero');
	assert.equal(chiedi({ 'mov libreria finta': risposta([]) }), 'Casa');
});

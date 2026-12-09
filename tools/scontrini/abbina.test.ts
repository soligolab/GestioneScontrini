import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coperto, giroconti, riscontri } from './abbina.ts';

const doc = (rif: string, data: string, cent: number, ora?: string) => ({ rif, data, cent, ora });

test('stesso giorno, importo e orario: proposta forte', () => {
	const [p] = riscontri(
		[doc('d1', '2026-03-05', 1250, '18:40')],
		[doc('m1', '2026-03-05', 1250, '18:42')]
	);
	assert.equal(p.forte, true);
	assert.equal(p.mov.rif, 'm1');
});

test('orari lontani: da controllare; giorno diverso con l’ora da tutte e due le parti: niente', () => {
	const d = [doc('d1', '2026-03-05', 1250, '09:00')];
	assert.equal(riscontri(d, [doc('m1', '2026-03-05', 1250, '18:42')]).length, 1);
	assert.equal(riscontri(d, [doc('m1', '2026-03-05', 1250, '18:42')])[0].forte, false);
	assert.equal(riscontri(d, [doc('m1', '2026-03-06', 1250, '09:00')]).length, 0);
});

test('senza ora: entro la tolleranza, da controllare', () => {
	const d = [doc('d1', '2026-03-05', 1250)];
	const m = [doc('m1', '2026-03-07', 1250)];
	assert.equal(riscontri(d, m).length, 0);
	const [p] = riscontri(d, m, () => 2);
	assert.equal(p.forte, false);
});

test('uno a uno, prima i più vicini; con due candidati non è forte', () => {
	const d = [doc('d1', '2026-03-05', 500, '08:00'), doc('d2', '2026-03-05', 500, '12:00')];
	const m = [doc('m1', '2026-03-05', 500, '12:03'), doc('m2', '2026-03-05', 500, '08:01')];
	const p = riscontri(d, m);
	assert.deepEqual(
		p.map((x) => [x.doc.rif, x.mov.rif, x.forte]),
		[
			['d1', 'm2', false],
			['d2', 'm1', false]
		]
	);
	assert.match(p[0].chiave, /d1 2026-03-05 500 ↔ m2 2026-03-05 500/);
});

test('giroconto: uscita da un fondo ed entrata uguale in un altro entro 3 giorni', () => {
	const m = (rif: string, fondo: string, data: string, cent: number) => ({
		rif,
		fondo,
		data,
		cent
	});
	const g = giroconti([
		m('a1', 'A', '2026-03-01', -10000),
		m('b1', 'B', '2026-03-02', 10000),
		m('a2', 'A', '2026-03-01', 10000),
		m('b2', 'B', '2026-03-09', -5000),
		m('a3', 'A', '2026-03-10', 5000)
	]);
	assert.deepEqual(
		g.map((x) => [x.esce.rif, x.entra.rif]),
		[
			['a1', 'b1'],
			['b2', 'a3']
		]
	);
});

test('senza riscontro solo se ogni fondo con estratti copre quel giorno', () => {
	const conto: [string, string][] = [['2026-01-01', '2026-12-31']];
	const carta: [string, string][] = [['2026-03-01', '2026-03-31']];
	assert.equal(coperto('2026-03-10', [conto, carta]), true);
	assert.equal(coperto('2026-04-10', [conto, carta]), false);
	assert.equal(coperto('2026-04-10', [conto, []]), true);
	assert.equal(coperto('2026-04-10', [[]]), false);
});

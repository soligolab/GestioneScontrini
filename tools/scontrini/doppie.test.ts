import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coppieDoppie } from './doppie.ts';

const v = (rif: string, data = '2026-11-03', cent = 2350) => ({ rif, data, cent });

test('stessa data e stesso importo: si chiede', () => {
	const [c, ...altre] = coppieDoppie([v('doc:a'), v('mov:b:1'), v('doc:c', '2026-11-04')]);
	assert.deepEqual([c.a.rif, c.b.rif, altre.length], ['doc:a', 'mov:b:1', 0]);
});

test('importo diverso: niente da chiedere', () => {
	assert.equal(coppieDoppie([v('doc:a'), v('doc:b', '2026-11-03', 2351)]).length, 0);
});

test('con una spesa già nel database sì, tra due già nel database no', () => {
	const c = coppieDoppie([v('db:1'), v('db:2'), v('doc:a')]);
	assert.deepEqual(
		c.map((x) => [x.a.rif, x.b.rif]),
		[
			['db:1', 'doc:a'],
			['db:2', 'doc:a']
		]
	);
});

test('la chiave non dipende dall’ordine, ma cambia se si corregge l’importo', () => {
	const chiave = (...voci: ReturnType<typeof v>[]) => coppieDoppie(voci)[0].chiave;
	assert.equal(chiave(v('doc:a'), v('doc:b')), chiave(v('doc:b'), v('doc:a')));
	assert.notEqual(
		chiave(v('doc:a'), v('doc:b')),
		chiave(v('doc:a', '2026-11-03', 99), v('doc:b', '2026-11-03', 99))
	);
});

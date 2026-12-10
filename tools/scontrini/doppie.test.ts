import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coppieDoppie, estrattiRipetuti, senzaDoppie } from './doppie.ts';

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

test('della stessa spesa resta una voce sola: database, poi documento, poi movimento', () => {
	const resta = (risposta: 'stessa' | 'diverse', ...voci: ReturnType<typeof v>[]) => {
		const risposte = Object.fromEntries(coppieDoppie(voci).map((c) => [c.chiave, risposta]));
		return senzaDoppie(voci, risposte).map((x) => x.rif);
	};
	assert.deepEqual(resta('stessa', v('mov:b:1'), v('doc:a')), ['doc:a']);
	assert.deepEqual(resta('stessa', v('mov:b:1'), v('doc:a'), v('db:1')), ['db:1']);
	assert.deepEqual(resta('stessa', v('mov:b:1'), v('mov:c:1')), ['mov:b:1']);
	assert.deepEqual(resta('diverse', v('mov:b:1'), v('doc:a')), ['mov:b:1', 'doc:a']);
	assert.equal(senzaDoppie([v('mov:b:1'), v('doc:a')], {}).length, 2);
});

test('una voce già importata resta, anche se l’altra è un documento', () => {
	const mov = { rif: 'mov:a:1', data: '2026-01-05', cent: 1250, importata: true };
	const doc = { rif: 'doc:b', data: '2026-01-05', cent: 1250 };
	const [{ chiave }] = coppieDoppie([doc, mov]);
	assert.deepEqual(senzaDoppie([doc, mov], { [chiave]: 'stessa' }), [mov]);
	assert.equal(coppieDoppie([{ ...doc, importata: true }, mov]).length, 0);
});

const riga = (n: number, i: number, data: string, cent: number, conto = 'carta 1') => ({
	rif: `mov:doc${n}:${i}`,
	data,
	cent,
	n,
	conto
});
const estratto = (n: number, conto?: string) =>
	[
		['2026-05-02', 1399],
		['2026-05-10', 4520],
		['2026-05-28', 200]
	].map(([d, c], i) => riga(n, i, d as string, c as number, conto));

test('due foto dello stesso estratto: tutte le righe sono la stessa spesa', () => {
	const voci = [...estratto(15), ...estratto(16), riga(16, 9, '2026-05-30', 700)];
	const [r, ...altri] = estrattiRipetuti(voci, coppieDoppie(voci));
	assert.deepEqual(
		[r.copia, r.originale, r.righe, r.chiavi.length, altri.length],
		[15, 16, 3, 3, 0]
	);
});

test('carte diverse, poche righe o una riga senza gemella: niente', () => {
	const due = [...estratto(1), ...estratto(2, 'carta 2')];
	assert.equal(estrattiRipetuti(due, coppieDoppie(due)).length, 0);
	const corti = [...estratto(1).slice(0, 2), ...estratto(2).slice(0, 2)];
	assert.equal(estrattiRipetuti(corti, coppieDoppie(corti)).length, 0);
	const diversi = [...estratto(1), ...estratto(2).slice(0, 2), riga(2, 7, '2026-05-28', 999)];
	assert.equal(estrattiRipetuti(diversi, coppieDoppie(diversi)).length, 0);
});

test('due righe uguali: ci vogliono anche nell’altro estratto', () => {
	const doppia = (n: number) => [...estratto(n), riga(n, 5, '2026-05-02', 1399)];
	const tutte = [...doppia(1), ...doppia(2)];
	const [r] = estrattiRipetuti(tutte, coppieDoppie(tutte));
	assert.equal(r.righe, 4);
	// tolte le copie, restano le quattro righe dell'originale
	const tolte = senzaDoppie(tutte, Object.fromEntries(r.chiavi.map((k) => [k, 'stessa' as const])));
	assert.deepEqual(
		tolte.map((v) => v.n),
		[1, 1, 1, 1]
	);
	const una = [...doppia(1), ...estratto(2)];
	const [s] = estrattiRipetuti(una, coppieDoppie(una));
	assert.deepEqual([s.copia, s.righe], [2, 3]);
	const troppe = [...estratto(1), riga(1, 6, '2026-05-20', 50), ...doppia(2)];
	assert.equal(estrattiRipetuti(troppe, coppieDoppie(troppe)).length, 0);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orarioScatto, raggruppa } from './raggruppa.ts';

const foto = (file: string, exif?: string) => ({ file, scatto: orarioScatto(file, exif) });
const nomi = (g: { file: string }[][]) => g.map((x) => x.map((f) => f.file));

test('orario dai dati EXIF, altrimenti dal nome del file', () => {
	const atteso = Date.UTC(2026, 11, 7, 10, 15, 30);
	assert.equal(orarioScatto('a.jpg', '2026:12:07 10:15:30'), atteso);
	assert.equal(orarioScatto('a.jpg', '2026:12:07 10:15:30', '25'), atteso + 250);
	assert.equal(orarioScatto('IMG_20261207_101530.jpg'), atteso);
	assert.equal(orarioScatto('PXL_20261207_101530123.MP.jpg'), atteso + 123);
	assert.equal(orarioScatto('2026-12-07 10.15.30.jpg'), atteso);
	assert.equal(orarioScatto('IMG_20261207_101530.jpg', '0000:00:00 00:00:00'), atteso);
	assert.equal(orarioScatto('IMG-20261207-WA0001.jpg'), null);
	assert.equal(orarioScatto('scontrino.jpg'), null);
});

test('pochi secondi: stesso scontrino; di più: un altro', () => {
	const g = raggruppa([
		foto('c.jpg', '2026:12:07 10:16:10'),
		foto('b.jpg', '2026:12:07 10:15:38'),
		foto('a.jpg', '2026:12:07 10:15:30')
	]);
	assert.deepEqual(nomi(g), [['a.jpg', 'b.jpg'], ['c.jpg']]);
});

test('conta la pausa dalla foto precedente, non dalla prima', () => {
	const g = raggruppa(
		['00', '12', '24', '36'].map((s) => foto(`${s}.jpg`, `2026:12:07 10:15:${s}`))
	);
	assert.equal(g.length, 1);
	assert.equal(g[0].length, 4);
});

test('a cavallo della mezzanotte, e stesso secondo in ordine di nome', () => {
	const g = raggruppa([
		foto('10.jpg', '2026:12:08 00:00:02'),
		foto('9.jpg', '2026:12:08 00:00:02'),
		foto('1.jpg', '2026:12:07 23:59:58')
	]);
	assert.deepEqual(nomi(g), [['1.jpg', '9.jpg', '10.jpg']]);
});

test('senza orario ogni foto sta da sola, in fondo', () => {
	const g = raggruppa([foto('y.jpg'), foto('x.jpg'), foto('a.jpg', '2026:12:07 10:15:30')]);
	assert.deepEqual(nomi(g), [['a.jpg'], ['x.jpg'], ['y.jpg']]);
});

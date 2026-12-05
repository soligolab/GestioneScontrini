// Prove con dati inventati: niente dati di casa nel repo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bozzaMapping, centesimi, proponiFamiliare, unisciEsercenti, type RigaV1 } from './mapping.ts';

test('centesimi senza errori di arrotondamento', () => {
	assert.equal(centesimi(12.35), 1235);
	assert.equal(centesimi(0.1 + 0.2), 30);
	assert.equal(centesimi(-63), -6300);
	assert.equal(centesimi(1.005), 101);
});

test('familiare diviso in persona e categoria', () => {
	assert.deepEqual(proponiFamiliare('Famiglia'), { persona: 'Famiglia', categoria: '' });
	assert.deepEqual(proponiFamiliare('Anna Personale'), { persona: 'Anna', categoria: 'Personale' });
	assert.deepEqual(proponiFamiliare('ANNA  Regali Natale'), { persona: 'Anna', categoria: 'Regali Natale' });
});

test('esercenti doppi uniti sulla grafia più usata', () => {
	const nomi = ['Bottega', 'BOTTEGA', 'Bottega ', 'Mercato', 'MARKET', 'Market', 'MARKET'];
	assert.deepEqual(unisciEsercenti(nomi), { BOTTEGA: 'Bottega', 'Bottega ': 'Bottega', Market: 'MARKET' });
});

test('bozza completa', () => {
	const riga = (familiare: string, merchant: string): RigaV1 => ({
		id: 1, familiare, merchant, date: '2024-01-01', amount: 1, description: null, receipt: null, receipt_filename: null
	});
	const m = bozzaMapping([riga('Bruno', 'Forno'), riga('Bruno Sport', 'forno')]);
	assert.deepEqual(Object.keys(m.familiare), ['Bruno', 'Bruno Sport']);
	assert.equal(m.familiare['Bruno Sport'].categoria, 'Sport');
	assert.equal(Object.keys(m.esercenti).length, 1);
});

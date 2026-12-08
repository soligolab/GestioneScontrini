import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trovaCodice } from './codici.ts';

// inventati
const ANNA = 'AAABBB00A00A000A';
const BRUNO = 'CCCDDD11B11B111B';

test('trova il codice anche con spazi ed errori dell’OCR', () => {
	assert.equal(trovaCodice(['TOTALE 3,50', 'C.F. cliente: AAABBB00A00A000A'], [ANNA, BRUNO]), ANNA);
	assert.equal(trovaCodice(['CF AAA BBB O0A0OA000A'], [ANNA, BRUNO]), ANNA);
});

test('nessun codice, troppo diverso o più di una persona: non decide', () => {
	assert.equal(trovaCodice(['PANE 3,50'], [ANNA]), undefined);
	assert.equal(trovaCodice(['AAABBB99Z99Z999Z'], [ANNA]), undefined);
	assert.equal(trovaCodice([ANNA, BRUNO], [ANNA, BRUNO]), undefined);
	assert.equal(trovaCodice(['qualsiasi cosa'], ['']), undefined);
});

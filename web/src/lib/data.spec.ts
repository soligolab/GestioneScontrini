import { describe, expect, it, vi } from 'vitest';

vi.mock('./pb.js', () => ({ pb: {} }));
const { coloreDa, ePdf, nomeLeggibile } = await import('./data');

describe('file delle ricevute', () => {
	it('toglie il suffisso aggiunto da PocketBase', () => {
		expect(nomeLeggibile('fattura_ab12cd34ef.pdf')).toBe('fattura.pdf');
		expect(nomeLeggibile('scontrino_2026_ab12cd34ef.jpg')).toBe('scontrino_2026.jpg');
		expect(nomeLeggibile('senza-suffisso.png')).toBe('senza-suffisso.png');
	});
	it('riconosce i PDF', () => {
		expect(ePdf('A_ab12cd34ef.PDF')).toBe(true);
		expect(ePdf('foto.jpg')).toBe(false);
	});
});

describe('coloreDa', () => {
	it('è stabile e in formato esadecimale', () => {
		expect(coloreDa('Spesa')).toBe(coloreDa('Spesa'));
		expect(coloreDa('Spesa')).toMatch(/^#[0-9a-f]{6}$/);
	});
});

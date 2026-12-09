/// <reference path="../pb_data/types.d.ts" />

// Controlli che lo schema da solo non sa fare, validi per ogni salvataggio (app, pannello, importazione).

// un movimento dell'estratto significa una cosa sola: una spesa, un'entrata o un passaggio
onRecordValidate((e) => {
	const collegati = ['spesa', 'entrata', 'trasferimento'].filter((c) => e.record.getString(c));
	if (collegati.length > 1)
		throw new ValidationError('spesa', 'un movimento va collegato a una sola spesa, entrata o passaggio');
	e.next();
}, 'movimenti');

// un passaggio va da un fondo a un altro
onRecordValidate((e) => {
	if (e.record.getString('da') === e.record.getString('a'))
		throw new ValidationError('a', 'il passaggio deve andare verso un altro fondo');
	e.next();
}, 'trasferimenti');

// una carta si paga da un altro fondo
onRecordValidate((e) => {
	if (e.record.getString('paga_da') && e.record.getString('paga_da') === e.record.id)
		throw new ValidationError('paga_da', 'un fondo non può pagarsi da solo');
	e.next();
}, 'fondi');

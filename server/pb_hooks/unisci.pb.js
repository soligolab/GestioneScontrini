/// <reference path="../pb_data/types.d.ts" />

// Un passaggio tra i due fondi uniti diventerebbe dal fondo a se stesso: l'unione si rifiuta (400).
// POST /api/gs/unisci  { tipo: "esercenti" | "categorie" | "persone" | "fondi", da: id, a: id }
//
// Unisce due doppioni: tutto ciò che punta a "da" passa ad "a", poi "da" viene eliminato. Tutto in una
// sola transazione: o riesce per intero o non cambia nulla. Sta sul server perché deve aggiornare anche
// gli account degli altri familiari (users.persona), che dal browser ognuno può modificare solo per sé.
// Risponde { spese: N } con il numero di spese spostate.
//
// Nota: nella JSVM di PocketBase ogni handler gira isolato, quindi la configurazione sta qui dentro.
routerAdd(
	'POST',
	'/api/gs/unisci',
	(e) => {
		// per ogni tipo: i campi relazione da spostare, e i campi di "da" da copiare su "a" se lì mancano
		const TIPI = {
			esercenti: {
				riferimenti: [['spese', 'esercente']],
				completa: ['piva', 'categoria_predefinita']
			},
			categorie: {
				riferimenti: [
					['spese', 'categoria'],
					['esercenti', 'categoria_predefinita']
				],
				completa: ['colore', 'icona']
			},
			persone: {
				riferimenti: [
					['spese', 'persona'],
					['users', 'persona'],
					['fondi', 'persona'],
					['entrate', 'persona']
				],
				completa: ['colore']
			},
			fondi: {
				riferimenti: [
					['spese', 'fondo'],
					['movimenti', 'fondo'],
					['entrate', 'fondo'],
					['trasferimenti', 'da'],
					['trasferimenti', 'a'],
					['estratti', 'fondo'],
					['fondi', 'paga_da']
				],
				completa: ['colore', 'persona', 'tipo', 'numero', 'paga_da']
			}
		};

		const body = e.requestInfo().body || {};
		const tipo = String(body.tipo || '');
		const da = String(body.da || '');
		const a = String(body.a || '');
		const regole = TIPI[tipo];
		if (!regole) throw new BadRequestError('tipo non valido');
		if (!da || !a || da === a) throw new BadRequestError('servono due voci diverse');

		let spese = 0;
		e.app.runInTransaction((tx) => {
			const origine = tx.findRecordById(tipo, da);
			const destinazione = tx.findRecordById(tipo, a);

			for (const [collezione, campo] of regole.riferimenti) {
				const record = tx.findRecordsByFilter(collezione, `${campo} = {:da}`, '', 0, 0, { da });
				for (const r of record) {
					r.set(campo, a);
					tx.save(r);
				}
				if (collezione === 'spese') spese += record.length;
			}

			let cambiata = false;
			for (const campo of regole.completa) {
				if (!destinazione.getString(campo) && origine.getString(campo)) {
					destinazione.set(campo, origine.get(campo));
					cambiata = true;
				}
			}
			if (cambiata) tx.save(destinazione);

			// una carta che si pagava dal doppione ora si pagherebbe da sola
			if (tipo === 'fondi' && destinazione.getString('paga_da') === a) {
				destinazione.set('paga_da', '');
				tx.save(destinazione);
			}
			tx.delete(origine);
		});

		return e.json(200, { spese });
	},
	$apis.requireAuth('users')
);

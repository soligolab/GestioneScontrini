/// <reference path="../pb_data/types.d.ts" />

// Fondi: da dove escono i soldi di una spesa (conto corrente, buoni e welfare aziendale, contanti) e, più
// avanti, dove arrivano le entrate. La carta di credito non è un fondo: si paga dal conto a cui è collegata.
// Facoltativo: le spese vecchie non ce l'hanno.

const AUTH = "@request.auth.collectionName = 'users'";

migrate(
	(app) => {
		const persone = app.findCollectionByNameOrId('persone');
		const fondi = new Collection({
			type: 'base',
			name: 'fondi',
			listRule: AUTH,
			viewRule: AUTH,
			createRule: AUTH,
			updateRule: AUTH,
			deleteRule: AUTH,
			fields: [
				{ name: 'nome', type: 'text', required: true, max: 60, presentable: true },
				{ name: 'colore', type: 'text', pattern: '^#[0-9a-fA-F]{6}$' },
				// l'intestatario; vuoto = di tutta la famiglia
				{ name: 'persona', type: 'relation', collectionId: persone.id, maxSelect: 1 },
				{ name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
				{ name: 'updated', type: 'autodate', onCreate: true, onUpdate: true }
			],
			indexes: ['CREATE UNIQUE INDEX idx_fondi_nome ON fondi (nome COLLATE NOCASE)']
		});
		app.save(fondi);

		const spese = app.findCollectionByNameOrId('spese');
		spese.fields.add(new RelationField({ name: 'fondo', collectionId: fondi.id, maxSelect: 1 }));
		spese.addIndex('idx_spese_fondo', false, 'fondo', '');
		app.save(spese);
	},
	(app) => {
		const spese = app.findCollectionByNameOrId('spese');
		spese.removeIndex('idx_spese_fondo');
		spese.fields.removeByName('fondo');
		app.save(spese);
		app.delete(app.findCollectionByNameOrId('fondi'));
	}
);

/// <reference path="../pb_data/types.d.ts" />

// Schema iniziale della v2: persone, categorie, esercenti, spese.
// Tutti gli utenti autenticati (account della famiglia) vedono e modificano tutto; la registrazione
// pubblica è chiusa: gli account si creano dal pannello /_/ .

const AUTH = "@request.auth.collectionName = 'users'";
const COLORE = '^#[0-9a-fA-F]{6}$';

const regoleComuni = {
	listRule: AUTH,
	viewRule: AUTH,
	createRule: AUTH,
	updateRule: AUTH,
	deleteRule: AUTH
};

const dateAutomatiche = [
	{ name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
	{ name: 'updated', type: 'autodate', onCreate: true, onUpdate: true }
];

migrate(
	(app) => {
		// --- users: niente registrazione pubblica, lingua preferita ---
		const users = app.findCollectionByNameOrId('users');
		users.createRule = null;
		users.fields.add(
			new SelectField({ name: 'lingua', values: ['it', 'en', 'es', 'fr'], maxSelect: 1 })
		);
		app.save(users);

		// --- persone: a chi è attribuita la spesa (familiari, "Famiglia") ---
		const persone = new Collection({
			type: 'base',
			name: 'persone',
			...regoleComuni,
			fields: [
				{ name: 'nome', type: 'text', required: true, max: 60, presentable: true },
				{ name: 'colore', type: 'text', pattern: COLORE },
				{ name: 'attiva', type: 'bool' },
				...dateAutomatiche
			],
			indexes: ['CREATE UNIQUE INDEX idx_persone_nome ON persone (nome COLLATE NOCASE)']
		});
		app.save(persone);

		// --- categorie: tipo di spesa (Spesa, Farmacia, Personale, Regali…) ---
		const categorie = new Collection({
			type: 'base',
			name: 'categorie',
			...regoleComuni,
			fields: [
				{ name: 'nome', type: 'text', required: true, max: 60, presentable: true },
				{ name: 'colore', type: 'text', pattern: COLORE },
				{ name: 'icona', type: 'text', max: 40 },
				...dateAutomatiche
			],
			indexes: ['CREATE UNIQUE INDEX idx_categorie_nome ON categorie (nome COLLATE NOCASE)']
		});
		app.save(categorie);

		// --- esercenti: negozi; la P.IVA aiuta a riconoscerli dal testo dello scontrino ---
		const esercenti = new Collection({
			type: 'base',
			name: 'esercenti',
			...regoleComuni,
			fields: [
				{ name: 'nome', type: 'text', required: true, max: 120, presentable: true },
				{ name: 'piva', type: 'text', pattern: '^[0-9]{11}$' },
				{
					name: 'categoria_predefinita',
					type: 'relation',
					collectionId: categorie.id,
					maxSelect: 1
				},
				...dateAutomatiche
			],
			indexes: [
				'CREATE UNIQUE INDEX idx_esercenti_nome ON esercenti (nome COLLATE NOCASE)',
				"CREATE INDEX idx_esercenti_piva ON esercenti (piva) WHERE piva != ''"
			]
		});
		app.save(esercenti);

		// --- spese ---
		const users_id = users.id;
		const spese = new Collection({
			type: 'base',
			name: 'spese',
			listRule: AUTH,
			viewRule: AUTH,
			// chi inserisce deve indicare se stesso; inserita_da non si può cambiare dopo
			createRule: `${AUTH} && @request.body.inserita_da = @request.auth.id`,
			updateRule: `${AUTH} && (@request.body.inserita_da:isset = false || @request.body.inserita_da = inserita_da)`,
			deleteRule: AUTH,
			fields: [
				{ name: 'data', type: 'date', required: true },
				// centesimi interi; "required" in PocketBase significa anche "diverso da zero"
				{ name: 'importo_cent', type: 'number', required: true, onlyInt: true },
				{
					name: 'persona',
					type: 'relation',
					collectionId: persone.id,
					maxSelect: 1,
					required: true
				},
				{ name: 'categoria', type: 'relation', collectionId: categorie.id, maxSelect: 1 },
				{
					name: 'esercente',
					type: 'relation',
					collectionId: esercenti.id,
					maxSelect: 1,
					required: true
				},
				{ name: 'descrizione', type: 'text', max: 2000 },
				{
					name: 'ricevute',
					type: 'file',
					maxSelect: 10,
					maxSize: 15 * 1024 * 1024,
					mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'],
					thumbs: ['120x120', '600x0'],
					// i file si scaricano solo con un token temporaneo di un utente autenticato
					protected: true
				},
				{ name: 'testo_ocr', type: 'text', max: 50000, hidden: false },
				{ name: 'inserita_da', type: 'relation', collectionId: users_id, maxSelect: 1 },
				...dateAutomatiche
			],
			indexes: [
				'CREATE INDEX idx_spese_data ON spese (data)',
				'CREATE INDEX idx_spese_esercente ON spese (esercente)',
				'CREATE INDEX idx_spese_persona ON spese (persona)',
				'CREATE INDEX idx_spese_categoria ON spese (categoria)'
			]
		});
		app.save(spese);
	},
	(app) => {
		for (const nome of ['spese', 'esercenti', 'categorie', 'persone']) {
			app.delete(app.findCollectionByNameOrId(nome));
		}
		const users = app.findCollectionByNameOrId('users');
		users.fields.removeByName('lingua');
		users.createRule = '';
		app.save(users);
	}
);

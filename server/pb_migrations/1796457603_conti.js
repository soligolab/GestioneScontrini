/// <reference path="../pb_data/types.d.ts" />

// Conti, carte, entrate e passaggi tra fondi.
//
// I movimenti sono quello che dice la banca (una riga di un estratto); spese, entrate e passaggi sono quello che
// significa. Ogni movimento, una volta sistemato, punta a uno solo di questi: così una spesa sa se ha un riscontro
// nell'estratto conto. Una carta di credito è un fondo che si paga da un conto: l'addebito mensile è un passaggio.

const AUTH = "@request.auth.collectionName = 'users'";
const REGOLE = { listRule: AUTH, viewRule: AUTH, createRule: AUTH, updateRule: AUTH, deleteRule: AUTH };
const dateAutomatiche = [
	{ name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
	{ name: 'updated', type: 'autodate', onCreate: true, onUpdate: true }
];

migrate(
	(app) => {
		const fondi = app.findCollectionByNameOrId('fondi');
		const spese = app.findCollectionByNameOrId('spese');
		const persone = app.findCollectionByNameOrId('persone');
		const users = app.findCollectionByNameOrId('users');
		const fondo = (name, required = true) => ({
			name,
			type: 'relation',
			collectionId: fondi.id,
			maxSelect: 1,
			required
		});

		fondi.fields.add(
			new SelectField({ name: 'tipo', values: ['conto', 'carta', 'contanti', 'buoni'], maxSelect: 1 })
		);
		// per una carta: il conto da cui si paga
		fondi.fields.add(new RelationField(fondo('paga_da', false)));
		// ultime cifre del conto o della carta, per riconoscere estratti e addebiti
		fondi.fields.add(new TextField({ name: 'numero', pattern: '^[0-9]{3,4}$' }));
		fondi.fields.add(new NumberField({ name: 'saldo_iniziale_cent', onlyInt: true }));
		fondi.fields.add(new DateField({ name: 'saldo_iniziale_data' }));
		app.save(fondi);

		const estratti = new Collection({
			type: 'base',
			name: 'estratti',
			...REGOLE,
			fields: [
				fondo('fondo'),
				{ name: 'dal', type: 'date', required: true },
				{ name: 'al', type: 'date', required: true },
				{ name: 'saldo_iniziale_cent', type: 'number', onlyInt: true },
				{ name: 'saldo_finale_cent', type: 'number', onlyInt: true },
				{
					name: 'documenti',
					type: 'file',
					maxSelect: 10,
					maxSize: 15 * 1024 * 1024,
					mimeTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
					protected: true
				},
				// impronta del documento: lo stesso estratto non entra due volte
				{ name: 'chiave', type: 'text', required: true, max: 64 },
				...dateAutomatiche
			],
			indexes: [
				'CREATE UNIQUE INDEX idx_estratti_chiave ON estratti (chiave)',
				'CREATE INDEX idx_estratti_fondo ON estratti (fondo, al)'
			]
		});
		app.save(estratti);

		const entrate = new Collection({
			type: 'base',
			name: 'entrate',
			...REGOLE,
			// come per le spese: chi inserisce indica se stesso e non si cambia dopo
			createRule: `${AUTH} && @request.body.inserita_da = @request.auth.id`,
			updateRule: `${AUTH} && (@request.body.inserita_da:isset = false || @request.body.inserita_da = inserita_da)`,
			fields: [
				{ name: 'data', type: 'date', required: true },
				{ name: 'importo_cent', type: 'number', required: true, onlyInt: true, min: 1 },
				fondo('fondo'),
				// chi ha portato i soldi
				{ name: 'persona', type: 'relation', collectionId: persone.id, maxSelect: 1 },
				// Stipendio, Welfare, Rimborso…
				{ name: 'fonte', type: 'text', max: 60 },
				{ name: 'descrizione', type: 'text', max: 2000 },
				{ name: 'inserita_da', type: 'relation', collectionId: users.id, maxSelect: 1 },
				...dateAutomatiche
			],
			indexes: [
				'CREATE INDEX idx_entrate_data ON entrate (data)',
				'CREATE INDEX idx_entrate_fondo ON entrate (fondo)'
			]
		});
		app.save(entrate);

		const trasferimenti = new Collection({
			type: 'base',
			name: 'trasferimenti',
			...REGOLE,
			fields: [
				{ name: 'data', type: 'date', required: true },
				{ name: 'importo_cent', type: 'number', required: true, onlyInt: true, min: 1 },
				fondo('da'),
				fondo('a'),
				{ name: 'descrizione', type: 'text', max: 2000 },
				...dateAutomatiche
			],
			indexes: [
				'CREATE INDEX idx_trasferimenti_data ON trasferimenti (data)',
				'CREATE INDEX idx_trasferimenti_da ON trasferimenti (da)',
				'CREATE INDEX idx_trasferimenti_a ON trasferimenti (a)'
			]
		});
		app.save(trasferimenti);

		const collegato = (name, collectionId) => ({ name, type: 'relation', collectionId, maxSelect: 1 });
		const movimenti = new Collection({
			type: 'base',
			name: 'movimenti',
			...REGOLE,
			fields: [
				fondo('fondo'),
				{
					name: 'estratto',
					type: 'relation',
					collectionId: estratti.id,
					maxSelect: 1,
					required: true,
					cascadeDelete: true
				},
				{ name: 'data', type: 'date', required: true },
				// l'ora dell'acquisto, quando la banca la scrive: serve ad abbinare lo scontrino
				{ name: 'ora', type: 'text', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' },
				// con il segno: negativo = soldi usciti
				{ name: 'importo_cent', type: 'number', required: true, onlyInt: true },
				{ name: 'descrizione', type: 'text', max: 2000 },
				{ name: 'chiave', type: 'text', required: true, max: 64 },
				// uno solo dei tre (controllato in pb_hooks/conti.pb.js)
				collegato('spesa', spese.id),
				collegato('entrata', entrate.id),
				collegato('trasferimento', trasferimenti.id),
				...dateAutomatiche
			],
			indexes: [
				'CREATE UNIQUE INDEX idx_movimenti_chiave ON movimenti (chiave)',
				'CREATE INDEX idx_movimenti_fondo ON movimenti (fondo, data)',
				'CREATE INDEX idx_movimenti_estratto ON movimenti (estratto)',
				"CREATE INDEX idx_movimenti_spesa ON movimenti (spesa) WHERE spesa != ''",
				"CREATE INDEX idx_movimenti_entrata ON movimenti (entrata) WHERE entrata != ''",
				"CREATE INDEX idx_movimenti_trasferimento ON movimenti (trasferimento) WHERE trasferimento != ''"
			]
		});
		app.save(movimenti);
	},
	(app) => {
		for (const nome of ['movimenti', 'trasferimenti', 'entrate', 'estratti'])
			app.delete(app.findCollectionByNameOrId(nome));
		const fondi = app.findCollectionByNameOrId('fondi');
		for (const campo of ['tipo', 'paga_da', 'numero', 'saldo_iniziale_cent', 'saldo_iniziale_data'])
			fondi.fields.removeByName(campo);
		app.save(fondi);
	}
);

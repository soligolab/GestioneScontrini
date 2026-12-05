/// <reference path="../pb_data/types.d.ts" />

// Database condiviso dalla famiglia: ogni familiare ha il suo account, vede gli altri account (nome,
// non l'email, che resta nascosta) e indica quale "persona" è, così il modulo la propone già scelta.

const AUTH = "@request.auth.collectionName = 'users'";

migrate(
	(app) => {
		const users = app.findCollectionByNameOrId('users');
		const persone = app.findCollectionByNameOrId('persone');
		users.listRule = AUTH;
		users.viewRule = AUTH;
		users.fields.add(
			new RelationField({ name: 'persona', collectionId: persone.id, maxSelect: 1 })
		);
		app.save(users);
	},
	(app) => {
		const users = app.findCollectionByNameOrId('users');
		users.fields.removeByName('persona');
		users.listRule = 'id = @request.auth.id';
		users.viewRule = 'id = @request.auth.id';
		app.save(users);
	}
);

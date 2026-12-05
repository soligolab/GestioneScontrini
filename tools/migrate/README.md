# Migrazione dei dati dalla v1

Importa le spese della vecchia app Flask (tabella `expenses` di `expenses.db`) in PocketBase.
Serve Node 24 (legge SQLite con `node:sqlite`, nessuna dipendenza da installare).

1. Copia il database e le ricevute in `tools/migrate/data/` (ignorata da git). Si lavora **sempre su una
   copia**, mai sul file in produzione.
2. `node tools/migrate/importa-v1.ts bozza` scrive `mapping.local.json` (ignorato da git): come il vecchio
   campo "familiare" diventa persona + categoria e quali esercenti scritti in modi diversi vengono uniti.
   Va riletto e corretto a mano.
3. Con PocketBase acceso e un superuser (`PB_ADMIN_EMAIL`, `PB_ADMIN_PASSWORD`, `PB_URL`):
   `node tools/migrate/importa-v1.ts importa`. Accetta solo un database senza spese e alla fine verifica che
   numero di spese, somma degli importi e ricevute coincidano con la v1 (`verifica` la ripete).

Prove della logica, con dati inventati: `node --test "tools/migrate/*.test.ts"`.

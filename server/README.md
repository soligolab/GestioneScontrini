# Server (PocketBase)

```bash
./fetch-pocketbase.sh                 # scarica il binario nella versione fissata (verifica SHA256)
./dev.sh                              # avvia su http://127.0.0.1:8090, pannello di amministrazione su /_/
node --test "tests/*.test.mjs"        # test delle regole e delle route su un PocketBase temporaneo
```

- `pb_migrations/`: lo schema del database, versionato. Le migrazioni si applicano da sole all'avvio.
- `pb_hooks/`: route lato server in JavaScript (vedi sotto). Con `dev.sh` si ricaricano da sole.
- `pb_data/` (dati) e il binario `pocketbase` non sono nel repo.

Al primo avvio crea l'amministratore con `./pocketbase superuser upsert <email> <password> --dir pb_data`,
poi gli account della famiglia dal pannello (collezione `users`): la registrazione pubblica è chiusa.

## Schema

| Collezione | Campi principali |
|---|---|
| `users` | un account per familiare: `name`, `lingua`, `persona` (chi è, proposta nel modulo) |
| `persone` | `nome`, `colore`, `attiva` |
| `categorie` | `nome`, `colore`, `icona` |
| `esercenti` | `nome`, `piva`, `categoria_predefinita` |
| `fondi` | `nome`, `colore`, `persona` (intestatario, vuoto = di tutti): da dove escono i soldi |
| `spese` | `data`, `importo_cent` (intero), `persona`, `categoria`, `esercente`, `fondo` (facoltativo), `descrizione`, `ricevute` (file protetti), `testo_ocr`, `inserita_da` |

Il database è uno solo, condiviso da tutta la famiglia, dal telefono e dal PC. Tutti gli utenti autenticati
vedono e modificano i dati di famiglia e vedono i nomi degli altri account (le email restano nascoste);
ognuno modifica solo il proprio account. `inserita_da` deve essere chi inserisce la spesa e non si può
cambiare dopo.

## Route in `pb_hooks/`

| Route | Cosa fa |
|---|---|
| `POST /api/gs/unisci` `{ tipo, da, a }` | unisce due doppioni (`tipo`: `esercenti`, `categorie`, `persone` o `fondi`): sposta su `a` tutto ciò che punta a `da` (spese, categoria predefinita degli esercenti, persona degli account), copia su `a` i dati che mancano (P.IVA, colore…) ed elimina `da`. Una sola transazione; solo per utenti autenticati. |

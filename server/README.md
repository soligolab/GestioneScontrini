# Server (PocketBase)

```bash
./fetch-pocketbase.sh                 # scarica il binario nella versione fissata (verifica SHA256)
./dev.sh                              # avvia su http://127.0.0.1:8090, pannello di amministrazione su /_/
node --test "tests/*.test.mjs"        # test delle regole di accesso su un PocketBase temporaneo
```

- `pb_migrations/`: lo schema del database, versionato. Le migrazioni si applicano da sole all'avvio.
- `pb_hooks/`: eventuale logica lato server in JavaScript.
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
| `spese` | `data`, `importo_cent` (intero), `persona`, `categoria`, `esercente`, `descrizione`, `ricevute` (file protetti), `testo_ocr`, `inserita_da` |

Il database è uno solo, condiviso da tutta la famiglia, dal telefono e dal PC. Tutti gli utenti autenticati
vedono e modificano i dati di famiglia e vedono i nomi degli altri account (le email restano nascoste);
ognuno modifica solo il proprio account. `inserita_da` deve essere chi inserisce la spesa e non si può
cambiare dopo.

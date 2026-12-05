# Gestione Spese

Applicazione per le spese di casa: inserimento delle spese con foto o PDF dello scontrino, lettura
automatica dello scontrino (OCR) dal telefono, riepiloghi con grafici, analisi con filtri, export PDF/CSV.

> **Stato: in riscrittura (ramo `v2`).** La prima versione, una app Flask del 2024, è conservata nel tag
> [`v1-flask`](../../tree/v1-flask).

## Architettura

| Parte | Tecnologia | Cartella |
|---|---|---|
| Server | [PocketBase](https://pocketbase.io) (SQLite, login, file, API REST) | `server/` |
| Interfaccia web | SvelteKit (SPA statica servita da PocketBase), TypeScript, Tailwind | `web/` |
| App Android | Capacitor (stessa interfaccia web) + plugin nativo per OCR (ML Kit), PDF e "Condividi con" | `web/android/`, `web/android-plugin/` |
| Migrazione dati v1 | script Node/TypeScript | `tools/migrate/` |
| Esempi di installazione | unit systemd | `deploy/` |

L'OCR avviene sul telefono: le immagini degli scontrini non vengono inviate a servizi esterni.

## Dati e configurazione

Il repository è pubblico: database, ricevute, indirizzi e password non vanno mai committati. La
configurazione locale sta in file `.env` o `*.local.json`, ignorati da git.

## Licenza

GPLv3.

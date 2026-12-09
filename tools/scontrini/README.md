# Scontrini e documenti da fotografie (solo in locale)

Dalle foto del telefono ai dati delle spese, con un controllo a mano. Le foto vere **non entrano mai nel
repo**, che è pubblico: stanno in due cartelle qualsiasi fuori da qui, `<arrivo>` (dove le salva il telefono)
e `<archivio>`.

```
node tools/scontrini/leggi.ts <arrivo> <archivio>    legge le foto e sposta gli originali in <archivio>/foto;
                                                     le liste movimenti dei conti (PDF) vanno in <archivio>/conti
node tools/scontrini/documenti.ts <archivio>         divide le foto in documenti e dice quali campi ha trovato
node tools/scontrini/verifica.ts <archivio>          pagina locale: foto accanto ai campi, da confermare
node tools/scontrini/importa.ts <archivio>           dice cosa entrerebbe nel database (con --scrivi lo fa)
node --test "tools/scontrini/*.test.ts"              prove, con orari inventati
```

- Ogni foto viene girata nel verso giusto e letta in più modi; il parser (`web/src/lib/receipt-parser.ts`)
  confronta le letture e segna come sicuri solo i valori su cui concordano.
- Le foto scattate entro 15 secondi l'una dall'altra stanno insieme, poi si dividono guardando il contenuto:
  una foto con la sua intestazione comincia un documento nuovo.
- Estratti conto della carta: un movimento per acquisto. La somma e il numero scritti dalla banca dicono se
  sono stati letti tutti.
- L'intestatario di un estratto conto si ricava dalle ultime 4 cifre della carta (o del conto): la pagina
  propone la persona dal nome stampato e si conferma una volta sola per carta.
- Spese confermate con stessa data e stesso importo, tra loro o con una già nel database: la pagina chiede se
  sono la stessa spesa, non decide da sola.
- Negozio, categoria, persona e fondo si confermano una volta per negozio, con eccezioni per le singole spese.
  La categoria è proposta dalle regole in `<archivio>/regole.json` o, se mancano, quando per quel negozio se
  n'è sempre usata una; una categoria nuova va confermata. Le spese nuove di un negozio già confermato si
  richiedono.
- `regole.json` (facoltativo, scritto a mano): `{ "proposte": [["forno|pane", "Alimentari"]], "dismesse":
  ["Vecchia categoria"], "occasioni": [], "passaggi": "^prelievo" }`. Le spese già nel database senza categoria o con una
  categoria dismessa si ricatalogano nella stessa pagina; i passaggi tra fondi restano fuori.
- Se nell'estratto conto il nome cambia a ogni acquisto (codici d'ordine), `"negozi": [["^mercato", "Mercato Online"]]`
  riunisce quei movimenti in una domanda sola.
- Sempre in `regole.json`, `"codici": { "<codice fiscale>": { "persona": "Anna", "fondo": "Conto di Anna" } }`: sui
  documenti con quel codice la pagina propone persona e fondo. I codici veri non vanno mai nel repo.
- `verifica.ts` scrive solo in `<archivio>` (`verificati.json`, `intestatari.json`,
  `fondi-carte.json`, `doppioni.json`, `negozi.json`, `eccezioni.json`): nel database non entra nulla.
- `importa.ts --scrivi` fa un backup di PocketBase, poi crea le spese a cui non manca nessuna risposta e cambia la
  categoria di quelle vecchie; toglie le categorie dismesse rimaste vuote. Si può ripetere: ogni spesa ha un id
  ricavato dal documento, quindi non entra due volte, e le correzioni fatte nell'app restano. Una spesa importata e poi
  eliminata nell'app rientrerebbe: nella pagina va segnata "Non è una spesa".
- Con gli scontrini e le fatture entrano le foto (raddrizzate, senza posizione GPS) e il testo per la ricerca. Per i
  movimenti della carta entra solo la riga: la foto dell'estratto conto resta nell'archivio.
- Le foto vanno trasferite come file originali: le app di messaggistica tolgono l'orario dello scatto.

Servono `exiftool`, ImageMagick e Tesseract con la lingua italiana.

Le foto e il testo grezzo restano sul PC: non vanno dati nemmeno a un assistente IA in cloud. Si guardano
solo i risultati anonimizzati. `web/src/lib/scontrino-testo.ts` ricava due testi:

- `testoPerRicerca`: negozio, prodotti, totali, numero del documento; senza codice fiscale, carta, tessera,
  codice lotteria e cassiere. Si salva con la spesa (`testo_ocr`) e resta in casa.
- `datiPerIA`: solo il nome del negozio e quelli dei prodotti; nessun prodotto per le spese sanitarie.

Nel repo finiscono solo scontrini **sintetici**, scritti a mano imitando la struttura di quelli veri
(nomi, indirizzi, P.IVA e importi inventati), nei test in `web/src/lib/`.

# Scontrini di prova (solo in locale)

Le foto vere degli scontrini servono a mettere a punto il parser (`web/src/lib/receipt-parser.ts`), ma
**non entrano mai nel repo**, che è pubblico. Stanno tutte insieme in una cartella qualsiasi fuori dal repo
(`foto/` e `testo/` qui dentro sono comunque ignorate da git), così come escono dal telefono.

```
node tools/scontrini/leggi.ts <cartella delle foto> gruppi   mostra come divide le foto
node tools/scontrini/leggi.ts <cartella delle foto>          le legge e scrive testo/<scontrino>/1.txt, 2.txt…
node --test "tools/scontrini/*.test.ts"                      prove, con orari inventati
```

Le foto si dividono da sole in scontrini con l'orario dello scatto (EXIF, o il nome del file): fino a 15
secondi dalla foto precedente è lo stesso scontrino, oltre ne comincia un altro (`PAUSA=20` per cambiare).
Per uno scontrino lungo ogni foto riprende le ultime righe della precedente. Le foto vanno trasferite come
file originali: le app di messaggistica tolgono l'orario.

Servono `exiftool`, ImageMagick e Tesseract con la lingua italiana.

Le foto e il testo grezzo restano sul PC: non vanno dati nemmeno a un assistente IA in cloud. Si guardano
solo i risultati anonimizzati. `web/src/lib/scontrino-testo.ts` ricava due testi:

- `testoPerRicerca`: negozio, prodotti, totali, numero del documento; senza codice fiscale, carta, tessera,
  codice lotteria e cassiere. Si salva con la spesa (`testo_ocr`) e resta in casa.
- `datiPerIA`: solo il nome del negozio e quelli dei prodotti; nessun prodotto per le spese sanitarie.

Nel repo finiscono solo scontrini **sintetici**, scritti a mano imitando la struttura di quelli veri
(nomi, indirizzi, P.IVA e importi inventati), nei test in `web/src/lib/`.

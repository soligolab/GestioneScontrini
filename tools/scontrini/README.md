# Scontrini di prova (solo in locale)

Le foto vere degli scontrini servono a mettere a punto il parser (`web/src/lib/receipt-parser.ts`), ma
**non entrano mai nel repo**, che è pubblico: `foto/` e `testo/` sono ignorate da git.

```
foto/
  2026-11-20-supermercato/      una cartella per scontrino (nome libero)
    1.jpg                       le foto in ordine: uno scontrino lungo può averne più d'una,
    2.jpg                       meglio se ogni foto riprende le ultime righe della precedente
    atteso.json                 i valori giusti, scritti a mano: { "data": "2026-11-20", "totale": "23,45", "piva": "…", "esercente": "…" }
testo/                          il testo riconosciuto dall'OCR, generato dalle foto
```

Le foto e il testo grezzo restano sul PC: non vanno dati nemmeno a un assistente IA in cloud. Si guardano
solo i risultati anonimizzati. `web/src/lib/scontrino-testo.ts` ricava due testi:

- `testoPerRicerca`: negozio, prodotti, totali, numero del documento; senza codice fiscale, carta, tessera,
  codice lotteria e cassiere. Si salva con la spesa (`testo_ocr`) e resta in casa.
- `datiPerIA`: solo il nome del negozio e quelli dei prodotti; nessun prodotto per le spese sanitarie.

Nel repo finiscono solo scontrini **sintetici**, scritti a mano imitando la struttura di quelli veri
(nomi, indirizzi, P.IVA e importi inventati), nei test in `web/src/lib/`.

# Scontrini di prova (solo in locale)

Le foto vere degli scontrini servono a mettere a punto il parser (`web/src/lib/receipt-parser.ts`), ma
**non entrano mai nel repo**, che è pubblico: `foto/` e `testo/` sono ignorate da git.

```
foto/
  2026-11-20-supermercato/      una cartella per scontrino (nome libero)
    1.jpg                       le foto in ordine: uno scontrino lungo può averne più d'una,
    2.jpg                       meglio se ogni foto riprende le ultime righe della precedente
    atteso.json                 facoltativo: { "data": "2026-11-20", "totale": "23,45", "piva": "…", "esercente": "…" }
testo/                          il testo riconosciuto dall'OCR, generato dalle foto
```

Nel repo finiscono solo scontrini **sintetici**, scritti a mano imitando la struttura di quelli veri
(nomi, indirizzi, P.IVA e importi inventati), in `web/src/lib/receipt-parser.spec.ts`.

// Struttura e testo di un PDF a pezzi, con PDFKit (già in macOS): nessuna libreria da installare.
// Uso: osascript -l JavaScript strumenti/pdf-indice.js <file.pdf> info
//      osascript -l JavaScript strumenti/pdf-indice.js <file.pdf> testo <da> <a>      (pagine da 1, estremi compresi)
// info  → {"pagine": N, "segnalibri": [{"t": titolo, "p": pagina da 1 o null, "l": livello da 0}, …]}
// testo → {"pagine": ["testo della pagina da", …]}
// errore → {"errore": "protetto" | "illeggibile"}
// Lo usa pdftesto.py per gli indici dei materiali: i PDF grandi si leggono a blocchi di poche pagine, senza caricare in
// memoria tutto il testo. I segnalibri sono al massimo 400 e fino a 4 livelli.
ObjC.import('PDFKit');
function segnalibri(doc) {
  const out = [], radice = doc.outlineRoot;
  if (!radice || radice.isNil()) return out;
  function visita(nodo, livello) {
    const n = nodo.numberOfChildren;
    for (let i = 0; i < n && out.length < 400; i++) {
      const f = nodo.childAtIndex(i);
      if (!f || f.isNil()) continue;
      const lab = f.label, dest = f.destination;
      let p = null;
      if (dest && !dest.isNil()) {
        const pag = dest.page;
        if (pag && !pag.isNil()) p = Number(doc.indexForPage(pag)) + 1;
      }
      out.push({ t: lab && !lab.isNil() ? lab.js : '', p: p, l: livello });
      if (livello < 3) visita(f, livello + 1);
    }
  }
  visita(radice, 0);
  return out;
}
function run(argv) {
  const doc = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(argv[0]));
  if (!doc || doc.isNil()) return JSON.stringify({ errore: 'illeggibile' });
  if (doc.isLocked) return JSON.stringify({ errore: 'protetto' });
  const totale = Number(doc.pageCount);
  if (argv[1] === 'info') return JSON.stringify({ pagine: totale, segnalibri: segnalibri(doc) });
  const da = Math.max(1, parseInt(argv[2], 10) || 1), a = Math.min(totale, parseInt(argv[3], 10) || totale);
  const pagine = [];
  for (let i = da - 1; i < a; i++) {
    const p = doc.pageAtIndex(i), s = p && !p.isNil() ? p.string : null;
    pagine.push(s && !s.isNil() ? s.js : '');
  }
  return JSON.stringify({ pagine });
}

// Il testo di un PDF, pagina per pagina, con PDFKit (già in macOS): nessuna libreria da installare.
// Uso: osascript -l JavaScript strumenti/pdf-testo.js <file.pdf>
// Scrive un JSON: {"pagine": ["testo della pagina 1", …]} oppure {"errore": "protetto" | "illeggibile"}.
// Lo usa pdftesto.py per dare i PDF ai modelli locali di Ollama, che non li leggono da soli.
ObjC.import('PDFKit');
function run(argv) {
  const doc = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(argv[0]));
  if (!doc || doc.isNil()) return JSON.stringify({ errore: 'illeggibile' });
  if (doc.isLocked) return JSON.stringify({ errore: 'protetto' });
  const pagine = [];
  for (let i = 0; i < doc.pageCount; i++) {
    const p = doc.pageAtIndex(i), s = p && !p.isNil() ? p.string : null;
    pagine.push(s && !s.isNil() ? s.js : '');
  }
  return JSON.stringify({ pagine });
}

// ============ MINI-FRAMEWORK DELLE PROVE DEL FRONTEND ============
// Gira dentro Chrome senza interfaccia (tests/test_frontend.py), sulla copia di prova: niente Node, niente librerie.
// Ogni file *.test.js registra le sue prove con prova(nome, fn); esegui() le lancia una alla volta e raccoglie i
// risultati in window.__prove, che Python legge alla fine.
const elenco = [];
let fileCorrente = '';

export function prova(nome, fn) { elenco.push({ file: fileCorrente, nome, fn }); }

const fmt = v => { try { return JSON.stringify(v); } catch { return String(v); } };
export function uguale(a, b, msg = '') {
  if (Object.is(a, b) || fmt(a) === fmt(b)) return;
  throw new Error(`${msg ? msg + ': ' : ''}atteso ${fmt(b)}, ottenuto ${fmt(a)}`);
}
export function vicino(a, b, tol, msg = '') {
  if (!(Math.abs(a - b) <= tol)) throw new Error(`${msg ? msg + ': ' : ''}atteso ${b} ± ${tol}, ottenuto ${a}`);
}
export function vero(x, msg = 'atteso vero') { if (!x) throw new Error(msg); }
export function contiene(s, parte, msg = '') {
  if (!String(s).includes(parte)) throw new Error(`${msg ? msg + ': ' : ''}manca «${parte}» in «${String(s).slice(0, 300)}»`);
}
export function nonContiene(s, parte, msg = '') {
  if (String(s).includes(parte)) throw new Error(`${msg ? msg + ': ' : ''}non doveva esserci «${parte}» in «${String(s).slice(0, 300)}»`);
}
export function lancia(fn, re = null, msg = 'doveva dare un errore') {
  try { fn(); } catch (e) { if (re && !re.test(e.message)) throw new Error(`errore diverso: ${e.message}`); return e; }
  throw new Error(msg);
}

// HTML sicuro? Lo si mette in un <template> (niente script eseguiti) e si guardano tutti gli elementi
export function htmlSicuro(html, msg = '') {
  const t = document.createElement('template');
  t.innerHTML = html;
  for (const el of t.content.querySelectorAll('*')) {
    const tag = el.tagName.toLowerCase();
    if (['script', 'iframe', 'object', 'embed', 'form', 'base', 'meta', 'link'].includes(tag)) throw new Error(`${msg}: elemento <${tag}> nel risultato`);
    for (const a of el.attributes) {
      if (/^on/i.test(a.name)) throw new Error(`${msg}: attributo ${a.name}="${a.value}" su <${tag}>`);
      if (['href', 'src', 'xlink:href', 'action', 'formaction'].includes(a.name.toLowerCase()) && /^\s*(javascript|data|vbscript):/i.test(a.value))
        throw new Error(`${msg}: ${a.name}="${a.value}"`);
    }
  }
}

export async function esegui(files) {
  const risultati = [];
  for (const f of files) {
    fileCorrente = f;
    const prima = elenco.length;
    try { await import('./' + f); } catch (e) {
      risultati.push({ file: f, nome: '(caricamento del file)', ok: false, errore: String(e && e.stack || e) });
      continue;
    }
    for (const p of elenco.slice(prima)) {
      try { await p.fn(); risultati.push({ file: f, nome: p.nome, ok: true }); }
      catch (e) { risultati.push({ file: f, nome: p.nome, ok: false, errore: String(e && e.message || e) }); }
    }
  }
  return risultati;
}

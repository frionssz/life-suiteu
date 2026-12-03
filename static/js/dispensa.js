// ============ DISPENSE IN PDF DEL TUTOR ============
// Il tutor scrive la dispensa dentro <dispensa titolo="…">…</dispensa> (vedi DOCS_PROTOCOL in ai.py).
// Nella chat compare come una scheda; quando la risposta è finita il testo diventa HTML (formule KaTeX, grafici e
// disegni trasformati in immagini) e il server lo fa stampare in PDF da Chrome, salvandolo tra i materiali dell'esame
// con origin "tutor" (riquadro "Creati dal tutor"). source_key lega il PDF al messaggio: non viene rifatto due volte.
import { S, api, changed, onChange, convAperte } from './store.js';
import { esc, I, md, toast, fmtSize } from './util.js';
import { printFigure, hydrate } from './visual.js';

const OPEN = /<dispensa\b([^>]*)>/i, CLOSE = /<\/dispensa\s*>/i;

// separa la risposta in: testo prima, dispensa, testo dopo. null se non c'è nessuna dispensa
export function splitDoc(text) {
  let o = OPEN.exec(text), partial = false;
  if (!o) {
    // durante la scrittura il tag può essere arrivato solo a metà ("<dispen", "<dispensa titolo=\"Deriv")
    const tail = /<[a-z]{3,}$/i.exec(text) || /<dispensa\b[^>]*$/i.exec(text);
    if (!tail || !('<dispensa'.startsWith(tail[0].toLowerCase()) || /^<dispensa\b/i.test(tail[0]))) return null;
    o = { index: tail.index, 0: tail[0], 1: tail[0].slice(9) };
    partial = true;
  }
  const rest = partial ? '' : text.slice(o.index + o[0].length);
  const c = CLOSE.exec(rest);
  const t = /titolo\s*=\s*"([^"]*)"?|titolo\s*=\s*'([^']*)'?/i.exec(o[1] || '');
  let title = (t?.[1] ?? t?.[2] ?? '').trim();
  let body = (c ? rest.slice(0, c.index) : rest).replace(/^\s*\n/, '').trimEnd();
  // il titolo ripetuto come primo # non serve (è già in copertina); senza attributo diventa il titolo
  const h = /^\s*#\s+(.+)\n/.exec(body + '\n');
  if (h && (!title || h[1].trim().toLowerCase() === title.toLowerCase())) { title = title || h[1].trim(); body = body.slice(h[0].length).replace(/^\s*\n/, ''); }
  // a volte il modello mette il blocco dentro ``` : la recinzione vuota si toglie
  const before = text.slice(0, o.index).replace(/```[a-z]*\s*$/i, '').trim();
  const after = c ? rest.slice(c.index + c[0].length).replace(/^\s*```/, '').trim() : '';
  return { before, after, title: title.replace(/\s+/g, ' ').slice(0, 140), body, closed: !!c, partial };
}

// impronta della dispensa: stessa dispensa → stesso PDF
export function docKey(doc) {
  const s = doc.title + '\n' + doc.body;
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const ch = s.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 'd' + (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

const matFor = (key, courseId) => courseId && S.materials.find(m => m.source_key === key && m.course_id === courseId);

function stats(doc) {
  const secs = (doc.body.match(/^#{1,2}\s/gm) || []).length;
  const words = (doc.body.replace(/```[\s\S]*?(```|$)/g, ' ').match(/\S+/g) || []).length;
  const figs = (doc.body.match(/^```\s*(grafico|svg|schema|disegno)\b/gim) || []).length;
  return [secs && `${secs} sezion${secs === 1 ? 'e' : 'i'}`, `${words.toLocaleString('it-IT')} parole`, figs && `${figs} figur${figs === 1 ? 'a' : 'e'}`].filter(Boolean).join(' · ');
}
const lastHeading = doc => { const all = [...doc.body.matchAll(/^#{1,2}\s+(.+)$/gm)]; return all.length ? all[all.length - 1][1].replace(/[*_`$]/g, '').trim() : ''; };

// la scheda della dispensa nella chat. Stati: writing (il tutor scrive), making (impagino), ready, todo, error, inline
export function docHTML(doc, { live = false, courseId = null, fresh = false, state = null, error = '' } = {}) {
  const key = docKey(doc), mat = matFor(key, courseId);
  const st = state || (live ? 'writing' : !courseId ? 'inline' : mat ? 'ready' : fresh ? 'making' : 'todo');
  const title = esc(doc.title || 'Dispensa');
  if (st === 'inline') return `<div class="doc-inline"><div class="dc-k">${I.fileText} Dispensa</div><h3>${title}</h3><div class="md">${md(doc.body)}</div></div>`;
  const now = lastHeading(doc);
  const meta = {
    writing: `Sto scrivendo… · ${stats(doc)}${now ? ` · <i>${esc(now)}</i>` : ''}`,
    making: 'Impagino il PDF con formule, grafici e disegni…',
    ready: mat ? `PDF · ${fmtSize(mat.size || 0)} · salvato in «Creati dal tutor»` : '',
    todo: `${stats(doc)} · il PDF non è tra i materiali`,
    error: `Non sono riuscito a creare il PDF: ${esc(error)}`,
  }[st];
  const acts = {
    ready: mat ? `<button type="button" class="btn accent sm" data-view-open="${mat.id}">${I.eye} Apri</button>
      <a class="btn ghost sm" href="/api/files/${mat.id}" download="${esc(mat.filename || 'dispensa.pdf')}">${I.download} Scarica</a>` : '',
    todo: `<button type="button" class="btn accent sm" data-doc-make>${I.fileText} Crea il PDF</button>`,
    error: `<button type="button" class="btn accent sm" data-doc-make>${I.refresh} Riprova</button>`,
  }[st] || '';
  const busy = st === 'writing' || st === 'making';
  return `<div class="doc-card" data-state="${st}" data-doc-key="${key}" data-doc-course="${esc(courseId || '')}" data-doc-mat="${mat?.id || ''}">
    <div class="dc-top"><div class="dc-ic">${I.fileText}<b>PDF</b></div>
      <div class="dc-t"><span class="dc-k">Dispensa${courseId ? ' in PDF' : ''}</span><b>${title}</b><small>${meta}</small></div></div>
    ${busy ? '<div class="dc-bar"><i></i></div>' : ''}
    ${acts ? `<div class="dc-acts">${acts}</div>` : ''}
    ${busy ? '' : '<details class="doc-read"><summary>Leggi qui nella chat</summary><div class="md"></div></details>'}
  </div>`;
}

// il testo nella chat si prepara solo quando apri "Leggi qui" (grafici compresi)
export function fillDocRead(det, doc, courseId) {
  const box = det.querySelector('.md');
  if (!doc || !box || box.childElementCount) return;
  box.innerHTML = md(doc.body);
  hydrate(box, { courseId });
}

// ---------- dal markdown all'HTML della stampa ----------
const CALLOUT = [
  ['definizion', 'co-def'], ['teorema', 'co-teo'], ['proposizion', 'co-teo'], ['lemma', 'co-teo'], ['corollario', 'co-teo'],
  ['propriet', 'co-teo'], ['esempi', 'co-es'], ['esercizi', 'co-ex'], ['soluzion', 'co-sol'], ['svolgimento', 'co-sol'],
  ['intuizion', 'co-int'], ['idea', 'co-int'], ['osservazion', 'co-oss'], ['nota', 'co-oss'], ['attenzion', 'co-att'],
  ['errori', 'co-att'], ['errore', 'co-att'], ['riepilogo', 'co-rie'], ['in sintesi', 'co-rie'], ['riassunto', 'co-rie'],
];
async function printHTML(body) {
  const box = document.createElement('div');
  box.innerHTML = md(body);
  for (const pre of [...box.querySelectorAll('pre.viz-src')]) {
    const t = document.createElement('div');
    t.innerHTML = await printFigure(pre.dataset.viz, pre.textContent);
    pre.replaceWith(...t.childNodes);
  }
  box.querySelectorAll('.viz-wait').forEach(x => x.remove());
  // "> **Teorema** (di Schwarz). Testo…" diventa un riquadro colorato con l'etichetta in alto
  box.querySelectorAll('blockquote').forEach(q => {
    const s = q.firstChild;
    if (!s || s.nodeName !== 'STRONG') return;
    const label = s.textContent.trim(), low = label.toLowerCase();
    const hit = CALLOUT.find(([w]) => low.startsWith(w));
    if (!hit) return;
    q.classList.add(hit[1]);
    const word = label.split(/[\s(:.,—–-]/)[0], extra = label.slice(word.length).replace(/^[\s:.,—–-]+|[\s:.,—–-]+$/g, '');
    const lab = document.createElement('span');
    lab.className = 'co-label'; lab.textContent = word;
    s.replaceWith(lab);
    const nx = lab.nextSibling;
    let name = extra.replace(/^\((.*)\)$/, '$1');
    if (nx?.nodeType === 3) {
      nx.textContent = nx.textContent.replace(/^\s*[:.—–-]?\s*/, '');
      // "**Teorema** (di Schwarz). Se…": il nome tra parentesi diventa il titoletto del riquadro
      const p = !name && /^\(([^()]{1,80})\)[.:]?\s*/.exec(nx.textContent);
      if (p) { name = p[1]; nx.textContent = nx.textContent.slice(p[0].length); }
    }
    if (name) { const b = document.createElement('strong'); b.className = 'co-name'; b.textContent = name.charAt(0).toUpperCase() + name.slice(1) + '. '; lab.after(b); }
  });
  return box.innerHTML;
}

const making = new Set();
export async function makePdf(msg, courseId) {
  const doc = msg?._doc, card = msg?.querySelector('.doc-card');
  if (!doc || !card || !courseId) return;
  const key = docKey(doc);
  if (making.has(key)) return;
  making.add(key);
  const swap = o => { const c = msg.querySelector('.doc-card'); if (c) c.outerHTML = docHTML(doc, { courseId, ...o }); };
  swap({ state: 'making' });
  try {
    const html = await printHTML(doc.body);
    const m = await api('ai/pdf', { method: 'POST', body: { course_id: courseId, title: doc.title || 'Dispensa', html, key, conversation_id: convAperte[courseId] || null } });
    if (!S.materials.some(x => x.id === m.id)) S.materials.push(m);
    making.delete(key);
    swap({});
    changed('materials');
    toast('Dispensa salvata in PDF, tra i «Creati dal tutor» ✓');
  } catch (err) {
    making.delete(key);
    swap({ state: 'error', error: err.message });
  }
}

// se il PDF viene eliminato (o ripristinato dal cestino) la scheda nella chat si aggiorna
onChange(what => {
  if (what !== 'materials' && what !== 'all') return;
  document.querySelectorAll('.msg .doc-card').forEach(c => {
    const msg = c.closest('.msg'), doc = msg?._doc, cid = c.dataset.docCourse;
    if (!doc || !cid || making.has(c.dataset.docKey) || c.dataset.state === 'writing') return;
    const m = matFor(c.dataset.docKey, cid);
    if ((m?.id || '') !== c.dataset.docMat || (c.dataset.state === 'error' && m)) c.outerHTML = docHTML(doc, { courseId: cid });
  });
});

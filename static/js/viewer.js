// ============ VISUALIZZATORE DEI MATERIALI ============
// Pannello fisso a lato della pagina per leggere un PDF (o un'immagine, un testo) mentre usi il tutor.
// Vive fuori da #view: quando la pagina si ridisegna (risposte del tutor, dati aggiornati ogni 3 minuti)
// il file non si ricarica e resti alla pagina che stavi leggendo.
import { S, onChange } from './store.js';
import { esc, I } from './util.js';
import { folderPath, natural } from './folders.js';
import { syncTimer } from './timer.js';

const IMG = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'];   // gli SVG dentro <img>: niente script, solo il disegno
const extOf = m => (m?.filename || '').split('.').pop().toLowerCase();
const kindOf = m => { const e = extOf(m); return e === 'pdf' ? 'pdf' : IMG.includes(e) ? 'img' : ['txt', 'md'].includes(e) ? 'text' : null; };
const KIND_COL = { pdf: '#e0442c', img: '#7b61ff', text: '#555' };
export const canView = m => !!kindOf(m);

// larghezza e lato del pannello: comodità di chi guarda, restano solo in questo browser
const PREF_KEY = 'ls-viewer';
const pref = (() => { try { return JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch { return {}; } })();
const savePref = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(pref)); } catch { } };
// alla pagina restano sempre almeno 640 px più i margini (con un file aperto la barra laterale si toglie di mezzo)
const clampW = w => Math.max(340, Math.min(w, innerWidth - 700));

let el = null, cur = null, hooks = {}, pag = 0;
// le guide dell'app (non sono materiali: es. la guida in PDF del Laboratorio codice) si leggono nello stesso pannello;
// ognuna è legata all'esame da cui l'hai aperta, e compare in cima all'elenco dei suoi file
const DOCS = new Map();   // id -> { id, title, filename, src, course_id }
const mat = () => S.materials.find(m => m.id === cur) || DOCS.get(cur);
export const currentId = () => cur;

function layout() {
  const b = document.body;
  b.classList.toggle('vw-open', !!cur);
  b.classList.toggle('vw-right', pref.side === 'right');
  document.documentElement.style.setProperty('--vw-w', clampW(pref.w || Math.round(innerWidth * 0.42)) + 'px');
  document.querySelectorAll('[data-view]').forEach(x => x.classList.toggle('on', x.dataset.view === cur));
}

// i file dello stesso esame, raggruppati per cartella (prima quelli fuori dalle cartelle)
function options(m) {
  const groups = new Map();
  for (const x of S.materials.filter(x => x.course_id === m.course_id && canView(x))) {
    const p = x.folder_id ? folderPath(x.folder_id) : '';
    if (!groups.has(p)) groups.set(p, []);
    groups.get(p).push(x);
  }
  const opt = x => `<option value="${x.id}" ${x.id === m.id ? 'selected' : ''}>${esc(x.title)}</option>`;
  return [...DOCS.values()].filter(d => d.course_id === m.course_id).map(opt).join('') + [...groups.keys()].sort(natural).map(p => {
    const xs = groups.get(p).sort((a, b) => natural(a.title, b.title)).map(opt).join('');
    return p ? `<optgroup label="${esc(p)}">${xs}</optgroup>` : xs;
  }).join('');
}

// ridisegna tutto il pannello: si usa solo quando cambia il file, perché ricarica il documento
function draw() {
  const m = mat(), k = kindOf(m), src = m.src || `/api/files/${m.id}`;
  // l'icona dell'app: con il file aperto la barra laterale esce dallo schermo, da qui la riapri sopra la pagina
  el.innerHTML = `<div class="vw-h">
      <button type="button" class="vw-orb" data-act="menu" title="Menu della Life SuiteU" aria-controls="side"><span class="orb"></span></button>
      <button type="button" class="tm-pill vw-tm" data-tm-pill data-tm-open hidden title="Timer di studio"></button>
      <span class="vw-fi" style="background:${KIND_COL[k]}">${esc(extOf(m).slice(0, 4))}</span>
      <select class="in vw-sel" data-vw-sel title="Cambia file">${options(m)}</select>
      <button class="icon-btn sm" data-vw-side title="Sposta il pannello dall'altro lato">${I.swap}</button>
      <a class="icon-btn sm" href="${src}" target="_blank" rel="noopener" title="Apri in una nuova scheda">${I.ext}</a>
      <button class="icon-btn sm" data-vw-close title="Chiudi (il file resta tra i materiali)">${I.x}</button>
    </div>
    ${hooks.onPick && !m.src ? `<label class="vw-pick"><input type="checkbox" data-vw-pick ${hooks.isPicked?.(m.id) ? 'checked' : ''}><span>Fallo leggere al tutor quando gli scrivi</span></label>` : ''}
    <div class="vw-body">${k === 'img' ? `<img src="${src}" alt="${esc(m.title)}">` : `<iframe src="${src}${k === 'pdf' ? `#${pag ? `page=${pag}&` : ''}navpanes=0&view=FitH` : ''}" title="${esc(m.title)}"></iframe>`}</div>
    <div class="vw-grip" title="Trascina per allargare o stringere"></div>`;
  syncTimer();   // la capsula del timer compare subito, senza aspettare il secondo dopo
}

export function syncPick() {
  const cb = el?.querySelector('[data-vw-pick]');
  if (cb && cur) cb.checked = !!hooks.isPicked?.(cur);
}

// una guida dell'app: page = la pagina a cui aprirla (anche se è già aperta)
export function openDoc(d, h = {}, page = 0) {
  DOCS.set(d.id, d);
  return openViewer(d.id, h, page);
}

export function openViewer(id, h = {}, page = 0) {
  const m = S.materials.find(x => x.id === id) || DOCS.get(id);
  if (!m || !canView(m)) return false;
  hooks = h;
  if (!el) {
    el = document.createElement('aside');
    el.id = 'viewer'; el.className = 'glass'; el.setAttribute('aria-label', 'Visualizzatore dei materiali');
    el.addEventListener('click', onClick);
    el.addEventListener('change', onChangeEv);
    el.addEventListener('pointerdown', onGrip);
    document.body.appendChild(el);
  }
  if (cur !== id || page) { cur = id; pag = page; draw(); } else syncPick();
  layout();
  return true;
}

export function closeViewer() {
  if (!cur) return;
  cur = null; hooks = {};
  el?.remove(); el = null;
  layout();
}

function onClick(e) {
  if (e.target.closest('[data-vw-close]')) return closeViewer();
  if (e.target.closest('[data-vw-side]')) { pref.side = pref.side === 'right' ? 'left' : 'right'; savePref(); layout(); }
}

function onChangeEv(e) {
  if (e.target.matches('[data-vw-sel]')) { cur = e.target.value; pag = 0; draw(); layout(); }
  if (e.target.matches('[data-vw-pick]')) hooks.onPick?.(cur, e.target.checked);
}

function onGrip(e) {
  if (!e.target.closest('.vw-grip')) return;
  e.preventDefault();
  document.body.classList.add('vw-drag');
  const box = el.getBoundingClientRect();   // a sinistra il pannello parte dopo la barra laterale
  const move = ev => {
    pref.w = clampW(Math.round(pref.side === 'right' ? box.right - ev.clientX : ev.clientX - box.left));
    document.documentElement.style.setProperty('--vw-w', pref.w + 'px');
  };
  const up = () => {
    document.body.classList.remove('vw-drag');
    removeEventListener('pointermove', move); removeEventListener('pointerup', up);
    savePref();
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
}

// si chiude da solo uscendo dall'esame a cui appartiene il file, o se il file viene eliminato
addEventListener('hashchange', () => {
  const m = mat(); if (!m) return;
  const [page, courseId] = location.hash.replace(/^#\/?/, '').split('/');
  if (page !== 'studio' || courseId !== m.course_id) closeViewer();
});
onChange(() => {
  if (!cur) return;
  const m = mat(); if (!m) return closeViewer();
  const sel = el?.querySelector('[data-vw-sel]'); if (sel) sel.innerHTML = options(m);
  syncPick(); layout();
});
addEventListener('resize', () => { if (cur) layout(); });
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !cur || document.querySelector('.modal-wrap') || document.querySelector('#drawer.open')) return;
  if (document.activeElement?.matches('input, textarea, select')) return;
  closeViewer();
});

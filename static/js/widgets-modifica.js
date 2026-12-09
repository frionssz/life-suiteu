// ============ la modalità modifica della Suite, come sull'iPhone ============
// Telefono: si tiene premuto (0,5 s) su un widget o su un punto vuoto. Computer: il pulsante «Modifica widget» in fondo
// alla Suite. I widget tremano e hanno il «−» per toglierli; in alto «+» (la galleria dal basso) e «Fine». Si spostano
// trascinandoli: gli altri si spostano per fare posto. Un tocco su un widget apre le sue opzioni.
// Lo scorrimento della pagina non fa partire la modifica: la pressione si annulla appena il dito si muove o la pagina
// scorre. Anche in modifica uno scorrimento veloce fa scorrere la pagina: un widget si trascina se il dito resta fermo
// un attimo (come sull'iPhone) o subito con il mouse.
import { $, $$, esc, I, toast, isolaSchermata } from './util.js';
import { TIPI, NOME_MISURA, MISURE, layout, salvaLayout, sincronizzaLayout, togliConAnnulla, apriOpzioni, misureDi, giaPresente, aggiungi, anteprima, tipoSchermo, usabile, menoHTML } from './widgets.js';

let modifica = false, vista = null, ridisegna = () => { };
let premuto = null;      // { x, y, pid, tipo, el, id, lunga, timer, armato }
let drag = null;         // il trascinamento in corso
export const inModifica = () => modifica;

const LUNGA = 500, FERMO = 160, SOGLIA = 10;

// la barra in alto (in modifica) e il pulsante «Modifica widget» in fondo (fuori dalla modifica)
const barraTesto = () => (tipoSchermo() === 'telefono' ? 'Trascina per spostare · tocca per le opzioni' : 'Trascina per spostare · clic per le opzioni');
export const barraHTML = () => modifica ? `<div class="wg-bar" role="toolbar" aria-label="Modifica dei widget">
    <button type="button" class="wg-bar-add" data-wg-add aria-label="Aggiungi un widget" title="Aggiungi un widget">${I.plus}</button>
    <span class="wg-bar-t">${barraTesto()}</span>
    <button type="button" class="wg-bar-done" data-wg-done>Fine</button></div>` : '';
export const piedeHTML = () => modifica ? '' : `<div class="wg-foot"><button type="button" class="btn ghost sm" data-wg-edit title="Sposta, aggiungi e togli i widget (sul telefono: tieni premuto)">${I.widgets} Modifica widget</button></div>`;

// entrare non ridisegna la griglia: il dito che ha tenuto premuto resta sul suo widget e può trascinarlo subito
export function entra() {
  if (modifica || !vista) return;
  modifica = true; document.body.classList.add('wg-editing');
  // una vibrazione breve dove c'è (Android); il browser la permette solo dopo un primo tocco sulla pagina
  try { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(12); } catch { }
  const grid = $('.wg-grid', vista); if (!grid) return ridisegna();
  grid.classList.add('editing');
  $$('.wg[data-wid]', grid).forEach(el => { if (!$('.wg-minus', el)) el.insertAdjacentHTML('afterbegin', menoHTML(el.dataset.wtipo)); });
  $('.wg-foot', vista)?.remove();
  grid.insertAdjacentHTML('beforebegin', barraHTML());
  // W5: si parte dal layout che c'è sul server: se un'altra scheda o un altro dispositivo lo ha cambiato, la griglia si aggiorna
  sincronizzaLayout().then(cambiato => { if (cambiato) toast('Il layout era stato cambiato da un altro dispositivo: ho caricato quello nuovo'); });
}
export function esci() {
  if (!modifica) return;
  modifica = false; document.body.classList.remove('wg-editing', 'wg-dragging');
  chiudiFoglio();
  ridisegna();
}

// ---------------------------------------------------------------- pressione lunga, tocchi e trascinamento
const annulla = () => { if (premuto?.timer) clearTimeout(premuto.timer); premuto = null; };

// per ogni nuova pagina Suite (la vista viene ricreata a ogni apertura); gli ascoltatori della finestra una volta sola
export function collega(view, rerender) {
  vista = view; ridisegna = rerender;
  modifica = false; document.body.classList.remove('wg-editing', 'wg-dragging');
  annulla();
  view.addEventListener('pointerdown', giu);
  view.addEventListener('contextmenu', e => { if (e.target.closest('.wg-grid') && (premuto || modifica)) e.preventDefault(); });
  // trascinando (o con il widget già «agganciato») il dito non fa scorrere la pagina
  view.addEventListener('touchmove', e => { if (drag || premuto?.armato) e.preventDefault(); }, { passive: false });
  // in modifica i clic dentro la griglia non arrivano ai pulsanti dei widget (si fermano qui, prima di suite.js)
  view.addEventListener('click', e => {
    if (e.target.closest('[data-wg-edit]')) { e.stopImmediatePropagation(); return entra(); }
    if (!modifica) return;
    if (e.target.closest('[data-wg-done]')) { e.stopImmediatePropagation(); return esci(); }
    if (e.target.closest('[data-wg-add]')) { e.stopImmediatePropagation(); return apriFoglio(); }
    const m = e.target.closest('[data-wg-minus]');
    if (m) {
      e.stopImmediatePropagation();
      const wg = m.closest('.wg'); wg.classList.add('wg-out');
      setTimeout(() => togliConAnnulla(tipoSchermo(), wg.dataset.wid), 170);
      return;
    }
    if (e.target.closest('.wg-grid')) {
      e.preventDefault(); e.stopImmediatePropagation();
      const t = tocco; tocco = null;
      if (t && Date.now() - t.t < 1000) apriOpzioni(tipoSchermo(), t.id);
    }
  }, true);
  if (!collega.fatto) {
    collega.fatto = true;
    window.addEventListener('pointermove', muoviPuntatore, { passive: true });
    window.addEventListener('pointerup', su);
    window.addEventListener('pointercancel', e => { if (drag) return lascia(); if (premuto && e.pointerId === premuto.pid) annulla(); });
    window.addEventListener('scroll', () => { if (premuto && !premuto.armato && !drag) annulla(); }, { passive: true });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && modifica && vista?.isConnected && !document.querySelector('.modal-wrap, .wsheet-wrap')) esci(); });
  }
}

function giu(e) {
  if (e.button > 0 || !e.isPrimary || drag) return;
  if (!e.target.closest('.wg-grid')) return;
  const wg = e.target.closest('.wg[data-wid]'), tocco = e.pointerType !== 'mouse';
  annulla();
  if (modifica) {
    if (!wg || e.target.closest('[data-wg-minus]')) return;
    premuto = { x: e.clientX, y: e.clientY, pid: e.pointerId, tocco, el: wg, id: wg.dataset.wid, armato: !tocco };
    // col dito il widget si aggancia se il dito resta fermo un attimo (uno scorrimento veloce resta uno scorrimento)
    if (tocco) premuto.timer = setTimeout(() => { if (premuto) { premuto.timer = null; premuto.armato = true; premuto.el.classList.add('wg-hold'); } }, FERMO);
    else e.preventDefault();
    return;
  }
  // fuori dalla modifica solo il dito (o la penna) la apre, tenendo premuto; non sui campi di testo
  if (!tocco || e.target.closest('input, textarea, select, [contenteditable]')) return;
  premuto = { x: e.clientX, y: e.clientY, pid: e.pointerId, tocco, el: wg, id: wg?.dataset.wid, lunga: true };
  premuto.timer = setTimeout(() => {
    if (!premuto) return;
    premuto.timer = null; premuto.lunga = false; premuto.dopoLunga = true;
    entra();
    if (premuto.el) { premuto.armato = true; premuto.el.classList.add('wg-hold'); }
  }, LUNGA);
}

function muoviPuntatore(e) {
  if (drag) return muovi(e);
  if (!premuto || e.pointerId !== premuto.pid) return;
  const d = Math.hypot(e.clientX - premuto.x, e.clientY - premuto.y);
  if (premuto.lunga) { if (d > SOGLIA) annulla(); return; }             // il dito scorre la pagina: niente modifica
  if (!modifica || !premuto.el) return;
  if (!premuto.armato) { if (d > 6) annulla(); return; }                // scorrimento veloce in modifica
  if (d > 6) inizia(e);
}

function su(e) {
  if (drag) return lascia();
  if (!premuto || e.pointerId !== premuto.pid) return;
  const p = premuto; annulla();
  p.el?.classList.remove('wg-hold');
  // un tocco (senza trascinare) su un widget in modifica apre le sue opzioni, al clic che segue: aprendole qui, il clic
  // «di compatibilità» del telefono (che arriva dopo il dito alzato) cadrebbe sul velo della finestra e la chiuderebbe
  if (modifica && p.el && !p.lunga && !p.dopoLunga) tocco = { id: p.id, t: Date.now() };
}
let tocco = null;

// ---- trascinamento: il widget segue il puntatore; passando sopra un altro widget prende il suo posto
function inizia(e) {
  const el = premuto.el, grid = el.parentElement, r = el.getBoundingClientRect();
  if (!grid) return annulla();
  // k: il dispositivo (Mac o telefono) del layout che si sta riordinando, deciso adesso: se a metà trascinamento lo
  // schermo cambia (telefono ruotato, finestra allargata oltre 700 px) non si salva sul layout dell'altro
  drag = { el, grid, gx: e.clientX - r.left, gy: e.clientY - r.top, px: e.clientX, py: e.clientY, last: 0, raf: 0, k: tipoSchermo() };
  annulla();
  document.body.classList.add('wg-dragging');
  el.classList.remove('wg-hold'); el.classList.add('wg-drag');
  posiziona();
  drag.raf = requestAnimationFrame(scorri);
}
function posiziona() {
  const { el, grid, gx, gy, px, py } = drag, gr = grid.getBoundingClientRect();
  el.style.transform = `translate(${px - gx - (gr.left + el.offsetLeft)}px, ${py - gy - (gr.top + el.offsetTop)}px) scale(1.04)`;
}
function muovi(e) {
  drag.px = e.clientX; drag.py = e.clientY;
  posiziona();
  const now = performance.now();
  if (now - drag.last < 90) return;
  const sotto = $$('.wg[data-wid]', drag.grid).find(x => {
    if (x === drag.el) return false;
    const b = x.getBoundingClientRect();
    return e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom;
  });
  // con misure diverse il widget appena superato può tornare sotto il dito: lo si ignora finché il dito non ne esce,
  // altrimenti i due si scambierebbero avanti e indietro
  if (drag.ignora && sotto !== drag.ignora) drag.ignora = null;
  if (!sotto || sotto === drag.ignora) return;
  drag.last = now; drag.ignora = sotto;
  const tutti = $$('.wg[data-wid]', drag.grid), i = tutti.indexOf(drag.el), j = tutti.indexOf(sotto);
  flip(drag.grid, () => drag.grid.insertBefore(drag.el, i < j ? sotto.nextSibling : sotto));
  posiziona();
}
// FLIP: gli altri widget scivolano dal posto di prima a quello nuovo
function flip(grid, cambia) {
  const prima = new Map($$('.wg[data-wid]', grid).filter(x => x !== drag.el).map(x => [x, x.getBoundingClientRect()]));
  cambia();
  prima.forEach((b, x) => {
    const a = x.getBoundingClientRect(), dx = b.left - a.left, dy = b.top - a.top;
    if (!dx && !dy) return;
    x.style.transition = 'none'; x.style.transform = `translate(${dx}px, ${dy}px)`;
    requestAnimationFrame(() => requestAnimationFrame(() => { x.style.transition = 'transform .28s cubic-bezier(.2,.8,.2,1)'; x.style.transform = ''; }));
    setTimeout(() => { x.style.transition = ''; }, 340);
  });
}
// vicino al bordo dello schermo la pagina scorre da sola
function scorri() {
  if (!drag) return;
  const m = 70, y = drag.py;
  const v = y < m ? -Math.ceil((m - y) / 5) : y > innerHeight - m ? Math.ceil((y - innerHeight + m) / 5) : 0;
  if (v) { window.scrollBy(0, v); posiziona(); }
  drag.raf = requestAnimationFrame(scorri);
}
function lascia() {
  const { el, grid, k } = drag;
  cancelAnimationFrame(drag.raf);
  drag = null;
  document.body.classList.remove('wg-dragging');
  el.style.transition = 'transform .22s cubic-bezier(.2,.8,.2,1)'; el.style.transform = '';
  setTimeout(() => { el.style.transition = ''; el.classList.remove('wg-drag'); }, 230);
  const cur = layout(k), ordine = $$('.wg[data-wid]', grid).map(x => x.dataset.wid);
  // si salva solo un nuovo ordine degli stessi widget (prima un elenco con gli id dell'altro dispositivo diventava vuoto)
  const stessi = ordine.length === cur.length && ordine.every(id => cur.some(w => w.id === id));
  if (k !== tipoSchermo() || !stessi) { ridisegna(); return; }
  if (ordine.join() !== cur.map(w => w.id).join()) salvaLayout(k, ordine.map(id => cur.find(w => w.id === id)));
}

// ---------------------------------------------------------------- la galleria dal basso
// prima l'elenco dei widget; toccandone uno, le sue misure una accanto all'altra (si scorre di lato, i puntini dicono
// quale si vede) e «Aggiungi widget» aggiunge quella in vista. Sul computer è una finestra al centro
let foglio = null;
export function chiudiFoglio() {
  if (!foglio) return;
  const f = foglio; foglio = null;
  f.classList.add('out'); setTimeout(() => f.remove(), 260);
}
export function apriFoglio() {
  chiudiFoglio();
  const k = tipoSchermo();
  const wrap = document.createElement('div');
  wrap.className = 'wsheet-wrap';
  wrap.innerHTML = `<div class="wsheet glass" role="dialog" aria-modal="true" aria-label="Aggiungi un widget"><div class="wsheet-grab"></div><div class="wsheet-in"></div></div>`;
  document.body.appendChild(wrap);
  isolaSchermata(wrap);
  foglio = wrap;
  const box = $('.wsheet-in', wrap);
  const elenco = () => {
    const tipi = Object.keys(TIPI).filter(usabile);
    box.innerHTML = `<div class="wsheet-h"><span></span><b>Aggiungi un widget</b><button type="button" class="x-btn" data-ws-close aria-label="Chiudi">${I.x}</button></div>
      <div class="wsheet-list">${tipi.map(t => { const d = TIPI[t], pres = giaPresente(k, t); return `<button type="button" class="wsheet-it ${pres ? 'pres' : ''}" data-ws-tipo="${t}">
        <span class="sb-ic sb-sm sb-${d.colore || 'blue'}">${d.icona}</span><span class="wsheet-t"><b>${esc(d.nome)}</b><small>${pres ? 'Già nella Suite' : esc(d.desc || '')}</small></span>${I.right}</button>`; }).join('')}</div>`;
  };
  const dettaglio = tipo => {
    const d = TIPI[tipo], ms = misureDi(tipo, k), pres = giaPresente(k, tipo);
    const largo = Math.min(box.clientWidth, 560);
    box.innerHTML = `<div class="wsheet-h"><button type="button" class="x-btn" data-ws-back aria-label="Indietro">${I.left}</button><b>${esc(d.nome)}</b><button type="button" class="x-btn" data-ws-close aria-label="Chiudi">${I.x}</button></div>
      <p class="wsheet-desc">${esc(d.desc || '')}</p>
      <div class="wsheet-pages" data-ws-pages>${ms.map(m => {
        const [cw, ch] = MISURE[m], W = cw * 176 + (cw - 1) * 18, H = ch * 176 + (ch - 1) * 18;
        const scala = Math.min((largo - 24) * (cw === 1 ? 0.55 : 0.92) / W, 290 / H);
        return `<div class="wsheet-page" data-ws-mis="${m}">${anteprima(tipo, m, { scala })}<span>${NOME_MISURA[m]}</span></div>`;
      }).join('')}</div>
      <div class="wsheet-dots" aria-hidden="true">${ms.map((m, i) => `<i data-ws-dot="${i}"></i>`).join('')}</div>
      <button type="button" class="btn accent wsheet-add" data-ws-add="${tipo}" ${pres ? 'disabled' : ''}>${pres ? 'Già nella Suite' : `${I.plus} Aggiungi widget`}</button>`;
    const pages = $('[data-ws-pages]', box), dots = $$('.wsheet-dots i', box);
    const segna = () => { const i = Math.round(pages.scrollLeft / (pages.clientWidth || 1)); dots.forEach((x, j) => x.classList.toggle('on', j === i)); };
    const start = Math.max(0, ms.indexOf(d.predefinita));
    pages.scrollLeft = start * pages.clientWidth; segna();
    pages.addEventListener('scroll', segna, { passive: true });
  };
  elenco();
  wrap.addEventListener('click', e => {
    if (e.target === wrap || e.target.closest('[data-ws-close]')) return chiudiFoglio();
    if (e.target.closest('[data-ws-back]')) return elenco();
    const it = e.target.closest('[data-ws-tipo]'); if (it) return dettaglio(it.dataset.wsTipo);
    const dot = e.target.closest('[data-ws-dot]');
    if (dot) { const p = $('[data-ws-pages]', box); p.scrollTo({ left: +dot.dataset.wsDot * p.clientWidth, behavior: 'smooth' }); return; }
    const add = e.target.closest('[data-ws-add]');
    if (add && !add.disabled) {
      // lo schermo è cambiato da quando il foglio è aperto (telefono ruotato): il widget andrebbe nel layout dell'altro
      if (tipoSchermo() !== k) { chiudiFoglio(); ridisegna(); return toast('Lo schermo è cambiato: riapri «Aggiungi widget»', 'err'); }
      const pages = $('[data-ws-pages]', box), i = Math.round(pages.scrollLeft / (pages.clientWidth || 1));
      const m = $$('[data-ws-mis]', box)[i]?.dataset.wsMis;
      add.disabled = true;                // I4: il secondo clic di un doppio clic non aggiunge un altro widget
      const w = aggiungi(k, add.dataset.wsAdd, m);
      if (!w) { chiudiFoglio(); return toast(`${TIPI[add.dataset.wsAdd]?.nome || 'Questo widget'} c'è già nella Suite`); }
      toast(`${TIPI[w.tipo].nome} aggiunto alla Suite`);
      chiudiFoglio();
      ridisegna();
      setTimeout(() => document.querySelector(`#view .wg[data-wid="${CSS.escape(w.id)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150);
    }
  });
  const onKey = e => { if (e.key === 'Escape' && foglio === wrap) { e.stopPropagation(); chiudiFoglio(); } };
  document.addEventListener('keydown', onKey, true);
  new MutationObserver((_, o) => { if (!wrap.isConnected) { document.removeEventListener('keydown', onKey, true); o.disconnect(); } }).observe(document.body, { childList: true });
}

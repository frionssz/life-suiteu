// ============ DIVISORI DEL LABORATORIO CIRCUITI ============
// Lo schema 2D e la scheda 3D si dividono lo stesso spazio, uno sopra l'altro: in mezzo c'è una maniglia da trascinare
// (mouse, dito o penna, oppure le frecce della tastiera) e due tocchi di fila tornano a metà e metà. Nell'intestazione
// di ogni pannello un pulsante cambia la misura a scatti (30, 50, 70%). Nel laboratorio a tre colonne c'è anche la
// maniglia tra la chat e i circuiti, con una larghezza minima per entrambi.
// Vale nei laboratori (lab.js, mollab.js, anche tra la tavola periodica e la scheda dell'elemento; codelab.js tra editor e
// console, anche nella sua finestra a tutto schermo; fislab.js tra la scena e diagramma e grafici, anche nella sua
// finestra) e, nello spazio stretto, nella chat quando apri «Vista 3D»
// (circuit.js) o «Modello 3D» (molecule.js).
// Le misure sono una comodità di chi guarda: restano solo in questo browser, uguali per tutti gli esami.
import { I } from './util.js';

const KEY = 'ls-lab-size';
const pref = (() => { try { const p = JSON.parse(localStorage.getItem(KEY)); return p && typeof p === 'object' ? p : {}; } catch { return {}; } })();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(pref)); } catch { } };

const MIN = 0.2, MAX = 0.8, STEPS = [0.3, 0.5, 0.7];
// colonne del laboratorio: chat almeno 300 px, circuiti almeno 420 px, pannello di destra 300 px, spazi di 12 px
const CHAT_MIN = 300, STAGE_MIN = 420, REST = 300 + 12 * 2 + STAGE_MIN;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const pct = v => Math.round(v * 100) + '%';
// quanto spazio ha lo schema 2D (il resto è della scheda 3D). La tavola periodica (data-pt) ha la sua misura, più
// spazio alla tavola che alla scheda dell'elemento, così non sposta quella tra struttura 2D e modello 3D
const isPt = box => !!box?.hasAttribute?.('data-pt');
// il Laboratorio codice (codelab.js): editor sopra, console sotto; anche nella finestra a tutto schermo (.code-duo)
const isCode = box => box?.dataset?.lab === 'code' || !!box?.classList?.contains('code-duo');
// il Laboratorio fisica (fislab.js): la scena sopra, diagramma delle forze e grafici sotto (anche nella sua finestra)
const isFis = box => box?.dataset?.lab === 'fis' || !!box?.classList?.contains('fis-duo');
const base = box => (isPt(box) ? 0.62 : isCode(box) ? 0.6 : isFis(box) ? 0.6 : 0.5);
const prefKey = box => (isPt(box) ? 'splitPt' : isCode(box) ? 'splitCode' : isFis(box) ? 'splitFis' : 'split');
const share = box => { const a = +pref[prefKey(box)]; return Number.isFinite(a) && a > 0 ? clamp(a, MIN, MAX) : base(box); };
const nextStep = m => STEPS.find(s => s > m + 0.005) ?? STEPS[0];

// ---------------------------------------------------------------- l'HTML
export const splitHTML = () => `<div class="lab-split" role="separator" tabindex="0" aria-orientation="horizontal" aria-valuemin="20" aria-valuemax="80" aria-valuenow="50"
  aria-label="Spazio dello schema 2D rispetto alla scheda 3D" title="Trascina su o giù per dividere lo spazio · due tocchi: metà e metà"></div>`;
export const vgripHTML = () => `<div class="lab-vgrip" role="separator" tabindex="0" aria-orientation="vertical"
  aria-label="Larghezza della chat" title="Trascina per allargare o stringere la chat · due tocchi: larghezza di base"></div>`;
// il pulsante a scatti di un pannello ('2d' o '3d'); icona e testo dicono cosa farà il prossimo scatto
export const sizeBtnHTML = (which, cls = 'icon-btn xs') => `<button type="button" class="${cls} lab-size" data-lab-size="${which}">${I.growV}</button>`;

// ---------------------------------------------------------------- applicare le misure
// box: il contenitore dei due pannelli (il laboratorio, o il riquadro della chat). Con un pannello solo non c'è niente da dividere
export function applySplit(box) {
  if (!box) return;
  const split = box.querySelector(':scope > .lab-split');
  if (!split) { box.style.removeProperty('--lab-a'); box.style.removeProperty('--lab-b'); return; }
  const a = share(box), pt = isPt(box), code = isCode(box), fis = isFis(box);
  box.style.setProperty('--lab-a', a.toFixed(4));
  box.style.setProperty('--lab-b', (1 - a).toFixed(4));
  const mol = !!box.closest('[data-lab="mol"], figure.mol, .lab-modal.mol');
  split.setAttribute('aria-valuenow', Math.round(a * 100));
  split.setAttribute('aria-valuetext', pt ? `Tavola ${pct(a)}, scheda dell'elemento ${pct(1 - a)}` : code ? `Editor ${pct(a)}, console ${pct(1 - a)}` : fis ? `Scena ${pct(a)}, diagramma e grafici ${pct(1 - a)}` : mol ? `Struttura 2D ${pct(a)}, modello 3D ${pct(1 - a)}` : `Schema 2D ${pct(a)}, scheda 3D ${pct(1 - a)}`);
  if (pt) split.setAttribute('aria-label', "Spazio della tavola periodica rispetto alla scheda dell'elemento");
  else if (fis) split.setAttribute('aria-label', 'Spazio della scena rispetto a diagramma delle forze e grafici');
  else if (code) split.setAttribute('aria-label', "Spazio dell'editor rispetto alla console");
  else if (mol) split.setAttribute('aria-label', 'Spazio della struttura 2D rispetto al modello 3D');
  (box.closest('figure.circ, figure.mol, .code-modal') || box).querySelectorAll('[data-lab-size]').forEach(b => {
    const mine = b.dataset.labSize === '2d' ? a : 1 - a, next = nextStep(mine), up = next > mine;
    const what = b.dataset.labSize === '2d' ? (pt ? 'la tavola' : code ? "l'editor" : fis ? 'la scena' : mol ? 'la struttura 2D' : 'lo schema 2D') : (pt ? "la scheda dell'elemento" : code ? 'la console' : fis ? 'diagramma e grafici' : mol ? 'il modello 3D' : 'la scheda 3D');
    b.innerHTML = up ? I.growV : I.shrinkV;
    b.title = `${up ? 'Ingrandisci' : 'Rimpicciolisci'} ${what} (${pct(next)})`;
    b.setAttribute('aria-label', b.title);
  });
}
function setShare(box, a, { persist = false, animate = false } = {}) {
  pref[prefKey(box)] = +clamp(a, MIN, MAX).toFixed(4);
  if (animate) { box.classList.add('lab-anim'); clearTimeout(box._animT); box._animT = setTimeout(() => box.classList.remove('lab-anim'), 320); }
  applySplit(box);
  if (persist) save();
}

// la larghezza della chat: resta tra i minimi anche se poi la finestra cambia (lo fa il CSS con clamp).
// Con la tavola periodica a schermo la chat si stringe per dare spazio alla tavola: vale la larghezza scelta con la
// maniglia mentre c'è la tavola (chatPt); se non l'hai mai scelta, la tua di sempre se è già stretta, altrimenti quella
// di base del CSS. La larghezza di sempre (chat) non cambia, e torna quando la tavola si chiude.
const PT_CHAT = 350;
const ptOn = tutor => !!tutor.querySelector(':scope > .lab-stage[data-pt]:not([hidden])');
const chatKey = tutor => (ptOn(tutor) ? 'chatPt' : 'chat');
export function applyChat(tutor) {
  if (!tutor) return;
  let w = +pref[chatKey(tutor)];
  if (!(w > 0) && ptOn(tutor) && +pref.chat > 0 && +pref.chat < PT_CHAT) w = +pref.chat;
  if (Number.isFinite(w) && w > 0) tutor.style.setProperty('--lab-cw', `clamp(${CHAT_MIN}px, ${Math.round(w)}px, calc(100% - ${REST}px))`);
  else tutor.style.removeProperty('--lab-cw');
}
const setChat = (tutor, w) => { pref[chatKey(tutor)] = Math.round(w); applyChat(tutor); };
const resetChat = tutor => { delete pref[chatKey(tutor)]; save(); applyChat(tutor); };
const chatBounds = tutor => [CHAT_MIN, Math.max(CHAT_MIN, tutor.getBoundingClientRect().width - REST)];

// i due pannelli di un pulsante a scatti: nel laboratorio, o il riquadro sotto il titolo del circuito (o della molecola) nella chat
const boxOf = el => el.closest('.lab-stage') || el.closest('figure.circ')?.querySelector(':scope > .circ-duo')
  || el.closest('figure.mol')?.querySelector(':scope > .mol-duo') || el.closest('.code-modal')?.querySelector('.code-duo')
  || el.closest('.fis-duo') || null;

// ---------------------------------------------------------------- trascinare (un solo ascoltatore per tutta l'app)
document.addEventListener('pointerdown', e => {
  const g = e.target.closest?.('.lab-split, .lab-vgrip');
  if (!g || e.button > 0) return;
  e.preventDefault();
  drag(g, e);
});

function drag(g, e) {
  const vert = g.classList.contains('lab-vgrip'), id = e.pointerId;
  const box = vert ? g.closest('.tutor') : g.parentElement;
  const chat = vert ? box?.firstElementChild : null;
  if (!box || (vert && !chat)) return;
  try { g.setPointerCapture(id); } catch { }
  const r = box.getBoundingClientRect(), gr = g.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY;
  // dove hai preso la maniglia (niente salti al primo movimento) e quanto dei pannelli non si divide (bordi e margini):
  // così la maniglia resta esattamente sotto il dito
  const fixed = el => { if (!el) return 0; const cs = getComputedStyle(el); return ['borderTopWidth', 'borderBottomWidth', 'paddingTop', 'paddingBottom'].reduce((n, k) => n + (parseFloat(cs[k]) || 0), 0); };
  const b1 = fixed(g.previousElementSibling), b2 = fixed(g.nextElementSibling);
  const ctx = vert ? { w0: chat.getBoundingClientRect().width, lim: chatBounds(box) }
    : { off: y0 - (gr.top + gr.height / 2), top: r.top + b1, half: gr.height / 2, room: r.height - gr.height - b1 - b2 };
  let moved = false, raf = 0, last = null;
  const apply = () => {
    raf = 0;
    if (!last) return;
    if (vert) setChat(box, clamp(ctx.w0 + (last.clientX - x0), ...ctx.lim));
    else if (ctx.room > 0) setShare(box, (last.clientY - ctx.off - ctx.top - ctx.half) / ctx.room);
  };
  const move = ev => {
    if (ev.pointerId !== id) return;
    if (!moved) {
      if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) < 4) return;
      moved = true;
      g.classList.add('on');
      document.body.classList.add('lab-drag', vert ? 'lab-drag-v' : 'lab-drag-h');
    }
    last = ev;
    if (!raf) raf = requestAnimationFrame(apply);   // al massimo una volta per fotogramma
  };
  const up = ev => {
    if (ev.pointerId !== id) return;
    g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up);
    if (raf) { cancelAnimationFrame(raf); apply(); }
    g.classList.remove('on');
    document.body.classList.remove('lab-drag', 'lab-drag-v', 'lab-drag-h');
    if (moved) return save();
    // un tocco senza trascinare: due di fila (doppio clic o doppio tocco) tornano alla misura di base
    const now = performance.now();
    if (now - (g._tap || 0) < 400) { g._tap = 0; vert ? resetChat(box) : setShare(box, base(box), { persist: true, animate: true }); }
    else g._tap = now;
  };
  g.addEventListener('pointermove', move); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
}

// ---------------------------------------------------------------- pulsanti a scatti e tastiera
document.addEventListener('click', e => {
  const b = e.target.closest?.('[data-lab-size]'), box = b && boxOf(b);
  if (!box) return;
  const a = share(box), two = b.dataset.labSize === '2d', next = nextStep(two ? a : 1 - a);
  setShare(box, two ? next : 1 - next, { persist: true, animate: true });
});

document.addEventListener('keydown', e => {
  const g = e.target.closest?.('.lab-split, .lab-vgrip');
  if (!g) return;
  if (g.classList.contains('lab-vgrip')) {
    const tutor = g.closest('.tutor'), chat = tutor?.firstElementChild;
    if (!chat) return;
    const d = { ArrowLeft: -24, ArrowRight: 24 }[e.key];
    if (d) { setChat(tutor, clamp(chat.getBoundingClientRect().width + d, ...chatBounds(tutor))); save(); }
    else if (e.key === 'Enter' || e.key === 'Home') resetChat(tutor);
    else return;
  } else {
    const box = g.parentElement, a = share(box), n = { ArrowUp: a - 0.05, ArrowDown: a + 0.05, Home: MIN, End: MAX, Enter: base(box) }[e.key];
    if (n === undefined) return;
    setShare(box, n, { persist: true, animate: e.key === 'Enter' });
  }
  e.preventDefault();
});

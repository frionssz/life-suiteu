// ============ TIMER DI STUDIO ============
// Sta nella barra laterale, sopra l'orologio. Il clic apre un pannellino scuro attaccato alla barra, come il timer
// di iPhone: un righello dei minuti da trascinare (o da scorrere, o con le frecce), il tempo grande a destra e
// "Avvia timer" a sinistra. Avviato il timer, il pannellino rientra nella barra, che mostra il conto alla rovescia
// con un anello arancione. Allo scadere: un suono, un avviso e, se la pagina non è in vista, una notifica del Mac.
// Quando la barra è fuori dallo schermo (PDF aperto accanto, telefono) il tempo compare in una capsula arancione.
// Lo stato resta in questo browser (localStorage 'ls-timer'): sopravvive se ricarichi o chiudi la pagina.
import { $, $$, I, toast } from './util.js';

const KEY = 'ls-timer', MAX = 180, PX = 10, MIN = 60000;
const pad = n => String(n).padStart(2, '0');
const hhmm = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
// 25:00, 5:00, oppure 1:30:00 sopra l'ora
const fmt = ms => { const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? `${h}:${pad(m)}` : `${m}`) + `:${pad(s % 60)}`; };

function read() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.status) return s; } catch { }
  return { status: 'idle', min: 25 };
}
let st = read();
const write = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { } };
const left = () => st.status === 'run' ? Math.max(0, st.end - Date.now()) : st.status === 'pause' ? st.left : 0;
const busy = () => st.status === 'run' || st.status === 'pause';

let pop = null, anchor = null, val = st.min || 25, drag = null, wheel = 0, alarm = false, started = false;

// ---------- nella barra laterale e nelle capsule ----------
function paintSide() {
  const el = $('#side-timer'); if (!el) return;
  const ms = left(), on = busy(), pct = on && st.total ? ms / st.total * 100 : 0;
  el.classList.toggle('on', on); el.classList.toggle('paused', st.status === 'pause');
  const sub = st.status === 'run' ? `fino alle ${hhmm(st.end)}` : st.status === 'pause' ? 'In pausa' : 'Scegli i minuti';
  el.innerHTML = `<span class="tm-ring"><svg viewBox="0 0 36 36" aria-hidden="true"><circle class="trk" cx="18" cy="18" r="15.5"/>${pct > 0 ? `<circle class="val" cx="18" cy="18" r="15.5" pathLength="100" stroke-dasharray="${pct.toFixed(2)} 100"/>` : ''}</svg>
      <i class="tm-g">${I.timer}</i><b class="tm-m">${on ? Math.max(1, Math.ceil(ms / MIN)) : ''}</b></span>
    <span class="side-txt"><b>${on ? fmt(ms) : 'Timer studio'}</b><small>${sub}</small></span>`;
  el.title = on ? `Timer di studio: ${fmt(ms)}${st.status === 'pause' ? ' (in pausa)' : `, fino alle ${hhmm(st.end)}`}` : 'Timer di studio';
}

function paintPills() {
  const on = busy(), ms = left();
  $$('[data-tm-pill]').forEach(p => {
    p.hidden = !on;
    if (on) { p.innerHTML = `${st.status === 'pause' ? I.pause : I.timer}<b>${fmt(ms)}</b>`; p.title = 'Timer di studio'; }
  });
}

// il tempo anche nel titolo della scheda del browser: si vede pure da un'altra scheda o app
function paintTitle() {
  const base = document.title.replace(/^(⏱ [^·]*|⏰ Tempo!) · /, '');
  const t = alarm ? `⏰ Tempo! · ${base}` : st.status === 'run' ? `⏱ ${fmt(left())} · ${base}` : base;
  if (t !== document.title) document.title = t;
}

function paintPop() {
  if (!pop || !busy() || !pop.querySelector('.tm-bar')) return;
  const ms = left();
  const b = pop.querySelector('.tm-time b'); b.textContent = fmt(ms); b.classList.toggle('long', ms >= 3600000);
  pop.querySelector('.tm-bar i').style.width = (st.total ? (1 - ms / st.total) * 100 : 0).toFixed(1) + '%';
}

export function syncTimer() { paintSide(); paintPills(); paintTitle(); paintPop(); }

// ---------- il pannellino ----------
function popHTML() {
  if (busy()) {
    const run = st.status === 'run', ms = left();
    return `<div class="tm-bar"><i style="width:${(st.total ? (1 - ms / st.total) * 100 : 0).toFixed(1)}%"></i></div>
      <div class="tm-row">
        <div class="tm-btns">
          <button type="button" class="tm-go round" data-tm="${run ? 'pause' : 'resume'}" title="${run ? 'Pausa' : 'Riprendi'}" aria-label="${run ? 'Pausa' : 'Riprendi'}">${run ? I.pause : I.playFill}</button>
          <button type="button" class="tm-sec" data-tm="plus" title="Aggiungi 5 minuti">+5</button>
          <button type="button" class="tm-sec" data-tm="stop" title="Ferma il timer">${I.stop}</button>
        </div>
        <div class="tm-time"><b class="${ms >= 3600000 ? 'long' : ''}">${fmt(ms)}</b><small>${run ? `finisce alle ${hhmm(st.end)}` : 'in pausa'}</small></div>
      </div>`;
  }
  const labels = [];
  for (let m = 0; m <= MAX; m += 5) labels.push(`<span data-m="${m}" style="left:${m * PX + 1.5}px">${m}</span>`);
  return `<div class="tm-ruler" role="slider" tabindex="0" aria-label="Minuti del timer" aria-valuemin="1" aria-valuemax="${MAX}">
      <div class="tm-strip" style="width:${MAX * PX + 3}px"><div class="tm-labels">${labels.join('')}</div><div class="tm-ticks"></div><div class="tm-ticks on"></div></div>
      <i class="tm-pointer"></i></div>
    <div class="tm-row">
      <button type="button" class="tm-go" data-tm="start">${I.playFill}<span>Avvia timer</span></button>
      <div class="tm-time"><b></b><small></small></div>
    </div>`;
}

// sposta il righello: il minuto scelto finisce sotto il triangolo, i minuti fino a lì sono accesi
function setVal(v, smooth = false) {
  val = Math.max(1, Math.min(MAX, v));
  const r = pop?.querySelector('.tm-ruler'); if (!r) return;
  const strip = r.querySelector('.tm-strip'), on = r.querySelector('.tm-ticks.on'), n = Math.round(val);
  const ease = smooth ? '.25s cubic-bezier(.2,.8,.2,1)' : '0s';
  strip.style.transition = `transform ${ease}`; on.style.transition = `width ${ease}`;
  strip.style.transform = `translateX(${r.clientWidth / 2 - val * PX - 1.5}px)`;
  on.style.width = val * PX + 3 + 'px';
  r.setAttribute('aria-valuenow', n); r.setAttribute('aria-valuetext', `${n} minuti`);
  r.querySelectorAll('.tm-labels span').forEach(s => s.classList.toggle('on', +s.dataset.m <= n));
  const b = pop.querySelector('.tm-time b'); b.textContent = fmt(n * MIN); b.classList.toggle('long', n >= 60);
  pop.querySelector('.tm-time small').textContent = `fino alle ${hhmm(Date.now() + n * MIN)}`;
}

function bindRuler(r) {
  r.addEventListener('pointerdown', e => {
    drag = { x: e.clientX, v: val, moved: false };
    r.setPointerCapture(e.pointerId); r.classList.add('drag');
  });
  r.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > 3) drag.moved = true;
    if (drag.moved) setVal(drag.v - dx / PX);       // trascinando verso sinistra arrivano i minuti più alti
  });
  const up = () => {
    if (!drag) return;
    const d = drag; drag = null; r.classList.remove('drag');
    if (d.moved) return setVal(Math.round(val), true);
    const box = r.getBoundingClientRect();           // un tocco su un punto del righello lo porta al centro
    setVal(Math.round(val + (d.x - (box.left + box.width / 2)) / PX), true);
  };
  r.addEventListener('pointerup', up); r.addEventListener('pointercancel', up);
  r.addEventListener('wheel', e => {
    e.preventDefault();
    wheel += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    const steps = Math.trunc(wheel / 14);
    if (steps) { wheel -= steps * 14; setVal(Math.round(val) + steps, true); }
  }, { passive: false });
  r.addEventListener('keydown', e => {
    const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (k) { e.preventDefault(); setVal(Math.round(val) + k * (e.shiftKey ? 5 : 1), true); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); setVal(e.key === 'Home' ? 1 : MAX, true); }
    else if (e.key === 'Enter') { e.preventDefault(); start(); }
  });
}

// accanto alla barra laterale, all'altezza del pulsante; con la barra fuori dallo schermo sotto la capsula;
// sul telefono in basso, sopra la barra delle schede
function place() {
  if (!pop) return;
  const phone = innerWidth <= 860;
  pop.classList.toggle('sheet', phone);
  pop.classList.remove('below');
  pop.style.left = pop.style.top = '';
  if (phone) return;
  const pw = pop.offsetWidth, ph = pop.offsetHeight;
  const sr = $('#side')?.getBoundingClientRect(), br = $('#side-timer')?.getBoundingClientRect();
  const sideOn = sr && br && sr.right > 0 && sr.left < innerWidth && br.height > 0;
  if (sideOn && (!anchor || anchor.id === 'side-timer')) {
    const top = Math.max(12, Math.min(br.top + br.height / 2 - ph / 2, innerHeight - ph - 12));
    pop.style.left = sr.right + 12 + 'px'; pop.style.top = top + 'px';
    pop.style.setProperty('--arrow', br.top + br.height / 2 - top + 'px');
  } else if (anchor) {
    const ar = anchor.getBoundingClientRect(), x = Math.max(12, Math.min(ar.left, innerWidth - pw - 12));
    pop.classList.add('below');
    pop.style.left = x + 'px'; pop.style.top = ar.bottom + 10 + 'px';
    pop.style.setProperty('--arrow-x', ar.left + ar.width / 2 - x + 'px');
  }
}

function openPop(from) {
  anchor = from || $('#side-timer');
  pop = document.createElement('div');
  pop.className = 'tm-pop';
  pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Timer di studio');
  ($('#app') || document.body).appendChild(pop);
  draw();
  pop.addEventListener('keydown', e => e.stopPropagation());   // i tasti qui dentro non fanno partire le scorciatoie della pagina
  pop.addEventListener('click', e => { const b = e.target.closest('[data-tm]'); if (b) act(b.dataset.tm); });
  requestAnimationFrame(() => pop?.classList.add('tm-in'));
  document.addEventListener('pointerdown', outside, true);
}

function draw() {
  pop.innerHTML = popHTML();
  const r = pop.querySelector('.tm-ruler');
  place();
  if (r) { bindRuler(r); setVal(val); setTimeout(() => r.focus({ preventScroll: true }), 50); }
}

// il pannellino rientra nella barra
function closePop() {
  if (!pop) return;
  const p = pop; pop = null; anchor = null; drag = null;
  document.removeEventListener('pointerdown', outside, true);
  p.classList.remove('tm-in'); p.classList.add('tm-out');
  setTimeout(() => p.remove(), 220);
}

function outside(e) {
  if (pop && !pop.contains(e.target) && !e.target.closest('[data-tm-open]')) closePop();
}

// ---------- comandi ----------
function start(min = Math.round(val)) {
  st = { status: 'run', end: Date.now() + min * MIN, total: min * MIN, min };
  write(); unlockAudio(); askNotify(); closePop(); syncTimer();
}

function act(kind) {
  if (kind === 'start') return start();
  if (kind === 'pause' && st.status === 'run') st = { ...st, status: 'pause', left: left() };
  else if (kind === 'resume' && st.status === 'pause') st = { ...st, status: 'run', end: Date.now() + st.left };
  else if (kind === 'plus' && busy()) { if (st.status === 'run') st.end += 5 * MIN; else st.left += 5 * MIN; st.total += 5 * MIN; }
  else if (kind === 'stop') { st = { status: 'idle', min: st.min }; write(); closePop(); return syncTimer(); }
  write(); syncTimer();
  if (pop) draw();
}

function finish(quiet = false) {
  const cur = read();                                  // un'altra scheda aperta può averlo già chiuso
  if (cur.status !== 'run' || cur.end !== st.end) { st = cur; return syncTimer(); }
  const min = Math.round((st.total || 0) / MIN), end = st.end;
  st = { status: 'idle', min: st.min }; write();
  if (pop && pop.querySelector('.tm-bar')) closePop();
  if (quiet) {                                         // è finito mentre la pagina era chiusa
    if (Date.now() - end < 12 * 3600000) toast(`Il timer di ${min} min è finito alle ${hhmm(end)}`, '', { ms: 6000 });
    return syncTimer();
  }
  chime();
  if (document.visibilityState !== 'visible') { alarm = true; notify(`${min} minuti di studio completati. Fai una pausa!`); }
  toast(`Tempo! ${min} min di studio completati`, '', { action: 'Ancora 5 min', onAction: () => start(5), ms: 12000 });
  syncTimer();
}

// ---------- suono e notifica ----------
let audio = null;
function unlockAudio() {   // il browser lascia suonare solo dopo un clic: lo prepariamo quando premi Avvia
  try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume?.(); } catch { }
}
function chime() {   // tre note morbide, ripetute due volte
  try {
    unlockAudio(); if (!audio) return;
    const t0 = audio.currentTime + 0.05;
    [0, 1.3].forEach(rep => [880, 1174.7, 1568].forEach((f, i) => {
      const o = audio.createOscillator(), g = audio.createGain(), t = t0 + rep + i * 0.2;
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + 1);
    }));
  } catch { }
}
function askNotify() {
  try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch { }
}
function notify(body) {
  try {
    if ('Notification' in window && Notification.permission === 'granted')
      new Notification('Timer di studio finito', { body, icon: '/icons/icon-192.png', tag: 'ls-timer' });
  } catch { }
}

// ---------- avvio ----------
export function initTimer() {
  if (started) return;
  started = true;
  if (st.status === 'run' && st.end <= Date.now()) finish(true);
  // U12: dopo una ricarica il browser tiene muto l'audio finché non c'è un gesto: il primo tocco o tasto lo sblocca,
  // così il suono di fine timer parte anche se il timer era stato avviato prima della ricarica
  for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, unlockAudio, { once: true, capture: true, passive: true });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-tm-open]'); if (!b) return;
    if (pop) return closePop();
    openPop(b);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && pop) { e.stopPropagation(); e.preventDefault(); closePop(); }
  }, true);
  addEventListener('resize', () => place());
  addEventListener('storage', e => { if (e.key === KEY) { st = read(); syncTimer(); if (pop) draw(); } });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && alarm) setTimeout(() => { alarm = false; paintTitle(); }, 4000);
  });
  setInterval(() => { if (st.status === 'run' && Date.now() >= st.end) finish(); else syncTimer(); }, 1000);
  syncTimer();
}

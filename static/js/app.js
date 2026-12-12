// ============ Life SuiteU · avvio, router, orologio, blocco PIN ============
import { S, api, loadAll, onChange, setLockHandler, saveSettings, dispositivo } from './store.js';
import { $, $$, esc, I, GIORNI, MESI, modal, toast, wmo, wxSvg, ascoltaErroriNonGestiti } from './util.js';
ascoltaErroriNonGestiti();   // U7: un errore senza `catch` si vede in un messaggio
import { eventForm } from './forms.js';
import { initDrawer, toggleDrawer, renderDrawerMeta } from './ai.js';
import { openSettings, applyTheme } from './settings.js';
import { initTimer, syncTimer } from './timer.js';
import { initUso } from './uso.js';
import * as suite from './pages/suite.js';
import * as agenda from './pages/agenda.js';
import * as studio from './pages/studio.js';
import * as memoria from './pages/memoria.js';

const PAGES = { suite, agenda, studio, memoria };
// Memoria = il secondo cervello: schede e ripasso dilazionato di tutti gli esami (pages/memoria.js, memoria.js)
const NAV = [['suite', 'Suite', I.home], ['agenda', 'Agenda', I.cal], ['studio', 'Studio AI', I.sheet], ['memoria', 'Memoria', I.brain]];
let current = null, view = null, pending = false, started = false, lastActivity = Date.now(), lastPing = 0;

// ---------- orologio ----------
let ultimoTick = Date.now();
function tick() {
  // il Mac torna dallo stop (o il telefono riapre la pagina): prima di tutto il controllo del blocco (S8)
  if (Date.now() - ultimoTick > 5000 && minutiBlocco()) { document.body.classList.add('ls-velo'); controllaAlRitorno(); }
  ultimoTick = Date.now();
  const d = new Date(), h = d.getHours(), m = d.getMinutes(), s = d.getSeconds();
  const rot = (el, deg) => el && el.setAttribute('transform', `rotate(${deg} 20 20)`);
  rot($('#hh'), (h % 12) * 30 + m * 0.5); rot($('#mh'), m * 6 + s * 0.1); rot($('#sh'), s * 6);
  const time = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  const wd = GIORNI[d.getDay()];
  const date = `${wd[0].toUpperCase() + wd.slice(1)} ${d.getDate()} ${MESI[d.getMonth()]} ${d.getFullYear()}`;
  // nella barra laterale la data corta («lun 30 nov»), intera nel suggerimento; nella schermata del PIN intera
  const short = `${wd.slice(0, 3)} ${d.getDate()} ${MESI[d.getMonth()].slice(0, 3)}`;
  $('#clk-time').textContent = time; $('#clk-date').textContent = short;
  $('#clock').title = `${date} · apri l'agenda`;
  $('#lk-time').textContent = time; $('#lk-date').textContent = date;
}

// ---------- rendering ----------
const isEditing = () => { const a = document.activeElement; return a && view && view.contains(a) && a.matches('input:not([type=checkbox]):not([type=range]), textarea, select, [contenteditable]'); };
// un modulo con qualcosa di scritto (anche se il cursore è passato su un menu o altrove): il ridisegno automatico non lo cancella (U4)
const scrittoAMeta = () => !!view && [...view.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=hidden]):not([type=file]), textarea')]
  .some(el => el.value.trim() && el.value !== el.defaultValue);

function render(force = false) {
  if (!view || !current) return;
  if (!force && isEditing()) { pending = true; return; }
  // mentre trascini un widget della Suite la pagina non si ridisegna: lo farà il salvataggio del nuovo ordine
  if (document.body.classList.contains('wg-dragging')) { pending = true; return; }
  pending = false;
  const y = window.scrollY;
  PAGES[current].render(view);
  syncTimer();   // le capsule del timer nella pagina appena ridisegnata
  window.scrollTo(0, y);
}

function mount(page, params) {
  if (!PAGES[page]) page = 'suite';
  const fresh = document.createElement('main');
  fresh.className = 'view'; fresh.id = 'view';
  (view || $('#view')).replaceWith(fresh); view = fresh;
  current = page;
  view.addEventListener('focusout', () => setTimeout(() => { if (pending && !isEditing()) render(); }, 120));
  document.body.classList.remove('tutor-mode');   // la rimette la pagina Studio quando apri il tutor
  PAGES[page].setRoute?.(params);
  PAGES[page].bind(view, () => render(true));
  setBrand();
  $$('#tabs a, #mtabs a').forEach(a => a.classList.toggle('on', a.dataset.page === page));
  render(true);
  window.scrollTo(0, 0);
}

function route() {
  const [page, ...params] = (location.hash.replace(/^#\/?/, '') || 'suite').split('/');
  if (page === current && page === 'studio') { PAGES.studio.setRoute(params); return render(true); }
  mount(page, params);
}

function weatherChip() {
  const w = S.weather, el = $('#wxchip');
  if (!w || !w.current) { el.innerHTML = ''; return; }
  const [, t] = wmo(w.current.weather_code, w.current.is_day);
  const city = S.settings.city?.name || '';
  el.innerHTML = `<span class="wx-ic">${wxSvg(w.current.weather_code, w.current.is_day)}</span><b>${Math.round(w.current.temperature_2m)}°</b><span class="muted">${esc(city.slice(0, 18))}</span>`;
  el.title = `${t}${city ? ` a ${city}` : ''}`;
}

async function ensureWeather(force) {
  if (S.settings.city?.lat == null) { S.weather = null; return weatherChip(); }
  if (!force && S.weather?._t && Date.now() - S.weather._t < (S.weather.error ? 60000 : 10 * 60000)) return weatherChip();
  try { S.weather = { ...(await api('weather')), _t: Date.now(), _ok: Date.now() }; } catch (e) { S.weather = { ...(S.weather?.current ? S.weather : {}), error: e.message, _t: Date.now() }; }
  weatherChip(); if (current === 'suite' && !scrittoAMeta()) render();
}

// ---------- blocco ----------
let pin = '';
function drawDots() { $('#lk-dots').innerHTML = [...Array(Math.max(4, pin.length))].map((_, i) => `<i class="${i < pin.length ? 'f' : ''}"></i>`).join(''); }

export function showLock(info = {}) {
  $('#lock').hidden = false; pin = ''; drawDots(); $('#lk-msg').textContent = '';
  toggleDrawer(false);
  // i moduli aperti si nascondono, non si chiudono: dopo il PIN tornano con quello che avevi scritto (U1)
  $$('.modal-wrap').forEach(m => { m.style.display = 'none'; m.dataset.lockHidden = '1'; });
  if (view) view.innerHTML = '';
  $('#app').hidden = true;
  const lanBlocked = info.code === 'pin_required_for_lan';
  $('#lk-title').textContent = lanBlocked ? 'Accesso dalla rete non attivo' : 'Inserisci il PIN';
  $('#lk-pad').hidden = $('#lk-dots').hidden = lanBlocked;
  if (lanBlocked) $('#lk-msg').innerHTML = '<span style="color:var(--ink-2);font-weight:500">Per usare la Life SuiteU da questo dispositivo, imposta prima un PIN dal ' + dispositivo() + ' in Impostazioni → PIN e sicurezza.</span>';
}

async function tryUnlock() {
  if (pin.length < 4) return;
  try {
    await api('auth/unlock', { method: 'POST', body: { pin } });
    $('#lock').hidden = true; pin = ''; lastActivity = Date.now();
    if (!started) await start(); else { await loadAll(); $('#app').hidden = false; render(true); }
    $$('.modal-wrap[data-lock-hidden]').forEach(m => { m.style.display = ''; m.removeAttribute('data-lock-hidden'); });
  } catch (e) {
    $('#lk-msg').textContent = e.message; pin = ''; drawDots();
    $('.lock-card').classList.remove('shake'); void $('.lock-card').offsetWidth; $('.lock-card').classList.add('shake');
  }
}

async function lockNow() {
  showLock();   // prima si nasconde tutto, poi si avvisa il server
  try { await api('auth/lock', { method: 'POST' }); } catch { }
}

// S8: con il PIN e il blocco automatico, quando la pagina non si vede il contenuto si copre (anteprima delle app del
// telefono, un'altra scheda, il Mac che va in stop). Al ritorno si scopre solo se la sessione è ancora valida e il
// tempo del blocco non è passato: altrimenti compare il PIN, senza mostrare i dati nemmeno per un attimo
const minutiBlocco = () => { const min = +S.settings?.security?.autolock_min || 0; return started && S.settings?.pin_set && min > 0 ? min : 0; };
let controllando = false;
async function controllaAlRitorno() {
  const min = minutiBlocco();
  if (!min || !$('#lock').hidden || controllando) { if (!controllando) document.body.classList.remove('ls-velo'); return; }
  controllando = true;
  try {
    if (Date.now() - lastActivity > min * 60000) await lockNow();
    else {
      const st = await (await fetch('/api/auth/status', { credentials: 'same-origin', headers: { 'X-LS-Auto': '1' } })).json();
      if (!st.unlocked) showLock();
    }
  } catch { } finally {
    controllando = false;
    document.body.classList.remove('ls-velo');
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { if (minutiBlocco()) document.body.classList.add('ls-velo'); }
  else controllaAlRitorno();
});

function initLock() {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'];
  $('#lk-pad').innerHTML = keys.map(k => `<button data-k="${k}" class="${k === 'del' || k === 'ok' ? 'ghost' : ''}">${k === 'del' ? 'Cancella' : k === 'ok' ? 'Sblocca' : k}</button>`).join('');
  $('#lk-pad').onclick = e => { const b = e.target.closest('[data-k]'); if (b) press(b.dataset.k); };
  document.addEventListener('keydown', e => {
    if ($('#lock').hidden) return;
    if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del'); else if (e.key === 'Enter') press('ok');
  });
  function press(k) {
    $('#lk-msg').textContent = '';
    if (k === 'del') pin = pin.slice(0, -1); else if (k === 'ok') return tryUnlock(); else if (pin.length < 8) pin += k;
    drawDots(); if (pin.length === 8) tryUnlock();
  }
  setLockHandler(info => { if ($('#lock').hidden) showLock(info); });
  // M1: in cattura sulla finestra, prima di tutti: il ripasso e i palazzi fermano i tasti che usano, e prima un ripasso
  // fatto solo con la tastiera non contava come attività (il blocco automatico scattava a metà)
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(ev => window.addEventListener(ev, () => { lastActivity = Date.now(); }, { passive: true, capture: true }));
  setInterval(() => {
    const min = +S.settings?.security?.autolock_min || 0;
    if (started && S.settings?.pin_set && min > 0 && $('#lock').hidden && Date.now() - lastActivity > min * 60000) lockNow();
    // stai lavorando (anche solo scrivendo in un modulo, senza salvare): la sessione sul server si rinnova, così al
    // salvataggio non è scaduta (U1). Al massimo una richiesta al minuto
    else if (started && S.settings?.pin_set && min > 0 && $('#lock').hidden && Date.now() - lastActivity < 60000 && Date.now() - lastPing > 60000) {
      lastPing = Date.now();
      fetch('/api/auth/status', { credentials: 'same-origin' }).catch(() => { });
    }
  }, 15000);
}

// ---------- barra laterale ----------
// Aperta (icone e nomi) o stretta (solo icone): è una preferenza di chi guarda e resta solo in questo browser.
// Il tutor ha la sua, di base stretta, così chat e materiali hanno più spazio. Con un file aperto nel
// visualizzatore la barra resta stretta. Sul telefono la barra scorre sopra la pagina dal pulsante del menu.
const SIDE_KEY = 'ls-side';
const sidePref = (() => { try { return JSON.parse(localStorage.getItem(SIDE_KEY)) || {}; } catch { return {}; } })();
const phone = () => matchMedia('(max-width: 860px)').matches;
const mainOpen = () => sidePref.main ?? innerWidth >= 1200;

function applySide() {
  document.body.classList.toggle('side-closed', !mainOpen());
  document.body.classList.toggle('side-tutor-open', !!sidePref.tutor);
}

function toggleSide() {
  const b = document.body;
  // sul telefono e con un file aperto accanto la barra si apre sopra la pagina: qui il pulsante la richiude
  if (phone() || b.classList.contains('vw-open')) return closeMenu();
  if (b.classList.contains('tutor-mode')) sidePref.tutor = !sidePref.tutor; else sidePref.main = !mainOpen();
  try { localStorage.setItem(SIDE_KEY, JSON.stringify(sidePref)); } catch { }
  applySide();
  // a fine animazione si risistemano le pagine che misurano gli spazi (la settimana della Suite, i grafici)
  setTimeout(() => dispatchEvent(new Event('resize')), 300);
}

const openMenu = () => document.body.classList.add('side-m-open');
const closeMenu = () => document.body.classList.remove('side-m-open');

function initHeader() {
  // nella barra laterale ogni pulsante è un riquadro (sb-ic) con l'icona del suo colore: Suite arancione, Agenda rossa,
  // Studio AI viola, Memoria blu; Nuovo evento e Assistente AI sono tondi pieni. Lo stile (opaco o vetro) lo fa il CSS.
  // In basso sul telefono icone semplici
  const NAV_C = { suite: 'orange', agenda: 'red', studio: 'violet', memoria: 'blue' };
  $('#tabs').innerHTML = NAV.map(([k, l, ic], i) => `<a href="#/${k}" data-page="${k}" title="${l} (${i + 1})"><i class="sb-ic sb-${NAV_C[k]}">${ic}</i><span>${l}</span></a>`).join('');
  $('#mtabs').innerHTML = NAV.map(([k, l, ic]) => `<a href="#/${k}" data-page="${k}">${ic}<span>${l}</span></a>`).join('');
  $$('[data-act=newev]').forEach(b => { b.innerHTML = b.classList.contains('side-btn') ? `<i class="sb-ic sb-round sb-gold">${I.plus}</i><span>Nuovo evento</span>` : I.plus; });
  $$('[data-act=ai]').forEach(b => { b.innerHTML = b.classList.contains('side-btn') ? `<i class="sb-ic sb-round sb-ai">${I.sparkAi}</i><span>Assistente AI</span>` : I.spark; });
  $('[data-act=settings]').innerHTML = `<i class="sb-ic">${I.gear}</i><span>Impostazioni</span>`;
  $('#btn-lock').innerHTML = `<i class="sb-ic">${I.lock}</i><span>Blocca</span>`;
  $('#side-toggle').innerHTML = I.sidebar; $('[data-act=menu]').innerHTML = I.menu;
  $('#clock').onclick = () => { location.hash = '#/agenda'; };
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act !== 'menu' && act !== 'side') closeMenu();
    if (act === 'newev') eventForm();
    else if (act === 'ai') toggleDrawer();
    else if (act === 'settings') openSettings();
    else if (act === 'lock') lockNow();
    else if (act === 'side') toggleSide();
    else if (act === 'menu') openMenu();
  });
  addEventListener('resize', () => { if (!phone()) closeMenu(); });
  applySide();
}

// in alto nella barra: il nome dell'utente; sul telefono il nome della pagina e la sua descrizione
function setBrand() {
  if (!current) return;
  const name = (S.settings?.name || '').trim();
  $('#pg-title').textContent = name || 'Life SuiteU';
  $('#pg-sub').textContent = name ? 'Life SuiteU' : PAGES[current].subtitle;
  $('#m-title').textContent = PAGES[current].title;
  $('#m-sub').textContent = PAGES[current].subtitle;
  document.title = `${PAGES[current].title} · ${name || 'Life SuiteU'}`;
}

function syncChrome() {
  $('#btn-lock').hidden = !S.settings?.pin_set;
  weatherChip();
  setBrand();
}

// ---------- benvenuto ----------
function onboarding() {
  let seen = null; try { seen = localStorage.getItem('ls_welcome'); } catch { }
  if (S.settings.name || seen) return;
  const m = modal({
    title: 'Benvenuto nella tua Life SuiteU',
    body: `<p style="line-height:1.6;color:var(--ink-2)">Tutto gira sul tuo ${dispositivo()}: server, database e file restano qui. Tre spazi: la <b>Suite</b> per la giornata, l'<b>Agenda</b> per il calendario e lo <b>Studio AI</b> per i corsi universitari, con un tutor intelligente.</p>
      <label class="f">Come ti chiami?<input class="in" id="wname" placeholder="Il tuo nome"></label>`,
    footer: `<button class="btn ghost" data-close>Più tardi</button><button class="btn accent" data-ok>Iniziamo</button>`,
    onClose: () => { try { localStorage.setItem('ls_welcome', '1'); } catch { } },
  });
  const ok = async () => {
    const n = $('#wname', m.el).value.trim();
    if (n) await saveSettings({ name: n });
    m.close(); openSettings('generale'); toast('Imposta la città per il meteo, poi il PIN in "PIN e sicurezza"');
  };
  $('[data-ok]', m.el).onclick = ok; $('#wname', m.el).onkeydown = e => { if (e.key === 'Enter') ok(); };
}

// ---------- avvio ----------
async function start() {
  await loadAll();
  started = true;
  applyTheme();
  $('#app').hidden = false;
  initDrawer();
  syncChrome();
  initTimer();
  initUso();      // i minuti di utilizzo per il widget «Utilizzo»
  route();
  ensureWeather();
  onboarding();
}

onChange(what => {
  if (!started) return;
  if (what === 'settings' || what === 'all' || what === 'security') { syncChrome(); applyTheme(); }
  if (what === 'city') ensureWeather(true);
  if (what === 'ai' || what === 'all' || what === 'settings') renderDrawerMeta();
  render();
});

window.addEventListener('hashchange', () => { closeMenu(); if (started) route(); });
document.addEventListener('keydown', e => {
  // Esc chiude prima la barra aperta sopra la pagina, senza chiudere anche il PDF aperto accanto
  if (e.key === 'Escape' && document.body.classList.contains('side-m-open')) { e.stopPropagation(); return closeMenu(); }
  if (!started || !$('#lock').hidden || document.querySelector('.modal-wrap') || e.metaKey || e.ctrlKey || e.altKey) return;
  const a = document.activeElement; if (a && a.matches('input, textarea, select, [contenteditable]')) return;
  if (e.key === 'n') { e.preventDefault(); eventForm(); }
  else if (e.key === 'a') { e.preventDefault(); toggleDrawer(); }
  else if (e.key === '1') location.hash = '#/suite';
  else if (e.key === '2') location.hash = '#/agenda';
  else if (e.key === '3') location.hash = '#/studio';
  else if (e.key === '4') location.hash = '#/memoria';
  else if (current === 'agenda') agenda.keys(e, () => render(true));
});

setInterval(tick, 1000); tick();
// aggiorna "ora", saluto e linea del tempo; sincronizza i dati ogni 3 minuti
setInterval(() => { if (started && $('#lock').hidden && current !== 'studio' && !scrittoAMeta()) render(); }, 60000);
setInterval(async () => {
  if (!started || !$('#lock').hidden || document.visibilityState !== 'visible' || isEditing() || document.querySelector('.modal-wrap')) return;
  try { await loadAll(); } catch { }
}, 180000);
setInterval(() => { if (started) ensureWeather(); }, 10 * 60000);

(async function boot() {
  applyTheme({});
  initHeader();
  initLock();
  try {
    const st = await (await fetch('/api/auth/status', { credentials: 'same-origin' })).json();
    if (!st.unlocked) return showLock(!st.pin_set && !st.local ? { code: 'pin_required_for_lan' } : {});
    await start();
  } catch (e) {
    document.body.insertAdjacentHTML('beforeend', `<div class="glass" style="position:fixed;inset:auto 20px 20px;padding:18px">Impossibile avviare la Life SuiteU: ${esc(e.message)}</div>`);
  }
})();

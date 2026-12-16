// ============ AGENDA ============
import { S, db, catColor, courseColor, shownColor } from '../store.js';
import { $, $$, esc, I, today, parse, iso, addDays, mondayOf, GIORNI, GIORNI_BREVI, MESI, fmtLong, fmtShort, toMin, nowHM, hexA } from '../util.js';
import { eventForm, eventView } from '../forms.js';
import { goalProgress } from './suite.js';
import { eventCard, handleEventClick } from '../components.js';
import { apriRipianifica } from '../ripianifica.js';
import { eliminaConConferma } from '../selezione.js';

const st = { mode: 'mese', anchor: today(), sel: today(), q: '', pick: false, picked: new Set(), hidden: new Set(JSON.parse(localStorageGet('ls_hidden_cats') || '[]')) };
function localStorageGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function localStorageSet(k, v) { try { localStorage.setItem(k, v); } catch { } }
const HOUR = 52;

// ---- modalità «Seleziona»: le spunte sugli eventi e la barra in basso (eliminazione multipla, vedi selezione.js)
const pk = id => `<span class="pk ${st.picked.has(id) ? 'on' : ''}" aria-hidden="true">${I.check}</span>`;
const pc = id => st.picked.has(id) ? ' picked' : '';

const visible = () => S.events.filter(e => !st.hidden.has(e.category));
const evOn = d => visible().filter(e => e.date === d).sort((a, b) => (b.all_day - a.all_day) || (a.start || '').localeCompare(b.start || ''));
const hl = (text, q) => { const s = esc(text || ''); if (!q) return s; const i = s.toLowerCase().indexOf(esc(q).toLowerCase()); return i < 0 ? s : s.slice(0, i) + '<mark>' + s.slice(i, i + esc(q).length) + '</mark>' + s.slice(i + esc(q).length); };

function headerTitle() {
  const a = parse(st.anchor);
  if (st.mode === 'mese') return `${MESI[a.getMonth()]} ${a.getFullYear()}`;
  if (st.mode === 'giorno') return fmtLong(a);
  const m = mondayOf(a), e = addDays(m, 6);
  return m.getMonth() === e.getMonth() ? `${m.getDate()}–${e.getDate()} ${MESI[m.getMonth()]} ${m.getFullYear()}` : `${m.getDate()} ${MESI[m.getMonth()].slice(0, 3)} – ${e.getDate()} ${MESI[e.getMonth()].slice(0, 3)} ${e.getFullYear()}`;
}

function monthHTML() {
  const a = parse(st.anchor), first = new Date(a.getFullYear(), a.getMonth(), 1), start = mondayOf(first), t = today();
  let h = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'].map(d => `<div class="dow">${d}</div>`).join('');
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i), k = iso(d), evs = evOn(k);
    const tasks = S.tasks.filter(x => !x.done && x.due === k).length;
    const exam = S.courses.find(c => c.exam_date === k);
    h += `<div class="mcell ${d.getMonth() !== a.getMonth() ? 'other' : ''} ${k === t ? 'today' : ''} ${k === st.sel ? 'sel' : ''} ${evs.length ? 'has' : ''}" data-day="${k}">
      <div class="row" style="gap:4px"><span class="n">${d.getDate()}</span>${exam ? `<span class="pill" style="background:${courseColor(exam)};color:#fff;font-size:9.5px;padding:2px 6px">Esame</span>` : ''}${tasks ? `<span class="muted" style="font-size:10.5px;margin-left:auto">${tasks} task</span>` : ''}</div>
      ${evs.slice(0, 3).map(e => `<div class="ev-chip ${e.done ? 'done' : ''}${pc(e.id)}" data-ev="${esc(e.id)}" style="background:${hexA(catColor(e.category), .2)};border-color:${catColor(e.category)}">${pk(e.id)}${e.start && !e.all_day ? `<b>${esc(e.start)}</b> ` : ''}${esc(e.title)}</div>`).join('')}
      ${evs.length > 3 ? `<span class="more">+${evs.length - 3} altri</span>` : ''}</div>`;
  }
  return `<div class="month">${h}</div>`;
}

function lanes(evs) {
  const timed = evs.filter(e => !e.all_day && e.start).map(e => ({ e, s: toMin(e.start), f: Math.max(toMin(e.end || e.start) || 0, toMin(e.start) + 30) })).sort((a, b) => a.s - b.s);
  const ends = [];
  timed.forEach(x => { let l = ends.findIndex(end => end <= x.s); if (l < 0) { l = ends.length; ends.push(0); } ends[l] = x.f; x.lane = l; });
  timed.forEach(x => x.n = ends.length);
  return timed;
}

function gridHTML(days) {
  const t = today(), nowM = toMin(nowHM());
  let heads = `<div class="head hcol"></div>`, cols = '';
  for (const k of days) {
    const d = parse(k), evs = evOn(k), allday = evs.filter(e => e.all_day || !e.start);
    heads += `<div class="head ${k === t ? 'today' : ''}" data-day="${k}">${GIORNI_BREVI[d.getDay()]}<b>${d.getDate()}</b>
      ${allday.length ? `<div class="allday">${allday.map(e => `<div class="ev-chip ${e.done ? 'done' : ''}${pc(e.id)}" data-ev="${e.id}" style="background:${hexA(catColor(e.category), .22)};border-color:${catColor(e.category)}">${pk(e.id)}${esc(e.title)}</div>`).join('')}</div>` : ''}</div>`;
    cols += `<div class="daycol" data-slot="${k}" style="height:${24 * HOUR}px">
      ${lanes(evs).map(x => { const c = catColor(x.e.category); return `<div class="blk ${x.e.done ? 'done' : ''}${pc(x.e.id)}" data-ev="${x.e.id}" style="top:${x.s / 60 * HOUR}px;height:${Math.max(24, (x.f - x.s) / 60 * HOUR - 2)}px;left:calc(${x.lane / x.n * 100}% + 3px);width:calc(${100 / x.n}% - 6px);right:auto;background:${hexA(c, .24)};border-color:${c}">
        <b>${pk(x.e.id)}${esc(x.e.title)}</b>${esc(x.e.start)}${x.e.end ? '–' + esc(x.e.end) : ''}${x.e.location ? '<br>' + esc(x.e.location) : ''}</div>`; }).join('')}
      ${k === t ? `<div class="nowbar" style="top:${nowM / 60 * HOUR}px"></div>` : ''}</div>`;
  }
  const hours = `<div class="hours hcol">${[...Array(24)].map((_, h) => `<div>${h ? String(h).padStart(2, '0') + ':00' : ''}</div>`).join('')}</div>`;
  return `<div class="tgrid" id="tgrid" style="--cols:${days.length};grid-template-rows:auto 1fr">${heads}${hours}${cols}</div>`;
}

function calendarHTML() {
  if (st.mode === 'mese') return monthHTML();
  if (st.mode === 'giorno') return gridHTML([st.anchor]);
  const m = mondayOf(parse(st.anchor));
  return gridHTML([...Array(7)].map((_, i) => iso(addDays(m, i))));
}

// la data arriva dalla settimana della Suite (#/agenda/2026-11-18)
export function setRoute(params) {
  if (params[0] && /^\d{4}-\d{2}-\d{2}$/.test(params[0])) { st.sel = st.anchor = params[0]; st.q = ''; }
}

const evCard = e => eventCard(e, { pick: st.picked.has(e.id) });

function dayPanelHTML() {
  if (st.q.trim()) return searchHTML();
  const d = parse(st.sel), k = st.sel, evs = evOn(k);
  const tasks = S.tasks.filter(x => x.due === k);
  const goals = S.goals.filter(g => g.deadline === k);
  const exams = S.courses.filter(c => c.exam_date === k);
  return `<div class="dp-date"><div class="big">${String(d.getDate()).padStart(2, '0')}</div><div><b>${GIORNI[d.getDay()]}</b><span class="muted">${MESI[d.getMonth()]} ${d.getFullYear()} · ${evs.length} event${evs.length === 1 ? 'o' : 'i'}</span></div>
      ${st.pick && evs.length ? `<button class="btn ghost sm dp-pick" data-pick-day="${k}" title="Spunta o togli tutti gli eventi di questo giorno">${evs.every(e => st.picked.has(e.id)) ? 'Togli il giorno' : 'Seleziona il giorno'}</button>` : ''}
      <button class="icon-btn" style="${st.pick && evs.length ? '' : 'margin-left:auto'}" data-new-on="${k}" title="Nuovo evento in questo giorno">${I.plus}</button></div>
    <div class="list scroll" style="gap:10px;flex:1">
      ${exams.map(c => `<a class="exam" href="#/studio/${c.id}" style="text-decoration:none;color:inherit"><div class="days" style="background:${courseColor(c)}">🎓</div><div class="grow"><b>Esame: ${esc(c.name)}</b><div class="muted" style="font-size:12px">Apri il corso nello Studio</div></div></a>`).join('')}
      ${evs.map(evCard).join('') || (exams.length ? '' : `<div class="empty"><b>Nessun evento</b>Clicca + per aggiungerne uno.</div>`)}
      ${tasks.length ? `<h4 class="muted" style="font-size:11px;text-transform:uppercase;letter-spacing:.06em;margin-top:4px">Attività in scadenza</h4>${tasks.map(x => `<div class="task ${x.done ? 'done' : ''}" data-id="${x.id}"><button class="chk" data-toggle>${I.check}</button><span class="dot prio-${x.priority}"></span><span class="t">${esc(x.title)}</span></div>`).join('')}` : ''}
      ${goals.length ? `<h4 class="muted" style="font-size:11px;text-transform:uppercase;letter-spacing:.06em;margin-top:4px">Scadenze obiettivi</h4>${goals.map(g => `<div class="goal"><div class="goal-top">${I.target.replace('<svg', '<svg width="16" height="16"')}<b>${esc(g.title)}</b><span class="muted">${goalProgress(g)}%</span></div><div class="prog"><i style="width:${goalProgress(g)}%"></i></div></div>`).join('')}` : ''}
    </div>`;
}

// gli eventi trovati dalla ricerca (sono anche «quelli visibili» quando si cerca)
function eventiRicerca() {
  const q = st.q.trim().toLowerCase(), has = (...f) => f.some(v => (v || '').toLowerCase().includes(q));
  return S.events.filter(e => has(e.title, e.location, e.notes, e.category, S.courses.find(c => c.id === e.course_id)?.name)).sort((a, b) => b.date.localeCompare(a.date));
}

function searchHTML() {
  const q = st.q.trim().toLowerCase(), has = (...f) => f.some(v => (v || '').toLowerCase().includes(q));
  const evs = eventiRicerca();
  const goals = S.goals.filter(g => has(g.title, g.description, g.category));
  const tasks = S.tasks.filter(x => has(x.title, x.notes));
  const courses = S.courses.filter(c => has(c.name, c.professor, c.code));
  const n = evs.length + goals.length + tasks.length + courses.length;
  const item = (kind, title, sub, attrs, pre = '', cls = '') => `<div class="res-item${cls}" ${attrs}>${pre}<span class="k">${kind}</span><div class="grow"><b>${hl(title, st.q.trim())}</b><div class="muted" style="font-size:12px">${sub}</div></div></div>`;
  return `<div class="card-h"><h3>Risultati</h3><span class="sub">${n} per “${esc(st.q)}”</span><div class="right"><button class="btn ghost sm" data-clear-q>Chiudi</button></div></div>
    <div class="list scroll" style="flex:1">
      ${goals.map(g => item('Obiettivo', g.title, `${goalProgress(g)}% · ${g.deadline ? 'scadenza ' + fmtShort(g.deadline) : 'senza scadenza'}`, g.deadline ? `data-go="${g.deadline}"` : '')).join('')}
      ${evs.map(e => item('Evento', e.title, `${fmtShort(e.date)} ${parse(e.date).getFullYear()}${e.start ? ' · ' + esc(e.start) : ''}${e.location ? ' · ' + hl(e.location, st.q.trim()) : ''}`, st.pick ? `data-ev="${esc(e.id)}"` : `data-go="${esc(e.date)}"`, st.pick ? pk(e.id) : '', pc(e.id))).join('')}
      ${tasks.map(x => item('Attività', x.title, `${x.done ? 'completata' : 'aperta'}${x.due ? ' · ' + fmtShort(x.due) : ''}`, x.due ? `data-go="${x.due}"` : '')).join('')}
      ${courses.map(c => item('Corso', c.name, c.exam_date ? 'esame ' + fmtShort(c.exam_date) : 'nessuna data d\'esame', c.exam_date ? `data-go="${c.exam_date}"` : '')).join('')}
      ${n ? '' : '<div class="empty">Nessun risultato.</div>'}
    </div>`;
}

// gli eventi che si vedono adesso: quelli trovati dalla ricerca, o i giorni mostrati (mese: tutte e 42 le caselle), con il
// filtro delle categorie. «Seleziona tutti quelli visibili» spunta questi.
function eventiVisibili() {
  if (st.q.trim()) return eventiRicerca();
  const a = parse(st.anchor);
  const giorni = st.mode === 'mese' ? [...Array(42)].map((_, i) => iso(addDays(mondayOf(new Date(a.getFullYear(), a.getMonth(), 1)), i)))
    : st.mode === 'giorno' ? [st.anchor] : [...Array(7)].map((_, i) => iso(addDays(mondayOf(a), i)));
  const set = new Set(giorni);
  return visible().filter(e => set.has(e.date));
}
const scelti = () => [...st.picked].map(id => S.events.find(e => e.id === id)).filter(Boolean);

function pickBarHTML() {
  const n = st.picked.size, vis = eventiVisibili(), tutti = vis.length > 0 && vis.every(e => st.picked.has(e.id));
  return `<span class="pk-n" role="status" aria-live="polite">${n ? `${n} ${n === 1 ? 'selezionato' : 'selezionati'}` : 'Nessun evento selezionato'}<small>${vis.length} visibili</small></span>
    <button class="btn ghost sm pk-btn" data-pick-all ${vis.length ? '' : 'disabled'}>${tutti ? 'Togli tutti quelli visibili' : 'Seleziona tutti quelli visibili'}</button>
    <button class="btn ghost sm pk-btn" data-pick-off>Fine</button>
    <button class="btn danger pk-btn" data-pick-del ${n ? '' : 'disabled'}>${I.trash} Elimina${n ? ` (${n})` : ''}</button>`;
}
// aggiorna le spunte e la barra senza ridisegnare la pagina (la griglia resta dov'è scorsa)
function aggiornaSpunte(view) {
  $$('[data-ev]', view).forEach(el => { const on = st.picked.has(el.dataset.ev); el.classList.toggle('picked', on); el.querySelector('.pk')?.classList.toggle('on', on); });
  const bar = $('.pick-bar', view); if (bar) bar.innerHTML = pickBarHTML();
  const dp = $('[data-pick-day]', view);
  if (dp) { const evs = evOn(dp.dataset.pickDay); dp.textContent = evs.length && evs.every(e => st.picked.has(e.id)) ? 'Togli il giorno' : 'Seleziona il giorno'; }
}

export function render(view) {
  for (const id of [...st.picked]) if (!S.events.some(e => e.id === id)) st.picked.delete(id);   // eliminati o spariti intanto
  const cats = S.settings.categories || [];
  view.innerHTML = `<section class="cal-wrap glass${st.pick ? ' pick' : ''}">
      <div class="cal-tools">
        <h2>${headerTitle()}</h2>
        <div class="row" style="gap:4px"><button class="icon-btn sm" data-nav="-1" title="Precedente">${I.left}</button><button class="btn ghost sm" data-today>Oggi</button><button class="icon-btn sm" data-nav="1" title="Successivo">${I.right}</button></div>
        <div class="seg" data-viewmode>${['mese', 'settimana', 'giorno'].map(m => `<button data-m="${m}" class="${m === st.mode ? 'on' : ''}">${m[0].toUpperCase() + m.slice(1)}</button>`).join('')}</div>
        <button class="btn ${st.pick ? 'accent' : 'ghost'} sm" data-pick-toggle aria-pressed="${st.pick}" title="Spunta più eventi per eliminarli insieme">${I.check} ${st.pick ? 'Fine selezione' : 'Seleziona'}</button>
        <button class="btn ghost sm" data-replan title="Sposta negli spazi liberi le sessioni di studio sovrapposte o fuori posto, con l'anteprima prima di applicare">${I.refresh} Ripianifica lo studio</button>
        <label class="search">${I.search}<input class="in" id="agq" placeholder="Cerca eventi, obiettivi, attività…" value="${esc(st.q)}" autocomplete="off"></label>
      </div>
      <div class="cat-filter">${cats.map(c => `<button data-cat="${esc(c.name)}" class="${st.hidden.has(c.name) ? 'off' : ''}"><span class="dot" style="background:${shownColor(c.color)}"></span>${esc(c.name)}</button>`).join('')}</div>
      <div id="calbody" style="flex:1;display:flex;flex-direction:column;min-height:0">${calendarHTML()}</div>
      ${st.pick ? `<div class="pick-bar" role="toolbar" aria-label="Selezione di eventi">${pickBarHTML()}</div>` : ''}
    </section>
    <aside class="day-panel glass" id="daypanel">${dayPanelHTML()}</aside>`;
  const g = $('#tgrid', view);
  if (g) g.scrollTop = Math.max(0, ((toMin(nowHM()) / 60) - 2) * HOUR);
}

function shift(dir) {
  const a = parse(st.anchor);
  if (st.mode === 'mese') st.anchor = iso(new Date(a.getFullYear(), a.getMonth() + dir, 1));
  else st.anchor = iso(addDays(a, dir * (st.mode === 'settimana' ? 7 : 1)));
  if (st.mode === 'giorno') st.sel = st.anchor;
}

export function bind(view, rerender) {
  view.addEventListener('click', async e => {
    const el = e.target;
    // ---- modalità «Seleziona»
    if (el.closest('[data-pick-toggle]')) { st.pick = !st.pick; st.picked.clear(); return rerender(); }
    if (el.closest('[data-pick-off]')) { st.pick = false; st.picked.clear(); return rerender(); }
    if (el.closest('[data-pick-all]')) {
      const vis = eventiVisibili(), tutti = vis.every(x => st.picked.has(x.id));
      vis.forEach(x => tutti ? st.picked.delete(x.id) : st.picked.add(x.id));
      return aggiornaSpunte(view);
    }
    const pd = el.closest('[data-pick-day]');
    if (pd) { const evs = evOn(pd.dataset.pickDay), tutti = evs.every(x => st.picked.has(x.id)); evs.forEach(x => tutti ? st.picked.delete(x.id) : st.picked.add(x.id)); return aggiornaSpunte(view); }
    if (el.closest('[data-pick-del]')) {
      const evs = scelti(); if (!evs.length) return;
      if (await eliminaConConferma(evs)) { st.picked.clear(); st.pick = false; rerender(); }
      return;
    }
    if (st.pick && !el.closest('a')) {      // con la selezione accesa un clic su un evento lo spunta, non lo apre
      const pe = el.closest('[data-ev]');
      if (pe) { e.stopPropagation(); const id = pe.dataset.ev; st.picked.has(id) ? st.picked.delete(id) : st.picked.add(id); return aggiornaSpunte(view); }
    }
    if (await handleEventClick(el)) return;                 // schede evento nel pannello del giorno
    if (el.closest('[data-stop]')) return;
    const evEl = el.closest('[data-ev]'); if (evEl) { e.stopPropagation(); const ev = S.events.find(x => x.id === evEl.dataset.ev); st.sel = ev.date; rerender(); return eventView(ev); }
    const nav = el.closest('[data-nav]'); if (nav) { shift(+nav.dataset.nav); return rerender(); }
    if (el.closest('[data-today]')) { st.anchor = st.sel = today(); return rerender(); }
    // solo i pulsanti Mese/Settimana/Giorno (la pagina intera ha data-mode per il tema: non va usato qui)
    const m = el.closest('[data-viewmode] button[data-m]'); if (m) { st.mode = m.dataset.m; st.anchor = st.sel; return rerender(); }
    const cat = el.closest('[data-cat]'); if (cat) { const n = cat.dataset.cat; st.hidden.has(n) ? st.hidden.delete(n) : st.hidden.add(n); localStorageSet('ls_hidden_cats', JSON.stringify([...st.hidden])); return rerender(); }
    const nd = el.closest('[data-new-on]'); if (nd) return eventForm(null, { date: nd.dataset.newOn });
    const go = el.closest('[data-go]'); if (go) { st.sel = st.anchor = go.dataset.go; st.q = ''; return rerender(); }
    if (el.closest('[data-clear-q]')) { st.q = ''; return rerender(); }
    if (el.closest('[data-replan]')) return apriRipianifica();
    const tk = el.closest('.task [data-toggle]'); if (tk) { const x = S.tasks.find(t => t.id === tk.closest('.task').dataset.id); return db.set('tasks', x.id, { done: !x.done }); }
    const day = el.closest('[data-day]'); if (day) { st.sel = day.dataset.day; if (st.mode !== 'mese') st.anchor = st.sel; $$('.mcell.sel', view).forEach(c => c.classList.remove('sel')); day.classList.add('sel'); $('#daypanel').innerHTML = dayPanelHTML(); return; }
    const slot = el.closest('[data-slot]');
    if (slot && st.pick) { st.sel = slot.dataset.slot; $('#daypanel').innerHTML = dayPanelHTML(); return; }   // selezionando non si crea
    if (slot) {
      const y = e.clientY - slot.getBoundingClientRect().top, mins = Math.floor(y / HOUR * 2) * 30;
      const hm = m2 => `${String(Math.floor(m2 / 60) % 24).padStart(2, '0')}:${String(m2 % 60).padStart(2, '0')}`;
      st.sel = slot.dataset.slot; $('#daypanel').innerHTML = dayPanelHTML();
      return eventForm(null, { date: slot.dataset.slot, start: hm(mins), end: hm(Math.min(mins + 60, 23 * 60 + 59)) });
    }
  });
  view.addEventListener('dblclick', e => { const d = e.target.closest('.mcell'); if (d && !st.pick && !e.target.closest('[data-ev]')) eventForm(null, { date: d.dataset.day }); });
  view.addEventListener('input', e => { if (e.target.id === 'agq') { st.q = e.target.value; $('#daypanel').innerHTML = dayPanelHTML(); } });
  view.addEventListener('keydown', e => { if (e.target.id === 'agq' && e.key === 'Escape') { st.q = ''; e.target.value = ''; $('#daypanel').innerHTML = dayPanelHTML(); } });
}

export function keys(e, rerender) {
  if (e.key === 'Escape' && st.pick) { st.pick = false; st.picked.clear(); return rerender(); }
  if (e.key === 'ArrowLeft') { shift(-1); rerender(); }
  if (e.key === 'ArrowRight') { shift(1); rerender(); }
  if (e.key === 't') { st.anchor = st.sel = today(); rerender(); }
}

export const title = 'Agenda';
export const subtitle = 'Il tuo calendario';

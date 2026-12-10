// ============ SUITE: la giornata, a widget ============
// Ogni sezione è un widget (widgets.js) con le sue misure: Piccolo, Medio, Grande e, sul Mac, Molto grande (la
// sezione intera, com'era prima). Il layout (quali widget, in che ordine, di che misura) si salva nelle impostazioni.
import { S, api, db, catColor, courseColor } from '../store.js';
import { $, $$, esc, I, today, parse, addDays, iso, GIORNI, GIORNI_BREVI, MESI, fmtRel, fmtShort, nowHM, toMin, wmo, debounce, toast, daysUntil, mondayOf } from '../util.js';
import { eventForm, eventView, goalForm, courseForm } from '../forms.js';
import { openSettings } from '../settings.js';
import { askAssistant } from '../ai.js';
import { PRIO, prio, linkChip, eventCard, eventState, untilText, handleEventClick, subjectPill } from '../components.js';
import { memOn, todayRowsHTML, totalToDo, totalCards } from '../memoria.js';
import { registra, layout, gridHTML, misuraGriglia, osserva, tipoSchermo, TIPI, menoHTML, ridisegna as ridisegnaWidget } from '../widgets.js';
import { inModifica, barraHTML, piedeHTML, collega, apriFoglio } from '../widgets-modifica.js';
import '../borsa.js';     // i widget «Titoli» e «Grafico titolo» si registrano da soli
import '../uso.js';       // il widget «Utilizzo» si registra da solo

let schedFilter = 'tutti', showDone = false, newPrio = 'media';
const taskFilters = new Map();     // il filtro scelto nel widget Attività (oggi, tutte, fatte), per widget
const MOODS = ['😫', '😕', '😐', '🙂', '🤩'];
const cap = s => s.replace(/^./, c => c.toUpperCase());
const chev = I.right.replace('<svg', '<svg width="14" height="14"');
const plur = (n, a, b) => `${n} ${n === 1 ? a : b}`;

export function goalProgress(g) {
  const ts = S.tasks.filter(t => t.goal_id === g.id);
  if (ts.length) return Math.round(ts.filter(t => t.done).length / ts.length * 100);
  return g.progress || 0;
}

export function courseProgress(id) {
  const t = S.topics.filter(x => x.course_id === id);
  return t.length ? Math.round(t.filter(x => x.status === 'completato').length / t.length * 100) : 0;
}

export const initials = n => (n || '?').split(/\s+/).filter(w => w.length > 2 || /\d/.test(w)).slice(0, 2).map(w => w[0]).join('').toUpperCase() || (n || '?').slice(0, 2).toUpperCase();

function dayData() {
  const t = today();
  const events = S.events.filter(e => e.date === t).sort((a, b) => (b.all_day - a.all_day) || (a.start || '').localeCompare(b.start || ''));
  const todayTasks = S.tasks.filter(x => (!x.done && x.due && x.due <= t) || (x.done && (x.done_at || '').startsWith(t)));
  const doneToday = todayTasks.filter(x => x.done);
  const late = S.tasks.filter(x => !x.done && x.due && x.due < t);
  const busyMin = events.filter(e => e.start && e.end).reduce((s, e) => s + Math.max(0, toMin(e.end) - toMin(e.start)), 0);
  return { t, events, todayTasks, doneToday, late, busyMin };
}
// i dati della giornata si calcolano una volta per disegno, non una per widget
let dd = null;
const D = () => dd || (dd = dayData());

const greeting = () => { const h = new Date().getHours(); return h < 5 ? 'Buonanotte' : h < 13 ? 'Buongiorno' : h < 18 ? 'Buon pomeriggio' : 'Buonasera'; };
const hm = min => `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, '0') : ''}`;

// intestazione di sezione: l'icona nel riquadro della barra laterale, in piccolo (stile «Opaco» o «Vetro», come la
// barra). color: 'orange' (giornata e tempo), 'red' (agenda ed eventi), 'violet' (studio), 'amber' (attività)
export const secHead = (icon, color, title, { count = '', sub = '', right = '' } = {}) => `<div class="sec-h">
  <span class="sb-ic sb-sm sb-${color} sec-ic" aria-hidden="true">${icon}</span>
  <div class="sec-t"><h3>${title}${count ? `<span class="sec-n">${count}</span>` : ''}</h3>${sub ? `<p>${sub}</p>` : ''}</div>
  ${right ? `<div class="right">${right}</div>` : ''}</div>`;
// l'intestazione dei widget piccoli e medi: icona più piccola e il nome
const miniHead = (icon, color, title, right = '') => `<div class="wg-mh"><span class="sb-ic sb-sm sb-${color}" aria-hidden="true">${icon}</span><b>${title}</b>${right ? `<span class="wg-mh-r">${right}</span>` : ''}</div>`;

// stato vuoto: icona grigia in un cerchio, titolo, spiegazione e, se serve, un pulsante
export const emptyState = (icon, title, text, action = '') => `<div class="empty big-empty"><span class="empty-ic">${icon}</span><b>${title}</b><span>${text}</span>${action ? `<div class="empty-act">${action}</div>` : ''}</div>`;
const miniEmpty = (icon, text) => `<div class="wg-empty"><span class="empty-ic">${icon}</span><span>${text}</span></div>`;

// anello di avanzamento, come gli anelli Attività di Apple
const ringSVG = (pct, cls, r = 42) => `<svg class="${cls}" viewBox="0 0 100 100" aria-hidden="true"><circle class="trk" cx="50" cy="50" r="${r}"/><circle class="val" cx="50" cy="50" r="${r}" pathLength="100" stroke-dasharray="${Math.max(0, Math.min(100, pct))} 100"/></svg>`;

// ================= SALUTO e MATERIE =================
function subjectsHTML({ max = 0, mini = false } = {}) {
  const all = [...S.courses].sort((a, b) => (a.passed - b.passed) || (a.exam_date || '9999').localeCompare(b.exam_date || '9999'));
  const list = max ? all.slice(0, max) : all;
  if (!list.length) return `<div class="subjects"><div class="sj-h"><b>Le tue materie</b></div>
    <button class="sj-empty" data-newcourse>${I.plus}<span>Aggiungi la prima materia</span></button></div>`;
  const cfuTodo = all.filter(c => !c.passed).reduce((s, c) => s + (+c.cfu || 0), 0);
  return `<div class="subjects">
    ${mini ? miniHead(I.grad, 'violet', 'Le tue materie', `<a href="#/studio">Studio AI${chev}</a>`) : `<div class="sj-h"><b>Le tue materie</b><a href="#/studio">Studio AI${chev}</a></div>`}
    <div class="sj-grid">${list.map(c => {
      const d = c.exam_date && !c.passed ? daysUntil(c.exam_date) : null;
      const hasTopics = S.topics.some(t => t.course_id === c.id), p = courseProgress(c.id);
      const exam = c.passed ? `<span class="sj-pass">${I.check}Superato${c.grade ? ' · ' + esc(c.grade) : ''}</span>`
        : d === null ? '<span class="sj-sub">Esame da fissare</span>' : d < 0 ? '<span class="sj-sub">Esame passato</span>'
          : d <= 21 ? `<span class="exam-chip hot">${d === 0 ? 'Esame oggi' : `Esame tra ${d} gg`}</span>`
            : `<span class="sj-sub">Esame tra ${d} giorni</span>`;
      return `<a class="sj" href="#/studio/${c.id}" style="--c:${courseColor(c)}"><span class="sj-badge">${esc(initials(c.name))}</span>
        <span class="sj-body"><b>${esc(c.name)}</b>${exam}${hasTopics ? `<span class="sj-bar" title="${p}% degli argomenti completati"><i style="width:${p}%"></i></span>` : ''}</span>${I.right}</a>`;
    }).join('')}</div>
    ${max ? '' : `<div class="sj-foot"><span><b>${cfuTodo}</b> CFU da dare</span><button class="btn tint sm" data-newcourse>${I.plus} Materia</button></div>`}</div>`;
}

function greetData() {
  const d = D();
  const tot = d.todayTasks.length + d.events.length, done = d.doneToday.length + d.events.filter(e => e.done).length;
  const pct = tot ? Math.round(done / tot * 100) : 0;
  const word = !tot ? 'tutta da scrivere' : pct >= 100 ? 'un successo' : pct >= 70 ? 'in gran forma' : pct >= 35 ? 'in marcia' : 'pronta a partire';
  const next = d.events.find(e => !e.done && ['now', 'future'].includes(eventState(e)) && e.start);
  const name = S.settings.name ? ', ' + esc(S.settings.name.split(' ')[0]) : '';
  const sub = next ? (eventState(next) === 'now' ? `Adesso: <b>${esc(next.title)}</b>${next.location ? ' · ' + esc(next.location) : ''}.` : `Prossimo: <b>${esc(next.title)}</b> alle ${esc(next.start)} (${untilText(next.start)}).`)
    : tot ? (pct >= 100 ? 'Hai completato tutto quello che avevi in programma oggi.' : `${tot - done} cose ancora da fare oggi.`) : 'Aggiungi eventi e attività per costruire la tua giornata.';
  return { tot, done, word, name, sub, next };
}
const moodHTML = () => `<div class="mood"><span class="lbl">Come ti senti?</span><div class="opts">${MOODS.map((m, i) => `<button data-mood="${i + 1}" class="${S.today.mood === i + 1 ? 'on' : ''}" title="${i + 1}/5">${m}</button>`).join('')}</div></div>`;
const focusHTML = () => `<label class="focus">${I.target}<input class="focus-in" id="focus" placeholder="Il focus di oggi, es. finire il capitolo 3" value="${esc(S.today.focus || '')}"></label>`;

function salutoW(m) {
  const g = greetData(), now = new Date();
  const eyebrow = `${cap(GIORNI[now.getDay()])} ${now.getDate()} ${MESI[now.getMonth()]}${g.tot - g.done > 0 ? ` · ${g.tot - g.done} da fare` : ''}`;
  if (m === 's') return `<div class="wgs-cal"><span class="wgs-wd">${cap(GIORNI[now.getDay()])}</span><b class="wgs-day">${now.getDate()}</b>
    <span class="wgs-sub">${g.next ? `<i class="wgs-dot"></i>${esc(g.next.start)} ${esc(g.next.title)}` : g.tot - g.done > 0 ? plur(g.tot - g.done, 'cosa da fare', 'cose da fare') : greeting()}</span></div>`;
  const head = `<span class="eyebrow">${eyebrow}</span><h2>${greeting()}${g.name}.<br><span>La tua giornata è ${g.word}.</span></h2>`;
  if (m === 'm') return `<div class="l">${head}<p class="lead">${g.sub}</p></div>`;
  const left = `<div class="l">${head}<p class="lead">${g.sub}</p><div class="hero-bottom">${moodHTML()}${m === 'xl' || m === 'l' ? focusHTML() : ''}</div></div>`;
  return m === 'xl' ? left + subjectsHTML() : left;
}

function materieW(m) {
  if (m === 'l') return subjectsHTML();
  if (m === 'm') return subjectsHTML({ max: 3, mini: true });
  const exam = S.courses.filter(c => !c.passed && c.exam_date && c.exam_date >= today()).sort((a, b) => a.exam_date.localeCompare(b.exam_date))[0];
  if (!exam) {
    const n = S.courses.filter(c => !c.passed).length;
    return `${miniHead(I.grad, 'violet', 'Materie')}<div class="wgs-big"><b>${n}</b><span>${n === 1 ? 'materia in corso' : 'materie in corso'}</span><small>${S.courses.length ? 'Nessun esame fissato' : 'Aggiungi la prima materia'}</small></div>`;
  }
  const d = daysUntil(exam.exam_date);
  return `<a class="wgs-exam" href="#/studio/${exam.id}" style="--c:${courseColor(exam)}">${miniHead(I.grad, 'violet', 'Prossimo esame')}
    <span class="wgs-big"><b>${d === 0 ? 'Oggi' : d}</b><span>${d === 0 ? '' : d === 1 ? 'giorno' : 'giorni'}</span></span>
    <span class="wgs-name"><span class="sj-badge">${esc(initials(exam.name))}</span><b>${esc(exam.name)}</b></span></a>`;
}

// ================= METEO, come il widget Meteo di Apple =================
// colore della temperatura: dal blu del freddo all'arancione del caldo
const TEMP_STOPS = [[-10, [94, 92, 230]], [0, [50, 173, 230]], [10, [52, 199, 89]], [20, [255, 204, 0]], [28, [255, 149, 0]], [36, [255, 59, 48]]];
function tempColor(t) {
  if (t <= TEMP_STOPS[0][0]) return `rgb(${TEMP_STOPS[0][1]})`;
  for (let i = 1; i < TEMP_STOPS.length; i++) if (t <= TEMP_STOPS[i][0]) {
    const [a, ca] = TEMP_STOPS[i - 1], [b, cb] = TEMP_STOPS[i], k = (t - a) / (b - a);
    return `rgb(${ca.map((v, j) => Math.round(v + (cb[j] - v) * k))})`;
  }
  return `rgb(${TEMP_STOPS[TEMP_STOPS.length - 1][1]})`;
}

// il meteo di un widget con la sua città (opzioni.citta): scaricato dal server solo quando il widget si vede
const wxCitta = new Map();
const keyCitta = c => `${(+c.lat).toFixed(2)},${(+c.lon).toFixed(2)}`;
// I6: due widget della stessa città aspettano lo stesso scaricamento (prima il secondo restava su «Carico il meteo…»);
// W12: dopo un errore si riprova dopo un minuto (non dieci), «aggiorna» ha un limite anche qui (5 s) e se l'aggiornamento
// non riesce restano i dati di prima, con la scritta «dati di N min fa»
const wxInCorso = new Map();
const MS_DATI_VECCHI = 10 * 60000, MS_RIPROVA = 60000, MS_TRA_AGGIORNA = 5000;
async function caricaMeteo(w, forza = false) {
  const c = w.opzioni?.citta;
  if (!c || c.lat == null) { if (!S.weather) loadWeather(); return false; }
  const k = keyCitta(c), x = wxCitta.get(k);
  if (wxInCorso.has(k)) { await wxInCorso.get(k); return true; }
  const eta = x ? Date.now() - x._t : Infinity;
  if (x && (forza ? eta < MS_TRA_AGGIORNA : eta < (x.error ? MS_RIPROVA : MS_DATI_VECCHI))) return false;
  const p = (async () => {
    try { wxCitta.set(k, { ...(await api(`weather?lat=${encodeURIComponent(c.lat)}&lon=${encodeURIComponent(c.lon)}${forza ? '&refresh=1' : ''}`)), _t: Date.now(), _ok: Date.now() }); }
    catch (e) { wxCitta.set(k, { ...(x?.current ? x : {}), error: e.message, _t: Date.now() }); }
  })();
  wxInCorso.set(k, p);
  try { await p; } finally { wxInCorso.delete(k); }
  return true;
}
// tutti i widget Meteo di una città si ridisegnano insieme
function ridisegnaMeteoCitta(k) {
  layout().filter(w => w.tipo === 'meteo' && w.opzioni?.citta?.lat != null && keyCitta(w.opzioni.citta) === k).forEach(w => ridisegnaWidget(w.id));
}
const etaDati = ms => { const m = Math.round(ms / 60000); return m < 1 ? 'pochi secondi fa' : m < 60 ? `${m} min fa` : `${Math.round(m / 60)} h fa`; };
// Open-Meteo (dati sotto CC BY 4.0) va citato: una scritta piccola in alto nel widget Grande, il suggerimento al passaggio del mouse
// nei più piccoli, e sempre nelle opzioni del widget
const CREDITO_METEO = 'Dati meteo: Open-Meteo.com';
const creditoMeteo = (cls = 'wx-cred') => `<a class="${cls}" href="https://open-meteo.com" target="_blank" rel="noopener noreferrer">${CREDITO_METEO}</a>`;
const vecchioMeteo = w => w.error && w.current ? `<span class="wx-old" title="${esc(w.error)}">dati di ${etaDati(Date.now() - (w._ok || w._t))}</span>` : '';

function meteoW(m, opz) {
  const own = opz.citta && opz.citta.lat != null, city = own ? opz.citta : S.settings.city;
  if (!city || city.lat == null) return m !== 'l'
    ? `${miniHead(I.sun, 'orange', 'Meteo')}<button class="wg-cta" data-setcity>${I.pin} Imposta la città</button>`
    : emptyState(I.sun, 'Dove ti trovi?', 'Imposta la tua città per vedere il meteo della tua posizione.', `<button class="btn accent sm" data-setcity>${I.pin} Imposta città</button>`);
  const w = own ? wxCitta.get(keyCitta(city)) : S.weather;
  const name = city.name || (city.label || '').split(',')[0];
  if (!w || !w.current) return `<div class="wx-top"><div class="wx-place"><b>${esc(name)}</b>${I.pin}</div></div><div class="empty">${w && w.error ? esc(w.error) : 'Carico il meteo…'}</div>`;
  const c = w.current, [e, txt] = wmo(c.weather_code, c.is_day);
  const mins = w.daily.temperature_2m_min.slice(0, 5), maxs = w.daily.temperature_2m_max.slice(0, 5);
  const top = `<div class="wx-top"><div class="wx-place" title="${esc(city.label || name)}"><b>${esc(name)}</b>${I.pin}</div>${m === 's' ? '' : vecchioMeteo(w)}${m === 'l' ? creditoMeteo() : ''}${m === 's' ? '' : `<button class="icon-btn sm" data-wx-refresh title="Aggiorna">${I.refresh}</button>`}</div>`;
  const hl = `Max ${Math.round(maxs[0])}° · Min ${Math.round(mins[0])}°`;
  if (m === 's') return `${top}<div class="wxs-t" title="${CREDITO_METEO}">${Math.round(c.temperature_2m)}°</div><div class="wxs-b" title="${CREDITO_METEO}"><span class="ico">${e}</span><b>${txt}</b><span>${hl}</span></div>`;
  const nowIdx = Math.max(0, w.hourly.time.findIndex(t => t >= c.time.slice(0, 13)));
  const nH = m === 'm' ? 6 : 12;
  const hours = w.hourly.time.slice(nowIdx, nowIdx + nH).map((t, k) => {
    const i = nowIdx + k, [he] = wmo(w.hourly.weather_code[i], w.hourly.is_day[i]);
    const pp = w.hourly.precipitation_probability[i];
    return `<div><span>${k ? t.slice(11, 13) : 'Ora'}</span><span class="e">${he}</span>${pp >= 20 ? `<span class="pp">${pp}%</span>` : ''}<b>${Math.round(w.hourly.temperature_2m[i])}°</b></div>`;
  }).join('');
  const nowBlock = `<div class="wx-now" title="${CREDITO_METEO}"><div><div class="t">${Math.round(c.temperature_2m)}°</div><div class="d">${txt}</div><div class="hl">${hl}</div></div><span class="ico">${e}</span></div>`;
  if (m === 'm') return `<div class="wxm" title="${CREDITO_METEO}"><div class="wxm-l">${top}${nowBlock}</div><div class="wx-sec wx-hours">${hours}</div></div>`;
  const lo = Math.min(...mins), hi = Math.max(...maxs);
  const days = w.daily.time.slice(0, 5).map((t, i) => {
    const [de] = wmo(w.daily.weather_code[i]), mn = mins[i], mx = maxs[i];
    const l = (mn - lo) / (hi - lo || 1) * 100, r = (mx - lo) / (hi - lo || 1) * 100;
    return `<div><span>${i ? cap(GIORNI[parse(t).getDay()]) : 'Oggi'}</span><span class="e">${de}</span><span class="lo">${Math.round(mn)}°</span>
      <span class="track"><i class="rng" style="left:${l}%;right:${100 - r}%;background:linear-gradient(90deg,${tempColor(mn)},${tempColor(mx)})"></i></span><span class="hi">${Math.round(mx)}°</span></div>`;
  }).join('');
  return `${top}${nowBlock}<div class="wx-sec wx-hours">${hours}</div><div class="wx-sec wx-days">${days}</div>`;
}

// ================= PROGRAMMA DI OGGI =================
function scheduleHTML(m, opz) {
  const d = D();
  const active = d.events.filter(e => !e.done), done = d.events.filter(e => e.done);
  const cats = [...new Set(active.map(e => e.category).filter(Boolean))];
  const xl = m === 'xl';
  if (!xl || (schedFilter !== 'tutti' && !cats.includes(schedFilter))) schedFilter = xl ? 'tutti' : schedFilter;
  const filt = xl ? schedFilter : 'tutti';
  const shown = active.filter(e => filt === 'tutti' || e.category === filt);
  const nextId = shown.find(e => eventState(e) === 'future' && e.start)?.id;
  const now = nowHM();
  let list = '', placed = false;
  const hasPast = shown.some(e => ['past', 'now'].includes(eventState(e)));
  for (const e of shown) {
    // la linea rossa dell'ora attuale, come nel Calendario
    if (!placed && hasPast && eventState(e) === 'future') { list += `<div class="now-line"><b>Adesso</b><span>${now}</span><i></i></div>`; placed = true; }
    list += eventCard(e, { next: e.id === nextId });
  }
  const tmr = S.events.filter(e => e.date === iso(addDays(new Date(), 1))).sort((a, b) => (a.start || '').localeCompare(b.start || ''));
  const filters = xl && active.length && cats.length > 1 ? `<div class="filters">
      <button data-sf="tutti" class="${filt === 'tutti' ? 'on' : ''}">Tutti <span>${active.length}</span></button>
      ${cats.map(c => `<button data-sf="${esc(c)}" class="${filt === c ? 'on' : ''}" style="--c:${catColor(c)}"><i></i>${esc(c)} <span>${active.filter(e => e.category === c).length}</span></button>`).join('')}</div>` : '';
  const empty = !d.events.length
    ? emptyState(I.sun, 'Giornata libera', 'Nessun evento in agenda oggi.', `<button class="btn accent sm" data-newev>${I.plus} Aggiungi un evento</button>`)
    : !active.length ? emptyState(I.calCheck, 'Programma completato', 'Gli eventi fatti sono qui sotto, tra i completati.') : '';
  const n = d.events.length, conDone = opz.completati !== false, conDomani = opz.domani !== false;
  return `${secHead(I.cal, 'red', 'Programma di oggi', { count: n ? `${n} event${n === 1 ? 'o' : 'i'}` : '', right: `<button class="btn tint sm" data-newev>${I.plus} Evento</button>` })}
    ${filters}
    <div class="wg-scroll"><div class="ev-list">${list}${empty}</div>
    ${conDone && done.length ? `<button class="done-toggle" data-showdone>${I.check} Completati oggi <span>${done.length}</span><span class="chev ${showDone ? 'open' : ''}">${I.chevDown}</span></button>
      ${showDone ? `<div class="ev-list done-list">${done.map(e => eventCard(e)).join('')}</div>` : ''}` : ''}</div>
    ${conDomani && tmr.length ? `<a class="tomorrow" href="#/agenda/${iso(addDays(new Date(), 1))}"><span>Domani</span><b>${tmr.length} event${tmr.length === 1 ? 'o' : 'i'}</b><span class="muted">${esc(tmr.slice(0, 3).map(e => (e.start ? e.start + ' ' : '') + e.title).join(' · '))}</span>${chev}</a>` : ''}`;
}
// una riga compatta di un evento (widget piccolo e medio): orario, filo del colore della categoria, titolo
const evRow = (e, next) => {
  const st = eventState(e), live = st === 'now';
  return `<div class="wg-ev ${live ? 'now' : ''} ${st === 'past' ? 'past' : ''}" data-ev-open="${e.id}" style="--k:${e.category ? catColor(e.category) : 'var(--accent)'}">
    <span class="wg-ev-t">${e.all_day || !e.start ? 'Tutto il giorno' : esc(e.start)}</span><b>${esc(e.title)}</b>${live ? '<i class="live-dot"></i>' : next ? `<small>${untilText(e.start)}</small>` : ''}</div>`;
};
function programmaW(m, opz) {
  if (m === 'l' || m === 'xl') return scheduleHTML(m, opz);
  const d = D(), active = d.events.filter(e => !e.done);
  const upcoming = active.filter(e => ['now', 'future', 'allday'].includes(eventState(e)));
  const nextId = upcoming.find(e => eventState(e) === 'future' && e.start)?.id;
  const head = miniHead(I.cal, 'red', m === 's' ? 'Oggi' : 'Programma di oggi', d.events.length ? `${active.length}/${d.events.length}` : '');
  if (!upcoming.length) return `${head}${miniEmpty(I.sun, d.events.length ? 'Niente altro in programma oggi' : 'Giornata libera')}`;
  if (m === 's') {
    const e = upcoming[0];
    return `${head}<div class="wgs-next" data-ev-open="${e.id}" style="--k:${e.category ? catColor(e.category) : 'var(--accent)'}">
      <span class="wgs-when">${eventState(e) === 'now' ? '<i class="live-dot"></i> Adesso' : e.all_day || !e.start ? 'Tutto il giorno' : `${esc(e.start)} · ${untilText(e.start)}`}</span>
      <b>${esc(e.title)}</b>${e.location ? `<small>${esc(e.location)}</small>` : ''}</div>
      ${upcoming.length > 1 ? `<span class="wgs-more">+${upcoming.length - 1} dopo</span>` : ''}`;
  }
  return `${head}<div class="wg-evs">${upcoming.slice(0, 3).map(e => evRow(e, e.id === nextId)).join('')}</div>${upcoming.length > 3 ? `<span class="wgs-more">+${upcoming.length - 3} dopo</span>` : ''}`;
}

// ================= STATO DELLA GIORNATA =================
function statoData() {
  const d = D();
  const evDone = d.events.filter(e => e.done).length, tDone = d.doneToday.length;
  const tot = d.events.length + d.todayTasks.length, done = evDone + tDone, pct = tot ? Math.round(done / tot * 100) : 0;
  const cur = d.events.find(e => !e.done && eventState(e) === 'now');
  const next = cur || d.events.find(e => !e.done && eventState(e) === 'future' && e.start);
  return { d, evDone, tot, done, pct, cur, next, full: tot && pct === 100 };
}
function nextBox({ next, cur, d }) {
  const course = next?.course_id && S.courses.find(c => c.id === next.course_id);
  const nbMeta = next ? [
    next.category ? `<span class="evc-cat"><i></i>${esc(next.category)}</span>` : '',
    course ? subjectPill(course) : '',
    next.location ? `<span class="evc-loc">${I.pin}${esc(next.location)}</span>` : '',
  ].filter(Boolean).join('') : '';
  return next ? `<div class="next-box ${cur ? 'live' : ''}" data-ev-open="${next.id}" style="--k:${next.category ? catColor(next.category) : 'var(--accent)'}">
        <span class="nb-lbl">${cur ? '<i class="live-dot"></i> In corso adesso' : `${I.clock} Prossimo impegno · ${untilText(next.start)}`}</span>
        <div class="nb-top"><b>${esc(next.title)}</b><span class="nb-time">${esc(next.start)}${next.end ? '–' + esc(next.end) : ''}</span></div>
        ${nbMeta ? `<div class="nb-meta">${nbMeta}</div>` : ''}
        ${(next.links || []).length ? `<div class="nb-links">${next.links.slice(0, 3).map(linkChip).join('')}</div>` : ''}
      </div>`
    : `<div class="next-box empty"><span class="nb-lbl">${I.clock} Prossimo impegno</span><b>${d.events.length ? 'Nessun altro impegno oggi' : 'Nessun evento in agenda'}</b><span class="muted">Goditi il tempo libero o pianifica qualcosa.</span></div>`;
}
const dsTop = x => `<div class="ds-top">${ringSVG(x.pct, 'ds-ring')}
    <div class="ds-txt"><b>${x.pct}<small>%</small></b><span>${!x.tot ? 'Niente in programma' : x.full ? 'Tutto fatto, complimenti' : 'della giornata completato'}</span>
      <small>${x.tot ? `${x.done} di ${x.tot} tra eventi e attività` : 'Aggiungi eventi o attività per oggi'}</small></div></div>`;
function statoW(m) {
  const x = statoData();
  if (m === 's') return `${miniHead(I.bolt, 'orange', 'Giornata')}<div class="wgs-ring">${ringSVG(x.pct, 'ds-ring')}<b>${x.pct}<small>%</small></b></div>
    <span class="wgs-sub">${x.tot ? `${x.done} di ${x.tot} fatti` : 'Niente in programma'}</span>`;
  if (m === 'm') return `<div class="wgm-stato">${dsTop(x)}${nextBox(x)}</div>`;
  const d = x.d, open = S.tasks.filter(t => !t.done).length, active = S.courses.filter(c => !c.passed);
  const exam = active.filter(c => c.exam_date && c.exam_date >= d.t).sort((a, b) => a.exam_date.localeCompare(b.exam_date))[0];
  return `${secHead(I.bolt, 'orange', 'Stato della giornata', { right: `<button class="btn ai-opt sm" data-optimize title="Ottimizza la giornata con l'AI">${I.calCheck} Ottimizza</button>` })}
    ${dsTop(x)}${nextBox(x)}
    <div class="dgrid">
      <div class="dstat" style="--c:var(--indigo)"><span>${I.listCheck} Attività aperte</span><b>${open}</b><small class="${d.late.length ? 'bad' : ''}">${d.late.length ? `${d.late.length} in ritardo` : 'nessuna in ritardo'}</small></div>
      <div class="dstat" style="--c:var(--green)"><span>${I.check} Eventi fatti</span><b>${x.evDone}<small>/${d.events.length}</small></b><small>oggi</small></div>
      <div class="dstat" style="--c:var(--teal)"><span>${I.clock} Ore impegnate</span><b>${hm(d.busyMin)}</b><small>in agenda oggi</small></div>
      <div class="dstat" style="--c:var(--orange)"><span>${I.grad} Materie in corso</span><b>${active.length}</b><small>${exam ? `prossimo esame tra ${daysUntil(exam.exam_date)} gg` : 'nessun esame fissato'}</small></div>
    </div>`;
}

// ================= RIPASSO DI OGGI (secondo cervello, memoria.js) =================
// per ogni esame quante schede ripassare e quante nuove, «Inizia» e «Ripassa tutto»; «Metti in agenda» apre un evento
// già compilato (facoltativo: nessun evento viene creato da solo). Senza il server aggiornato il widget non c'è
function ripassoW(m) {
  const mm = S.memoria, n = totalToDo(), tot = totalCards(), serie = mm.serie?.giorni || 0;
  if (m === 's') return `${miniHead(I.brain, 'blue', 'Ripasso')}<div class="wgs-big"><b>${n}</b><span>${n === 1 ? 'scheda da ripassare' : 'schede da ripassare'}</span>
      <small>${serie ? `${I.bolt} ${plur(serie, 'giorno', 'giorni')} di fila` : tot ? 'Ripassa oggi per la serie' : 'Nessuna scheda'}</small></div>
    ${n ? `<button class="btn accent sm wgs-act" data-rv-all>Ripassa</button>` : `<a class="btn tint sm wgs-act" href="#/memoria">Memoria</a>`}`;
  const body = !tot
    ? (m === 'm' ? miniEmpty(I.cards, 'Salva come schede i concetti da ricordare') : emptyState(I.cards, 'Nessuna scheda', 'Salva come schede i concetti da ricordare: tornano qui il giorno giusto per ripassarli.', `<a class="btn tint sm" href="#/memoria">Apri la Memoria ${chev}</a>`))
    : n || (mm.palazzi || []).length ? `<div class="rip-list wg-scroll">${todayRowsHTML()}</div>`
      : (m === 'm' ? miniEmpty(I.check, 'Tutto ripassato per oggi') : emptyState(I.check, 'Tutto ripassato', mm.fatti_oggi ? `Oggi ${mm.fatti_oggi} valutazion${mm.fatti_oggi === 1 ? 'e' : 'i'}. Le prossime schede tornano domani.` : 'Oggi non c\'è niente da ripassare.'));
  const head = m === 'm' ? miniHead(I.brain, 'blue', 'Ripasso di oggi', n ? `<button class="btn accent sm" data-rv-all>Ripassa tutto</button>` : '')
    : secHead(I.brain, 'blue', 'Ripasso di oggi', { count: n ? `${n} ${n === 1 ? 'scheda' : 'schede'}` : '', right: n ? `<button class="btn accent sm" data-rv-all>Ripassa tutto</button>` : '' });
  return `${head}${body}
    ${m !== 'm' && tot ? `<div class="rip-foot">${serie ? `<span class="rip-streak" title="Giorni di fila con almeno un ripasso">${I.bolt}<b>${serie}</b> giorn${serie === 1 ? 'o' : 'i'} di fila</span>` : '<span class="muted">Ripassa oggi per cominciare la serie</span>'}
      ${n ? `<button class="btn ghost sm" data-rv-agenda title="Aggiungi in agenda un momento per ripassare">${I.cal} Metti in agenda</button>` : `<a class="btn ghost sm" href="#/memoria">Memoria ${chev}</a>`}</div>` : ''}`;
}

// ================= ATTIVITÀ, come Promemoria =================
const dueInfo = due => {
  const t = today(), tm = iso(addDays(new Date(), 1));
  if (!due) return null;
  if (due < t) return { c: 'var(--red)', txt: 'Scaduta ' + fmtShort(due) };
  if (due === t) return { c: 'var(--orange)', txt: 'Oggi' };
  if (due === tm) return { c: 'var(--indigo)', txt: 'Domani' };
  return { c: 'var(--blue)', txt: cap(fmtRel(due)) };
};

function taskItem(x, { meta: conMeta = true } = {}) {
  const p = prio(x.priority), due = dueInfo(x.due);
  const goal = x.goal_id && S.goals.find(g => g.id === x.goal_id);
  const course = x.course_id && S.courses.find(c => c.id === x.course_id);
  const meta = conMeta ? [
    course ? subjectPill(course) : '',
    due && !x.done ? `<span class="tk-due" style="--c:${due.c}">${I.cal}${due.txt}</span>` : '',
    goal ? `<span class="tk-goal">${I.target}${esc(goal.title.length > 28 ? goal.title.slice(0, 27) + '…' : goal.title)}</span>` : '',
  ].filter(Boolean).join('') : '';
  return `<div class="tk ${x.done ? 'done' : ''}" data-id="${x.id}" style="--p:${p.c}">
    <button class="ring" data-toggle title="${x.done ? 'Segna come da fare' : 'Completa'}">${I.check}</button>
    <div class="tk-body">
      <div class="tk-title"><span class="bang" title="${p.label}">${p.bang}</span><span class="t" contenteditable="plaintext-only" spellcheck="false" data-edit>${esc(x.title)}</span></div>
      ${meta ? `<div class="tk-meta">${meta}</div>` : ''}
    </div>
    <button class="x-btn" data-deltask title="Elimina (finisce nel cestino)">${I.trash}</button></div>`;
}

const PO = { alta: 0, media: 1, bassa: 2 };
const sortTasks = l => [...l].sort((a, b) => (PO[a.priority] ?? 1) - (PO[b.priority] ?? 1) || (a.due || '9').localeCompare(b.due || '9'));
function taskGroups(filter, conFatte) {
  const t = today(), tm = iso(addDays(new Date(), 1));
  const open = S.tasks.filter(x => !x.done);
  if (filter === 'fatte') return [['Completate', S.tasks.filter(x => x.done).sort((a, b) => (b.done_at || '').localeCompare(a.done_at || '')).slice(0, 60)]];
  const late = open.filter(x => x.due && x.due < t), todayL = open.filter(x => x.due === t || !x.due);
  if (filter === 'oggi') return [['In ritardo', sortTasks(late)], ['Da fare oggi', sortTasks(todayL)], ['Completate oggi', conFatte ? S.tasks.filter(x => x.done && (x.done_at || '').startsWith(t)) : []]];
  return [['In ritardo', sortTasks(late)], ['Oggi e senza scadenza', sortTasks(todayL)], ['Domani', sortTasks(open.filter(x => x.due === tm))], ['Più avanti', sortTasks(open.filter(x => x.due && x.due > tm)).sort((a, b) => a.due.localeCompare(b.due))]];
}
// le attività da mostrare nei widget piccoli e medi: in ritardo e di oggi (o tutte, con l'opzione)
const openTasks = opz => {
  const t = today(), open = S.tasks.filter(x => !x.done);
  return opz.filtro === 'tutte' ? sortTasks(open) : sortTasks(open.filter(x => !x.due || x.due <= t));
};

function attivitaW(m, opz, w) {
  const d = D();
  if (m === 's' || m === 'm') {
    const l = openTasks(opz), late = l.filter(x => x.due && x.due < d.t).length;
    const head = miniHead(I.listCheck, 'amber', 'Attività', d.todayTasks.length ? `${d.doneToday.length}/${d.todayTasks.length}` : '');
    if (m === 's') return `${head}<div class="wgs-big"><b>${l.length}</b><span>${opz.filtro === 'tutte' ? 'da fare' : 'da fare oggi'}</span>${late ? `<small class="bad">${late} in ritardo</small>` : ''}</div>
      ${l[0] ? `<div class="wgs-task">${taskItem(l[0], { meta: false })}</div>` : miniEmpty(I.check, 'Tutto fatto')}`;
    return `${head}<div class="list task-list wg-scroll">${l.slice(0, 4).map(x => taskItem(x, { meta: false })).join('') || miniEmpty(I.check, 'Tutto fatto: goditi una pausa')}</div>`;
  }
  const filter = taskFilters.get(w.id) || (opz.filtro === 'tutte' ? 'tutte' : 'oggi');
  const goals = S.goals.filter(g => g.status !== 'completato'), courses = S.courses.filter(c => !c.passed);
  const groups = taskGroups(filter, opz.completate !== false).filter(([, l]) => l.length);
  const dueToday = d.todayTasks.length;
  return `${secHead(I.listCheck, 'amber', 'Attività', { count: dueToday ? `${d.doneToday.length}/${dueToday}` : '', right: `<div class="seg" data-tf>${['oggi', 'tutte', 'fatte'].map(f => `<button data-f="${f}" class="${f === filter ? 'on' : ''}">${cap(f)}</button>`).join('')}</div>` })}
    <form class="tk-add" id="taskf" autocomplete="off">
      <div class="tk-add-row"><span class="tk-plus">${I.plus}</span><input class="in" name="title" placeholder="Nuova attività…" required><button class="btn accent sm">Aggiungi</button></div>
      <div class="tk-opts">
        <span class="lbl">Priorità</span>
        <div class="prio-pick">${['bassa', 'media', 'alta'].map(p => `<button type="button" data-np="${p}" class="${p === newPrio ? 'on' : ''}" style="--c:${PRIO[p].c}">${PRIO[p].short}</button>`).join('')}</div>
        <label class="mini-in" title="Scadenza">${I.cal}<input type="date" name="due" value="${today()}"></label>
        ${courses.length ? `<label class="mini-in" title="Materia">${I.grad}<select name="course_id"><option value="">Nessuna materia</option>${courses.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label>` : ''}
        ${goals.length ? `<label class="mini-in" title="Obiettivo">${I.target}<select name="goal_id"><option value="">Nessun obiettivo</option>${goals.map(g => `<option value="${g.id}">${esc(g.title)}</option>`).join('')}</select></label>` : ''}
      </div>
    </form>
    <div class="list scroll task-list wg-scroll">${groups.map(([label, l]) => `<div class="group-h ${label === 'In ritardo' ? 'late' : ''}">${label}<span>${l.length}</span></div>${l.map(x => taskItem(x)).join('')}`).join('')
      || (filter === 'fatte' ? emptyState(I.check, 'Ancora niente di completato', 'Le attività che completi finiscono qui.')
        : emptyState(I.listCheck, 'Tutto fatto', 'Goditi una pausa o aggiungi qualcosa qui sopra.'))}</div>`;
}

// ================= OBIETTIVI =================
const sortedGoals = () => [...S.goals].sort((a, b) => (a.status === 'completato') - (b.status === 'completato') || (a.deadline || '9').localeCompare(b.deadline || '9'));
const goalRing = (g, r = 40) => { const p = goalProgress(g), done = p >= 100 || g.status === 'completato'; return `<div class="gl-ring">${ringSVG(done ? 100 : p, 'gl-svg', r)}<b>${done ? I.check : p + '%'}</b></div>`; };
function obiettiviW(m) {
  const goals = sortedGoals(), active = goals.filter(g => g.status !== 'completato');
  if (m === 's' || m === 'm') {
    if (!active.length) return `${miniHead(I.target, 'violet', 'Obiettivi')}${miniEmpty(I.target, 'Nessun obiettivo attivo')}<button class="wg-cta" data-newgoal>${I.plus} Obiettivo</button>`;
    // con obiettivi in corso il «+» per aggiungerne un altro sta nell'intestazione, accanto al numero
    const head = miniHead(I.target, 'violet', 'Obiettivi', `${active.length}<button type="button" class="wg-mh-add" data-newgoal title="Nuovo obiettivo" aria-label="Nuovo obiettivo">${I.plus}</button>`);
    const one = g => `<div class="wg-goal gl" data-goal="${g.id}" style="--g:${g.category ? catColor(g.category) : 'var(--purple)'}">${goalRing(g)}<b>${esc(g.title)}</b></div>`;
    return `${head}<div class="wg-goals ${m}">${active.slice(0, m === 's' ? 1 : 3).map(one).join('')}</div>`;
  }
  return `${secHead(I.target, 'violet', 'Obiettivi', { count: active.length ? `${active.length} attiv${active.length === 1 ? 'o' : 'i'}` : '', right: `<button class="btn tint sm" data-newgoal>${I.plus} Obiettivo</button>` })}
    <div class="list scroll goal-list wg-scroll">${goals.map(g => {
      const p = goalProgress(g), linked = S.tasks.filter(t => t.goal_id === g.id), cat = g.category ? catColor(g.category) : 'var(--purple)';
      const dl = g.deadline ? daysUntil(g.deadline) : null, doneG = p >= 100 || g.status === 'completato';
      const dlc = doneG ? { c: 'var(--green)', t: 'Raggiunto' } : dl === null ? { c: 'var(--gray)', t: 'Senza scadenza' } : dl < 0 ? { c: 'var(--red)', t: 'Scaduto' } : dl === 0 ? { c: 'var(--red)', t: 'Scade oggi' } : dl <= 7 ? { c: 'var(--orange)', t: `Tra ${dl} gg` } : { c: 'var(--blue)', t: `Tra ${dl} gg` };
      return `<div class="gl ${doneG ? 'done' : ''}" data-goal="${g.id}" style="--g:${cat}">
        <div class="gl-top">
          ${goalRing(g)}
          <div class="gl-main"><b>${esc(g.title)}</b>
            <div class="gl-meta">${g.category ? `<span class="evc-cat"><i></i>${esc(g.category)}</span>` : ''}<span class="gl-due" style="--c:${dlc.c}">${I.flag}${dlc.t}</span>${linked.length ? `<span>${I.check}${linked.filter(t => t.done).length}/${linked.length} attività</span>` : ''}</div></div>
          <button class="x-btn" data-editgoal title="Modifica">${I.edit}</button></div>
        ${g.description ? `<p class="gl-desc">${esc(g.description)}</p>` : ''}
        ${linked.length ? '' : `<input type="range" min="0" max="100" step="5" value="${p}" data-gprog title="Aggiorna il progresso">`}
      </div>`;
    }).join('') || emptyState(I.target, 'Nessun obiettivo', "Fissa un traguardo: un esame, un'abitudine, un progetto.", `<button class="btn tint sm" data-newgoal>${I.plus} Nuovo obiettivo</button>`)}</div>
    ${goals.length && m === 'xl' ? `<button class="gl-add" data-newgoal>${I.plus} Nuovo obiettivo</button>` : ''}`;
}

// ================= SETTIMANA =================
function settimanaW(m) {
  const t = today(), mon = mondayOf(new Date());
  const days = [...Array(7)].map((_, i) => iso(addDays(mon, i)));
  if (m === 'm') {
    return `${miniHead(I.calCheck, 'red', 'La tua settimana', `<a href="#/agenda">Agenda${chev}</a>`)}<div class="wgm-week">${days.map(k => {
      const evs = S.events.filter(e => e.date === k), d = parse(k), exam = S.courses.some(c => c.exam_date === k && !c.passed);
      const dots = evs.slice(0, 4).map(e => `<i style="--c:${e.category ? catColor(e.category) : 'var(--accent)'}"></i>`).join('');
      return `<a class="wk-d ${k === t ? 'today' : ''} ${k < t ? 'past' : ''}" href="#/agenda/${k}" title="${plur(evs.length, 'evento', 'eventi')}${exam ? ' · esame' : ''}">
        <span>${GIORNI_BREVI[d.getDay()][0].toUpperCase()}</span><b>${d.getDate()}</b><span class="wk-dots">${dots}</span>${exam ? `<em>${I.grad}</em>` : evs.length ? `<small>${evs.length}</small>` : '<small>–</small>'}</a>`;
    }).join('')}</div>`;
  }
  const evWeek = S.events.filter(e => days.includes(e.date));
  const strip = days.map(k => {
    const evs = S.events.filter(e => e.date === k).sort((a, b) => (a.start || '').localeCompare(b.start || ''));
    const exam = S.courses.find(c => c.exam_date === k && !c.passed);
    const dueT = S.tasks.filter(x => !x.done && x.due === k).length, d = parse(k);
    return `<a class="wday ${k === t ? 'today' : ''} ${k < t ? 'past' : ''}" href="#/agenda/${k}">
      <div class="wd-h"><span>${GIORNI_BREVI[d.getDay()]}</span><b>${d.getDate()}</b></div>
      <div class="wd-body">${exam ? `<em class="exam-chip hot">${I.grad}${esc(exam.name)}</em>` : ''}
      <div class="wd-evs">${evs.slice(0, 3).map(e => `<span class="${e.done ? 'done' : ''}" style="--c:${e.category ? catColor(e.category) : 'var(--accent)'}">${e.start ? `<b>${esc(e.start)}</b> ` : ''}${esc(e.title)}</span>`).join('')}${evs.length > 3 ? `<small>+${evs.length - 3} altri</small>` : ''}${!evs.length && !exam ? '<small>Libero</small>' : ''}</div></div>
      ${dueT ? `<small class="wd-t">${dueT} attività</small>` : ''}</a>`;
  }).join('');
  const studyMin = evWeek.filter(e => (e.course_id || ['Università', 'Studio'].includes(e.category)) && e.start && e.end).reduce((s, e) => s + toMin(e.end) - toMin(e.start), 0);
  const done7 = S.tasks.filter(x => x.done && x.done_at && x.done_at.slice(0, 10) >= iso(addDays(new Date(), -6))).length;
  return `${secHead(I.calCheck, 'red', 'La tua settimana', { sub: `${evWeek.filter(e => e.done).length} di ${evWeek.length} eventi fatti · ${hm(studyMin)} di studio · ${done7} attività fatte in 7 giorni`, right: `<a class="btn ghost sm" href="#/agenda">Apri l'agenda ${chev}</a>` })}
    <div class="week-strip">${strip}</div>`;
}

// ================= opzioni dei widget =================
const seg = (name, val, items) => `<div class="seg" data-wseg="${name}">${items.map(([k, l]) => `<button type="button" data-v="${k}" class="${k === val ? 'on' : ''}">${l}</button>`).join('')}</div>`;
const segVal = (el, name, def) => el.querySelector(`[data-wseg="${name}"] .on`)?.dataset.v ?? def;
const segBind = el => el.addEventListener('click', e => { const b = e.target.closest('[data-wseg] button'); if (b) $$('button', b.parentElement).forEach(x => x.classList.toggle('on', x === b)); });
const sw = (name, label, on) => `<label class="switch"><span>${label}</span><input type="checkbox" data-wsw="${name}" ${on ? 'checked' : ''}></label>`;
const swVal = (el, name) => !!el.querySelector(`[data-wsw="${name}"]`)?.checked;

// la città del widget Meteo: quella delle impostazioni oppure un'altra, cercata come nelle impostazioni (Open-Meteo)
const meteoOpz = {
  html: opz => `<label class="f">Città</label>${seg('fonte', opz.citta ? 'altra' : 'mia', [['mia', 'Quella delle impostazioni'], ['altra', 'Un\'altra città']])}
    <div class="wo-city" ${opz.citta ? '' : 'hidden'}>
      <div class="row"><input class="in grow" data-wcity placeholder="Cerca una città…" value="${esc(opz.citta?.name || '')}"><button type="button" class="btn dark" data-wcitygo>${I.search} Cerca</button></div>
      <div class="muted wo-cur" style="font-size:12px">${opz.citta?.label ? `Scelta: <b>${esc(opz.citta.label)}</b>` : 'Nessuna città scelta.'}</div>
      <div class="city-res" data-wcityres></div></div>
    <p class="muted wo-note">${creditoMeteo('wx-cred-opz')} · dati sotto licenza CC BY 4.0</p>`,
  bind(el, opz) {
    segBind(el);
    el.addEventListener('click', async e => {
      if (e.target.closest('[data-wseg="fonte"] button')) $('.wo-city', el).hidden = segVal(el, 'fonte') !== 'altra';
      const r = e.target.closest('[data-wcitypick]');
      if (r) { opz.citta = JSON.parse(r.dataset.wcitypick); $('.wo-cur', el).innerHTML = `Scelta: <b>${esc(opz.citta.label)}</b>`; $('[data-wcityres]', el).innerHTML = ''; return; }
      if (!e.target.closest('[data-wcitygo]')) return;
      const q = $('[data-wcity]', el).value.trim(); if (!q) return;
      const box = $('[data-wcityres]', el); box.innerHTML = '<div class="muted">Cerco…</div>';
      try {
        const res = await api('geocode?q=' + encodeURIComponent(q));
        box.innerHTML = res.length ? res.map(c => `<button type="button" class="btn ghost sm" data-wcitypick="${esc(JSON.stringify({ name: c.name, label: c.label, lat: c.lat, lon: c.lon }))}">${I.pin} ${esc(c.label)}</button>`).join('') : '<div class="muted">Nessuna città trovata</div>';
      } catch (err) { box.innerHTML = `<div class="muted">${esc(err.message)}</div>`; }
    });
    el.addEventListener('keydown', e => { if (e.target.matches('[data-wcity]') && e.key === 'Enter') { e.preventDefault(); $('[data-wcitygo]', el).click(); } });
  },
  leggi(el, opz) {
    if (segVal(el, 'fonte') !== 'altra') { const { citta, ...rest } = opz; return rest; }
    if (!opz.citta) throw new Error('Cerca e scegli una città, oppure usa quella delle impostazioni');
    return opz;
  },
};

// ================= l'elenco dei widget della Suite =================
registra('saluto', { nome: 'Saluto', desc: 'La data, come va la giornata, umore e focus del giorno', icona: I.home, colore: 'orange', unico: true,
  misure: ['s', 'm', 'l', 'xl'], predefinita: 'm', cls: m => (m === 's' ? 'wgs-hero' : 'hero'), render: salutoW });
registra('meteo', { nome: 'Meteo', desc: 'Il tempo adesso, nelle prossime ore e nei prossimi giorni', icona: I.sun, colore: 'blue',
  misure: ['s', 'm', 'l'], predefinita: 'l', cls: () => 'wx', render: meteoW, carica: caricaMeteo, opzioni: meteoOpz });
registra('programma', { nome: 'Programma di oggi', desc: 'Gli eventi di oggi, il prossimo e quelli di domani', icona: I.cal, colore: 'red', unico: true, vai: '#/agenda',
  misure: ['s', 'm', 'l', 'xl'], predefinita: 'l', cls: m => (m === 'l' || m === 'xl' ? 'sched' : ''), render: programmaW,
  opzioni: {
    html: opz => `${sw('completati', 'Mostra gli eventi completati', opz.completati !== false)}${sw('domani', 'Mostra gli eventi di domani', opz.domani !== false)}<p class="muted wo-note">Valgono per le misure Grande e Molto grande.</p>`,
    leggi: (el, opz) => ({ ...opz, completati: swVal(el, 'completati'), domani: swVal(el, 'domani') }),
  } });
registra('stato', { nome: 'Stato della giornata', desc: 'Quanto hai fatto oggi e il prossimo impegno', icona: I.bolt, colore: 'orange', unico: true,
  misure: ['s', 'm', 'l'], predefinita: 'l', cls: () => 'dstate', render: statoW });
registra('attivita', { nome: 'Attività', desc: 'Le cose da fare, come Promemoria', icona: I.listCheck, colore: 'amber', unico: true,
  misure: ['s', 'm', 'l'], predefinita: 'l', cls: m => (m === 'l' ? 'tasks-card' : ''), render: attivitaW,
  opzioni: {
    html: opz => `<label class="f">Quali attività</label>${seg('filtro', opz.filtro === 'tutte' ? 'tutte' : 'oggi', [['oggi', 'Solo di oggi (e in ritardo)'], ['tutte', 'Tutte']])}
      ${sw('completate', 'Mostra le completate di oggi', opz.completate !== false)}`,
    bind: segBind,
    leggi: (el, opz) => ({ ...opz, filtro: segVal(el, 'filtro', 'oggi'), completate: swVal(el, 'completate') }),
  } });
registra('obiettivi', { nome: 'Obiettivi', desc: 'I traguardi con il loro anello di avanzamento', icona: I.target, colore: 'violet', unico: true,
  misure: ['s', 'm', 'l'], predefinita: 'l', cls: m => (m === 'l' ? 'goals-card' : ''), render: obiettiviW });
registra('materie', { nome: 'Materie', desc: 'I tuoi esami, quanto manca e a che punto sei', icona: I.grad, colore: 'violet', unico: true, vai: '#/studio',
  misure: ['s', 'm', 'l'], predefinita: 'm', cls: () => 'wg-sj', render: materieW });
registra('settimana', { nome: 'Settimana', desc: 'I sette giorni con eventi, esami e attività', icona: I.calCheck, colore: 'red', unico: true, vai: '#/agenda',
  misure: ['m', 'l', 'xl'], predefinita: 'm', cls: m => (m === 'm' ? '' : 'week-card'), render: settimanaW });
registra('ripasso', { nome: 'Ripasso di oggi', desc: 'Le schede della Memoria da ripassare oggi', icona: I.brain, colore: 'blue', unico: true, vai: '#/memoria',
  misure: ['s', 'm', 'l'], predefinita: 'm', disponibile: memOn, cls: m => (m === 'l' ? 'rip-card' : ''), render: ripassoW });

// ================= meteo della città delle impostazioni (anche per il chip nella barra) =================
let wxLoading = false;
async function loadWeather(force = false) {
  if (wxLoading || S.settings.city?.lat == null) return;
  const eta = S.weather?._t ? Date.now() - S.weather._t : Infinity;
  if (force ? eta < MS_TRA_AGGIORNA : eta < (S.weather?.error ? MS_RIPROVA : MS_DATI_VECCHI)) return;
  wxLoading = true;
  try { S.weather = { ...(await api('weather' + (force ? '?refresh=1' : ''))), _t: Date.now(), _ok: Date.now() }; }
  catch (e) { S.weather = { ...(S.weather?.current ? S.weather : {}), error: e.message, _t: Date.now() }; }   // W12: restano i dati di prima
  wxLoading = false;
  layout().filter(w => w.tipo === 'meteo' && !w.opzioni?.citta).forEach(w => {
    const el = document.querySelector(`#view .wg[data-wid="${CSS.escape(w.id)}"]`);
    if (el) el.innerHTML = (inModifica() ? menoHTML('meteo') : '') + TIPI.meteo.render(w.misura, w.opzioni, w);
  });
}

// ================= la pagina =================
export function render(view) {
  dd = null;
  const lista = layout(), mod = inModifica();
  view.innerHTML = barraHTML() + gridHTML(lista, { modifica: mod })
    + (lista.length ? '' : `<div class="wg-none glass">${emptyState(I.home, 'La Suite è vuota', 'Aggiungi i widget che ti servono: Programma di oggi, Meteo, Attività…', `<button class="btn accent sm" data-wg-add2>${I.plus} Aggiungi widget</button>`)}</div>`)
    + piedeHTML();
  dd = null;
  const grid = $('.wg-grid', view);
  misuraGriglia(grid);
  osserva(grid);
  if (lista.some(w => w.tipo === 'meteo' && !w.opzioni?.citta)) loadWeather();
}

// la griglia si rimisura quando cambia la larghezza della finestra; passando da telefono a Mac (o viceversa) cambia layout
let resizeBound = false, lastKind = null;
// I7: se il salvataggio non riesce (server spento) lo si dice e, per l'umore, torna quello di prima; il testo del focus
// resta nel campo, così non si perde e si può riprovare
// U6: focus e umore scritti di fila partono insieme: le modifiche si accumulano, prima ne restava solo l'ultima
let giornoDaSalvare = {}, giornoRipristini = [];
const inviaGiorno = debounce(async () => {
  const patch = giornoDaSalvare, ripristini = giornoRipristini;
  giornoDaSalvare = {}; giornoRipristini = [];
  try { S.today = await api('daylog/' + today(), { method: 'PUT', body: patch }); }
  catch (e) { ripristini.forEach(f => f()); toast(`Non salvato: ${e.message}`, 'err'); }
}, 500);
const saveDay = (patch, ripristina) => { Object.assign(giornoDaSalvare, patch); if (ripristina) giornoRipristini.push(ripristina); inviaGiorno(); };

const OPTIMIZE = 'Analizza il mio programma di oggi, gli eventi ancora da fare, le attività aperte con le loro priorità e scadenze e i miei esami. Proponimi l\'ordine migliore per il resto della giornata con blocchi orari realistici e pause. Se serve, proponi come azioni nuovi eventi o attività.';

export function bind(view, rerender) {
  lastKind = tipoSchermo();
  if (!resizeBound) {
    resizeBound = true;
    window.addEventListener('resize', debounce(() => {
      const v = $('#view'), g = v && $('.wg-grid', v);
      if (!g) return;
      if (tipoSchermo() !== lastKind) { lastKind = tipoSchermo(); const ev = new CustomEvent('wg-rerender'); v.dispatchEvent(ev); }
      else misuraGriglia(g);
    }, 150));
  }
  view.addEventListener('wg-rerender', () => rerender());
  collega(view, rerender);     // modalità modifica (widgets-modifica.js): pressione lunga, «Modifica widget», trascinamento
  view.addEventListener('click', async e => {
    const el = e.target;
    if (await handleEventClick(el)) return;                     // schede del programma di oggi
    if (el.closest('a')) return;                                 // link e collegamenti si aprono da soli
    if (el.closest('[data-mood]')) {
      const v = +el.closest('[data-mood]').dataset.mood, prima = S.today.mood;
      const segna = () => $$('[data-mood]', view).forEach(b => b.classList.toggle('on', +b.dataset.mood === S.today.mood));
      S.today.mood = S.today.mood === v ? null : v; segna();
      saveDay({ mood: S.today.mood }, () => { S.today.mood = prima; segna(); }); return;
    }
    const sf = el.closest('[data-sf]'); if (sf) { schedFilter = sf.dataset.sf; return rerender(); }
    if (el.closest('[data-showdone]')) { showDone = !showDone; return rerender(); }
    const nb = el.closest('[data-ev-open]'); if (nb) return eventView(S.events.find(x => x.id === nb.dataset.evOpen));
    if (el.closest('[data-optimize]')) return askAssistant(OPTIMIZE);
    if (el.closest('[data-newcourse]')) return courseForm(null, r => { location.hash = '#/studio/' + r.id; });
    if (el.closest('[data-setcity]')) return openSettings('generale');
    if (el.closest('[data-wg-add2]')) return apriFoglio();
    if (el.closest('[data-wx-refresh]')) {
      const w = layout().find(x => x.id === el.closest('.wg')?.dataset.wid);
      if (w?.opzioni?.citta) { const ok = await caricaMeteo(w, true); if (ok) ridisegnaMeteoCitta(keyCitta(w.opzioni.citta)); return; }
      return loadWeather(true);
    }
    if (el.closest('[data-newev]')) return eventForm();
    const np = el.closest('[data-np]');
    if (np) { newPrio = np.dataset.np; $$('[data-np]', view).forEach(b => b.classList.toggle('on', b === np)); return; }
    const tf = el.closest('[data-tf] button'); if (tf) { taskFilters.set(el.closest('.wg')?.dataset.wid, tf.dataset.f); return rerender(); }
    const task = el.closest('.tk');
    if (task && el.closest('[data-toggle]')) {
      const x = S.tasks.find(t => t.id === task.dataset.id);
      if (!x.done) { task.classList.add('leaving'); await new Promise(r => setTimeout(r, 280)); }
      try { await db.set('tasks', x.id, { done: !x.done }); if (!x.done) toast('Ben fatto ✓'); }
      catch (err) { task.classList.toggle('leaving', false); toast(`Non salvato: ${err.message}`, 'err'); }   // I7: com'era prima, con il motivo
      return;
    }
    if (task && el.closest('[data-deltask]')) {
      try { await db.del('tasks', task.dataset.id, { label: 'Attività eliminata' }); } catch (err) { toast(`Non eliminata: ${err.message}`, 'err'); }
      return;
    }
    if (el.closest('[data-newgoal]')) return goalForm();
    const g = el.closest('[data-goal]');
    if (g && el.closest('[data-editgoal]')) return goalForm(S.goals.find(x => x.id === g.dataset.goal));
    if (g && g.classList.contains('wg-goal')) return goalForm(S.goals.find(x => x.id === g.dataset.goal));
    // un tocco sul fondo di un widget piccolo o medio apre la sua pagina (come i widget dell'iPhone)
    const wg = el.closest('.wg[data-wvai]');
    if (wg && (wg.classList.contains('wg-s') || wg.classList.contains('wg-m')) && !el.closest('button, input, select, textarea, label, [contenteditable], .tk')) location.hash = wg.dataset.wvai;
  });
  view.addEventListener('change', async e => {
    if (e.target.matches('[data-gprog]')) {
      const id = e.target.closest('[data-goal]').dataset.goal, v = +e.target.value;
      try { await db.set('goals', id, { progress: v, status: v >= 100 ? 'completato' : 'attivo' }); if (v >= 100) toast('Obiettivo raggiunto! 🏆'); }
      catch (err) { toast(`Non salvato: ${err.message}`, 'err'); rerender(); }   // I7: il cursore torna dov'era
    }
  });
  view.addEventListener('input', e => {
    if (e.target.id === 'focus') { S.today.focus = e.target.value; saveDay({ focus: e.target.value }); }
    // mentre trascini il cursore, l'anello dell'obiettivo si riempie
    if (e.target.matches('[data-gprog]')) { const p = e.target.closest('.gl'); $('.gl-ring .val', p).setAttribute('stroke-dasharray', `${e.target.value} 100`); $('.gl-ring b', p).textContent = e.target.value + '%'; }
  });
  view.addEventListener('submit', async e => {
    if (e.target.id !== 'taskf') return; e.preventDefault();
    const f = e.target, title = f.title.value.trim(); if (!title || f.dataset.busy) return;
    f.dataset.busy = '1';   // Invio premuto due volte con la rete lenta: una sola attività (U5)
    try {
      await db.add('tasks', { title, priority: newPrio, due: f.due.value || null, course_id: f.course_id?.value || null, goal_id: f.goal_id?.value || null, done: false });
    } catch (err) { return toast(`Attività non aggiunta: ${err.message}`, 'err'); }   // I7: il testo resta nel campo
    finally { delete f.dataset.busy; }
    // I3: il campo si svuota e l'elenco si aggiorna subito (prima il ridisegno aspettava che uscissi dal campo, il testo
    // restava lì e un secondo Invio creava un doppione); poi il cursore torna nel campo per scriverne un'altra
    f.title.value = '';
    const wid = f.closest('.wg[data-wid]')?.dataset.wid;
    if (wid) ridisegnaWidget(wid);
    toast('Attività aggiunta'); setTimeout(() => $('#taskf input[name=title]')?.focus(), 30);
  });
  view.addEventListener('keydown', e => { if (e.target.matches('[data-edit]') && e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  view.addEventListener('focusout', async e => {
    if (!e.target.matches('[data-edit]')) return;
    const id = e.target.closest('.tk').dataset.id, x = S.tasks.find(t => t.id === id), v = e.target.textContent.trim();
    if (v && v !== x.title) {
      try { await db.set('tasks', id, { title: v }); toast('Salvato'); } catch (err) { e.target.textContent = x.title; toast(`Non salvato: ${err.message}`, 'err'); }
    } else e.target.textContent = x.title;
  });
}

export const title = 'Suite';
export const subtitle = 'La tua giornata';

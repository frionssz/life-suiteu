// ============ SUITE: la giornata ============
import { S, api, db, catColor, courseColor } from '../store.js';
import { $, $$, esc, I, today, parse, addDays, iso, GIORNI, GIORNI_BREVI, MESI, fmtRel, fmtShort, nowHM, toMin, wmo, debounce, toast, daysUntil, mondayOf } from '../util.js';
import { eventForm, eventView, goalForm, courseForm } from '../forms.js';
import { openSettings } from '../settings.js';
import { askAssistant } from '../ai.js';
import { PRIO, prio, linkChip, eventCard, eventState, untilText, handleEventClick, subjectPill } from '../components.js';

let taskFilter = 'oggi', schedFilter = 'tutti', showDone = false, newPrio = 'media';
const MOODS = ['😫', '😕', '😐', '🙂', '🤩'];
const cap = s => s.replace(/^./, c => c.toUpperCase());
const chev = I.right.replace('<svg', '<svg width="14" height="14"');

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

const greeting = () => { const h = new Date().getHours(); return h < 5 ? 'Buonanotte' : h < 13 ? 'Buongiorno' : h < 18 ? 'Buon pomeriggio' : 'Buonasera'; };
const hm = min => `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, '0') : ''}`;

// intestazione di sezione: icona bianca su un quadratino colorato, come nelle app Apple
const secHead = (icon, color, title, { count = '', sub = '', right = '' } = {}) => `<div class="sec-h">
  <span class="sec-ic" style="--c:${color}">${icon}</span>
  <div class="sec-t"><h3>${title}${count ? `<span class="sec-n">${count}</span>` : ''}</h3>${sub ? `<p>${sub}</p>` : ''}</div>
  ${right ? `<div class="right">${right}</div>` : ''}</div>`;

// stato vuoto: icona grigia in un cerchio, titolo, spiegazione e, se serve, un pulsante
const emptyState = (icon, title, text, action = '') => `<div class="empty big-empty"><span class="empty-ic">${icon}</span><b>${title}</b><span>${text}</span>${action ? `<div class="empty-act">${action}</div>` : ''}</div>`;

// anello di avanzamento, come gli anelli Attività di Apple
const ringSVG = (pct, cls, r = 42) => `<svg class="${cls}" viewBox="0 0 100 100" aria-hidden="true"><circle class="trk" cx="50" cy="50" r="${r}"/><circle class="val" cx="50" cy="50" r="${r}" pathLength="100" stroke-dasharray="${Math.max(0, Math.min(100, pct))} 100"/></svg>`;

// ================= SALUTO + MATERIE =================
function subjectsHTML() {
  const list = [...S.courses].sort((a, b) => (a.passed - b.passed) || (a.exam_date || '9999').localeCompare(b.exam_date || '9999'));
  if (!list.length) return `<div class="subjects"><div class="sj-h"><b>Le tue materie</b></div>
    <button class="sj-empty" data-newcourse>${I.plus}<span>Aggiungi la prima materia</span></button></div>`;
  const cfuTodo = list.filter(c => !c.passed).reduce((s, c) => s + (+c.cfu || 0), 0);
  return `<div class="subjects">
    <div class="sj-h"><b>Le tue materie</b><a href="#/studio">Studio AI${chev}</a></div>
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
    <div class="sj-foot"><span><b>${cfuTodo}</b> CFU da dare</span><button class="btn tint sm" data-newcourse>${I.plus} Materia</button></div></div>`;
}

function heroHTML(d) {
  const tot = d.todayTasks.length + d.events.length, done = d.doneToday.length + d.events.filter(e => e.done).length;
  const pct = tot ? Math.round(done / tot * 100) : 0;
  const word = !tot ? 'tutta da scrivere' : pct >= 100 ? 'un successo' : pct >= 70 ? 'in gran forma' : pct >= 35 ? 'in marcia' : 'pronta a partire';
  const next = d.events.find(e => !e.done && ['now', 'future'].includes(eventState(e)) && e.start);
  const name = S.settings.name ? ', ' + esc(S.settings.name.split(' ')[0]) : '';
  const now = new Date();
  const sub = next ? (eventState(next) === 'now' ? `Adesso: <b>${esc(next.title)}</b>${next.location ? ' · ' + esc(next.location) : ''}.` : `Prossimo: <b>${esc(next.title)}</b> alle ${next.start} (${untilText(next.start)}).`)
    : tot ? (pct >= 100 ? 'Hai completato tutto quello che avevi in programma oggi.' : `${tot - done} cose ancora da fare oggi.`) : 'Aggiungi eventi e attività per costruire la tua giornata.';
  return `<section class="hero glass">
    <div class="l">
      <span class="eyebrow">${cap(GIORNI[now.getDay()])} ${now.getDate()} ${MESI[now.getMonth()]}${tot - done > 0 ? ` · ${tot - done} da fare` : ''}</span>
      <h2>${greeting()}${name}.<br><span>La tua giornata è ${word}.</span></h2>
      <p class="lead">${sub}</p>
      <div class="hero-bottom">
        <div class="mood"><span class="lbl">Come ti senti?</span><div class="opts">${MOODS.map((m, i) => `<button data-mood="${i + 1}" class="${S.today.mood === i + 1 ? 'on' : ''}" title="${i + 1}/5">${m}</button>`).join('')}</div></div>
        <label class="focus">${I.target}<input class="focus-in" id="focus" placeholder="Il focus di oggi, es. finire il capitolo 3" value="${esc(S.today.focus || '')}"></label>
      </div>
    </div>
    ${subjectsHTML()}
  </section>`;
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

function weatherHTML() {
  const city = S.settings.city;
  if (!city || city.lat == null) return `<section class="card glass wx"><div class="card-h"><h3>Meteo</h3></div>
    ${emptyState(I.sun, 'Dove ti trovi?', 'Imposta la tua città per vedere il meteo della tua posizione.', `<button class="btn accent sm" data-setcity>${I.pin} Imposta città</button>`)}</section>`;
  const w = S.weather;
  if (!w || !w.current) return `<section class="card glass wx"><div class="card-h"><h3>Meteo</h3><span class="sub">${esc(city.label || city.name)}</span></div><div class="empty">${w && w.error ? esc(w.error) : 'Carico il meteo…'}</div></section>`;
  const c = w.current, [e, txt] = wmo(c.weather_code, c.is_day);
  const nowIdx = Math.max(0, w.hourly.time.findIndex(t => t >= c.time.slice(0, 13)));
  const hours = w.hourly.time.slice(nowIdx, nowIdx + 12).map((t, k) => {
    const i = nowIdx + k, [he] = wmo(w.hourly.weather_code[i], w.hourly.is_day[i]);
    const pp = w.hourly.precipitation_probability[i];
    return `<div><span>${k ? t.slice(11, 13) : 'Ora'}</span><span class="e">${he}</span>${pp >= 20 ? `<span class="pp">${pp}%</span>` : ''}<b>${Math.round(w.hourly.temperature_2m[i])}°</b></div>`;
  }).join('');
  const mins = w.daily.temperature_2m_min.slice(0, 5), maxs = w.daily.temperature_2m_max.slice(0, 5);
  const lo = Math.min(...mins), hi = Math.max(...maxs);
  const days = w.daily.time.slice(0, 5).map((t, i) => {
    const [de] = wmo(w.daily.weather_code[i]), mn = mins[i], mx = maxs[i];
    const l = (mn - lo) / (hi - lo || 1) * 100, r = (mx - lo) / (hi - lo || 1) * 100;
    return `<div><span>${i ? cap(GIORNI[parse(t).getDay()]) : 'Oggi'}</span><span class="e">${de}</span><span class="lo">${Math.round(mn)}°</span>
      <span class="track"><i class="rng" style="left:${l}%;right:${100 - r}%;background:linear-gradient(90deg,${tempColor(mn)},${tempColor(mx)})"></i></span><span class="hi">${Math.round(mx)}°</span></div>`;
  }).join('');
  const label = w.label || city.label || city.name || '';
  return `<section class="card glass wx">
    <div class="wx-top"><div class="wx-place" title="${esc(label)}"><b>${esc(city.name || label.split(',')[0])}</b>${I.pin}</div>
      <button class="icon-btn sm" data-wx-refresh title="Aggiorna">${I.refresh}</button></div>
    <div class="wx-now"><div><div class="t">${Math.round(c.temperature_2m)}°</div><div class="d">${txt}</div><div class="hl">Max ${Math.round(maxs[0])}° · Min ${Math.round(mins[0])}°</div></div><span class="ico">${e}</span></div>
    <div class="wx-sec wx-hours">${hours}</div>
    <div class="wx-sec wx-days">${days}</div>
    <div class="wx-meta"><div>Percepita<b>${Math.round(c.apparent_temperature)}°</b></div><div>Umidità<b>${c.relative_humidity_2m}%</b></div><div>Vento<b>${Math.round(c.wind_speed_10m)} km/h</b></div></div>
  </section>`;
}

// ================= PROGRAMMA DI OGGI =================
function scheduleHTML(d) {
  const active = d.events.filter(e => !e.done), done = d.events.filter(e => e.done);
  const cats = [...new Set(active.map(e => e.category).filter(Boolean))];
  if (schedFilter !== 'tutti' && !cats.includes(schedFilter)) schedFilter = 'tutti';
  const shown = active.filter(e => schedFilter === 'tutti' || e.category === schedFilter);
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
  const filters = active.length && cats.length > 1 ? `<div class="filters">
      <button data-sf="tutti" class="${schedFilter === 'tutti' ? 'on' : ''}">Tutti <span>${active.length}</span></button>
      ${cats.map(c => `<button data-sf="${esc(c)}" class="${schedFilter === c ? 'on' : ''}" style="--c:${catColor(c)}"><i></i>${esc(c)} <span>${active.filter(e => e.category === c).length}</span></button>`).join('')}</div>` : '';
  const empty = !d.events.length
    ? emptyState(I.sun, 'Giornata libera', 'Nessun evento in agenda oggi.', `<button class="btn accent sm" data-newev>${I.plus} Aggiungi un evento</button>`)
    : !active.length ? emptyState(I.calCheck, 'Programma completato', 'Gli eventi fatti sono qui sotto, tra i completati.') : '';
  const n = d.events.length;
  return `<section class="card glass span-8 sched">
    ${secHead(I.cal, 'var(--red)', 'Programma di oggi', { count: n ? `${n} event${n === 1 ? 'o' : 'i'}` : '', right: `<button class="btn tint sm" data-newev>${I.plus} Evento</button>` })}
    ${filters}
    <div class="ev-list">${list}${empty}</div>
    ${done.length ? `<button class="done-toggle" data-showdone>${I.check} Completati oggi <span>${done.length}</span><span class="chev ${showDone ? 'open' : ''}">${I.chevDown}</span></button>
      ${showDone ? `<div class="ev-list done-list">${done.map(e => eventCard(e)).join('')}</div>` : ''}` : ''}
    ${tmr.length ? `<a class="tomorrow" href="#/agenda/${iso(addDays(new Date(), 1))}"><span>Domani</span><b>${tmr.length} event${tmr.length === 1 ? 'o' : 'i'}</b><span class="muted">${esc(tmr.slice(0, 3).map(e => (e.start ? e.start + ' ' : '') + e.title).join(' · '))}</span>${chev}</a>` : ''}
  </section>`;
}

// ================= STATO DELLA GIORNATA =================
function dayStateHTML(d) {
  const evDone = d.events.filter(e => e.done).length, tDone = d.doneToday.length;
  const tot = d.events.length + d.todayTasks.length, done = evDone + tDone, pct = tot ? Math.round(done / tot * 100) : 0;
  const cur = d.events.find(e => !e.done && eventState(e) === 'now');
  const next = cur || d.events.find(e => !e.done && eventState(e) === 'future' && e.start);
  const open = S.tasks.filter(x => !x.done).length;
  const active = S.courses.filter(c => !c.passed);
  const exam = active.filter(c => c.exam_date && c.exam_date >= d.t).sort((a, b) => a.exam_date.localeCompare(b.exam_date))[0];
  const course = next?.course_id && S.courses.find(c => c.id === next.course_id);
  const nbMeta = next ? [
    next.category ? `<span class="evc-cat"><i></i>${esc(next.category)}</span>` : '',
    course ? subjectPill(course) : '',
    next.location ? `<span class="evc-loc">${I.pin}${esc(next.location)}</span>` : '',
  ].filter(Boolean).join('') : '';
  const full = tot && pct === 100;
  return `<section class="card glass span-4 dstate ${full ? 'full' : ''}">
    ${secHead(I.bolt, 'var(--orange)', 'Stato della giornata')}
    <div class="ds-top">${ringSVG(pct, 'ds-ring')}
      <div class="ds-txt"><b>${pct}<small>%</small></b><span>${!tot ? 'Niente in programma' : full ? 'Tutto fatto, complimenti' : 'della giornata completato'}</span>
        <small>${tot ? `${done} di ${tot} tra eventi e attività` : 'Aggiungi eventi o attività per oggi'}</small></div></div>
    ${next ? `<div class="next-box ${cur ? 'live' : ''}" data-ev-open="${next.id}" style="--k:${next.category ? catColor(next.category) : 'var(--accent)'}">
        <span class="nb-lbl">${cur ? '<i class="live-dot"></i> In corso adesso' : `${I.clock} Prossimo impegno · ${untilText(next.start)}`}</span>
        <div class="nb-top"><b>${esc(next.title)}</b><span class="nb-time">${next.start}${next.end ? '–' + next.end : ''}</span></div>
        ${nbMeta ? `<div class="nb-meta">${nbMeta}</div>` : ''}
        ${(next.links || []).length ? `<div class="nb-links">${next.links.slice(0, 3).map(linkChip).join('')}</div>` : ''}
      </div>`
      : `<div class="next-box empty"><span class="nb-lbl">${I.clock} Prossimo impegno</span><b>${d.events.length ? 'Nessun altro impegno oggi' : 'Nessun evento in agenda'}</b><span class="muted">Goditi il tempo libero o pianifica qualcosa.</span></div>`}
    <div class="dgrid">
      <div class="dstat" style="--c:var(--indigo)"><span>${I.listCheck} Attività aperte</span><b>${open}</b><small class="${d.late.length ? 'bad' : ''}">${d.late.length ? `${d.late.length} in ritardo` : 'nessuna in ritardo'}</small></div>
      <div class="dstat" style="--c:var(--green)"><span>${I.check} Eventi fatti</span><b>${evDone}<small>/${d.events.length}</small></b><small>oggi</small></div>
      <div class="dstat" style="--c:var(--teal)"><span>${I.clock} Ore impegnate</span><b>${hm(d.busyMin)}</b><small>in agenda oggi</small></div>
      <div class="dstat" style="--c:var(--orange)"><span>${I.grad} Materie in corso</span><b>${active.length}</b><small>${exam ? `prossimo esame tra ${daysUntil(exam.exam_date)} gg` : 'nessun esame fissato'}</small></div>
    </div>
    <button class="btn ai-opt" data-optimize>${I.spark} Ottimizza la giornata con l'AI</button>
  </section>`;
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

function taskItem(x) {
  const p = prio(x.priority), due = dueInfo(x.due);
  const goal = x.goal_id && S.goals.find(g => g.id === x.goal_id);
  const course = x.course_id && S.courses.find(c => c.id === x.course_id);
  const meta = [
    course ? subjectPill(course) : '',
    due && !x.done ? `<span class="tk-due" style="--c:${due.c}">${I.cal}${due.txt}</span>` : '',
    goal ? `<span class="tk-goal">${I.target}${esc(goal.title.length > 28 ? goal.title.slice(0, 27) + '…' : goal.title)}</span>` : '',
  ].filter(Boolean).join('');
  return `<div class="tk ${x.done ? 'done' : ''}" data-id="${x.id}" style="--p:${p.c}">
    <button class="ring" data-toggle title="${x.done ? 'Segna come da fare' : 'Completa'}">${I.check}</button>
    <div class="tk-body">
      <div class="tk-title"><span class="bang" title="${p.label}">${p.bang}</span><span class="t" contenteditable="plaintext-only" spellcheck="false" data-edit>${esc(x.title)}</span></div>
      ${meta ? `<div class="tk-meta">${meta}</div>` : ''}
    </div>
    <button class="x-btn" data-deltask title="Elimina (finisce nel cestino)">${I.trash}</button></div>`;
}

function taskGroups() {
  const t = today(), tm = iso(addDays(new Date(), 1)), po = { alta: 0, media: 1, bassa: 2 };
  const sort = l => [...l].sort((a, b) => (po[a.priority] ?? 1) - (po[b.priority] ?? 1) || (a.due || '9').localeCompare(b.due || '9'));
  const open = S.tasks.filter(x => !x.done);
  if (taskFilter === 'fatte') return [['Completate', S.tasks.filter(x => x.done).sort((a, b) => (b.done_at || '').localeCompare(a.done_at || '')).slice(0, 60)]];
  const late = open.filter(x => x.due && x.due < t), todayL = open.filter(x => x.due === t || !x.due);
  if (taskFilter === 'oggi') return [['In ritardo', sort(late)], ['Da fare oggi', sort(todayL)], ['Completate oggi', S.tasks.filter(x => x.done && (x.done_at || '').startsWith(t))]];
  return [['In ritardo', sort(late)], ['Oggi e senza scadenza', sort(todayL)], ['Domani', sort(open.filter(x => x.due === tm))], ['Più avanti', sort(open.filter(x => x.due && x.due > tm)).sort((a, b) => a.due.localeCompare(b.due))]];
}

function tasksHTML(d) {
  const goals = S.goals.filter(g => g.status !== 'completato'), courses = S.courses.filter(c => !c.passed);
  const groups = taskGroups().filter(([, l]) => l.length);
  const dueToday = d.todayTasks.length;
  return `<section class="card glass tasks-card">
    ${secHead(I.listCheck, 'var(--blue)', 'Attività', { count: dueToday ? `${d.doneToday.length}/${dueToday}` : '', right: `<div class="seg" data-tf>${['oggi', 'tutte', 'fatte'].map(f => `<button data-f="${f}" class="${f === taskFilter ? 'on' : ''}">${cap(f)}</button>`).join('')}</div>` })}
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
    <div class="list scroll task-list">${groups.map(([label, l]) => `<div class="group-h ${label === 'In ritardo' ? 'late' : ''}">${label}<span>${l.length}</span></div>${l.map(taskItem).join('')}`).join('')
      || (taskFilter === 'fatte' ? emptyState(I.check, 'Ancora niente di completato', 'Le attività che completi finiscono qui.')
        : emptyState(I.listCheck, 'Tutto fatto', 'Goditi una pausa o aggiungi qualcosa qui sopra.'))}</div>
  </section>`;
}

// ================= OBIETTIVI =================
function goalsHTML() {
  const goals = [...S.goals].sort((a, b) => (a.status === 'completato') - (b.status === 'completato') || (a.deadline || '9').localeCompare(b.deadline || '9'));
  const activeN = goals.filter(g => g.status !== 'completato').length;
  return `<section class="card glass goals-card">
    ${secHead(I.target, 'var(--purple)', 'Obiettivi', { count: activeN ? `${activeN} attiv${activeN === 1 ? 'o' : 'i'}` : '', right: `<button class="btn tint sm" data-newgoal>${I.plus} Obiettivo</button>` })}
    <div class="list scroll goal-list">${goals.map(g => {
      const p = goalProgress(g), linked = S.tasks.filter(t => t.goal_id === g.id), cat = g.category ? catColor(g.category) : 'var(--purple)';
      const dl = g.deadline ? daysUntil(g.deadline) : null, doneG = p >= 100 || g.status === 'completato';
      const dlc = doneG ? { c: 'var(--green)', t: 'Raggiunto' } : dl === null ? { c: 'var(--gray)', t: 'Senza scadenza' } : dl < 0 ? { c: 'var(--red)', t: 'Scaduto' } : dl === 0 ? { c: 'var(--red)', t: 'Scade oggi' } : dl <= 7 ? { c: 'var(--orange)', t: `Tra ${dl} gg` } : { c: 'var(--blue)', t: `Tra ${dl} gg` };
      return `<div class="gl ${doneG ? 'done' : ''}" data-goal="${g.id}" style="--g:${cat}">
        <div class="gl-top">
          <div class="gl-ring">${ringSVG(doneG ? 100 : p, 'gl-svg', 40)}<b>${doneG ? I.check : p + '%'}</b></div>
          <div class="gl-main"><b>${esc(g.title)}</b>
            <div class="gl-meta">${g.category ? `<span class="evc-cat"><i></i>${esc(g.category)}</span>` : ''}<span class="gl-due" style="--c:${dlc.c}">${I.flag}${dlc.t}</span>${linked.length ? `<span>${I.check}${linked.filter(t => t.done).length}/${linked.length} attività</span>` : ''}</div></div>
          <button class="x-btn" data-editgoal title="Modifica">${I.edit}</button></div>
        ${g.description ? `<p class="gl-desc">${esc(g.description)}</p>` : ''}
        ${linked.length ? '' : `<input type="range" min="0" max="100" step="5" value="${p}" data-gprog title="Aggiorna il progresso">`}
      </div>`;
    }).join('') || emptyState(I.target, 'Nessun obiettivo', "Fissa un traguardo: un esame, un'abitudine, un progetto.", `<button class="btn tint sm" data-newgoal>${I.plus} Nuovo obiettivo</button>`)}</div>
    ${goals.length ? `<button class="gl-add" data-newgoal>${I.plus} Nuovo obiettivo</button>` : ''}
  </section>`;
}

// ================= SETTIMANA =================
function weekHTML() {
  const t = today(), mon = mondayOf(new Date());
  const days = [...Array(7)].map((_, i) => iso(addDays(mon, i)));
  const evWeek = S.events.filter(e => days.includes(e.date));
  const strip = days.map(k => {
    const evs = S.events.filter(e => e.date === k).sort((a, b) => (a.start || '').localeCompare(b.start || ''));
    const exam = S.courses.find(c => c.exam_date === k && !c.passed);
    const dueT = S.tasks.filter(x => !x.done && x.due === k).length, d = parse(k);
    return `<a class="wday ${k === t ? 'today' : ''} ${k < t ? 'past' : ''}" href="#/agenda/${k}">
      <div class="wd-h"><span>${GIORNI_BREVI[d.getDay()]}</span><b>${d.getDate()}</b></div>
      <div class="wd-body">${exam ? `<em class="exam-chip hot">${I.grad}${esc(exam.name)}</em>` : ''}
      <div class="wd-evs">${evs.slice(0, 3).map(e => `<span class="${e.done ? 'done' : ''}" style="--c:${e.category ? catColor(e.category) : 'var(--accent)'}">${e.start ? `<b>${e.start}</b> ` : ''}${esc(e.title)}</span>`).join('')}${evs.length > 3 ? `<small>+${evs.length - 3} altri</small>` : ''}${!evs.length && !exam ? '<small>Libero</small>' : ''}</div></div>
      ${dueT ? `<small class="wd-t">${dueT} attività</small>` : ''}</a>`;
  }).join('');
  const studyMin = evWeek.filter(e => (e.course_id || ['Università', 'Studio'].includes(e.category)) && e.start && e.end).reduce((s, e) => s + toMin(e.end) - toMin(e.start), 0);
  const done7 = S.tasks.filter(x => x.done && x.done_at && x.done_at.slice(0, 10) >= iso(addDays(new Date(), -6))).length;
  return `<section class="card glass span-12 week-card">
    ${secHead(I.calCheck, 'var(--teal)', 'La tua settimana', { sub: `${evWeek.filter(e => e.done).length} di ${evWeek.length} eventi fatti · ${hm(studyMin)} di studio · ${done7} attività fatte in 7 giorni`, right: `<a class="btn ghost sm" href="#/agenda">Apri l'agenda ${chev}</a>` })}
    <div class="week-strip">${strip}</div>
  </section>`;
}

let wxLoading = false;
async function loadWeather(force = false) {
  if (wxLoading || S.settings.city?.lat == null) return;
  if (!force && S.weather && S.weather._t && Date.now() - S.weather._t < 10 * 60000) return;
  wxLoading = true;
  try { S.weather = { ...(await api('weather' + (force ? '?refresh=1' : ''))), _t: Date.now() }; }
  catch (e) { S.weather = { error: e.message, _t: Date.now() }; }
  wxLoading = false;
  const el = $('.wx'); if (el) { el.outerHTML = weatherHTML(); const v = $('#view'); if (v) placeWeek(v); }
}

// La settimana va dove non lascia buchi. Si misurano le colonne senza allungamenti e si sceglie il posto
// in cui le altre schede devono allungarsi di meno: in fondo a tutta larghezza (striscia di sette giorni)
// oppure nella colonna di destra, sotto lo stato della giornata (elenco, un giorno per riga, che si allunga da solo).
// A parità di risultato vince la striscia in fondo (60 px di preferenza).
function placeWeek(view) {
  const main = $('.suite-main', view), side = $('.suite-side', view), week = $('.week-card', view);
  if (!main || !side || !week) return;
  view.classList.remove('week-side');
  if (week.parentElement !== view) view.appendChild(week);
  if (getComputedStyle(main).display === 'contents') return;           // una colonna sola (tablet e telefono): in fondo
  view.classList.add('measuring');
  const m = main.offsetHeight, s = side.offsetHeight;
  side.appendChild(week);
  const s2 = s + (parseFloat(getComputedStyle(side).rowGap) || 0) + week.offsetHeight;
  const stretchBottom = Math.abs(m - s), stretchSide = Math.max(0, s2 - m);
  if (stretchSide + 60 < stretchBottom) view.classList.add('week-side'); else view.appendChild(week);
  view.classList.remove('measuring');
}

// a sinistra saluto, programma e la coppia attività + obiettivi; a destra meteo e stato della giornata
export function render(view) {
  const d = dayData();
  view.innerHTML = `<div class="suite-main">${heroHTML(d)}${scheduleHTML(d)}<div class="suite-pair">${tasksHTML(d)}${goalsHTML()}</div></div>
    <div class="suite-side">${weatherHTML()}${dayStateHTML(d)}</div>${weekHTML()}`;
  placeWeek(view);
  loadWeather();
}

// se cambia la larghezza della finestra cambiano anche le altezze: si ricontrolla il posto della settimana
let resizeBound = false;

const saveDay = debounce(async patch => { S.today = await api('daylog/' + today(), { method: 'PUT', body: patch }); }, 500);

const OPTIMIZE = 'Analizza il mio programma di oggi, gli eventi ancora da fare, le attività aperte con le loro priorità e scadenze e i miei esami. Proponimi l\'ordine migliore per il resto della giornata con blocchi orari realistici e pause. Se serve, proponi come azioni nuovi eventi o attività.';

export function bind(view, rerender) {
  if (!resizeBound) { resizeBound = true; window.addEventListener('resize', debounce(() => { const v = $('#view'); if (v && $('.suite-main', v)) placeWeek(v); }, 150)); }
  view.addEventListener('click', async e => {
    const el = e.target;
    if (await handleEventClick(el)) return;                     // schede del programma di oggi
    if (el.closest('a')) return;                                 // link e collegamenti si aprono da soli
    if (el.closest('[data-mood]')) {
      const v = +el.closest('[data-mood]').dataset.mood; S.today.mood = S.today.mood === v ? null : v;
      $$('[data-mood]', view).forEach(b => b.classList.toggle('on', +b.dataset.mood === S.today.mood));
      saveDay({ mood: S.today.mood }); return;
    }
    const sf = el.closest('[data-sf]'); if (sf) { schedFilter = sf.dataset.sf; return rerender(); }
    if (el.closest('[data-showdone]')) { showDone = !showDone; return rerender(); }
    const nb = el.closest('[data-ev-open]'); if (nb) return eventView(S.events.find(x => x.id === nb.dataset.evOpen));
    if (el.closest('[data-optimize]')) return askAssistant(OPTIMIZE);
    if (el.closest('[data-newcourse]')) return courseForm(null, r => { location.hash = '#/studio/' + r.id; });
    if (el.closest('[data-setcity]')) return openSettings('generale');
    if (el.closest('[data-wx-refresh]')) return loadWeather(true);
    if (el.closest('[data-newev]')) return eventForm();
    const np = el.closest('[data-np]');
    if (np) { newPrio = np.dataset.np; $$('[data-np]', view).forEach(b => b.classList.toggle('on', b === np)); return; }
    const tf = el.closest('[data-tf] button'); if (tf) { taskFilter = tf.dataset.f; return rerender(); }
    const task = el.closest('.tk');
    if (task && el.closest('[data-toggle]')) {
      const x = S.tasks.find(t => t.id === task.dataset.id);
      if (!x.done) { task.classList.add('leaving'); await new Promise(r => setTimeout(r, 280)); }
      await db.set('tasks', x.id, { done: !x.done }); if (!x.done) toast('Ben fatto ✓'); return;
    }
    if (task && el.closest('[data-deltask]')) return db.del('tasks', task.dataset.id, { label: 'Attività eliminata' });
    if (el.closest('[data-newgoal]')) return goalForm();
    const g = el.closest('[data-goal]');
    if (g && el.closest('[data-editgoal]')) return goalForm(S.goals.find(x => x.id === g.dataset.goal));
  });
  view.addEventListener('change', async e => {
    if (e.target.matches('[data-gprog]')) {
      const id = e.target.closest('[data-goal]').dataset.goal, v = +e.target.value;
      await db.set('goals', id, { progress: v, status: v >= 100 ? 'completato' : 'attivo' }); if (v >= 100) toast('Obiettivo raggiunto! 🏆');
    }
  });
  view.addEventListener('input', e => {
    if (e.target.id === 'focus') { S.today.focus = e.target.value; saveDay({ focus: e.target.value }); }
    // mentre trascini il cursore, l'anello dell'obiettivo si riempie
    if (e.target.matches('[data-gprog]')) { const p = e.target.closest('.gl'); $('.gl-ring .val', p).setAttribute('stroke-dasharray', `${e.target.value} 100`); $('.gl-ring b', p).textContent = e.target.value + '%'; }
  });
  view.addEventListener('submit', async e => {
    if (e.target.id !== 'taskf') return; e.preventDefault();
    const f = e.target, title = f.title.value.trim(); if (!title) return;
    await db.add('tasks', { title, priority: newPrio, due: f.due.value || null, course_id: f.course_id?.value || null, goal_id: f.goal_id?.value || null, done: false });
    toast('Attività aggiunta'); setTimeout(() => $('#taskf input[name=title]')?.focus(), 30);
  });
  view.addEventListener('keydown', e => { if (e.target.matches('[data-edit]') && e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  view.addEventListener('focusout', async e => {
    if (!e.target.matches('[data-edit]')) return;
    const id = e.target.closest('.tk').dataset.id, x = S.tasks.find(t => t.id === id), v = e.target.textContent.trim();
    if (v && v !== x.title) { await db.set('tasks', id, { title: v }); toast('Salvato'); } else e.target.textContent = x.title;
  });
}

export const title = 'Suite';
export const subtitle = 'La tua giornata';

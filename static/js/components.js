// ============ componenti condivisi: chip colorati, link per tipo, scheda evento ============
import { S, db, catColor, courseColor } from './store.js';
import { esc, safeUrl, I, today, nowHM, toMin, fmtRel, toast } from './util.js';
import { eventForm, eventView } from './forms.js';

// ---------- priorità: un colore per livello (colori di sistema Apple, cambiano da soli tra giorno e notte) ----------
// "bang" sono i punti esclamativi davanti al titolo, come in Promemoria su iPhone e Mac
export const PRIO = {
  alta: { c: 'var(--red)', label: 'Alta priorità', short: 'Alta', ic: '', bang: '!!!' },
  media: { c: 'var(--orange)', label: 'Priorità media', short: 'Media', ic: '', bang: '!!' },
  bassa: { c: 'var(--blue)', label: 'Priorità bassa', short: 'Bassa', ic: '', bang: '!' },
};
export const prio = p => PRIO[p] || PRIO.media;

// chip colorato generico: --c decide sfondo, bordo e testo
export const cpill = (text, color, { icon = '', cls = '', href = '', attrs = '' } = {}) => href
  ? `<a class="cpill ${cls}" href="${href}" style="--c:${color}" ${attrs}>${icon}${text}</a>`
  : `<span class="cpill ${cls}" style="--c:${color}" ${attrs}>${icon}${text}</span>`;

// ---------- collegamenti: icona e colore in base al tipo ----------
const LINK_KINDS = [
  { k: 'video', c: 'var(--green)', icon: () => I.video, name: 'Videolezione', re: /meet\.google|zoom\.us|teams\.(microsoft|live)|webex|whereby|jitsi|bigbluebutton|\b(meet|zoom|teams|webex|aula virtuale|videolezione|diretta|in diretta|streaming)\b/i },
  { k: 'booking', c: 'var(--pink)', icon: () => I.calCheck, name: 'Prenotazione', re: /esse3|forms\.gle|docs\.google\.com\/forms|\b(prenota|prenotazione|iscrizione|appello|modulo|form)\b/i },
  { k: 'lms', c: 'var(--indigo)', icon: () => I.bookOpen, name: 'Piattaforma del corso', re: /classroom\.google|moodle|elearning|e-learning|didattica\.|blackboard|instructure|canvas|\b(classroom|moodle|portale|pagina del corso|sito del corso)\b/i },
  { k: 'code', c: 'var(--purple)', icon: () => I.code, name: 'Codice', re: /github\.com|gitlab|bitbucket|replit|codepen|colab\.research|jupyter|\b(repo|repository|github|codice|notebook)\b/i },
  { k: 'exercise', c: 'var(--teal)', icon: () => I.pencil, name: 'Esercizi', re: /leetcode|hackerrank|codeforces|kaggle|exercism|\b(esercizi|esercitazione|esercitazioni|quiz|simulazione)\b/i },
  { k: 'play', c: 'var(--red)', icon: () => I.play, name: 'Video', re: /youtube\.com|youtu\.be|vimeo|panopto|kaltura|\b(video|registrazione|registrazioni)\b/i },
  { k: 'doc', c: 'var(--orange)', icon: () => I.fileText, name: 'Documento', re: /\.pdf(\?|#|$)|docs\.google|drive\.google|dropbox|onedrive|sharepoint|notion\.(so|site)|overleaf|\b(pdf|slide|slides|dispense|dispensa|appunti|documento|libro|capitolo|handout)\b/i },
  { k: 'map', c: 'var(--blue)', icon: () => I.pin, name: 'Mappa', re: /maps\.google|google\.[a-z.]+\/maps|goo\.gl\/maps|maps\.apple|openstreetmap|\b(mappa|indicazioni|percorso)\b/i },
];
const GENERIC = { k: 'link', c: 'var(--gray)', icon: () => I.link, name: 'Link' };

export function linkKind(l = {}) {
  const s = `${l.url || ''} ${l.title || ''}`;
  return LINK_KINDS.find(k => k.re.test(s)) || GENERIC;
}

export const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u || ''; } };

export function linkChip(l) {
  const k = linkKind(l);
  return `<a class="lchip" href="${esc(safeUrl(l.url))}" target="_blank" rel="noopener" style="--c:${k.c}" title="${esc(k.name)} · ${esc(hostOf(l.url))}" data-stop>
    <span class="lchip-ic">${k.icon()}</span><span class="lchip-t">${esc(l.title || hostOf(l.url))}</span>${I.ext}</a>`;
}

// ---------- orario: il colore racconta lo stato ----------
export function eventState(e) {
  const t = today();
  if (e.date !== t) return e.date < t ? 'past' : 'future';
  if (e.all_day || !e.start) return 'allday';
  const now = nowHM(), end = e.end || e.start;
  if (e.start <= now && end > now) return 'now';
  return end <= now ? 'past' : 'future';
}

export function untilText(start) {
  const m = toMin(start) - toMin(nowHM());
  if (m <= 0) return 'adesso';
  if (m < 60) return `tra ${m} min`;
  return `tra ${Math.floor(m / 60)} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}`;
}

const TIME_COL = { now: 'var(--green)', next: 'var(--accent)', future: 'var(--indigo)', past: 'var(--gray)', allday: 'var(--purple)', done: 'var(--gray)' };

export function timeChip(e, { showDate = false, next = false } = {}) {
  const st = e.done ? 'done' : eventState(e) === 'now' ? 'now' : next ? 'next' : eventState(e);
  const txt = e.all_day || !e.start ? 'Tutto il giorno' : `${esc(e.start)}${e.end ? ' – ' + esc(e.end) : ''}`;
  const date = showDate ? `${fmtRel(e.date)} · ` : '';
  const live = st === 'now' ? '<i class="live-dot"></i>' : '';
  const tail = st === 'now' ? ' · in corso' : st === 'next' ? ` · ${untilText(e.start)}` : '';
  return `<span class="cpill time ${st}" style="--c:${TIME_COL[st] || TIME_COL.future}">${live || I.clock}${date}${txt}${tail}</span>`;
}

// capsula colorata della materia: il colore distingue un esame dall'altro
export const subjectPill = (course, attrs = '') => `<a class="subj" href="#/studio/${course.id}" style="--c:${courseColor(course)}" data-stop title="Apri la pagina dell'esame" ${attrs}>${I.grad}${esc(course.name)}</a>`;

// ---------- scheda evento, come una riga del Calendario di Apple ----------
// a sinistra l'orario, poi una barretta del colore della categoria, il titolo e i dettagli
export function eventCard(e, { showDate = false, next = false, pick = null } = {}) {   // pick: true/false = la casella della selezione (Agenda), null = niente
  const st = eventState(e), live = !e.done && st === 'now';
  const course = e.course_id && S.courses.find(c => c.id === e.course_id);
  const links = e.links || [];
  const allDay = e.all_day || !e.start;
  const time = allDay ? '<b>Tutto</b><span>il giorno</span>' : `<b>${esc(e.start)}</b>${e.end ? `<span>${esc(e.end)}</span>` : ''}`;
  const state = live ? '<span class="evc-state now"><i class="live-dot"></i>In corso</span>'
    : next && !e.done && e.start ? `<span class="evc-state">${untilText(e.start)}</span>` : '';
  const meta = [
    showDate ? `<span class="evc-date">${I.cal}${fmtRel(e.date)}</span>` : '',
    e.category ? `<span class="evc-cat"><i></i>${esc(e.category)}</span>` : '',
    course ? subjectPill(course) : '',
    e.location ? `<span class="evc-loc">${I.pin}${esc(e.location)}</span>` : '',
  ].filter(Boolean).join('');
  const bang = e.priority === 'alta' && !e.done ? `<span class="bang" title="${PRIO.alta.label}">${PRIO.alta.bang}</span>` : '';
  return `<article class="evc ${e.done ? 'done' : ''} ${live ? 'now' : ''} ${!e.done && st === 'past' ? 'past' : ''} ${pick ? 'picked' : ''}" data-ev="${e.id}" style="--k:${e.category ? catColor(e.category) : 'var(--accent)'}">
    ${pick === null ? '' : `<span class="pk ${pick ? 'on' : ''}" aria-hidden="true">${I.check}</span>`}<button class="ring" data-evdone title="${e.done ? 'Segna come da fare' : 'Segna come fatto'}">${I.check}</button>
    <div class="evc-time ${allDay ? 'allday' : ''}">${time}</div>
    <div class="evc-body">
      <div class="evc-top"><h4 class="evc-title">${bang}${esc(e.title)}</h4>${state}</div>
      ${meta ? `<div class="evc-meta">${meta}</div>` : ''}
      ${e.notes ? `<p class="evc-notes">${esc(e.notes)}</p>` : ''}
      ${links.length ? `<div class="evc-links">${links.map(linkChip).join('')}</div>` : ''}
    </div>
    <div class="evc-actions"><button class="x-btn" data-editev title="Modifica">${I.edit}</button><button class="x-btn" data-delev title="Elimina (finisce nel cestino)">${I.trash}</button></div>
  </article>`;
}

// gestione dei clic su una scheda evento, uguale in tutte le pagine
export async function handleEventClick(el) {
  const card = el.closest('.evc[data-ev]');
  if (!card) return false;
  if (el.closest('a')) return true;               // i collegamenti si aprono da soli
  const x = S.events.find(y => y.id === card.dataset.ev);
  if (!x) return true;
  if (el.closest('[data-evdone]')) {
    if (!x.done) { card.classList.add('leaving'); await new Promise(r => setTimeout(r, 320)); }
    await db.set('events', x.id, { done: !x.done });
    toast(x.done ? 'Evento rimesso tra quelli da fare' : 'Fatto ✓ · spostato nei completati');
    return true;
  }
  if (el.closest('[data-editev]')) { eventForm(x); return true; }
  if (el.closest('[data-delev]')) { await db.del('events', x.id, { label: 'Evento eliminato' }); return true; }
  eventView(x);
  return true;
}

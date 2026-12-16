// ============ form: eventi, obiettivi, corsi ============
import { S, db, catColor, courseColor, shownColor } from './store.js';
import { $, $$, esc, safeUrl, I, modal, toast, today, confirmBox, toMin, parse, GIORNI, MESI, guardForm, unaVolta, sicuro } from './util.js';
import { linkKind, hostOf, cpill, prio } from './components.js';
import { eliminaConConferma, delGruppo } from './selezione.js';
import { labFormHTML, bindLabForm, labFormValue } from './lab.js';
import { molFormHTML, bindMolForm, molFormValue } from './mollab.js';
import { codeFormHTML, bindCodeForm, codeFormValue } from './codelab.js';
import { fisFormHTML, bindFisForm, fisFormValue } from './fislab.js';

const PRIOS = [['alta', 'Alta'], ['media', 'Media'], ['bassa', 'Bassa']];
const prioOpts = sel => PRIOS.map(([v, l]) => `<option value="${v}" ${v === sel ? 'selected' : ''}>${l}</option>`).join('');
const catOpts = sel => (S.settings.categories || []).map(c => `<option ${c.name === sel ? 'selected' : ''}>${esc(c.name)}</option>`).join('');

// ogni link mostra subito l'icona del suo tipo (videolezione, PDF, piattaforma, codice…)
const linkIcon = l => { const k = linkKind(l); return `<span class="lk-ic" data-lkic style="--c:${k.c}" title="${k.name}">${k.icon()}</span>`; };
function linkRow(l = {}) {
  return `<div class="row lrow">${linkIcon(l)}<input class="in grow" data-lt placeholder="Titolo (es. Aula virtuale Meet, Slide PDF)" value="${esc(l.title || '')}" style="flex:1">
    <input class="in grow" data-lu placeholder="https://…" value="${esc(l.url || '')}" style="flex:2">
    <button type="button" class="x-btn" data-rmlink title="Rimuovi">${I.x}</button></div>`;
}

// U13 · la fine proposta è un'ora dopo l'inizio, ma non oltre le 23:59 (prima 23:30 dava «23:30 → 23:30»)
export function fineSuggerita(inizio) {
  const t = toMin(inizio) + 60, tagliata = t > 23 * 60 + 59, m = tagliata ? 23 * 60 + 59 : t;
  return { fine: `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, tagliata };
}

export function eventForm(ev = null, preset = {}) {
  const e = ev || { date: preset.date || today(), start: preset.start || '', end: preset.end || '', category: preset.category || S.settings.categories[0]?.name, priority: 'media', links: [], ...preset };
  const isEdit = !!(ev && ev.id);
  const m = modal({
    title: isEdit ? 'Modifica evento' : 'Nuovo evento',
    body: `<form class="fgrid" id="evf" autocomplete="off">
      <label class="f full">Nome dell'evento<input class="in" name="title" required value="${esc(e.title || '')}" placeholder="Es. Lezione di Analisi"></label>
      <label class="f">Giorno<input class="in" type="date" name="date" required value="${esc(e.date)}"></label>
      <label class="f">Categoria<select class="in" name="category">${catOpts(e.category)}</select></label>
      <label class="f">Inizio<input class="in" type="time" name="start" value="${esc(e.start || '')}"></label>
      <label class="f">Fine<input class="in" type="time" name="end" value="${esc(e.end || '')}"></label>
      <label class="switch full" style="cursor:pointer">Tutto il giorno<input type="checkbox" name="all_day" ${e.all_day ? 'checked' : ''}></label>
      <label class="f">Priorità<select class="in" name="priority">${prioOpts(e.priority)}</select></label>
      <label class="f">Luogo<input class="in" name="location" value="${esc(e.location || '')}" placeholder="Aula, indirizzo, online…"></label>
      <label class="f">Esame collegato<select class="in" name="course_id"><option value="">Nessuno</option>${S.courses.map(c => `<option value="${c.id}" ${c.id === e.course_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <label class="switch" style="cursor:pointer;align-self:end">Già fatto<input type="checkbox" name="done" ${e.done ? 'checked' : ''}></label>
      <label class="f full">Note<textarea class="in" name="notes" placeholder="Dettagli, cosa portare, preparazione…">${esc(e.notes || '')}</textarea></label>
      <div class="f full" style="display:flex;flex-direction:column;gap:8px;font-size:12px;font-weight:600;color:var(--ink-2)">Link
        <div id="lrows" class="list">${(e.links || []).map(linkRow).join('')}</div>
        <button type="button" class="btn ghost sm" id="addlink" style="align-self:flex-start">${I.plus} Aggiungi link</button></div>
    </form>`,
    footer: `${isEdit ? `<button class="btn danger left" data-del>${I.trash} Elimina</button><button class="btn ghost" data-dup>${I.copy} Duplica</button>` : ''}
      <button class="btn ghost" data-close>Annulla</button><button class="btn accent" data-save>${isEdit ? 'Salva modifiche' : 'Crea evento'}</button>`,
  });
  const f = $('#evf', m.el);
  const syncAllDay = () => { const ad = f.all_day.checked; f.start.disabled = f.end.disabled = ad; };
  f.all_day.onchange = syncAllDay; syncAllDay();
  f.start.onchange = () => {
    if (f.start.value && (!f.end.value || toMin(f.end.value) <= toMin(f.start.value))) {
      const { fine, tagliata } = fineSuggerita(f.start.value);
      f.end.value = fine;
      if (tagliata) toast('Un evento non passa la mezzanotte: la fine è alle 23:59. Per uno a cavallo di due giorni creane due', '', { ms: 5000 });
    }
  };
  $('#addlink', m.el).onclick = () => { $('#lrows', m.el).insertAdjacentHTML('beforeend', linkRow()); $$('#lrows [data-lu]', m.el).pop().focus(); };
  $('#lrows', m.el).addEventListener('click', ev2 => { const b = ev2.target.closest('[data-rmlink]'); if (b) b.closest('.lrow').remove(); });
  $('#lrows', m.el).addEventListener('input', ev2 => {
    const r = ev2.target.closest('.lrow'); if (!r) return;
    $('[data-lkic]', r).outerHTML = linkIcon({ title: $('[data-lt]', r).value, url: $('[data-lu]', r).value });
  });
  const collect = () => {
    const links = $$('.lrow', m.el).map(r => ({ title: $('[data-lt]', r).value.trim(), url: $('[data-lu]', r).value.trim() }))
      .filter(l => l.url).map(l => ({ ...l, url: /^https?:\/\//i.test(l.url) ? l.url : 'https://' + l.url }));
    return {
      title: f.title.value.trim(), date: f.date.value, start: f.all_day.checked ? '' : f.start.value, end: f.all_day.checked ? '' : f.end.value,
      all_day: f.all_day.checked, category: f.category.value, priority: f.priority.value, location: f.location.value.trim(), notes: f.notes.value.trim(), links,
      course_id: f.course_id.value || null, done: f.done.checked,
    };
  };
  const save = unaVolta(async () => {
    if (!f.reportValidity()) return;
    const data = collect();
    if (data.start && data.end && toMin(data.end) < toMin(data.start)) return toast('La fine è prima dell\'inizio: un evento non passa la mezzanotte (fine al massimo 23:59). Per uno a cavallo di due giorni creane due', 'err', { ms: 5000 });
    try {
      if (isEdit) await db.set('events', ev.id, data); else await db.add('events', data);
      m.close(); toast(isEdit ? 'Evento aggiornato' : 'Evento creato ✓');
    } catch (err) { toast(err.message, 'err'); }
  }, $('[data-save]', m.el));
  f.addEventListener('submit', x => { x.preventDefault(); save(); });
  $('[data-save]', m.el).onclick = save;
  if (isEdit) {
    $('[data-del]', m.el).onclick = sicuro(async () => {
      await db.del('events', ev.id, { label: 'Evento eliminato' }); m.close();
    });
    $('[data-dup]', m.el).onclick = unaVolta(async () => { const d = collect(); await db.add('events', { ...d, title: d.title + ' (copia)' }); m.close(); toast('Evento duplicato'); }, $('[data-dup]', m.el));
  }
  guardForm(m);
  return m;
}

// ---------- scheda di dettaglio di un evento (apertura al clic) ----------
export function eventView(ev) {
  if (!ev) return;
  const c = catColor(ev.category);
  const course = ev.course_id && S.courses.find(x => x.id === ev.course_id);
  const d = parse(ev.date);
  const when = `${GIORNI[d.getDay()].replace(/^./, x => x.toUpperCase())} ${d.getDate()} ${MESI[d.getMonth()]} ${d.getFullYear()}`;
  const links = ev.links || [];
  const p = prio(ev.priority);
  const gruppo = delGruppo(ev);          // gli eventi creati insieme a questo (stesso gruppo), compreso lui
  const m = modal({
    title: esc(ev.title),
    body: `<div class="ev-view">
      <div class="row" style="gap:6px">
        ${ev.category ? cpill(esc(ev.category), c) : ''}
        ${cpill(p.ic + p.label, p.c)}
        ${ev.done ? cpill('Fatto', '#22c55e', { icon: I.check }) : ''}
      </div>
      <div class="ev-when">${I.clock}<div><b>${when}</b><span>${ev.all_day || !ev.start ? 'Tutto il giorno' : `${esc(ev.start)}${ev.end ? ' – ' + esc(ev.end) : ''}`}</span></div></div>
      ${ev.location ? `<div class="ev-when">${I.pin}<div><b>${esc(ev.location)}</b><span>Luogo</span></div></div>` : ''}
      ${course ? `<a class="ev-course" href="#/studio/${course.id}" data-close style="--c:${courseColor(course)}"><span class="badge">${esc(course.name.slice(0, 2).toUpperCase())}</span><div class="grow"><b>${esc(course.name)}</b><span>Apri la pagina dell'esame</span></div>${I.right}</a>` : ''}
      ${links.length ? `<div class="ev-links">${links.map(l => { const k = linkKind(l); return `<a class="ev-link" href="${esc(safeUrl(l.url))}" target="_blank" rel="noopener" style="--c:${k.c}"><span class="ev-link-ic">${k.icon()}</span><div class="grow"><b>${esc(l.title || hostOf(l.url))}</b><span>${k.name} · ${esc(hostOf(l.url))}</span></div>${I.ext}</a>`; }).join('')}</div>` : ''}
      ${ev.notes ? `<div class="note" style="white-space:pre-wrap">${esc(ev.notes)}</div>` : ''}
      ${gruppo.length > 1 ? `<div class="ev-gruppo"><span class="grow">Creato insieme ad altri ${gruppo.length - 1} ${gruppo.length === 2 ? 'evento' : 'eventi'} (piano di studio, aggiunta multipla o importazione).</span><button class="btn danger sm" data-del-group>${I.trash} Elimina tutto il gruppo (${gruppo.length} eventi)</button></div>` : ''}
    </div>`,
    footer: `<button class="btn danger left" data-del title="Sposta nel cestino">${I.trash}</button><button class="btn ghost" data-edit>${I.edit} Modifica</button>
      <button class="btn ${ev.done ? 'ghost' : 'accent'}" data-done>${ev.done ? 'Segna come da fare' : `${I.check} Segna come fatto`}</button>`,
  });
  $('[data-done]', m.el).onclick = sicuro(async () => { await db.set('events', ev.id, { done: !ev.done }); m.close(); toast(ev.done ? 'Evento rimesso tra quelli da fare' : 'Fatto ✓ · spostato nei completati'); });
  $('[data-edit]', m.el).onclick = () => { m.close(); eventForm(S.events.find(x => x.id === ev.id)); };
  $('[data-del]', m.el).onclick = sicuro(async () => { m.close(); await db.del('events', ev.id, { label: 'Evento eliminato' }); });
  const dg = $('[data-del-group]', m.el);
  if (dg) dg.onclick = sicuro(async () => {
    // l'elenco può essere cambiato da quando si è aperta la scheda: si ricalcola
    const evs = delGruppo(ev);
    if (await eliminaConConferma(evs, { titolo: `Eliminare tutto il gruppo (${evs.length} ${evs.length === 1 ? 'evento' : 'eventi'})?` })) m.close();
  });
  return m;
}

export function goalForm(g = null) {
  const isEdit = !!g;
  g = g || { progress: 0, category: S.settings.categories[0]?.name };
  const m = modal({
    title: isEdit ? 'Modifica obiettivo' : 'Nuovo obiettivo',
    body: `<form class="fgrid" id="gf">
      <label class="f full">Obiettivo<input class="in" name="title" required value="${esc(g.title || '')}" placeholder="Es. Superare Analisi 2 con almeno 27"></label>
      <label class="f full">Descrizione<textarea class="in" name="description" placeholder="Perché è importante, come misurarlo…">${esc(g.description || '')}</textarea></label>
      <label class="f">Scadenza<input class="in" type="date" name="deadline" value="${esc(g.deadline || '')}"></label>
      <label class="f">Categoria<select class="in" name="category">${catOpts(g.category)}</select></label>
      <label class="f full">Progresso manuale: <span id="pv">${g.progress || 0}%</span><input type="range" name="progress" min="0" max="100" step="5" value="${g.progress || 0}"></label>
      <div class="note full">Se colleghi delle attività a questo obiettivo, il progresso si calcola da solo in base a quelle completate.</div>
    </form>`,
    footer: `${isEdit ? `<button class="btn danger left" data-del>${I.trash} Elimina</button>` : ''}<button class="btn ghost" data-close>Annulla</button><button class="btn accent" data-save>Salva</button>`,
  });
  const f = $('#gf', m.el);
  f.progress.oninput = () => $('#pv', m.el).textContent = f.progress.value + '%';
  const save = unaVolta(async () => {
    if (!f.reportValidity()) return;
    const data = { title: f.title.value.trim(), description: f.description.value.trim(), deadline: f.deadline.value, category: f.category.value, progress: +f.progress.value, status: +f.progress.value >= 100 ? 'completato' : 'attivo' };
    if (isEdit) await db.set('goals', g.id, data); else await db.add('goals', data);
    m.close(); toast('Obiettivo salvato');
  }, $('[data-save]', m.el));
  f.addEventListener('submit', x => { x.preventDefault(); save(); });
  $('[data-save]', m.el).onclick = save;
  if (isEdit) $('[data-del]', m.el).onclick = sicuro(async () => {
    await db.del('goals', g.id, { label: 'Obiettivo eliminato' }); m.close();
  });
  guardForm(m);
}

const COURSE_COLORS = ['#e0705a', '#7b61ff', '#2a7de1', '#3f9c74', '#e2962f', '#d4508a', '#1f9fb0', '#8a6d3b'];
export function courseForm(c = null, onSaved) {
  const isEdit = !!c;
  c = c || { color: COURSE_COLORS[S.courses.length % COURSE_COLORS.length] };
  const m = modal({
    title: isEdit ? 'Modifica corso' : 'Nuovo corso',
    body: `<form class="fgrid" id="cf">
      <label class="f full">Nome del corso<input class="in" name="name" required value="${esc(c.name || '')}" placeholder="Es. Analisi Matematica 2"></label>
      <label class="f">Codice<input class="in" name="code" value="${esc(c.code || '')}" placeholder="Es. MAT-02"></label>
      <label class="f">Docente<input class="in" name="professor" value="${esc(c.professor || '')}"></label>
      <label class="f">CFU<input class="in" type="number" min="0" max="30" name="cfu" value="${esc(c.cfu ?? '')}"></label>
      <label class="f">Semestre<input class="in" name="semester" value="${esc(c.semester || '')}" placeholder="Es. 1° anno, 2° sem."></label>
      <label class="f">Data esame<input class="in" type="date" name="exam_date" value="${esc(c.exam_date || '')}"></label>
      <label class="switch" style="cursor:pointer;align-self:end">Esame superato<input type="checkbox" name="passed" ${c.passed ? 'checked' : ''}></label>
      <label class="f">Voto<input class="in" name="grade" value="${esc(c.grade || '')}" placeholder="Es. 28 o 30L"></label>
      <label class="f">Colore<div class="row">${COURSE_COLORS.map(col => `<button type="button" class="cc" data-c="${col}" style="width:28px;height:28px;border-radius:50%;border:3px solid ${col === c.color ? 'var(--ink)' : 'transparent'};background:${shownColor(col)}"></button>`).join('')}</div></label>
      <label class="f full">Note sul corso<textarea class="in" name="notes" placeholder="Modalità d'esame, testi consigliati, orari di ricevimento…">${esc(c.notes || '')}</textarea></label>
      ${labFormHTML(c)}
      ${molFormHTML(c)}
      ${fisFormHTML(c)}
      ${codeFormHTML(c)}
    </form>`,
    footer: `${isEdit ? `<button class="btn danger left" data-del>${I.trash} Elimina corso</button>` : ''}<button class="btn ghost" data-close>Annulla</button><button class="btn accent" data-save>Salva</button>`,
  });
  const f = $('#cf', m.el);
  let color = c.color;
  $$('.cc', m.el).forEach(b => b.onclick = () => { color = b.dataset.c; $$('.cc', m.el).forEach(x => x.style.borderColor = x === b ? 'var(--ink)' : 'transparent'); });
  bindLabForm(f);
  bindMolForm(f);
  bindFisForm(f);
  bindCodeForm(f);
  const save = unaVolta(async () => {
    if (!f.reportValidity()) return;
    const data = { name: f.name.value.trim(), code: f.code.value.trim(), professor: f.professor.value.trim(), cfu: f.cfu.value, semester: f.semester.value.trim(), exam_date: f.exam_date.value, notes: f.notes.value.trim(), color, passed: f.passed.checked, grade: f.grade.value.trim() };
    // le funzioni dell'esame: i laboratori, ognuno con le sue impostazioni (le altre chiavi restano come sono)
    let features = labFormValue(f, c);
    const mol = molFormValue(f, c);
    if (mol) features = { ...(features || c?.features || {}), molecole: mol };
    const fis = fisFormValue(f, c);
    if (fis) features = { ...(features || c?.features || {}), fisica: fis };
    const code = codeFormValue(f, c);
    if (code) features = { ...(features || c?.features || {}), codice: code };
    if (features) data.features = features;
    const r = isEdit ? await db.set('courses', c.id, data) : await db.add('courses', data);
    m.close(); toast('Corso salvato'); onSaved && onSaved(r);
  }, $('[data-save]', m.el));
  f.addEventListener('submit', x => { x.preventDefault(); save(); });
  $('[data-save]', m.el).onclick = save;
  if (isEdit) $('[data-del]', m.el).onclick = sicuro(async () => {
    if (!await confirmBox(`Eliminare <b>${esc(c.name)}</b>? Finirà nel cestino insieme ai suoi argomenti, materiali, link, mappe e alla conversazione con il tutor. Potrai ripristinarlo da Impostazioni → Dati e backup.`, { ok: 'Sposta nel cestino' })) return;
    await db.del('courses', c.id, { label: 'Esame eliminato' }); m.close(); location.hash = '#/studio';
  });
  guardForm(m);
}

export { prioOpts, catOpts, catColor };

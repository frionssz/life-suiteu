// ============ STUDIO AI: riquadri degli esami e pagina di ogni esame ============
import { S, api, db, changed, courseColor } from '../store.js';
import { $, $$, esc, I, toast, modal, fmtShort, daysUntil, debounce, fmtSize, parse, GIORNI, MESI, today } from '../util.js';
import { courseForm, eventForm } from '../forms.js';
import { createChat, modelSelectHTML } from '../ai.js';
import { courseProgress, initials } from './suite.js';
import { eventCard, handleEventClick } from '../components.js';
import * as MM from '../mindmap.js';
import { openViewer, canView, currentId, syncPick } from '../viewer.js';
import { tree, allMats, flat, openSet, setOpen, makeFolder, askName, entriesFrom, walk, fromInput, uploadItems, folderPath, foldersOf } from '../folders.js';

const st = { courseId: null, tab: 'argomenti', open: new Set(), mats: new Set(), mapId: null, uploadTopic: '', upTo: null };
let tutor = null, tutorCourse = null, mapCtl = null;
const STATI = { da_studiare: 'Da studiare', in_corso: 'In corso', completato: 'Completato' };
const NEXT = { da_studiare: 'in_corso', in_corso: 'completato', completato: 'da_studiare' };
const EXT_COL = { pdf: '#e0442c', doc: '#2a7de1', docx: '#2a7de1', ppt: '#e2962f', pptx: '#e2962f', xls: '#3f9c74', xlsx: '#3f9c74', png: '#7b61ff', jpg: '#7b61ff', jpeg: '#7b61ff', md: '#555', txt: '#555', zip: '#8a6d3b' };
const longDate = s => { const d = parse(s); return `${GIORNI[d.getDay()]} ${d.getDate()} ${MESI[d.getMonth()]} ${d.getFullYear()}`; };

export function setRoute(params) {
  const id = params[0] || null;
  // cambiando esame si azzera tutto ciò che è legato al precedente (materiali scelti, argomento per i caricamenti…)
  if (id !== st.courseId) { st.courseId = id; st.mapId = null; st.mats.clear(); st.uploadTopic = ''; st.upTo = null; st.open.clear(); st.tab = 'argomenti'; }
}

const course = () => S.courses.find(c => c.id === st.courseId);
const topicsOf = id => S.topics.filter(t => t.course_id === id).sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.created_at.localeCompare(b.created_at));
const lessonsOf = id => S.events.filter(e => e.course_id === id).sort((a, b) => (a.date + (a.start || '')).localeCompare(b.date + (b.start || '')));
const topicOpts = (cid, sel) => `<option value="">Tutto il corso</option>` + topicsOf(cid).map(t => `<option value="${t.id}" ${t.id === sel ? 'selected' : ''}>${esc(t.title)}</option>`).join('');
const gradeNum = g => { const m = String(g || '').match(/\d+/); return m ? Math.min(30, +m[0]) : null; };

// ================= PAGINA INIZIALE: riquadri degli esami =================
function overviewHTML() {
  const all = S.courses, todo = all.filter(c => !c.passed), passed = all.filter(c => c.passed);
  const cfuTodo = todo.reduce((s, c) => s + (+c.cfu || 0), 0), cfuDone = passed.reduce((s, c) => s + (+c.cfu || 0), 0);
  const grades = passed.map(c => ({ g: gradeNum(c.grade), w: +c.cfu || 0 })).filter(x => x.g);
  const wsum = grades.reduce((s, x) => s + x.w, 0);
  const avg = grades.length ? (wsum ? grades.reduce((s, x) => s + x.g * x.w, 0) / wsum : grades.reduce((s, x) => s + x.g, 0) / grades.length) : null;
  const next = todo.filter(c => c.exam_date && c.exam_date >= today()).sort((a, b) => a.exam_date.localeCompare(b.exam_date))[0];
  const nd = next ? daysUntil(next.exam_date) : null;
  const top = `<section class="studio-top glass span-12">
    <div class="st-stat"><span>CFU da dare</span><b>${cfuTodo}</b><small>${todo.length} esam${todo.length === 1 ? 'e' : 'i'} da sostenere</small></div>
    <div class="st-stat"><span>CFU acquisiti</span><b>${cfuDone}</b><small>${passed.length} superat${passed.length === 1 ? 'o' : 'i'}</small></div>
    <div class="st-stat"><span>Media ponderata</span><b>${avg ? avg.toFixed(1) : '–'}</b><small>${grades.length ? 'sugli esami con voto' : 'nessun voto ancora'}</small></div>
    ${next ? `<a class="st-next" href="#/studio/${next.id}"><span class="lbl">${I.flag} Prossimo esame</span><b>${esc(next.name)}</b>
        <span class="when">${longDate(next.exam_date)}</span><span class="exam-chip hot big">${nd === 0 ? 'OGGI' : nd === 1 ? 'DOMANI' : `tra ${nd} giorni`}</span></a>`
      : `<div class="st-next empty-next"><span class="lbl">${I.flag} Prossimo esame</span><b>Nessuna data fissata</b><span class="when">Aggiungi la data d'esame nei tuoi corsi</span></div>`}
  </section>`;
  const sorted = [...all].sort((a, b) => (a.passed - b.passed) || (a.exam_date || '9999').localeCompare(b.exam_date || '9999'));
  const tiles = sorted.map(c => {
    const d = c.exam_date && !c.passed ? daysUntil(c.exam_date) : null, p = courseProgress(c.id), tps = topicsOf(c.id);
    const n = { mat: S.materials.filter(m => m.course_id === c.id).length, lk: S.links.filter(l => l.course_id === c.id).length, map: S.maps.filter(m => m.course_id === c.id).length, les: lessonsOf(c.id).length };
    const badge = c.passed ? `<span class="pass-chip">✓ Superato${c.grade ? ' · ' + esc(c.grade) : ''}</span>`
      : d === null ? '<span class="pill">Data da fissare</span>' : d < 0 ? '<span class="pill">Data passata</span>'
        : `<span class="exam-chip ${d <= 21 ? 'hot' : ''}">${d === 0 ? 'Esame oggi!' : `tra ${d} gg`}</span>`;
    return `<a class="exam-tile glass ${c.passed ? 'passed' : ''}" href="#/studio/${c.id}" style="--c:${courseColor(c)}">
      <div class="et-top"><span class="et-badge">${esc(initials(c.name))}</span>${badge}</div>
      <div><h3>${esc(c.name)}</h3><div class="muted et-sub">${[c.professor, c.cfu ? c.cfu + ' CFU' : '', c.semester].filter(Boolean).map(esc).join(' · ') || 'Aggiungi docente e CFU'}</div></div>
      <div class="et-prog"><div class="prog"><i style="width:${p}%"></i></div><span>${tps.filter(t => t.status === 'completato').length}/${tps.length} argomenti</span></div>
      <div class="et-counts"><span title="Lezioni">${I.cal}${n.les}</span><span title="Materiali">${I.fileText}${n.mat}</span><span title="Link">${I.link}${n.lk}</span><span title="Mappe concettuali">${I.map}${n.map}</span></div>
      <div class="et-foot"><span>${c.exam_date ? `${c.passed ? 'Sostenuto' : 'Esame'}: ${longDate(c.exam_date)}` : 'Nessuna data d\'esame'}</span><span class="go-txt">Entra nel corso ${I.right}</span></div>
    </a>`;
  }).join('');
  return top + `<div class="exam-grid span-12">${tiles}
    <button class="exam-tile add glass" data-newcourse>${I.plus}<b>Aggiungi esame</b><span class="muted">Nuova materia del tuo piano di studi</span></button></div>`;
}

// ================= PAGINA DEL SINGOLO ESAME =================
// l'icona dell'app in cima alla pagina: compare solo con un file aperto sul lato destro (la barra laterale è
// uscita dallo schermo) e la riapre sopra la pagina. Con il file a sinistra l'icona sta nella barra del PDF
const PAGE_ORB = '<button type="button" class="page-orb" data-act="menu" title="Menu della Life Suite" aria-controls="side"><span class="orb"></span></button>'
  + '<button type="button" class="tm-pill page-tm" data-tm-pill data-tm-open hidden title="Timer di studio"></button>';
function headHTML(c) {
  const d = c.exam_date && !c.passed ? daysUntil(c.exam_date) : null, tps = topicsOf(c.id);
  return `<section class="c-head glass span-12" style="--c:${courseColor(c)}">${PAGE_ORB}
    <a class="back-btn" href="#/studio" title="Torna a tutti gli esami">${I.left}<span>Tutti gli esami</span></a>
    <div class="badge">${esc(initials(c.name))}</div>
    <div class="grow"><h2>${esc(c.name)}</h2><div class="facts">
      ${c.code ? `<span class="pill">${esc(c.code)}</span>` : ''}${c.professor ? `<span class="pill">👤 ${esc(c.professor)}</span>` : ''}${c.cfu ? `<span class="pill">${c.cfu} CFU</span>` : ''}${c.semester ? `<span class="pill">${esc(c.semester)}</span>` : ''}
      <span class="pill">${tps.filter(t => t.status === 'completato').length}/${tps.length} argomenti</span>${c.passed ? `<span class="pass-chip">✓ Superato${c.grade ? ' · ' + esc(c.grade) : ''}</span>` : ''}</div></div>
    <div class="right">${d !== null && d >= 0 ? `<div class="countdown exam"><b>${d}</b><span>giorni all'esame<br>${fmtShort(c.exam_date)}</span></div>` : ''}
      <button class="icon-btn" data-editcourse title="Modifica esame">${I.edit}</button></div>
  </section>`;
}

// nel tutor l'intestazione dell'esame si riduce a una riga sola insieme alle schede: il resto dello schermo va al tutor
function focusTopHTML(c) {
  const d = c.exam_date && !c.passed ? daysUntil(c.exam_date) : null;
  return `<div class="c-top">${PAGE_ORB}
    <a class="icon-btn sm" href="#/studio" title="Torna a tutti gli esami">${I.left}</a>
    <span class="c-mini" style="--c:${courseColor(c)}" title="${esc(c.name)}"><span class="badge">${esc(initials(c.name))}</span><b>${esc(c.name)}</b></span>
    ${tabsHTML(c)}
    ${d !== null && d >= 0 ? `<span class="exam-chip c-days" title="Esame il ${fmtShort(c.exam_date)}">${I.grad}${d === 0 ? 'Esame oggi' : `${d} gg all'esame`}</span>` : ''}
  </div>`;
}

function tabsHTML(c) {
  const n = { argomenti: topicsOf(c.id).length, lezioni: lessonsOf(c.id).length, materiali: S.materials.filter(m => m.course_id === c.id).length, link: S.links.filter(l => l.course_id === c.id).length, mappe: S.maps.filter(m => m.course_id === c.id).length };
  const T = [['argomenti', 'Argomenti'], ['lezioni', 'Lezioni'], ['materiali', 'Materiali'], ['link', 'Link'], ['mappe', 'Mappe<span class="tab-long"> concettuali</span>'], ['tutor', '<i class="ai-ic">✦</i> Tutor AI']];
  return `<div class="seg c-tabs" data-tabs style="align-self:flex-start">${T.map(([k, l]) => `<button data-tab="${k}" class="${st.tab === k ? 'on' : ''}">${l}${n[k] !== undefined ? ` <span class="muted">${n[k]}</span>` : ''}</button>`).join('')}</div>`;
}

function topicsTab(c) {
  const tps = topicsOf(c.id), p = courseProgress(c.id);
  return `<form class="add-row" id="topicf"><input class="in" name="title" placeholder="Nuovo argomento (es. Integrali doppi)" required autocomplete="off"><button class="btn dark">${I.plus} Aggiungi</button></form>
    ${tps.length ? `<div class="row"><div class="prog grow" style="height:8px"><i style="width:${p}%;background:${courseColor(c)}"></i></div><span class="muted" style="font-size:12px">${p}% completato</span></div>` : ''}
    <div class="list">${tps.map(t => {
      const open = st.open.has(t.id), mats = S.materials.filter(m => m.topic_id === t.id), lks = S.links.filter(l => l.topic_id === t.id);
      return `<div class="topic" data-topic="${t.id}">
        <div class="topic-h" data-toggle-topic><button class="st ${t.status}" data-status title="Cambia stato">${STATI[t.status] || t.status}</button><b>${esc(t.title)}</b>
          ${mats.length ? `<span class="pill">📎 ${mats.length}</span>` : ''}${lks.length ? `<span class="pill">🔗 ${lks.length}</span>` : ''}${t.notes ? '<span class="pill">📝</span>' : ''}
          <span style="transform:rotate(${open ? 90 : 0}deg);transition:.2s;display:grid">${I.right.replace('<svg', '<svg width="16" height="16"')}</span></div>
        ${open ? `<div class="topic-b">
          <textarea class="in" data-tnotes placeholder="I tuoi appunti su questo argomento. Il tutor AI li userà per aiutarti.">${esc(t.notes || '')}</textarea>
          ${mats.length || lks.length ? `<div class="row">${mats.map(m => `<a class="pill" href="/api/files/${m.id}" target="_blank" ${canView(m) ? `data-view-open="${m.id}" title="Leggilo qui accanto"` : ''}>📎 ${esc(m.title)}</a>`).join('')}${lks.map(l => `<a class="pill" href="${esc(l.url)}" target="_blank" rel="noopener">🔗 ${esc(l.title || l.url)}</a>`).join('')}</div>` : ''}
          <div class="row"><button class="btn accent sm" data-ask="spiega">${I.spark} Spiegamelo</button><button class="btn ghost sm" data-ask="interroga">Interrogami</button>
            <button class="btn ghost sm" data-gen-map>${I.map} Mappa concettuale</button><button class="btn ghost sm" data-gen="quiz">Quiz</button><button class="btn ghost sm" data-gen="flashcards">Flashcard</button>
            <span class="grow"></span><button class="btn ghost sm" data-rename>${I.edit} Rinomina</button><button class="btn danger sm" data-deltopic>${I.trash}</button></div>
        </div>` : ''}</div>`;
    }).join('') || `<div class="empty"><b>Nessun argomento</b>Aggiungi gli argomenti del programma d'esame: potrai segnare i progressi, prendere appunti e studiarli con il tutor.<br><br><button class="btn accent sm" data-suggest-topics>${I.spark} Suggerisci gli argomenti con l'AI</button></div>`}</div>`;
}

const SUGGEST_TOPICS = c => `Proponimi gli argomenti tipici del programma d'esame di "${c.name}"${c.professor ? ` (docente ${c.professor})` : ''}, in ordine di studio, da 8 a 15. Per ognuno scrivi una riga di spiegazione e proponili tutti come azioni di tipo "topic" collegate al corso "${c.name}", così posso aggiungerli con un clic.`;

function lessonsTab(c) {
  const all = lessonsOf(c.id), t = today();
  const up = all.filter(e => e.date >= t), past = all.filter(e => e.date < t).reverse();
  const done = all.filter(e => e.done).length;
  return `<div class="row"><button class="btn accent" data-newlesson>${I.plus} Nuova lezione o evento</button>
      <span class="muted" style="font-size:12.5px">${done}/${all.length} fatti · gli eventi dell'agenda collegati a questo esame compaiono qui</span></div>
    ${all.length ? `<div class="progress-line"><div class="prog" style="height:8px"><i style="width:${all.length ? done / all.length * 100 : 0}%;background:${courseColor(c)}"></i></div></div>` : ''}
    ${up.length ? `<div class="group-h">In programma<span>${up.length}</span></div><div class="ev-list">${up.map(e => eventCard(e, { showDate: true })).join('')}</div>` : ''}
    ${past.length ? `<div class="group-h">Passati<span>${past.length}</span></div><div class="ev-list">${past.map(e => eventCard(e, { showDate: true })).join('')}</div>` : ''}
    ${all.length ? '' : '<div class="empty"><b>Nessuna lezione collegata</b>Crea una lezione qui, oppure scegli questo esame nel campo "Esame collegato" di un evento. Puoi aggiungere il link alla lezione online.</div>'}`;
}

const matRow = (c, m) => {
  const ext = (m.filename || '').split('.').pop().toLowerCase();
  const v = canView(m);
  return `<div class="file ${currentId() === m.id ? 'on' : ''}" data-mat="${m.id}" ${v ? `data-view="${m.id}"` : ''} draggable="true"><div class="fi" style="background:${EXT_COL[ext] || '#9a8a83'}">${esc(ext.slice(0, 4))}</div>
    <div class="grow"><b>${esc(m.title)}</b><small>${m.origin === 'tutor' ? '<span class="by-tutor">creato dal tutor</span> · ' : ''}${esc(m.filename)} · ${fmtSize(m.size || 0)} · ${fmtShort(m.created_at.slice(0, 10))}</small></div>
    <select class="in" data-mattopic style="width:auto;max-width:180px;padding:7px 30px 7px 10px;font-size:12px">${topicOpts(c.id, m.topic_id)}</select>
    ${v ? `<button class="icon-btn sm" data-view-open="${m.id}" title="Leggilo qui accanto">${I.eye}</button>` : ''}
    <a class="icon-btn sm" href="/api/files/${m.id}" target="_blank" title="Apri in una nuova scheda">${I.ext}</a><button class="icon-btn sm" data-movemat title="Sposta in una cartella">${I.folderMove}</button><button class="icon-btn sm" data-delmat title="Elimina">${I.trash}</button></div>`;
};
// una cartella: riga cliccabile (apre e chiude) e, se aperta, il suo contenuto rientrato
const folderRow = (c, n) => {
  const f = n.f, open = openSet.has(f.id), k = allMats(n).length, sub = n.folders.length;
  return `<div class="folder ${open ? 'open' : ''}" data-folder="${f.id}" data-drop-folder="${f.id}">
      <button type="button" class="fold-t" data-fold="${f.id}" aria-expanded="${open}"><i class="chev">${I.chevDown}</i><div class="fi" style="background:${courseColor(c)}">${I.folder}</div>
        <div class="grow"><b>${esc(f.name)}</b><small>${k} file${sub ? ` · ${sub} cartell${sub === 1 ? 'a' : 'e'}` : ''}</small></div></button>
      <button class="icon-btn sm" data-upfolder="${f.id}" title="Carica file qui dentro">${I.upload}</button>
      <button class="icon-btn sm" data-subfolder="${f.id}" title="Nuova cartella qui dentro">${I.folderPlus}</button>
      <button class="icon-btn sm" data-renfolder="${f.id}" title="Rinomina">${I.edit}</button>
      <button class="icon-btn sm" data-delfolder="${f.id}" title="Elimina la cartella e i suoi file (vanno nel cestino)">${I.trash}</button></div>
    ${open ? `<div class="fold-body" data-drop-folder="${f.id}" style="--c:${courseColor(c)}">${nodeRows(c, n) || '<div class="empty" style="padding:12px">Cartella vuota: trascina qui file, cartelle o materiali.</div>'}</div>` : ''}`;
};
const nodeRows = (c, n) => n.folders.map(x => folderRow(c, x)).join('') + n.mats.map(m => matRow(c, m)).join('');

function materialsTab(c) {
  const mats = S.materials.filter(m => m.course_id === c.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const nf = foldersOf(c.id).length;
  return `<div class="scope-note" style="--c:${courseColor(c)}">${I.archive}<span>Materiali di <b>${esc(c.name)}</b> · ${mats.length} file${nf ? ` in ${nf} cartell${nf === 1 ? 'a' : 'e'}` : ''}. Ogni esame ha i suoi materiali: quelli caricati qui non compaiono negli altri esami.</span></div>
    <div class="row"><span class="muted" style="font-size:12px">Collega i nuovi file a:</span><select class="in" id="uptopic" style="width:auto;max-width:min(340px,100%)">${topicOpts(c.id, st.uploadTopic)}</select>
      <span style="flex:1"></span><button class="btn ghost sm" data-newfolder>${I.folderPlus} Nuova cartella</button><button class="btn ghost sm" data-pickdir>${I.folder} Carica una cartella</button></div>
    <div class="drop" id="drop" data-drop-folder="">${I.upload.replace('<svg', '<svg width="28" height="28"')}<div style="margin-top:6px"><b>Trascina qui file o cartelle</b> oppure clicca per sceglierli</div><div class="muted" style="font-size:12px">Le cartelle vengono ricreate uguali (es. Esercizi, Esami, Teoria) · tutto resta salvato sul tuo Mac</div><input type="file" id="fileinp" multiple hidden><input type="file" id="dirinp" webkitdirectory multiple hidden></div>
    <div class="list mat-tree" data-drop-folder="">${nodeRows(c, tree(c.id, mats)) || '<div class="empty">Nessun materiale caricato.</div>'}</div>`;
}

function linksTab(c) {
  const lks = S.links.filter(l => l.course_id === c.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
  return `<div class="scope-note" style="--c:${courseColor(c)}">${I.link}<span>Link di <b>${esc(c.name)}</b> · ${lks.length} salvat${lks.length === 1 ? 'o' : 'i'}, visibili solo in questo esame.</span></div>
    <form class="add-row" id="linkf" autocomplete="off"><input class="in" name="title" placeholder="Titolo (es. Registrazioni lezioni)"><input class="in" name="url" placeholder="https://…" required style="flex:2">
      <select class="in" name="topic_id">${topicOpts(c.id)}</select><button class="btn dark">${I.plus} Aggiungi</button></form>
    <div class="list">${lks.map(l => {
      let host = l.url; try { host = new URL(l.url).hostname.replace(/^www\./, ''); } catch { }
      const t = l.topic_id && S.topics.find(x => x.id === l.topic_id);
      return `<div class="file" data-link="${l.id}"><div class="fi" style="background:${courseColor(c)}">${I.link.replace('<svg', '<svg width="18" height="18"')}</div>
        <div class="grow"><b>${esc(l.title || host)}</b><small>${esc(host)}${t ? ' · ' + esc(t.title) : ''}</small></div>
        <a class="icon-btn sm" href="${esc(l.url)}" target="_blank" rel="noopener" title="Apri">${I.ext}</a><button class="icon-btn sm" data-dellink title="Elimina">${I.trash}</button></div>`;
    }).join('') || '<div class="empty">Nessun link. Aggiungi la pagina del corso, le lezioni online, video, dispense…</div>'}</div>`;
}

function mapsTab(c) {
  if (st.mapId) {
    const m = S.maps.find(x => x.id === st.mapId);
    if (m) return `<div class="row"><button class="btn ghost sm" data-backmaps>${I.left} Tutte le mappe</button><b class="grow" style="font-size:16px">${esc(m.title)}</b>
        <button class="btn ghost sm" data-dlmap>${I.download} Scarica SVG</button><button class="btn danger sm" data-delmap>${I.trash}</button></div>
      <div class="map-view" id="mapview"></div><div class="note" id="mapnote">Trascina per spostarti, usa la rotella per lo zoom, clicca un concetto per leggerne la spiegazione.</div>`;
    st.mapId = null;
  }
  const maps = S.maps.filter(m => m.course_id === c.id);
  return `<div class="add-row"><select class="in" id="maptopic" style="max-width:260px">${topicOpts(c.id)}</select><input class="in" id="mapfocus" placeholder="Focus facoltativo (es. solo i teoremi)"><button class="btn accent" data-gen-map>${I.spark} Genera con AI</button></div>
    <div class="maps-grid">${maps.map(m => {
      const t = m.topic_id && S.topics.find(x => x.id === m.topic_id), n = (m.data?.children || []).length;
      return `<div class="map-card" data-map="${m.id}"><span style="font-size:26px">🧠</span><b>${esc(m.title)}</b><span class="muted" style="font-size:12px">${t ? esc(t.title) : 'Intero corso'} · ${n} rami · ${fmtShort(m.created_at.slice(0, 10))}</span></div>`;
    }).join('') || '<div class="empty" style="grid-column:1/-1"><b>Nessuna mappa</b>Scegli un argomento e lascia che l\'AI crei una mappa concettuale dai tuoi appunti e materiali.</div>'}</div>`;
}

// elenco dei materiali nel tutor: le cartelle si aprono e chiudono, la spunta su una cartella sceglie tutti i suoi file
const pickFile = (m, lvl) => {
  const v = canView(m), ck = `<input type="checkbox" data-pick="${m.id}" ${st.mats.has(m.id) ? 'checked' : ''} title="Fallo leggere al tutor">`;
  return v
    ? `<div class="mp-row ${currentId() === m.id ? 'on' : ''}" data-view="${m.id}" style="--lvl:${lvl}">${ck}<button type="button" class="mp-name" data-view-open="${m.id}" title="Leggilo qui accanto"><span>${esc(m.title)}</span>${I.eye}</button></div>`
    : `<label class="mp-row" style="--lvl:${lvl}">${ck}<span class="mp-name"><span>${esc(m.title)}</span></span></label>`;
};
const pickFolder = (n, lvl) => {
  const f = n.f, ids = allMats(n).map(m => m.id), on = ids.filter(id => st.mats.has(id)).length, open = openSet.has(f.id);
  return `<div class="mp-row mp-folder ${open ? 'open' : ''}" style="--lvl:${lvl}">
      <input type="checkbox" data-pickfolder="${f.id}" ${ids.length && on === ids.length ? 'checked' : ''} ${ids.length ? '' : 'disabled'} title="Fai leggere al tutor tutta la cartella">
      <button type="button" class="mp-name" data-fold="${f.id}" aria-expanded="${open}" title="${open ? 'Chiudi' : 'Apri'} la cartella"><i class="mp-chev">${I.chevDown}</i><i class="mp-fi">${I.folder}</i><span>${esc(f.name)}</span><small>${ids.length}</small></button></div>
    ${open ? pickRows(n, lvl + 1) : ''}`;
};
const pickRows = (n, lvl) => n.folders.map(x => pickFolder(x, lvl)).join('') + n.mats.map(m => pickFile(m, lvl)).join('');
const pickCount = (c, mats) => { const count = n => n.folders.length + n.mats.length + n.folders.reduce((s, x) => s + (openSet.has(x.f.id) ? count(x) : 0), 0); return count(tree(c.id, mats)); };
// spunta piena o "a metà" sulle cartelle, secondo quanti dei loro file hai scelto
function syncFolderChecks() {
  const c = course(); if (!c) return;
  const nodes = new Map(), index = n => n.folders.forEach(x => { nodes.set(x.f.id, x); index(x); });
  index(tree(c.id, S.materials.filter(m => m.course_id === c.id)));
  $$('[data-pickfolder]').forEach(b => {
    const n = nodes.get(b.dataset.pickfolder); if (!n) return;
    const ids = allMats(n).map(m => m.id), on = ids.filter(id => st.mats.has(id)).length;
    b.checked = !!ids.length && on === ids.length; b.indeterminate = on > 0 && on < ids.length;
  });
}
function pickFolderFiles(fid, on) {
  const c = course(), nodes = new Map(), index = n => n.folders.forEach(x => { nodes.set(x.f.id, x); index(x); });
  index(tree(c.id, S.materials.filter(m => m.course_id === c.id)));
  const ids = nodes.has(fid) ? allMats(nodes.get(fid)).map(m => m.id) : [];
  ids.forEach(id => { on ? st.mats.add(id) : st.mats.delete(id); const cb = $(`[data-pick="${id}"]`); if (cb) cb.checked = on; });
  syncPick(); syncFolderChecks();
  if (on && st.mats.size > 8) toast(`Il tutor leggerà ${st.mats.size} file: le risposte saranno più lente`);
}

// "Creati dal tutor": dispense PDF e grafici salvati dalla chat, i più recenti in cima
const madeRow = m => {
  const ext = (m.filename || '').split('.').pop().toLowerCase(), pdfDoc = ext === 'pdf', v = canView(m);
  const ck = `<input type="checkbox" data-pick="${m.id}" ${st.mats.has(m.id) ? 'checked' : ''} title="Fallo leggere al tutor">`;
  const label = `<i class="mk-ic" style="--c:var(${pdfDoc ? '--red' : '--purple'})">${pdfDoc ? I.fileText : I.image}</i>
    <span><b>${esc(m.title)}</b><small>${pdfDoc ? 'Dispensa PDF' : 'Grafico'} · ${fmtShort(m.created_at.slice(0, 10))} · ${fmtSize(m.size || 0)}</small></span>`;
  return `<div class="mp-row made ${currentId() === m.id ? 'on' : ''}" data-mat="${m.id}" ${v ? `data-view="${m.id}"` : ''}>${ck}
    ${v ? `<button type="button" class="mp-name" data-view-open="${m.id}" title="Leggilo qui accanto">${label}</button>` : `<span class="mp-name">${label}</span>`}
    <span class="mk-acts"><a class="icon-btn xs" href="/api/files/${m.id}" download="${esc(m.filename || '')}" title="Scarica">${I.download}</a>
    <button type="button" class="icon-btn xs" data-delmat title="Elimina (va nel cestino)">${I.trash}</button></span></div>`;
};

function tutorTab(c) {
  const all = S.materials.filter(m => m.course_id === c.id);
  const mats = all.filter(m => m.origin !== 'tutor');
  const made = all.filter(m => m.origin === 'tutor').sort((a, b) => b.created_at.localeCompare(a.created_at));
  const prov = S.ai?.provider;
  return `<div class="tutor"><div id="tutor-slot"></div>
    <div class="tutor-side">
      <div class="mem-box" style="--c:${courseColor(c)}">${I.memory}<div><b>Tutor di ${esc(c.name)}</b><span id="tutor-mem">Memoria salvata solo per questo esame.</span></div></div>
      <h4>Modello</h4>
      <div class="model-box">${modelSelectHTML()}</div>
      <h4 style="margin-top:6px">Strumenti</h4>
      <div class="tool-grid">
        <button class="tool-btn" data-gen="quiz" title="Quiz di verifica"><span class="e" style="--c:var(--blue)">${I.listCheck}</span>Quiz</button>
        <button class="tool-btn" data-gen="flashcards" title="Flashcard"><span class="e" style="--c:var(--orange)">${I.copy}</span>Flashcard</button>
        <button class="tool-btn" data-tab="mappe" title="Mappe concettuali"><span class="e" style="--c:var(--purple)">${I.map}</span>Mappe</button>
        <button class="tool-btn" data-clear-tutor title="Nuova conversazione"><span class="e" style="--c:var(--gray)">${I.edit}</span>Nuova chat</button>
      </div>
      <h4 style="margin-top:8px">Materiali da usare</h4>
      ${mats.length ? `<div class="mat-pick${pickCount(c, mats) > 3 ? ' many' : ''}">${pickRows(tree(c.id, mats), 0)}</div>
        <div class="note" style="font-size:11.5px;padding:10px 12px">Tocca un nome per leggerlo qui accanto, la spunta lo fa leggere anche al tutor. ${prov === 'ollama' ? 'Con Ollama vengono letti solo i file di testo.' : prov === 'anthropic' ? 'PDF, immagini e testi vengono inviati all\'API insieme alla domanda.' : 'Claude Code li legge direttamente dal tuo Mac.'}</div>`
      : '<div class="note" style="font-size:11.5px">Carica PDF o appunti nella scheda Materiali per farli leggere al tutor.</div>'}
      <h4 style="margin-top:8px">Creati dal tutor${made.length ? ` <small>${made.length}</small>` : ''}</h4>
      ${made.length ? `<div class="mat-pick made-list${made.length > 3 ? ' many' : ''}">${made.map(madeRow).join('')}</div>`
      : `<div class="made-empty">${I.fileText}<div>Qui trovi le dispense in PDF che il tutor scrive per te e i grafici che salvi dalla chat.
          <button type="button" class="linkish" data-ask-doc>Chiedi una dispensa</button></div></div>`}
    </div></div>`;
}

export function render(view) {
  if (st.courseId && !course()) st.courseId = null;
  const keep = tutor && $('#tutor-chat', view);
  const chatY = keep ? $('.msgs', keep)?.scrollTop || 0 : 0;   // spostare la chat ne azzera lo scorrimento
  if (keep) keep.remove();
  const c = course();
  // nel tutor la barra laterale si stringe (a meno che tu non l'abbia aperta lì): chat e materiali hanno più spazio
  const tm = !!c && st.tab === 'tutor';
  document.body.classList.toggle('tutor-mode', tm);
  if (!c) { view.innerHTML = S.courses.length ? overviewHTML() : emptyHTML(); return; }
  const body = { argomenti: topicsTab, lezioni: lessonsTab, materiali: materialsTab, link: linksTab, mappe: mapsTab, tutor: tutorTab }[st.tab](c);
  const keepScroll = ['.mat-pick', '.tutor-side'].map(q => [q, $(q, view)?.scrollTop || 0]);   // aprire una cartella non riporta l'elenco in cima
  view.innerHTML = tm ? `<section class="c-body glass span-12 c-full">${focusTopHTML(c)}${body}</section>`
    : headHTML(c) + `<section class="c-body glass span-12">${tabsHTML(c)}${body}</section>`;
  keepScroll.forEach(([q, y]) => { const e = $(q, view); if (e && y) e.scrollTop = y; });
  // sul telefono le schede scorrono di lato: quella attiva resta sempre in vista
  const tabs = $('.c-tabs', view), on = $('.c-tabs .on', view);
  if (tabs && on && tabs.scrollWidth > tabs.clientWidth) tabs.scrollLeft = on.offsetLeft - (tabs.clientWidth - on.offsetWidth) / 2;
  if (st.tab === 'tutor') { mountTutor(c, keep); syncFolderChecks(); const box = keep && $('.msgs', keep); if (box && chatY) box.scrollTop = chatY; }
  if (st.tab === 'mappe' && st.mapId) mountMap();
}

function emptyHTML() {
  return `<section class="studio-empty glass span-12"><div class="big">Il tuo spazio <em>di studio</em></div>
    <p class="muted" style="max-width:460px;line-height:1.6">Aggiungi i tuoi esami: per ognuno avrai una pagina con argomenti, lezioni, materiali, link, mappe concettuali e un tutor AI che conosce i tuoi appunti.</p>
    <button class="btn accent" data-newcourse>${I.plus} Aggiungi il primo esame</button></section>`;
}

const DOC_PROMPT = 'Creami una dispensa in PDF, ben argomentata e con disegni e grafici, su: ';
function mountTutor(c, keep) {
  const slot = $('#tutor-slot');
  if (keep && tutorCourse === c.id) { slot.replaceWith(keep); return; }
  const el = document.createElement('div'); el.id = 'tutor-chat'; slot.replaceWith(el);
  tutorCourse = c.id;
  tutor = createChat(el, {
    scope: 'course:' + c.id, courseId: c.id, getMaterials: () => [...st.mats], placeholder: `Chiedi al tutor di ${c.name}…`,
    empty: `<b>Il tuo tutor di ${esc(c.name)}</b>Conosce gli argomenti, i tuoi appunti, le lezioni e i materiali che selezioni a destra. Ricorda questa conversazione anche quando chiudi la pagina.`,
    onHistory: n => { const el = $('#tutor-mem'); if (el) el.textContent = n ? `${n} messaggi ricordati, solo per questo esame. Restano salvati anche dopo aver chiuso la pagina.` : 'Nessun messaggio ancora. La conversazione verrà salvata solo per questo esame.'; },
    chips: [
      { label: 'Spiegami…', prompt: 'Spiegami in modo chiaro l\'argomento: ', fill: true },
      { label: 'Interrogami', prompt: 'Interrogami come all\'esame, una domanda alla volta, partendo dagli argomenti che ho segnato come completati o in corso.' },
      { label: 'Riassunto', prompt: 'Fammi un riassunto strutturato del corso con i concetti chiave da sapere per l\'esame.' },
      { label: 'Piano di studio', prompt: 'Crea un piano di studio realistico fino alla data dell\'esame, distribuendo gli argomenti da studiare. Proponi le sessioni come eventi in agenda (categoria Università) collegati a questo esame.' },
      { label: 'Esercizi', prompt: 'Proponimi 3 esercizi tipici d\'esame con difficoltà crescente. Mostra le soluzioni solo quando te le chiedo.' },
      { label: 'Dispensa PDF', prompt: DOC_PROMPT, fill: true },
    ],
  });
}

function mountMap() {
  const m = S.maps.find(x => x.id === st.mapId), box = $('#mapview'); if (!m || !box) return;
  mapCtl = MM.mount(box, m.data, {
    dark: document.documentElement.dataset.mode === 'dark',
    onNode: n => { $('#mapnote').innerHTML = `<b>${esc(n.label)}</b>${n.note ? ' — ' + esc(n.note) : ''}`; },
  });
  box.insertAdjacentHTML('beforeend', `<div class="map-zoom"><button class="icon-btn sm" data-z="in">+</button><button class="icon-btn sm" data-z="out">−</button><button class="icon-btn sm" data-z="reset">${I.refresh}</button></div>`);
}

// ---------- generazione AI (mappe, quiz, flashcard) ----------
function loading(text) {
  return modal({ title: 'Un momento…', body: `<div class="empty" style="padding:30px 10px"><div class="orb" style="width:56px;height:56px;margin:0 auto 14px;animation:drift 3s ease-in-out infinite"></div><b>${text}</b>Può richiedere fino a un minuto.</div>` });
}

async function generate(kind, topicId, extra = '', n) {
  const c = course();
  const L = loading({ map: 'Sto creando la mappa concettuale', quiz: 'Sto preparando il quiz', flashcards: 'Sto preparando le flashcard' }[kind]);
  try {
    const r = await api('ai/generate', { method: 'POST', body: { kind, course_id: c.id, topic_id: topicId || null, extra, material_ids: [...st.mats], n } });
    L.el.remove();
    if (kind === 'map') { S.maps.unshift(r.map); st.tab = 'mappe'; st.mapId = r.map.id; changed('maps'); toast('Mappa creata ✓'); }
    if (kind === 'quiz') showQuiz(r.data);
    if (kind === 'flashcards') showFlash(r.data);
  } catch (e) { L.el.remove(); toast(e.message, 'err'); }
}

function askGen(kind, topicId) {
  const c = course();
  const m = modal({
    title: kind === 'quiz' ? 'Nuovo quiz' : 'Nuove flashcard',
    body: `<label class="f">Argomento<select class="in" id="gt">${topicOpts(c.id, topicId)}</select></label>
      <label class="f">Quante ${kind === 'quiz' ? 'domande' : 'carte'}?<select class="in" id="gn">${[5, 8, 10, 15].map(x => `<option ${x === 8 ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label class="f">Focus facoltativo<input class="in" id="gx" placeholder="Es. definizioni, dimostrazioni, esercizi numerici"></label>
      ${st.mats.size ? `<div class="note">Userò anche ${st.mats.size} material${st.mats.size === 1 ? 'e selezionato' : 'i selezionati'} nel tutor.</div>` : ''}`,
    footer: `<button class="btn ghost" data-close>Annulla</button><button class="btn accent" data-go>${I.spark} Genera</button>`,
  });
  $('[data-go]', m.el).onclick = () => { const t = $('#gt', m.el).value, n = +$('#gn', m.el).value, x = $('#gx', m.el).value; m.el.remove(); generate(kind, t, x, n); };
}

function showQuiz(data) {
  const qs = (data.questions || []).filter(q => q && q.q && Array.isArray(q.options));
  if (!qs.length) return toast('Quiz non valido, riprova', 'err');
  let score = 0, answered = 0;
  const m = modal({
    title: '📝 ' + esc(data.title || 'Quiz'), wide: true,
    body: qs.map((q, i) => `<div class="quiz-q" data-q="${i}"><b>${i + 1}. ${esc(q.q)}</b>${q.options.map((o, j) => `<button class="quiz-opt" data-o="${j}">${String.fromCharCode(65 + j)}. ${esc(o)}</button>`).join('')}<div class="note" hidden></div></div>`).join('') + `<div class="note" id="score" style="font-size:15px;text-align:center"></div>`,
    footer: `<button class="btn accent" data-close>Chiudi</button>`,
  });
  m.el.addEventListener('click', e => {
    const b = e.target.closest('.quiz-opt'); if (!b) return;
    const box = b.closest('.quiz-q'); if (box.dataset.done) return; box.dataset.done = 1;
    const q = qs[+box.dataset.q], right = +q.answer, pick = +b.dataset.o;
    $$('.quiz-opt', box).forEach((x, j) => { if (j === right) x.classList.add('ok'); else if (j === pick) x.classList.add('ko'); });
    const note = $('.note', box); note.hidden = false; note.innerHTML = (pick === right ? '✅ <b>Corretto.</b> ' : '❌ <b>Sbagliato.</b> ') + esc(q.explanation || '');
    answered++; if (pick === right) score++;
    $('#score', m.el).innerHTML = `Punteggio: <b>${score}/${answered}</b>${answered === qs.length ? ` · ${score / qs.length >= .8 ? 'Ottimo lavoro! 🎉' : score / qs.length >= .6 ? 'Buono, ripassa gli errori 💪' : 'Da ripassare: chiedi al tutor di spiegarti gli errori 📚'}` : ''}`;
  });
}

function showFlash(data) {
  let cards = (data.cards || []).filter(c => c && c.front), i = 0;
  if (!cards.length) return toast('Flashcard non valide, riprova', 'err');
  const m = modal({
    title: '🃏 ' + esc(data.title || 'Flashcard'),
    body: `<div class="flash" id="fc"><div class="flash-in"><div class="flash-f"></div><div class="flash-b"></div></div></div><div class="row" style="justify-content:space-between"><button class="btn ghost" data-p>${I.left} Indietro</button><span class="muted" id="fcn"></span><button class="btn ghost" data-n>Avanti ${I.right}</button></div>`,
    footer: `<button class="btn ghost left" data-shuffle>Mescola</button><button class="btn accent" data-close>Fine</button>`,
  });
  const show = () => { $('#fc', m.el).classList.remove('flip'); setTimeout(() => { $('.flash-f', m.el).textContent = cards[i].front; $('.flash-b', m.el).textContent = cards[i].back; }, 150); $('#fcn', m.el).textContent = `${i + 1} / ${cards.length} · clicca per girare`; };
  $('#fc', m.el).onclick = () => $('#fc', m.el).classList.toggle('flip');
  $('[data-p]', m.el).onclick = () => { i = (i - 1 + cards.length) % cards.length; show(); };
  $('[data-n]', m.el).onclick = () => { i = (i + 1) % cards.length; show(); };
  $('[data-shuffle]', m.el).onclick = () => { cards = cards.sort(() => Math.random() - .5); i = 0; show(); };
  $('.flash-f', m.el).textContent = cards[0].front; $('.flash-b', m.el).textContent = cards[0].back; $('#fcn', m.el).textContent = `1 / ${cards.length} · clicca per girare`;
}

// ---------- upload (file singoli o cartelle intere) ----------
async function upload(source, destId = null) {
  const c = course();
  let got;
  try { got = await source; } catch (e) { return toast('Non riesco a leggere la cartella: ' + e.message, 'err'); }
  const opened = await uploadItems(c, got, { destId, topicId: st.uploadTopic });
  opened.forEach(id => setOpen(id, true));
  if (opened.length) changed('folders');
}

// ---------- cartelle ----------
async function newFolder(parent = null) {
  const c = course();
  const name = await askName({ title: parent ? `Nuova cartella in «${esc(folderPath(parent))}»` : 'Nuova cartella', hint: 'Poi trascinaci dentro file e materiali, o usa il pulsante di caricamento sulla cartella.' });
  if (!name) return;
  try {
    const f = await makeFolder(c.id, name, parent);
    if (parent) setOpen(parent, true);
    setOpen(f.id, true);
    changed('folders');
  } catch (e) { toast(e.message, 'err'); }
}

async function moveMat(id, to) {
  const m = S.materials.find(x => x.id === id);
  if (!m || (m.folder_id || null) === (to || null)) return;
  try {
    await db.set('materials', id, { folder_id: to || null });
    if (to) setOpen(to, true);
    toast(to ? `Spostato in «${folderPath(to)}»` : 'Spostato fuori dalle cartelle');
  } catch (e) { toast(e.message, 'err'); }
}

function moveDialog(id) {
  const c = course(), m = S.materials.find(x => x.id === id), here = m.folder_id || null;
  const opts = [{ f: null, lvl: 0 }, ...flat(tree(c.id, []))];
  const md = modal({
    title: `Sposta «${esc(m.title)}»`,
    body: `<div class="mv-list">${opts.map(o => { const id2 = o.f?.id || null; return `<button class="mv-opt ${here === id2 ? 'on' : ''}" data-to="${id2 || ''}" style="--lvl:${o.lvl}">${o.f ? I.folder : I.archive}<span>${o.f ? esc(o.f.name) : 'Fuori dalle cartelle'}</span>${here === id2 ? '<small>è qui</small>' : ''}</button>`; }).join('')}</div>`,
    footer: `<button class="btn ghost" data-newfold style="margin-right:auto">${I.folderPlus} Nuova cartella</button><button class="btn ghost" data-close>Annulla</button>`,
  });
  md.el.addEventListener('click', async e => {
    const b = e.target.closest('[data-to]');
    if (b) { md.close(); return moveMat(id, b.dataset.to || null); }
    if (e.target.closest('[data-newfold]')) {
      const name = await askName({ title: 'Nuova cartella' });
      if (!name) return;
      try { const f = await makeFolder(c.id, name, null); md.close(); moveMat(id, f.id); } catch (err) { toast(err.message, 'err'); }
    }
  });
}

const saveNotes = debounce((id, v) => db.set('topics', id, { notes: v }).catch(e => toast(e.message, 'err')), 700);

// porta la scheda del tutor in cima allo schermo: chat e casella di scrittura si vedono per intero
const fitTutor = () => requestAnimationFrame(() => document.querySelector('#view .c-body')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
// apre il file nel pannello a lato; dal pannello si può anche decidere se farlo leggere al tutor
const viewMat = id => {
  openViewer(id, {
    isPicked: x => st.mats.has(x),
    onPick: (x, on) => { on ? st.mats.add(x) : st.mats.delete(x); const cb = $(`[data-pick="${x}"]`); if (cb) cb.checked = on; syncFolderChecks(); },
  });
  if (st.tab === 'tutor') fitTutor();   // la pagina si restringe: rimetti il tutor a tutto schermo
};

export function bind(view, rerender) {
  view.addEventListener('click', async e => {
    const el = e.target;
    // prima di ogni await: un link 📎 deve aprire il pannello e non una nuova scheda (⌘-clic apre ancora la scheda)
    const vo = el.closest('[data-view-open]');
    if (vo && !(e.metaKey || e.ctrlKey || e.shiftKey)) { e.preventDefault(); return viewMat(vo.dataset.viewOpen); }
    if (await handleEventClick(el)) return;                 // schede delle lezioni
    if (el.closest('[data-stop]')) return;
    if (el.closest('[data-newcourse]')) { e.preventDefault(); return courseForm(null, r => { location.hash = '#/studio/' + r.id; }); }
    if (el.closest('[data-editcourse]')) return courseForm(course());
    if (el.closest('[data-suggest-topics]')) { st.tab = 'tutor'; rerender(); fitTutor(); setTimeout(() => tutor?.send(SUGGEST_TOPICS(course())), 450); return; }
    if (el.closest('[data-newlesson]')) return eventForm(null, { course_id: st.courseId, category: S.settings.categories.find(c => c.name === 'Università')?.name || S.settings.categories[0]?.name, title: '' });
    const tb = el.closest('[data-tab]'); if (tb) { st.tab = tb.dataset.tab; if (st.tab !== 'mappe') st.mapId = null; rerender(); if (st.tab === 'tutor') fitTutor(); return; }
    const tp = el.closest('[data-topic]');
    if (tp) {
      const t = S.topics.find(x => x.id === tp.dataset.topic);
      if (el.closest('[data-status]')) { e.stopPropagation(); await db.set('topics', t.id, { status: NEXT[t.status] || 'in_corso' }); if (NEXT[t.status] === 'completato') toast('Argomento completato 🎉'); return; }
      if (el.closest('[data-toggle-topic]')) { st.open.has(t.id) ? st.open.delete(t.id) : st.open.add(t.id); return rerender(); }
      const ask = el.closest('[data-ask]');
      if (ask) {
        st.tab = 'tutor'; rerender(); fitTutor();
        const p = ask.dataset.ask === 'spiega' ? `Spiegami l'argomento "${t.title}" partendo dall'intuizione, poi la teoria, poi un esempio.` : `Interrogami sull'argomento "${t.title}" come all'esame. Una domanda alla volta.`;
        setTimeout(() => tutor?.send(p), 400); return;
      }
      if (el.closest('[data-gen-map]')) return generate('map', t.id);
      const g = el.closest('[data-gen]'); if (g) return askGen(g.dataset.gen, t.id);
      if (el.closest('[data-rename]')) {
        const m = modal({ title: 'Rinomina argomento', body: `<input class="in" id="rn" value="${esc(t.title)}">`, footer: `<button class="btn ghost" data-close>Annulla</button><button class="btn accent" data-ok>Salva</button>` });
        const ok = async () => { const v = $('#rn', m.el).value.trim(); if (v) await db.set('topics', t.id, { title: v }); m.el.remove(); };
        $('[data-ok]', m.el).onclick = ok; $('#rn', m.el).onkeydown = k => { if (k.key === 'Enter') ok(); }; return;
      }
      if (el.closest('[data-deltopic]')) return db.del('topics', t.id, { label: 'Argomento eliminato' });
    }
    if (el.closest('#drop') && !el.closest('input')) { st.upTo = null; return $('#fileinp').click(); }
    if (el.closest('[data-pickdir]')) { st.upTo = null; return $('#dirinp').click(); }
    if (el.closest('[data-newfolder]')) return newFolder(null);
    const fo = el.closest('[data-fold]');
    if (fo) { setOpen(fo.dataset.fold); return rerender(); }
    const fx = el.closest('[data-upfolder],[data-subfolder],[data-renfolder],[data-delfolder]');
    if (fx) {
      const id = fx.dataset.upfolder || fx.dataset.subfolder || fx.dataset.renfolder || fx.dataset.delfolder, f = S.folders.find(x => x.id === id);
      if (!f) return;
      if (fx.dataset.upfolder) { st.upTo = id; return $('#fileinp').click(); }
      if (fx.dataset.subfolder) return newFolder(id);
      if (fx.dataset.renfolder) {
        const name = await askName({ title: 'Rinomina cartella', value: f.name, ok: 'Salva' });
        if (name && name !== f.name) await db.set('folders', id, { name }).catch(err => toast(err.message, 'err'));
        return;
      }
      const n = S.materials.filter(m => m.folder_id === id).length;
      return db.del('folders', id, { label: `Cartella «${f.name}» eliminata${n ? ' con i suoi file' : ''}` });
    }
    const mat = el.closest('[data-mat]');
    if (mat && el.closest('[data-movemat]')) return moveDialog(mat.dataset.mat);
    if (mat && el.closest('[data-delmat]')) { st.mats.delete(mat.dataset.mat); return db.del('materials', mat.dataset.mat, { label: 'Materiale eliminato (il file è conservato)' }); }
    const lk = el.closest('[data-link]'); if (lk && el.closest('[data-dellink]')) return db.del('links', lk.dataset.link, { label: 'Link eliminato' });
    const mp = el.closest('[data-map]'); if (mp) { st.mapId = mp.dataset.map; return rerender(); }
    if (el.closest('[data-backmaps]')) { st.mapId = null; return rerender(); }
    if (el.closest('[data-dlmap]')) { const m = S.maps.find(x => x.id === st.mapId); return MM.download(m.data, (m.title || 'mappa').replace(/[^\w\- ]+/g, '') + '.svg'); }
    if (el.closest('[data-delmap]')) { const id = st.mapId; st.mapId = null; return db.del('maps', id, { label: 'Mappa eliminata' }); }
    const z = el.closest('[data-z]'); if (z && mapCtl) return z.dataset.z === 'in' ? mapCtl.zoomIn() : z.dataset.z === 'out' ? mapCtl.zoomOut() : mapCtl.reset();
    if (el.closest('.add-row [data-gen-map]')) return generate('map', $('#maptopic').value, $('#mapfocus').value.trim());
    const g = el.closest('[data-gen]'); if (g) return askGen(g.dataset.gen, null);
    if (el.closest('[data-clear-tutor]')) tutor?.clear();
    if (el.closest('[data-ask-doc]')) tutor?.fill(DOC_PROMPT);
  });
  view.addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target, c = course();
    if (f.id === 'topicf') { const title = f.title.value.trim(); if (!title) return; await db.add('topics', { course_id: c.id, title, status: 'da_studiare', position: topicsOf(c.id).length }); setTimeout(() => $('#topicf input')?.focus(), 30); }
    if (f.id === 'linkf') {
      let url = f.url.value.trim(); if (!url) return; if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
      await db.add('links', { course_id: c.id, title: f.title.value.trim(), url, topic_id: f.topic_id.value || null }); toast('Link aggiunto');
    }
  });
  view.addEventListener('input', e => { if (e.target.matches('[data-tnotes]')) { const id = e.target.closest('[data-topic]').dataset.topic; const t = S.topics.find(x => x.id === id); t.notes = e.target.value; saveNotes(id, e.target.value); } });
  view.addEventListener('change', async e => {
    if (e.target.id === 'fileinp' || e.target.id === 'dirinp') { const got = fromInput(e.target.files); e.target.value = ''; const to = st.upTo; st.upTo = null; return upload(Promise.resolve(got), to); }
    if (e.target.matches('[data-pickfolder]')) return pickFolderFiles(e.target.dataset.pickfolder, e.target.checked);
    if (e.target.id === 'uptopic') st.uploadTopic = e.target.value;
    if (e.target.matches('[data-mattopic]')) await db.set('materials', e.target.closest('[data-mat]').dataset.mat, { topic_id: e.target.value || null });
    if (e.target.matches('[data-pick]')) { const id = e.target.dataset.pick; e.target.checked ? st.mats.add(id) : st.mats.delete(id); syncPick(); syncFolderChecks(); }
  });
  // trascinare: file e cartelle dal Mac (si caricano), oppure un materiale della lista sopra una cartella (si sposta)
  const MAT = 'application/x-ls-material';
  const dragKind = e => { const t = [...(e.dataTransfer?.types || [])]; return t.includes(MAT) ? 'mat' : t.includes('Files') ? 'files' : null; };
  const clearOver = () => $$('.over', view).forEach(x => x.classList.remove('over'));
  view.addEventListener('dragstart', e => {
    const r = e.target.closest?.('.file[data-mat][draggable]');
    if (!r) return;
    e.dataTransfer.setData(MAT, r.dataset.mat); e.dataTransfer.effectAllowed = 'move';
    setTimeout(() => r.classList.add('dragging'), 0);
  });
  view.addEventListener('dragend', () => { clearOver(); $$('.dragging', view).forEach(x => x.classList.remove('dragging')); });
  view.addEventListener('dragover', e => {
    const d = e.target.closest('[data-drop-folder]'), k = dragKind(e);
    if (!d || !k) return;
    e.preventDefault(); e.dataTransfer.dropEffect = k === 'mat' ? 'move' : 'copy';
    if (!d.classList.contains('over')) { clearOver(); d.classList.add('over'); }
  });
  view.addEventListener('dragleave', e => { const d = e.target.closest('[data-drop-folder]'); if (d && !d.contains(e.relatedTarget)) d.classList.remove('over'); });
  view.addEventListener('drop', e => {
    const d = e.target.closest('[data-drop-folder]');
    if (!d || !dragKind(e)) return;
    e.preventDefault(); clearOver();
    const to = d.dataset.dropFolder || null, mid = e.dataTransfer.getData(MAT);
    if (mid) return moveMat(mid, to);
    const entries = entriesFrom(e.dataTransfer);     // subito, finché il browser dà accesso alle cartelle
    upload(entries ? walk(entries) : Promise.resolve(fromInput(e.dataTransfer.files)), to);
  });
}

export const title = 'Studio AI';
export const subtitle = 'I tuoi esami';

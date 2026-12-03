// ============ AI: chat riutilizzabile + pannello assistente ============
import { S, api, db, changed, saveSettings, convAperte } from './store.js';
import { $, esc, I, md, toast, today, fmtShort, debounce, modal } from './util.js';
import { hydrate } from './visual.js';
import { splitDoc, docHTML, makePdf, fillDocRead } from './dispensa.js';
import { MAX_ALLEGATI, prepara, carica, anteprimeHTML, allegatiMsgHTML, apriAllegato, salvaNeiMateriali } from './allegati.js';

export const PROVIDER_LABEL = { claude_code: 'Claude Code · piano Pro', anthropic: 'API Anthropic', ollama: 'Ollama (locale)' };
const ACT_RE = /```azioni\s*([\s\S]*?)```/;

// le azioni proposte dall'AI vengono controllate prima di mostrarle: solo i quattro tipi conosciuti, titolo di testo,
// date AAAA-MM-GG e orari HH:MM (una data come «domani» fermava la chat; un tipo con dell'HTML eseguiva codice)
const DATA_RE = /^\d{4}-\d{2}-\d{2}$/, ORA_RE = /^\d{1,2}:\d{2}$/;
function cleanAction(a) {
  if (!a || typeof a !== 'object' || !Object.hasOwn(KIND, a.type) || typeof a.title !== 'string' || !a.title.trim()) return null;
  const out = {};
  for (const [k, v] of Object.entries(a)) if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') out[k] = typeof v === 'string' ? v : String(v);
  if (Array.isArray(a.links)) out.links = a.links.filter(l => l && typeof l.url === 'string').map(l => ({ title: String(l.title || ''), url: l.url }));
  for (const k of ['date', 'due', 'deadline']) if (k in out && !DATA_RE.test(out[k])) delete out[k];
  for (const k of ['start', 'end']) if (k in out && !ORA_RE.test(out[k])) delete out[k];
  if (out.type === 'event' && !out.date) return null;   // un evento senza una data valida non si propone
  return out;
}

export function splitActions(text) {
  const m = text.match(ACT_RE);
  let actions = [];
  if (m) { try { const j = JSON.parse(m[1]); actions = (Array.isArray(j) ? j : [j]).map(cleanAction).filter(Boolean); } catch { } }
  let clean = text.replace(ACT_RE, '').trim();
  const open = clean.indexOf('```azioni'); // blocco ancora in arrivo durante lo streaming
  if (open >= 0) clean = clean.slice(0, open).trim();
  return { clean, actions };
}

const KIND = { event: 'Evento', task: 'Attività', goal: 'Obiettivo', topic: 'Argomento' };
function actionDesc(a) {
  if (a.type === 'event') return `${fmtShort(a.date)}${a.start ? ' · ' + a.start + (a.end ? '–' + a.end : '') : ''}${a.location ? ' · ' + a.location : ''}`;
  if (a.type === 'task') return a.due ? 'entro ' + fmtShort(a.due) : 'senza scadenza';
  if (a.type === 'goal') return a.deadline ? 'scadenza ' + fmtShort(a.deadline) : '';
  if (a.type === 'topic') return a.course || '';
  return '';
}

// ---------- scelta del modello ----------
// Ogni attività ha il suo modello e il suo sforzo (Impostazioni → Intelligenza artificiale → Modello per attività). I menu
// qui sotto non toccano le impostazioni: quello della chat vale solo per la conversazione aperta («solo per questa
// chat»), quello accanto a Dispensa PDF e ai quiz solo per quella richiesta
let modelsCache = null;
const chatAperte = new Map();   // scope → la chat aperta: i menu fuori dalla chat (barra del tutor, intestazione) la ritrovano da qui
export const taskOfScope = scope => (scope === 'global' ? 'assistente' : 'tutor');

export async function loadModels(force = false) {
  if (!modelsCache || force) { try { modelsCache = await api('ai/models'); } catch { modelsCache = { provider: null, choices: [], tasks: [] }; } }
  return modelsCache;
}

// le opzioni di un menu: «Predefinito · Sonnet · medio» (quello delle impostazioni) e i modelli del fornitore
export function taskOptionsHTML(task, sel = '') {
  const m = modelsCache;
  if (!m || m.provider === 'ollama') return '';
  const t = (m.tasks || []).find(x => x.id === task);
  return `<option value="">Predefinito · ${esc(t?.label_now || '')}</option>` + m.choices.map(c => `<option value="${esc(c.id)}" ${c.id === sel ? 'selected' : ''}>${esc(c.label)}</option>`).join('');
}
export const overrideOf = v => (v ? { model: v } : null);

export function modelSelectHTML(scope = 'global') {
  const m = modelsCache;
  if (!m) return `<select class="model-sel" data-model-sel disabled><option>Carico i modelli…</option></select>`;
  if (m.provider === 'ollama') return `<span class="model-note" title="Con Ollama c'è un solo modello, scelto in Impostazioni → Intelligenza artificiale">Ollama · ${esc(m.ollama?.model || '')}</span>`;
  return `<select class="model-sel" data-model-sel data-model-scope="${esc(scope)}" title="Cambia il modello solo per questa chat: le impostazioni non cambiano" aria-label="Modello solo per questa chat">${taskOptionsHTML(taskOfScope(scope), chatAperte.get(scope)?.modello() || '')}</select><small class="model-note">solo per questa chat</small>`;
}

// ridisegna le opzioni dei menu (dopo aver cambiato le impostazioni, il modello della chat o la chat)
export function syncModelUI() {
  document.querySelectorAll('[data-model-sel][data-model-scope]').forEach(sel => { const sc = sel.dataset.modelScope; sel.innerHTML = taskOptionsHTML(taskOfScope(sc), chatAperte.get(sc)?.modello() || ''); });
  chatAperte.forEach(c => c.aggiornaMenu());
}

document.addEventListener('change', e => {
  const sel = e.target.closest?.('[data-model-sel][data-model-scope]');
  if (sel) chatAperte.get(sel.dataset.modelScope)?.setModello(sel.value);
});

export async function applyAction(a, ctxCourseId) {
  const prio = ['alta', 'media', 'bassa'].includes(a.priority) ? a.priority : 'media';
  const cats = S.settings.categories.map(c => c.name);
  const cat = cats.includes(a.category) ? a.category : cats[0];
  const findCourse = n => n && (S.courses.find(c => c.name.toLowerCase() === n.toLowerCase()) || S.courses.find(c => c.name.toLowerCase().includes(n.toLowerCase())));
  if (a.type === 'event') return db.add('events', { title: a.title, date: a.date || today(), start: a.start || '', end: a.end || '', all_day: !a.start, category: cat, priority: prio, location: a.location || '', notes: a.notes || '', links: a.links || [], course_id: findCourse(a.course)?.id || ctxCourseId || null, done: false });
  if (a.type === 'task') return db.add('tasks', { title: a.title, due: a.due || null, priority: prio, notes: a.notes || '', course_id: ctxCourseId || null, done: false });
  if (a.type === 'goal') return db.add('goals', { title: a.title, description: a.description || '', deadline: a.deadline || null, category: cat, progress: 0, status: 'attivo' });
  if (a.type === 'topic') {
    let course = ctxCourseId && S.courses.find(c => c.id === ctxCourseId);
    if (a.course) course = S.courses.find(c => c.name.toLowerCase() === a.course.toLowerCase()) || S.courses.find(c => c.name.toLowerCase().includes(a.course.toLowerCase())) || course;
    if (!course) throw new Error(`Corso "${a.course || '?'}" non trovato`);
    const pos = S.topics.filter(t => t.course_id === course.id).length;
    return db.add('topics', { course_id: course.id, title: a.title, status: 'da_studiare', position: pos, notes: a.notes || '' });
  }
  throw new Error('Azione non riconosciuta');
}

function actionsHTML(actions) {
  if (!actions.length) return '';
  return `<div class="actions-box">${actions.map((a, i) => `<div class="act" data-i="${i}"><div class="grow"><span class="k">${esc(KIND[a.type])}</span><b>${esc(a.title || '')}</b><small class="muted">${esc(actionDesc(a))}</small></div>
    <button class="btn accent sm" data-apply="${i}">${I.plus} Aggiungi</button></div>`).join('')}
    ${actions.length > 1 ? `<button class="btn ghost sm" data-apply-all style="align-self:flex-start">Aggiungi tutto (${actions.length})</button>` : ''}</div>`;
}

// una risposta dell'assistente: testo, eventuale dispensa (scheda del PDF) e azioni da confermare
function assistantHTML(text, { live = false, courseId = null, fresh = false } = {}) {
  const { clean, actions } = splitActions(text);
  let doc = splitDoc(clean);
  if (doc && !live && !doc.body.trim()) doc = null;   // tag rimasto vuoto: si mostra il testo com'è
  const part = t => (t ? `<div class="md">${md(t, { live })}</div>` : '');
  const html = doc ? part(doc.before) + docHTML(doc, { live, courseId, fresh }) + part(doc.after) : part(clean) || (live ? '' : '<div class="md"></div>');
  return { html: html + (live ? '' : actionsHTML(actions)), actions, doc };
}

// ---------- dettatura: parli e il testo compare nel campo (riconoscimento vocale del browser) ----------
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
const VOICE_ERR = {
  'not-allowed': 'Il browser non ha il permesso di usare il microfono. Consentilo dall\'icona nella barra degli indirizzi e riprova.',
  'service-not-allowed': 'Il riconoscimento vocale è disattivato in questo browser.',
  'audio-capture': 'Non trovo nessun microfono collegato.',
  'network': 'Il riconoscimento vocale ha bisogno della connessione a internet.',
  'no-speech': 'Non ho sentito niente. Riprova parlando vicino al microfono.',
  'language-not-supported': 'L\'italiano non è disponibile per il riconoscimento vocale in questo browser.',
};

// L'altezza della casella segue il testo (o, se è vuota, il suggerimento grigio, che in una chat stretta va a capo su due
// righe). La barra di scorrimento compare solo oltre i 180 px; la larghezza che cambia (maniglia della chat, tavola
// periodica, finestra) la ricalcola, perché cambia dove va a capo il testo.
function fitta(ta) {
  ta.style.height = '';
  const h = ta.scrollHeight;
  ta.style.height = Math.min(180, h) + 'px';
  ta.classList.toggle('scroll', h > 180);
}
function fittaSempre(ta) {
  let w = 0;
  new ResizeObserver(() => { const nw = Math.round(ta.clientWidth); if (nw && nw !== w) { w = nw; fitta(ta); } }).observe(ta);
}
function attachVoice(btn, ta, root, placeholder) {
  let rec = null, base = '', finals = '';
  const autosize = () => fitta(ta);
  const setUI = on => {
    btn.classList.toggle('on', on); root.classList.toggle('listening', on);
    ta.placeholder = on ? 'Ti ascolto… parla pure, poi premi di nuovo il microfono' : placeholder;
    btn.title = on ? 'Ferma la dettatura' : 'Parla: detta il messaggio';
  };
  // discard = true quando il messaggio viene inviato: le ultime parole in arrivo non devono riscriverlo
  const stop = (discard = false) => { if (!rec) return; if (discard) rec.onresult = null; try { rec.stop(); } catch { } };
  btn.addEventListener('click', () => {
    if (rec) return stop();
    if (!SpeechRec) return toast('Questo browser non riconosce la voce: usa Chrome o Safari, oppure la dettatura del Mac.', 'err', { ms: 7000 });
    if (!window.isSecureContext) return toast('Da questo indirizzo il browser non permette di usare il microfono. Funziona dal Mac (localhost). Sul telefono usa il microfono della tastiera.', 'err', { ms: 8000 });
    rec = new SpeechRec();
    rec.lang = 'it-IT'; rec.interimResults = true; rec.continuous = true; rec.maxAlternatives = 1;
    base = ta.value.trim() ? ta.value.replace(/\s*$/, ' ') : '';
    finals = '';
    rec.onstart = () => setUI(true);
    rec.onresult = ev => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const t = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) finals += ' ' + t; else interim += ' ' + t;
      }
      let text = (finals + interim).replace(/\s+/g, ' ').trim();
      if (!base && text) text = text[0].toUpperCase() + text.slice(1);
      ta.value = base + text;
      autosize();
    };
    rec.onerror = ev => { const m = VOICE_ERR[ev.error]; if (m) toast(m, 'err', { ms: 6000 }); };
    rec.onend = () => { rec = null; setUI(false); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); };
    try { rec.start(); } catch (e) { rec = null; setUI(false); toast('Non riesco ad avviare il microfono: ' + e.message, 'err'); }
  });
  return { stop };
}

// ---------- componente chat ----------
// il tuo messaggio: con il codice del Laboratorio codice allegato, sotto la domanda c'è un riquadro chiuso con file e
// console; con la scena del Laboratorio fisica («Chiedi al tutor»), un riquadro chiuso con la scena e i valori dell'app
const ALLEGATO = /\s*<laboratorio-(codice|fisica)>\n?([\s\S]*?)\n?<\/laboratorio-\1>\s*$/;
const ICONA_FIS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 20h18L3 8z"/><path d="m8.2 9.4 3.3 2.2-2.2 3.3-3.3-2.2z"/><path d="M15 4v6m-2-2 2 2 2-2"/></svg>';
function titoloScena(t) {
  const m = /"titolo":("(?:[^"\\]|\\.)*")/.exec(t);
  try { return m ? JSON.parse(m[1]) : ''; } catch { return ''; }
}
function userText(el, text) {
  const m = ALLEGATO.exec(text);
  if (!m) { el.textContent = text; return; }
  const fis = m[1] === 'fisica';
  const files = fis ? [] : [...m[2].matchAll(/^--- file (.+?) ---/gm)].map(x => x[1]);
  el.textContent = text.slice(0, m.index).trim();
  const d = document.createElement('details');
  d.className = 'att-code' + (fis ? ' att-fis' : '');
  d.innerHTML = fis ? `<summary>${ICONA_FIS}<span>Scena del laboratorio: ${esc(titoloScena(m[2]) || 'fisica')}</span></summary><pre></pre>`
    : `<summary>${I.code}<span>${esc(files.join(', ') || 'codice')} · console</span></summary><pre></pre>`;
  d.querySelector('pre').textContent = m[2];
  el.appendChild(d);
}

// allegato (facoltativo, il tutor di un esame): { testo: () => testo da aggiungere al messaggio | null, visibile: () => bool }.
// Nella casella compare il pulsante «Allega il codice»: acceso, il messaggio dopo porta con sé il codice e la console del
// Laboratorio codice (codelab.js); poi si spegne da solo
// saveCard (facoltativo, il tutor con il secondo cervello): ({ text, context }) => … . Sotto ogni risposta c'è «Salva come
// scheda» (text = la risposta intera) e, selezionando una parte di una risposta, compare lo stesso pulsante vicino alla
// selezione (text = la parte scelta, context = la risposta intera, per avere le formule esatte)
// La cronologia: ogni scope (l'assistente, il tutor di ogni esame) ha più conversazioni. In cima alla chat una barra con
// il titolo della conversazione aperta (tocca per rinominarla), «Cronologia» e «Nuova chat». onConv(conv | null, n) viene
// chiamata quando cambia la conversazione aperta o il numero dei suoi messaggi
export function createChat(root, { scope, chips = [], placeholder = 'Scrivi un messaggio…', getMaterials = () => [], courseId = null, empty = '', onHistory = () => {}, onConv = () => {}, allegato = null, saveCard = null }) {
  root.classList.add('chat');
  root.innerHTML = `<div class="conv-bar"><div class="conv-title" role="button" tabindex="0" data-conv-ren title="Rinomina la conversazione"><span>Nuova conversazione</span></div>
      <button type="button" class="btn ghost sm" data-conv-hist title="Le conversazioni di prima: riaprile, cercale, rinominale">${I.clock}<span>Cronologia</span></button>
      <button type="button" class="icon-btn sm" data-conv-new title="Nuova chat (le altre restano nella cronologia)" aria-label="Nuova chat">${I.plus}</button></div>
    <div class="msgs"></div>${chips.length ? `<div class="chips">${chips.map((c, i) => `<button data-chip="${i}">${esc(c.label)}</button>${c.menu ? `<select class="model-sel mini" data-task-sel="${esc(c.task)}" aria-label="Modello solo per questa richiesta" title="Modello solo per questa richiesta (di base quello delle impostazioni)" hidden></select>` : ''}`).join('')}</div>` : ''}
    <form class="composer"><textarea class="in" rows="1" placeholder="${esc(placeholder)}"></textarea>${allegato ? `<button type="button" class="icon-btn att" data-att aria-pressed="false" hidden title="Allega al prossimo messaggio il codice aperto nel laboratorio e l'ultima console" aria-label="Allega il codice e la console">${I.code}</button>` : ''}
      <button type="button" class="icon-btn clip" data-clip title="Allega immagini o PDF (puoi anche incollarli o trascinarli qui)" aria-label="Allega immagini o PDF">${I.graffetta}</button>
      <input type="file" data-file-any accept="image/*,.heic,.heif,application/pdf" multiple hidden>
      <input type="file" data-file-img accept="image/*" multiple hidden>
      <input type="file" data-file-cam accept="image/*" capture="environment" hidden>
      <input type="file" data-file-pdf accept="application/pdf" multiple hidden>
      <button type="button" class="icon-btn mic ${SpeechRec && window.isSecureContext ? '' : 'unavailable'}" data-mic title="Parla: detta il messaggio">${I.mic}</button>
      <button class="icon-btn ai" title="Invia">${I.send}</button></form>`;
  const box = $('.msgs', root), ta = $('textarea', root), form = $('form', root), att = $('[data-att]', root);
  // un allegato per il solo prossimo messaggio (la scena del Laboratorio fisica): sopra la casella, con la ✕ per toglierlo
  let extra = null;
  const extraEl = document.createElement('div');
  extraEl.className = 'att-chip'; extraEl.hidden = true;
  form.before(extraEl);
  const togliExtra = () => { extra = null; extraEl.hidden = true; extraEl.innerHTML = ''; ta.placeholder = placeholder; };
  // gli allegati del prossimo messaggio (immagini già ridotte, PDF): anteprime sopra il campo, con la X
  let allegati = [], preparo = 0;
  const attEl = document.createElement('div');
  attEl.className = 'att-list'; attEl.hidden = true;
  form.before(attEl);
  const disegnaAllegati = () => { attEl.hidden = !allegati.length && !preparo; attEl.innerHTML = anteprimeHTML(allegati) + (preparo ? `<div class="att-prev att-wait"><span class="typing"><i></i><i></i><i></i></span><span class="att-n">Preparo…</span></div>` : ''); };
  const togliAllegato = i => { const [a] = allegati.splice(i, 1); if (a?.url) URL.revokeObjectURL(a.url); disegnaAllegati(); };
  async function aggiungiFile(files) {
    files = [...files].filter(Boolean);
    if (!files.length) return;
    const posto = MAX_ALLEGATI - allegati.length - preparo;
    if (posto <= 0) return toast(`Al massimo ${MAX_ALLEGATI} allegati per messaggio`, 'err');
    if (files.length > posto) toast(`Al massimo ${MAX_ALLEGATI} allegati per messaggio: aggiungo i primi ${posto}`, 'err');
    for (const f of files.slice(0, posto)) {
      preparo++; disegnaAllegati();
      try { allegati.push(await prepara(f)); }
      catch (err) { toast(err.message, 'err', { ms: 7000 }); }
      finally { preparo--; disegnaAllegati(); }
    }
  }
  attEl.addEventListener('click', e => { const x = e.target.closest('[data-att-del]'); if (x) { togliAllegato(+x.dataset.attDel); ta.focus(); } });
  // la graffetta: sul Mac la scelta dei file; sul telefono un menu (fotocamera, libreria, PDF)
  const scegli = sel => { const i = $(sel, root); i.value = ''; i.click(); };
  root.querySelectorAll('input[type=file]').forEach(i => i.addEventListener('change', () => aggiungiFile(i.files)));
  const clipBtn = $('[data-clip]', root);
  clipBtn.addEventListener('click', () => {
    if (!matchMedia('(pointer: coarse)').matches) return scegli('[data-file-any]');
    let menu = $('.clip-menu', root);
    if (menu) { menu.remove(); return; }
    menu = document.createElement('div');
    menu.className = 'clip-menu glass'; menu.setAttribute('role', 'menu');
    menu.innerHTML = `<button type="button" role="menuitem" data-clip-cam>${I.fotocamera}Scatta foto</button><button type="button" role="menuitem" data-clip-img>${I.image}Scegli dalla libreria</button><button type="button" role="menuitem" data-clip-pdf>${I.fileText}Scegli un PDF</button>`;
    form.before(menu);
    const via = ev => { if (!menu.contains(ev.target) && !clipBtn.contains(ev.target)) { menu.remove(); document.removeEventListener('pointerdown', via, true); } };
    setTimeout(() => document.addEventListener('pointerdown', via, true), 0);
    menu.addEventListener('click', ev => {
      const b = ev.target.closest('button'); if (!b) return;
      menu.remove(); document.removeEventListener('pointerdown', via, true);
      scegli(b.matches('[data-clip-cam]') ? '[data-file-cam]' : b.matches('[data-clip-img]') ? '[data-file-img]' : '[data-file-pdf]');
    });
  });
  // incolla: le immagini (e i PDF) degli appunti diventano allegati; il testo incollato resta testo
  ta.addEventListener('paste', e => {
    const files = [...(e.clipboardData?.files || [])];
    if (!files.length) return;
    e.preventDefault();
    aggiungiFile(files);
  });
  // trascinamento: la chat si illumina finché ci passi sopra con dei file
  let sopra = 0;
  const conFile = e => [...(e.dataTransfer?.types || [])].includes('Files');
  root.addEventListener('dragenter', e => { if (!conFile(e)) return; e.preventDefault(); sopra++; root.classList.add('drop-on'); });
  root.addEventListener('dragover', e => { if (!conFile(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  root.addEventListener('dragleave', e => { if (!conFile(e)) return; if (--sopra <= 0) { sopra = 0; root.classList.remove('drop-on'); } });
  root.addEventListener('drop', e => { if (!conFile(e)) return; e.preventDefault(); sopra = 0; root.classList.remove('drop-on'); aggiungiFile(e.dataTransfer.files); });
  extraEl.addEventListener('click', e => { if (e.target.closest('[data-att-x]')) { togliExtra(); ta.focus(); } });
  att?.addEventListener('click', () => att.setAttribute('aria-pressed', att.getAttribute('aria-pressed') !== 'true'));
  const voice = attachVoice($('[data-mic]', root), ta, root, placeholder);
  let busy = false, history = [], conv = null;
  // il modello di questa chat (solo finché è aperta), quello scelto per la prossima richiesta con un menu accanto a un pulsante,
  // e l'attività che la pagina ha segnato per il prossimo messaggio (Dispensa PDF, Suggerisci gli argomenti)
  let modello = '', proxima = null;
  const pick = {};
  const ricordaProxima = t => { proxima = t || null; };
  const titleEl = $('.conv-title span', root);
  // la conversazione aperta: nella barra, nella memoria della pagina (si riapre quella) e per i file «Creati dal tutor»
  const setConv = c => {
    conv = c ? { id: c.id, title: c.title || 'Conversazione', pinned: !!c.pinned } : null;
    titleEl.textContent = conv ? conv.title : 'Nuova conversazione';
    $('[data-conv-ren]', root).setAttribute('aria-disabled', String(!conv));
    aperte.set(scope, conv ? conv.id : '');
    if (courseId) { if (conv) convAperte[courseId] = conv.id; else delete convAperte[courseId]; }
    onConv(conv, history.length);
  };

  const scrollEnd = () => { box.scrollTop = box.scrollHeight; };
  // il testo della risposta senza il blocco delle azioni (la dispensa resta: è contenuto)
  const tools = (el, text) => {
    if (!saveCard || !String(text || '').trim()) return;
    el._raw = splitActions(text).clean;
    el.insertAdjacentHTML('beforeend', `<div class="msg-tools"><button type="button" class="msg-save" data-msg-save title="Il tutor propone titolo, essenza e tipo; tu controlli e salvi">${I.cards}<span>Salva come scheda</span></button></div>`);
  };
  // sotto la risposta, in piccolo: con quale modello e sforzo è stata scritta
  const etichetta = (el, m) => { if (m) el.insertAdjacentHTML('beforeend', `<div class="msg-model" title="Modello e sforzo usati per questa risposta">${esc(m)}</div>`); };
  const bubble = (role, text, cls = '', usato = '', att = null) => {
    const el = document.createElement('div');
    el.className = `msg ${role} ${cls}`;
    // un messaggio che non si riesce a disegnare si mostra come testo semplice: non ferma più il resto della chat
    try {
      if (role === 'assistant') { const r = assistantHTML(text, { courseId }); el.innerHTML = r.html; el._actions = r.actions; el._doc = r.doc; }
      else { userText(el, text); if (att?.length) { el.insertAdjacentHTML('beforeend', allegatiMsgHTML(att)); el._att = att; } }
    } catch (err) {
      console.warn('Messaggio mostrato come testo semplice:', err);
      el.innerHTML = `<div class="md"><p style="white-space:pre-wrap">${esc(text)}</p></div>`;
    }
    box.appendChild(el);
    if (role === 'assistant') {
      try { hydrate(el, { courseId }); } catch (err) { console.warn('Disegni del messaggio non riusciti:', err); }
      tools(el, text);
      etichetta(el, usato);
    }
    return el;
  };
  // selezionando una parte di una risposta compare «Salva come scheda» lì vicino
  if (saveCard) {
    root.classList.add('has-save');
    const sel = document.createElement('button');
    sel.type = 'button'; sel.className = 'sel-save'; sel.hidden = true;
    sel.innerHTML = `${I.cards}<span>Salva come scheda</span>`;
    root.appendChild(sel);
    const hide = () => { sel.hidden = true; };
    const check = () => {
      if (!root.isConnected) return;
      const s = getSelection(), txt = s && !s.isCollapsed ? s.toString().trim() : '';
      const node = txt.length > 2 && s.rangeCount ? s.getRangeAt(0).commonAncestorContainer : null;
      const msg = node && box.contains(node) ? (node.nodeType === 1 ? node : node.parentElement).closest('.msg.assistant') : null;
      if (!msg || !msg._raw) return hide();
      sel._txt = txt; sel._msg = msg; sel.hidden = false;
      const r = s.getRangeAt(0).getBoundingClientRect(), rr = root.getBoundingClientRect(), w = sel.offsetWidth, h = sel.offsetHeight;
      sel.style.left = `${Math.max(8, Math.min(rr.width - w - 8, r.left - rr.left + r.width / 2 - w / 2))}px`;
      sel.style.top = `${r.top - rr.top - h - 8 >= 4 ? r.top - rr.top - h - 8 : r.bottom - rr.top + 8}px`;
    };
    box.addEventListener('mouseup', () => setTimeout(check, 0));
    box.addEventListener('keyup', () => setTimeout(check, 0));
    document.addEventListener('selectionchange', debounce(check, 250));   // anche sul telefono (selezione col dito)
    box.addEventListener('scroll', hide, { passive: true });
    sel.addEventListener('pointerdown', e => e.preventDefault());       // il clic non toglie la selezione
    sel.addEventListener('click', () => { const t = sel._txt, raw = sel._msg?._raw || ''; hide(); getSelection()?.removeAllRanges(); saveCard({ text: t, context: raw }); });
  }
  const renderAll = () => {
    box.innerHTML = '';
    if (!history.length && empty) box.innerHTML = `<div class="empty">${empty}</div>`;
    history.forEach(h => bubble(h.role, h.content, '', h.model, h.attachments));
    scrollEnd();
    onHistory(history.length);
    onConv(conv, history.length);
  };
  // la dispensa: "Crea il PDF" / "Riprova", e il testo da leggere in chat preparato solo quando lo apri
  box.addEventListener('toggle', e => { const d = e.target; if (d.matches?.('details.doc-read') && d.open) fillDocRead(d, d.closest('.msg')?._doc, courseId); }, true);
  box.addEventListener('click', async e => {
    const it = e.target.closest('[data-att-id]'), am = it && e.target.closest('.msg')?._att?.find(x => x.id === it.dataset.attId);
    if (am && e.target.closest('[data-att-open]')) return apriAllegato(am);
    if (am && e.target.closest('[data-att-save]')) return salvaNeiMateriali(am, courseId);
    const msg = e.target.closest('.msg');
    if (msg?._raw && e.target.closest('[data-msg-save]')) return saveCard({ text: msg._raw });
    if (msg?._doc && e.target.closest('[data-doc-make]')) return makePdf(msg, courseId);
    if (!msg || !msg._actions) return;
    const one = e.target.closest('[data-apply]'), all = e.target.closest('[data-apply-all]');
    const run = async i => {
      const row = msg.querySelector(`.act[data-i="${i}"]`); if (row.classList.contains('done')) return;
      await applyAction(msg._actions[i], courseId);
      row.classList.add('done'); row.querySelector('button').outerHTML = `<span class="pill">${I.check.replace('<svg', '<svg width="12" height="12"')} Aggiunto</span>`;
    };
    try {
      if (one) { await run(+one.dataset.apply); toast('Aggiunto ✓'); }
      if (all) { for (let i = 0; i < msg._actions.length; i++) await run(i); all.remove(); toast('Tutto aggiunto ✓'); }
    } catch (err) { toast(err.message, 'err'); }
  });

  async function send(text, opts = {}) {
    voice.stop(true);
    const task = opts.task || proxima?.task || null;
    text = (text || '').trim(); if ((!text && !extra && !allegati.length) || busy) return;
    if (preparo) return toast('Aspetta: sto preparando gli allegati', 'err');
    // Ollama: solo con un modello che legge le immagini, e mai i PDF. Meglio dirlo prima che ignorarli in silenzio
    if (allegati.length && modelsCache?.provider === 'ollama') {
      if (allegati.some(a => a.pdf)) return toast('Ollama non legge i PDF: togli il PDF dagli allegati o usa un altro fornitore', 'err', { ms: 8000 });
      if (!modelsCache.ollama?.vision) return toast(`Il modello di Ollama «${modelsCache.ollama?.model || ''}» non legge le immagini: toglile, scegli un modello con la visione (es. llava) o usa un altro fornitore`, 'err', { ms: 9000 });
    }
    if (!text && allegati.length) text = allegati.length === 1 ? 'Guarda l\'allegato.' : 'Guarda gli allegati.';
    // gli allegati si caricano adesso: se qualcosa va storto il messaggio non parte e le anteprime restano
    let caricati = [];
    if (allegati.length) {
      busy = true; attEl.classList.add('sending');
      try { for (const a of allegati) caricati.push(await carica(scope, a)); }
      catch (err) { busy = false; attEl.classList.remove('sending'); return toast(`Allegato non caricato: ${err.message}`, 'err', { ms: 8000 }); }
      attEl.classList.remove('sending');
      allegati.forEach(a => a.url && URL.revokeObjectURL(a.url)); allegati = []; disegnaAllegati();
    }
    if (extra) {
      if (!text) text = extra.domanda;
      if (!text.includes(`<${extra.tag}>`)) text += '\n\n' + extra.testo;
      togliExtra();
    } else if (att && !att.hidden && att.getAttribute('aria-pressed') === 'true') {
      const a = allegato.testo();
      if (a && !text.includes('<laboratorio-codice>')) text += '\n\n' + a;
      att.setAttribute('aria-pressed', 'false');
    }
    busy = true; ta.value = ''; fitta(ta); proxima = null;
    // la scelta di questa richiesta (menu accanto a Dispensa PDF) vale più di quella della chat, e solo per una volta
    const scelta = (task && pick[task]) || modello; if (task) delete pick[task];
    aggiornaMenu();
    let usato = '';
    if (!history.length) box.innerHTML = '';
    history.push({ role: 'user', content: text, attachments: caricati }); bubble('user', text, '', '', caricati);
    const out = bubble('assistant', ''); out.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>'; scrollEnd();
    let acc = '', fine = false;
    // la risposta arrivata solo in parte (errore dell'AI a metà, connessione caduta): si vede quello che c'è, con una nota
    const parziale = nota => {
      const d = assistantHTML(acc, { courseId });
      out.innerHTML = d.html + `<div class="note msg-cut" style="margin-top:8px">⚠️ ${esc(nota)}</div>`;
      out._actions = d.actions; out._doc = d.doc;
      hydrate(out, { courseId }); tools(out, acc);
      etichetta(out, usato);
      history.push({ role: 'assistant', content: acc, model: usato });
      onHistory(history.length);
      onConv(conv, history.length);
    };
    // la prima domanda di una conversazione nuova: il server la crea e ne manda id e titolo
    const nata = ev => { if (ev.conversation_id && ev.conversation_id !== conv?.id) setConv({ id: ev.conversation_id, title: ev.title }); };
    try {
      const r = await fetch('/api/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scope, message: text, material_ids: getMaterials(), conversation_id: conv?.id || null, task, model: overrideOf(scelta), attachments: caricati.map(a => a.id) }) });
      if (!r.ok) { let j = {}; try { j = await r.json(); } catch { } throw new Error(j.error || 'Errore ' + r.status); }
      const reader = r.body.getReader(), dec = new TextDecoder(); let buf = '';
      for (; ;) {
        const { value, done } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let k;
        while ((k = buf.indexOf('\n\n')) >= 0) {
          const line = buf.slice(0, k).replace(/^data: /, ''); buf = buf.slice(k + 2);
          if (!line) continue;
          const ev = JSON.parse(line);
          if (ev.t === 'delta') { acc += ev.text; const near = box.scrollHeight - box.scrollTop - box.clientHeight < 80; out.innerHTML = assistantHTML(acc, { live: true, courseId }).html || out.innerHTML; if (near) scrollEnd(); }
          if (ev.model) usato = ev.model;
          if (ev.t === 'error') { nata(ev); throw new Error(ev.msg); }
          if (ev.t === 'done') { fine = true; nata(ev); if (ev.status) { S.ai = ev.status; changed('ai'); } }
        }
      }
      // finita senza «done»: la connessione si è chiusa prima della fine (server riavviato, rete caduta)
      if (!fine) { if (acc.trim()) parziale('Risposta interrotta: la connessione si è chiusa prima della fine. Puoi chiedere al tutor di continuare.'); else throw new Error('Risposta interrotta: la connessione si è chiusa prima della fine'); return; }
      const done = assistantHTML(acc, { courseId, fresh: true });
      out.innerHTML = done.html; out._actions = done.actions; out._doc = done.doc;
      hydrate(out, { courseId }); tools(out, acc); etichetta(out, usato);
      history.push({ role: 'assistant', content: acc, model: usato });
      onHistory(history.length);
      // la dispensa appena scritta (e chiusa: arrivata tutta) diventa subito un PDF tra i materiali dell'esame
      if (done.doc && done.doc.closed && courseId && out.querySelector('.doc-card[data-state="making"]')) makePdf(out, courseId);
    } catch (err) {
      if (acc.trim()) parziale(`Risposta interrotta: ${err.message}`);
      else { out.classList.add('err'); out.textContent = err.message; }
    } finally { busy = false; scrollEnd(); }
  }

  form.addEventListener('submit', e => { e.preventDefault(); send(ta.value); });
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(ta.value); } });
  ta.addEventListener('input', () => { fitta(ta); if (!ta.value.trim()) proxima = null; });
  fittaSempre(ta);
  root.addEventListener('click', e => { const c = e.target.closest('[data-chip]'); if (c) { const ch = chips[+c.dataset.chip]; ch.fill ? (ta.value = ch.prompt, ricordaProxima(ch.task && { task: ch.task }), ta.focus()) : send(ch.prompt, { task: ch.task }); } });
  root.addEventListener('change', e => { const t = e.target.closest('[data-task-sel]'); if (t) pick[t.dataset.taskSel] = t.value; });
  // i menu accanto ai pulsanti (Dispensa PDF): compaiono quando i modelli sono caricati, e non con Ollama (un solo modello)
  function aggiornaMenu() {
    root.querySelectorAll('[data-task-sel]').forEach(sel => {
      const o = taskOptionsHTML(sel.dataset.taskSel, pick[sel.dataset.taskSel] || '');
      sel.innerHTML = o; sel.hidden = !o;
    });
  }
  loadModels().then(aggiornaMenu);

  // apre una conversazione della cronologia: da qui in poi il tutor usa i suoi messaggi come contesto
  async function open(id) {
    if (busy) { toast('Aspetta la fine della risposta', 'err'); return false; }
    let c;
    try { c = await api(`ai/conversations/${encodeURIComponent(id)}`); }
    catch (err) { toast(err.message, 'err'); return false; }
    history = c.messages || []; modello = ''; proxima = null; setConv(c); renderAll(); voice.stop(true); syncModelUI();
    return true;
  }
  // «Nuova chat»: la chat si svuota, le altre conversazioni restano dove sono; la nuova nasce con la prima domanda
  function nuova() {
    if (busy) { toast('Aspetta la fine della risposta', 'err'); return false; }
    history = []; modello = ''; proxima = null; setConv(null); renderAll(); ta.focus(); syncModelUI();
    return true;
  }
  // all'apertura: la conversazione aperta per ultima in questa pagina, altrimenti quella usata per ultima
  async function reload() {
    const prima = aperte.get(scope);
    if (prima === '') { history = []; setConv(null); renderAll(); return; }
    try {
      if (prima && await open(prima)) return;
      const elenco = await api(`ai/conversations?scope=${encodeURIComponent(scope)}`);
      // l'ultima usata (non la fissata in cima): a parità di ora conta l'ultimo messaggio scritto
      const piu = (a, b) => (b.updated_at || '') > (a.updated_at || '') || ((b.updated_at || '') === (a.updated_at || '') && (b.last_msg || 0) > (a.last_msg || 0));
      const ultima = elenco.reduce((a, b) => (!a || piu(a, b) ? b : a), null);
      if (ultima && await open(ultima.id)) return;
    } catch { }
    history = []; setConv(null); renderAll();
  }
  reload();

  const ctl = {
    send, focus: () => ta.focus(), size: () => history.length, open, nuova, scope, aggiornaMenu,
    // il modello solo per questa chat ('' = quello delle impostazioni); torna al predefinito con una chat nuova
    modello: () => modello,
    setModello(v) {
      modello = v || '';
      syncModelUI();
      toast(modello ? `Solo per questa chat: ${modelsCache?.choices?.find(c => c.id === modello)?.label.split(' · ')[0] || modello}` : 'Modello: quello delle impostazioni');
    },
    conv: () => conv,
    // dopo una rinomina dalla cronologia (o un elemento rimesso dal cestino) la barra si aggiorna
    ritocca(c) { if (conv && c && c.id === conv.id) setConv({ ...conv, ...c }); },
    cronologia: () => openCronologia(ctl),
    // il pulsante «Allega il codice» c'è solo con il Laboratorio codice acceso (si chiama a ogni ridisegno della pagina)
    allegato() { if (att) { att.hidden = !allegato.visibile(); if (att.hidden) att.setAttribute('aria-pressed', 'false'); } },
    // allega al prossimo messaggio un testo (es. la scena del Laboratorio fisica): { tag, testo, etichetta, domanda }
    // (domanda: quella che si manda se premi Invia senza scrivere niente)
    allega({ tag, testo, etichetta, domanda = 'Spiegami che cosa succede in questa scena e perché.' }) {
      extra = { tag, testo, domanda };
      extraEl.hidden = false;
      extraEl.innerHTML = `${ICONA_FIS}<span><b>Allegata la scena</b> ${esc(etichetta || '')}</span><button type="button" class="x-btn" data-att-x title="Non allegarla" aria-label="Non allegare la scena">${I.x}</button>`;
      ta.placeholder = 'La tua domanda sulla scena…';
      ta.focus();
    },
    // scrive una richiesta nel campo senza inviarla, così la completi tu
    fill(text, task) { ta.value = text; ricordaProxima(task && { task }); ta.focus(); ta.setSelectionRange(text.length, text.length); ta.dispatchEvent(new Event('input')); },
  };
  chatAperte.set(scope, ctl);
  root.addEventListener('click', e => {
    if (e.target.closest('[data-conv-hist]')) openCronologia(ctl);
    else if (e.target.closest('[data-conv-new]')) nuova();
    else if (e.target.closest('[data-conv-ren]') && conv) rinomina(titleEl, conv, c => ctl.ritocca(c));
  });
  $('[data-conv-ren]', root).addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-conv-ren]') && conv) { e.preventDefault(); rinomina(titleEl, conv, c => ctl.ritocca(c)); } });
  return ctl;
}

// ---------- cronologia delle conversazioni ----------
const aperte = new Map();   // scope → id della conversazione aperta in questa pagina ('' = una chat nuova)

// il titolo diventa un campo: Invio (o uscendo dal campo) salva, Esc lascia com'era
function rinomina(span, c, fatto) {
  if (span.querySelector('input')) return;
  const vecchio = span.textContent;
  span.innerHTML = '<input class="in conv-in" maxlength="120" aria-label="Titolo della conversazione">';
  const inp = span.firstChild;
  inp.value = c.title || vecchio;
  inp.addEventListener('click', e => e.stopPropagation());
  inp.focus(); inp.select();
  let chiuso = false;
  const fine = async salva => {
    if (chiuso) return; chiuso = true;
    const t = inp.value.replace(/\s+/g, ' ').trim();
    span.textContent = vecchio;
    if (!salva || !t || t === c.title) return;
    try { const r = await api(`ai/conversations/${encodeURIComponent(c.id)}`, { method: 'PUT', body: { title: t } }); span.textContent = r.title; fatto?.(r); }
    catch (err) { toast(err.message, 'err'); }
  };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); fine(true); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fine(false); } });
  inp.addEventListener('blur', () => fine(true));
}

// «oggi, 14:05», «ieri, 9:30», «3 dic», «3 dic 2025»
function quando(ts) {
  if (!ts) return '';
  const d = ts.slice(0, 10), ora = ts.slice(11, 16), ieri = new Date(Date.now() - 86400000);
  const ieriIso = `${ieri.getFullYear()}-${String(ieri.getMonth() + 1).padStart(2, '0')}-${String(ieri.getDate()).padStart(2, '0')}`;
  if (d === today()) return `oggi, ${ora}`;
  if (d === ieriIso) return `ieri, ${ora}`;
  return fmtShort(d) + (d.slice(0, 4) !== today().slice(0, 4) ? ` ${d.slice(0, 4)}` : '');
}

// il testo trovato dalla ricerca, evidenziato (tutto il resto passa da esc)
function evidenzia(testo, q) {
  if (!q) return esc(testo);
  const low = testo.toLowerCase(), k = q.toLowerCase();
  let out = '', i = 0, j;
  while ((j = low.indexOf(k, i)) >= 0) { out += esc(testo.slice(i, j)) + `<mark>${esc(testo.slice(j, j + k.length))}</mark>`; i = j + k.length; }
  return out + esc(testo.slice(i));
}

// L'elenco delle conversazioni di una chat (tutor di un esame o assistente): dalla più recente, fissate in cima;
// ricerca nel testo, rinomina, fissa, elimina (va nel cestino, con «Annulla»). Sul telefono si apre dal basso
export function openCronologia(ctl) {
  const corso = ctl.scope.startsWith('course:') ? S.courses.find(c => c.id === ctl.scope.slice(7)) : null;
  const titolo = corso ? `Cronologia · ${esc(corso.name)}` : 'Cronologia · Assistente AI';
  const corpo = `<div class="cr"><div class="cr-top"><label class="cr-search">${I.search}<input class="in" type="search" data-cr-q placeholder="Cerca nelle conversazioni…" aria-label="Cerca nelle conversazioni"></label>
    <button type="button" class="btn accent sm" data-cr-new>${I.plus} Nuova chat</button></div><div class="cr-list" data-cr-list aria-live="polite"><div class="cr-empty">Carico…</div></div></div>`;
  let el, close;
  if (matchMedia('(max-width: 640px)').matches) {
    const wrap = document.createElement('div');
    wrap.className = 'wsheet-wrap cr-sheet';
    wrap.innerHTML = `<div class="wsheet glass" role="dialog" aria-modal="true" aria-label="Cronologia"><div class="wsheet-grab"></div>
      <div class="wsheet-in"><div class="wsheet-h"><span></span><b>${titolo}</b><button type="button" class="x-btn" data-close aria-label="Chiudi">${I.x}</button></div>${corpo}</div></div>`;
    document.body.appendChild(wrap);
    let chiuso = false;
    const onKey = e => { if (e.key === 'Escape' && !e.defaultPrevented) close(); };
    close = () => { if (chiuso) return; chiuso = true; document.removeEventListener('keydown', onKey); wrap.classList.add('out'); setTimeout(() => wrap.remove(), 260); };
    wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(); });
    wrap.addEventListener('click', e => { if (e.target.closest('[data-close]')) close(); });
    document.addEventListener('keydown', onKey);
    el = wrap;
  } else {
    const m = modal({ title: titolo, body: corpo });
    el = m.el; close = m.close;
    el.querySelector('.modal').classList.add('cr-modal');
  }
  const list = $('[data-cr-list]', el), qIn = $('[data-cr-q]', el);
  let righe = [], q = '';
  const riga = c => {
    const on = ctl.conv()?.id === c.id, n = c.messages || 0;
    return `<div class="cr-row${on ? ' on' : ''}${c.pinned ? ' pin' : ''}" data-cr-id="${esc(c.id)}">
      <div class="cr-open" role="button" tabindex="0" data-cr-open title="Apri questa conversazione">
        <span class="cr-t">${c.pinned ? `<i class="cr-pin" aria-label="Fissata">${I.puntina}</i>` : ''}<b>${evidenzia(c.title || 'Conversazione', q)}</b></span>
        <small>${quando(c.updated_at)} · ${n} messagg${n === 1 ? 'io' : 'i'}${on ? ' · <span class="cr-now">aperta</span>' : ''}</small>
        ${c.snippet ? `<span class="cr-snip">${evidenzia(c.snippet, q)}</span>` : ''}</div>
      <span class="cr-acts"><button type="button" class="icon-btn xs" data-cr-ren title="Rinomina" aria-label="Rinomina">${I.edit}</button>
        <button type="button" class="icon-btn xs${c.pinned ? ' on' : ''}" data-cr-pin title="${c.pinned ? 'Togli da in cima' : 'Fissa in cima'}" aria-pressed="${c.pinned}" aria-label="Fissa in cima">${I.puntina}</button>
        <button type="button" class="icon-btn xs" data-cr-del title="Elimina (va nel cestino)" aria-label="Elimina">${I.trash}</button></span></div>`;
  };
  const disegna = () => {
    list.innerHTML = righe.length ? righe.map(riga).join('')
      : `<div class="cr-empty">${q ? `Nessuna conversazione contiene «${esc(q)}».` : 'Ancora nessuna conversazione: la prima nasce con la tua prima domanda.'}</div>`;
  };
  let giro = 0;
  const carica = async () => {
    const mio = ++giro;
    try {
      const r = await api(`ai/conversations?scope=${encodeURIComponent(ctl.scope)}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
      if (mio !== giro || !el.isConnected) return;
      righe = r; disegna();
    } catch (err) { if (mio === giro) list.innerHTML = `<div class="cr-empty">${esc(err.message)}</div>`; }
  };
  // la riga si apre anche da tastiera (Invio o spazio sulla riga, non mentre la rinomini)
  list.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-cr-open]')) { e.preventDefault(); e.target.click(); } });
  qIn.addEventListener('input', debounce(() => { q = qIn.value.replace(/\s+/g, ' ').trim(); carica(); }, 250));
  el.addEventListener('click', async e => {
    if (e.target.closest('[data-cr-new]')) { if (ctl.nuova()) close(); return; }
    const row = e.target.closest('[data-cr-id]'); if (!row) return;
    const c = righe.find(x => x.id === row.dataset.crId); if (!c) return;
    if (e.target.closest('[data-cr-ren]')) return rinomina($('.cr-t b', row), c, r => { c.title = r.title; ctl.ritocca(r); });
    if (e.target.closest('[data-cr-pin]')) {
      try { const r = await api(`ai/conversations/${encodeURIComponent(c.id)}`, { method: 'PUT', body: { pinned: !c.pinned } }); ctl.ritocca(r); carica(); }
      catch (err) { toast(err.message, 'err'); }
      return;
    }
    if (e.target.closest('[data-cr-del]')) {
      const eraAperta = ctl.conv()?.id === c.id;
      try {
        const r = await api(`ai/conversations/${encodeURIComponent(c.id)}`, { method: 'DELETE' });
        if (eraAperta) ctl.nuova();
        carica();
        toast(`«${c.title}» è nel cestino`, '', {
          action: 'Annulla', onAction: async () => {
            await api(`trash/${r.trash_id}/restore`, { method: 'POST' });
            if (eraAperta && !ctl.conv()) await ctl.open(c.id);
            if (el.isConnected) carica();
          },
        });
      } catch (err) { toast(err.message, 'err'); }
      return;
    }
    if (e.target.closest('[data-cr-open]') && !e.target.closest('input')) { if (await ctl.open(c.id)) close(); }
  });
  carica();
  if (!matchMedia('(pointer: coarse)').matches) setTimeout(() => qIn.focus(), 60);
}

// apre il pannello dell'assistente e invia subito una richiesta
export function askAssistant(prompt) {
  toggleDrawer(true);
  setTimeout(() => chat?.send(prompt), 380);
}

// ---------- pannello assistente globale ----------
let chat = null;
export function usageHTML() {
  const u = S.ai?.plan_usage;
  if (S.ai?.provider !== 'claude_code') return '';
  if (!u || !u.windows || !Object.keys(u.windows).length) return `<div class="usage"><span class="muted">L'uso del piano Pro compare dopo il primo messaggio.</span></div>`;
  const names = { five_hour: 'Limite 5 ore', seven_day: 'Limite settimanale', seven_day_opus: 'Settimanale Opus', seven_day_sonnet: 'Settimanale Sonnet' };
  return `<div class="usage">${Object.entries(u.windows).map(([k, w]) => {
    const reset = w.resets_at ? new Date(w.resets_at * 1000) : null;
    const when = reset ? (reset - Date.now() < 86400000 ? reset.toTimeString().slice(0, 5) : `${reset.getDate()}/${reset.getMonth() + 1}`) : '';
    return `<div class="row" style="justify-content:space-between"><b>${names[k] || k}</b><span>${w.pct ?? '?'}%${when ? ` · reset ${when}` : ''}</span></div><div class="bar"><i style="width:${Math.min(100, w.pct || 0)}%"></i></div>`;
  }).join('')}</div>`;
}

export function renderDrawerMeta() {
  const d = $('#drawer'); if (!d) return;
  $('.dr-h .meta', d).innerHTML = `<span class="dot" style="background:var(--good)"></span>${modelSelectHTML('global')}`;
  $('#usage-slot').innerHTML = usageHTML();
}

export function initDrawer() {
  const d = $('#drawer');
  d.innerHTML = `<div class="dr-h"><div class="orb" style="width:34px;height:34px"></div><div><h3>Assistente AI</h3><div class="meta"></div></div>
    <div class="right"><button class="icon-btn sm" data-close-drawer title="Chiudi">${I.x}</button></div></div>
    <div id="usage-slot"></div><div id="drawer-chat" style="flex:1;min-height:0;display:flex"></div>`;
  chat = createChat($('#drawer-chat'), {
    scope: 'global', placeholder: 'Chiedi, pianifica, organizza…',
    empty: '<b>Ciao! Sono il tuo assistente.</b>Conosco la tua agenda, le attività, gli obiettivi e i corsi. Posso organizzarti la giornata o creare eventi per te.',
    chips: [
      { label: 'Organizza la mia giornata', prompt: 'Guarda la mia agenda e le attività di oggi e proponimi un programma realistico per la giornata, con blocchi orari.' },
      { label: 'Cosa ho domani?', prompt: 'Cosa ho in programma domani? Fammi un riepilogo e dimmi come prepararmi.' },
      { label: 'Priorità', prompt: 'Aiutami a dare priorità alle mie attività aperte: cosa faccio per primo e perché?' },
      { label: 'Piano esame', prompt: 'Guarda i miei corsi e il prossimo esame: proponimi un piano di studio con sessioni in agenda fino alla data dell\'esame.' },
      { label: 'Riepilogo settimana', prompt: 'Fammi un riepilogo della mia settimana: impegni, scadenze e momenti liberi.' },
    ],
  });
  d.addEventListener('click', async e => {
    if (e.target.closest('[data-close-drawer]')) toggleDrawer(false);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && d.classList.contains('open') && !document.querySelector('.modal-wrap')) toggleDrawer(false); });
  renderDrawerMeta();
  loadModels().then(() => changed('ai'));
}

export function toggleDrawer(force) {
  const d = $('#drawer');
  const open = force ?? !d.classList.contains('open');
  d.classList.toggle('open', open);
  if (open) { renderDrawerMeta(); loadModels(true).then(renderDrawerMeta); setTimeout(() => chat?.focus(), 300); }
}

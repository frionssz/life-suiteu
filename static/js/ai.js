// ============ AI: chat riutilizzabile + pannello assistente ============
import { S, api, db, changed, saveSettings } from './store.js';
import { $, esc, I, md, toast, today, fmtShort } from './util.js';
import { hydrate } from './visual.js';
import { splitDoc, docHTML, makePdf, fillDocRead } from './dispensa.js';

export const PROVIDER_LABEL = { claude_code: 'Claude Code · piano Pro', anthropic: 'API Anthropic', ollama: 'Ollama (locale)' };
const ACT_RE = /```azioni\s*([\s\S]*?)```/;

export function splitActions(text) {
  const m = text.match(ACT_RE);
  let actions = [];
  if (m) { try { const j = JSON.parse(m[1]); actions = Array.isArray(j) ? j : [j]; } catch { } }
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
const FIELD = { claude_code: 'claude_code_model', anthropic: 'api_model', ollama: 'ollama_model' };
let modelsCache = null;

export async function loadModels(force = false) {
  if (!modelsCache || force) { try { modelsCache = await api('ai/models'); } catch { modelsCache = { groups: [] }; } }
  return modelsCache;
}

export function modelSelectHTML() {
  const groups = modelsCache?.groups;
  if (!groups) return `<select class="model-sel" data-model-sel disabled><option>Carico i modelli…</option></select>`;
  const a = S.settings?.ai || {}, cur = `${a.provider}|${a[FIELD[a.provider]] || ''}`;
  let opts = groups.map(g => `<optgroup label="${esc(g.label)}">${g.models.map(m => `<option value="${g.provider}|${esc(m.id)}" ${`${g.provider}|${m.id}` === cur ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}</optgroup>`).join('');
  if (!groups.some(g => g.models.some(m => `${g.provider}|${m.id}` === cur))) opts = `<option value="" selected>${esc(PROVIDER_LABEL[a.provider] || 'AI')} · ${esc(a[FIELD[a.provider]] || '')}</option>` + opts;
  return `<select class="model-sel" data-model-sel title="Scegli il modello AI">${opts}</select>`;
}

async function onModelChange(sel) {
  if (!sel.value) return;
  const [provider, model] = sel.value.split('|');
  const label = sel.selectedOptions[0]?.textContent || model;
  await saveSettings({ ai: { provider, [FIELD[provider]]: model } });
  S.ai = await api('ai/status'); changed('ai');
  toast(`Modello: ${PROVIDER_LABEL[provider]} · ${label.split(' · ')[0]}`);
}
document.addEventListener('change', e => { if (e.target.matches('[data-model-sel]')) onModelChange(e.target); });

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
  return `<div class="actions-box">${actions.map((a, i) => `<div class="act" data-i="${i}"><div class="grow"><span class="k">${KIND[a.type] || a.type}</span><b>${esc(a.title || '')}</b><small class="muted">${esc(actionDesc(a))}</small></div>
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

function attachVoice(btn, ta, root, placeholder) {
  let rec = null, base = '', finals = '';
  const autosize = () => { ta.style.height = ''; ta.style.height = Math.min(180, ta.scrollHeight) + 'px'; };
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
export function createChat(root, { scope, chips = [], placeholder = 'Scrivi un messaggio…', getMaterials = () => [], courseId = null, empty = '', onHistory = () => {} }) {
  root.classList.add('chat');
  root.innerHTML = `<div class="msgs"></div>${chips.length ? `<div class="chips">${chips.map((c, i) => `<button data-chip="${i}">${esc(c.label)}</button>`).join('')}</div>` : ''}
    <form class="composer"><textarea class="in" rows="1" placeholder="${esc(placeholder)}"></textarea>
      <button type="button" class="icon-btn mic ${SpeechRec && window.isSecureContext ? '' : 'unavailable'}" data-mic title="Parla: detta il messaggio">${I.mic}</button>
      <button class="icon-btn ai" title="Invia">${I.send}</button></form>`;
  const box = $('.msgs', root), ta = $('textarea', root), form = $('form', root);
  const voice = attachVoice($('[data-mic]', root), ta, root, placeholder);
  let busy = false, history = [];

  const scrollEnd = () => { box.scrollTop = box.scrollHeight; };
  const bubble = (role, text, cls = '') => {
    const el = document.createElement('div');
    el.className = `msg ${role} ${cls}`;
    if (role === 'assistant') { const r = assistantHTML(text, { courseId }); el.innerHTML = r.html; el._actions = r.actions; el._doc = r.doc; }
    else el.textContent = text;
    box.appendChild(el);
    if (role === 'assistant') hydrate(el, { courseId });
    return el;
  };
  const renderAll = () => {
    box.innerHTML = '';
    if (!history.length && empty) box.innerHTML = `<div class="empty">${empty}</div>`;
    history.forEach(h => bubble(h.role, h.content));
    scrollEnd();
    onHistory(history.length);
  };
  // la dispensa: "Crea il PDF" / "Riprova", e il testo da leggere in chat preparato solo quando lo apri
  box.addEventListener('toggle', e => { const d = e.target; if (d.matches?.('details.doc-read') && d.open) fillDocRead(d, d.closest('.msg')?._doc, courseId); }, true);
  box.addEventListener('click', async e => {
    const msg = e.target.closest('.msg');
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

  async function send(text) {
    voice.stop(true);
    text = (text || '').trim(); if (!text || busy) return;
    busy = true; ta.value = ''; ta.style.height = '';
    if (!history.length) box.innerHTML = '';
    history.push({ role: 'user', content: text }); bubble('user', text);
    const out = bubble('assistant', ''); out.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>'; scrollEnd();
    let acc = '';
    try {
      const r = await fetch('/api/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scope, message: text, material_ids: getMaterials() }) });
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
          if (ev.t === 'error') throw new Error(ev.msg);
          if (ev.t === 'done' && ev.status) { S.ai = ev.status; changed('ai'); }
        }
      }
      const done = assistantHTML(acc, { courseId, fresh: true });
      out.innerHTML = done.html; out._actions = done.actions; out._doc = done.doc;
      hydrate(out, { courseId });
      history.push({ role: 'assistant', content: acc });
      onHistory(history.length);
      // la dispensa appena scritta diventa subito un PDF tra i materiali dell'esame
      if (done.doc && courseId && out.querySelector('.doc-card[data-state="making"]')) makePdf(out, courseId);
    } catch (err) {
      out.classList.add('err'); out.textContent = err.message;
    } finally { busy = false; scrollEnd(); }
  }

  form.addEventListener('submit', e => { e.preventDefault(); send(ta.value); });
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(ta.value); } });
  ta.addEventListener('input', () => { ta.style.height = ''; ta.style.height = Math.min(180, ta.scrollHeight) + 'px'; });
  root.addEventListener('click', e => { const c = e.target.closest('[data-chip]'); if (c) { const ch = chips[+c.dataset.chip]; ch.fill ? (ta.value = ch.prompt, ta.focus()) : send(ch.prompt); } });

  const reload = async () => { try { history = await api(`ai/history?scope=${encodeURIComponent(scope)}`); } catch { history = []; } renderAll(); };
  reload();

  return {
    send, focus: () => ta.focus(), size: () => history.length,
    // scrive una richiesta nel campo senza inviarla, così la completi tu
    fill(text) { ta.value = text; ta.focus(); ta.setSelectionRange(text.length, text.length); ta.dispatchEvent(new Event('input')); },
    // la conversazione precedente non si perde: va nel cestino e si può riavere con "Annulla"
    async clear() {
      const r = await api(`ai/history?scope=${encodeURIComponent(scope)}`, { method: 'DELETE' });
      history = []; renderAll();
      if (r.trash_id) toast('Nuova conversazione · la precedente è nel cestino', '', {
        action: 'Annulla', onAction: async () => { await api(`trash/${r.trash_id}/restore`, { method: 'POST' }); reload(); },
      });
    },
  };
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
  $('.dr-h .meta', d).innerHTML = `<span class="dot" style="background:var(--good)"></span>${modelSelectHTML()}`;
  $('#usage-slot').innerHTML = usageHTML();
}

export function initDrawer() {
  const d = $('#drawer');
  d.innerHTML = `<div class="dr-h"><div class="orb" style="width:34px;height:34px"></div><div><h3>Assistente AI</h3><div class="meta"></div></div>
    <div class="right"><button class="icon-btn sm" data-clear title="Nuova conversazione">${I.refresh}</button><button class="icon-btn sm" data-close-drawer title="Chiudi">${I.x}</button></div></div>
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
    if (e.target.closest('[data-clear]')) chat.clear();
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

// ============ AI: chat riutilizzabile + pannello assistente ============
import { S, api, db, changed, onChange, saveSettings, convAperte, dispositivo, catColor } from './store.js';
import { $, esc, I, md, toast, today, fmtShort, parse, debounce, modal, confirmBox } from './util.js';
import { eliminaEventi } from './selezione.js';
import { offertaIndiciHTML, montaOffertaIndici } from './indici.js';
import { hydrate, releasePlots } from './visual.js';
import { splitDoc, docHTML, makePdf, fillDocRead } from './dispensa.js';
import { MAX_ALLEGATI, prepara, carica, anteprimeHTML, allegatiMsgHTML, apriAllegato, salvaNeiMateriali } from './allegati.js';

export const PROVIDER_LABEL = { claude_code: 'Claude Code · piano Pro', anthropic: 'API Anthropic', ollama: 'Ollama (locale)', gemini: 'Google Gemini' };
const RIDISEGNO_MS = 100;   // la risposta in arrivo si ridisegna al massimo ogni tanto (A8)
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

// Il blocco ```elimina: l'AI indica solo i CRITERI (esame, titolo, periodo, categoria), mai gli id e mai un'eliminazione.
// L'app cerca gli eventi e mostra una scheda con le spunte; si elimina solo con il clic dell'utente (vedi eliminazioniHTML).
const ELIM_RE = /```elimina\s*([\s\S]*?)```/g;
const MAX_SCHEDE_ELIM = 3;
function criteriElimina(testo) {
  let j;
  try { j = JSON.parse(testo); } catch {
    const m = testo.match(/\{[\s\S]*\}/);        // i modelli piccoli scrivono a volte una frase intorno al JSON
    try { j = m && JSON.parse(m[0]); } catch { return []; }
  }
  return (Array.isArray(j) ? j : [j]).filter(x => x && typeof x === 'object' && !Array.isArray(x)).slice(0, MAX_SCHEDE_ELIM).map(x => {
    const c = {};
    for (const [k, v] of Object.entries(x).slice(0, 12)) if (typeof v === 'string' || typeof v === 'number') c[k] = String(v).slice(0, 200);
    return c;
  }).filter(c => Object.keys(c).length);
}

export function splitActions(text) {
  const m = text.match(ACT_RE);
  let actions = [];
  if (m) { try { const j = JSON.parse(m[1]); actions = (Array.isArray(j) ? j : [j]).map(cleanAction).filter(Boolean); } catch { } }
  const elim = [...text.matchAll(ELIM_RE)].flatMap(x => criteriElimina(x[1])).slice(0, MAX_SCHEDE_ELIM);
  let clean = text.replace(ACT_RE, '').replace(ELIM_RE, '').trim();
  for (const tag of ['```azioni', '```elimina']) {   // blocco ancora in arrivo durante lo streaming
    const open = clean.indexOf(tag);
    if (open >= 0) clean = clean.slice(0, open).trim();
  }
  return { clean, actions, elim };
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
// Ogni attività ha il suo fornitore e il suo modello (Impostazioni → Intelligenza artificiale → Modello per attività):
// Claude Code, API Anthropic o un modello di Ollama. I menu qui sotto non toccano le impostazioni: quello della chat vale
// solo per la conversazione aperta («solo per questa chat»), quello accanto a Dispensa PDF e ai quiz solo per quella
// richiesta. Il valore di un'opzione è «fornitore|modello» (es. «claude_code|opus», «ollama|qwen3.5:9b»)
let modelsCache = null;
const chatAperte = new Map();   // scope → la chat aperta: i menu fuori dalla chat (barra del tutor, intestazione) la ritrovano da qui
export const taskOfScope = scope => (scope === 'global' ? 'assistente' : 'tutor');

export async function loadModels(force = false) {
  if (!modelsCache || force) { try { modelsCache = await api('ai/models'); } catch { modelsCache = { provider: null, groups: [], choices: [], tasks: [] }; } }
  return modelsCache;
}

// le opzioni dei gruppi (Claude Code, API Anthropic se c'è la chiave, Ollama, Gemini se c'è la sua chiave): quelle non
// disponibili restano visibili ma spente, e se Ollama è spento (o Gemini non risponde) il gruppo lo dice. extra: un valore
// scelto che non è più nell'elenco (resta, segnato)
export function gruppiHTML(sel = '', extra = true) {
  const m = modelsCache; if (!m?.groups) return '';
  let trovato = !sel;
  const h = m.groups.filter(g => g.provider !== 'anthropic' || g.available).map(g => {
    const opts = g.choices.map(c => { const v = `${g.provider}|${c.id}`; if (v === sel) trovato = true; return `<option value="${esc(v)}" ${v === sel ? 'selected' : ''} ${g.available ? '' : 'disabled'}>${esc(g.provider === 'ollama' ? `${c.label} · locale` : c.label)}</option>`; }).join('');
    const vuoto = g.provider === 'ollama' && !g.available ? '<option disabled>Ollama non risponde: avvialo</option>' : g.provider === 'ollama' && !g.choices.length ? '<option disabled>Nessun modello: scaricane uno con ollama pull</option>'
      : g.provider === 'gemini' && !g.available ? `<option disabled>${esc(m.gemini?.errore || 'Gemini non risponde')}</option>` : '';
    // Gemini senza chiave: una voce che apre il primo collegamento guidato (vedi sotto, «scegliere Gemini»)
    if (g.provider === 'gemini' && !m.gemini?.has_key) return `<optgroup label="${esc(g.label)}"><option value="gemini|">Collega Gemini con la tua chiave…</option></optgroup>`;
    return `<optgroup label="${esc(g.label)}${g.available || g.provider === 'ollama' || g.provider === 'gemini' ? '' : ' · non trovato'}">${opts}${vuoto}</optgroup>`;
  }).join('');
  return h + (!trovato && extra ? `<option value="${esc(sel)}" selected>${esc(nomeScelta(sel))} (non trovato)</option>` : '');
}
// «ollama|qwen3.5:9b» → «Qwen 3.5 9B (locale)», «claude_code|opus» → «Opus»
export function nomeScelta(v) {
  const [p, ...r] = String(v || '').split('|'), id = r.join('|');
  const c = modelsCache?.groups?.find(g => g.provider === p)?.choices.find(x => x.id === id);
  return p === 'ollama' ? `${c?.label || id} (locale)` : (c?.label.split(' · ')[0] || id);
}

// le opzioni di un menu: «Predefinito · Sonnet · medio» (quello delle impostazioni) e i modelli di tutti i fornitori
export function taskOptionsHTML(task, sel = '') {
  const m = modelsCache;
  if (!m?.groups) return '';
  const t = (m.tasks || []).find(x => x.id === task);
  return `<option value="">Predefinito · ${esc(t?.label_now || '')}</option>` + gruppiHTML(sel);
}
export const overrideOf = v => {
  if (!v) return null;
  const [p, ...r] = v.split('|');
  return r.length ? { provider: p, model: r.join('|') } : { model: v };
};
// fornitore e modello che userà una richiesta: la scelta al volo, altrimenti quella dell'attività
export function sceltaEffettiva(task, v) {
  const o = overrideOf(v), t = (modelsCache?.tasks || []).find(x => x.id === task);
  if (o?.provider) return o;
  return t ? { provider: t.provider, model: t.model } : null;
}
export function capacitaLocale(model) {
  return modelsCache?.groups?.find(g => g.provider === 'ollama')?.choices.find(c => c.id === model) || null;
}

// l'indicatore nel pannello del tutor e dell'assistente: «Claude», «Locale» (la chat usa un modello locale) oppure, dopo un
// fallimento di Claude, «Locale (offline)» / «Locale (limite)»… con «Riprova Claude» (S.ai.pausa e S.ai.riserva da ai.status)
const TIPO_PAUSA = { rete: 'offline', limite: 'limite', servizio: 'servizio', login: 'login', assente: 'Claude assente', chiave: 'chiave' };
// con Gemini l'avviso sulla privacy resta visibile accanto al fornitore (tolto con «La mia chiave è del piano a pagamento»)
const PRIVACY_GEMINI = 'Con il piano gratuito Google può usare quello che mandi a Gemini (domande, appunti, allegati, materiali) per migliorare i suoi prodotti. Non mandare materiali personali o riservati.';
export function statoAIHTML(scope = 'global') {
  const sc = sceltaEffettiva(taskOfScope(scope), chatAperte.get(scope)?.modello() || '');
  if (!sc) return '';
  if (sc.provider === 'ollama') return `<span class="ai-stato loc" title="Questa chat usa un modello locale di Ollama">Locale</span>`;
  const gem = sc.provider === 'gemini', nome = gem ? 'Gemini' : 'Claude';
  const p = S.ai?.pausa?.[sc.provider];
  if (!p) return gem
    ? `<span class="ai-stato gem" title="${esc(S.ai?.gemini_pagamento ? 'Questa chat usa Google Gemini con la tua chiave API (piano a pagamento)' : `Questa chat usa Google Gemini con la tua chiave API. ${PRIVACY_GEMINI}`)}">${S.ai?.gemini_pagamento ? 'Gemini' : 'Gemini · piano gratuito'}</span>`
    : `<span class="ai-stato ok" title="Le risposte arrivano da Claude">Claude</span>`;
  const ora = new Date(p.fino * 1000).toTimeString().slice(0, 5), rp = `<button type="button" class="ai-riprova" data-riprova-claude title="Prova di nuovo ${nome} alla prossima domanda">Riprova ${nome}</button>`;
  const ris = S.ai?.riserva;
  if (ris) return `<span class="ai-stato warn" title="${nome} non era disponibile (${esc(p.motivo)}): fino alle ${ora} risponde ${esc(ris.label)}">${ris.provider === 'gemini' ? 'Gemini' : 'Locale'} (${esc(TIPO_PAUSA[p.tipo] || p.tipo)})</span>${rp}`;
  return `<span class="ai-stato bad" title="${nome} non era disponibile (${esc(p.motivo)}). Puoi scegliere un modello di riserva in Impostazioni → Intelligenza artificiale">${nome} non disponibile</span>${rp}`;
}
// lo stato dell'AI cambia dopo ogni risposta (done ed error portano ai.status) e con «Riprova Claude»: gli indicatori si ridisegnano
onChange(w => { if (w === 'ai' || w === 'all') document.querySelectorAll('[data-ai-stato]').forEach(el => { el.innerHTML = statoAIHTML(el.dataset.aiStato); }); });
document.addEventListener('click', async e => {
  if (!e.target.closest?.('[data-riprova-claude]')) return;
  try { S.ai = await api('ai/riprova', { method: 'POST' }); changed('ai'); toast('Alla prossima domanda riprovo Claude'); }
  catch (err) { toast(err.message, 'err'); }
});

// il ragionamento di un modello locale: un riquadro chiuso di base sopra la risposta, che non entra nel testo
export function pensieroHTML(p, { live = false, aperto = false } = {}) {
  const t = String(p || '').trim();
  if (!t) return '';
  return `<details class="msg-think"${aperto ? ' open' : ''}><summary>${live ? 'Sta ragionando…' : 'Ragionamento'}</summary><div class="msg-think-t">${esc(t)}</div></details>`;
}

export function modelSelectHTML(scope = 'global') {
  const m = modelsCache;
  if (!m) return `<select class="model-sel" data-model-sel disabled><option>Carico i modelli…</option></select>`;
  return `<span class="ai-stato-box" data-ai-stato="${esc(scope)}">${statoAIHTML(scope)}</span><select class="model-sel" data-model-sel data-model-scope="${esc(scope)}" title="Cambia il modello solo per questa chat: le impostazioni non cambiano" aria-label="Modello solo per questa chat">${taskOptionsHTML(taskOfScope(scope), chatAperte.get(scope)?.modello() || '')}</select><small class="model-note">solo per questa chat</small>`;
}

// ridisegna le opzioni dei menu (dopo aver cambiato le impostazioni, il modello della chat o la chat)
export function syncModelUI() {
  document.querySelectorAll('[data-model-sel][data-model-scope]').forEach(sel => { const sc = sel.dataset.modelScope; sel.innerHTML = taskOptionsHTML(taskOfScope(sc), chatAperte.get(sc)?.modello() || ''); });
  document.querySelectorAll('[data-ai-stato]').forEach(el => { el.innerHTML = statoAIHTML(el.dataset.aiStato); });
  chatAperte.forEach(c => c.aggiornaMenu());
}

// Scegliere Gemini da un menu qualsiasi (riga del «Modello per attività», chat, Dispensa PDF, quiz, riserva): la prima
// volta la conferma sulla privacy e, senza chiave, il primo collegamento guidato (gemini.js, caricato solo adesso).
// Intanto il menu torna alla scelta di prima; se va tutto bene la scelta si rifà, e allora arriva a chi la salva
const sceltaPrima = new WeakMap();
document.addEventListener('focusin', e => { if (e.target instanceof HTMLSelectElement) sceltaPrima.set(e.target, e.target.value); }, true);
document.addEventListener('change', async e => {
  const t = e.target;
  if (!(t instanceof HTMLSelectElement) || !t.value.startsWith('gemini|') || t.dataset.gmOk) return;
  const a = S.settings?.ai || {};
  if (a.gemini_avviso_visto && a.has_gemini_key && t.value !== 'gemini|') return;
  e.stopImmediatePropagation();
  const scelto = t.value;
  t.value = sceltaPrima.has(t) ? sceltaPrima.get(t) : ([...t.options].find(o => o.defaultSelected)?.value ?? '');
  const { preparaGemini } = await import('./gemini.js');
  if (!await preparaGemini({ guida: modelsCache?.gemini?.guida })) return;
  const m = await loadModels(true);
  const v = scelto === 'gemini|' ? (m.gemini?.model || m.gemini?.predefinito ? `gemini|${m.gemini.model || m.gemini.predefinito}` : '') : scelto;
  // il menu può essere stato ridisegnato intanto (la chat, le impostazioni): si ritrova dai suoi attributi
  const qui = t.isConnected ? t : t.id ? document.getElementById(t.id)
    : document.querySelector('select' + [...t.attributes].filter(x => x.name.startsWith('data-')).map(x => `[${x.name}="${CSS.escape(x.value)}"]`).join(''));
  if (!v || !qui) { syncModelUI(); return; }
  return sceltaGemini(qui, v);
}, true);
function sceltaGemini(t, v) {
  if (![...t.options].some(o => o.value === v)) t.insertAdjacentHTML('beforeend', `<option value="${esc(v)}">${esc(nomeScelta(v))}</option>`);
  t.value = v; t.dataset.gmOk = '1';
  try { t.dispatchEvent(new Event('change', { bubbles: true })); } finally { delete t.dataset.gmOk; }
}

document.addEventListener('change', e => {
  const sel = e.target.closest?.('[data-model-sel][data-model-scope]');
  if (sel) chatAperte.get(sel.dataset.modelScope)?.setModello(sel.value);
});

export async function applyAction(a, ctxCourseId, gruppo = '') {
  const prio = ['alta', 'media', 'bassa'].includes(a.priority) ? a.priority : 'media';
  const cats = S.settings.categories.map(c => c.name);
  const cat = cats.includes(a.category) ? a.category : cats[0];
  const findCourse = n => n && (S.courses.find(c => c.name.toLowerCase() === n.toLowerCase()) || S.courses.find(c => c.name.toLowerCase().includes(n.toLowerCase())));
  if (a.type === 'event') return db.add('events', { title: a.title, date: a.date || today(), start: a.start || '', end: a.end || '', all_day: !a.start, category: cat, priority: prio, location: a.location || '', notes: a.notes || '', links: a.links || [], course_id: findCourse(a.course)?.id || ctxCourseId || null, done: false, ...(gruppo ? { group_id: gruppo } : {}) });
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

// ---------- proposte di eliminazione (blocco ```elimina) ----------
// Niente viene eliminato dall'AI: la scheda elenca gli eventi che l'APP ha trovato con i criteri, con le spunte (tutte
// attive), il totale e «Elimina N eventi». L'eliminazione parte solo dal clic. Vale per qualsiasi origine della richiesta
// (l'utente, ma anche un testo letto in un materiale, un PDF o una pagina): c'è una sola strada, questa scheda.
const MAX_ELIM = 100;
const nomeCriterio = { esame: 'Esame', titolo: 'Titolo', categoria: 'Categoria', dal: 'Dal', al: 'Al', giorno: 'Giorno', data: 'Giorno', corso: 'Esame', da: 'Dal', a: 'Al' };
const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;
function criteriTesto(c) {
  const v = x => DATA_ISO.test(x) ? `${fmtShort(x)} ${parse(x).getFullYear()}` : x;
  return Object.entries(c).filter(([k, x]) => nomeCriterio[k] && x).map(([k, x]) => `<span class="pill">${nomeCriterio[k]}: ${esc(v(x))}</span>`).join('');
}
function eliminazioniHTML(elim) {
  if (!elim?.length) return '';
  return elim.map((c, i) => `<div class="elim-card" data-elim="${i}"><div class="elim-h"><span class="elim-ic">${I.trash}</span><b>Proposta: eliminare eventi dall'agenda</b></div>
    <div class="elim-crit">${criteriTesto(c)}</div><div class="elim-body muted">Cerco gli eventi…</div></div>`).join('');
}
// auto = false: un messaggio di una conversazione precedente. La proposta non cerca da sola: l'agenda nel frattempo è cambiata
// e una vecchia richiesta non deve ripresentarsi pronta da confermare; con «Cerca di nuovo» si rifà la ricerca (e si conferma).
function collega(el, r, courseId, auto = true) {
  el._actions = r.actions; el._doc = r.doc; el._elim = r.elim || []; el._courseId = courseId;
  if (r.actions.some(a => a.type === 'event')) controllaAzioni(el);
  if (!el._elim.length) return;
  if (auto) cercaEliminazioni(el, courseId);
  else el.querySelectorAll('.elim-card .elim-body').forEach(b => { b.className = 'elim-body'; b.innerHTML = `<div class="note">Proposta di una conversazione precedente: gli eventi nel frattempo possono essere cambiati.</div><div><button type="button" class="btn ghost sm" data-elim-ricerca>Cerca di nuovo gli eventi</button></div>`; });
}
async function cercaEliminazioni(msg, courseId, solo = null) {
  await Promise.all(msg._elim.map(async (criteri, i) => {
    if (solo !== null && solo !== i) return;
    const card = msg.querySelector(`.elim-card[data-elim="${i}"]`); if (!card) return;
    try {
      const r = await api('agenda/eventi/cerca', { method: 'POST', body: { criteri, corso_id: courseId || undefined } });
      card._res = r;
      mostraElim(card);
    } catch (err) { card.querySelector('.elim-body').innerHTML = `<span style="color:var(--bad)">Non riesco a cercare gli eventi: ${esc(err.message)}</span>`; }
  }));
}
function mostraElim(card) {
  const r = card._res, body = card.querySelector('.elim-body');
  const evs = r.eventi.slice(0, MAX_ELIM);
  if (!evs.length) { body.className = 'elim-body'; body.innerHTML = `<div class="note">Nessun evento corrisponde a questi criteri${r.nota ? ` · ${esc(r.nota)}` : ''}. Non c'è niente da eliminare.</div>`; return; }
  body.className = 'elim-body';
  body.innerHTML = `${r.nota ? `<div class="muted elim-nota">${esc(r.nota)}</div>` : ''}
    ${r.totale > evs.length ? `<div class="note">Gli eventi trovati sono ${r.totale}: ne mostro ${evs.length} alla volta (i più vicini nel tempo). Dopo averli eliminati puoi chiedermi di continuare.</div>` : ''}
    <div class="elim-tools"><button type="button" class="btn ghost sm" data-elim-all></button><span class="muted elim-tot"></span></div>
    <ul class="elim-list sel-list">${evs.map(e => `<li style="--k:${catColor(e.category)}"><label><input type="checkbox" data-elim-ck="${esc(e.id)}" checked><span class="grow"><b>${esc(e.title)}</b>
      <small>${fmtShort(e.date)} ${parse(e.date).getFullYear()} · ${e.all_day || !e.start ? 'tutto il giorno' : esc(e.start) + (e.end ? '–' + esc(e.end) : '')}${e.category ? ' · ' + esc(e.category) : ''}${e.course ? ' · ' + esc(e.course) : ''}</small></span></label></li>`).join('')}</ul>
    <div class="elim-foot"><button type="button" class="btn danger" data-elim-del>${I.trash} <span></span></button><button type="button" class="btn ghost" data-elim-no>Non eliminare</button></div>`;
  aggiornaElim(card);
}
const nEv = n => `${n} ${n === 1 ? 'evento' : 'eventi'}`;
function aggiornaElim(card) {
  const cks = [...card.querySelectorAll('[data-elim-ck]')], n = cks.filter(c => c.checked).length;
  const del = card.querySelector('[data-elim-del]'); if (!del) return;
  del.querySelector('span').textContent = n ? `Elimina ${nEv(n)}` : 'Elimina';
  del.disabled = !n;
  card.querySelector('.elim-tot').textContent = `${n} di ${cks.length} selezionati`;
  card.querySelector('[data-elim-all]').textContent = n === cks.length ? 'Togli tutti' : 'Seleziona tutti';
}
async function clicElim(msg, el) {
  const card = el.closest('.elim-card');
  if (el.closest('[data-elim-ricerca]')) {
    card.querySelector('.elim-body').innerHTML = '<span class="muted">Cerco gli eventi…</span>';
    return cercaEliminazioni(msg, msg._courseId, +card.dataset.elim);
  }
  if (el.closest('[data-elim-all]')) {
    const cks = [...card.querySelectorAll('[data-elim-ck]')], tutti = cks.every(c => c.checked);
    cks.forEach(c => { c.checked = !tutti; }); return aggiornaElim(card);
  }
  if (el.closest('[data-elim-no]')) { card.querySelector('.elim-body').innerHTML = '<div class="note">Va bene, non elimino niente.</div>'; return; }
  const del = el.closest('[data-elim-del]'); if (!del || del.disabled) return;
  const ids = [...card.querySelectorAll('[data-elim-ck]:checked')].map(c => c.dataset.elimCk).slice(0, MAX_ELIM);
  if (!ids.length) return;
  del.disabled = true;
  try {
    const n = await eliminaEventi(ids);
    card.querySelector('.elim-body').innerHTML = `<div class="note">${n ? `${nEv(n)} ${n === 1 ? 'eliminato' : 'eliminati'}: ${n === 1 ? 'è' : 'sono'} nel cestino (e per qualche secondo c'è «Annulla»).` : 'Gli eventi non c\'erano più.'}</div>`;
  } catch (err) { del.disabled = false; toast(err.message, 'err'); }
}

// ---------- sovrapposizioni: le proposte «evento» controllate dal server contro l'agenda e tra loro ----------
// (agenda_ai.controlla: stessi orari, eventi di tutto il giorno, a cavallo della mezzanotte; e il primo spazio libero
// nelle fasce di Impostazioni → Studio). Una proposta già in agenda (stesso titolo, giorno e ora) non si riaggiunge.
const confTesto = c => `${c.title}${c.proposta ? ' (proposta qui sopra)' : ''} (${fmtShort(c.date)}${c.all_day ? ', tutto il giorno' : ` ${c.start}${c.end ? '–' + c.end : ''}`})`;
const spazioTesto = x => `${fmtShort(x.date)} ${x.start}–${x.end}`;
export async function controllaAzioni(msg) {
  const acts = msg._actions || [];
  const pend = acts.map((a, i) => ({ ...a, i })).filter(a => a.type === 'event' && !msg.querySelector(`.act[data-i="${a.i}"]`)?.classList.contains('done'));
  if (!pend.length) return [];
  let r;
  try { r = (await api('agenda/controlla', { method: 'POST', body: { azioni: pend } })).risultati; } catch { return null; }
  for (const x of r) segnaRiga(msg, x);
  return r;
}
function segnaRiga(msg, x) {
  const row = msg.querySelector(`.act[data-i="${x.i}"]`); if (!row || row.classList.contains('done')) return;
  row.querySelector('.act-warn')?.remove();
  if (x.gia_presente) {
    row.classList.add('done');
    row.querySelector('[data-apply]')?.replaceWith(Object.assign(document.createElement('span'), { className: 'pill', textContent: 'Già in agenda' }));
    return;
  }
  if (!x.sovrapposizioni.length) return;
  row.insertAdjacentHTML('beforeend', `<div class="act-warn" role="status"><span>⚠️ Si sovrappone a: <b>${x.sovrapposizioni.map(c => esc(confTesto(c))).join('</b>, <b>')}</b></span>${x.spazio
    ? `<button type="button" class="btn ghost sm" data-move="${x.i}" data-to="${esc(JSON.stringify(x.spazio))}">Sposta nel primo spazio libero · ${esc(spazioTesto(x.spazio))}</button>`
    : '<span class="muted">Nessuno spazio libero adatto nei prossimi 60 giorni (vedi Impostazioni → Studio)</span>'}</div>`);
}
function sposta(msg, i, to) {
  const a = msg._actions[i]; Object.assign(a, { date: to.date, start: to.start, end: to.end });
  const row = msg.querySelector(`.act[data-i="${i}"]`);
  if (row) { row.querySelector('.act-warn')?.remove(); const sm = row.querySelector('.grow small'); if (sm) sm.textContent = actionDesc(a); }
}
// «Aggiungi tutto» con proposte sovrapposte: cosa fare di quelle
function sceltaSovrapposti(n) {
  return new Promise(res => {
    let scelta = null;
    const m = modal({
      title: n === 1 ? 'Un evento si sovrappone' : `${n} eventi si sovrappongono`,
      body: `<p style="line-height:1.5">${n === 1 ? 'Una delle proposte si sovrappone' : `${n} proposte si sovrappongono`} all'agenda o a un'altra proposta dello stesso messaggio. Le altre si aggiungono comunque.</p>`,
      footer: `<button class="btn ghost" data-close>Annulla</button><button class="btn ghost" data-sc="salta">Saltale</button><button class="btn ghost" data-sc="comunque">Aggiungile comunque</button><button class="btn accent" data-sc="sposta">Spostale nel primo spazio libero</button>`,
      onClose: () => res(scelta),
    });
    m.el.querySelectorAll('[data-sc]').forEach(b => { b.onclick = () => { scelta = b.dataset.sc; m.close(); }; });
  });
}

// una risposta dell'assistente: testo, eventuale dispensa (scheda del PDF) e azioni da confermare
function assistantHTML(text, { live = false, courseId = null, fresh = false } = {}) {
  const { clean, actions, elim } = splitActions(text);
  let doc = splitDoc(clean);
  if (doc && !live && !doc.body.trim()) doc = null;   // tag rimasto vuoto: si mostra il testo com'è
  const part = t => (t ? `<div class="md">${md(t, { live })}</div>` : '');
  const html = doc ? part(doc.before) + docHTML(doc, { live, courseId, fresh }) + part(doc.after) : part(clean) || (live ? '' : '<div class="md"></div>');
  return { html: html + (live ? '' : actionsHTML(actions) + eliminazioniHTML(elim)), actions, doc, elim };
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
    if (!SpeechRec) return toast('Questo browser non riconosce la voce: usa Chrome o Safari, oppure la dettatura del ' + dispositivo() + '.', 'err', { ms: 7000 });
    if (!window.isSecureContext) return toast('Da questo indirizzo il browser non permette di usare il microfono. Funziona dal ' + dispositivo() + ' (localhost). Sul telefono usa il microfono della tastiera.', 'err', { ms: 8000 });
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
  // con il modello di riserva l'etichetta lo dice per intero («Risposta di Qwen 3.5 9B (locale): Claude non era disponibile, …»)
  const etichetta = (el, m) => { if (m) el.insertAdjacentHTML('beforeend', `<div class="msg-model${/^Risposta di /.test(m) ? ' riserva' : ''}" title="Modello usato per questa risposta">${esc(m)}</div>`); };
  const bubble = (role, text, cls = '', usato = '', att = null, pensato = '') => {
    const el = document.createElement('div');
    el.className = `msg ${role} ${cls}`;
    // un messaggio che non si riesce a disegnare si mostra come testo semplice: non ferma più il resto della chat
    try {
      if (role === 'assistant') { const r = assistantHTML(text, { courseId }); el.innerHTML = r.html; collega(el, r, courseId, false); }
      else { userText(el, text); if (att?.length) { el.insertAdjacentHTML('beforeend', allegatiMsgHTML(att)); el._att = att; } }
    } catch (err) {
      console.warn('Messaggio mostrato come testo semplice:', err);
      el.innerHTML = `<div class="md"><p style="white-space:pre-wrap">${esc(text)}</p></div>`;
    }
    box.appendChild(el);
    if (role === 'assistant') {
      if (pensato) el.insertAdjacentHTML('afterbegin', pensieroHTML(pensato));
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
    releasePlots(box);
    box.innerHTML = '';
    if (!history.length && empty) box.innerHTML = `<div class="empty">${empty}</div>`;
    history.forEach(h => bubble(h.role, h.content, '', h.model, h.attachments, h.thinking));
    scrollEnd();
    onHistory(history.length);
    onConv(conv, history.length);
  };
  // la dispensa: "Crea il PDF" / "Riprova", e il testo da leggere in chat preparato solo quando lo apri
  box.addEventListener('toggle', e => { const d = e.target; if (d.matches?.('details.doc-read') && d.open) fillDocRead(d, d.closest('.msg')?._doc, courseId); }, true);
  box.addEventListener('change', e => { const card = e.target.closest?.('.elim-card'); if (card && e.target.matches('[data-elim-ck]')) aggiornaElim(card); });
  box.addEventListener('click', async e => {
    const it = e.target.closest('[data-att-id]'), am = it && e.target.closest('.msg')?._att?.find(x => x.id === it.dataset.attId);
    if (am && e.target.closest('[data-att-open]')) return apriAllegato(am);
    if (am && e.target.closest('[data-att-save]')) return salvaNeiMateriali(am, courseId);
    const msg = e.target.closest('.msg');
    if (msg?._raw && e.target.closest('[data-msg-save]')) return saveCard({ text: msg._raw });
    if (msg?._doc && e.target.closest('[data-doc-make]')) return makePdf(msg, courseId);
    if (msg?._elim && e.target.closest('.elim-card')) return clicElim(msg, e.target);
    if (!msg || !msg._actions) return;
    const one = e.target.closest('[data-apply]'), all = e.target.closest('[data-apply-all]'), mv = e.target.closest('[data-move]');
    const run = async i => {
      const row = msg.querySelector(`.act[data-i="${i}"]`); if (row.classList.contains('done')) return false;
      await applyAction(msg._actions[i], courseId, msg._gruppo || '');
      row.classList.add('done'); row.querySelector('.act-warn')?.remove();
      row.querySelector('[data-apply]')?.insertAdjacentHTML('afterend', `<span class="pill">${I.check.replace('<svg', '<svg width="12" height="12"')} Aggiunto</span>`);
      row.querySelector('[data-apply]')?.remove();
      return true;
    };
    const fatti = () => msg.querySelectorAll('.act:not(.done)').length === 0;
    try {
      if (mv) {   // «Sposta nel primo spazio libero»: la proposta cambia giorno e ora, poi si ricontrolla tutto il messaggio
        const to = JSON.parse(mv.dataset.to); sposta(msg, +mv.dataset.move, to);
        toast(`Spostato: ${spazioTesto(to)}`); await controllaAzioni(msg); return;
      }
      if (one) {
        await run(+one.dataset.apply); toast('Aggiunto ✓');
        await controllaAzioni(msg);              // le altre proposte ora si confrontano anche con questa
        if (fatti()) msg.querySelector('[data-apply-all]')?.remove();
      }
      if (all) {
        // l'agenda può essere cambiata: si ricontrolla adesso. Le sovrapposte non si aggiungono senza chiedere
        const r = await controllaAzioni(msg);
        if (r === null && !await confirmBox('Non riesco a controllare le sovrapposizioni con l\'agenda. Aggiungere tutto lo stesso?', { ok: 'Aggiungi tutto', danger: false })) return;
        const conf = (r || []).filter(x => x.sovrapposizioni.length).map(x => x.i);
        let scelta = 'comunque';
        if (conf.length) { scelta = await sceltaSovrapposti(conf.length); if (!scelta) return; }
        let n = 0, saltate = 0, ferme = 0;
        // gli eventi aggiunti insieme con «Aggiungi tutto» (piano di studio, ecc.) hanno lo stesso gruppo: si eliminano insieme dalla loro scheda
        const nuovi = msg._actions.filter((x, i) => x.type === 'event' && !msg.querySelector(`.act[data-i="${i}"]`)?.classList.contains('done')).length;
        msg._gruppo = nuovi > 1 ? 'g' + Array.from({ length: 11 }, () => Math.floor(Math.random() * 36).toString(36)).join('') : '';   // niente crypto.randomUUID: su http dalla rete (telefono) non c'è
        for (let i = 0; i < msg._actions.length; i++) if (!conf.includes(i) || scelta === 'comunque') n += await run(i) ? 1 : 0;
        if (scelta === 'sposta') {
          for (const i of conf) {   // una alla volta: ognuna si confronta con quelle già aggiunte
            const x = (await controllaAzioni(msg))?.find(y => y.i === i);
            if (x && !x.sovrapposizioni.length) { n += await run(i) ? 1 : 0; continue; }
            if (x?.spazio) { sposta(msg, i, x.spazio); n += await run(i) ? 1 : 0; } else ferme++;
          }
          await controllaAzioni(msg);
        }
        if (scelta === 'salta') saltate = conf.length;
        if (fatti()) all.remove();
        toast(saltate || ferme ? `Aggiunti ${n}; ${saltate ? `${saltate} sovrapposti lasciati da parte` : `${ferme} senza uno spazio libero`}` : 'Tutto aggiunto ✓');
      }
    } catch (err) { toast(err.message, 'err'); }
    finally { if (msg) msg._gruppo = ''; }
  });

  async function send(text, opts = {}) {
    voice.stop(true);
    const task = opts.task || proxima?.task || null;
    text = (text || '').trim(); if ((!text && !extra && !allegati.length) || busy) return;
    if (preparo) return toast('Aspetta: sto preparando gli allegati', 'err');
    // un modello di Ollama: le immagini solo se le legge (meglio dirlo prima che ignorarle in silenzio). I PDF li controlla
    // il server: ne passa il testo, e una scansione senza testo la rifiuta con il motivo
    const usera = allegati.length ? sceltaEffettiva(task || taskOfScope(scope), (task && pick[task]) || modello) : null;
    if (usera?.provider === 'ollama') {
      if (allegati.some(a => !a.pdf) && !capacitaLocale(usera.model)?.vision) return toast(`Il modello di Ollama «${usera.model}» non legge le immagini: toglile, scegli un modello con la visione o usa un altro fornitore`, 'err', { ms: 9000 });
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
    const scelta = opts.model || (task && pick[task]) || modello; if (task) delete pick[task];
    aggiornaMenu();
    let usato = '';
    if (!history.length) { releasePlots(box); box.innerHTML = ''; }
    history.push({ role: 'user', content: text, attachments: caricati }); bubble('user', text, '', '', caricati);
    const out = bubble('assistant', ''); out.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>'; scrollEnd();
    let acc = '', fine = false, rifai = null, pensato = '', avviso = '', offerta = null;    // offerta: mancano indici dei materiali (evento «indici»)
    // il riquadro del ragionamento resta aperto se l'hai aperto tu, anche mentre la risposta si ridisegna
    const think = live => pensieroHTML(pensato, { live, aperto: !!out.querySelector('.msg-think')?.open });
    const disegnaLive = () => {
      const h = acc ? assistantHTML(acc, { live: true, courseId }).html : '';
      out.innerHTML = think(!acc) + (h || '<span class="typing"><i></i><i></i><i></i></span>' + avviso);
    };
    // A8: a ogni pezzetto di risposta si rifacevano markdown e formule dell'intero testo (centinaia di volte in una risposta
    // lunga). Ora al massimo ogni 100 ms; quello che manca lo disegna il timer, e il disegno finale (a risposta finita o
    // interrotta) è sempre quello completo: prima di farlo si annulla il timer, così non può sovrascriverlo
    let ultimoDisegno = 0, timerDisegno = 0;
    const disegnaSpesso = () => {
      timerDisegno = 0;
      const near = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
      ultimoDisegno = performance.now(); disegnaLive(); if (near) scrollEnd();
    };
    const richiediDisegno = () => {
      if (timerDisegno) return;
      const attesa = ultimoDisegno + RIDISEGNO_MS - performance.now();
      if (attesa <= 0) disegnaSpesso(); else timerDisegno = setTimeout(disegnaSpesso, attesa);
    };
    const fermaDisegno = () => { clearTimeout(timerDisegno); timerDisegno = 0; };
    // la risposta arrivata solo in parte (errore dell'AI a metà, connessione caduta): si vede quello che c'è, con una nota.
    // Se era Claude a non essere più disponibile, «Rifai con il modello locale» rimanda la stessa domanda al modello di riserva
    const domanda = text;
    const parziale = nota => {
      fermaDisegno();
      const d = assistantHTML(acc, { courseId });
      out.innerHTML = think(false) + d.html + `<div class="note msg-cut" style="margin-top:8px">⚠️ ${esc(nota)}${rifai ? `<div><button type="button" class="btn ghost sm" data-rifai>Rifai con ${esc(rifai.label)}</button></div>` : ''}</div>`;
      const rf = rifai, b = out.querySelector('[data-rifai]');
      b?.addEventListener('click', () => { if (busy) return toast('Aspetta la fine della risposta', 'err'); b.disabled = true; send(domanda, { task, model: `${rf.provider || 'ollama'}|${rf.model}` }); });
      collega(out, d, courseId);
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
          if (ev.t === 'delta' || ev.t === 'thinking') {
            if (ev.t === 'delta') acc += ev.text; else pensato += ev.text;
            richiediDisegno();
          }
          if (ev.model) usato = ev.model;
          if (ev.t === 'indici') offerta = ev;
          if (ev.t === 'riserva' && !acc) { avviso = `<div class="msg-model riserva">${esc(ev.model)}</div>`; disegnaLive(); }
          if (ev.t === 'error') { nata(ev); rifai = ev.rifai || null; if (ev.status) { S.ai = ev.status; changed('ai'); } throw new Error(ev.msg); }
          if (ev.t === 'done') { fine = true; nata(ev); if (ev.status) { S.ai = ev.status; changed('ai'); } }
        }
      }
      // finita senza «done»: la connessione si è chiusa prima della fine (server riavviato, rete caduta)
      if (!fine) { if (acc.trim()) parziale('Risposta interrotta: la connessione si è chiusa prima della fine. Puoi chiedere al tutor di continuare.'); else throw new Error('Risposta interrotta: la connessione si è chiusa prima della fine'); return; }
      fermaDisegno();
      const done = assistantHTML(acc, { courseId, fresh: true });
      out.innerHTML = think(false) + done.html; collega(out, done, courseId);
      hydrate(out, { courseId }); tools(out, acc); etichetta(out, usato);
      if (offerta) { out.insertAdjacentHTML('beforeend', offertaIndiciHTML(offerta)); montaOffertaIndici(out, offerta); }
      history.push({ role: 'assistant', content: acc, model: usato });
      onHistory(history.length);
      // la dispensa appena scritta (e chiusa: arrivata tutta) diventa subito un PDF tra i materiali dell'esame
      if (done.doc && done.doc.closed && courseId && out.querySelector('.doc-card[data-state="making"]')) makePdf(out, courseId);
    } catch (err) {
      fermaDisegno();
      if (acc.trim()) parziale(`Risposta interrotta: ${err.message}`);
      else { out.classList.add('err'); out.textContent = err.message; }
    } finally { fermaDisegno(); busy = false; scrollEnd(); }
  }

  form.addEventListener('submit', e => { e.preventDefault(); send(ta.value); });
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(ta.value); } });
  ta.addEventListener('input', () => { fitta(ta); if (!ta.value.trim()) proxima = null; });
  fittaSempre(ta);
  root.addEventListener('click', e => { const c = e.target.closest('[data-chip]'); if (c) { const ch = chips[+c.dataset.chip]; ch.fill ? (ta.value = ch.prompt, ricordaProxima(ch.task && { task: ch.task }), ta.focus()) : send(ch.prompt, { task: ch.task }); } });
  root.addEventListener('change', e => { const t = e.target.closest('[data-task-sel]'); if (t) pick[t.dataset.taskSel] = t.value; });
  // i menu accanto ai pulsanti (Dispensa PDF): compaiono quando i modelli sono caricati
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
      toast(modello ? `Solo per questa chat: ${nomeScelta(modello)}` : 'Modello: quello delle impostazioni');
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
  if (!S.ai?.usa_claude_code) return '';     // nessuna attività usa Claude Code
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
  $('.dr-h .meta', d).innerHTML = modelSelectHTML('global');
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

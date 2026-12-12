// ============ stato condiviso e API ============
import { toast, safeColor } from './util.js';

export const S = {
  settings: null, events: [], tasks: [], goals: [], courses: [], topics: [], links: [], folders: [], materials: [], maps: [],
  // backgrounds (la galleria degli sfondi) arriva con i dati del server; se manca, il server non è ancora aggiornato
  today: {}, ai: {}, weather: null,
};
// come chiamare il computer dove gira la Life SuiteU nei testi: «Mac», «PC» (Windows) o «computer» (Linux)
export const dispositivo = () => S.server?.dispositivo || 'Mac';
const listeners = new Set();
// la conversazione del tutor aperta in ogni esame (ai.js → createChat): i file «Creati dal tutor» (dispense, grafici e
// disegni salvati, anche dai laboratori) ricordano da quale conversazione vengono
export const convAperte = {};
export const onChange = fn => listeners.add(fn);
export const changed = (what) => listeners.forEach(fn => fn(what));

let lockHandler = () => {};
export const setLockHandler = fn => { lockHandler = fn; };

// S8: una richiesta partita quando non tocchi niente da 30 secondi (gli aggiornamenti automatici: i dati ogni 3 minuti,
// il meteo, la borsa) porta X-LS-Auto e non tiene viva la sessione sul server: il blocco automatico vale anche lì.
// Quello che fai tu (un clic, un tasto) parte sempre subito dopo un gesto e rinnova la sessione come prima
let ultimoGesto = Date.now();
['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(ev => addEventListener(ev, () => { ultimoGesto = Date.now(); }, { passive: true, capture: true }));
export const AUTO_DOPO = 30000;
export const richiestaAutomatica = () => Date.now() - ultimoGesto > AUTO_DOPO;

export const MSG_OFFLINE = 'Non riesco a collegarmi alla Life SuiteU: controlla che sia accesa e riprova';
// quante scritture (richieste che non siano GET) ha fatto la pagina: chi tiene una copia di un elenco del server la riscarica
// solo se è cambiato qualcosa (I14)
export const scritture = { n: 0 };
export async function api(path, { method = 'GET', body, raw, headers = {} } = {}) {
  if (method !== 'GET') scritture.n++;
  const opt = { method, headers: { ...headers }, credentials: 'same-origin' };
  if (richiestaAutomatica()) opt.headers['X-LS-Auto'] = '1';
  if (raw !== undefined) opt.body = raw;
  else if (body !== undefined) { opt.body = JSON.stringify(body); opt.headers['Content-Type'] = 'application/json'; }
  let r;
  // server spento o rete caduta: il browser dice «Failed to fetch» (in inglese, e non dice cosa fare)
  try { r = await fetch('/api/' + path, opt); } catch (e) { throw new Error(MSG_OFFLINE); }
  if (r.status === 401 || r.status === 403 && path !== 'auth/unlock' && path !== 'auth/pin') {
    let j = {}; try { j = await r.clone().json(); } catch { }
    if (r.status === 401 || j.code === 'pin_required_for_lan') { lockHandler(j); throw new Error(j.error || 'Bloccata'); }
  }
  const ct = r.headers.get('content-type') || '';
  const data = ct.includes('json') ? await r.json() : await r.text();
  if (!r.ok) throw Object.assign(new Error((data && data.error) || `Errore ${r.status}`), { status: r.status });   // status: chi vuole sa se è un 409
  return data;
}

export async function loadAll() {
  const d = await api('bootstrap');
  Object.assign(S, d);
  changed('all');
  return d;
}

// CRUD generico che aggiorna anche lo stato locale
export const db = {
  async add(coll, data) { const r = await api(coll, { method: 'POST', body: data }); S[coll].push(r); changed(coll); return r; },
  async set(coll, id, data) {
    const r = await api(`${coll}/${id}`, { method: 'PUT', body: data });
    const i = S[coll].findIndex(x => x.id === id); if (i >= 0) S[coll][i] = r; changed(coll); return r;
  },
  // l'elemento va nel cestino: la notifica offre "Annulla" per riaverlo subito
  async del(coll, id, { label = 'Eliminato' } = {}) {
    const r = await api(`${coll}/${id}`, { method: 'DELETE' });
    if (coll === 'folders') {
      // con la cartella vanno nel cestino anche le sottocartelle e i file che contengono
      const gone = new Set([id]);
      for (let grew = true; grew;) { grew = false; S.folders.forEach(f => { if (f.parent_id && gone.has(f.parent_id) && !gone.has(f.id)) { gone.add(f.id); grew = true; } }); }
      S.folders = S.folders.filter(f => !gone.has(f.id));
      S.materials = S.materials.filter(m => !gone.has(m.folder_id));
    }
    S[coll] = S[coll].filter(x => x.id !== id);
    if (coll === 'courses') {
      ['topics', 'links', 'folders', 'materials', 'maps'].forEach(c => S[c] = S[c].filter(x => x.course_id !== id));
      ['tasks', 'events'].forEach(c => S[c].forEach(x => { if (x.course_id === id) x.course_id = null; }));
    }
    if (coll === 'topics') ['materials', 'links', 'maps'].forEach(c => S[c].forEach(x => { if (x.topic_id === id) x.topic_id = null; }));
    if (coll === 'goals') S.tasks.forEach(t => { if (t.goal_id === id) t.goal_id = null; });
    changed(coll);
    if (r.trash_id) toast(`${label} · è nel cestino`, '', { action: 'Annulla', onAction: () => restoreTrash(r.trash_id) });
    return r;
  },
};

export async function restoreTrash(id) {
  try {
    await api(`trash/${id}/restore`, { method: 'POST' });
    await loadAll();
    toast('Ripristinato ✓');
  } catch (e) { toast(e.message, 'err'); }
}

export async function saveSettings(patch) {
  const s = await api('settings', { method: 'PUT', body: patch });
  S.settings = s; changed('settings'); return s;
}

// Nel tema chiaro i colori predefiniti di materie e categorie si vedono nella loro versione più viva, che regge icone e
// testi (3,4:1 sul bianco, stessa tinta); quelli scelti a mano restano come sono. Nei dati resta sempre il colore di prima
const VIVID = {
  '#e0705a': '#fa4c2d', '#7b61ff': '#8879fa', '#2a7de1': '#2f8bf9', '#3f9c74': '#1c9e6f', '#e2962f': '#c17c19', '#d4508a': '#fb3b99',
  '#1f9fb0': '#1c99a9', '#8a6d3b': '#b48218',                                                     // materie
  '#8b5cf6': '#9873fa', '#14b8a6': '#1c9c8d', '#3b82f6': '#4489f9', '#22c55e': '#1ba04b', '#f59e0b': '#c07d19', '#ec4899': '#fb399e',
  '#94a3b8': '#7e8ca1', '#9a8a83': '#988881',                                                     // categorie dell'agenda
};
export const shownColor = col => { col = safeColor(col); return (document.documentElement.dataset.mode !== 'dark' && VIVID[col.toLowerCase()]) || col; };
export const catColor = name => shownColor((S.settings?.categories || []).find(c => c.name === name)?.color || '#9a8a83');
export const courseColor = c => shownColor(c?.color || '#e0705a');

// ============ stato condiviso e API ============
import { toast } from './util.js';

export const S = {
  settings: null, events: [], tasks: [], goals: [], courses: [], topics: [], links: [], folders: [], materials: [], maps: [],
  today: {}, ai: {}, weather: null,
};
const listeners = new Set();
export const onChange = fn => listeners.add(fn);
export const changed = (what) => listeners.forEach(fn => fn(what));

let lockHandler = () => {};
export const setLockHandler = fn => { lockHandler = fn; };

export async function api(path, { method = 'GET', body, raw, headers = {} } = {}) {
  const opt = { method, headers: { ...headers }, credentials: 'same-origin' };
  if (raw !== undefined) opt.body = raw;
  else if (body !== undefined) { opt.body = JSON.stringify(body); opt.headers['Content-Type'] = 'application/json'; }
  const r = await fetch('/api/' + path, opt);
  if (r.status === 401 || r.status === 403 && path !== 'auth/unlock' && path !== 'auth/pin') {
    let j = {}; try { j = await r.clone().json(); } catch { }
    if (r.status === 401 || j.code === 'pin_required_for_lan') { lockHandler(j); throw new Error(j.error || 'Bloccata'); }
  }
  const ct = r.headers.get('content-type') || '';
  const data = ct.includes('json') ? await r.json() : await r.text();
  if (!r.ok) throw new Error((data && data.error) || `Errore ${r.status}`);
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

export const catColor = name => (S.settings?.categories || []).find(c => c.name === name)?.color || '#9a8a83';
export const courseColor = c => c?.color || '#e0705a';

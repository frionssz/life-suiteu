// ============ CARTELLE DEI MATERIALI ============
// Ogni esame può avere cartelle (anche una dentro l'altra) per ordinare i materiali.
// Una cartella trascinata dal Mac viene ricreata uguale, con le sue sottocartelle e i file.
import { S, api, changed } from './store.js';
import { $, esc, I, toast, modal, fmtSize } from './util.js';
import { impronta } from './impronta.js';

export const natural = (a, b) => String(a || '').localeCompare(String(b || ''), 'it', { numeric: true, sensitivity: 'base' });
export const foldersOf = cid => S.folders.filter(f => f.course_id === cid);
const byId = id => S.folders.find(f => f.id === id);

// "Esami › 2023": il percorso della cartella, per elenchi e menu
export function folderPath(id, sep = ' › ') {
  const out = [], seen = new Set();
  for (let f = byId(id); f && !seen.has(f.id); f = byId(f.parent_id)) { seen.add(f.id); out.unshift(f.name); }
  return out.join(sep);
}

// albero dell'esame: { f, folders: [...], mats: [...] }. I file di una cartella sparita tornano in cima.
export function tree(cid, mats) {
  const fs = foldersOf(cid), nodes = new Map(fs.map(f => [f.id, { f, folders: [], mats: [] }]));
  const root = { f: null, folders: [], mats: [] };
  for (const f of fs) (f.parent_id && f.parent_id !== f.id && nodes.has(f.parent_id) ? nodes.get(f.parent_id) : root).folders.push(nodes.get(f.id));
  // protezione: una cartella irraggiungibile (non dovrebbe succedere) si mostra comunque in cima
  const seen = new Set(), visit = n => n.folders.forEach(c => { seen.add(c.f.id); visit(c); });
  visit(root);
  for (const [id, n] of nodes) if (!seen.has(id)) { root.folders.push(n); visit(n); seen.add(id); }
  for (const m of mats) (m.folder_id && nodes.has(m.folder_id) ? nodes.get(m.folder_id) : root).mats.push(m);
  const sort = n => { n.folders.sort((a, b) => natural(a.f.name, b.f.name)); if (n.f) n.mats.sort((a, b) => natural(a.title, b.title)); n.folders.forEach(sort); };
  sort(root);
  return root;
}
export const allMats = n => [...n.mats, ...n.folders.flatMap(allMats)];
// tutte le cartelle in ordine, con il livello: per i menu "sposta in…"
export const flat = (n, lvl = 0) => n.folders.flatMap(c => [{ f: c.f, lvl }, ...flat(c, lvl + 1)]);

// cartelle aperte: comodità di chi guarda, restano solo in questo browser
const OPEN_KEY = 'ls-folders-open';
export const openSet = (() => { try { return new Set(JSON.parse(localStorage.getItem(OPEN_KEY)) || []); } catch { return new Set(); } })();
export function setOpen(id, on = !openSet.has(id)) {
  on ? openSet.add(id) : openSet.delete(id);
  try { localStorage.setItem(OPEN_KEY, JSON.stringify([...openSet].slice(-300))); } catch { }
}

export async function makeFolder(cid, name, parent_id = null) {
  name = String(name || '').trim().slice(0, 120);
  const same = foldersOf(cid).find(f => (f.parent_id || null) === (parent_id || null) && f.name.toLowerCase() === name.toLowerCase());
  if (same) return same;
  const r = await api('folders', { method: 'POST', body: { course_id: cid, parent_id, name } });
  S.folders.push(r);
  return r;
}

export function askName({ title, value = '', ok = 'Crea', hint = '' }) {
  return new Promise(res => {
    let done = false;
    const m = modal({
      title, body: `<input class="in" id="fname" value="${esc(value)}" maxlength="120" placeholder="Es. Esercizi, Esami, Teoria" autocomplete="off">${hint ? `<p class="muted" style="font-size:12px;margin-top:8px">${hint}</p>` : ''}`,
      footer: `<button class="btn ghost" data-close>Annulla</button><button class="btn accent" data-ok>${ok}</button>`,
      onClose: () => { if (!done) res(null); },
    });
    const go = () => { const v = $('#fname', m.el).value.trim(); if (!v) return; done = true; m.close(); res(v); };
    $('[data-ok]', m.el).onclick = go;
    $('#fname', m.el).onkeydown = k => { if (k.key === 'Enter') go(); };
    setTimeout(() => $('#fname', m.el)?.select(), 80);
  });
}

// ---------- lettura di file e cartelle trascinati o scelti ----------
const JUNK = /^(\.|~\$|Thumbs\.db$|desktop\.ini$|Icon\r?$|__MACOSX$)/i;

// va chiamata subito dentro l'evento "drop": dopo, il browser non dà più accesso alle cartelle
export function entriesFrom(dt) {
  const es = [...(dt.items || [])].filter(i => i.kind === 'file').map(i => i.webkitGetAsEntry?.()).filter(Boolean);
  return es.length ? es : null;
}

export async function walk(entries) {
  const files = [], dirs = [];
  const visit = async (e, path) => {
    if (JUNK.test(e.name)) return;
    if (e.isFile) { files.push({ file: await new Promise((ok, ko) => e.file(ok, ko)), dirs: path }); return; }
    if (!e.isDirectory) return;
    const here = [...path, e.name], reader = e.createReader();
    dirs.push(here);
    for (let batch; (batch = await new Promise((ok, ko) => reader.readEntries(ok, ko))).length;)
      for (const c of batch) await visit(c, here);
  };
  for (const e of entries) await visit(e, []);
  return { files, dirs };
}

// dalla finestra "scegli cartella": il percorso arriva in webkitRelativePath ("Chimica 1/Esami/appello.pdf")
export function fromInput(list) {
  const files = [...list].map(f => ({ file: f, dirs: (f.webkitRelativePath || f.name).split('/').slice(0, -1) }))
    .filter(x => !JUNK.test(x.file.name) && !x.dirs.some(d => JUNK.test(d)));
  return { files, dirs: [] };
}

// ---------- caricamento ----------
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '');
const MAX = 200 * 1024 * 1024;

// ---------- doppioni ----------
// «nome (2).pdf», «nome (3).pdf»…: il primo nome libero nell'esame (taken: i nomi già usati, in minuscolo). Un nome
// che finisce già con « (n)» riparte da lì
export function nomeLibero(name, taken) {
  const m = /^(.*?)(\.[^.]*)?$/.exec(name), ext = m[2] || '';
  const base = m[1].replace(/ \((\d+)\)$/, '');
  for (let n = 2; ; n++) { const x = `${base} (${n})${ext}`; if (!taken.has(x.toLowerCase())) return x; }
}
// i file che sono già nell'esame: stessa impronta (tipo «uguale»), oppure stesso nome con contenuto diverso («nome»).
// files: [{ file, sha }] (sha solo per quelli con la dimensione di un materiale dell'esame); esistenti: i materiali
// dell'esame con la loro impronta (sha256, null se non si conosce). Restituisce [{ i, tipo, m }]
export function classificaDoppioni(files, esistenti) {
  const out = [];
  files.forEach((x, i) => {
    const uguale = x.sha && esistenti.find(m => m.size === x.file.size && m.sha256 && m.sha256 === x.sha);
    if (uguale) return out.push({ i, tipo: 'uguale', m: uguale });
    const nome = x.file.name.toLowerCase(), stesso = esistenti.find(m => (m.filename || '').toLowerCase() === nome);
    if (stesso) out.push({ i, tipo: 'nome', m: stesso });
  });
  return out;
}
// cerca i doppioni dei file da caricare: chiede al server le impronte dei materiali con le stesse dimensioni (le
// calcola se mancano) e calcola qui solo quelle dei file che hanno la dimensione di un materiale dell'esame
async function cercaDoppioni(c, files) {
  const mats = S.materials.filter(m => m.course_id === c.id), dims = new Set(mats.map(m => m.size));
  const dubbi = files.filter(x => dims.has(x.file.size) && x.file.size <= MAX);
  let imp = {};
  if (dubbi.length) imp = await api('impronte', { method: 'POST', body: { course_id: c.id, sizes: [...new Set(dubbi.map(x => x.file.size))] } });
  const esistenti = mats.map(m => ({ ...m, sha256: imp[m.id] || m.sha256 || null }));
  const bar = dubbi.length > 3 || dubbi.some(x => x.file.size > 20 * 1024 * 1024) ? progress() : null;
  const conImpronta = [];
  try {
    for (const [k, x] of files.entries()) {
      let sha = null;
      if (dubbi.includes(x)) { bar?.set(`Controllo i doppioni · ${k + 1} di ${files.length}`); sha = await impronta(x.file); }
      conImpronta.push({ file: x.file, sha });
    }
  } finally { bar?.done(); }
  return classificaDoppioni(conImpronta, esistenti);
}
const doveE = m => (m.folder_id && folderPath(m.folder_id) ? `nella cartella «${folderPath(m.folder_id)}»` : m.origin === 'tutor' ? 'tra i creati dal tutor' : 'fuori dalle cartelle');
const SCELTE = [['salta', 'Salta'], ['sostituisci', 'Sostituisci'], ['entrambi', 'Tieni entrambi']];
function doppioniHTML(files, doppi) {
  const n = doppi.length;
  return `<div class="dup"><div class="dup-h"><b>${n === 1 ? 'Un file è già' : `${n} file sono già`} in questo esame</b>
      ${n > 1 ? `<span class="dup-all">Applica a tutti: ${SCELTE.map(([k, t]) => `<button type="button" class="linkish" data-dup-all="${k}">${t}</button>`).join(' · ')}</span>` : ''}</div>
    <div class="dup-list">${doppi.map((d, k) => `<div class="dup-row" data-dup-row="${k}"><span class="dup-n"><b>${esc(files[d.i].file.name)}</b>
        <small>${d.tipo === 'uguale' ? `identico a «${esc(d.m.title || d.m.filename)}»` : `stesso nome di «${esc(d.m.title || d.m.filename)}», contenuto diverso`}, ${esc(doveE(d.m))}</small></span>
      <span class="seg dup-seg" role="radiogroup" aria-label="Cosa fare con ${esc(files[d.i].file.name)}">${SCELTE.map(([v, t]) => `<button type="button" role="radio" data-dup="${v}" aria-checked="false">${t}</button>`).join('')}</span></div>`).join('')}</div>
    <p class="dup-nota">Sostituisci: il file nuovo prende il posto di quello già presente (stessa cartella e stesso titolo); la versione vecchia va nel cestino e si può ripristinare. Tieni entrambi: il nuovo entra con un altro nome, es. «nome (2).pdf».</p></div>`;
}
// collega le scelte nella finestra: i contenuti identici partono da «Salta», gli altri aspettano una scelta (il pulsante
// Carica resta spento finché ne manca una). Restituisce () => Map(indice del file → scelta)
function legaDoppioni(m, doppi, ok, testoOk) {
  const scelte = new Map(doppi.filter(d => d.tipo === 'uguale').map(d => [d.i, 'salta']));
  const sync = () => {
    $$(m.el, '.dup-row').forEach(r => {
      const v = scelte.get(doppi[+r.dataset.dupRow].i);
      r.querySelectorAll('[data-dup]').forEach(b => { const on = b.dataset.dup === v; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
      r.classList.toggle('manca', !v);
    });
    const mancano = doppi.filter(d => !scelte.has(d.i)).length;
    ok.disabled = mancano > 0;
    ok.innerHTML = mancano ? `Scegli per ${mancano} file` : testoOk(scelte);
  };
  m.el.addEventListener('click', e => {
    const b = e.target.closest('[data-dup]'), all = e.target.closest('[data-dup-all]');
    if (b) scelte.set(doppi[+b.closest('[data-dup-row]').dataset.dupRow].i, b.dataset.dup);
    if (all) doppi.forEach(d => scelte.set(d.i, all.dataset.dupAll));
    if (b || all) sync();
  });
  sync();
  return () => scelte;
}
const $$ = (root, sel) => [...root.querySelectorAll(sel)];
// i doppioni di file sciolti (senza cartelle): solo la finestra delle scelte
function confermaDoppioni(files, doppi) {
  return new Promise(res => {
    let done = false;
    const m = modal({
      title: doppi.length === 1 ? 'File già presente' : 'File già presenti',
      body: doppioniHTML(files, doppi),
      footer: `<button class="btn ghost" data-close>Annulla</button><button class="btn accent" data-ok></button>`,
      onClose: () => { if (!done) res(null); },
    });
    const ok = $('[data-ok]', m.el), scelte = legaDoppioni(m, doppi, ok, () => `${I.upload} Continua`);
    ok.onclick = () => { done = true; m.close(); res({ unwrap: false, scelte: scelte() }); };
  });
}

// anteprima prima di caricare una cartella: cosa verrà creato e dove (e i file già presenti, con le scelte)
function confirmPlan(c, files, dirs, destId, doppi = []) {
  const roots = [...new Set([...files.filter(x => x.dirs.length).map(x => x.dirs[0]), ...dirs.map(d => d[0])])];
  const loose = files.filter(x => !x.dirs.length).length;
  const single = roots.length === 1 && !loose ? roots[0] : null;
  const hasSub = single && (files.some(x => x.dirs.length > 1) || dirs.some(d => d.length > 1));
  const size = files.reduce((s, x) => s + x.file.size, 0);
  const dest = destId ? `nella cartella <b>${esc(folderPath(destId))}</b>` : `nei materiali di <b>${esc(c.name)}</b>`;
  const summary = unwrap => {
    const key = x => (unwrap ? x.slice(1) : x)[0];
    const tops = new Map();
    for (const x of files) { const k = key(x.dirs); if (k) tops.set(k, (tops.get(k) || 0) + 1); }
    for (const d of dirs) { const k = key(d); if (k && !tops.has(k)) tops.set(k, 0); }
    const direct = files.filter(x => !key(x.dirs)).length;
    return [...tops].sort((a, b) => natural(a[0], b[0])).map(([n, k]) => `<div class="plan-row">${I.folder}<b>${esc(n)}</b><span>${k} file</span></div>`).join('')
      + (direct ? `<div class="plan-row">${I.fileText}<b>File sciolti</b><span>${direct}</span></div>` : '');
  };
  return new Promise(res => {
    let done = false;
    const m = modal({
      title: single ? `Carica la cartella «${esc(single)}»` : `Carica ${roots.length} cartell${roots.length === 1 ? 'a' : 'e'}`,
      body: `<p class="muted" style="font-size:13px;line-height:1.5">${files.length} file · ${fmtSize(size)}, ${dest}. Le cartelle vengono ricreate uguali.</p>
        ${hasSub ? `<label class="plan-opt"><input type="checkbox" id="unwrap" ${norm(single) === norm(c.name) ? 'checked' : ''}><span>Non creare la cartella «${esc(single)}»: metti direttamente le cartelle che contiene</span></label>` : ''}
        <div class="plan" id="plan">${summary(false)}</div>${doppi.length ? doppioniHTML(files, doppi) : ''}`,
      footer: `<button class="btn ghost" data-close>Annulla</button><button class="btn accent" data-ok>${I.upload} Carica ${files.length} file</button>`,
      onClose: () => { if (!done) res(null); },
    });
    const box = $('#unwrap', m.el), redraw = () => { $('#plan', m.el).innerHTML = summary(!!box?.checked); };
    if (box) { box.onchange = redraw; redraw(); }
    const ok = $('[data-ok]', m.el);
    const scelte = doppi.length ? legaDoppioni(m, doppi, ok, sc => { const n = files.length - [...sc.values()].filter(v => v === 'salta').length; return `${I.upload} Carica ${n} file`; }) : () => new Map();
    ok.onclick = () => { done = true; m.close(); res({ unwrap: !!box?.checked, scelte: scelte() }); };
  });
}

function progress() {
  const el = document.createElement('div');
  el.className = 'toast up-prog';
  $('#toasts').appendChild(el);
  return { set: t => { el.textContent = t; }, done: () => el.remove() };
}

// carica file (con le loro cartelle) nell'esame c, dentro destId (null = fuori dalle cartelle).
// Restituisce gli id delle cartelle che hanno ricevuto file, per aprirle.
export async function uploadItems(c, { files, dirs = [] }, { destId = null, topicId = '' } = {}) {
  files = files.filter(x => !JUNK.test(x.file.name));
  if (!files.length && !dirs.length) { toast('Nessun file da caricare in quello che hai trascinato', 'err'); return []; }
  // i file già presenti nell'esame (stesso contenuto, o stesso nome con contenuto diverso): si sceglie cosa farne
  let doppi = [];
  try { doppi = await cercaDoppioni(c, files); } catch (e) { toast('Non riesco a controllare i doppioni: ' + e.message, 'err'); }
  let unwrap = false, scelte = new Map();
  if (dirs.length || files.some(x => x.dirs.length) || doppi.length) {
    const plan = dirs.length || files.some(x => x.dirs.length) ? await confirmPlan(c, files, dirs, destId, doppi) : await confermaDoppioni(files, doppi);
    if (!plan) return [];
    unwrap = plan.unwrap; scelte = plan.scelte;
  }
  const doppioDi = new Map(doppi.map(d => [d.i, d]));
  // i nomi già usati nell'esame (per «Tieni entrambi»: «nome (2).pdf»)
  const usati = new Set(S.materials.filter(m => m.course_id === c.id).map(m => (m.filename || '').toLowerCase()));
  const strip = d => (unwrap ? d.slice(1) : d);
  const cache = new Map(), touched = new Set();
  const ensure = async parts => {
    let parent = destId;
    for (let i = 0; i < parts.length; i++) {
      const key = parts.slice(0, i + 1).join('/');
      if (!cache.has(key)) cache.set(key, (await makeFolder(c.id, parts[i], parent)).id);
      parent = cache.get(key);
      if (i === 0) touched.add(parent);
    }
    return parent;
  };
  const bar = progress();
  let ok = 0, skipped = 0, failed = 0, replaced = 0, renamed = 0;
  try {
    for (const d of dirs) await ensure(strip(d));          // anche le cartelle vuote
    for (const [i, x] of files.entries()) {
      const f = x.file, d = doppioDi.get(i), scelta = d ? scelte.get(i) || 'salta' : null;
      if (scelta === 'salta') { skipped++; continue; }
      if (f.size > MAX) { failed++; toast(`${f.name}: troppo grande (max 200 MB)`, 'err'); continue; }
      bar.set(`Carico ${i + 1} di ${files.length} · ${f.name}`);
      try {
        if (scelta === 'sostituisci') {
          // il file nuovo prende il posto di quello vecchio (che va nel cestino), dov'era e con il suo titolo
          const qs = new URLSearchParams({ course_id: c.id, replace: d.m.id });
          const r = await api('upload?' + qs, { method: 'POST', raw: f, headers: { 'X-Filename': encodeURIComponent(f.name), 'X-Mime': f.type || '' } });
          const k = S.materials.findIndex(m => m.id === d.m.id);
          if (k >= 0) S.materials[k] = r.material; else S.materials.push(r.material);
          usati.add(f.name.toLowerCase());
          replaced++;
          continue;
        }
        const fid = await ensure(strip(x.dirs));
        const name = scelta === 'entrambi' ? nomeLibero(f.name, usati) : f.name;
        const qs = new URLSearchParams({ course_id: c.id, topic_id: topicId || '', folder_id: fid || '', title: name.replace(/\.[^.]+$/, '') });
        S.materials.push(await api('upload?' + qs, { method: 'POST', raw: f, headers: { 'X-Filename': encodeURIComponent(name), 'X-Mime': f.type || '' } }));
        usati.add(name.toLowerCase());
        if (scelta === 'entrambi') renamed++; else ok++;
      } catch (e) { failed++; toast(`${f.name}: ${e.message}`, 'err'); }
    }
  } catch (e) {
    toast('Non riesco a creare le cartelle: ' + e.message, 'err');
  } finally {
    bar.done();
    changed('materials');
  }
  // il riepilogo: caricati (con il loro nome), rinominati («nome (2)»), sostituiti, saltati, non riusciti
  const parts = [`${ok} file caricat${ok === 1 ? 'o' : 'i'}`];
  if (renamed) parts.push(`${renamed} rinominat${renamed === 1 ? 'o' : 'i'}`);
  if (replaced) parts.push(`${replaced} sostituit${replaced === 1 ? 'o' : 'i'}`);
  if (skipped) parts.push(`${skipped} saltat${skipped === 1 ? 'o' : 'i'}`);
  if (failed) parts.push(`${failed} non riuscit${failed === 1 ? 'o' : 'i'}`);
  toast(parts.join(' · ') + (failed ? '' : ' ✓'), failed && !(ok + renamed + replaced) ? 'err' : '', { ms: 6000 });
  if (destId) touched.add(destId);
  return [...touched];
}

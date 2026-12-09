// ============ LABORATORIO CIRCUITI ============
// Funzione facoltativa di un esame (courses.features.circuiti, es. per Elettronica o Elettrotecnica): nel tutor
// compare il laboratorio con lo schema 2D del circuito (le correnti scorrono nei fili) e la scheda in 3D.
// Spenta, l'esame resta identico a prima. Qui ci sono le impostazioni, usate dal modulo dell'esame e dal tutor.
import { S, db, api, changed } from './store.js';
import { esc, I, toast, modal } from './util.js';
import { figureAction } from './visual.js';
import { splitHTML, vgripHTML, sizeBtnHTML, applySplit, applyChat } from './split.js';
import { selettoreHTML, mostraLab, sceltaIniziale, piuLab, lkLabs } from './labsel.js';

export const LAB_OPTS = [
  ['schemi2d', 'Schemi e movimenti 2D'],
  ['flussi', 'Simulazione flussi'],
  ['vista3d', 'Visualizzazione 3D (stile KiCad)'],
];
const DEF = { abilitato: false, on: false, schemi2d: true, flussi: true, vista3d: true };

// le impostazioni del laboratorio di un esame, sempre complete. abilitato = attivato in Modifica esame (da lì in poi
// l'interruttore resta nel pannello del tutor); on = acceso adesso. labOf dà null se il laboratorio è spento
export const labCfg = c => {
  const src = c?.features?.circuiti || {}, f = { ...DEF, ...src };
  if (typeof src.abilitato !== 'boolean') f.abilitato = !!f.on;   // salvato prima dell'interruttore nel tutor
  if (!f.abilitato) f.on = false;
  return f;
};
export const labOf = c => { const f = labCfg(c); return f.on ? f : null; };
// il server sa già salvare la funzione? (dopo l'aggiornamento ogni esame ha il campo features, anche vuoto)
export const labReady = () => !S.courses.length || S.courses.some(c => c.features !== undefined);
// senza schema 2D e senza scheda 3D non ci sarebbe niente da mostrare
const NO_VIEW = 'Serve almeno una vista: lo schema 2D o la scheda 3D';

async function save(c, cfg) {
  await db.set('courses', c.id, { features: { ...(c.features || {}), circuiti: cfg } });
}

// ---------------------------------------------------------------- nel modulo dell'esame
// Qui l'interruttore attiva il laboratorio per l'esame (abilitato); accenderlo e spegnerlo si fa poi dal tutor
export function labFormHTML(c) {
  const f = labCfg(c), ok = labReady();
  const note = !ok ? 'Si potrà attivare dopo il riavvio del server della Life SuiteU.'
    : `Una volta attivato, nel Tutor AI lo accendi e lo spegni dal pannello a destra, senza tornare qui.${f.abilitato && !f.on ? ' Adesso è spento: lo riaccendi da lì.' : ''}`;
  return `<div class="f full lab-form">Funzioni dell'esame
    <div class="lab-card ${f.abilitato ? 'on' : ''}">
      <label class="switch lab-sw"><span class="lab-sw-t"><i class="lab-ic">${I.circuit}</i><span><b>Laboratorio circuiti</b>
        <small>Il tutor disegna i circuiti con le correnti che scorrono e la scheda in 3D. Per Elettronica, Elettrotecnica, Reti logiche…</small></span></span>
        <input type="checkbox" name="lab_on" ${f.abilitato ? 'checked' : ''} ${ok ? '' : 'disabled'}></label>
      <div class="lab-opts">${LAB_OPTS.map(([k, l]) => `<label class="lab-ck"><input type="checkbox" name="lab_${k}" ${f[k] ? 'checked' : ''} ${f.abilitato && ok ? '' : 'disabled'}><span>${l}</span></label>`).join('')}</div>
    </div>
    <span class="lab-note">${note}</span></div>`;
}

export function bindLabForm(form) {
  const on = form.lab_on;
  if (!on) return;
  const sync = () => {
    form.querySelector('.lab-card').classList.toggle('on', on.checked);
    LAB_OPTS.forEach(([k]) => { form['lab_' + k].disabled = !on.checked || on.disabled; });
  };
  on.addEventListener('change', sync);
  ['schemi2d', 'vista3d'].forEach(k => form['lab_' + k].addEventListener('change', e => {
    if (!form.lab_schemi2d.checked && !form.lab_vista3d.checked) { e.target.checked = true; toast(NO_VIEW, 'err'); }
  }));
}

export function labFormValue(form, c) {
  if (!form.lab_on || form.lab_on.disabled) return undefined;
  // attivarlo qui lo accende; se era già attivato resta acceso o spento come l'hai lasciato nel tutor
  // (salvare l'esame per cambiare la data non lo riaccende)
  const prev = labCfg(c), ab = form.lab_on.checked;
  const cfg = { abilitato: ab, on: ab && (prev.abilitato ? prev.on : true) };
  LAB_OPTS.forEach(([k]) => { cfg[k] = form['lab_' + k].checked; });
  return { ...(c?.features || {}), circuiti: cfg };
}

// ---------------------------------------------------------------- nel tutor
// il riquadro in cima al pannello di destra, in ogni esame dove il laboratorio è attivato: l'interruttore lo accende e
// lo spegne (spento, il riquadro resta qui per riaccenderlo); acceso, sotto ci sono le tre spunte e gli esempi.
// Il titolo «Impostazioni tutor AI» lo mette studio.js, sopra i riquadri dei laboratori attivati (circuiti e molecole)
export function labSetHTML(c, f) {
  return `<div class="lab-set"><h4>Impostazioni tutor AI</h4>${labCardHTML(c, f)}</div>`;
}
export function labCardHTML(c, f) {
  return `<div class="lab-card ${f.on ? 'on' : ''}">
      <label class="switch lab-sw"><span class="lab-sw-t"><i class="lab-ic">${I.circuit}</i><span><b>Laboratorio circuiti</b>
        <small>${f.on ? `Ottimizzato per l'esame di ${esc(c.name)}` : 'Spento: riaccendilo da qui quando ti serve'}</small></span></span>
        <input type="checkbox" data-labset="on" ${f.on ? 'checked' : ''}></label>
      ${f.on ? `<div class="lab-opts">${LAB_OPTS.map(([k, l]) => `<label class="lab-ck"><input type="checkbox" data-labset="${k}" ${f[k] ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
      <div class="lab-exrow">Esempi: ${EX.map(([k, , s]) => `<button type="button" class="linkish" data-lab-ex="${k}">${s}</button>`).join(' · ')}
        — <button type="button" class="linkish" data-lab-saveex title="Crea la cartella «Circuiti» nei materiali dell'esame con i tre esempi, da riaprire quando vuoi">salvali nei materiali</button></div>` : ''}
    </div>`;
}

// tre circuiti pronti, per provare il laboratorio senza chiedere niente al tutor (sono in circuit.js)
const EX = [['partitore', 'Partitore di tensione', 'partitore'], ['transistor', 'Transistor come interruttore', 'transistor'], ['logica', 'Porta logica', 'porta logica']];
const EMPTY_2D = `<div class="lab-empty"><i>${I.circuit}</i><b>Ancora nessun circuito</b><span>Chiedi al tutor di disegnarti un circuito: lo schema comparirà qui, con le correnti che scorrono nei fili.</span>
  <div class="lab-ex"><small>Oppure prova un esempio</small>${EX.map(([k, l]) => `<button type="button" class="btn ghost sm" data-lab-ex="${k}">${l}</button>`).join('')}</div></div>`;
const EMPTY_3D = `<div class="lab-empty"><i>${I.cube}</i><b>La scheda in 3D</b><span>Qui vedrai il circuito montato su una scheda, da ruotare e ingrandire con il mouse o con le dita.</span></div>`;

// il laboratorio al centro: schema 2D sopra, scheda 3D sotto (solo le viste scelte). data-lk dice se, ridisegnando
// la pagina, si può tenere quello che c'è già (stesso esame, stesse viste): così il disegno non riparte ogni volta.
// Con tutte e due le viste, tra i pannelli c'è la maniglia e in ogni intestazione il pulsante a scatti (split.js);
// a sinistra, la maniglia per la larghezza della chat
// labs: i laboratori accesi nell'esame (con più di uno, in cima il selettore); nascosto: se ne vede un altro
export function labStageHTML(c, f, { labs = [], nascosto = false } = {}) {
  const both = f.schemi2d && f.vista3d, entrambi = labs.length > 1;
  const pane = (k, ic, title, sub, empty) => `<div class="lab-pane" data-lab-pane="${k}">
      <div class="lab-h"><h4><i>${ic}</i>${title}${sub ? ` <small>${sub}</small>` : ''}</h4><span class="lab-tools" id="lab-${k}-tools"></span>${both ? sizeBtnHTML(k) : ''}</div>
      <div class="lab-body" id="lab-${k}">${empty}</div></div>`;
  return `<section class="lab-stage" data-lab="circ" aria-label="Laboratorio circuiti" data-lk="${c.id}|${+f.schemi2d}|${+f.flussi}|${+f.vista3d}|${lkLabs(labs)}"${nascosto ? ' hidden' : ''}>${vgripHTML()}
    ${entrambi ? selettoreHTML('circ', labs) : ''}
    ${f.schemi2d ? pane('2d', I.circuit, 'Schemi 2D e movimenti', '', EMPTY_2D) : ''}
    ${both ? splitHTML() : ''}
    ${f.vista3d ? pane('3d', I.cube, 'Visualizzazione 3D', 'stile KiCad', EMPTY_3D) : ''}
  </section>`;
}

// ---------------------------------------------------------------- quale circuito c'è nel laboratorio
// Di solito l'ultimo arrivato nella chat; toccando una scheda della chat (o con le frecce) si sceglie un altro.
let circMod = null;
const loadCirc = () => circMod || (circMod = import('./circuit.js').catch(e => { circMod = null; throw e; }));
const ST = { course: null, key: null, seen: new Set() };
let scanT = 0, showTok = 0;
const chatCircs = () => [...document.querySelectorAll('#tutor-chat figure.circ')].filter(f => f._circ);
const stagePane = () => document.getElementById('lab-2d') || document.getElementById('lab-3d');
const stageEl = () => document.querySelector('.lab-stage[data-lab="circ"]');
const stageOn = () => { const s = stageEl(); return !!s && !s.hidden && getComputedStyle(s).display !== 'none'; };

// da studio.render(), con il laboratorio nuovo o quello di prima rimesso al suo posto
export function labMount(c) {
  // per prime le misure scelte (divisori), così la pagina compare già con quelle
  const stage = stageEl();
  applySplit(stage); applyChat(stage?.closest('.tutor'));
  if (ST.course !== c.id) Object.assign(ST, { course: c.id, key: null, seen: new Set() });
  scan();
}
const anchMolecole = piuLab;   // ci sono anche altri laboratori (molecole, codice): si danno il cambio
document.addEventListener('ls:circuit', e => {
  if (!e.target.closest?.('#tutor-chat')) return;
  clearTimeout(scanT); scanT = setTimeout(scan, 30);
});

function scan() {
  const keys = chatCircs().map(f => f._circ.key), fresh = keys.filter(k => !ST.seen.has(k));
  // un circuito nuovo nella chat va subito nel laboratorio; ma quando la chat si carica, se hai già scelto un esempio
  // o un file dei materiali, resta quello
  const prima = ST.seen.size === 0;
  if (fresh.length && !(prima && ST.key)) ST.key = fresh[fresh.length - 1];
  keys.forEach(k => ST.seen.add(k));
  // con anche il Laboratorio molecole: un circuito nuovo (non all'apertura della chat) porta ai circuiti
  if (anchMolecole()) { if (fresh.length && !prima) mostraLab('circ', ST.course); else if (prima) sceltaIniziale(ST.course); }
  show();
}

async function show() {
  const tok = ++showTok;
  chatCircs().forEach(f => f.classList.toggle('sel', f._circ.key === ST.key));
  const host = document.getElementById('lab-2d'), tools = document.getElementById('lab-2d-tools');
  if (!host && !document.getElementById('lab-3d')) return;
  let item = null;
  if (ST.key?.startsWith('esempio:')) item = { key: ST.key, ex: ST.key.slice(8) };
  else if (ST.key?.startsWith('file:')) { const f = FILES.get(ST.key.slice(5)); if (f) item = { key: ST.key, file: f.id, spec: f.spec, code: f.code, title: f.title }; }
  else { const f = chatCircs().find(x => x._circ.key === ST.key); if (f) item = { key: ST.key, spec: f._circ.spec, code: f._circ.code }; }
  if (!item) {
    if (host?.dataset.key) { host._view?.view?.destroy(); host.dataset.key = ''; host._view = null; host.innerHTML = EMPTY_2D; }
    if (tools) tools.innerHTML = '';
    show3D(null, null, tok);
    return;
  }
  const m = await loadCirc();
  if (tok !== showTok) return;
  const spec = item.ex ? m.parseCircuit(m.EXAMPLES[item.ex]) : item.spec;
  if (item.ex) item.code = JSON.stringify(m.EXAMPLES[item.ex], null, 1);
  if (host && host.dataset.key !== item.key) {
    host._view?.view?.destroy();
    host.dataset.key = item.key;
    const flows = labCfg(S.courses.find(c => c.id === ST.course)).flussi;
    try { host._view = m.renderStage(host, spec, { flows, code: item.code }); }
    catch (err) { host._view = null; host.innerHTML = `<div class="lab-empty"><b>Non riesco a disegnare questo circuito</b><span>${esc(err.message)}</span></div>`; }
  }
  if (host && tools) tools.innerHTML = navHTML(item) + expHTML('');
  show3D(item, spec, tok);
}

// frecce tra i circuiti della chat, oppure "Esempio" con la ✕ per chiuderlo
function navHTML(item) {
  const list = chatCircs(), i = list.findIndex(f => f._circ.key === item.key);
  const nav = !item.ex && !item.file && list.length > 1
    ? `<span class="lab-nav"><button type="button" class="icon-btn xs" data-lab-nav="-1" ${i <= 0 ? 'disabled' : ''} title="Circuito precedente della chat">${I.left}</button><small>${i + 1} di ${list.length}</small><button type="button" class="icon-btn xs" data-lab-nav="1" ${i >= list.length - 1 ? 'disabled' : ''} title="Circuito successivo della chat">${I.right}</button></span>` : '';
  const ex = item.ex || item.file ? `<span class="lab-expill">${item.ex ? 'Esempio' : 'Dai materiali'}</span><button type="button" class="icon-btn xs" data-lab-act="close" title="Chiudi">${I.x}</button>` : '';
  return nav + ex;
}
// Scarica e Salva: lo schema in SVG (k = '') o la scheda 3D in PNG (k = '3')
const expHTML = k => `<button type="button" class="icon-btn xs" data-lab-act="dl${k}" title="Scarica ${k ? 'la scheda 3D (PNG)' : 'lo schema (SVG)'}">${I.download}</button>`
  + `<button type="button" class="icon-btn xs" data-lab-act="save${k}" title="Salva nei materiali (${k ? 'PNG' : 'SVG'})">${I.save}</button>`;

// ---------------------------------------------------------------- la scheda in 3D, sotto lo schema
// Una sola vista 3D nel laboratorio, riusata quando cambia il circuito. Lo stato (interruttori, ingressi, correnti) lo tiene
// lo schema 2D; se lo schema è spento, lo tiene il laboratorio. Three.js si carica solo qui.
let c3Mod = null, v3 = null, sess = null, v3title = '', pending3D = false;
const lazy3D = new ResizeObserver(es => es.forEach(e => {
  if (pending3D && e.contentRect.width > 0 && e.contentRect.height > 0) { pending3D = false; show(); }
}));
const load3D = () => c3Mod || (c3Mod = import('./circuit3d.js').catch(e => { c3Mod = null; throw e; }));
const view2D = () => document.getElementById('lab-2d')?._view?.view || null;
async function show3D(item, spec, tok) {
  const host = document.getElementById('lab-3d'), tools = document.getElementById('lab-3d-tools');
  if (v3 && (!host || !host.contains(v3.el))) { v3.dispose(); v3 = null; }
  if (!host) return;
  if (!item) {
    if (v3) { v3.dispose(); v3 = null; }
    if (host.dataset.key) { host.dataset.key = ''; host.innerHTML = EMPTY_3D; }
    if (tools) tools.innerHTML = '';
    return;
  }
  if (host.dataset.key === item.key && v3) { if (tools) tools.innerHTML = (view2D() ? '' : navHTML(item)) + expHTML('3'); return; }
  // la vista 3D nasce solo con il laboratorio a schermo: in una finestra stretta (o sul telefono) resta la chat
  // e la scheda grafica non lavora per niente; quando il laboratorio compare, la vista si crea da sola
  lazy3D.observe(host);
  if (!v3 && !stageOn()) { pending3D = true; return; }
  let m3, m;
  try { [m3, m] = await Promise.all([load3D(), loadCirc()]); }
  catch { host.innerHTML = '<div class="lab-empty"><b>Vista 3D non disponibile</b><span>Non riesco a caricare la libreria 3D.</span></div>'; return; }
  if (tok !== showTok) return;
  if (!v3) {
    host.innerHTML = '';
    v3 = m3.createViewer(host, {
      onPick: id => { view2D()?.select(id); v3?.select(id); },
      onToggle: id => { const v2 = view2D(); if (v2) v2.toggle(id); else sess?.toggle(id); },
    });
  }
  host.dataset.key = item.key; v3title = spec.titolo;
  const v2 = view2D();
  if (v2) { sess = null; v3.show(spec, v2.L, v2.sim, v2.state); }
  else {
    const L = m.layout(spec), st = { sw: Object.create(null), ins: Object.create(null) };
    sess = {
      sim: m.simulate(spec, st),
      toggle(id) {
        const it = L.items.find(x => x.uid === id);
        if (it?.tipo === 'SW') st.sw[it.id] = !(it.id in st.sw ? st.sw[it.id] : !!it.opts.chiuso);
        else if (it?.tipo === 'IN') st.ins[it.id] = (this.sim.logic?.val.get(it.id) ?? it.val) ? 0 : 1;
        else return;
        this.sim = m.simulate(spec, st); v3?.update(this.sim, st);
      },
    };
    v3.show(spec, L, sess.sim, st);
  }
  if (tools) tools.innerHTML = (v2 ? '' : navHTML(item)) + expHTML('3');
}
// lo schema 2D ricalcola (interruttore, ingresso) o seleziona un componente: la scheda 3D lo segue
document.addEventListener('ls:circsim', e => { if (e.target.closest?.('#lab-2d')) v3?.update(e.detail.sim, e.detail.st); });
document.addEventListener('ls:circsel', e => { if (e.target.closest?.('#lab-2d')) v3?.select(e.detail.id); });

export function labNav(step) {
  const list = chatCircs(), f = list[list.findIndex(x => x._circ.key === ST.key) + step];
  if (f) { ST.key = f._circ.key; show(); }
}
// una scheda di circuito nella chat: con il laboratorio a schermo, il circuito va lì
export function labPick(fig) {
  if (fig?._circ && !stageOn() && stageEl() && anchMolecole()) mostraLab('circ', ST.course);
  if (!fig?._circ || !stageOn() || !stagePane()) return false;
  ST.key = fig._circ.key; show();
  return true;
}
export function labAction(btn, c) {
  const act = btn.dataset.labAct;
  if (act === 'close') { const list = chatCircs(); ST.key = list.length ? list[list.length - 1]._circ.key : null; return show(); }
  if (act === 'dl3' || act === 'save3') {
    if (v3) figureAction(act === 'dl3' ? 'dl' : 'save', { _title: `${v3title} (scheda 3D)`, _export: () => v3.exportPNG() }, { courseId: c.id }, btn);
    return;
  }
  const v = document.getElementById('lab-2d')?._view;
  if (v) figureAction(act, { _title: v.title, _export: v.export }, { courseId: c.id }, btn);
}
export async function labExample(name) {
  const m = await loadCirc();
  if (!m.EXAMPLES[name]) return;
  if (stageEl() && !stageOn() && anchMolecole()) mostraLab('circ', ST.course);
  if (stageOn() && stagePane()) { ST.key = 'esempio:' + name; return show(); }
  // senza il laboratorio a schermo (finestra stretta, PDF accanto, telefono) l'esempio si apre in una finestra
  const spec = m.parseCircuit(m.EXAMPLES[name]);
  const md = modal({ title: esc(spec.titolo), wide: true, body: '<div class="lab-modal"></div>', footer: '<button class="btn accent" data-close>Chiudi</button>' });
  m.renderStage(md.el.querySelector('.lab-modal'), spec);
}

// ---------------------------------------------------------------- circuiti salvati nei materiali (file .circuito.svg)
// Il file è l'immagine dello schema con dentro la descrizione del circuito: qui si riapre nel laboratorio, interattivo.
const FILES = new Map();   // id del materiale → { id, title, code, spec }
export async function labOpenFile(id) {
  const mat = S.materials.find(x => x.id === id);
  if (!mat) return;
  try {
    const m = await loadCirc();
    if (!FILES.has(id)) {
      const text = await (await fetch(`/api/files/${id}`, { credentials: 'same-origin' })).text();
      FILES.set(id, { id, title: mat.title, ...m.readCircuitFile(text) });
    }
    const f = FILES.get(id);
    if (stageEl() && !stageOn() && anchMolecole()) mostraLab('circ', ST.course);
    if (stageOn() && stagePane()) { ST.key = 'file:' + id; return show(); }
    const md = modal({ title: esc(f.spec.titolo), wide: true, body: '<div class="lab-modal"></div>', footer: '<button class="btn accent" data-close>Chiudi</button>' });
    m.renderStage(md.el.querySelector('.lab-modal'), f.spec, { code: f.code });
  } catch (err) { toast('Non riesco ad aprire il circuito: ' + err.message, 'err'); }
}

// "salvali nei materiali": la cartella «Circuiti» dell'esame con i tre esempi (quelli già salvati non si ripetono)
export async function labSaveExamples(c, btn) {
  if (btn) btn.disabled = true;
  try {
    const m = await loadCirc();
    let folder = S.folders.find(f => f.course_id === c.id && !f.parent_id && f.name === 'Circuiti');
    if (!folder) folder = await db.add('folders', { course_id: c.id, parent_id: null, name: 'Circuiti' });
    let n = 0;
    for (const ex of Object.values(m.EXAMPLES)) {
      const name = `${ex.titolo}.circuito.svg`;
      if (S.materials.some(x => x.course_id === c.id && x.folder_id === folder.id && x.filename === name)) continue;
      const qs = new URLSearchParams({ course_id: c.id, folder_id: folder.id, title: ex.titolo });
      const r = await api('upload?' + qs, { method: 'POST', raw: m.circuitFile(ex), headers: { 'X-Filename': encodeURIComponent(name), 'X-Mime': 'image/svg+xml' } });
      S.materials.push(r); n++;
    }
    changed('materials');
    toast(n ? `${n === 1 ? 'Salvato 1 circuito' : `Salvati ${n} circuiti`} nella cartella «Circuiti» ✓` : 'Gli esempi sono già nella cartella «Circuiti»');
  } catch (err) { toast('Non riesco a salvarli: ' + err.message, 'err'); }
  finally { if (btn) btn.disabled = false; }
}

// una spunta del riquadro nel tutor: salva subito. L'interruttore accende e spegne il laboratorio solo in questo esame:
// spento, il tutor torna a due colonne e il riquadro resta nel pannello, pronto per riaccenderlo
export async function onLabSet(c, input) {
  const k = input.dataset.labset, cfg = { ...labCfg(c), [k]: input.checked };
  if (!cfg.schemi2d && !cfg.vista3d) { input.checked = true; return toast(NO_VIEW, 'err'); }
  try {
    await save(c, cfg);
    // i circuiti già nella chat seguono subito "Simulazione flussi" e "Vista 3D" (il laboratorio al centro si ridisegna da solo)
    const figs = [...document.querySelectorAll('#tutor-chat figure.circ')].filter(f => f._circ);
    if (k === 'on' || k === 'flussi') figs.forEach(f => f._view?.setFlows?.(cfg.on && cfg.flussi));
    if ((k === 'on' || k === 'vista3d') && figs.length) { const m = await loadCirc(); figs.forEach(f => m.setChat3D(f, cfg.on && cfg.vista3d)); }
  } catch (e) { input.checked = !input.checked; toast(e.message, 'err'); }
}

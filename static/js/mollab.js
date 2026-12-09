// ============ LABORATORIO MOLECOLE ============
// Funzione facoltativa di un esame (courses.features.molecole, es. per Chimica): nel tutor compare il laboratorio con la
// struttura della molecola (Lewis, scheletro, formule limite), la scheda informazioni e il modello 3D. Spenta, l'esame
// resta identico a prima. Gemello del Laboratorio circuiti (lab.js): stesso modulo dell'esame, stesso interruttore nel
// pannello del tutor, stesso laboratorio al centro con le stesse maniglie (split.js).
import { S, db } from './store.js';
import { esc, I, toast, modal } from './util.js';
import { figureAction } from './visual.js';
import { splitHTML, vgripHTML, sizeBtnHTML, applySplit, applyChat } from './split.js';
import { selettoreHTML, mostraLab, sceltaIniziale, piuLab, lkLabs } from './labsel.js';

export const MOL_OPTS = [
  ['struttura2d', 'Struttura 2D (Lewis e scheletro)'],
  ['modello3d', 'Modello 3D'],
  ['scheda', 'Scheda informazioni'],
  ['tavola', 'Tavola periodica'],
];
// tavola: la tavola periodica al posto della struttura 2D e del modello 3D (ptable.js); spenta, il laboratorio è come prima
const DEF = { abilitato: false, on: false, struttura2d: true, modello3d: true, scheda: true, tavola: false };

// le impostazioni del laboratorio di un esame, sempre complete; molOf dà null se è spento
export const molCfg = c => {
  const src = c?.features?.molecole || {}, f = { ...DEF, ...src };
  if (typeof src.abilitato !== 'boolean') f.abilitato = !!f.on;
  if (!f.abilitato) f.on = false;
  return f;
};
export const molOf = c => { const f = molCfg(c); return f.on ? f : null; };
// il server sa salvare la funzione? (dopo l'aggiornamento il server la elenca; prima del riavvio no)
export const molReady = () => (S.server?.features || []).includes('molecole');
const NO_VIEW = 'Serve almeno una vista: la struttura 2D o il modello 3D';

// ---------------------------------------------------------------- nel modulo dell'esame
export function molFormHTML(c) {
  const f = molCfg(c), ok = molReady();
  const note = !ok ? 'Si potrà attivare dopo il riavvio del server della Life SuiteU.'
    : `Una volta attivato, nel Tutor AI lo accendi e lo spegni dal pannello a destra.${f.abilitato && !f.on ? ' Adesso è spento: lo riaccendi da lì.' : ''}`;
  return `<div class="f full lab-form">
    <div class="lab-card mol ${f.abilitato ? 'on' : ''}">
      <label class="switch lab-sw"><span class="lab-sw-t"><i class="lab-ic mol">${I.molecule}</i><span><b>Laboratorio molecole</b>
        <small>Il tutor disegna molecole e ioni (struttura di Lewis, formula a scheletro, modello 3D); massa molare, forma e polarità le calcola l'app. Per Chimica, Biochimica…</small></span></span>
        <input type="checkbox" name="mol_on" ${f.abilitato ? 'checked' : ''} ${ok ? '' : 'disabled'}></label>
      <div class="lab-opts">${MOL_OPTS.map(([k, l]) => `<label class="lab-ck"><input type="checkbox" name="mol_${k}" ${f[k] ? 'checked' : ''} ${f.abilitato && ok ? '' : 'disabled'}><span>${l}</span></label>`).join('')}</div>
    </div>
    <span class="lab-note">${note}</span></div>`;
}
export function bindMolForm(form) {
  const on = form.mol_on;
  if (!on) return;
  const sync = () => {
    form.querySelector('.lab-card.mol').classList.toggle('on', on.checked);
    MOL_OPTS.forEach(([k]) => { form['mol_' + k].disabled = !on.checked || on.disabled; });
  };
  on.addEventListener('change', sync);
  ['struttura2d', 'modello3d'].forEach(k => form['mol_' + k].addEventListener('change', e => {
    if (!form.mol_struttura2d.checked && !form.mol_modello3d.checked) { e.target.checked = true; toast(NO_VIEW, 'err'); }
  }));
}
// attivarlo qui lo accende; se era già attivato resta acceso o spento come l'hai lasciato nel tutor
// (mai attivato e lasciato spento: non si scrive niente, l'esame resta identico a prima)
export function molFormValue(form, c) {
  if (!form.mol_on || form.mol_on.disabled) return undefined;
  const prev = molCfg(c), ab = form.mol_on.checked;
  if (!ab && !prev.abilitato && !c?.features?.molecole) return undefined;
  const cfg = { abilitato: ab, on: ab && (prev.abilitato ? prev.on : true) };
  MOL_OPTS.forEach(([k]) => { cfg[k] = form['mol_' + k].checked; });
  return cfg;
}

// ---------------------------------------------------------------- nel pannello del tutor
const ESEMPI = [['acqua', 'H₂O'], ['anidride-carbonica', 'CO₂'], ['ammoniaca', 'NH₃'], ['metano', 'CH₄'], ['benzene', 'benzene'], ['nitrato', 'NO₃⁻'], ['cloruro-di-sodio', 'NaCl']];
// le molecole salvate nei materiali dell'esame (file .molecola.svg, dal laboratorio o dalla chat), le più recenti prima
const isMolFile = m => /\.molecola\.svg$/i.test(m?.filename || '');
export const mieMolecole = c => S.materials.filter(m => m.course_id === c.id && isMolFile(m)).sort((a, b) => b.created_at.localeCompare(a.created_at));
const nomeFile = m => (m.title || m.filename || '').replace(/\.molecola\.svg$/i, '').replace(/\s*\(tutor, [^)]*\)$/, '');
export function molCardHTML(c, f) {
  const mie = f.on ? mieMolecole(c) : [];
  return `<div class="lab-card mol ${f.on ? 'on' : ''}">
      <label class="switch lab-sw"><span class="lab-sw-t"><i class="lab-ic mol">${I.molecule}</i><span><b>Laboratorio molecole</b>
        <small>${f.on ? `Ottimizzato per l'esame di ${esc(c.name)}` : 'Spento: riaccendilo da qui quando ti serve'}</small></span></span>
        <input type="checkbox" data-molset="on" ${f.on ? 'checked' : ''}></label>
      ${f.on ? `<div class="lab-opts">${MOL_OPTS.map(([k, l]) => `<label class="lab-ck"><input type="checkbox" data-molset="${k}" ${f[k] ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
      <div class="lab-exrow">Esempi: ${ESEMPI.map(([k, t]) => `<button type="button" class="linkish" data-mol-ex="${k}">${t}</button>`).join(' · ')}
        — <button type="button" class="linkish" data-mol-lib title="Tutti i composti verificati, con la ricerca per nome o formula">libreria</button>${f.tavola ? ` · <button type="button" class="linkish" data-pt-open title="La tavola periodica con la scheda di ogni elemento">tavola periodica</button>` : ''}</div>
      ${mie.length ? `<div class="lab-exrow mol-mie">Le mie molecole: ${mie.slice(0, 6).map(m => `<button type="button" class="linkish" data-mol-file="${m.id}" title="Apri nel laboratorio">${esc(nomeFile(m))}</button>`).join(' · ')}${mie.length > 6 ? ` · <button type="button" class="linkish" data-tab="materiali">tutte (${mie.length})</button>` : ''}</div>` : ''}` : ''}
    </div>`;
}

// ---------------------------------------------------------------- «Le mie molecole» nella scheda Materiali
// le molecole salvate, con il loro disegno: toccandone una si riapre (con il laboratorio a schermo lì, altrimenti in una
// finestra con struttura e modello 3D)
export function molShelfHTML(c) {
  const mie = mieMolecole(c);
  return `<section class="mol-shelf"><div class="ms-h"><i class="lab-ic mol">${I.molecule}</i><span><span class="ms-t"><b>Le mie molecole</b>${mie.length ? ` <small>${mie.length}</small>` : ''}</span>
      <small class="ms-sub">${mie.length ? 'Tocca una molecola per riaprirla, con il modello 3D e i dati calcolati.' : 'Qui compaiono le molecole che salvi dal laboratorio o dalla chat con «Salva».'}</small></span>
      <button type="button" class="btn ghost sm" data-mol-lib>${I.bookOpen} Libreria</button></div>
    ${mie.length ? `<div class="ms-row">${mie.map(m => `<button type="button" class="ms-card" data-mol-file="${m.id}" title="Apri «${esc(nomeFile(m))}»"><span class="ms-img"><img src="/api/files/${m.id}" alt="" loading="lazy"></span><b>${esc(nomeFile(m))}</b><small>${esc(new Date(m.created_at).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }))}</small></button>`).join('')}</div>` : ''}
  </section>`;
}

// ---------------------------------------------------------------- il laboratorio al centro
const EMPTY_2D = `<div class="lab-empty"><i class="mol">${I.molecule}</i><b>Ancora nessuna molecola</b><span>Chiedi al tutor una molecola o uno ione: qui vedrai la struttura di Lewis, con doppietti e cariche formali, e i dati calcolati dall'app.</span>
  <div class="lab-ex"><small>Oppure apri un esempio</small>${ESEMPI.map(([k, t]) => `<button type="button" class="btn ghost sm" data-mol-ex="${k}">${t}</button>`).join('')}<button type="button" class="btn ghost sm" data-mol-lib>${I.bookOpen} Libreria</button></div></div>`;
const EMPTY_3D = `<div class="lab-empty"><i class="mol">${I.cube}</i><b>Il modello 3D</b><span>Qui vedrai la molecola in tre dimensioni, con gli angoli calcolati dall'app, da ruotare e ingrandire con il mouse o con le dita.</span>
  <div class="lab-ex"><button type="button" class="btn ghost sm" data-mol-lib>${I.bookOpen} Apri la libreria</button></div></div>`;
// labs: i laboratori accesi nell'esame (con più di uno, in cima il selettore); nascosto: se ne vede un altro
export function molStageHTML(c, f, { labs = [], nascosto = false } = {}) {
  if (f.tavola) return ptStageHTML(c, { labs, nascosto });
  const both = f.struttura2d && f.modello3d, entrambi = labs.length > 1;
  const pane = (k, ic, title, sub, empty) => `<div class="lab-pane" data-lab-pane="${k}">
      <div class="lab-h"><h4><i class="mol">${ic}</i>${title}${sub ? ` <small>${sub}</small>` : ''}</h4><span class="lab-tools" id="mol-${k}-tools"></span>${both ? sizeBtnHTML(k) : ''}</div>
      <div class="lab-body" id="mol-${k}">${empty}</div></div>`;
  return `<section class="lab-stage" data-lab="mol" aria-label="Laboratorio molecole" data-lk="mol|${c.id}|${+f.struttura2d}|${+f.modello3d}|${lkLabs(labs)}"${nascosto ? ' hidden' : ''}>${vgripHTML()}
    ${entrambi ? selettoreHTML('mol', labs) : ''}
    ${f.struttura2d ? pane('2d', I.molecule, 'Struttura 2D', '', EMPTY_2D) : ''}
    ${both ? splitHTML() : ''}
    ${f.modello3d ? pane('3d', I.cube, 'Modello 3D', '', EMPTY_3D) : ''}
  </section>`;
}
// con la «Tavola periodica»: un pannello solo, la tavola sopra e la scheda dell'elemento sotto, con la maniglia in mezzo.
// Le molecole intanto restano in memoria (ST.key): spegnendo la tavola torna l'ultima
const ptPane = (k, ic, title, size, body) => `<div class="lab-pane" data-lab-pane="${k}">
      <div class="lab-h"><h4><i class="mol">${ic}</i>${title}</h4><span class="lab-tools" id="mol-${k}-tools"></span>${sizeBtnHTML(size)}</div>
      <div class="lab-body" id="mol-${k}">${body}</div></div>`;
function ptStageHTML(c, { labs, nascosto }) {
  const entrambi = labs.length > 1;
  return `<section class="lab-stage" data-lab="mol" data-pt aria-label="Laboratorio molecole: tavola periodica" data-lk="mol|${c.id}|pt|${lkLabs(labs)}"${nascosto ? ' hidden' : ''}>${vgripHTML()}
    ${entrambi ? selettoreHTML('mol', labs) : ''}
    ${ptPane('pt', I.ptable, 'Tavola periodica', '2d', '')}
    ${splitHTML()}
    ${ptPane('pe', I.fileText, 'Elemento', '3d', '')}
  </section>`;
}

// ---------------------------------------------------------------- quale molecola c'è nel laboratorio
let molMod = null;
const loadMol = () => molMod || (molMod = import('./molecule.js').catch(e => { molMod = null; throw e; }));
const ST = { course: null, key: null, seen: new Set(), nuova: null };   // nuova: nome della molecola dell'avviso sulla tavola
let scanT = 0, showTok = 0;
const chatMols = () => [...document.querySelectorAll('#tutor-chat figure.mol')].filter(f => f._mol);
const stage = () => document.querySelector('.lab-stage[data-lab="mol"]');
const stageOn = () => { const s = stage(); return !!s && !s.hidden && getComputedStyle(s).display !== 'none'; };
const stagePane = () => document.getElementById('mol-2d') || document.getElementById('mol-3d');
const cfgOf = () => molCfg(S.courses.find(c => c.id === ST.course));

export function molMount(c) {
  const st = stage();
  applySplit(st); applyChat(st?.closest('.tutor'));
  if (ST.course !== c.id) Object.assign(ST, { course: c.id, key: null, seen: new Set(), nuova: null });
  if (!st?.hasAttribute('data-pt')) ST.nuova = null;   // tavola spenta: la molecola nuova è già a schermo
  scan();
  if (piuLab()) sceltaIniziale(c.id);
  if (st?.hasAttribute('data-pt')) montaTavola(st);
}

// ---------------------------------------------------------------- la tavola periodica
let ptMod = null;
const loadPt = () => ptMod || (ptMod = import('./ptable.js').catch(e => { ptMod = null; throw e; }));
// una volta sola per laboratorio (il laboratorio resta lo stesso quando la pagina si ridisegna)
async function montaTavola(st) {
  const host = st.querySelector('#mol-pt'), card = st.querySelector('#mol-pe');
  if (!host || host._pt) return;
  host._pt = true;
  try {
    const pt = await loadPt();
    if (!host.isConnected) return;
    // in cima, l'avviso di una molecola nuova del tutor (vedi scan)
    host.innerHTML = pt.tavolaHTML() + '<div class="pt-news" role="status" aria-live="polite"></div>';
    host._pt = pt.mountTavola(host, { card, tools: st.querySelector('#mol-pt-tools') });
    if (ST.nuova) avvisoTavola();
  } catch (err) { host._pt = null; host.innerHTML = `<div class="lab-empty"><b>Tavola periodica non disponibile</b><span>${esc(err.message)}</span></div>`; }
}
// una molecola nuova del tutor con la tavola aperta: la vista non cambia da sola, c'è l'avviso «Nuova molecola · Mostra»
// (Mostra spegne la tavola: torna il laboratorio con quella molecola, che è già in ST.key)
function avvisoTavola() {
  const box = document.querySelector('.lab-stage[data-pt] .pt-news');
  if (!box) return;
  const nome = (ST.nuova || '').trim();
  box.innerHTML = `<span class="pt-newsin"><i class="mol">${I.molecule}</i><span><b>Nuova molecola</b>${nome ? ` <small>${esc(nome)}</small>` : ''}</span>
    <button type="button" class="btn accent sm" data-pt-show>Mostra</button>
    <button type="button" class="icon-btn xs" data-pt-news-x title="Chiudi l'avviso" aria-label="Chiudi l'avviso">${I.x}</button></span>`;
}
export function chiudiAvviso() {
  ST.nuova = null;
  const box = document.querySelector('.lab-stage[data-pt] .pt-news');
  if (box) box.innerHTML = '';
}
// dal link «tavola periodica» del pannello: con la tavola a schermo ci porta il cursore, altrimenti (telefono, finestra
// stretta, PDF accanto) la apre in una finestra, con la scheda sotto
export async function apriTavola({ chiedi = null } = {}) {
  const st = stage(), host = st?.querySelector('#mol-pt');
  if (st?.hasAttribute('data-pt') && stageOn() && host?._pt?.focus) return host._pt.focus();
  try {
    const pt = await loadPt();
    const md = modal({ title: 'Tavola periodica', wide: true, body: `<div class="pt-modal"><div class="pt-mtools"></div>${pt.tavolaHTML()}<div class="pt-mcard"></div></div>`, footer: '<button class="btn accent" data-close>Chiudi</button>' });
    const box = md.el.querySelector('.pt-modal');
    pt.mountTavola(box, { card: box.querySelector('.pt-mcard'), tools: box.querySelector('.pt-mtools') });
    // «Chiedi al tutor» dalla finestra: la finestra si chiude e la domanda va nella chat (senza inviarla)
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-pt-ask]');
      if (!b) return;
      md.close();
      if (chiedi) setTimeout(() => chiedi(b.dataset.ptAsk), 0);
    });
  } catch (err) { toast('Non riesco ad aprire la tavola periodica: ' + err.message, 'err'); }
}
document.addEventListener('ls:molecule', e => {
  if (!e.target.closest?.('#tutor-chat')) return;
  clearTimeout(scanT); scanT = setTimeout(scan, 30);
});
function scan() {
  const keys = chatMols().map(f => f._mol.key), fresh = keys.filter(k => !ST.seen.has(k));
  const prima = ST.seen.size === 0;
  if (fresh.length && !(prima && ST.key)) ST.key = fresh[fresh.length - 1];
  keys.forEach(k => ST.seen.add(k));
  // una molecola nuova nella chat (non all'apertura): se c'è anche il laboratorio circuiti, si passa alle molecole
  if (fresh.length && !prima) mostraLab('mol', ST.course);
  else if (prima && piuLab()) sceltaIniziale(ST.course);
  // con la tavola periodica aperta la vista non cambia: c'è l'avviso
  if (fresh.length && !prima && stage()?.hasAttribute('data-pt')) {
    const f = chatMols().find(x => x._mol.key === ST.key);
    ST.nuova = f ? f._mol.m.an.spec.nome || f._mol.m.lib?.nome || ' ' : ' ';
    avvisoTavola();
  }
  show();
}
async function show() {
  const tok = ++showTok;
  chatMols().forEach(f => f.classList.toggle('sel', f._mol.key === ST.key));
  const host = document.getElementById('mol-2d'), tools = document.getElementById('mol-2d-tools');
  // niente struttura né modello (c'è la tavola periodica): la vista 3D di prima, se c'era, si chiude
  if (!host && !document.getElementById('mol-3d')) { if (v3) { v3.dispose(); v3 = null; } return; }
  let item = null;
  if (ST.key?.startsWith('esempio:')) item = { key: ST.key, ex: ST.key.slice(8) };
  else if (ST.key?.startsWith('file:')) { const f = FILES.get(ST.key.slice(5)); if (f) item = { key: ST.key, file: f.id, m: f.m }; }
  else { const f = chatMols().find(x => x._mol.key === ST.key); if (f) item = { key: ST.key, m: f._mol.m }; }
  if (!item) {
    if (host?.dataset.key) { host.dataset.key = ''; host._view = null; host.innerHTML = EMPTY_2D; }
    if (tools) tools.innerHTML = '';
    show3D(null, tok);
    return;
  }
  const mod = await loadMol();
  if (tok !== showTok) return;
  if (item.ex) { item.m = await esempio(item.ex); if (tok !== showTok) return; }
  if (host && host.dataset.key !== item.key) {
    host.dataset.key = item.key;
    try { host._view = mod.renderMolStage(host, item.m, { scheda: cfgOf().scheda }); }
    catch (err) { host._view = null; host.innerHTML = `<div class="lab-empty"><b>Non riesco a disegnare questa molecola</b><span>${esc(err.message)}</span></div>`; }
  }
  if (host && tools) tools.innerHTML = navHTML(item) + libHTML + expHTML;
  show3D(item, tok);
}

// ---------------------------------------------------------------- il modello 3D, sotto la struttura
// Una sola vista 3D nel laboratorio, riusata quando cambia la molecola; nasce solo con il laboratorio a schermo (in una
// finestra stretta o sul telefono la scheda grafica non lavora per niente). Three.js si carica solo qui.
// Con la struttura 2D spenta, il modello sta da solo: sotto ci sono la scheda informazioni e quella dell'elemento.
let m3Mod = null, v3 = null, v3m = null, pending3D = false;
const load3D = () => m3Mod || (m3Mod = import('./molecule3d.js').catch(e => { m3Mod = null; throw e; }));
const lazy3D = new ResizeObserver(es => es.forEach(e => {
  if (pending3D && e.contentRect.width > 0 && e.contentRect.height > 0) { pending3D = false; show(); }
}));
const view2D = () => document.getElementById('mol-2d')?._view?.view || null;
const solo3D = () => document.querySelector('#mol-3d > .mol-solo');
const exp3HTML = `<button type="button" class="icon-btn xs" data-mol-act="dl3" title="Scarica il modello 3D (PNG)">${I.download}</button>`
  + `<button type="button" class="icon-btn xs" data-mol-act="save3" title="Salva il modello 3D nei materiali (PNG)">${I.save}</button>`;
async function show3D(item, tok) {
  const host = document.getElementById('mol-3d'), tools = document.getElementById('mol-3d-tools');
  if (v3 && (!host || !host.contains(v3.el))) { v3.dispose(); v3 = null; }
  if (!host) return;
  if (!item) {
    if (v3) { v3.dispose(); v3 = null; }
    if (host.dataset.key) { host.dataset.key = ''; host.innerHTML = EMPTY_3D; }
    if (tools) tools.innerHTML = '';
    return;
  }
  const solo = !document.getElementById('mol-2d');
  if (host.dataset.key === item.key && v3) { if (tools) tools.innerHTML = (solo ? navHTML(item) + libHTML : '') + exp3HTML; return; }
  lazy3D.observe(host);
  if (!v3 && !stageOn()) { pending3D = true; return; }
  let m3, mod;
  try { [m3, mod] = await Promise.all([load3D(), loadMol()]); }
  catch { host.innerHTML = '<div class="lab-empty"><b>Modello 3D non disponibile</b><span>Non riesco a caricare la libreria 3D.</span></div>'; return; }
  if (tok !== showTok) return;
  if (!v3) {
    host.innerHTML = solo ? '<div class="mol-solo"><div class="lab-cap"></div><div class="m3-host"></div></div>' : '';
    v3 = m3.createMolViewer(solo ? host.querySelector('.m3-host') : host, { onPick: pick3D });
  }
  host.dataset.key = item.key; v3m = item.m;
  if (solo) mod.riempiSolo(solo3D(), item.m, { scheda: cfgOf().scheda });
  v3.show(item.m);
  if (tools) tools.innerHTML = (solo ? navHTML(item) + libHTML : '') + exp3HTML;
}
// un atomo toccato nel modello 3D: lo seguono il disegno 2D e la scheda dell'elemento
function pick3D(i) {
  const v2 = view2D();
  if (v2) v2.select(i);
  else if (solo3D() && v3m && molMod) molMod.then(mod => mod.setAtomo(solo3D(), v3m, i, { onPick: pick3D }));
  v3?.select(i);
}
// un atomo toccato nel disegno 2D (o nella sua scheda dell'elemento): il modello 3D lo segue
document.addEventListener('ls:molsel', e => { if (e.target.closest?.('#mol-2d')) v3?.select(e.detail.i); });
// le molecole della libreria, preparate una volta sola
const ESEMPI_PRONTI = new Map();
async function esempio(k) {
  if (!ESEMPI_PRONTI.has(k)) {
    const [mod, lib] = await Promise.all([loadMol(), import('./molib.js')]);
    const v = lib.LIBRERIA.find(x => x.k === k);
    if (!v) throw new Error('esempio sconosciuto');
    ESEMPI_PRONTI.set(k, mod.prepara(lib.descrizione(v)));
  }
  return ESEMPI_PRONTI.get(k);
}
function navHTML(item) {
  const list = chatMols(), i = list.findIndex(f => f._mol.key === item.key);
  const nav = !item.ex && !item.file && list.length > 1
    ? `<span class="lab-nav"><button type="button" class="icon-btn xs" data-mol-nav="-1" ${i <= 0 ? 'disabled' : ''} title="Molecola precedente della chat">${I.left}</button><small>${i + 1} di ${list.length}</small><button type="button" class="icon-btn xs" data-mol-nav="1" ${i >= list.length - 1 ? 'disabled' : ''} title="Molecola successiva della chat">${I.right}</button></span>` : '';
  const ex = item.ex || item.file ? `<span class="lab-expill mol">${item.ex ? 'Libreria' : 'Dai materiali'}</span><button type="button" class="icon-btn xs" data-mol-act="close" title="Chiudi">${I.x}</button>` : '';
  return nav + ex;
}
const libHTML = `<button type="button" class="icon-btn xs" data-mol-lib title="Libreria di molecole">${I.bookOpen}</button>`;
const expHTML = `<button type="button" class="icon-btn xs" data-mol-act="dl" title="Scarica il disegno (SVG)">${I.download}</button>`
  + `<button type="button" class="icon-btn xs" data-mol-act="save" title="Salva nei materiali (.molecola.svg)">${I.save}</button>`;

export function molNav(step) {
  const list = chatMols(), f = list[list.findIndex(x => x._mol.key === ST.key) + step];
  if (f) { ST.key = f._mol.key; show(); }
}
// una molecola della chat: con il laboratorio a schermo, va lì
export function molPick(fig) {
  if (!fig?._mol) return false;
  if (!stageOn()) {
    if (!stage() || !piuLab()) return false;
    mostraLab('mol', ST.course);
    if (!stageOn()) return false;
  }
  ST.key = fig._mol.key;
  // con la tavola periodica a schermo la molecola si apre in una finestra: la tavola resta dov'è
  if (!stagePane()) { const m = fig._mol.m; loadMol().then(mod => finestra(mod, m, mod.titoloMol(m))); return true; }
  show();
  return true;
}
export function molAction(btn, c) {
  const act = btn.dataset.molAct;
  if (act === 'close') { const list = chatMols(); ST.key = list.length ? list[list.length - 1]._mol.key : null; return show(); }
  if (act === 'dl3' || act === 'save3') {
    if (v3 && v3m) loadMol().then(mod => figureAction(act === 'dl3' ? 'dl' : 'save', { _title: `${mod.titoloMol(v3m)} (modello 3D)`, _export: () => v3.exportPNG() }, { courseId: c.id }, btn));
    return;
  }
  const v = document.getElementById('mol-2d')?._view;
  if (v) figureAction(act, { _title: v.title, _export: v.export }, { courseId: c.id }, btn);
}
// un esempio della libreria: nel laboratorio, oppure (laboratorio non a schermo) in una finestra
export async function molExample(k) {
  if (stage() && !stageOn() && piuLab()) mostraLab('mol', ST.course);
  if (stageOn() && stagePane()) { ST.key = 'esempio:' + k; return show(); }
  const [mod, m] = await Promise.all([loadMol(), esempio(k)]);
  finestra(mod, m, m.an.spec.nome);
}
// senza il laboratorio a schermo (finestra stretta, PDF accanto, telefono): una finestra con la struttura e, se l'esame
// lo vuole, il modello 3D sotto (con la maniglia in mezzo)
async function finestra(mod, m, titolo) {
  const f = cfgOf(), d2 = f.struttura2d !== false, d3 = !!f.modello3d;
  const body = d2 && d3 ? `<div class="mol-duo"><div class="mol-m2"></div>${splitHTML()}<div class="mol-3d"></div></div>`
    : d3 ? '<div class="mol-solo"><div class="lab-cap"></div><div class="m3-host"></div></div>' : '';
  const md = modal({ title: esc(titolo), wide: true, body: `<div class="lab-modal mol">${body}</div>`, footer: '<button class="btn accent" data-close>Chiudi</button>' });
  const box = md.el.querySelector('.lab-modal');
  if (!d3) { mod.renderMolStage(box, m, { scheda: f.scheda }); return; }
  let v = null, v2 = null;
  try {
    const m3 = await load3D();
    if (d2) {
      const duo = box.querySelector('.mol-duo');
      applySplit(duo);
      v2 = mod.renderMolStage(duo.querySelector('.mol-m2'), m, { scheda: f.scheda }).view;
      v = m3.createMolViewer(duo.querySelector('.mol-3d'), { onPick: i => { v2.select(i); v.select(i); } });
      box.addEventListener('ls:molsel', e => v.select(e.detail.i));
    } else {
      const solo = box.querySelector('.mol-solo');
      mod.riempiSolo(solo, m, { scheda: f.scheda });
      const pick = i => { mod.setAtomo(solo, m, i, { onPick: pick }); v.select(i); };
      v = m3.createMolViewer(solo.querySelector('.m3-host'), { onPick: pick });
    }
    v.show(m);
  } catch (err) {
    if (!v2) mod.renderMolStage(box, m, { scheda: f.scheda });
    toast('Il modello 3D non si riesce ad aprire: ' + err.message, 'err');
  }
}

// ---------------------------------------------------------------- la libreria: composti verificati, senza chiedere al tutor
// Ricerca per nome (tradizionale o IUPAC) o formula (H2SO4, so4, NO3-…); per ognuno formula, massa molare, forma e dove
// si incontra. Toccandone uno si apre nel laboratorio (o in una finestra, se il laboratorio non è a schermo)
export async function molLibrary({ apri = molExample } = {}) {
  const [mod, lib] = await Promise.all([loadMol(), import('./molib.js')]);
  const voci = lib.LIBRERIA.map(v => ({ v, info: mod.infoLibreria(v) })).filter(x => x.info);
  const chiave = ({ v, info }) => [v.nome, v.iupac, v.k, v.formula, info.formula, info.forma].map(mod.normCerca).join('|');
  voci.forEach(x => { x.cerca = chiave(x); });
  const riga = ({ v, info }) => `<button type="button" class="ml-row" data-mol-libpick="${v.k}">
      <span class="ml-f">${esc(info.formula)}</span>
      <span class="ml-n"><b>${esc(v.nome)}</b>${v.iupac && v.iupac.toLowerCase() !== v.nome.toLowerCase() ? `<small>IUPAC: ${esc(v.iupac)}</small>` : ''}</span>
      <span class="ml-d"><b>${esc(info.massa)} g/mol</b>${info.forma ? `<small>${esc(info.forma)}</small>` : ''}${info.risonanza ? `<small class="ml-res">${info.risonanza} formule limite</small>` : ''}</span>
      <span class="ml-w">${esc(v.dove || '')}</span></button>`;
  const elenco = q => {
    const n = mod.normCerca(q), trovate = voci.filter(x => !n || x.cerca.includes(n));
    if (!trovate.length) return `<div class="ml-none">Nessun composto per «${esc(q)}». La libreria ha i composti più usati nei corsi di chimica; per gli altri chiedi al tutor.</div>`;
    return lib.GRUPPI.map((g, i) => { const xs = trovate.filter(x => x.v.g === i); return xs.length ? `<h5>${esc(g)} <small>${xs.length}</small></h5>${xs.map(riga).join('')}` : ''; }).join('');
  };
  const md = modal({
    title: 'Libreria di molecole', wide: true,
    body: `<div class="ml"><input class="in ml-q" type="search" placeholder="Cerca per nome o formula (es. acqua, H2SO4, nitrato)" aria-label="Cerca nella libreria" autocomplete="off">
      <div class="ml-list">${elenco('')}</div><p class="ml-src">${voci.length} composti con la struttura controllata a mano; massa molare e forma le calcola l'app (pesi atomici IUPAC, VSEPR).</p></div>`,
  });
  const list = md.el.querySelector('.ml-list');
  md.el.querySelector('.ml-q').addEventListener('input', e => { list.innerHTML = elenco(e.target.value); list.scrollTop = 0; });
  md.el.querySelector('.ml-q').addEventListener('keydown', e => { if (e.key === 'Enter') { const b = list.querySelector('[data-mol-libpick]'); if (b) b.click(); } });
  list.addEventListener('click', e => {
    const b = e.target.closest('[data-mol-libpick]'); if (!b) return;
    md.close();
    apri(b.dataset.molLibpick);
  });
}

// ---------------------------------------------------------------- molecole salvate nei materiali (file .molecola.svg)
const FILES = new Map();   // id del materiale → { id, title, m }
export async function molOpenFile(id) {
  const mat = S.materials.find(x => x.id === id);
  if (!mat) return;
  try {
    const mod = await loadMol();
    if (!FILES.has(id)) {
      const text = await (await fetch(`/api/files/${id}`, { credentials: 'same-origin' })).text();
      FILES.set(id, { id, title: mat.title, ...mod.readMoleculeFile(text) });
    }
    const f = FILES.get(id);
    if (stage() && !stageOn() && piuLab()) mostraLab('mol', ST.course);
    if (stageOn() && stagePane()) { ST.key = 'file:' + id; return show(); }
    finestra(mod, f.m, f.m.an.spec.nome || mat.title);
  } catch (err) { toast('Non riesco ad aprire la molecola: ' + err.message, 'err'); }
}

// una spunta del riquadro nel tutor: salva subito. L'interruttore accende e spegne il laboratorio solo in questo esame
export async function onMolSet(c, input) {
  try { if (!(await salvaMol(c, input.dataset.molset, input.checked))) input.checked = true; }
  catch (e) { input.checked = !input.checked; toast(e.message, 'err'); }
}
// salva una spunta del laboratorio (anche da «Mostra» sull'avviso della tavola); false = non salvata (serve una vista)
export async function salvaMol(c, k, v) {
  const cfg = { ...molCfg(c), [k]: v };
  if (!cfg.struttura2d && !cfg.modello3d) { toast(NO_VIEW, 'err'); return false; }
  await db.set('courses', c.id, { features: { ...(c.features || {}), molecole: cfg } });
  // le molecole già nella chat e quella nel laboratorio seguono subito la «Scheda informazioni»
  if (k === 'on' || k === 'scheda' || k === 'modello3d') {
    const mod = await loadMol();
    chatMols().forEach(f => { mod.setChatScheda(f, cfg.on && cfg.scheda); mod.setChat3D(f, cfg.on && cfg.modello3d); });
    const host = document.getElementById('mol-2d');
    if (host?._view) mod.setStageScheda(host, host._view.m, cfg.scheda);
    else if (solo3D() && v3m) mod.setStageScheda(document.getElementById('mol-3d'), v3m, cfg.scheda);
  }
  return true;
}

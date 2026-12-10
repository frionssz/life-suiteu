// ============ LABORATORIO FISICA ============
// Funzione facoltativa di un esame (courses.features.fisica, per Fisica 1 e Fisica 2): nel tutor compare il laboratorio
// con le scene di fisica animate (2D in SVG, 3D con Three.js), il diagramma delle forze e i grafici; a destra i cursori
// dei parametri, gli interruttori e i valori in tempo reale. Gemello dei laboratori circuiti e molecole: stesso modulo
// dell'esame, stesso interruttore nel pannello del tutor, stesso laboratorio al centro con le maniglie di split.js.
// L'AI descrive, l'app calcola: il tutor sceglie la scena e i parametri (blocco ```fisica, fisica.js); ogni valore lo
// calcola il codice (fisica/scene). Spento, l'esame resta identico a prima.
import { S, db } from './store.js';
import { esc, I, toast, modal, mathText } from './util.js';
import { figureAction } from './visual.js';
import { splitHTML, vgripHTML, sizeBtnHTML, applySplit, applyChat } from './split.js';
import { selettoreHTML, mostraLab, sceltaIniziale, piuLab, lkLabs } from './labsel.js';

export const FIS_OPTS = [
  ['scena2d', 'Scena 2D'], ['scena3d', 'Scena 3D'], ['forze', 'Diagramma delle forze'], ['grafici', 'Grafici'],
  ['meccanica', 'Meccanica (Fisica 1)'], ['elettromagnetismo', 'Elettromagnetismo (Fisica 2)'],
];
const DEF = { abilitato: false, on: false, scena2d: true, scena3d: true, forze: true, grafici: true, meccanica: true, elettromagnetismo: true };
export const fisCfg = c => {
  const src = c?.features?.fisica || {}, f = { ...DEF, ...src };
  if (typeof src.abilitato !== 'boolean') f.abilitato = !!f.on;
  if (!f.abilitato) f.on = false;
  return f;
};
export const fisOf = c => { const f = fisCfg(c); return f.on ? f : null; };
// il server sa salvare la funzione? (dopo il riavvio il server la elenca)
export const fisReady = () => (S.server?.features || []).includes('fisica');
const NO_VIEW = 'Serve almeno una vista: la scena 2D o la scena 3D';
const NO_CORSO = 'Serve almeno una parte del corso: meccanica o elettromagnetismo';
const ICONA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 20h18L3 8z"/><path d="m8.2 9.4 3.3 2.2-2.2 3.3-3.3-2.2z"/><path d="M15 4v6m-2-2 2 2 2-2"/></svg>';
export { ICONA as ICONA_FISICA };

// ---------------------------------------------------------------- nel modulo dell'esame
export function fisFormHTML(c) {
  const f = fisCfg(c), ok = fisReady();
  const note = !ok ? 'Si potrà attivare dopo il riavvio del server della Life SuiteU.'
    : `Una volta attivato, nel Tutor AI lo accendi e lo spegni dal pannello a destra.${f.abilitato && !f.on ? ' Adesso è spento: lo riaccendi da lì.' : ''}`;
  return `<div class="f full lab-form">
    <div class="lab-card fis ${f.abilitato ? 'on' : ''}">
      <label class="switch lab-sw"><span class="lab-sw-t"><i class="lab-ic fis">${ICONA}</i><span><b>Laboratorio fisica</b>
        <small>Il tutor imposta le scene degli esercizi (piano inclinato, proiettile, molle, pendoli…); forze, moti e grafici li calcola l'app. Per Fisica 1 e Fisica 2.</small></span></span>
        <input type="checkbox" name="fis_on" ${f.abilitato ? 'checked' : ''} ${ok ? '' : 'disabled'}></label>
      <div class="lab-opts">${FIS_OPTS.map(([k, l]) => `<label class="lab-ck"><input type="checkbox" name="fis_${k}" ${f[k] ? 'checked' : ''} ${f.abilitato && ok ? '' : 'disabled'}><span>${l}</span></label>`).join('')}</div>
    </div>
    <span class="lab-note">${note}</span></div>`;
}
export function bindFisForm(form) {
  const on = form.fis_on;
  if (!on) return;
  on.addEventListener('change', () => {
    form.querySelector('.lab-card.fis').classList.toggle('on', on.checked);
    FIS_OPTS.forEach(([k]) => { form['fis_' + k].disabled = !on.checked || on.disabled; });
  });
  for (const [a, b, msg] of [['scena2d', 'scena3d', NO_VIEW], ['meccanica', 'elettromagnetismo', NO_CORSO]])
    for (const k of [a, b]) form['fis_' + k].addEventListener('change', e => {
      if (!form['fis_' + a].checked && !form['fis_' + b].checked) { e.target.checked = true; toast(msg, 'err'); }
    });
}
// attivarlo qui lo accende; se era già attivato resta acceso o spento come l'hai lasciato nel tutor
// (mai attivato e lasciato spento: non si scrive niente, l'esame resta identico a prima)
export function fisFormValue(form, c) {
  if (!form.fis_on || form.fis_on.disabled) return undefined;
  const prev = fisCfg(c), ab = form.fis_on.checked;
  if (!ab && !prev.abilitato && !c?.features?.fisica) return undefined;
  const cfg = { abilitato: ab, on: ab && (prev.abilitato ? prev.on : true) };
  FIS_OPTS.forEach(([k]) => { cfg[k] = form['fis_' + k].checked; });
  return cfg;
}

// ---------------------------------------------------------------- gli esempi (scene pronte, senza il tutor)
export const ESEMPI = [
  ['piano', 'piano inclinato', { scena: 'piano_inclinato', variante: 'blocco', titolo: 'Blocco su un piano inclinato con attrito', parametri: { m: '2 kg', theta: '30°', mu_s: 0.4, mu_d: 0.25, L: '3 m' } }],
  ['rotola', 'rotolamento', { scena: 'piano_inclinato', variante: 'rotolamento', titolo: 'Sfera che rotola senza strisciare', parametri: { corpo: 'sfera_piena', m: '1 kg', R: '10 cm', theta: '25°', mu_s: 0.4, mu_d: 0.3, L: '3 m' } }],
  ['bowling', 'palla da bowling', { scena: 'piano_inclinato', variante: 'rotolamento', titolo: 'Palla da bowling: prima striscia, poi rotola', parametri: { corpo: 'sfera_piena', m: '7 kg', R: '11 cm', theta: '0°', mu_s: 0.3, mu_d: 0.2, L: '18 m' }, iniziali: { v0: '6 m/s', omega0: 0 }, mostra: { velocita: true, grafici: ['v', 'omega', 'energie'] } }],
  ['proiettile', 'proiettile', { scena: 'proiettile', titolo: 'Pallone calciato, con la resistenza dell\'aria', parametri: { v0: '20 m/s', alpha: '40°', m: '0,45 kg', aria: 'quadratica', c: 0.005 } }],
  ['molla', 'molla con attrito', { scena: 'molla', variante: 'orizzontale', titolo: 'Molla orizzontale con attrito', parametri: { m: '0,5 kg', k: '20 N/m', mu_s: 0.15, mu_d: 0.1 }, iniziali: { x0: '15 cm' } }],
  ['pendolo', 'pendolo a grandi angoli', { scena: 'pendolo', variante: 'semplice', titolo: 'Pendolo a grandi oscillazioni', parametri: { L: '1 m', vincolo: 'asta' }, iniziali: { theta0: '120°' } }],
  ['triangolo', 'tre cariche', { scena: 'cariche', titolo: 'Tre cariche ai vertici di un triangolo', cariche: [{ q: '2 nC', x: '-3 cm', y: '0 cm' }, { q: '-2 nC', x: '3 cm', y: '0 cm' }, { q: '1 nC', x: '0 cm', y: '5,2 cm' }], parametri: { xP: '0 cm', yP: '1,7 cm' } }, 'elettromagnetismo'],
  ['dielettrico', 'dielettrico nel condensatore', { scena: 'condensatore', variante: 'dielettrico', titolo: 'Lastra di dielettrico con la batteria collegata', parametri: { a: '10 cm', b: '10 cm', d: '2 mm', V0: '100 V', eps_r: 4 } }, 'elettromagnetismo'],
  ['elica', 'protone in un campo B', { scena: 'carica_B', titolo: 'Protone in un campo magnetico: l\'elica', parametri: { particella: 'protone', B: '0,1 T', v: '1·10⁶ m/s', alpha: '60°' } }, 'elettromagnetismo'],
  ['binari', 'barra sui binari', { scena: 'barra_binari', variante: 'lanciata', titolo: 'Barra lanciata sui binari in un campo magnetico', parametri: { B: '0,8 T', L: '40 cm', R: '0,5 Ω', m: '100 g' }, iniziali: { v0: '3 m/s' } }, 'elettromagnetismo'],
  ['isotopi', 'spettrometro di massa', { scena: 'spettrometro', titolo: 'Gli isotopi del neon nello spettrometro', parametri: { dV: '1 kV', B: '0,2 T' }, ioni: [{ m: '19,99 u', z: 1 }, { m: '21,99 u', z: 1 }] }, 'elettromagnetismo'],
];
// gli esempi delle parti del corso accese (meccanica, elettromagnetismo)
const esempiDi = cfg => ESEMPI.filter(e => ((e[3] || 'meccanica') === 'meccanica' ? cfg.meccanica !== false : cfg.elettromagnetismo !== false));

// ---------------------------------------------------------------- le scene salvate nei materiali (file .fisica.json)
export const isFisFile = m => /\.fisica\.json$/i.test(m?.filename || '');
export const mieScene = c => S.materials.filter(m => m.course_id === c.id && isFisFile(m)).sort((a, b) => b.created_at.localeCompare(a.created_at));
const nomeScena = m => (m.title || m.filename || '').replace(/\.fisica\.json$/i, '').replace(/\s*\(tutor, [^)]*\)$/, '');

// ---------------------------------------------------------------- nel pannello del tutor
export function fisCardHTML(c, f) {
  const mie = f.on ? mieScene(c) : [];
  return `<div class="lab-card fis ${f.on ? 'on' : ''}">
      <label class="switch lab-sw"><span class="lab-sw-t"><i class="lab-ic fis">${ICONA}</i><span><b>Laboratorio fisica</b>
        <small>${f.on ? `Ottimizzato per l'esame di ${esc(c.name)}` : 'Spento: riaccendilo da qui quando ti serve'}</small></span></span>
        <input type="checkbox" data-fisset="on" ${f.on ? 'checked' : ''}></label>
      ${f.on ? `<div class="lab-opts">${FIS_OPTS.map(([k, l]) => `<label class="lab-ck"><input type="checkbox" data-fisset="${k}" ${f[k] ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
      <div class="lab-exrow">Esempi: ${esempiDi(f).map(([k, t]) => `<button type="button" class="linkish" data-fis-ex="${k}">${esc(t)}</button>`).join(' · ')}
        — <button type="button" class="linkish" data-fis-lib title="Tutte le scene del laboratorio, con i valori di base">libreria delle scene</button></div>
      ${mie.length ? `<div class="lab-exrow fis-mie">Le mie scene: ${mie.slice(0, 6).map(m => `<button type="button" class="linkish" data-fis-file="${esc(m.id)}" title="Apri nel laboratorio">${esc(nomeScena(m))}</button>`).join(' · ')}${mie.length > 6 ? ` · <button type="button" class="linkish" data-tab="materiali">tutte (${mie.length})</button>` : ''}</div>` : ''}` : ''}
    </div>`;
}
// in cima alla colonna di destra, con il laboratorio a schermo: «Scena» (i cursori) oppure «Tutor» (la colonna di sempre)
export function fisLatoHTML() {
  const vede = PREF.lato === 'tutor' ? 'tutor' : 'scena';
  return `<div class="fis-lato" data-vede="${vede}"><div class="seg fis-latoseg" role="tablist" aria-label="Cosa vedere nella colonna">
      <button type="button" role="tab" data-fis-lato="scena" class="${vede === 'scena' ? 'on' : ''}" aria-selected="${vede === 'scena'}">Scena</button>
      <button type="button" role="tab" data-fis-lato="tutor" class="${vede === 'tutor' ? 'on' : ''}" aria-selected="${vede === 'tutor'}">Tutor</button></div>
    <div data-fis-slot="pannello"></div></div>`;
}
export function fisLato(quale) {
  PREF.lato = quale === 'tutor' ? 'tutor' : 'scena'; salvaPref();
  document.querySelectorAll('.fis-lato').forEach(x => { x.dataset.vede = PREF.lato; });
  document.querySelectorAll('[data-fis-lato]').forEach(b => { const on = b.dataset.fisLato === PREF.lato; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
}

// ---------------------------------------------------------------- il laboratorio al centro
// la scena sopra, sotto (con la maniglia) diagramma delle forze e grafici. I contenuti sono sempre gli stessi elementi
// (scena, sotto, pannello): passano dal laboratorio alla finestra a tutto schermo e tornano, senza ripartire
export function fisStageHTML(c, f, { labs = [], nascosto = false } = {}) {
  const sotto = f.forze || f.grafici;
  return `<section class="lab-stage" data-lab="fis" aria-label="Laboratorio fisica" data-lk="fis|${c.id}|${+f.scena2d}|${+f.scena3d}|${+f.forze}|${+f.grafici}|${lkLabs(labs)}"${nascosto ? ' hidden' : ''}>${vgripHTML()}
    ${labs.length > 1 ? selettoreHTML('fis', labs) : ''}
    <div class="lab-pane" data-lab-pane="2d"><div data-fis-slot="scena"></div></div>
    ${sotto ? `${splitHTML()}<div class="lab-pane" data-lab-pane="3d"><div data-fis-slot="sotto"></div></div>` : ''}
  </section>`;
}

// ---------------------------------------------------------------- preferenze di chi guarda (solo in questo browser)
const KEY = 'ls-fisica';
const PREF = (() => { try { const p = JSON.parse(localStorage.getItem(KEY)); return p && typeof p === 'object' ? p : {}; } catch { return {}; } })();
const salvaPref = () => { try { localStorage.setItem(KEY, JSON.stringify(PREF)); } catch { } };
const VELOCITA = [0.25, 0.5, 1, 2, 4];
if (!VELOCITA.includes(PREF.vel)) PREF.vel = 1;
const menoMoto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------- stato del laboratorio
let M = null;                       // i moduli caricati (fisica.js, blocco, scene, viste)
const carica = () => M || (M = Promise.all([
  import('./fisica.js'), import('./fisica/blocco.js'), import('./fisica/scene/index.js'), import('./fisica/motore.js'),
  import('./fisica/vista2d.js'), import('./fisica/disegni2d.js'), import('./fisica/corpolibero.js'), import('./fisica/grafici.js'), import('./fisica/unita.js'),
]).then(([fis, blocco, scene, motore, v2, dis2, fbd, gr, unita]) => ({ fis, blocco, scene, motore, v2, dis2, fbd, gr, unita })).catch(e => { M = null; throw e; }));
let m3 = null;
const carica3 = () => m3 || (m3 = Promise.all([import('./fisica/vista3d.js'), import('./fisica/disegni3d.js')]).then(([a, b]) => ({ ...a, ...b })).catch(e => { m3 = null; throw e; }));

const ST = { course: null, key: null, seen: new Set() };
const L = {
  N: null,            // i tre elementi: scena, sotto, pannello
  cur: null,          // la scena attuale: { key, fonte, d0 (com'era), d (con i tuoi cambi), opz, corpo }
  moto: null, camp: null, err: '',
  v2: null, v3: null, fbd: null, gr: null, mod: null,
  t: 0, play: false, raf: 0, last: 0, tabT: 0,
  cfg: { ...DEF }, finestra: null,
};
const stage = () => document.querySelector('.lab-stage[data-lab="fis"]');
const stageOn = () => { const s = stage(); return !!s && !s.hidden && getComputedStyle(s).display !== 'none'; };
const chatFigs = () => [...document.querySelectorAll('#tutor-chat figure.fis')].filter(f => f._fis);
const cfgOf = cid => fisCfg(S.courses.find(c => c.id === cid));

const PASSO_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 5.5v13l9-6.5z" fill="currentColor"/><path d="M18 5v14"/></svg>';
const EMPTY = () => `<div class="lab-empty fis-vuota"><i class="fis">${ICONA}</i><b>Ancora nessuna scena</b><span>Incolla al tutor il testo di un esercizio o chiedigli una scena: qui la vedrai animata, con le forze, e potrai cambiare i parametri con i cursori.</span>
  <div class="lab-ex"><small>Oppure apri un esempio</small>${esempiDi(L.cfg).map(([k, t]) => `<button type="button" class="btn ghost sm" data-fis-ex="${k}">${esc(t)}</button>`).join('')}<button type="button" class="btn ghost sm" data-fis-lib>${I.bookOpen} Libreria</button></div></div>`;

function creaNodi() {
  if (L.N) return L.N;
  const scena = document.createElement('div');
  scena.className = 'fis-nodo fis-scena';
  scena.innerHTML = `<div class="lab-h fis-h"><h4><i class="fis">${ICONA}</i><span class="fis-tit">Scena</span></h4>
      <span class="lab-tools"><span class="fis-nav"></span><span class="seg fis-vista-seg" role="tablist" aria-label="Vista"><button type="button" data-fis-vista="2d">2D</button><button type="button" data-fis-vista="3d">3D</button></span>
        <button type="button" class="icon-btn xs" data-fis-lib title="Libreria delle scene">${I.bookOpen}</button>
        <button type="button" class="icon-btn xs" data-fis-act="dl" title="Scarica: la scena (.fisica.json) o un'immagine (PNG)" aria-haspopup="menu">${I.download}</button>
        <button type="button" class="icon-btn xs" data-fis-act="save" title="Salva nei materiali: la scena da riaprire o un'immagine" aria-haspopup="menu">${I.save}</button></span>
      ${sizeBtnHTML('2d')}</div>
    <div class="lab-body fis-corpo"><div class="fis-v fis-v2"></div><div class="fis-v fis-v3" hidden></div>${EMPTY()}
      <div class="fis-chipt" role="status" aria-live="polite"></div></div>
    <div class="fis-tr" hidden>
      <button type="button" class="icon-btn sm" data-fis-tr="reset" title="Dall'inizio (t = 0)" aria-label="Dall'inizio">${I.refresh}</button>
      <button type="button" class="icon-btn sm fis-play" data-fis-tr="play" title="Avvia" aria-label="Avvia">${I.playFill}</button>
      <button type="button" class="icon-btn sm" data-fis-tr="passo" title="Avanti di un passo" aria-label="Avanti di un passo">${PASSO_IC}</button>
      <select class="fis-vel" data-fis-vel aria-label="Velocità">${VELOCITA.map(v => `<option value="${v}" ${v === PREF.vel ? 'selected' : ''}>${String(v).replace('.', ',')}×</option>`).join('')}</select>
      <div class="fis-barra"><input type="range" min="0" max="1000" step="1" value="0" data-fis-tempo aria-label="Tempo della scena"><div class="fis-tacche"></div></div>
      <output class="fis-t">t = 0 s</output>
    </div>
    <div class="fis-scalat" hidden></div>`;
  const sotto = document.createElement('div');
  sotto.className = 'fis-nodo fis-sotto';
  sotto.innerHTML = `<div class="lab-h fis-h"><span class="seg fis-tabs" role="tablist" aria-label="Diagramma o grafici"><button type="button" role="tab" data-fis-tab="fbd">Diagramma delle forze</button><button type="button" role="tab" data-fis-tab="grafici">Grafici</button></span>
      <span class="lab-tools"><span class="fis-corpi"></span><span class="seg fis-assi" hidden><button type="button" data-fis-assi="orizzontali" title="Assi orizzontale e verticale">x→</button><button type="button" data-fis-assi="lungo_il_piano" title="Assi della scena: lungo il piano e perpendicolare, oppure tangente e normale">x↘</button></span></span>${sizeBtnHTML('3d')}</div>
    <div class="lab-body fis-corpo"><div class="fis-fbd"></div><div class="fis-gr" hidden></div></div>`;
  const pannello = document.createElement('div');
  pannello.className = 'fis-pannello';
  pannello.innerHTML = '<div class="fis-p-vuoto">Apri una scena (dalla chat, dagli esempi o dalla libreria): qui ci saranno i suoi parametri.</div>';
  for (const n of [scena, sotto, pannello]) {
    n.addEventListener('click', clic);
    n.addEventListener('input', inserito);
    n.addEventListener('change', cambiato);
  }
  // fuori schermo l'animazione si ferma da sola; se doveva partire mentre non si vedeva, parte appena compare (F12)
  new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) { if (L.play) pausa(); } else if (L.attesa) gioca();
  })).observe(scena);
  L.N = { scena, sotto, pannello };
  return L.N;
}

// ---------------------------------------------------------------- montaggio: dove stanno i tre elementi
export function fisMount(c) {
  const N = creaNodi(), st = stage();
  if (ST.course !== c.id) {
    Object.assign(ST, { course: c.id, key: null, seen: new Set() });
    L.cur = null; L.moto = null; pausa(); svuota();
  }
  L.cfg = fisCfg(c);
  if (!L.finestra) piazza();
  applySplit(st); applyChat(st?.closest('.tutor'));
  aggiornaControlli();
  scan();
  if (piuLab()) sceltaIniziale(c.id);
}
// mette scena, sotto e pannello nei loro posti (il laboratorio e la colonna di destra, rifatti a ogni ridisegno)
function piazza() {
  const N = L.N;
  const posto = (nome, nodo) => { const s = document.querySelector(`[data-fis-slot="${nome}"]`); if (s && s !== nodo) s.replaceWith(nodo); };
  posto('scena', N.scena); posto('sotto', N.sotto); posto('pannello', N.pannello);
  rinfresca();
}
// dopo uno spostamento le viste rimisurano (le maniglie e le colonne possono essere cambiate)
function rinfresca() { requestAnimationFrame(() => { disegna(); }); }

document.addEventListener('ls:fisica', e => {
  if (!e.target.closest?.('#tutor-chat')) return;
  clearTimeout(scanT); scanT = setTimeout(scan, 30);
});
let scanT = 0;
function scan() {
  const figs = chatFigs(), keys = figs.map(f => f._fis.key), fresh = keys.filter(k => !ST.seen.has(k)), prima = ST.seen.size === 0;
  keys.forEach(k => ST.seen.add(k));
  // una scena nuova nella chat va subito nel laboratorio (all'apertura della chat, se hai già scelto un esempio, resta quello)
  if (fresh.length && !(prima && L.cur && L.cur.fonte !== 'chat')) {
    const f = figs.find(x => x._fis.key === fresh[fresh.length - 1]);
    if (f) apri({ key: f._fis.key, fonte: 'chat', d: f._fis.d, fig: f }, { anima: !prima });
    if (!prima && piuLab()) mostraLab('fis', ST.course);
  } else if (!L.cur && !keys.length) svuota();
  segnaChat();
}
const segnaChat = () => chatFigs().forEach(f => f.classList.toggle('sel', f._fis.key === L.cur?.key));

// ---------------------------------------------------------------- aprire una scena
// it: { key, fonte: 'chat' | 'esempio' | 'libreria', d (descrizione letta da blocco.js) }. finestra: senza il
// laboratorio a schermo (finestra stretta, telefono) si apre a tutto schermo. anima: parte subito (non all'apertura
// della chat, e mai con «riduci movimento»)
async function apri(it, { finestra = false, anima = true, t = 0 } = {}) {
  const mod = L.mod = await carica();
  const d = clona(it.d), cfg = L.cfg;
  L.cur = { ...it, d0: it.d, d, opz: { ...mod.fis.opzioniDi(d), vista: (d.mostra?.vista === '3d' && cfg.scena3d) || !cfg.scena2d ? '3d' : '2d' }, corpo: null, tab: PREF.tab };
  pausa();
  segnaChat();
  creaNodi();
  costruisciPannello();
  ricalcola({ ripartire: true, avviso: false });
  if (t > 0 && L.moto && !L.moto.statico) vaiA(t);
  if (finestra) apriFinestra();
  if (anima && !menoMoto()) gioca();
}
const clonaP = p => Object.fromEntries(Object.entries(p).map(([k, x]) => [k, Array.isArray(x) ? x.map(e => ({ ...e })) : x]));
const clona = d => ({ ...d, p: clonaP(d.p), dibase: new Set(d.dibase), mostra: { ...d.mostra } });

// la scena della chat toccata: nel laboratorio (o nella finestra)
export function fisPick(fig) {
  if (!fig?._fis) return false;
  if (!stageOn() && stage() && piuLab()) mostraLab('fis', ST.course);
  apri({ key: fig._fis.key, fonte: 'chat', d: fig._fis.d, fig }, { finestra: !stageOn() });
  return true;
}
export async function fisEsempio(k) {
  const e = ESEMPI.find(x => x[0] === k);
  if (!e) return;
  const mod = await carica(), cat = await mod.blocco.catalogo();
  if (stage() && !stageOn() && piuLab()) mostraLab('fis', ST.course);
  apri({ key: 'esempio:' + k, fonte: 'esempio', d: mod.blocco.leggiBlocco(e[2], cat) }, { finestra: !stageOn() });
}
// una scena salvata nei materiali (file .fisica.json): si riapre con i suoi valori, ferma all'istante in cui l'hai salvata
export async function fisOpenFile(id) {
  const mat = S.materials.find(x => x.id === id);
  if (!mat) return;
  try {
    const mod = await carica(), cat = await mod.blocco.catalogo();
    const r = await fetch(`/api/files/${encodeURIComponent(id)}`, { credentials: 'same-origin' });
    if (!r.ok) throw new Error('file non trovato');
    const { d, t } = mod.fis.leggiFileFisica(await r.text(), cat);
    if (stage() && !stageOn() && piuLab()) mostraLab('fis', ST.course);
    await apri({ key: 'file:' + id, fonte: 'file', d }, { finestra: !stageOn(), anima: false, t });
  } catch (err) { toast('Non riesco ad aprire la scena: ' + (err.errori ? err.errori.join('; ') : err.message), 'err'); }
}
// la libreria: tutte le scene del catalogo, divise per capitolo, con le varianti
export async function fisLibreria({ apriIn = null } = {}) {
  const mod = await carica(), cat = await mod.blocco.catalogo();
  const cfg = L.cfg, scene = cat.elenco.filter(s => (s.corso === 'meccanica' ? cfg.meccanica !== false : cfg.elettromagnetismo !== false));
  const capitoli = [...new Set(scene.map(s => s.capitolo))];
  const md = modal({
    title: 'Libreria delle scene', wide: true,
    body: `<div class="fl"><p class="fl-intro">Ogni scena ha i valori di base: aprila e cambia i parametri con i cursori. Tutti i numeri li calcola l'app.</p>
      ${capitoli.map(cap => `<h5>${esc(cap)}</h5>${scene.filter(s => s.capitolo === cap).map(s => `<div class="fl-sc"><div><b>${esc(s.titolo)}</b><small>${esc(s.descr)}</small></div>
        <div class="fl-var">${s.varianti.map(v => `<button type="button" class="btn ghost sm" data-fl="${esc(s.id)}|${esc(v.id)}">${esc(v.titolo)}</button>`).join('')}</div></div>`).join('')}`).join('')}
      <h5>Esempi pronti</h5><div class="fl-var">${esempiDi(cfg).map(([k, t]) => `<button type="button" class="btn ghost sm" data-fl-ex="${k}">${esc(t)}</button>`).join('')}</div></div>`,
  });
  md.el.addEventListener('click', e => {
    const b = e.target.closest('[data-fl]'), x = e.target.closest('[data-fl-ex]');
    if (!b && !x) return;
    md.close();
    const vai = () => {
      if (x) return fisEsempio(x.dataset.flEx);
      const [sid, vid] = b.dataset.fl.split('|');
      if (stage() && !stageOn() && piuLab()) mostraLab('fis', ST.course);
      apri({ key: `libreria:${sid}:${vid}`, fonte: 'libreria', d: mod.blocco.sceltaDiBase(cat, sid, vid) }, { finestra: !stageOn() });
    };
    if (apriIn) apriIn(vai); else vai();
  });
}

// ---------------------------------------------------------------- la finestra a tutto schermo (spazio stretto, telefono)
function apriFinestra() {
  if (L.finestra) return;
  const N = creaNodi(), c = S.courses.find(x => x.id === ST.course);
  const md = modal({
    title: `Laboratorio fisica${c ? ` <small class="code-mt">${esc(c.name)}</small>` : ''}`, wide: true,
    body: `<div class="fis-modal"><div class="fis-duo"><div class="lab-pane" data-lab-pane="2d"></div>${splitHTML()}<div class="lab-pane" data-lab-pane="3d"></div></div><aside class="fis-mlato"></aside></div>`,
    onClose: () => {
      L.finestra = null;
      pausa();
      // tornano al loro posto nel laboratorio (se c'è), altrimenti restano da parte
      const s = stage();
      if (s) { const a = s.querySelector('[data-lab-pane="2d"]'), b = s.querySelector('[data-lab-pane="3d"]'); if (a) a.replaceChildren(N.scena); if (b) b.replaceChildren(N.sotto); }
      const slot = document.querySelector('.fis-lato');
      if (slot) slot.appendChild(N.pannello);
      rinfresca();
    },
  });
  md.el.classList.add('fis-full');
  L.finestra = md;
  const box = md.el.querySelector('.fis-modal');
  box.querySelector('[data-lab-pane="2d"]').appendChild(N.scena);
  const b3 = box.querySelector('[data-lab-pane="3d"]');
  if (L.cfg.forze || L.cfg.grafici) b3.appendChild(N.sotto); else { b3.remove(); box.querySelector('.lab-split').remove(); }
  box.querySelector('.fis-mlato').appendChild(N.pannello);
  applySplit(box.querySelector('.fis-duo'));
  rinfresca();
}
// dal pannello del tutor o dalla scheda della chat: con lo spazio il laboratorio al centro, altrimenti la finestra
export function apriFisica(c) {
  if (stage()?.hidden) mostraLab('fis', c.id);
  if (!stageOn()) apriFinestra();
}

// ---------------------------------------------------------------- calcolo e disegno
// tieni: 'fermo' (mentre trascini una carica: l'inquadratura non si muove) o 'morbido' (scene statiche: si rifà solo se
// serve); senza, l'inquadratura si rifà
function ricalcola({ ripartire = true, avviso = true, tieni = null } = {}) {
  const mod = L.mod, cur = L.cur;
  if (!mod || !cur) return;
  const err = mod.blocco.vincoli(cur.d.sc, cur.d.v, cur.d.p);
  const box = L.N.pannello.querySelector('.fis-p-err');
  if (err.length) { if (box) box.innerHTML = err.map(x => `<p>${esc(x[0].toUpperCase() + x.slice(1))}.</p>`).join(''); return invalida(true); }
  if (box) box.innerHTML = '';
  let moto;
  try { moto = mod.scene.simula(cur.d); } catch (e) { if (box) box.innerHTML = `<p>${esc(e.message)}</p>`; return invalida(true); }
  invalida(false);
  const prima = L.t;
  L.moto = moto; L.camp = mod.motore.campiona(moto);
  if (ripartire) L.t = 0; else L.t = Math.min(L.t, moto.T);
  // la scena si vede: 2D (o 3D), diagramma, grafici
  const N = L.N, corpo = N.scena.querySelector('.fis-corpo');
  corpo.querySelector('.fis-vuota')?.remove();
  // le scene statiche (i campi) non hanno il tempo: niente barra
  N.scena.querySelector('.fis-tr').hidden = !!moto.statico;
  N.scena.querySelector('.fis-tit').textContent = mod.fis.titoloDi(cur.d);
  if (!L.v2) L.v2 = mod.v2.creaVista2d(N.scena.querySelector('.fis-v2'), { onTrascina: trascinato });
  L.v2.mostra(cur.d, moto, mod.dis2.DISEGNI[cur.d.scena], cur.opz, L.camp, { tieni });
  // il 3D si rifà solo se si vede (trascinando una carica nel 2D non si ricalcolano le superfici): altrimenti all'apertura
  v3viva();
  if (L.v3) { if (cur.opz.vista === '3d') costruisci3d({ tieni: !!tieni }); else L.v3sporco = true; }
  if (!L.fbd) L.fbd = mod.fbd.creaFBD(N.sotto.querySelector('.fis-fbd'));
  if (!L.gr) L.gr = mod.gr.creaGrafici(N.sotto.querySelector('.fis-gr'), { onSeek: t => { pausa(); vaiA(t); } });
  aggiornaGrafici();
  aggiornaControlli();
  aggiornaRisultati();
  tacche();
  vista(cur.opz.vista);
  disegna();
  if (ripartire && avviso && prima > 0 && !moto.statico) chipT('Ripartita da t = 0 con i nuovi valori');
}
// un punto trascinato nella scena 2D (carica, sonda, superficie gaussiana): i parametri cambiano, la scena si ricalcola
// subito (al più una volta per fotogramma), con le coordinate sulla griglia della vista (1 mm in una scena di 20 cm)
let frameTr = 0, finTr = false;
function trascinato(id, [x, y], fine, passo) {
  const cur = L.cur, dis = L.mod?.dis2.DISEGNI[cur?.d.scena];
  if (!cur || !dis?.sposta) return;
  const arr = v => Number((Math.round(v / passo) * passo).toPrecision(12));
  const cambiati = dis.sposta(cur.d.p, id, [arr(x), arr(y)]);
  if (!cambiati.length) return;
  for (const k of cambiati) {
    cur.d.dibase.delete(k);
    L.N.pannello.querySelector(`[data-k="${k}"] .fis-base, [data-el="${k}"] .fis-base`)?.remove();
    const def = cur.d.sc.parametri[k];
    if (def && typeof cur.d.p[k] === 'number') cur.d.p[k] = Math.min(def.max, Math.max(def.min, arr(cur.d.p[k])));
  }
  finTr = finTr || fine;
  if (frameTr) return;
  frameTr = requestAnimationFrame(() => {
    frameTr = 0;
    const f = finTr; finTr = false;
    ricalcola({ ripartire: false, avviso: false, tieni: f ? 'morbido' : 'fermo' });
    for (const j of [...cur.d.v.parametri, ...cur.d.v.iniziali]) scriviCampo(j);
    scriviElenchi();
  });
}
function svuota() {
  const N = L.N;
  if (!N) return;
  if (L.v2) { L.v2.dispose(); L.v2 = null; }
  if (L.v3) { L.v3.dispose(); L.v3 = null; }
  N.scena.querySelector('.fis-v3').hidden = true;
  if (!N.scena.querySelector('.fis-vuota')) N.scena.querySelector('.fis-corpo').insertAdjacentHTML('afterbegin', EMPTY());
  N.scena.querySelector('.fis-tr').hidden = true;
  N.scena.querySelector('.fis-scalat').hidden = true;
  N.scena.querySelector('.fis-tit').textContent = 'Scena';
  N.pannello.innerHTML = '<div class="fis-p-vuoto">Apri una scena (dalla chat, dagli esempi o dalla libreria): qui ci saranno i suoi parametri.</div>';
  N.sotto.querySelector('.fis-fbd').innerHTML = ''; N.sotto.querySelector('.fis-gr').innerHTML = '';
  if (L.fbd) { L.fbd.dispose(); L.fbd = null; }
  if (L.gr) { L.gr.dispose(); L.gr = null; }
}
// un fotogramma: scena, diagramma, cursore dei grafici, barra del tempo, tabella dei valori (questa al massimo 8 volte al secondo)
function disegna() {
  if (!L.moto || !L.cur) return;
  const t = Math.min(L.t, L.moto.T), Sx = L.moto.stato(t);
  if (L.cur.opz.vista === '3d' && L.v3) L.v3.frame(t); else L.v2?.frame(t);
  const N = L.N, tab = L.cur.tab === 'grafici' ? 'grafici' : 'fbd';
  if (tab === 'fbd' && L.fbd && L.cfg.forze) L.fbd.mostra(Sx, { moto: L.moto, camp: L.camp }, { corpo: L.cur.corpo, assi: L.cur.opz.assi, componenti: L.cur.opz.componenti });
  L.gr?.cursore(t);
  const barra = N.scena.querySelector('[data-fis-tempo]');
  if (barra && document.activeElement !== barra) barra.value = L.moto.T > 0 ? Math.round(t / L.moto.T * 1000) : 0;
  N.scena.querySelector('.fis-t').textContent = `t = ${L.mod.unita.fmt(t, 's')}`;
  const ora = performance.now();
  if (!L.play || ora - L.tabT > 125) { L.tabT = ora; tabella(Sx); }
}

// valori che non rispettano i vincoli (es. μd > μs): la scena e i risultati di prima non valgono più. Si velano, si
// ferma l'animazione e «Chiedi al tutor», Scarica e Salva aspettano valori validi (prima mandavano i valori nuovi con i
// numeri calcolati per quelli vecchi, presentati come «calcolati dall'app»)
function invalida(si) {
  L.invalido = si;
  const N = L.N;
  if (!N) return;
  if (si) pausa();
  for (const el of [N.scena, N.sotto, N.pannello.querySelector('.fis-ris')]) el?.classList.toggle('fis-invalido', si);
  N.scena.querySelectorAll('[data-fis-act], [data-fis-tr]').forEach(b => { b.disabled = si; });
  N.pannello.querySelectorAll('[data-fis-chiedi]').forEach(b => { b.disabled = si; });
}

// ---------------------------------------------------------------- il tempo: Play, Pausa, Passo, Velocità, barra
// la scena si vede? (non in una pagina nascosta, non dentro un riquadro chiuso)
const sivede = () => !!L.N?.scena?.isConnected && L.N.scena.getClientRects().length > 0 && !document.hidden;
function gioca() {
  if (!L.moto || L.moto.statico || L.invalido) return;
  if (!sivede()) { L.attesa = true; return; }   // F12: niente animazione che gira dove nessuno la guarda
  L.attesa = false;
  if (L.t >= L.moto.T - 1e-12) L.t = 0;
  L.play = true; L.last = performance.now();
  bottonePlay();
  if (!L.raf) L.raf = requestAnimationFrame(tick);
}
function pausa() {
  L.play = false; L.attesa = false;
  if (L.raf) { cancelAnimationFrame(L.raf); L.raf = 0; }
  bottonePlay();
}
function tick(ora) {
  L.raf = 0;
  if (!L.play || !L.moto) return;
  if (!sivede()) { pausa(); L.attesa = true; return; }
  const dt = Math.min(0.1, Math.max(0, (ora - L.last) / 1000));
  L.last = ora;
  L.t += dt * PREF.vel * scalaTempo();
  if (L.t >= L.moto.T) { L.t = L.moto.T; disegna(); pausa(); return; }
  disegna();
  L.raf = requestAnimationFrame(tick);
}
// i fenomeni molto veloci o molto lenti si guardano a una scala dei tempi adatta (scritta sotto la barra)
function scalaTempo() {
  const T = L.moto?.T || 1;
  // la scena può dire quanti secondi di animazione le servono (il ciclotrone: un mezzo giro ogni quarto di secondo)
  if (L.moto?.durata > 0) return T / L.moto.durata;
  return T < 0.5 ? T / 2 : T > 60 ? T / 30 : 1;
}
function vaiA(t) { if (!L.moto) return; L.t = Math.max(0, Math.min(L.moto.T, t)); disegna(); }
function bottonePlay() {
  const b = L.N?.scena.querySelector('[data-fis-tr="play"]');
  if (!b) return;
  b.innerHTML = L.play ? I.pause : I.playFill;
  b.title = L.play ? 'Pausa' : 'Avvia'; b.setAttribute('aria-label', b.title);
}
function tacche() {
  const box = L.N.scena.querySelector('.fis-tacche'), T = L.moto.T;
  box.innerHTML = (L.moto.eventi || []).filter(e => e.t > 0 && e.t <= T).map(e => `<i style="left:${(e.t / T * 100).toFixed(2)}%" title="${esc(`${e.testo} (t = ${L.mod.unita.fmt(e.t, 's')})`)}"></i>`).join('');
  const sc = scalaTempo(), el = L.N.scena.querySelector('.fis-scalat');
  el.hidden = sc === 1 || !!L.moto.statico;
  if (sc !== 1) el.textContent = `Scala dei tempi: a 1× un secondo di animazione è ${L.mod.unita.fmt(sc, 's')} della scena.`;
}
function chipT(testo) {
  const c = L.N.scena.querySelector('.fis-chipt');
  c.textContent = testo; c.classList.add('on');
  clearTimeout(c._t); c._t = setTimeout(() => c.classList.remove('on'), 2200);
}

// ---------------------------------------------------------------- 2D e 3D
async function vista(quale) {
  const cur = L.cur;
  if (!cur) return;
  if (quale === '3d' && !L.cfg.scena3d) quale = '2d';
  if (quale === '2d' && !L.cfg.scena2d) quale = '3d';
  cur.opz.vista = quale;
  const N = L.N;
  N.scena.querySelectorAll('[data-fis-vista]').forEach(b => b.classList.toggle('on', b.dataset.fisVista === quale));
  N.scena.querySelector('.fis-v2').hidden = quale !== '2d';
  N.scena.querySelector('.fis-v3').hidden = quale !== '3d';
  if (quale === '3d') {
    v3viva();
    try {
      const m = await carica3();
      if (L.cur !== cur) return;
      if (!L.v3) { L.v3 = m.creaVista3d(N.scena.querySelector('.fis-v3')); costruisci3d(); }
      else if (L.v3sporco) costruisci3d({ tieni: true });
      L.v3sporco = false;
    } catch (e) { toast('La vista 3D non si riesce ad aprire: ' + e.message, 'err'); return vista('2d'); }
  }
  disegna();
}
// la vista 3D, tolta dalla pagina (passando a un'altra pagina dell'app), si libera da sola e restituisce la scheda
// grafica (view3d.js): tornando nel tutor non c'è più, e la si rifà alla prossima apertura del 3D
function v3viva() {
  if (L.v3 && !L.v3.failed && !L.v3.el.isConnected) { L.v3 = null; L.v3sporco = false; }
}
// tieni: la camera resta dov'è (i parametri di una scena statica sono cambiati)
function costruisci3d({ tieni = false } = {}) {
  if (!L.v3 || !L.cur || !m3 || L.v3.failed) return;
  m3.then(m => { if (L.v3 && L.cur && L.moto) { L.v3.mostra(L.cur.d, L.moto, m.SCENE3D[L.cur.d.scena], L.cur.opz, L.camp, { tieni }); L.v3.frame(Math.min(L.t, L.moto.T)); } });
}

// ---------------------------------------------------------------- sotto: diagramma delle forze e grafici
function aggiornaControlli() {
  const N = L.N, cur = L.cur, cfg = L.cfg;
  if (!N) return;
  N.scena.querySelector('.fis-vista-seg').hidden = !(cfg.scena2d && cfg.scena3d);
  const tabs = N.sotto.querySelector('.fis-tabs');
  tabs.hidden = !(cfg.forze && cfg.grafici);
  let tab = cur?.tab || PREF.tab || 'fbd';
  // senza forze (es. il campo di una sfera carica) il diagramma non serve: restano i grafici
  const conForze = !L.moto || L.camp.stati.some(x => (x.forze || []).some(f => f.fbd !== false));
  const fbdOk = cfg.forze && conForze;
  tabs.hidden = !(fbdOk && cfg.grafici);
  if (!fbdOk && cfg.grafici) tab = 'grafici'; else if (!cfg.grafici) tab = 'fbd';
  if (cur) cur.tab = tab;
  tabs.querySelectorAll('[data-fis-tab]').forEach(b => { const on = b.dataset.fisTab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  N.sotto.querySelector('.fis-fbd').hidden = tab !== 'fbd';
  N.sotto.querySelector('.fis-gr').hidden = tab !== 'grafici';
  // i corpi del diagramma (con più di uno) e gli assi (inclinati solo se c'è un piano)
  const corpi = L.moto ? [...new Set(L.camp.stati.flatMap(Sx => (Sx.forze || []).map(f => f.corpo)))] : [];
  const nomi = L.mod?.fbd.NOMI_CORPI || {};
  if (cur && (!cur.corpo || !corpi.includes(cur.corpo))) cur.corpo = corpi[0] || null;
  N.sotto.querySelector('.fis-corpi').innerHTML = tab === 'fbd' && corpi.length > 1
    ? `<span class="seg">${corpi.map(k => `<button type="button" data-fis-corpo="${esc(k)}" class="${k === cur.corpo ? 'on' : ''}">${esc(nomi[k] || k)}</button>`).join('')}</span>` : '';
  // gli assi della scena: lungo il piano inclinato, o tangente e normale (moto circolare, anello)
  const assi = N.sotto.querySelector('.fis-assi'), haAssi = !!L.moto && ((L.moto.geo?.G && L.moto.geo.G.th > 1e-9) || L.camp.stati.some(x => x.assi));
  assi.hidden = !(tab === 'fbd' && haAssi);
  assi.querySelectorAll('[data-fis-assi]').forEach(b => b.classList.toggle('on', b.dataset.fisAssi === cur?.opz.assi));
}
function aggiornaGrafici() {
  if (!L.gr || !L.cur) return;
  const d = L.cur.d, sel = (L.cur.opz.grafici || d.v.grafici.slice(0, 3)).filter(k => d.v.grafici.includes(k));
  L.cur.opz.grafici = sel;
  const canali = sel.filter(k => k !== 'energie').map(k => ({ k, ...d.sc.canali[k] }));
  L.gr.mostra(L.camp, canali, sel.includes('energie'), L.moto.T, L.moto.curve || {});
}

// ---------------------------------------------------------------- il pannello: cursori, interruttori, valori
// gli interruttori del pannello (quelli della scena nel catalogo, altrimenti quelli della meccanica)
const INTERRUTTORI = { forze: 'Forze', componenti: 'Componenti', velocita: 'Velocità', accelerazione: 'Accelerazione', traiettoria: 'Traiettoria', linee: 'Linee di campo', equipotenziali: 'Equipotenziali', frecce: 'Frecce del campo', campo: 'Campo E', corrente: 'Corrente indotta' };
const PEDICI = '₀₁₂₃₄₅₆₇₈₉', ped = n => String(n).replace(/\d/g, c => PEDICI[c]);
// un numero «bello» (1, 2 o 5 per una potenza di 10) non più piccolo di x
const belloSu = x => { if (!(x > 0)) return 1; const e = Math.pow(10, Math.floor(Math.log10(x))), m = x / e; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e; };
function costruisciPannello() {
  const P = L.N.pannello, cur = L.cur, d = cur.d, sc = d.sc, v = d.v, mod = L.mod, B = mod.blocco;
  // l'unità dei campi da modificare: con il prefisso comodo per cariche, capacità… (3 nC e non 3e-9 C)
  cur.unita = {};
  for (const k of [...v.parametri, ...v.iniziali]) {
    const def = sc.parametri[k];
    if (def.tipo === 'scelta') continue;
    const r = B.intervalloCursore(def, d.p);
    cur.unita[k] = mod.unita.unitaComoda(def.dim, d.p[k] ? [d.p[k]] : [r.lo, r.hi]);
  }
  // gli elenchi: il campo principale (q delle cariche, I dei fili, m degli ioni) ha il cursore e l'unità comoda (o quella
  // scelta dal catalogo, es. u per le masse); qr = il fondo scala del cursore
  cur.elenchi = {};
  for (const k of v.elenchi || []) {
    const el = sc.elenchi[k], pr = el.principale || 'q', def = el.campi[pr], qs = d.p[k].map(e => e[pr]), qr = belloSu(2 * Math.max(...qs.map(Math.abs), 1e-30));
    cur.elenchi[k] = { pr, segno: def.min < 0, u: def.unita ? { u: def.unita, f: mod.unita.fattore(def.dim, def.unita) } : mod.unita.unitaComoda(def.dim, [...qs, qr]), qr };
  }
  const cursore = k => {
    const def = sc.parametri[k], nascosto = B.rilevante(sc, k, d.p) ? '' : ' hidden';
    const base = d.dibase.has(k) ? '<span class="fis-base" title="Valore di base: il tutor non l\'ha scritto">di base</span>' : '';
    const testa = `<label class="fis-par-n" for="fis-${k}" title="${esc(def.nome)}"><b>${esc(def.simbolo || k)}</b><span>${esc(def.nome)}</span>${base}</label>`;
    if (def.tipo === 'scelta') return `<div class="fis-par" data-k="${k}"${nascosto}>${testa}<select class="in fis-sel" id="fis-${k}" data-fis-sel="${k}">${Object.entries(def.valori).map(([x, l]) => `<option value="${esc(x)}" ${x === d.p[k] ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
    return `<div class="fis-par" data-k="${k}"${nascosto}>${testa}<div class="fis-par-r"><input type="range" min="0" max="1000" step="1" data-fis-cur="${k}" aria-label="${esc(def.nome)}">
      <input class="fis-num" id="fis-${k}" data-fis-num="${k}" inputmode="decimal" autocomplete="off" spellcheck="false"><span class="fis-u">${esc(cur.unita[k]?.u ?? mod.unita.unitaDi(def.dim))}</span></div></div>`;
  };
  // un elenco (cariche, fili, ioni): una riga per elemento con il cursore del campo principale, il suo campo numerico,
  // «togli», e sotto gli altri campi (posizione x, y, z, oppure la carica z degli ioni)
  const elenco = k => {
    const el = sc.elenchi[k], xs = d.p[k], E = cur.elenchi[k], U = E.u, pr = E.pr, sig = el.sigla || pr;
    const altri = Object.keys(el.campi).filter(c => c !== pr), pos = altri.includes('x');
    const base = d.dibase.has(k) ? '<span class="fis-base" title="Valori di base: il tutor non li ha scritti">di base</span>' : '';
    const campo = (i, c, cls = '') => `<label class="fis-el-c${cls}"><span>${esc(c)}</span><input class="fis-num" data-fis-eln="${k}|${i}|${c}" inputmode="decimal" autocomplete="off" spellcheck="false" aria-label="${esc(`${el.campi[c].nome} di ${sig}${i + 1}`)}"></label>`;
    const segno = e => (!E.segno ? 'zero' : e[pr] > 0 ? 'pos' : e[pr] < 0 ? 'neg' : 'zero');
    return `<div class="fis-el" data-el="${k}"><div class="fis-el-h"><b>${esc(el.nome[0].toUpperCase() + el.nome.slice(1))}</b>${base}
        <button type="button" class="btn ghost sm" data-fis-el-add="${k}" ${xs.length >= el.max ? 'disabled' : ''}>${I.plus} Aggiungi</button></div>
      ${xs.map((e, i) => `<div class="fis-el-r" data-i="${i}">
        <div class="fis-par-r"><b class="fis-el-n ${segno(e)}">${esc(sig)}${ped(i + 1)}</b><input type="range" min="${E.segno ? -1000 : 0}" max="1000" step="1" data-fis-elcur="${k}|${i}" aria-label="${esc(`${el.campi[pr].nome} ${sig}${i + 1}`)}">
          ${campo(i, pr, ' q')}<span class="fis-u">${esc(U.u)}</span>
          <button type="button" class="icon-btn xs" data-fis-el-del="${k}|${i}" title="Togli ${esc(sig)}${ped(i + 1)}" aria-label="Togli l'elemento ${i + 1}" ${xs.length <= (el.min ?? 0) ? 'disabled' : ''}>${I.x}</button></div>
        <div class="fis-el-pos">${altri.map(c => campo(i, c)).join('')}${pos ? '<span class="fis-u">m</span>' : ''}</div></div>`).join('')}
      ${el.nota ? `<small class="fis-el-nota">${esc(el.nota)}</small>` : ''}</div>`;
  };
  const tog = (k, l) => `<label class="lab-ck"><input type="checkbox" data-fis-opz="${k}" ${cur.opz[k] ? 'checked' : ''}><span>${l}</span></label>`;
  P.innerHTML = `<div class="fis-p-h"><i class="lab-ic fis">${ICONA}</i><div><b>${esc(mod.fis.titoloDi(d))}</b><small>${esc(mod.fis.sottotitoloDi(d))}${cur.fonte === 'chat' ? ' · dalla chat' : cur.fonte === 'esempio' ? ' · esempio' : ''}</small></div></div>
    ${sc.varianti.length > 1 ? `<label class="fis-p-var">Variante<select class="in" data-fis-var>${sc.varianti.map(x => `<option value="${esc(x.id)}" ${x.id === v.id ? 'selected' : ''}>${esc(x.titolo)}</option>`).join('')}</select></label>` : ''}
    <h5>Parametri</h5><div class="fis-params">${v.parametri.map(cursore).join('')}</div>
    ${v.iniziali.length ? `<h5>Condizioni iniziali</h5><div class="fis-params">${v.iniziali.map(cursore).join('')}</div>` : ''}
    ${(v.elenchi || []).map(elenco).join('')}
    <div class="fis-p-err" role="alert"></div>
    <div class="fis-p-acts"><button type="button" class="linkish" data-fis-ripristina>${cur.fonte === 'chat' ? 'Torna ai valori del tutor' : 'Torna ai valori di partenza'}</button></div>
    <h5>Mostra</h5><div class="fis-mostra">${(v.interruttori || sc.interruttori || ['forze', 'componenti', 'velocita', 'accelerazione', ...(d.scena === 'proiettile' ? ['traiettoria'] : [])]).map(k => tog(k, sc.etichette?.[k] || INTERRUTTORI[k] || k)).join('')}</div>
    ${L.cfg.grafici ? `<h5>Grafici</h5><div class="fis-mostra fis-gsel">${v.grafici.map(k => `<label class="lab-ck"><input type="checkbox" data-fis-gr="${k}" ${(cur.opz.grafici || []).includes(k) ? 'checked' : ''}><span>${esc(sc.canali[k].nome)}</span></label>`).join('')}</div>` : ''}
    <h5>Valori <output class="fis-tt"></output></h5><table class="fis-tab"><tbody></tbody></table>
    <h5>Risultati</h5><div class="fis-ris"></div>
    <details class="fis-eq"><summary>Equazioni e ipotesi</summary><div class="fis-eqs">${(v.equazioni || []).map(e => `<div class="fis-eq1">${mathText('$' + e + '$')}</div>`).join('')}</div>
      <ul>${(v.ipotesi || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>
    <div class="fis-p-acts fis-p-fine"><button type="button" class="btn sm fis-chiedi" data-fis-chiedi title="Allega al prossimo messaggio la scena con i tuoi valori e quelli calcolati dall'app">${I.chat} Chiedi al tutor</button>
      <button type="button" class="btn ghost sm" data-fis-lib>${I.bookOpen} Libreria delle scene</button></div>`;
  // un valore fuori dall'intervallo del cursore (es. v0 = 30 m/s): il cursore si allarga, solo per questa scena
  cur.estesi = {};
  for (const k of [...v.parametri, ...v.iniziali]) {
    const def = sc.parametri[k], x = d.p[k];
    if (def.tipo === 'scelta') continue;
    const r = B.intervalloCursore(def, d.p);
    if (x > r.hi) cur.estesi[k] = [r.lo, Math.min(def.max, x * 1.5)];
    else if (x < r.lo) cur.estesi[k] = [Math.max(def.min, x < 0 ? x * 1.5 : x * 0.5), r.hi];
  }
  for (const k of [...v.parametri, ...v.iniziali]) scriviCampo(k);
  scriviElenchi();
}
// i campi e i cursori degli elenchi, dai valori (non quello che stai scrivendo)
function scriviElenchi() {
  const cur = L.cur, P = L.N?.pannello;
  if (!cur || !P) return;
  for (const k of cur.d.v.elenchi || []) {
    const U = cur.elenchi?.[k];
    if (!U) continue;
    const pr = U.pr;
    cur.d.p[k].forEach((e, i) => {
      for (const c of Object.keys(e)) {
        const n = P.querySelector(`[data-fis-eln="${k}|${i}|${c}"]`);
        if (n && document.activeElement !== n) { n.value = L.mod.unita.fmtCampo(c === pr ? e[c] / U.u.f : e[c]); n.classList.remove('err'); n.title = ''; }
      }
      const r = P.querySelector(`[data-fis-elcur="${k}|${i}"]`);
      if (r) r.value = String(Math.round(Math.max(U.segno ? -1 : 0, Math.min(1, e[pr] / U.qr)) * 1000));
      const b = P.querySelector(`.fis-el-r[data-i="${i}"] .fis-el-n`);
      if (b) b.className = `fis-el-n ${!U.segno ? 'zero' : e[pr] > 0 ? 'pos' : e[pr] < 0 ? 'neg' : 'zero'}`;
    });
  }
}
// un elenco è cambiato dal pannello: si ricalcola subito (le scene con gli elenchi sono statiche)
function elencoCambiato(k, { ricostruisci = false } = {}) {
  const cur = L.cur;
  cur.d.dibase.delete(k);
  L.N.pannello.querySelector(`[data-el="${k}"] .fis-base`)?.remove();
  if (ricostruisci) costruisciPannello();
  ricalcola({ ripartire: true, tieni: L.moto?.statico ? 'morbido' : null });
  scriviElenchi();
}
// la posizione del cursore e il campo numerico di un parametro, dal valore
function scriviCampo(k) {
  const P = L.N.pannello, d = L.cur.d, def = d.sc.parametri[k], x = d.p[k];
  const r = P.querySelector(`[data-fis-cur="${k}"]`), n = P.querySelector(`[data-fis-num="${k}"]`);
  if (r) r.value = String(posDi(k, x));
  void def;
  if (n && document.activeElement !== n) { n.value = L.mod.unita.fmtCampo(x / (L.cur.unita?.[k]?.f || 1)); n.classList.remove('err'); n.title = ''; }
}
// cursore ↔ valore: lineare o logaritmico (con lo 0 in fondo se il minimo è 0); il valore si arrotonda a 3 cifre
// l'intervallo del cursore: quello del catalogo, allargato (per questa scena) se il tutor ha scritto un valore fuori
const intervallo = k => {
  const d = L.cur.d, r = L.mod.blocco.intervalloCursore(d.sc.parametri[k], d.p), e = L.cur.estesi?.[k];
  return e ? { ...r, lo: Math.min(r.lo, e[0]), hi: Math.max(r.hi, e[1]) } : r;
};
function posDi(k, x) {
  const { lo, hi, log, minlog } = intervallo(k);
  if (log) {
    if (x <= 0) return 0;
    const a = Math.log10(Math.max(lo, minlog)), b = Math.log10(hi), z = lo === 0 ? 20 : 0;
    return Math.round(z + (1000 - z) * Math.min(1, Math.max(0, (Math.log10(x) - a) / (b - a || 1))));
  }
  return Math.round(1000 * Math.min(1, Math.max(0, (x - lo) / ((hi - lo) || 1))));
}
function valoreDi(k, pos) {
  const def = L.cur.d.sc.parametri[k], { lo, hi, log, minlog } = intervallo(k);
  let x;
  if (log) {
    const z = lo === 0 ? 20 : 0;
    if (z && pos < z / 2) return 0;
    const a = Math.log10(Math.max(lo, minlog)), b = Math.log10(hi);
    x = Math.pow(10, a + (b - a) * Math.max(0, pos - z) / (1000 - z));
  } else x = lo + (hi - lo) * pos / 1000;
  if (def.intero) return Math.min(def.max, Math.max(def.min, Math.round(x)));
  if (def.dim === 'angolo') return Math.round(x * 2) / 2;            // mezzo grado
  if (x === 0) return 0;
  const e = Math.floor(Math.log10(Math.abs(x))) - 2, q = Math.pow(10, e);
  return Math.min(def.max, Math.max(def.min, Math.round(x / q) * q));
}
// un parametro è cambiato: il valore dei parametri «di base» non lo è più, si ricalcola (e la scena riparte da t = 0)
let frameRic = 0;
// alcuni parametri contano solo con certi valori degli altri (f solo con un dielettrico): le loro righe si mostrano o si
// nascondono senza rifare il pannello (il cursore che stai trascinando non si interrompe)
function aggiornaVisibili() {
  const d = L.cur.d;
  for (const k of [...d.v.parametri, ...d.v.iniziali]) { const r = L.N.pannello.querySelector(`.fis-par[data-k="${k}"]`); if (r) r.hidden = !L.mod.blocco.rilevante(d.sc, k, d.p); }
}
function cambiaParametro(k, x, { subito = false } = {}) {
  const d = L.cur.d;
  d.p[k] = x; d.dibase.delete(k);
  aggiornaVisibili();
  L.N.pannello.querySelector(`.fis-par[data-k="${k}"] .fis-base`)?.remove();
  // i cursori che dipendono da questo (es. s0 fino a L) si rimettono a posto
  for (const j of [...d.v.parametri, ...d.v.iniziali]) if (j !== k) scriviCampo(j);
  const fai = () => { frameRic = 0; ricalcola({ ripartire: true, tieni: L.moto?.statico ? 'morbido' : null }); if (!menoMoto()) gioca(); };
  if (subito) fai(); else if (!frameRic) frameRic = requestAnimationFrame(fai);
}

function tabella(Sx) {
  const P = L.N.pannello, tb = P.querySelector('.fis-tab tbody');
  if (!tb || !L.cur) return;
  const d = L.cur.d, U = L.mod.unita, righe = [];
  P.querySelector('.fis-tt').textContent = L.moto?.statico ? '' : `a t = ${U.fmt(Sx.t, 's')}`;
  const stato = Sx.regime ? `<tr><td colspan="3" class="fis-td-testo">stato: <b>${esc(String(Sx.regime))}</b></td></tr>` : '';
  righe.push(...L.mod.fis.valoriIstante(d, Sx));
  tb.innerHTML = stato + righe.map(([s, n, val]) => `<tr><th>${esc(s)}</th><td>${esc(n)}</td><td>${esc(val)}</td></tr>`).join('');
}
function aggiornaRisultati() {
  const P = L.N.pannello, box = P.querySelector('.fis-ris');
  if (!box || !L.moto) return;
  const d = L.cur.d, fis = L.mod.fis, r = L.moto.riep;
  // i risultati in parole (esito, regime…) vanno a capo su tutta la riga
  const righe = fis.risultatiRighe(d, r)
    .map(([s, n, x, k]) => (typeof r[k] === 'string' ? `<tr><th>${esc(s)}</th><td colspan="2" class="fis-td-testo">${esc(n)}: <b>${esc(x)}</b></td></tr>`
      : `<tr><th>${esc(s)}</th><td>${esc(n)}</td><td>${esc(x)}</td></tr>`)).join('');
  // il confronto con il tutor vale solo con i suoi valori
  const uguali = L.cur.fonte === 'chat' && [...d.v.parametri, ...d.v.iniziali].every(k => d.p[k] === L.cur.d0.p[k]) && d.v.id === L.cur.d0.v.id
    && (d.v.elenchi || []).every(k => JSON.stringify(d.p[k]) === JSON.stringify(L.cur.d0.p[k]));
  const ver = L.cur.d0.risultati?.length ? (uguali ? fis.verificaHTML(L.cur.d0, L.moto) : '<p class="fis-avv">Hai cambiato i parametri: il confronto con i risultati del tutor vale per i suoi valori («Torna ai valori del tutor»).</p>') : '';
  const ev = (L.moto.eventi || []).map(e => `<li><b>${esc(L.mod.unita.fmt(e.t, 's'))}</b> ${esc(e.testo)}</li>`).join('');
  box.innerHTML = `${ver}<table class="fis-tab"><tbody>${righe}</tbody></table>${ev ? `<ul class="fis-ev">${ev}</ul>` : ''}${(L.moto.avvisi || []).map(a => `<p class="fis-avv">${esc(a)}</p>`).join('')}`;
}

// ---------------------------------------------------------------- i comandi
function clic(e) {
  const b = e.target.closest('button, [data-fis-tr]');
  if (!b) return;
  // esempi e libreria dentro il laboratorio (anche nella finestra, fuori dalla pagina): qui, non in studio.js
  if (b.dataset.fisEx) { e.stopPropagation(); return fisEsempio(b.dataset.fisEx); }
  if (b.hasAttribute('data-fis-lib')) { e.stopPropagation(); return fisLibreria(); }
  const tr = b.dataset.fisTr;
  if (tr === 'play') return L.play ? pausa() : gioca();
  if (tr === 'reset') { pausa(); return vaiA(0); }
  if (tr === 'passo') { pausa(); return vaiA(L.t + scalaTempo() / 30 * PREF.vel); }
  if (b.dataset.fisVista) return vista(b.dataset.fisVista);
  if (b.dataset.fisTab) { PREF.tab = b.dataset.fisTab; salvaPref(); if (L.cur) L.cur.tab = PREF.tab; aggiornaControlli(); return disegna(); }
  if (b.dataset.fisCorpo) { L.cur.corpo = b.dataset.fisCorpo; aggiornaControlli(); return disegna(); }
  if (b.dataset.fisAssi) { L.cur.opz.assi = b.dataset.fisAssi; L.v2?.opzioni({ assi: L.cur.opz.assi }); aggiornaControlli(); return disegna(); }
  if (b.hasAttribute('data-fis-ripristina')) {
    const d0 = L.cur.d0;
    L.cur.d = clona(d0);
    costruisciPannello(); ricalcola({ ripartire: true }); if (!menoMoto()) gioca();
    return;
  }
  if (b.dataset.fisAct) return azione(b);
  if (b.hasAttribute('data-fis-chiedi')) return chiedi();
  if (b.dataset.fisElAdd) return aggiungiElemento(b.dataset.fisElAdd);
  if (b.dataset.fisElDel) {
    const [k, i] = b.dataset.fisElDel.split('|'), xs = L.cur.d.p[k];
    if (xs.length <= (L.cur.d.sc.elenchi[k].min ?? 0)) return;
    xs.splice(+i, 1);
    return elencoCambiato(k, { ricostruisci: true });
  }
}
// un elemento nuovo: con la posizione (cariche, fili) vale 1 nell'unità del pannello e sta nel punto libero più lontano
// dagli altri, vicino alla scena; senza posizione (ioni) è una copia dell'ultimo con 1 unità in più (es. 1 u)
function aggiungiElemento(k) {
  const d = L.cur.d, xs = d.p[k], el = d.sc.elenchi[k], E = L.cur.elenchi[k];
  if (xs.length >= el.max) return;
  if (!el.campi.x) {
    const u = xs[xs.length - 1] || Object.fromEntries(Object.entries(el.campi).map(([c, f]) => [c, f.def ?? 0]));
    xs.push({ ...u, [E.pr]: Number((u[E.pr] + E.u.f).toPrecision(12)) });
    return elencoCambiato(k, { ricostruisci: true });
  }
  const X = xs.map(e => e.x), Y = xs.map(e => e.y), cx = (Math.min(...X) + Math.max(...X)) / 2, cy = (Math.min(...Y) + Math.max(...Y)) / 2;
  const lato = Math.max(Math.max(...X) - Math.min(...X), Math.max(...Y) - Math.min(...Y), 0.02), passo = Math.pow(10, Math.floor(Math.log10(lato / 20)));
  let meglio = null, dist = -1;
  for (let a = 0; a < 16; a++) {
    const p = [cx + lato * 0.6 * Math.cos(a * Math.PI / 8), cy + lato * 0.6 * Math.sin(a * Math.PI / 8)].map(z => Number((Math.round(z / passo) * passo).toPrecision(12)));
    const m = Math.min(...xs.map(e => Math.hypot(e.x - p[0], e.y - p[1])), Math.hypot(p[0] - d.p.xP, p[1] - d.p.yP));
    if (m > dist) { dist = m; meglio = p; }
  }
  xs.push({ ...Object.fromEntries(Object.entries(el.campi).map(([c, f]) => [c, f.def ?? 0])), [E.pr]: E.u.f, x: meglio[0], y: meglio[1] });
  elencoCambiato(k, { ricostruisci: true });
}
// Scarica e Salva: un piccolo menu con la scena (file .fisica.json, da riaprire nel laboratorio e da far leggere al
// tutor), l'immagine della scena e quella del diagramma delle forze
let menuAperto = null;
function chiudiMenu() { if (menuAperto) { menuAperto.remove(); menuAperto = null; document.removeEventListener('pointerdown', fuoriMenu, true); document.removeEventListener('keydown', escMenu, true); } }
const fuoriMenu = e => { if (menuAperto && !menuAperto.contains(e.target) && !e.target.closest?.('[data-fis-act]')) chiudiMenu(); };
const escMenu = e => { if (e.key === 'Escape' && menuAperto) { e.stopPropagation(); const b = menuAperto._btn; chiudiMenu(); b?.focus(); } };
function azione(btn) {
  if (!L.cur || !L.moto || L.invalido) return;
  const stesso = menuAperto?._btn === btn;
  chiudiMenu();
  if (stesso) return;
  const dl = btn.dataset.fisAct === 'dl', fbd = L.cfg.forze && !!L.fbd;
  const voci = [['file', dl ? 'La scena (.fisica.json)' : 'La scena, da riaprire', 'con i tuoi valori: si riapre nel laboratorio e il tutor la può leggere'],
    ['scena', 'Immagine della scena (PNG)', L.cur.opz.vista === '3d' ? 'la vista 3D così com\'è' : 'il disegno all\'istante mostrato'],
    ...(fbd ? [['fbd', 'Immagine del diagramma delle forze (PNG)', 'il corpo scelto, all\'istante mostrato']] : [])];
  const m = document.createElement('div');
  m.className = 'fis-menu'; m.setAttribute('role', 'menu');
  m.innerHTML = `<b>${dl ? 'Scarica' : 'Salva nei materiali'}</b>${voci.map(([k, t, sub]) => `<button type="button" role="menuitem" data-fis-menu="${k}"><span>${esc(t)}</span><small>${esc(sub)}</small></button>`).join('')}`;
  m._btn = btn;
  (btn.closest('.modal-wrap') || document.body).appendChild(m);
  const r = btn.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.right - w))}px`;
  m.style.top = `${r.bottom + 6 + h > innerHeight - 8 ? Math.max(8, r.top - h - 6) : r.bottom + 6}px`;
  m.addEventListener('click', e => { const v = e.target.closest('[data-fis-menu]'); if (v) { chiudiMenu(); esegui(btn, v.dataset.fisMenu); } });
  menuAperto = m;
  document.addEventListener('pointerdown', fuoriMenu, true);
  document.addEventListener('keydown', escMenu, true);
  m.querySelector('button')?.focus();
}
async function esegui(btn, cosa) {
  const c = S.courses.find(x => x.id === ST.course);
  if (!L.cur || !c || L.invalido) return;
  const fis = L.mod.fis, titolo = fis.titoloDi(L.cur.d);
  let _title = titolo, _export;
  if (cosa === 'file') {
    const f = fis.fileFisica(L.cur.d, L.moto, { t: L.t, opz: L.cur.opz });
    _export = async () => ({ blob: new Blob([JSON.stringify(f, null, 1)], { type: 'application/json' }), ext: 'fisica.json' });
  } else if (cosa === 'fbd') {
    // il diagramma si disegna solo quando si vede: prima si passa alla sua scheda
    if (L.cur.tab === 'grafici') { L.cur.tab = PREF.tab = 'fbd'; salvaPref(); aggiornaControlli(); disegna(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); }
    _title = `${titolo} (diagramma delle forze)`;
    _export = () => { const r = L.fbd.el.getBoundingClientRect(); return fis.svgPng(L.fbd.svgAutonomo(), r.width, r.height); };
  } else {
    _export = async () => {
      if (L.cur.opz.vista === '3d' && L.v3) return L.v3.exportPNG();
      const r = L.v2.el.getBoundingClientRect();
      return fis.svgPng(L.v2.svgAutonomo(), r.width, r.height);
    };
  }
  await figureAction(btn.dataset.fisAct, { _title, _export }, { courseId: c.id }, btn);
  // il pulsante resta usabile (si può salvare ancora, dopo aver cambiato i valori)
  if (btn.dataset.fisAct === 'save') setTimeout(() => { btn.disabled = false; btn.innerHTML = I.save; btn.title = 'Salva nei materiali: la scena da riaprire o un\'immagine'; }, 1600);
}

// «Chiedi al tutor»: il prossimo messaggio porta con sé la scena com'è adesso (blocco ```fisica con i tuoi valori) e i
// numeri calcolati dall'app, così il tutor risponde su quella (la chat la mostra chiusa sotto la domanda)
export const fisHooks = { chiedi: null };
function chiedi() {
  if (!L.cur || !L.moto || !fisHooks.chiedi || L.invalido) return;
  pausa();
  const fis = L.mod.fis, d = L.cur.d;
  const testo = fis.allegatoFisica(d, L.moto, { t: L.t, opz: L.cur.opz });
  const quando = L.moto.statico ? '' : ` · t = ${L.mod.unita.fmt(Math.min(L.t, L.moto.T), 's')}`;
  if (L.finestra) L.finestra.close();
  fisHooks.chiedi({ testo, etichetta: `${fis.titoloDi(d)}${quando}` });
}

function inserito(e) {
  const el = e.target;
  if (el.dataset.fisTempo !== undefined) { pausa(); return vaiA(+el.value / 1000 * (L.moto?.T || 0)); }
  if (el.dataset.fisCur) {
    const k = el.dataset.fisCur, x = valoreDi(k, +el.value);
    const n = L.N.pannello.querySelector(`[data-fis-num="${k}"]`);
    if (n) { n.value = L.mod.unita.fmtCampo(x / (L.cur.unita?.[k]?.f || 1)); n.classList.remove('err'); }
    return cambiaParametro(k, x);
  }
  if (el.dataset.fisElcur) {
    const [k, i] = el.dataset.fisElcur.split('|'), U = L.cur.elenchi[k], f = U.u.f;
    const x = Number((Math.round(+el.value / 1000 * U.qr / f * 100) / 100 * f).toPrecision(12)), def = L.cur.d.sc.elenchi[k].campi[U.pr];
    L.cur.d.p[k][+i] = { ...L.cur.d.p[k][+i], [U.pr]: Math.min(def.max, Math.max(def.min, x)) };
    if (!frameRic) frameRic = requestAnimationFrame(() => { frameRic = 0; elencoCambiato(k); });
    return;
  }
}
function cambiato(e) {
  const el = e.target;
  if (el.dataset.fisVel !== undefined) { PREF.vel = +el.value; salvaPref(); return; }
  if (el.dataset.fisNum) {
    const k = el.dataset.fisNum, def = L.cur.d.sc.parametri[k];
    try {
      const x = L.mod.blocco.leggiParametro(k, def, conUnita(el.value, L.cur.unita?.[k]));
      el.classList.remove('err'); el.title = '';
      cambiaParametro(k, x, { subito: true });
      scriviCampo(k);
    } catch (err) { el.classList.add('err'); el.title = err.message; toast(err.message, 'err'); }
    return;
  }
  if (el.dataset.fisEln) {
    const [k, i, c] = el.dataset.fisEln.split('|'), def = L.cur.d.sc.elenchi[k].campi[c], E = L.cur.elenchi[k], sig = L.cur.d.sc.elenchi[k].sigla || E.pr;
    try {
      const x = L.mod.blocco.leggiParametro(`${sig}${i * 1 + 1}: ${c}`, def, conUnita(el.value, c === E.pr ? E.u : null));
      el.classList.remove('err'); el.title = '';
      L.cur.d.p[k][+i] = { ...L.cur.d.p[k][+i], [c]: x };
      if (c === E.pr && Math.abs(x) > E.qr) E.qr = belloSu(Math.abs(x));
      elencoCambiato(k);
    } catch (err) { el.classList.add('err'); el.title = err.message; toast(err.message, 'err'); }
    return;
  }
  if (el.dataset.fisSel) {
    const k = el.dataset.fisSel;
    L.cur.d.p[k] = el.value; L.cur.d.dibase.delete(k);
    costruisciPannello(); ricalcola({ ripartire: true }); if (!menoMoto()) gioca();
    return;
  }
  if (el.dataset.fisVar !== undefined) {
    const d = L.cur.d, v = d.sc.var.get(el.value);
    // i parametri in comune restano, gli altri prendono il valore di base
    const tieni = {};
    for (const k of [...v.parametri, ...v.iniziali]) if (Object.hasOwn(d.p, k) && !d.dibase.has(k)) tieni[k] = d.p[k];
    const { p, dibase } = L.mod.blocco.completa(d.sc, v, tieni);
    Object.assign(d, { v, variante: v.id, p, dibase, mostra: { ...v.mostra } });
    L.cur.opz = { ...L.mod.fis.opzioniDi(d), vista: L.cur.opz.vista };
    costruisciPannello(); ricalcola({ ripartire: true }); if (!menoMoto()) gioca();
    return;
  }
  if (el.dataset.fisOpz) {
    L.cur.opz[el.dataset.fisOpz] = el.checked;
    const o = { [el.dataset.fisOpz]: el.checked };
    L.v2?.opzioni(o); L.v3?.opzioni(o);
    return disegna();
  }
  if (el.dataset.fisGr) {
    const sel = [...L.N.pannello.querySelectorAll('[data-fis-gr]')].filter(x => x.checked).map(x => x.dataset.fisGr);
    if (sel.length > 4) { el.checked = false; return toast('Al massimo quattro grafici insieme', 'err'); }
    L.cur.opz.grafici = sel; aggiornaGrafici();
    if (sel.length && L.cur.tab !== 'grafici' && L.cfg.grafici) { L.cur.tab = PREF.tab = 'grafici'; salvaPref(); aggiornaControlli(); }
  }
}

// un numero scritto senza unità in un campo con l'unità comoda (es. «3» accanto a nC) vale in quell'unità
function conUnita(testo, U) {
  const t = String(testo).trim();
  if (!t) return 'x';
  const r = L.mod.unita.leggiNumero(t);
  return r && !r.resto && U && U.f !== 1 ? `${t} ${U.u}` : t;
}

// ---------------------------------------------------------------- una spunta del riquadro nel tutor: salva subito
export async function onFisSet(c, input) {
  const k = input.dataset.fisset, cfg = { ...fisCfg(c), [k]: input.checked };
  if (!cfg.scena2d && !cfg.scena3d) { input.checked = true; return toast(NO_VIEW, 'err'); }
  if (!cfg.meccanica && !cfg.elettromagnetismo) { input.checked = true; return toast(NO_CORSO, 'err'); }
  try { await db.set('courses', c.id, { features: { ...(c.features || {}), fisica: cfg } }); }
  catch (e) { input.checked = !input.checked; toast(e.message, 'err'); }
}
export { stageOn as fisStageOn };

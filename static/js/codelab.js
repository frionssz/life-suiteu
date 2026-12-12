// ============ LABORATORIO CODICE ============
// Funzione facoltativa di un esame (courses.features.codice, es. per Programmazione o Calcolo numerico): al centro del
// tutor un editor con i file in schede (codeedit.js, CodeMirror) e sotto la console (codecon.js), con l'input
// interattivo. Python gira nel browser (pyworker.js, Pyodide); C e C++ sul computer dove gira la Life SuiteU.
// Spento, l'esame resta identico a prima. Gemello dei laboratori circuiti e molecole: stesso modulo dell'esame, stesso
// interruttore nel pannello del tutor, stesso posto al centro con le stesse maniglie (split.js).
//
// Il laboratorio di un esame (editor, console, barra) nasce una volta sola e poi si sposta tra il centro del tutor e la
// finestra a tutto schermo (finestra stretta, PDF accanto, telefono): file, annulla e ripeti e output restano.
// I file che scrivi restano in questo browser (localStorage «ls-code:<esame>») finché non li salvi nei materiali: un file
// solo va in «Programmi/<nome>.<estensione>», un progetto di più file nella cartella «Programmi/<nome>/». Salvare di nuovo
// aggiorna gli stessi file (la versione di prima va nel cestino).
import { S, db, api, changed } from './store.js';
import { esc, I, toast, modal, confirmBox } from './util.js';
import { askName, folderPath } from './folders.js';
import { splitHTML, vgripHTML, sizeBtnHTML, applySplit, applyChat } from './split.js';
import { selettoreHTML, mostraLab, piuLab, lkLabs } from './labsel.js';

export const CODE_OPTS = [['python', 'Python (gira nel browser)'], ['cpp', 'C e C++ (sul computer della Life SuiteU)']];
const DEF = { abilitato: false, on: false, python: true, cpp: true, octave: false, avvertenze: false };

// le impostazioni del laboratorio di un esame, sempre complete; codeOf dà null se è spento
export const codeCfg = c => {
  const src = c?.features?.codice || {}, f = { ...DEF, ...src };
  if (typeof src.abilitato !== 'boolean') f.abilitato = !!f.on;
  if (!f.abilitato) f.on = false;
  return f;
};
export const codeOf = c => { const f = codeCfg(c); return f.on ? f : null; };
// il server sa salvare la funzione? (dopo l'aggiornamento il server la elenca; prima del riavvio no)
export const codeReady = () => (S.server?.features || []).includes('codice');
const NO_LANG = 'Serve almeno un linguaggio: Python oppure C e C++';

// ---------------------------------------------------------------- nel modulo dell'esame
export function codeFormHTML(c) {
  const f = codeCfg(c), ok = codeReady();
  const note = !ok ? 'Si potrà attivare dopo il riavvio del server della Life SuiteU.'
    : `Una volta attivato, nel Tutor AI lo accendi e lo spegni dal pannello a destra.${f.abilitato && !f.on ? ' Adesso è spento: lo riaccendi da lì.' : ''}`;
  return `<div class="f full lab-form">
    <div class="lab-card code ${f.abilitato ? 'on' : ''}">
      <label class="switch lab-sw"><span class="lab-sw-t"><i class="lab-ic code">${I.code}</i><span><b>Laboratorio codice</b>
        <small>Un editor e una console accanto al tutor: scrivi il programma, lo esegui e rispondi alle sue domande. Per Programmazione, Calcolo numerico…</small></span></span>
        <input type="checkbox" name="code_on" ${f.abilitato ? 'checked' : ''} ${ok ? '' : 'disabled'}></label>
      <div class="lab-opts">${CODE_OPTS.map(([k, l]) => `<label class="lab-ck"><input type="checkbox" name="code_${k}" ${f[k] ? 'checked' : ''} ${f.abilitato && ok ? '' : 'disabled'}><span>${l}</span></label>`).join('')}
</div>
      <div class="code-guida in-form">${guidaRiga(true)}
        <details class="code-avv"><summary>Avvertenze per C e C++</summary>${AVVERTENZE()}</details>
        <label class="lab-ck"><input type="checkbox" name="code_avvertenze" ${f.avvertenze ? 'checked' : ''} ${f.abilitato && ok ? '' : 'disabled'}><span>Ho letto le avvertenze (senza, C e C++ non partono)</span></label>
        ${ok && qui() ? `<div class="code-info">${compilatoreHTML()}</div>` : ''}</div>
    </div>
    <span class="lab-note">${note}</span></div>`;
}
// le avvertenze per C e C++ (nel modulo dell'esame e nel pannello del tutor; la guida in PDF le spiega per esteso)
const AVVERTENZE = () => `<ul class="code-avv-l">
    <li>I programmi in C e C++ girano su questo computer, con i tuoi permessi: in generale possono creare, modificare o cancellare file. ${S.server?.sistema === 'Windows' ? '<b>Su Windows non sono isolati</b>: possono leggere i tuoi file e usare la rete. Windows li limita solo in memoria, tempo di calcolo e numero di processi, e li chiude insieme quando si fermano. Per usarli serve anche la conferma in Impostazioni → Laboratorio codice.'
      : S.server?.sistema === 'Linux' ? 'Su Linux valgono solo i limiti (tempo, memoria, output), senza isolamento di file e rete.'
      : 'Su macOS il laboratorio li isola: niente rete, scrivono solo nella loro cartella temporanea (cancellata alla fine) e non leggono i tuoi documenti.'}</li>
    <li>Esegui solo codice che capisci, anche quello proposto dal tutor: niente parte da solo, serve Avvia.</li>
    <li>Limiti: ${S.settings?.code?.cpu_s || 10} s di calcolo, ${String(S.settings?.code?.input_min ?? 10).replace('.', ',')} minuti di attesa dell'input, ${String(S.settings?.code?.out_mb ?? 2).replace('.', ',')} MB di output, ${S.settings?.code?.mem_mb || 512} MB di memoria, un programma alla volta.</li>
    <li>Si eseguono solo da questo computer, non dal telefono o da un altro dispositivo. I programmi con finestre grafiche (SDL, tkinter…) non sono supportati.</li>
    <li>Tutti i dettagli nella guida: ${guidaA('avvertenze', 'Avvertenze, pagina #')}.</li></ul>`;
// la guida in PDF (static/docs; la sorgente HTML è accanto e il PDF si rigenera con strumenti/crea-guida-codice.py, che
// controlla anche questi numeri di pagina). Nel pannello del tutor si apre qui accanto (viewer.js), altrove in una scheda
export const GUIDA = '/docs/guida-laboratorio-codice.pdf';
const GUIDA_PAG = { come: 1, avvertenze: 3, installare: 6, mac: 6, windows: 6, linux: 8, octave: 8, primi: 9, problemi: 11 };
export const guidaDoc = c => ({ id: 'guida-codice', title: 'Guida al laboratorio codice', filename: 'guida-laboratorio-codice.pdf', src: GUIDA, course_id: c.id });
const guidaA = (k, testo) => `<a href="${GUIDA}#page=${GUIDA_PAG[k]}" target="_blank" rel="noopener" data-code-guida="${GUIDA_PAG[k]}" title="Guida al laboratorio codice, pagina ${GUIDA_PAG[k]}">${testo.replace('#', GUIDA_PAG[k])}</a>`;
function guidaRiga(form) {
  return `<div class="cg-row"><i class="cg-ic">${I.fileText}</i><span class="cg-t"><b>Guida al laboratorio codice</b><small>Come funziona, avvertenze, installare i compilatori · PDF</small></span>
      <span class="cg-b"><a class="btn ghost sm" href="${GUIDA}" target="_blank" rel="noopener" ${form ? 'title="Apri la guida in una nuova scheda"' : 'data-code-guida="0" title="Leggila qui accanto (⌘-clic: in una nuova scheda)"'}>${I.eye}<span>Apri</span></a><a class="btn ghost sm" href="${GUIDA}" download="Guida al laboratorio codice.pdf" title="Scarica la guida in PDF">${I.download}<span>Scarica</span></a></span></div>`;
}
const OS_PAG = { Darwin: 'mac', Windows: 'windows', Linux: 'linux' };
// il compilatore trovato (il server lo cerca all'avvio; mentre cerca, la pagina chiede di nuovo)
function compilatoreHTML() {
  if (!qui()) return '<span class="code-stato">C e C++ si eseguono solo dal computer dove gira la Life SuiteU</span>';
  const s = S.server?.code;
  if (!s) return '<span class="code-stato">Cerco il compilatore C e C++…</span>';
  const x = s.c || s.cpp, os = OS_PAG[s.os] || 'installare';
  if (!x) return `<span class="code-stato ko">Nessun compilatore C o C++ trovato su questo computer: ${guidaA(os, 'come installarlo, guida a pagina #')} · <button type="button" class="linkish" data-code-recheck title="Cerca di nuovo i compilatori, dopo averne installato uno">Controlla di nuovo</button></span>`;
  return `<span class="code-stato ok" title="${s.sandbox ? 'I programmi girano dentro sandbox-exec: niente rete, scrittura solo nella loro cartella, nessuna lettura dei tuoi documenti' : s.job ? 'Windows: limiti di memoria, calcolo e processi (Job Object), ma nessun isolamento di file e rete' : 'Su questo sistema valgono i limiti, senza isolamento in più'}">${esc(x.nome)} trovato ✓${s.sandbox ? ' · isolamento macOS attivo' : s.job ? ' · limiti di Windows (senza isolamento)' : ''}${x.sanitizer ? '' : ` · senza Modalità studio (${guidaA(os, 'guida, pagina #')})`}</span>`;
}
// «Controlla di nuovo» (dopo aver installato un compilatore): il server rifà la ricerca, qualche secondo
let ricerca = null;
function ricontrolla() {
  if (ricerca) return;
  const metti = h => document.querySelectorAll('.code-stato').forEach(el => { el.outerHTML = h; });
  metti('<span class="code-stato">Cerco di nuovo il compilatore C e C++… (qualche secondo)</span>');
  ricerca = fetch('/api/code/status?refresh=1', { credentials: 'same-origin' }).then(r => { if (!r.ok) throw new Error(); return r.json(); })
    .then(s => { if (S.server) S.server.code = s; })
    .catch(() => toast('Non sono riuscito a controllare: riprova', 'err'))
    .finally(() => { ricerca = null; metti(compilatoreHTML()); tuttiBottoni(); });
}
document.addEventListener('click', e => { if (e.target.closest?.('[data-code-recheck]')) ricontrolla(); });
let cercaStato = null;
function aggiornaStato() {
  if (S.server?.code || !qui() || cercaStato) return;
  // (un server non ancora riavviato non conosce la rotta: lo stato resta «Cerco…», non «nessun compilatore»)
  cercaStato = fetch('/api/code/status', { credentials: 'same-origin' }).then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(s => {
    if (S.server) S.server.code = s;
    document.querySelectorAll('.code-stato').forEach(el => { el.outerHTML = compilatoreHTML(); });
  }).catch(() => { }).finally(() => { cercaStato = null; });
}
export function bindCodeForm(form) {
  const on = form.code_on;
  if (!on) return;
  aggiornaStato();
  on.addEventListener('change', () => {
    form.querySelector('.lab-card.code').classList.toggle('on', on.checked);
    [...CODE_OPTS.map(([k]) => k), 'avvertenze'].forEach(k => { form['code_' + k].disabled = !on.checked || on.disabled; });
  });
  CODE_OPTS.forEach(([k]) => form['code_' + k].addEventListener('change', e => {
    if (!CODE_OPTS.some(([x]) => form['code_' + x].checked)) { e.target.checked = true; toast(NO_LANG, 'err'); }
  }));
}
// attivarlo qui lo accende; se era già attivato resta acceso o spento come l'hai lasciato nel tutor
// (mai attivato e lasciato spento: non si scrive niente, l'esame resta identico a prima)
export function codeFormValue(form, c) {
  if (!form.code_on || form.code_on.disabled) return undefined;
  const prev = codeCfg(c), ab = form.code_on.checked;
  if (!ab && !prev.abilitato && !c?.features?.codice) return undefined;
  const cfg = { ...prev, abilitato: ab, on: ab && (prev.abilitato ? prev.on : true) };
  CODE_OPTS.forEach(([k]) => { cfg[k] = form['code_' + k].checked; });
  cfg.avvertenze = form.code_avvertenze.checked;
  return cfg;
}

// ---------------------------------------------------------------- nel pannello del tutor
export function codeCardHTML(c, f) {
  return `<div class="lab-card code ${f.on ? 'on' : ''}">
      <label class="switch lab-sw"><span class="lab-sw-t"><i class="lab-ic code">${I.code}</i><span><b>Laboratorio codice</b>
        <small>${f.on ? `Ottimizzato per l'esame di ${esc(c.name)}` : 'Spento: riaccendilo da qui quando ti serve'}</small></span></span>
        <input type="checkbox" data-codeset="on" ${f.on ? 'checked' : ''}></label>
      ${f.on ? `<div class="lab-opts">${CODE_OPTS.map(([k, l]) => `<label class="lab-ck"><input type="checkbox" data-codeset="${k}" ${f[k] ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
      <div class="lab-exrow"><button type="button" class="linkish" data-code-open title="L'editor e la console (a tutto schermo se qui non c'è spazio)">Apri l'editor</button></div>${programmiHTML(c)}
      <div class="code-guida">${guidaRiga(false)}
      ${f.cpp ? `<div class="code-cpp">
        <details class="code-avv ${f.avvertenze ? 'ok' : ''}" ${f.avvertenze ? '' : 'open'}><summary>${f.avvertenze ? 'Avvertenze per C e C++ lette ✓' : 'Avvertenze per C e C++'}</summary>${AVVERTENZE()}</details>
        <label class="lab-ck"><input type="checkbox" data-codeset="avvertenze" ${f.avvertenze ? 'checked' : ''}><span>Ho letto le avvertenze</span></label>
        ${winRiga()}<div class="code-info">${compilatoreHTML()}${qui() ? `<label class="code-lim">Limite di calcolo <select class="in" data-code-cpu title="Tempo massimo di CPU di un programma C o C++ (l'attesa dell'input non conta)">${[5, 10, 30, 60].map(v => `<option value="${v}" ${v === (S.settings?.code?.cpu_s || 10) ? 'selected' : ''}>${v} s</option>`).join('')}</select></label>` : ''}</div>
      </div>` : ''}</div>` : ''}
    </div>`;
}
// una spunta del riquadro nel tutor: salva subito (il laboratorio al centro si ridisegna da solo)
export async function onCodeSet(c, input) {
  const k = input.dataset.codeset, cfg = { ...codeCfg(c), [k]: input.checked };
  if (!CODE_OPTS.some(([x]) => cfg[x])) { input.checked = true; return toast(NO_LANG, 'err'); }
  try {
    await db.set('courses', c.id, { features: { ...(c.features || {}), codice: cfg } });
    LABS.get(c.id)?.bottoni();   // Avvia segue subito (anche se la pagina aspetta a ridisegnarsi mentre scrivi nell'editor)
  } catch (e) { input.checked = !input.checked; toast(e.message, 'err'); }
}

// ---------------------------------------------------------------- il laboratorio al centro
// due pannelli come gli altri laboratori: l'editor sopra e la console sotto, con la maniglia in mezzo. Dentro, i
// segnaposto (data-code-slot) che ricevono l'editor e la console dell'esame
const paneHTML = (k, ic, title, size) => `<div class="lab-pane" data-lab-pane="${k}">
      <div class="lab-h"><h4><i class="code">${ic}</i>${title}</h4><span class="lab-tools" data-code-slot="${k}-tools"></span>${sizeBtnHTML(size)}</div>
      <div class="lab-body" data-code-slot="${k}"><div class="lab-empty code-wait">Preparo l'editor…</div></div></div>`;
// Windows: il promemoria che C e C++ non sono isolati (il consenso si dà in Impostazioni → Laboratorio codice)
const winChip = () => S.server?.sistema === 'Windows' ? ` <span class="code-winb" title="Su Windows i programmi C e C++ possono leggere i tuoi file e usare la rete: esegui solo codice che capisci">C/C++ senza isolamento</span>` : '';
const winRiga = () => S.server?.sistema === 'Windows' ? `<div class="code-winb riga">Windows: i programmi C e C++ <b>non sono isolati</b>: possono leggere i tuoi file e usare la rete. Esegui solo codice che capisci.${S.settings?.codice_windows?.ok ? '' : ' <b>Sono spenti</b>: accendili in Impostazioni → Laboratorio codice.'}</div>` : '';
const duoHTML = () => `${paneHTML('ed', I.code, 'Editor' + winChip(), '2d')}
    ${splitHTML()}
    ${paneHTML('con', I.terminal, 'Console', '3d')}`;
export function codeStageHTML(c, f, { labs = [], nascosto = false } = {}) {
  return `<section class="lab-stage" data-lab="code" aria-label="Laboratorio codice" data-lk="code|${c.id}|${+f.python}|${+f.cpp}|${+f.octave}|${lkLabs(labs)}"${nascosto ? ' hidden' : ''}>${vgripHTML()}
    ${labs.length > 1 ? selettoreHTML('code', labs) : ''}
    ${duoHTML()}
  </section>`;
}
const stage = () => document.querySelector('.lab-stage[data-lab="code"]');
const stageOn = () => { const s = stage(); return !!s && !s.hidden && getComputedStyle(s).display !== 'none'; };
let corso = null, finestra = null;   // l'esame del tutor aperto; la finestra a tutto schermo, se c'è

// da studio.render(), con il laboratorio nuovo o quello di prima rimesso al suo posto
export function codeMount(c) {
  const st = stage();
  corso = c.id;
  aggiornaStato();
  applySplit(st); applyChat(st?.closest('.tutor'));
  if (finestra) return;   // il laboratorio è nella finestra: torna al centro quando la chiudi
  if (stageOn()) monta(st, c.id);
  else if (st) attendi.observe(st);
}
// il laboratorio compare (finestra allargata, selettore): solo allora si carica CodeMirror
const attendi = new ResizeObserver(es => es.forEach(e => {
  if (e.contentRect.width > 0 && stageOn() && e.target === stage() && !finestra && corso) { attendi.unobserve(e.target); monta(e.target, corso); }
}));
document.addEventListener('ls:labshow', e => { if (e.detail.which === 'code' && stageOn() && !finestra && corso) monta(stage(), corso); });

// dal link «Apri l'editor» del pannello: con lo spazio, il laboratorio al centro; altrimenti la finestra a tutto schermo
export async function apriCodice(c) {
  if (!c) return;
  corso = c.id;
  const st = stage();
  if (st && st.hidden) mostraLab('code', c.id);
  if (st && stageOn()) { const L = await monta(st, c.id); L?.ed.focus(); return; }
  if (finestra) return;
  const md = modal({
    title: `Laboratorio codice <small class="code-mt">${esc(c.name)}</small>`, wide: true,
    body: `<div class="code-modal"><div class="code-duo">${duoHTML()}</div></div>`,
    onClose: () => {
      finestra = null;
      const s = stage();
      if (s && stageOn()) monta(s, c.id); else if (s) attendi.observe(s);
    },
  });
  md.el.classList.add('code-full');
  // Esc nell'editor (cerca e sostituisci) o nella console non chiude la finestra
  md.el.addEventListener('keydown', e => { if (e.key === 'Escape' && e.target.closest?.('.cm-editor, .kc')) e.stopPropagation(); });
  finestra = md;
  const duo = md.el.querySelector('.code-duo');
  applySplit(duo);
  const L = await monta(md.el.querySelector('.code-modal'), c.id);
  L?.ed.focus();
}

// ---------------------------------------------------------------- i linguaggi
const LINGUE = {
  python: { nome: 'Python', main: 'main.py', ext: ['py', 'txt', 'csv', 'dat', 'json'], nuovo: 'modulo.py' },
  c: { nome: 'C', main: 'main.c', ext: ['c', 'h', 'txt', 'csv', 'dat'], nuovo: 'lista.h', std: ['c99', 'c11', 'c17', 'c23'], def: 'c17' },
  cpp: { nome: 'C++', main: 'main.cpp', ext: ['cpp', 'cc', 'cxx', 'hpp', 'hh', 'h', 'txt', 'csv', 'dat'], nuovo: 'lista.hpp', std: ['c++11', 'c++14', 'c++17', 'c++20', 'c++23'], def: 'c++20' },
};
const STD_NOME = s => s.toUpperCase();
const ESEMPI = {
  python: `# Premi Avvia (o Ctrl+Invio): quando il programma chiede un valore, scrivilo nella console qui sotto.
nome = input("Come ti chiami? ")
anni = int(input("Quanti anni hai? "))
print(f"Ciao {nome}! Tra 10 anni ne avrai {anni + 10}.")
`,
  c: `#include <stdio.h>

int main(void) {
    char nome[50];
    int anni;
    printf("Come ti chiami? ");
    scanf("%49s", nome);
    printf("Quanti anni hai? ");
    scanf("%d", &anni);
    printf("Ciao %s! Tra 10 anni ne avrai %d.\\n", nome, anni + 10);
    return 0;
}
`,
  cpp: `#include <iostream>
#include <string>

int main() {
    std::string nome;
    int anni;
    std::cout << "Come ti chiami? ";
    std::cin >> nome;
    std::cout << "Quanti anni hai? ";
    std::cin >> anni;
    std::cout << "Ciao " << nome << "! Tra 10 anni ne avrai " << anni + 10 << ".\\n";
    return 0;
}
`,
};
// i linguaggi che l'esame ha acceso (nel menu: Python, C, C++)
const lingueDi = f => [...(f.python ? ['python'] : []), ...(f.cpp ? ['c', 'cpp'] : [])];
const extOf = n => (n.split('.').pop() || '').toLowerCase();
const NOME_OK = /^[\p{L}\p{N}_][\p{L}\p{N}_ .()-]{0,58}[\p{L}\p{N}_)]$/u;

// ---------------------------------------------------------------- lo spazio di lavoro (un progetto per linguaggio)
const KEY = cid => 'ls-code:' + cid;
const nuovoProg = l => ({ files: [{ name: LINGUE[l].main, text: ESEMPI[l] }], active: LINGUE[l].main, std: LINGUE[l].def || null, studio: false, link: null });
function leggiWs(cid) {
  let w = null;
  try { w = JSON.parse(localStorage.getItem(KEY(cid))); } catch { }
  if (!w || typeof w !== 'object') w = {};
  const progs = {};
  for (const l of Object.keys(LINGUE)) {
    const p = w.progs?.[l];
    const files = Array.isArray(p?.files) ? p.files.filter(f => f && typeof f.name === 'string' && NOME_OK.test(f.name) && typeof f.text === 'string') : [];
    progs[l] = files.length ? { ...nuovoProg(l), ...p, files, active: files.some(f => f.name === p.active) ? p.active : files[0].name } : nuovoProg(l);
    if (LINGUE[l].std && !LINGUE[l].std.includes(progs[l].std)) progs[l].std = LINGUE[l].def;
  }
  return { lang: w.lang, prep: w.prep && typeof w.prep === 'object' ? w.prep : {}, prepOn: !!w.prepOn, progs };
}

// ---------------------------------------------------------------- il laboratorio di un esame
const LABS = new Map();   // id dell'esame → laboratorio
let edMod = null, conMod = null;
const carica = () => Promise.all([
  edMod || (edMod = import('./codeedit.js').catch(e => { edMod = null; throw e; })),
  conMod || (conMod = import('./codecon.js').catch(e => { conMod = null; throw e; })),
]);
let attivo = null;   // il laboratorio a schermo adesso (riceve modifiche, Ctrl+Invio)

async function monta(root, cid) {
  let L;
  try { L = await prepara(cid); }
  catch (err) {
    root.querySelector('[data-code-slot="ed"]')?.replaceChildren(Object.assign(document.createElement('div'), { className: 'lab-empty', innerHTML: `<b>Editor non disponibile</b><span>${esc(err.message)}</span>` }));
    return null;
  }
  if (!root.isConnected) return null;
  const slot = k => root.querySelector(`[data-code-slot="${k}"]`);
  if (L.dove !== root || !L.edBox.isConnected) {
    slot('ed')?.replaceChildren(L.edBox); slot('ed-tools')?.replaceChildren(L.edTools);
    slot('con')?.replaceChildren(L.con.el); slot('con-tools')?.replaceChildren(L.conTools);
    L.dove = root;
    L.ed.view.requestMeasure();
  }
  L.aggiorna();
  attivo = L;
  const [m] = await carica();
  m.ON.change = st => attivo?.cambiato(st);
  m.ON.run = () => attivo?.avvia();
  m.ON.save = () => { if (attivo) salva(attivo); };
  if (L.ws.lang === 'python') py.prepara();   // Python si scalda in sottofondo: il primo Avvia è più svelto
  return L;
}

async function prepara(cid) {
  if (LABS.has(cid)) return LABS.get(cid);
  const [E, C] = await carica();
  if (LABS.has(cid)) return LABS.get(cid);
  const ws = leggiWs(cid), stati = new Map();
  const L = { cid, ws, dove: null, E };
  const cfg = () => codeCfg(S.courses.find(c => c.id === cid));
  const prog = () => ws.progs[ws.lang];
  if (!lingueDi(cfg()).includes(ws.lang)) ws.lang = lingueDi(cfg())[0] || 'python';
  let salvaT = 0;
  const salvaWs = () => { clearTimeout(salvaT); salvaT = setTimeout(() => { try { localStorage.setItem(KEY(cid), JSON.stringify(ws)); } catch { } }, 500); };

  // --- l'editor e le schede dei file
  L.edBox = document.createElement('div');
  L.edBox.className = 'ce';
  L.edBox.innerHTML = '<div class="ce-tabs" role="tablist" aria-label="File del progetto"></div><div class="ce-cm"></div>';
  const tabs = L.edBox.querySelector('.ce-tabs');
  L.ed = E.creaEditor(L.edBox.querySelector('.ce-cm'));
  const chiave = n => `${ws.lang}|${n}`;
  const stato = f => stati.get(chiave(f.name)) || (stati.set(chiave(f.name), E.statoFile(f.text, f.name, ws.lang)), stati.get(chiave(f.name)));
  const fileAttivo = () => prog().files.find(f => f.name === prog().active) || prog().files[0];
  const apriFile = name => {
    stati.set(chiave(prog().active), L.ed.state);
    prog().active = name;
    L.ed.setState(stato(fileAttivo()));
    disegnaSchede(); salvaWs();
  };
  let segnaT = 0;
  L.cambiato = st => {
    const f = fileAttivo();
    if (!f) return;
    f.text = st.doc.toString();
    stati.set(chiave(f.name), st);
    salvaWs();
    clearTimeout(segnaT); segnaT = setTimeout(() => L.segna(), 300);
  };
  const disegnaSchede = () => {
    const p = prog(), solo = p.files.length === 1;
    tabs.innerHTML = p.files.map(f => `<span class="ce-tab ${f.name === p.active ? 'on' : ''}" role="presentation"><button type="button" role="tab" class="ce-tn" data-f="${esc(f.name)}" aria-selected="${f.name === p.active}" title="${f.name === p.active ? 'Doppio clic per rinominare' : 'Apri ' + esc(f.name)}">${esc(f.name)}</button>${solo ? '' : `<button type="button" class="ce-tx" data-x="${esc(f.name)}" title="Chiudi ${esc(f.name)}" aria-label="Chiudi ${esc(f.name)}">${I.x}</button>`}</span>`).join('')
      + `<button type="button" class="ce-new" title="Nuovo file" aria-label="Nuovo file">${I.plus}</button>`;
    // la scheda aperta resta in vista quando le schede sono più larghe del riquadro
    const on = tabs.querySelector('.ce-tab.on');
    if (on && tabs.scrollWidth > tabs.clientWidth) {
      if (on.offsetLeft < tabs.scrollLeft) tabs.scrollLeft = on.offsetLeft - 8;
      else if (on.offsetLeft + on.offsetWidth > tabs.scrollLeft + tabs.clientWidth) tabs.scrollLeft = on.offsetLeft + on.offsetWidth - tabs.clientWidth + 8;
    }
  };
  const nomeValido = (n, vecchio) => {
    const l = LINGUE[ws.lang];
    if (!NOME_OK.test(n)) return 'Usa lettere, numeri, spazi e _ - . ( ) (al massimo 60 caratteri)';
    if (!l.ext.includes(extOf(n))) return `In un progetto ${l.nome} i file finiscono con ${l.ext.map(e => '.' + e).join(' ')}`;
    if (n !== vecchio && prog().files.some(f => f.name.toLowerCase() === n.toLowerCase())) return `C'è già un file «${n}»`;
    return '';
  };
  // doppio clic sul nome (o un file nuovo): il nome diventa un campo
  const rinomina = (name, nuovo = false) => {
    const b = tabs.querySelector(`.ce-tn[data-f="${CSS.escape(name)}"]`);
    if (!b) return;
    const inp = document.createElement('input');
    inp.className = 'ce-ren'; inp.value = name; inp.setAttribute('aria-label', 'Nome del file'); inp.spellcheck = false;
    b.replaceWith(inp);
    inp.focus(); inp.setSelectionRange(0, name.lastIndexOf('.') > 0 ? name.lastIndexOf('.') : name.length);
    let fatto = false;
    const fine = ok => {
      if (fatto) return;
      const n = inp.value.trim();
      if (ok && n !== name) {
        const err = nomeValido(n, name);
        if (err) { toast(err, 'err'); inp.focus(); return; }
        fatto = true;
        const f = prog().files.find(x => x.name === name), st = stati.get(chiave(name)) || L.ed.state;
        stati.delete(chiave(name));
        f.name = n;
        // stesso tipo di file: si tiene anche annulla e ripeti; tipo diverso: lo stato si rifà con i colori giusti
        stati.set(chiave(n), E.lingua(n) === E.lingua(name) ? st : E.statoFile(st.doc.toString(), n, ws.lang));
        if (prog().active === name) { prog().active = n; L.ed.setState(stati.get(chiave(n))); }
        const ln = prog().link;
        if (ln?.mats[name]) { ln.mats[n] = ln.mats[name]; delete ln.mats[name]; delete ln.saved[name]; }
        salvaWs(); L.segna();
      }
      fatto = true;
      disegnaSchede();
      if (!ok && nuovo) chiudiFile(name, { silenzioso: true });
      L.ed.focus();
    };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); fine(true); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fine(false); } });
    inp.addEventListener('blur', () => fine(true));
  };
  const chiudiFile = (name, { silenzioso = false } = {}) => {
    const p = prog(), i = p.files.findIndex(f => f.name === name);
    if (i < 0 || p.files.length === 1) return;
    const f = p.files[i], st = name === p.active ? L.ed.state : stati.get(chiave(name)), lang = ws.lang;
    p.files.splice(i, 1);
    stati.delete(chiave(name));
    if (p.active === name) { p.active = p.files[Math.max(0, i - 1)].name; L.ed.setState(stato(fileAttivo())); }
    disegnaSchede(); salvaWs(); L.segna();
    if (!silenzioso && f.text.trim()) toast(`File «${name}» chiuso`, '', {
      action: 'Annulla', onAction: () => {
        const q = ws.progs[lang];
        if (q.files.some(x => x.name === f.name)) return;
        q.files.splice(Math.min(i, q.files.length), 0, f);
        if (st) stati.set(`${lang}|${f.name}`, st);
        if (ws.lang === lang) apriFile(f.name); else salvaWs();
      },
    });
  };
  tabs.addEventListener('click', e => {
    const x = e.target.closest('.ce-tx'); if (x) return chiudiFile(x.dataset.x);
    const t = e.target.closest('.ce-tn'); if (t && t.dataset.f !== prog().active) return apriFile(t.dataset.f);
    if (e.target.closest('.ce-new')) {
      const l = LINGUE[ws.lang], [b, ext] = [l.nuovo.replace(/\.[^.]+$/, ''), extOf(l.nuovo)];
      let n = l.nuovo, k = 2;
      while (prog().files.some(f => f.name.toLowerCase() === n.toLowerCase())) n = `${b}${k++}.${ext}`;
      stati.set(chiave(prog().active), L.ed.state);
      prog().files.push({ name: n, text: '' });
      prog().active = n;
      L.ed.setState(stato(fileAttivo()));
      disegnaSchede(); salvaWs();
      rinomina(n, true);
    }
  });
  tabs.addEventListener('dblclick', e => { const t = e.target.closest('.ce-tn'); if (t) rinomina(t.dataset.f); });

  // --- la barra dell'editor: linguaggio, standard, modalità studio, Avvia e Ferma
  L.edTools = document.createElement('span');
  L.edTools.className = 'ce-tools';
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  L.edTools.innerHTML = `<select class="in ce-lang" aria-label="Linguaggio" title="Linguaggio"></select>
    <select class="in ce-std" aria-label="Standard del linguaggio" title="Standard del linguaggio"></select>
    <label class="ce-studio" title="Modalità studio: il programma controlla gli errori di memoria e i comportamenti non definiti (più lento)"><input type="checkbox"><span>Studio</span></label>
    <span class="ce-files"><button type="button" class="icon-btn xs ce-save" aria-label="Salva nei materiali">${I.save}</button><button type="button" class="icon-btn xs ce-saveas" title="Salva come nuovo programma" aria-label="Salva come nuovo programma" hidden>${I.copy}</button><button type="button" class="icon-btn xs ce-progs" title="I miei programmi" aria-label="I miei programmi">${I.folder}</button></span>
    <button type="button" class="btn accent sm ce-run" title="Avvia (${mac ? '⌘' : 'Ctrl'}+Invio)">${I.playFill}<span>Avvia</span></button>
    <button type="button" class="icon-btn xs ce-stop" title="Ferma" aria-label="Ferma" disabled>${I.stop}</button>`;
  const selLang = L.edTools.querySelector('.ce-lang'), selStd = L.edTools.querySelector('.ce-std');
  const studio = L.edTools.querySelector('.ce-studio'), runB = L.edTools.querySelector('.ce-run'), stopB = L.edTools.querySelector('.ce-stop');
  selLang.addEventListener('change', () => {
    stati.set(chiave(prog().active), L.ed.state);
    ws.lang = selLang.value;
    L.ed.setState(stato(fileAttivo()));
    L.aggiorna(); salvaWs();
    if (ws.lang === 'python') py.prepara();
    L.ed.focus();
  });
  selStd.addEventListener('change', () => { prog().std = selStd.value; salvaWs(); });
  studio.querySelector('input').addEventListener('change', e => { prog().studio = e.target.checked; salvaWs(); });
  runB.addEventListener('click', () => L.avvia());
  const saveB = L.edTools.querySelector('.ce-save'), saveAsB = L.edTools.querySelector('.ce-saveas');
  saveB.addEventListener('click', () => salva(L));
  saveAsB.addEventListener('click', () => salva(L, { comeNuovo: true }));
  L.edTools.querySelector('.ce-progs').addEventListener('click', () => mieiProgrammi(S.courses.find(c => c.id === cid)));
  // il pulsante Salva dice se ci sono modifiche non ancora salvate nei materiali
  L.segna = () => {
    const ln = prog().link, sp = sporco(prog());
    saveB.classList.toggle('dirty', !!ln && sp);
    saveB.title = ln ? `${sp ? 'Salva le modifiche' : 'Salvato'} in «${ln.nome}» (${mac ? '⌘' : 'Ctrl'}+S)` : `Salva nei materiali (${mac ? '⌘' : 'Ctrl'}+S)`;
    saveAsB.hidden = !ln;
  };
  stopB.addEventListener('click', () => ferma(L));

  // --- la console
  L.con = C.creaConsole({
    files: () => prog().files.map(f => f.name),
    principale: () => principale(prog(), ws.lang),
    onRiga: s => mandaRiga(L, s),
    onFine: () => mandaFine(L),
    onVai: (file, riga, col) => { if (prog().files.some(f => f.name === file)) { if (file !== prog().active) apriFile(file); L.ed.vaiA(riga, col); } },
  });
  L.conTools = document.createElement('span');
  L.conTools.className = 'kc-tools';
  L.conTools.innerHTML = `<button type="button" class="btn ghost sm kc-explain" hidden title="Manda al tutor il codice e l'errore">${I.chat}<span>Spiega l'errore</span></button>
    <span class="kc-stato" data-s="pronto" role="status" aria-live="polite">Pronto</span>
    <button type="button" class="icon-btn xs kc-prepb" aria-pressed="false" title="Input preparato: i valori da dare al programma, scritti prima di avviarlo">${I.listCheck}</button>
    <button type="button" class="icon-btn xs kc-clear" title="Pulisci la console" aria-label="Pulisci la console">${I.trash}</button>`;
  L.statoEl = L.conTools.querySelector('.kc-stato');
  L.explainB = L.conTools.querySelector('.kc-explain');
  L.explainB.addEventListener('click', () => spiegaErrore(L));
  const prepB = L.conTools.querySelector('.kc-prepb');
  prepB.addEventListener('click', () => { ws.prepOn = !ws.prepOn; L.con.preparato.apri(ws.prepOn); prepB.setAttribute('aria-pressed', ws.prepOn); salvaWs(); });
  L.conTools.querySelector('.kc-clear').addEventListener('click', () => { if (!L.run) { L.con.pulisci(); L.ultimo = null; L.explainB.hidden = true; } });
  L.con.preparato.el.addEventListener('input', () => { ws.prep[ws.lang] = L.con.preparato.testo; salvaWs(); });

  // tutto quello che dipende dal linguaggio e dalle spunte dell'esame
  L.aggiorna = () => {
    const ln = lingueDi(cfg());
    if (!ln.includes(ws.lang)) ws.lang = ln[0] || 'python';
    selLang.innerHTML = ln.map(l => `<option value="${l}" ${l === ws.lang ? 'selected' : ''}>${LINGUE[l].nome}</option>`).join('');
    selLang.hidden = ln.length < 2;
    const l = LINGUE[ws.lang];
    selStd.hidden = !l.std; studio.hidden = !l.std;
    if (l.std) selStd.innerHTML = l.std.map(s => `<option value="${s}" ${s === prog().std ? 'selected' : ''}>${STD_NOME(s)}</option>`).join('');
    studio.querySelector('input').checked = !!prog().studio;
    if (L.ed.state.doc.toString() !== fileAttivo().text || !stati.has(chiave(prog().active))) L.ed.setState(stato(fileAttivo()));
    L.con.preparato.testo = ws.prep[ws.lang] || '';
    L.con.preparato.apri(ws.prepOn);
    prepB.setAttribute('aria-pressed', ws.prepOn);
    disegnaSchede();
    L.bottoni(); L.segna();
  };
  L.bottoni = () => {
    const r = !!L.run, srv = ws.lang !== 'python', remoto = srv && !qui(), noavv = srv && !cfg().avvertenze;
    runB.disabled = r || !!RUN || remoto; stopB.disabled = !r;
    runB.classList.toggle('bloccato', noavv && !remoto);
    selLang.disabled = r; selStd.disabled = r;
    runB.title = remoto ? 'C e C++ si eseguono solo dal computer dove gira la Life SuiteU (Python funziona anche da qui)'
      : noavv ? 'Prima spunta «Ho letto le avvertenze» nel riquadro del laboratorio' : RUN && !r ? 'Sta già girando un programma in un altro esame' : `Avvia (${mac ? '⌘' : 'Ctrl'}+Invio)`;
    // dal telefono o dalla rete: in console il perché, una volta per linguaggio
    if (remoto && !L.notaRemota?.[ws.lang]) { (L.notaRemota ||= {})[ws.lang] = true; L.con.sys('C e C++ si eseguono solo dal computer dove gira la Life SuiteU: da qui puoi scriverli e salvarli. Python invece gira anche qui.'); }
  };
  L.stato = (s, testo) => { L.statoEl.dataset.s = s; L.statoEl.textContent = testo; };
  L.prog = prog; L.fileAttivo = fileAttivo; L.stati = stati;
  L.avvia = () => avvia(L);
  L.salvaWs = salvaWs;
  L.cambiaLingua = l => { if (ws.lang === l || !lingueDi(cfg()).includes(l)) return; selLang.value = l; selLang.dispatchEvent(new Event('change')); };
  // un file rinominato da qui (il primo salvataggio di un programma di un file solo prende il nome del programma)
  L.rinominaFile = (name, n) => {
    const f = prog().files.find(x => x.name === name);
    if (!f || name === n) return;
    const st = name === prog().active ? L.ed.state : stati.get(chiave(name));
    stati.delete(chiave(name)); f.name = n;
    if (st) stati.set(chiave(n), E.lingua(n) === E.lingua(name) ? st : E.statoFile(st.doc.toString(), n, ws.lang));
    if (prog().active === name) { prog().active = n; L.ed.setState(stato(fileAttivo())); }
    disegnaSchede(); salvaWs();
  };
  // il testo dell'editor nel progetto (prima di salvare o allegare)
  L.sync = () => { const f = fileAttivo(); if (f) { f.text = L.ed.state.doc.toString(); stati.set(chiave(f.name), L.ed.state); } };
  // il progetto di quel linguaggio ha qualcosa che si perderebbe sostituendolo? (modifiche non salvate nei materiali, oppure
  // un programma tuo mai salvato e diverso dall'esempio)
  L.haModifiche = lang => {
    L.sync();
    const p = ws.progs[lang];
    if (!p) return false;
    if (p.link) return sporco(p);
    const base = nuovoProg(lang).files;
    return p.files.length !== base.length || p.files.some((f, i) => f.name !== base[i].name || f.text !== base[i].text);
  };
  // un progetto nuovo al posto di quello del linguaggio (un file dei materiali, un blocco della chat): torna il precedente
  L.carica = (lang, files, link, attivo) => {
    L.sync();
    const prima = ws.progs[lang], primaLang = ws.lang;
    for (const k of [...stati.keys()]) if (k.startsWith(lang + '|')) stati.delete(k);
    ws.progs[lang] = { ...nuovoProg(lang), std: prima?.std || LINGUE[lang].def || null, studio: !!prima?.studio, files, active: attivo && files.some(f => f.name === attivo) ? attivo : files[0].name, link };
    ws.lang = lang;
    L.ed.setState(stato(fileAttivo()));
    L.aggiorna(); salvaWs();
    if (lang === 'python') py.prepara();
    return () => {
      for (const k of [...stati.keys()]) if (k.startsWith(lang + '|')) stati.delete(k);
      ws.progs[lang] = prima; ws.lang = primaLang;
      L.ed.setState(stato(fileAttivo()));
      L.aggiorna(); salvaWs();
    };
  };
  // un file del progetto con un testo nuovo (un blocco della chat), come una modifica dell'editor: si annulla con ⌘Z
  L.scrivi = (name, text) => {
    L.sync();
    const p = prog();
    if (!p.files.some(f => f.name === name)) { p.files.push({ name, text: '' }); }
    apriFile(name);
    L.ed.view.dispatch({ changes: { from: 0, to: L.ed.state.doc.length, insert: text } });
  };

  L.ed.setState(stato(fileAttivo()));
  disegnaSchede();
  LABS.set(cid, L);
  return L;
}

// il file che parte: Python la scheda aperta se è un .py, altrimenti main.py
function principale(p, lang) {
  if (lang === 'python') {
    if (p.active.endsWith('.py')) return p.active;
    return p.files.find(f => f.name === 'main.py')?.name || p.files.find(f => f.name.endsWith('.py'))?.name || p.active;
  }
  return p.files.find(f => f.name === LINGUE[lang]?.main)?.name || p.active;
}

// ---------------------------------------------------------------- eseguire
// Un programma alla volta in tutta la pagina. RUN = { L, id, kind, waiting, prep, byte, … }
let RUN = null;
const MAX_OUT = 2 * 1024 * 1024;
const secondi = ms => (ms < 1000 ? `${(ms / 1000).toFixed(2).replace('.', ',')} s` : ms < 60000 ? `${(ms / 1000).toFixed(1).replace('.', ',')} s` : `${Math.floor(ms / 60000)} min ${Math.round(ms % 60000 / 1000)} s`);
const tuttiBottoni = () => LABS.forEach(L => L.bottoni());

async function avvia(L) {
  if (RUN) return toast(RUN.L === L ? 'Il programma sta già girando: fermalo prima di riavviarlo' : 'Sta già girando un programma in un altro esame', 'err');
  const lang = L.ws.lang, p = L.prog();
  L.stati.set(`${lang}|${p.active}`, L.ed.state);
  const files = p.files.map(f => ({ name: f.name, text: f.text }));
  if (lang !== 'python') {
    const c = S.courses.find(x => x.id === L.cid), f = codeCfg(c);
    if (!qui()) return toast('C e C++ si eseguono solo dal computer dove gira la Life SuiteU, non dal telefono o dalla rete. Python funziona anche da qui.', 'err', { ms: 7000 });
    if (!f.avvertenze) { avvisaAvvertenze(); return; }
    if (S.server?.sistema === 'Windows' && !S.settings?.codice_windows?.ok) {
      toast('Su Windows C e C++ sono spenti finché non li accendi una volta in Impostazioni → Laboratorio codice (i programmi non sono isolati: possono leggere i tuoi file e usare la rete).', 'err', { ms: 9000 });
      return;
    }
  }
  // gli errori della volta prima non valgono più
  L.ed.pulisci();
  for (const [k, st] of L.stati) if (k.startsWith(lang + '|') && k !== `${lang}|${p.active}`) L.stati.set(k, L.E.senzaErrori(st));
  if (lang !== 'python') return avviaSrv(L, files, lang, p);
  const main = principale(p, lang);
  // id: il canale dell'input, aperto dal server qui sotto (segreto: il Python isolato non può aprirne da solo, L1)
  RUN = { L, id: null, inCoda: [], kind: 'py', main, waiting: false, byte: 0, prep: L.con.preparato.aperto ? L.con.preparato.righe() : [], t0: performance.now() };
  L.run = RUN;
  tuttiBottoni();
  L.con.nuova(`▶ python ${main}`);
  L.explainB.hidden = true;
  L.con.input(true, { attesa: false });
  L.stato('carica', py.pronto ? 'In esecuzione' : 'Avvio Python…');
  const src = files.filter(f => f.name.endsWith('.py')).map(f => f.text).join('\n');
  const r = RUN, msg = { t: 'run', files, main, mpl: /\b(matplotlib|pylab)\b/.test(src) };
  api('code/stdin', { method: 'POST', body: {} }).then(({ id }) => {
    if (RUN !== r) return mandaAlCanale(id, { t: 'end' }).catch(() => { });   // fermato prima di partire
    r.id = id;
    for (const item of r.inCoda.splice(0)) inviaStdin(r, item);
    py.esegui({ ...msg, id });
  }, e => {
    if (RUN !== r) return;
    L.con.sys(`Non riesco ad avviare Python: ${e.message}`, 'ko');
    fine(r, { code: 1 });
  });
}

// una riga scritta nella console (o presa dall'input preparato) va al programma
const mandaAlCanale = (id, item) => fetch(`/api/code/stdin/${id}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(item) })
  .then(x => { if (!x.ok && x.status !== 404) throw new Error('errore ' + x.status); });
function inviaStdin(r, item) {
  if (!r.id) { if (item.t !== 'end') r.inCoda.push(item); return Promise.resolve(); }   // il canale si sta aprendo
  return mandaAlCanale(r.id, item).catch(e => r.L.con.sys(`Non riesco a mandare l'input al programma: ${e.message}`, 'ko'));
}
function mandaRiga(L, s, { preparato = false } = {}) {
  const r = RUN;
  if (!r || r.L !== L) return;
  L.con.eco(s, { preparato });
  if (r.kind === 'py') inviaStdin(r, { t: 'line', s });
  else srvPost(r, 'input', { t: 'line', s });
  r.waiting = false;
  L.con.input(true, { attesa: false });
  L.stato('esegue', 'In esecuzione');
}
function mandaFine(L) {
  const r = RUN;
  if (!r || r.L !== L) return;
  L.con.eco('', { fine: true });
  if (r.kind === 'py') inviaStdin(r, { t: 'eof' });
  else srvPost(r, 'input', { t: 'eof' });
}
function ferma(L, motivo = 'fermato') {
  const r = RUN;
  if (!r || (L && r.L !== L)) return;
  r.motivo = motivo;
  if (r.kind === 'py') {
    // aspetta l'input: Python riceve KeyboardInterrupt e chiude per bene; sta calcolando: il worker si chiude
    if (r.waiting) { inviaStdin(r, { t: 'stop' }); r.killT = setTimeout(() => py.uccidi(), 1500); }
    else py.uccidi();
  } else if (r.id) srvPost(r, 'stop', {});
  else r.ctrl.abort();   // ancora prima dell'avvio: chiudere la richiesta basta (il server chiude tutto)
}
function fine(r, d) {
  if (RUN !== r) return;
  clearTimeout(r.killT); clearInterval(r.pingT);
  RUN = null;
  const L = r.L, ms = d.ms ?? performance.now() - r.t0;
  L.run = null;
  if (d.tb) L.con.scrivi('err', d.tb);
  if (r.kind === 'srv') finaleSrv(r, d);
  else if (d.timeout) { L.con.sys('Nessun input per 10 minuti: il programma è stato fermato.', 'ko'); L.stato('ko', 'Fermato'); }
  else if (r.motivo === 'output') { L.con.sys('Troppo output (più di 2 MB): il programma è stato fermato.', 'ko'); L.stato('ko', 'Fermato'); }
  else if (d.stopped || r.motivo === 'fermato' && d.code === 130) { L.con.sys('Fermato.', 'ko'); L.stato('ko', 'Fermato'); }
  else if (d.code === 0) { L.con.sys(`Terminato · ${secondi(ms)}`, 'ok'); L.stato('ok', `Terminato · ${secondi(ms)}`); }
  else { L.con.sys(`Terminato con codice ${d.code} · ${secondi(ms)}`, 'ko'); L.stato('ko', `Errore · codice ${d.code}`); }
  L.con.input(false);
  L.ultimo = { code: d.code, fermato: !!(d.stopped || d.timeout || r.motivo === 'output' || ['fermato', 'occupato', 'errore', 'rete'].includes(d.motivo)), stato: L.statoEl.textContent };
  L.explainB.hidden = !(d.code !== 0 && !L.ultimo.fermato && codeHooks.invia);
  if (r.kind === 'py') inviaStdin(r, { t: 'end' }).catch(() => { });
  tuttiBottoni();
  // l'errore sotto la riga giusta: il punto più profondo del traceback che sta in un file del progetto
  if (d.tb) {
    const files = L.prog().files.map(f => f.name);
    const righe = d.tb.trim().split('\n'), msg = righe[righe.length - 1];
    let posto = null;
    for (const t of righe) { const m = /File "([^"]+)", line (\d+)/.exec(t); if (m && files.includes(m[1].split('/').pop())) posto = { file: m[1].split('/').pop(), riga: +m[2] }; }
    if (posto && posto.file === L.prog().active) L.ed.errori([{ riga: posto.riga, msg }]);
  }
}

// ---------------------------------------------------------------- C e C++ sul computer (coderun.py)
// lasci la pagina (chiusa, ricaricata, un altro indirizzo): il programma C o C++ in corso si ferma subito
addEventListener('pagehide', () => {
  const r = RUN;
  if (r?.kind === 'srv' && r.id) fetch(`/api/code/run/${r.id}/stop`, { method: 'POST', keepalive: true, credentials: 'same-origin', headers: H_CODE, body: '{}' }).catch(() => { });
});
// Compilazione ed esecuzione sul server, con l'output in streaming (come la chat). Solo da questo computer, con le
// avvertenze lette: il server controlla tutto di nuovo (indirizzo, pagina, esame, avvertenze).
const qui = () => !!S.server?.local;
const H_CODE = { 'Content-Type': 'application/json', 'X-LS-Code': '1' };
function srvPost(r, cosa, body) {
  return fetch(`/api/code/run/${r.id}/${cosa}`, { method: 'POST', credentials: 'same-origin', headers: H_CODE, body: JSON.stringify(body) })
    .then(x => { if (!x.ok && x.status !== 404) throw new Error('errore ' + x.status); })
    .catch(e => r.L.con.sys(`Non riesco a parlare con il programma: ${e.message}`, 'ko'));
}
function avvisaAvvertenze() {
  toast('Prima leggi le avvertenze e spunta «Ho letto le avvertenze» nel riquadro del laboratorio, nel pannello a destra.', 'err', { ms: 8000 });
  const ck = document.querySelector('.tutor-side [data-codeset="avvertenze"]');
  if (ck && !finestra) { ck.closest('.code-avv')?.classList.add('flash'); ck.scrollIntoView({ block: 'center', behavior: 'smooth' }); setTimeout(() => ck.closest('.code-avv')?.classList.remove('flash'), 1600); }
}
async function avviaSrv(L, files, lang, p) {
  const r = RUN = { L, kind: 'srv', id: null, waiting: false, byte: 0, cc: '', prep: L.con.preparato.aperto ? L.con.preparato.righe() : [], t0: performance.now(), ctrl: new AbortController() };
  L.run = r;
  tuttiBottoni();
  L.con.nuova(`▶ ${LINGUE[lang].nome} · compilo…`);
  L.explainB.hidden = true;
  L.con.input(false);
  L.stato('carica', 'Compilo…');
  let finito = false;
  try {
    const res = await fetch('/api/code/run', {
      method: 'POST', credentials: 'same-origin', headers: H_CODE, signal: r.ctrl.signal,
      body: JSON.stringify({ course_id: L.cid, lang, std: p.std, studio: !!p.studio, files }),
    });
    if (!res.ok) { let j = {}; try { j = await res.json(); } catch { } throw new Error(j.error || 'errore ' + res.status); }
    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = '';
    for (; ;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let k;
      while ((k = buf.indexOf('\n\n')) >= 0) {
        const riga = buf.slice(0, k); buf = buf.slice(k + 2);
        if (!riga.startsWith('data: ')) continue;   // «: .» = il battito del server
        const m = JSON.parse(riga.slice(6));
        if (m.t === 'exit') finito = true;
        srvMsg(r, m);
      }
    }
  } catch (err) {
    if (RUN === r && !finito) { if (err.name !== 'AbortError') L.con.sys(err.message, 'ko'); fine(r, { code: null, motivo: err.name === 'AbortError' ? 'fermato' : 'errore' }); }
  }
  if (RUN === r && !finito) fine(r, { code: null, motivo: 'rete' });
}
function srvMsg(r, m) {
  const L = r.L;
  if (m.t === 'start') {
    r.id = m.id;
    // un segno di vita ogni 5 s: se la pagina sparisce senza chiudere la connessione, il server chiude il programma
    r.pingT = setInterval(() => { if (RUN === r) srvPost(r, 'ping', {}); else clearInterval(r.pingT); }, 5000);
    L.con.nuova(`▶ ${m.cmd}`);
    if (m.job) L.con.sys('Windows: il programma ha limiti di memoria, calcolo e processi, ma non è isolato (può leggere i tuoi file e usare la rete).');
    if (m.studio) L.con.sys('Modalità studio: AddressSanitizer e UndefinedBehaviorSanitizer controllano la memoria e i comportamenti non definiti.');
    return;
  }
  if (m.t === 'cc') { r.cc += m.s; return L.con.scrivi('cc', m.s); }
  if (m.t === 'ccfatto') {
    segnaErrori(L, r.cc, true);
    if (m.ok) L.con.sys(`Compilato in ${secondi(m.ms)}${/warning:/.test(r.cc) ? ', con avvisi' : ''}.`);
    return;
  }
  if (m.t === 'run') { L.stato('esegue', 'In esecuzione'); L.con.input(true, { attesa: false }); return; }
  if (m.t === 'out' || m.t === 'err') { r.err = (r.err || '') + (m.t === 'err' ? m.s : ''); return L.con.scrivi(m.t, m.s); }
  // il programma non calcola e non scrive: di solito aspetta un input (o dorme)
  if (m.t === 'idle') {
    r.waiting = true;
    if (r.prep.length) return mandaRiga(L, r.prep.shift(), { preparato: true });
    L.con.input(true, { attesa: true });
    L.stato('attesa', 'In attesa (input?)');
    return;
  }
  if (m.t === 'busy') { r.waiting = false; L.con.input(true, { attesa: false }); L.stato('esegue', 'In esecuzione'); return; }
  if (m.t === 'exit') fine(r, m);
}
// gli errori del compilatore (e di AddressSanitizer) sotto le righe giuste, in tutti i file del progetto
function segnaErrori(L, testo, compilazione) {
  if (!edMod || !conMod) return;
  edMod.then(E => conMod.then(C => {
    const p = L.prog(), nomi = p.files.map(f => f.name), per = {};
    let aperto = null;   // durante l'esecuzione: l'errore di AddressSanitizer di cui si cerca la prima riga del progetto
    for (const riga of testo.split('\n')) {
      const pos = C.trovaPosto(riga, nomi, nomi[0]);
      if (compilazione) {
        if (!pos) continue;
        const tipo = /\bwarning:/.test(riga) ? false : /\berror:/.test(riga) ? true : null;
        if (tipo !== null) (per[pos.file] ||= []).push({ riga: pos.riga, col: pos.col, msg: riga.slice(pos.a).replace(/^:\s*/, '').trim() || riga.trim(), grave: tipo });
        continue;
      }
      // errori durante l'esecuzione: solo il punto dell'errore (non dove la memoria era stata allocata)
      const ub = /runtime error: (.*)/.exec(riga), as = /ERROR: AddressSanitizer: (\S+)/.exec(riga);
      if (ub && pos) (per[pos.file] ||= []).push({ riga: pos.riga, col: pos.col, msg: 'runtime error: ' + ub[1], grave: true });
      else if (as) aperto = as[1];
      else if (aperto && pos && /^\s*#\d+/.test(riga)) { (per[pos.file] ||= []).push({ riga: pos.riga, col: pos.col, msg: 'AddressSanitizer: ' + aperto, grave: true }); aperto = null; }
    }
    for (const f of p.files) {
      const lista = per[f.name] || [];
      if (f.name === p.active) L.ed.errori(lista);
      else { const k = `${L.ws.lang}|${f.name}`, st = L.stati.get(k); if (st) L.stati.set(k, E.conErrori(st, lista)); }
    }
  }));
}
const SEGNALI = { SIGSEGV: 'Segmentation fault: accesso a una zona di memoria non valida', SIGBUS: 'errore di bus: accesso a memoria non valido', SIGFPE: 'errore aritmetico (es. divisione intera per zero)', SIGABRT: 'il programma si è interrotto da solo (abort)', SIGILL: 'istruzione non valida' };
function finaleSrv(r, d) {
  const L = r.L, lim = d.lim || {}, cpu = d.cpu != null ? ` · CPU ${secondi(d.cpu * 1000)}` : '';
  const msg = {
    compilazione: ['Il programma non è stato compilato: correggi gli errori sopra (sono anche sottolineati nell\'editor).', 'Errori di compilazione'],
    'compilazione-lenta': ['La compilazione ci sta mettendo troppo (più di 30 s): fermata.', 'Fermato'],
    compilatore: [d.msg || 'Non trovo un compilatore su questo computer.', 'Nessun compilatore'],
    cpu: [`Superato il limite di ${lim.cpu_s || 10} s di calcolo (CPU): il programma è stato fermato. Forse un ciclo che non finisce?`, 'Limite di tempo'],
    attesa: [`Nessun input per ${String(lim.input_min ?? 10).replace('.', ',')} minuti: il programma è stato fermato.`, 'Fermato'],
    output: [`Troppo output (più di ${String(lim.out_mb ?? 2).replace('.', ',')} MB): il programma è stato fermato.`, 'Fermato'],
    memoria: [`Troppa memoria (più di ${lim.mem_mb || 512} MB, contando tutti i suoi processi): il programma è stato fermato.`, 'Fermato'],
    disco: ['Il programma ha scritto troppi file (più di 200 MB o 2000 file nella sua cartella): è stato fermato.', 'Fermato'],
    tempo: ['Il programma gira da più di 30 minuti: fermato.', 'Fermato'],
    fermato: ['Fermato.', 'Fermato'],
    occupato: ["C'è già un programma in esecuzione: fermalo prima di avviarne un altro.", 'Occupato'],
    errore: [d.msg ? 'Errore del laboratorio: ' + d.msg : "Il collegamento con il programma si è interrotto.", 'Errore'],
    rete: ["Il collegamento con la Life SuiteU si è interrotto: il programma è stato fermato.", 'Interrotto'],
    pagina: ['La pagina non dava più segni di vita: il programma è stato fermato.', 'Fermato'],
  }[d.motivo];
  if (msg) { L.con.sys(msg[0], 'ko'); L.stato('ko', msg[1]); }
  else if (d.codice_win) { L.con.sys(`Terminato dall'errore di Windows ${d.codice_win}${d.nota ? ': ' + d.nota : ''}${cpu}`, 'ko'); L.stato('ko', d.segnale || 'Errore ' + d.codice_win); }
  else if (d.segnale) { L.con.sys(`Terminato dal segnale ${d.segnale}${SEGNALI[d.segnale] ? ': ' + SEGNALI[d.segnale] : ''}${cpu}`, 'ko'); L.stato('ko', d.segnale); }
  else if (d.code === 0) { L.con.sys(`Terminato${cpu}`, 'ok'); L.stato('ok', `Terminato${cpu}`); }
  else { L.con.sys(`Terminato con codice ${d.code}${cpu}`, 'ko'); L.stato('ko', `Errore · codice ${d.code}`); }
  if (r.err && /AddressSanitizer|runtime error/.test(r.err)) segnaErrori(L, r.err, false);
}

// ---------------------------------------------------------------- Python nel browser (pyworker.js)
// Python non gira in un worker di questa pagina ma in un iframe isolato (static/pysandbox.html: origine opaca, niente
// cookie, rete limitata ai file di Pyodide), che a sua volta avvia il worker (L1). Qui un oggetto che si usa come un
// Worker: postMessage, onmessage, onerror, terminate (= togliere l'iframe, e il worker muore con lui). L'iframe sta in
// body, fuori da #view, così i ridisegni della pagina non lo toccano.
const PY_MSG = new Set(['ready', 'bootfail', 'status', 'out', 'err', 'sys', 'input', 'got', 'img', 'done']);
// dall'iframe arriva solo quello che ci aspettiamo, con i tipi giusti: il programma Python non deve poter mandare altro
function pulisciMsg(m) {
  if (!m || typeof m !== 'object' || !PY_MSG.has(m.t)) return null;
  const str = v => typeof v === 'string' ? v : '';
  const num = v => typeof v === 'number' && Number.isFinite(v) ? v : 0;
  switch (m.t) {
    case 'out': case 'err': case 'sys': case 'bootfail': return { t: m.t, s: str(m.s) };
    case 'status': return { t: 'status', s: str(m.s), what: str(m.what).slice(0, 80) };
    case 'img': return { t: 'img', png: str(m.png) };
    case 'ready': return { t: 'ready', version: str(m.version) };
    case 'got': return { t: 'got', eof: !!m.eof };
    case 'done': return { t: 'done', code: num(m.code), tb: str(m.tb), ms: num(m.ms), stopped: !!m.stopped, timeout: !!m.timeout };
    default: return { t: m.t };
  }
}
function sandboxPython() {
  const fr = document.createElement('iframe');
  fr.className = 'py-sandbox';
  fr.hidden = true;
  fr.tabIndex = -1;
  fr.setAttribute('aria-hidden', 'true');
  fr.setAttribute('sandbox', 'allow-scripts');   // MAI allow-same-origin: è l'isolamento
  fr.src = '/pysandbox.html';
  const ch = new MessageChannel();
  let coda = [];
  const w = {
    onmessage: null, onerror: null,
    postMessage(m) { if (coda) coda.push(m); else ch.port1.postMessage(m); },
    terminate() { coda = []; try { ch.port1.close(); } catch { } fr.remove(); },
  };
  ch.port1.onmessage = e => {
    if (e.data?.t === 'sandbox') { const q = coda || []; coda = null; for (const m of q) ch.port1.postMessage(m); return; }
    if (e.data?.t === 'werr') return w.onerror?.({ message: typeof e.data.s === 'string' ? e.data.s : '' });
    const m = pulisciMsg(e.data);
    if (m) w.onmessage?.({ data: m });
  };
  fr.addEventListener('load', () => fr.contentWindow?.postMessage({ t: 'ls-port' }, '*', [ch.port2]), { once: true });
  document.body.append(fr);
  return w;
}
const py = {
  w: null, pronto: false,
  worker() {
    if (this.w) return this.w;
    const w = this.w = sandboxPython();
    // i messaggi rimasti in coda da un worker già chiuso (Ferma) non devono finire nell'esecuzione dopo
    w.onmessage = e => { if (w === this.w) this.msg(e.data); };
    w.onerror = e => {
      e.preventDefault?.();
      if (w !== this.w) return;
      if (RUN?.kind === 'py') { RUN.L.con.sys('Python si è interrotto: ' + (e.message || 'errore del worker'), 'ko'); fine(RUN, { code: 1 }); }
      w.terminate(); this.w = null; this.pronto = false;
    };
    return w;
  },
  prepara() { if (!this.w) this.worker().postMessage({ t: 'boot' }); },
  esegui(m) { this.worker().postMessage(m); },
  uccidi() {
    const w = this.w;
    this.w = null; this.pronto = false;
    if (w) { w.onmessage = w.onerror = null; w.terminate(); }
    if (RUN?.kind === 'py') fine(RUN, { code: 130, stopped: true });
    setTimeout(() => this.prepara(), 50);   // un Python nuovo, pronto per la prossima volta
  },
  msg(m) {
    const r = RUN?.kind === 'py' ? RUN : null, L = r?.L;
    if (m.t === 'ready') { this.pronto = true; return; }
    if (m.t === 'bootfail') { this.w?.terminate(); this.w = null; if (r) { L.con.sys('Non riesco ad avviare Python: ' + m.s, 'ko'); fine(r, { code: 1 }); } return; }
    if (!r) return;
    if (m.t === 'status') { if (m.s === 'pacchetti') L.stato('carica', `Carico ${m.what}…`); else L.stato('esegue', 'In esecuzione'); return; }
    if (m.t === 'out' || m.t === 'err') {
      r.byte += m.s.length;
      if (r.byte > MAX_OUT) { if (!r.motivo) ferma(L, 'output'); return; }
      L.con.scrivi(m.t, m.s); return;
    }
    if (m.t === 'sys') return L.con.sys(m.s);
    if (m.t === 'img') return L.con.immagine(m.png);
    if (m.t === 'input') {
      r.waiting = true;
      if (r.prep.length) return mandaRiga(L, r.prep.shift(), { preparato: true });
      L.con.input(true, { attesa: true });
      L.stato('attesa', 'Aspetta il tuo input');
      return;
    }
    if (m.t === 'got') { r.waiting = false; return; }
    if (m.t === 'done') fine(r, m);
  },
};
// chiudendo la pagina il programma si ferma (per Python basta: il worker muore con la pagina)

// ---------------------------------------------------------------- salvare nei materiali
// Un file solo: «Programmi/<nome>.<estensione>» (il file prende il nome del programma). Più file: la cartella
// «Programmi/<nome>/», ogni file con il suo nome. Salvare di nuovo aggiorna gli stessi file, solo quelli cambiati; la
// versione di prima va nel cestino (server: PUT /api/files/<id>). Il collegamento sta nel progetto (prog.link):
// { nome, dove: cartella che contiene il programma, cartella: quella del progetto (più file), mats: file → materiale,
//   saved: file → impronta del testo salvato }
const PROG = 'Programmi';
const MIME = { py: 'text/x-python', c: 'text/x-c', h: 'text/x-c', cpp: 'text/x-c++', cc: 'text/x-c++', cxx: 'text/x-c++', hpp: 'text/x-c++', hh: 'text/x-c++', m: 'text/x-octave', txt: 'text/plain', csv: 'text/csv', dat: 'text/plain', json: 'application/json' };
const CPP_EXT = ['cpp', 'cc', 'cxx', 'hpp', 'hh', 'hxx'];
const impronta = t => { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + ':' + t.length; };
// il programma ha modifiche non ancora salvate nei materiali?
const sporco = p => !!p.link && p.files.some(f => !p.link.mats[f.name] || p.link.saved[f.name] !== impronta(f.text));
const radiceProgrammi = cid => S.folders.find(f => f.course_id === cid && !f.parent_id && f.name === PROG);
const cartellaProgrammi = async cid => radiceProgrammi(cid) || db.add('folders', { course_id: cid, parent_id: null, name: PROG });
export const isCodeFile = m => /\.(py|c|h|cpp|cc|cxx|hpp|hh)$/i.test(m?.filename || '') || (!!LINGUE.octave && /\.m$/i.test(m?.filename || ''));
const pulisciNome = n => n.replace(/[^\p{L}\p{N}_ .()-]+/gu, ' ').replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}_]+|[\s.]+$/gu, '').slice(0, 50).trim();

async function chiediNome(c, p, comeNuovo) {
  const r = radiceProgrammi(c.id), uno = p.files.length === 1, ext = extOf(p.files[0].name);
  const usato = n => !!r && (S.folders.some(f => f.parent_id === r.id && f.name.toLowerCase() === n.toLowerCase())
    || S.materials.some(m => m.folder_id === r.id && ((m.title || '').toLowerCase() === n.toLowerCase() || (m.filename || '').toLowerCase() === `${n}.${ext}`.toLowerCase())));
  let v = p.link?.nome ? `${p.link.nome} (copia)` : uno && !/^main\./.test(p.files[0].name) ? p.files[0].name.replace(/\.[^.]+$/, '') : '';
  for (;;) {
    const n = await askName({
      title: comeNuovo ? 'Salva come nuovo programma' : 'Salva il programma nei materiali', value: v, ok: 'Salva',
      hint: uno ? `Il file diventa «${PROG}/nome.${ext}» nei materiali dell'esame.` : `I ${p.files.length} file vanno nella cartella «${PROG}/nome» dei materiali dell'esame.`,
    });
    if (n == null) return null;
    const nome = pulisciNome(n);
    if (!nome) { toast('Scrivi un nome con lettere o numeri', 'err'); continue; }
    if (usato(nome)) { toast(`In «${PROG}» c'è già un programma «${nome}»: scegline un altro`, 'err'); v = nome; continue; }
    return nome;
  }
}

let salvando = false;
async function salva(L, { comeNuovo = false } = {}) {
  const c = S.courses.find(x => x.id === L.cid);
  if (!c || salvando) return;
  L.sync();
  const p = L.prog();
  let ln = comeNuovo ? null : p.link;
  // il collegamento vale se almeno un suo file c'è ancora tra i materiali (eliminati tutti: si salva come nuovo)
  if (ln && !Object.values(ln.mats).some(id => S.materials.some(m => m.id === id))) ln = null;
  salvando = true;
  try {
    if (!ln) {
      const nome = await chiediNome(c, p, comeNuovo);
      if (!nome) return;
      const r = await cartellaProgrammi(c.id);
      ln = { nome, dove: r.id, cartella: null, mats: {}, saved: {} };
      if (p.files.length === 1) L.rinominaFile(p.files[0].name, `${nome}.${extOf(p.files[0].name)}`);
      p.link = ln;
    }
    // più file: una cartella con il nome del programma (il file salvato da solo ci entra)
    if (p.files.length > 1 && !ln.cartella) ln.cartella = (await db.add('folders', { course_id: c.id, parent_id: ln.dove || null, name: ln.nome })).id;
    const dest = ln.cartella || ln.dove || null, titolo = f => (ln.cartella ? f.name : ln.nome);
    for (const f of p.files) {
      const id = ln.mats[f.name], m = id && S.materials.find(x => x.id === id), mime = MIME[extOf(f.name)] || 'text/plain';
      if (m) {
        if (ln.saved[f.name] !== impronta(f.text)) {
          const r = await api(`files/${m.id}`, { method: 'PUT', raw: f.text, headers: { 'X-Mime': mime } });
          Object.assign(m, r.material);
        }
        const upd = {};
        if (m.filename !== f.name) upd.filename = f.name;
        if (m.title !== titolo(f)) upd.title = titolo(f);
        if ((m.folder_id || null) !== dest) upd.folder_id = dest;
        if (Object.keys(upd).length) await db.set('materials', m.id, upd);
      } else {
        const qs = new URLSearchParams({ course_id: c.id, title: titolo(f) });
        if (dest) qs.set('folder_id', dest);
        const r = await api('upload?' + qs, { method: 'POST', raw: f.text, headers: { 'X-Filename': encodeURIComponent(f.name), 'X-Mime': mime } });
        S.materials.push(r);
        ln.mats[f.name] = r.id;
      }
      ln.saved[f.name] = impronta(f.text);
    }
    // i file chiusi nell'editor restano nei materiali, ma non fanno più parte del programma
    for (const k of Object.keys(ln.mats)) if (!p.files.some(f => f.name === k)) { delete ln.mats[k]; delete ln.saved[k]; }
    changed('materials');
    L.salvaWs(); L.segna();
    const dove = dest ? folderPath(dest, '/') : 'Materiali';
    toast(`Salvato in «${dove}${ln.cartella ? '' : '/' + p.files[0].name}» ✓`);
  } catch (err) { toast('Non riesco a salvarlo: ' + err.message, 'err'); }
  finally { salvando = false; L.segna(); }
}
// chiudendo la pagina con un programma salvato e poi cambiato: il browser chiede conferma (le bozze restano comunque qui)
addEventListener('beforeunload', e => {
  for (const L of LABS.values()) if (Object.values(L.ws.progs).some(sporco)) { e.preventDefault(); e.returnValue = ''; return; }
});

// ---------------------------------------------------------------- aprire: dai materiali, da «I miei programmi», dalla chat
// il linguaggio di un file (gli altri nomi: un .h in un progetto con file C++ è C++)
function linguaDi(nome, nomi = []) {
  const e = extOf(nome), cpp = nomi.some(n => CPP_EXT.includes(extOf(n)));
  if (e === 'py') return 'python';
  if (CPP_EXT.includes(e)) return 'cpp';
  if (e === 'c') return 'c';
  if (e === 'h') return cpp ? 'cpp' : 'c';
  if (e === 'm') return LINGUE.octave ? 'octave' : null;
  if (['txt', 'csv', 'dat', 'json'].includes(e)) { const altro = nomi.find(n => !['txt', 'csv', 'dat', 'json'].includes(extOf(n))); return altro ? linguaDi(altro, nomi) : null; }
  return null;
}
const nomeFileValido = n => (NOME_OK.test(n) ? n : pulisciNome(n.replace(/\.[^.]+$/, '')) + '.' + extOf(n));
// il laboratorio a schermo (al centro, o nella finestra a tutto schermo se qui non c'è spazio)
async function apriLab(c) {
  corso = c.id;
  const st = stage();
  if (st?.hidden) mostraLab('code', c.id);
  if (st && stageOn() && !finestra) return monta(st, c.id);
  await apriCodice(c);
  return LABS.get(c.id) || null;
}
// un file dei materiali; se sta nella cartella di un programma di «Programmi», si apre tutto il programma
export async function codeOpenFile(c, id) {
  const m = S.materials.find(x => x.id === id), f = codeOf(c);
  if (!m || !f) return;
  const r = radiceProgrammi(c.id), cart = m.folder_id && S.folders.find(x => x.id === m.folder_id);
  const progetto = !!(cart && r && cart.parent_id === r.id);
  let mats = progetto ? S.materials.filter(x => x.folder_id === cart.id) : [m];
  const lang = linguaDi(m.filename || '', mats.map(x => x.filename || ''));
  if (!lang) return toast('Questo file non si apre nel laboratorio', 'err');
  if (!lingueDi(f).includes(lang)) return toast(`${LINGUE[lang].nome} non è acceso per questo esame: accendilo nel riquadro del laboratorio, nel pannello a destra`, 'err');
  const visti = new Set();
  mats = mats.filter(x => LINGUE[lang].ext.includes(extOf(x.filename || ''))).filter(x => { const k = nomeFileValido(x.filename).toLowerCase(); if (visti.has(k)) return false; visti.add(k); return true; });
  try {
    const testi = await Promise.all(mats.map(x => fetch(`/api/files/${x.id}`, { credentials: 'same-origin' }).then(q => { if (!q.ok) throw new Error('errore ' + q.status); return q.text(); })));
    const files = mats.map((x, i) => ({ name: nomeFileValido(x.filename), text: testi[i] }));
    const link = {
      nome: progetto ? cart.name : (m.title || m.filename), dove: progetto ? cart.parent_id : (m.folder_id || null), cartella: progetto ? cart.id : null,
      mats: Object.fromEntries(mats.map((x, i) => [files[i].name, x.id])), saved: Object.fromEntries(files.map(x => [x.name, impronta(x.text)])),
    };
    const L = await apriLab(c);
    if (!L) return;
    if (L.haModifiche(lang) && !await confirmBox(`Il programma ${LINGUE[lang].nome} aperto nel laboratorio ha modifiche non salvate. Aprendo «${esc(link.nome)}» le perdi. Aprirlo lo stesso?`, { ok: 'Apri e scarta', danger: true })) return;
    const annulla = L.carica(lang, files, link, nomeFileValido(m.filename));
    toast(`Aperto «${link.nome}» nel laboratorio`, '', { action: 'Annulla', onAction: annulla });
  } catch (err) { toast('Non riesco ad aprirlo: ' + err.message, 'err'); }
}

// «I miei programmi»: quelli nella cartella «Programmi» dell'esame (i progetti sono le sue sottocartelle)
function programmiDi(cid) {
  const r = radiceProgrammi(cid);
  if (!r) return [];
  const quando = xs => xs.map(m => m.updated_at || m.created_at || '').sort().pop() || '';
  const cartelle = S.folders.filter(f => f.parent_id === r.id).map(f => {
    const files = S.materials.filter(m => m.folder_id === f.id && isCodeFile(m));
    return { tipo: 'cartella', id: f.id, nome: f.name, files, quando: quando(files) };
  }).filter(x => x.files.length);
  const singoli = S.materials.filter(m => m.folder_id === r.id && isCodeFile(m)).map(m => ({ tipo: 'file', id: m.id, nome: m.title || m.filename, files: [m], quando: quando([m]) }));
  return [...cartelle, ...singoli].sort((a, b) => b.quando.localeCompare(a.quando));
}
const linguaNome = files => { const l = linguaDi(files[0]?.filename || '', files.map(m => m.filename || '')); return l ? LINGUE[l].nome : 'Codice'; };
function programmiHTML(c) {
  const ps = programmiDi(c.id);
  if (!ps.length) return '';
  return `<div class="lab-exrow code-mie">I miei programmi: ${ps.slice(0, 6).map(x => `<button type="button" class="linkish" data-code-prog="${x.tipo}:${x.id}" title="Apri nel laboratorio (${esc(linguaNome(x.files))})">${esc(x.nome)}</button>`).join(' · ')}${ps.length > 6 ? ` · <button type="button" class="linkish" data-code-progs>tutti (${ps.length})</button>` : ''}</div>`;
}
export function apriProgramma(c, v) {
  const [tipo, id] = String(v).split(':');
  if (tipo === 'file') return codeOpenFile(c, id);
  const primo = S.materials.filter(m => m.folder_id === id && isCodeFile(m)).sort((a, b) => /^main\./.test(b.filename) - /^main\./.test(a.filename))[0];
  if (primo) codeOpenFile(c, primo.id);
}
export function mieiProgrammi(c) {
  if (!c) return;
  const tutti = programmiDi(c.id);
  const data = s => (s ? new Date(s.replace(' ', 'T')).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }) : '');
  const riga = x => `<button type="button" class="cp-row" data-code-prog="${x.tipo}:${x.id}"><span class="cp-ic">${x.tipo === 'cartella' ? I.folder : I.code}</span>
      <span class="cp-n"><b>${esc(x.nome)}</b><small>${esc(linguaNome(x.files))} · ${x.files.length === 1 ? esc(x.files[0].filename) : `${x.files.length} file`}</small></span><span class="cp-d">${esc(data(x.quando))}</span></button>`;
  const md = modal({
    title: 'I miei programmi',
    body: tutti.length ? `<div class="cp"><input class="in cp-q" type="search" placeholder="Cerca per nome" aria-label="Cerca tra i programmi" autocomplete="off"><div class="cp-list">${tutti.map(riga).join('')}</div>
        <p class="cp-src">Sono nella cartella «${PROG}» dei materiali dell'esame: il tutor li legge se li spunti in «Materiali da usare».</p></div>`
      : `<div class="cp-none">${I.folder}<b>Ancora nessun programma salvato</b><span>Scrivi un programma nell'editor e premi ${I.save} <b>Salva</b>: finisce nella cartella «${PROG}» dei materiali, da riaprire quando vuoi.</span></div>`,
  });
  const list = md.el.querySelector('.cp-list');
  md.el.querySelector('.cp-q')?.addEventListener('input', e => { const q = e.target.value.trim().toLowerCase(); list.innerHTML = tutti.filter(x => x.nome.toLowerCase().includes(q)).map(riga).join('') || `<div class="cp-vuoto">Nessun programma con «${esc(e.target.value)}»</div>`; });
  md.el.addEventListener('click', e => { const b = e.target.closest('[data-code-prog]'); if (!b) return; md.close(); apriProgramma(c, b.dataset.codeProg); });
}

// un blocco di codice della chat («Apri nel laboratorio» sotto il blocco)
const LANG_BLOCCO = { python: 'python', py: 'python', python3: 'python', c: 'c', h: 'c', cpp: 'cpp', 'c++': 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', octave: 'octave', matlab: 'octave' };
const NOME_BLOCCO = /^\s*(?:\/\/|#|%)\s*file\s*:\s*(\S.*?)\s*(?:\*\/)?\s*$/i;
const famiglia = l => (l === 'cpp' ? 'c' : l);
export async function codeOpenBlock(c, btn) {
  const pre = btn.closest('.code-bar')?.previousElementSibling, f = codeOf(c);
  if (!pre?.matches('pre[data-lang]') || !f) return;
  let lang = LANG_BLOCCO[pre.dataset.lang];
  if (!lang || (lang === 'octave' && !LINGUE.octave)) return toast('Il laboratorio non esegue ancora questo linguaggio', 'err');
  const blocco = p => { const t = p.querySelector('code')?.textContent ?? p.textContent, n = NOME_BLOCCO.exec(t.split('\n')[0] || ''); return { name: n ? n[1] : null, text: t.endsWith('\n') ? t : t + '\n', l: LANG_BLOCCO[p.dataset.lang] }; };
  const io = blocco(pre);
  // con il nome del file: tutti i blocchi con un nome dello stesso messaggio e della stessa famiglia (un progetto)
  let pezzi = io.name ? [...pre.closest('.msg').querySelectorAll('pre[data-lang]')].map(blocco).filter(x => x.name && x.l && famiglia(x.l) === famiglia(lang)) : [io];
  if (lang === 'c' && pezzi.some(x => CPP_EXT.includes(extOf(x.name || '')))) lang = 'cpp';
  if (!lingueDi(f).includes(lang)) return toast(`${LINGUE[lang].nome} non è acceso per questo esame: accendilo nel riquadro del laboratorio, nel pannello a destra`, 'err');
  pezzi = pezzi.filter(x => x.name && NOME_OK.test(x.name) && LINGUE[lang].ext.includes(extOf(x.name)));
  const L = await apriLab(c);
  if (!L) return;
  if (pezzi.length > 1) {
    // più file: un programma nuovo (quello di prima torna con Annulla)
    if (L.haModifiche(lang) && !await confirmBox(`Il programma ${LINGUE[lang].nome} aperto nel laboratorio ha modifiche non salvate. Aprendo questi file le perdi. Aprirli lo stesso?`, { ok: 'Apri e scarta', danger: true })) return;
    const visti = new Set(), files = pezzi.filter(x => !visti.has(x.name.toLowerCase()) && visti.add(x.name.toLowerCase())).map(x => ({ name: x.name, text: x.text }));
    const annulla = L.carica(lang, files, null, io.name);
    toast(`Aperti ${files.length} file nel laboratorio`, '', { action: 'Annulla', onAction: annulla });
  } else {
    L.cambiaLingua(lang);
    const p = L.prog(), nome = io.name && pezzi.length ? io.name : principale(p, lang), prima = p.files.find(x => x.name === nome)?.text;
    L.scrivi(nome, io.text);
    toast(`Aperto in ${nome}`, '', prima != null && prima !== io.text ? { action: 'Annulla', onAction: () => L.scrivi(nome, prima) } : {});
  }
  L.ed.focus();
}

// ---------------------------------------------------------------- per il tutor: il codice aperto e l'ultima console
export const codeHooks = { invia: null, cid: null };   // studio.js: manda un messaggio nella chat del tutor di quell'esame
const FENCE = { python: 'python', c: 'c', cpp: 'cpp', octave: 'octave' };
export function allegatoCodice(cid) {
  const L = LABS.get(cid);
  if (!L) return null;
  L.sync();
  const lang = L.ws.lang, p = L.prog(), parti = [];
  let resto = 60000;
  for (const f of p.files) {
    if (resto <= 0) { parti.push(`--- file ${f.name} --- (non allegato: troppo lungo)`); continue; }
    const t = f.text.length > resto ? f.text.slice(0, resto) + '\n… (tagliato)' : f.text;
    resto -= t.length;
    parti.push(`--- file ${f.name} ---\n\`\`\`${FENCE[lang] || ''}\n${t.replace(/\n$/, '')}\n\`\`\``);
  }
  const u = L.ultimo, cons = L.con.trascrizione(12000).trim();
  const info = lang === 'python' ? `file che parte: ${principale(p, lang)}` : p.std ? `standard ${p.std.toUpperCase()}${p.studio ? ', modalità studio' : ''}` : '';
  return `<laboratorio-codice>\nLinguaggio: ${LINGUE[lang].nome}${info ? ' · ' + info : ''}\n${parti.join('\n')}\n--- console${u ? ` (ultima esecuzione: ${u.stato})` : ''} ---\n`
    + `${cons ? '```\n' + cons + '\n```' : '(vuota: il programma non è ancora stato eseguito)'}\n</laboratorio-codice>`;
}
function spiegaErrore(L) {
  if (!codeHooks.invia || codeHooks.cid !== L.cid) return toast("Apri il tutor di questo esame per chiedergli dell'errore", 'err');
  const a = allegatoCodice(L.cid);
  if (!a) return;
  if (finestra) finestra.close();   // nella finestra a tutto schermo: si chiude, così vedi la risposta nella chat
  codeHooks.invia(`Spiegami questo errore e come correggerlo.\n\n${a}`);
}

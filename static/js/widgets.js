// ============ la Suite a widget: elenco dei widget, misure, griglia, layout salvato, opzioni, galleria ============
// Ogni widget ha delle misure in stile iPhone: s (Piccolo, 1×1), m (Medio, 2×1), l (Grande, 2×2) e, solo sul Mac,
// xl (Molto grande, 4×2: il contenuto delle sezioni di prima). La griglia ha celle quadrate: 2 colonne sul telefono,
// 6 sul Mac (4 in una finestra stretta). Si salva l'ordine, non le coordinate: la griglia dispone i widget in ordine,
// riga per riga, come la schermata Home (un widget che non sta nella riga va a capo), così lo stesso layout vale con 4 o
// 6 colonne e quello che vedi è l'ordine salvato (anche mentre trascini).
// Il layout sta nelle impostazioni (settings.widgets.mac / .telefono, nel database): uguale su ogni dispositivo dello
// stesso tipo. Un tipo che questa versione non conosce resta salvato e viene saltato senza rompere la pagina.
import { S, api, changed } from './store.js';
import { $, $$, esc, I, modal, toast } from './util.js';

export const MISURE = { s: [1, 1], m: [2, 1], l: [2, 2], xl: [4, 2] };
export const NOME_MISURA = { s: 'Piccolo', m: 'Medio', l: 'Grande', xl: 'Molto grande' };
export const TIPI = {};     // tipo → definizione (registra)

// def: { nome, desc, icona, colore ('orange'|'red'|'violet'|'amber'|'blue'), misure: ['s','m','l','xl'], predefinita,
//        unico (una sola volta nella Suite), disponibile() (es. la Memoria c'è), render(misura, opzioni, inst, ctx) → HTML,
//        cls(misura) → classi in più, vai (indirizzo che apre un tocco sul fondo del widget),
//        opzioni: { html(opz, inst) → campi, leggi(el, opz) → opz, bind?(el, opz, inst) },
//        carica?(inst) → Promise<boolean> (dati da scaricare quando il widget si vede; true = da ridisegnare) }
// solo i tipi registrati: «constructor» o «toString» (da un layout importato) non sono tipi, anche se TIPI li eredita
const tipoDi = tipo => (Object.hasOwn(TIPI, tipo) ? TIPI[tipo] : undefined);
export function registra(tipo, def) { TIPI[tipo] = { misure: ['s', 'm', 'l'], predefinita: 'm', ...def }; }

// ---------- dispositivo e layout ----------
export const TELEFONO_MAX = 700;
export const tipoSchermo = () => (window.innerWidth < TELEFONO_MAX ? 'telefono' : 'mac');
export const salvabile = () => S.settings && S.settings.widgets !== undefined;   // false: server non ancora aggiornato

const PREDEFINITI = {
  mac: [['saluto', 'xl'], ['meteo', 'l'], ['programma', 'xl'], ['stato', 'l'], ['attivita', 'l'], ['obiettivi', 'l'], ['ripasso', 'l'], ['settimana', 'xl']],
  telefono: [['saluto', 'm'], ['meteo', 's'], ['stato', 's'], ['programma', 'l'], ['attivita', 'l'], ['ripasso', 'm'], ['obiettivi', 'm'], ['materie', 'm'], ['settimana', 'm']],
};
export const nuovoId = () => 'w' + Math.random().toString(36).slice(2, 10);
export const predefinito = k => PREDEFINITI[k].map(([tipo, misura]) => ({ id: `${tipo}-${k}`, tipo, misura, opzioni: {} }));

// il layout salvato com'è (con i tipi sconosciuti), oppure quello predefinito
export function layoutSalvato(k) {
  const v = S.settings?.widgets?.[k];
  return Array.isArray(v) ? v : predefinito(k);
}
// quello che si mostra: solo i tipi conosciuti e disponibili, con una misura che il tipo ha (xl solo sul Mac)
export function layout(k = tipoSchermo()) {
  return layoutSalvato(k).filter(w => usabile(w.tipo)).map(w => ({ ...w, misura: misuraPer(w.tipo, w.misura, k), opzioni: pulisciOpzioni(w.opzioni) }));
}
// W11: le opzioni vengono dal server (o da un'importazione) e possono avere il tipo sbagliato (i simboli come testo, una
// città senza coordinate…): qui diventano quelle giuste o spariscono, così le opzioni del widget si aprono sempre
export function pulisciOpzioni(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return {};
  const out = { ...o }, testo = v => typeof v === 'string' && v.length > 0 && v.length <= 40;
  if ('simboli' in out) { const l = Array.isArray(out.simboli) ? out.simboli.filter(testo).slice(0, 8) : []; if (l.length) out.simboli = l; else delete out.simboli; }
  for (const k of ['simbolo', 'periodo']) if (k in out && !testo(out[k])) delete out[k];
  if ('citta' in out) {
    const c = out.citta;
    if (c && typeof c === 'object' && !Array.isArray(c) && Number.isFinite(+c.lat) && Number.isFinite(+c.lon) && c.lat !== null && c.lon !== null && c.lat !== '' && c.lon !== '') out.citta = { ...c, lat: +c.lat, lon: +c.lon };
    else delete out.citta;
  }
  return out;
}
export const usabile = tipo => { const d = tipoDi(tipo); if (!d) return false; try { return !d.disponibile || !!d.disponibile(); } catch { return false; } };
export const misureDi = (tipo, k) => (tipoDi(tipo)?.misure || []).filter(m => m !== 'xl' || k === 'mac');
export function misuraPer(tipo, m, k) {
  const ms = misureDi(tipo, k);
  if (ms.includes(m)) return m;
  if (m === 'xl' && ms.includes('l')) return 'l';
  return ms.includes(tipoDi(tipo)?.predefinita) ? tipoDi(tipo).predefinita : ms[ms.length - 1];
}

// salva l'elenco di un dispositivo (null = torna al predefinito). I widget sconosciuti già salvati restano dove sono
let salvando = Promise.resolve();
export function salvaLayout(k, lista) {
  if (!salvabile()) { toast('I widget si salvano dopo il riavvio del server della Life SuiteU', 'err'); return Promise.resolve(); }
  let out = null;
  if (lista) {
    const ignoti = layoutSalvato(k).filter(w => !usabile(w.tipo));
    out = [...lista.map(({ id, tipo, misura, opzioni }) => ({ id, tipo, misura, opzioni: opzioni || {} })), ...ignoti];
  }
  // la pagina si aggiorna subito, il server dopo (in ordine: un salvataggio alla volta). La risposta di un salvataggio
  // vecchio non deve rimettere il layout di prima: finché ce ne sono altri in coda vale quello della pagina
  // W6: se il server non salva, la pagina torna al layout di prima (prima restava quello nuovo, che spariva alla
  // ricarica, e i messaggi dicevano che era andato tutto bene). Restituisce true se salvato
  const n = ++inCoda, prima = S.settings.widgets?.[k] ?? null, mia = epoca;
  S.settings.widgets = { ...(S.settings.widgets || {}), [k]: out };
  const fatto = salvando.then(async () => {
    // W5: un salvataggio nato prima di un conflitto parte da un layout vecchio: non parte (altrimenti sovrascriverebbe
    // il layout dell'altra scheda che ho appena ricaricato)
    if (mia !== epoca) return false;
    // si manda anche la revisione da cui si parte: se un'altra scheda o un altro dispositivo ha salvato nel frattempo
    // il server risponde 409 e non sovrascrive il loro layout
    const base = S.settings.widgets_rev?.[k];
    const s = await api('settings', { method: 'PUT', body: { widgets: { [k]: out }, ...(base ? { widgets_base: { [k]: base } } : {}) } });
    S.settings = n === inCoda ? s : { ...s, widgets: S.settings.widgets };
    changed('settings');
    return true;
  }).catch(async e => {
    if (e.status === 409) {
      epoca++;
      try { const d = await api('widgets'); S.settings = { ...S.settings, widgets: d.widgets, widgets_rev: d.widgets_rev }; } catch { }
      changed('settings');
      toast(e.message, 'err');
      return false;
    }
    if (n === inCoda) { S.settings.widgets = { ...(S.settings.widgets || {}), [k]: prima }; changed('settings'); }
    toast(`Layout non salvato: ${e.message || 'errore'}`, 'err');
    return false;
  });
  salvando = fatto;
  return fatto;
}
let inCoda = 0, epoca = 0;
// W5: la pagina rilegge il layout dal server (entrando in modifica): se un'altra scheda o un altro dispositivo lo ha
// cambiato, si parte da quello nuovo. Aspetta i salvataggi in corso. Restituisce true se il layout è cambiato
export async function sincronizzaLayout() {
  if (!salvabile()) return false;
  try {
    await salvando;
    const k = tipoSchermo(), d = await api('widgets');
    if (!S.settings || d.widgets_rev?.[k] === S.settings.widgets_rev?.[k]) return false;
    S.settings = { ...S.settings, widgets: d.widgets, widgets_rev: d.widgets_rev };
    changed('settings');
    return true;
  } catch { return false; }
}
export const aggiorna = (k, id, patch) => salvaLayout(k, layout(k).map(w => (w.id === id ? { ...w, ...patch } : w)));
export const togli = (k, id) => salvaLayout(k, layout(k).filter(w => w.id !== id));
export function aggiungi(k, tipo, misura, opzioni = {}) {
  if (giaPresente(k, tipo)) return null;      // I4: i widget che possono esserci una volta sola (due «Attività»: id doppi)
  const w = { id: nuovoId(), tipo, misura, opzioni };
  salvaLayout(k, [...layout(k), w]);
  return w;
}
export const giaPresente = (k, tipo) => tipoDi(tipo)?.unico && layout(k).some(w => w.tipo === tipo);

// ---------- disegno ----------
// un widget: il riquadro (vetro come le schede dell'app) con dentro il contenuto della sua misura. Se il disegno di un
// widget fallisce, al suo posto c'è un riquadro con l'errore: il resto della Suite si vede lo stesso
export function widgetInner(w, ctx = {}) {
  const d = TIPI[w.tipo];
  try { return d.render(w.misura, w.opzioni || {}, w, ctx); }
  catch (e) {
    console.warn('widget', w.tipo, e);
    return `<div class="wg-err">${I.x}<b>${esc(d?.nome || w.tipo)}</b><span>Non si riesce a mostrare questo widget.</span></div>`;
  }
}
// il «−» per togliere un widget (modalità modifica)
export const menoHTML = tipo => `<button type="button" class="wg-minus" data-wg-minus aria-label="Togli ${esc(TIPI[tipo]?.nome || 'il widget')}" title="Togli dalla Suite"></button>`;
export function widgetHTML(w, ctx = {}) {
  const d = TIPI[w.tipo], [cw, ch] = MISURE[w.misura] || MISURE.m;
  let extra = '';
  try { extra = d.cls ? d.cls(w.misura, w.opzioni || {}) : ''; } catch { }
  return `<section class="wg card glass wg-${w.misura} wgt-${esc(w.tipo)} ${extra}" data-wid="${esc(w.id)}" data-wtipo="${esc(w.tipo)}" style="--w:${cw};--h:${ch}"${d.vai ? ` data-wvai="${esc(d.vai)}"` : ''}>${ctx.modifica ? menoHTML(w.tipo) : ''}${widgetInner(w, ctx)}</section>`;
}
export function gridHTML(lista, { cls = '', modifica = false } = {}) {
  return `<div class="wg-grid ${cls} ${modifica ? 'editing' : ''}" data-kind="${tipoSchermo()}">${lista.map(w => widgetHTML(w, { modifica })).join('')}</div>`;
}

// colonne e lato della cella dalla larghezza vera della griglia: 2 sul telefono, sul Mac 6 (4 sotto i 1000 px)
export function colonne(grid, k = tipoSchermo()) {
  const w = grid.clientWidth || grid.getBoundingClientRect().width;
  return k === 'telefono' ? 2 : w >= 1000 ? 6 : 4;
}
export function misuraGriglia(grid) {
  const k = grid.dataset.kind || tipoSchermo(), n = colonne(grid, k);
  const gap = k === 'telefono' ? 14 : 18, w = grid.clientWidth;
  if (!w) return;
  const cell = Math.floor((w - gap * (n - 1)) / n);
  grid.style.setProperty('--cols', n); grid.style.setProperty('--gap', gap + 'px'); grid.style.setProperty('--cell', cell + 'px');
  grid.classList.toggle('c4', n === 4); grid.classList.toggle('c6', n === 6);
}

// i widget con dati da scaricare (meteo di un'altra città, borsa) chiedono i dati solo quando si vedono
let osservatore = null;
const visibili = new Set();
export function osserva(grid) {
  osservatore?.disconnect(); visibili.clear();
  if (!('IntersectionObserver' in window)) { $$('.wg[data-wid]', grid).forEach(el => carica(el)); return; }
  osservatore = new IntersectionObserver(entries => entries.forEach(en => {
    const id = en.target.dataset.wid;
    if (en.isIntersecting) { visibili.add(id); carica(en.target); } else visibili.delete(id);
  }), { rootMargin: '80px' });
  $$('.wg[data-wid]', grid).forEach(el => { if (TIPI[el.dataset.wtipo]?.carica) osservatore.observe(el); });
}
export const visibile = id => visibili.has(id);
async function carica(el) {
  const w = layout().find(x => x.id === el.dataset.wid), d = w && TIPI[w.tipo];
  if (!d?.carica) return;
  let cambiato = false;
  try { cambiato = await d.carica(w); } catch (e) { console.warn('widget', w.tipo, e); }
  if (cambiato) ridisegna(w.id);
}
// ridisegna un solo widget (dati arrivati), senza toccare il resto della pagina
export function ridisegna(id) {
  const el = document.querySelector(`#view .wg[data-wid="${CSS.escape(id)}"]`);
  const w = layout().find(x => x.id === id);
  if (el && w) el.innerHTML = (el.closest('.editing') ? menoHTML(w.tipo) : '') + widgetInner(w);
}
// ogni tanto (meteo e borsa) i widget visibili ricontrollano i loro dati: carica() decide se sono vecchi
setInterval(() => {
  if (document.visibilityState !== 'visible') return;
  visibili.forEach(id => { const el = document.querySelector(`#view .wg[data-wid="${CSS.escape(id)}"]`); if (el) carica(el); });
}, 60000);

// ---------- anteprime (galleria, impostazioni) ----------
// il widget vero, con i dati veri, disegnato alla misura di una cella del Mac e rimpicciolito. Non risponde ai clic
const ANT_CELL = 176, ANT_GAP = 18;
export function anteprima(tipo, misura, { scala = 0.62, opzioni = {} } = {}) {
  const [cw, ch] = MISURE[misura], W = cw * ANT_CELL + (cw - 1) * ANT_GAP, H = ch * ANT_CELL + (ch - 1) * ANT_GAP;
  const html = widgetHTML({ id: 'anteprima-' + tipo + '-' + misura, tipo, misura, opzioni }, { anteprima: true })
    .replace(/\sid="[^"]*"/g, '').replace(/\sdata-wid="[^"]*"/, '');
  return `<div class="wg-prev" style="width:${Math.round(W * scala)}px;height:${Math.round(H * scala)}px" inert aria-hidden="true">
    <div class="wg-prev-in" style="width:${W}px;height:${H}px;--cell:${ANT_CELL}px;--gap:${ANT_GAP}px;transform:scale(${scala})">${html}</div></div>`;
}

// ---------- opzioni di un widget ----------
export function apriOpzioni(k, id, { dopo } = {}) {
  const w = layout(k).find(x => x.id === id), d = w && TIPI[w.tipo];
  if (!d) return;
  const misure = misureDi(w.tipo, k);
  const body = `<div class="wo">
      <div class="wo-head"><span class="sb-ic sb-sm sb-${d.colore || 'blue'}">${d.icona}</span><div><b>${esc(d.nome)}</b><small>${esc(d.desc || '')}</small></div></div>
      ${misure.length > 1 ? `<label class="f">Misura<div class="seg wo-mis">${misure.map(m => `<button type="button" data-mis="${m}" class="${m === w.misura ? 'on' : ''}">${NOME_MISURA[m]}</button>`).join('')}</div></label>` : ''}
      ${d.opzioni ? `<div class="wo-opz">${d.opzioni.html(w.opzioni || {}, w)}</div>` : ''}
    </div>`;
  const m = modal({ title: 'Opzioni del widget', body, footer: `<button class="btn ghost left" data-wo-del>${I.trash} Togli dalla Suite</button><button class="btn ghost" data-close>Annulla</button><button class="btn accent" data-wo-ok>Fatto</button>` });
  m.el.classList.add('wo-wrap');
  let misura = w.misura, opz = JSON.parse(JSON.stringify(w.opzioni || {}));
  if (d.opzioni?.bind) d.opzioni.bind(m.el, opz, w);
  m.el.addEventListener('click', e => {
    const b = e.target.closest('[data-mis]');
    if (b) { misura = b.dataset.mis; $$('[data-mis]', m.el).forEach(x => x.classList.toggle('on', x === b)); }
    if (e.target.closest('[data-wo-ok]')) {
      try { opz = d.opzioni ? d.opzioni.leggi(m.el, opz) : opz; } catch (err) { return toast(err.message, 'err'); }
      aggiorna(k, id, { misura, opzioni: opz }); m.close(); dopo?.();
    }
    if (e.target.closest('[data-wo-del]')) { togliConAnnulla(k, id); m.close(); dopo?.(); }
  });
  return m;
}
// togliere un widget non cancella dati (è solo il layout): un «Annulla» lo rimette al suo posto
export function togliConAnnulla(k, id, dopo) {
  const prima = layout(k), i = prima.findIndex(x => x.id === id), w = prima[i];
  if (!w) return;
  togli(k, id).then(ok => {
    dopo?.();
    if (ok) toast(`${TIPI[w.tipo].nome} tolto dalla Suite`, '', { action: 'Annulla', onAction: () => { const l = layout(k); l.splice(Math.min(i, l.length), 0, w); salvaLayout(k, l).then(() => dopo?.()); } });
  });
}

// ---------- galleria ----------
// l'elenco dei widget che si possono aggiungere; per ognuno le anteprime nelle sue misure e «Aggiungi widget»
export function galleriaHTML(k, { scala = 0.5 } = {}) {
  const tipi = Object.keys(TIPI).filter(usabile);
  return `<div class="wgal">${tipi.map(t => {
    const d = TIPI[t], ms = misureDi(t, k), pres = giaPresente(k, t);
    const sel = ms.includes(d.predefinita) ? d.predefinita : ms[0];
    return `<div class="wgal-it ${pres ? 'pres' : ''}" data-gt="${t}" data-gsel="${sel}">
      <div class="wgal-h"><span class="sb-ic sb-sm sb-${d.colore || 'blue'}">${d.icona}</span><div class="wgal-t"><b>${esc(d.nome)}</b><small>${esc(d.desc || '')}</small></div>
        <button class="btn ${pres ? 'ghost' : 'accent'} sm" data-gadd ${pres ? 'disabled title="È già nella Suite"' : ''}>${pres ? 'Già nella Suite' : `${I.plus} Aggiungi widget`}</button></div>
      <div class="wgal-sizes">${ms.map(m => `<div role="button" tabindex="0" class="wgal-size ${m === sel ? 'on' : ''}" data-gmis="${m}" aria-pressed="${m === sel}" title="${NOME_MISURA[m]}">
        ${anteprima(t, m, { scala })}<span>${NOME_MISURA[m]}</span></div>`).join('')}</div></div>`;
  }).join('')}</div>`;
}
// clic nella galleria: si sceglie la misura, «Aggiungi widget» lo mette in fondo alla Suite
export function bindGalleria(root, kk, dopo) {
  root.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-gmis]')) { e.preventDefault(); e.target.click(); } });
  root.addEventListener('click', e => {
    const it = e.target.closest('[data-gt]'); if (!it) return;
    const k = typeof kk === 'function' ? kk() : kk;
    const mb = e.target.closest('[data-gmis]');
    if (mb) { it.dataset.gsel = mb.dataset.gmis; $$('[data-gmis]', it).forEach(b => { b.classList.toggle('on', b === mb); b.setAttribute('aria-pressed', b === mb); }); return; }
    if (e.target.closest('[data-gadd]') && !giaPresente(k, it.dataset.gt)) {
      const w = aggiungi(k, it.dataset.gt, it.dataset.gsel);
      toast(`${TIPI[w.tipo].nome} aggiunto in fondo alla Suite`);
      dopo?.(w);
    }
  });
}

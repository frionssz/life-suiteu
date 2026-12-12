// ============ widget di borsa: «Titoli» e «Grafico titolo» ============
// I dati li chiede il server (borsa.py: Twelve Data con la chiave dell'utente e, solo se acceso, Yahoo Finance), mai il
// browser. Senza nessuna fonte il widget spiega come attivarne una (Impostazioni → Widget → Borsa). Qui solo il disegno:
// elenco dei titoli con prezzo, variazione del giorno (verde o rosso) e una lineetta della giornata; grafico SVG fatto a
// mano con i periodi 1G 5G 1M 6M 1A 5A e il valore sotto il dito o il mouse. Sempre l'ora dell'ultimo aggiornamento,
// «ritardo 15 min» se i dati sono ritardati, «Mercato chiuso», e senza internet gli ultimi dati salvati con l'avviso.
// I dati si scaricano solo per i widget che si vedono (widgets.js → carica), con calma: 2 minuti a mercato aperto.
import { S, api, saveSettings, dispositivo } from './store.js';
import { $, $$, esc, I, modal, toast, debounce, confirmBox, MESI } from './util.js';
import { registra, ridisegna, layout } from './widgets.js';

const PERIODI = ['1G', '5G', '1M', '6M', '1A', '5A'];
const NOME_PERIODO = { '1G': 'oggi', '5G': '5 giorni', '1M': '1 mese', '6M': '6 mesi', '1A': '1 anno', '5A': '5 anni' };
// le fonti accese (dalle impostazioni, senza la chiave). Yahoo è un'interfaccia non ufficiale: spenta di base. Il server
// manda sempre true o false; senza la voce (un server non ancora riavviato, che usa sempre Yahoo) vale come accesa
export const conYahoo = () => S.settings?.borsa?.yahoo !== false;
const conChiave = () => !!S.settings?.borsa?.ha_chiave_twelvedata;
export const senzaFonte = () => !conYahoo() && !conChiave();
// i titoli di partenza: con Yahoo anche Borsa Italiana e indici; con solo Twelve Data (piano gratuito) USA, cambi e cripto
const PREDEFINITI_YAHOO = ['FTSEMIB.MI', '^GSPC', 'EURUSD=X', 'BTC-EUR'], PREDEFINITI_TD = ['SPY', 'AAPL', 'EURUSD=X', 'BTC-EUR'];
const predefiniti = () => (conYahoo() ? PREDEFINITI_YAHOO : PREDEFINITI_TD);
const simboloBase = () => (conYahoo() ? 'FTSEMIB.MI' : 'SPY');
const prezzi = new Map();     // simbolo → dati del server (prezzo, variazione, linea, aggiornato, vecchio…)
const storici = new Map();    // "simbolo|periodo" → dati del server
const errori = new Map();     // chiave → messaggio dell'ultimo errore
const erroriQuando = new Map();   // simbolo → quando (ms) è arrivato l'errore: per un po' non si richiede (W8)
const PAUSA_ERRORE = 90 * 1000;
// lo stesso controllo del server (borsa.py SIMBOLO): un simbolo scritto male nelle opzioni non deve far fallire gli altri
const SIMBOLO_OK = /^(?=.{1,24}$)\^?[A-Z0-9](?:[A-Z0-9-]|\.(?=[A-Z0-9]))*(?:=[XF])?$/;
const inCorso = new Set();
const periodoScelto = new Map();   // id del widget (o «modale») → periodo mostrato adesso

// ---------------------------------------------------------------- numeri e ore
const nf = (n, d) => new Intl.NumberFormat('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
const decimali = (p, x = {}) => (Math.abs(p) < 2 || /=X$/.test(x.simbolo || '') ? 4 : Math.abs(p) >= 10000 ? 0 : 2);
export const fmtPrezzo = (p, x) => (p == null ? '—' : nf(p, decimali(p, x)));
const fmtVar = (v, x) => (v == null ? '' : (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), decimali(x?.prezzo ?? v, x)));
const fmtPct = p => (p == null ? '' : (p > 0 ? '+' : p < 0 ? '−' : '') + nf(Math.abs(p), 2) + '%');
const ora = t => { const d = new Date(t * 1000); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const giorno = t => { const d = new Date(t * 1000); return `${d.getDate()} ${MESI[d.getMonth()].slice(0, 3)}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`; };
const quando = (t, p) => (p === '1G' ? ora(t) : p === '5G' ? `${giorno(t)} ${ora(t)}` : giorno(t));
const segno = v => (v == null ? 'bs-pari' : v > 0 ? 'bs-su' : v < 0 ? 'bs-giu' : 'bs-pari');
const valuta = v => (v === 'EUR' ? '€' : v === 'USD' ? '$' : v === 'GBP' ? '£' : v || '');

// W7: il motivo vero di un errore, in poche parole (prima «Senza connessione» valeva per qualsiasi errore, e il motivo
// stava solo nel suggerimento, che sul telefono non si vede)
export function motivoBreve(avviso) {
  const a = String(avviso || '');
  if (!a || /nessuna connessione|failed to fetch|non riesco a collegarmi/i.test(a)) return 'Senza connessione';
  if (/troppe richieste/i.test(a)) return 'Troppe richieste';
  if (/troppo lenta/i.test(a)) return 'Fonte troppo lenta';
  if (/interrotta/i.test(a)) return 'Risposta interrotta';
  if (/non coperto/i.test(a)) return 'Titolo non coperto';
  if (/non trovato/i.test(a)) return 'Titolo non trovato';
  if (/limite giornaliero/i.test(a)) return 'Limite giornaliero raggiunto';
  if (/non risponde/i.test(a)) return 'Fonte non disponibile';
  return a.split(/[:.(]/)[0].trim().slice(0, 32) || 'Dati non aggiornati';
}
// W9: l'ora dell'ultimo prezzo, con il giorno se non è oggi («ven 5 dic 17:35»)
const prezzoQuando = t => {
  const d = new Date(t * 1000);
  return d.toDateString() === new Date().toDateString() ? ora(t) : `${d.toLocaleDateString('it-IT', { weekday: 'short' }).replace('.', '')} ${giorno(t)} ${ora(t)}`;
};

// la riga di stato sotto i dati: ora dell'aggiornamento (a mercato chiuso: quella dell'ultimo prezzo), ritardo, mercato
// chiuso, dati vecchi (con il motivo)
export function stato(lista) {
  const xs = lista.filter(Boolean);
  if (!xs.length) return '';
  const agg = Math.min(...xs.map(x => x.aggiornato || Infinity)), vecchio = xs.some(x => x.vecchio);
  const rit = Math.max(0, ...xs.map(x => x.ritardo || 0)), chiuso = xs.every(x => x.aperto === false);
  const ultimo = Math.min(...xs.map(x => x.ora || Infinity)), motivo = xs.find(x => x.avviso)?.avviso || '';
  const parti = [vecchio ? `<b class="bs-old">${I.x} ${esc(motivoBreve(motivo))} · dati delle ${ora(agg)}</b>`
    : chiuso && Number.isFinite(ultimo) ? `Ultimo prezzo ${prezzoQuando(ultimo)}` : `Aggiornato alle ${ora(agg)}`];
  if (rit) parti.push(`dati ritardati ${rit} min`);
  if (chiuso) parti.push('mercato chiuso');
  else if (xs.some(x => x.aperto === false)) parti.push('alcuni mercati chiusi');
  return `<div class="bs-stato" title="${vecchio ? esc(motivo) : 'Fonte: ' + esc([...new Set(xs.map(x => x.fonte === 'twelvedata' ? 'Twelve Data' : 'Yahoo Finance'))].join(', '))}">${parti.join(' · ')}</div>`;
}

// ---------------------------------------------------------------- caricamento (solo widget visibili)
const fresco = x => x && Date.now() / 1000 - (x._preso || 0) < (x.aperto ? 120 : 900);
async function caricaPrezzi(lista, forza = false) {
  // un simbolo non valido si segna subito (senza chiederlo al server, che rifiuterebbe tutta la richiesta); uno che ha
  // appena dato errore aspetta un minuto e mezzo, a meno di «Aggiorna adesso»
  const validi = lista.filter(s => SIMBOLO_OK.test(String(s).trim().toUpperCase()) || (errori.set(s, 'Simbolo non valido'), false));
  const serve = validi.filter(s => forza || (!fresco(prezzi.get(s)) && !(Date.now() - (erroriQuando.get(s) || 0) < PAUSA_ERRORE)));
  const k = 'p:' + serve.join(',');
  if (!serve.length || inCorso.has(k)) return validi.length < lista.length;
  inCorso.add(k);
  try {
    const r = await api('borsa/prezzi?s=' + encodeURIComponent(serve.join(',')) + (forza ? '&aggiorna=1' : ''));
    for (const x of r.titoli || []) {
      if (x.errore) { errori.set(x.simbolo, x.errore); erroriQuando.set(x.simbolo, Date.now()); continue; }
      errori.delete(x.simbolo); erroriQuando.delete(x.simbolo);
      prezzi.set(x.simbolo, { ...x, _preso: Date.now() / 1000 });
    }
  } catch (e) { serve.forEach(s => { errori.set(s, e.message); erroriQuando.set(s, Date.now()); }); }
  finally { inCorso.delete(k); }
  return true;
}
async function caricaStorico(sym, p, forza = false) {
  const k = sym + '|' + p, x = storici.get(k);
  if (!forza && x && Date.now() / 1000 - x._preso < ({ '1G': 120, '5G': 600 }[p] || 3600) * (x.aperto === false ? 4 : 1)) return false;
  // I11: una seconda richiesta dello stesso grafico (due riquadri, o un doppio tocco) aspetta la prima e poi ridisegna:
  // prima tornava subito e il suo riquadro restava su «Carico il grafico…»
  if (storiciInCorso.has(k)) { await storiciInCorso.get(k); return true; }
  const richiesta = (async () => {
    try {
      const r = await api(`borsa/storico?s=${encodeURIComponent(sym)}&periodo=${p}${forza ? '&aggiorna=1' : ''}`);
      storici.set(k, { ...r, _preso: Date.now() / 1000 }); errori.delete(k);
    } catch (e) { errori.set(k, e.message); }
  })();
  storiciInCorso.set(k, richiesta);
  try { await richiesta; } finally { storiciInCorso.delete(k); }
  return true;
}
const storiciInCorso = new Map();

// ---------------------------------------------------------------- disegni
// la lineetta della giornata: un tratto e un'area leggera, del colore della variazione
function linea(pts, rif, cls = 'bs-spark') {
  if (!pts || pts.length < 2) return `<svg class="${cls}" viewBox="0 0 100 32" aria-hidden="true"></svg>`;
  const vs = pts.map(p => p[1]).concat(rif != null ? [rif] : []), lo = Math.min(...vs), hi = Math.max(...vs), r = hi - lo || 1;
  const n = pts.length - 1 || 1;
  const xy = pts.map(([, v], i) => [(i / n) * 100, 30 - ((v - lo) / r) * 28]);
  const d = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('');
  const base = rif != null ? 30 - ((rif - lo) / r) * 28 : null;
  return `<svg class="${cls}" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
    ${base != null ? `<line class="bs-rif" x1="0" x2="100" y1="${base.toFixed(2)}" y2="${base.toFixed(2)}"/>` : ''}
    <path class="bs-area" d="${d}L100 32L0 32Z"/><path class="bs-line" d="${d}"/></svg>`;
}

function rigaTitolo(sym, x, { grande = false } = {}) {
  if (!x) {
    const err = errori.get(sym);
    return `<div class="bs-row" data-bsym="${esc(sym)}"><span class="bs-id"><b>${esc(sym)}</b><small>${err ? esc(err) : 'Carico…'}</small></span></div>`;
  }
  const s = segno(x.variazione);
  return `<div class="bs-row ${s}" data-bsym="${esc(sym)}" role="button" tabindex="0" title="Apri il grafico di ${esc(x.nome)}">
    <span class="bs-id"><b>${esc(sym)}</b><small>${esc(x.nome)}</small></span>
    ${linea(x.linea, x.chiusura_prec)}
    <span class="bs-val"><b>${fmtPrezzo(x.prezzo, x)}${grande ? `<small> ${esc(valuta(x.valuta))}</small>` : ''}</b><span class="bs-pill">${grande ? fmtVar(x.variazione, x) + ' · ' : ''}${fmtPct(x.variazione_pct)}</span></span></div>`;
}

// nessuna fonte accesa: il widget spiega come attivarne una (niente richieste al server)
function senzaFonteHTML(m, titolo) {
  const head = `<div class="wg-mh"><span class="sb-ic sb-sm sb-blue" aria-hidden="true">${I.chart}</span><b>${titolo}</b></div>`;
  return `${head}<div class="bs-nofonte"><p>${m === 's' ? 'Serve una fonte dei dati.'
    : 'Per i dati di borsa serve una fonte: aggiungi la chiave gratuita di <b>Twelve Data</b> (twelvedata.com) in Impostazioni → Widget → Borsa.'}</p>
    <button type="button" class="btn tint sm" data-bs-fonte>${I.gear} ${m === 's' ? 'Attiva' : 'Attiva la borsa'}</button></div>`;
}

function titoliW(m, opz) {
  if (senzaFonte()) return senzaFonteHTML(m, 'Titoli');
  const lista = (opz.simboli?.length ? opz.simboli : predefiniti()).slice(0, m === 's' ? 1 : m === 'm' ? 4 : 8);
  if (m === 's') {
    const sym = lista[0], x = prezzi.get(sym);
    const head = `<div class="wg-mh"><span class="sb-ic sb-sm sb-blue" aria-hidden="true">${I.chart}</span><b>${esc(sym)}</b></div>`;
    if (!x) return `${head}<div class="wg-empty">${errori.get(sym) ? esc(errori.get(sym)) : 'Carico…'}</div>`;
    return `${head}<div class="bs-s ${segno(x.variazione)}" data-bsym="${esc(sym)}" role="button" tabindex="0">
      <small class="bs-s-nome">${esc(x.nome)}</small><b class="bs-s-p">${fmtPrezzo(x.prezzo, x)}</b>
      <span class="bs-pill">${fmtVar(x.variazione, x)} · ${fmtPct(x.variazione_pct)}</span>${linea(x.linea, x.chiusura_prec, 'bs-spark big')}</div>${stato([x])}`;
  }
  return `<div class="wg-mh"><span class="sb-ic sb-sm sb-blue" aria-hidden="true">${I.chart}</span><b>Titoli</b><span class="wg-mh-r"><button class="x-btn" data-bs-agg title="Aggiorna adesso">${I.refresh}</button></span></div>
    <div class="bs-list ${m}">${lista.map(s => rigaTitolo(s, prezzi.get(s), { grande: m === 'l' })).join('')}</div>${stato(lista.map(s => prezzi.get(s)))}`;
}

// il grafico: linea e area in SVG (si allarga con il riquadro), etichette in HTML, una linea verticale e il valore
// sotto il dito o il mouse. Una sola serie: verde se nel periodo sale, rossa se scende
export function graficoHTML(sym, p, key) {
  const x = storici.get(sym + '|' + p), err = errori.get(sym + '|' + p);
  const tabs = `<div class="bs-per" role="tablist">${PERIODI.map(q => `<button type="button" role="tab" data-bper="${q}" data-bkey="${esc(key)}" class="${q === p ? 'on' : ''}" aria-selected="${q === p}">${q}</button>`).join('')}</div>`;
  if (!x) return `<div class="bs-ch-top"><div><b>${esc(sym)}</b></div></div>${tabs}<div class="bs-chart wait"><span>${err ? esc(err) : 'Carico il grafico…'}</span></div>`;
  const pts = x.punti || [];
  // I11: nessun punto (mercato chiuso, titolo nuovo): un messaggio, non «Carico il grafico…» per sempre
  if (!pts.length) return `<div class="bs-ch-top"><div class="bs-ch-n"><b>${esc(x.nome || sym)}</b><small>${esc(sym)}</small></div></div>${tabs}<div class="bs-chart wait"><span>Nessun dato per questo periodo</span></div>`;
  const rif = x.riferimento, v = x.prezzo - rif, pct = rif ? v / rif * 100 : null, s = segno(v);
  const vs = pts.map(q => q[1]).concat(p === '1G' && x.chiusura_prec != null ? [x.chiusura_prec] : []);
  let lo = Math.min(...vs), hi = Math.max(...vs); const pad = (hi - lo || Math.abs(hi) * 0.01 || 1) * 0.08; lo -= pad; hi += pad;
  // i punti uno dopo l'altro (non in proporzione al tempo): notti e fine settimana non diventano lunghe linee dritte
  const W = 600, H = 220, t0 = pts[0][0], t1 = pts[pts.length - 1][0], n = pts.length - 1 || 1;
  const X = i => (i / n) * W, Y = q => H - ((q - lo) / (hi - lo)) * H;
  const d = pts.map(([, q], i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(q).toFixed(1)}`).join('');
  const griglia = [0.25, 0.5, 0.75].map(f => `<line class="bs-grid" x1="0" x2="${W}" y1="${H * f}" y2="${H * f}"/>`).join('');
  const prec = p === '1G' && x.chiusura_prec != null ? `<line class="bs-rif" x1="0" x2="${W}" y1="${Y(x.chiusura_prec).toFixed(1)}" y2="${Y(x.chiusura_prec).toFixed(1)}"/>` : '';
  const yl = [hi - pad, (hi + lo) / 2, lo + pad].map((q, i) => `<span style="top:${(Y(q) / H * 100).toFixed(1)}%">${fmtPrezzo(q, x)}</span>`).join('');
  return `<div class="bs-ch-top ${s}"><div class="bs-ch-n"><b>${esc(x.nome)}</b><small>${esc(sym)}${x.borsa ? ' · ' + esc(x.borsa) : ''}</small></div>
      <div class="bs-ch-p"><b>${fmtPrezzo(x.prezzo, x)} <small>${esc(valuta(x.valuta))}</small></b><span class="bs-pill">${fmtVar(v, x)} · ${fmtPct(pct)} <small>${NOME_PERIODO[p]}</small></span></div></div>
    ${tabs}
    <div class="bs-chart ${s}" data-bchart="${esc(sym + '|' + p)}" style="--n:${pts.length}">
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="Andamento di ${esc(x.nome)}, ${NOME_PERIODO[p]}">${griglia}${prec}
        <path class="bs-area" d="${d}L${W} ${H}L0 ${H}Z"/><path class="bs-line" d="${d}"/></svg>
      <div class="bs-y">${yl}</div>
      <div class="bs-x"><span>${quando(t0, p)}</span><span>${quando(t1, p)}</span></div>
      <div class="bs-cross" hidden><i></i><b></b></div></div>
    ${stato([['1G', '5G'].includes(p) ? { ...x, ora: pts.at(-1)?.[0] } : x])}`;
}

function graficoW(m, opz, w) {
  if (senzaFonte()) return senzaFonteHTML(m, 'Grafico titolo');
  const sym = opz.simbolo || simboloBase(), p = periodoScelto.get(w.id) || opz.periodo || '1M';
  return `<div class="bs-grafico ${m}">${graficoHTML(sym, p, w.id)}</div>`;
}

// ---------------------------------------------------------------- interazioni (delegate, una volta sola)
// valore sotto il dito o il mouse
function croce(e) {
  const ch = e.target.closest?.('[data-bchart]'); if (!ch) return;
  const x = storici.get(ch.dataset.bchart); if (!x?.punti?.length) return;
  const r = ch.getBoundingClientRect(), f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  const pts = x.punti, i = Math.round(f * (pts.length - 1)), best = pts[i];
  const per = ch.dataset.bchart.split('|')[1];
  const vs = x.punti.map(q => q[1]).concat(per === '1G' && x.chiusura_prec != null ? [x.chiusura_prec] : []);
  let lo = Math.min(...vs), hi = Math.max(...vs); const pad = (hi - lo || Math.abs(hi) * 0.01 || 1) * 0.08; lo -= pad; hi += pad;
  const fx = i / ((pts.length - 1) || 1), fy = 1 - (best[1] - lo) / (hi - lo);
  const c = $('.bs-cross', ch); c.hidden = false;
  c.style.setProperty('--x', (fx * 100).toFixed(2) + '%'); c.style.setProperty('--y', (fy * 100).toFixed(2) + '%');
  $('b', c).textContent = `${fmtPrezzo(best[1], x)} · ${quando(best[0], per)}`;
  c.classList.toggle('dx', fx > 0.6);
}
const nascondi = e => { const ch = e.target.closest?.('[data-bchart]'); if (ch) $('.bs-cross', ch).hidden = true; };
let collegato = false;
function collega() {
  if (collegato) return; collegato = true;
  document.addEventListener('pointermove', croce, { passive: true });
  document.addEventListener('pointerdown', croce, { passive: true });
  document.addEventListener('pointerleave', nascondi, true);
  document.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') nascondi(e); }, true);
  document.addEventListener('click', async e => {
    const per = e.target.closest('[data-bper]');
    if (per) {
      const key = per.dataset.bkey, box = per.closest('.bs-grafico, .bs-modal');
      periodoScelto.set(key, per.dataset.bper);
      const sym = box?.dataset.bsimbolo || layoutSimbolo(key);
      if (!sym) return;
      const disegna = () => { if (box?.isConnected) box.innerHTML = graficoHTML(sym, per.dataset.bper, key); };
      disegna();
      if (await caricaStorico(sym, per.dataset.bper)) disegna();
      return;
    }
    if (e.target.closest('#view [data-bs-fonte]')) {
      const { openSettings } = await import('./settings.js');
      openSettings('widget');
      return;
    }
    if (e.target.closest('[data-bs-agg]')) {
      const wg = e.target.closest('.wg'), w = wg && layoutDi(wg.dataset.wid);
      if (w && await caricaPrezzi(simboliDi(w), true)) ridisegna(w.id);
      return;
    }
    const row = e.target.closest('#view [data-bsym]');
    if (row) apriGrafico(row.dataset.bsym);
  });
  document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('#view [data-bsym]')) { e.preventDefault(); apriGrafico(e.target.dataset.bsym); } });
}
const layoutDi = id => layout().find(w => w.id === id);
const layoutSimbolo = id => { const w = layoutDi(id); return w?.tipo === 'grafico' ? (w.opzioni?.simbolo || simboloBase()) : null; };
const simboliDi = w => (w.opzioni?.simboli?.length ? w.opzioni.simboli : predefiniti()).slice(0, w.misura === 's' ? 1 : w.misura === 'm' ? 4 : 8);

// un tocco su un titolo: il suo grafico in una finestra, con i periodi
export async function apriGrafico(sym, p = '1G') {
  periodoScelto.set('modale', p);
  const m = modal({ title: 'Grafico', wide: true, body: `<div class="bs-modal bs-grafico l" data-bsimbolo="${esc(sym)}">${graficoHTML(sym, p, 'modale')}</div>` });
  if (await caricaStorico(sym, p)) { const b = $('.bs-modal', m.el); if (b) b.innerHTML = graficoHTML(sym, periodoScelto.get('modale') || p, 'modale'); }
}

// ---------------------------------------------------------------- opzioni: ricerca, aggiunta, rimozione, ordine
function cercaHTML(ph) {
  return `<div class="bs-cerca"><div class="row"><input class="in grow" data-bq placeholder="${ph}" autocomplete="off"><button type="button" class="btn dark" data-bqgo>${I.search} Cerca</button></div>
    <div class="bs-res" data-bres></div></div>`;
}
async function cerca(el) {
  const q = $('[data-bq]', el).value.trim(), box = $('[data-bres]', el);
  if (!q) { box.innerHTML = ''; return; }
  box.innerHTML = '<div class="muted">Cerco…</div>';
  try {
    const r = await api('borsa/cerca?q=' + encodeURIComponent(q));
    box.innerHTML = r.length ? r.map(x => `<button type="button" class="bs-ri" data-bpick="${esc(x.simbolo)}"><b>${esc(x.simbolo)}</b><span>${esc(x.nome)}</span><small>${esc([x.tipo, x.borsa].filter(Boolean).join(' · '))}</small>${I.plus}</button>`).join('')
      : '<div class="muted">Nessun titolo trovato. Prova con il simbolo, es. ENI.MI, AAPL, EURUSD=X, BTC-EUR</div>';
  } catch (e) { box.innerHTML = `<div class="muted">${esc(e.message)}</div>`; }
}
// la fonte dei dati: la chiave di Twelve Data e la scelta di Yahoo Finance (spenta di base). Nelle opzioni dei widget di
// borsa (richiusa, aperta se non c'è nessuna fonte) e in Impostazioni → Widget → Borsa (aperta)
export const YAHOO_AVVISO = 'Interfaccia non ufficiale di Yahoo: può smettere di funzionare e non è autorizzata dai termini di Yahoo. Usala solo per uso personale.';
const riassuntoFonte = () => {
  const y = conYahoo(), k = conChiave();
  return y && k ? 'Yahoo Finance, Twelve Data come riserva' : y ? 'Yahoo Finance' : k ? 'Twelve Data' : 'nessuna fonte attiva';
};
export const chiaveHTML = ({ aperto = false } = {}) => {
  const ha = conChiave();
  return `<details class="bs-key" ${aperto || senzaFonte() ? 'open' : ''}><summary>Fonte dei dati · ${riassuntoFonte()}</summary>
    <p class="muted"><b>Twelve Data</b> (twelvedata.com): crea una chiave gratuita e scrivila qui. Piano gratuito: titoli USA, ETF, cambi e cripto (niente Borsa Italiana), 8 richieste al minuto e 800 al giorno. La chiave resta sul ${dispositivo()}, nel database: la pagina non la vede.</p>
    <div class="row"><input class="in grow" type="password" data-bkey-in placeholder="${ha ? '••••••••• (lascia vuoto per non cambiarla)' : 'Chiave di Twelve Data'}" autocomplete="off">
      <button type="button" class="btn ghost sm" data-bkey-save>Salva chiave</button>${ha ? '<button type="button" class="btn danger sm" data-bkey-del>Togli</button>' : ''}</div>
    <label class="switch bs-yahoo"><span>Usa anche Yahoo Finance <small class="muted">(azioni italiane e indici, senza chiave)</small></span><input type="checkbox" data-byahoo ${conYahoo() ? 'checked' : ''}></label>
    <p class="muted bs-yahoo-nota">${YAHOO_AVVISO}${conYahoo() && ha ? ' Con la chiave, Twelve Data fa da riserva quando Yahoo non risponde.' : ''}</p></details>`;
};
// i dati già scaricati non valgono più quando cambia la fonte: si dimenticano e la Suite si ridisegna (changed)
function dimentica() { prezzi.clear(); storici.clear(); errori.clear(); erroriQuando.clear(); }
async function salvaYahoo(el, on) {
  try {
    await saveSettings({ borsa: { yahoo: on } });
    dimentica();
    toast(on ? 'Yahoo Finance acceso (solo uso personale)' : 'Yahoo Finance spento');
  } catch (e) { toast(e.message, 'err'); }
  const k = $('.bs-key', el); if (k) k.outerHTML = chiaveHTML({ aperto: true });
}
// W10: una chiave scritta nel campo e non salvata andrebbe persa in silenzio quando si preme «Fatto»
function chiaveNonSalvata(el) {
  if ($('[data-bkey-in]', el)?.value.trim()) throw new Error('Hai scritto la chiave di Twelve Data ma non l\'hai salvata: premi «Salva chiave» (o cancella il campo)');
}
async function salvaChiave(el, togli) {
  const v = $('[data-bkey-in]', el)?.value.trim();
  if (!togli && !v) return toast('Scrivi la chiave', 'err');
  if (togli && !(await confirmBox(conYahoo() ? 'Togliere la chiave di Twelve Data? Se Yahoo Finance non risponde non ci sarà una seconda fonte.'
    : 'Togliere la chiave di Twelve Data? Senza la chiave (e con Yahoo Finance spento) i widget di borsa non avranno dati.', { ok: 'Togli la chiave' }))) return;
  try {
    await saveSettings({ borsa: togli ? { togli_chiave: true } : { twelvedata_key: v } });
    dimentica();
    toast(togli ? 'Chiave di Twelve Data tolta' : 'Chiave di Twelve Data salvata');
    $('.bs-key', el).outerHTML = chiaveHTML({ aperto: true });
  } catch (e) { toast(e.message, 'err'); }
}

const titoliOpz = {
  html: opz => {
    const l = opz.simboli?.length ? opz.simboli : predefiniti();
    return `<label class="f">I tuoi titoli <small class="muted">(Piccolo mostra il primo, Medio i primi 4, Grande fino a 8)</small></label>
      <div class="bs-sel" data-bsel>${l.map(selRow).join('')}</div>
      ${cercaHTML('Cerca un titolo: Apple, ENI.MI, FTSE MIB, EUR/USD, Bitcoin…')}${chiaveHTML()}`;
  },
  bind(el, opz) {
    opz.simboli = [...(opz.simboli?.length ? opz.simboli : predefiniti())];
    bindYahoo(el);
    const ridisegnaSel = () => { $('[data-bsel]', el).innerHTML = opz.simboli.map(selRow).join('') || '<div class="muted">Nessun titolo: cercane uno qui sotto.</div>'; };
    bindCerca(el);
    el.addEventListener('click', e => {
      const pick = e.target.closest('[data-bpick]');
      if (pick) {
        if (opz.simboli.includes(pick.dataset.bpick)) return toast('Già nell\'elenco');
        if (opz.simboli.length >= 8) return toast('Al massimo 8 titoli', 'err');
        opz.simboli.push(pick.dataset.bpick); ridisegnaSel(); return;
      }
      const r = e.target.closest('[data-bsrow]'); if (!r) return bindChiave(e, el);
      const i = opz.simboli.indexOf(r.dataset.bsrow);
      if (e.target.closest('[data-bsdel]')) opz.simboli.splice(i, 1);
      if (e.target.closest('[data-bsup]') && i > 0) opz.simboli.splice(i - 1, 0, opz.simboli.splice(i, 1)[0]);
      if (e.target.closest('[data-bsdown]') && i < opz.simboli.length - 1) opz.simboli.splice(i + 1, 0, opz.simboli.splice(i, 1)[0]);
      ridisegnaSel();
    });
  },
  leggi: (el, opz) => { if (!opz.simboli?.length) throw new Error('Scegli almeno un titolo'); chiaveNonSalvata(el); return { ...opz, simboli: opz.simboli.slice(0, 8) }; },
};
const selRow = s => `<div class="bs-selr" data-bsrow="${esc(s)}"><b>${esc(s)}</b><span class="muted">${esc(prezzi.get(s)?.nome || '')}</span>
  <button type="button" class="x-btn" data-bsup title="Su">${I.left.replace('<svg', '<svg style="rotate:90deg"')}</button><button type="button" class="x-btn" data-bsdown title="Giù">${I.left.replace('<svg', '<svg style="rotate:-90deg"')}</button><button type="button" class="x-btn" data-bsdel title="Togli">${I.x}</button></div>`;
function bindCerca(el) {
  const go = debounce(() => cerca(el), 450);
  el.addEventListener('input', e => { if (e.target.matches('[data-bq]')) go(); });
  el.addEventListener('keydown', e => { if (e.target.matches('[data-bq]') && e.key === 'Enter') { e.preventDefault(); cerca(el); } });
  el.addEventListener('click', e => { if (e.target.closest('[data-bqgo]')) cerca(el); });
}
function bindChiave(e, el) {
  if (e.target.closest('[data-bkey-save]')) salvaChiave(el, false);
  if (e.target.closest('[data-bkey-del]')) salvaChiave(el, true);
}
// la scelta di Yahoo: un interruttore, si salva subito
function bindYahoo(el) {
  el.addEventListener('change', e => { if (e.target.matches('[data-byahoo]')) salvaYahoo(el, e.target.checked); });
}
// Impostazioni → Widget → Borsa: lo stesso blocco, dentro [data-bfonte], collegato una volta sola al pannello
export function bindFonte(pane) {
  pane.addEventListener('change', e => { const b = e.target.closest('[data-bfonte]'); if (b && e.target.matches('[data-byahoo]')) salvaYahoo(b, e.target.checked); });
  pane.addEventListener('click', e => { const b = e.target.closest('[data-bfonte]'); if (b) bindChiave(e, b); });
  pane.addEventListener('keydown', e => { const b = e.target.closest('[data-bfonte]'); if (b && e.target.matches('[data-bkey-in]') && e.key === 'Enter') { e.preventDefault(); salvaChiave(b, false); } });
}

const graficoOpz = {
  html: opz => `<label class="f">Titolo</label><div class="bs-sel" data-bsel>${selUno(opz.simbolo || simboloBase())}</div>
    ${cercaHTML('Cerca il titolo da mostrare…')}
    <label class="f">Periodo all'apertura</label><div class="seg" data-bpdef>${PERIODI.map(q => `<button type="button" data-v="${q}" class="${q === (opz.periodo || '1M') ? 'on' : ''}">${q}</button>`).join('')}</div>${chiaveHTML()}`,
  bind(el, opz) {
    opz.simbolo = opz.simbolo || simboloBase();
    bindCerca(el);
    bindYahoo(el);
    el.addEventListener('click', e => {
      const pick = e.target.closest('[data-bpick]');
      if (pick) { opz.simbolo = pick.dataset.bpick; $('[data-bsel]', el).innerHTML = selUno(opz.simbolo); return; }
      const b = e.target.closest('[data-bpdef] button');
      if (b) { $$('[data-bpdef] button', el).forEach(x => x.classList.toggle('on', x === b)); return; }
      bindChiave(e, el);
    });
  },
  leggi: (el, opz) => { chiaveNonSalvata(el); return { ...opz, periodo: $('[data-bpdef] .on', el)?.dataset.v || '1M' }; },
};
const selUno = s => `<div class="bs-selr"><b>${esc(s)}</b><span class="muted">${esc(prezzi.get(s)?.nome || '')}</span></div>`;

// ---------------------------------------------------------------- i due widget
registra('titoli', {
  nome: 'Titoli', desc: 'Azioni, ETF, indici, cambi e cripto: prezzo e variazione del giorno', icona: I.chart, colore: 'blue',
  misure: ['s', 'm', 'l'], predefinita: 'm', cls: () => 'bs-w', render: titoliW, opzioni: titoliOpz,
  riassunto: opz => (opz.simboli?.length ? opz.simboli : predefiniti()).join(' · '),
  carica: async w => { collega(); return senzaFonte() ? false : caricaPrezzi(simboliDi(w)); },
});
registra('grafico', {
  nome: 'Grafico titolo', desc: 'L\'andamento di un titolo: 1 giorno, 5 giorni, 1 mese, 6 mesi, 1 anno, 5 anni', icona: I.chart, colore: 'blue',
  misure: ['m', 'l'], predefinita: 'l', cls: () => 'bs-w', render: graficoW, opzioni: graficoOpz,
  riassunto: opz => `${opz.simbolo || simboloBase()} · ${opz.periodo || '1M'}`,
  carica: async w => { collega(); return senzaFonte() ? false : caricaStorico(w.opzioni?.simbolo || simboloBase(), periodoScelto.get(w.id) || w.opzioni?.periodo || '1M'); },
});
collega();

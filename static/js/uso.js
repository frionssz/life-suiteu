// ============ Utilizzo: quanto usi la Life SuiteU, giorno per giorno (widget «Utilizzo» della Suite) ============
// Il conteggio: ogni 30 secondi, se la pagina è in vista, l'app è sbloccata e l'hai usata negli ultimi 5 minuti (mouse,
// tastiera, rotella, tocco, scorrimento), il browser lo dice al server (POST /api/uso). Il server conta ogni minuto
// dell'orologio una volta sola (db.uso_segna): due schede, o il telefono insieme al Mac, non contano il doppio. Con il
// blocco automatico più breve di 5 minuti vale quello, così il segnale non tiene viva la sessione più del solito.
// Il widget (solo Medio): una casella per giorno, le settimane in colonna da lunedì a domenica, le più recenti a destra,
// come la mappa dell'utilizzo di Claude. Più minuti, più l'accento del tema è acceso (4 livelli rispetto al giorno più
// usato, ma almeno un'ora: i primi giorni pochi minuti non sembrano tanti). Si vedono le settimane che stanno nel
// widget; il tocco su una casella (sul telefono, dove non c'è il passaggio del mouse) dice giorno e tempo.
import { S, api } from './store.js';
import { $, esc, I, toast, today, parse, iso, addDays, mondayOf, GIORNI, MESI } from './util.js';
import { registra, ridisegna, layout } from './widgets.js';

const OGNI = 30000, PAUSA = 5 * 60000;
export const SETTIMANE = 40;            // colonne disegnate: il widget mostra le più recenti che ci stanno
let dati = null, caricato = 0, errore = '', inCorso = false;
let ultimaAttivita = 0, avviato = false;

// ---------------------------------------------------------------- numeri
export const fmtDurata = m => {
  m = Math.max(0, Math.round(+m || 0));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
};
// il riferimento della scala: il giorno più usato, ma almeno un'ora
export const riferimento = giorni => Math.max(60, ...Object.values(giorni || {}).map(Number).filter(Number.isFinite));
export const livello = (min, rif) => (!(min > 0) ? 0 : min >= rif * 0.75 ? 4 : min >= rif * 0.5 ? 3 : min >= rif * 0.25 ? 2 : 1);
const cap = s => s.replace(/^./, c => c.toUpperCase());

// ---------------------------------------------------------------- il widget
// d = { oggi: 'AAAA-MM-GG', giorni: { 'AAAA-MM-GG': minuti } } (dal server); senza dati: le caselle vuote
export function utilizzoHTML(d = dati, err = errore) {
  const oggiS = d?.oggi || today(), giorni = d?.giorni || {}, oggi = parse(oggiS), rif = riferimento(giorni);
  const lun = mondayOf(oggi), colonne = [];
  for (let w = 0; w < SETTIMANE; w++) {          // la settimana di oggi per prima: con row-reverse sta a destra
    const inizio = addDays(lun, -7 * w), celle = [];
    let mese = '';
    for (let g = 0; g < 7; g++) {
      const x = addDays(inizio, g), k = iso(x);
      if (x.getDate() === 1) mese = MESI[x.getMonth()].slice(0, 3);
      if (k > oggiS) { celle.push('<i class="uso-c vuota"></i>'); continue; }
      const m = +giorni[k] || 0;
      const quando = `${cap(GIORNI[x.getDay()])} ${x.getDate()} ${MESI[x.getMonth()]}${x.getFullYear() !== oggi.getFullYear() ? ' ' + x.getFullYear() : ''}`;
      celle.push(`<i class="uso-c${k === oggiS ? ' oggi' : ''}" data-l="${livello(m, rif)}" data-uso title="${esc(`${quando} · ${m ? fmtDurata(m) : 'nessun uso'}`)}"></i>`);
    }
    colonne.push(`<div class="uso-sett"><span class="uso-mese">${mese ? `<b>${mese}</b>` : ''}</span>${celle.join('')}</div>`);
  }
  let tot30 = 0;
  for (let i = 0; i < 30; i++) tot30 += +giorni[iso(addDays(oggi, -i))] || 0;
  const oggiMin = +giorni[oggiS] || 0, vuoto = !Object.values(giorni).some(m => +m > 0);
  const piede = err ? `<span class="uso-err" title="${esc(err)}">Utilizzo non disponibile</span>`
    : !d ? '<span>Carico…</span>'
      : vuoto ? '<span>Si conta da oggi, mentre usi l\'app</span>'
        : `<span>Ultimi 30 giorni · <b>${fmtDurata(tot30)}</b></span>`;
  const etichetta = d ? `Utilizzo della Life SuiteU: oggi ${fmtDurata(oggiMin)}, ultimi 30 giorni ${fmtDurata(tot30)}` : 'Utilizzo della Life SuiteU';
  return `<div class="wg-mh"><span class="sb-ic sb-sm sb-orange" aria-hidden="true">${I.clock}</span><b>Utilizzo</b>${d ? `<span class="wg-mh-r">Oggi ${fmtDurata(oggiMin)}</span>` : ''}</div>
    <div class="uso-corpo" role="img" aria-label="${esc(etichetta)}">
      <div class="uso-gg" aria-hidden="true"><span></span><span>lun</span><span></span><span>mer</span><span></span><span>ven</span><span></span><span></span></div>
      <div class="uso-mappa" aria-hidden="true">${colonne.join('')}</div></div>
    <div class="uso-piede">${piede}<span class="uso-leg" aria-hidden="true">Meno<i data-l="0"></i><i data-l="1"></i><i data-l="2"></i><i data-l="3"></i><i data-l="4"></i>Più</span></div>`;
}

// i dati si chiedono quando il widget si vede (widgets.js → carica), al massimo ogni 5 minuti o quando cambia il giorno;
// nel frattempo i minuti di oggi arrivano con la risposta di ogni segnale
async function carica() {
  if (inCorso || (dati && !errore && Date.now() - caricato < 5 * 60000 && dati.oggi === today())) return false;
  inCorso = true;
  try {
    const d = await api('uso?giorni=' + SETTIMANE * 7), prima = JSON.stringify(dati), err = errore;
    dati = { oggi: d.oggi, giorni: d.giorni || {} }; caricato = Date.now(); errore = '';
    return err !== '' || prima !== JSON.stringify(dati);
  } catch (e) {
    const cambia = errore !== (e.message || 'errore');
    errore = e.message || 'errore';
    return cambia;
  } finally { inCorso = false; }
}

const ridisegnaTutti = () => layout().filter(w => w.tipo === 'utilizzo').forEach(w => ridisegna(w.id));

registra('utilizzo', {
  nome: 'Utilizzo', desc: 'Quanto usi la Life SuiteU, giorno per giorno', icona: I.clock, colore: 'orange',
  misure: ['m'], predefinita: 'm', unico: true, render: () => utilizzoHTML(), carica,
});

// ---------------------------------------------------------------- il conteggio
// ora: per le prove (un'ora finta dopo l'ultima attività)
export async function segna(ora = Date.now()) {
  if (document.visibilityState !== 'visible' || !$('#lock')?.hidden) return false;
  const blocco = +S.settings?.security?.autolock_min || 0;
  const pausa = S.settings?.pin_set && blocco > 0 ? Math.min(PAUSA, blocco * 60000) : PAUSA;
  if (ora - ultimaAttivita > pausa) return false;
  let r;
  try { r = await api('uso', { method: 'POST' }); } catch { return false; }   // server non ancora aggiornato o spento: si riprova
  if (!dati || !r?.giorno || dati.giorni[r.giorno] === r.minuti) return true;
  dati = { oggi: r.giorno > dati.oggi ? r.giorno : dati.oggi, giorni: { ...dati.giorni, [r.giorno]: r.minuti } };
  ridisegnaTutti();
  return true;
}

export function initUso() {
  if (avviato) return;
  avviato = true;
  const attivo = () => { ultimaAttivita = Date.now(); };
  // all'apertura conta solo se la finestra è in primo piano (non una scheda riaperta da sola dietro le altre)
  if (document.hasFocus()) attivo();
  ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach(ev => document.addEventListener(ev, attivo, { passive: true, capture: true }));
  addEventListener('focus', attivo);
  setInterval(() => segna(), OGNI);
  // un tocco su una casella: giorno e tempo (sul telefono non c'è il suggerimento del mouse)
  document.addEventListener('click', e => {
    const c = e.target.closest?.('.wgt-utilizzo [data-uso]');
    if (c && !c.closest('.editing')) toast(c.title);
  });
}

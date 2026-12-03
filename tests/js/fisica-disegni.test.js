// Laboratorio fisica: catalogo e fisica coerenti, ogni variante si calcola (in fretta, con valori finiti) e si disegna
// (scena 2D, diagramma delle forze, grafici), la scheda della chat (valida, con errori, con HTML nel titolo), gli esempi.
import { prova, uguale, vero, contiene, nonContiene, htmlSicuro } from './prova.js';
import { catalogo, sceltaDiBase, leggiBlocco } from '/js/fisica/blocco.js';
import { FISICA, simula } from '/js/fisica/scene/index.js';
import { campiona } from '/js/fisica/motore.js';
import { dimensioneEsiste } from '/js/fisica/unita.js';
import { creaVista2d } from '/js/fisica/vista2d.js';
import { DISEGNI } from '/js/fisica/disegni2d.js';
import { SCENE3D } from '/js/fisica/disegni3d.js';
import { creaFBD } from '/js/fisica/corpolibero.js';
import { creaGrafici } from '/js/fisica/grafici.js';
import { drawFisica, opzioniDi } from '/js/fisica.js';
import { ESEMPI } from '/js/fislab.js';

const cat = await catalogo();
const fotogramma = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
const varianti = () => cat.elenco.flatMap(sc => sc.varianti.map(v => [sc, v]));

prova('ogni scena del catalogo ha la sua fisica, il disegno 2D e quello 3D (e viceversa)', () => {
  const ids = cat.elenco.map(s => s.id).sort();
  uguale(Object.keys(FISICA).sort(), ids, 'fisica');
  uguale(Object.keys(DISEGNI).sort(), ids, 'disegni 2D');
  uguale(Object.keys(SCENE3D).sort(), ids, 'disegni 3D');
});

prova('ogni grandezza del catalogo ha la sua unità', () => {
  for (const sc of cat.elenco) for (const [k, d] of [...Object.entries(sc.parametri), ...Object.entries(sc.grandezze), ...Object.entries(sc.canali)])
    if (d.tipo !== 'scelta' && d.tipo !== 'testo') vero(dimensioneEsiste(d.dim), `${sc.id}.${k}: grandezza «${d.dim}»`);
});

prova('ogni variante con i valori di base: calcolo veloce, durata e valori finiti, grandezze della variante', () => {
  for (const [sc, v] of varianti()) {
    const d = sceltaDiBase(cat, sc.id, v.id), t0 = performance.now();
    const m = simula(d), camp = campiona(m);
    const ms = performance.now() - t0;
    vero(ms < 400, `${sc.id}/${v.id}: ${ms.toFixed(0)} ms`);
    // le scene dei campi sono statiche (T = 0); le altre hanno una durata
    vero(m.statico ? m.T === 0 : m.T > 0 && Number.isFinite(m.T), `${sc.id}/${v.id}: durata ${m.T}`);
    for (const S of camp.stati) {
      for (const f of S.forze) vero(f.F.every(Number.isFinite) && f.da.every(Number.isFinite), `${sc.id}/${v.id}: forza ${f.tipo} non finita a t = ${S.t}`);
      for (const [k, x] of Object.entries(S.E)) vero(Number.isFinite(x), `${sc.id}/${v.id}: energia ${k} a t = ${S.t}`);
    }
    for (const k of Object.keys(m.riep)) vero(v.grandezze.includes(k) || sc.grandezze[k], `${sc.id}/${v.id}: grandezza «${k}» non nel catalogo`);
    for (const k of v.grafici) if (k !== 'energie') vero(sc.canali[k].tipo === 'curva' ? m.curve?.[k]?.x?.length : camp.canali[k], `${sc.id}/${v.id}: manca il canale «${k}»`);
  }
});

prova('disegno 2D, diagramma delle forze e grafici di ogni variante, senza errori', async () => {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:640px;height:420px;display:flex';
  document.body.appendChild(host);
  try {
    for (const [sc, v] of varianti()) {
      const d = sceltaDiBase(cat, sc.id, v.id), m = simula(d), camp = campiona(m), opz = { ...opzioniDi(d), componenti: true, velocita: true, accelerazione: true };
      const v2 = creaVista2d(host);
      v2.mostra(d, m, DISEGNI[sc.id], opz, camp);
      await fotogramma();
      // l'ultimo fotogramma è un istante con dei vettori (alla fine possono non essercene più)
      const iv = camp.stati.findIndex(S => S.forze.length || S.cin.length);
      for (const t of [0, m.T / 3, m.T, iv >= 0 ? camp.t[iv] : m.T]) v2.frame(t);
      const svg = v2.el.querySelector('svg').innerHTML;
      // vettori disegnati (le scene senza forze hanno almeno le velocità), il peso dove c'è
      const haP = camp.stati.some(S => S.forze.some(f => f.tipo === 'P'));
      if (camp.stati.some(S => S.forze.length || S.cin.length)) contiene(svg, 'class="fv ', `${sc.id}/${v.id}: nessun vettore disegnato`);
      if (haP && opz.forze !== false) contiene(svg, 'fv-P', `${sc.id}/${v.id}: manca il peso`);
      nonContiene(svg, 'NaN', `${sc.id}/${v.id}: posizione non valida nel disegno`);
      contiene(v2.svgAutonomo(), '<style>', `${sc.id}/${v.id}: SVG autonomo`);
      v2.dispose();
      const fbd = creaFBD(host);
      const Sm = m.stato(m.T / 2);
      fbd.mostra(Sm, { moto: m, camp }, { assi: 'lungo_il_piano', componenti: true });
      await fotogramma();
      const fsvg = fbd.el.querySelector('svg').innerHTML;
      if (Sm.forze.length) contiene(fsvg, 'N</text>', `${sc.id}/${v.id}: diagramma senza valori in newton`);
      nonContiene(fsvg, 'NaN', `${sc.id}/${v.id}: diagramma con posizioni non valide`);
      fbd.dispose();
      const gr = creaGrafici(host);
      gr.mostra(camp, v.grafici.filter(k => k !== 'energie').map(k => ({ k, ...sc.canali[k] })), true, m.T, m.curve || {});
      await fotogramma();
      gr.cursore(m.T / 2);
      vero(gr.el.querySelectorAll('.fgr-l').length >= v.grafici.length - 1, `${sc.id}/${v.id}: grafici mancanti`);
      gr.dispose();
    }
  } finally { host.remove(); }
});

// la scheda della chat, come la prepara visual.js
async function scheda(codice) {
  const box = document.createElement('figure');
  box.className = 'viz fis';
  box.innerHTML = '<div class="fis-head"></div><div class="fis-prev"></div><div class="viz-bar"></div>';
  box.style.cssText = 'width:520px';
  document.body.appendChild(box);
  await drawFisica(box, codice, { courseId: 'x' });
  return box;
}
prova('scheda della chat: anteprima, dati, verifica, domande; errore con «Chiedi al tutor di correggerla»', async () => {
  const b = await scheda(JSON.stringify({ scena: 'piano_inclinato', parametri: { theta: '30°', mu_s: 0.4, mu_d: 0.25 }, risultati: { a: '3,2 m/s²' }, domande: [{ testo: 'Quanto vale a?', grandezza: 'a' }] }));
  vero(b._fis && b._fis.key, 'scheda senza descrizione');
  contiene(b.innerHTML, 'Un risultato non torna');
  contiene(b.innerHTML, 'Mostra il risultato');
  contiene(b.innerHTML, 'data-fis-open');
  b.remove();
  const e = await scheda('{"scena": "buco_nero"}');
  vero(e.classList.contains('fis-err'), 'scheda d\'errore');
  contiene(e.innerHTML, 'data-fis-fix');
  contiene(e._fix, 'buco_nero');
  e.remove();
});

prova('HTML nel titolo, nelle domande e nei risultati resta testo', async () => {
  const x = '<img src=x onerror=alert(1)>';
  const b = await scheda(JSON.stringify({ scena: 'molla', titolo: x, domande: [{ testo: x }] }));
  htmlSicuro(b.innerHTML, 'scheda');
  nonContiene(b.innerHTML, '<img src=x');
  b.remove();
  const e = await scheda(JSON.stringify({ scena: x }));
  htmlSicuro(e.innerHTML, 'scheda d\'errore');
  e.remove();
});

prova('gli esempi del laboratorio sono blocchi validi', () => {
  for (const [k, , blocco] of ESEMPI) {
    const d = leggiBlocco(blocco, cat), m = simula(d);
    vero(m.statico || m.T > 0, k);
  }
});

prova('nelle dispense PDF la scena diventa un\'immagine SVG, senza posizioni sbagliate', async () => {
  const { printFigure } = await import('/js/visual.js');
  for (const b of [{ scena: 'proiettile', parametri: { v0: '20 m/s', alpha: '40°', aria: 'lineare', b: 0.05 } }, { scena: 'pendolo', variante: 'fisico' }]) {
    const h = await printFigure('fisica', JSON.stringify(b));
    contiene(h, '<figure class="svg"><img', b.scena);
    const svg = atob(h.match(/base64,([^"]+)/)[1]);
    nonContiene(svg, 'NaN', b.scena);
    contiene(svg, 'fv-P', b.scena);
  }
});

// Laboratorio fisica, controllo 2: ogni parametro di ogni variante al minimo e al massimo del suo cursore (gli altri ai
// valori di base), e ogni scelta (corpo, configurazione, particella…). Come fa il laboratorio: se i vincoli tra i
// parametri dicono di no si mostra il messaggio (va bene), altrimenti si calcola. Il calcolo non deve rompersi, non deve
// durare troppo e non deve mostrare NaN o Infinity: né nei risultati, né nella tabella dell'istante, né nel disegno 2D.
import { prova, vero } from './prova.js';
import { catalogo, sceltaDiBase, intervalloCursore, vincoli, rilevante } from '/js/fisica/blocco.js';
import { simula } from '/js/fisica/scene/index.js';
import { campiona } from '/js/fisica/motore.js';
import { valoriIstante, risultatiRighe, opzioniDi } from '/js/fisica.js';
import { creaVista2d } from '/js/fisica/vista2d.js';
import { DISEGNI } from '/js/fisica/disegni2d.js';

const cat = await catalogo();
const varianti = () => cat.elenco.flatMap(sc => sc.varianti.map(v => [sc, v]));
const NONFINITO = /NaN|Infinity|∞/;   // nei testi mostrati Infinity diventa «∞»

// tutti i casi: [scena, variante, nome del caso, parametri]
function casi() {
  const out = [];
  for (const [sc, v] of varianti()) {
    const base = sceltaDiBase(cat, sc.id, v.id);
    for (const k of [...v.parametri, ...v.iniziali]) {
      const def = sc.parametri[k];
      if (!def || !rilevante(sc, k, base.p)) continue;
      if (def.tipo === 'scelta') {
        for (const x of Object.keys(def.valori)) if (x !== base.p[k]) out.push([sc, v, `${k} = ${x}`, { ...base.p, [k]: x }]);
        continue;
      }
      const { lo, hi } = intervalloCursore(def, base.p);
      for (const [nome, x] of [['minimo', lo], ['massimo', hi]]) {
        if (!Number.isFinite(x)) continue;
        out.push([sc, v, `${k} al ${nome} (${x})`, { ...base.p, [k]: def.intero ? Math.round(x) : x }]);
      }
    }
  }
  return out;
}

function controlla(sc, v, p) {
  const d = { ...sceltaDiBase(cat, sc.id, v.id), p };
  if (vincoli(sc, v, p).length) return { saltato: true };
  const t0 = performance.now();
  let m;
  try { m = simula(d); } catch (e) {
    // un errore con un messaggio per chi usa il laboratorio va bene; un errore di programmazione no
    if (e instanceof TypeError || e instanceof RangeError || e instanceof ReferenceError) return { errore: `${e.name}: ${e.message}` };
    return { saltato: true };
  }
  const camp = campiona(m), ms = performance.now() - t0, prob = [];
  if (ms > 2000) prob.push(`${ms.toFixed(0)} ms`);
  // durata: finita (0 va bene solo se la scena finisce subito, es. ricade in 10⁻¹⁸ s con una massa enorme)
  if (!(m.statico ? m.T === 0 : m.T >= 0 && Number.isFinite(m.T))) prob.push(`durata ${m.T}`);
  for (const [s, n, x] of risultatiRighe(d, m.riep)) if (NONFINITO.test(String(x))) prob.push(`risultato ${n} = ${x}`);
  for (const S of camp.stati) {
    for (const r of valoriIstante(d, S)) if (NONFINITO.test(r[2])) { prob.push(`tabella a t = ${S.t.toPrecision(3)}: ${r[1]} = ${r[2]}`); break; }
    for (const f of S.forze) if (!f.F.every(Number.isFinite) || !f.da.every(Number.isFinite)) { prob.push(`forza ${f.tipo} a t = ${S.t.toPrecision(3)}`); break; }
    if (prob.length > 3) break;
  }
  return { prob, d, m, camp };
}

prova('ogni parametro al minimo e al massimo del cursore, e ogni scelta: niente errori, niente NaN né Infinity mostrati', () => {
  const errori = [];
  let fatti = 0, saltati = 0;
  for (const [sc, v, nome, p] of casi()) {
    const r = controlla(sc, v, p);
    if (r.saltato) { saltati++; continue; }
    fatti++;
    if (r.errore) errori.push(`${sc.id}/${v.id}, ${nome}: ${r.errore}`);
    else if (r.prob.length) errori.push(`${sc.id}/${v.id}, ${nome}: ${[...new Set(r.prob)].slice(0, 3).join('; ')}`);
  }
  vero(fatti > 100, `solo ${fatti} casi calcolati (${saltati} saltati per i vincoli)`);
  vero(!errori.length, `${errori.length} casi con problemi:\n${errori.slice(0, 40).join('\n')}`);
});

prova('disegno 2D ai limiti dei cursori: nessuna posizione NaN', async () => {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:640px;height:420px;display:flex';
  document.body.appendChild(host);
  const errori = [];
  try {
    for (const [sc, v, nome, p] of casi()) {
      const r = controlla(sc, v, p);
      if (r.saltato || r.errore) continue;
      const v2 = creaVista2d(host);
      try {
        v2.mostra(r.d, r.m, DISEGNI[sc.id], opzioniDi(r.d), r.camp);
        for (const t of [0, r.m.T / 2, r.m.T]) {
          v2.frame(t);
          const svg = v2.el.querySelector('svg')?.innerHTML || '';
          if (/NaN|Infinity/.test(svg)) { errori.push(`${sc.id}/${v.id}, ${nome}: NaN nel disegno a t = ${t}`); break; }
        }
      } catch (e) { errori.push(`${sc.id}/${v.id}, ${nome}: ${e.name}: ${e.message}`); }
      finally { v2.dispose(); }
    }
  } finally { host.remove(); }
  vero(!errori.length, `${errori.length} disegni con problemi:\n${errori.slice(0, 40).join('\n')}`);
});

prova('coppie di parametri ai limiti dei cursori (es. massa minima e angolo massimo): niente errori né NaN mostrati', () => {
  const errori = [];
  let fatti = 0;
  const t0 = performance.now();
  for (const [sc, v] of varianti()) {
    const base = sceltaDiBase(cat, sc.id, v.id);
    // i valori estremi di ogni parametro numerico che conta
    const estremi = [];
    for (const k of [...v.parametri, ...v.iniziali]) {
      const def = sc.parametri[k];
      if (!def || def.tipo === 'scelta' || !rilevante(sc, k, base.p)) continue;
      const { lo, hi } = intervalloCursore(def, base.p);
      estremi.push([k, [lo, hi].filter(Number.isFinite).map(x => (def.intero ? Math.round(x) : x))]);
    }
    for (let i = 0; i < estremi.length; i++) for (let j = i + 1; j < estremi.length; j++) {
      for (const a of estremi[i][1]) for (const b of estremi[j][1]) {
        const p = { ...base.p, [estremi[i][0]]: a, [estremi[j][0]]: b };
        const r = controlla(sc, v, p);
        if (r.saltato) continue;
        fatti++;
        const nome = `${estremi[i][0]} = ${a}, ${estremi[j][0]} = ${b}`;
        if (r.errore) errori.push(`${sc.id}/${v.id}, ${nome}: ${r.errore}`);
        else if (r.prob.length) errori.push(`${sc.id}/${v.id}, ${nome}: ${[...new Set(r.prob)].slice(0, 3).join('; ')}`);
      }
    }
  }
  vero(fatti > 300, `solo ${fatti} coppie calcolate`);
  vero(!errori.length, `${errori.length} coppie con problemi (${fatti} calcolate, ${((performance.now() - t0) / 1000).toFixed(1)} s):\n${errori.slice(0, 40).join('\n')}`);
});

prova('orbita: partenza quasi da ferma = orbita legata che cade sul pianeta, non «parabolica: alla velocità di fuga»', () => {
  // r0 = 7000 km, Terra, v0 = 0,001 m/s (il minimo del cursore): energia negativa, e = 1 − 10⁻¹⁴. La caduta radiale da r0
  // a R dura t = √(r0³/2μ)·[√(x(1−x)) + arccos √x], x = R/r0: circa 388 s
  const b = sceltaDiBase(cat, 'orbita', 'orbita');
  for (const extra of [{ v0: 0.001 }, { v0: 0.1 }, { v0: 0.001, angolo: 89 }]) {
    const d = { ...b, p: { ...b.p, ...extra } }, m = simula(d), p = d.p;
    const mu = 6.6743e-11 * p.M, x = p.R / p.r0;
    const tCaduta = Math.sqrt(p.r0 ** 3 / (2 * mu)) * (Math.sqrt(x * (1 - x)) + Math.acos(Math.sqrt(x)));
    vero(m.riep.E < 0, 'energia negativa: orbita legata');
    vero(!/parabolica|fuga|sfugge/.test(m.riep.regime), `${JSON.stringify(extra)}: mostrato «${m.riep.regime}» (energia ${m.riep.E.toExponential(2)} J < 0)`);
    vero(/cade/.test(m.riep.regime), `${JSON.stringify(extra)}: doveva cadere sul pianeta, mostrato «${m.riep.regime}»`);
    vero(Math.abs(m.T - tCaduta) < 0.02 * tCaduta, `${JSON.stringify(extra)}: impatto dopo ${m.T.toPrecision(4)} s, atteso ≈ ${tCaduta.toPrecision(4)} s`);
  }
});

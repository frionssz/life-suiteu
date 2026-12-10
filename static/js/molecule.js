// ============ MOLECOLE DEL TUTOR (blocco ```molecola) ============
// L'AI scrive SOLO un JSON con atomi (elemento, carica formale, doppietti) e legami: qui la molecola viene controllata
// (chem.js), messa sul foglio (mol2d.js) e disegnata in SVG:
// - struttura di Lewis con i doppietti, le cariche formali cerchiate, gli ioni tra parentesi quadre;
// - formula a scheletro per l'organica (cunei per gli stereocentri);
// - le formule limite di risonanza, una accanto all'altra con ↔;
// - sotto, la scheda informazioni: massa molare, forma VSEPR, ibridazione, angoli (del modello e, per i composti della
//   libreria, misurati), polarità, legami, numeri di ossidazione…
// Se qualcosa non torna non si disegna niente di sbagliato: c'è l'elenco dei problemi e un pulsante per chiedere al tutor
// di correggere. Nella pagina i colori vengono da app.css; scaricato o stampato il disegno porta con sé i colori chiari.
import { esc, I } from './util.js';
import { analizza, formulaBella, fmtNum, fmtCarica, fmtOx, MolError } from './chem.js';
import { geometria, polarita, reticolo } from './molgeom.js';
import { disposizione2D, direzioniLibere, organica } from './mol2d.js';
import { LIBRERIA, SPERIMENTALI, descrizione } from './molib.js';
import { ELEMENTI, FAMIGLIE, confBella, elettroniValenza } from './elements.js';
import { splitHTML, sizeBtnHTML, applySplit } from './split.js';
import { S } from './store.js';

const L_LEWIS = 42, L_SCHEL = 36, FS = 15;
const MENO = '−';
const f1 = v => Math.round(v * 10) / 10;

// ---------------------------------------------------------------- calcoli comuni (una volta per molecola)
// una molecola già letta: analisi, geometria 3D, disposizioni 2D (fatte la prima volta che servono), voce della libreria
export function prepara(code) {
  const an = analizza(code);
  const m = { code: typeof code === 'string' ? code : JSON.stringify(code, null, 1), an, lay: {} };
  if (!an.ok) return m;
  m.geo = geometria(an);
  m.pol = polarita(an, m.geo);
  m.ret = reticolo(an);
  m.lib = voceLibreria(an);
  m.organica = organica(an);
  return m;
}
export function disposizione(m, vista) {
  const k = vista === 'scheletro' ? 'scheletro' : 'lewis';
  if (!m.lay[k]) m.lay[k] = disposizione2D(m.an, { scheletro: k === 'scheletro', geo: m.geo });
  return m.lay[k];
}
// lo stesso composto della libreria (stessa formula, stessa carica, stessi legami): per i valori misurati
const impronta = an => `${an.hill}|${an.carica}|` + an.bonds.filter(b => b.kind === 'cov').map(b => [an.atoms[b.a].e.s, an.atoms[b.b].e.s].sort().join('') + Math.round(2 * (an.risonanza?.ordini?.[b.i] ?? b.order))).sort().join(',');
let impronteLib = null;
function voceLibreria(an) {
  if (!impronteLib) {
    impronteLib = new Map();
    for (const v of LIBRERIA) { try { const a = analizza(descrizione(v)); if (a.ok) impronteLib.set(impronta(a), v); } catch { } }
  }
  return impronteLib.get(impronta(an)) || null;
}

// ---------------------------------------------------------------- etichette e misure del testo
const largh = t => [...t].reduce((s, c) => s + (/[A-Z]/.test(c) ? 10 : /[a-z]/.test(c) ? 8 : /[₀-₉⁺⁻]/.test(c) ? 6.5 : 7), 0);
const SUB = '₀₁₂₃₄₅₆₇₈₉';
// l'etichetta di un atomo: nella Lewis il simbolo; nello scheletro i carboni non si scrivono (sono i vertici) e gli
// altri atomi portano i loro idrogeni (OH, NH₂), a sinistra se il legame arriva da destra (HO–, H₂N–)
function etichetta(an, i, lay, pos) {
  const a = an.atoms[i];
  if (!lay.scheletro) return { testo: a.e.s, w: largh(a.e.s), visibile: true };
  const drawnNb = a.cov.filter(x => lay.visibili.has(x.j));
  const hidH = a.cov.filter(x => !lay.visibili.has(x.j) && an.atoms[x.j].e.s === 'H').length;
  if (a.e.s === 'C' && drawnNb.length && !a.fc) return { visibile: false, w: 0 };
  const hs = hidH ? 'H' + (hidH > 1 ? SUB[hidH] : '') : '';
  const destra = drawnNb.length && drawnNb.every(x => pos[x.j][0] - pos[i][0] > 0.2);
  const testo = destra ? hs + a.e.s : a.e.s + hs;
  return { testo, w: largh(testo), visibile: true, simbolo: a.e.s, hPrima: destra && !!hs };
}
// quanto accorciare un legame vicino a un'etichetta, nella sua direzione
const vuoto = (lab, dx, dy) => (lab.visibile ? Math.min((lab.w / 2 + 2) / Math.max(Math.abs(dx), 1e-6), 9 / Math.max(Math.abs(dy), 1e-6)) + 1.5 : 0);
const qTesto = q => (q === 0 ? '' : (Math.abs(q) > 1 ? Math.abs(q) : '') + (q > 0 ? '+' : MENO));

// ---------------------------------------------------------------- SVG di una formula
// forma: indice della formula limite (0 = quella scritta); restituisce {s (contenuto), box}
function disegno(m, lay, forma = 0, ox = 0, oy = 0) {
  const an = m.an, SC = lay.scheletro ? L_SCHEL : L_LEWIS, form = an.risonanza?.forme?.[forma] || null;
  const P = lay.pos.map(p => (p ? [ox + p[0] * SC, oy - p[1] * SC] : null));
  const vis = i => lay.visibili.has(i) && P[i];
  const labs = an.atoms.map(a => (vis(a.i) ? etichetta(an, a.i, lay, lay.pos) : { visibile: false, w: 0 }));
  const ordine = b => (form ? form.ordini[b.i] : b.order);
  const lpOf = i => (form ? form.lp[i] : an.atoms[i].lp);
  const fcOf = i => (form ? form.fc[i] : an.atoms[i].fc);
  let s = '', minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
  const grow = (x, y, r = 0) => { minx = Math.min(minx, x - r); maxx = Math.max(maxx, x + r); miny = Math.min(miny, y - r); maxy = Math.max(maxy, y + r); };
  const anelloDi = (x, y) => (an.anelli || []).filter(r => r.atoms.includes(x) && r.atoms.includes(y)).sort((p, q) => p.atoms.length - q.atoms.length)[0];
  // legami
  for (const b of an.bonds) {
    if (!vis(b.a) || !vis(b.b) || b.kind === 'ion') continue;
    const p1 = P[b.a], p2 = P[b.b], dx = p2[0] - p1[0], dy = p2[1] - p1[1], d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    const g1 = vuoto(labs[b.a], ux, uy), g2 = vuoto(labs[b.b], ux, uy);
    const a1 = [p1[0] + ux * g1, p1[1] + uy * g1], a2 = [p2[0] - ux * g2, p2[1] - uy * g2];
    const line = (q1, q2, cls = 'mx-b') => `<path class="${cls}" d="M${f1(q1[0])} ${f1(q1[1])}L${f1(q2[0])} ${f1(q2[1])}"/>`;
    const nx = -uy, ny = ux;
    if (b.kind === 'hb') { s += line(a1, a2, 'mx-hb'); continue; }
    const w = lay.cunei.get(b.i), o = ordine(b);
    if (w && o === 1) {
      const [from, to] = w.da === b.a ? [a1, a2] : [a2, a1];
      if (w.tipo === 'su') s += `<path class="mx-w" d="M${f1(from[0])} ${f1(from[1])}L${f1(to[0] + nx * 3.6)} ${f1(to[1] + ny * 3.6)}L${f1(to[0] - nx * 3.6)} ${f1(to[1] - ny * 3.6)}Z"/>`;
      else for (let k = 1; k <= 6; k++) { const t = k / 6.5, cx = from[0] + (to[0] - from[0]) * t, cy = from[1] + (to[1] - from[1]) * t, hw = 3.8 * t; s += `<path class="mx-hh" d="M${f1(cx + nx * hw)} ${f1(cy + ny * hw)}L${f1(cx - nx * hw)} ${f1(cy - ny * hw)}"/>`; }
      continue;
    }
    if (o === 1) { s += line(a1, a2); continue; }
    if (o === 3) { s += line(a1, a2) + line([a1[0] + nx * 4, a1[1] + ny * 4], [a2[0] + nx * 4, a2[1] + ny * 4]) + line([a1[0] - nx * 4, a1[1] - ny * 4], [a2[0] - nx * 4, a2[1] - ny * 4]); continue; }
    const r = anelloDi(b.a, b.b);
    if (r && r.atoms.every(i => P[i])) {
      // in un anello: la seconda linea dentro l'anello, un po' più corta
      const c = r.atoms.reduce((acc, i) => [acc[0] + P[i][0] / r.atoms.length, acc[1] + P[i][1] / r.atoms.length], [0, 0]);
      const mid = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2], sgn = (c[0] - mid[0]) * nx + (c[1] - mid[1]) * ny > 0 ? 1 : -1;
      const sh = 0.14 * d, off = 5 * sgn;
      const b1 = [p1[0] + ux * Math.max(g1, sh) + nx * off, p1[1] + uy * Math.max(g1, sh) + ny * off], b2 = [p2[0] - ux * Math.max(g2, sh) + nx * off, p2[1] - uy * Math.max(g2, sh) + ny * off];
      s += line(a1, a2) + line(b1, b2);
    } else s += line([a1[0] + nx * 2.7, a1[1] + ny * 2.7], [a2[0] + nx * 2.7, a2[1] + ny * 2.7]) + line([a1[0] - nx * 2.7, a1[1] - ny * 2.7], [a2[0] - nx * 2.7, a2[1] - ny * 2.7]);
  }
  // atomi: etichette, doppietti (solo Lewis), cariche
  const monoIone = i => an.componenti[an.compOf[i]].atoms.length === 1 && an.tipo !== 'molecola';
  for (const a of an.atoms) {
    const i = a.i;
    if (!vis(i)) continue;
    const [x, y] = P[i], lab = labs[i];
    grow(x, y, 8);
    s += `<circle class="mx-hit" data-i="${i}" cx="${f1(x)}" cy="${f1(y)}" r="13"/>`;
    const q = fcOf(i);
    if (lab.visibile) {
      const cls = `mx-t mx-e-${a.e.s}`;
      let txt = esc(lab.testo).replace(/([₀-₉])/g, '<tspan class="mx-sub">$1</tspan>');
      if (lay.scheletro && q) txt += `<tspan class="mx-sup" dy="-6">${qTesto(q)}</tspan>`;
      if (!lay.scheletro && monoIone(i) && q > 0) txt += `<tspan class="mx-sup" dy="-6">${qTesto(q)}</tspan>`;
      // nello scheletro, con gli H davanti, il simbolo resta sopra l'atomo: il testo si sposta a sinistra
      const shift = lab.hPrima ? -(lab.w - largh(lab.simbolo)) / 2 : lab.simbolo && lab.testo.length > lab.simbolo.length ? (lab.w - largh(lab.simbolo)) / 2 : 0;
      s += `<text class="${cls}" x="${f1(x + shift)}" y="${f1(y + 5.2)}" text-anchor="middle">${txt}</text>`;
      grow(x + shift, y, lab.w / 2 + 3);
    }
    if (lay.scheletro) continue;
    // direzioni dei legami (sullo schermo y va in giù: si torna agli angoli "matematici")
    const used = a.cov.filter(q => vis(q.j)).map(q => Math.atan2(-(P[q.j][1] - y), P[q.j][0] - x));
    const k = lpOf(i) || 0, u = a.U || 0;
    const dirs = direzioniLibere(used, k + u);
    const rr = t => (lab.w / 2) * Math.abs(Math.cos(t)) + 8 * Math.abs(Math.sin(t)) + 5;
    dirs.forEach((t, n) => {
      const r = rr(t), cx = x + r * Math.cos(t), cy = y - r * Math.sin(t), px = -Math.sin(t), py = -Math.cos(t);
      if (n < k) s += `<circle class="mx-lp" cx="${f1(cx + px * 3.1)}" cy="${f1(cy + py * 3.1)}" r="1.9"/><circle class="mx-lp" cx="${f1(cx - px * 3.1)}" cy="${f1(cy - py * 3.1)}" r="1.9"/>`;
      else s += `<circle class="mx-lp" cx="${f1(cx)}" cy="${f1(cy)}" r="2.1"/>`;
      grow(cx, cy, 5);
    });
    // carica formale cerchiata (negli ioni monoatomici la dice già la parentesi)
    if (q && !monoIone(i)) {
      const t = direzioniLibere([...used, ...dirs], 1)[0] ?? Math.PI / 4, r = rr(t) + (dirs.length ? 11 : 6), cx = x + r * Math.cos(t), cy = y - r * Math.sin(t);
      s += `<g class="mx-q"><circle cx="${f1(cx)}" cy="${f1(cy)}" r="6"/><text x="${f1(cx)}" y="${f1(cy + 3.6)}" text-anchor="middle">${Math.abs(q) > 1 ? Math.abs(q) : ''}${q > 0 ? '+' : MENO}</text></g>`;
      grow(cx, cy, 8);
    }
  }
  // ioni: tra parentesi quadre con la carica (i cationi monoatomici, come Na⁺, senza parentesi)
  if (an.tipo !== 'molecola') {
    for (const ids of lay.parti) {
      const c = an.componenti[an.compOf[ids[0]]];
      if (!c.carica || (ids.length === 1 && c.carica > 0)) continue;
      const pts = ids.filter(i => P[i]).map(i => P[i]);
      const bx0 = Math.min(...pts.map(p => p[0])) - (lay.scheletro ? 16 : 22), bx1 = Math.max(...pts.map(p => p[0])) + (lay.scheletro ? 16 : 22);
      const by0 = Math.min(...pts.map(p => p[1])) - (lay.scheletro ? 16 : 24), by1 = Math.max(...pts.map(p => p[1])) + (lay.scheletro ? 16 : 24);
      s += `<path class="mx-br" d="M${f1(bx0 + 6)} ${f1(by0)}H${f1(bx0)}V${f1(by1)}H${f1(bx0 + 6)}M${f1(bx1 - 6)} ${f1(by0)}H${f1(bx1)}V${f1(by1)}H${f1(bx1 - 6)}"/>`;
      s += `<text class="mx-qt" x="${f1(bx1 + 3)}" y="${f1(by0 + 7)}">${qTesto(c.carica)}</text>`;
      grow(bx0, by0); grow(bx1 + 18, by1);
    }
  }
  return { s, box: [minx, miny, maxx, maxy] };
}

// tutto l'SVG di una vista: 'lewis', 'scheletro' o 'risonanza' (le formule limite in fila, con ↔ in mezzo)
export function svgVista(m, vista, { standalone = false, meta = '' } = {}) {
  const lay = disposizione(m, vista);
  let s = '', box;
  if (vista === 'risonanza' && m.an.risonanza.forme.length > 1) {
    const forme = m.an.risonanza.forme, perRiga = forme.length > 4 ? 3 : forme.length;
    const parti = forme.map((_, k) => disegno(m, lay, k));
    const w = Math.max(...parti.map(p => p.box[2] - p.box[0])), h = Math.max(...parti.map(p => p.box[3] - p.box[1]));
    const gapX = 46, gapY = 30;
    forme.forEach((_, k) => {
      const row = Math.floor(k / perRiga), col = k % perRiga, p = parti[k];
      const tx = col * (w + gapX) - p.box[0] + (w - (p.box[2] - p.box[0])) / 2, ty = row * (h + gapY) - p.box[1] + (h - (p.box[3] - p.box[1])) / 2;
      s += `<g transform="translate(${f1(tx)} ${f1(ty)})">${p.s}</g>`;
      if (col < perRiga - 1 && k < forme.length - 1) s += `<text class="mx-res" x="${f1((col + 1) * w + col * gapX + gapX / 2)}" y="${f1(row * (h + gapY) + h / 2 + 7)}" text-anchor="middle">↔</text>`;
      else if (k < forme.length - 1) s += `<text class="mx-res" x="${f1((col + 1) * w + col * gapX + 12)}" y="${f1(row * (h + gapY) + h / 2 + 7)}" text-anchor="middle">↔</text>`;
    });
    const rows = Math.ceil(forme.length / perRiga);
    box = [-6, -6, perRiga * w + (perRiga - 1) * gapX + 26, rows * h + (rows - 1) * gapY + 6];
  } else {
    const d = disegno(m, lay, 0);
    s = d.s; box = [d.box[0] - 6, d.box[1] - 6, d.box[2] + 6, d.box[3] + 6];
  }
  const [x0, y0, x1, y1] = box, vw = Math.ceil(x1 - x0), vh = Math.ceil(y1 - y0);
  const title = esc(m.an.spec.nome || formulaBella(m.an.formula, m.an.carica));
  if (!standalone) return { svg: `<svg class="mx" viewBox="${f1(x0)} ${f1(y0)} ${vw} ${vh}" role="img" aria-label="${title}">${s}</svg>`, w: vw, h: vh };
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f1(x0)} ${f1(y0)} ${vw} ${vh}" width="${vw}" height="${vh}"><title>${title}</title>`
      + (meta ? `<metadata id="ls-molecola">${esc(meta)}</metadata>` : '')
      + `<style>${PRINT_CSS}</style><rect x="${f1(x0)}" y="${f1(y0)}" width="${vw}" height="${vh}" fill="#fff"/>${s}</svg>`, w: vw, h: vh,
  };
}
const EL_LIGHT = { O: '#c62828', N: '#1f5fbf', S: '#876000', P: '#b14b00', F: '#2e7d32', Cl: '#2e7d32', Br: '#8e2a10', I: '#6a1b9a', B: '#a0522d', Xe: '#00747f', Kr: '#00747f', Na: '#5e35b1', K: '#5e35b1', Li: '#5e35b1', Ca: '#5e35b1', Mg: '#5e35b1', Mn: '#5e35b1' };
const PRINT_CSS = '.mx-b,.mx-hh{fill:none;stroke:#1d1d1f;stroke-width:1.6;stroke-linecap:round}.mx-hb{fill:none;stroke:#6e6e73;stroke-width:1.4;stroke-dasharray:2 3.5;stroke-linecap:round}'
  + '.mx-w{fill:#1d1d1f}.mx-lp{fill:#1d1d1f}.mx-hit{fill:transparent}.mx-br{fill:none;stroke:#1d1d1f;stroke-width:1.5}'
  + 'text{font-family:-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif}.mx-t{font-size:15px;font-weight:600;fill:#1d1d1f}'
  + '.mx-sub{font-size:11px;baseline-shift:-3px}.mx-sup{font-size:10.5px;font-weight:700}.mx-q circle{fill:#fff;stroke:#1d1d1f;stroke-width:1.1}.mx-q text{font-size:10px;font-weight:700;fill:#1d1d1f}'
  + '.mx-qt{font-size:13px;font-weight:700;fill:#1d1d1f}.mx-res{font-size:22px;fill:#1d1d1f}'
  + Object.entries(EL_LIGHT).map(([e, c]) => `.mx-e-${e}{fill:${c}}`).join('');

// ---------------------------------------------------------------- scheda informazioni
const centrale = an => an.atoms.filter(a => a.vsepr && !a.vsepr.terminale && !a.vsepr.isolato && a.vsepr.m >= 2 && a.e.s !== 'H')
  .sort((x, y) => y.vsepr.m - x.vsepr.m || (x.e.en ?? 9) - (y.e.en ?? 9))[0] || null;
const elencoIt = xs => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);
const sigla = s => s.replace(/X(\d)/, (_, d) => 'X' + SUB[d]).replace(/E(\d)/, (_, d) => 'E' + SUB[d]);
function angoliCentro(m, c) {
  const xs = m.geo.misure.angoli.filter(x => x.centro === c.i).map(x => f1(x.gradi));
  return [...new Set(xs)].sort((a, b) => a - b);
}
export function schedaHTML(m, { compatta = false } = {}) {
  const an = m.an, sp = m.lib ? SPERIMENTALI[m.lib.k] || {} : {};
  const chips = [], det = [];
  const tipo = { molecola: 'Molecola', ione: `Ione (carica ${fmtCarica(an.carica)})`, 'composto ionico': 'Composto ionico' }[an.tipo];
  chips.push(`<span class="mi-chip">${tipo}</span>`);
  const c = an.tipo === 'composto ionico' ? null : centrale(an);
  if (c?.vsepr?.forma) {
    const v = c.vsepr, angs = angoliCentro(m, c).filter(x => x < 179.9 || angoliCentro(m, c).length === 1);
    chips.push(`<span class="mi-chip strong" title="${esc(`Attorno a ${c.id}: ${v.SN} domini (${v.m} legami, ${v.E} doppiett${v.E === 1 ? 'o' : 'i'}), geometria elettronica ${v.elettronica}`)}">${esc(v.forma[0].toUpperCase() + v.forma.slice(1))} · ${sigla(v.sigla)}</span>`);
    if (v.ibrido) chips.push(`<span class="mi-chip">${esc(c.e.s)} ${esc(v.ibrido)}</span>`);
    if (angs.length) {
      const mis = [...new Set((sp.angoli || []).map(x => x[1]))];
      chips.push(`<span class="mi-chip" title="Angoli del modello calcolato dall'app${mis.length ? '; tra parentesi quelli misurati (NIST)' : ''}">${angs.slice(0, 3).map(a => fmtNum(a, a % 1 ? 1 : 0) + '°').join(' · ')}${mis.length ? ` <small>(mis. ${mis.slice(0, 3).map(a => fmtNum(a, a % 1 ? 1 : 0) + '°').join(' · ')})</small>` : ''}</span>`);
    }
  }
  if (m.pol?.definita) chips.push(`<span class="mi-chip ${m.pol.polare ? 'pol' : ''}">${m.pol.polare ? 'Polare' : 'Apolare'}${sp.mu != null ? ` <small>(μ ${fmtNum(sp.mu, 2)} D)</small>` : ''}</span>`);
  if (an.risonanza?.forme.length > 1) chips.push(`<span class="mi-chip">${an.risonanza.forme.length} formule limite</span>`);
  // dettagli
  const comp = an.composizione.map(x => `<div class="mi-bar"><span>${esc(x.s)}</span><i style="--p:${f1(x.perc)}%"></i><b>${fmtNum(x.perc, 2)}%</b></div>`).join('');
  det.push(`<div class="mi-sec"><h5>Massa molare</h5><p><b>${an.massa.testo} g/mol</b> <small>(incertezza ±${fmtNum(an.massa.inc, an.massa.decimali)}, pesi atomici IUPAC${an.carica && an.tipo === 'ione' ? '; con la massa degli elettroni dello ione' : ''})</small> · ${an.elettroniValenza} elettroni di valenza</p>${comp}</div>`);
  const centri = an.atoms.filter(a => a.vsepr?.forma && a.vsepr.m >= 2 && a.e.s !== 'H');
  if (centri.length) {
    const righe = centri.slice(0, 12).map(a => {
      const v = a.vsepr, angs = angoliCentro(m, a).filter(x => x < 179.9 || angoliCentro(m, a).length === 1);
      return `<tr><td>${esc(a.id)}</td><td>${sigla(v.sigla)}</td><td>${esc(v.forma)}</td><td>${esc(v.ibrido || '')}</td><td>${angs.slice(0, 3).map(x => fmtNum(x, x % 1 ? 1 : 0) + '°').join(', ')}</td></tr>`
        + (v.motivo ? `<tr class="mi-why"><td></td><td colspan="4">${esc(v.motivo)}</td></tr>` : '');
    }).join('');
    det.push(`<div class="mi-sec"><h5>Forma attorno agli atomi (VSEPR)</h5><table class="mi-tab"><thead><tr><th>Atomo</th><th>Tipo</th><th>Forma</th><th>Ibrid.</th><th>Angoli</th></tr></thead><tbody>${righe}</tbody></table>${centri.length > 12 ? `<small>…e altri ${centri.length - 12} atomi (tocca un atomo nel disegno)</small>` : ''}</div>`);
  }
  // legami per tipo
  const tipi = new Map();
  for (const b of an.bonds) {
    const A = an.atoms[b.a], B = an.atoms[b.b], o = an.risonanza?.ordini?.[b.i] ?? b.order;
    const k = `${[A.e.s, B.e.s].sort().join('–')}|${f1(o)}|${b.kind}`;
    const pm = m.geo.misure.legami.find(x => x.b === b.i)?.pm;
    if (!tipi.has(k)) tipi.set(k, { nome: [A.e.s, B.e.s].sort().join('–'), o, kind: b.kind, classe: b.classe, dchi: b.dchi, ion: b.ionicita, pm: [], n: 0 });
    const t = tipi.get(k); t.n++; if (pm) t.pm.push(pm);
  }
  const ordName = nomeOrdine;
  const rowsL = [...tipi.values()].map(t => {
    if (t.kind === 'hb') return `<tr><td>${t.nome}</td><td colspan="3">legame a idrogeno (${t.n})</td></tr>`;
    if (t.kind === 'ion') return `<tr><td>${t.nome}</td><td>ionico</td><td>tra ioni di carica opposta${t.dchi != null ? ` <small>(Δχ ${fmtNum(t.dchi, 2)})</small>` : ''}</td><td></td></tr>`;
    const pm = t.pm.length ? t.pm.reduce((s, x) => s + x, 0) / t.pm.length : null;
    const mis = (sp.legami || []).filter(x => x[0].split('–').sort().join('–') === t.nome).map(x => x[1]);
    return `<tr><td>${t.nome} ${t.n > 1 ? `<small>×${t.n}</small>` : ''}</td><td>${ordName(f1(t.o) === Math.round(t.o) ? Math.round(t.o) : t.o)}</td><td>${esc(t.classe || '')}${t.dchi != null ? ` <small>(Δχ ${fmtNum(t.dchi, 2)})</small>` : ''}</td><td>${pm ? `${fmtNum(pm, 0)} pm` : ''}${mis.length ? ` <small>(mis. ${mis.map(x => fmtNum(x, 1)).join(', ')})</small>` : ''}</td></tr>`;
  }).join('');
  det.push(`<div class="mi-sec"><h5>Legami</h5><table class="mi-tab"><thead><tr><th>Legame</th><th>Tipo</th><th>Carattere</th><th>Lunghezza</th></tr></thead><tbody>${rowsL}</tbody></table></div>`);
  if (an.risonanza?.forme.length > 1) {
    const medi = [...new Set(an.bonds.filter(b => b.kind === 'cov' && an.risonanza.ordini[b.i] % 1).map(b => `${[an.atoms[b.a].e.s, an.atoms[b.b].e.s].sort().join('–')} ${fmtNum(an.risonanza.ordini[b.i], 2)}`))];
    det.push(`<div class="mi-sec"><h5>Risonanza</h5><p>${an.risonanza.forme.length} formule limite equivalenti${an.risonanza.troppe ? ' (ne mostro le prime)' : ''}: la molecola vera è una via di mezzo (ibrido di risonanza)${medi.length ? `, con ordine di legame medio ${elencoIt(medi)}` : ''}.</p></div>`);
  }
  const oxs = [...new Map(an.atoms.filter(a => a.ox != null).map(a => [`${a.e.s}${fmtOx(a.ox)}`, `${a.e.s} ${fmtOx(a.ox)}`])).values()];
  if (oxs.length) det.push(`<div class="mi-sec"><h5>Numeri di ossidazione</h5><p>${oxs.join(' · ')}</p></div>`);
  if (an.stereo?.centri.length || an.stereo?.doppi.length) {
    const st = an.stereo.centri.map(cc => `${an.atoms[cc.i].id} ${cc.voluto || '?'}`).concat(an.stereo.doppi.map(d => `${an.atoms[d.a].id}=${an.atoms[d.c].id} ${d.voluto || 'E'}`));
    det.push(`<div class="mi-sec"><h5>Stereochimica</h5><p>${st.join(' · ')}</p></div>`);
  }
  if (m.ret) {
    const r = m.ret, mis = sp.reticolo;
    det.push(`<div class="mi-sec"><h5>Reticolo cristallino</h5><p>${r.tipo ? `${r.schematico ? 'Disposizione schematica, tipo ' : 'Tipo '}<b>${esc(r.tipo)}</b>, coordinazione ${r.cn.join(':')}` : esc(r.motivo)}${r.a ? `; lato della cella ≈ ${fmtNum(r.a, 0)} pm${mis ? ` (misurato ${fmtNum(mis.a, 1)})` : ''}; densità ≈ ${fmtNum(r.densita, 2)} g/cm³${mis ? ` (misurata ${fmtNum(mis.densita, 3)})` : ''}` : ''}.${r.schematico ? ' Con ioni poliatomici la cella vera è più complicata: qui gli ioni sono messi come nel salgemma.' : ''}</p></div>`);
  }
  const note = an.note.map(p => `<li>${esc(p.testo)}</li>`).join('') + (an.spec.nota ? `<li>${esc(an.spec.nota)}</li>` : '') + (m.lib?.nota && m.lib.nota !== an.spec.nota ? `<li>${esc(m.lib.nota)}</li>` : '');
  if (note) det.push(`<div class="mi-sec"><h5>Da sapere</h5><ul>${note}</ul></div>`);
  if (m.lib?.dove) det.push(`<div class="mi-sec"><h5>Dove si incontra</h5><p>${esc(m.lib.dove)}</p></div>`);
  const iupac = an.spec.iupac || m.lib?.iupac;
  return `<div class="mol-info${compatta ? ' compatta' : ''}">
    ${iupac && iupac.toLowerCase() !== (an.spec.nome || '').toLowerCase() ? `<div class="mi-iupac">IUPAC: ${esc(iupac)}</div>` : ''}
    <div class="mi-chips">${chips.join('')}</div>
    <details class="mi-det"><summary>Tutti i dati</summary>${det.join('')}<p class="mi-src">Calcolati dall'app: masse IUPAC, forma con la VSEPR, lunghezze dalle misure NIST.${m.lib ? ' I valori «mis.» sono misurati (NIST, CRC).' : ''}</p></details>
  </div>`;
}

const nomeOrdine = o => (o === 1 ? 'singolo' : o === 2 ? 'doppio' : o === 3 ? 'triplo' : `ordine ${fmtNum(o, Number.isInteger(o * 2) ? 1 : 2)}`);

// ---------------------------------------------------------------- scheda dell'elemento (toccando un atomo)
// I dati dell'elemento (elements.js, con le loro fonti), dove sta nella tavola periodica e cosa fa in questa molecola.
const SUPN = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const ioneTxt = (s, q) => s + (Math.abs(q) > 1 ? [...String(Math.abs(q))].map(d => SUPN[d]).join('') : '') + (q > 0 ? '⁺' : '⁻');
export function massaElemento(e) {
  if (!e.stabile) return `[${Math.round(e.massa)}] <small>(numero di massa dell'isotopo più stabile)</small>`;
  const d = (String(e.inc).split('.')[1] || '').length;
  return `${fmtNum(e.massa, d)} u <small>(± ${fmtNum(e.inc, d)})</small>`;
}
// la massa in breve, per i riquadri: al massimo tre decimali; [ ] per gli elementi senza isotopi stabili
export const massaBreve = e => (e.stabile ? fmtNum(e.massa, Math.min(3, (String(e.inc).split('.')[1] || '').length)) : `[${Math.round(e.massa)}]`);
// i dati dell'elemento, uguali nella scheda dell'atomo e in quella della tavola periodica: [etichetta, html].
// Dove il dato non c'è si scrive «non noto»; i numeri di ossidazione vuoti sono «nessuno» per i gas nobili (non ne hanno)
// e «non noto» per gli elementi superpesanti (da Db in su), dove il dato manca
export function datiElemento(e) {
  const rc = e.rc.map((r, k) => (r ? `${r}${k ? ` <small>(${['', 'doppio', 'triplo'][k]})</small>` : ''}` : null)).filter(Boolean);
  return {
    massa: ['Massa atomica', massaElemento(e)],
    conf: ['Configurazione', confBella(e.conf) + (e.prevista ? ' <small>(prevista)</small>' : '')],
    en: ['Elettronegatività', e.en != null ? `${fmtNum(e.en, 2)} <small>(Pauling)</small>` : 'non nota'],
    valenza: ['Elettroni di valenza', String(elettroniValenza(e))],
    rc: ['Raggio covalente', rc.length ? rc.join(' · ') + ' pm' : 'non noto'],
    rvdw: ['Raggio di van der Waals', e.rvdw ? `${e.rvdw} pm` : 'non noto'],
    ox: ['N. di ossidazione comuni', e.ox.length ? e.ox.map(fmtOx).join(', ') : e.z > 104 ? 'non noti' : 'nessuno'],
  };
}
// dove sta un elemento nella tavola: [riga, colonna]. Righe 1-7 i periodi, la 8 è lo spazio, 9 e 10 lantanidi e attinidi
export const cella = x => (x.gruppo != null ? [x.periodo, x.gruppo] : [x.periodo === 6 ? 9 : 10, 3 + x.z - (x.periodo === 6 ? 57 : 89)]);
// la tavola periodica in piccolo: l'elemento evidenziato, contornati gli altri elementi della molecola
function tavolaHTML(e, presenti) {
  const celle = ELEMENTI.map(x => {
    const [r, c] = cella(x);
    const cls = x.s === e.s ? ' sel' : presenti.has(x.s) ? ' pres' : '';
    return `<i class="pt-c pt-${x.famiglia}${cls}" style="grid-area:${r}/${c}" title="${x.z} ${x.s} · ${esc(x.nome)}">${x.s === e.s ? x.s : ''}</i>`;
  }).join('');
  return `<div class="pt" aria-hidden="true">${celle}<i class="pt-c pt-ph" style="grid-area:6/3"></i><i class="pt-c pt-ph" style="grid-area:7/3"></i></div>`;
}
export function schedaElementoHTML(m, i, { compatta = false } = {}) {
  const an = m.an, a = an.atoms[i], e = a.e, v = a.vsepr || {};
  const posto = e.gruppo != null ? `gruppo ${e.gruppo} · periodo ${e.periodo} · blocco ${e.blocco}` : `${e.famiglia === 'la' ? 'lantanidi' : 'attinidi'} · periodo ${e.periodo} · blocco f`;
  const d = datiElemento(e), dati = [d.massa, d.conf, d.en, d.valenza, d.rc, d.rvdw, d.ox];
  // cosa fa nella molecola
  const ruolo = [];
  const legami = an.bonds.filter(b => b.kind === 'cov' && (b.a === i || b.b === i));
  if (legami.length) {
    const lst = legami.map(b => {
      const j = b.a === i ? b.b : b.a, o = an.risonanza?.ordini?.[b.i] ?? b.order, pm = m.geo.misure.legami.find(x => x.b === b.i)?.pm;
      return `<button type="button" class="linkish" data-mol-atom="${j}">${esc(an.atoms[j].id)}</button> <small>(${nomeOrdine(f1(o) === Math.round(o) ? Math.round(o) : o)}${pm ? `, ${fmtNum(pm, 0)} pm` : ''})</small>`;
    });
    ruolo.push(['Legato a', lst.join(', ')]);
  }
  const hb = an.bonds.filter(b => b.kind === 'hb' && (b.a === i || b.b === i)).map(b => an.atoms[b.a === i ? b.b : b.a].id);
  if (hb.length) ruolo.push(['Legame a idrogeno con', esc(hb.join(', '))]);
  if (!a.cov.length && a.fc) {
    const r = m.ret, cat = a.fc > 0, cn = r?.tipo ? r.cn[cat ? 0 : 1] : null;
    ruolo.push(['Ione', `${ioneTxt(e.s, a.fc)} (${cat ? 'catione' : 'anione'})${cn ? `; nel cristallo ha ${cn} vicini di carica opposta` : ''}`]);
  } else ruolo.push(['Carica formale', fmtCarica(a.fc)]);
  ruolo.push(['Doppietti liberi', `${a.lp}${a.U ? ` · ${a.U} elettron${a.U === 1 ? 'e spaiato' : 'i spaiati'}` : ''}`]);
  if (v.forma) ruolo.push(['Forma attorno', `${esc(v.forma)} (${sigla(v.sigla)})${v.ibrido ? `, ${esc(v.ibrido)}` : ''}`]);
  else if (v.ibrido && e.s !== 'H') ruolo.push(['Ibridazione', esc(v.ibrido)]);
  const angs = a.cov.length >= 2 ? angoliCentro(m, a) : [];
  if (angs.length) ruolo.push(['Angoli', angs.slice(0, 4).map(x => fmtNum(x, x % 1 ? 1 : 0) + '°').join(', ')]);
  if (v.motivo) ruolo.push(['Perché', esc(v.motivo)]);
  if (a.ox != null) ruolo.push(['N. di ossidazione', fmtOx(a.ox)]);
  if (a.arom) ruolo.push(['Anello', 'aromatico']);
  const sc = an.stereo?.centri.find(c => c.i === i);
  if (sc) ruolo.push(['Stereocentro', sc.voluto ? `configurazione ${sc.voluto}` : 'sì']);
  const dl = rows => `<dl class="me-dl">${rows.map(([k, x]) => `<dt>${k}</dt><dd>${x}</dd>`).join('')}</dl>`;
  const presenti = new Set(an.atoms.map(x => x.e.s));
  return `<div class="mol-el${compatta ? ' compatta' : ''}">
    <div class="me-top">
      <div class="me-tile pt-${e.famiglia}"><small>${e.z}</small><b>${e.s}</b><small>${massaBreve(e)}</small></div>
      <div class="me-name"><b>${esc(e.nome)}</b><span>${esc(FAMIGLIE[e.famiglia] || '')}</span><small>${posto}</small></div>
      <button type="button" class="icon-btn xs me-x" data-mol-atom="" title="Chiudi la scheda dell'elemento" aria-label="Chiudi la scheda dell'elemento">${I.x}</button>
    </div>
    <div class="me-cols">${dl(dati)}${tavolaHTML(e, presenti)}</div>
    <div class="me-mol"><h5>Nella molecola: <span class="me-id">${esc(a.id)}</span></h5>${dl(ruolo)}</div>
  </div>`;
}
// mette (o toglie, con i = null) la scheda dell'elemento in box (il laboratorio, una molecola della chat, il modello 3D da
// solo): prende il posto della scheda informazioni finché l'atomo resta scelto. onPick(j): tocchi un atomo nella scheda
export function setAtomo(box, m, i, { compatta = false, onPick = null } = {}) {
  if (!box) return;
  const old = box.querySelector(':scope > .mol-el'), info = box.querySelector(':scope > .mol-info');
  if (i == null || !m.an.atoms[i]) { old?.remove(); if (info) info.hidden = false; return; }
  const t = document.createElement('div');
  t.innerHTML = schedaElementoHTML(m, i, { compatta });
  const card = t.firstElementChild;
  card._pick = onPick;
  if (old) old.replaceWith(card);
  else if (info) info.before(card);
  else { const bar = box.querySelector(':scope > .viz-bar'); if (bar) bar.before(card); else box.append(card); }
  if (info) info.hidden = true;
}
document.addEventListener('click', e => {
  const b = e.target.closest?.('[data-mol-atom]'), card = b?.closest('.mol-el');
  if (!card?._pick) return;
  card._pick(b.dataset.molAtom === '' ? null : +b.dataset.molAtom);
});

// ---------------------------------------------------------------- disegno interattivo (chat e laboratorio)
const VISTE = m => [['lewis', 'Lewis'], ...(m.organica ? [['scheletro', 'Scheletro']] : []), ...(m.an.risonanza?.forme.length > 1 ? [['risonanza', `Risonanza (${m.an.risonanza.forme.length})`]] : [])];
export const vistaIniziale = m => (m.organica && m.an.atoms.filter(a => a.e.s !== 'H').length >= 6 ? 'scheletro' : 'lewis');
export const vistePulsanti = (m, v) => `<div class="mol-views seg">${VISTE(m).map(([k, l]) => `<button type="button" data-mol-view="${k}" class="${k === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;

function tipAtomo(m, i) {
  const a = m.an.atoms[i], v = a.vsepr || {};
  const righe = [`<b>${esc(a.id)} · ${esc(a.e.nome)}</b>`];
  righe.push(`<span>Carica formale ${fmtCarica(a.fc)} · ${a.lp} doppiett${a.lp === 1 ? 'o' : 'i'}${a.U ? ` · ${a.U} elettron${a.U === 1 ? 'e spaiato' : 'i spaiati'}` : ''}</span>`);
  if (v.forma) righe.push(`<span>${esc(v.forma)} (${sigla(v.sigla)}), ${esc(v.ibrido || '')}</span>`);
  else if (v.ibrido && a.e.s !== 'H') righe.push(`<span>${esc(v.ibrido)}</span>`);
  if (a.ox != null) righe.push(`<small>Numero di ossidazione ${fmtOx(a.ox)}</small>`);
  return righe.join('');
}
// mette il disegno in host (con il suggerimento sugli atomi); ctl: {svg, select, setVista, destroy}
// scala: quanto si può ingrandire rispetto alla misura naturale (nella chat poco, nel laboratorio di più)
export function montaDisegno(host, m, vista, { onSelect = () => {}, scala = 1.35 } = {}) {
  let sel = null;
  const draw = () => {
    const { svg: s, w, h } = svgVista(m, vista);
    host.innerHTML = s + '<div class="mx-tip" hidden></div>';
    const svg = host.querySelector('svg');
    svg.style.maxWidth = Math.round(w * scala) + 'px';
    svg.style.maxHeight = Math.round(h * scala) + 'px';
    if (sel != null) svg.querySelector(`.mx-hit[data-i="${sel}"]`)?.classList.add('sel');
  };
  draw();
  const tip = () => host.querySelector('.mx-tip');
  const place = el => {
    const h = host.getBoundingClientRect(), r = el.getBoundingClientRect(), t = tip();
    t.hidden = false;
    const tw = t.offsetWidth, th = t.offsetHeight;
    let x = r.left - h.left + r.width / 2 - tw / 2, y = r.top - h.top - th - 6;
    if (y < 4) y = r.bottom - h.top + 6;
    t.style.left = Math.max(4, Math.min(h.width - tw - 4, x)) + 'px';
    t.style.top = Math.max(4, y) + 'px';
  };
  // il suggerimento compare passando sopra un atomo; l'atomo scelto (toccato) ha la sua scheda dell'elemento
  const show = el => { if (!el) return; tip().innerHTML = tipAtomo(m, +el.dataset.i); place(el); };
  host.addEventListener('pointerover', e => { if (e.pointerType === 'touch') return; const h = e.target.closest?.('.mx-hit'); if (h) show(h); });
  host.addEventListener('pointerout', e => { const h = e.target.closest?.('.mx-hit'); if (h && !h.contains(e.relatedTarget)) tip().hidden = true; });
  const ctl = {
    get vista() { return vista; },
    get selected() { return sel; },
    select(i) {
      sel = i == null ? null : i;
      host.querySelectorAll('.mx-hit.sel').forEach(x => x.classList.remove('sel'));
      tip().hidden = true;
      if (sel != null) host.querySelector(`.mx-hit[data-i="${sel}"]`)?.classList.add('sel');
    },
    setVista(v) { vista = v; draw(); if (sel != null) ctl.select(sel); },
    destroy() { },
  };
  host.addEventListener('click', e => {
    const h = e.target.closest('.mx-hit');
    const i = h ? +h.dataset.i : null;
    ctl.select(i === sel ? null : i);
    onSelect(sel);
    host.dispatchEvent(new CustomEvent('ls:molsel', { bubbles: true, detail: { i: sel } }));
  });
  return ctl;
}

// ---------------------------------------------------------------- file .molecola.svg
// il disegno (chiaro, su fondo bianco) con dentro la descrizione della molecola: si riapre nel laboratorio
export const isMoleculeFile = mat => /\.molecola\.svg$/i.test(mat?.filename || '');
export const exportOf = (m, getVista) => async () => ({ blob: new Blob([svgVista(m, getVista(), { standalone: true, meta: m.code }).svg], { type: 'image/svg+xml' }), ext: 'molecola.svg' });
export function moleculeFile(code) {
  const m = prepara(code);
  if (!m.an.ok) throw new MolError(m.an.errori[0].testo);
  return new Blob([svgVista(m, vistaIniziale(m), { standalone: true, meta: m.code }).svg], { type: 'image/svg+xml' });
}
export function readMoleculeFile(svgText) {
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  const meta = doc.getElementById('ls-molecola')?.textContent;
  if (!meta) throw new Error('questo file non contiene la descrizione di una molecola');
  const m = prepara(meta);
  // una molecola che non torna (formula o legami sbagliati, file modificato a mano) si dice, invece di aprire una finestra vuota (L9)
  if (!m.an.ok) throw new MolError(m.an.errori?.[0]?.testo || 'la molecola descritta nel file non torna');
  return { code: meta, m };
}

// ---------------------------------------------------------------- nella chat
export function keyOf(code) {
  const s = String(code).replace(/\s+/g, ' ').trim();
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}
const titolo = m => m.an.spec.nome || m.lib?.nome || formulaBella(m.an.formula, m.an.carica);
export const sottotitolo = m => `${formulaBella(m.an.formula, m.an.carica)} · ${m.an.massa.testo} g/mol`;
// la scheda informazioni c'è se l'esame la vuole (fuori dagli esami, cioè nell'assistente, sempre)
const schedaFor = id => { const c = id && S.courses.find(x => x.id === id), f = c?.features?.molecole; return !c || !!(f?.on && f.scheda !== false); };

// problemi: niente disegno, l'elenco di cosa non torna e un pulsante per chiedere al tutor di correggere
function erroreHTML(titoloTxt, problemi, code, conTutor) {
  return `<div class="mol-head"><i class="mol-ic err">${I.x}</i><span class="circ-t"><b>Questa molecola non torna</b><small>${esc(titoloTxt)}</small></span></div>
    <ul class="mol-probs">${problemi.map(p => `<li>${esc(p)}</li>`).join('')}</ul>
    <div class="mol-err-acts">${conTutor ? `<button type="button" class="btn ghost sm" data-mol-fix>${I.chat} Chiedi al tutor di correggerla</button>` : ''}
      <details><summary>Vedi la descrizione</summary><pre><code>${esc(code)}</code></pre></details></div>`;
}
export function drawMolecule(box, code, o = {}) {
  let m;
  try { m = prepara(code); } catch (e) {
    const msg = e instanceof MolError ? e.message : 'la descrizione non si riesce a leggere';
    box.className = 'viz mol mol-err';
    box.innerHTML = erroreHTML('descrizione non valida', [msg[0].toUpperCase() + msg.slice(1) + '.'], code, !!o.courseId);
    box._fix = `La molecola che hai scritto non si riesce a leggere: ${msg}. Riscrivi il blocco \`\`\`molecola corretto.`;
    return;
  }
  const an = m.an;
  if (!an.ok) {
    box.className = 'viz mol mol-err';
    const errs = an.errori.map(p => p.testo[0].toUpperCase() + p.testo.slice(1) + (p.testo.endsWith('.') ? '' : '.'));
    box.innerHTML = erroreHTML(an.spec.nome || an.formula, errs, typeof code === 'string' ? code : JSON.stringify(code, null, 1), !!o.courseId);
    box._fix = `La molecola «${an.spec.nome || an.formula}» che hai scritto non torna:\n${an.errori.map(p => '- ' + p.testo).join('\n')}\nCorreggi il blocco \`\`\`molecola.`;
    return;
  }
  const base = keyOf(m.code);
  const same = [...(box.closest('.msgs') || document).querySelectorAll('figure.mol')].filter(f => f !== box && f._mol?.base === base).length;
  const key = `${base}.${same}`;
  box.dataset.key = key;
  let vista = vistaIniziale(m);
  box._mol = { key, base, m, code: m.code };
  box._title = titolo(m);
  box._export = exportOf(m, () => vista);
  const msgs = box.closest('.msgs'), atEnd = msgs && msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 60;
  box.querySelector('.mol-head').innerHTML = `<i class="mol-ic">${I.molecule}</i><span class="circ-t"><b>${esc(titolo(m))}</b><small>${esc(sottotitolo(m))}</small></span><span class="circ-go">Nel laboratorio ${I.right}</span>`;
  const draw = box.querySelector('.mol-draw');
  draw.insertAdjacentHTML('beforebegin', vistePulsanti(m, vista));
  draw.innerHTML = '';
  // un atomo scelto nel disegno, nel modello 3D o nella scheda dell'elemento: tutti e tre lo seguono
  const pick = i => { ctl.select(i); box._v3?.select(i); setAtomo(box, m, i, { compatta: true, onPick: pick }); };
  const ctl = montaDisegno(draw, m, vista, { onSelect: pick });
  box._view = ctl;
  box._pick = pick;
  box.querySelector('.mol-views').addEventListener('click', e => {
    const b = e.target.closest('[data-mol-view]'); if (!b) return;
    vista = b.dataset.molView; ctl.setVista(vista);
    box.querySelectorAll('[data-mol-view]').forEach(x => x.classList.toggle('on', x === b));
  });
  if (schedaFor(o.courseId)) box.querySelector('.viz-bar')?.insertAdjacentHTML('beforebegin', schedaHTML(m, { compatta: true }));
  setChat3D(box, view3dFor(o.courseId));
  if (atEnd) msgs.scrollTop = msgs.scrollHeight;
  box.dispatchEvent(new CustomEvent('ls:molecule', { bubbles: true }));
}

// ---------------------------------------------------------------- il modello 3D sotto il disegno, nella chat
// Quando il laboratorio non è a schermo (finestra stretta, PDF accanto, telefono): il pulsante «Modello 3D» apre il
// modello sotto la struttura, con la maniglia in mezzo e i pulsanti a scatti (split.js), come «Vista 3D» dei circuiti.
// C'è finché l'esame ha il laboratorio acceso con il modello 3D; Three.js si carica solo aprendolo.
const view3dFor = id => { const c = id && S.courses.find(x => x.id === id), f = c?.features?.molecole; return !!(f?.on && f.modello3d !== false); };
export function setChat3D(box, on) {
  const btn = box.querySelector('[data-m3d]');
  if (on && !btn && box._mol) {
    box.querySelector('.viz-bar')?.insertAdjacentHTML('beforeend', `<button type="button" class="btn ghost sm" data-m3d>${I.cube} Modello 3D</button>`);
    box.querySelector('[data-m3d]')?.addEventListener('click', e => toggle3D(box, e.currentTarget));
  } else if (!on && btn) {
    if (box._v3) toggle3D(box, btn);
    btn.remove();
  }
}
let open3D = null;   // nella chat un solo modello 3D aperto alla volta (ognuno usa la scheda grafica)
function closeDuo(box) {
  const duo = box.querySelector(':scope > .mol-duo'), draw = duo?.querySelector(':scope > .mol-draw');
  if (duo) { if (draw) duo.before(draw); duo.remove(); }
  box.querySelector('.mol-head [data-lab-size]')?.remove();
}
async function toggle3D(box, btn) {
  if (box._v3) {
    box._v3.dispose(); box._v3 = null;
    closeDuo(box);
    btn.innerHTML = `${I.cube} Modello 3D`;
    if (open3D === box) open3D = null;
    return;
  }
  if (open3D && open3D !== box && open3D._v3) toggle3D(open3D, open3D.querySelector('[data-m3d]'));
  btn.disabled = true;
  try {
    const m3 = await import('./molecule3d.js');
    const draw = box.querySelector('.mol-draw'), duo = document.createElement('div'), wrap = document.createElement('div');
    duo.className = 'mol-duo';
    wrap.className = 'mol-3d';
    draw.before(duo);
    duo.append(draw);
    duo.insertAdjacentHTML('beforeend', splitHTML());
    duo.append(wrap);
    box.querySelector('.mol-head')?.insertAdjacentHTML('beforeend', sizeBtnHTML('2d'));
    applySplit(duo);   // le misure scelte, prima di creare il modello (che nasce già della misura giusta)
    box._v3 = m3.createMolViewer(wrap, { onPick: i => box._pick?.(i) });
    wrap.querySelector('.c3-ui')?.insertAdjacentHTML('afterbegin', sizeBtnHTML('3d', ''));
    applySplit(duo);
    box._v3.show(box._mol.m);
    if (box._view?.selected != null) box._v3.select(box._view.selected);
    open3D = box;
    btn.innerHTML = `${I.x} Chiudi il modello 3D`;
    duo.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } catch (err) {
    console.error(err);
    box._v3?.dispose?.(); box._v3 = null;
    closeDuo(box);
  } finally { btn.disabled = false; }
}
// la scheda informazioni dei disegni nella chat segue l'interruttore «Scheda informazioni» dell'esame
export function setChatScheda(box, on) {
  const info = box.querySelector(':scope > .mol-info');
  if (on && !info && box._mol) {
    box.querySelector('.viz-bar')?.insertAdjacentHTML('beforebegin', schedaHTML(box._mol.m, { compatta: true }));
    const el = box.querySelector(':scope > .mol-el'), nuova = box.querySelector(':scope > .mol-info');
    if (el && nuova) { el.after(nuova); nuova.hidden = true; }
  } else if (!on && info) info.remove();
}

// ---------------------------------------------------------------- nel laboratorio del tutor
// view.select(i): sceglie un atomo dall'esterno (dal modello 3D): disegno e scheda dell'elemento. Un atomo toccato qui
// (nel disegno o nella scheda) manda ls:molsel, così il modello 3D lo segue
export function renderMolStage(host, m, o = {}) {
  let vista = o.vista || vistaIniziale(m);
  host.innerHTML = `<div class="mol-stage"><div class="lab-cap"><b>${esc(titolo(m))}</b><small>${esc(sottotitolo(m))}</small></div>
    ${vistePulsanti(m, vista)}<div class="mol-fit"></div>${o.scheda !== false ? schedaHTML(m) : ''}</div>`;
  const st = host.querySelector('.mol-stage');
  const tell = i => host.dispatchEvent(new CustomEvent('ls:molsel', { bubbles: true, detail: { i } }));
  const card = i => { select(i); tell(i); };
  const select = i => { ctl.select(i); setAtomo(st, m, i, { onPick: card }); };
  const ctl = montaDisegno(host.querySelector('.mol-fit'), m, vista, { scala: 2.2, onSelect: i => setAtomo(st, m, i, { onPick: card }) });
  host.querySelector('.mol-views').addEventListener('click', e => {
    const b = e.target.closest('[data-mol-view]'); if (!b) return;
    vista = b.dataset.molView; ctl.setVista(vista);
    host.querySelectorAll('[data-mol-view]').forEach(x => x.classList.toggle('on', x === b));
  });
  const view = { get vista() { return ctl.vista; }, get selected() { return ctl.selected; }, select, setVista: v => ctl.setVista(v), destroy() { } };
  return { title: titolo(m), export: exportOf(m, () => vista), view, m };
}
// il modello 3D da solo (struttura 2D spenta): sotto il modello, la scheda informazioni e quella dell'elemento
export function riempiSolo(solo, m, { scheda = true } = {}) {
  solo.querySelector(':scope > .lab-cap').innerHTML = `<b>${esc(titolo(m))}</b><small>${esc(sottotitolo(m))}</small>`;
  solo.querySelectorAll(':scope > :is(.mol-info,.mol-el)').forEach(x => x.remove());
  if (scheda) solo.insertAdjacentHTML('beforeend', schedaHTML(m));
}
export const titoloMol = m => titolo(m);

// ---------------------------------------------------------------- la libreria (finestra con la ricerca)
// per ogni composto: formula, massa molare, forma attorno all'atomo centrale (o reticolo), formule limite; calcolati
// dall'app come per le molecole del tutor (senza la geometria 3D, che si fa solo aprendolo)
const INFO = new Map();
export function infoLibreria(v) {
  if (INFO.has(v.k)) return INFO.get(v.k);
  let out = null;
  try {
    const an = analizza(descrizione(v));
    if (an.ok) {
      const c = an.tipo === 'composto ionico' ? null : centrale(an), r = an.tipo === 'composto ionico' ? reticolo(an) : null;
      out = {
        formula: formulaBella(an.formula, an.carica), massa: an.massa.testo,
        forma: c?.vsepr?.forma ? `${c.vsepr.forma} · ${sigla(c.vsepr.sigla)}` : r?.tipo ? `reticolo ${r.tipo}${r.schematico ? ' (schematico)' : ''}`
          : an.tipo === 'molecola' && an.atoms.length === 2 ? 'lineare (biatomica)' : '',
        risonanza: an.risonanza?.forme.length > 1 ? an.risonanza.forme.length : 0,
        tipo: an.tipo,
      };
    }
  } catch { }
  INFO.set(v.k, out);
  return out;
}
// per cercare: minuscole, senza accenti, indici e cariche in cifre normali, senza spazi e segni (H₂SO₄ = h2so4)
export const normCerca = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[₀-₉]/g, c => String('₀₁₂₃₄₅₆₇₈₉'.indexOf(c))).replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, c => String('⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)))
  .replace(/[^a-z0-9]/g, '');
export function setStageScheda(host, m, on) {
  const st = host.querySelector('.mol-stage, .mol-solo'), info = st?.querySelector(':scope > .mol-info');
  if (on && st && !info) { st.insertAdjacentHTML('beforeend', schedaHTML(m)); if (st.querySelector(':scope > .mol-el')) st.querySelector(':scope > .mol-info').hidden = true; }
  else if (!on && info) info.remove();
}

// per le dispense in PDF: il disegno vettoriale chiaro su fondo bianco
export async function printMolecule(code) {
  const m = prepara(code);
  if (!m.an.ok) throw new Error(m.an.errori[0].testo);
  const { svg, w, h } = svgVista(m, vistaIniziale(m), { standalone: true });
  const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(new Blob([svg], { type: 'image/svg+xml' })); });
  const cap = `${titolo(m)} (${formulaBella(m.an.formula, m.an.carica)})`;
  return `<figure class="svg"><img alt="${esc(cap)}" src="${url}" style="width:${Math.round(Math.min(70, Math.max(22, w / 6)))}%;aspect-ratio:${w}/${h}"><figcaption>${esc(cap)}</figcaption></figure>`;
}

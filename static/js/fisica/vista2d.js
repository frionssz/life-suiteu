// ============ LABORATORIO FISICA: LA SCENA IN 2D (SVG) ============
// Inquadratura (il mondo in metri, y verso l'alto, dentro il riquadro con le proporzioni giuste), un livello fisso
// (piano, suolo, parete: disegnato una volta) e uno che cambia a ogni fotogramma (corpi e vettori).
// Vettori: colore fisso per tipo e lettera sempre scritta (il colore non è l'unico segno); lunghezza proporzionale al
// modulo con una scala per famiglia (forze, velocità, accelerazioni) costante per tutto il moto e scritta nella
// legenda; la punta ha sempre la stessa misura, così anche un vettore corto si legge. Velocità e accelerazione hanno la
// punta vuota (l'accelerazione doppia), le forze piena; le componenti sono tratteggiate.
// I colori vengono dalle variabili --fv-* di app.css (tema chiaro e scuro).
import { esc } from '../util.js';
import { fmt, unitaComoda } from './unita.js';
import { campiona } from './motore.js';

// ---------------------------------------------------------------- i tipi di vettore
export const VETTORI = {
  P: { nome: 'peso', lettera: 'P', fam: 'F' },
  N: { nome: 'reazione normale', lettera: 'N', fam: 'F' },
  f: { nome: 'attrito', lettera: 'f', fam: 'F' },
  T: { nome: 'tensione', lettera: 'T', fam: 'F' },
  F: { nome: 'forza applicata', lettera: 'F', fam: 'F' },
  Fel: { nome: 'forza elastica', lettera: 'F', pedice: 'el', fam: 'F' },
  Fa: { nome: 'resistenza dell\'aria', lettera: 'F', pedice: 'a', fam: 'F' },
  R: { nome: 'reazione del perno', lettera: 'R', fam: 'F' },
  Fg: { nome: 'forza di gravità', lettera: 'F', pedice: 'g', fam: 'F' },
  C: { nome: 'forza di contatto', lettera: 'C', fam: 'F' },
  Fv: { nome: 'attrito viscoso', lettera: 'F', pedice: 'v', fam: 'F' },
  FE: { nome: 'forza elettrica', lettera: 'F', pedice: 'E', fam: 'F' },
  Ftot: { nome: 'forza elettrica risultante', lettera: 'F', fam: 'F' },
  v: { nome: 'velocità', lettera: 'v', fam: 'v' },
  a: { nome: 'accelerazione', lettera: 'a', fam: 'a' },
  E: { nome: 'campo elettrico', lettera: 'E', fam: 'E' },
  FB: { nome: 'forza magnetica', lettera: 'F', pedice: 'B', fam: 'F' },
  FBtot: { nome: 'forza magnetica risultante', lettera: 'F', fam: 'F' },
  B: { nome: 'campo magnetico', lettera: 'B', fam: 'B' },
};
// il pedice: quello del vettore (es. F₁₂, la forza sulla carica 1 dovuta alla 2), dell'attrito (s o d) o del tipo
const pediceDi = f => (typeof f.ped === 'string' ? f.ped : f.tipo === 'f' ? (f.statico ? 's' : 'd') : VETTORI[f.tipo]?.pedice || '');
// la lettera con il pedice (attrito statico fs, dinamico fd), in SVG
export function letteraSVG(f) {
  const d = VETTORI[f.tipo] || { lettera: '?' };
  const ped = pediceDi(f);
  return `${esc(d.lettera)}${ped ? `<tspan class="fv-ped" dy="3">${esc(ped)}</tspan>` : ''}`;
}
export const letteraTesto = f => { const d = VETTORI[f.tipo] || { lettera: '?' }; const ped = pediceDi(f); return d.lettera + (ped ? '_' + ped : ''); };

// ---------------------------------------------------------------- primitive SVG (coordinate in pixel)
const n2 = x => (Math.round(x * 100) / 100).toString();
export const pt = (x, y) => `${n2(x)},${n2(y)}`;
const TESTA = 9, LARGA = 3.6;
// una freccia da (x1, y1) a (x2, y2). testa: 'piena' | 'aperta' | 'doppia'. Sotto 1 px non si disegna
export function freccia(x1, y1, x2, y2, { cls = '', testa = 'piena', tratteggio = false, spessore = 2.2, rotta = false } = {}) {
  const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy);
  if (!(L >= 1)) return '';
  const ux = dx / L, uy = dy / L, nx = -uy, ny = ux, h = Math.min(TESTA, Math.max(5, L * 0.9));
  const punta = (px, py) => `${pt(px - ux * h + nx * LARGA, py - uy * h + ny * LARGA)} ${pt(px, py)} ${pt(px - ux * h - nx * LARGA, py - uy * h - ny * LARGA)}`;
  // la linea si ferma dove comincia la punta (piena), così la punta resta netta
  const fine = testa === 'piena' ? Math.max(0, L - h * 0.8) : L - 0.6;
  let s = `<line class="fv-l${tratteggio ? ' fv-comp' : ''}" x1="${n2(x1)}" y1="${n2(y1)}" x2="${n2(x1 + ux * fine)}" y2="${n2(y1 + uy * fine)}" stroke-width="${spessore}"/>`;
  if (testa === 'piena') s += `<polygon class="fv-h" points="${punta(x2, y2)}"/>`;
  else {
    s += `<polyline class="fv-o" points="${punta(x2, y2)}"/>`;
    if (testa === 'doppia') s += `<polyline class="fv-o" points="${punta(x2 - ux * 5, y2 - uy * 5)}"/>`;
  }
  // accorciata perché troppo lunga (fuori scala): due trattini obliqui a metà
  if (rotta) for (const d of [-3, 3]) { const mx = x1 + ux * (L * 0.45 + d), my = y1 + uy * (L * 0.45 + d); s += `<line class="fv-l" x1="${n2(mx + nx * 5 - ux * 2)}" y1="${n2(my + ny * 5 - uy * 2)}" x2="${n2(mx - nx * 5 + ux * 2)}" y2="${n2(my - ny * 5 + uy * 2)}" stroke-width="1.4"/>`; }
  return `<g class="fv ${cls}">${s}</g>`;
}
// una molla a zig-zag da A a B (pixel): n spire, larghezza r
export function zigzag(ax, ay, bx, by, n = 10, r = 7) {
  const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  const tes = Math.min(10, L * 0.12), pts = [pt(ax, ay), pt(ax + ux * tes, ay + uy * tes)], corpo = L - 2 * tes;
  for (let i = 0; i < 2 * n; i++) {
    const s = tes + corpo * (i + 0.5) / (2 * n), k = i % 2 ? -r : r;
    pts.push(pt(ax + ux * s + nx * k, ay + uy * s + ny * k));
  }
  pts.push(pt(bx - ux * tes, by - uy * tes), pt(bx, by));
  return `<polyline class="f2-molla" points="${pts.join(' ')}"/>`;
}
// tratteggio del terreno sotto una linea (da A a B), con le righe oblique verso il basso
export function terreno(ax, ay, bx, by, verso = 1) {
  const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, nx = uy * verso, ny = -ux * verso;
  let s = `<line class="f2-suolo" x1="${n2(ax)}" y1="${n2(ay)}" x2="${n2(bx)}" y2="${n2(by)}"/>`;
  for (let d = 6; d < L; d += 11) {
    const x = ax + ux * d, y = ay + uy * d;
    s += `<line class="f2-tratt" x1="${n2(x)}" y1="${n2(y)}" x2="${n2(x + nx * 7 - ux * 6)}" y2="${n2(y + ny * 7 - uy * 6)}"/>`;
  }
  return s;
}
// un numero «bello» per la legenda: 1, 2 o 5 per una potenza di 10, non più grande di x
export function bello(x) {
  if (!(x > 0)) return 0;
  const e = Math.pow(10, Math.floor(Math.log10(x))), m = x / e;
  return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * e;
}

// ---------------------------------------------------------------- la vista
// host: l'elemento dove disegnare. disegno: il disegno della scena (disegni2d.js): { ingombro, fisso, mobile }.
// opz: { forze, componenti, velocita, accelerazione, traiettoria, assi } (le spunte del pannello)
// onTrascina(id, [x, y], fine, passo): se c'è, i punti che la scena dichiara trascinabili (disegno.maniglie: cariche,
// sonda, superficie gaussiana…) si spostano con il mouse, con il dito o con le frecce della tastiera. Mentre trascini,
// l'inquadratura e le scale dei vettori restano ferme
export function creaVista2d(host, { onTrascina = null } = {}) {
  const el = document.createElement('div');
  el.className = 'f2';
  el.innerHTML = '<svg class="f2-svg" role="img" xmlns="http://www.w3.org/2000/svg"><g class="f2-fisso"></g><g class="f2-mobile"></g><g class="f2-leg"></g><g class="f2-man"></g></svg>';
  host.appendChild(el);
  const svg = el.firstElementChild, gF = svg.children[0], gM = svg.children[1], gL = svg.children[2], gH = svg.children[3];
  let st = null, t = 0, W = 0, H = 0, presa = null;
  const v = {
    el,
    // la scena da mostrare: d = descrizione (blocco.js), moto (simula), disegno (disegni2d), camp (campiona, facoltativo)
    // tieni: 'fermo' (mentre trascini: inquadratura e scale non cambiano) o 'morbido' (si rifà solo se qualcosa esce
    // dal riquadro o diventa troppo piccolo)
    mostra(d, moto, disegno, opz, camp = null, { tieni = null } = {}) {
      const prima = st;
      st = { d, moto, disegno, opz: { ...opz }, camp: camp || campiona(moto) };
      svg.setAttribute('aria-label', `${d.titolo}: ${moto.statico ? 'scena' : 'scena animata'}`);
      if (tieni && prima && W && H) { if (tieni === 'morbido') misura({ morbido: true }); else disegnaFisso(); }
      else misura();
      v.frame(t = moto.statico ? 0 : t && tieni ? t : 0);
    },
    opzioni(o) { if (!st) return; Object.assign(st.opz, o); misura(); v.frame(t); },
    frame(tt) {
      t = tt;
      if (!st || !W || !H) return;
      const S = st.moto.stato(Math.min(t, st.moto.T));
      // con la telecamera che segue un corpo (es. i blocchi spinti), il mondo si sposta sotto la vista
      const dx = st.disegno.camera?.(S, st) || 0, Dm = dx ? { ...D, ox: D.ox - dx * D.s, X: x => D.ox - dx * D.s + x * D.s, P: p => [D.ox + (p[0] - dx) * D.s, D.oy - p[1] * D.s] } : D;
      gM.innerHTML = st.disegno.mobile(Dm, S, st) + vettori(S, Dm);
      maniglie(S);
    },
    // il passo della griglia su cui si fermano i punti trascinati (una potenza di 10, circa 1/200 del riquadro)
    passo() { return W && D.s ? Math.pow(10, Math.floor(Math.log10(W / D.s / 200))) : 1e-3; },
    // per Scarica e Salva: l'SVG autonomo (colori presi dal tema chiaro)
    svgAutonomo() { return svgAutonomo(svg, W, H); },
    dispose() { ro.disconnect(); el.remove(); st = null; },
  };
  // conversione mondo → pixel (e il riquadro visibile, nel mondo: per i campi che riempiono la scena)
  const D = { s: 1, ox: 0, oy: 0, X: x => D.ox + x * D.s, Y: y => D.oy - y * D.s, P: p => [D.ox + p[0] * D.s, D.oy - p[1] * D.s], scale: {}, mondo: () => [-D.ox / D.s, (D.oy - H) / D.s, (W - D.ox) / D.s, D.oy / D.s], W: 0, H: 0 }, D0 = D;
  function misura({ morbido = false } = {}) {
    const r = el.getBoundingClientRect();
    W = Math.max(0, Math.round(r.width)); H = Math.max(0, Math.round(r.height));
    if (!st || !W || !H) return;
    D.W = W; D.H = H;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const vecchio = morbido ? { s: D.s, ox: D.ox, oy: D.oy, scale: { ...D.scale } } : null;
    // scale dei vettori: il più grande del moto occupa circa il 28 % del lato corto (forze), 22 % (velocità e accelerazioni)
    const lato = Math.min(W, H), mx = st.camp.max, o = st.opz;
    D.scale = { F: mx.F > 0 ? lato * 0.28 / mx.F : 0, v: mx.v > 0 ? lato * 0.22 / mx.v : 0, a: mx.a > 0 ? lato * 0.22 / mx.a : 0, E: mx.E > 0 ? lato * 0.2 / mx.E : 0, B: mx.B > 0 ? lato * 0.2 / mx.B : 0 };
    // l'inquadratura: tutta la scena e anche le punte dei vettori (in pixel: si stima la scala, si allarga, si rifà)
    const m = Math.min(W, H) * 0.06, alto = 22 + 14;
    let [x0, y0, x1, y1] = st.disegno.ingombro(st.moto, st.d, st), s = 1;
    const stati = st.camp.stati.filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 80)) === 0);
    for (let giro = 0; giro < 3; giro++) {
      s = Math.min((W - 2 * m) / Math.max(x1 - x0, 1e-9), (H - 2 * m - alto) / Math.max(y1 - y0, 1e-9));
      if (giro === 2) break;
      const punte = [];
      for (const S of stati) {
        // con la telecamera che segue un corpo, le punte si contano rispetto a lei
        const dx = st.disegno.camera?.(S, st) || 0;
        if (o.forze !== false) for (const f of S.forze || []) punte.push([f.da[0] - dx + f.F[0] * D.scale.F / s, f.da[1] + f.F[1] * D.scale.F / s]);
        for (const c of S.cin || []) if (cinOn(c, o)) punte.push([c.da[0] - dx + c.V[0] * D.scale[c.tipo] / s, c.da[1] + c.V[1] * D.scale[c.tipo] / s]);
      }
      const r = 16 / s;   // lo spazio per la lettera accanto alla punta
      for (const [x, y] of punte) { x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); y0 = Math.min(y0, y - r); y1 = Math.max(y1, y + r); }
    }
    D.s = s; D.ox = (W - (x1 - x0) * s) / 2 - x0 * s; D.oy = (H - alto + (y1 - y0) * s) / 2 + y0 * s;
    // morbido: si tiene l'inquadratura di prima se tutto ci sta ancora e non è diventato troppo piccolo
    if (vecchio) {
      const X = x => vecchio.ox + x * vecchio.s, Y = y => vecchio.oy - y * vecchio.s, mm = m * 0.5;
      const dentro = X(x0) >= mm && X(x1) <= W - mm && Y(y1) >= mm && Y(y0) <= H - alto;
      if (dentro && vecchio.s < s * 1.8) { D.s = vecchio.s; D.ox = vecchio.ox; D.oy = vecchio.oy; }
    }
    disegnaFisso();
  }
  const cinOn = (c, o) => (c.tipo === 'v' ? !!o.velocita : c.tipo === 'a' ? !!o.accelerazione : c.tipo === 'E' || c.tipo === 'B' ? o.campo !== false : false);
  function disegnaFisso() {
    if (!st || !W || !H) return;
    gF.innerHTML = st.disegno.fisso(D, st);
    gL.innerHTML = legenda();
  }
  function vettori(S, D = D0) {
    const o = st.opz, out = [], etich = [];
    const metti = (x, y, vx, vy, html, cls) => {
      // la lettera accanto alla punta, spostata di lato; se tocca un'altra lettera si allontana ancora
      const L = Math.hypot(vx, vy) || 1;
      let px = x + vx + (vx / L) * 6 - (vy / L) * 9, py = y + vy + (vy / L) * 6 + (vx / L) * 9;
      for (let k = 0; k < 6 && etich.some(([ex, ey]) => Math.abs(ex - px) < 16 && Math.abs(ey - py) < 13); k++) { px += -(vy / L) * 11; py += (vx / L) * 11; }
      etich.push([px, py]);
      return `<text class="fv-t" data-v="${cls}" x="${n2(px)}" y="${n2(py + 4)}" text-anchor="middle">${html}</text>`;
    };
    // un vettore troppo lungo (es. una carica trascinata vicinissima a un'altra) si accorcia e si segna come rotto
    const lmax = Math.min(W, H) * 0.42;
    const taglia = (vx, vy) => { const L = Math.hypot(vx, vy); return L > lmax ? [vx * lmax / L, vy * lmax / L, true] : [vx, vy, false]; };
    if (o.forze !== false) for (const f of S.forze || []) {
      if (f.scena === false) continue;
      const [x, y] = D.P(f.da), cls = 'fv-' + f.tipo, [vx, vy, rotta] = taglia(f.F[0] * D.scale.F, -f.F[1] * D.scale.F);
      if (Math.hypot(vx, vy) < 0.5) continue;
      if (o.componenti && !rotta) for (const [cx, cy] of componenti(f.F, st, S)) {
        if (Math.hypot(cx, cy) * D.scale.F < 2 || Math.abs(Math.hypot(cx, cy) - Math.hypot(...f.F)) < 1e-9 * Math.hypot(...f.F)) continue;
        out.push(freccia(x, y, x + cx * D.scale.F, y - cy * D.scale.F, { cls, tratteggio: true, spessore: 1.4 }));
      }
      out.push(freccia(x, y, x + vx, y + vy, { cls, rotta }));
      out.push(metti(x, y, vx, vy, letteraSVG(f), cls));
    }
    for (const c of S.cin || []) {
      if (!cinOn(c, o)) continue;
      const [x, y] = D.P(c.da), k = D.scale[c.tipo], [vx, vy, rotta] = taglia(c.V[0] * k, -c.V[1] * k);
      if (Math.hypot(vx, vy) < 0.5) continue;
      const campo = c.tipo === 'E' || c.tipo === 'B';
      out.push(freccia(x, y, x + vx, y + vy, { cls: 'fv-' + c.tipo, testa: c.tipo === 'a' ? 'doppia' : campo ? 'piena' : 'aperta', spessore: campo ? 2.2 : 1.8, rotta }));
      out.push(metti(x, y, vx, vy, letteraSVG(c), 'fv-' + c.tipo));
    }
    return out.join('');
  }
  // i punti trascinabili: cerchi trasparenti (più grandi del disegno, per il dito) sopra a tutto
  function maniglie(S) {
    if (!onTrascina || !st?.disegno.maniglie) { if (gH.firstChild) gH.innerHTML = ''; return; }
    const lista = st.disegno.maniglie(st, S);
    if (presa) {
      // mentre trascini l'elemento resta lo stesso (non si perde il puntatore): si sposta e basta
      for (const m of lista) { const c = gH.querySelector(`[data-man="${m.id}"]`), [x, y] = D.P(m.c); if (c) { c.setAttribute('cx', n2(x)); c.setAttribute('cy', n2(y)); } }
      return;
    }
    const fuoco = document.activeElement?.closest?.('[data-man]')?.dataset.man;
    gH.innerHTML = lista.map(m => { const [x, y] = D.P(m.c); return `<circle class="f2-presa" data-man="${esc(m.id)}" cx="${n2(x)}" cy="${n2(y)}" r="${m.r || 15}" tabindex="0" role="slider" aria-label="${esc(m.titolo)}: trascina, o usa le frecce"><title>${esc(m.titolo)}</title></circle>`; }).join('');
    if (fuoco) gH.querySelector(`[data-man="${fuoco}"]`)?.focus({ preventScroll: true });
    st.maniglie = lista;
  }
  const mondoDi = e => { const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) * W / r.width, py = (e.clientY - r.top) * H / r.height; return [(px - D.ox) / D.s, (D.oy - py) / D.s]; };
  if (onTrascina) {
    gH.addEventListener('pointerdown', e => {
      const c = e.target.closest('[data-man]');
      if (!c || !st) return;
      e.preventDefault();
      const m = (st.maniglie || []).find(x => x.id === c.dataset.man), p0 = mondoDi(e);
      presa = { id: c.dataset.man, off: m ? [m.c[0] - p0[0], m.c[1] - p0[1]] : [0, 0], el: c };
      c.classList.add('presa');
      try { c.setPointerCapture(e.pointerId); } catch { }
    });
    gH.addEventListener('pointermove', e => {
      if (!presa) return;
      const p = mondoDi(e);
      onTrascina(presa.id, [p[0] + presa.off[0], p[1] + presa.off[1]], false, v.passo());
    });
    const lascia = e => {
      if (!presa) return;
      const p = mondoDi(e), { id, off } = presa;
      presa.el.classList.remove('presa');
      presa = null;
      onTrascina(id, [p[0] + off[0], p[1] + off[1]], true, v.passo());
    };
    gH.addEventListener('pointerup', lascia);
    gH.addEventListener('pointercancel', lascia);
    gH.addEventListener('keydown', e => {
      const c = e.target.closest('[data-man]'), dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (!c || !dir || !st) return;
      e.preventDefault();
      const m = (st.maniglie || []).find(x => x.id === c.dataset.man);
      if (!m) return;
      const passo = v.passo() * (e.shiftKey ? 10 : 2);
      onTrascina(m.id, [m.c[0] + dir[0] * passo, m.c[1] + dir[1] * passo], true, v.passo());
    });
  }
  // la legenda in basso: una barra per famiglia con il suo valore, e i colori delle forze presenti
  function legenda() {
    const S = st.moto.stato(0), tipi = [...new Set((st.camp.stati || []).flatMap(x => (x.forze || []).map(f => f.tipo)))];
    const o = st.opz, parti = [];
    // dim: con il prefisso comodo (il campo B di un filo in μT, non in T)
    const barra = (fam, u, dim = null) => {
      const k = D.scale[fam], max = st.camp.max[fam];
      if (!k || !max) return '';
      const val = bello(max * 0.5), lung = val * k, U = dim ? unitaComoda(dim, [val]) : { u, f: 1 };
      return `<g class="f2-scala"><line x1="0" y1="0" x2="${n2(lung)}" y2="0"/><line x1="0" y1="-3" x2="0" y2="3"/><line x1="${n2(lung)}" y1="-3" x2="${n2(lung)}" y2="3"/><text x="${n2(lung + 5)}" y="4">${esc(fmt(val / U.f, U.u, 2))}</text></g>`;
    };
    if (o.forze !== false && tipi.length) parti.push(['forze', barra('F', 'N')]);
    if (o.velocita) parti.push(['velocità', barra('v', 'm/s')]);
    if (o.accelerazione) parti.push(['accelerazione', barra('a', 'm/s²')]);
    if (o.campo !== false && (st.camp.stati || []).some(x => (x.cin || []).some(c => c.tipo === 'E'))) parti.push(['campo E', barra('E', 'N/C')]);
    if (o.campo !== false && (st.camp.stati || []).some(x => (x.cin || []).some(c => c.tipo === 'B'))) parti.push(['campo B', barra('B', 'T', 'campo_magnetico')]);
    void S;
    let x = 10, s = '';
    for (const [nome, b] of parti) {
      if (!b) continue;
      s += `<g transform="translate(${x},${H - 10})"><text class="f2-legt" x="0" y="4">${esc(nome)}</text><g transform="translate(${n2(nome.length * 6.2 + 8)},0)">${b}</g></g>`;
      x += nome.length * 6.2 + 8 + 120;
    }
    return s;
  }
  const ro = new ResizeObserver(() => { misura(); v.frame(t); });
  ro.observe(el);
  return v;
}

// gli assi della scena per «lungo il piano»: quelli del piano inclinato, o quelli dello stato (tangente e normale nel
// moto circolare, nell'anello…); null se la scena non ne ha
export const assiScena = (st, S) => (S?.assi ? S.assi : st.moto.geo?.G ? { u: st.moto.geo.G.u, n: st.moto.geo.G.n, nomi: ['x', 'y'] } : null);
// le componenti di una forza sugli assi scelti (orizzontali, o quelli della scena)
export function componenti(F, st, S) {
  const A = st.opz.assi === 'lungo_il_piano' ? assiScena(st, S) : null;
  if (A) {
    const a = F[0] * A.u[0] + F[1] * A.u[1], b = F[0] * A.n[0] + F[1] * A.n[1];
    return [[a * A.u[0], a * A.u[1]], [b * A.n[0], b * A.n[1]]];
  }
  return [[F[0], 0], [0, F[1]]];
}

// ---------------------------------------------------------------- SVG autonomo (per Scarica, Salva e le dispense)
// I colori delle variabili CSS diventano valori fissi del tema chiaro, così il file si vede uguale ovunque
const CHIARO = {
  '--fv-P': '#2a78d6', '--fv-N': '#1baf7a', '--fv-f': '#eb6834', '--fv-Fa': '#eb6834', '--fe-D': '#eb6834', '--f2-area': '#eb6834', '--fv-ink': '#1d1d1f', '--fv-ink2': '#55555a',
  '--f2-linea': '#3c3c43', '--f2-corpo': '#e9eef6', '--f2-corpo2': '#c9d6ea', '--f2-piano': '#f2f2f7', '--f2-tratt': '#a0a0a8', '--f2-testo': '#1d1d1f', '--f2-traccia': '#7a7a80',
  '--fq-pos': '#eb6834', '--fq-neg': '#2a78d6', '--fv-E': '#1baf7a', '--f2-lc': '#6e6e76', '--f2-diel': '#eee3c9', '--accent': '#1e72e0', '--fv-B': '#8e5bd6', '--f2-dee': '#e9eef6', '--f2-rame': '#c27a35',
};
export function svgAutonomo(svg, W, H) {
  const copia = svg.cloneNode(true);
  copia.setAttribute('width', W); copia.setAttribute('height', H);
  copia.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const stile = `svg{font-family:-apple-system,Helvetica,Arial,sans-serif;${Object.entries(CHIARO).map(([k, v]) => `${k}:${v}`).join(';')}}${STILE_SVG}`;
  copia.insertAdjacentHTML('afterbegin', `<style>${stile}</style><rect width="100%" height="100%" fill="#ffffff"/>`);
  return new XMLSerializer().serializeToString(copia);
}
// le regole di stile dei disegni (le stesse di app.css, per i file autonomi)
export const STILE_SVG = `.fv .fv-l{stroke-linecap:round}.fv-comp{stroke-dasharray:5 4}.fv-o{fill:none;stroke-width:1.8;stroke-linejoin:round;stroke-linecap:round}
.fv-P,.fv-Fg{stroke:var(--fv-P);fill:var(--fv-P)}.fv-N{stroke:var(--fv-N);fill:var(--fv-N)}.fv-f,.fv-Fa,.fv-Fv{stroke:var(--fv-f);fill:var(--fv-f)}
.fv-T,.fv-F,.fv-Fel,.fv-R,.fv-C{stroke:var(--fv-ink);fill:var(--fv-ink)}.fv-v,.fv-a{stroke:var(--fv-ink2);fill:var(--fv-ink2)}
.f2-area{fill:var(--f2-area);fill-opacity:.18;stroke:var(--f2-area);stroke-opacity:.6;stroke-width:1}.f2-sottile{fill:none;stroke:var(--f2-traccia);stroke-width:1;stroke-dasharray:3 4}
.f2-pianeta{fill:var(--fv-P);fill-opacity:.25;stroke:var(--fv-P);stroke-width:1.5}.f2-guida{fill:none;stroke:var(--f2-linea);stroke-width:3.5;stroke-linejoin:round;stroke-linecap:round}.f2-cm{fill:var(--f2-alone,#fff);stroke:var(--f2-linea);stroke-width:1.5}
.fv .fv-l{fill:none}.fv-t{fill:var(--f2-testo);font-size:13px;font-weight:700;font-style:italic;paint-order:stroke;stroke:var(--f2-alone,#fff);stroke-width:3px;stroke-linejoin:round}
.fv-ped{font-size:9.5px;font-style:normal;font-weight:600}
.f2-suolo{stroke:var(--f2-linea);stroke-width:1.6}.f2-tratt{stroke:var(--f2-tratt);stroke-width:1}
.f2-corpo{fill:var(--f2-corpo);stroke:var(--f2-linea);stroke-width:1.4}.f2-corpo2{fill:var(--f2-corpo2);stroke:var(--f2-linea);stroke-width:1.4}
.f2-piano{fill:var(--f2-piano);stroke:var(--f2-linea);stroke-width:1.5;stroke-linejoin:round}
.f2-molla{fill:none;stroke:var(--f2-linea);stroke-width:1.5;stroke-linejoin:round}.f2-fune{stroke:var(--f2-linea);stroke-width:1.3}
.f2-traccia{fill:none;stroke:var(--f2-traccia);stroke-width:1.5;stroke-opacity:.55}.f2-ombra{fill:none;stroke:var(--f2-traccia);stroke-width:1.2;stroke-dasharray:1.5 4;stroke-linecap:round;stroke-opacity:.8}
.f2-nota,.f2-legt{fill:var(--f2-testo);font-size:11px}.f2-scala line{stroke:var(--f2-testo);stroke-width:1.5}.f2-scala text{fill:var(--f2-testo);font-size:11px}
.f2-ang{fill:none;stroke:var(--f2-testo);stroke-width:1}.f2-perno{fill:var(--f2-linea)}
.f2-buco{fill:var(--f2-alone,#fff);stroke:var(--f2-linea);stroke-width:1.2}.f2-raggio{stroke:var(--f2-linea);stroke-width:1.4}
.f2-asta{stroke:var(--f2-linea);stroke-linecap:round}.f2-asta.sottile{stroke-width:2.4}.f2-anello{fill:none;stroke:var(--f2-linea);stroke-width:4}
.f2-cm{fill:var(--f2-alone,#fff);stroke:var(--f2-linea);stroke-width:1.5}.f2-fune.molle{fill:none;stroke-dasharray:4 3}
.fv-FE{stroke:var(--fv-ink);fill:var(--fv-ink)}.fv-Ftot{stroke:var(--fv-ink2);fill:var(--fv-ink2)}.fv-E{stroke:var(--fv-E);fill:var(--fv-E)}
.f2-lc{fill:none;stroke:var(--f2-lc);stroke-width:1.15;stroke-opacity:.8;stroke-linejoin:round}.f2-lcf{fill:var(--f2-lc)}
.f2-eq{fill:none;stroke-width:1.1;stroke-opacity:.75}.f2-eq.pos{stroke:var(--fq-pos)}.f2-eq.neg{stroke:var(--fq-neg)}.f2-eq.zero{stroke:var(--f2-tratt);stroke-dasharray:4 3;stroke-opacity:1}
.f2-eqt{font-size:10px;paint-order:stroke;stroke:var(--f2-alone,#fff);stroke-width:3px}.f2-eqt.pos{fill:var(--fq-pos)}.f2-eqt.neg{fill:var(--fq-neg)}.f2-eqt.zero{fill:var(--f2-testo)}
.fq{stroke:var(--f2-alone,#fff);stroke-width:1.6}.fq.pos{fill:var(--fq-pos)}.fq.neg{fill:var(--fq-neg)}.fq.zero{fill:var(--f2-tratt)}.fq.fuori{stroke:var(--f2-linea);stroke-dasharray:3 2}
.fq-s{fill:#fff;font-size:15px;font-weight:700}.fq-n{fill:var(--f2-testo);font-size:11px;font-weight:600;paint-order:stroke;stroke:var(--f2-alone,#fff);stroke-width:3px}
.f2-sonda{fill:var(--f2-alone,#fff);stroke:var(--f2-linea);stroke-width:1.5}.f2-sonda-x{stroke:var(--f2-linea);stroke-width:1.2}
.f2-frecce line,.f2-frecce polygon{stroke:var(--f2-lc);fill:var(--f2-lc)}
.f2-gs{fill:none;stroke:var(--fq-pos);stroke-width:1.6;stroke-dasharray:6 4}.f2-gsf{fill:var(--fq-pos);fill-opacity:.07}
.f2-carico.pos{fill:var(--fq-pos);fill-opacity:.2;stroke:var(--fq-pos);stroke-width:1.4}.f2-carico.neg{fill:var(--fq-neg);fill-opacity:.2;stroke:var(--fq-neg);stroke-width:1.4}.f2-carico.zero{fill:var(--f2-corpo);stroke:var(--f2-linea);stroke-width:1.4}
.f2-carico.cond{fill-opacity:.07;stroke-width:2.6}.f2-segno{font-size:11px;font-weight:700}.f2-segno.pos{fill:var(--fq-pos)}.f2-segno.neg{fill:var(--fq-neg)}
.f2-arm{stroke:var(--f2-linea);stroke-width:1}.f2-arm.pos{fill:var(--fq-pos)}.f2-arm.neg{fill:var(--fq-neg)}.f2-diel{fill:var(--f2-diel);stroke:var(--f2-linea);stroke-width:1}.f2-presa{fill:none}
.fv-FB,.fv-B{stroke:var(--fv-B);fill:var(--fv-B)}.fv-FBtot{stroke:var(--fv-ink2);fill:var(--fv-ink2)}.fv-I{stroke:var(--fv-ink);fill:var(--fv-ink)}
.f2-lb{fill:none;stroke:var(--fv-B);stroke-width:1.2;stroke-opacity:.75;stroke-linejoin:round}.f2-lbf{fill:var(--fv-B)}.f2-frecceb line{stroke:var(--fv-B)}
.f2-bsim{fill:none;stroke:var(--fv-B);stroke-width:1.1}.f2-bsim.pieno{fill:var(--fv-B);stroke:none}.f2-bgr{opacity:.5}
.f2-filo{fill:var(--f2-corpo2);stroke:var(--f2-linea);stroke-width:1.4}.f2-filos{fill:none;stroke:var(--f2-testo);stroke-width:1.6}.f2-filos.pieno{fill:var(--f2-testo);stroke:none}
.f2-filol{stroke:var(--f2-linea);stroke-width:5;stroke-linecap:round;stroke-opacity:.55}.f2-asse{stroke:var(--f2-tratt);stroke-width:1;stroke-dasharray:8 3 2 3}
.f2-bobina{fill:none;stroke:var(--f2-tratt);stroke-width:1;stroke-dasharray:3 3}.f2-spira{fill:var(--f2-alone,#fff);stroke:var(--f2-linea);stroke-width:1.1}.f2-spira.pieno{fill:var(--f2-linea);stroke:none}
.f2-schermo{stroke:var(--f2-linea);stroke-width:4;stroke-linecap:round}.f2-dee{fill:var(--f2-dee);stroke:var(--f2-linea);stroke-width:1.5}
.f2-zonab{fill:var(--fv-B);fill-opacity:.06}.f2-lastra{stroke:var(--f2-linea);stroke-width:4}.f2-griglia{stroke:var(--f2-linea);stroke-width:1.4;stroke-dasharray:2 3}.f2-arrivo{stroke:var(--f2-testo);stroke-width:1.6}
.f2-corr{fill:var(--fq-pos)}.f2-binario{stroke:var(--f2-linea);stroke-width:3;stroke-linecap:round}.f2-flusso{fill:var(--fv-B);fill-opacity:.12}
.f2-barra{stroke:var(--f2-rame);stroke-width:7;stroke-linecap:round}.f2-zonab.forte{fill-opacity:.1}.f2-bordo{stroke:var(--fv-B);stroke-width:1.2;stroke-dasharray:6 4}
.f2-spira-r{fill:none;stroke:var(--f2-rame);stroke-width:3.5;stroke-linejoin:round}.f2-bobina-s{stroke:var(--f2-rame);stroke-width:5;stroke-linecap:round}
.f2-polo{stroke:var(--f2-linea);stroke-width:1.2}.f2-polo.nord{fill:var(--fq-pos);fill-opacity:.75}.f2-polo.sud{fill:var(--fq-neg);fill-opacity:.75}.f2-polot{fill:#fff;font-size:16px;font-weight:700}.f2-angf{fill:var(--f2-testo)}`;

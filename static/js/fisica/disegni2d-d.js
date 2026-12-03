// ============ LABORATORIO FISICA: I DISEGNI 2D DELLA MAGNETOSTATICA (fase 4) ============
// Come disegni2d-c.js (ingombro, fisso, mobile, maniglie, sposta). I fili perpendicolari al foglio sono cerchi con ⊙
// (la corrente esce) o ⊗ (entra); le linee di B sono viola, chiuse, con la freccia nel verso del campo:
// - fili: curve di livello del potenziale vettore A_z a passo costante (più fitte dove B è più intenso);
// - spira e solenoide: linee seguite con RK4 da punti dentro la spira, nella sezione che contiene l'asse.
// I campi si calcolano sul riquadro visibile e si tengono finché sorgenti, riquadro e spunte non cambiano.
import { pt, freccia } from './vista2d.js';
import { n2, testo, estremi } from './disegni2d.js';
import { esc } from '../util.js';
import { fmt, COSTANTI, unitaComoda } from './unita.js';
import { griglia2d, curveLivello } from './campi.js';
import { campoFili, lineaChiusa } from './campib.js';
import { inPixel, polilinea, frecciaMeta, punta, segno, segnoDi } from './disegni2d-c.js';
import { Bspira, Bsolenoide } from './scene/magneto.js';
import { pedice } from './scene/elettro.js';

const RF = 11;                                      // raggio dei fili in sezione, in pixel
// un valore con il prefisso comodo (10,0 mA, 6,24 mV, 500 mT)
export const fc = (x, dim) => { const { u, f } = unitaComoda(dim, [x]); return fmt(x / f, u); };
// ⊙ (verso > 0: esce dal foglio) o ⊗ (entra), di raggio r
export function simbolo(x, y, verso, r = 5, cls = 'f2-bsim') {
  if (!verso) return '';
  const c = `<circle class="${cls}" cx="${n2(x)}" cy="${n2(y)}" r="${n2(r)}"/>`;
  if (verso > 0) return c + `<circle class="${cls} pieno" cx="${n2(x)}" cy="${n2(y)}" r="${n2(Math.max(1.2, r * 0.28))}"/>`;
  const a = r * 0.62;
  return c + `<path class="${cls}" d="M ${pt(x - a, y - a)} L ${pt(x + a, y + a)} M ${pt(x - a, y + a)} L ${pt(x + a, y - a)}"/>`;
}
// un filo in sezione: cerchio con ⊙/⊗ e il nome
export function filoSezione(x, y, I, nome = '') {
  const v = Math.sign(I);
  return `<circle class="f2-filo" cx="${n2(x)}" cy="${n2(y)}" r="${RF}"/>${v ? simbolo(x, y, v, RF * 0.62, 'f2-filos') : ''}${nome ? `<text class="fq-n" x="${n2(x + RF + 3)}" y="${n2(y - RF + 1)}">${esc(nome)}</text>` : ''}`;
}
// i simboli di un campo B uniforme perpendicolare al foglio, su una griglia dentro un rettangolo (pixel)
export function grigliaB(x0, y0, x1, y1, verso, passo = 38) {
  let s = '';
  const nx = Math.max(1, Math.floor((x1 - x0) / passo)), ny = Math.max(1, Math.floor((y1 - y0) / passo));
  const dx = (x1 - x0) / nx, dy = (y1 - y0) / ny;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) s += simbolo(x0 + (i + 0.5) * dx, y0 + (j + 0.5) * dy, verso, 4.2);
  return `<g class="f2-bgr">${s}</g>`;
}
// la freccia a metà di una linea di B: la linea si gira, se serve, perché vada nel verso del campo (Bf: mondo → [Bx, By])
function lineaB(D, pts, Bf) {
  const P = inPixel(D, pts);
  if (P.length < 2) return '';
  const m = Math.floor(P.length / 2), a = P[Math.max(0, m - 1)], b = P[Math.min(P.length - 1, m + 1)], w = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const B = Bf((w[0] - D.ox) / D.s, (D.oy - w[1]) / D.s);
  if ((b[0] - a[0]) * B[0] - (b[1] - a[1]) * B[1] < 0) P.reverse();
  return polilinea(P, 'f2-lb') + frecciaMeta(P, D.W, D.H, 'f2-lbf');
}
// le frecce del campo su una griglia: direzione di B, più scure dove è più intenso
function frecceB(D, Bf, vicino) {
  const passo = 34, val = [];
  for (let y = passo / 2; y < D.H; y += passo) for (let x = passo / 2; x < D.W; x += passo) {
    const w = [(x - D.ox) / D.s, (D.oy - y) / D.s];
    if (vicino(w)) continue;
    const B = Bf(w[0], w[1]), m = Math.hypot(B[0], B[1]);
    if (!(m > 0) || !Number.isFinite(m)) continue;
    val.push([x, y, B[0] / m, -B[1] / m, m]);
  }
  const lm = val.map(v => Math.log10(v[4])).sort((a, b) => a - b), lo = lm[Math.floor(lm.length * 0.05)] ?? 0, hi = lm[Math.floor(lm.length * 0.95)] ?? 1;
  return `<g class="f2-frecceb">${val.map(([x, y, ux, uy, m]) => {
    const a = Math.min(1, Math.max(0.15, (Math.log10(m) - lo) / ((hi - lo) || 1))).toFixed(2);
    return `<g opacity="${a}"><line x1="${n2(x - ux * 8)}" y1="${n2(y - uy * 8)}" x2="${n2(x + ux * 4)}" y2="${n2(y + uy * 4)}" stroke-width="1.3"/>${punta(x + ux * 9, y + uy * 9, ux, uy, 6, 3, 'f2-lbf')}</g>`;
  }).join('')}</g>`;
}
// la sonda P (come nelle cariche)
function sonda(D, P, vicino, testoVicino = 'troppo vicina') {
  const [x, y] = D.P(P);
  return `<circle class="f2-sonda" cx="${n2(x)}" cy="${n2(y)}" r="5"/><line class="f2-sonda-x" x1="${n2(x - 3)}" y1="${n2(y)}" x2="${n2(x + 3)}" y2="${n2(y)}"/><line class="f2-sonda-x" x1="${n2(x)}" y1="${n2(y - 3)}" x2="${n2(x)}" y2="${n2(y + 3)}"/>`
    + `<text class="fq-n" x="${n2(x - 9)}" y="${n2(y + 16)}" text-anchor="end">P${vicino ? ` (${testoVicino})` : ''}</text>`;
}
const chiaveBox = (D, extra) => JSON.stringify([D.mondo().map(x => +x.toPrecision(7)), D.W, D.H, extra]);

// ================================================================ FILI PARALLELI
function campoFiliSVG(D, st) {
  const g = st.moto.geo, o = st.opz, chiave = chiaveBox(D, [g.sorg.map(f => [f.I, ...f.p]), o.linee !== false, !!o.frecce]);
  if (st._campo?.chiave === chiave) return st._campo.svg;
  const out = [], box = D.mondo(), rStop = (RF + 2) / D.s, Bf = (x, y) => campoFili(g.sorg, x, y).B;
  if (o.linee !== false) {
    // A_z sulla griglia; i livelli a passo costante (μ0 Imax/2π · ln 1,5: cerchi in rapporto 1,5 attorno al filo più
    // intenso), solo nell'intervallo dei punti non troppo vicini ai fili
    let lo = Infinity, hi = -Infinity;
    const G = griglia2d((x, y) => { const c = campoFili(g.sorg, x, y); if (c.rmin > 1.5 * rStop) { lo = Math.min(lo, c.A); hi = Math.max(hi, c.A); } return c.A; }, box, Math.max(40, Math.round(D.W / 5)), Math.max(30, Math.round(D.H / 5)));
    const Imax = Math.max(...g.sorg.map(f => Math.abs(f.I)));
    if (Imax > 0 && hi > lo) {
      const dA = Math.max(COSTANTI.mu0 * Imax / (2 * Math.PI) * Math.log(1.5), (hi - lo) / 48);
      for (let k = Math.ceil(lo / dA); k * dA <= hi; k++) for (const l of curveLivello(G, k * dA)) out.push(lineaB(D, l, Bf));
    }
  }
  if (o.frecce) out.push(frecceB(D, Bf, w => campoFili(g.sorg, w[0], w[1]).rmin < 2 * rStop));
  // i fili: uno per gruppo (quelli nello stesso punto hanno un'etichetta sola)
  for (const s of g.sorg) {
    const [x, y] = D.P(s.p), f = g.fili[s.membri[0]];
    out.push(filoSezione(x, y, s.I, `${s.membri.map(i => 'I' + pedice(i + 1)).join('+')} = ${fc(s.I, 'corrente')}`));
    void f;
  }
  const svg = out.join('');
  st._campo = { chiave, svg };
  return svg;
}
const fili = {
  ingombro(moto) {
    const g = moto.geo, [x0, y0, x1, y1] = estremi([...g.fili.map(f => [f.x, f.y]), g.P]);
    const lato = Math.max(x1 - x0, y1 - y0, g.scala * 0.2, 1e-9), pad = lato * 0.42;
    return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
  },
  fisso: (D, st) => campoFiliSVG(D, st),
  mobile: (D, S, st) => sonda(D, st.moto.geo.P, st.moto.geo.vicino),
  maniglie(st) {
    const g = st.moto.geo;
    return [...g.fili.map((f, i) => ({ id: 'f' + (i + 1), c: [f.x, f.y], titolo: `filo ${i + 1}` })), { id: 'P', c: g.P, titolo: 'sonda P', r: 13 }];
  },
  sposta(p, id, [x, y]) {
    if (id === 'P') { p.xP = x; p.yP = y; return ['xP', 'yP']; }
    const i = +id.slice(1) - 1;
    if (!p.fili?.[i]) return [];
    p.fili[i] = { ...p.fili[i], x, y };
    return ['fili'];
  },
};

// ================================================================ FORZA TRA DUE FILI (di lato)
const forza_fili = {
  ingombro(moto) { const d = moto.geo.d; return [-2.3 * d, -1.25 * d, 2.3 * d, 1.25 * d]; },
  fisso(D, st) {
    const g = st.moto.geo, d = g.d, o = st.opz, out = [];
    for (const [y, I, nome] of [[d / 2, g.I1, '1'], [-d / 2, g.I2, '2']]) {
      const [xa, ya] = D.P([-2 * d, y]), [xb] = D.P([2 * d, y]);
      out.push(`<line class="f2-filol" x1="${n2(xa)}" y1="${n2(ya)}" x2="${n2(xb)}" y2="${n2(ya)}"/>`);
      // il verso della corrente, con il valore
      if (I) { const v = Math.sign(I), xm = (xa + xb) / 2 + v * 0.62 * (xb - xa) / 2; out.push(freccia(xm - v * 26, ya, xm + v * 26, ya, { cls: 'fv-I', spessore: 2.4 })); }
      out.push(testo(xa - 6, ya + 4, `I${pedice(nome)} = ${fc(I, 'corrente')}`, 'f2-nota', 'end'));
    }
    // il campo di ciascun filo dove sta l'altro: B1 sul filo 2 (⊗ se I1 > 0) e B2 sul filo 1 (⊙ se I2 > 0)
    if (o.linee !== false) for (const [y, v, nome] of [[-d / 2, -Math.sign(g.I1), 'B₁'], [d / 2, Math.sign(g.I2), 'B₂']]) {
      if (!v) continue;
      const yy = D.Y(y) + (y > 0 ? -16 : 16);
      for (let i = -3; i <= 3; i++) out.push(simbolo(D.X(i * d * 0.55), yy, v, 5));
      out.push(testo(D.X(1.9 * d), yy + 4, nome, 'f2-nota', 'start'));
    }
    const [xd, y1] = D.P([-1.6 * d, d / 2]), [, y2] = D.P([-1.6 * d, -d / 2]);
    out.push(`<line class="f2-ang" x1="${n2(xd)}" y1="${n2(y1 + 4)}" x2="${n2(xd)}" y2="${n2(y2 - 4)}"/>`, testo(xd + 6, (y1 + y2) / 2 + 4, `d = ${fmt(d, 'm')}`, 'f2-nota', 'start'));
    out.push(testo(10, 16, `forza calcolata su un tratto L = ${fmt(g.L, 'm')} di ciascun filo`, 'f2-nota', 'start'));
    return out.join('');
  },
  mobile() { return ''; },
};

// ================================================================ SPIRA E SOLENOIDE (sezione con l'asse lungo x)
// le linee di B dai punti dentro la spira (x = 0, 0 < y < R), e le loro immagini specchiate (y → −y)
function lineeAssiali(D, st, Bf, R, n) {
  const box = D.mondo(), lato = Math.min(box[2] - box[0], box[3] - box[1]), out = [];
  for (let i = 1; i <= n; i++) {
    const l = lineaChiusa(Bf, [0, R * (i - 0.5) / n], { box, passo: lato / 170 });
    for (const pts of [l.pts, l.pts.map(p => [p[0], -p[1]])]) out.push(lineaB(D, pts, Bf));
  }
  return out.join('');
}
function campoAssiale(D, st, Bf, R, n, extra) {
  const g = st.moto.geo, o = st.opz, chiave = chiaveBox(D, [extra, o.linee !== false, !!o.frecce]);
  if (st._campo?.chiave === chiave) return st._campo.svg;
  let svg = '';
  if (o.linee !== false && g.I) svg += lineeAssiali(D, st, Bf, R, n);
  if (o.frecce && g.I) svg += frecceB(D, Bf, w => Math.min(Math.hypot(w[0], w[1] - R), Math.hypot(w[0], w[1] + R)) < 0.04 * R);
  st._campo = { chiave, svg };
  return svg;
}
function asse(D, x0, x1) {
  const y = D.Y(0);
  return `<line class="f2-asse" x1="${n2(D.X(x0))}" y1="${n2(y)}" x2="${n2(D.X(x1))}" y2="${n2(y)}"/>` + testo(D.X(x1) - 4, y - 6, 'asse x', 'f2-nota', 'end');
}
const spira = {
  ingombro(moto) {
    const g = moto.geo, R = g.R;
    return [Math.min(-2.6 * R, g.P[0] - 0.3 * R), Math.min(-1.9 * R, g.P[1] - 0.3 * R), Math.max(2.6 * R, g.P[0] + 0.3 * R), Math.max(1.9 * R, g.P[1] + 0.3 * R)];
  },
  fisso(D, st) {
    const g = st.moto.geo, R = g.R, p = { R, I: g.I, N: g.N }, [x0, , x1] = D.mondo();
    let s = campoAssiale(D, st, (x, y) => Bspira(p, x, y), R, 7, [R, g.I, g.N]);
    s += asse(D, x0, x1);
    // la spira vista di taglio: il piano della spira (tratteggiato) e le due sezioni del filo
    const [xs, ya] = D.P([0, R]), [, yb] = D.P([0, -R]);
    s += `<line class="f2-ang" x1="${n2(xs)}" y1="${n2(ya)}" x2="${n2(xs)}" y2="${n2(yb)}" stroke-dasharray="4 4"/>`;
    s += filoSezione(xs, ya, g.I, g.N > 1 ? `N = ${fmt(g.N)} spire` : '') + filoSezione(xs, yb, -g.I);
    s += testo(xs + RF + 6, ya + RF + 16, `R = ${fmt(R, 'm')}`, 'f2-nota', 'start');
    return s;
  },
  mobile: (D, S, st) => sonda(D, st.moto.geo.P, st.moto.geo.vicino),
  maniglie: st => [{ id: 'P', c: st.moto.geo.P, titolo: 'sonda P', r: 13 }],
  sposta(p, id, [x, y]) { if (id !== 'P') return []; p.xP = x; p.yP = y; return ['xP', 'yP']; },
};
const solenoide = {
  ingombro(moto) {
    const g = moto.geo, X = g.l / 2 + Math.max(1.6 * g.R, 0.35 * g.l), Y = Math.max(2.2 * g.R, 0.32 * X);
    return [Math.min(-X, g.P[0] - 0.2 * g.R), Math.min(-Y, g.P[1] - 0.3 * g.R), Math.max(X, g.P[0] + 0.2 * g.R), Math.max(Y, g.P[1] + 0.3 * g.R)];
  },
  fisso(D, st) {
    const g = st.moto.geo, p = { N: g.N, l: g.l, R: g.R, I: g.I }, [x0, , x1] = D.mondo();
    let s = campoAssiale(D, st, (x, y) => Bsolenoide(p, x, y), g.R, 6, [g.N, g.l, g.R, g.I]);
    s += asse(D, x0, x1);
    // il contorno dell'avvolgimento e le spire disegnate (al più 40), ⊙ sopra e ⊗ sotto con I > 0
    const [xa, ya] = D.P([-g.l / 2, g.R]), [xb, yb] = D.P([g.l / 2, -g.R]);
    s += `<rect class="f2-bobina" x="${n2(xa)}" y="${n2(ya)}" width="${n2(xb - xa)}" height="${n2(yb - ya)}"/>`;
    const nv = Math.min(g.N, 40), r = Math.max(2.5, Math.min(6, (xb - xa) / nv / 2.4));
    for (let i = 0; i < nv; i++) {
      const x = xa + (xb - xa) * (i + 0.5) / nv;
      s += simbolo(x, ya, Math.sign(g.I), r, 'f2-spira') + simbolo(x, yb, -Math.sign(g.I), r, 'f2-spira');
    }
    s += testo(xa, ya - r - 6, g.N > nv ? `N = ${fmt(g.N)} spire (disegnate ${nv})` : `N = ${fmt(g.N)} spire`, 'f2-nota', 'start');
    return s;
  },
  mobile: (D, S, st) => sonda(D, st.moto.geo.P, st.moto.geo.sopra, 'sull\'avvolgimento'),
  maniglie: st => [{ id: 'P', c: st.moto.geo.P, titolo: 'sonda P', r: 13 }],
  sposta(p, id, [x, y]) { if (id !== 'P') return []; p.xP = x; p.yP = y; return ['xP', 'yP']; },
};

// ================================================================ EFFETTO HALL (lastra vista dall'alto)
const effetto_hall = {
  ingombro(moto) { const w = moto.geo.w; return [-2.2 * w, -1.1 * w, 2.45 * w, 1.05 * w]; },
  fisso(D, st) {
    const g = st.moto.geo, w = g.w, out = [], [xa, ya] = D.P([-1.5 * w, w / 2]), [xb, yb] = D.P([1.5 * w, -w / 2]);
    out.push(`<rect class="f2-corpo" x="${n2(xa)}" y="${n2(ya)}" width="${n2(xb - xa)}" height="${n2(yb - ya)}" rx="2"/>`);
    out.push(grigliaB(xa + 4, ya + 4, xb - 4, yb - 4, Math.sign(g.B), 40));
    // i fili della corrente e il suo verso
    const ym = (ya + yb) / 2, sx = Math.sign(g.I) || 1;
    out.push(`<line class="f2-fune" x1="${n2(D.X(-2.1 * w))}" y1="${n2(ym)}" x2="${n2(xa)}" y2="${n2(ym)}"/><line class="f2-fune" x1="${n2(xb)}" y1="${n2(ym)}" x2="${n2(D.X(1.75 * w))}" y2="${n2(ym)}"/>`);
    if (g.I) { const xc = D.X(-1.8 * w); out.push(freccia(xc - sx * 14, ym - 12, xc + sx * 14, ym - 12, { cls: 'fv-I', spessore: 2.2 }), testo(xc, ym - 20, `I = ${fc(Math.abs(g.I), 'corrente')}`)); }
    // i portatori sparsi (quello al centro è il portatore del diagramma) e le cariche accumulate sui lati
    const qq = g.q;
    for (let j = 0; j < 3; j++) for (let i = 0; i < 9; i++) {
      const x = xa + (xb - xa) * (i + 0.5) / 9, y = ya + (yb - ya) * (j + 0.5) / 3;
      if (i === 4 && j === 1) continue;
      out.push(`<circle class="fq ${segnoDi(qq)}" cx="${n2(x)}" cy="${n2(y)}" r="3.4" opacity=".55"/>`);
    }
    if (g.lato) for (let i = 0; i < 14; i++) {
      const x = xa + (xb - xa) * (i + 0.5) / 14, giu = g.lato < 0;
      // il lato dove arrivano i portatori prende il loro segno, quello opposto il segno contrario
      out.push(segno(x, (giu ? yb : ya) + (giu ? -8 : 8), qq), segno(x, (giu ? ya : yb) + (giu ? 8 : -8), -qq));
    }
    const [cx, cy] = D.P([0, 0]);
    out.push(`<circle class="fq ${segnoDi(qq)}" cx="${n2(cx)}" cy="${n2(cy)}" r="9"/><text class="fq-s" x="${n2(cx)}" y="${n2(cy + 5)}" text-anchor="middle">${qq > 0 ? '+' : '−'}</text>`);
    // il voltmetro tra i due lati
    const xv = D.X(2.05 * w), xl = D.X(1.25 * w);
    out.push(`<polyline class="f2-fune" fill="none" points="${pt(xl, ya)} ${pt(xl, ya - 10)} ${pt(xv, ya - 10)} ${pt(xv, ym - 13)}"/><polyline class="f2-fune" fill="none" points="${pt(xl, yb)} ${pt(xl, yb + 10)} ${pt(xv, yb + 10)} ${pt(xv, ym + 13)}"/>`);
    out.push(`<circle class="f2-buco" cx="${n2(xv)}" cy="${n2(ym)}" r="13"/>`, testo(xv, ym + 4, 'V'), testo(xv, yb + 26, `V_H = ${fc(g.VH, 'potenziale')}`));
    out.push(testo(10, 16, `B ${g.B > 0 ? 'esce dal foglio (⊙)' : g.B < 0 ? 'entra nel foglio (⊗)' : '= 0'} · lastra vista dall'alto, non in scala`, 'f2-nota', 'start'));
    return out.join('');
  },
  mobile() { return ''; },
};

export const DISEGNI_D = { fili, forza_fili, spira, solenoide, effetto_hall };

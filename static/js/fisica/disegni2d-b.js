// ============ LABORATORIO FISICA: I DISEGNI 2D DELLE SCENE (fase 2) ============
// Come disegni2d.js: ingombro, fisso, mobile (e, se serve, camera: la telecamera che segue un corpo mentre il pavimento
// scorre). Le scene «viste dall'alto» (moto circolare, dischi, orbite) usano il piano x-y come il tavolo.
import { pt, zigzag, terreno } from './vista2d.js';
import { n2, poly, linea, testo, blocco, estremi, allarga, centri } from './disegni2d.js';
import { fmt } from './unita.js';

const cerchio = (D, c, r, cls, minimo = 0) => { const [x, y] = D.P(c); return `<circle class="${cls}" cx="${n2(x)}" cy="${n2(y)}" r="${n2(Math.max(minimo, r * D.s))}"/>`; };
const polilinea = (D, pts, cls) => `<polyline class="${cls}" points="${pts.map(p => pt(...D.P(p))).join(' ')}"/>`;
// un segno che ruota con un corpo (raggio e puntino sul bordo)
const segnoRotazione = (x, y, r, ang) => `<g transform="translate(${n2(x)},${n2(y)}) rotate(${n2(-ang * 180 / Math.PI)})"><line class="f2-raggio" x1="0" y1="0" x2="${n2(r)}" y2="0"/><circle class="f2-perno" cx="${n2(r * 0.82)}" cy="0" r="${n2(Math.max(1.6, r * 0.09))}"/></g>`;
// il centro di massa: cerchio con la croce
const cm = (D, c) => { const [x, y] = D.P(c); return `<g class="f2-cmg"><circle class="f2-cm" cx="${n2(x)}" cy="${n2(y)}" r="5"/><line class="f2-raggio" x1="${n2(x - 5)}" y1="${n2(y)}" x2="${n2(x + 5)}" y2="${n2(y)}"/><line class="f2-raggio" x1="${n2(x)}" y1="${n2(y - 5)}" x2="${n2(x)}" y2="${n2(y + 5)}"/></g>${testo(x, y - 9, 'CM', 'f2-nota')}`; };

// ================================================================ OSCILLATORE: molla e smorzatore verso la parete
const oscillatore = {
  ingombro(moto) { const g = moto.geo; return allarga([-g.l0 - g.b / 2 - 0.04 * g.l0, -0.08 * g.l0, g.xmax + g.b / 2 + 0.3 * g.l0, g.b + 0.5 * g.l0], 0.05); },
  fisso(D, st) {
    const g = st.moto.geo, xw = -g.l0 - g.b / 2, [wx, wy0] = D.P([xw, 0]), [, wy1] = D.P([xw, g.b + 0.35 * g.l0]);
    return terreno(wx, wy1, wx, wy0, -1) + terreno(D.X(xw), D.Y(0), D.X(g.xmax + g.b / 2 + 0.25 * g.l0), D.Y(0), -1)
      + `<line class="f2-ang" x1="${n2(D.X(0))}" y1="${n2(D.Y(0))}" x2="${n2(D.X(0))}" y2="${n2(D.Y(g.b + 0.25 * g.l0))}" stroke-dasharray="3 4"/>` + testo(D.X(0), D.Y(g.b + 0.25 * g.l0) - 5, 'x = 0');
  },
  mobile(D, S, st) {
    const g = st.moto.geo, x = S.corpi.massa.x, xw = -g.l0 - g.b / 2, yM = g.smorz ? 0.72 * g.b : g.b / 2;
    const [ax, ay] = D.P([xw, yM]), [bx, by] = D.P([x - g.b / 2, yM]);
    let s = zigzag(ax, ay, bx, by, 10, Math.max(4, g.b * D.s * 0.16));
    if (g.smorz) {
      // lo smorzatore: un cilindro fissato alla parete e il pistone attaccato al blocco
      const yS = 0.28 * g.b, [cx0, cy] = D.P([xw, yS]), [px] = D.P([x - g.b / 2, yS]), L = (px - cx0), lc = Math.max(10, L * 0.55), hs = Math.max(4, g.b * D.s * 0.13);
      s += `<line class="f2-fune" x1="${n2(cx0)}" y1="${n2(cy)}" x2="${n2(cx0 + L * 0.2)}" y2="${n2(cy)}"/><rect class="f2-piano" x="${n2(cx0 + L * 0.2)}" y="${n2(cy - hs)}" width="${n2(lc)}" height="${n2(2 * hs)}"/>`
        + `<line class="f2-raggio" x1="${n2(px - L * 0.45)}" y1="${n2(cy - hs * 0.8)}" x2="${n2(px - L * 0.45)}" y2="${n2(cy + hs * 0.8)}"/><line class="f2-fune" x1="${n2(px - L * 0.45)}" y1="${n2(cy)}" x2="${n2(px)}" y2="${n2(cy)}"/>`;
    }
    return s + blocco(D, [x, g.b / 2], g.b, 0, 'f2-corpo', 'm');
  },
};

// ================================================================ ATWOOD E CARRUCOLE
const carrucola = (D, c, r, ang) => { const [x, y] = D.P(c), R = r * D.s; return `<g transform="translate(${n2(x)},${n2(y)}) rotate(${n2(-ang * 180 / Math.PI)})"><circle class="f2-corpo2" r="${n2(R)}"/><line class="f2-raggio" x1="0" y1="0" x2="${n2(R)}" y2="0"/><circle class="f2-perno" r="2.2"/></g>`; };
const atwood = {
  ingombro(moto, d, st) {
    const g = moto.geo, pts = [[0, 0], [0, g.Hp + g.rp + 0.3 * g.b]];
    for (const k of ['b1', 'b2']) centri(st, k).forEach(c => pts.push([c[0] - g.b, c[1] - g.b], [c[0] + g.b, c[1] + g.b]));
    if (g.variante === 'tavolo') pts.push([-(g.h + 2.5 * g.b), 0]);
    if (g.variante === 'carrucola_mobile') pts.push([-3.4 * g.rp - g.b, g.Hp + g.rp + 0.4 * g.b]);
    return allarga(estremi(pts), 0.06);
  },
  fisso(D, st) {
    const g = st.moto.geo, [x0] = D.P([-(g.h + 2.6 * g.b), 0]), [x1] = D.P([2.2 * g.b + g.rp, 0]);
    let s = terreno(Math.min(x0, D.X(-3 * g.b)), D.Y(0), x1, D.Y(0), -1);
    if (g.variante === 'tavolo') {
      s += poly(D, [[-(g.h + 2.4 * g.b), g.Hp], [0, g.Hp], [0, g.Hp - 0.12 * g.b], [-(g.h + 2.4 * g.b), g.Hp - 0.12 * g.b]], 'f2-piano');
      s += linea(D, [-0.2 * g.b, g.Hp - 0.12 * g.b], [-0.2 * g.b, 0], 'f2-suolo') + linea(D, [-(g.h + 2.2 * g.b), g.Hp - 0.12 * g.b], [-(g.h + 2.2 * g.b), 0], 'f2-suolo');
    } else {
      const top = g.Hp + g.rp + 0.25 * g.b, xa = g.variante === 'carrucola_mobile' ? -3.4 * g.rp : -1.6 * g.rp;
      s += terreno(D.X(1.6 * g.rp), D.Y(top), D.X(xa), D.Y(top), -1);
      s += linea(D, [0, top], [0, g.Hp], 'f2-fune');
    }
    return s;
  },
  mobile(D, S, st) {
    const g = st.moto.geo, c1 = S.corpi.b1.centro, c2 = S.corpi.b2.centro, b = g.b, rp = g.rp, ang = S.corpi.carrucola.ang;
    let s = '';
    if (g.variante === 'tavolo') {
      const C = [0, g.Hp + b / 2 - rp];
      s += carrucola(D, C, rp, ang) + linea(D, c1, [0, g.Hp + b / 2], 'f2-fune') + linea(D, [rp, C[1]], [c2[0], c2[1] + b / 2], 'f2-fune');
    } else if (g.variante === 'carrucola_mobile') {
      const top = g.Hp + rp + 0.25 * b, ym = c2[1] + b / 2 + 1.3 * rp;
      s += carrucola(D, [0, g.Hp], rp, ang) + carrucola(D, [-2 * rp, ym], rp, -ang / 2);
      s += linea(D, [-3 * rp, top], [-3 * rp, ym], 'f2-fune') + linea(D, [-rp, ym], [-rp, g.Hp], 'f2-fune') + linea(D, [rp, g.Hp], [rp, c1[1] + b / 2], 'f2-fune');
      s += linea(D, [-2 * rp, ym], [c2[0], c2[1] + b / 2], 'f2-fune');
    } else {
      s += carrucola(D, [0, g.Hp], rp, ang) + linea(D, [-rp, g.Hp], [c1[0], c1[1] + b / 2], 'f2-fune') + linea(D, [rp, g.Hp], [c2[0], c2[1] + b / 2], 'f2-fune');
    }
    return s + blocco(D, c1, b, 0, 'f2-corpo', '1') + blocco(D, c2, b, 0, 'f2-corpo', '2');
  },
};

// ================================================================ BLOCCHI: la telecamera segue il blocco 1, il pavimento scorre
function pavimento(D, x0, x1, passo) {
  // le tacche ogni «passo» metri, con la distanza scritta, che scorrono con il pavimento
  let s = terreno(D.X(x0), D.Y(0), D.X(x1), D.Y(0), -1);
  for (let k = Math.ceil(x0 / passo); k * passo <= x1; k++) {
    const X = D.X(k * passo);
    s += `<line class="f2-raggio" x1="${n2(X)}" y1="${n2(D.Y(0))}" x2="${n2(X)}" y2="${n2(D.Y(0) + 11)}"/>` + testo(X, D.Y(0) + 23, `${n2(k * passo).replace('.', ',')} m`, 'f2-legt');
  }
  return s;
}
const blocchi = {
  camera: S => S.corpi.b1.x || 0,
  ingombro(moto) {
    const g = moto.geo;
    if (g.variante === 'sovrapposti') return allarga([-g.L1 * 0.9, -0.12 * g.L1, g.L1 * 0.9, g.h1 + g.b2 + 0.25 * g.L1], 0.05);
    const W = g.larg.reduce((a, b) => a + b, 0), H = Math.max(...g.larg);
    return allarga([-0.5 * W, -0.25 * W, 1.5 * W, H + 0.35 * W], 0.04);
  },
  fisso: () => '',
  mobile(D, S, st) {
    const g = st.moto.geo, xr = S.corpi.b1.x || 0, [x0, , x1] = this.ingombro(st.moto);
    const passo = g.variante === 'sovrapposti' ? Math.max(0.2, Math.round(g.L1 * 5) / 10) : 0.5;
    let s = pavimento(D, xr + x0 - 1, xr + x1 + 1, passo);
    if (g.variante === 'sovrapposti') {
      const c1 = S.corpi.b1.centro, c2 = S.corpi.b2.centro, [ax, ay] = D.P([c1[0] - g.L1 / 2, g.h1]);
      s += `<rect class="f2-corpo" x="${n2(ax)}" y="${n2(ay)}" width="${n2(g.L1 * D.s)}" height="${n2(g.h1 * D.s)}" rx="2.5"/>` + testo(...D.P([c1[0] - g.L1 / 2 + 0.06 * g.L1, g.h1 / 2]).map((v, i) => v + (i ? 4 : 0)), '1', 'f2-nota', 'start');
      return s + blocco(D, c2, g.b2, 0, 'f2-corpo2', '2');
    }
    Object.entries(S.corpi).forEach(([k, c], i) => { if (/^b\d/.test(k)) s += blocco(D, c.centro, c.b, 0, 'f2-corpo', String(i + 1)); });
    return s;
  },
};

// ================================================================ MOTO CIRCOLARE (dall'alto)
const circolare = {
  ingombro(moto) { const r = moto.geo.r; return [-1.35 * r, -1.35 * r, 1.35 * r, 1.35 * r]; },
  fisso(D, st) {
    const r = st.moto.geo.r, [cx, cy] = D.P([0, 0]);
    return `<circle class="f2-sottile" cx="${n2(cx)}" cy="${n2(cy)}" r="${n2(r * D.s)}"/><circle class="f2-perno" cx="${n2(cx)}" cy="${n2(cy)}" r="3.5"/>`;
  },
  mobile(D, S, st) {
    const r = st.moto.geo.r, c = S.corpi.corpo.centro;
    return linea(D, [0, 0], c, 'f2-fune') + cerchio(D, c, 0.07 * r, 'f2-corpo2', 6) + testo(...D.P([c[0] / 2, c[1] / 2]).map((v, i) => v + (i ? -6 : 6)), 'r', 'f2-nota');
  },
};

// ================================================================ GIRO DELLA MORTE
const giro = {
  ingombro(moto, d, st) {
    const g = moto.geo, pts = [...g.guida, [0, 2 * g.R]];
    centri(st, 'corpo').forEach(c => pts.push(c));
    return allarga(estremi(pts, 0.1 * g.R), 0.05);
  },
  fisso(D, st) {
    const g = st.moto.geo, pts = g.guida, [x0] = D.P(pts[0]), [x1] = D.P(pts[pts.length - 1]);
    let s = terreno(Math.min(x0, D.X(-g.R)), D.Y(0) + 3, x1 + 10, D.Y(0) + 3, -1);
    s += `<polyline class="f2-guida" points="${pts.map(p => pt(...D.P(p))).join(' ')}"/>`;
    s += `<line class="f2-ang" x1="${n2(D.X(0))}" y1="${n2(D.Y(g.R))}" x2="${n2(D.X(g.R))}" y2="${n2(D.Y(g.R))}" stroke-dasharray="3 3"/>` + testo(D.X(g.R / 2), D.Y(g.R) - 5, 'R');
    if (g.h > 0) { const xs = pts[0][0]; s += `<line class="f2-ang" x1="${n2(D.X(xs) - 12)}" y1="${n2(D.Y(0))}" x2="${n2(D.X(xs) - 12)}" y2="${n2(D.Y(g.h))}" stroke-dasharray="3 3"/>` + testo(D.X(xs) - 16, D.Y(g.h / 2), `h = ${fmt(g.h, 'm')}`, 'f2-nota', 'end'); }
    return s;
  },
  mobile(D, S, st) {
    const g = st.moto.geo, c = S.corpi.corpo.centro, r = 0.07 * g.R;
    if (g.sfera) return cerchio(D, c, r, 'f2-corpo2', 5);
    const u = S.assi?.u || [1, 0];
    return blocco(D, [c[0] - (S.assi?.n?.[0] || 0) * 0, c[1]], 2 * r, Math.atan2(u[1], u[0]));
  },
};

// ================================================================ CURVA SOPRAELEVATA (sezione)
const curva = {
  ingombro(moto) { const g = moto.geo, L = g.largo; return [-1.35 * L, -0.55 * L, 1.25 * L, 1.0 * L]; },
  fisso(D, st) {
    const g = st.moto.geo, L = g.largo, u = [Math.cos(g.th), Math.sin(g.th)];
    const A = [-L * 1.15 * u[0], -L * 1.15 * u[1]], B = [L * 1.15 * u[0], L * 1.15 * u[1]];
    let s = poly(D, [A, B, [B[0], Math.min(A[1], B[1]) - 0.25 * L], [A[0], Math.min(A[1], B[1]) - 0.25 * L]], 'f2-piano');
    const [ax, ay] = D.P([-L * 0.95, 0.65 * L]);
    s += `<line class="f2-ang" x1="${n2(ax + 70)}" y1="${n2(ay)}" x2="${n2(ax)}" y2="${n2(ay)}"/><polygon class="f2-perno" points="${pt(ax, ay)} ${pt(ax + 8, ay - 4)} ${pt(ax + 8, ay + 4)}"/>` + testo(ax, ay - 8, 'verso il centro della curva', 'f2-legt', 'start');
    const r = 40, [bx, by] = D.P(B);
    if (g.th > 0.01) s += `<path class="f2-ang" d="M ${pt(bx - r, by + 0)} A ${r} ${r} 0 0 1 ${pt(bx - r * Math.cos(g.th), by + r * Math.sin(g.th))}"/>`;
    s += testo(D.X(0) + 46, D.Y(-0.2 * L), `θ = ${fmt(g.th * 180 / Math.PI, '°', 3).replace(' ', '')}`);
    return s;
  },
  mobile(D, S, st) {
    const g = st.moto.geo, c = S.corpi.auto.centro, w = 0.9 * g.largo, h = g.alto, th = g.th, [x, y] = D.P(c), deg = -th * 180 / Math.PI;
    const W = w * D.s, H = h * D.s;
    return `<g transform="translate(${n2(x)},${n2(y)}) rotate(${n2(deg)})"><rect class="f2-corpo" x="${n2(-W / 2)}" y="${n2(-H / 2)}" width="${n2(W)}" height="${n2(H * 0.72)}" rx="${n2(H * 0.25)}"/>`
      + `<circle class="f2-perno" cx="${n2(-W * 0.32)}" cy="${n2(H * 0.32)}" r="${n2(H * 0.18)}"/><circle class="f2-perno" cx="${n2(W * 0.32)}" cy="${n2(H * 0.32)}" r="${n2(H * 0.18)}"/></g>`;
  },
};

// ================================================================ URTI
const urti = {
  ingombro(moto) {
    const g = moto.geo;
    if (g.tipo === 'urti1d') return allarga([g.xmin, -0.3, g.xmax, 0.7], 0.04);
    return allarga(estremi(g.pts, Math.max(g.r1, g.r2) * 1.5), 0.05);
  },
  fisso(D, st) {
    const g = st.moto.geo;
    if (g.tipo === 'urti1d') { const [x0, , x1] = this.ingombro(st.moto); return terreno(D.X(x0), D.Y(0), D.X(x1), D.Y(0), -1); }
    return g.tracce.map(tr => polilinea(D, tr, 'f2-sottile')).join('');
  },
  mobile(D, S, st) {
    const g = st.moto.geo, c1 = S.corpi.b1.centro, c2 = S.corpi.b2.centro;
    if (g.tipo === 'urti1d') {
      const carrello = (c, w, n) => { const [x, y] = D.P(c), W = w * D.s, H = 0.18 * D.s; return `<rect class="f2-corpo" x="${n2(x - W / 2)}" y="${n2(y - H / 2)}" width="${n2(W)}" height="${n2(H)}" rx="3"/><circle class="f2-perno" cx="${n2(x - W * 0.3)}" cy="${n2(y + H / 2)}" r="${n2(Math.max(2.5, 0.035 * D.s))}"/><circle class="f2-perno" cx="${n2(x + W * 0.3)}" cy="${n2(y + H / 2)}" r="${n2(Math.max(2.5, 0.035 * D.s))}"/>${testo(x, y + 4, n)}`; };
      return carrello(c1, g.w1, '1') + carrello(c2, g.w2, '2') + cm(D, [S.corpi.cm.centro[0], 0.42]);
    }
    return cerchio(D, c1, g.r1, 'f2-corpo2') + testo(...D.P(c1).map((v, i) => v + (i ? 4 : 0)), '1') + cerchio(D, c2, g.r2, 'f2-corpo') + testo(...D.P(c2).map((v, i) => v + (i ? 4 : 0)), '2') + cm(D, S.corpi.cm.centro);
  },
};

// ================================================================ ROTAZIONE ATTORNO A UN ASSE
function corpoRotante(D, c, corpo, R, th) {
  const [x, y] = D.P(c), r = R * D.s;
  if (corpo.startsWith('asta')) {
    const da = corpo === 'asta_estremo' ? 0 : -r / 2, a = r + da;
    return `<g transform="translate(${n2(x)},${n2(y)}) rotate(${n2(-th * 180 / Math.PI)})"><line class="f2-asta" x1="${n2(da)}" y1="0" x2="${n2(a)}" y2="0" stroke-width="${n2(Math.max(6, 0.05 * r))}"/></g><circle class="f2-perno" cx="${n2(x)}" cy="${n2(y)}" r="3.5"/>`;
  }
  const forma = corpo === 'anello' ? `<circle class="f2-anello" cx="${n2(x)}" cy="${n2(y)}" r="${n2(r * 0.95)}"/>` : `<circle class="${corpo === 'sfera' ? 'f2-corpo2' : 'f2-corpo'}" cx="${n2(x)}" cy="${n2(y)}" r="${n2(r)}"/>`;
  return forma + segnoRotazione(x, y, r, th) + `<circle class="f2-perno" cx="${n2(x)}" cy="${n2(y)}" r="3"/>`;
}
const rotazione_asse = {
  ingombro(moto) {
    const g = moto.geo, R = g.corpo.startsWith('asta') ? g.R : g.R;
    if (g.appesa) return allarga([-1.2 * R - 0.2, -0.05, Math.max(1.2 * R, g.rf + 0.3), g.Hc + 1.2 * R + 0.15], 0.05);
    return [-1.3 * R, -1.3 * R, 1.3 * R, 1.3 * R];
  },
  fisso(D, st) {
    const g = st.moto.geo;
    if (!g.appesa) return '';
    const [ax, ay] = D.P([0, g.Hc]);
    return terreno(D.X(-1.2 * g.R - 0.2), D.Y(0), D.X(g.rf + 0.4), D.Y(0), -1) + `<line class="f2-fune" x1="${n2(ax)}" y1="${n2(ay)}" x2="${n2(ax)}" y2="${n2(D.Y(g.Hc + 1.15 * g.R + 0.1))}"/>`;
  },
  mobile(D, S, st) {
    const g = st.moto.geo, r = S.corpi.ruota;
    let s = corpoRotante(D, r.centro, g.corpo, g.R, r.th);
    if (g.appesa) {
      const m = S.corpi.massa.centro;
      if (g.corpo.startsWith('asta')) s += cerchio(D, r.centro, g.rf, 'f2-corpo2', 3);
      s += linea(D, [g.rf, g.Hc], [m[0], m[1] + 0.08], 'f2-fune') + blocco(D, m, 0.16, 0, 'f2-corpo', 'm');
    }
    return s;
  },
};

// ================================================================ MOMENTO ANGOLARE (dall'alto)
const momento_angolare = {
  ingombro(moto) {
    const g = moto.geo, r = g.tipo === 'dischi' ? Math.max(g.R1, g.R2) : Math.max(g.r1, g.r2, 0.3);
    return [-1.3 * r, -1.3 * r, 1.3 * r, 1.3 * r];
  },
  fisso: () => '',
  mobile(D, S, st) {
    const g = st.moto.geo, [x, y] = D.P([0, 0]);
    if (g.tipo === 'dischi') {
      const d1 = S.corpi.d1, d2 = S.corpi.d2;
      let s = `<circle class="f2-corpo" cx="${n2(x)}" cy="${n2(y)}" r="${n2(g.R1 * D.s)}"/>` + segnoRotazione(x, y, g.R1 * D.s, d1.th);
      s += `<g opacity="${d2.quota > 0 ? 0.55 : 1}"><circle class="f2-corpo2" cx="${n2(x)}" cy="${n2(y)}" r="${n2(g.R2 * D.s)}"${d2.quota > 0 ? ' stroke-dasharray="5 4"' : ''}/>` + segnoRotazione(x, y, g.R2 * D.s, d2.th) + '</g>';
      if (d2.quota > 0) s += testo(x, y - g.R1 * D.s - 8, 'il disco 2 sta cadendo', 'f2-legt');
      return s;
    }
    const p = S.corpi.pattinatrice, rr = p.r, body = Math.max(0.14, 0.22 * Math.min(g.r1, g.r2 || g.r1));
    const mani = [0, 1].map(k => [rr * Math.cos(p.th + k * Math.PI), rr * Math.sin(p.th + k * Math.PI)]);
    let s = `<circle class="f2-corpo" cx="${n2(x)}" cy="${n2(y)}" r="${n2(body * D.s)}"/>`;
    for (const m of mani) s += linea(D, [0, 0], m, 'f2-asta sottile') + cerchio(D, m, 0.06, 'f2-corpo2', 5);
    return s + segnoRotazione(x, y, body * D.s, p.th);
  },
};

// ================================================================ ORBITE
const orbita = {
  ingombro(moto, d, st) {
    const g = moto.geo;
    if (g.tipo === 'fuga') return allarga([-1.5 * g.R, -1.15 * g.R, 1.5 * g.R, g.rTop * 1.05], 0.04);
    return allarga(estremi([...g.traccia, [g.R, g.R], [-g.R, -g.R]]), 0.06);
  },
  fisso(D, st) {
    const g = st.moto.geo, [cx, cy] = D.P([0, 0]);
    let s = `<circle class="f2-pianeta" cx="${n2(cx)}" cy="${n2(cy)}" r="${n2(Math.max(3, g.R * D.s))}"/>`;
    if (g.tipo === 'fuga') return s + `<line class="f2-sottile" x1="${n2(cx)}" y1="${n2(cy)}" x2="${n2(cx)}" y2="${n2(D.Y(g.rTop))}"/>`;
    for (const a of g.aree) s += `<polygon class="f2-area" points="${a.pts.map(p => pt(...D.P(p))).join(' ')}"/>`;
    if (g.aree.length) s += testo(...D.P(g.aree[0].pts[12]).map((v, i) => v + (i ? -10 : 0)), 'aree uguali in tempi uguali', 'f2-legt');
    if (st.opz.traiettoria !== false) s += polilinea(D, g.traccia, 'f2-traccia');
    return s;
  },
  mobile(D, S) { const [x, y] = D.P(S.corpi.satellite.centro); return `<circle class="f2-corpo2" cx="${n2(x)}" cy="${n2(y)}" r="6"/>`; },
};

export const DISEGNI_B = { oscillatore, atwood, blocchi_contatto: blocchi, circolare, giro_della_morte: giro, curva_sopraelevata: curva, urti, rotazione_asse, momento_angolare, orbita };

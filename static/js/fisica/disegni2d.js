// ============ LABORATORIO FISICA: I DISEGNI 2D DELLE SCENE (fase 1) ============
// Per ogni scena: ingombro(moto, d) → [x0, y0, x1, y1] in metri; fisso(D, st) → SVG del livello che non cambia
// (piano, suolo, parete, traiettoria); mobile(D, S, st) → SVG dei corpi all'istante t. I vettori li aggiunge vista2d.js.
// D converte metri in pixel (D.X, D.Y, D.P, D.s). Solo stringhe SVG: nessun accesso alla pagina.
import { esc } from '../util.js';
import { fmt } from './unita.js';
import { pt, zigzag, terreno } from './vista2d.js';
import { DISEGNI_B } from './disegni2d-b.js';
import { DISEGNI_C } from './disegni2d-c.js';
import { DISEGNI_D } from './disegni2d-d.js';
import { DISEGNI_E } from './disegni2d-e.js';
import { DISEGNI_F } from './disegni2d-f.js';

export const n2 = x => (Math.round(x * 100) / 100).toString();
export const poly = (D, pts, cls) => `<polygon class="${cls}" points="${pts.map(p => pt(...D.P(p))).join(' ')}"/>`;
export const linea = (D, a, b, cls) => { const [x1, y1] = D.P(a), [x2, y2] = D.P(b); return `<line class="${cls}" x1="${n2(x1)}" y1="${n2(y1)}" x2="${n2(x2)}" y2="${n2(y2)}"/>`; };
export const testo = (x, y, s, cls = 'f2-nota', anc = 'middle') => `<text class="${cls}" x="${n2(x)}" y="${n2(y)}" text-anchor="${anc}">${esc(s)}</text>`;
// un blocco quadrato di lato b (metri) con il centro in c, ruotato dell'angolo ang (radianti, antiorario)
export function blocco(D, c, b, ang, cls = 'f2-corpo', etichetta = '') {
  const [x, y] = D.P(c), h = b * D.s / 2, deg = -ang * 180 / Math.PI;
  return `<g transform="translate(${n2(x)},${n2(y)}) rotate(${n2(deg)})"><rect class="${cls}" x="${n2(-h)}" y="${n2(-h)}" width="${n2(2 * h)}" height="${n2(2 * h)}" rx="2.5"/>${etichetta ? `<text class="f2-nota" x="0" y="4" text-anchor="middle" transform="rotate(${n2(-deg)})">${esc(etichetta)}</text>` : ''}</g>`;
}
// estremi di un insieme di punti (per l'ingombro)
export function estremi(punti, pad = 0) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of punti) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
}
export const allarga = ([x0, y0, x1, y1], f) => { const d = Math.max(x1 - x0, y1 - y0) * f; return [x0 - d, y0 - d, x1 + d, y1 + d]; };
export const centri = (st, corpo) => (st?.camp?.stati || []).map(S => S.corpi[corpo]?.centro).filter(Boolean);

// ================================================================ PIANO INCLINATO
// il piano: triangolo (cima A, fondo B, spigolo in basso a sinistra), oppure una lastra se è quasi orizzontale o verticale
function pianoFisso(D, G) {
  const { A, B, L, H } = G, out = [];
  const xMin = Math.min(0, B[0]) - 0.12 * L, xMax = B[0] + 0.18 * L;
  if (H > 0.015 * L && B[0] > 0.015 * L) {
    out.push(poly(D, [[0, 0], B, A], 'f2-piano'));
    // l'angolo θ in fondo, con il valore
    const r = Math.min(46, 0.22 * L * D.s), [bx, by] = D.P(B), th = G.th;
    out.push(`<path class="f2-ang" d="M ${pt(bx - r, by)} A ${n2(r)} ${n2(r)} 0 0 1 ${pt(bx - r * Math.cos(th), by - r * Math.sin(th))}"/>`);
    out.push(testo(bx - r - 8 - 18 * Math.cos(th / 2), by - 6 - 10 * Math.sin(th / 2), `θ = ${fmt(G.th * 180 / Math.PI, '°', 3).replace(' ', '')}`, 'f2-nota', 'end'));
  } else if (H <= 0.015 * L) {
    out.push(poly(D, [[0, 0], [B[0], 0], [B[0], -0.035 * L], [0, -0.035 * L]], 'f2-piano'));
  } else {
    out.push(poly(D, [[0, 0], [0, H], [-0.035 * L, H], [-0.035 * L, 0]], 'f2-piano'));
  }
  const [gx0, gy] = D.P([xMin, 0]), [gx1] = D.P([xMax, 0]);
  out.push(terreno(gx0, gy, gx1, gy, -1));
  return out.join('');
}
function geoPianoIngombro(moto, d, st) {
  const G = moto.geo.G, punti = [[0, 0], G.A, G.B, [-0.05 * G.L, 0], [G.B[0] + 0.1 * G.L, 0]];
  for (const k of ['blocco', 'corpo', 'b1', 'b2']) centri(st, k).forEach(c => punti.push(c));
  if (moto.geo.tipo === 'appeso') { const { C, rp, b } = moto.geo; punti.push([C[0] - rp - b, C[1] + rp]); }
  return allarga(estremi(punti, (moto.geo.b || moto.geo.R || 0.05 * G.L)), 0.12);
}
function rotolaMobile(D, S, geo) {
  const c = S.corpi.corpo, [x, y] = D.P(c.centro), r = c.R * D.s, ang = -c.phi * 180 / Math.PI, k = geo.corpo;
  let corpo;
  if (k === 'anello' || k === 'cilindro_cavo' || k === 'sfera_cava') corpo = `<circle class="f2-corpo2" r="${n2(r)}"/><circle class="f2-buco" r="${n2(r * (k === 'sfera_cava' ? 0.86 : 0.8))}"/>`;
  else if (k === 'cilindro_spesso') corpo = `<circle class="f2-corpo2" r="${n2(r)}"/><circle class="f2-buco" r="${n2(r * geo.rInt / c.R)}"/>`;
  else corpo = `<circle class="${k === 'sfera_piena' ? 'f2-corpo2' : 'f2-corpo'}" r="${n2(r)}"/>${k === 'disco' || k === 'cilindro_pieno' ? `<circle class="f2-ang" r="${n2(r * 0.18)}"/>` : ''}`;
  // un raggio e un punto sul bordo mostrano la rotazione
  return `<g transform="translate(${n2(x)},${n2(y)}) rotate(${n2(ang)})">${corpo}<line class="f2-raggio" x1="0" y1="0" x2="${n2(r)}" y2="0"/><circle class="f2-perno" cx="${n2(r * 0.82)}" cy="0" r="${n2(Math.max(1.6, r * 0.09))}"/></g>`;
}
// la fune da un punto al bordo della carrucola (tangente), per il blocco appeso
function tangente(P, C, r) {
  const dx = P[0] - C[0], dy = P[1] - C[1], d = Math.hypot(dx, dy);
  if (d <= r) return [C[0], C[1] + r];
  const a = Math.atan2(dy, dx), b = Math.acos(r / d);
  return [C[0] + r * Math.cos(a + b), C[1] + r * Math.sin(a + b)];
}
export const piano_inclinato = {
  ingombro: geoPianoIngombro,
  fisso(D, st) {
    const geo = st.moto.geo;
    let s = pianoFisso(D, geo.G);
    if (geo.tipo === 'appeso') {
      const { C, rp } = geo, [cx, cy] = D.P(C), [ax, ay] = D.P(geo.G.A);
      s += `<line class="f2-fune" x1="${n2(ax)}" y1="${n2(ay)}" x2="${n2(cx)}" y2="${n2(cy)}"/>`;   // il supporto
      void rp;
    }
    return s;
  },
  mobile(D, S, st) {
    const geo = st.moto.geo, out = [];
    if (geo.tipo === 'rotola') return rotolaMobile(D, S, geo);
    if (geo.tipo === 'appeso') {
      const { C, rp } = geo, c1 = S.corpi.b1.centro, c2 = S.corpi.b2.centro, b = geo.b, tesa = !/allentata/.test(S.regime);
      const T1 = tangente(c1, C, rp), [cx, cy] = D.P(C);
      out.push(`<g transform="translate(${n2(cx)},${n2(cy)}) rotate(${n2(-(S.corpi.carrucola.ang * 180 / Math.PI))})"><circle class="f2-corpo2" r="${n2(rp * D.s)}"/><line class="f2-raggio" x1="0" y1="0" x2="${n2(rp * D.s)}" y2="0"/><circle class="f2-perno" r="2.2"/></g>`);
      out.push(linea(D, c1, T1, 'f2-fune' + (tesa ? '' : ' molle')));
      out.push(linea(D, [C[0] - rp, C[1]], [c2[0], c2[1] + b / 2], 'f2-fune' + (tesa ? '' : ' molle')));
      out.push(blocco(D, c1, b, -geo.G.th, 'f2-corpo', '1'));
      out.push(blocco(D, c2, b, 0, 'f2-corpo', '2'));
      return out.join('');
    }
    if (geo.tipo === 'sul_piano') {
      const c1 = S.corpi.b1.centro, c2 = S.corpi.b2.centro, b = geo.b, tesa = !/allentata/.test(S.regime);
      out.push(linea(D, c1, c2, 'f2-fune' + (tesa ? '' : ' molle')));
      out.push(blocco(D, c1, b, -geo.G.th, 'f2-corpo', '1'), blocco(D, c2, b, -geo.G.th, 'f2-corpo', '2'));
      return out.join('');
    }
    // blocco (anche tirato dalla fune)
    const c = S.corpi.blocco;
    if (geo.fune) {
      const F = S.forze.find(f => f.tipo === 'T');
      if (F) { const n = Math.hypot(...F.F) || 1, l = 0.18 * geo.G.L; out.push(linea(D, c.centro, [c.centro[0] + F.F[0] / n * l, c.centro[1] + F.F[1] / n * l], 'f2-fune')); }
    }
    out.push(blocco(D, c.centro, c.b, c.volo ? 0 : -geo.G.th));
    return out.join('');
  },
};

// ================================================================ PROIETTILE
export const proiettile = {
  ingombro(moto) {
    const pts = [...moto.geo.traccia, ...moto.geo.ombra, [0, 0]];
    const [x0, y0, x1, y1] = estremi(pts);
    const w = Math.max(x1 - x0, 1e-3), h = Math.max(y1 - y0, 1e-3), d = Math.max(w, h);
    return [x0 - 0.06 * d, Math.min(0, y0) - 0.08 * d, x1 + 0.06 * d, y1 + 0.1 * d];
  },
  fisso(D, st) {
    const geo = st.moto.geo, r = st.moto.riep, out = [];
    const [x0, y0, x1] = this.ingombro(st.moto);
    void y0;
    out.push(terreno(D.X(x0), D.Y(0), D.X(x1), D.Y(0), -1));
    if (geo.h0 > 0) out.push(poly(D, [[-0.02 * (x1 - x0), 0], [-0.02 * (x1 - x0), geo.h0], [0.01 * (x1 - x0), geo.h0], [0.01 * (x1 - x0), 0]], 'f2-piano'));
    if (st.opz.traiettoria !== false) {
      if (geo.ombra.length) out.push(`<polyline class="f2-ombra" points="${geo.ombra.map(p => pt(...D.P(p))).join(' ')}"/>`);
      out.push(`<polyline class="f2-traccia" points="${geo.traccia.map(p => pt(...D.P(p))).join(' ')}"/>`);
      // altezza massima e gittata, scritte
      const [tx, ty] = D.P(geo.top), [gx, gy] = D.P([r.gittata, 0]);
      if (r.t_salita > 0) out.push(`<line class="f2-ang" x1="${n2(tx)}" y1="${n2(ty)}" x2="${n2(tx)}" y2="${n2(D.Y(0))}" stroke-dasharray="2 3"/>`, testo(tx + 6, ty - 8, `h max ${fmt(r.h_max, 'm')}`, 'f2-nota', 'start'));
      out.push(testo(gx, gy + 16, `gittata ${fmt(r.gittata, 'm')}`));
      if (geo.ombra.length) { const fine = geo.ombra[geo.ombra.length - 1], [ox, oy] = D.P(fine); out.push(testo(ox, oy - 6, 'nel vuoto', 'f2-nota')); }
    }
    return out.join('');
  },
  mobile(D, S) {
    const [x, y] = D.P(S.corpi.palla.centro);
    return `<circle class="f2-corpo2" cx="${n2(x)}" cy="${n2(y)}" r="7"/>`;
  },
};

// ================================================================ MOLLA
export const molla = {
  ingombro(moto) {
    const g = moto.geo;
    if (g.tipo === 'molla_v') {
      const top = g.l0 + g.deq + g.b / 2;
      return allarga([-1.2 * g.b, -g.A - g.b / 2 - 0.05 * top, 1.2 * g.b + 0.4 * top, top + 0.06 * top], 0.06);
    }
    return allarga([-g.l0 - g.b / 2 - 0.04 * g.l0, -0.08 * g.l0, g.xmax + g.b / 2 + 0.25 * g.l0, g.b + 0.5 * g.l0], 0.05);
  },
  fisso(D, st) {
    const g = st.moto.geo, out = [];
    if (g.tipo === 'molla_v') {
      const top = g.l0 + g.deq + g.b / 2, [x0, y0] = D.P([-1.1 * g.b, top]), [x1] = D.P([1.1 * g.b, top]);
      out.push(terreno(x1, y0, x0, y0, -1));
      // il livello di equilibrio (y = 0)
      out.push(`<line class="f2-ang" x1="${n2(D.X(-1.1 * g.b))}" y1="${n2(D.Y(0))}" x2="${n2(D.X(1.3 * g.b))}" y2="${n2(D.Y(0))}" stroke-dasharray="3 4"/>`, testo(D.X(1.35 * g.b), D.Y(0) + 4, 'equilibrio', 'f2-nota', 'start'));
      return out.join('');
    }
    const xw = -g.l0 - g.b / 2;
    const [wx, wy0] = D.P([xw, 0]), [, wy1] = D.P([xw, g.b + 0.35 * g.l0]);
    out.push(terreno(wx, wy1, wx, wy0, -1));
    out.push(terreno(D.X(xw), D.Y(0), D.X(g.xmax + g.b / 2 + 0.2 * g.l0), D.Y(0), -1));
    out.push(`<line class="f2-ang" x1="${n2(D.X(0))}" y1="${n2(D.Y(0))}" x2="${n2(D.X(0))}" y2="${n2(D.Y(g.b + 0.25 * g.l0))}" stroke-dasharray="3 4"/>`, testo(D.X(0), D.Y(g.b + 0.25 * g.l0) - 5, 'x = 0'));
    return out.join('');
  },
  mobile(D, S, st) {
    const g = st.moto.geo;
    if (g.tipo === 'molla_v') {
      const y = S.corpi.massa.y, top = g.l0 + g.deq + g.b / 2;
      const [ax, ay] = D.P([0, top]), [bx, by] = D.P([0, -y + g.b / 2]);
      return zigzag(ax, ay, bx, by, 10, Math.max(5, g.b * D.s * 0.32)) + blocco(D, [0, -y], g.b, 0, 'f2-corpo', 'm');
    }
    const x = S.corpi.massa.x, xw = -g.l0 - g.b / 2;
    const [ax, ay] = D.P([xw, g.b / 2]), [bx, by] = D.P([x - g.b / 2, g.b / 2]);
    return zigzag(ax, ay, bx, by, 10, Math.max(5, g.b * D.s * 0.28)) + blocco(D, [x, g.b / 2], g.b, 0, 'f2-corpo', 'm');
  },
};

// ================================================================ PENDOLO
export const pendolo = {
  ingombro(moto, d, st) {
    const g = moto.geo, r = g.tipo === 'pendolo' ? 0.07 * g.L : 0;
    const est = g.tipo === 'pendolo_f' ? (g.corpo === 'asta' ? g.ell / 2 + g.d : g.R + g.d) : g.L + r;
    const punti = [[-est, -est], [est, 0.12 * est]];
    if (!g.oscilla || g.thMax > Math.PI / 2) punti.push([0, est]);
    centri(st, 'massa').forEach(c => punti.push(c));
    return allarga(estremi(punti, r), 0.06);
  },
  fisso(D, st) {
    const g = st.moto.geo, out = [], L = g.tipo === 'pendolo_f' ? Math.max(g.d * 2, g.R || g.ell / 2) : g.L;
    const [px, py] = D.P([0, 0]), w = Math.max(30, 0.25 * L * D.s);
    out.push(terreno(px + w, py - 6, px - w, py - 6, -1));
    out.push(`<line class="f2-ang" x1="${n2(px)}" y1="${n2(py)}" x2="${n2(px)}" y2="${n2(py + 0.9 * L * D.s)}" stroke-dasharray="3 4"/>`);
    if (g.oscilla && g.thMax < Math.PI) {
      const r = 0.32 * L * D.s, a = g.thMax;
      out.push(`<path class="f2-ang" d="M ${pt(px - r * Math.sin(a), py + r * Math.cos(a))} A ${n2(r)} ${n2(r)} 0 ${a > Math.PI / 2 ? 1 : 0} 0 ${pt(px + r * Math.sin(a), py + r * Math.cos(a))}" stroke-dasharray="2 3"/>`);
    }
    return out.join('');
  },
  mobile(D, S, st) {
    const g = st.moto.geo, c = S.corpi.massa.centro, [px, py] = D.P([0, 0]), [x, y] = D.P(c);
    if (g.tipo === 'pendolo_f') {
      const th = S.corpi.massa.th, u = [Math.sin(th), -Math.cos(th)];
      let corpo;
      if (g.corpo === 'asta') {
        const a = [c[0] - u[0] * g.ell / 2, c[1] - u[1] * g.ell / 2], b = [c[0] + u[0] * g.ell / 2, c[1] + u[1] * g.ell / 2];
        corpo = `<line class="f2-asta" x1="${n2(D.X(a[0]))}" y1="${n2(D.Y(a[1]))}" x2="${n2(D.X(b[0]))}" y2="${n2(D.Y(b[1]))}" stroke-width="${n2(Math.max(5, 0.05 * g.ell * D.s))}"/>`;
      } else corpo = `<circle class="${g.corpo === 'anello' ? 'f2-anello' : 'f2-corpo2'}" cx="${n2(x)}" cy="${n2(y)}" r="${n2(g.R * D.s)}"/>`;
      return corpo + `<circle class="f2-cm" cx="${n2(x)}" cy="${n2(y)}" r="3"/><circle class="f2-perno" cx="${n2(px)}" cy="${n2(py)}" r="3.4"/>`;
    }
    const molle = /allentata/.test(S.regime), r = Math.max(6, 0.07 * g.L * D.s);
    const fune = molle
      ? `<path class="f2-fune molle" d="M ${pt(px, py)} Q ${pt((px + x) / 2 + 0.12 * (y - py), (py + y) / 2 + 0.12 * Math.abs(x - px) + 14)} ${pt(x, y)}"/>`
      : `<line class="${g.fune ? 'f2-fune' : 'f2-asta sottile'}" x1="${n2(px)}" y1="${n2(py)}" x2="${n2(x)}" y2="${n2(y)}"/>`;
    return fune + `<circle class="f2-perno" cx="${n2(px)}" cy="${n2(py)}" r="3.2"/><circle class="f2-corpo2" cx="${n2(x)}" cy="${n2(y)}" r="${n2(r)}"/>`;
  },
};

export const DISEGNI = { piano_inclinato, proiettile, molla, pendolo, ...DISEGNI_B, ...DISEGNI_C, ...DISEGNI_D, ...DISEGNI_E, ...DISEGNI_F };

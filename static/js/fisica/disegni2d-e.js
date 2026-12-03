// ============ LABORATORIO FISICA: I DISEGNI 2D DELLE CARICHE IN MOTO (fase 4) ============
// Armature (+ arancione, − blu), campo E grigio, campo B con i simboli ⊙/⊗ viola, la traiettoria calcolata (grigia)
// e la particella del colore del suo segno. I vettori (v, F_E, F_B) li aggiunge vista2d.js.
import { pt } from './vista2d.js';
import { n2, testo, estremi } from './disegni2d.js';
import { esc } from '../util.js';
import { fmt } from './unita.js';
import { punta, segno, segnoDi } from './disegni2d-c.js';
import { grigliaB, fc } from './disegni2d-d.js';

const traccia = (D, pts, cls = 'f2-traccia') => (pts.length > 1 ? `<polyline class="${cls}" points="${pts.map(p => pt(...D.P(p))).join(' ')}"/>` : '');
const particella = (D, c, q, r = 7, nome = '') => {
  const [x, y] = D.P(c);
  return `<circle class="fq ${segnoDi(q)}" cx="${n2(x)}" cy="${n2(y)}" r="${r}"/>${r >= 7 ? `<text class="fq-s" x="${n2(x)}" y="${n2(y + 4.5)}" text-anchor="middle" font-size="12">${q > 0 ? '+' : q < 0 ? '−' : ''}</text>` : ''}${nome ? `<text class="fq-n" x="${n2(x + r + 3)}" y="${n2(y - r)}">${esc(nome)}</text>` : ''}`;
};
// due armature orizzontali da x = 0 a Lp in y = ±d/2 (spessore in pixel), con i segni: «su» = segno di quella sopra
function armature(D, Lp, d, su) {
  let s = '';
  for (const [y, sg] of [[d / 2, su], [-d / 2, -su]]) {
    const [xa, ya] = D.P([0, y]), [xb] = D.P([Lp, y]), t = 5, yy = y > 0 ? ya - t : ya;
    s += `<rect class="f2-arm ${segnoDi(sg)}" x="${n2(xa)}" y="${n2(yy)}" width="${n2(xb - xa)}" height="${t}" rx="1.5"/>`;
    if (sg) for (let i = 0; i < 8; i++) s += segno(xa + (xb - xa) * (i + 0.5) / 8, y > 0 ? ya - t - 8 : ya + t + 8, sg);
  }
  return s;
}
// le linee del campo E tra le armature (verso: +1 in su, −1 in giù)
function lineeE(D, Lp, d, verso, n = 9) {
  let s = '';
  if (!verso) return s;
  for (let i = 0; i < n; i++) {
    const x = D.X(Lp * (i + 0.5) / n), ya = D.Y(d / 2), yb = D.Y(-d / 2);
    s += `<line class="f2-lc" x1="${n2(x)}" y1="${n2(ya)}" x2="${n2(x)}" y2="${n2(yb)}"/>` + punta(x, (ya + yb) / 2 + (verso > 0 ? -4 : 4), 0, verso > 0 ? -1 : 1, 7, 3);
  }
  return s;
}

// ================================================================ CARICA TRA DUE ARMATURE
const carica_E = {
  ingombro(moto) {
    const g = moto.geo, [, y0, , y1] = estremi(g.traccia), xf = g.D > 0 ? g.Lp + g.D : 1.3 * g.Lp, h = Math.max(y1, g.d / 2) - Math.min(y0, -g.d / 2);
    return [-0.1 * xf, Math.min(y0, -g.d / 2) - 0.18 * h - 0.02 * xf, xf * 1.04, Math.max(y1, g.d / 2) + 0.18 * h + 0.02 * xf];
  },
  fisso(D, st) {
    const g = st.moto.geo, o = st.opz, out = [];
    if (o.linee !== false) out.push(lineeE(D, g.Lp, g.d, Math.sign(g.E)));
    out.push(armature(D, g.Lp, g.d, -Math.sign(g.E)));
    if (g.D > 0) {
      const [xs] = D.P([g.Lp + g.D, 0]), [, y0, , y1] = D.mondo();
      out.push(`<line class="f2-schermo" x1="${n2(xs)}" y1="${n2(D.Y(y1) + 18)}" x2="${n2(xs)}" y2="${n2(D.Y(y0) - 26)}"/>`, testo(xs - 4, D.Y(y1) + 32, 'schermo', 'f2-nota', 'end'));
    }
    if (o.traiettoria !== false) out.push(traccia(D, g.traccia));
    const [x0, y0] = D.P([0, 0]);
    out.push(`<circle class="f2-perno" cx="${n2(x0)}" cy="${n2(y0)}" r="2.2"/>`);
    out.push(testo(10, 16, `E = ${fmt(Math.abs(g.E), 'N/C')} ${g.E > 0 ? 'verso l\'alto' : g.E < 0 ? 'verso il basso' : ''} · ${g.nome}`, 'f2-nota', 'start'));
    return out.join('');
  },
  mobile(D, S, st) { return particella(D, S.corpi.particella.centro, st.moto.geo.q); },
};

// ================================================================ CARICA IN UN CAMPO B (vista lungo B)
const carica_B = {
  ingombro(moto) {
    const g = moto.geo, r = g.r > 0 ? g.r : Math.max(Math.abs(g.vpar) * (g.Tc || 1) * 0.3, 1e-3), c = g.r > 0 ? g.centro : [0, 0];
    return [c[0] - 1.45 * r, c[1] - 1.35 * r, c[0] + 1.45 * r, c[1] + 1.35 * r];
  },
  fisso(D, st) {
    const g = st.moto.geo, o = st.opz, out = [], [x0, y0, x1, y1] = D.mondo();
    out.push(grigliaB(D.X(x0), D.Y(y1) + 22, D.X(x1), D.Y(y0) - 28, Math.sign(g.B), 44));
    if (o.traiettoria !== false) out.push(traccia(D, g.traccia.map(p => [p[0], p[1]])));
    if (g.r > 0) {
      const [cx, cy] = D.P(g.centro), [ox, oy] = D.P([0, 0]);
      out.push(`<line class="f2-ang" x1="${n2(cx)}" y1="${n2(cy)}" x2="${n2(ox)}" y2="${n2(oy)}" stroke-dasharray="3 3"/><path class="f2-ang" d="M ${pt(cx - 4, cy)} L ${pt(cx + 4, cy)} M ${pt(cx, cy - 4)} L ${pt(cx, cy + 4)}"/>`);
      out.push(testo((cx + ox) / 2 + 8, (cy + oy) / 2 + 4, `r = ${fmt(g.r, 'm')}`, 'f2-nota', 'start'));
    }
    const lungo = g.vpar && Math.abs(g.vpar) > 1e-9 ? ` · avanza lungo B (${g.vpar > 0 ? 'verso chi guarda' : 'dentro il foglio'}): si vede in 3D` : '';
    out.push(testo(10, 16, `B ${g.B > 0 ? 'esce dal foglio (⊙)' : g.B < 0 ? 'entra nel foglio (⊗)' : '= 0'} · vista lungo B${lungo}`, 'f2-nota', 'start'));
    return out.join('');
  },
  mobile(D, S, st) { return particella(D, S.corpi.particella.centro, st.moto.geo.q); },
};

// ================================================================ SELETTORE DI VELOCITÀ
const selettore_velocita = {
  ingombro(moto) {
    const g = moto.geo, [, y0, x1, y1] = estremi(g.traccia), X = Math.max(x1, 1.25 * g.Lp);
    return [-0.12 * g.Lp, Math.min(y0, -g.d / 2) - 0.45 * g.d, X * 1.04, Math.max(y1, g.d / 2) + 0.5 * g.d];
  },
  fisso(D, st) {
    const g = st.moto.geo, o = st.opz, out = [], [xa, ya] = D.P([0, g.d / 2]), [xb, yb] = D.P([g.Lp, -g.d / 2]);
    out.push(grigliaB(xa + 6, ya + 6, xb - 6, yb - 6, g.B > 0 ? -1 : 0, 30));
    out.push(lineeE(D, g.Lp, g.d, g.E > 0 ? -1 : 0, 7));
    out.push(armature(D, g.Lp, g.d, g.E > 0 ? 1 : 0));
    // lo schermo con la fenditura all'uscita
    const xs = xb + 3, yw1 = D.Y(g.w / 2), yw2 = D.Y(-g.w / 2);
    out.push(`<line class="f2-schermo" x1="${n2(xs)}" y1="${n2(ya - 18)}" x2="${n2(xs)}" y2="${n2(yw1)}"/><line class="f2-schermo" x1="${n2(xs)}" y1="${n2(yw2)}" x2="${n2(xs)}" y2="${n2(yb + 18)}"/>`);
    out.push(testo(xs + 6, ya - 6, `fenditura w = ${fmt(g.w, 'm')}`, 'f2-nota', 'start'));
    if (o.traiettoria !== false) out.push(traccia(D, g.traccia));
    out.push(testo(10, 16, `E = ${fmt(g.E, 'N/C')} in basso, B = ${fc(g.B, 'campo_magnetico')} entra (⊗) · passa dritta con v = E/B = ${g.B > 0 ? fmt(g.E / g.B, 'm/s') : '—'}`, 'f2-nota', 'start'));
    return out.join('');
  },
  mobile(D, S, st) { return particella(D, S.corpi.particella.centro, st.moto.geo.q); },
};

// ================================================================ CICLOTRONE
const ciclotrone = {
  ingombro(moto) { const R = moto.geo.R; return [-1.22 * R, -1.18 * R, 1.22 * R, 1.18 * R]; },
  fisso(D, st) {
    const g = st.moto.geo, o = st.opz, out = [], R = g.R, gap = Math.max(6, 0.035 * R * D.s), [cx, cy] = D.P([0, 0]), r = R * D.s;
    // le due D (mezzi dischi cavi) separate dalla fessura
    for (const v of [1, -1]) {
      const x = cx + v * gap / 2;
      out.push(`<path class="f2-dee" d="M ${pt(x, cy - r)} A ${n2(r)} ${n2(r)} 0 0 ${v > 0 ? 1 : 0} ${pt(x, cy + r)} Z"/>`);
      out.push(testo(cx + v * (gap / 2 + r * 0.78), cy - r * 0.78, v > 0 ? 'D₁' : 'D₂'));
    }
    out.push(grigliaB(cx - r * 0.7, cy - r * 0.7, cx + r * 0.7, cy + r * 0.7, Math.sign(g.B), 70));
    // la traiettoria: N mezze circonferenze (archi esatti) e l'uscita
    if (o.traiettoria !== false && g.N > 0) {
      let d = `M ${pt(cx, cy)}`;
      const sw = g.s > 0 ? 1 : 0;
      for (let k = 1; k <= g.N; k++) { const rr = g.rk[k] * D.s; d += ` A ${n2(rr)} ${n2(rr)} 0 0 ${sw} ${pt(cx, cy - g.s * g.yc[k] * D.s)}`; }
      const yN = cy - g.s * g.yc[g.N] * D.s, verso = g.N % 2 ? -1 : 1;
      d += ` L ${pt(cx + verso * 0.35 * r, yN)}`;
      out.push(`<path class="f2-traccia" d="${d}"/>`);
    }
    out.push(testo(cx, cy + r + 16, `ΔV = ${fc(g.dV, 'potenziale')} alternata tra D₁ e D₂ · B ${g.B > 0 ? 'esce dal foglio (⊙)' : 'entra (⊗)'}`));
    out.push(testo(10, 16, `${g.nome}: ${g.N} passaggi nella fessura (${fmt(g.N / 2)} giri)`, 'f2-nota', 'start'));
    return out.join('');
  },
  mobile(D, S, st) {
    const g = st.moto.geo, [cx, cy] = D.P([0, 0]), r = g.R * D.s;
    let s = '';
    // i segni delle D: quella da cui la particella esce è al potenziale che la spinge verso l'altra
    if (S.dee) for (const v of [1, -1]) s += `<text class="f2-segno ${segnoDi(S.dee * v * g.q)}" x="${n2(cx + v * r * 0.55)}" y="${n2(cy + r * 0.62)}" text-anchor="middle" style="font-size:18px">${S.dee * v * g.q > 0 ? '+' : '−'}</text>`;
    return s + particella(D, S.corpi.particella.centro, g.q, 6);
  },
};

// ================================================================ SPETTROMETRO DI MASSA
const spettrometro = {
  ingombro(moto) {
    const io = moto.geo.ioni, X = Math.max(...io.map(i => 2 * i.r)), xs = io.map(i => i.x);
    return [Math.min(0, ...xs) - 0.14 * X, -0.5 * X, Math.max(0, ...xs) + 0.14 * X, Math.max(...io.map(i => i.r)) * 1.18];
  },
  fisso(D, st) {
    const g = st.moto.geo, o = st.opz, out = [], [x0, , x1, y1] = D.mondo(), X = Math.max(...g.ioni.map(i => 2 * i.r));
    // la zona con il campo (sopra la lastra) e la lastra
    const [ax, ay] = D.P([x0, y1]), [bx, by] = D.P([x1, 0]);
    out.push(`<rect class="f2-zonab" x="${n2(ax)}" y="${n2(ay)}" width="${n2(bx - ax)}" height="${n2(by - ay)}"/>`);
    out.push(grigliaB(ax, ay + 22, bx, by - 6, Math.sign(g.B), 46));
    out.push(`<line class="f2-lastra" x1="${n2(ax)}" y1="${n2(by)}" x2="${n2(D.X(0)) - 4}" y2="${n2(by)}"/><line class="f2-lastra" x1="${n2(D.X(0)) + 4}" y1="${n2(by)}" x2="${n2(bx)}" y2="${n2(by)}"/>`);
    out.push(testo(bx - 6, by + 14, 'lastra', 'f2-nota', 'end'));
    // la zona di accelerazione: due griglie con la tensione, e la sorgente
    const xs = D.X(0);
    for (const [y, t] of [[-0.1 * X, '−'], [-0.32 * X, '+']]) { const yy = D.Y(y); out.push(`<line class="f2-griglia" x1="${n2(xs - 26)}" y1="${n2(yy)}" x2="${n2(xs + 26)}" y2="${n2(yy)}"/>`, testo(xs + 34, yy + 4, t, 'f2-nota', 'start')); }
    out.push(testo(xs + 48, D.Y(-0.21 * X) + 4, `ΔV = ${fc(g.dV, 'potenziale')}`, 'f2-nota', 'start'), `<line class="f2-fune" x1="${n2(xs)}" y1="${n2(D.Y(-0.42 * X))}" x2="${n2(xs)}" y2="${n2(by)}" stroke-dasharray="3 3"/>`, testo(xs, D.Y(-0.42 * X) + 14, 'sorgente'));
    // le traiettorie (mezze circonferenze) e i punti d'arrivo
    g.ioni.forEach((io, i) => {
      const [px] = D.P([io.x, 0]), rr = io.r * D.s;
      if (o.traiettoria !== false) out.push(`<path class="f2-traccia" d="M ${pt(xs, by)} A ${n2(rr)} ${n2(rr)} 0 0 ${io.s > 0 ? 1 : 0} ${pt(px, by)}"/>`);
      out.push(`<line class="f2-arrivo" x1="${n2(px)}" y1="${n2(by - 7)}" x2="${n2(px)}" y2="${n2(by + 7)}"/>`, testo(px, by + 26 + (i % 2) * 13, `${i + 1}: ${fmt(Math.abs(io.x), 'm')}`, 'f2-nota'));
    });
    out.push(testo(10, 16, `B ${g.B > 0 ? 'esce dal foglio (⊙)' : 'entra nel foglio (⊗)'} sopra la lastra`, 'f2-nota', 'start'));
    return out.join('');
  },
  mobile(D, S, st) {
    return st.moto.geo.ioni.map((io, i) => particella(D, S.corpi['ione' + (i + 1)].centro, io.q, 5.5, String(i + 1))).join('');
  },
};

export const DISEGNI_E = { carica_E, carica_B, selettore_velocita, ciclotrone, spettrometro };

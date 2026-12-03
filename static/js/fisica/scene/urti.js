// ============ SCENA: URTI ============
// Prima e dopo l'urto i corpi vanno a velocità costante (niente attriti): moto esatto. L'istante dell'urto è la radice
// esatta della distanza tra i corpi (in 2D: |Δr + Δv·t| = r1 + r2). Nell'urto l'impulso è lungo la retta dei centri:
// J = (1 + e)·μ·(v_rel·n), con μ = m1·m2/(m1 + m2): si conserva la quantità di moto, e = 1 conserva anche l'energia.
import { deg, rad, radici2 } from '../motore.js';
import { COSTANTI } from '../unita.js';

const g = COSTANTI.g;

export function simUrti(p, variante) { return variante === 'bi' ? urto2d(p) : urto1d(p); }

function urto1d(p) {
  const m1 = p.m1, m2 = p.m2, v1 = p.v1, v2 = p.v2, e = p.e, M = m1 + m2;
  const w = m => 0.18 + 0.22 * Math.cbrt(m / Math.max(m1, m2));   // larghezza dei carrelli (disegno)
  const w1 = w(m1), w2 = w(m2), vrel = v1 - v2, si = vrel > 1e-12;
  // distanza iniziale: due carrelli e mezzo; l'urto avviene quando si toccano
  const gap = 1.25 * (w1 + w2), x1 = -gap / 2 - w1 / 2, x2 = gap / 2 + w2 / 2, tU = si ? gap / vrel : Infinity;
  const v1f = si ? (m1 * v1 + m2 * v2 - m2 * e * vrel) / M : v1, v2f = si ? (m1 * v1 + m2 * v2 + m1 * e * vrel) / M : v2;
  const T = si ? 2.2 * tU : 2 * gap / Math.max(Math.abs(v1), Math.abs(v2), 1e-9), vcm = (m1 * v1 + m2 * v2) / M, xcm0 = (m1 * x1 + m2 * x2) / M;
  const Ki = 0.5 * m1 * v1 * v1 + 0.5 * m2 * v2 * v2, Kf = 0.5 * m1 * v1f * v1f + 0.5 * m2 * v2f * v2f;
  const stato = t => {
    const dopo = t >= tU, a = Math.min(t, tU), b = Math.max(0, t - tU);
    const X1 = x1 + v1 * a + (dopo ? v1f * b : 0), X2 = x2 + v2 * a + (dopo ? v2f * b : 0);
    const V1 = dopo ? v1f : v1, V2 = dopo ? v2f : v2, h = 0.14;
    const c1 = [X1, h], c2 = [X2, h], cm = [xcm0 + vcm * t, h];
    return {
      t, regime: dopo ? 'dopo l\'urto' : 'prima dell\'urto',
      corpi: { b1: { centro: c1, b: w1 }, b2: { centro: c2, b: w2 }, cm: { centro: cm } },
      forze: [{ tipo: 'P', corpo: 'b1', F: [0, -m1 * g], da: c1 }, { tipo: 'N', corpo: 'b1', F: [0, m1 * g], da: c1 }, { tipo: 'P', corpo: 'b2', F: [0, -m2 * g], da: c2 }, { tipo: 'N', corpo: 'b2', F: [0, m2 * g], da: c2 }],
      cin: [{ tipo: 'v', corpo: 'b1', V: [V1, 0], da: c1 }, { tipo: 'v', corpo: 'b2', V: [V2, 0], da: c2 }],
      val: { x1: X1, x2: X2, v1: V1, v2: V2, p: m1 * V1 + m2 * V2 },
      E: { K: 0.5 * m1 * V1 * V1 + 0.5 * m2 * V2 * V2, Ed: dopo ? Ki - Kf : 0 },
    };
  };
  const tipo = !si ? 'non si urtano' : e >= 1 - 1e-12 ? 'urto elastico' : e <= 1e-12 ? 'urto perfettamente anelastico (restano attaccati)' : 'urto anelastico';
  return {
    T, eventi: si ? [{ t: tU, testo: 'urto' }] : [], stato, avvisi: si ? [] : ['Il corpo 1 non raggiunge il corpo 2: non si urtano.'],
    riep: { regime: tipo, v1f, v2f, p: Math.abs(m1 * v1 + m2 * v2), K_i: Ki, K_f: Kf, K_persa: Ki - Kf, v_cm: Math.abs(vcm), t_urto: si ? tU : null },
    geo: { tipo: 'urti1d', w1, w2, xmin: Math.min(x1 + v1 * Math.min(T, tU) + v1f * Math.max(0, T - tU), x1) - w1, xmax: Math.max(x2 + v2 * Math.min(T, tU) + v2f * Math.max(0, T - tU), x2) + w2 },
  };
}

function urto2d(p) {
  const m1 = p.m1, m2 = p.m2, r1 = p.r1, r2 = p.r2, e = p.e, M = m1 + m2, S = r1 + r2;
  const V1 = [p.v1, 0], V2 = [p.v2 * Math.cos(rad(p.alpha2)), p.v2 * Math.sin(rad(p.alpha2))];
  // il disco 2 sta a distanza tale che (se ci si avvicina) l'urto avvenga circa a t = 1 s
  const D = 6 * S;   // il disco 1 parte a sei «somme dei raggi» dal disco 2
  const P1 = [-D, 0], P2 = [0, p.b];
  // l'istante del contatto: |ΔP + ΔV·t| = r1 + r2, ΔP = P2 − P1, ΔV = V2 − V1
  const dP = [P2[0] - P1[0], P2[1] - P1[1]], dV = [V2[0] - V1[0], V2[1] - V1[1]];
  const rad2 = radici2(dV[0] ** 2 + dV[1] ** 2, 2 * (dP[0] * dV[0] + dP[1] * dV[1]), dP[0] ** 2 + dP[1] ** 2 - S * S);
  const tU = rad2.find(t => t > 1e-12) ?? Infinity, si = Number.isFinite(tU);
  let V1f = V1, V2f = V2, n = null;
  if (si) {
    const C1 = [P1[0] + V1[0] * tU, P1[1] + V1[1] * tU], C2 = [P2[0] + V2[0] * tU, P2[1] + V2[1] * tU];
    n = [(C2[0] - C1[0]) / S, (C2[1] - C1[1]) / S];
    const vn = (V1[0] - V2[0]) * n[0] + (V1[1] - V2[1]) * n[1], J = (1 + e) * m1 * m2 / M * vn;
    V1f = [V1[0] - J / m1 * n[0], V1[1] - J / m1 * n[1]]; V2f = [V2[0] + J / m2 * n[0], V2[1] + J / m2 * n[1]];
  }
  const T = si ? 2.1 * tU : 2 * D / Math.max(Math.hypot(...V1), Math.hypot(...V2), 1e-9), Ki = 0.5 * m1 * (V1[0] ** 2 + V1[1] ** 2) + 0.5 * m2 * (V2[0] ** 2 + V2[1] ** 2);
  const Kf = 0.5 * m1 * (V1f[0] ** 2 + V1f[1] ** 2) + 0.5 * m2 * (V2f[0] ** 2 + V2f[1] ** 2);
  const Pt = [m1 * V1[0] + m2 * V2[0], m1 * V1[1] + m2 * V2[1]], cm0 = [(m1 * P1[0] + m2 * P2[0]) / M, (m1 * P1[1] + m2 * P2[1]) / M];
  const pos = (P0, V, Vf, t) => { const a = Math.min(t, tU), b = Math.max(0, t - tU); return [P0[0] + V[0] * a + Vf[0] * b, P0[1] + V[1] * a + Vf[1] * b]; };
  const stato = t => {
    const dopo = t >= tU, c1 = pos(P1, V1, V1f, t), c2 = pos(P2, V2, V2f, t), u1 = dopo ? V1f : V1, u2 = dopo ? V2f : V2;
    return {
      t, regime: dopo ? 'dopo l\'urto' : 'prima dell\'urto',
      corpi: { b1: { centro: c1, r: r1 }, b2: { centro: c2, r: r2 }, cm: { centro: [cm0[0] + Pt[0] / M * t, cm0[1] + Pt[1] / M * t] } },
      forze: [], cin: [{ tipo: 'v', corpo: 'b1', V: u1, da: c1 }, { tipo: 'v', corpo: 'b2', V: u2, da: c2 }],
      val: { x1: c1[0], x2: c2[0], v1: Math.hypot(...u1), v2: Math.hypot(...u2), p: Math.hypot(m1 * u1[0] + m2 * u2[0], m1 * u1[1] + m2 * u2[1]) },
      E: { K: 0.5 * m1 * (u1[0] ** 2 + u1[1] ** 2) + 0.5 * m2 * (u2[0] ** 2 + u2[1] ** 2), Ed: dopo ? Ki - Kf : 0 },
    };
  };
  const ang = V => (Math.hypot(...V) > 1e-12 ? deg(Math.atan2(V[1], V[0])) : null);
  const a1 = ang(V1f), a2 = ang(V2f);
  let tra = null;
  if (a1 !== null && a2 !== null) { tra = Math.abs(a1 - a2) % 360; if (tra > 180) tra = 360 - tra; }
  const tipo = !si ? 'non si urtano' : e >= 1 - 1e-12 ? 'urto elastico' : e <= 1e-12 ? 'urto perfettamente anelastico' : 'urto anelastico';
  // le traiettorie (per il disegno)
  const tracce = [0, 1].map(i => { const P0 = i ? P2 : P1, V = i ? V2 : V1, Vf = i ? V2f : V1f; return (si ? [0, tU, T] : [0, T]).map(t => pos(P0, V, Vf, t)); });
  return {
    T, eventi: si ? [{ t: tU, testo: 'urto' }] : [], stato, avvisi: si ? [] : ['I dischi non si toccano (parametro d\'urto troppo grande o non si avvicinano).'],
    riep: { regime: tipo, v1f: Math.hypot(...V1f), v2f: Math.hypot(...V2f), angolo1: a1, angolo2: a2, angolo_tra: tra, p: Math.hypot(...Pt), K_i: Ki, K_f: Kf, K_persa: Ki - Kf, v_cm: Math.hypot(...Pt) / M, t_urto: si ? tU : null },
    geo: { tipo: 'urti2d', r1, r2, n, tracce, pts: [P1, P2, pos(P1, V1, V1f, T), pos(P2, V2, V2f, T)] },
  };
}

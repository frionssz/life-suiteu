// ============ SCENA: ORBITE E VELOCITÀ DI FUGA ============
// Due corpi con il corpo centrale fermo. Orbita: soluzione esatta dall'equazione di Keplero (ellisse: E − e·sinE = M;
// iperbole: e·sinhF − F = M; parabola: equazione di Barker, cubica risolta in forma chiusa). Lancio verticale: RK4 a
// passo piccolo, confrontato nelle prove con la formula esatta del moto radiale (cicloide).
import { COSTANTI } from '../unita.js';
import { rad, deg, integraRK4, cerca, interp } from '../motore.js';

const G = COSTANTI.G, DUEPI = 2 * Math.PI;

// E − e·sinE = M (ellisse), Newton dalla stima classica; M qualunque (si toglie e si rimette il numero di giri)
export function keplerE(M, e) {
  const k = Math.floor(M / DUEPI), Mn = M - k * DUEPI;
  let E = e < 0.8 ? Mn : Math.PI;
  for (let i = 0; i < 60; i++) { const d = (E - e * Math.sin(E) - Mn) / (1 - e * Math.cos(E)); E -= d; if (Math.abs(d) < 1e-15) break; }
  return E + k * DUEPI;
}
// e·sinhF − F = M (iperbole)
export function keplerH(M, e) {
  let F = Math.sign(M) * Math.log(2 * Math.abs(M) / e + 1.8);
  for (let i = 0; i < 100; i++) { const d = (e * Math.sinh(F) - F - M) / (e * Math.cosh(F) - 1); F -= d; if (Math.abs(d) < 1e-14 * Math.max(1, Math.abs(F))) break; }
  return F;
}

export function simOrbita(p, variante) { return variante === 'fuga' ? simFuga(p) : simKepler(p); }

function simKepler(p) {
  const mu = G * p.M, m = p.m, r0 = p.r0, v0 = p.v0, be = rad(p.angolo), R = p.R;
  const V0 = [v0 * Math.sin(be), v0 * Math.cos(be)];          // parte da (r0, 0)
  const h = r0 * V0[1], eps = v0 * v0 / 2 - mu / r0, rv = r0 * V0[0];
  const ev = [((v0 * v0 - mu / r0) * r0 - rv * V0[0]) / mu, (-rv * V0[1]) / mu], e1 = Math.hypot(...ev);
  const pp = h * h / mu, om = e1 > 1e-12 ? Math.atan2(ev[1], ev[0]) : 0;
  let nu0 = -om; nu0 = Math.atan2(Math.sin(nu0), Math.cos(nu0));
  // il tipo di traiettoria dal segno dell'energia: partendo quasi da ferma (o con un lancio quasi radiale) l'eccentricità
  // è 1 − 10⁻¹⁴ e non distingue più l'ellisse dalla parabola. Parabola solo con l'energia nulla entro 10⁻⁹·μ/r0
  const epsP = 1e-9 * mu / r0;
  // 1 − e² dall'energia (esatto anche per e vicina a 1, dove 1 − e perde le cifre)
  const q = -2 * eps * h * h / (mu * mu);
  let e = e1, ome = 1 - e1;
  if (eps < -epsP && e1 > 0.5) { e = Math.sqrt(Math.max(0, 1 - q)); ome = Math.max(0, q) / (1 + e); }
  let nuDi, a = null, periodo = null, tipo, ellisse = null;
  if (eps < -epsP) {
    // ellisse: anomalia eccentrica E (E − e·sinE = M) e r = a(1 − e·cosE), ben condizionata anche quasi radiale
    a = -mu / (2 * eps); const n = Math.sqrt(mu / a ** 3); periodo = DUEPI / n;
    const E0 = e < 0.5 ? 2 * Math.atan(Math.sqrt((1 - e) / (1 + e)) * Math.tan(nu0 / 2)) : Math.atan2(rv / Math.sqrt(mu * a), 1 - r0 / a);
    const M0 = E0 - e * Math.sin(E0), s1 = Math.sqrt(1 + e), s2 = Math.sqrt(ome);
    ellisse = { n, M0 };
    ellisse.kep = t => {
      const E = keplerE(M0 + n * t, e), r = a * (1 - e * Math.cos(E)), ang = om + 2 * Math.atan2(s1 * Math.sin(E / 2), s2 * Math.cos(E / 2));
      const vr = Math.sqrt(mu * a) * e * Math.sin(E) / r, vt = h / r;
      return { r, pos: [r * Math.cos(ang), r * Math.sin(ang)], vel: [vr * Math.cos(ang) - vt * Math.sin(ang), vr * Math.sin(ang) + vt * Math.cos(ang)] };
    };
    tipo = e < 1e-6 ? 'orbita circolare' : 'orbita ellittica';
  } else if (eps > epsP) {
    a = pp / (1 - e * e); const n = Math.sqrt(mu / (-a) ** 3);
    const F0 = 2 * Math.atanh(Math.sqrt((e - 1) / (e + 1)) * Math.tan(nu0 / 2)), M0 = e * Math.sinh(F0) - F0;
    nuDi = t => { const F = keplerH(M0 + n * t, e); return 2 * Math.atan(Math.sqrt((e + 1) / (e - 1)) * Math.tanh(F / 2)); };
    tipo = 'traiettoria iperbolica: sfugge';
  } else {
    const k = 0.5 * Math.sqrt(pp ** 3 / mu), D0 = Math.tan(nu0 / 2), tp = -k * (D0 + D0 ** 3 / 3);
    nuDi = t => { const W = (t - tp) / k, s = Math.sqrt(2.25 * W * W + 1), D = Math.cbrt(1.5 * W + s) + Math.cbrt(1.5 * W - s); return 2 * Math.atan(D); };
    tipo = 'traiettoria parabolica: alla velocità di fuga';
  }
  const kv = Math.sqrt(mu / pp);
  const kep = ellisse ? ellisse.kep : t => {
    const nu = nuDi(t), r = pp / (1 + e * Math.cos(nu)), ang = om + nu;
    const vr = kv * e * Math.sin(nu), vt = kv * (1 + e * Math.cos(nu));
    return { r, pos: [r * Math.cos(ang), r * Math.sin(ang)], vel: [vr * Math.cos(ang) - vt * Math.sin(ang), vr * Math.sin(ang) + vt * Math.cos(ang)] };
  };
  // la durata: poco più di un periodo; per le traiettorie aperte finché si allontana a 6 volte la distanza iniziale
  let T;
  if (periodo) T = 1.15 * periodo;
  else {
    const lim = 6 * Math.max(r0, pp / (1 + e)); let t1 = periodo || Math.sqrt(r0 ** 3 / mu);
    for (let i = 0; i < 200 && kep(t1).r < lim; i++) t1 *= 1.6;
    let t0 = 0;
    for (let i = 0; i < 100; i++) { const mid = 0.5 * (t0 + t1); if (kep(mid).r < lim) t0 = mid; else t1 = mid; }
    T = t1;
  }
  // l'impatto con il corpo centrale (se la traiettoria scende sotto il suo raggio)
  let tImp = null;
  const rPeri = ellisse ? a * ome : pp / (1 + e);
  if (rPeri < R) {
    const N = 6000;
    for (let i = 1; i <= N; i++) {
      if (kep(T * i / N).r <= R) {
        let lo = T * (i - 1) / N, hi = T * i / N;
        for (let j = 0; j < 80; j++) { const mid = 0.5 * (lo + hi); if (kep(mid).r <= R) hi = mid; else lo = mid; }
        tImp = hi; break;
      }
    }
    if (tImp !== null) { T = tImp; tipo = 'cade sul corpo centrale'; }
  }
  const stato = t => {
    const k = kep(Math.min(t, T)), r = k.r, F = G * p.M * m / (r * r);
    return {
      t, regime: tImp !== null && t >= tImp ? 'impatto' : tipo, corpi: { satellite: { centro: k.pos } },
      forze: [{ tipo: 'Fg', corpo: 'satellite', F: [-F * k.pos[0] / r, -F * k.pos[1] / r], da: k.pos }],
      cin: [{ tipo: 'v', corpo: 'satellite', V: k.vel, da: k.pos }, { tipo: 'a', corpo: 'satellite', V: [-mu * k.pos[0] / r ** 3, -mu * k.pos[1] / r ** 3], da: k.pos }],
      val: { r, v: Math.hypot(...k.vel) }, E: { K: 0.5 * m * (k.vel[0] ** 2 + k.vel[1] ** 2), Ug: -mu * m / r },
    };
  };
  // la traiettoria e, per le ellissi, due settori spazzati in tempi uguali (seconda legge di Keplero)
  const traccia = [];
  for (let i = 0; i <= 500; i++) traccia.push(kep(T * i / 500).pos);
  const aree = [];
  if (periodo && tImp === null && e > 0.05) {
    const { n, M0 } = ellisse;
    const dt = periodo / 12;
    for (const Mx of [0, Math.PI]) {
      let tx = (Mx - M0) / n; while (tx < 0) tx += periodo;
      const tA = tx - dt / 2, pts = [[0, 0]];
      for (let i = 0; i <= 24; i++) pts.push(kep(tA + dt * i / 24).pos);
      aree.push({ pts, t0: tA, dt });
    }
  }
  const rApo = periodo ? a * (1 + e) : null;
  const riep = {
    regime: tipo, e, a, periodo, r_peri: rPeri, r_apo: rApo, v_peri: h / rPeri, v_apo: rApo ? h / rApo : null,
    v_circ: Math.sqrt(mu / r0), v_fuga: Math.sqrt(2 * mu / r0), E: m * eps, L: m * h, vel_areolare: h / 2,
  };
  const eventi = tImp !== null ? [{ t: tImp, testo: 'impatto' }] : [];
  return { T, eventi, stato, riep, avvisi: [], geo: { tipo: 'orbita', R, traccia, aree, r0 } };
}

// il lancio verticale dalla superficie: r'' = −GM/r²
function simFuga(p) {
  const mu = G * p.M, R = p.R, v0 = p.v0, m = p.m, vf = Math.sqrt(2 * mu / R), eps = v0 * v0 / 2 - mu / R;
  const legato = eps < 0;
  let rMax = null, tVolo = null;
  if (legato) {
    rMax = 1 / (1 / R - v0 * v0 / (2 * mu));
    const k = Math.sqrt(rMax ** 3 / (8 * mu)), etaR = Math.acos(1 - 2 * R / rMax);
    tVolo = 2 * k * (Math.PI - (etaR - Math.sin(etaR)));
  }
  // legato: la soluzione esatta del moto radiale (cicloide) r = rMax(1 − cos η)/2, t + tR = k(η − sin η), con η da ηR a
  // 2π − ηR; prima era RK4 a passo fisso, che vicino alla velocità di fuga (apogeo a centinaia di raggi) sbagliava la
  // durata di qualche per cento. Sfugge: RK4 fino a 20 raggi
  let rv, T;
  if (legato) {
    const k = Math.sqrt(rMax ** 3 / (8 * mu)), etaR = Math.acos(1 - 2 * R / rMax), tR = k * (etaR - Math.sin(etaR));
    T = tVolo;
    rv = t => {
      const eta = keplerE((Math.min(Math.max(t, 0), T) + tR) / k, 1), c = 1 - Math.cos(eta);
      return [Math.max(R, rMax * c / 2), rMax * Math.sin(eta) / (2 * k * c)];
    };
  } else {
    const vInf = Math.sqrt(2 * eps), tStima = 20 * R / Math.max(vInf, 0.3 * vf);
    const r = integraRK4((t, y) => [y[1], -mu / (y[0] * y[0])], 0, [R, v0], tStima / 20000, tStima * 3, (t, y) => (y[0] - R) * (20 * R - y[0]), 400000);
    T = r.tEv ?? r.t[r.t.length - 1];
    rv = t => { const [i, w] = cerca(r.t, t); return [interp(r.y[0], i, w), interp(r.y[1], i, w)]; };
  }
  const stato = t => {
    const [rr, vv] = rv(t), pos = [0, rr], F = mu * m / (rr * rr);
    return {
      t, regime: legato ? (vv >= 0 ? 'sale' : 'ricade') : 'sfugge', corpi: { satellite: { centro: pos } },
      forze: [{ tipo: 'Fg', corpo: 'satellite', F: [0, -F], da: pos }],
      cin: [{ tipo: 'v', corpo: 'satellite', V: [0, vv], da: pos }, { tipo: 'a', corpo: 'satellite', V: [0, -mu / (rr * rr)], da: pos }],
      val: { r: rr, v: Math.abs(vv) }, E: { K: 0.5 * m * vv * vv, Ug: -mu * m / rr },
    };
  };
  return {
    T, eventi: legato ? [{ t: T, testo: 'ricade sulla superficie' }] : [], stato, avvisi: legato ? [] : ['Sfugge: la scena si ferma a 20 raggi dal centro.'],
    riep: { regime: legato ? 'ricade sulla superficie' : 'sfugge', v_fuga: vf, h_max: legato ? rMax - R : null, t_volo: tVolo, E: m * eps },
    geo: { tipo: 'fuga', R, rTop: legato ? rMax : 20 * R },
  };
}

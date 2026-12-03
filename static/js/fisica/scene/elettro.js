// ============ LABORATORIO FISICA: ELETTROSTATICA (fase 3) ============
// Cariche puntiformi (campo, potenziale, forze per sovrapposizione esatta), dipolo (campo; oscillazione in un campo
// uniforme), legge di Gauss (sfere, cilindri e piani carichi) e condensatori (piano, sferico, cilindrico, inserimento
// di un dielettrico). Le scene dei campi sono statiche (T = 0): il «moto» ha un solo stato. Il dipolo nel campo
// uniforme e l'inserimento del dielettrico si animano. Unità SI; k = 1/(4πε0) con ε0 CODATA 2022 (unita.js).
import { COSTANTI, fmt } from '../unita.js';
import { campo, unisci } from '../campi.js';
import { rad, deg, ellK, integraVerlet, cerca, interp } from '../motore.js';

const K = COSTANTI.k, EPS0 = COSTANTI.eps0;
const PED = '₀₁₂₃₄₅₆₇₈₉';
export const pedice = n => String(n).replace(/\d/g, c => PED[c]);
export const statico = (S, riep, avvisi, geo, curve = {}) => { S.E ||= {}; S.cin ||= []; return { T: 0, statico: true, eventi: [], stato: () => S, riep, avvisi, geo, curve }; };
export const linspace = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
// l'intervallo dei valori di una curva, senza i tratti dove diverge (NaN) e con lo zero dentro
export function intervalloY(ys, extra = []) {
  let lo = 0, hi = 0;
  for (const y of [...ys, ...extra]) if (Number.isFinite(y)) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
  // un po' di spazio sopra e sotto, così una linea costante non sta sul bordo
  return [lo < 0 ? lo * 1.08 : lo, hi > lo ? (hi > 0 ? hi * 1.08 : hi) : lo + 1];
}

// ================================================================ CARICHE PUNTIFORMI
// p.cariche: [{ q, x, y, z }]; sonda P in (xP, yP, zP); q0: carica di prova messa in P
export function simCariche(p) {
  const car = p.cariche.map(c => ({ q: c.q, x: c.x, y: c.y, z: c.z || 0 })), P = [p.xP, p.yP, p.zP || 0];
  const punti = [...car.map(c => [c.x, c.y, c.z]), P];
  let scala = 0;
  for (let i = 0; i < punti.length; i++) for (let j = i + 1; j < punti.length; j++) scala = Math.max(scala, Math.hypot(punti[i][0] - punti[j][0], punti[i][1] - punti[j][1], punti[i][2] - punti[j][2]));
  if (!(scala > 0)) scala = 0.1;
  const sorg = unisci(car, 1e-9 * scala), avvisi = [], nome = i => 'q' + pedice(i + 1);
  const unite = sorg.filter(s => s.membri.length > 1);
  for (const s of unite) avvisi.push(`Le cariche ${s.membri.map(nome).join(' e ')} sono nello stesso punto: le considero una carica sola di ${fmt(s.q, 'C')}; la forza tra loro e l'energia del sistema non sono definite.`);
  const rlim = 0.01 * scala;
  // la sonda: sotto rlim dalla carica più vicina il campo diverge e non si calcola
  const c = campo(sorg, ...P), vicino = c.rmin < rlim;
  if (vicino) avvisi.push(`La sonda P è troppo vicina alla carica ${sorg[c.imin].membri.map(nome).join(' + ')}: il campo diverge, i valori in P non si calcolano.`);
  // campo e potenziale che si annullano per simmetria (es. nel punto medio di due cariche uguali) sono zero, non il resto
  // dell'arrotondamento (5,7·10⁻¹³ N/C): sotto 10⁻¹² volte la somma dei moduli dei contributi si scrive 0
  let sE = 0, sV = 0;
  for (const s of sorg) { const r = Math.hypot(P[0] - s.p[0], P[1] - s.p[1], P[2] - s.p[2]); if (r > 0) { sE += Math.abs(K * s.q) / (r * r); sV += Math.abs(K * s.q) / r; } }
  const nullo = (x, scala) => (Math.abs(x) <= 1e-12 * scala ? 0 : x);
  const E = vicino ? [NaN, NaN, NaN] : c.E.map(x => nullo(x, sE)), V = vicino ? NaN : nullo(c.V, sV), Em = Math.hypot(...E);
  // le forze su ogni carica: una per ogni altra carica (per il diagramma) e la risultante
  const forze = [], riep = {};
  const corpi = { P: { centro: [P[0], P[1]], z: P[2] } };
  car.forEach((ci, i) => {
    corpi['q' + (i + 1)] = { centro: [ci.x, ci.y], z: ci.z, q: ci.q };
    const mio = sorg.find(s => s.membri.includes(i));
    if (mio.membri.length > 1) { riep['F' + (i + 1)] = NaN; return; }
    let Fx = 0, Fy = 0, Fz = 0;
    car.forEach((cj, j) => {
      if (j === i) return;
      const dx = ci.x - cj.x, dy = ci.y - cj.y, dz = ci.z - cj.z, r = Math.hypot(dx, dy, dz);
      if (r <= 1e-9 * scala) return;
      const f = K * ci.q * cj.q / (r * r * r);
      Fx += f * dx; Fy += f * dy; Fz += f * dz;
      if (f !== 0) forze.push({ tipo: 'FE', corpo: 'q' + (i + 1), F: [f * dx, f * dy], da: [ci.x, ci.y], ped: `${i + 1}${j + 1}`, scena: false });
    });
    riep['F' + (i + 1)] = Math.hypot(Fx, Fy, Fz);
    // la risultante: nella scena sempre, nel diagramma solo se le forze sono almeno due (con una sola coincide)
    const coppie = forze.filter(f => f.corpo === 'q' + (i + 1)).length;
    if (Fx || Fy) forze.push({ tipo: 'Ftot', corpo: 'q' + (i + 1), F: [Fx, Fy], da: [ci.x, ci.y], ped: String(i + 1), fbd: coppie > 1 });
  });
  // l'energia potenziale del sistema: la somma su tutte le coppie
  let U = 0;
  for (let i = 0; i < sorg.length; i++) for (let j = i + 1; j < sorg.length; j++) U += K * sorg[i].q * sorg[j].q / Math.hypot(sorg[i].p[0] - sorg[j].p[0], sorg[i].p[1] - sorg[j].p[1], sorg[i].p[2] - sorg[j].p[2]);
  if (unite.length) U = NaN;
  const Qtot = car.reduce((a, x) => a + x.q, 0);
  Object.assign(riep, {
    E_P: Em, Ex_P: E[0], Ey_P: E[1], Ez_P: E[2], ang_E: vicino || !(Math.hypot(E[0], E[1]) > 0) ? NaN : deg(Math.atan2(E[1], E[0])),
    V_P: V, F_P: Math.abs(p.q0 ?? 0) * Em, U_P: (p.q0 ?? 0) * V, U, Q_tot: Qtot,
  });
  const S = {
    t: 0, corpi, forze,
    cin: vicino || !(Em > 0) ? [] : [{ tipo: 'E', corpo: 'P', V: [E[0], E[1]], da: [P[0], P[1]] }],
    val: { E_P: Em, V_P: V },
  };
  // i profili lungo la retta orizzontale per P (y = yP, z = zP): V e la componente Ex
  const xs0 = punti.map(q => q[0]), xa = Math.min(...xs0), xb = Math.max(...xs0), sp = Math.max(xb - xa, scala * 0.5);
  const xs = linspace(xa - 0.5 * sp, xb + 0.5 * sp, 400), Vs = [], Exs = [], lontano = [];
  for (const x of xs) {
    const cc = campo(sorg, x, P[1], P[2]);
    const ok = cc.rmin > 2 * rlim;
    Vs.push(ok ? cc.V : NaN); Exs.push(ok ? cc.E[0] : NaN); lontano.push(cc.rmin > 0.08 * scala);
  }
  const rob = ys => ys.filter((y, i) => lontano[i]);
  const [vl, vh] = intervalloY(rob(Vs), [V]), [el, eh] = intervalloY(rob(Exs), [E[0]]);
  const xnome = 'x (retta per P)';
  const curve = {
    V_retta: { x: xs, y: Vs, xnome, xdim: 'lunghezza', punto: vicino ? null : [P[0], V], ymin: vl, ymax: vh },
    E_retta: { x: xs, y: Exs, xnome, xdim: 'lunghezza', punto: vicino ? null : [P[0], E[0]], ymin: el, ymax: eh },
  };
  const geo = { tipo: 'cariche', cariche: car, sorg, P, scala, rlim, piano: car.every(x => x.z === 0), vicino };
  return statico(S, riep, avvisi, geo, curve);
}

// ================================================================ DIPOLO
export function simDipolo(p, variante) {
  if (variante === 'campo_uniforme') return dipoloInCampo(p);
  // il campo di un dipolo: +q in (d/2, 0), −q in (−d/2, 0); p = q·d punta da − a +
  const q = p.q, d = p.d, m = simCariche({ cariche: [{ q, x: d / 2, y: 0, z: 0 }, { q: -q, x: -d / 2, y: 0, z: 0 }], xP: p.xP, yP: p.yP, zP: 0, q0: 0 });
  const pd = q * d, r = Math.hypot(p.xP, p.yP), th = Math.atan2(p.yP, p.xP);
  // l'approssimazione del dipolo puntiforme (valida per r ≫ d): E = k p √(1 + 3cos²θ) / r³
  const Edip = r > 0 ? K * pd * Math.sqrt(1 + 3 * Math.cos(th) ** 2) / r ** 3 : NaN;
  // solo le grandezze del dipolo (la forza tra le due cariche è F1 = F2, l'energia della coppia è U = −kq²/d)
  const c = m.riep;
  m.riep = { p_dip: pd, E_P: c.E_P, Ex_P: c.Ex_P, Ey_P: c.Ey_P, ang_E: c.ang_E, V_P: c.V_P, r_P: r, theta_P: deg(th), E_dip: Edip, err_dip: Number.isFinite(c.E_P) && c.E_P > 0 ? (Edip - c.E_P) / c.E_P * 100 : NaN, F: c.F1, U: c.U };
  m.geo.dipolo = { q, d, pd };
  // E sull'asse (esatto e approssimato) e sull'asse perpendicolare, da d a 10 d
  const ra = linspace(d, 10 * d, 300);
  const asse = ra.map(x => K * q * (1 / (x - d / 2) ** 2 - 1 / (x + d / 2) ** 2)), asseA = ra.map(x => 2 * K * pd / x ** 3);
  const rp = linspace(0, 10 * d, 600), perp = rp.map(x => K * pd / (x * x + d * d / 4) ** 1.5), perpA = rp.map(x => (x > 0.35 * d ? K * pd / x ** 3 : NaN));
  const suAsse = Math.abs(p.yP) < 1e-12 * d && Math.abs(p.xP) >= d, suPerp = Math.abs(p.xP) < 1e-12 * d;
  m.curve = {
    E_asse: { x: ra, y: asse, rif: { y: asseA, nome: 'dipolo puntiforme 2kp/r³' }, xnome: 'r', xdim: 'lunghezza', punto: suAsse ? [Math.abs(p.xP), m.riep.E_P] : null, logx: true, logy: true },
    E_perp: { x: rp.slice(1), y: perp.slice(1), rif: { y: perpA.slice(1), nome: 'dipolo puntiforme kp/r³' }, xnome: 'r', xdim: 'lunghezza', punto: suPerp && Math.abs(p.yP) >= rp[1] ? [Math.abs(p.yP), m.riep.E_P] : null, logx: true, logy: true },
  };
  return m;
}
// un dipolo rigido (due cariche ±q di massa m ciascuna, a distanza d) libero di ruotare attorno al centro in un campo
// uniforme E0 lungo x: momento τ = p × E = −pE sin φ, I = m d²/2. φ'' = −(pE/I) sin φ: come un pendolo (Störmer-Verlet,
// periodo esatto con K(k)). La forza totale è nulla: il centro resta fermo
function dipoloInCampo(p) {
  const { q, d, m, E0 } = p, pd = q * d, I = m * d * d / 2, w2 = pd * E0 / I, phi0 = rad(p.phi0), om0 = p.omega0, pE = pd * E0;
  const Etot = 0.5 * I * om0 * om0 - pE * Math.cos(phi0);
  let T0 = w2 > 0 ? 2 * Math.PI / Math.sqrt(w2) : null, periodo = null, regime, phiMax = null;
  const eq = om0 === 0 && Math.abs(Math.sin(phi0)) < 1e-12;
  if (!(w2 > 0)) { regime = om0 ? 'ruota a velocità costante (nessun momento)' : 'resta fermo: nessun momento'; periodo = om0 ? 2 * Math.PI / Math.abs(om0) : null; }
  else if (eq) regime = Math.cos(phi0) > 0 ? 'equilibrio stabile: p parallelo a E' : 'equilibrio instabile: p opposto a E';
  else if (Etot < pE) {
    phiMax = Math.acos(Math.max(-1, Math.min(1, -Etot / pE)));
    periodo = 4 / Math.sqrt(w2) * ellK(Math.sin(phiMax / 2));
    regime = 'oscilla attorno alla direzione del campo';
  } else {
    // abbastanza energia per girare: il tempo di un giro ∫ dφ/ω (Simpson)
    const n = 4000, om = f => Math.sqrt(Math.max(1e-300, 2 * (Etot + pE * Math.cos(f)) / I));
    let s = 0;
    for (let i = 0; i <= n; i++) { const f = 2 * Math.PI * i / n; s += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) / om(f); }
    periodo = Etot > pE * (1 + 1e-9) ? s * 2 * Math.PI / n / 3 : null;
    regime = 'gira su sé stesso (energia sufficiente per fare il giro)';
  }
  const Tsim = periodo && Number.isFinite(periodo) ? Math.min(3 * periodo, 600) : T0 ? 3 * T0 : 4;
  const h = Math.min(periodo || T0 || Tsim, T0 || Infinity) / 2000;
  const r = integraVerlet(q2 => [-w2 * Math.sin(q2[0])], [phi0], [om0], h, Tsim);
  const ts = r.t, fs = r.q[0], ws = r.v[0];
  let dE = 0;
  for (let i = 0; i < ts.length; i++) dE = Math.max(dE, Math.abs(0.5 * I * ws[i] ** 2 - pE * Math.cos(fs[i]) - Etot));
  const stato = t => {
    const [i, w] = cerca(ts, Math.min(t, Tsim)), f = interp(fs, i, w), om = interp(ws, i, w);
    const u = [Math.cos(f), Math.sin(f)], piu = [u[0] * d / 2, u[1] * d / 2], meno = [-u[0] * d / 2, -u[1] * d / 2];
    return {
      t, corpi: { dipolo: { centro: [0, 0], ang: f, piu, meno } },
      forze: q && E0 ? [{ tipo: 'FE', corpo: 'dipolo', F: [q * E0, 0], da: piu, ped: '+' }, { tipo: 'FE', corpo: 'dipolo', F: [-q * E0, 0], da: meno, ped: '−' }] : [],
      cin: [],
      val: { theta: deg(f), omega: om, tau: -pE * Math.sin(f) },
      E: { Krot: 0.5 * I * om * om, Ue: -pE * Math.cos(f) },
    };
  };
  const riep = {
    regime, p_dip: pd, I, tau0: pE * Math.abs(Math.sin(phi0)), U0: -pE * Math.cos(phi0), periodo: periodo ?? NaN, T0: T0 ?? NaN,
    omega_max: w2 > 0 && !eq ? Math.sqrt(2 * (Etot + pE) / I) : Math.abs(om0), phi_max: phiMax != null ? deg(phiMax) : NaN,
  };
  const avvisi = periodo == null && w2 > 0 && !eq && Etot >= pE ? ['Il dipolo ha esattamente l\'energia per arrivare a φ = 180° (equilibrio instabile): ci arriva in un tempo infinito.'] : [];
  // controllo: lo scostamento massimo dell'energia (relativo a pE) lungo tutta l'integrazione
  return { T: Tsim, eventi: [], stato, riep, avvisi, geo: { tipo: 'dipolo_campo', d, E0, q, pd }, controllo: { dE_rel: pE > 0 ? dE / pE : 0 } };
}

// ================================================================ LEGGE DI GAUSS
// E(r), V(r) e la carica dentro la superficie gaussiana, per ogni corpo (simmetria sferica, cilindrica, piana)
export function gaussSfera(corpo, Q, R, r) {
  const fuori = r >= R;
  if (fuori) return { E: K * Q / (r * r), V: K * Q / r, Qint: Q };
  if (corpo === 'isolante') return { E: K * Q * r / R ** 3, V: K * Q * (3 * R * R - r * r) / (2 * R ** 3), Qint: Q * (r / R) ** 3 };
  return { E: 0, V: K * Q / R, Qint: 0 };                 // conduttore o guscio: tutta la carica sulla superficie
}
export function gaussCilindro(corpo, lam, R, r) {
  if (corpo === 'filo' || r >= R) return { E: lam / (2 * Math.PI * EPS0 * r), lint: lam };
  if (corpo === 'isolante') return { E: lam * r / (2 * Math.PI * EPS0 * R * R), lint: lam * (r / R) ** 2 };
  return { E: 0, lint: 0 };
}
// piano: E con segno (positivo verso +x) alla distanza x dal piano medio; sigma è la carica per unità di superficie
export function gaussPiano(corpo, sigma, s, x) {
  const ax = Math.abs(x), sg = Math.sign(x);
  if (corpo === 'piano' || ax >= s / 2) return { E: sg * sigma / (2 * EPS0), sint: sigma };
  return { E: sigma / s * x / EPS0, sint: sigma * 2 * ax / s };
}
const CORPI_G = {
  sfera_isolante: ['sfera', 'isolante'], sfera_conduttrice: ['sfera', 'conduttore'], guscio_sferico: ['sfera', 'guscio'],
  filo: ['cilindro', 'filo'], cilindro_isolante: ['cilindro', 'isolante'], cilindro_conduttore: ['cilindro', 'conduttore'],
  piano: ['piano', 'piano'], lastra: ['piano', 'lastra'],
};
export function simGauss(p, variante) {
  const [forma, corpo] = CORPI_G[variante] || CORPI_G.sfera_isolante, avvisi = [];
  let riep, val, curve, geo;
  if (forma === 'sfera') {
    const { Q, R, r } = p, g = gaussSfera(corpo, Q, R, r), gR = gaussSfera(corpo, Q, R, R), A = 4 * Math.PI * r * r;
    if (corpo !== 'isolante' && Math.abs(r - R) <= 1e-9 * R) avvisi.push(`La superficie gaussiana coincide con la carica: E salta da 0 (dentro) a ${fmt(gR.E, 'N/C')} (fuori); qui si conta la carica come interna.`);
    riep = { E: g.E, V: g.V, Q_int: g.Qint, Phi: g.Qint / EPS0, Phi_E: g.E * A, E_R: gR.E, V_R: gR.V, rho: corpo === 'isolante' ? Q / (4 / 3 * Math.PI * R ** 3) : NaN, sigma: corpo !== 'isolante' ? Q / (4 * Math.PI * R * R) : NaN, A_g: A };
    const rs = linspace(0, Math.max(3 * R, 1.3 * r), 300), Es = rs.map(x => (x === 0 ? 0 : gaussSfera(corpo, Q, R, x).E)), Vs = rs.map(x => (x === 0 ? gaussSfera(corpo, Q, R, 1e-12 * R).V : gaussSfera(corpo, Q, R, x).V));
    curve = {
      E_r: { x: rs, y: Es, xnome: 'r', xdim: 'lunghezza', punto: [r, g.E], ...range(Es) },
      V_r: { x: rs, y: Vs, xnome: 'r', xdim: 'lunghezza', punto: [r, g.V], ...range(Vs) },
    };
    geo = { tipo: 'gauss', forma, corpo, R, r, Q, Eref: Math.abs(gR.E) };
  } else if (forma === 'cilindro') {
    const { lambda: lam, r, h } = p, R = corpo === 'filo' ? 0 : p.R, g = gaussCilindro(corpo, lam, R, r), A = 2 * Math.PI * r * h;
    if (corpo === 'conduttore' && Math.abs(r - R) <= 1e-9 * R) avvisi.push('La superficie gaussiana coincide con la superficie carica del conduttore: qui si conta la carica come interna.');
    riep = { E: g.E, Q_int: g.lint * h, Phi: g.lint * h / EPS0, Phi_E: g.E * A, E_R: R > 0 ? gaussCilindro(corpo, lam, R, R).E : NaN, rho: corpo === 'isolante' ? lam / (Math.PI * R * R) : NaN, sigma: corpo === 'conduttore' ? lam / (2 * Math.PI * R) : NaN, A_g: A };
    const xmax = Math.max(R > 0 ? 3 * R : 3 * r, 1.3 * r), rs = linspace(0, xmax, 300), Es = rs.map(x => (x === 0 ? (corpo === 'filo' ? NaN : 0) : gaussCilindro(corpo, lam, R, x).E));
    const lim = corpo === 'filo' ? Math.abs(lam) / (2 * Math.PI * EPS0 * xmax / 10) : null;
    curve = { E_r: { x: rs, y: Es, xnome: 'r', xdim: 'lunghezza', punto: [r, g.E], ...(lim ? { ymin: lam > 0 ? 0 : -lim, ymax: lam > 0 ? lim : 0 } : range(Es)) } };
    geo = { tipo: 'gauss', forma, corpo, R, r, h, lambda: lam, Eref: Math.abs(R > 0 ? gaussCilindro(corpo, lam, R, R).E : lam / (2 * Math.PI * EPS0 * h / 2)) };
  } else {
    const { sigma, A, x } = p, s = corpo === 'lastra' ? p.s : 0, g = gaussPiano(corpo, sigma, s, x);
    riep = { E: Math.abs(g.E), Q_int: g.sint * A, Phi: g.sint * A / EPS0, Phi_E: 2 * Math.abs(g.E) * A, rho: corpo === 'lastra' ? sigma / s : NaN, A_g: 2 * A };
    const X = Math.max(1.6 * x, 2 * s, 1e-6), xs = linspace(-X, X, 400), Es = xs.map(z => (corpo === 'piano' && z === 0 ? NaN : gaussPiano(corpo, sigma, s, z).E));
    curve = { E_x: { x: xs, y: Es, xnome: 'x', xdim: 'lunghezza', punto: [x, g.E], ...range(Es) } };
    geo = { tipo: 'gauss', forma, corpo, s, x, A, sigma, Eref: Math.abs(sigma) / (2 * EPS0) };
  }
  // il flusso calcolato come E·A (Phi_E) deve tornare con Q_int/ε0 (legge di Gauss): lo controlla una prova
  const { Phi_E, A_g, ...pulito } = riep;
  val = { E: riep.E, Phi: riep.Phi, Q_int: riep.Q_int };
  geo.E = riep.E;
  return { ...statico({ t: 0, corpi: {}, forze: [], cin: [], val }, pulito, avvisi, geo, curve), controllo: { Phi_E, A_g } };
}
function range(ys) { const [lo, hi] = intervalloY(ys); return { ymin: lo, ymax: hi }; }

// ================================================================ CONDENSATORI
export function simCondensatore(p, variante) {
  if (variante === 'dielettrico') return inserimento(p);
  const er = p.eps_r, avvisi = [];
  let C, C0, extra = {}, curve = {}, geo;
  if (variante === 'sferico' || variante === 'cilindrico') {
    const { R1, R2 } = p, sf = variante === 'sferico';
    C0 = sf ? 4 * Math.PI * EPS0 * R1 * R2 / (R2 - R1) : 2 * Math.PI * EPS0 * p.L / Math.log(R2 / R1);
    C = er * C0;
    const [Q, V] = p.dato === 'carica' ? [p.Q, p.Q / C] : [C * p.V, p.V];
    const Er = r => (r < R1 || r > R2 ? 0 : sf ? Q / (4 * Math.PI * EPS0 * er * r * r) : Q / p.L / (2 * Math.PI * EPS0 * er * r));
    const Vr = r => (r <= R1 ? V : r >= R2 ? 0 : sf ? Q / (4 * Math.PI * EPS0 * er) * (1 / r - 1 / R2) : Q / p.L / (2 * Math.PI * EPS0 * er) * Math.log(R2 / r));
    extra = { Q, V, E1: Er(R1), E2: Er(R2), U: 0.5 * C * V * V, sigma1: Q / (sf ? 4 * Math.PI * R1 * R1 : 2 * Math.PI * R1 * p.L), lambda: sf ? NaN : Q / p.L };
    const rs = linspace(0, 1.3 * R2, 400), Es = rs.map(Er), Vs = rs.map(Vr);
    curve = { E_r: { x: rs, y: Es, xnome: 'r', xdim: 'lunghezza', punto: null, ...range(Es) }, V_r: { x: rs, y: Vs, xnome: 'r', xdim: 'lunghezza', punto: null, ...range(Vs) } };
    geo = { tipo: 'condensatore', forma: variante, R1, R2, L: p.L, er, Q };
  } else {
    // piano: dielettrico che riempie una frazione f, come strato parallelo alle armature (serie) o di fianco (parallelo)
    const { A, d } = p, f = er === 1 ? 0 : p.f, strato = p.disposizione !== 'affiancato';
    C0 = EPS0 * A / d;
    C = strato ? EPS0 * A / (d * (1 - f) + d * f / er) : EPS0 * A * ((1 - f) + f * er) / d;
    const [Q, V] = p.dato === 'carica' ? [p.Q, p.Q / C] : [C * p.V, p.V];
    let E, Ed, sigma, sigmad;
    if (strato) { sigma = sigmad = Q / A; E = sigma / EPS0; Ed = sigma / (EPS0 * er); }
    else { E = Ed = V / d; sigma = EPS0 * E; sigmad = er * EPS0 * E; }
    extra = { Q, V, E: f < 1 ? E : NaN, E_d: f > 0 ? Ed : NaN, sigma: f < 1 ? sigma : NaN, sigma_d: f > 0 ? sigmad : NaN, sigma_p: f > 0 ? sigmad * (1 - 1 / er) : NaN, U: 0.5 * C * V * V, u: f < 1 ? 0.5 * EPS0 * E * E : NaN, u_d: f > 0 ? 0.5 * EPS0 * er * Ed * Ed : NaN };
    // E e V attraverso lo spazio tra le armature, dall'armatura positiva (x = 0) a quella negativa (x = d); il dielettrico
    // come strato sta contro l'armatura negativa
    const xs = linspace(0, d, 400), x1 = d * (1 - (strato ? f : 0));
    const Ex = x => (strato && f > 0 && x >= x1 ? Ed : E), Vx = x => (x <= x1 ? V - E * x : V - E * x1 - Ed * (x - x1));
    const Es = xs.map(Ex), Vs = xs.map(Vx);
    curve = { E_x: { x: xs, y: Es, xnome: 'x (dall\'armatura +)', xdim: 'lunghezza', punto: null, ...range(Es) }, V_x: { x: xs, y: Vs, xnome: 'x (dall\'armatura +)', xdim: 'lunghezza', punto: null, ...range(Vs) } };
    geo = { tipo: 'condensatore', forma: 'piano', A, d, f, strato, er, Q, E, Ed };
  }
  const riep = { C, C0, ...extra };
  const val = { C, Q: riep.Q, V: riep.V, U: riep.U };
  return statico({ t: 0, corpi: {}, forze: [], cin: [], val }, riep, avvisi, geo, curve);
}
// una lastra di dielettrico (lunga quanto le armature) entra lentamente nel condensatore piano, con la batteria collegata
// (V costante) o con il condensatore isolato (Q costante). C(x) = ε0 b [(a − x) + εr x]/d. La forza che tira dentro la
// lastra è ½ V² dC/dx (anche a Q costante, con la V di quell'istante); chi la spinge la trattiene (moto quasi statico)
const T_INS = 4;
function inserimento(p) {
  const { a, b, d, V0, eps_r: er } = p, batt = p.collegato !== 'isolato';
  const C0 = EPS0 * a * b / d, dCdx = EPS0 * b * (er - 1) / d, Q0 = C0 * V0, U0 = 0.5 * C0 * V0 * V0;
  const di = t => Math.min(1, Math.max(0, t / T_INS)) * a;
  const val = x => {
    const C = C0 + dCdx * x, V = batt ? V0 : Q0 / C, Q = C * V, U = 0.5 * C * V * V, F = x < a * (1 - 1e-12) ? 0.5 * V * V * dCdx : 0;
    return { C, V, Q, U, F, Wb: batt ? V0 * (Q - Q0) : 0 };
  };
  const stato = t => {
    const x = di(t), s = val(x);
    return {
      t, corpi: { lastra: { centro: [x - a / 2, 0], x } },
      // la forza elettrica tira il bordo che entra (è il campo ai bordi delle armature); chi spinge trattiene l'altro capo
      forze: s.F > 0 ? [{ tipo: 'FE', corpo: 'lastra', F: [s.F, 0], da: [x, 0], ped: '' }, { tipo: 'F', corpo: 'lastra', F: [-s.F, 0], da: [x - a, 0] }] : [],
      cin: [],
      val: { x_ins: x, C: s.C, Q: s.Q, V: s.V, U: s.U, F_el: s.F, E: s.V / d },
      E: {},
    };
  };
  const fine = val(a), ini = val(0);
  const riep = {
    regime: batt ? 'batteria collegata: V resta costante, la carica aumenta' : 'condensatore isolato: Q resta costante, V diminuisce',
    C0, C: fine.C, Q0, Q: fine.Q, V: fine.V, U0, U: fine.U, dU: fine.U - U0, W_batt: fine.Wb, W_ext: fine.U - U0 - fine.Wb, F_el: ini.F, E0: V0 / d, E: fine.V / d,
  };
  return { T: T_INS, eventi: [{ t: T_INS, testo: 'la lastra è tutta dentro' }], stato, riep, avvisi: [], geo: { tipo: 'dielettrico', a, b, d, er, batt } };
}

// ============ LABORATORIO FISICA: CARICHE IN MOTO NEI CAMPI (fase 4) ============
// Forza di Lorentz F = q (E + v × B). Tra due armature (campo E uniforme: parabola, soluzione esatta), in un campo B
// uniforme (cerchio o elica: integratore di Boris, confrontato con la soluzione esatta nelle prove), selettore di
// velocità (E e B incrociati: Boris), ciclotrone e spettrometro di massa (archi di cerchio esatti).
// Le particelle si scelgono per nome (masse CODATA 2022) oppure con q e m. Modello classico: sopra 0,1 c c'è un avviso.
// Convenzioni: B > 0 esce dal foglio (verso +z); nel selettore E punta in basso e B entra nel foglio.
import { COSTANTI, PARTICELLE, fmt } from '../unita.js';
import { primoZero, integraBoris, cerca, interp, rad, deg } from '../motore.js';
import { linspace, intervalloY } from './elettro.js';

const QE = COSTANTI.e, C = COSTANTI.c, PI = Math.PI;
// massa e carica: della particella scelta oppure quelle scritte (particella «altra»)
export function particellaDi(p) {
  const P = PARTICELLE[p.particella];
  return P ? { q: P.z * QE, m: P.m, nome: P.nome } : { q: p.q, m: p.m, nome: 'particella' };
}
export function relativita(v, avvisi) {
  const b = v / C;
  if (b >= 1) avvisi.push(`Con questi valori la particella andrebbe a ${fmt(b, '', 3)} volte la velocità della luce: è impossibile, il modello classico qui non vale.`);
  else if (b > 0.1) avvisi.push(`La particella arriva al ${fmt(b * 100, '%', 2)} della velocità della luce: il fattore relativistico γ = ${fmt(1 / Math.sqrt(1 - b * b), '', 4)} non è trascurabile; qui il modello è classico.`);
}
const range = ys => { const [lo, hi] = intervalloY(ys); return { ymin: lo, ymax: hi }; };
// un moto campionato (Boris): lo stato all'istante t per interpolazione
function traiettoria(r) {
  return t => {
    const [i, w] = cerca(r.t, t);
    return { x: r.x.map(a => interp(a, i, w)), v: r.v.map(a => interp(a, i, w)) };
  };
}
// pochi punti della traiettoria per il disegno (ogni passo è troppo)
function punti(r, n = 900) {
  const k = Math.max(1, Math.floor(r.t.length / n)), out = [];
  for (let i = 0; i < r.t.length; i += k) out.push([r.x[0][i], r.x[1][i], r.x[2][i]]);
  const u = r.t.length - 1;
  out.push([r.x[0][u], r.x[1][u], r.x[2][u]]);
  return out;
}

// ================================================================ CARICA TRA DUE ARMATURE (campo E uniforme)
// la particella entra in (0, 0) a metà tra le armature (y = ±d/2, lunghe Lp), con v0 inclinata di alpha; E > 0 punta
// verso +y. Fuori dalle armature nessun campo; lo schermo è a distanza D dalla fine delle armature
export function simCaricaE(p) {
  const { q, m, nome } = particellaDi(p), { E, d, Lp, D, v0 } = p, al = rad(p.alpha), avvisi = [];
  const vx = v0 * Math.cos(al), vy0 = v0 * Math.sin(al), a = q * E / m, t1 = Lp / vx;
  const tSu = primoZero(-d / 2, vy0, a / 2, t1, 1e-12 * t1), tGiu = primoZero(d / 2, vy0, a / 2, t1, 1e-12 * t1);
  const tUrto = Math.min(tSu, tGiu), urta = Number.isFinite(tUrto), tin = urta ? tUrto : t1;
  const yIn = t => vy0 * t + a * t * t / 2, y1 = yIn(tin), vy1 = vy0 + a * tin;
  const T = urta ? tUrto : t1 + (D > 0 ? D / vx : 0.3 * Lp / vx);
  const pos = t => (t <= tin ? [vx * t, yIn(t), vy0 + a * t, true] : [vx * t, y1 + vy1 * (t - t1), vy1, false]);
  const stato = t => {
    const tt = Math.min(Math.max(t, 0), T), [x, y, vy, dentro] = pos(tt), K = 0.5 * m * (vx * vx + vy * vy);
    return {
      t, corpi: { particella: { centro: [x, y], q } },
      forze: dentro && q * E ? [{ tipo: 'FE', corpo: 'particella', F: [0, q * E], da: [x, y] }] : [],
      cin: [{ tipo: 'v', corpo: 'particella', V: [vx, vy], da: [x, y] }, ...(dentro && a ? [{ tipo: 'a', corpo: 'particella', V: [0, a], da: [x, y] }] : [])],
      val: { x, y, vy, K },
      // U = qV con V = −E·y tra le armature (fuori resta quella dell'uscita): K + U si conserva
      E: { K, Ue: -q * E * (dentro ? y : y1) },
    };
  };
  const vFine = Math.hypot(vx, vy1);
  relativita(Math.max(v0, vFine), avvisi);
  if (E && m * COSTANTI.g / Math.abs(q * E) > 0.01) avvisi.push(`Il peso della particella è il ${fmt(m * COSTANTI.g / Math.abs(q * E) * 100, '%', 2)} della forza elettrica: qui è trascurato.`);
  const lato = tSu <= tGiu ? 'superiore (y = +d/2)' : 'inferiore (y = −d/2)';
  const riep = {
    esito: urta ? `urta l'armatura ${lato} dopo ${fmt(vx * tUrto, 'm')}` : 'esce dalle armature',
    a: a, t_arm: tin, y_usc: urta ? NaN : y1, vy_usc: urta ? NaN : vy1, theta_usc: urta ? NaN : deg(Math.atan2(vy1, vx)),
    y_schermo: !urta && D > 0 ? y1 + vy1 * D / vx : NaN, x_urto: urta ? vx * tUrto : NaN, K0: 0.5 * m * v0 * v0, K_fine: 0.5 * m * vFine * vFine,
  };
  const eventi = urta ? [{ t: tUrto, testo: `urta l'armatura ${lato.split(' ')[0]}` }] : [{ t: t1, testo: 'esce dalle armature' }, ...(D > 0 ? [{ t: T, testo: 'arriva sullo schermo' }] : [])];
  const traccia = linspace(0, T, 300).map(t => pos(t).slice(0, 2));
  return { T, durata: 3, eventi, stato, riep, avvisi, geo: { tipo: 'carica_E', Lp, d, D, E, q, nome, traccia, urta } };
}

// ================================================================ CARICA IN UN CAMPO B UNIFORME
// B lungo z (B > 0 esce dal foglio); la particella parte dall'origine con v inclinata di alpha rispetto a B, con la
// componente perpendicolare lungo +x: cerchio (alpha = 90°), elica, o moto rettilineo (v parallela a B)
export function simCaricaB(p) {
  const { q, m, nome } = particellaDi(p), { B, v } = p, avvisi = [];
  // a 0°, 90° e 180° seno e coseno esatti (cos 90° in virgola mobile non è 0: la particella deriverebbe lungo B)
  const sn = p.alpha === 0 || p.alpha === 180 ? 0 : p.alpha === 90 ? 1 : Math.sin(rad(p.alpha)), cs = p.alpha === 90 ? 0 : p.alpha === 0 ? 1 : p.alpha === 180 ? -1 : Math.cos(rad(p.alpha));
  const vperp = v * sn, vpar = v * cs, w = Math.abs(q * B / m), Tc = w > 0 ? 2 * PI / w : NaN;
  const T = w > 0 ? 2.5 * Tc : 1;
  const campi = () => ({ E: [0, 0, 0], B: [0, 0, B] });
  const r = integraBoris(q / m, campi, [0, 0, 0], [vperp, 0, vpar], w > 0 ? Tc / 1000 : T / 500, T);
  const a = traiettoria(r), s = Math.sign(q * B);
  const stato = t => {
    const { x, v: vv } = a(Math.min(Math.max(t, 0), T)), F = [q * vv[1] * B, -q * vv[0] * B, 0];
    return {
      t, corpi: { particella: { centro: [x[0], x[1]], z: x[2], q } },
      forze: F[0] || F[1] ? [{ tipo: 'FB', corpo: 'particella', F, da: x }] : [],
      cin: [{ tipo: 'v', corpo: 'particella', V: vv, da: x }],
      val: { x: x[0], y: x[1], z: x[2] },
      E: { K: 0.5 * m * (vv[0] ** 2 + vv[1] ** 2 + vv[2] ** 2) },
    };
  };
  relativita(v, avvisi);
  const R = w > 0 ? vperp / w : NaN;
  const regime = !(w > 0) ? 'nessuna forza magnetica (B = 0 o q = 0): moto rettilineo uniforme'
    : Math.abs(vperp) < 1e-12 * v ? 'v parallela a B: nessuna forza, moto rettilineo uniforme lungo B'
      : Math.abs(vpar) < 1e-12 * v ? 'v perpendicolare a B: moto circolare uniforme' : 'elica: giri attorno a B e avanzamento uniforme lungo B';
  const riep = {
    regime, r: R, T: Tc, f: w / (2 * PI), omega: w, passo: w > 0 ? vpar * Tc : NaN, F: Math.abs(q * vperp * B), K: 0.5 * m * v * v,
    v_perp: vperp, v_par: vpar, verso: s > 0 ? 'orario (visto da chi guarda il foglio)' : s < 0 ? 'antiorario (visto da chi guarda il foglio)' : '—',
  };
  let dK = 0;
  const K0 = vperp * vperp + vpar * vpar;
  for (let i = 0; i < r.t.length; i++) dK = Math.max(dK, Math.abs(r.v[0][i] ** 2 + r.v[1][i] ** 2 + r.v[2][i] ** 2 - K0));
  const geo = { tipo: 'carica_B', traccia: punti(r), r: R, B, q, nome, centro: [0, -s * (R || 0)], vpar, Tc };
  return { T, durata: w > 0 ? 7.5 : 3, eventi: [], stato, riep, avvisi, geo, controllo: { dK_rel: K0 > 0 ? dK / K0 : 0 } };
}

// ================================================================ SELETTORE DI VELOCITÀ
// armature lunghe Lp a distanza d: E punta verso −y (armatura superiore positiva), B entra nel foglio (−z). Per q > 0
// che va verso +x la forza elettrica è verso il basso e quella magnetica verso l'alto: passa dritta se v = E/B. Una
// fenditura larga w all'uscita lascia passare solo chi esce vicino all'asse.
// Soluzione esatta (campi uniformi incrociati): deriva v_d = E/B lungo x più un giro con Ω = qB/m:
// x = v_d t + (u0/Ω) sin Ωt, y = (u0/Ω)(1 − cos Ωt), u0 = v − v_d (senza B: parabola). Un elettrone fa migliaia di giri
// minuscoli mentre attraversa le armature: con la formula esatta non serve integrare passo per passo
export function moto_selettore(q, m, E, B, v) {
  const W = q * B / m, vd = B > 0 ? E / B : 0, u0 = v - vd, a = -q * E / m;
  if (!(B > 0) || !W) return { W: 0, vd, pos: t => [v * t, 0.5 * a * t * t], vel: t => [v, a * t] };
  return { W, vd, pos: t => [vd * t + u0 / W * Math.sin(W * t), u0 / W * (1 - Math.cos(W * t))], vel: t => [vd + u0 * Math.cos(W * t), u0 * Math.sin(W * t)] };
}
export function simSelettore(p) {
  const { q, m, nome } = particellaDi(p), { E, B, v, d, Lp, w } = p, avvisi = [];
  const M = moto_selettore(q, m, E, B, v), u0 = v - M.vd, Tg = M.W ? 2 * PI / Math.abs(M.W) : Infinity;
  // fin quando cercare l'uscita: il tempo per arrivare a Lp con la deriva (più un giro), o un giro se non c'è deriva
  const tmax = !M.W ? Lp / v : M.vd > 0 ? (Lp + 2 * Math.abs(u0 / M.W)) / M.vd + Tg : Tg;
  const g = t => { const [x, y] = M.pos(t); return Math.min(Lp - x, x + 1e-9 * Lp, d / 2 - Math.abs(y)); };
  const dt = Math.min(Tg / 64, Lp / v / 400, tmax / 400);
  // il primo istante in [a, b] con g ≤ 0: a passi dt, poi per bisezione (null se non c'è)
  const trova = (a, b) => {
    let t0 = a;
    for (let t = a + dt; t <= b + dt; t += dt) {
      const tt = Math.min(t, b);
      if (g(tt) <= 0) {
        let lo = t0, hi = tt;
        for (let i = 0; i < 200 && hi - lo > 1e-15 * hi; i++) { const mid = (lo + hi) / 2; if (g(mid) <= 0) hi = mid; else lo = mid; }
        return hi;
      }
      t0 = tt;
      if (tt >= b) break;
    }
    return null;
  };
  // con tanti giri (un elettrone lento: v vicina a E/B, miliardi di giri) non si scorre tutto il tempo: il moto in y è
  // periodico, quindi l'urto con un'armatura o il ritorno indietro succedono nel primo giro o mai; l'uscita da x = Lp
  // arriva tra tA = (Lp − |u0/Ω|)/v_d e tA più un giro (x sta tra v_d·t − |u0/Ω| e v_d·t + |u0/Ω|)
  let tEv;
  if (!M.W || !(M.vd > 0) || tmax <= 4 * Tg) tEv = trova(0, tmax) ?? tmax;
  else {
    tEv = trova(0, Tg);
    if (tEv === null) { const tA = Math.max(Tg, (Lp - Math.abs(u0 / M.W)) / M.vd); tEv = trova(tA, Math.min(tA + Tg, tmax)) ?? tmax; }
  }
  const zero = (c, s) => (Math.abs(c) < 1e-9 * s ? 0 : c);
  const xE = M.pos(tEv), vE = M.vel(tEv);
  xE[1] = zero(xE[1], d); vE[1] = zero(vE[1], v);
  const esce = xE[0] >= Lp * (1 - 1e-9), urta = !esce && Math.abs(xE[1]) >= d / 2 * (1 - 1e-9), passa = esce && Math.abs(xE[1]) <= w / 2;
  const T = tEv + (passa ? 0.4 * Lp / vE[0] : 0);
  const stato = t => {
    const tt = Math.min(Math.max(t, 0), T);
    if (tt <= tEv) {
      const x = M.pos(tt), vv = M.vel(tt);
      x[1] = zero(x[1], d); vv[1] = zero(vv[1], v);
      const FB = [-q * vv[1] * B, q * vv[0] * B], FE = [0, -q * E], K = 0.5 * m * (vv[0] ** 2 + vv[1] ** 2);
      return {
        t, corpi: { particella: { centro: x, q } },
        forze: [...(FE[1] ? [{ tipo: 'FE', corpo: 'particella', F: FE, da: x }] : []), ...(FB[0] || FB[1] ? [{ tipo: 'FB', corpo: 'particella', F: FB, da: x }] : [])],
        cin: [{ tipo: 'v', corpo: 'particella', V: vv, da: x }],
        val: { y: x[1], vy: vv[1], K },
        // U = qV con V = E·y (E punta in basso): K + U si conserva, la forza magnetica non fa lavoro
        E: { K, Ue: q * E * x[1] },
      };
    }
    const x = [xE[0] + vE[0] * (tt - tEv), xE[1] + vE[1] * (tt - tEv)], K = 0.5 * m * (vE[0] ** 2 + vE[1] ** 2);
    return { t, corpi: { particella: { centro: x, q } }, forze: [], cin: [{ tipo: 'v', corpo: 'particella', V: vE, da: x }], val: { y: x[1], vy: vE[1], K }, E: { K, Ue: q * E * xE[1] } };
  };
  relativita(Math.max(v, Math.hypot(...vE)), avvisi);
  const vs = B > 0 ? E / B : NaN, Fy = q * (v * B - E);
  const regime = !q || (!E && !B) ? 'nessuna forza: va dritta' : !(B > 0) ? 'solo il campo elettrico: la particella devia'
    : Math.abs(v - vs) <= 1e-9 * v ? 'v = E/B: forza elettrica e magnetica si bilanciano, la particella va dritta'
      : `v ${v > vs ? '>' : '<'} E/B: prevale la forza ${v > vs ? 'magnetica' : 'elettrica'}, la particella devia verso ${Fy > 0 ? "l'alto" : 'il basso'}`;
  const esito = passa ? 'passa dalla fenditura' : esce ? `esce dalle armature ma non passa dalla fenditura (y = ${fmt(xE[1], 'm')})`
    : urta ? `urta l'armatura ${xE[1] > 0 ? 'superiore' : 'inferiore'}` : 'torna indietro senza uscire dalle armature';
  const riep = { regime, esito, v_sel: vs, F_E: Math.abs(q * E), F_B: Math.abs(q * v * B), y_usc: esce ? xE[1] : NaN, theta_usc: esce ? deg(Math.atan2(vE[1], vE[0])) : NaN };
  const eventi = [{ t: tEv, testo: esce ? (passa ? 'passa dalla fenditura' : 'si ferma contro lo schermo della fenditura') : urta ? "urta l'armatura" : 'esce dal lato da cui è entrata' }];
  // la traccia per il disegno: al più 1500 punti (i giri minuscoli di un elettrone non si vedrebbero comunque)
  const n = Math.min(1500, Math.max(200, Math.ceil(tEv / Tg * 24))), traccia = linspace(0, tEv, n).map(t => M.pos(t));
  if (passa) traccia.push([xE[0] + vE[0] * (T - tEv), xE[1] + vE[1] * (T - tEv)]);
  return { T, durata: 4, eventi, stato, riep, avvisi, geo: { tipo: 'selettore', Lp, d, w, E, B, q, nome, traccia, passa } };
}

// ================================================================ CICLOTRONE
// due «D» di raggio R separate da una fessura sottile lungo l'asse y; B uniforme (> 0 esce dal foglio). A ogni
// passaggio nella fessura la tensione alternata (in fase con il moto: frequenza qB/2πm) dà |q|ΔV di energia; dentro le
// D la particella fa mezzo giro, sempre nello stesso tempo πm/(|q|B). Parte da ferma al centro. Archi esatti
export function simCiclotrone(p) {
  const { q, m, nome } = particellaDi(p), { B, R, dV } = p, avvisi = [], aq = Math.abs(q);
  const w = aq * B / m, Th = PI / w, s = Math.sign(q * B) || 1;
  const N = Math.min(20000, Math.floor((R * B) ** 2 * aq / (2 * m * dV)));
  // le N mezze circonferenze: raggio r_k = m v_k/(|q|B) con ½ m v_k² = k|q|ΔV; i punti di passaggio nella fessura
  const rk = k => Math.sqrt(2 * k * m * dV / aq) / B, yc = [0];
  for (let k = 1; k <= N; k++) yc.push(yc[k - 1] + (k % 2 ? -2 : 2) * rk(k));
  const vN = Math.sqrt(2 * N * aq * dV / m), Tg = N * Th, Tu = 0.35 * R / vN, T = Tg + Tu;
  // la posizione: nella k-esima mezza circonferenza (verso orario; con qB < 0 si specchia y)
  const pos = t => {
    if (t >= Tg) {
      const k = N, x = (k % 2 ? -1 : 1) * vN * (t - Tg);
      return { k, x: [x, s * yc[N]], v: [(k % 2 ? -1 : 1) * vN, 0], c: null };
    }
    const k = Math.min(N, Math.floor(t / Th) + 1), tau = t - (k - 1) * Th, r = rk(k), v = Math.sqrt(2 * k * aq * dV / m);
    const c = k % 2 ? yc[k - 1] - r : yc[k - 1] + r, th = (k % 2 ? PI / 2 : -PI / 2) - w * tau;
    return { k, x: [r * Math.cos(th), s * (c + r * Math.sin(th))], v: [v * Math.sin(th), -s * v * Math.cos(th)], c: [0, s * c] };
  };
  const stato = t => {
    const tt = Math.min(Math.max(t, 0), T), P = pos(tt), K = 0.5 * m * (P.v[0] ** 2 + P.v[1] ** 2);
    const F = P.c ? [q * P.v[1] * B, -q * P.v[0] * B] : [0, 0];
    return {
      t, corpi: { particella: { centro: P.x, q } },
      forze: P.c ? [{ tipo: 'FB', corpo: 'particella', F, da: P.x }] : [],
      cin: [{ tipo: 'v', corpo: 'particella', V: P.v, da: P.x }],
      val: { K, r: P.c ? rk(P.k) : rk(N) },
      E: { K },
      // la D in cui sta la particella (per i segni della tensione alternata nel disegno)
      regime: P.c ? `mezzo giro ${P.k} di ${N}` : 'estratta',
      dee: P.c ? (P.k % 2 ? 1 : -1) : 0,
    };
  };
  relativita(aq * B * R / m, avvisi);
  const riep = {
    f: w / (2 * PI), T: 2 * Th, omega: w, K_max: (q * B * R) ** 2 / (2 * m), v_max: aq * B * R / m, N_giri: N / 2, K_usc: N * aq * dV,
    t_tot: Tg, r1: rk(1),
  };
  const eventi = [{ t: Tg, testo: `estratta dopo ${N} passaggi nella fessura` }];
  return { T, durata: Math.min(40, Math.max(4, N * 0.25)), eventi, stato, riep, avvisi, geo: { tipo: 'ciclotrone', R, B, q, nome, N, yc, rk: Array.from({ length: N + 1 }, (_, k) => (k ? rk(k) : 0)), s, dV } };
}

// ================================================================ SPETTROMETRO DI MASSA
// gli ioni (massa m in u, carica z·e), accelerati da fermi con la tensione ΔV, entrano in (0, 0) verso +y nella zona
// y > 0 con B uniforme (> 0 esce dal foglio): mezzo giro di raggio r = m v/(|q|B) e arrivano sulla lastra (y = 0) in
// x = ±2r (a destra se zB > 0)
export function simSpettrometro(p) {
  const { dV, B } = p, avvisi = [], ioni = p.ioni.map(x => ({ m: x.m, q: x.z * QE }));
  const dati = ioni.map(io => {
    const aq = Math.abs(io.q), v = Math.sqrt(2 * aq * dV / io.m), r = io.m * v / (aq * Math.abs(B)), w = v / r, s = Math.sign(io.q * B) || 1;
    return { ...io, v, r, w, s, Th: PI / w, x: 2 * s * r };
  });
  const T = Math.max(...dati.map(d => d.Th)) * 1.06;
  const stato = t => {
    const tt = Math.min(Math.max(t, 0), T), corpi = {}, forze = [], cin = [];
    dati.forEach((d, i) => {
      const id = 'ione' + (i + 1);
      if (tt >= d.Th) { corpi[id] = { centro: [d.x, 0], q: d.q }; return; }
      const th = PI - d.w * tt, x = [d.s * d.r * (1 + Math.cos(th)), d.r * Math.sin(th)], v = [d.s * d.v * Math.sin(th), -d.v * Math.cos(th)];
      corpi[id] = { centro: x, q: d.q };
      forze.push({ tipo: 'FB', corpo: id, F: [d.q * v[1] * B, -d.q * v[0] * B], da: x });
      cin.push({ tipo: 'v', corpo: id, V: v, da: x });
    });
    return { t, corpi, forze, cin, val: {}, E: {} };
  };
  for (const d of dati) relativita(d.v, avvisi);
  const riep = { dx: dati.length > 1 ? Math.abs(dati[1].x - dati[0].x) : NaN };
  dati.forEach((d, i) => { riep['v' + (i + 1)] = d.v; riep['r' + (i + 1)] = d.r; riep['x' + (i + 1)] = d.x; });
  const eventi = dati.map((d, i) => ({ t: d.Th, testo: `lo ione ${i + 1} arriva sulla lastra` }));
  // la distanza del punto d'arrivo al variare della massa (stessa carica del primo ione): x = 2√(2mΔV/|q|)/B
  const u = COSTANTI.u, ms = dati.map(d => d.m / u), m0 = Math.min(...ms) * 0.5, m1 = Math.max(...ms) * 1.5, aq0 = Math.abs(dati[0].q);
  const mm = linspace(m0, m1, 200), xs = mm.map(mu => 2 * Math.sqrt(2 * mu * u * dV / aq0) / Math.abs(B));
  const curve = { x_m: { x: mm, y: xs, xnome: 'massa dello ione (u)', xdim: 'adimensionale', punto: [ms[0], Math.abs(dati[0].x)], punti: dati.map((d, i) => (Math.abs(d.q) === aq0 ? [ms[i], Math.abs(d.x), String(i + 1)] : null)).filter(Boolean), ...range(xs) } };
  return { T, durata: 4, eventi, stato, riep, avvisi, curve, geo: { tipo: 'spettrometro', ioni: dati, B, dV } };
}

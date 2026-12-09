// ============ SCENE: MASSA E MOLLA, PENDOLO ============
// Molla: soluzione esatta. Con l'attrito di Coulomb ogni mezza oscillazione è un moto armonico attorno a ±μd·m·g/k,
// risolto in forma chiusa; a ogni arresto il controllo statico (k|x| ≤ μs·m·g → resta ferma).
// Pendolo: integrazione simplettica (Störmer-Verlet) a passo piccolo; il periodo esatto con l'integrale ellittico K.
// La fune non spinge: se la tensione si annulla si allenta, la massa vola (parabola esatta) finché la fune torna tesa,
// e lo strappo toglie la componente radiale della velocità.
import { rad, deg, sgn, trovaTratto, integraVerlet, cerca, interp, ellK } from '../motore.js';

import { fmt } from '../unita.js';

// ================================================================ MOLLA
export function simMolla(p, variante) {
  const m = p.m, k = p.k, g = p.g, w = Math.sqrt(k / m), Tp = 2 * Math.PI / w;
  return variante === 'verticale' ? mollaVerticale(p, w, Tp) : mollaOrizzontale(p, m, k, g, w, Tp);
}

function mollaOrizzontale(p, m, k, g, w, Tp) {
  const segs = [], eventi = [], N = m * g, MAXMEZZE = 4000;
  let t = 0, x = p.x0, v = p.v0, Ed = 0, fine = null, mezze = 0;
  const attrito = p.mu_d > 0 || p.mu_s > 0;
  if (!attrito) {
    segs.push({ t0: 0, t1: Infinity, xc: 0, X: x, V: v, f: 0, Ed: 0, regime: 'oscilla' });
  } else {
    for (; mezze < MAXMEZZE && !fine;) {
      let dir;
      if (Math.abs(v) <= 1e-12 * (1 + Math.abs(p.v0))) {
        v = 0;
        if (Math.abs(k * x) <= p.mu_s * N * (1 + 1e-12) + 1e-15) {
          segs.push({ t0: t, t1: Infinity, xc: x, X: 0, V: 0, f: k * x, statico: true, Ed, regime: 'ferma' });
          fine = 'fermo'; break;
        }
        dir = -sgn(x);
      } else dir = sgn(v);
      const xc = -dir * p.mu_d * N / k, X = x - xc;
      // la velocità si annulla dopo mezza oscillazione o meno: v(τ) = −X·ω·sin ωτ + v·cos ωτ
      const d = Math.atan2(v / w, X);
      let r = d - Math.PI * Math.floor(d / Math.PI);
      if (r < 1e-12) r = Math.PI;
      const tau = r / w;
      segs.push({ t0: t, t1: t + tau, xc, X, V: v, f: -dir * p.mu_d * N, Ed, regime: dir > 0 ? 'si allunga' : 'si accorcia', dir });
      const x1 = xc + X * Math.cos(r) + v / w * Math.sin(r);
      Ed += p.mu_d * N * Math.abs(x1 - x);
      x = x1; v = 0; t += tau; mezze++;
    }
    if (!fine) fine = 'tempo';
  }
  const tStop = fine === 'fermo' ? segs[segs.length - 1].t0 : null;
  if (tStop !== null && tStop > 0) eventi.push({ t: tStop, testo: 'si ferma' });
  const T = !attrito ? 3 * Tp : tStop !== null ? tStop + Math.max(0.6, 0.15 * tStop) : t;
  let xmax = Math.abs(p.x0);
  for (const s of segs) if (!s.statico) xmax = Math.max(xmax, Math.abs(s.xc) + Math.hypot(s.X, s.V / w));
  // disegno: lunghezza a riposo della molla e lato del blocco
  const l0 = Math.max(2.4 * xmax, 1e-3), b = 0.4 * l0;
  const stato = t => {
    const sg = trovaTratto(segs, t), tau = Math.max(0, t - sg.t0);
    const xx = sg.statico ? sg.xc : sg.xc + sg.X * Math.cos(w * tau) + sg.V / w * Math.sin(w * tau);
    const vv = sg.statico ? 0 : -sg.X * w * Math.sin(w * tau) + sg.V * Math.cos(w * tau);
    const Fel = -k * xx, aa = sg.statico ? 0 : (Fel + sg.f) / m;
    const da = [xx, b / 2];
    const forze = [{ tipo: 'P', corpo: 'massa', F: [0, -m * g], da }, { tipo: 'N', corpo: 'massa', F: [0, N], da }];
    if (Math.abs(Fel) > 1e-12 * k * (Math.abs(p.x0) + 1e-9)) forze.push({ tipo: 'Fel', corpo: 'massa', F: [Fel, 0], da });
    if (Math.abs(sg.f) > 1e-15) forze.push({ tipo: 'f', corpo: 'massa', F: [sg.f, 0], da, statico: !!sg.statico });
    return {
      t, regime: sg.regime, corpi: { massa: { x: xx } },
      forze, cin: [{ tipo: 'v', corpo: 'massa', V: [vv, 0], da }, { tipo: 'a', corpo: 'massa', V: [aa, 0], da }],
      val: { x: xx, v: vv, a: aa, Fel },
      E: { K: 0.5 * m * vv * vv, Uel: 0.5 * k * xx * xx, ...(attrito ? { Ed: sg.Ed + (sg.statico ? 0 : p.mu_d * N * Math.abs(xx - (sg.xc + sg.X))) } : {}) },
    };
  };
  const A = Math.hypot(p.x0, p.v0 / w);
  const riep = {
    T: Tp, omega: w, freq: 1 / Tp, A, v_max: A * w, a_max: A * w * w, E: 0.5 * m * p.v0 ** 2 + 0.5 * k * p.x0 ** 2,
    x_fine: tStop !== null ? segs[segs.length - 1].xc : null, t_stop: tStop, n_mezze: attrito ? (fine === 'fermo' ? segs.length - 1 : mezze) : null,
  };
  if (attrito) { riep.v_max = Math.max(...segs.filter(s => !s.statico).map(s => Math.hypot(s.X * w, s.V))); riep.a_max = null; }
  const avvisi = fine === 'tempo' && attrito ? [`Dopo ${MAXMEZZE} mezze oscillazioni la scena si ferma: l'attrito è molto piccolo.`] : [];
  return { T, eventi, stato, riep, avvisi, geo: { tipo: 'molla_o', xmax, l0, b } };
}

function mollaVerticale(p, w, Tp) {
  const m = p.m, k = p.k, g = p.g, deq = m * g / k, y0 = p.y0, v0 = p.v0;
  const A = Math.hypot(y0, v0 / w);
  // disegno: lunghezza a riposo, lato del blocco; il centro del blocco all'equilibrio è a y = 0
  const l0 = Math.max(1.6 * A, 0.6 * deq, 1e-3), b = Math.min(0.5 * l0, 0.6 * (l0 + deq - A) + 1e-4);
  const stato = t => {
    const y = y0 * Math.cos(w * t) + v0 / w * Math.sin(w * t), v = -y0 * w * Math.sin(w * t) + v0 * Math.cos(w * t), a = -w * w * y;
    const all = deq + y, da = [0, -y];   // disegno: y verso il basso
    return {
      t, regime: 'oscilla', corpi: { massa: { y } },
      forze: [{ tipo: 'P', corpo: 'massa', F: [0, -m * g], da }, ...(Math.abs(all) > 1e-12 * deq ? [{ tipo: 'Fel', corpo: 'massa', F: [0, k * all], da }] : [])],
      cin: [{ tipo: 'v', corpo: 'massa', V: [0, -v], da }, { tipo: 'a', corpo: 'massa', V: [0, -a], da }],
      val: { y, v, a, Fel: k * all },
      // energia potenziale della gravità presa nulla all'equilibrio (y = 0), positiva sopra
      E: { K: 0.5 * m * v * v, Uel: 0.5 * k * all * all, Ug: -m * g * y },
    };
  };
  return {
    T: 3 * Tp, eventi: [], stato, avvisi: [],
    riep: { T: Tp, omega: w, freq: 1 / Tp, A, v_max: A * w, a_max: A * w * w, E: 0.5 * m * v0 * v0 + 0.5 * k * (deq + y0) ** 2, d_eq: deq },
    geo: { tipo: 'molla_v', deq, A, l0, b },
  };
}

// ================================================================ PENDOLO
// q = θ (dalla verticale, verso antiorario positivo), ω = dθ/dt. Semplice: θ'' = −(g/L)·sinθ; fisico: L_eq = I/(m·d)
export function simPendolo(p, variante) {
  const m = p.m, g = p.g, fisico = variante === 'fisico';
  let I = null, Leq, d;
  if (fisico) {
    d = p.d;
    const Icm = p.corpo === 'asta' ? m * p.ell ** 2 / 12 : p.corpo === 'disco' ? 0.5 * m * p.R ** 2 : m * p.R ** 2;
    I = Icm + m * d * d; Leq = I / (m * d);
  } else { Leq = p.L; d = p.L; }
  const fune = !fisico && p.vincolo === 'fune';
  const W2 = g / Leq, T0 = 2 * Math.PI / Math.sqrt(W2);
  const th0 = rad(p.theta0), om0 = p.omega0;
  // energia per unità di (m·L²): ε = ½ω² − W2·cosθ. Oscilla se ε < W2 (sotto la verticale in alto)
  const eps = 0.5 * om0 * om0 - W2 * Math.cos(th0), cmax = -eps / W2;
  const oscilla = cmax > -1, thMax = oscilla ? Math.acos(Math.min(1, cmax)) : Math.PI;
  // fermo esattamente in cima (θ0 = ±180°, ω0 = 0) con un'asta: equilibrio instabile, resta lì (con la fune invece cade)
  const instabile = !fune && om0 === 0 && Math.abs(Math.sin(th0)) < 1e-12 && Math.cos(th0) < 0;
  const Tes = oscilla ? 4 / Math.sqrt(W2) * ellK(Math.sin(thMax / 2)) : null;
  // la durata: tre periodi (o tre giri), al massimo 20 minuti
  let Tsim;
  if (oscilla) Tsim = 3 * (Number.isFinite(Tes) ? Tes : 3 * T0);
  else if (instabile) Tsim = 3 * T0;
  else { const wmin = Math.sqrt(Math.max(2 * (eps - W2), 0)); Tsim = 3 * Math.min(2 * Math.PI / Math.max(wmin, 1e-9), 20 * T0) + 0; }
  Tsim = Math.min(Tsim, 1200);
  const h = Math.min(T0, Tsim) / 4000;
  const accel = q => [-W2 * Math.sin(q[0])];
  const tensione = (th, om) => m * (Leq * om * om + g * Math.cos(th));
  // i tratti: 'p' = pendolo (tabella di Verlet), 'v' = volo libero con la fune allentata
  const tratti = [];
  let t = 0, q = th0, om = om0, Ed = 0;
  for (let n = 0; n < 60 && t < Tsim - 1e-12; n++) {
    const ev = fune ? (qq, vv) => tensione(qq[0], vv[0]) : null;
    if (fune && tensione(q, om) < -1e-12 * m * g) { /* fune già allentata all'inizio */ } else {
      const r = integraVerlet(accel, [q], [om], h, Tsim - t, ev);
      tratti.push({ tipo: 'p', t0: t, t: r.t.map(x => x + t), q: r.q[0], v: r.v[0], Ed });
      if (r.tEv === null) { t = Tsim; break; }
      t += r.tEv; q = r.qEv[0]; om = r.vEv[0];
    }
    // volo: posizione e velocità della massa rispetto al perno
    const P0 = [Leq * Math.sin(q), -Leq * Math.cos(q)], V0 = [Leq * om * Math.cos(q), Leq * om * Math.sin(q)];
    const pos = tau => [P0[0] + V0[0] * tau, P0[1] + V0[1] * tau - 0.5 * g * tau * tau];
    const fuori = tau => { const r2 = pos(tau); return Math.hypot(r2[0], r2[1]) - Leq; };
    // la fune torna tesa quando la massa torna a distanza L dal perno: si cerca a piccoli passi, poi per bisezione
    let a = 0, b = 0, trovato = false;
    const passo = Math.max(T0, 1e-6) / 2000;
    for (let i = 1; i < 400000 && t + b < Tsim; i++) { a = b; b = i * passo; if (fuori(b) >= 0 && b > 1e-9) { trovato = true; break; } }
    if (trovato) for (let i = 0; i < 100; i++) { const mid = 0.5 * (a + b); if (fuori(mid) >= 0) b = mid; else a = mid; }
    const durataVolo = trovato ? b : Tsim - t;
    tratti.push({ tipo: 'v', t0: t, t1: t + durataVolo, P0, V0, Ed });
    t += durataVolo;
    if (!trovato) break;
    // strappo: resta solo la componente della velocità perpendicolare alla fune
    const P1 = pos(durataVolo), V1 = [V0[0], V0[1] - g * durataVolo], rr = Math.hypot(...P1);
    const ur = [P1[0] / rr, P1[1] / rr], vr = V1[0] * ur[0] + V1[1] * ur[1];
    Ed += 0.5 * m * vr * vr;
    q = Math.atan2(P1[0], -P1[1]);
    om = (ur[0] * V1[1] - ur[1] * V1[0]) / Leq;
  }
  const T = Math.min(t, Tsim) || Tsim;
  const eventi = [];
  tratti.forEach((tr, i) => { if (tr.tipo === 'v') { eventi.push({ t: tr.t0, testo: 'la fune si allenta' }); if (i < tratti.length - 1) eventi.push({ t: tr.t1, testo: 'la fune torna tesa (strappo)' }); } });
  const trovaT = t => { let lo = 0; for (let i = 0; i < tratti.length; i++) if (tratti[i].t0 <= t) lo = i; return tratti[lo]; };
  const perno = [0, 0];
  const stato = t => {
    const tr = trovaT(t);
    let pos, vel, th, om2, tens = 0, regime;
    if (tr.tipo === 'p') {
      const [i, w] = cerca(tr.t, t);
      th = interp(tr.q, i, w); om2 = interp(tr.v, i, w);
      pos = [d * Math.sin(th), -d * Math.cos(th)];
      vel = [d * om2 * Math.cos(th), d * om2 * Math.sin(th)];
      tens = fisico ? null : tensione(th, om2);
      regime = instabile ? 'equilibrio instabile' : oscilla ? 'oscilla' : 'fa il giro completo';
    } else {
      const tau = Math.min(t, tr.t1) - tr.t0;
      pos = [tr.P0[0] + tr.V0[0] * tau, tr.P0[1] + tr.V0[1] * tau - 0.5 * g * tau * tau];
      vel = [tr.V0[0], tr.V0[1] - g * tau];
      th = Math.atan2(pos[0], -pos[1]); om2 = (pos[0] * vel[1] - pos[1] * vel[0]) / (pos[0] ** 2 + pos[1] ** 2);
      regime = 'fune allentata: in volo';
    }
    const forze = [{ tipo: 'P', corpo: 'massa', F: [0, -m * g], da: pos }];
    const r = Math.hypot(...pos) || 1, u = [-pos[0] / r, -pos[1] / r];   // verso il perno
    let acc = [0, -g];
    if (tr.tipo === 'p') {
      const al = -W2 * Math.sin(th);
      acc = [d * (al * Math.cos(th) - om2 * om2 * Math.sin(th)), d * (al * Math.sin(th) + om2 * om2 * Math.cos(th))];
      if (fisico) {
        // la reazione del perno: R = m·a_cm − m·g
        const Rv = [m * acc[0], m * acc[1] + m * g];
        forze.push({ tipo: 'R', corpo: 'massa', F: Rv, da: [0, 0] });
      } else if (Math.abs(tens) > 1e-12 * m * g) forze.push({ tipo: 'T', corpo: 'massa', F: [tens * u[0], tens * u[1]], da: pos });
    }
    const v2 = vel[0] ** 2 + vel[1] ** 2;
    const K = fisico ? 0.5 * I * om2 * om2 : 0.5 * m * v2;
    return {
      t, regime, corpi: { massa: { centro: pos, th }, perno: { centro: perno } },
      forze, cin: [{ tipo: 'v', corpo: 'massa', V: vel, da: pos }, { tipo: 'a', corpo: 'massa', V: acc, da: pos }],
      val: { theta: deg(th), omega: om2, ...(tens !== null ? { T: tr.tipo === 'p' ? tens : 0 } : {}) },
      // energia potenziale nulla al perno (quota y = 0)
      E: { K, Ug: m * g * pos[1], ...(fune ? { Ed: tr.Ed } : {}) },
    };
  };
  // massimi e minimi della tensione sul primo periodo
  let Tmax = null, Tmin = null;
  if (!fisico && tratti[0]?.tipo === 'p') {
    const tr = tratti[0];
    for (let i = 0; i < tr.q.length; i++) { const x = tensione(tr.q[i], tr.v[i]); if (Tmax === null || x > Tmax) Tmax = x; if (Tmin === null || x < Tmin) Tmin = x; }
    if (oscilla) { Tmax = tensione(0, Math.sqrt(2 * (eps + W2))); Tmin = Math.min(Tmin, tensione(thMax, 0)); }
  }
  const omMax = instabile ? 0 : Math.sqrt(2 * (eps + W2));
  const regime = fune && tratti.some(x => x.tipo === 'v') ? 'la fune si allenta' : instabile ? 'equilibrio instabile' : oscilla ? 'oscilla' : 'fa il giro completo';
  const riep = {
    T: Tes, T0, scarto: Tes ? (Tes / T0 - 1) * 100 : null, theta_max: oscilla ? deg(thMax) : null,
    omega_max: omMax, v_max: fisico ? null : omMax * Leq, T_max: fisico ? null : Tmax, T_min: fisico ? null : Tmin,
    I: fisico ? I : null, L_eq: fisico ? Leq : null, regime,
  };
  if (fune && regime === 'la fune si allenta') { riep.T = null; riep.scarto = null; }
  return { T, eventi, stato, riep, avvisi: [], geo: { tipo: fisico ? 'pendolo_f' : 'pendolo', L: Leq, d, fune, corpo: p.corpo, ell: p.ell, R: p.R, oscilla, thMax } };
}

// ================================================================ OSCILLATORE SMORZATO E FORZATO
// m·x'' + b·x' + k·x = F0·cos(ωf·t): soluzione esatta = transitorio (sotto-, sovra- o criticamente smorzato) + regime
// A·cos(ωf·t − φ). Senza smorzamento e con ωf = ω0 il regime è la risonanza che cresce: (F0/(2mω0))·t·sin(ω0 t).
// Lavoro della forzante e energia dissipata (∫b·v² dt) per integrazione su una griglia fine (trapezi).
export function simOscillatore(p, variante) {
  const m = p.m, k = p.k, b = p.b, w0 = Math.sqrt(k / m), g = b / (2 * m), T0 = 2 * Math.PI / w0;
  const forz = variante === 'forzato', F0 = forz ? p.F0 : 0, wf = forz ? p.omega_f : 0;
  let A = 0, fi = 0, crescita = false;
  if (F0 > 0) {
    if (b === 0 && Math.abs(wf - w0) <= 1e-12 * w0) crescita = true;
    else { A = F0 / m / Math.hypot(w0 * w0 - wf * wf, 2 * g * wf); fi = Math.atan2(2 * g * wf, w0 * w0 - wf * wf); }
  }
  const xp = t => (crescita ? F0 / (2 * m * w0) * t * Math.sin(w0 * t) : A * Math.cos(wf * t - fi));
  const vp = t => (crescita ? F0 / (2 * m * w0) * (Math.sin(w0 * t) + w0 * t * Math.cos(w0 * t)) : -A * wf * Math.sin(wf * t - fi));
  // il transitorio parte da quello che manca alle condizioni iniziali
  const X = p.x0 - xp(0), V = p.v0 - vp(0);
  let regime, xh, vh;
  if (b === 0) regime = 'non smorzato';
  if (g < w0 * (1 - 1e-9)) {
    regime ||= 'sottosmorzato';
    const wd = Math.sqrt(w0 * w0 - g * g), C2 = (V + g * X) / wd;
    xh = t => Math.exp(-g * t) * (X * Math.cos(wd * t) + C2 * Math.sin(wd * t));
    vh = t => Math.exp(-g * t) * ((-g * X + wd * C2) * Math.cos(wd * t) + (-g * C2 - wd * X) * Math.sin(wd * t));
  } else if (g <= w0 * (1 + 1e-9)) {
    regime = 'criticamente smorzato';
    const C2 = V + g * X;
    xh = t => Math.exp(-g * t) * (X + C2 * t);
    vh = t => Math.exp(-g * t) * (C2 - g * (X + C2 * t));
  } else {
    regime = 'sovrasmorzato';
    const s = Math.sqrt(g * g - w0 * w0), r1 = -g + s, r2 = -g - s, C1 = (V - r2 * X) / (r1 - r2), C2 = X - C1;
    xh = t => C1 * Math.exp(r1 * t) + C2 * Math.exp(r2 * t);
    vh = t => C1 * r1 * Math.exp(r1 * t) + C2 * r2 * Math.exp(r2 * t);
  }
  const x = t => xh(t) + xp(t), v = t => vh(t) + vp(t), F = t => F0 * Math.cos(wf * t);
  // la durata: finché il transitorio si spegne (1 %), qualche periodo della forzante; al massimo 2 minuti
  const lento = g < w0 ? g : g - Math.sqrt(Math.max(0, g * g - w0 * w0));
  let T = g > 0 ? Math.log(100) / lento : 4 * T0;
  if (forz) T = (g > 0 ? T : 6 * T0) + 6 * (wf > 0 ? 2 * Math.PI / wf : T0);
  T = Math.min(Math.max(T, 3 * T0), 120);
  // F14: con una molla molto rigida (centinaia di Hz) e poco smorzamento la scena durava fino a 2 minuti, cioè decine di
  // migliaia di periodi: i 480 punti dei grafici e i 20.000 passi del lavoro erano meno di uno per periodo (grafici
  // spezzati, W ed Ed sbagliati). Ora la scena mostra al massimo 150 periodi del moto più rapido, lo dice, e chiede ai
  // grafici almeno 30 punti per periodo
  const Tr = Math.min(T0, forz && wf > 0 ? 2 * Math.PI / wf : Infinity), avvisi = [];
  if (T > 150 * Tr) {
    const Tpieno = T;
    T = 150 * Tr;
    avvisi.push(`Oscillazioni molto rapide: la scena mostra i primi ${fmt(T, 's')}, cioè 150 periodi${g > 0 ? `; il moto si assesta dopo circa ${fmt(Tpieno, 's')}` : ''}.`);
  }
  const campioni = Math.min(6000, Math.max(480, Math.ceil(30 * T / Tr)));
  // lavoro della forzante e energia dissipata, cumulati su una griglia fine (Simpson su ogni passo, con il punto medio)
  const N = Math.max(20000, Math.ceil(60 * T / Tr)), dt = T / N, W = new Float64Array(N + 1), Ed = new Float64Array(N + 1);
  let pf = F(0) * v(0), pd = b * v(0) ** 2;
  for (let i = 1; i <= N; i++) {
    const t = i * dt, tm = t - dt / 2, vv = v(t), vm = v(tm), pf1 = F(t) * vv, pd1 = b * vv * vv;
    W[i] = W[i - 1] + (pf + 4 * F(tm) * vm + pf1) * dt / 6; Ed[i] = Ed[i - 1] + (pd + 4 * b * vm * vm + pd1) * dt / 6;
    pf = pf1; pd = pd1;
  }
  const cum = (A2, t) => { const u = Math.min(N, Math.max(0, t / dt)), i = Math.min(N - 1, Math.floor(u)), w = u - i; return A2[i] + (A2[i + 1] - A2[i]) * w; };
  let xmax = Math.abs(p.x0);
  for (let i = 0; i <= 400; i++) xmax = Math.max(xmax, Math.abs(x(T * i / 400)));
  const l0 = Math.max(2.4 * xmax, 1e-3), lato = 0.4 * l0;
  const stato = t => {
    const xx = x(t), vv = v(t), Ft = F(t), aa = (Ft - b * vv - k * xx) / m, da = [xx, lato / 2];
    const forze = [];
    if (Math.abs(k * xx) > 1e-12 * k * (xmax + 1e-12)) forze.push({ tipo: 'Fel', corpo: 'massa', F: [-k * xx, 0], da });
    if (b > 0 && Math.abs(b * vv) > 1e-12 * k * (xmax + 1e-12)) forze.push({ tipo: 'Fv', corpo: 'massa', F: [-b * vv, 0], da });
    if (forz && Math.abs(Ft) > 1e-12 * (F0 + 1e-300)) forze.push({ tipo: 'F', corpo: 'massa', F: [Ft, 0], da });
    return {
      t, regime, corpi: { massa: { x: xx } }, forze,
      cin: [{ tipo: 'v', corpo: 'massa', V: [vv, 0], da }, { tipo: 'a', corpo: 'massa', V: [aa, 0], da }],
      val: { x: xx, v: vv, a: aa },
      E: { K: 0.5 * m * vv * vv, Uel: 0.5 * k * xx * xx, ...(b > 0 ? { Ed: cum(Ed, t) } : {}), ...(forz ? { W: cum(W, t) } : {}) },
    };
  };
  // la curva di risonanza A(ω) e il punto della forzante
  const curve = {};
  if (forz) {
    const wmax = Math.max(3 * w0, 1.3 * wf), xs = [], ys = [];
    for (let i = 0; i <= 400; i++) {
      const w = wmax * i / 400, den = Math.hypot(w0 * w0 - w * w, 2 * g * w);
      xs.push(w); ys.push(den > 0 ? F0 / m / den : NaN);
    }
    const yfin = ys.filter(Number.isFinite), cap = (crescita || g === 0) ? 6 * (F0 / k || 1) : Infinity;
    curve.risonanza = { x: xs, y: ys.map(y => Math.min(y, cap)), xnome: 'pulsazione della forza ωf', xdim: 'velocita_angolare', punto: crescita ? null : [wf, A], ymax: Math.min(Math.max(...yfin), cap) };
  }
  const wr2 = w0 * w0 - 2 * g * g, wr = wr2 > 0 ? Math.sqrt(wr2) : null;
  const riep = {
    regime, omega0: w0, gamma: g, omega_d: g < w0 ? Math.sqrt(w0 * w0 - g * g) : null, T_d: g < w0 ? 2 * Math.PI / Math.sqrt(w0 * w0 - g * g) : null,
    tau: g > 0 ? 1 / g : null, Q: g > 0 ? w0 / (2 * g) : null, E0: 0.5 * m * p.v0 ** 2 + 0.5 * k * p.x0 ** 2,
    A_regime: forz && !crescita ? A : null, fase: forz && !crescita ? deg(fi) : null,
    omega_ris: forz && b > 0 ? wr : (forz ? w0 : null),
    A_ris: forz && b > 0 && wr ? F0 / m / Math.hypot(w0 * w0 - wr * wr, 2 * g * wr) : (forz && b > 0 ? F0 / k : null),
  };
  if (crescita) avvisi.unshift('Senza smorzamento e con ωf = ω₀ l\'ampiezza cresce senza limite (risonanza): nella realtà qualcosa smorza o si rompe.');
  return { T, campioni, eventi: [], stato, riep, avvisi, curve, geo: { tipo: 'oscillatore', xmax, l0, b: lato, smorz: b > 0, forz } };
}

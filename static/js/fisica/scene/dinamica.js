// ============ SCENE: ATWOOD, BLOCCHI A CONTATTO, MOTO CIRCOLARE, GIRO DELLA MORTE, CURVA SOPRAELEVATA ============
// Forze costanti a tratti → moti uniformemente accelerati risolti in modo esatto (Atwood, blocchi, moto circolare);
// il giro della morte lungo la guida con RK4 a passo piccolo (l'energia si conserva: lo controllano le prove) e il
// distacco come evento (N = 0) seguito dal volo esatto; la curva sopraelevata è statica (moto circolare uniforme).
import { rad, deg, sgn, primoZero, trovaTratto, integraRK4, cerca, interp } from '../motore.js';
import { fmt } from '../unita.js';

const durataFermo = t => (t > 0 ? t + Math.max(0.6, 0.25 * t) : 2);

// ================================================================ MACCHINA DI ATWOOD E CARRUCOLE
// q = quanto è sceso il corpo 2 (nella carrucola mobile: il corpo 1); v = dq/dt. Forze costanti: moto esatto a tratti,
// con l'attrito di Coulomb sul blocco del tavolo (statico da fermo, poi dinamico)
export function simAtwood(p, variante) {
  const g = p.g, m1 = p.m1, m2 = p.m2, h = p.h;
  const mobile = variante === 'carrucola_mobile', tavolo = variante === 'tavolo';
  const Mc = mobile ? 0 : p.M, b = Math.min(Math.max(0.3 * h, 0.15), 0.6), rp = 0.85 * b;
  // la dinamica lungo la fune: Meff·a = Fd − attrito
  const Meff = mobile ? m1 + m2 / 4 : m1 + m2 + Mc / 2;
  const Fd = mobile ? m1 * g - m2 * g / 2 : tavolo ? m2 * g : (m2 - m1) * g;
  const Nt = tavolo ? m1 * g : 0, mus = tavolo ? p.mu_s : 0, mud = tavolo ? p.mu_d : 0;
  // i limiti della corsa: quello che scende tocca il pavimento (+h), o l'altro (−h; nella carrucola mobile −2h)
  const qmax = h, qmin = mobile ? -2 * h : -h;
  const segs = [], eventi = [];
  let t = 0, q = 0, v = p.v0, fine = null;
  for (let n = 0; n < 40 && !fine; n++) {
    let dir;
    if (Math.abs(v) <= 1e-12 * (1 + Math.abs(p.v0))) {
      v = 0;
      if (Math.abs(Fd) <= mus * Nt * (1 + 1e-12) + 1e-15) { segs.push({ t0: t, t1: Infinity, q, v: 0, a: 0, f: -Fd, statico: true }); fine = 'fermo'; break; }
      dir = sgn(Fd);
    } else dir = sgn(v);
    if ((q >= qmax && dir > 0) || (q <= qmin && dir < 0)) { fine = 'arrivo'; break; }
    const f = -dir * mud * Nt, a = (Fd + f) / Meff;
    const tStop = v !== 0 && a * v < 0 ? -v / a : Infinity;
    const tA = primoZero(q - qmax, v, a / 2), tB = primoZero(q - qmin, v, a / 2);
    const tau = Math.min(tStop, tA, tB, 600 - t);
    segs.push({ t0: t, t1: t + tau, q, v, a, f, dir });
    q += v * tau + 0.5 * a * tau * tau; v += a * tau; t += tau;
    if (tau === tStop && tStop <= Math.min(tA, tB)) { v = 0; eventi.push({ t, testo: 'si ferma' }); }
    else if (tau === tA || tau === tB) fine = 'arrivo';
    else fine = 'tempo';
  }
  if (!segs.length) segs.push({ t0: 0, t1: Infinity, q: 0, v: 0, a: 0, f: 0, statico: true });
  const tFine = fine === 'fermo' ? segs[segs.length - 1].t0 : t;
  if (fine === 'arrivo') eventi.push({ t: tFine, testo: 'tocca il pavimento' });
  const T = fine === 'fermo' ? durataFermo(tFine) : Math.max(tFine, 1e-6);
  // geometria del disegno (metri): carrucola in alto, corpi di lato b
  const Hp = mobile ? 3 * h + 3 * b + 4 * rp : tavolo ? h + 2.2 * b + rp : 2 * h + 2.5 * b + rp, yb = h + b / 2;
  const tens = sg => {
    const a = sg.a;
    if (mobile) return { T1: m1 * (g - a), T2: m1 * (g - a) };
    if (tavolo) { const T2 = m2 * (g - a); return { T1: T2 - Mc / 2 * a, T2 }; }
    return { T1: m1 * (g + a), T2: m2 * (g - a) };
  };
  const stato = tt => {
    const sg = trovaTratto(segs, tt), tau = Math.min(tt, sg.t1 === Infinity ? tt : sg.t1) - sg.t0;
    const qq = sg.q + sg.v * tau + 0.5 * sg.a * tau * tau, vv = sg.v + sg.a * tau, { T1, T2 } = tens(sg);
    let c1, c2, V1, V2, A1, A2;
    if (mobile) {
      // il corpo 1 (capo libero, a destra) scende di q; il corpo 2 (sotto la carrucola mobile, a sinistra) sale di q/2
      c1 = [rp, yb - qq]; c2 = [-2 * rp, yb + qq / 2]; V1 = [0, -vv]; V2 = [0, vv / 2]; A1 = [0, -sg.a]; A2 = [0, sg.a / 2];
    } else if (tavolo) {
      c1 = [-(h + 1.2 * b) + qq, Hp + b / 2]; c2 = [rp, yb - qq]; V1 = [vv, 0]; V2 = [0, -vv]; A1 = [sg.a, 0]; A2 = [0, -sg.a];
    } else {
      c1 = [-rp, yb + qq]; c2 = [rp, yb - qq]; V1 = [0, vv]; V2 = [0, -vv]; A1 = [0, sg.a]; A2 = [0, -sg.a];
    }
    const forze = [{ tipo: 'P', corpo: 'b1', F: [0, -m1 * g], da: c1 }, { tipo: 'P', corpo: 'b2', F: [0, -m2 * g], da: c2 }];
    if (tavolo) {
      forze.push({ tipo: 'N', corpo: 'b1', F: [0, Nt], da: c1 }, { tipo: 'T', corpo: 'b1', F: [T1, 0], da: c1 }, { tipo: 'T', corpo: 'b2', F: [0, T2], da: c2 });
      if (Math.abs(sg.f) > 1e-12 * m1 * g) forze.push({ tipo: 'f', corpo: 'b1', F: [sg.f, 0], da: c1, statico: !!sg.statico });
    } else if (mobile) forze.push({ tipo: 'T', corpo: 'b1', F: [0, T1], da: c1 }, { tipo: 'T', corpo: 'b2', F: [0, 2 * T1], da: c2 });
    else forze.push({ tipo: 'T', corpo: 'b1', F: [0, T1], da: c1 }, { tipo: 'T', corpo: 'b2', F: [0, T2], da: c2 });
    const Ed = segs.slice(0, segs.indexOf(sg)).reduce((s, x) => s + Math.abs(x.f) * Math.abs(x.v * (x.t1 - x.t0) + 0.5 * x.a * (x.t1 - x.t0) ** 2), 0) + Math.abs(sg.f) * Math.abs(qq - sg.q) * (sg.statico ? 0 : 1);
    const K = mobile ? 0.5 * m1 * vv * vv + 0.5 * m2 * (vv / 2) ** 2 : 0.5 * (m1 + m2) * vv * vv + 0.25 * Mc * vv * vv;
    return {
      t: tt, regime: sg.statico ? 'fermi' : vv === 0 && sg.a === 0 ? 'fermi' : 'in moto',
      corpi: { b1: { centro: c1, b }, b2: { centro: c2, b }, carrucola: { r: rp, ang: (mobile ? qq : qq) / rp } },
      forze, cin: [{ tipo: 'v', corpo: 'b1', V: V1, da: c1 }, { tipo: 'v', corpo: 'b2', V: V2, da: c2 }, { tipo: 'a', corpo: 'b1', V: A1, da: c1 }, { tipo: 'a', corpo: 'b2', V: A2, da: c2 }],
      val: { y: qq, v: vv, T: mobile ? T1 : T2 },
      E: { K, Ug: m1 * g * c1[1] + m2 * g * c2[1], ...(tavolo ? { Ed } : {}) },
    };
  };
  const primo = segs[0], fin = stato(tFine), tt = tens(primo);
  const regime = primo.statico ? 'restano fermi' : primo.a === 0 ? 'si muovono a velocità costante' : mobile ? (primo.a > 0 ? 'il corpo 1 scende e la carrucola mobile sale' : 'il corpo 1 sale e la carrucola mobile scende')
    : (primo.a > 0 ? (tavolo ? 'il corpo 2 scende e trascina il blocco' : 'il corpo 2 scende e il corpo 1 sale') : (tavolo ? 'il blocco frena: il corpo 2 sale' : 'il corpo 1 scende e il corpo 2 sale'));
  const riep = {
    regime, a: primo.a, a2: mobile ? primo.a / 2 : null, T: Mc === 0 || mobile ? tt.T1 : null, T1: tt.T1, T2: mobile ? 2 * tt.T1 : tt.T2,
    f: tavolo ? Math.abs(primo.f) : null, t_fine: tFine, v_fine: Math.abs(fin.val.v),
  };
  if (mobile) riep.T2 = null;
  return { T, eventi, stato, riep, avvisi: [], geo: { tipo: 'atwood', variante, b, rp, Hp, h, yb } };
}

// ================================================================ BLOCCHI A CONTATTO E SOVRAPPOSTI
export function simBlocchi(p, variante) {
  return variante === 'sovrapposti' ? simSovrapposti(p) : simAffiancati(p);
}
function simAffiancati(p) {
  const g = p.g, n = Math.round(p.n), ms = [p.m1, p.m2, p.m3].slice(0, n), Mt = ms.reduce((a, b) => a + b, 0);
  const F = p.F, segs = [], eventi = [];
  // s = il cammino percorso fino all'inizio del tratto (in ogni tratto il verso non cambia): l'attrito dinamico dissipa
  // μd·N per il cammino, non per lo spostamento (lanciati all'indietro tornano verso il punto di partenza)
  let t = 0, x = 0, v = p.v0, fine = null, s = 0;
  for (let k = 0; k < 10 && !fine; k++) {
    if (Math.abs(v) <= 1e-12 * (1 + Math.abs(p.v0))) {
      v = 0;
      if (F <= p.mu_s * Mt * g * (1 + 1e-12)) { segs.push({ t0: t, t1: Infinity, x, v: 0, a: 0, s, statico: true }); fine = 'fermo'; break; }
    }
    const dir = sgn(v) || 1, a = (F - dir * p.mu_d * Mt * g) / Mt;
    const tStop = v !== 0 && a * v < 0 ? -v / a : Infinity, tau = Math.min(tStop, 3 - t);
    segs.push({ t0: t, t1: t + tau, x, v, a, dir, s });
    const dx = v * tau + 0.5 * a * tau * tau;
    x += dx; s += Math.abs(dx); v += a * tau; t += tau;
    if (tau === tStop) { v = 0; eventi.push({ t, testo: 'si fermano' }); } else fine = 'tempo';
  }
  const tFine = fine === 'fermo' ? segs[segs.length - 1].t0 : t;
  const T = fine === 'fermo' ? durataFermo(tFine) : 3;
  const b = 0.5, larg = ms.map(m => b * Math.cbrt(m / Math.max(...ms)) * 0.6 + b * 0.4);
  // le forze di contatto: in moto dalla seconda legge di ogni gruppo di blocchi; da fermi l'attrito statico assorbe F a
  // partire dal primo blocco (la statica da sola non le determina)
  const contatti = sg => {
    if (sg.statico) {
      let resto = F; const fs = [], C = [];
      ms.forEach((m, i) => { const fi = Math.min(resto, p.mu_s * m * g); fs.push(-fi); resto -= fi; if (i < n - 1) C.push(resto); });
      return { C, fs };
    }
    const C = [];
    for (let i = 1; i < n; i++) { const dopo = ms.slice(i).reduce((a, b2) => a + b2, 0); C.push(dopo * (sg.a + sg.dir * p.mu_d * g)); }
    return { C, fs: ms.map(m => -sg.dir * p.mu_d * m * g) };
  };
  const stato = tt => {
    const sg = trovaTratto(segs, tt), tau = Math.min(tt, sg.t1 === Infinity ? tt : sg.t1) - sg.t0;
    const xx = sg.x + sg.v * tau + 0.5 * sg.a * tau * tau, vv = sg.v + sg.a * tau, { C, fs } = contatti(sg);
    const forze = [], cin = [], corpi = {};
    let sx = 0;
    ms.forEach((m, i) => {
      const id = 'b' + (i + 1), c = [xx + sx + larg[i] / 2, larg[i] / 2];
      sx += larg[i];
      corpi[id] = { centro: c, b: larg[i], x: xx };
      forze.push({ tipo: 'P', corpo: id, F: [0, -m * g], da: c }, { tipo: 'N', corpo: id, F: [0, m * g], da: c });
      if (i === 0 && F > 0) forze.push({ tipo: 'F', corpo: id, F: [F, 0], da: c });
      if (i > 0) forze.push({ tipo: 'C', corpo: id, F: [C[i - 1], 0], da: c });
      if (i < n - 1) forze.push({ tipo: 'C', corpo: id, F: [-C[i], 0], da: c });
      if (Math.abs(fs[i]) > 1e-12) forze.push({ tipo: 'f', corpo: id, F: [fs[i], 0], da: c, statico: !!sg.statico });
      cin.push({ tipo: 'v', corpo: id, V: [vv, 0], da: c }, { tipo: 'a', corpo: id, V: [sg.a, 0], da: c });
    });
    const Ed = p.mu_d * Mt * g * (sg.s + Math.abs(xx - sg.x));
    return { t: tt, regime: sg.statico ? 'fermi' : 'in moto', corpi, forze, cin, val: { x: xx, v: vv, v2: vv }, E: { K: 0.5 * Mt * vv * vv, Ed, W: F * xx } };
  };
  const primo = segs[0], { C } = contatti(primo);
  const avvisi = primo.statico ? ['Da fermi le forze di contatto non sono determinate dalla statica: l\'app fa assorbire F dall\'attrito a partire dal primo blocco.'] : [];
  return {
    T, eventi, stato, avvisi,
    riep: { regime: primo.statico ? 'restano fermi' : primo.a >= 0 ? 'si muovono insieme' : 'rallentano insieme', a: primo.a, C12: C[0] ?? null, C23: n > 2 ? C[1] : null },
    geo: { tipo: 'blocchi', variante: 'affiancati', larg, scorre: true },
  };
}
function simSovrapposti(p) {
  const g = p.g, m1 = p.m1, m2 = p.m2, F = p.F, sopra = p.dove === 'sopra';
  const N12 = m2 * g, Ng = (m1 + m2) * g, b2 = Math.min(0.3 * p.L1, 0.4), h1 = Math.min(0.25 * p.L1, 0.3);
  let regime, a1 = 0, a2 = 0, f = 0, fg = 0, Flim;
  // tutti fermi, insieme o il blocco sopra striscia (con F costante non si torna a muoversi insieme)
  if (!sopra) {
    Flim = p.mu_s * g * (m1 + m2) + p.mu_d_suolo * Ng;
    if (F <= p.mu_s_suolo * Ng * (1 + 1e-12)) { regime = 'restano fermi'; fg = -F; }
    else {
      const a = (F - p.mu_d_suolo * Ng) / (m1 + m2);
      if (m2 * a <= p.mu_s * N12 * (1 + 1e-12)) { regime = 'si muovono insieme'; a1 = a2 = a; f = m2 * a; fg = -p.mu_d_suolo * Ng; }
      else { regime = 'il blocco sopra striscia (resta indietro)'; a2 = p.mu_d * g; f = p.mu_d * N12; fg = -p.mu_d_suolo * Ng; a1 = (F - f + fg) / m1; }
    }
  } else {
    Flim = (p.mu_s * m2 * g * (m1 + m2) - m2 * p.mu_d_suolo * Ng) / m1;
    const a = (F - p.mu_d_suolo * Ng) / (m1 + m2);
    if (F <= p.mu_s_suolo * Ng * (1 + 1e-12) && F <= p.mu_s * N12 * (1 + 1e-12)) { regime = 'restano fermi'; f = F; fg = -F; }
    else if (F > p.mu_s_suolo * Ng * (1 + 1e-12) && F - m2 * a <= p.mu_s * N12 * (1 + 1e-12)) { regime = 'si muovono insieme'; a1 = a2 = a; f = F - m2 * a; fg = -p.mu_d_suolo * Ng; }
    else {
      regime = 'il blocco sopra striscia (va avanti)';
      f = p.mu_d * N12; a2 = (F - f) / m2;
      if (f <= p.mu_s_suolo * Ng * (1 + 1e-12)) { a1 = 0; fg = -f; regime = 'il blocco sopra striscia, quello sotto resta fermo'; }
      else { fg = -p.mu_d_suolo * Ng; a1 = (f + fg) / m1; }
    }
    if (F <= p.mu_s_suolo * Ng) Flim = p.mu_s * m2 * g;
  }
  // il blocco sopra parte dal bordo da cui si allontana: cade quando lo spostamento relativo arriva a L1 − b2
  const rel = a2 - a1, corsa = p.L1 - b2, tCad = Math.abs(rel) > 1e-12 ? Math.sqrt(2 * corsa / Math.abs(rel)) : null;
  const T = tCad ? Math.min(tCad, 600) : 3, eventi = tCad ? [{ t: tCad, testo: 'il blocco sopra cade' }] : [];
  const x20 = rel < 0 ? p.L1 / 2 - b2 / 2 : -p.L1 / 2 + b2 / 2;   // posizione iniziale del blocco sopra rispetto a quello sotto
  const stato = t => {
    const x1 = 0.5 * a1 * t * t, x2 = x20 + 0.5 * a2 * t * t, v1 = a1 * t, v2 = a2 * t;
    const c1 = [x1, h1 / 2], c2 = [x2, h1 + b2 / 2];
    const dirRel = sgn(a2 - a1) || 1;     // verso del moto del blocco sopra rispetto a quello sotto
    const fsopra = regime.includes('striscia') ? -dirRel * f : (sopra ? -f : f);
    const forze = [
      { tipo: 'P', corpo: 'b1', F: [0, -m1 * g], da: c1 }, { tipo: 'N', corpo: 'b1', F: [0, Ng], da: c1 }, { tipo: 'N', corpo: 'b1', F: [0, -N12], da: [c1[0], h1], nome: 'dal blocco sopra' },
      { tipo: 'P', corpo: 'b2', F: [0, -m2 * g], da: c2 }, { tipo: 'N', corpo: 'b2', F: [0, N12], da: c2 },
    ];
    if (Math.abs(fsopra) > 1e-12) forze.push({ tipo: 'f', corpo: 'b2', F: [fsopra, 0], da: c2, statico: !regime.includes('striscia') }, { tipo: 'f', corpo: 'b1', F: [-fsopra, 0], da: [c1[0], h1], statico: !regime.includes('striscia') });
    if (Math.abs(fg) > 1e-12) forze.push({ tipo: 'f', corpo: 'b1', F: [fg, 0], da: [c1[0], 0], statico: regime === 'restano fermi' || a1 === 0 });
    if (F > 0) forze.push({ tipo: 'F', corpo: sopra ? 'b2' : 'b1', F: [F, 0], da: sopra ? c2 : c1 });
    const Ed = Math.abs(f) * Math.abs(x2 - x20 - x1) * (regime.includes('striscia') ? 1 : 0) + Math.abs(fg) * Math.abs(x1) * (a1 !== 0 ? 1 : 0);
    return {
      t, regime, corpi: { b1: { centro: c1, b: p.L1, h: h1, x: x1 }, b2: { centro: c2, b: b2 } },
      forze, cin: [{ tipo: 'v', corpo: 'b1', V: [v1, 0], da: c1 }, { tipo: 'v', corpo: 'b2', V: [v2, 0], da: c2 }, { tipo: 'a', corpo: 'b1', V: [a1, 0], da: c1 }, { tipo: 'a', corpo: 'b2', V: [a2, 0], da: c2 }],
      val: { x: x1, v: v1, v2 }, E: { K: 0.5 * m1 * v1 * v1 + 0.5 * m2 * v2 * v2, Ed, W: F * (sopra ? x2 - x20 : x1) },
    };
  };
  return {
    T, eventi, stato, avvisi: [],
    riep: { regime, a: regime === 'si muovono insieme' ? a1 : null, a1, a2, f: Math.abs(f), F_lim: Flim, t_caduta: tCad },
    geo: { tipo: 'blocchi', variante: 'sovrapposti', L1: p.L1, b2, h1, scorre: true },
  };
}

// ================================================================ MOTO CIRCOLARE (visto dall'alto)
export function simCircolare(p, variante) {
  const r = p.r, m = p.m, unif = variante === 'uniforme', v0 = unif ? p.v : p.v0, at = unif ? 0 : p.a_t;
  const per0 = v0 > 0 ? 2 * Math.PI * r / v0 : Infinity;
  const tStop = at < 0 ? -v0 / at : Infinity;
  const T = unif ? 2 * per0 : Math.min(Number.isFinite(tStop) ? tStop + 0.6 : 4, 4);
  const stato = t => {
    const tt = Math.min(t, tStop), vv = v0 + at * tt, s = v0 * tt + 0.5 * at * tt * tt, th = s / r;
    const pos = [r * Math.cos(th), r * Math.sin(th)], ut = [-Math.sin(th), Math.cos(th)], un = [-Math.cos(th), -Math.sin(th)];
    const ac = vv * vv / r, aT = t < tStop ? at : 0;
    const forze = [];
    if (ac > 0) forze.push({ tipo: 'T', corpo: 'corpo', F: [m * ac * un[0], m * ac * un[1]], da: pos });
    if (aT) forze.push({ tipo: 'F', corpo: 'corpo', F: [m * aT * ut[0], m * aT * ut[1]], da: pos });
    return {
      t, regime: vv > 0 ? 'gira' : 'fermo', corpi: { corpo: { centro: pos, th } }, assi: { u: ut, n: un, nomi: ['t', 'n'] },
      forze, cin: [{ tipo: 'v', corpo: 'corpo', V: [vv * ut[0], vv * ut[1]], da: pos }, { tipo: 'a', corpo: 'corpo', V: [ac * un[0] + aT * ut[0], ac * un[1] + aT * ut[1]], da: pos }],
      val: { theta: deg(th), v: vv, a_c: ac, T: m * ac }, E: { K: 0.5 * m * vv * vv, ...(unif ? {} : { W: m * at * s }) },
    };
  };
  const fin = stato(T), ac0 = v0 * v0 / r;
  return {
    T, eventi: Number.isFinite(tStop) && tStop < T ? [{ t: tStop, testo: 'si ferma' }] : [], stato, avvisi: [],
    riep: {
      omega: v0 / r, periodo: per0, freq: 1 / per0, a_c: ac0, a_t: at, a: Math.hypot(ac0, at), alpha_ang: at / r,
      T_fune: m * ac0, F_t: m * at, n_giri: fin.val.theta / 360,
    },
    geo: { tipo: 'circolare', r },
  };
}

// ================================================================ GIRO DELLA MORTE
// La guida: rampa a 45° (solo «rampa»), un tratto piano lungo 0,6·R, l'anello (centro (0, R)), il tratto piano d'uscita.
// Il moto lungo la guida (ascissa curvilinea s): s'' = −g·(dy/ds)/(1 + k), con k = 0 per il blocco e 2/5 per la sfera
// che rotola. Nell'anello N = m(v²/R + g cosφ): se si annulla il corpo si stacca e vola (parabola esatta) finché
// ritocca la guida.
export function simGiro(p, variante) {
  const R = p.R, g = p.g, m = p.m, k = p.corpo === 'sfera' ? 2 / 5 : 0, beta = Math.PI / 4;
  const rampa = variante === 'rampa', h = rampa ? p.h : 0;
  const Lr = rampa ? h / Math.sin(beta) : 0, Lf = 0.6 * R, s0 = Lr + Lf, s1 = s0 + 2 * Math.PI * R, sEnd = s1 + 2.2 * R;
  const xf = -Lf;
  // posizione e pendenza lungo la guida
  const punto = s => {
    if (s < Lr) return [xf - (Lr - s) * Math.cos(beta), (Lr - s) * Math.sin(beta)];
    if (s < s0) return [xf + (s - Lr), 0];
    if (s < s1) { const f = (s - s0) / R; return [R * Math.sin(f), R - R * Math.cos(f)]; }
    return [s - s1, 0];
  };
  const tangente = s => {
    if (s < Lr) return [Math.cos(beta), -Math.sin(beta)];
    if (s < s0 || s >= s1) return [1, 0];
    const f = (s - s0) / R; return [Math.cos(f), Math.sin(f)];
  };
  const dyds = s => tangente(s)[1];
  const Nlungo = (s, v) => {
    if (s < Lr) return m * g * Math.cos(beta);
    if (s >= s0 && s < s1) { const f = (s - s0) / R; return m * (v * v / R + g * Math.cos(f)); }
    return m * g;
  };
  const vb = rampa ? Math.sqrt(2 * g * h / (1 + k)) : p.v0;
  // un tratto della guida alla volta (dentro un tratto l'accelerazione è regolare: RK4 molto preciso), fermandosi
  // esattamente a ogni giunzione, al distacco (N = 0 nell'anello), all'uscita o, tornando indietro, all'inizio
  const giunti = [0, ...(rampa ? [Lr] : []), s0, s1, sEnd];
  const passo = Math.sqrt(R / g) / 1500, tmax = 60 * Math.sqrt(R / g) + (rampa ? 4 * Math.sqrt(2 * h / g) : 0);
  const tab = { t: [], s: [], v: [] };
  let t = 0, y = [0, rampa ? 0 : vb], fine = null, volo = null;
  const aggiungi = r => { for (let i = tab.t.length ? 1 : 0; i < r.t.length; i++) { tab.t.push(r.t[i]); tab.s.push(r.y[0][i]); tab.v.push(r.y[1][i]); } };
  for (let tratto = 0; tratto < 40 && !fine; tratto++) {
    // il tratto in cui si trova (sul bordo conta il verso del moto, o dell'accelerazione se è fermo)
    const verso = y[1] !== 0 ? Math.sign(y[1]) : -Math.sign(dyds(y[0] + 1e-9)) || 1;
    let j = giunti.findIndex((x, i) => i < giunti.length - 1 && (verso > 0 ? y[0] >= x - 1e-12 && y[0] < giunti[i + 1] - 1e-12 : y[0] > x + 1e-12 && y[0] <= giunti[i + 1] + 1e-12));
    if (j < 0) { fine = y[0] >= sEnd - 1e-9 ? 'uscita' : 'indietro'; break; }
    const lo = giunti[j], hi = giunti[j + 1], anello = lo === s0;
    // l'equazione di questo tratto, estesa oltre i bordi: gli stadi di RK4 vicino a una giunzione non vedono la
    // pendenza del tratto dopo (che darebbe un errore del primo ordine)
    const pend = rampa && lo === 0 ? () => -Math.sin(beta) : anello ? s => Math.sin((s - s0) / R) : () => 0;
    const fnT = (tt, yy) => [yy[1], -g * pend(yy[0]) / (1 + k)];
    // F13: il passo segue il tratto. Sulla rampa e sui tratti piani l'accelerazione è costante (RK4 è esatto con
    // qualsiasi passo): bastano 20.000 passi per tratto, anche con una rampa altissima (prima il passo fisso √(R/g)/1500
    // superava il tetto di 400.000 passi oltre h/R ≈ 18.000 e la scena si fermava a metà rampa senza dirlo).
    // Nell'anello il passo resta quello di prima, più fine se il corpo è veloce (almeno 3.000 passi per giro)
    const lungo = hi - lo, va = Math.abs(y[1]), aT = rampa && lo === 0 ? g * Math.sin(beta) / (1 + k) : 0;
    const durata = anello ? 2 * Math.PI * R / Math.max(vb, va, 1e-300)
      : aT ? (Math.sqrt(va * va + 2 * aT * lungo) - (y[1] > 0 ? va : -va)) / aT : lungo / va;
    const passoT = anello ? Math.min(passo, durata / 3000) : Number.isFinite(durata) && durata > 0 ? Math.max(passo, durata / 20000) : passo;
    const ev = (tt, yy) => (yy[0] - lo) * (hi - yy[0]) * (anello ? Math.sign(m * (yy[1] * yy[1] / R + g * Math.cos((yy[0] - s0) / R))) || -1 : 1);
    const yInizio = [Math.min(Math.max(y[0], lo + 1e-13 * R), hi - 1e-13 * R), y[1]];
    const r = integraRK4(fnT, t, yInizio, passoT, tmax + t, ev, 400000);
    aggiungi(r);
    if (r.tEv === null) { fine = 'tempo'; t = r.t[r.t.length - 1]; break; }
    t = r.tEv; y = r.yEv;
    if (anello && Nlungo(y[0], y[1]) <= 0 && y[0] > lo + 1e-9 && y[0] < hi - 1e-9) {
    // distacco: il volo parte da qui
    const P0 = punto(y[0]), tg = tangente(y[0]), V0 = [tg[0] * y[1], tg[1] * y[1]];
    const pos = tau => [P0[0] + V0[0] * tau, P0[1] + V0[1] * tau - 0.5 * g * tau * tau];
    const fuori = tau => Math.hypot(pos(tau)[0], pos(tau)[1] - R) - R;
    let a = 0, b2 = 0, trovato = false;
    const dpas = Math.sqrt(R / g) / 400;
    for (let i = 1; i < 200000; i++) { a = b2; b2 = i * dpas; if (b2 > 1e-6 && (fuori(b2) >= 0 || pos(b2)[1] < 0)) { trovato = true; break; } }
    if (trovato) for (let i = 0; i < 80; i++) { const mid = 0.5 * (a + b2); if (fuori(mid) >= 0 || pos(mid)[1] < 0) b2 = mid; else a = mid; }
    volo = { t0: t, t1: t + b2, P0, V0, sDist: y[0], vd: y[1] };
    t += b2; fine = 'distacco';
    }
    // altrimenti è arrivato a una giunzione: si riparte nel tratto successivo (o è uscito, o è tornato all'inizio)
    if (!fine && y[0] >= sEnd - 1e-9) fine = 'uscita';
    if (!fine && y[0] <= 1e-9 && y[1] < 0) fine = 'indietro';
  }
  const Ts = Float64Array.from(tab.t), Ss = Float64Array.from(tab.s), Vs = Float64Array.from(tab.v);
  const T = t;
  const eventi = [];
  // eventi: entrata e uscita dall'anello, cima, distacco
  for (let i = 1; i < Ss.length; i++) {
    if (Ss[i - 1] < s0 && Ss[i] >= s0) eventi.push({ t: Ts[i], testo: 'entra nell\'anello' });
    if (Ss[i - 1] < s0 + Math.PI * R && Ss[i] >= s0 + Math.PI * R) eventi.push({ t: Ts[i], testo: 'in cima all\'anello' });
    if (Ss[i - 1] < s1 && Ss[i] >= s1) eventi.push({ t: Ts[i], testo: 'esce dall\'anello' });
  }
  if (volo) eventi.push({ t: volo.t0, testo: 'si stacca dalla guida' }, { t: volo.t1, testo: 'ritocca la guida' });
  const E0 = 0.5 * (1 + k) * m * vb * vb;
  const stato = tt => {
    let pos, vel, s = null, v, N = 0, forze = [];
    if (volo && tt >= volo.t0) {
      const tau = Math.min(tt, volo.t1) - volo.t0;
      pos = [volo.P0[0] + volo.V0[0] * tau, volo.P0[1] + volo.V0[1] * tau - 0.5 * g * tau * tau];
      vel = [volo.V0[0], volo.V0[1] - g * tau]; v = Math.hypot(...vel);
      forze = [{ tipo: 'P', corpo: 'corpo', F: [0, -m * g], da: pos }];
    } else {
      const [i, w] = cerca(Ts, tt);
      s = interp(Ss, i, w); v = interp(Vs, i, w);
      pos = punto(s); const tg = tangente(s); vel = [tg[0] * v, tg[1] * v];
      N = Nlungo(s, v);
      // la normale verso l'interno della guida (nell'anello verso il centro, altrove verso l'alto)
      const nv = s >= s0 && s < s1 ? [-Math.sin((s - s0) / R), Math.cos((s - s0) / R)] : s < Lr ? [Math.sin(beta), Math.cos(beta)] : [0, 1];
      forze = [{ tipo: 'P', corpo: 'corpo', F: [0, -m * g], da: pos }, { tipo: 'N', corpo: 'corpo', F: [N * nv[0], N * nv[1]], da: pos }];
      if (k > 0) {
        // la sfera rotola: l'attrito statico tangente vale m·g·(dy/ds)·k/(1+k) (verso la salita quando scende)
        const fs = m * g * dyds(s) * k / (1 + k), tg2 = tangente(s);
        if (Math.abs(fs) > 1e-9 * m * g) forze.push({ tipo: 'f', corpo: 'corpo', F: [fs * tg2[0], fs * tg2[1]], da: pos, statico: true });
      }
    }
    const inAnello = s !== null && s >= s0 && s < s1;
    const phi = inAnello ? deg((s - s0) / R) : s !== null && s >= s1 ? 360 : 0;
    const Krot = 0.5 * k * m * (s !== null ? v * v : volo.vd ** 2);   // in volo la sfera continua a girare come al distacco
    return {
      t: tt, regime: volo && tt >= volo.t0 ? 'in volo' : inAnello ? 'nell\'anello' : 'sulla guida', corpi: { corpo: { centro: pos } },
      assi: s !== null ? { u: tangente(s), n: inAnello ? [-Math.sin((s - s0) / R), Math.cos((s - s0) / R)] : [0, 1], nomi: ['t', 'n'] } : null,
      forze, cin: [{ tipo: 'v', corpo: 'corpo', V: vel, da: pos }],
      val: { phi, v, N }, E: { K: 0.5 * m * v * v, ...(k ? { Krot } : {}), Ug: m * g * pos[1] },
    };
  };
  // le grandezze dalle formule esatte (le prove le confrontano con la simulazione)
  const vMin = Math.sqrt(g * R * (1 + 4 / (1 + k))), hMin = R * (2 + (1 + k) / 2);
  const cv = 1 - vb * vb * (1 + k) / (2 * g * R);                 // cos dell'angolo dove si fermerebbe
  const cd = (2 / (1 + k) - vb * vb / (g * R)) / (1 + 2 / (1 + k)); // cos dell'angolo dove N = 0
  let regime, phiD = null;
  if (cv >= 0) regime = 'non supera metà anello: torna indietro';
  else if (cd > -1) { regime = 'si stacca dalla guida e cade'; phiD = deg(Math.acos(cd)); }
  else regime = 'fa il giro completo';
  const vc2 = vb * vb - 4 * g * R / (1 + k);
  const riep = {
    regime, v_basso: vb, v_cima: regime === 'fa il giro completo' ? Math.sqrt(vc2) : null,
    N_basso: m * (vb * vb / R + g), N_cima: regime === 'fa il giro completo' ? m * (vc2 / R - g) : null,
    h_min: hMin, v_min: vMin, phi_distacco: phiD, h_distacco: phiD !== null ? R * (1 - Math.cos(rad(phiD))) : null,
  };
  void E0;
  const guida = [];
  for (let i = 0; i <= 300; i++) guida.push(punto(sEnd * i / 300));
  // se il calcolo si è fermato prima della fine del moto, la scena lo dice (prima si troncava in silenzio)
  const avvisi = fine === 'tempo' ? [`Il calcolo si è fermato a t = ${fmt(T, 's')}, prima della fine del moto: la scena è troppo lunga da calcolare tutta.`] : [];
  return { T, eventi, stato, riep, avvisi, geo: { tipo: 'giro', R, Lr, Lf, beta, h, sfera: k > 0, guida, volo: !!volo } };
}

// ================================================================ CURVA SOPRAELEVATA
// moto circolare uniforme: le forze non cambiano; si risolve il sistema per N e per l'attrito necessario
export function simCurva(p) {
  const R = p.R, th = rad(p.theta), m = p.m, g = p.g, v = p.v, c = Math.cos(th), sn = Math.sin(th), ac = v * v / R;
  const N = m * (g * c + ac * sn), f = m * (ac * c - g * sn);   // f positiva verso il basso della strada (verso il centro)
  const vId = Math.sqrt(g * R * Math.tan(th));
  const den = c - p.mu_s * sn, vMax = den > 0 ? Math.sqrt(g * R * (sn + p.mu_s * c) / den) : Infinity;
  const vMin = Math.sqrt(Math.max(0, g * R * (sn - p.mu_s * c) / (c + p.mu_s * sn)));
  const tiene = Math.abs(f) <= p.mu_s * N * (1 + 1e-12) + 1e-12;
  const regime = tiene ? (Math.abs(f) < 1e-9 * m * g ? 'tiene la strada senza bisogno di attrito' : 'tiene la strada') : f > 0 ? 'slitta verso l\'esterno della curva' : 'slitta verso l\'interno della curva';
  const giro = v > 0 ? 2 * Math.PI * R / v : Infinity, T = Math.min(Number.isFinite(giro) ? giro : 2, 60);
  // la sezione della strada: l'auto al centro della corsia, la strada che sale verso l'esterno (a destra)
  const largo = 2.2, alto = 1.1, u = [c, sn], nn = [-sn, c], centro = [nn[0] * alto / 2, nn[1] * alto / 2];
  const stato = t => {
    const fr = [-f * u[0], -f * u[1]];   // f > 0 verso il basso della strada (verso sinistra, il centro)
    const forze = [{ tipo: 'P', corpo: 'auto', F: [0, -m * g], da: centro }, { tipo: 'N', corpo: 'auto', F: [N * nn[0], N * nn[1]], da: centro }];
    if (Math.abs(f) > 1e-9 * m * g) forze.push({ tipo: 'f', corpo: 'auto', F: fr, da: centro, statico: true });
    return {
      t, regime, corpi: { auto: { centro, ang: v * t / R } },
      forze, cin: [{ tipo: 'a', corpo: 'auto', V: [-ac, 0], da: centro }],
      val: { angolo: deg(v * t / R) % 360 }, E: { K: 0.5 * m * v * v },
    };
  };
  return {
    T, eventi: [], stato, avvisi: tiene ? [] : ['L\'attrito statico non basta: l\'auto slitterebbe. La scena mostra le forze che servirebbero.'],
    riep: { regime, v_ideale: vId, v_min: vMin, v_max: vMax, N, f, mu_min: N > 0 ? Math.abs(f) / N : null, a_c: ac },
    geo: { tipo: 'curva', th, largo, alto, R, G: { th, u: [c, sn], n: nn } },
  };
}

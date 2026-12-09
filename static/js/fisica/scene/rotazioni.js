// ============ SCENE: ROTAZIONE ATTORNO A UN ASSE FISSO, MOMENTO ANGOLARE ============
// Momento costante → accelerazione angolare costante: moto esatto. Massa appesa a una fune avvolta: a = m·g/(m + I/R²).
// Pattinatrice: L = I(t)·ω(t) costante, con i pesi che si avvicinano a velocità costante; l'angolo si integra su una
// griglia fine. Dischi: urto anelastico di rotazione, (I1 + I2)·ωf = I1·ω1 + I2·ω2.
import { deg } from '../motore.js';

// il momento d'inerzia rispetto all'asse (per le aste R è la lunghezza)
export function inerzia(corpo, M, R) {
  switch (corpo) {
    case 'disco': return 0.5 * M * R * R;
    case 'anello': return M * R * R;
    case 'sfera': return 0.4 * M * R * R;
    case 'asta_centro': return M * R * R / 12;
    case 'asta_estremo': return M * R * R / 3;
    default: throw new Error('corpo sconosciuto');
  }
}

export function simRotazione(p, variante) {
  const I = inerzia(p.corpo, p.M, p.R), asta = p.corpo.startsWith('asta');
  // dove agiscono le forze: il bordo (raggio R) per dischi, anelli e sfere; per le aste l'estremo libero, o un piccolo
  // rocchetto di raggio R/8 per la fune
  const braccio = asta ? (p.corpo === 'asta_estremo' ? p.R : p.R / 2) : p.R;
  if (variante === 'massa_appesa') {
    const m = p.m, g = p.g, h = p.h, rf = asta ? p.R / 8 : p.R;   // raggio su cui è avvolta la fune
    const a = m * g / (m + I / (rf * rf)), al = a / rf, Tf = m * (g - a), tF = Math.sqrt(2 * h / a);
    const Hc = h + 0.6 + 1.4 * Math.max(p.R, 0.2);              // altezza dell'asse (disegno)
    const stato = t => {
      const tt = Math.min(t, tF), y = 0.5 * a * tt * tt, v = a * tt, w = al * tt, th = 0.5 * al * tt * tt;
      const massa = [rf, h + 0.08 - y], asse = [0, Hc], bordo = [rf, Hc];   // la massa (lato 0,16 m) parte con la base a h
      return {
        t, regime: t < tF ? 'la massa scende e il corpo gira' : 'la massa ha toccato il pavimento',
        corpi: { ruota: { centro: asse, th }, massa: { centro: massa } },
        forze: [
          { tipo: 'P', corpo: 'massa', F: [0, -m * g], da: massa }, { tipo: 'T', corpo: 'massa', F: [0, Tf], da: massa },
          { tipo: 'T', corpo: 'ruota', F: [0, -Tf], da: bordo }, { tipo: 'P', corpo: 'ruota', F: [0, -p.M * g], da: asse },
          { tipo: 'R', corpo: 'ruota', F: [0, p.M * g + Tf], da: asse },
        ],
        cin: [{ tipo: 'v', corpo: 'massa', V: [0, -v], da: massa }, { tipo: 'a', corpo: 'massa', V: [0, t < tF ? -a : 0], da: massa }],
        val: { theta: deg(th), omega: w, y }, E: { K: 0.5 * m * v * v, Krot: 0.5 * I * w * w, Ug: m * g * (h - y) },
      };
    };
    return {
      T: tF, eventi: [{ t: tF, testo: 'la massa tocca il pavimento' }], stato, avvisi: [],
      riep: { I, alpha_ang: al, a, T: Tf, t_fine: tF, omega_fine: al * tF, v_fine: a * tF, n_giri: 0.5 * al * tF * tF / (2 * Math.PI), K_rot: 0.5 * I * (al * tF) ** 2 },
      geo: { tipo: 'rotazione', corpo: p.corpo, R: p.R, rf, Hc, h, appesa: true },
    };
  }
  const tau = p.tau, al = tau / I, w0 = p.omega0, T = 4, F = tau / braccio;
  const stato = t => {
    const w = w0 + al * t, th = w0 * t + 0.5 * al * t * t;
    // la forza tangenziale che dà il momento: sul bordo (o all'estremo), perpendicolare al raggio, che gira con il corpo
    const ang = th + Math.PI / 2, punto = [braccio * Math.cos(ang), braccio * Math.sin(ang)], dirF = [-Math.sin(ang), Math.cos(ang)];
    const forze = Math.abs(F) > 1e-12 ? [{ tipo: 'F', corpo: 'ruota', F: [F * dirF[0], F * dirF[1]], da: punto }, { tipo: 'R', corpo: 'ruota', F: [-F * dirF[0], -F * dirF[1]], da: [0, 0] }] : [];
    return {
      t, regime: 'gira', corpi: { ruota: { centro: [0, 0], th } }, forze, cin: [],
      val: { theta: deg(th), omega: w }, E: { Krot: 0.5 * I * w * w, W: tau * th },
    };
  };
  const wf = w0 + al * T, thF = w0 * T + 0.5 * al * T * T;
  return {
    T, eventi: [], stato, avvisi: [],
    riep: { I, alpha_ang: al, t_fine: T, omega_fine: wf, n_giri: Math.abs(thF) / (2 * Math.PI), K_rot: 0.5 * I * wf * wf },
    geo: { tipo: 'rotazione', corpo: p.corpo, R: p.R, braccio, appesa: false },
  };
}

export function simMomentoAngolare(p, variante) {
  if (variante === 'dischi') {
    const I1 = 0.5 * p.M1 * p.R1 ** 2, I2 = 0.5 * p.M2 * p.R2 ** 2, w1 = p.omega1, w2 = p.omega2, tc = 1, T = 3;
    const L = I1 * w1 + I2 * w2, wf = L / (I1 + I2), Ki = 0.5 * I1 * w1 * w1 + 0.5 * I2 * w2 * w2, Kf = 0.5 * (I1 + I2) * wf * wf;
    const stato = t => {
      const dopo = t >= tc, d = Math.max(0, t - tc);
      const th1 = dopo ? w1 * tc + wf * d : w1 * t, th2 = dopo ? w2 * tc + wf * d : w2 * t;
      const W1 = dopo ? wf : w1, W2 = dopo ? wf : w2;
      // il disco 2 scende sul disco 1 tra 0,6 s e 1 s
      const quota = t < 0.6 ? 1 : t < tc ? 1 - (t - 0.6) / (tc - 0.6) : 0;
      const bordo = (R, th) => [R * Math.cos(th), R * Math.sin(th)], vb = (R, th, w) => [-R * w * Math.sin(th), R * w * Math.cos(th)];
      return {
        t, regime: dopo ? 'girano insieme' : 'il disco 2 sta per cadere',
        corpi: { d1: { centro: [0, 0], th: th1, R: p.R1 }, d2: { centro: [0, 0], th: th2, R: p.R2, quota } },
        forze: [], cin: [{ tipo: 'v', corpo: 'd1', V: vb(p.R1, th1, W1), da: bordo(p.R1, th1) }, { tipo: 'v', corpo: 'd2', V: vb(p.R2, th2, W2), da: bordo(p.R2, th2) }],
        val: { omega: W1, I: dopo ? I1 + I2 : I1, Lz: L }, E: { Krot: dopo ? Kf : Ki, Ed: dopo ? Ki - Kf : 0 },
      };
    };
    return {
      T, eventi: [{ t: tc, testo: 'il disco 2 tocca il disco 1' }], stato, avvisi: [],
      // F15: I2 è il disco 2 (come nelle equazioni); la somma è I_tot (prima «I2» era I1 + I2: un tutor che scriveva I2
      // giusto veniva segnato «diverso»)
      riep: { L, I1, I2, I_tot: I1 + I2, omega_f: wf, K_i: Ki, K_f: Kf, K_persa: Ki - Kf },
      geo: { tipo: 'dischi', R1: p.R1, R2: p.R2 },
    };
  }
  // la pattinatrice: i pesi passano da r1 a r2 a velocità costante, tra t0 e t0 + Δt
  const t0 = 0.6, dt = p.t_c, T = t0 + dt + 1.6, m = p.m, Ic = p.I_c;
  const r = t => (t <= t0 ? p.r1 : t >= t0 + dt ? p.r2 : p.r1 + (p.r2 - p.r1) * (t - t0) / dt);
  const I = t => Ic + 2 * m * r(t) ** 2, I1 = I(0), I2 = I(T), L = I1 * p.omega1, w = t => L / I(t);
  // l'angolo: integrale di ω su una griglia fine (trapezi)
  const N = 4000, h = T / N, th = new Float64Array(N + 1);
  for (let i = 1; i <= N; i++) th[i] = th[i - 1] + 0.5 * (w((i - 1) * h) + w(i * h)) * h;
  const angolo = t => { const u = Math.min(N, Math.max(0, t / h)), i = Math.min(N - 1, Math.floor(u)); return th[i] + (th[i + 1] - th[i]) * (u - i); };
  const K1 = 0.5 * L * L / I1;
  const stato = t => {
    const a = angolo(t), rr = r(t), W = w(t), mani = [0, 1].map(k => [rr * Math.cos(a + k * Math.PI), rr * Math.sin(a + k * Math.PI)]);
    const K = 0.5 * L * L / I(t);
    return {
      t, regime: t < t0 ? 'braccia aperte' : t < t0 + dt ? 'chiude le braccia' : 'braccia chiuse',
      corpi: { pattinatrice: { centro: [0, 0], th: a, r: rr } }, forze: [],
      cin: mani.map((P, k) => ({ tipo: 'v', corpo: 'peso' + (k + 1), V: [-rr * W * Math.sin(a + k * Math.PI), rr * W * Math.cos(a + k * Math.PI)], da: P })),
      val: { omega: W, I: I(t), Lz: L }, E: { Krot: K, W: K - K1 },
    };
  };
  return {
    T, eventi: [{ t: t0, testo: 'comincia a chiudere le braccia' }, { t: t0 + dt, testo: 'braccia chiuse' }], stato, avvisi: [],
    riep: { L, I1, I2, omega_f: L / I2, K_i: K1, K_f: 0.5 * L * L / I2, W: 0.5 * L * L / I2 - K1 },
    geo: { tipo: 'pattinatrice', r1: p.r1, r2: p.r2 },
  };
}

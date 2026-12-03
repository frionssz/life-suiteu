// ============ SCENA: MOTO DEL PROIETTILE ============
// Nel vuoto e con la resistenza lineare la soluzione è esatta (forma chiusa; il tempo di volo con la bisezione sulla
// funzione esatta). Con la resistenza quadratica non esiste: RK4 a passo fisso piccolo, in due tratti (fino al punto più
// alto, dove vy = 0, poi fino al suolo), con gli eventi trovati per bisezione dentro il passo.
import { rad, deg, integraRK4, cerca, interp } from '../motore.js';
import { fmt } from '../unita.js';

// tempo di volo nel vuoto da h0 con velocità verticale vy0
const voloVuoto = (vy0, h0, g) => (vy0 + Math.sqrt(vy0 * vy0 + 2 * g * h0)) / g;

// la radice di f in [a, b] con f(a) > 0 ≥ f(b) (bisezione fino alla precisione della macchina)
function bisezione(f, a, b) {
  for (let i = 0; i < 200; i++) {
    const m = 0.5 * (a + b);
    if (m <= a || m >= b) break;
    if (f(m) > 0) a = m; else b = m;
  }
  return 0.5 * (a + b);
}

export function simula(p) {
  const al = rad(p.alpha), g = p.g, m = p.m, h0 = p.h0;
  const vx0 = p.v0 * Math.cos(al), vy0 = p.v0 * Math.sin(al);
  // nel vuoto, per confronto
  const tv0 = voloVuoto(vy0, h0, g), R0 = vx0 * tv0, hmax0 = vy0 > 0 ? h0 + vy0 * vy0 / (2 * g) : h0;
  const vuoto = t => [vx0 * t, h0 + vy0 * t - 0.5 * g * t * t];
  let pos, vel, acc, tv, tTop, vlim = null, fa = null, troncato = false;

  if (p.aria === 'lineare') {
    const k = p.b / m, e = t => Math.exp(-k * t), A = vy0 + g / k;
    pos = t => [vx0 / k * (1 - e(t)), h0 + A / k * (1 - e(t)) - g / k * t];
    vel = t => [vx0 * e(t), A * e(t) - g / k];
    acc = t => [-k * vx0 * e(t), -k * A * e(t)];
    tTop = vy0 > 0 ? Math.log(1 + k * vy0 / g) / k : 0;
    const tSu = (h0 + A / k) * k / g;              // dopo, y è di sicuro negativa
    tv = bisezione(t => pos(t)[1], tTop, Math.max(tSu, tTop + 1e-9));
    if (h0 === 0 && vy0 <= 0) tv = 0;
    vlim = m * g / p.b; fa = v => [-p.b * v[0], -p.b * v[1]];
  } else if (p.aria === 'quadratica') {
    const c = p.c / m;
    vlim = Math.sqrt(m * g / p.c);
    const f = (t, y) => { const v = Math.hypot(y[2], y[3]); return [y[2], y[3], -c * v * y[2], -g - c * v * y[3]]; };
    // il passo: piccolo rispetto al tempo caratteristico vlim/g, ma tale che tutto il volo stimato (salita, poi la discesa a
    // velocità limite) stia in 200.000 passi: con un passo fisso di durata/4000 una caduta lunga si fermava a metà
    const tau = vlim / g, tStima = Math.max(vy0, 0) / g + hmax0 / vlim + 2 * tau;
    const h = Math.min(Math.max(Math.min(tv0 || 1, tau) / 4000, tStima / 200000), tau / 20), tmax = 20 * (tv0 + (hmax0 + 1) / vlim) + 10;
    let tab;
    if (vy0 > 0) {
      const su = integraRK4(f, 0, [0, h0, vx0, vy0], h, tmax, (t, y) => y[3]);
      tTop = su.tEv ?? 0;
      const giu = integraRK4(f, tTop, su.yEv || [0, h0, vx0, 0], h, tTop + tmax, (t, y) => y[1]);
      tab = { t: [...su.t, ...giu.t.slice(1)], y: su.y.map((col, i) => [...col, ...giu.y[i].slice(1)]) };
      tv = giu.tEv ?? giu.t[giu.t.length - 1];
      troncato = giu.tEv == null;
    } else {
      tTop = 0;
      const giu = integraRK4(f, 0, [0, h0, vx0, vy0], h, tmax, (t, y) => y[1]);
      tab = { t: [...giu.t], y: giu.y.map(col => [...col]) };
      tv = giu.tEv ?? giu.t[giu.t.length - 1];
      troncato = giu.tEv == null;
    }
    const T = Float64Array.from(tab.t), Y = tab.y.map(c2 => Float64Array.from(c2));
    const at = t => { const [i, w] = cerca(T, t); return Y.map(col => interp(col, i, w)); };
    pos = t => { const y = at(t); return [y[0], y[1]]; };
    vel = t => { const y = at(t); return [y[2], y[3]]; };
    acc = t => { const y = at(t), v = Math.hypot(y[2], y[3]); return [-c * v * y[2], -g - c * v * y[3]]; };
    fa = v => { const s = Math.hypot(v[0], v[1]); return [-p.c * s * v[0], -p.c * s * v[1]]; };
  } else {
    pos = vuoto; vel = t => [vx0, vy0 - g * t]; acc = () => [0, -g];
    tv = tv0; tTop = vy0 > 0 ? vy0 / g : 0;
  }
  if (!(tv > 0)) tv = 0;
  const E0 = 0.5 * m * p.v0 * p.v0 + m * g * h0;
  const stato = t => {
    const tt = Math.min(Math.max(t, 0), tv), P = pos(tt), V = vel(tt), Acc = acc(tt);
    const y = Math.max(P[1], 0), K = 0.5 * m * (V[0] ** 2 + V[1] ** 2), Ug = m * g * y;
    const forze = [{ tipo: 'P', corpo: 'palla', F: [0, -m * g], da: P }];
    if (fa) { const F = fa(V); if (Math.hypot(...F) > 1e-12 * m * g) forze.push({ tipo: 'Fa', corpo: 'palla', F, da: P }); }
    return {
      t, regime: tt < tTop ? 'sale' : tt < tv || troncato ? 'scende' : 'a terra', corpi: { palla: { centro: [P[0], y] } },
      forze, cin: [{ tipo: 'v', corpo: 'palla', V, da: P }, { tipo: 'a', corpo: 'palla', V: Acc, da: P }],
      val: { x: P[0], y, vx: V[0], vy: V[1], v: Math.hypot(...V), a: Math.hypot(...Acc) },
      E: { K, Ug, ...(fa ? { Ed: Math.max(0, E0 - K - Ug) } : {}) },
    };
  };
  // la traiettoria (e quella nel vuoto, in trasparenza) per il disegno e l'ingombro
  const n = 240, traccia = [], ombra = [];
  for (let i = 0; i <= n; i++) traccia.push(pos(tv * i / n));
  if (fa) for (let i = 0; i <= n; i++) ombra.push(vuoto(tv0 * i / n));
  const top = pos(tTop), fin = stato(tv), Vf = vel(tv);
  // volo troppo lungo da calcolare passo passo (es. una piuma da 100 km): niente valori all'arrivo, e lo si dice
  const riep = {
    gittata: troncato ? null : pos(tv)[0], h_max: Math.max(h0, top[1]), t_volo: troncato ? null : tv, t_salita: tTop,
    v_impatto: troncato ? null : Math.hypot(...Vf), angolo_impatto: troncato ? null : deg(Math.atan2(-Vf[1], Math.abs(Vf[0]))),
    v_lim: vlim, gittata_vuoto: R0, h_max_vuoto: hmax0, t_volo_vuoto: tv0,
  };
  void fin;
  const eventi = [];
  if (tTop > 0 && tTop < tv) eventi.push({ t: tTop, testo: 'punto più alto' });
  if (tv > 0 && !troncato) eventi.push({ t: tv, testo: 'tocca il suolo' });
  const avvisi = troncato ? [`Il volo è troppo lungo per calcolarlo passo passo: la scena si ferma a t = ${fmt(tv, 's')}, a ${fmt(Math.max(pos(tv)[1], 0), 'm')} di quota (tempo di volo e gittata non calcolati).`] : [];
  return { T: tv || 1, eventi, stato, riep, avvisi, geo: { tipo: 'proiettile', traccia, ombra, h0, top } };
}

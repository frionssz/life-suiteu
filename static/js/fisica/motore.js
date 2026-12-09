// ============ LABORATORIO FISICA: IL MOTORE NUMERICO ============
// Gli strumenti comuni alle scene: soluzioni esatte a tratti (moto uniformemente accelerato: gli istanti degli eventi
// sono radici di polinomi di secondo grado, calcolate esattamente), RK4 a passo fisso con la ricerca degli eventi per
// bisezione dentro il passo, Störmer-Verlet (simplettico: per oscillazioni e orbite l'energia non deriva), l'integrale
// ellittico completo K (periodo esatto del pendolo) e il campionamento del moto per grafici e scale dei vettori.
//
// Ogni scena restituisce un «moto»: { T (durata), eventi [{t, testo}], stato(t) → S, riep (grandezze), avvisi, geo }
// (facoltativi: durata = i secondi di animazione a 1×, per i moti velocissimi come il ciclotrone; statico, curve, controllo).
// S = { t, regime, corpi, forze [{tipo, corpo, F:[x,y], da:[x,y]}], cin [{tipo:'v'|'a', corpo, V, da}], val {…}, E {…} }

export const rad = g => g * Math.PI / 180;
export const deg = r => r * 180 / Math.PI;
export const sgn = x => (x > 0 ? 1 : x < 0 ? -1 : 0);
export const hyp = (x, y) => Math.hypot(x, y);
export const EPS = 1e-12;

// ---------------------------------------------------------------- radici esatte
// le radici reali di a·t² + b·t + c = 0, in ordine crescente (formula stabile: niente cancellazioni)
export function radici2(a, b, c) {
  if (a === 0) return b === 0 ? [] : [-c / b];
  const D = b * b - 4 * a * c;
  if (D < 0) {
    // una radice doppia sfiorata per gli arrotondamenti (es. si ferma esattamente in cima)
    if (D > -1e-12 * b * b) return [-b / (2 * a)];
    return [];
  }
  const s = Math.sqrt(D), q = -0.5 * (b + (b >= 0 ? s : -s));
  const r = q !== 0 ? [q / a, c / q] : [-b / (2 * a)];
  return r.sort((x, y) => x - y);
}
// il primo istante τ in (tmin, tmax] in cui c0 + c1·τ + c2·τ² = 0 (∞ se non c'è). tmin evita di ritrovare l'evento
// appena superato
export function primoZero(c0, c1, c2, tmax = Infinity, tmin = 1e-12) {
  let best = Infinity;
  for (const r of radici2(c2, c1, c0)) if (r > tmin && r <= tmax && r < best) best = r;
  return best;
}

// ---------------------------------------------------------------- integratori a passo fisso
// RK4: y' = f(t, y) (y array), un passo di ampiezza h
export function rk4(f, t, y, h) {
  const n = y.length, k1 = f(t, y), y2 = new Array(n), y3 = new Array(n), y4 = new Array(n), out = new Array(n);
  for (let i = 0; i < n; i++) y2[i] = y[i] + 0.5 * h * k1[i];
  const k2 = f(t + 0.5 * h, y2);
  for (let i = 0; i < n; i++) y3[i] = y[i] + 0.5 * h * k2[i];
  const k3 = f(t + 0.5 * h, y3);
  for (let i = 0; i < n; i++) y4[i] = y[i] + h * k3[i];
  const k4 = f(t + h, y4);
  for (let i = 0; i < n; i++) out[i] = y[i] + h / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
  return out;
}
// Integra con RK4 da t0 fino a tmax o al primo evento: evento(t, y) cambia segno → l'istante si trova per bisezione
// rifacendo il passo con ampiezze più piccole (precisione ~1e-13 del passo), non arrotondato al passo.
// Restituisce { t: Float64Array, y: [Float64Array…], tEv, yEv } (tEv = null se l'evento non arriva)
export function integraRK4(f, t0, y0, h, tmax, evento = null, maxPassi = 400000) {
  const n = y0.length, T = [t0], Y = y0.map(v => [v]);
  let t = t0, y = y0.slice(), g = evento ? evento(t, y) : 0, tEv = null, yEv = null;
  for (let k = 0; k < maxPassi && t < tmax - 1e-15; k++) {
    const hh = Math.min(h, tmax - t), y1 = rk4(f, t, y, hh);
    if (evento) {
      const g1 = evento(t + hh, y1);
      if (g !== 0 && sgn(g1) !== sgn(g) || g1 === 0) {
        let lo = 0, hi = hh;
        for (let i = 0; i < 100 && hi - lo > hh * 1e-14; i++) {
          const mid = 0.5 * (lo + hi), gm = evento(t + mid, rk4(f, t, y, mid));
          if (gm === 0 || sgn(gm) !== sgn(g)) hi = mid; else lo = mid;
        }
        tEv = t + hi; yEv = rk4(f, t, y, hi);
        T.push(tEv); yEv.forEach((v, i) => Y[i].push(v));
        break;
      }
      g = g1;
    }
    t += hh; y = y1;
    T.push(t); y.forEach((v, i) => Y[i].push(v));
  }
  return { t: Float64Array.from(T), y: Y.map(a => Float64Array.from(a)), tEv, yEv };
}

// Störmer-Verlet (velocity Verlet) per q'' = acc(q) con q e v array: simplettico, l'energia oscilla senza derivare.
// evento(q, v) come sopra (bisezione rifacendo il passo). Restituisce { t, q, v, tEv, qEv, vEv }
export function verletPasso(acc, q, v, h) {
  const n = q.length, a0 = acc(q), q1 = new Array(n), v1 = new Array(n);
  for (let i = 0; i < n; i++) q1[i] = q[i] + h * v[i] + 0.5 * h * h * a0[i];
  const a1 = acc(q1);
  for (let i = 0; i < n; i++) v1[i] = v[i] + 0.5 * h * (a0[i] + a1[i]);
  return [q1, v1];
}
export function integraVerlet(acc, q0, v0, h, tmax, evento = null, maxPassi = 2000000) {
  const n = q0.length, T = [0], Q = q0.map(x => [x]), V = v0.map(x => [x]);
  let t = 0, q = q0.slice(), v = v0.slice(), g = evento ? evento(q, v) : 0, tEv = null, qEv = null, vEv = null;
  for (let k = 0; k < maxPassi && t < tmax - 1e-15; k++) {
    const hh = Math.min(h, tmax - t), [q1, v1] = verletPasso(acc, q, v, hh);
    if (evento) {
      const g1 = evento(q1, v1);
      if (g !== 0 && sgn(g1) !== sgn(g) || g1 === 0) {
        let lo = 0, hi = hh;
        for (let i = 0; i < 100 && hi - lo > hh * 1e-14; i++) {
          const mid = 0.5 * (lo + hi), [qm, vm] = verletPasso(acc, q, v, mid), gm = evento(qm, vm);
          if (gm === 0 || sgn(gm) !== sgn(g)) hi = mid; else lo = mid;
        }
        [qEv, vEv] = verletPasso(acc, q, v, hi); tEv = t + hi;
        T.push(tEv); qEv.forEach((x, i) => Q[i].push(x)); vEv.forEach((x, i) => V[i].push(x));
        break;
      }
      g = g1;
    }
    t += hh; q = q1; v = v1;
    T.push(t); q.forEach((x, i) => Q[i].push(x)); v.forEach((x, i) => V[i].push(x));
  }
  return { t: Float64Array.from(T), q: Q.map(a => Float64Array.from(a)), v: V.map(a => Float64Array.from(a)), tEv, qEv, vEv };
}

// in una tabella di tempi crescenti: l'indice i con T[i] ≤ t < T[i+1] (ricerca binaria) e il peso per interpolare
export function cerca(T, t) {
  const n = T.length;
  if (t <= T[0]) return [0, 0];
  if (t >= T[n - 1]) return [n - 2 < 0 ? 0 : n - 2, 1];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (T[mid] <= t) lo = mid; else hi = mid; }
  const d = T[hi] - T[lo];
  return [lo, d > 0 ? (t - T[lo]) / d : 0];
}
export const interp = (A, i, w) => (A.length < 2 ? A[0] : A[i] + (A[i + 1] - A[i]) * w);

// ---------------------------------------------------------------- integrali ellittici
// media aritmetico-geometrica (converge in modo quadratico: poche iterazioni)
export function agm(a, b) {
  for (let i = 0; i < 60 && Math.abs(a - b) > 1e-16 * a; i++) [a, b] = [(a + b) / 2, Math.sqrt(a * b)];
  return (a + b) / 2;
}
// integrale ellittico completo di prima specie K(k) = ∫₀^{π/2} dφ / √(1 − k² sin²φ), con il modulo k (non k²)
export const ellK = k => (Math.abs(k) >= 1 ? Infinity : Math.PI / (2 * agm(1, Math.sqrt(1 - k * k))));
// integrale ellittico completo di seconda specie E(k) = ∫₀^{π/2} √(1 − k² sin²φ) dφ (AGM: E = K·(1 − Σ 2ⁿ⁻¹ cₙ²))
export function ellE(k) {
  if (Math.abs(k) >= 1) return 1;
  let a = 1, b = Math.sqrt(1 - k * k), c = k, pot = 0.5, somma = 0.5 * k * k;
  for (let i = 0; i < 60 && Math.abs(c) > 1e-17; i++) {
    c = (a - b) / 2;
    [a, b] = [(a + b) / 2, Math.sqrt(a * b)];
    pot *= 2; somma += pot * c * c;
  }
  return Math.PI / (2 * a) * (1 - somma);
}

// ---------------------------------------------------------------- integratore di Boris (cariche in campi E e B)
// La forma simmetrica «deriva, spinta, deriva»: x e v allo stesso istante, così un passo si rifà più corto per trovare
// gli eventi. Mezzo passo di posizione, mezza spinta elettrica, rotazione attorno a B, mezza spinta, mezzo passo.
// La rotazione (forma di Cayley) conserva |v|: in un campo B puro l'energia resta quella iniziale a meno degli
// arrotondamenti, e nei campi incrociati la deriva E×B/B² è esatta. campi(x, t) → { E: [3], B: [3] }; qm = q/m
export function borisPasso(qm, campi, x, v, t, h) {
  const xm = [x[0] + v[0] * h / 2, x[1] + v[1] * h / 2, x[2] + v[2] * h / 2], { E, B } = campi(xm, t + h / 2), a = qm * h / 2;
  const vm = [v[0] + a * E[0], v[1] + a * E[1], v[2] + a * E[2]];
  const T = [a * B[0], a * B[1], a * B[2]], t2 = T[0] * T[0] + T[1] * T[1] + T[2] * T[2], S = T.map(c => 2 * c / (1 + t2));
  const vp = [vm[0] + vm[1] * T[2] - vm[2] * T[1], vm[1] + vm[2] * T[0] - vm[0] * T[2], vm[2] + vm[0] * T[1] - vm[1] * T[0]];
  const vr = [vm[0] + vp[1] * S[2] - vp[2] * S[1], vm[1] + vp[2] * S[0] - vp[0] * S[2], vm[2] + vp[0] * S[1] - vp[1] * S[0]];
  const v1 = [vr[0] + a * E[0], vr[1] + a * E[1], vr[2] + a * E[2]];
  return [[xm[0] + v1[0] * h / 2, xm[1] + v1[1] * h / 2, xm[2] + v1[2] * h / 2], v1];
}
// da t = 0 fino a tmax o al primo evento (evento(x, v) cambia segno: l'istante si trova per bisezione rifacendo il
// passo). Restituisce { t, x: [X, Y, Z], v: [VX, VY, VZ], tEv, xEv, vEv }
export function integraBoris(qm, campi, x0, v0, h, tmax, evento = null, maxPassi = 400000) {
  const T = [0], X = x0.map(c => [c]), Vv = v0.map(c => [c]);
  let t = 0, x = x0.slice(), v = v0.slice(), g = evento ? evento(x, v) : 0, tEv = null, xEv = null, vEv = null;
  for (let k = 0; k < maxPassi && t < tmax - 1e-15 * Math.max(1, tmax); k++) {
    const hh = Math.min(h, tmax - t), [x1, v1] = borisPasso(qm, campi, x, v, t, hh);
    if (evento) {
      const g1 = evento(x1, v1);
      if (g !== 0 && sgn(g1) !== sgn(g) || g1 === 0) {
        let lo = 0, hi = hh;
        for (let i = 0; i < 100 && hi - lo > hh * 1e-14; i++) {
          const mid = 0.5 * (lo + hi), [xm, vm] = borisPasso(qm, campi, x, v, t, mid), gm = evento(xm, vm);
          if (gm === 0 || sgn(gm) !== sgn(g)) hi = mid; else lo = mid;
        }
        [xEv, vEv] = borisPasso(qm, campi, x, v, t, hi); tEv = t + hi;
        T.push(tEv); xEv.forEach((c, i) => X[i].push(c)); vEv.forEach((c, i) => Vv[i].push(c));
        break;
      }
      g = g1;
    }
    t += hh; x = x1; v = v1;
    T.push(t); x.forEach((c, i) => X[i].push(c)); v.forEach((c, i) => Vv[i].push(c));
  }
  return { t: Float64Array.from(T), x: X.map(a => Float64Array.from(a)), v: Vv.map(a => Float64Array.from(a)), tEv, xEv, vEv };
}

// ---------------------------------------------------------------- segmenti a accelerazione costante
// Un moto «a tratti»: ogni tratto ha inizio t0, fine t1 e, per ogni coordinata, posizione, velocità e accelerazione
// costante; stato(t) lo valuta in modo esatto. segs: [{t0, t1, q:[…], v:[…], a:[…], …altro}]
export function trovaTratto(segs, t) {
  let lo = 0, hi = segs.length - 1;
  if (t <= segs[0].t0) return segs[0];
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (segs[mid].t0 <= t) lo = mid; else hi = mid - 1; }
  return segs[lo];
}
export const posTratto = (s, i, tau) => s.q[i] + s.v[i] * tau + 0.5 * s.a[i] * tau * tau;
export const velTratto = (s, i, tau) => s.v[i] + s.a[i] * tau;

// ---------------------------------------------------------------- campionamento
// Il moto in n+1 istanti, per i grafici, le scale dei vettori (il massimo di forze, velocità e accelerazioni su tutto
// il moto, così le frecce non cambiano scala mentre la scena si muove) e l'ingombro del disegno
export function campiona(moto, n = moto.campioni || 480) {  // campioni: più punti per le scene con oscillazioni rapide (F14)
  const T = moto.T > 0 ? moto.T : 0, ts = [], stati = [];
  const tempi = new Set();
  for (let i = 0; i <= n; i++) tempi.add(T * i / n);
  for (const e of moto.eventi || []) if (e.t > 0 && e.t < T) { tempi.add(e.t); tempi.add(Math.max(0, e.t - 1e-9)); }
  [...tempi].sort((a, b) => a - b).forEach(t => { ts.push(t); stati.push(moto.stato(t)); });
  const max = { F: 0, v: 0, a: 0 };
  for (const S of stati) {
    // i vettori possono avere anche la componente z (le cariche che girano attorno a B, in 3D)
    for (const f of S.forze || []) max.F = Math.max(max.F, Math.hypot(f.F[0], f.F[1], f.F[2] || 0));
    for (const c of S.cin || []) max[c.tipo] = Math.max(max[c.tipo] || 0, Math.hypot(c.V[0], c.V[1], c.V[2] || 0));
  }
  // canali ed energie allineati ai tempi: dove una grandezza manca (es. in volo non c'è s) resta NaN
  const canali = {}, energie = {};
  stati.forEach((S, i) => {
    for (const [k, v] of Object.entries(S.val || {})) if (typeof v === 'number') (canali[k] ||= new Array(stati.length).fill(NaN))[i] = v;
    for (const [k, v] of Object.entries(S.E || {})) if (typeof v === 'number') (energie[k] ||= new Array(stati.length).fill(NaN))[i] = v;
  });
  return { t: ts, stati, max, canali, energie };
}

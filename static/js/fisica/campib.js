// ============ LABORATORIO FISICA: I CAMPI MAGNETICI (fase 4) ============
// Fili rettilinei infiniti (B = μ0 I / 2πr, per sovrapposizione), spira circolare (in forma chiusa con gli integrali
// ellittici completi K ed E, valida in ogni punto), solenoide finito come superficie di corrente (forma chiusa di
// Derby e Olbert con l'integrale ellittico generalizzato di Bulirsch), e il tracciamento delle linee di B, che sono
// chiuse: si seguono finché tornano al punto di partenza o escono dal riquadro.
// Unità SI; μ0 CODATA 2022 (unita.js). I fili sono perpendicolari al piano xy, con I > 0 verso +z (esce dal foglio).
import { COSTANTI } from './unita.js';
import { ellK, ellE } from './motore.js';

const MU0 = COSTANTI.mu0, PI = Math.PI;

// ---------------------------------------------------------------- fili rettilinei infiniti (lungo z)
// fili: [{ I, p: [x, y] }]. Restituisce B (componenti x, y), il potenziale vettore A_z (le linee di B sono le sue
// curve di livello: a livelli equidistanti le linee sono fitte dove B è intenso) e il filo più vicino
export function campoFili(fili, x, y) {
  let Bx = 0, By = 0, A = 0, rmin = Infinity, imin = -1;
  fili.forEach((f, i) => {
    const dx = x - f.p[0], dy = y - f.p[1], r2 = dx * dx + dy * dy, r = Math.sqrt(r2);
    if (r < rmin) { rmin = r; imin = i; }
    const k = MU0 * f.I / (2 * PI * r2);
    Bx -= k * dy; By += k * dx;
    A -= MU0 * f.I / (2 * PI) * Math.log(r);
  });
  return { B: [Bx, By], A, rmin, imin };
}

// ---------------------------------------------------------------- spira circolare
// raggio a, corrente I (antioraria vista da +z: B lungo +z al centro), nel piano z = 0. In coordinate cilindriche
// (ρ, z): Bρ e Bz esatti (Smythe; Simpson et al.). Vicino all'asse Bρ si prende dallo sviluppo (niente cancellazioni)
export function campoSpira(a, I, rho, z) {
  rho = Math.abs(rho);
  const C = MU0 * I / PI, s2 = a * a + rho * rho + z * z, al2 = s2 - 2 * a * rho, be2 = s2 + 2 * a * rho, be = Math.sqrt(be2);
  if (!(al2 > 0)) return { Br: NaN, Bz: NaN };            // sul filo
  const k = Math.sqrt(Math.max(0, 1 - al2 / be2)), K = ellK(k), E = ellE(k);
  const Bz = C / (2 * al2 * be) * ((a * a - rho * rho - z * z) * E + al2 * K);
  let Br;
  if (rho < 1e-4 * a) Br = 3 * MU0 * I * a * a * z * rho / (4 * Math.pow(a * a + z * z, 2.5));
  else Br = C * z / (2 * al2 * be * rho) * ((a * a + rho * rho + z * z) * E - al2 * K);
  return { Br, Bz };
}
// B sull'asse della spira (forma chiusa) e il momento magnetico
export const spiraAsse = (a, I, z) => MU0 * I * a * a / (2 * Math.pow(a * a + z * z, 1.5));

// ---------------------------------------------------------------- solenoide (superficie di corrente)
// L'integrale ellittico completo generalizzato di Bulirsch: cel(kc, p, c, s) = ∫₀^{π/2} (c cos²φ + s sin²φ) /
// ((cos²φ + p sin²φ) √(cos²φ + kc² sin²φ)) dφ (algoritmo di Bulirsch, convergenza quadratica)
export function cel(kc, p, c, s) {
  if (kc === 0) return NaN;
  let k = Math.abs(kc), pp = p, cc = c, ss = s, em = 1;
  if (p > 0) { pp = Math.sqrt(p); ss = s / pp; }
  else {
    let f = kc * kc, q = 1 - f;
    const g = 1 - pp;
    f -= pp; q *= ss - c * pp; pp = Math.sqrt(f / g); cc = (c - ss) / g; ss = -q / (g * g * pp) + cc * pp;
  }
  let f = cc;
  cc += ss / pp;
  let g = k / pp;
  ss = 2 * (ss + f * g); pp = g + pp; g = em; em = k + em;
  let kk = k;
  for (let i = 0; i < 60 && Math.abs(g - k) > g * 1e-15; i++) {
    k = 2 * Math.sqrt(kk); kk = k * em; f = cc; cc += ss / pp; g = kk / pp; ss = 2 * (ss + f * g); pp = g + pp; g = em; em = k + em;
  }
  return PI / 2 * (ss + cc * em) / (em * (em + pp));
}
// solenoide di raggio a, lungo l (da z = −l/2 a z = +l/2), n spire per metro, corrente I: le N spire fitte come una
// superficie di corrente uniforme (il limite continuo della somma delle spire). Derby e Olbert, Am. J. Phys. 78 (2010)
export function campoSolenoide(a, l, n, I, rho, z) {
  rho = Math.abs(rho);
  const B0 = MU0 * n * I / PI, b = l / 2, g = (a - rho) / (a + rho);
  const parte = zz => {
    const d = Math.sqrt(zz * zz + (rho + a) ** 2), kc = Math.sqrt((zz * zz + (a - rho) ** 2) / (zz * zz + (a + rho) ** 2));
    return { al: a / d, be: zz / d, kc };
  };
  const P = parte(z + b), M = parte(z - b);
  const Br = B0 * (P.al * cel(P.kc, 1, 1, -1) - M.al * cel(M.kc, 1, 1, -1));
  const Bz = B0 * a / (a + rho) * (P.be * cel(P.kc, g * g, 1, g) - M.be * cel(M.kc, g * g, 1, g));
  return { Br, Bz };
}
// sull'asse, in forma chiusa: B = μ0 n I / 2 · [ (z + l/2)/√((z + l/2)² + a²) − (z − l/2)/√((z − l/2)² + a²) ]
export const solenoideAsse = (a, l, n, I, z) => MU0 * n * I / 2 * ((z + l / 2) / Math.hypot(z + l / 2, a) - (z - l / 2) / Math.hypot(z - l / 2, a));

// ---------------------------------------------------------------- linee chiuse di B
// Si segue la direzione di B (RK4 sulla direzione, passo che si dimezza dove la linea curva) dal punto p0, in avanti
// finché la linea torna al punto di partenza (è chiusa) o esce dal riquadro; se esce, anche all'indietro. Bf(x, y) →
// [Bx, By]. Restituisce { pts, chiusa } (pts nel verso di B)
export function lineaChiusa(Bf, p0, { box, passo, maxPassi = 4000 }) {
  const [x0, y0, x1, y1] = box, mx = (x1 - x0) * 0.08, my = (y1 - y0) * 0.08;
  const fuori = p => p[0] < x0 - mx || p[0] > x1 + mx || p[1] < y0 - my || p[1] > y1 + my;
  const dir = (p, s) => { const B = Bf(p[0], p[1]), m = Math.hypot(B[0], B[1]); return m > 0 && Number.isFinite(m) ? [s * B[0] / m, s * B[1] / m] : null; };
  const segui = s => {
    const pts = [p0.slice()];
    let p = p0.slice(), h = passo, lung = 0;
    for (let i = 0; i < maxPassi; i++) {
      const k1 = dir(p, s);
      if (!k1) return { pts, chiusa: false };
      const q2 = [p[0] + k1[0] * h / 2, p[1] + k1[1] * h / 2], k2 = dir(q2, s);
      const q3 = k2 && [p[0] + k2[0] * h / 2, p[1] + k2[1] * h / 2], k3 = q3 && dir(q3, s);
      const q4 = k3 && [p[0] + k3[0] * h, p[1] + k3[1] * h], k4 = q4 && dir(q4, s);
      if (!k4) return { pts, chiusa: false };
      // la direzione gira troppo in un passo (vicino a un filo): passo dimezzato
      if ((k1[0] * k4[0] + k1[1] * k4[1]) < Math.cos(0.15) && h > passo / 64) { h /= 2; i--; continue; }
      const q = [p[0] + h / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]), p[1] + h / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1])];
      lung += h;
      // tornata al punto di partenza: la linea è chiusa
      if (lung > 4 * h && Math.hypot(q[0] - p0[0], q[1] - p0[1]) < 0.75 * h) { pts.push(p0.slice()); return { pts, chiusa: true }; }
      pts.push(q); p = q;
      if (fuori(p)) return { pts, chiusa: false };
      if (h < passo && (k1[0] * k4[0] + k1[1] * k4[1]) > Math.cos(0.05)) h = Math.min(passo, h * 2);
    }
    return { pts, chiusa: false };
  };
  const av = segui(1);
  if (av.chiusa) return av;
  const ind = segui(-1);
  return { pts: [...ind.pts.reverse(), ...av.pts.slice(1)], chiusa: false };
}

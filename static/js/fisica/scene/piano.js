// ============ SCENA: PIANO INCLINATO ============
// Quattro varianti: blocco con attrito, blocco tirato da una fune, corpo che rotola, due blocchi collegati.
// Le forze sono costanti a tratti, quindi ogni tratto è un moto uniformemente accelerato risolto in modo esatto; gli
// istanti in cui cambia qualcosa (si ferma, arriva in fondo, smette di strisciare, la fune si allenta) sono radici di
// polinomi di secondo grado. Attrito di Coulomb: da fermo prima il controllo statico (l'attrito statico vale quanto
// serve, fino a μs·N), poi quello dinamico μd·N opposto alla velocità relativa.
// Coordinate: s lungo il piano dalla cima verso il basso; disegno con la cima in A = (0, L·sinθ) e il fondo in
// B = (L·cosθ, 0).
import { rad, sgn, primoZero, trovaTratto } from '../motore.js';

const TMAX = 600;                       // oltre, la scena si ferma (es. piano orizzontale senza attrito e molto lungo)
const tolV = v => 1e-12 * (1 + Math.abs(v));

// ---------------------------------------------------------------- geometria comune
export function geoPiano(p) {
  const th = rad(p.theta), c = Math.cos(th), sn = Math.sin(th);
  const L = p.L, H = L * sn;
  return { th, c, sn, L, H, A: [0, H], B: [L * c, 0], u: [c, -sn], n: [sn, c] };
}
const punto = (G, s, h = 0) => [G.A[0] + s * G.u[0] + h * G.n[0], G.A[1] + s * G.u[1] + h * G.n[1]];
// dove disegnare un corpo lungo b che si trova in s: il disegno resta tutto sul piano (da b/2 a L − b/2), la fisica
// è puntiforme e usa s da 0 a L
const vis = (G, s, b) => b / 2 + s * (G.L - b) / G.L;
const lungo = (G, x) => [x * G.u[0], x * G.u[1]];            // un vettore lungo il piano (positivo verso il basso)
const perp = (G, x) => [x * G.n[0], x * G.n[1]];             // un vettore perpendicolare (positivo fuori dal piano)
const somma = (a, b) => [a[0] + b[0], a[1] + b[1]];

// ---------------------------------------------------------------- momenti d'inerzia (in unità di m·R²)
export function kInerzia(corpo, R, rInt) {
  switch (corpo) {
    case 'sfera_piena': return 2 / 5;
    case 'sfera_cava': return 2 / 3;
    case 'cilindro_pieno': case 'disco': return 1 / 2;
    case 'cilindro_cavo': case 'anello': return 1;
    case 'cilindro_spesso': return 0.5 * (1 + (rInt / R) ** 2);
    default: throw new Error('corpo sconosciuto');
  }
}

// la parola per il regime finale
function racconto(mossi, fine) {
  if (!mossi.length) return fine === 'cima' ? 'esce dalla cima' : 'resta fermo';
  const parti = [mossi[0] > 0 ? 'scende' : 'sale'];
  for (let i = 1; i < mossi.length; i++) parti.push(`si ferma e ${mossi[i] > 0 ? 'riscende' : 'risale'}`);
  const coda = { fondo: 'fino in fondo', cima: 'ed esce dalla cima', fermo: 'e si ferma', tempo: '' }[fine] ?? '';
  return (parti.join(', ') + ' ' + coda).trim();
}
// la durata da mostrare: fermo sul piano, un po' di tempo in più per vederlo fermo
const durata = (fine, t) => (fine === 'fermo' ? (t > 0 ? t + Math.max(0.6, 0.25 * t) : 2) : Math.max(t, 1e-6));

// ================================================================ BLOCCO (con o senza fune)
export function simBlocco(p, conFune = false) {
  const G = geoPiano(p), { c, sn } = G, m = p.m, g = p.g, L = p.L;
  const F = conFune ? p.F : 0, al = conFune ? rad(p.alpha) : 0;
  const N = m * g * c - F * Math.sin(al);              // reazione del piano
  const Fpar = m * g * sn - F * Math.cos(al);          // risultante lungo il piano, senza attrito (positiva in giù)
  const fune = conFune ? [-F * Math.cos(al) * G.u[0] + F * Math.sin(al) * G.n[0], -F * Math.cos(al) * G.u[1] + F * Math.sin(al) * G.n[1]] : null;
  const b = Math.min(0.14 * L, 0.6);                    // lato del blocco disegnato (m); la fisica è puntiforme
  if (N < -1e-12 * m * g) return simDistacco(p, G, N, fune, b);
  const Np = Math.max(N, 0);
  const segs = [], eventi = [], mossi = [];
  let t = 0, s = p.s0, v = p.v0, Ed = 0, W = 0, fine = null;
  for (let n = 0; n < 80 && !fine; n++) {
    let dir;
    if (Math.abs(v) <= tolV(p.v0)) {
      v = 0;
      if (Math.abs(Fpar) <= p.mu_s * Np * (1 + 1e-12) + 1e-15) {
        segs.push({ t0: t, t1: Infinity, s, v: 0, a: 0, f: -Fpar, statico: true, regime: 'fermo', Ed, W });
        fine = 'fermo'; break;
      }
      dir = sgn(Fpar);
    } else dir = sgn(v);
    if ((s >= L && dir > 0) || (s <= 0 && dir < 0)) { fine = dir > 0 ? 'fondo' : 'cima'; break; }
    const f = -dir * p.mu_d * Np, a = (Fpar + f) / m;
    const tStop = v !== 0 && a * v < 0 ? -v / a : Infinity;
    const tFondo = primoZero(s - L, v, a / 2), tCima = primoZero(s, v, a / 2);
    const tau = Math.min(tStop, tFondo, tCima, TMAX - t);
    if (dir !== mossi[mossi.length - 1] || segs[segs.length - 1]?.fermato) mossi.push(dir);
    segs.push({ t0: t, t1: t + tau, s, v, a, f, dir, regime: dir > 0 ? 'scivola verso il basso' : 'sale', Ed, W });
    const ds = v * tau + 0.5 * a * tau * tau;
    Ed += p.mu_d * Np * Math.abs(ds); W += -F * Math.cos(al) * ds;
    s += ds; v += a * tau; t += tau;
    if (tau === tStop && tStop <= Math.min(tFondo, tCima) * (1 + 1e-9)) { v = 0; segs[segs.length - 1].fermato = true; eventi.push({ t, testo: 'si ferma' }); }
    else if (tau === tFondo) { s = L; fine = 'fondo'; }
    else if (tau === tCima) { s = 0; fine = 'cima'; }
    else if (t >= TMAX) fine = 'tempo';
  }
  if (!fine) fine = 'tempo';
  const tFine = segs.length ? (fine === 'fermo' ? segs[segs.length - 1].t0 : t) : 0;
  if (!segs.length) segs.push({ t0: 0, t1: Infinity, s, v, a: 0, f: 0, statico: true, regime: 'fermo', Ed: 0, W: 0 });
  if (fine === 'fondo') eventi.push({ t: tFine, testo: 'arriva in fondo' });
  if (fine === 'cima') eventi.push({ t: tFine, testo: 'esce dalla cima' });
  const T = durata(fine, tFine);
  const moti = segs.filter(x => !x.statico);
  const primo = segs[0], sal = moti[0]?.dir < 0 && moti[0].fermato ? moti[0] : null;

  const stato = t => {
    const sg = trovaTratto(segs, t), tau = Math.min(t, sg.t1 === Infinity ? t : sg.t1) - sg.t0;
    const ss = sg.s + sg.v * tau + 0.5 * sg.a * tau * tau, vv = sg.v + sg.a * tau;
    const ds = ss - sg.s, centro = punto(G, vis(G, ss, b), b / 2);
    const forze = [
      { tipo: 'P', corpo: 'blocco', F: [0, -m * g], da: centro },
      { tipo: 'N', corpo: 'blocco', F: perp(G, Np), da: centro },
    ];
    if (Math.abs(sg.f) > 1e-12 * m * g) forze.push({ tipo: 'f', corpo: 'blocco', F: lungo(G, sg.f), da: centro, statico: !!sg.statico });
    if (fune) forze.push({ tipo: 'T', corpo: 'blocco', F: fune, da: centro });
    const Ed1 = sg.Ed + (sg.statico ? 0 : p.mu_d * Np * Math.abs(ds)), W1 = sg.W - F * Math.cos(al) * ds;
    return {
      t, regime: sg.regime, corpi: { blocco: { s: ss, centro, b } },
      forze, cin: [{ tipo: 'v', corpo: 'blocco', V: lungo(G, vv), da: centro }, { tipo: 'a', corpo: 'blocco', V: lungo(G, sg.a), da: centro }],
      val: { s: ss, v: vv, a: sg.a, f: sg.f, N: Np },
      E: { K: 0.5 * m * vv * vv, Ug: m * g * (L - ss) * sn, Ed: Ed1, ...(fune ? { W: W1 } : {}) },
    };
  };
  const fin = stato(tFine);
  const riep = {
    regime: racconto(mossi, fine),
    a: moti[0]?.a ?? 0, a_ritorno: moti[1]?.a ?? null, N: Np,
    f: Math.abs(primo.f), mu_s_min: Np > 0 ? Math.abs(Fpar) / Np : null,
    t_fine: tFine, v_fine: Math.abs(fin.val.v),
    d_salita: sal ? Math.abs(sal.v * (sal.t1 - sal.t0) + 0.5 * sal.a * (sal.t1 - sal.t0) ** 2) : null,
    t_salita: sal ? sal.t1 - sal.t0 : null,
    E_diss: fin.E.Ed, ...(fune ? { W_F: fin.E.W } : {}),
  };
  const avvisi = fine === 'tempo' ? [`Scena fermata dopo ${TMAX} s: il moto andrebbe avanti ancora.`] : [];
  return { T, eventi, stato, riep, avvisi, geo: { G, b, tipo: 'blocco', fune: !!fune, al } };
}

// la fune solleva il blocco (N < 0): si stacca dal piano e vola con forze costanti (peso e fune)
function simDistacco(p, G, N, fune, b) {
  const m = p.m, g = p.g, ax = fune[0] / m, ay = fune[1] / m - g;
  const c0 = punto(G, vis(G, p.s0, b), b / 2), v0 = lungo(G, p.v0);
  const T = Math.min(2, Math.sqrt(p.L / Math.max(1e-9, Math.hypot(ax, ay))));
  const stato = t => {
    const centro = [c0[0] + v0[0] * t + 0.5 * ax * t * t, c0[1] + v0[1] * t + 0.5 * ay * t * t];
    const V = [v0[0] + ax * t, v0[1] + ay * t];
    return {
      t, regime: 'si stacca dal piano', corpi: { blocco: { s: null, centro, b, volo: true } },
      forze: [{ tipo: 'P', corpo: 'blocco', F: [0, -m * g], da: centro }, { tipo: 'T', corpo: 'blocco', F: fune, da: centro }],
      cin: [{ tipo: 'v', corpo: 'blocco', V, da: centro }, { tipo: 'a', corpo: 'blocco', V: [ax, ay], da: centro }],
      val: { s: null, v: Math.hypot(...V), a: Math.hypot(ax, ay), f: 0, N: 0 },
      E: { K: 0.5 * m * (V[0] ** 2 + V[1] ** 2), Ug: m * g * centro[1], W: fune[0] * (centro[0] - c0[0]) + fune[1] * (centro[1] - c0[1]) },
    };
  };
  return {
    T, eventi: [], stato, avvisi: [`La componente della fune perpendicolare al piano (${(Math.abs(N) + m * g * G.c).toFixed(3)} N) supera quella del peso: il blocco si stacca dal piano.`],
    riep: { regime: 'si stacca dal piano', a: Math.hypot(ax, ay), N: 0, f: 0, mu_s_min: null, t_fine: 0, v_fine: Math.abs(p.v0), E_diss: 0, W_F: 0 },
    geo: { G, b, tipo: 'blocco', fune: true, distacco: true },
  };
}

// ================================================================ CORPO CHE ROTOLA
export function simRotola(p) {
  const G = geoPiano(p), { c, sn } = G, m = p.m, g = p.g, L = p.L, R = p.R;
  const k = kInerzia(p.corpo, R, p.r_int), I = k * m * R * R, N = m * g * c, Gs = g * sn;
  const segs = [], eventi = [];
  let t = 0, s = p.s0, v = p.v0, w = p.omega0, phi = 0, Ed = 0, fine = null, tPuro = null;
  const fPuro = -k * m * Gs / (1 + k);                 // attrito statico per il rotolamento puro (verso la cima)
  const puroOk = Math.abs(fPuro) <= p.mu_s * N * (1 + 1e-12) + 1e-15;
  for (let n = 0; n < 40 && !fine; n++) {
    const vc = v - w * R;
    let a, al, f, regime, dir = 0;
    if (Math.abs(vc) <= 1e-12 * (1 + Math.abs(v) + Math.abs(w * R))) {
      w = v / R;
      if (puroOk) { a = Gs / (1 + k); al = a / R; f = fPuro; regime = 'rotola senza strisciare'; }
      else { dir = sgn(Gs) || 1; f = -dir * p.mu_d * N; a = Gs + f / m; al = -f * R / I; regime = 'rotola strisciando'; }
    } else { dir = sgn(vc); f = -dir * p.mu_d * N; a = Gs + f / m; al = -f * R / I; regime = 'rotola strisciando'; }
    // fermo su un piano orizzontale
    if (!dir && a === 0 && Math.abs(v) <= tolV(p.v0)) {
      segs.push({ t0: t, t1: Infinity, s, v: 0, w: 0, phi, a: 0, al: 0, f: 0, regime: 'fermo', Ed, statico: true });
      fine = 'fermo'; break;
    }
    const dvc = a - al * R, vcc = v - w * R;
    const tPuroEv = dir && vcc * dvc < 0 ? -vcc / dvc : Infinity;
    const tFondo = primoZero(s - L, v, a / 2), tCima = primoZero(s, v, a / 2);
    if ((s >= L && (v > 0 || (v === 0 && a > 0))) || (s <= 0 && (v < 0 || (v === 0 && a < 0)))) { fine = s >= L ? 'fondo' : 'cima'; break; }
    const tau = Math.min(tPuroEv, tFondo, tCima, TMAX - t);
    segs.push({ t0: t, t1: t + tau, s, v, w, phi, a, al, f, regime, dir, Ed });
    // energia dissipata strisciando: ∫ μd·N·|vc| dt, con vc lineare che non cambia segno nel tratto
    if (dir) Ed += p.mu_d * N * Math.abs(vcc * tau + 0.5 * dvc * tau * tau);
    s += v * tau + 0.5 * a * tau * tau; phi += w * tau + 0.5 * al * tau * tau; v += a * tau; w += al * tau; t += tau;
    if (tau === tPuroEv) { w = v / R; if (tPuro === null && puroOk) { tPuro = t; eventi.push({ t, testo: 'comincia a rotolare senza strisciare' }); } }
    else if (tau === tFondo) { s = L; fine = 'fondo'; }
    else if (tau === tCima) { s = 0; fine = 'cima'; }
    else if (t >= TMAX) fine = 'tempo';
  }
  if (!fine) fine = 'tempo';
  if (!segs.length) segs.push({ t0: 0, t1: Infinity, s, v, w, phi, a: 0, al: 0, f: 0, regime: 'fermo', Ed: 0, statico: true });
  const tFine = fine === 'fermo' ? segs[segs.length - 1].t0 : t;
  if (fine === 'fondo') eventi.push({ t: tFine, testo: 'arriva in fondo' });
  if (fine === 'cima') eventi.push({ t: tFine, testo: 'esce dalla cima' });
  const T = durata(fine, tFine);

  const stato = t => {
    const sg = trovaTratto(segs, t), tau = Math.min(t, sg.t1 === Infinity ? t : sg.t1) - sg.t0;
    const ss = sg.s + sg.v * tau + 0.5 * sg.a * tau * tau, vv = sg.v + sg.a * tau, ww = sg.w + sg.al * tau;
    const ph = sg.phi + sg.w * tau + 0.5 * sg.al * tau * tau;
    const contatto = punto(G, vis(G, ss, 2 * R), 0), centro = punto(G, vis(G, ss, 2 * R), R), vc = vv - ww * R;
    const forze = [{ tipo: 'P', corpo: 'corpo', F: [0, -m * g], da: centro }, { tipo: 'N', corpo: 'corpo', F: perp(G, N), da: contatto }];
    if (Math.abs(sg.f) > 1e-12 * m * g) forze.push({ tipo: 'f', corpo: 'corpo', F: lungo(G, sg.f), da: contatto, statico: !sg.dir });
    const Ed1 = sg.Ed + (sg.dir ? p.mu_d * N * Math.abs((sg.v - sg.w * R) * tau + 0.5 * (sg.a - sg.al * R) * tau * tau) : 0);
    return {
      t, regime: sg.regime, corpi: { corpo: { s: ss, centro, contatto, R, phi: ph } },
      forze, cin: [{ tipo: 'v', corpo: 'corpo', V: lungo(G, vv), da: centro }, { tipo: 'a', corpo: 'corpo', V: lungo(G, sg.a), da: centro }],
      val: { s: ss, v: vv, a: sg.a, omega: ww, alpha: sg.al, f: sg.f, vc, N },
      E: { K: 0.5 * m * vv * vv, Krot: 0.5 * I * ww * ww, Ug: m * g * ((L - ss) * sn + R * c), Ed: Ed1 },
    };
  };
  const fin = stato(tFine), primo = segs[0];
  const strisciato = segs.some(x => x.dir), rotolato = segs.some(x => x.regime === 'rotola senza strisciare');
  const riep = {
    regime: primo.statico ? 'resta fermo' : strisciato && rotolato ? 'striscia e poi rotola senza strisciare' : strisciato ? 'rotola strisciando' : 'rotola senza strisciare',
    I, a: primo.a, alpha_ang: primo.al, f: Math.abs(primo.f), mu_s_min: G.sn / G.c * k / (1 + k),
    t_fine: tFine, v_fine: Math.abs(fin.val.v), omega_fine: Math.abs(fin.val.omega),
    K_tr: fin.E.K, K_rot: fin.E.Krot, t_puro: tPuro, E_diss: fin.E.Ed,
  };
  if (G.c < 1e-12) riep.mu_s_min = null;   // piano verticale: nessun attrito possibile
  const avvisi = fine === 'tempo' ? [`Scena fermata dopo ${TMAX} s.`] : [];
  return { T, eventi, stato, riep, avvisi, geo: { G, tipo: 'rotola', R, corpo: p.corpo, rInt: p.r_int, k } };
}

// ================================================================ DUE BLOCCHI COLLEGATI
export function simDueBlocchi(p) { return p.config === 'sul_piano' ? simSulPiano(p) : simAppeso(p); }

// ---- blocco 1 sul piano, blocco 2 appeso oltre la carrucola in cima. q = [s1, q2, xp]: s1 lungo il piano (in giù),
// q2 = di quanto è salito il blocco 2, xp = di quanto è girato il bordo della carrucola. Fune tesa: v1 = v2 = vp.
function simAppeso(p) {
  const G = geoPiano(p), { c, sn } = G, g = p.g, L = p.L, m1 = p.m1, m2 = p.m2, Mc = p.M;
  const N1 = m1 * g * c, Meff = m1 + m2 + Mc / 2, Fd = m1 * g * sn - m2 * g;
  // disegno: lato dei blocchi, raggio e centro della carrucola (sopra lo spigolo in cima), fune del blocco appeso
  const b = Math.min(0.12 * L, 0.5), rp = b / 2, C = [-0.15 * b, G.H + 0.55 * b], l2 = 0.4 * L + b;
  const segs = [], eventi = [];
  let t = 0, q = [p.s0, 0, 0], v = [p.v0, p.v0, p.v0], tesa = true, Ed = 0, fine = null;
  // i limiti: il blocco 1 in fondo o alla carrucola, il blocco 2 alla carrucola
  const s1min = b / 2 + 0.01 * L, q2max = l2 - b / 2 - rp - 0.01 * L;
  if (p.s0 < s1min) q[0] = s1min;
  const S0 = q[0];
  for (let n = 0; n < 80 && !fine; n++) {
    let a, T1 = 0, T2 = 0, f = 0, regime;
    if (tesa) {
      let dir;
      if (Math.abs(v[0]) <= tolV(p.v0)) {
        v = [0, 0, 0];
        if (Math.abs(Fd) <= p.mu_s * N1 * (1 + 1e-12) + 1e-15) {
          segs.push({ t0: t, t1: Infinity, q: q.slice(), v: [0, 0, 0], a: [0, 0, 0], T1: m2 * g, T2: m2 * g, f: -Fd, statico: true, regime: 'fermi', tesa, Ed });
          fine = 'fermo'; break;
        }
        dir = sgn(Fd);
      } else dir = sgn(v[0]);
      f = -dir * p.mu_d * N1;
      const aa = (Fd + f) / Meff;
      T2 = m2 * (g + aa); T1 = T2 + Mc / 2 * aa;
      if (T2 < -1e-12 * m2 * g || T1 < -1e-12 * m2 * g) { tesa = false; eventi.push({ t, testo: 'la fune si allenta' }); continue; }
      a = [aa, aa, aa]; regime = dir > 0 ? 'il blocco 1 scende' : 'il blocco 1 sale';
    } else {
      // fune allentata: il blocco 1 da solo sul piano, il blocco 2 in volo libero, la carrucola gira libera
      let a1, dir1 = sgn(v[0]);
      if (!dir1) {
        if (Math.abs(m1 * g * sn) <= p.mu_s * N1 * (1 + 1e-12)) { a1 = 0; f = -m1 * g * sn; }
        else { dir1 = 1; f = -p.mu_d * N1; a1 = g * sn + f / m1; }
      } else { f = -dir1 * p.mu_d * N1; a1 = g * sn + f / m1; }
      a = [a1, -g, 0]; regime = 'fune allentata';
    }
    // gli eventi del tratto
    const ev = [];
    ev.push([primoZero(q[0] - L, v[0], a[0] / 2), 'fondo1']);
    ev.push([primoZero(q[0] - s1min, v[0], a[0] / 2), 'carrucola1']);
    ev.push([primoZero(q[1] - q2max, v[1], a[1] / 2), 'carrucola2']);
    if (v[0] !== 0 && a[0] * v[0] < 0) ev.push([-v[0] / a[0], 'stop']);
    // la fune torna tesa quando quello che è salito il blocco 2 torna uguale a quello che è sceso il blocco 1
    // (con la fune tesa vale sempre q2 = s1 − S0)
    if (!tesa) ev.push([primoZero(q[1] - (q[0] - S0), v[1] - v[0], (a[1] - a[0]) / 2), 'tesa']);
    ev.push([TMAX - t, 'tempo']);
    const [tau, quale] = ev.reduce((x, y) => (y[0] < x[0] ? y : x));
    segs.push({ t0: t, t1: t + tau, q: q.slice(), v: v.slice(), a: a.slice(), T1, T2, f, regime, tesa, Ed });
    // attrito sul blocco 1: nel tratto non cambia verso (da fermo è statico e non lavora: spostamento nullo)
    Ed += Math.abs(f) * Math.abs(v[0] * tau + 0.5 * a[0] * tau * tau);
    q = q.map((x, i) => x + v[i] * tau + 0.5 * a[i] * tau * tau); v = v.map((x, i) => x + a[i] * tau); t += tau;
    if (quale === 'stop') { v[0] = 0; if (tesa) v = [0, 0, 0]; eventi.push({ t, testo: 'il blocco 1 si ferma' }); }
    else if (quale === 'tesa') {
      // strappo anelastico: blocchi e carrucola prendono la stessa velocità (si conserva la «quantità di moto» lungo la fune)
      const u = (m1 * v[0] + m2 * v[1] + Mc / 2 * v[2]) / Meff;
      Ed += 0.5 * (m1 * v[0] ** 2 + m2 * v[1] ** 2 + Mc / 2 * v[2] ** 2) - 0.5 * Meff * u * u;
      v = [u, u, u]; tesa = true; eventi.push({ t, testo: 'la fune torna tesa (strappo)' });
    } else if (quale === 'tempo') fine = 'tempo';
    else fine = quale;
  }
  if (!fine) fine = 'tempo';
  if (!segs.length) segs.push({ t0: 0, t1: Infinity, q: q.slice(), v: [0, 0, 0], a: [0, 0, 0], T1: m2 * g, T2: m2 * g, f: 0, statico: true, regime: 'fermi', tesa: true, Ed: 0 });
  const tFine = fine === 'fermo' ? segs[segs.length - 1].t0 : t;
  const testi = { fondo1: 'il blocco 1 arriva in fondo', carrucola1: 'il blocco 1 arriva alla carrucola', carrucola2: 'il blocco 2 arriva alla carrucola' };
  if (testi[fine]) eventi.push({ t: tFine, testo: testi[fine] });
  const T = durata(fine === 'fermo' ? 'fermo' : 'altro', tFine);
  const y2_0 = C[1] - l2;                                   // altezza iniziale del centro del blocco 2

  const stato = t => {
    const sg = trovaTratto(segs, t), tau = Math.min(t, sg.t1 === Infinity ? t : sg.t1) - sg.t0;
    const Q = sg.q.map((x, i) => x + sg.v[i] * tau + 0.5 * sg.a[i] * tau * tau), V = sg.v.map((x, i) => x + sg.a[i] * tau);
    const c1 = punto(G, vis(G, Q[0], b), b / 2), c2 = [C[0] - rp, y2_0 + Q[1]];
    const verso = punto(G, 0, b / 2);   // la fune del blocco 1 va verso la carrucola, parallela al piano
    const dirF = [verso[0] - c1[0], verso[1] - c1[1]], nn = Math.hypot(...dirF) || 1;
    const forze = [
      { tipo: 'P', corpo: 'b1', F: [0, -m1 * g], da: c1 }, { tipo: 'N', corpo: 'b1', F: perp(G, N1), da: c1 },
      { tipo: 'P', corpo: 'b2', F: [0, -m2 * g], da: c2 },
    ];
    if (sg.tesa && sg.T1 > 0) forze.push({ tipo: 'T', corpo: 'b1', F: [sg.T1 * dirF[0] / nn, sg.T1 * dirF[1] / nn], da: c1 });
    if (sg.tesa && sg.T2 > 0) forze.push({ tipo: 'T', corpo: 'b2', F: [0, sg.T2], da: c2 });
    if (Math.abs(sg.f) > 1e-12) forze.push({ tipo: 'f', corpo: 'b1', F: lungo(G, sg.f), da: c1, statico: !!sg.statico || !sg.v[0] && !sg.a[0] });
    const Ed1 = sg.Ed + Math.abs(sg.f) * Math.abs(Q[0] - sg.q[0]);
    return {
      t, regime: sg.regime, corpi: { b1: { s: Q[0], centro: c1, b }, b2: { centro: c2, b }, carrucola: { centro: C, r: rp, ang: Q[2] / rp } },
      forze, cin: [{ tipo: 'v', corpo: 'b1', V: lungo(G, V[0]), da: c1 }, { tipo: 'a', corpo: 'b1', V: lungo(G, sg.a[0]), da: c1 },
        { tipo: 'v', corpo: 'b2', V: [0, V[1]], da: c2 }, { tipo: 'a', corpo: 'b2', V: [0, sg.a[1]], da: c2 }],
      val: { s: Q[0], v: V[0], a: sg.a[0], T: sg.tesa ? sg.T2 : 0, T1: sg.tesa ? sg.T1 : 0, f: sg.f },
      E: { K: 0.5 * m1 * V[0] ** 2 + 0.5 * m2 * V[1] ** 2, Krot: 0.25 * Mc * V[2] ** 2, Ug: m1 * g * (L - Q[0]) * sn + m2 * g * (y2_0 + Q[1]), Ed: Ed1 },
    };
  };
  const primo = segs[0], fin = stato(tFine);
  const riep = {
    regime: primo.statico ? 'restano fermi' : segs.some(x => !x.tesa) ? 'la fune si allenta' : primo.a[0] > 0 ? 'il blocco 1 scende e il blocco 2 sale' : 'il blocco 1 sale e il blocco 2 scende',
    a: primo.a[0], T1: primo.T1, T2: primo.T2, f: Math.abs(primo.f), t_fine: tFine, v_fine: Math.abs(fin.val.v), E_diss: fin.E.Ed,
  };
  return { T, eventi, stato, riep, avvisi: fine === 'tempo' ? [`Scena fermata dopo ${TMAX} s.`] : [], geo: { G, tipo: 'appeso', b, rp, C, l2, y2_0, s1min } };
}

// ---- due blocchi sul piano: 1 sopra (s1), 2 sotto (s2), legati da una fune; d = distanza tra i centri con la fune tesa
function simSulPiano(p) {
  const G = geoPiano(p), { c, sn } = G, g = p.g, L = p.L, m1 = p.m1, m2 = p.m2;
  const N1 = m1 * g * c, N2 = m2 * g * c, b = Math.min(0.1 * L, 0.5 * p.d, 0.5);
  const segs = [], eventi = [];
  let t = 0, q = [p.s0, p.s0 + p.d], v = [p.v0, p.v0], tesa = true, Ed = 0, fine = null;
  const solo = (m, N, ms, md, vi) => {     // un blocco da solo: accelerazione e attrito
    if (Math.abs(vi) <= 1e-12) {
      if (Math.abs(m * g * sn) <= ms * N * (1 + 1e-12) + 1e-15) return { a: 0, f: -m * g * sn, fermo: true };
      return { a: g * sn - md * N / m, f: -md * N };
    }
    const f = -sgn(vi) * md * N;
    return { a: g * sn + f / m, f };
  };
  for (let n = 0; n < 80 && !fine; n++) {
    let a, f1, f2, T = 0, regime, statico = false;
    if (tesa) {
      if (Math.abs(v[0]) <= tolV(p.v0)) {
        v = [0, 0];
        // fermi se esiste una tensione T ≥ 0 che lascia a tutti e due un attrito statico entro μs·N
        const Tmin = Math.max(0, m2 * g * sn - p.mu_s2 * N2), Tmax = p.mu_s * N1 - m1 * g * sn;
        if (Tmin <= Tmax + 1e-12 * (m1 + m2) * g) {
          segs.push({ t0: t, t1: Infinity, q: q.slice(), v: [0, 0], a: [0, 0], T: Tmin, f1: -(m1 * g * sn + Tmin), f2: -(m2 * g * sn - Tmin), statico: true, regime: 'fermi', tesa, Ed, Tmax });
          fine = 'fermo'; break;
        }
      }
      const dir = sgn(v[0]) || 1;
      f1 = -dir * p.mu_d * N1; f2 = -dir * p.mu_d2 * N2;
      const aa = g * sn + (f1 + f2) / (m1 + m2);
      T = m2 * g * sn + f2 - m2 * aa;                      // dal blocco 2: m2·a = m2·g·sinθ − T + f2
      if (T < -1e-12 * (m1 + m2) * g) { tesa = false; eventi.push({ t, testo: 'la fune si allenta' }); continue; }
      a = [aa, aa]; regime = dir > 0 ? 'scendono insieme' : 'salgono insieme';
    } else {
      const x1 = solo(m1, N1, p.mu_s, p.mu_d, v[0]), x2 = solo(m2, N2, p.mu_s2, p.mu_d2, v[1]);
      a = [x1.a, x2.a]; f1 = x1.f; f2 = x2.f; regime = 'fune allentata'; statico = x1.fermo && x2.fermo;
      if (statico) {
        segs.push({ t0: t, t1: Infinity, q: q.slice(), v: [0, 0], a: [0, 0], T: 0, f1, f2, statico: true, regime: 'fermi (fune allentata)', tesa, Ed });
        fine = 'fermo'; break;
      }
    }
    const ev = [[primoZero(q[0], v[0], a[0] / 2), 'cima'], [primoZero(q[1] - L, v[1], a[1] / 2), 'fondo'], [TMAX - t, 'tempo']];
    for (let i = 0; i < 2; i++) if (v[i] !== 0 && a[i] * v[i] < 0) ev.push([-v[i] / a[i], 'stop' + i]);
    if (!tesa) {
      ev.push([primoZero(q[1] - q[0] - b, v[1] - v[0], (a[1] - a[0]) / 2), 'contatto']);
      ev.push([primoZero(q[1] - q[0] - p.d, v[1] - v[0], (a[1] - a[0]) / 2), 'tesa']);
    }
    const [tau, quale] = ev.reduce((x, y) => (y[0] < x[0] ? y : x));
    segs.push({ t0: t, t1: t + tau, q: q.slice(), v: v.slice(), a: a.slice(), T, f1, f2, regime, tesa, Ed });
    for (let i = 0; i < 2; i++) Ed += Math.abs(i ? f2 : f1) * (v[i] || a[i] ? Math.abs(v[i] * tau + 0.5 * a[i] * tau * tau) : 0);
    q = q.map((x, i) => x + v[i] * tau + 0.5 * a[i] * tau * tau); v = v.map((x, i) => x + a[i] * tau); t += tau;
    if (quale.startsWith('stop')) { const i = +quale[4]; v[i] = 0; if (tesa) v = [0, 0]; eventi.push({ t, testo: tesa ? 'si fermano' : `il blocco ${i + 1} si ferma` }); }
    else if (quale === 'tesa') {
      const u = (m1 * v[0] + m2 * v[1]) / (m1 + m2);
      Ed += 0.5 * (m1 * v[0] ** 2 + m2 * v[1] ** 2) - 0.5 * (m1 + m2) * u * u;
      v = [u, u]; tesa = true; eventi.push({ t, testo: 'la fune torna tesa (strappo)' });
    } else if (quale === 'contatto') fine = 'contatto';
    else fine = quale;
  }
  if (!fine) fine = 'tempo';
  if (!segs.length) segs.push({ t0: 0, t1: Infinity, q: q.slice(), v: [0, 0], a: [0, 0], T: 0, f1: 0, f2: 0, statico: true, regime: 'fermi', tesa: true, Ed: 0 });
  const tFine = fine === 'fermo' ? segs[segs.length - 1].t0 : t;
  const testi = { fondo: 'il blocco 2 arriva in fondo', cima: 'il blocco 1 esce dalla cima', contatto: 'il blocco 1 raggiunge il blocco 2: da qui servirebbero i blocchi a contatto' };
  if (testi[fine]) eventi.push({ t: tFine, testo: testi[fine] });
  const T = durata(fine === 'fermo' ? 'fermo' : 'altro', tFine);

  const stato = t => {
    const sg = trovaTratto(segs, t), tau = Math.min(t, sg.t1 === Infinity ? t : sg.t1) - sg.t0;
    const Q = sg.q.map((x, i) => x + sg.v[i] * tau + 0.5 * sg.a[i] * tau * tau), V = sg.v.map((x, i) => x + sg.a[i] * tau);
    const c1 = punto(G, vis(G, Q[0], b), b / 2), c2 = punto(G, vis(G, Q[1], b), b / 2);
    const forze = [
      { tipo: 'P', corpo: 'b1', F: [0, -m1 * g], da: c1 }, { tipo: 'N', corpo: 'b1', F: perp(G, N1), da: c1 },
      { tipo: 'P', corpo: 'b2', F: [0, -m2 * g], da: c2 }, { tipo: 'N', corpo: 'b2', F: perp(G, N2), da: c2 },
    ];
    if (sg.tesa && sg.T > 0) forze.push({ tipo: 'T', corpo: 'b1', F: lungo(G, sg.T), da: c1 }, { tipo: 'T', corpo: 'b2', F: lungo(G, -sg.T), da: c2 });
    if (Math.abs(sg.f1) > 1e-12) forze.push({ tipo: 'f', corpo: 'b1', F: lungo(G, sg.f1), da: c1, statico: !!sg.statico });
    if (Math.abs(sg.f2) > 1e-12) forze.push({ tipo: 'f', corpo: 'b2', F: lungo(G, sg.f2), da: c2, statico: !!sg.statico });
    const Ed1 = sg.Ed + (sg.statico ? 0 : Math.abs(sg.f1) * Math.abs(Q[0] - sg.q[0]) + Math.abs(sg.f2) * Math.abs(Q[1] - sg.q[1]));
    return {
      t, regime: sg.regime, corpi: { b1: { s: Q[0], centro: c1, b }, b2: { s: Q[1], centro: c2, b } },
      forze, cin: [{ tipo: 'v', corpo: 'b1', V: lungo(G, V[0]), da: c1 }, { tipo: 'v', corpo: 'b2', V: lungo(G, V[1]), da: c2 },
        { tipo: 'a', corpo: 'b1', V: lungo(G, sg.a[0]), da: c1 }, { tipo: 'a', corpo: 'b2', V: lungo(G, sg.a[1]), da: c2 }],
      val: { s: Q[0], v: V[0], a: sg.a[0], T: sg.tesa ? sg.T : 0, f: sg.f1 },
      E: { K: 0.5 * m1 * V[0] ** 2 + 0.5 * m2 * V[1] ** 2, Ug: m1 * g * (L - Q[0]) * sn + m2 * g * (L - Q[1]) * sn, Ed: Ed1 },
    };
  };
  const primo = segs[0], fin = stato(tFine);
  const riep = {
    regime: primo.statico ? 'restano fermi' : segs.some(x => !x.tesa) ? 'la fune si allenta' : primo.a[0] > 0 ? 'scendono insieme' : 'salgono insieme',
    a: primo.a[0], T1: primo.T, T2: primo.T, f: Math.abs(primo.f1), t_fine: tFine, v_fine: Math.abs(fin.val.v), E_diss: fin.E.Ed,
  };
  const avvisi = primo.statico && primo.Tmax > primo.T + 1e-9 ? ['Da fermi la tensione non è determinata dalla statica: l\'app mostra quella minima.'] : [];
  if (fine === 'tempo') avvisi.push(`Scena fermata dopo ${TMAX} s.`);
  return { T, eventi, stato, riep, avvisi, geo: { G, tipo: 'sul_piano', b } };
}

// ================================================================ la scena
export function simula(p, variante) {
  if (variante === 'rotolamento') return simRotola(p);
  if (variante === 'due_blocchi') return simDueBlocchi(p);
  return simBlocco(p, variante === 'fune');
}

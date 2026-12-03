// ============ LABORATORIO FISICA: INDUZIONE ELETTROMAGNETICA (fase 5) ============
// Barra che scorre sui binari (lanciata o trainata da una forza costante), spira rettangolare che attraversa una zona di
// campo B (a velocità costante o libera, frenata dalla corrente indotta), alternatore e dinamo. Tutte con le soluzioni
// esatte: f.e.m. = −dΦ/dt (Faraday), verso della corrente dalla legge di Lenz, autoinduzione trascurata.
// Convenzioni: B > 0 esce dal foglio (verso +z); il flusso si calcola con la normale +z, quindi una f.e.m. (o una
// corrente) positiva gira in senso antiorario per chi guarda il foglio.
import { fmt } from '../unita.js';
import { deg } from '../motore.js';

const PI = Math.PI;
const verso = x => (x > 0 ? 'antiorario' : x < 0 ? 'orario' : '—');

// ================================================================ BARRA SUI BINARI
// due binari paralleli a distanza L (lungo y), chiusi da una resistenza R in x = 0; la barra (massa m) è in x e si
// muove lungo x. Φ = B·L·x, f.e.m. = −B L v, I = f.e.m./R, forza frenante −B²L²v/R. Con k = B²L²/R e τ = m/k:
// v(t) = v_lim + (v0 − v_lim) e^(−t/τ), v_lim = F/k (lanciata: F = 0)
export function simBarra(p, variante) {
  const { B, L, R, m, x0 } = p, trainata = variante === 'trainata', F = trainata ? p.F : 0, v0 = p.v0;
  const k = B * B * L * L / R, tau = k > 0 ? m / k : Infinity, vlim = k > 0 ? F / k : NaN;
  const T = Number.isFinite(tau) ? 5 * tau : 3;
  const moto = Number.isFinite(tau)
    ? t => { const e = Math.exp(-t / tau); return [x0 + vlim * t + (v0 - vlim) * tau * (1 - e), vlim + (v0 - vlim) * e]; }
    : t => [x0 + v0 * t + F * t * t / (2 * m), v0 + F / m * t];
  const K0 = 0.5 * m * v0 * v0;
  const stato = t => {
    const tt = Math.min(Math.max(t, 0), T), [x, v] = moto(tt), fem = -B * L * v, I = fem / R, K = 0.5 * m * v * v, W = F * (x - x0);
    return {
      t, corpi: { barra: { centro: [x, 0], x } },
      forze: [...(k * v ? [{ tipo: 'FB', corpo: 'barra', F: [-k * v, 0], da: [x, 0] }] : []), ...(F ? [{ tipo: 'F', corpo: 'barra', F: [F, 0], da: [x, 0] }] : [])],
      cin: v ? [{ tipo: 'v', corpo: 'barra', V: [v, 0], da: [x, 0] }] : [],
      val: { x, v, fem, I, F_B: Math.abs(k * v), P: I * I * R, Phi: B * L * x },
      // l'energia dissipata nella resistenza è quella che manca: W + K0 − K (le prove la confrontano con ∫ I²R dt)
      E: { K, Ed: W + K0 - K, ...(trainata ? { W } : {}) },
      regime: !v ? 'ferma' : `corrente in senso ${verso(fem)} (vista dall'alto)`,
    };
  };
  const riep = trainata
    ? { tau, v_lim: vlim, fem_lim: Math.abs(B * L * vlim), I_lim: Math.abs(B * L * vlim / R), P_lim: F * vlim, fem0: Math.abs(B * L * v0), verso: verso(-B * L * (Number.isFinite(vlim) ? vlim : v0)) }
    : { tau, fem0: Math.abs(B * L * v0), I0: Math.abs(B * L * v0 / R), F0: k * Math.abs(v0), x_tot: Number.isFinite(tau) ? v0 * tau : NaN, Q_tot: Number.isFinite(tau) ? Math.abs(B * L * v0 * tau / R) : NaN, E_diss: Number.isFinite(tau) ? K0 : NaN, verso: verso(-B * L * v0) };
  const avvisi = k > 0 ? [] : ['Senza campo (B = 0) non c\'è induzione: nessuna corrente e nessuna forza frenante.'];
  const eventi = Number.isFinite(tau) ? [{ t: tau, testo: trainata ? 't = τ: la velocità ha fatto il 63 % del cammino verso v_lim' : 't = τ: la velocità è il 37 % di v0' }] : [];
  const xs = [0, 0.25, 0.5, 0.75, 1].map(f => moto(f * T)[0]), xmax = Math.max(...xs);
  // se la barra va lontano (più di 4,5 L oltre la partenza) la vista la segue da x0 + 3,5 L in poi
  const xcam = xmax > x0 + 4.5 * L ? x0 + 3.5 * L : Infinity;
  return { T, eventi, stato, riep, avvisi, geo: { tipo: 'binari', L, B, x0, xmin: Math.min(...xs), xmax, xcam, trainata } };
}

// ================================================================ SPIRA CHE ATTRAVERSA UNA ZONA DI CAMPO
// spira rettangolare: lato a lungo x (il moto), lato b lungo y, resistenza R; il lato dietro è in x (davanti in x + a).
// Il campo B c'è solo per 0 ≤ x ≤ D. Φ = B b · (parte della spira nel campo); dΦ/dt = B b c v con c = +1 mentre entra
// (solo il lato davanti nel campo), −1 mentre esce, 0 se è tutta dentro o tutta fuori
const dentro = (s, D) => (s >= 0 && s <= D ? 1 : 0);
export const sovrapposizione = (x, a, D) => Math.max(0, Math.min(x + a, D) - Math.max(x, 0));
export function simSpiraCampo(p, variante) {
  const { a, b, R, B, D, x0 } = p, libera = variante === 'libera', avvisi = [];
  const Bb = B * b, k2 = Bb * Bb / R;
  // i punti in cui cambia c (un lato entra o esce dal campo), dopo la posizione iniziale; la fine: il lato dietro oltre D
  const xfin = D + 0.3 * a;
  const bp = [...new Set([-a, D - a, 0, D])].filter(x => x > x0).sort((u, w) => u - w);
  const c = x => dentro(x + a, D) - dentro(x, D);
  // i tratti del moto: { t0, t1, x0, x1, v0, frena }
  const tratti = [];
  let t = 0, x = x0, v = libera ? p.v0 : p.v, fermata = null;
  const tauL = libera && k2 > 0 ? p.m / k2 : Infinity;
  for (const xn of [...bp, xfin].filter(z => z > x0)) {
    if (!(v > 0)) break;
    const xm = (x + xn) / 2, frena = libera && c(xm) !== 0 && Number.isFinite(tauL);
    if (frena && v * tauL <= xn - x) {
      // si ferma prima del punto successivo (asintoticamente): x_stop = x + v τ
      tratti.push({ t0: t, t1: t + 7 * tauL, x0: x, x1: x + v * tauL, v0: v, frena: true });
      fermata = x + v * tauL; t += 7 * tauL; v = 0;
      break;
    }
    const dt = frena ? -tauL * Math.log(1 - (xn - x) / (v * tauL)) : (xn - x) / v;
    tratti.push({ t0: t, t1: t + dt, x0: x, x1: xn, v0: v, frena });
    t += dt; if (frena) v -= (xn - x) / tauL; x = xn;
  }
  const T = tratti.length ? t : 1;
  const posVel = tt => {
    const s = tratti.find(z => tt <= z.t1) || tratti[tratti.length - 1];
    if (!s) return [x0, 0];
    const tau = tt - s.t0;
    if (s.frena) { const e = Math.exp(-tau / tauL); return [s.x0 + s.v0 * tauL * (1 - e), s.v0 * e]; }
    return [s.x0 + s.v0 * tau, s.v0];
  };
  // energia dissipata fino a t: libera = K0 − K; costante = (Bbv)²/R per il tempo passato con c ≠ 0
  const dissCost = tt => tratti.reduce((acc, s) => acc + (c((s.x0 + s.x1) / 2) !== 0 ? k2 * s.v0 * s.v0 * Math.max(0, Math.min(tt, s.t1) - s.t0) : 0), 0);
  const stato = tt0 => {
    const tt = Math.min(Math.max(tt0, 0), T), [xb, vv] = posVel(tt), cc = c(xb), Phi = Bb * sovrapposizione(xb, a, D);
    const fem = -Bb * cc * vv, I = fem / R, FB = -k2 * cc * cc * vv;
    const lato = cc > 0 ? xb + a : xb;
    const forze = [];
    if (FB) forze.push({ tipo: 'FB', corpo: 'spira', F: [FB, 0], da: [lato, 0] });
    if (!libera && FB) forze.push({ tipo: 'F', corpo: 'spira', F: [-FB, 0], da: [xb + a / 2, 0] });
    const Ed = libera ? 0.5 * p.m * (p.v0 * p.v0 - vv * vv) : dissCost(tt);
    return {
      t: tt0, corpi: { spira: { centro: [xb + a / 2, 0], x: xb } }, forze,
      cin: vv ? [{ tipo: 'v', corpo: 'spira', V: [vv, 0], da: [xb + a / 2, 0] }] : [],
      val: { x: xb, v: vv, Phi, fem, I, F_B: Math.abs(FB) },
      E: libera ? { K: 0.5 * p.m * vv * vv, Ed } : { W: Ed, Ed },
      regime: cc > 0 ? `entra nel campo: corrente in senso ${verso(fem)}` : cc < 0 ? `esce dal campo: corrente in senso ${verso(fem)}` : Phi ? 'tutta nel campo: il flusso non cambia, nessuna corrente' : 'fuori dal campo: nessuna corrente',
    };
  };
  const s = Math.min(a, D), PhiMax = Math.abs(Bb) * s;
  let riep;
  if (libera) {
    const fine = posVel(T), vIn = tratti.find(z => Math.abs(z.x1 - Math.min(0, D - a)) < 1e-12 * (a + D) && z.frena);
    riep = {
      tau: tauL, v_dentro: vIn && !fermata ? vIn.v0 - (vIn.x1 - vIn.x0) / tauL : NaN, v_fin: fermata != null ? 0 : fine[1], E_diss: 0.5 * p.m * (p.v0 ** 2 - (fermata != null ? 0 : fine[1] ** 2)),
      Phi_max: PhiMax, x_stop: fermata ?? NaN,
      esito: fermata != null ? `si ferma con il lato dietro in x = ${fmt(fermata, 'm')}: tutta l'energia cinetica è dissipata` : 'attraversa tutta la zona del campo, più lenta',
    };
  } else {
    const fem = Math.abs(Bb * p.v);
    riep = { fem, I: fem / R, F: k2 * p.v, Phi_max: PhiMax, t_var: s / p.v, E_diss: 2 * k2 * p.v * p.v * s / p.v, Q: PhiMax / R, verso: `entrando ${verso(-Bb)}, uscendo ${verso(Bb)}` };
  }
  // i nomi dei passaggi: il lato davanti entra (x = −a) ed esce (x = D − a), il lato dietro entra (x = 0) ed esce (x = D)
  const nomi = new Map([[-a, 'il lato davanti entra nel campo'], [0, a < D ? 'la spira è tutta nel campo' : 'il lato dietro entra nel campo'], [D - a, 'il lato davanti esce dal campo'], [D, 'la spira è uscita dal campo']]);
  const eventi = tratti.filter(z => bp.includes(z.x1) && !(fermata != null && z === tratti[tratti.length - 1])).map(z => ({ t: z.t1, testo: nomi.get(z.x1) || '' }));
  if (fermata != null) avvisi.push('La spira si ferma dentro la zona di transizione: la velocità cala in modo esponenziale e la posizione tende a un limite.');
  if (k2 === 0) avvisi.push('Senza campo (B = 0) non c\'è induzione.');
  const xs = tratti.length ? [tratti[0].x0, ...tratti.map(z => z.x1)] : [x0];
  return { T, eventi, stato, riep, avvisi, geo: { tipo: 'spira_campo', a, b, D, B, xmin: Math.min(...xs), xmax: Math.max(...xs) + a, libera } };
}

// ================================================================ ALTERNATORE E DINAMO
// una bobina di N spire rettangolari (lato a perpendicolare all'asse, lato b lungo l'asse z) ruota con velocità
// angolare ω in un campo B uniforme lungo x. θ = ωt è l'angolo tra la normale n e B (a t = 0 il flusso è massimo).
// Φ = N B A cos θ, f.e.m. = N B A ω sin θ; con il commutatore (dinamo) la corrente esterna non cambia verso.
// Sui due lati paralleli all'asse le forze magnetiche fanno una coppia che si oppone alla rotazione (Lenz):
// il motore che fa girare la bobina deve dare τ = P/ω
export function simAlternatore(p, variante) {
  const { N, a, b, B, omega: w, R } = p, dinamo = variante === 'dinamo', A = a * b, NBA = N * B * A, Em = NBA * w;
  const T = 3 * 2 * PI / w;
  const stato = t => {
    const th = w * Math.min(Math.max(t, 0), T), fem = Em * Math.sin(th), Ic = fem / R, I = dinamo ? Math.abs(Ic) : Ic;
    const u = [-Math.sin(th), Math.cos(th)], r1 = [u[0] * a / 2, u[1] * a / 2], r2 = [-r1[0], -r1[1]], f = N * Ic * b * B;
    return {
      t, corpi: { spira: { centro: [0, 0], th, Ic } },
      // la corrente nel lato 1 va verso +z se Ic > 0: F = N I b ẑ × B x̂ = N I b B ŷ (lato 2 l'opposto)
      forze: f ? [{ tipo: 'FB', corpo: 'spira', F: [0, f], da: r1, ped: '1' }, { tipo: 'FB', corpo: 'spira', F: [0, -f], da: r2, ped: '2' }] : [],
      cin: [],
      val: { Phi: NBA * Math.cos(th), fem: dinamo ? Math.abs(fem) : fem, I, P: fem * fem / R, tau: fem * fem / (R * w), theta: deg(th) % 360 },
      E: {},
      regime: dinamo ? 'il commutatore inverte i collegamenti ogni mezzo giro: la corrente esterna ha sempre lo stesso verso' : 'la corrente cambia verso ogni mezzo giro (corrente alternata)',
    };
  };
  const riep = {
    A, Phi_max: Math.abs(NBA), fem_max: Math.abs(Em), I_max: Math.abs(Em / R), P_media: Em * Em / (2 * R), tau_max: Em * Em / (R * w), f: w / (2 * PI), T: 2 * PI / w,
    ...(dinamo ? { fem_media: 2 * Math.abs(Em) / PI, I_media: 2 * Math.abs(Em) / (PI * R) } : { fem_eff: Math.abs(Em) / Math.SQRT2, I_eff: Math.abs(Em) / (R * Math.SQRT2) }),
  };
  return { T, durata: 6, eventi: [], stato, riep, avvisi: [], geo: { tipo: 'alternatore', N, a, b, B, dinamo } };
}

// ============ LABORATORIO FISICA: MAGNETOSTATICA (fase 4) ============
// Fili rettilinei paralleli (B per sovrapposizione, forze tra i fili), forza tra due fili visti di lato, spira circolare
// (B esatto con gli integrali ellittici, anche fuori dall'asse), solenoide finito (superficie di corrente, forma
// chiusa), effetto Hall. Sono scene statiche (T = 0). Unità SI, μ0 CODATA 2022.
// Convenzioni: i fili sono perpendicolari al foglio, I > 0 esce dal foglio (verso +z); spira e solenoide hanno l'asse
// lungo x e si vedono in sezione (il piano del foglio contiene l'asse); B > 0 esce dal foglio.
import { COSTANTI, fmt } from '../unita.js';
import { unisci } from '../campi.js';
import { campoFili, campoSpira, spiraAsse, campoSolenoide, solenoideAsse } from '../campib.js';
import { statico, linspace, intervalloY } from './elettro.js';
import { deg } from '../motore.js';

const MU0 = COSTANTI.mu0, E = COSTANTI.e, PI = Math.PI;
const range = (ys, extra = []) => { const [lo, hi] = intervalloY(ys, extra); return { ymin: lo, ymax: hi }; };
const angolo = (x, y) => (Math.hypot(x, y) > 0 && Number.isFinite(x) && Number.isFinite(y) ? deg(Math.atan2(y, x)) : NaN);

// ================================================================ FILI PARALLELI
// p.fili: [{ I, x, y }]; sonda P in (xP, yP); L: il tratto di filo su cui si calcolano le forze
export function simFili(p) {
  const fili = p.fili.map(f => ({ I: f.I, x: f.x, y: f.y })), P = [p.xP, p.yP], L = p.L;
  const punti = [...fili.map(f => [f.x, f.y]), P];
  let scala = 0;
  for (let i = 0; i < punti.length; i++) for (let j = i + 1; j < punti.length; j++) scala = Math.max(scala, Math.hypot(punti[i][0] - punti[j][0], punti[i][1] - punti[j][1]));
  if (!(scala > 0)) scala = 0.1;
  const nome = i => 'filo ' + (i + 1), avvisi = [];
  // fili nello stesso punto: uno solo, con la somma delle correnti
  const sorg = unisci(fili.map(f => ({ q: f.I, x: f.x, y: f.y, z: 0 })), 1e-9 * scala).map(s => ({ I: s.q, p: [s.p[0], s.p[1]], membri: s.membri }));
  for (const s of sorg.filter(x => x.membri.length > 1)) avvisi.push(`I fili ${s.membri.map(i => i + 1).join(' e ')} sono nello stesso punto: li considero un filo solo con ${fmt(s.I, 'A')}; la forza tra loro non è definita.`);
  const rlim = 0.01 * scala, c = campoFili(sorg, ...P), vicino = c.rmin < rlim;
  if (vicino) avvisi.push(`La sonda P è troppo vicina al ${nome(sorg[c.imin].membri[0])}: il campo diverge, i valori in P non si calcolano.`);
  const B = vicino ? [NaN, NaN] : c.B, Bm = Math.hypot(...B);
  // le forze su un tratto L di ogni filo: una per ogni altro filo (nel diagramma) e la risultante.
  // F_i = μ0 I_i I_j L / (2π r²) · (r_j − r_i): attrattiva con le correnti nello stesso verso
  const forze = [], riep = {}, corpi = { P: { centro: P } };
  fili.forEach((fi, i) => {
    corpi['filo' + (i + 1)] = { centro: [fi.x, fi.y], I: fi.I };
    if (sorg.find(s => s.membri.includes(i)).membri.length > 1) { riep['F' + (i + 1)] = NaN; return; }
    let Fx = 0, Fy = 0, n = 0;
    fili.forEach((fj, j) => {
      if (j === i) return;
      const dx = fj.x - fi.x, dy = fj.y - fi.y, r2 = dx * dx + dy * dy;
      if (r2 <= (1e-9 * scala) ** 2) return;
      const k = MU0 * fi.I * fj.I * L / (2 * PI * r2);
      Fx += k * dx; Fy += k * dy;
      if (k) { forze.push({ tipo: 'FB', corpo: 'filo' + (i + 1), F: [k * dx, k * dy], da: [fi.x, fi.y], ped: `${i + 1}${j + 1}`, scena: false }); n++; }
    });
    riep['F' + (i + 1)] = Math.hypot(Fx, Fy);
    if (Fx || Fy) forze.push({ tipo: 'FBtot', corpo: 'filo' + (i + 1), F: [Fx, Fy], da: [fi.x, fi.y], ped: String(i + 1), fbd: n > 1 });
  });
  Object.assign(riep, { B_P: Bm, Bx_P: B[0], By_P: B[1], ang_B: angolo(B[0], B[1]), I_tot: fili.reduce((a, f) => a + f.I, 0) });
  const S = { t: 0, corpi, forze, cin: vicino || !(Bm > 0) ? [] : [{ tipo: 'B', corpo: 'P', V: [B[0], B[1]], da: P }], val: { B_P: Bm } };
  // i profili lungo la retta orizzontale per P: By e |B|
  const xs0 = punti.map(q => q[0]), xa = Math.min(...xs0), xb = Math.max(...xs0), sp = Math.max(xb - xa, scala * 0.5);
  const xs = linspace(xa - 0.5 * sp, xb + 0.5 * sp, 400), Bys = [], Bms = [], lontano = [];
  for (const x of xs) {
    const cc = campoFili(sorg, x, P[1]), ok = cc.rmin > 2 * rlim;
    Bys.push(ok ? cc.B[1] : NaN); Bms.push(ok ? Math.hypot(...cc.B) : NaN); lontano.push(cc.rmin > 0.08 * scala);
  }
  const rob = ys => ys.filter((y, i) => lontano[i]), xnome = 'x (retta per P)';
  const curve = {
    By_retta: { x: xs, y: Bys, xnome, xdim: 'lunghezza', punto: vicino ? null : [P[0], B[1]], ...range(rob(Bys), [B[1]]) },
    B_retta: { x: xs, y: Bms, xnome, xdim: 'lunghezza', punto: vicino ? null : [P[0], Bm], ...range(rob(Bms), [Bm]) },
  };
  return statico(S, riep, avvisi, { tipo: 'fili', fili, sorg, P, scala, rlim, vicino, L }, curve);
}

// ================================================================ FORZA TRA DUE FILI (visti di lato)
// filo 1 in y = +d/2, filo 2 in y = −d/2, paralleli all'asse x; I > 0 verso +x. Su un tratto L:
// F = μ0 I1 I2 L / (2π d), attrattiva se le correnti hanno lo stesso verso
export function simForzaFili(p) {
  const { I1, I2, d, L } = p, f = MU0 * I1 * I2 / (2 * PI * d), F = f * L;
  const B1 = MU0 * I1 / (2 * PI * d), B2 = MU0 * I2 / (2 * PI * d);
  const verso = I1 * I2 > 0 ? 'attrattiva: le correnti hanno lo stesso verso' : I1 * I2 < 0 ? 'repulsiva: le correnti hanno versi opposti' : 'nessuna forza: in uno dei fili non passa corrente';
  // sul filo 2 la forza va verso il filo 1 (+y) se è attrattiva
  // le due forze in due punti diversi dei fili, così le frecce non si sovrappongono
  const forze = F ? [{ tipo: 'FB', corpo: 'filo1', F: [0, -F], da: [-0.6 * d, d / 2], ped: '12' }, { tipo: 'FB', corpo: 'filo2', F: [0, F], da: [0.6 * d, -d / 2], ped: '21' }] : [];
  const riep = { F: Math.abs(F), f: Math.abs(f), B1: Math.abs(B1), B2: Math.abs(B2), verso };
  const S = { t: 0, corpi: { filo1: { centro: [-0.6 * d, d / 2], I: I1, lato: true }, filo2: { centro: [0.6 * d, -d / 2], I: I2, lato: true } }, forze, cin: [], val: { F: Math.abs(F) } };
  const ds = linspace(0.2 * d, 4 * d, 300), Fs = ds.map(x => Math.abs(MU0 * I1 * I2 * L / (2 * PI * x)));
  const curve = { F_d: { x: ds, y: Fs, xnome: 'd', xdim: 'lunghezza', punto: [d, Math.abs(F)], ymin: 0, ymax: Math.max(...Fs) * 1.05 || 1 } };
  return statico(S, riep, [], { tipo: 'forza_fili', I1, I2, d, L, B1, B2 }, curve);
}

// ================================================================ SPIRA CIRCOLARE
// N spire di raggio R nel piano perpendicolare all'asse x, centro nell'origine; I > 0 antioraria vista da +x (B lungo
// +x al centro). Nel foglio la sezione: il filo esce dal foglio in (0, +R) ed entra in (0, −R)
export const Bspira = (p, x, y) => { const s = campoSpira(p.R, p.N * p.I, Math.abs(y), x); return [s.Bz, Math.sign(y) * s.Br]; };
export function simSpira(p) {
  const { R, I, N } = p, P = [p.xP, p.yP], avvisi = [];
  const dist = Math.min(Math.hypot(P[0], P[1] - R), Math.hypot(P[0], P[1] + R)), vicino = dist < 0.01 * R;
  if (vicino) avvisi.push('La sonda P è troppo vicina al filo della spira: il campo diverge, i valori in P non si calcolano.');
  const B = vicino ? [NaN, NaN] : Bspira(p, ...P), Bm = Math.hypot(...B);
  const m = N * I * PI * R * R, r = Math.hypot(...P), cth = r > 0 ? P[0] / r : 0;
  // il dipolo magnetico equivalente (lontano dalla spira): B = μ0 m √(1 + 3cos²θ) / (4π r³)
  const Bdip = r > 0 ? MU0 * m * Math.sqrt(1 + 3 * cth * cth) / (4 * PI * r ** 3) : NaN;
  const riep = {
    B_P: Bm, Bx_P: B[0], By_P: B[1], ang_B: angolo(B[0], B[1]), B_centro: MU0 * N * I / (2 * R), B_asse: spiraAsse(R, N * I, P[0]),
    m_mag: m, B_dip: Bdip, err_dip: Number.isFinite(Bm) && Bm > 0 ? (Bdip - Bm) / Bm * 100 : NaN,
  };
  const S = { t: 0, corpi: { P: { centro: P } }, forze: [], cin: vicino || !(Bm > 0) ? [] : [{ tipo: 'B', corpo: 'P', V: B, da: P }], val: { B_P: Bm } };
  const xa = linspace(-4 * R, 4 * R, 400), Ba = xa.map(x => spiraAsse(R, N * I, x)), Bd = xa.map(x => (Math.abs(x) > 0.8 * R ? MU0 * m / (2 * PI * Math.abs(x) ** 3) * Math.sign(I) : NaN));
  const ya = linspace(-2.5 * R, 2.5 * R, 500), Bp = ya.map(y => (Math.abs(Math.abs(y) - R) < 0.03 * R ? NaN : Bspira(p, 0, y)[0]));
  const lontano = Bp.filter((b, i) => Math.abs(Math.abs(ya[i]) - R) > 0.15 * R);
  const curve = {
    B_asse: { x: xa, y: Ba, rif: { y: Bd, nome: 'dipolo μ0m/(2πx³)' }, xnome: 'x (sull\'asse)', xdim: 'lunghezza', punto: Math.abs(P[1]) < 1e-12 * R ? [P[0], B[0]] : null, ...range(Ba) },
    B_piano: { x: ya, y: Bp, xnome: 'y (nel piano della spira)', xdim: 'lunghezza', punto: Math.abs(P[0]) < 1e-12 * R && !vicino ? [P[1], B[0]] : null, ...range(lontano) },
  };
  return statico(S, riep, avvisi, { tipo: 'spira', R, I, N, P, vicino }, curve);
}

// ================================================================ SOLENOIDE
// N spire di raggio R su una lunghezza l, asse x, centrato nell'origine; I > 0 come la spira (B lungo +x dentro)
export const Bsolenoide = (p, x, y) => { const s = campoSolenoide(p.R, p.l, p.N / p.l, p.I, Math.abs(y), x); return [s.Bz, Math.sign(y) * s.Br]; };
export function simSolenoide(p) {
  const { N, l, R, I } = p, n = N / l, P = [p.xP, p.yP], avvisi = [];
  const Bid = MU0 * n * I, Bc = solenoideAsse(R, l, n, I, 0), Be = solenoideAsse(R, l, n, I, l / 2);
  // la sonda sull'avvolgimento: lì il campo della superficie salta (dentro e fuori sono diversi)
  const sopra = Math.abs(Math.abs(P[1]) - R) < 0.01 * R && Math.abs(P[0]) <= l / 2 * (1 + 1e-9);
  if (sopra) avvisi.push('La sonda P è sull\'avvolgimento: lì il campo cambia di colpo tra dentro e fuori, i valori in P non si calcolano.');
  if (l / N > R / 3) avvisi.push(`Spire poco fitte (passo ${fmt(l / N, 'm')}): le N spire sono trattate come una superficie di corrente uniforme, un'approssimazione vicino all'avvolgimento.`);
  const B = sopra ? [NaN, NaN] : Bsolenoide(p, ...P), Bm = Math.hypot(...B);
  const A = PI * R * R, Lind = MU0 * N * N * A / l;
  const riep = {
    n, B_centro: Bc, B_ideale: Bid, scarto: (Bc - Bid) / Bid * 100, B_estremo: Be, B_P: Bm, Bx_P: B[0], By_P: B[1], ang_B: angolo(B[0], B[1]),
    L_ind: Lind, U_B: 0.5 * Lind * I * I, Phi: N * Bid * A,
  };
  if (l < 4 * R) avvisi.push(`Solenoide corto (l = ${fmt(l / R, '', 2)} R): al centro B è il ${fmt(Bc / Bid * 100, '%', 3)} del valore ideale μ0nI; induttanza ed energia sono quelle del solenoide ideale.`);
  const S = { t: 0, corpi: { P: { centro: P } }, forze: [], cin: sopra || !(Bm > 0) ? [] : [{ tipo: 'B', corpo: 'P', V: B, da: P }], val: { B_P: Bm } };
  const X = l / 2 + Math.max(3 * R, 0.3 * l), xa = linspace(-X, X, 400), Ba = xa.map(x => solenoideAsse(R, l, n, I, x)), Bi = xa.map(x => (Math.abs(x) <= l / 2 ? Bid : NaN));
  const ya = linspace(-2 * R, 2 * R, 400), Bs = ya.map(y => (Math.abs(Math.abs(y) - R) < 0.005 * R ? NaN : Bsolenoide(p, 0, y)[0]));
  const curve = {
    B_asse: { x: xa, y: Ba, rif: { y: Bi, nome: 'ideale μ0nI' }, xnome: 'x (sull\'asse)', xdim: 'lunghezza', punto: Math.abs(P[1]) < 1e-12 * R ? [P[0], B[0]] : null, ...range(Ba, [Bid]) },
    B_sezione: { x: ya, y: Bs, xnome: 'y (nella sezione centrale)', xdim: 'lunghezza', punto: Math.abs(P[0]) < 1e-12 * l && !sopra ? [P[1], B[0]] : null, ...range(Bs, [Bid]) },
  };
  return statico(S, riep, avvisi, { tipo: 'solenoide', N, l, R, I, P, sopra }, curve);
}

// ================================================================ EFFETTO HALL
// Una lastra conduttrice: la corrente I scorre lungo +x, la larghezza w è lungo y, lo spessore t lungo z, B lungo z
// (> 0 esce dal foglio). I portatori (elettroni o lacune, densità n) derivano con v_d = I/(n|q|wt); la forza magnetica
// li spinge verso un lato, finché il campo di Hall E_H = v_d B la bilancia. V_H = V(lato +y) − V(lato −y) = −IB/(nqt)
export function simHall(p) {
  const { I, B, n, t, w } = p, q = p.portatori === 'lacune' ? E : -E, A = w * t;
  const vd = I / (n * Math.abs(q) * A), J = I / A;
  // la velocità dei portatori: nel verso della corrente per le lacune, opposta per gli elettroni
  const v = [Math.sign(q) * vd, 0], FB = [q * v[1] * B, -q * v[0] * B];      // q v × B con B lungo z
  const EH = [-FB[0] / q, -FB[1] / q], VH = -I * B / (n * q * t);           // il campo di Hall bilancia la forza magnetica
  const lato = FB[1] < 0 ? -1 : FB[1] > 0 ? 1 : 0;
  const segnoAcc = lato === 0 ? '' : `i portatori (${q > 0 ? 'positivi' : 'negativi'}) si accumulano sul lato ${lato > 0 ? 'superiore (+y)' : 'inferiore (−y)'}, che si carica ${q > 0 ? 'positivamente' : 'negativamente'}`;
  const riep = {
    V_H: VH, v_d: vd, J, E_H: Math.abs(EH[1]), R_H: 1 / (n * q), F_B: Math.abs(FB[1]), F_E: Math.abs(q * EH[1]),
    accumulo: segnoAcc || 'nessun accumulo: B = 0 o I = 0',
  };
  const forze = FB[1] ? [{ tipo: 'FB', corpo: 'portatore', F: FB, da: [0, 0] }, { tipo: 'FE', corpo: 'portatore', F: [q * EH[0], q * EH[1]], da: [0, 0] }] : [];
  const S = {
    t: 0, corpi: { portatore: { centro: [0, 0], q } }, forze,
    cin: [...(vd > 0 ? [{ tipo: 'v', corpo: 'portatore', V: v, da: [0, 0] }] : []), ...(EH[1] ? [{ tipo: 'E', corpo: 'portatore', V: EH, da: [0.8 * w, 0] }] : [])],
    val: { V_H: VH },
  };
  const Bm = Math.max(1, Math.abs(B) * 1.5), bs = linspace(-Bm, Bm, 200), VHs = bs.map(b => -I * b / (n * q * t));
  const curve = { VH_B: { x: bs, y: VHs, xnome: 'B', xdim: 'campo_magnetico', punto: [B, VH], ...range(VHs) } };
  return statico(S, riep, [], { tipo: 'hall', I, B, n, t, w, q, lato, vd, VH }, curve);
}

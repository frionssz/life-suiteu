// ============ MOLECOLE: GEOMETRIA (Laboratorio molecole) ============
// Le coordinate non le scrive mai l'AI: le calcola questo modulo dalla struttura già controllata da chem.js.
// 1. VSEPR atomo per atomo con il modello dei domini di Gillespie: legami e doppietti sono punti su una sfera che si
//    respingono. I doppietti spingono più dei legami, i legami multipli più dei singoli, un legame verso un atomo più
//    elettronegativo occupa meno spazio. Per gli idruri pesanti (H2S, PH3) vale la regola di Drago (angoli vicini a 90°).
// 2. Lunghezze dei legami: misure medie del NIST (CCCBDB) per i tipi di legame più comuni, altrimenti la somma dei raggi
//    covalenti di Pyykkö per l'ordine di legame (anche medio, per la risonanza), corretta per i legami polari.
// 3. Costruzione: gli anelli da modelli (planari, oppure a sedia), poi atomo per atomo con gli angoli della VSEPR e le
//    torsioni sfalsate; infine una breve ottimizzazione con un piccolo campo di forze (legami, angoli, planarità,
//    torsioni, ingombro, chiralità, legami a idrogeno).
// Poi: misure (lunghezze, angoli, diedri), direzioni dei doppietti, polarità e reticoli dei composti ionici.
// Tutto in ångström (1 Å = 100 pm); niente dipendenze dalla pagina.
import { elemento, raggioCovalente, raggioIonico } from './elements.js';
import { descrittoreRS, DRAGO } from './chem.js';

// parametri del modello dei domini (tarati sugli angoli sperimentali del NIST, vedi i test della fase 1)
export const PARAM = { k: 3, lp: 1.2747, rad: 0.6127, beta: 0.1171, gamma: 0.1128, d2: 0.2889, d2h: 1.0343, d3: 1.0691, lam3: 0.2386, lam4: 0.4177, lam5: -0.1703, kappa: 0.3649, ss: 0.085 };

// ---------------------------------------------------------------- vettori
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const DEG = 180 / Math.PI;
const angolo = (a, c, b) => Math.acos(Math.max(-1, Math.min(1, dot(unit(sub(a, c)), unit(sub(b, c)))))) * DEG;
export function diedro(a, b, c, d) {
  const b1 = sub(b, a), b2 = sub(c, b), b3 = sub(d, c), n1 = cross(b1, b2), n2 = cross(b2, b3);
  return Math.atan2(len(b2) * dot(b1, n2), dot(n1, n2)) * DEG;
}
// rotazione (matrice 3×3) attorno a un asse unitario
function rotAsse(u, t) {
  const c = Math.cos(t), s = Math.sin(t), C = 1 - c, [x, y, z] = u;
  return [[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s], [z * x * C - y * s, z * y * C + x * s, c + z * z * C]];
}
const app = (R, v) => [R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2], R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2], R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2]];
const mm = (A, B) => A.map((r, i) => [0, 1, 2].map(j => A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j]));
const I3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
// la rotazione più piccola che porta il versore u sul versore v
function rotTra(u, v) {
  const c = dot(u, v);
  if (c > 1 - 1e-12) return I3;
  if (c < -1 + 1e-12) { const p = Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; return rotAsse(unit(cross(u, p)), Math.PI); }
  return rotAsse(unit(cross(u, v)), Math.acos(c));
}
// la rotazione che sovrappone al meglio i versori L ai versori T (metodo dei quaternioni di Horn, autovettori con Jacobi)
function allinea(L, T) {
  const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  L.forEach((l, k) => { for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) S[i][j] += l[i] * T[k][j]; });
  const [[xx, xy, xz], [yx, yy, yz], [zx, zy, zz]] = S;
  const N = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz],
    [zx - xz, xy + yx, -xx + yy - zz, yz + zy], [xy - yx, zx + xz, yz + zy, -xx - yy + zz]];
  const { vals, vecs } = jacobi4(N);
  let best = 0;
  for (let i = 1; i < 4; i++) if (vals[i] > vals[best]) best = i;
  const [w, x, y, z] = [vecs[0][best], vecs[1][best], vecs[2][best], vecs[3][best]];
  return [[w * w + x * x - y * y - z * z, 2 * (x * y - w * z), 2 * (x * z + w * y)], [2 * (x * y + w * z), w * w - x * x + y * y - z * z, 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), w * w - x * x - y * y + z * z]];
}
// come allinea, ma con tre o più direzioni prova anche l'immagine speculare del sistema dei domini (che non ha una
// "mano": quale vicino va in quale posto è arbitrario): altrimenti l'ultimo sostituente può finire dalla parte sbagliata
function allineaSpecchio(L, T) {
  const R1 = allinea(L, T);
  if (L.length < 3) return R1;
  const errore = (M, Ls) => Ls.reduce((s, l, k) => s + dot(sub(app(M, l), T[k]), sub(app(M, l), T[k])), 0);
  const Lm = L.map(l => [-l[0], l[1], l[2]]), R2 = allinea(Lm, T);
  return errore(R2, Lm) < errore(R1, L) - 1e-9 ? mm(R2, [[-1, 0, 0], [0, 1, 0], [0, 0, 1]]) : R1;
}
function jacobi4(A0) {
  const A = A0.map(r => r.slice()), V = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) off += A[p][q] * A[p][q];
    if (off < 1e-22) break;
    for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) {
      if (Math.abs(A[p][q]) < 1e-300) continue;
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 4; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq; }
      for (let k = 0; k < 4; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < 4; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
    }
  }
  return { vals: [0, 1, 2, 3].map(i => A[i][i]), vecs: V };
}

// ---------------------------------------------------------------- 1. VSEPR: il modello dei domini
// i domini attorno all'atomo a: un legame σ per vicino (con l'ordine medio della risonanza) e i doppietti
export function domini(an, a, P = PARAM) {
  const ord = an.risonanza?.ordini, q = an.risonanza?.cariche, doms = [];
  // i legami multipli attorno agli atomi dal 3° periodo (S=O, P=O) occupano molto più spazio che attorno a C, N, O
  const d2 = a.e.periodo >= 3 ? P.d2h : P.d2;
  for (const { j, b } of a.cov) {
    const L = an.atoms[j], o = ord ? ord[b.i] : b.order;
    const fo = o <= 2 ? 1 + d2 * (o - 1) : 1 + d2 + (P.d3 - d2) * (o - 2);
    const dchi = (L.e.en ?? 2.5) - (a.e.en ?? 2.5);
    const fe = Math.exp(-P.beta * dchi), fs = Math.pow((L.e.rc[0] || 75) / 75, P.gamma);
    const fq = Math.exp(-P.kappa * (q ? q[j] : L.fc || 0));   // un vicino carico negativamente ha un dominio più grande
    doms.push({ w: fo * fe * fs * fq, j });
  }
  // gli atomi resi planari dalla risonanza o dall'anello aromatico tengono il doppietto in un orbitale p: non conta
  const lp = a.vsepr?.planare ? Math.max(0, a.lp - 1) : a.lp;
  // dal 3° periodo il doppietto pesa di più con 4 domini (PF3, SCl2: angoli vicini a 95-100°, come dice la regola di
  // Drago) e di meno nelle molecole ipervalenti (SF4, ClF3)
  const sn = a.cov.length + lp + (a.U ? 1 : 0);
  const heavy = a.e.periodo >= 3 ? (sn === 4 ? P.lam4 : sn >= 5 ? P.lam5 : P.lam3) : 0;
  for (let k = 0; k < lp; k++) doms.push({ w: P.lp * (1 + heavy), lp: true });
  if (a.U) doms.push({ w: P.rad, lp: true, rad: true });
  return doms;
}
function ideali(n) {
  const s3 = Math.sqrt(3) / 2, t = 1 / Math.sqrt(3);
  switch (n) {
    case 1: return [[0, 0, 1]];
    case 2: return [[0, 0, 1], [0, 0, -1]];
    case 3: return [[1, 0, 0], [-0.5, s3, 0], [-0.5, -s3, 0]];
    case 4: return [[t, t, t], [t, -t, -t], [-t, t, -t], [-t, -t, t]];
    case 5: return [[1, 0, 0], [-0.5, s3, 0], [-0.5, -s3, 0], [0, 0, 1], [0, 0, -1]];          // prima gli equatoriali
    case 6: return [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];     // a coppie opposte
    case 7: { const o = [[0, 0, 1], [0, 0, -1]]; for (let k = 0; k < 5; k++) o.push([Math.cos(2 * Math.PI * k / 5), Math.sin(2 * Math.PI * k / 5), 0]); return o; }
    default: return Array.from({ length: n }, (_, k) => { const y = 1 - 2 * (k + 0.5) / n, r = Math.sqrt(1 - y * y), f = k * 2.39996; return [r * Math.cos(f), y, r * Math.sin(f)]; });
  }
}
// i domini più grandi nei posti "giusti" della VSEPR (equatoriali nella bipiramide, opposti nell'ottaedro), poi
// l'energia Σ wᵢwⱼ/dᵏ scende finché i punti si fermano
export function risolviDomini(doms, P = PARAM) {
  const n = doms.length;
  if (n <= 1) return [[0, 0, 1]];
  const slots = ideali(n), order = doms.map((_, i) => i).sort((x, y) => doms[y].w - doms[x].w || x - y);
  let u = new Array(n);
  order.forEach((di, s) => { u[di] = slots[s].slice(); });
  const k = P.k;
  const energy = v => { let E = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) E += doms[i].w * doms[j].w / Math.pow(len(sub(v[i], v[j])), k); return E; };
  let E = energy(u), eta = 0.02;
  for (let it = 0; it < 4000 && eta > 1e-12; it++) {
    const F = u.map(() => [0, 0, 0]);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const d = sub(u[i], u[j]), r = len(d), f = k * doms[i].w * doms[j].w / Math.pow(r, k + 2);
      F[i] = add(F[i], mul(d, f)); F[j] = sub(F[j], mul(d, f));
    }
    const nu = u.map((x, i) => unit(add(x, mul(sub(F[i], mul(x, dot(F[i], x))), eta))));
    const En = energy(nu);
    if (En < E) { u = nu; E = En; eta *= 1.25; } else eta *= 0.5;
  }
  return u;
}
// regola di Drago: i legami (tutti verso H) si stringono all'angolo voluto, simmetricamente attorno al loro asse
function stringiDrago(u, doms, theta) {
  const b = doms.map((d, i) => (d.lp ? -1 : i)).filter(i => i >= 0);
  if (b.length < 2 || b.length > 3) return u;
  const c = unit(b.reduce((s, i) => add(s, u[i]), [0, 0, 0]));
  const t = theta / DEG;
  const alpha = b.length === 2 ? t / 2 : Math.asin(Math.sqrt(Math.max(0, (2 / 3) * (1 - Math.cos(t)))));
  const out = u.slice();
  for (const i of b) {
    const p = unit(sub(u[i], mul(c, dot(u[i], c))));
    out[i] = add(mul(c, Math.cos(alpha)), mul(p, Math.sin(alpha)));
  }
  // i doppietti restano dalla parte opposta, nel loro piano
  return out;
}
// Le forme ipervalenti con doppietti hanno angoli che il modello dei domini non riproduce bene: si usano le medie delle
// misure NIST (altalena: SF4 e SeF4; a T: ClF3 e BrF3; piramide quadrata: BrF5 e ClF5)
export const IPERVALENTI = { altalena: { eq: 101.1, ax: 171.1 }, T: { axeq: 86.8 }, piramide: { apbas: 85.7 } };
function formaIpervalente(u, doms, v) {
  const L = doms.map((d, i) => (d.lp ? -1 : i)).filter(i => i >= 0), E = doms.map((d, i) => (d.lp ? i : -1)).filter(i => i >= 0);
  const out = u.slice(), rad = x => x / DEG;
  const coppiaOpposta = ids => { let best = null; for (const x of ids) for (const y of ids) if (x < y && (!best || dot(u[x], u[y]) < best.d)) best = { x, y, d: dot(u[x], u[y]) }; return best; };
  const perp = (v1, ref) => unit(sub(v1, mul(ref, dot(v1, ref))));
  if (v.SN === 5 && v.E === 1 && L.length === 4) {
    // altalena: doppietto equatoriale (e1), assiali lungo e3 piegati via dal doppietto, equatoriali nel piano e1-e2
    const e1 = u[E[0]], ax = coppiaOpposta(L), e3 = perp(sub(u[ax.x], u[ax.y]), e1), e2 = cross(e3, e1);
    const d = rad((180 - IPERVALENTI.altalena.ax) / 2), h = rad(IPERVALENTI.altalena.eq / 2);
    out[ax.x] = sub(mul(e3, Math.cos(d)), mul(e1, Math.sin(d)));
    out[ax.y] = sub(mul(e3, -Math.cos(d)), mul(e1, Math.sin(d)));
    const eq = L.filter(i => i !== ax.x && i !== ax.y), s = dot(u[eq[0]], e2) >= 0 ? 1 : -1;
    out[eq[0]] = add(mul(e1, -Math.cos(h)), mul(e2, s * Math.sin(h)));
    out[eq[1]] = add(mul(e1, -Math.cos(h)), mul(e2, -s * Math.sin(h)));
  } else if (v.SN === 5 && v.E === 2 && L.length === 3) {
    // a T: i due assiali piegati verso il legame equatoriale; i doppietti nel piano equatoriale
    const ax = coppiaOpposta(L), eqi = L.find(i => i !== ax.x && i !== ax.y), e1 = u[eqi];
    const e3 = perp(sub(u[ax.x], u[ax.y]), e1), e2 = cross(e3, e1), t = rad(IPERVALENTI.T.axeq);
    out[ax.x] = add(mul(e3, Math.sin(t)), mul(e1, Math.cos(t)));
    out[ax.y] = add(mul(e3, -Math.sin(t)), mul(e1, Math.cos(t)));
    E.forEach((i, k) => { const sg = k ? -1 : 1; out[i] = add(mul(e1, -0.5), mul(e2, sg * Math.sqrt(3) / 2)); });
  } else if (v.SN === 6 && v.E === 1 && L.length === 5) {
    // piramide quadrata: l'apicale opposto al doppietto, i quattro di base piegati verso l'apicale
    const lpv = u[E[0]], ap = L.reduce((b, i) => (dot(u[i], lpv) < dot(u[b], lpv) ? i : b)), e3 = unit(u[ap]);
    const bas = L.filter(i => i !== ap), t = rad(IPERVALENTI.piramide.apbas);
    let e1 = perp(u[bas[0]], e3);
    const e2 = cross(e3, e1);
    bas.sort((x, y) => Math.atan2(dot(u[x], e2), dot(u[x], e1)) - Math.atan2(dot(u[y], e2), dot(u[y], e1)));
    bas.forEach((i, k) => { const az = Math.atan2(dot(u[i], e2), dot(u[i], e1)), r = Math.round(az / (Math.PI / 2)) * Math.PI / 2; out[i] = add(mul(e3, Math.cos(t)), mul(add(mul(e1, Math.cos(r)), mul(e2, Math.sin(r))), Math.sin(t))); void k; });
    out[ap] = e3; out[E[0]] = mul(e3, -1);
  }
  return out;
}
// per ogni atomo: le direzioni (nel suo sistema di riferimento) verso ogni vicino e dei doppietti
export function direzioni(an, P = PARAM) {
  return an.atoms.map(a => {
    const doms = domini(an, a, P);
    let u = risolviDomini(doms, P);
    if (a.vsepr?.drago) u = stringiDrago(u, doms, a.vsepr.drago);
    else if (a.vsepr && !a.vsepr.fuori && a.vsepr.E > 0 && a.vsepr.SN >= 5) u = formaIpervalente(u, doms, a.vsepr);
    const nb = new Map(), lp = [];
    doms.forEach((d, k) => { if (d.lp) lp.push(u[k]); else nb.set(d.j, u[k]); });
    return { nb, lp, doms, u };
  });
}

// ---------------------------------------------------------------- 2. lunghezze dei legami
// Misure medie del NIST CCCBDB per tipo di legame (Å). Chiave: simboli in ordine alfabetico e ordine (1, 1.5, 2, 3).
// Medie delle misure di 134 molecole (le lunghezze dei legami «opposti» delle molecole ipervalenti riportate al valore
// medio, vedi fattoreTrans); dove un tipo manca si usano i raggi di Pyykkö.
// Chiavi: "H:C4|O4|1" (con l'ibridazione di C, N e O: 2 = sp, 3 = sp², 4 = sp³) oppure "E:C|O|1" (solo gli elementi)
export const LUNGHEZZE = {
  'E:Al|Cl|1': 2.060, 'E:As|F|1': 1.688, 'E:As|H|1': 1.511, 'E:Be|Cl|1': 1.750,
  'E:Br|Br|1': 2.281, 'E:Br|C|1': 1.934, 'E:Br|F|1': 1.753, 'E:Br|H|1': 1.414,
  'E:B|Cl|1': 1.742, 'E:B|F|1': 1.307, 'E:Cl|Cl|1': 1.988, 'E:Cl|F|1': 1.635,
  'E:Cl|H|1': 1.275, 'E:Cl|N|1': 1.865, 'E:Cl|O|1': 1.696, 'E:Cl|O|2': 1.470,
  'E:Cl|P|1': 2.047, 'E:Cl|Sb|1': 2.314, 'E:Cl|Si|1': 2.019, 'E:Cl|S|1': 2.049,
  'E:C|Cl|1': 1.760, 'E:C|C|1': 1.493, 'E:C|C|1.5': 1.399, 'E:C|C|2': 1.341,
  'E:C|C|3': 1.205, 'E:C|F|1': 1.339, 'E:C|H|1': 1.090, 'E:C|I|1': 2.136,
  'E:C|N|1': 1.422, 'E:C|N|1.5': 1.340, 'E:C|N|2': 1.214, 'E:C|N|3': 1.156,
  'E:C|O|1': 1.387, 'E:C|O|2': 1.200, 'E:C|O|3': 1.128, 'E:C|S|1': 1.806,
  'E:C|S|2': 1.554, 'E:F|F|1': 1.412, 'E:F|H|1': 0.917, 'E:F|Kr|1': 1.829,
  'E:F|N|1': 1.438, 'E:F|O|1': 1.423, 'E:F|P|1': 1.560, 'E:F|Se|1': 1.731,
  'E:F|Si|1': 1.554, 'E:F|S|1': 1.587, 'E:F|Xe|1': 1.907, 'E:H|H|1': 0.741,
  'E:H|I|1': 1.609, 'E:H|N|1': 1.007, 'E:H|O|1': 0.963, 'E:H|P|1': 1.421,
  'E:H|Se|1': 1.460, 'E:H|Si|1': 1.480, 'E:H|S|1': 1.336, 'E:I|I|1': 2.665,
  'E:N|N|1': 1.446, 'E:N|N|1.5': 1.237, 'E:N|N|2': 1.133, 'E:N|N|3': 1.113,
  'E:N|O|1': 1.371, 'E:N|O|1.5': 1.207, 'E:N|O|2': 1.150, 'E:O|O|1': 1.475,
  'E:O|O|1.5': 1.278, 'E:O|O|2': 1.208, 'E:O|P|2': 1.455, 'E:O|S|1': 1.574,
  'E:O|S|2': 1.434, 'E:S|S|1': 1.994, 'H:Al|Cl|1': 2.060, 'H:As|F|1': 1.688,
  'H:As|H|1': 1.511, 'H:Be|Cl|1': 1.750, 'H:Br|Br|1': 2.281, 'H:Br|C4|1': 1.934,
  'H:Br|F|1': 1.753, 'H:Br|H|1': 1.414, 'H:B|Cl|1': 1.742, 'H:B|F|1': 1.307,
  'H:C2|C2|3': 1.205, 'H:C2|C3|2': 1.311, 'H:C2|C4|1': 1.459, 'H:C2|H|1': 1.063,
  'H:C2|N2|3': 1.156, 'H:C2|N3|2': 1.214, 'H:C2|O2|3': 1.128, 'H:C2|O3|2': 1.163,
  'H:C2|S|2': 1.554, 'H:C3|C3|1': 1.454, 'H:C3|C3|1.5': 1.399, 'H:C3|C3|2': 1.348,
  'H:C3|C4|1': 1.513, 'H:C3|Cl|1': 1.732, 'H:C3|F|1': 1.312, 'H:C3|H|1': 1.089,
  'H:C3|N3|1': 1.384, 'H:C3|N3|1.5': 1.340, 'H:C3|O3|1': 1.362, 'H:C3|O3|2': 1.207,
  'H:C3|O4|1': 1.366, 'H:C4|C4|1': 1.511, 'H:C4|Cl|1': 1.769, 'H:C4|F|1': 1.344,
  'H:C4|H|1': 1.091, 'H:C4|I|1': 2.136, 'H:C4|N3|1': 1.489, 'H:C4|N4|1': 1.463,
  'H:C4|O4|1': 1.423, 'H:C4|S|1': 1.806, 'H:Cl|Cl|1': 1.988, 'H:Cl|F|1': 1.635,
  'H:Cl|H|1': 1.275, 'H:Cl|N3|1': 1.975, 'H:Cl|N4|1': 1.754, 'H:Cl|O3|2': 1.470,
  'H:Cl|O4|1': 1.696, 'H:Cl|P|1': 2.047, 'H:Cl|Sb|1': 2.314, 'H:Cl|Si|1': 2.019,
  'H:Cl|S|1': 2.049, 'H:F|F|1': 1.412, 'H:F|H|1': 0.917, 'H:F|Kr|1': 1.829,
  'H:F|N3|1': 1.512, 'H:F|N4|1': 1.365, 'H:F|O4|1': 1.423, 'H:F|P|1': 1.560,
  'H:F|Se|1': 1.731, 'H:F|Si|1': 1.554, 'H:F|S|1': 1.587, 'H:F|Xe|1': 1.907,
  'H:H|H|1': 0.741, 'H:H|I|1': 1.609, 'H:H|N3|1': 1.001, 'H:H|N4|1': 1.016,
  'H:H|O4|1': 0.963, 'H:H|P|1': 1.421, 'H:H|Se|1': 1.460, 'H:H|Si|1': 1.480,
  'H:H|S|1': 1.336, 'H:I|I|1': 2.665, 'H:N2|N2|3': 1.113, 'H:N2|N3|1.5': 1.237,
  'H:N2|N3|2': 1.133, 'H:N2|O4|1': 1.184, 'H:N3|O3|1.5': 1.207, 'H:N3|O3|2': 1.150,
  'H:N3|O4|1': 1.424, 'H:N4|N4|1': 1.446, 'H:N4|O4|1': 1.453, 'H:O3|O3|1.5': 1.278,
  'H:O3|O3|2': 1.208, 'H:O3|P|2': 1.455, 'H:O3|S|2': 1.434, 'H:O4|O4|1': 1.475,
  'H:O4|S|1': 1.574, 'H:S|S|1': 1.994,
};
const CLASSI = [1, 1.5, 2, 3];
const ibr = a => (['C', 'N', 'O'].includes(a.e.s) ? String(a.vsepr?.planare ? 3 : a.vsepr?.SN ?? '') : '');
export const chiaveLegame = (A, B, o, hyb) => {
  const x = A.e.s + (hyb ? ibr(A) : ''), y = B.e.s + (hyb ? ibr(B) : '');
  return `${hyb ? 'H' : 'E'}:${x < y ? x + '|' + y : y + '|' + x}|${o}`;
};
const ELETTROPOSITIVI = new Set(['Li', 'Be', 'B', 'Na', 'Mg', 'Al', 'Si', 'P', 'S', 'K', 'Ca', 'Ga', 'Ge', 'As', 'Se', 'Rb', 'Sr', 'In', 'Sn', 'Sb', 'Te', 'Cs', 'Ba']);
export function lunghezzaLegame(an, b, P = PARAM) {
  const A = an.atoms[b.a], B = an.atoms[b.b];
  const o = an.risonanza?.ordini ? an.risonanza.ordini[b.i] : b.order;
  const tab = (q, hyb) => LUNGHEZZE[chiaveLegame(A, B, q, hyb)];
  // ordine intero (o 1,5) in tabella: la misura, prima con l'ibridazione e poi solo per elementi;
  // ordini intermedi (1,33 nel nitrato): tra le due misure più vicine
  const near = CLASSI.reduce((x, c) => (Math.abs(c - o) < Math.abs(x - o) ? c : x), 1);
  if (Math.abs(near - o) < 0.05) for (const hyb of [true, false]) if (tab(near, hyb) != null) return tab(near, hyb);
  const lo = CLASSI.filter(s => s <= o).pop(), hi = CLASSI.find(s => s >= o);
  for (const hyb of [true, false]) {
    const a = lo != null ? tab(lo, hyb) : null, z = hi != null ? tab(hi, hyb) : null;
    if (a != null && z != null) return hi === lo ? a : a + (z - a) * (o - lo) / (hi - lo);
  }
  // raggi covalenti (pm → Å), con la correzione di Schomaker-Stevenson dove il legame è molto polare verso un atomo
  // elettropositivo (B–F, P=O, S=O…): nei legami tra C, H, N, O, F i raggi di Pyykkö la contengono già
  let r = (raggioCovalente(A.e, o) + raggioCovalente(B.e, o)) / 100;
  if ((ELETTROPOSITIVI.has(A.e.s) || ELETTROPOSITIVI.has(B.e.s)) && A.e.en != null && B.e.en != null) r -= P.ss * Math.abs(A.e.en - B.e.en);
  return r;
}

// Molecole ipervalenti (bipiramide trigonale, oppure con doppietti e più di 4 domini): un legame che ha un altro
// legame dalla parte opposta (legame a tre centri, come gli assiali di PCl5 e SF4) è più lungo; uno opposto a un
// doppietto, o a niente, è più corto. I fattori vengono dalle misure NIST di PCl5, PF5, SF4, ClF3 e BrF5.
export function fattoreTrans(an, dirs, b) {
  let f = 1;
  for (const [x, y] of [[b.a, b.b], [b.b, b.a]]) {
    const X = an.atoms[x], v = X.vsepr;
    if (!v || v.SN < 5 || !(v.SN === 5 || v.E > 0)) continue;
    const d = dirs[x].nb.get(y);
    if (!d) continue;
    let trans = false;
    for (const [j, u] of dirs[x].nb) if (j !== y && dot(d, u) < -0.94) trans = true;
    f *= trans ? 1.025 : 0.97;
  }
  return f;
}

// ---------------------------------------------------------------- 3. costruzione 3D
const vdw = a => (a.e.rvdw || 180) / 100;
// i sistemi di anelli (anelli che condividono atomi), dal più grande
function sistemiAnelli(an) {
  const rings = an.anelli || [], groups = [];
  rings.forEach((r, k) => {
    const hit = groups.filter(g => g.rings.some(x => rings[x].atoms.some(i => r.atoms.includes(i))));
    const g = { rings: [k], atoms: new Set(r.atoms) };
    for (const h of hit) { h.rings.forEach(x => g.rings.push(x)); h.atoms.forEach(i => g.atoms.add(i)); groups.splice(groups.indexOf(h), 1); }
    groups.push(g);
  });
  return groups.sort((x, y) => y.atoms.size - x.atoms.size);
}
const planareAtomo = a => a.arom || a.vsepr?.planare || (a.vsepr?.SN === 3) || (a.vsepr?.SN === 2);
// coordinate di un sistema di anelli nel suo riferimento: il primo anello da modello, gli altri attaccati ai lati
// autovalori e autovettori di una matrice simmetrica (metodo di Jacobi, per matrici piccole)
function jacobiN(A0) {
  const n = A0.length, A = A0.map(r => r.slice()), V = A0.map((r, i) => r.map((_, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += A[p][q] * A[p][q];
    if (off < 1e-20) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(A[p][q]) < 1e-300) continue;
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const c = 1 / Math.sqrt(t * t + 1), sn = t * c;
      for (let k = 0; k < n; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - sn * akq; A[k][q] = sn * akp + c * akq; }
      for (let k = 0; k < n; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - sn * aqk; A[q][k] = sn * apk + c * aqk; }
      for (let k = 0; k < n; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - sn * vkq; V[k][q] = sn * vkp + c * vkq; }
    }
  }
  return { vals: A.map((r, i) => r[i]), vecs: V };
}
// Gabbie e ponti (cubano, adamantano, norbornano): gli anelli non si stendono in un piano. Le coordinate di partenza
// vengono dagli autovettori del laplaciano del grafo (per il cubano danno proprio un cubo); l'ottimizzazione fa il resto
const gabbia = (an, g) => {
  const rings = g.rings.map(k => an.anelli[k].atoms);
  for (const i of g.atoms) if (rings.filter(r => r.includes(i)).length >= 3) return true;
  for (let x = 0; x < rings.length; x++) for (let y = x + 1; y < rings.length; y++) if (rings[x].filter(i => rings[y].includes(i)).length >= 3) return true;
  return false;
};
function spettrale(an, g, lens) {
  const ids = [...g.atoms], n = ids.length, idx = new Map(ids.map((x, k) => [x, k]));
  const Lm = Array.from({ length: n }, () => new Array(n).fill(0));
  for (const i of ids) for (const { j } of an.atoms[i].cov) if (idx.has(j)) { Lm[idx.get(i)][idx.get(j)] = -1; Lm[idx.get(i)][idx.get(i)] += 1; }
  const { vals, vecs } = jacobiN(Lm);
  const cols = vals.map((_, k) => k).sort((a, b) => vals[a] - vals[b]).slice(1, 4);
  const P = new Map(ids.map((x, k) => [x, cols.map(c => vecs[k][c])]));
  let dm = 0, tm = 0, nb = 0;
  for (const i of ids) for (const { j } of an.atoms[i].cov) if (idx.has(j) && i < j) { dm += len(sub(P.get(i), P.get(j))); tm += lens(i, j); nb++; }
  const k = nb && dm > 1e-9 ? tm / dm : 1;
  for (const [i, p] of P) P.set(i, mul(p, k));
  return P;
}
function modelloAnelli(an, g, lens, flip) {
  if (gabbia(an, g)) return spettrale(an, g, lens);
  const rings = an.anelli, P = new Map();
  const ordered = g.rings.slice().sort((x, y) => rings[y].atoms.length - rings[x].atoms.length);
  const first = rings[ordered[0]];
  const planar = r => r.atoms.filter(i => planareAtomo(an.atoms[i])).length * 2 >= r.atoms.length || r.atoms.length < 5;
  const media = r => r.atoms.reduce((s, i, k) => s + lens(i, r.atoms[(k + 1) % r.atoms.length]), 0) / r.atoms.length;
  const n0 = first.atoms.length, d0 = media(first);
  if (n0 === 6 && !planar(first)) {
    // sedia: angoli di circa 111°; flip sceglie quale delle due sedie (si prova anche l'altra)
    const h = 0.1492 * d0, R = Math.sqrt(d0 * d0 - 4 * h * h);
    first.atoms.forEach((i, k) => P.set(i, [R * Math.cos(k * Math.PI / 3), R * Math.sin(k * Math.PI / 3), (k % 2 ? -h : h) * (flip ? -1 : 1)]));
  } else {
    const R = d0 / (2 * Math.sin(Math.PI / n0));
    first.atoms.forEach((i, k) => {
      const z = n0 === 5 && !planar(first) && k === 0 ? 0.45 * (flip ? -1 : 1) : 0;
      P.set(i, [R * Math.cos(2 * Math.PI * k / n0), R * Math.sin(2 * Math.PI * k / n0), z]);
    });
  }
  // anelli fusi: il nuovo anello è un poligono nello stesso piano, dall'altra parte del lato in comune; spiro: in un
  // piano perpendicolare; ponti: gli atomi mancanti si lasciano alla costruzione atomo per atomo
  let added = true;
  const done = new Set([ordered[0]]);
  while (added) {
    added = false;
    for (const k of ordered) {
      if (done.has(k)) continue;
      const r = rings[k], have = r.atoms.filter(i => P.has(i));
      if (!have.length) continue;
      done.add(k); added = true;
      const n = r.atoms.length, d = media(r), R = d / (2 * Math.sin(Math.PI / n));
      const cen = [...P.values()].reduce((s, p) => add(s, p), [0, 0, 0]).map(v => v / P.size);
      if (have.length === 2) {
        const [x, y] = have, ix = r.atoms.indexOf(x), iy = r.atoms.indexOf(y);
        if (Math.abs(ix - iy) !== 1 && Math.abs(ix - iy) !== n - 1) continue;
        const px = P.get(x), py = P.get(y), mid = mul(add(px, py), 0.5);
        const e2 = unit(sub(py, px));
        let e1 = sub(mid, cen); e1 = sub(e1, mul(e2, dot(e1, e2)));
        e1 = len(e1) > 1e-6 ? unit(e1) : unit(cross(e2, [0, 0, 1]));
        // il centro del nuovo poligono è oltre il lato comune; si gira da y allontanandosi da x
        const c = add(mid, mul(e1, R * Math.cos(Math.PI / n)));
        const ang = p => { const v = sub(p, c); return Math.atan2(dot(v, e2), dot(v, e1)); };
        const tx = ang(px), ty = ang(py);
        let dt = ty - tx; while (dt > Math.PI) dt -= 2 * Math.PI; while (dt <= -Math.PI) dt += 2 * Math.PI;
        const s = Math.sign(dt) || 1, dir = r.atoms[(iy + 1) % n] === x ? -1 : 1;
        for (let k = 1; k <= n - 2; k++) {
          const i = r.atoms[((iy + dir * k) % n + n) % n];
          if (P.has(i)) continue;
          const t = ty + s * k * 2 * Math.PI / n;
          P.set(i, add(c, add(mul(e1, R * Math.cos(t)), mul(e2, R * Math.sin(t)))));
        }
      } else if (have.length === 1) {
        // spiro: il nuovo anello in un piano perpendicolare, dalla parte opposta al centro del primo
        const x = have[0], px = P.get(x), out = unit(sub(px, cen));
        const e2 = unit(cross(out, Math.abs(out[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
        const c = add(px, mul(out, R)), ix = r.atoms.indexOf(x);
        for (let k = 1; k < n; k++) {
          const i = r.atoms[(ix + k) % n], t = Math.PI + 2 * Math.PI * k / n;
          if (!P.has(i)) P.set(i, add(c, add(mul(out, R * Math.cos(t)), mul(e2, R * Math.sin(t)))));
        }
      }
    }
  }
  return P;
}

// Legami singoli tra due atomi con doppietti e un solo sostituente ciascuno (H–O–O–H, Cl–S–S–Cl, R–O–O–R): i doppietti
// si respingono e la molecola si apre "a libro", con un diedro di circa 112° (O–O, NIST: H2O2 112-120°) o 90° (S–S)
export function diedroLibro(an, x, y) {
  const X = an.atoms[x], Y = an.atoms[y];
  if (!(X.lp >= 1 && Y.lp >= 1 && X.vsepr?.SN === 4 && Y.vsepr?.SN === 4 && X.sigma === 2 && Y.sigma === 2)) return null;
  return X.e.s === 'O' && Y.e.s === 'O' ? 112 : 88;
}
// C(=O)–O–R (acidi carbossilici, esteri): il sostituente sull'ossigeno sta dalla parte del C=O (conformazione cis)
function esterCis(an, p, a, g, c) {
  const P = an.atoms[p], A = an.atoms[a];
  const carbonile = (C, O) => C.e.s === 'C' && O.e.s === 'O' && C.cov.some(x => x.j === O.i && x.b.order === 2);
  if (P.e.s === 'C' && A.e.s === 'O' && A.sigma === 2) return carbonile(P, an.atoms[g]) && c !== p;
  if (A.e.s === 'C' && P.e.s === 'O' && P.sigma === 2) return carbonile(A, an.atoms[c]) && g !== a;
  return false;
}
// punteggio di una rotazione attorno al legame p–a (torsioni preferite e niente scontri)
function punteggioTorsione(an, pos, a, p, cand, ctx) {
  const A = an.atoms[a], Pp = an.atoms[p];
  const bond = A.cov.find(x => x.j === p).b;
  const o = an.risonanza?.ordini ? an.risonanza.ordini[bond.i] : bond.order;
  const doppio = o >= 1.9 && !bond.arom, planari = planareAtomo(A) && planareAtomo(Pp);
  const libro = !doppio && o < 1.2 ? diedroLibro(an, a, p) : null;
  let s = 0;
  const gs = Pp.cov.filter(x => x.j !== a && pos[x.j]).map(x => x.j);
  for (const [c, pc] of cand) {
    for (const g of gs) {
      const phi = diedro(pos[g], pos[p], pos[a], pc) / DEG;
      const heavy = an.atoms[g].e.s !== 'H' && an.atoms[c].e.s !== 'H';
      if (doppio) {
        s += 3 * (1 - Math.cos(2 * phi));
        const st = ctx.ez.get(bond.i);
        if (st && st.top.has(g) && st.top.has(c)) s += 6 * (1 - Math.cos(phi - (st.voluto === 'Z' ? 0 : Math.PI))) / 2;
      } else if (libro) s += 4 * (1 - Math.cos(Math.abs(phi) - libro / DEG));
      else if (esterCis(an, p, a, g, an.atoms[c].i)) s += 4 * (1 - Math.cos(phi));
      else if (planari) s += (1 - Math.cos(2 * phi)) + (heavy ? 0.4 * (1 + Math.cos(phi)) : 0);
      else s += 1 + Math.cos(3 * phi) + (heavy ? 0.5 * (1 + Math.cos(phi)) : 0);
    }
    for (let x = 0; x < pos.length; x++) {
      if (!pos[x] || x === a || x === c) continue;
      const d = len(sub(pos[x], pc)), lim = 0.72 * (vdw(an.atoms[x]) + vdw(an.atoms[c]));
      if (d < lim) s += 20 * (lim - d) * (lim - d);
    }
  }
  return s;
}

// ottimizza solo alcuni atomi (lo scheletro di una gabbia), con i termini che li riguardano tutti
function rilassa(an, dirs, lens, ids, pos) {
  const set = new Set(ids), map = new Map(ids.map((x, k) => [x, k]));
  const T = termini(an, dirs, lens, pos);
  const keep = arr => arr.every(i => set.has(i));
  const R = {
    bonds: T.bonds.filter(t => keep([t[0], t[1]])).map(t => [map.get(t[0]), map.get(t[1]), t[2], t[3]]),
    angles: T.angles.filter(t => keep([t[0], t[1], t[2]])).map(t => [map.get(t[0]), map.get(t[1]), map.get(t[2]), t[3], t[4]]),
    planes: [], tors: [], chir: [], hb: [],
    pairs: T.pairs.filter(t => keep([t[0], t[1]])).map(t => [map.get(t[0]), map.get(t[1]), t[2]]),
  };
  const { pos: p } = minimizza(R, ids.map(i => pos[i]), 1500);
  ids.forEach((i, k) => { pos[i] = p[k]; });
}
function costruisci(an, dirs, lens, flip, P) {
  const n = an.atoms.length, pos = new Array(n).fill(null);
  const ez = new Map();
  for (const d of an.stereo?.doppi || []) ez.set(d.b, { top: new Set([d.ta, d.tb]), voluto: d.voluto || 'E' });
  const ctx = { ez };
  const sys = sistemiAnelli(an);
  const sysOf = new Map();
  sys.forEach((g, k) => g.atoms.forEach(i => sysOf.set(i, k)));
  const placedSys = new Set();
  const stereoVoluto = new Map((an.stereo?.centri || []).filter(c => c.voluto).map(c => [c.i, c]));
  // un blocco di anelli messo al suo posto: l'atomo c in pc, con la direzione verso fuori dall'anello lungo out
  const mettiBlocco = (k, c, pc, out, padre) => {
    const M = modelloAnelli(an, sys[k], lens, flip);
    const cen = [...M.values()].reduce((s, p) => add(s, p), [0, 0, 0]).map(v => v / M.size);
    let R = I3;
    if (c != null) {
      const loc = unit(sub(M.get(c), cen));
      R = rotTra(loc, out);
      // giro attorno a out: il migliore contro gli scontri e per le torsioni
      let best = null;
      for (let t = 0; t < 24; t++) {
        const Rt = mm(rotAsse(out, t * Math.PI / 12), R);
        const cand = [...M].filter(([i]) => i !== c).map(([i, p]) => [i, add(pc, app(Rt, sub(p, M.get(c))))]);
        const sc = padre != null ? punteggioTorsione(an, pos, c, padre, cand.filter(([i]) => an.atoms[c].cov.some(x => x.j === i)), ctx) : 0;
        let clash = 0;
        for (const [i, p] of cand) for (let x = 0; x < n; x++) if (pos[x] && x !== c) { const d = len(sub(pos[x], p)), lim = 0.8 * (vdw(an.atoms[x]) + vdw(an.atoms[i])); if (d < lim) clash += 20 * (lim - d) ** 2; }
        if (!best || sc + clash < best.s) best = { s: sc + clash, R: Rt };
      }
      R = best.R;
      for (const [i, p] of M) pos[i] = i === c ? pc : add(pc, app(R, sub(p, M.get(c))));
    } else for (const [i, p] of M) pos[i] = sub(p, cen);
    if (gabbia(an, sys[k])) rilassa(an, dirs, lens, [...sys[k].atoms], pos);
    placedSys.add(k);
  };
  const comp = an.componenti;
  let offset = 0;
  for (const C of comp) {
    const atomsC = C.atoms;
    // radice: un atomo del sistema di anelli più grande, oppure l'atomo con più legami
    const ringRoot = sys.findIndex(g => atomsC.includes([...g.atoms][0]));
    let queue = [];
    if (ringRoot >= 0) {
      mettiBlocco(ringRoot, null);
      queue = [...sys[ringRoot].atoms];
    } else {
      const root = atomsC.slice().sort((x, y) => an.atoms[y].sigma - an.atoms[x].sigma || an.atoms[y].e.z - an.atoms[x].e.z)[0];
      pos[root] = [0, 0, 0];
      queue = [root];
    }
    const visto = new Set();
    while (queue.length) {
      const a = queue.shift();
      if (visto.has(a)) continue;
      visto.add(a);
      const A = an.atoms[a], D = dirs[a];
      const placed = A.cov.filter(x => pos[x.j]), todo = A.cov.filter(x => !pos[x.j]);
      if (!todo.length) continue;
      let R;
      if (placed.length >= 2) R = allineaSpecchio(placed.map(x => D.nb.get(x.j)), placed.map(x => unit(sub(pos[x.j], pos[a]))));
      else if (placed.length === 1) {
        const p = placed[0].j, target = unit(sub(pos[p], pos[a])), R0 = rotTra(D.nb.get(p), target);
        let best = null;
        for (let t = 0; t < 72; t++) {
          const Rt = mm(rotAsse(target, t * Math.PI / 36), R0);
          const cand = todo.map(x => [x.j, add(pos[a], mul(app(Rt, D.nb.get(x.j)), lens(a, x.j)))]);
          const sc = punteggioTorsione(an, pos, a, p, cand, ctx);
          if (!best || sc < best.s - 1e-9) best = { s: sc, R: Rt };
        }
        R = best.R;
      } else R = I3;
      let cand = todo.map(x => [x.j, add(pos[a], mul(app(R, D.nb.get(x.j)), lens(a, x.j)))]);
      // stereocentro con R/S voluto: se esce al contrario si scambiano due sostituenti ancora da mettere
      const sv = stereoVoluto.get(a);
      if (sv && cand.length >= 2) {
        const tmp = pos.slice();
        cand.forEach(([j, p]) => { tmp[j] = p; });
        if (sv.ordine.every(j => tmp[j]) && descrittoreRS(tmp, a, sv.ordine) !== sv.voluto) {
          const nonRing = cand.filter(([j]) => sysOf.get(j) == null || sysOf.get(j) !== sysOf.get(a));
          const [x, y] = (nonRing.length >= 2 ? nonRing : cand).slice(0, 2);
          const px = x[1]; x[1] = y[1]; y[1] = px;
        }
      }
      for (const [j, p] of cand) {
        if (pos[j]) continue;
        const k = sysOf.get(j);
        if (k != null && !placedSys.has(k)) {
          mettiBlocco(k, j, p, unit(sub(pos[a], p)), a);
          queue.push(...sys[k].atoms);
        } else { pos[j] = p; queue.push(j); }
      }
    }
    // le parti staccate (ioni di un sale, molecole unite da legami a idrogeno) una accanto all'altra
    if (comp.length > 1) {
      const xs = atomsC.map(i => pos[i][0]), minx = Math.min(...xs), maxx = Math.max(...xs);
      const shift = offset - minx;
      atomsC.forEach(i => { pos[i] = add(pos[i], [shift, 0, 0]); });
      offset += maxx - minx + 3.2;
    }
  }
  return pos;
}

// ---------------------------------------------------------------- campo di forze e ottimizzazione
function termini(an, dirs, lens, pos0) {
  const T = { bonds: [], angles: [], planes: [], tors: [], chir: [], hb: [], pairs: [] };
  const n = an.atoms.length;
  for (const b of an.bonds) if (b.kind === 'cov') T.bonds.push([b.a, b.b, lens(b.a, b.b), 400]);
  // negli anelli piccoli (3, 4, 5 atomi) l'angolo interno è quello del poligono (60°, 90°, 108°): la tensione dell'anello
  // vince sulla VSEPR
  const piccoli = (an.anelli || []).filter(r => r.atoms.length <= 5);
  const interno = (c, x, y) => {
    const r = piccoli.find(r => { const k = r.atoms.indexOf(c), n = r.atoms.length; return k >= 0 && [r.atoms[(k + 1) % n], r.atoms[(k + n - 1) % n]].sort().join() === [x, y].sort().join(); });
    return r ? (r.atoms.length - 2) * Math.PI / r.atoms.length : null;
  };
  for (const a of an.atoms) {
    const nb = a.cov.map(x => x.j);
    for (let x = 0; x < nb.length; x++) for (let y = x + 1; y < nb.length; y++) {
      const u = dirs[a.i].nb.get(nb[x]), v = dirs[a.i].nb.get(nb[y]);
      const th = interno(a.i, nb[x], nb[y]) ?? Math.acos(Math.max(-1, Math.min(1, dot(u, v))));
      T.angles.push([nb[x], a.i, nb[y], th, th > 179 / DEG ? 1 : 0]);
    }
    if (nb.length === 3 && (planareAtomo(a) || a.vsepr?.SN === 3)) T.planes.push([a.i, nb[0], nb[1], nb[2]]);
  }
  const ord = an.risonanza?.ordini;
  for (const b of an.bonds) {
    if (b.kind !== 'cov') continue;
    const A = an.atoms[b.a], B = an.atoms[b.b];
    const o = ord ? ord[b.i] : b.order;
    const ia = A.cov.filter(x => x.j !== b.b).map(x => x.j), ib = B.cov.filter(x => x.j !== b.a).map(x => x.j);
    // attorno a un atomo lineare (sp) la torsione non ha senso
    if (!ia.length || !ib.length || o >= 2.9 || A.vsepr?.SN === 2 || B.vsepr?.SN === 2) continue;
    // ogni termine: [i, j, k, l, n, k, fase] con energia k·(1 − cos(n·φ − fase))
    const libro = o < 1.2 ? diedroLibro(an, b.a, b.b) : null;
    if (libro) {
      // H–O–O–H, Cl–S–S–Cl: "a libro", dalla parte in cui la costruzione l'ha aperto
      const [i, l] = [ia[0], ib[0]], s = Math.sign(diedro(pos0[i], pos0[b.a], pos0[b.b], pos0[l])) || 1;
      T.tors.push([i, b.a, b.b, l, 1, 3, s * libro / DEG]);
      continue;
    }
    let kind;
    if ((o >= 1.3 || b.arom) && planareAtomo(A) && planareAtomo(B)) kind = [2, o >= 1.9 ? 8 : 4, 0];
    else if (planareAtomo(A) && planareAtomo(B)) kind = [2, 1.5, 0];
    else if (!planareAtomo(A) && !planareAtomo(B)) kind = [3, 0.35, Math.PI];
    else continue;
    for (const i of ia) for (const l of ib) T.tors.push([i, b.a, b.b, l, kind[0], kind[1], kind[2]]);
  }
  for (const c of an.stereo?.centri || []) {
    const o = c.ordine, p = pos0;
    if (!o.every(j => p[j])) continue;
    const v = [0, 1, 2].map(k => sub(p[o[k]], p[c.i])), t = dot(v[0], cross(v[1], v[2]));
    T.chir.push([c.i, o[0], o[1], o[2], Math.sign(t) || 1]);
  }
  for (const b of an.bonds) if (b.kind === 'hb') {
    const [h, acc] = an.atoms[b.a].e.s === 'H' ? [b.a, b.b] : [b.b, b.a];
    const don = an.atoms[h].cov[0]?.j;
    T.hb.push([h, acc, don]);
  }
  // coppie che non sono legate (né separate da un solo atomo): solo repulsione se troppo vicine
  const near = Array.from({ length: n }, () => new Set());
  for (const b of an.bonds) if (b.kind === 'cov') { near[b.a].add(b.b); near[b.b].add(b.a); }
  const n13 = near.map((s, i) => { const o = new Set(s); s.forEach(j => near[j].forEach(k => o.add(k))); o.delete(i); return o; });
  const n14 = n13.map((s, i) => { const o = new Set(); s.forEach(j => near[j].forEach(k => { if (!s.has(k) && k !== i) o.add(k); })); return o; });
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (n13[i].has(j)) continue;
    const s = n14[i].has(j) ? 0.62 : 0.78;
    T.pairs.push([i, j, s * (vdw(an.atoms[i]) + vdw(an.atoms[j]))]);
  }
  return T;
}
// energia e gradiente (x: Float64Array di 3n coordinate)
function energia(T, x, g) {
  g.fill(0);
  let E = 0;
  const P = i => [x[3 * i], x[3 * i + 1], x[3 * i + 2]];
  const G = (i, v, s) => { g[3 * i] += v[0] * s; g[3 * i + 1] += v[1] * s; g[3 * i + 2] += v[2] * s; };
  for (const [i, j, r0, k] of T.bonds) {
    const d = sub(P(i), P(j)), r = len(d) || 1e-9, e = r - r0;
    E += k * e * e;
    G(i, d, 2 * k * e / r); G(j, d, -2 * k * e / r);
  }
  for (const [i, c, j, th0, lin] of T.angles) {
    const u = sub(P(i), P(c)), v = sub(P(j), P(c)), lu = len(u) || 1e-9, lv = len(v) || 1e-9;
    const cs = Math.max(-1, Math.min(1, dot(u, v) / (lu * lv)));
    const dci = sub(mul(v, 1 / (lu * lv)), mul(u, cs / (lu * lu))), dcj = sub(mul(u, 1 / (lu * lv)), mul(v, cs / (lv * lv)));
    let dEdc;
    if (lin) { const k = 120; E += k * (1 + cs); dEdc = k; }
    else {
      const th = Math.acos(cs), k = 120, sn = Math.max(Math.sqrt(1 - cs * cs), 1e-6);
      E += k * (th - th0) * (th - th0);
      dEdc = -2 * k * (th - th0) / sn;
    }
    G(i, dci, dEdc); G(j, dcj, dEdc); G(c, add(dci, dcj), -dEdc);
  }
  for (const [c, a, b, d] of T.planes) {
    const pa = sub(P(a), P(c)), pb = sub(P(b), P(c)), pd = sub(P(d), P(c));
    const V = dot(pa, cross(pb, pd)), k = 40;
    E += k * V * V;
    const s = 2 * k * V, ga = cross(pb, pd), gb = cross(pd, pa), gd = cross(pa, pb);
    G(a, ga, s); G(b, gb, s); G(d, gd, s); G(c, add(add(ga, gb), gd), -s);
  }
  for (const [i, j, k, l, nn, kk, ph] of T.tors) {
    const b1 = sub(P(j), P(i)), b2 = sub(P(k), P(j)), b3 = sub(P(l), P(k));
    const n1 = cross(b1, b2), n2 = cross(b2, b3), lb2 = len(b2) || 1e-9;
    const n1s = dot(n1, n1) || 1e-12, n2s = dot(n2, n2) || 1e-12;
    const phi = Math.atan2(lb2 * dot(b1, n2), dot(n1, n2));
    // n = 2, fase 0: minimi a 0° e 180° (doppi legami, anelli planari); n = 3, fase π: sfalsate; n = 1: diedro fisso
    const e = kk * (1 - Math.cos(nn * phi - ph)), dE = kk * nn * Math.sin(nn * phi - ph);
    E += e;
    const gi = mul(n1, -lb2 / n1s), gl = mul(n2, lb2 / n2s);
    const f1 = dot(b1, b2) / (lb2 * lb2), f3 = dot(b3, b2) / (lb2 * lb2);
    const gj = add(mul(gi, -(f1 + 1)), mul(gl, f3)), gk = add(mul(gl, -(f3 + 1)), mul(gi, f1));
    G(i, gi, dE); G(j, gj, dE); G(k, gk, dE); G(l, gl, dE);
  }
  for (const [c, a, b, d, sign] of T.chir) {
    const pa = sub(P(a), P(c)), pb = sub(P(b), P(c)), pd = sub(P(d), P(c));
    const V = dot(pa, cross(pb, pd)) * sign;
    if (V > 0.3) continue;
    const k = 60, e = 0.3 - V;
    E += k * e * e;
    const s = -2 * k * e * sign, ga = cross(pb, pd), gb = cross(pd, pa), gd = cross(pa, pb);
    G(a, ga, s); G(b, gb, s); G(d, gd, s); G(c, add(add(ga, gb), gd), -s);
  }
  for (const [h, acc, don] of T.hb) {
    const d = sub(P(h), P(acc)), r = len(d) || 1e-9, e = r - 1.9, k = 40;
    E += k * e * e; G(h, d, 2 * k * e / r); G(acc, d, -2 * k * e / r);
    if (don != null) {
      const u = sub(P(don), P(h)), v = sub(P(acc), P(h)), lu = len(u) || 1e-9, lv = len(v) || 1e-9, cs = dot(u, v) / (lu * lv), kk = 15;
      E += kk * (1 + cs);
      const dci = sub(mul(v, 1 / (lu * lv)), mul(u, cs / (lu * lu))), dcj = sub(mul(u, 1 / (lu * lv)), mul(v, cs / (lv * lv)));
      G(don, dci, kk); G(acc, dcj, kk); G(h, add(dci, dcj), -kk);
    }
  }
  for (const [i, j, d0] of T.pairs) {
    const dx = x[3 * i] - x[3 * j], dy = x[3 * i + 1] - x[3 * j + 1], dz = x[3 * i + 2] - x[3 * j + 2];
    const r2 = dx * dx + dy * dy + dz * dz;
    if (r2 >= d0 * d0) continue;
    const r = Math.sqrt(r2) || 1e-9, e = d0 - r, k = 60;
    E += k * e * e;
    const s = -2 * k * e / r;
    g[3 * i] += dx * s; g[3 * i + 1] += dy * s; g[3 * i + 2] += dz * s;
    g[3 * j] -= dx * s; g[3 * j + 1] -= dy * s; g[3 * j + 2] -= dz * s;
  }
  return E;
}
// L-BFGS con ricerca lineare all'indietro; gli spostamenti restano piccoli (la costruzione è già vicina al risultato)
function minimizza(T, pos, iter = 800) {
  const n = pos.length, x = new Float64Array(3 * n);
  pos.forEach((p, i) => { x[3 * i] = p[0]; x[3 * i + 1] = p[1]; x[3 * i + 2] = p[2]; });
  const g = new Float64Array(3 * n), gn = new Float64Array(3 * n), xn = new Float64Array(3 * n);
  let E = energia(T, x, g), lastIter = 0;
  const S = [], Y = [], m = 8;
  for (let it = 0; it < iter; it++) {
    lastIter = it;
    let gmax = 0;
    for (let k = 0; k < g.length; k++) gmax = Math.max(gmax, Math.abs(g[k]));
    if (gmax < 1e-5) break;
    // direzione L-BFGS
    const q = Float64Array.from(g), al = [];
    for (let k = S.length - 1; k >= 0; k--) { const rho = 1 / dotF(Y[k], S[k]); const a = rho * dotF(S[k], q); al[k] = a; for (let t = 0; t < q.length; t++) q[t] -= a * Y[k][t]; }
    if (S.length) { const gam = dotF(S[S.length - 1], Y[Y.length - 1]) / dotF(Y[Y.length - 1], Y[Y.length - 1]); for (let t = 0; t < q.length; t++) q[t] *= gam; }
    else { const s = 0.02 / gmax; for (let t = 0; t < q.length; t++) q[t] *= s; }
    for (let k = 0; k < S.length; k++) { const rho = 1 / dotF(Y[k], S[k]); const b = rho * dotF(Y[k], q); for (let t = 0; t < q.length; t++) q[t] += S[k][t] * (al[k] - b); }
    let dmax = 0;
    for (let t = 0; t < q.length; t++) dmax = Math.max(dmax, Math.abs(q[t]));
    let step = dmax > 0.3 ? 0.3 / dmax : 1;
    const slope = -dotF(g, q);
    if (slope >= 0) { S.length = 0; Y.length = 0; continue; }
    let En;
    for (let ls = 0; ls < 30; ls++) {
      for (let t = 0; t < x.length; t++) xn[t] = x[t] - step * q[t];
      En = energia(T, xn, gn);
      if (En <= E + 1e-4 * step * slope) break;
      step *= 0.5;
    }
    if (!(En < E + 1e-12)) { if (!S.length) break; S.length = 0; Y.length = 0; continue; }
    const s = new Float64Array(x.length), y = new Float64Array(x.length);
    for (let t = 0; t < x.length; t++) { s[t] = xn[t] - x[t]; y[t] = gn[t] - g[t]; }
    if (dotF(s, y) > 1e-12) { S.push(s); Y.push(y); if (S.length > m) { S.shift(); Y.shift(); } }
    x.set(xn); g.set(gn); E = En;
  }
  return { pos: pos.map((_, i) => [x[3 * i], x[3 * i + 1], x[3 * i + 2]]), E, iter: lastIter };
}
const dotF = (a, b) => { let s = 0; for (let k = 0; k < a.length; k++) s += a[k] * b[k]; return s; };

// ---------------------------------------------------------------- la geometria completa
// an: l'analisi di chem.js (senza errori). Restituisce posizioni (Å), direzioni dei doppietti, misure
export function geometria(an, P = PARAM) {
  const dirs = direzioni(an, P);
  const L = new Map();
  for (const b of an.bonds) if (b.kind === 'cov') { const r = lunghezzaLegame(an, b, P) * fattoreTrans(an, dirs, b); L.set(`${b.a}|${b.b}`, r); L.set(`${b.b}|${b.a}`, r); }
  const lens = (i, j) => L.get(`${i}|${j}`) ?? 1.5;
  // gli anelli saturi a sei hanno due sedie: si prova anche l'altra e si tiene quella con meno sostituenti pesanti
  // in posizione assiale (come nel glucosio β, tutto equatoriale)
  const sedie = (an.anelli || []).some(r => r.atoms.length === 6 && r.atoms.filter(i => planareAtomo(an.atoms[i])).length * 2 < 6);
  let best = null;
  for (const flip of sedie ? [false, true] : [false]) {
    const pos0 = costruisci(an, dirs, lens, flip, P);
    const T = termini(an, dirs, lens, pos0);
    const { pos, E } = minimizza(T, pos0);
    const ax = assialiPesanti(an, pos);
    if (!best || ax < best.ax || (ax === best.ax && E < best.E)) best = { pos, E, ax };
  }
  const pos = centra(best.pos);
  return { pos, lp: doppietti(an, dirs, pos), misure: misure(an, pos), energia: best.E };
}
function centra(pos) {
  const c = pos.reduce((s, p) => add(s, p), [0, 0, 0]).map(v => v / pos.length);
  return pos.map(p => sub(p, c));
}
function assialiPesanti(an, pos) {
  let n = 0;
  for (const r of an.anelli || []) {
    if (r.atoms.length !== 6) continue;
    const ps = r.atoms.map(i => pos[i]), c = ps.reduce((s, p) => add(s, p), [0, 0, 0]).map(v => v / 6);
    let nrm = [0, 0, 0];
    for (let k = 0; k < 6; k++) nrm = add(nrm, cross(sub(ps[k], c), sub(ps[(k + 1) % 6], c)));
    nrm = unit(nrm);
    for (const i of r.atoms) for (const { j } of an.atoms[i].cov) {
      if (r.atoms.includes(j) || an.atoms[j].e.s === 'H') continue;
      if (Math.abs(dot(unit(sub(pos[j], pos[i])), nrm)) > 0.75) n++;
    }
  }
  return n;
}
// le direzioni dei doppietti nella molecola finita: il sistema dei domini di ogni atomo ruotato sui legami veri
function doppietti(an, dirs, pos) {
  return an.atoms.map(a => {
    const D = dirs[a.i];
    if (!D.lp.length) return [];
    const nb = a.cov.map(x => x.j);
    let R = I3;
    if (nb.length >= 2) R = allineaSpecchio(nb.map(j => D.nb.get(j)), nb.map(j => unit(sub(pos[j], pos[a.i]))));
    else if (nb.length === 1) R = rotTra(D.nb.get(nb[0]), unit(sub(pos[nb[0]], pos[a.i])));
    return D.lp.map(v => app(R, v));
  });
}
// lunghezze (pm), angoli attorno a ogni atomo, diedri lungo i legami tra atomi pesanti
export function misure(an, pos) {
  const legami = an.bonds.filter(b => b.kind === 'cov').map(b => ({ b: b.i, a: b.a, c: b.b, pm: 100 * len(sub(pos[b.a], pos[b.b])) }));
  const angoli = [];
  for (const a of an.atoms) {
    const nb = a.cov.map(x => x.j);
    for (let x = 0; x < nb.length; x++) for (let y = x + 1; y < nb.length; y++) angoli.push({ centro: a.i, a: nb[x], b: nb[y], gradi: angolo(pos[nb[x]], pos[a.i], pos[nb[y]]) });
  }
  const diedri = [];
  for (const b of an.bonds) {
    if (b.kind !== 'cov') continue;
    const A = an.atoms[b.a], B = an.atoms[b.b];
    for (const x of A.cov) for (const y of B.cov) if (x.j !== b.b && y.j !== b.a) diedri.push({ a: x.j, b: b.a, c: b.b, d: y.j, gradi: diedro(pos[x.j], pos[b.a], pos[b.b], pos[y.j]) });
  }
  return { legami, angoli, diedri };
}

// ---------------------------------------------------------------- polarità
// Dipoli dei legami (verso l'atomo più elettronegativo, grandi come Δχ) più le cariche formali medie della risonanza
// (che spiegano perché O3 è polare). La freccia va verso la parte negativa, come nei libri (δ+ → δ−).
export function polarita(an, geo) {
  const pos = Array.isArray(geo) ? geo : geo.pos;
  if (an.tipo !== 'molecola') return { definita: false, motivo: an.tipo === 'ione' ? 'per uno ione la polarità non si definisce come per le molecole neutre' : 'nei composti ionici ci sono ioni, non molecole' };
  let v = [0, 0, 0];
  const dipoli = [];
  for (const b of an.bonds) {
    if (b.kind !== 'cov') continue;
    const A = an.atoms[b.a], B = an.atoms[b.b];
    if (A.e.en == null || B.e.en == null) continue;
    const d = B.e.en - A.e.en;
    if (Math.abs(d) < 1e-9) continue;
    const [neg, pos_] = d > 0 ? [b.b, b.a] : [b.a, b.b];
    const u = unit(sub(pos[neg], pos[pos_]));
    v = add(v, mul(u, Math.abs(d)));
    dipoli.push({ da: pos_, a: neg, dchi: Math.abs(d) });
  }
  const q = an.risonanza?.cariche || an.atoms.map(a => a.fc);
  q.forEach((c, i) => { if (c) v = sub(v, mul(pos[i], c)); });
  const m = len(v), polare = m > 0.05;
  return { definita: true, polare, vettore: polare ? unit(v) : [0, 0, 0], intensita: m, dipoli };
}

// ---------------------------------------------------------------- reticoli dei composti ionici
// Tipi di reticolo: salgemma (NaCl), cloruro di cesio, blenda (ZnS), fluorite (CaF2), antifluorite (Na2O), rutilo
// (TiO2). Prima i composti noti, poi il rapporto tra i raggi ionici (Shannon). Con ioni poliatomici: disposizione
// schematica dello stesso tipo, con la scritta (la cella vera di CaCO3, KMnO4… è più complicata).
const NOTI = {
  salgemma: ['NaCl', 'KCl', 'LiF', 'NaF', 'KF', 'KBr', 'NaBr', 'LiCl', 'LiBr', 'LiI', 'NaI', 'KI', 'RbCl', 'RbBr', 'RbI', 'MgO', 'CaO', 'SrO', 'BaO', 'NiO', 'FeO', 'MnO', 'CoO', 'AgCl', 'AgBr', 'AgF', 'PbS', 'MgS', 'CaS', 'BaS'],
  'cloruro di cesio': ['CsCl', 'CsBr', 'CsI', 'TlCl', 'TlBr'],
  blenda: ['ZnS', 'CuCl', 'CuBr', 'CuI', 'AgI', 'ZnSe', 'CdS', 'BeS', 'GaAs'],
  fluorite: ['CaF2', 'SrF2', 'BaF2', 'CdF2', 'PbF2', 'SrCl2', 'BaCl2', 'UO2', 'ThO2', 'CeO2', 'ZrO2'],
  antifluorite: ['Li2O', 'Na2O', 'K2O', 'Rb2O', 'Li2S', 'Na2S', 'K2S'],
  rutilo: ['TiO2', 'MgF2', 'SnO2', 'MnO2', 'ZnF2', 'FeF2', 'CoF2', 'NiF2', 'PbO2', 'CrO2'],
};
const TIPI = {
  // posizioni frazionarie di cationi (c) e anioni (a) nella cella convenzionale; Z = unità di formula per cella
  salgemma: { Z: 4, cn: [6, 6], c: [[0, 0, 0], [0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5]], a: [[0.5, 0, 0], [0, 0.5, 0], [0, 0, 0.5], [0.5, 0.5, 0.5]], aDa: (rc, ra) => 2 * (rc + ra) },
  'cloruro di cesio': { Z: 1, cn: [8, 8], c: [[0.5, 0.5, 0.5]], a: [[0, 0, 0]], aDa: (rc, ra) => 2 * (rc + ra) / Math.sqrt(3) },
  blenda: { Z: 4, cn: [4, 4], c: [[0.25, 0.25, 0.25], [0.75, 0.75, 0.25], [0.75, 0.25, 0.75], [0.25, 0.75, 0.75]], a: [[0, 0, 0], [0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5]], aDa: (rc, ra) => 4 * (rc + ra) / Math.sqrt(3) },
  fluorite: { Z: 4, cn: [8, 4], c: [[0, 0, 0], [0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5]], a: [0.25, 0.75].flatMap(x => [0.25, 0.75].flatMap(y => [0.25, 0.75].map(z => [x, y, z]))), aDa: (rc, ra) => 4 * (rc + ra) / Math.sqrt(3) },
  antifluorite: { Z: 4, cn: [4, 8], a: [[0, 0, 0], [0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5]], c: [0.25, 0.75].flatMap(x => [0.25, 0.75].flatMap(y => [0.25, 0.75].map(z => [x, y, z]))), aDa: (rc, ra) => 4 * (rc + ra) / Math.sqrt(3) },
  rutilo: { Z: 2, cn: [6, 3], c: [[0, 0, 0], [0.5, 0.5, 0.5]], a: [[0.305, 0.305, 0], [0.695, 0.695, 0], [0.805, 0.195, 0.5], [0.195, 0.805, 0.5]], ca: 0.644, aDa: (rc, ra) => (rc + ra) / 0.305 / Math.SQRT2 },
};
export function reticolo(an) {
  if (an.tipo !== 'composto ionico' || !an.ok) return null;
  const comps = an.componenti.map(c => ({ ...c, atoms: c.atoms, sym: c.atoms.length === 1 ? an.atoms[c.atoms[0]].e.s : null }));
  const cat = comps.filter(c => c.carica > 0), ani = comps.filter(c => c.carica < 0);
  const tipoC = cat[0], tipoA = ani[0];
  const poli = comps.some(c => c.atoms.length > 1);
  const nc = cat.length, na = ani.length;
  const formulaBin = !poli && cat.every(c => c.sym === tipoC.sym) && ani.every(c => c.sym === tipoA.sym)
    ? `${tipoC.sym}${nc > 1 ? nc : ''}${tipoA.sym}${na > 1 ? na : ''}` : null;
  let tipo = an.spec.reticolo && TIPI[an.spec.reticolo] ? an.spec.reticolo : null;
  if (!tipo && formulaBin) tipo = Object.keys(NOTI).find(k => NOTI[k].includes(formulaBin)) || null;
  const rIon = (c, cn) => (c.sym ? raggioIonico(c.sym, c.carica, cn) : null);
  if (!tipo) {
    if (nc === na) {
      const rc = rIon(tipoC, 6), ra = rIon(tipoA, 6), x = rc && ra ? rc / ra : 0.55;
      tipo = poli ? 'salgemma' : x >= 0.732 ? 'cloruro di cesio' : x >= 0.414 ? 'salgemma' : 'blenda';
    } else if (na === 2 * nc) {
      const rc = rIon(tipoC, 8), ra = rIon(tipoA, 4), x = rc && ra ? rc / ra : 0.8;
      tipo = poli || x >= 0.732 ? 'fluorite' : 'rutilo';
    } else if (nc === 2 * na) tipo = 'antifluorite';
  }
  if (!tipo) return { tipo: null, schematico: true, motivo: `rapporto ${nc}:${na} tra cationi e anioni: mostro gli ioni di un'unità di formula` };
  const T = TIPI[tipo];
  const cnC = T.cn[0], cnA = T.cn[1];
  let a = null;
  if (!poli) {
    const rc = rIon(tipoC, cnC), ra = rIon(tipoA, cnA);
    if (rc && ra) a = T.aDa(rc, ra);
  }
  const M = an.massa?.valore;
  // densità = Z·M / (N_A·V): con a in pm, V in cm³ = (a·1e-10)³
  const V = a ? (tipo === 'rutilo' ? a * a * a * T.ca : a * a * a) * 1e-30 : null;
  const densita = a && M ? (T.Z * M) / (6.02214076e23 * V) : null;
  return {
    tipo, schematico: poli, cn: [cnC, cnA], Z: T.Z, a, densita, catione: tipoC, anione: tipoA, ca: T.ca || 1,
    siti: { c: T.c, a: T.a },
  };
}

// per i test: i pezzi interni del campo di forze
export const interni = { termini, energia, minimizza, costruisci, direzioni };

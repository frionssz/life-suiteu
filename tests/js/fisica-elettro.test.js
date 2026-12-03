// Laboratorio fisica, Fisica 2 (fase 3): elettrostatica. Cariche puntiformi (campo, potenziale, forze, energia),
// linee di campo ed equipotenziali, dipolo (campo; oscillazione in un campo uniforme), legge di Gauss, condensatori.
// Tolleranze: formule esatte 1e-12 (relativa); flusso con la quadratura di Gauss-Legendre 1e-9; curve di livello e
// superfici sulla griglia 1e-2 (interpolazione lineare); Störmer-Verlet: energia entro 1e-5 per 100 periodi.
import { prova, uguale, vicino, vero, lancia, contiene } from './prova.js';
import { catalogo, leggiBlocco, FisError } from '/js/fisica/blocco.js';
import { simula } from '/js/fisica/scene/index.js';
import { campo, lineeCampo, griglia2d, curveLivello, livelliV, griglia3d, superficie, potenziale, unisci } from '/js/fisica/campi.js';
import { gaussSfera } from '/js/fisica/scene/elettro.js';
import { ellK, rad } from '/js/fisica/motore.js';
import { COSTANTI, leggiValore, unitaComoda } from '/js/fisica/unita.js';

const cat = await catalogo();
const K = COSTANTI.k, E0 = COSTANTI.eps0;
const sim = o => simula(leggiBlocco(JSON.stringify(o), cat));
const rel = (a, b, tol, msg) => vicino(a, b, Math.abs(b) * tol + 1e-300, msg);
const car = xs => xs.map(([q, x, y, z = 0]) => ({ q, x, y, z }));

// ---------------------------------------------------------------- costanti e unità
prova('elettrostatica: costanti CODATA 2022 e unità nuove', () => {
  rel(K, 8.9875517862e9, 1e-10, 'k = 1/(4πε0)');
  rel(leggiValore('3 nC', 'carica'), 3e-9, 1e-15, 'nC');
  rel(leggiValore('2 μC', 'carica'), 2e-6, 1e-15, 'μC');
  rel(leggiValore('5 e', 'carica'), 5 * 1.602176634e-19, 1e-15, 'cariche elementari');
  rel(leggiValore('2 kV/m', 'campo_elettrico'), 2000, 1e-15, 'kV/m');
  rel(leggiValore('1,5 kV', 'potenziale'), 1500, 1e-15, 'kV');
  rel(leggiValore('47 pF', 'capacita'), 47e-12, 1e-15, 'pF');
  rel(leggiValore('10 cm²', 'area'), 1e-3, 1e-15, 'cm²');
  rel(leggiValore('3 nC/cm²', 'densita_superficiale'), 3e-5, 1e-15, 'nC/cm²');
  lancia(() => leggiValore('3 kg', 'carica'), /unità/);
  uguale(unitaComoda('carica', [3e-9, -1e-9]).u, 'nC');
  uguale(unitaComoda('carica', [2e-6]).u, 'μC');
  uguale(unitaComoda('capacita', [4.4e-11]).u, 'pF');
  uguale(unitaComoda('lunghezza', [0.04]).u, 'm');
});

// ---------------------------------------------------------------- cariche puntiformi
prova('carica singola: E = kq/r², V = kq/r, direzione radiale', () => {
  const s = sim({ scena: 'cariche', cariche: [{ q: '2 nC', x: 0, y: 0 }], parametri: { xP: '3 cm', yP: '4 cm' } });
  const r = 0.05;
  rel(s.riep.E_P, K * 2e-9 / r ** 2, 1e-13, 'E'); rel(s.riep.V_P, K * 2e-9 / r, 1e-13, 'V');
  rel(s.riep.Ex_P, K * 2e-9 / r ** 2 * 0.6, 1e-13, 'Ex'); rel(s.riep.Ey_P, K * 2e-9 / r ** 2 * 0.8, 1e-13, 'Ey');
  rel(s.riep.ang_E, Math.atan2(4, 3) * 180 / Math.PI, 1e-13, 'angolo');
  rel(s.riep.F_P, 1e-9 * s.riep.E_P, 1e-14, 'forza sulla carica di prova (q0 di base 1 nC)');
  rel(s.riep.U_P, 1e-9 * s.riep.V_P, 1e-14, 'energia della carica di prova');
  uguale(s.T, 0, 'scena statica');
  vero(s.stato(0).cin.some(c => c.tipo === 'E'), 'il vettore E nella sonda');
});

prova('sovrapposizione: due cariche uguali, nel punto medio E = 0 e V = 2kq/(d/2); terza legge; U del sistema', () => {
  const s = sim({ scena: 'cariche', cariche: [{ q: '1 μC', x: '-1 m', y: 0 }, { q: '1 μC', x: '1 m', y: 0 }], parametri: { xP: 0, yP: 0 } });
  vicino(s.riep.E_P, 0, 1e-9, 'E nel punto medio'); rel(s.riep.V_P, 2 * K * 1e-6, 1e-13, 'V nel punto medio');
  rel(s.riep.F1, K * 1e-12 / 4, 1e-13, 'Coulomb'); rel(s.riep.F2, s.riep.F1, 1e-14, 'stesso modulo');
  rel(s.riep.U, K * 1e-12 / 2, 1e-13, 'energia della coppia');
  // tre cariche: la somma delle forze interne è nulla e U è la somma sulle coppie
  const c3 = car([[3e-9, -0.04, 0], [-1e-9, 0.04, 0], [2e-9, 0, 0.03]]);
  const t = sim({ scena: 'cariche', cariche: c3, parametri: { xP: 0.01, yP: -0.02 } });
  const S = t.stato(0), tot = [0, 0];
  for (const f of S.forze.filter(f => f.tipo === 'Ftot')) { tot[0] += f.F[0]; tot[1] += f.F[1]; }
  vicino(Math.hypot(...tot), 0, 1e-12 * t.riep.F1, 'somma delle forze interne');
  let U = 0;
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) U += K * c3[i].q * c3[j].q / Math.hypot(c3[i].x - c3[j].x, c3[i].y - c3[j].y);
  rel(t.riep.U, U, 1e-13, 'U');
  rel(t.riep.Q_tot, 4e-9, 1e-14, 'carica totale');
  // le forze di coppia sul diagramma: F₁₂ = −F₂₁
  const f12 = S.forze.find(f => f.ped === '12'), f21 = S.forze.find(f => f.ped === '21');
  vicino(f12.F[0] + f21.F[0], 0, 1e-15, 'F12 + F21 (x)'); vicino(f12.F[1] + f21.F[1], 0, 1e-15, 'F12 + F21 (y)');
  uguale(f12.scena, false, 'le forze di coppia solo nel diagramma');
});

prova('cariche nello stesso punto (sommate, con avviso); sonda sopra una carica (nessun valore)', () => {
  const s = sim({ scena: 'cariche', cariche: [{ q: '1 nC', x: 0, y: 0 }, { q: '2 nC', x: 0, y: 0 }, { q: '-1 nC', x: '5 cm', y: 0 }], parametri: { xP: '2 cm', yP: '2 cm' } });
  vero(s.avvisi.some(a => /stesso punto/.test(a)), 'avviso');
  const r = Math.hypot(0.02, 0.02), r2 = Math.hypot(0.03, 0.02);
  rel(s.riep.V_P, K * 3e-9 / r - K * 1e-9 / r2, 1e-13, 'le due cariche contano come 3 nC');
  vero(Number.isNaN(s.riep.F1) && Number.isNaN(s.riep.U), 'forza e energia non definite');
  vero(Number.isFinite(s.riep.F3), 'la forza sulla terza è definita');
  const v = sim({ scena: 'cariche', cariche: [{ q: '1 nC', x: 0, y: 0 }, { q: '-1 nC', x: '10 cm', y: 0 }], parametri: { xP: '0,05 mm', yP: 0 } });
  vero(Number.isNaN(v.riep.E_P) && Number.isNaN(v.riep.V_P), 'troppo vicino: niente valori');
  vero(v.avvisi.some(a => /troppo vicina/.test(a)), 'avviso della sonda');
  uguale(v.stato(0).cin.length, 0, 'niente vettore E');
});

prova('flusso del campo di più cariche su una sfera = Q_int/ε0 (Gauss, quadratura numerica)', () => {
  const sorg = unisci(car([[3e-9, 0.01, 0.02, -0.01], [-1e-9, -0.02, 0, 0.005], [5e-9, 0.2, 0.1, 0]]), 1e-12);
  // sfera di raggio 0,06 centrata nell'origine: dentro le prime due cariche
  const R = 0.06, n = 64, gl = legendre(n);
  let phi = 0;
  for (let i = 0; i < n; i++) {
    const ct = gl.x[i], st = Math.sqrt(1 - ct * ct);
    for (let j = 0; j < 2 * n; j++) {
      const ph = 2 * Math.PI * (j + 0.5) / (2 * n), u = [st * Math.cos(ph), st * Math.sin(ph), ct];
      const E = campo(sorg, R * u[0], R * u[1], R * u[2]).E;
      phi += gl.w[i] * (Math.PI / n) * R * R * (E[0] * u[0] + E[1] * u[1] + E[2] * u[2]);
    }
  }
  rel(phi, 2e-9 / E0, 1e-9, 'Φ = Q_int/ε0');
});
// nodi e pesi di Gauss-Legendre su [−1, 1] (Newton sui polinomi di Legendre)
function legendre(n) {
  const x = [], w = [];
  for (let i = 0; i < n; i++) {
    let z = Math.cos(Math.PI * (i + 0.75) / (n + 0.5)), dp = 0;
    for (let it = 0; it < 100; it++) {
      let p0 = 1, p1 = z;
      for (let k = 2; k <= n; k++) [p0, p1] = [p1, ((2 * k - 1) * z * p1 - (k - 1) * p0) / k];
      dp = n * (z * p1 - p0) / (z * z - 1);
      const dz = p1 / dp; z -= dz;
      if (Math.abs(dz) < 1e-16) break;
    }
    x.push(z); w.push(2 / ((1 - z * z) * dp * dp));
  }
  return { x, w };
}

// ---------------------------------------------------------------- linee di campo ed equipotenziali
prova('linee di campo: tangenti a E, dal + al −, in numero proporzionale alla carica', () => {
  const sorg = unisci(car([[2e-9, -0.03, 0], [-1e-9, 0.03, 0]]), 1e-12), box = [-0.1, -0.07, 0.1, 0.07];
  const L = lineeCampo(sorg, { box, n0: 16 });
  uguale(L.length, 16, 'partono dalla carica positiva (la totale è positiva)');
  // la tangente è parallela al campo: prodotto vettoriale piccolo rispetto ai moduli (passo finito)
  let peggio = 0;
  for (const l of L) for (let i = 2; i < l.pts.length - 2; i += 7) {
    const a = l.pts[i], b = l.pts[i + 1], t = [b[0] - a[0], b[1] - a[1]], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const E = campo(sorg, m[0], m[1]).E, c = (t[0] * E[1] - t[1] * E[0]) / (Math.hypot(...t) * Math.hypot(E[0], E[1]));
    const dot = t[0] * E[0] + t[1] * E[1];
    vero(dot > 0, 'la linea va nel verso del campo');
    peggio = Math.max(peggio, Math.abs(c));
  }
  vero(peggio < 2e-3, `tangente parallela a E (seno dell'angolo ${peggio.toExponential(2)})`);
  // circa metà del flusso della +2 finisce sulla −1
  const sulMeno = L.filter(l => l.a === 1).length;
  vero(sulMeno >= 6 && sulMeno <= 10, `linee che finiscono sulla carica negativa: ${sulMeno} (attese circa 8)`);
  // carica totale negativa: le linee partono (all'indietro) dalle negative e vanno comunque dal + al −
  const neg = unisci(car([[1e-9, -0.03, 0], [-3e-9, 0.03, 0]]), 1e-12), Ln = lineeCampo(neg, { box, n0: 12 });
  uguale(Ln.length, 12, 'dalla carica −3');
  vero(Ln.every(l => l.a === 1), 'tutte finiscono sulla negativa');
  const l0 = Ln.find(l => l.da === 0);
  vero(!!l0, 'alcune arrivano dalla positiva');
  // 3D: punti sulla sfera, numero proporzionale alla carica
  const L3 = lineeCampo(sorg, { box, d3: true, n0: 30 });
  uguale(L3.length, 30, 'in 3D');
  vero(L3.some(l => Math.abs(l.pts[3][2]) > 1e-4), 'le linee escono dal piano');
});

prova('equipotenziali: i punti delle curve hanno il potenziale del livello; i livelli sono «belli»', () => {
  const sorg = unisci(car([[2e-9, -0.03, 0], [-1e-9, 0.03, 0]]), 1e-12), box = [-0.1, -0.07, 0.1, 0.07];
  const liv = livelliV(sorg, 0.14);
  vero(liv.includes(0) && liv.some(x => x > 0) && liv.some(x => x < 0), 'livelli dei due segni e lo zero');
  for (const x of liv) if (x) { const m = Math.abs(x) / Math.pow(10, Math.floor(Math.log10(Math.abs(x)))); vero([1, 2, 5].some(b => Math.abs(m - b) < 1e-9), `livello bello: ${x}`); }
  const G = griglia2d((x, y) => potenziale(sorg, x, y, 0, 1e9), box, 160, 112);
  for (const L of liv.filter(x => Math.abs(x) >= 100)) {
    const linee = curveLivello(G, L);
    vero(linee.length > 0, `curva per ${L} V`);
    for (const l of linee) for (const p of l.filter((_, i) => i % 9 === 0)) {
      const c = campo(sorg, p[0], p[1]);
      if (c.rmin < 0.006) continue;            // vicino alle cariche la griglia è grossa rispetto alla curva
      vicino(c.V, L, Math.abs(L) * 0.02, `V sulla curva ${L} V`);
    }
  }
  // carica singola: le curve sono cerchi di raggio kq/V, chiuse
  const una = unisci(car([[1e-9, 0, 0]]), 1e-12), G1 = griglia2d((x, y) => potenziale(una, x, y, 0, 1e9), [-0.1, -0.1, 0.1, 0.1], 120, 120);
  const c = curveLivello(G1, 200);
  uguale(c.length, 1, 'una curva');
  const r = K * 1e-9 / 200;
  for (const p of c[0]) vicino(Math.hypot(p[0], p[1]), r, r * 0.01, 'raggio');
  vero(Math.hypot(c[0][0][0] - c[0].at(-1)[0], c[0][0][1] - c[0].at(-1)[1]) < 1e-12, 'curva chiusa');
});

prova('superfici equipotenziali (marching tetrahedra): sfere di raggio kq/V per una carica', () => {
  const una = unisci(car([[1e-9, 0, 0, 0]]), 1e-12), V = 300, r = K * 1e-9 / V;
  const G = griglia3d((x, y, z) => potenziale(una, x, y, z, 1e9), [-0.06, -0.06, -0.06, 0.06, 0.06, 0.06], 30);
  const s = superficie(G, V, (x, y, z) => campo(una, x, y, z).E);
  vero(s.pos.length > 300, 'triangoli');
  for (let i = 0; i < s.pos.length; i += 3) vicino(Math.hypot(s.pos[i], s.pos[i + 1], s.pos[i + 2]), r, r * 0.02, 'sul guscio');
  // la normale è il campo: radiale
  for (let i = 0; i < s.pos.length; i += 300) {
    const p = [s.pos[i], s.pos[i + 1], s.pos[i + 2]], l = Math.hypot(...p);
    vicino(s.nor[i] * p[0] / l + s.nor[i + 1] * p[1] / l + s.nor[i + 2] * p[2] / l, 1, 1e-5, 'normale radiale');
  }
});

// ---------------------------------------------------------------- dipolo
prova('dipolo: campo sull\'asse e sull\'asse perpendicolare esatti; lontano tende al dipolo puntiforme', () => {
  const q = 2e-9, d = 0.02, p = q * d;
  const a = sim({ scena: 'dipolo', variante: 'campo', parametri: { q, d, xP: 0.06, yP: 0 } });
  rel(a.riep.E_P, K * q * (1 / 0.05 ** 2 - 1 / 0.07 ** 2), 1e-13, 'sull\'asse');
  rel(a.riep.p_dip, p, 1e-15, 'p');
  vicino(a.riep.V_P, K * q * (1 / 0.05 - 1 / 0.07), 1e-9, 'V sull\'asse');
  const b = sim({ scena: 'dipolo', variante: 'campo', parametri: { q, d, xP: 0, yP: 0.05 } });
  rel(b.riep.E_P, K * p / (0.05 ** 2 + d * d / 4) ** 1.5, 1e-13, 'perpendicolare');
  vicino(b.riep.V_P, 0, 1e-9, 'V = 0 sul piano mediano');
  // l'errore dell'approssimazione scende come (d/r)²
  const lontano = sim({ scena: 'dipolo', variante: 'campo', parametri: { q, d, xP: 2, yP: 1.5 } });
  vero(Math.abs(lontano.riep.err_dip) < 1e-3, `lontano l'errore è piccolo (${lontano.riep.err_dip} %)`);
  vero(Math.abs(a.riep.err_dip) > 1, 'vicino no');
  // la curva sull'asse confrontata con 2kp/r³
  const c = a.curve.E_asse, i = c.x.length - 1;
  rel(c.y[i], c.rif.y[i], 0.01, 'a 10 d le due curve quasi coincidono');
});

prova('dipolo in un campo uniforme: periodo esatto con K(k), piccole oscillazioni, energia (Verlet)', () => {
  const q = 2e-9, d = 0.02, m = 0.001, E = 1e5, I = m * d * d / 2, pE = q * d * E;
  const s = sim({ scena: 'dipolo', variante: 'campo_uniforme', parametri: { q, d, m, E0: E }, iniziali: { phi0: 60 } });
  rel(s.riep.periodo, 4 * Math.sqrt(I / pE) * ellK(Math.sin(rad(30))), 1e-12, 'periodo');
  rel(s.riep.T0, 2 * Math.PI * Math.sqrt(I / pE), 1e-14, 'piccole oscillazioni');
  rel(s.riep.tau0, pE * Math.sin(rad(60)), 1e-14, 'momento iniziale');
  rel(s.riep.U0, -pE * 0.5, 1e-14, 'U0');
  rel(s.riep.omega_max, Math.sqrt(2 * pE * 0.5 / I), 1e-12, 'ω massima');
  // dopo un periodo torna a 60°
  vicino(s.stato(s.riep.periodo).val.theta, 60, 0.05, 'torna all\'angolo di partenza');
  vero(s.controllo.dE_rel < 1e-5, `energia conservata (${s.controllo.dE_rel})`);
  // la forza totale è nulla, il momento torcente è −pE sin φ
  const S = s.stato(0.1), Ft = S.forze.reduce((a, f) => [a[0] + f.F[0], a[1] + f.F[1]], [0, 0]);
  vicino(Math.hypot(...Ft), 0, 1e-20, 'forza totale nulla');
  rel(S.val.tau, -pE * Math.sin(rad(S.val.theta)), 1e-12, 'τ = −pE sin φ');
  // equilibrio e giro completo
  uguale(sim({ scena: 'dipolo', variante: 'campo_uniforme', iniziali: { phi0: 0 } }).riep.regime.slice(0, 18), 'equilibrio stabile');
  const g = sim({ scena: 'dipolo', variante: 'campo_uniforme', parametri: { q, d, m, E0: E }, iniziali: { phi0: 0, omega0: 2 * Math.sqrt(pE / I) * 1.2 } });
  contiene(g.riep.regime, 'gira');
});

// ---------------------------------------------------------------- legge di Gauss
prova('Gauss, sfere: E e V dentro e fuori, continuità in R, flusso = Q_int/ε0', () => {
  const Q = 5e-9, R = 0.05;
  for (const v of ['sfera_isolante', 'sfera_conduttrice', 'guscio_sferico']) {
    for (const r of [0.02, 0.05, 0.11]) {
      const s = sim({ scena: 'gauss', variante: v, parametri: { Q, R, r } });
      rel(s.riep.Phi, s.riep.Q_int / E0, 1e-14, `${v} r = ${r}: Φ = Q_int/ε0`);
      rel(s.controllo.Phi_E, s.riep.Phi, 1e-12, `${v} r = ${r}: E·4πr² = Φ`);
      if (r > R) { rel(s.riep.E, K * Q / (r * r), 1e-13, `${v} fuori`); rel(s.riep.V, K * Q / r, 1e-13, `${v} V fuori`); }
    }
  }
  const dentro = sim({ scena: 'gauss', variante: 'sfera_isolante', parametri: { Q, R, r: 0.02 } });
  rel(dentro.riep.E, K * Q * 0.02 / R ** 3, 1e-13, 'isolante dentro: lineare in r');
  rel(dentro.riep.rho, Q / (4 / 3 * Math.PI * R ** 3), 1e-14, 'ρ');
  // continuità di E e V in R per l'isolante; V costante dentro il conduttore
  rel(gaussSfera('isolante', Q, R, R * (1 - 1e-9)).E, gaussSfera('isolante', Q, R, R).E, 1e-8, 'E continuo');
  rel(gaussSfera('isolante', Q, R, R * (1 - 1e-9)).V, gaussSfera('isolante', Q, R, R).V, 1e-8, 'V continuo');
  rel(gaussSfera('isolante', Q, R, 0).V, 1.5 * K * Q / R, 1e-14, 'V al centro = 3kQ/2R');
  const c = sim({ scena: 'gauss', variante: 'sfera_conduttrice', parametri: { Q, R, r: 0.03 } });
  uguale(c.riep.E, 0, 'conduttore: E = 0 dentro'); rel(c.riep.V, K * Q / R, 1e-14, 'V del conduttore');
  rel(c.riep.sigma / E0, c.riep.E_R, 1e-13, 'E sulla superficie = σ/ε0');
});

prova('Gauss, cilindri e piani: E = λ/(2πε0 r), σ/(2ε0), lastra dentro e fuori', () => {
  const lam = 2e-9, h = 0.1;
  const f = sim({ scena: 'gauss', variante: 'filo', parametri: { lambda: lam, r: 0.04, h } });
  rel(f.riep.E, lam / (2 * Math.PI * E0 * 0.04), 1e-14, 'filo'); rel(f.riep.Q_int, lam * h, 1e-14, 'carica nel cilindro');
  rel(f.riep.E * 2 * Math.PI * 0.04 * h, f.riep.Phi, 1e-13, 'flusso solo dalla superficie laterale');
  const ci = sim({ scena: 'gauss', variante: 'cilindro_isolante', parametri: { lambda: lam, R: 0.05, r: 0.02, h } });
  rel(ci.riep.E, lam * 0.02 / (2 * Math.PI * E0 * 0.0025), 1e-13, 'cilindro isolante dentro');
  uguale(sim({ scena: 'gauss', variante: 'cilindro_conduttore', parametri: { lambda: lam, R: 0.05, r: 0.02, h } }).riep.E, 0, 'conduttore dentro');
  const sg = 1e-8, A = 1e-3;
  const p = sim({ scena: 'gauss', variante: 'piano', parametri: { sigma: sg, x: 0.03, A } });
  rel(p.riep.E, sg / (2 * E0), 1e-14, 'piano'); rel(p.riep.Phi, sg * A / E0, 1e-14, 'flusso dalle due basi');
  const l = sim({ scena: 'gauss', variante: 'lastra', parametri: { sigma: sg, s: 0.02, x: 0.005, A } });
  rel(l.riep.E, sg / 0.02 * 0.005 / E0, 1e-13, 'lastra dentro'); rel(l.riep.Q_int, sg * A * 0.5, 1e-13, 'metà della carica');
  rel(sim({ scena: 'gauss', variante: 'lastra', parametri: { sigma: sg, s: 0.02, x: 0.05, A } }).riep.E, sg / (2 * E0), 1e-14, 'lastra fuori');
});

// ---------------------------------------------------------------- condensatori
prova('condensatori: piano, sferico, cilindrico; dielettrico in serie e in parallelo; V o Q dati', () => {
  const A = 0.01, d = 0.002, C0 = E0 * A / d;
  const p = sim({ scena: 'condensatore', variante: 'piano', parametri: { A, d, V: 100 } });
  rel(p.riep.C, C0, 1e-14, 'C0'); rel(p.riep.Q, C0 * 100, 1e-14, 'Q = CV'); rel(p.riep.E, 100 / d, 1e-12, 'E = V/d');
  rel(p.riep.U, 0.5 * C0 * 1e4, 1e-14, 'U'); rel(p.riep.u * A * d, p.riep.U, 1e-12, 'u · volume = U');
  const q = sim({ scena: 'condensatore', variante: 'piano', parametri: { A, d, dato: 'carica', Q: '1 nC', eps_r: 4 } });
  rel(q.riep.V, 1e-9 / (4 * C0), 1e-13, 'Q dato, dielettrico pieno');
  rel(q.riep.E_d, 1e-9 / A / (4 * E0), 1e-13, 'E nel dielettrico'); rel(q.riep.sigma_p, 1e-9 / A * 0.75, 1e-13, 'polarizzazione');
  const s = sim({ scena: 'condensatore', variante: 'piano', parametri: { A, d, V: 100, eps_r: 3, f: 0.5, disposizione: 'strato' } });
  rel(s.riep.C, 1 / (1 / (E0 * A / (d / 2)) + 1 / (3 * E0 * A / (d / 2))), 1e-13, 'strato = due condensatori in serie');
  rel(s.riep.E * d / 2 + s.riep.E_d * d / 2, 100, 1e-12, 'le due cadute di tensione');
  const pa = sim({ scena: 'condensatore', variante: 'piano', parametri: { A, d, V: 100, eps_r: 3, f: 0.5, disposizione: 'affiancato' } });
  rel(pa.riep.C, E0 * A / 2 / d + 3 * E0 * A / 2 / d, 1e-13, 'di fianco = in parallelo');
  const sf = sim({ scena: 'condensatore', variante: 'sferico', parametri: { R1: 0.05, R2: 0.08, V: 1000 } });
  rel(sf.riep.C, 4 * Math.PI * E0 * 0.05 * 0.08 / 0.03, 1e-13, 'sferico');
  rel(sf.riep.E1, sf.riep.Q / (4 * Math.PI * E0 * 0.0025), 1e-13, 'E sull\'armatura interna');
  const cl = sim({ scena: 'condensatore', variante: 'cilindrico', parametri: { R1: 0.01, R2: 0.03, L: 0.5, V: 1000, eps_r: 2 } });
  rel(cl.riep.C, 2 * Math.PI * E0 * 2 * 0.5 / Math.log(3), 1e-13, 'cilindrico');
  // V(r) tra le armature: da V a 0
  rel(cl.curve.V_r.y[0], 1000, 1e-12, 'V sull\'armatura interna'); uguale(cl.curve.V_r.y.at(-1), 0, 'V fuori');
  lancia(() => sim({ scena: 'condensatore', variante: 'sferico', parametri: { R1: 0.08, R2: 0.05 } }), /R2/);
});

prova('inserimento del dielettrico: batteria (W_b = 2ΔU) e isolato (ΔU < 0); forza = derivata dell\'energia', () => {
  const a = 0.1, b = 0.1, d = 0.002, V0 = 100, er = 4, C0 = E0 * a * b / d;
  const s = sim({ scena: 'condensatore', variante: 'dielettrico', parametri: { a, b, d, V0, eps_r: er, collegato: 'batteria' } });
  rel(s.riep.C, er * C0, 1e-13, 'C finale'); rel(s.riep.Q, er * C0 * V0, 1e-13, 'Q finale');
  rel(s.riep.W_batt, 2 * s.riep.dU, 1e-12, 'W_b = 2ΔU'); rel(s.riep.W_ext, -s.riep.dU, 1e-12, 'chi spinge fa −ΔU');
  rel(s.riep.F_el, 0.5 * V0 * V0 * E0 * b * (er - 1) / d, 1e-13, 'forza costante');
  // a V costante F = +dU/dx; isolato F = −dU/dx (differenze finite sull'animazione)
  const dt = 1e-4, t = 1.3, x = tt => s.stato(tt).val.x_ins;
  rel((s.stato(t + dt).val.U - s.stato(t - dt).val.U) / (x(t + dt) - x(t - dt)), s.stato(t).val.F_el, 1e-6, 'batteria: F = dU/dx');
  const i = sim({ scena: 'condensatore', variante: 'dielettrico', parametri: { a, b, d, V0, eps_r: er, collegato: 'isolato' } });
  rel(i.riep.Q, C0 * V0, 1e-14, 'Q costante'); rel(i.riep.V, V0 / er, 1e-13, 'V scende');
  vero(i.riep.dU < 0, 'l\'energia diminuisce'); rel(i.riep.W_ext, i.riep.dU, 1e-13, 'W_ext = ΔU');
  rel(-(i.stato(t + dt).val.U - i.stato(t - dt).val.U) / (x(t + dt) - x(t - dt)), i.stato(t).val.F_el, 1e-6, 'isolato: F = −dU/dx');
});

// ---------------------------------------------------------------- il blocco con gli elenchi
prova('blocco: l\'elenco delle cariche si controlla campo per campo', () => {
  const ok = leggiBlocco(JSON.stringify({ scena: 'cariche', cariche: [{ q: '3 nC', x: '-4 cm', y: 0 }, { q: -1e-9, x: 0.04, y: '0 m', z: '1 cm' }] }), cat);
  uguale(ok.p.cariche.length, 2); rel(ok.p.cariche[0].q, 3e-9, 1e-15, 'q'); uguale(ok.p.cariche[0].z, 0, 'z di base'); rel(ok.p.cariche[1].z, 0.01, 1e-15, 'z');
  vero(!ok.dibase.has('cariche'), 'scritte dal tutor');
  vero(leggiBlocco('{"scena": "cariche"}', cat).dibase.has('cariche'), 'di base senza l\'elenco');
  const errori = o => { try { leggiBlocco(JSON.stringify(o), cat); return []; } catch (e) { vero(e instanceof FisError); return e.errori; } };
  const sette = Array.from({ length: 7 }, (_, i) => ({ q: '1 nC', x: i, y: 0 }));
  vero(errori({ scena: 'cariche', cariche: sette }).some(e => /da 1 a 6/.test(e)), 'al massimo 6');
  vero(errori({ scena: 'cariche', cariche: [{ q: '1 kg', x: 0, y: 0 }] }).some(e => /cariche\[1\]\.q/.test(e) && /unità/.test(e)), 'unità sbagliata');
  vero(errori({ scena: 'cariche', cariche: [{ q: '1 nC', x: 0, y: 0, colore: 'rosso' }] }).some(e => /colore/.test(e)), 'campo sconosciuto');
  vero(errori({ scena: 'cariche', cariche: [{ q: '1 nC', x: 0 }] }).some(e => /manca «y»/.test(e)), 'manca y');
  vero(errori({ scena: 'cariche', cariche: '1 nC' }).some(e => /elenco/.test(e)), 'non un elenco');
  vero(errori({ scena: 'cariche', cariche: [{ q: '2 C', x: 0, y: 0 }] }).some(e => /fuori dai limiti/.test(e)), 'limiti');
  vero(errori({ scena: 'dipolo', cariche: [{ q: 1e-9, x: 0, y: 0 }] }).some(e => /sconosciuto/.test(e)), 'elenco di un\'altra scena');
  vero(errori({ scena: 'cariche', cariche: [{ q: '<img src=x onerror=alert(1)>', x: 0, y: 0 }] }).length > 0, 'HTML rifiutato');
  // mostra: le nuove spunte
  const m = leggiBlocco(JSON.stringify({ scena: 'cariche', mostra: { linee: false, equipotenziali: true, frecce: true } }), cat);
  uguale(m.mostra.linee, false); uguale(m.mostra.frecce, true);
  // condensatore: V o Q secondo «dato»
  const c = leggiBlocco(JSON.stringify({ scena: 'condensatore', variante: 'piano', parametri: { dato: 'carica', Q: '2 nC' } }), cat);
  uguale(c.p.dato, 'carica');
});

// l'esempio di elettrostatica nel prompt del tutor (ai.py, FISICA_ESEMPI): i risultati che mostra sono quelli giusti
prova('l\'esempio del prompt: i risultati scritti tornano con i calcoli dell\'app', async () => {
  const { confronta } = await import('/js/fisica/blocco.js');
  const b = { scena: 'cariche', titolo: 'Campo di tre cariche nel punto P', cariche: [{ q: '2 nC', x: '-3 cm', y: '0 cm' }, { q: '-2 nC', x: '3 cm', y: '0 cm' }, { q: '1 nC', x: '0 cm', y: '4 cm' }], parametri: { xP: '0 cm', yP: '1 cm' }, mostra: { linee: true, equipotenziali: true }, domande: [{ testo: 'Calcola il campo elettrico in P', grandezza: 'E_P' }], risultati: { E_P: '3,55·10⁴ N/C', V_P: '300 V' } };
  const d = leggiBlocco(JSON.stringify(b), cat), m = simula(d);
  for (const r of confronta(d.risultati, m.riep, d.sc)) uguale(r.stato, 'ok', `${r.k}: tutor ${r.scritto}, app ${r.app}`);
});

// trascinare una carica nella vista 2D: la scena chiama onTrascina con la posizione nel mondo; le frecce della tastiera
// spostano di due passi della griglia
prova('vista 2D: le cariche e la sonda si trascinano (puntatore e tastiera)', async () => {
  const { creaVista2d } = await import('/js/fisica/vista2d.js');
  const { DISEGNI } = await import('/js/fisica/disegni2d.js');
  const { opzioniDi } = await import('/js/fisica.js');
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px;display:flex';
  document.body.appendChild(host);
  try {
    const d = leggiBlocco('{"scena": "cariche"}', cat), m = simula(d), chiamate = [];
    const v2 = creaVista2d(host, { onTrascina: (id, p, fine, passo) => chiamate.push({ id, p, fine, passo }) });
    v2.mostra(d, m, DISEGNI.cariche, opzioniDi(d));
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    v2.frame(0);
    const man = [...v2.el.querySelectorAll('[data-man]')];
    uguale(man.map(x => x.dataset.man).join(','), 'q1,q2,P', 'maniglie');
    // la maniglia di q1 sta sopra la carica: il centro in pixel corrisponde a (−4 cm, 0)
    const c = man[0], r = v2.el.querySelector('svg').getBoundingClientRect(), cx = r.left + +c.getAttribute('cx'), cy = r.top + +c.getAttribute('cy');
    const ev = (tipo, x, y) => c.dispatchEvent(new PointerEvent(tipo, { bubbles: true, clientX: x, clientY: y, pointerId: 1 }));
    ev('pointerdown', cx, cy); ev('pointermove', cx + 40, cy - 20); ev('pointerup', cx + 40, cy - 20);
    uguale(chiamate.length, 2, 'uno spostamento e il rilascio');
    vero(chiamate[0].id === 'q1' && !chiamate[0].fine && chiamate[1].fine, 'id e fine');
    vero(chiamate[1].p[0] > -0.04 && chiamate[1].p[1] > 0, `verso destra e in alto: ${chiamate[1].p}`);
    vero(chiamate[0].passo > 0 && Math.log10(chiamate[0].passo) % 1 === 0, 'passo: una potenza di 10');
    c.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    const k = chiamate.at(-1);
    vicino(k.p[1], 2 * k.passo, 1e-12, 'su di due passi'); vicino(k.p[0], -0.04, 1e-12, 'x invariata');
    // sposta: i parametri cambiano
    const p = { ...d.p, cariche: d.p.cariche.map(e => ({ ...e })) };
    uguale(DISEGNI.cariche.sposta(p, 'q2', [0.05, 0.01]).join(), 'cariche'); vicino(p.cariche[1].x, 0.05, 1e-15);
    uguale(DISEGNI.cariche.sposta(p, 'P', [0.01, 0.02]).join(), 'xP,yP');
    // senza onTrascina (la scheda nella chat) niente maniglie
    const v3 = creaVista2d(host);
    v3.mostra(d, m, DISEGNI.cariche, opzioniDi(d)); await new Promise(r2 => requestAnimationFrame(r2)); v3.frame(0);
    uguale(v3.el.querySelectorAll('[data-man]').length, 0, 'nessuna maniglia nella chat');
    v2.dispose(); v3.dispose();
  } finally { host.remove(); }
});

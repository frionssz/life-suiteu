// Laboratorio fisica, Fisica 1 (fase 1): piano inclinato, proiettile, molla, pendolo confrontati con le soluzioni
// analitiche. Tolleranze dichiarate: soluzioni esatte 1e-9 (relativa), RK4 1e-6, integratore simplettico: energia
// entro 1e-5 su 100 periodi, istanti degli eventi 1e-9 s (esatti) o 1e-6 s (numerici).
import { prova, uguale, vicino, vero } from './prova.js';
import { catalogo, leggiBlocco } from '/js/fisica/blocco.js';
import { simula } from '/js/fisica/scene/index.js';
import { ellK, integraVerlet, rad } from '/js/fisica/motore.js';

const cat = await catalogo();
const g = 9.81;
const sim = o => { const b = leggiBlocco(JSON.stringify(o), cat); return { b, m: simula(b) }; };
const rel = (a, b, tol, msg) => vicino(a, b, Math.abs(b) * tol + 1e-300, msg);
// la somma di tutte le energie (meccanica + dissipata − lavoro esterno) resta quella iniziale
function bilancio(m, tol = 1e-9) {
  const E = S => (S.E.K || 0) + (S.E.Krot || 0) + (S.E.Ug || 0) + (S.E.Uel || 0) + (S.E.Ed || 0) - (S.E.W || 0);
  const E0 = E(m.stato(0)), scala = Math.max(Math.abs(E0), ...[0.25, 0.5, 0.75, 1].map(f => Math.abs(m.stato(m.T * f).E.K || 0)), 1e-12);
  for (const f of [0.1, 0.33, 0.5, 0.77, 0.99, 1]) vicino(E(m.stato(m.T * f)), E0, scala * tol, `energia a t = ${(m.T * f).toFixed(3)} s`);
}

// ---------------------------------------------------------------- piano inclinato: blocco
prova('blocco che scivola: a = g(sinθ − μd cosθ), tempo e velocità in fondo', () => {
  const { m } = sim({ scena: 'piano_inclinato', parametri: { m: 2, theta: 30, mu_s: 0.4, mu_d: 0.25, L: 3 } });
  const a = g * (Math.sin(rad(30)) - 0.25 * Math.cos(rad(30)));
  rel(m.riep.a, a, 1e-12, 'a'); rel(m.riep.t_fine, Math.sqrt(2 * 3 / a), 1e-12, 't'); rel(m.riep.v_fine, Math.sqrt(2 * a * 3), 1e-12, 'v');
  rel(m.riep.N, 2 * g * Math.cos(rad(30)), 1e-12, 'N'); rel(m.riep.f, 0.25 * 2 * g * Math.cos(rad(30)), 1e-12, 'f dinamico');
  uguale(m.riep.regime, 'scende fino in fondo');
  rel(m.riep.E_diss, 0.25 * 2 * g * Math.cos(rad(30)) * 3, 1e-12, 'energia dissipata = μd·N·L');
  bilancio(m);
});

prova('blocco fermo: attrito statico = quanto serve, μs minimo = tanθ', () => {
  const { m } = sim({ scena: 'piano_inclinato', parametri: { theta: 20, mu_s: 0.5, mu_d: 0.3 } });
  uguale(m.riep.regime, 'resta fermo'); uguale(m.riep.a, 0);
  rel(m.riep.f, 2 * g * Math.sin(rad(20)), 1e-12, 'f statico = m g sinθ');
  rel(m.riep.mu_s_min, Math.tan(rad(20)), 1e-12, 'μs minimo');
  uguale(m.stato(1).val.v, 0);
});

prova('soglia esatta: tanθ = μs resta fermo; μ = 0 scivola con a = g sinθ', () => {
  uguale(sim({ scena: 'piano_inclinato', parametri: { theta: 45, mu_s: 1, mu_d: 0.5 } }).m.riep.regime, 'resta fermo');
  const { m } = sim({ scena: 'piano_inclinato', parametri: { theta: 37, mu_s: 0, mu_d: 0 } });
  rel(m.riep.a, g * Math.sin(rad(37)), 1e-12, 'a senza attrito'); bilancio(m);
});

prova('angoli limite: 90° caduta libera (N = 0), 0° si ferma per attrito', () => {
  const v = sim({ scena: 'piano_inclinato', parametri: { theta: 90, mu_s: 0.5, mu_d: 0.3, L: 2 } }).m;
  rel(v.riep.a, g, 1e-12, 'a = g'); vero(Math.abs(v.riep.N) < 1e-12, 'N = 0'); rel(v.riep.t_fine, Math.sqrt(2 * 2 / g), 1e-12, 't caduta');
  const o = sim({ scena: 'piano_inclinato', parametri: { theta: 0, mu_s: 0.3, mu_d: 0.2, L: 10 }, iniziali: { v0: 2 } }).m;
  uguale(o.riep.regime, 'scende e si ferma');
  rel(o.riep.t_fine, 2 / (0.2 * g), 1e-12, 't arresto'); rel(o.stato(o.T).val.s, 4 / (2 * 0.2 * g), 1e-12, 'spazio di frenata');
  bilancio(o);
  uguale(sim({ scena: 'piano_inclinato', parametri: { theta: 0, mu_s: 0, mu_d: 0 } }).m.riep.regime, 'resta fermo');
});

prova('lanciato verso la cima: sale, si ferma, (ri)scende', () => {
  const su = sim({ scena: 'piano_inclinato', parametri: { theta: 30, mu_s: 0.6, mu_d: 0.3, L: 3 }, iniziali: { s0: 3, v0: -4 } }).m;
  const as = g * (Math.sin(rad(30)) + 0.3 * Math.cos(rad(30)));
  uguale(su.riep.regime, 'sale e si ferma');
  rel(su.riep.d_salita, 16 / (2 * as), 1e-12, 'distanza in salita'); rel(su.riep.t_salita, 4 / as, 1e-12, 'tempo di salita');
  const giu = sim({ scena: 'piano_inclinato', parametri: { theta: 30, mu_s: 0.4, mu_d: 0.3, L: 3 }, iniziali: { s0: 3, v0: -4 } }).m;
  uguale(giu.riep.regime, 'sale, si ferma e riscende fino in fondo');
  rel(giu.riep.a_ritorno, g * (Math.sin(rad(30)) - 0.3 * Math.cos(rad(30))), 1e-12, 'a al ritorno');
  rel(giu.riep.v_fine, Math.sqrt(2 * giu.riep.a_ritorno * 16 / (2 * as)), 1e-12, 'v in fondo');
  bilancio(giu);
});

prova('blocco tirato da una fune: N, verso del moto, lavoro di F, distacco', () => {
  const { m } = sim({ scena: 'piano_inclinato', variante: 'fune', parametri: { m: 2, theta: 30, mu_s: 0.4, mu_d: 0.3, F: 20, alpha: 20 }, iniziali: { s0: 2 } });
  const N = 2 * g * Math.cos(rad(30)) - 20 * Math.sin(rad(20)), Fp = 2 * g * Math.sin(rad(30)) - 20 * Math.cos(rad(20));
  rel(m.riep.N, N, 1e-12, 'N'); rel(m.riep.a, (Fp + 0.3 * N) / 2, 1e-12, 'a (sale)');
  uguale(m.riep.regime, 'sale ed esce dalla cima');
  bilancio(m);
  uguale(sim({ scena: 'piano_inclinato', variante: 'fune', parametri: { m: 2, theta: 30, F: 15, alpha: 20, mu_s: 0.4, mu_d: 0.3 } }).m.riep.regime, 'resta fermo');
  uguale(sim({ scena: 'piano_inclinato', variante: 'fune', parametri: { m: 1, theta: 30, F: 30, alpha: 90 } }).m.riep.regime, 'si stacca dal piano');
});

// ---------------------------------------------------------------- piano inclinato: rotolamento
const K = { sfera_piena: 2 / 5, sfera_cava: 2 / 3, cilindro_pieno: 1 / 2, disco: 1 / 2, cilindro_cavo: 1, anello: 1 };
prova('rotolamento puro dei sei corpi: a = g sinθ/(1 + k), tempo di discesa, I', () => {
  for (const [corpo, k] of Object.entries(K)) {
    const { m } = sim({ scena: 'piano_inclinato', variante: 'rotolamento', parametri: { corpo, m: 2, R: 0.1, theta: 30, mu_s: 1, mu_d: 0.8, L: 3 } });
    const a = g * Math.sin(rad(30)) / (1 + k);
    uguale(m.riep.regime, 'rotola senza strisciare', corpo);
    rel(m.riep.a, a, 1e-12, corpo + ' a'); rel(m.riep.t_fine, Math.sqrt(6 / a), 1e-12, corpo + ' t');
    rel(m.riep.I, k * 2 * 0.01, 1e-12, corpo + ' I'); rel(m.riep.mu_s_min, Math.tan(rad(30)) * k / (1 + k), 1e-12, corpo + ' μs minimo');
    rel(m.riep.K_rot / m.riep.K_tr, k, 1e-9, corpo + ' Krot/Ktr = k');
    vicino(m.riep.E_diss, 0, 1e-12, corpo + ' niente energia dissipata');
    bilancio(m);
  }
  const s = sim({ scena: 'piano_inclinato', variante: 'rotolamento', parametri: { corpo: 'cilindro_spesso', R: 0.1, r_int: 0.05, theta: 30, mu_s: 1, mu_d: 0.8 } }).m;
  rel(s.riep.a, g * 0.5 / (1 + 0.5 * (1 + 0.25)), 1e-12, 'cilindro spesso');
});

prova('soglia di strisciamento: sotto μs minimo rotola strisciando, con l\'attrito dinamico', () => {
  const k = 2 / 5, th = rad(60), mus = Math.tan(th) * k / (1 + k);
  uguale(sim({ scena: 'piano_inclinato', variante: 'rotolamento', parametri: { theta: 60, mu_s: mus * 1.000001, mu_d: 0.1 } }).m.riep.regime, 'rotola senza strisciare');
  const { m } = sim({ scena: 'piano_inclinato', variante: 'rotolamento', parametri: { m: 2, R: 0.1, theta: 60, mu_s: mus * 0.999, mu_d: 0.1 } });
  uguale(m.riep.regime, 'rotola strisciando');
  rel(m.riep.a, g * (Math.sin(th) - 0.1 * Math.cos(th)), 1e-12, 'a strisciando');
  rel(m.riep.alpha_ang, 0.1 * g * Math.cos(th) * 0.1 / (k * 0.01), 1e-12, 'α = μd N R / I');
  vero(m.riep.E_diss > 0, 'strisciando si dissipa'); bilancio(m);
});

prova('palla da bowling: striscia e poi rotola, v = v0/(1 + k) quando comincia il rotolamento puro', () => {
  const k = 2 / 5;
  const { m } = sim({ scena: 'piano_inclinato', variante: 'rotolamento', parametri: { corpo: 'sfera_piena', m: 7, R: 0.11, theta: 0, mu_s: 0.3, mu_d: 0.2, L: 20 }, iniziali: { v0: 5, omega0: 0 } });
  const ts = 5 / (0.2 * g * (1 + 1 / k));
  uguale(m.riep.regime, 'striscia e poi rotola senza strisciare');
  rel(m.riep.t_puro, ts, 1e-12, 'istante del rotolamento puro');
  rel(m.stato(ts + 0.1).val.v, 5 / (1 + k), 1e-12, 'v dopo');
  vicino(m.stato(ts + 0.1).val.vc, 0, 1e-12, 'punto di contatto fermo');
  rel(m.riep.E_diss, 0.5 * 7 * 25 * (k / (1 + k)), 1e-9, 'energia persa = ½mv0²·k/(1+k)');
  bilancio(m);
});

// ---------------------------------------------------------------- piano inclinato: due blocchi
prova('blocco sul piano e blocco appeso: a, tensioni (con la carrucola con massa), masse in equilibrio', () => {
  const th = rad(30), N1 = 2 * g * Math.cos(th), Fd = 2 * g * Math.sin(th) - 1.5 * g;
  const { m } = sim({ scena: 'piano_inclinato', variante: 'due_blocchi', parametri: { config: 'appeso', m1: 2, m2: 1.5, theta: 30, mu_s: 0.2, mu_d: 0.1, M: 0 } });
  const a = (Fd + 0.1 * N1) / 3.5;
  rel(m.riep.a, a, 1e-12, 'a (il blocco 1 sale)'); rel(m.riep.T2, 1.5 * (g + a), 1e-12, 'T'); rel(m.riep.T1, m.riep.T2, 1e-12, 'carrucola ideale: T1 = T2');
  bilancio(m);
  const c = sim({ scena: 'piano_inclinato', variante: 'due_blocchi', parametri: { config: 'appeso', m1: 2, m2: 1.5, theta: 30, mu_s: 0.2, mu_d: 0.1, M: 1 } }).m;
  const a2 = (Fd + 0.1 * N1) / 4;
  rel(c.riep.a, a2, 1e-12, 'a con M'); rel(c.riep.T1 - c.riep.T2, 0.5 * a2, 1e-12, 'T1 − T2 = (M/2)·a');
  bilancio(c);
  // θ = 90°, masse uguali, niente attrito: equilibrio
  uguale(sim({ scena: 'piano_inclinato', variante: 'due_blocchi', parametri: { config: 'appeso', m1: 1, m2: 1, theta: 90, mu_s: 0, mu_d: 0 } }).m.riep.regime, 'restano fermi');
});

prova('due blocchi sul piano: insieme con la fune tesa, oppure la fune si allenta', () => {
  const th = rad(30), N = g * Math.cos(th);
  const t = sim({ scena: 'piano_inclinato', variante: 'due_blocchi', parametri: { config: 'sul_piano', m1: 1, m2: 1, theta: 30, mu_s: 0.4, mu_d: 0.4, mu_s2: 0.2, mu_d2: 0.2, L: 3, d: 0.5 } }).m;
  const a = g * Math.sin(th) - (0.4 * N + 0.2 * N) / 2;
  uguale(t.riep.regime, 'scendono insieme'); rel(t.riep.a, a, 1e-12, 'a comune');
  rel(t.riep.T1, g * Math.sin(th) - 0.2 * N - a, 1e-12, 'tensione'); bilancio(t);
  const s = sim({ scena: 'piano_inclinato', variante: 'due_blocchi', parametri: { config: 'sul_piano', m1: 1, m2: 1, theta: 30, mu_s: 0.2, mu_d: 0.2, mu_s2: 0.4, mu_d2: 0.4, L: 3, d: 0.5 } }).m;
  uguale(s.riep.regime, 'la fune si allenta'); bilancio(s);
});

// ---------------------------------------------------------------- proiettile
prova('proiettile nel vuoto: gittata, altezza massima, tempo di volo (anche da un\'altezza)', () => {
  const { m } = sim({ scena: 'proiettile', parametri: { v0: 15, alpha: 45, h0: 0 } });
  rel(m.riep.gittata, 225 / g, 1e-12, 'gittata = v0² sin2α / g'); rel(m.riep.h_max, 225 * 0.5 / (2 * g), 1e-12, 'h max');
  rel(m.riep.t_volo, 2 * 15 * Math.sin(rad(45)) / g, 1e-12, 't volo'); rel(m.riep.v_impatto, 15, 1e-12, 'v impatto = v0');
  rel(m.riep.angolo_impatto, 45, 1e-10, 'angolo d\'impatto');
  bilancio(m);
  const h = sim({ scena: 'proiettile', parametri: { v0: 10, alpha: 30, h0: 20 } }).m, vy = 5;
  const tv = (vy + Math.sqrt(vy * vy + 2 * g * 20)) / g;
  rel(h.riep.t_volo, tv, 1e-12, 't volo da h0'); rel(h.riep.gittata, 10 * Math.cos(rad(30)) * tv, 1e-12, 'gittata da h0');
  rel(h.riep.v_impatto, Math.sqrt(100 + 2 * g * 20), 1e-12, 'v impatto (energia)');
});

prova('resistenza lineare: soluzione esatta, punto più alto e suolo', () => {
  const { m } = sim({ scena: 'proiettile', parametri: { v0: 30, alpha: 60, m: 0.5, aria: 'lineare', b: 0.1 } });
  const k = 0.2, vy0 = 30 * Math.sin(rad(60)), vx0 = 15;
  rel(m.riep.t_salita, Math.log(1 + k * vy0 / g) / k, 1e-12, 't al punto più alto');
  rel(m.riep.h_max, (vy0 - g / k * Math.log(1 + k * vy0 / g)) / k, 1e-10, 'h max');
  rel(m.riep.gittata, vx0 / k * (1 - Math.exp(-k * m.riep.t_volo)), 1e-12, 'gittata');
  vicino(m.stato(m.riep.t_volo).val.y, 0, 1e-9, 'al suolo y = 0');
  vero(m.riep.gittata < m.riep.gittata_vuoto, 'con l\'aria la gittata è minore');
  rel(m.riep.v_lim, 0.5 * g / 0.1, 1e-12, 'v limite = mg/b');
  bilancio(m);
});

prova('resistenza lineare minuscola (k = 10⁻¹⁰ 1/s): niente perdita di cifre, torna il vuoto con la correzione del primo ordine (F16)', () => {
  const v0 = 30, al = 60, vx0 = v0 * Math.cos(rad(al)), vy0 = v0 * Math.sin(rad(al)), h0 = 2;
  for (const k of [1e-10, 1e-7, 1e-4]) {
    const { m } = sim({ scena: 'proiettile', parametri: { v0, alpha: al, h0, m: 1, aria: 'lineare', b: k } });
    // soluzione esatta in serie di u = k·t (a questi k bastano pochi termini: lo scarto è ~u⁴)
    const X = (t, u) => vx0 * t * (1 - u / 2 + u * u / 6 - u ** 3 / 24);
    const Y = (t, u) => h0 + vy0 * t * (1 - u / 2 + u * u / 6 - u ** 3 / 24) - g * t * t * (0.5 - u / 6 + u * u / 24 - u ** 3 / 120);
    for (const f of [0.1, 0.4, 0.8]) {
      const t = m.T * f, S = m.stato(t), u = k * t;
      vicino(S.val.x, X(t, u), 1e-9 * Math.abs(X(t, u)) + 1e-12, `x a k=${k}, t=${t.toFixed(2)}`);
      vicino(S.val.y, Math.max(Y(t, u), 0), 1e-9 * Math.abs(Y(t, u)) + 1e-12, `y a k=${k}, t=${t.toFixed(2)}`);
      const vx = vx0 * Math.exp(-u), vy = vy0 * Math.exp(-u) - g * t * (1 - u / 2 + u * u / 6 - u ** 3 / 24);
      vicino(S.val.vx, vx, 1e-9 * Math.abs(vx), 'vx'); vicino(S.val.vy, vy, 1e-9 * Math.abs(vy) + 1e-12, 'vy');
    }
    // il tempo di volo è quello del vuoto, corretto di poco; la palla tocca il suolo
    vicino(m.riep.t_volo, m.riep.t_volo_vuoto, 1e-3 * m.riep.t_volo_vuoto + 2 * k * m.riep.t_volo_vuoto ** 2, 'tempo di volo');
    vicino(m.stato(m.riep.t_volo).val.y, 0, 1e-9, 'al suolo y = 0');
  }
});

prova('resistenza quadratica (RK4): lancio verticale contro le formule esatte', () => {
  const c = 0.02, mm = 0.5, cc = c / mm, v0 = 40;
  const { m } = sim({ scena: 'proiettile', parametri: { v0, alpha: 90, m: mm, aria: 'quadratica', c } });
  const hmax = Math.log(1 + cc * v0 * v0 / g) / (2 * cc), vl = Math.sqrt(g / cc);
  rel(m.riep.h_max, hmax, 1e-6, 'h max (RK4)');
  rel(m.riep.t_salita, Math.atan(v0 / vl) / Math.sqrt(g * cc), 1e-6, 't salita = atan(v0/vl)/√(g·c/m)');
  rel(m.riep.v_impatto, vl * Math.sqrt(1 - Math.exp(-2 * cc * hmax)), 1e-6, 'v d\'impatto');
  vicino(m.riep.gittata, 0, 1e-9, 'verticale: gittata nulla');
  bilancio(m, 1e-6);
});

// ---------------------------------------------------------------- molla
prova('molla orizzontale: periodo, posizione, energia', () => {
  const { m } = sim({ scena: 'molla', parametri: { m: 0.5, k: 20 }, iniziali: { x0: 0.1, v0: 0.3 } });
  const w = Math.sqrt(40);
  rel(m.riep.T, 2 * Math.PI / w, 1e-14, 'T'); rel(m.riep.A, Math.hypot(0.1, 0.3 / w), 1e-14, 'A');
  for (const t of [0.13, 0.5, 1.7]) rel(m.stato(t).val.x, 0.1 * Math.cos(w * t) + 0.3 / w * Math.sin(w * t), 1e-12, `x(${t})`);
  bilancio(m, 1e-12);
});

prova('molla con attrito: l\'ampiezza cala di 2μd·m·g/k ogni mezza oscillazione, poi si ferma', () => {
  const { m } = sim({ scena: 'molla', parametri: { m: 0.5, k: 20, mu_s: 0.1, mu_d: 0.1 }, iniziali: { x0: 0.1, v0: 0 } });
  const D = 2 * 0.1 * 0.5 * g / 20, w = Math.sqrt(40);
  uguale(m.riep.n_mezze, 2);
  rel(m.riep.x_fine, 0.1 - 2 * D, 1e-12, 'posizione di arresto');
  rel(m.riep.t_stop, 2 * Math.PI / w, 1e-12, 'si ferma dopo due mezze oscillazioni');
  rel(m.stato(Math.PI / w).val.x, -(0.1 - D), 1e-12, 'dopo mezza oscillazione');
  bilancio(m, 1e-12);
});

prova('molla verticale: allungamento all\'equilibrio, periodo uguale, energia', () => {
  const { m } = sim({ scena: 'molla', variante: 'verticale', parametri: { m: 0.5, k: 20 }, iniziali: { y0: -0.5 * g / 20 } });
  rel(m.riep.d_eq, 0.5 * g / 20, 1e-14, 'Δℓ = mg/k'); rel(m.riep.T, 2 * Math.PI * Math.sqrt(0.5 / 20), 1e-14, 'T');
  // lasciata con la molla a riposo: arriva a 2·Δℓ sotto
  rel(m.stato(m.riep.T / 2).val.y, 0.5 * g / 20, 1e-12, 'punto più basso');
  bilancio(m, 1e-12);
});

// ---------------------------------------------------------------- pendolo
// il periodo misurato sulla simulazione: tra due passaggi per θ = 0 nello stesso verso (bisezione su stato(t))
function periodoMisurato(m) {
  const th = t => m.stato(t).val.theta, zeri = [];
  const n = 4000;
  for (let i = 1; i <= n && zeri.length < 3; i++) {
    let a = m.T * (i - 1) / n, b = m.T * i / n;
    if (th(a) < 0 && th(b) >= 0) { for (let k = 0; k < 60; k++) { const c = (a + b) / 2; if (th(c) < 0) a = c; else b = c; } zeri.push((a + b) / 2); }
  }
  return zeri[1] - zeri[0];
}
prova('pendolo: piccole oscillazioni ≈ 2π√(L/g); grandi angoli = 4√(L/g)·K(sin θ/2)', () => {
  const pic = sim({ scena: 'pendolo', parametri: { L: 1 }, iniziali: { theta0: 2 } }).m;
  rel(pic.riep.T0, 2 * Math.PI / Math.sqrt(g), 1e-14, 'T0');
  rel(periodoMisurato(pic), pic.riep.T, 1e-6, 'periodo misurato = esatto');
  vicino(pic.riep.scarto, 100 * (rad(2) ** 2) / 16, 1e-4, 'scarto ≈ θ²/16');
  const gr = sim({ scena: 'pendolo', parametri: { L: 1, vincolo: 'asta' }, iniziali: { theta0: 120 } }).m;
  rel(gr.riep.T, 4 / Math.sqrt(g) * ellK(Math.sin(rad(60))), 1e-12, 'periodo esatto');
  rel(periodoMisurato(gr), gr.riep.T, 1e-6, 'periodo misurato a 120°');
  vero(gr.riep.T / gr.riep.T0 > 1.37 && gr.riep.T / gr.riep.T0 < 1.38, 'a 120° circa il 37 % in più');
  bilancio(gr, 1e-6);
  // K(k) con la media aritmetico-geometrica: valore noto K(1/√2) = Γ(1/4)²/(4√π)
  rel(ellK(Math.SQRT1_2), 1.8540746773013719, 1e-14, 'K(1/√2)');
});

prova('Störmer-Verlet: energia entro 1e-5 dopo 100 periodi', () => {
  const W2 = g, T0 = 2 * Math.PI / Math.sqrt(W2), h = T0 / 4000;
  const r = integraVerlet(q => [-W2 * Math.sin(q[0])], [rad(150)], [0], h, 100 * T0);
  const E = i => 0.5 * r.v[0][i] ** 2 - W2 * Math.cos(r.q[0][i]), E0 = E(0);
  let peggio = 0;
  for (let i = 0; i < r.t.length; i += 97) peggio = Math.max(peggio, Math.abs(E(i) - E0) / Math.abs(E0));
  vero(peggio < 1e-5, `scostamento ${peggio}`);
});

prova('pendolo con la fune: a 150° la tensione si annulla, la fune si allenta; con l\'asta no', () => {
  const f = sim({ scena: 'pendolo', parametri: { L: 1, vincolo: 'fune' }, iniziali: { theta0: 150 } }).m;
  uguale(f.riep.regime, 'la fune si allenta'); vero(f.eventi.some(e => /allenta/.test(e.testo)), 'evento');
  bilancio(f, 1e-6);
  const a = sim({ scena: 'pendolo', parametri: { L: 1, vincolo: 'asta' }, iniziali: { theta0: 150 } }).m;
  uguale(a.riep.regime, 'oscilla');
  const giro = sim({ scena: 'pendolo', parametri: { L: 1, vincolo: 'asta' }, iniziali: { theta0: 0, omega0: 8 } }).m;
  uguale(giro.riep.regime, 'fa il giro completo');
});

prova('tensione del pendolo semplice: massima in basso m(g + v²/L)', () => {
  const { m } = sim({ scena: 'pendolo', parametri: { L: 2, m: 0.5 }, iniziali: { theta0: 60 } });
  const v2 = 2 * g * 2 * (1 - Math.cos(rad(60)));
  rel(m.riep.T_max, 0.5 * (g + v2 / 2), 1e-12, 'T max'); rel(m.riep.T_min, 0.5 * g * Math.cos(rad(60)), 1e-6, 'T min');
});

prova('pendolo fisico: asta appesa a un estremo, T0 = 2π√(2L/(3g)), L_eq = 2L/3', () => {
  const { m } = sim({ scena: 'pendolo', variante: 'fisico', parametri: { corpo: 'asta', m: 1, ell: 1, d: 0.5 }, iniziali: { theta0: 5 } });
  rel(m.riep.I, 1 / 3, 1e-14, 'I = mL²/3'); rel(m.riep.L_eq, 2 / 3, 1e-14, 'L_eq');
  rel(m.riep.T0, 2 * Math.PI * Math.sqrt(2 / (3 * g)), 1e-14, 'T0');
  rel(periodoMisurato(m), m.riep.T, 1e-6, 'periodo misurato');
  const disco = sim({ scena: 'pendolo', variante: 'fisico', parametri: { corpo: 'disco', R: 0.2 } }).m;
  rel(disco.riep.I, 0.5 * 0.5 * 0.04 + 0.5 * 0.04, 1e-14, 'disco appeso al bordo: I = 3/2 mR²');
  bilancio(m, 1e-6);
});

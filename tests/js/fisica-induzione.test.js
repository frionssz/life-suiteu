// Laboratorio fisica, Fisica 2 (fase 5): induzione. Barra sui binari (lanciata e trainata), spira che attraversa una
// zona di campo (a velocità costante e libera), alternatore e dinamo. Le soluzioni esatte dell'app si confrontano con
// cose calcolate qui in modo indipendente: RK4 sull'equazione del moto (1e-8), f.e.m. = −dΦ/dt per differenze finite
// (1e-6), energia dissipata = ∫ I²R dt con Simpson (1e-6), medie su un periodo (1e-9). E la legge di Lenz.
import { prova, uguale, vicino, vero, lancia, contiene, nonContiene } from './prova.js';
import { catalogo, leggiBlocco } from '/js/fisica/blocco.js';
import { simula } from '/js/fisica/scene/index.js';
import { integraRK4, campiona } from '/js/fisica/motore.js';
import { leggiValore, unitaComoda } from '/js/fisica/unita.js';

const cat = await catalogo();
const sim = o => simula(leggiBlocco(JSON.stringify(o), cat));
const rel = (a, b, tol, msg) => vicino(a, b, Math.abs(b) * tol + 1e-300, msg);
const PI = Math.PI;
// ∫ f dt da a a b con Simpson (n pari)
const simpson = (f, a, b, n = 4000) => { let s = 0; for (let i = 0; i <= n; i++) s += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * f(a + (b - a) * i / n); return s * (b - a) / n / 3; };
// −dΦ/dt per differenze finite centrate
const derivata = (m, t, h) => -(m.stato(t + h).val.Phi - m.stato(t - h).val.Phi) / (2 * h);

prova('induzione: le unità della resistenza', () => {
  rel(leggiValore('500 mΩ', 'resistenza'), 0.5, 1e-15, 'mΩ');
  rel(leggiValore('2,2 kΩ', 'resistenza'), 2200, 1e-15, 'kΩ');
  rel(leggiValore('10 ohm', 'resistenza'), 10, 1e-15, 'ohm');
  rel(leggiValore('3 Ω', 'resistenza'), 3, 1e-15, 'segno dell\'ohm (U+2126)');
  uguale(unitaComoda('resistenza', [0.5]).u, 'mΩ');
  lancia(() => leggiValore('3 V', 'resistenza'), /unità/);
});

// ---------------------------------------------------------------- barra sui binari
prova('barra lanciata: v = v0 e^(−t/τ) contro RK4, f.e.m. = BLv = −dΦ/dt, strada e carica totali', () => {
  const p = { B: 0.8, L: 0.4, R: 0.5, m: 0.1, x0: 0.3 }, v0 = 3;
  const s = sim({ scena: 'barra_binari', variante: 'lanciata', parametri: p, iniziali: { v0 } });
  const k = (p.B * p.L) ** 2 / p.R, tau = p.m / k;
  rel(s.riep.tau, tau, 1e-14, 'τ = mR/(B²L²)');
  const r = integraRK4((t, y) => [y[1], -k * y[1] / p.m], 0, [p.x0, v0], tau / 2000, s.T);
  for (const i of [500, 2000, 6000, r.t.length - 1]) {
    const S = s.stato(r.t[i]);
    rel(S.val.v, r.y[1][i], 1e-9, `v a t = ${r.t[i]}`); rel(S.val.x, r.y[0][i], 1e-9, `x a t = ${r.t[i]}`);
  }
  for (const t of [0.1, 0.5, 1.3].map(f => f * tau)) {
    const S = s.stato(t);
    rel(S.val.fem, -p.B * p.L * S.val.v, 1e-14, 'f.e.m. = −BLv');
    rel(S.val.fem, derivata(s, t, tau * 1e-4), 1e-6, 'f.e.m. = −dΦ/dt');
    rel(S.val.I, S.val.fem / p.R, 1e-14, 'I = f.e.m./R');
    rel(S.val.F_B, Math.abs(S.val.I) * p.L * p.B, 1e-13, 'F = I L B');
  }
  rel(s.riep.x_tot, v0 * tau, 1e-14, 'strada fino a fermarsi');
  rel(s.riep.Q_tot, p.B * p.L * v0 * tau / p.R, 1e-14, 'Q = ΔΦ/R');
  rel(simpson(t => Math.abs(s.stato(t).val.I), 0, s.T), s.riep.Q_tot * (1 - Math.exp(-5)), 1e-8, '∫|I| dt fino a 5τ');
  rel(s.riep.E_diss, 0.5 * p.m * v0 * v0, 1e-14, 'energia dissipata in tutto');
});

prova('barra: energia dissipata = ∫ I²R dt; legge di Lenz (la forza si oppone, il verso dipende da B)', () => {
  for (const variante of ['lanciata', 'trainata']) {
    const s = sim({ scena: 'barra_binari', variante, parametri: { B: '1 T', L: '50 cm', R: '1 Ω', m: '200 g', ...(variante === 'trainata' ? { F: '0,5 N' } : {}) }, iniziali: { v0: '1 m/s' } });
    const t1 = s.T * 0.7, Ed = simpson(t => { const I = s.stato(t).val.I; return I * I; }, 0, t1) * 1;
    rel(s.stato(t1).E.Ed, Ed, 1e-6, `${variante}: E_d = ∫ I²R dt`);
    if (variante === 'trainata') { const E = s.stato(t1).E; rel(E.W + 0.5 * 0.2 * 1, E.K + E.Ed, 1e-12, 'W + K0 = K + E_d'); }
  }
  const su = sim({ scena: 'barra_binari', parametri: { B: '1 T' } }), giu = sim({ scena: 'barra_binari', parametri: { B: '-1 T' } });
  const S1 = su.stato(0.2), S2 = giu.stato(0.2);
  vero(S1.val.fem < 0 && S2.val.fem > 0, 'B esce: corrente oraria; B entra: antioraria');
  contiene(su.riep.verso, 'orario'); contiene(giu.riep.verso, 'antiorario');
  for (const S of [S1, S2]) vero(S.forze.find(f => f.tipo === 'FB').F[0] < 0, 'la forza frena sempre (si oppone a v)');
});

prova('barra trainata: velocità limite FR/(B²L²), potenza F·v = I²R, contro RK4', () => {
  const p = { B: 1, L: 0.5, R: 1, m: 0.2, x0: 0.4, F: 0.5 };
  const s = sim({ scena: 'barra_binari', variante: 'trainata', parametri: p });
  const k = (p.B * p.L) ** 2 / p.R;
  rel(s.riep.v_lim, p.F / k, 1e-14, 'v_lim'); rel(s.riep.P_lim, p.F * p.F / k, 1e-14, 'P = F v_lim');
  rel(s.riep.I_lim ** 2 * p.R, s.riep.P_lim, 1e-13, 'P = I²R');
  const r = integraRK4((t, y) => [y[1], (p.F - k * y[1]) / p.m], 0, [p.x0, 0], s.riep.tau / 2000, s.T);
  const u = r.t.length - 1;
  rel(s.stato(r.t[u]).val.v, r.y[1][u], 1e-9, 'v finale'); rel(s.stato(r.t[u]).val.x, r.y[0][u], 1e-9, 'x finale');
  rel(s.stato(s.T).val.v, s.riep.v_lim * (1 - Math.exp(-5)), 1e-12, 'dopo 5τ');
});

// ---------------------------------------------------------------- spira che attraversa la zona del campo
prova('spira a velocità costante: Φ a trapezio, f.e.m. = −dΦ/dt solo entrando e uscendo, Lenz, energia e carica', () => {
  const p = { a: 0.1, b: 0.05, R: 0.5, B: 1, D: 0.3, x0: -0.2, v: 0.5 };
  const s = sim({ scena: 'spira_campo', variante: 'costante', parametri: p });
  const fem = p.B * p.b * p.v;
  rel(s.riep.fem, fem, 1e-14, 'f.e.m. = Bbv'); rel(s.riep.I, fem / p.R, 1e-14, 'I'); rel(s.riep.F, (p.B * p.b) ** 2 * p.v / p.R, 1e-14, 'forza');
  rel(s.riep.Phi_max, p.B * p.b * p.a, 1e-14, 'Φ max');
  // il lato dietro in x(t) = x0 + v t: entra per x ∈ (−a, 0), è tutta dentro per (0, D − a), esce per (D − a, D)
  const tx = x => (x - p.x0) / p.v;
  for (const [x, atteso] of [[-0.15, 0], [-0.05, -fem], [0.1, 0], [0.25, fem], [0.4, 0]]) {
    const t = tx(x), S = s.stato(t);
    vicino(S.val.fem, atteso, 1e-12, `f.e.m. con il lato dietro in ${x}`);
    vicino(derivata(s, t, 1e-5), atteso, 1e-9, `−dΦ/dt in ${x}`);
  }
  rel(s.stato(tx(-0.05)).val.Phi, p.B * p.b * 0.05, 1e-12, 'Φ a metà dell\'entrata');
  vero(s.stato(tx(-0.05)).val.I < 0 && s.stato(tx(0.25)).val.I > 0, 'entrando oraria, uscendo antioraria (B esce dal foglio)');
  const Ed = simpson(t => { const I = s.stato(t).val.I; return I * I * p.R; }, 0, s.T, 20000);
  rel(Ed, s.riep.E_diss, 2e-3, 'E_diss = ∫ I²R dt (le discontinuità limitano Simpson)');
  rel(s.stato(s.T).E.Ed, s.riep.E_diss, 1e-12, 'E_d alla fine'); rel(s.stato(s.T).E.W, s.riep.E_diss, 1e-12, 'lavoro esterno = energia dissipata');
  rel(s.riep.Q, p.B * p.b * p.a / p.R, 1e-14, 'Q = Φ_max/R');
  uguale(s.eventi.length, 4, 'i quattro passaggi');
  // spira più larga della zona: il flusso ha un tratto costante B b D mentre la attraversa
  const g = sim({ scena: 'spira_campo', variante: 'costante', parametri: { ...p, a: 0.5, x0: -0.7 } }), tg = x => (x + 0.7) / p.v;
  vicino(g.stato(0).val.Phi, 0, 1e-15, 'prima di arrivare');
  rel(g.stato(tg(-0.1)).val.Phi, p.B * p.b * p.D, 1e-12, 'spira a cavallo della zona: Φ = B b D');
  vicino(g.stato(tg(-0.1)).val.fem, 0, 1e-12, 'e nessuna f.e.m.');
  rel(g.riep.Phi_max, p.B * p.b * p.D, 1e-14, 'Φ max = B b D');
});

prova('spira libera: Δv = −(B²b²/mR)·Δx mentre il flusso cambia, contro RK4; si può fermare dentro', () => {
  const p = { a: 0.1, b: 0.05, R: 0.5, B: 1, D: 0.3, x0: -0.2, m: 0.002 };
  const s = sim({ scena: 'spira_campo', variante: 'libera', parametri: p, iniziali: { v0: 1 } });
  const k2 = (p.B * p.b) ** 2 / p.R, tau = p.m / k2;
  rel(s.riep.tau, tau, 1e-14, 'τ');
  rel(s.riep.v_dentro, 1 - p.a / tau, 1e-12, 'velocità dopo l\'entrata');
  rel(s.riep.v_fin, 1 - 2 * p.a / tau, 1e-12, 'velocità finale');
  rel(s.riep.E_diss, 0.5 * p.m * (1 - s.riep.v_fin ** 2), 1e-12, 'energia dissipata = K persa');
  // RK4 con la forza che dipende dalla posizione (c = +1, 0, −1)
  const c = x => ((x + p.a >= 0 && x + p.a <= p.D) ? 1 : 0) - ((x >= 0 && x <= p.D) ? 1 : 0);
  const r = integraRK4((t, y) => [y[1], -k2 * c(y[0]) ** 2 * y[1] / p.m], 0, [p.x0, 1], 1e-5, s.T);
  for (const i of [5000, 20000, r.t.length - 1]) { const S = s.stato(r.t[i]); vicino(S.val.x, r.y[0][i], 1e-6, `x a t = ${r.t[i]}`); vicino(S.val.v, r.y[1][i], 1e-5, `v a t = ${r.t[i]}`); }
  // troppo lenta: si ferma mentre entra, con il lato dietro in x_in + v0 τ
  const f = sim({ scena: 'spira_campo', variante: 'libera', parametri: p, iniziali: { v0: 0.2 } });
  rel(f.riep.x_stop, -p.a + 0.2 * tau, 1e-12, 'dove si ferma'); uguale(f.riep.v_fin, 0); contiene(f.riep.esito, 'si ferma');
  vero(f.stato(f.T).val.v < 0.2 * 1e-3, 'alla fine è (quasi) ferma');
  lancia(() => sim({ scena: 'spira_campo', parametri: { x0: 0.5, D: 0.3 } }), /x0/);
});

// ---------------------------------------------------------------- alternatore e dinamo
prova('alternatore: f.e.m. = −dΦ/dt, potenza media ε²max/2R, coppia·ω = potenza, coppia frenante (Lenz)', () => {
  const p = { N: 100, a: 0.1, b: 0.1, B: 0.2, omega: 31.4159265, R: 10 };
  const s = sim({ scena: 'alternatore', parametri: p });
  const Em = p.N * p.B * p.a * p.b * p.omega, T = 2 * PI / p.omega;
  rel(s.riep.fem_max, Em, 1e-14, 'NBAω'); rel(s.riep.fem_eff, Em / Math.SQRT2, 1e-14, 'efficace');
  rel(s.riep.P_media, Em * Em / (2 * p.R), 1e-14, 'potenza media');
  rel(simpson(t => s.stato(t).val.P, 0, T), s.riep.P_media * T, 1e-9, '∫ P dt su un periodo');
  rel(Math.sqrt(simpson(t => s.stato(t).val.fem ** 2, 0, T) / T), s.riep.fem_eff, 1e-9, 'valore efficace dalla media dei quadrati');
  for (const t of [0.13, 0.41, 0.77].map(f => f * T)) {
    const S = s.stato(t);
    rel(S.val.fem, derivata(s, t, T * 1e-5), 1e-6, `−dΦ/dt a t = ${t}`);
    rel(S.val.tau * p.omega, S.val.P, 1e-12, 'τω = P');
    // le due forze: somma nulla, momento che si oppone alla rotazione (antioraria)
    const [f1, f2] = S.forze, M = f1.da[0] * f1.F[1] - f1.da[1] * f1.F[0] + f2.da[0] * f2.F[1] - f2.da[1] * f2.F[0];
    vicino(f1.F[1] + f2.F[1], 0, 1e-15, 'coppia: somma nulla');
    rel(-M, S.val.tau, 1e-12, 'il momento magnetico frena (è −τ)');
  }
  rel(s.riep.T, T, 1e-14, 'periodo');
});

prova('dinamo: f.e.m. raddrizzata, media 2εmax/π, stessa potenza dell\'alternatore', () => {
  const p = { N: 50, a: 0.2, b: 0.1, B: 0.5, omega: 100, R: 4 };
  const s = sim({ scena: 'alternatore', variante: 'dinamo', parametri: p }), a = sim({ scena: 'alternatore', parametri: p });
  const Em = p.N * p.B * p.a * p.b * p.omega, T = 2 * PI / p.omega;
  rel(s.riep.fem_media, 2 * Em / PI, 1e-14, 'media');
  rel(simpson(t => s.stato(t).val.fem, 0, T) / T, 2 * Em / PI, 1e-9, 'media integrata');
  vero(campiona(s).canali.fem.every(x => x >= 0), 'sempre dello stesso segno');
  rel(s.riep.P_media, a.riep.P_media, 1e-14, 'potenza come l\'alternatore');
});

// ---------------------------------------------------------------- blocco e disegno
prova('blocco e disegno: «corrente» in mostra, frecce della corrente, la vista segue la barra trainata', async () => {
  const d = leggiBlocco('{"scena":"barra_binari","variante":"trainata","mostra":{"corrente":false}}', cat);
  uguale(d.mostra.corrente, false); uguale(d.avvisi.length, 0);
  const { creaVista2d } = await import('/js/fisica/vista2d.js');
  const { DISEGNI } = await import('/js/fisica/disegni2d.js');
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:640px;height:420px;display:flex';
  document.body.appendChild(host);
  try {
    const m = simula(d), v = creaVista2d(host);
    v.mostra(d, m, DISEGNI.barra_binari, { forze: true, corrente: true }, campiona(m));
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    v.frame(m.T / 2);
    contiene(v.el.innerHTML, 'f2-corr', 'frecce della corrente');
    // alla fine la barra (che ha fatto più di 7 m) è ancora dentro la vista
    v.frame(m.T);
    const x = +v.el.querySelector('.f2-barra').getAttribute('x1');
    vero(x > 0 && x < 640, `barra in x = ${x} px`);
    v.opzioni({ corrente: false }); v.frame(m.T / 2);
    nonContiene(v.el.innerHTML, 'f2-corr', 'senza le frecce della corrente');
    v.dispose();
  } finally { host.remove(); }
});

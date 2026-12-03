// Laboratorio fisica, Fisica 2 (fase 4): magnetostatica e forza di Lorentz. Fili, forza tra fili, spira (integrali
// ellittici contro Biot-Savart numerico), solenoide (forma chiusa contro la somma delle spire), effetto Hall; cariche
// in campi E e B (parabola esatta, Boris contro l'elica e la cicloide esatte), ciclotrone, spettrometro.
// Tolleranze: formule esatte 1e-12; Biot-Savart con 20 000 tratti 1e-9; solenoide contro 4000 spire 1e-5 (lontano
// dall'avvolgimento); Boris (1000 passi per giro) 1e-4 sulla traiettoria, energia in B puro 1e-12.
import { prova, uguale, vicino, vero, lancia, contiene } from './prova.js';
import { catalogo, leggiBlocco, FisError } from '/js/fisica/blocco.js';
import { simula } from '/js/fisica/scene/index.js';
import { campoFili, campoSpira, spiraAsse, campoSolenoide, solenoideAsse, lineaChiusa, cel } from '/js/fisica/campib.js';
import { ellE, ellK, integraBoris } from '/js/fisica/motore.js';
import { COSTANTI, leggiValore, unitaComoda, fmtCampo } from '/js/fisica/unita.js';

const cat = await catalogo();
const MU0 = COSTANTI.mu0, QE = COSTANTI.e;
const sim = o => simula(leggiBlocco(JSON.stringify(o), cat));
const rel = (a, b, tol, msg) => vicino(a, b, Math.abs(b) * tol + 1e-300, msg);
const PI = Math.PI;

// ---------------------------------------------------------------- costanti e unità
prova('magnetismo: costanti CODATA 2022, masse delle particelle, unità nuove', () => {
  rel(MU0, 1.25663706127e-6, 1e-15, 'μ0');
  rel(COSTANTI.me, 9.1093837139e-31, 1e-15, 'elettrone');
  rel(COSTANTI.mp, 1.67262192595e-27, 1e-15, 'protone');
  rel(COSTANTI.malfa, COSTANTI.me / 1.370933554733e-4, 1e-10, 'α dal rapporto me/mα CODATA 2022');
  rel(COSTANTI.md, 1875.61294500e6 * QE / COSTANTI.c ** 2, 1e-9, 'deutone (energia a riposo 1875,61294500 MeV)');
  rel(COSTANTI.u, 1.66053906892e-27, 1e-15, 'unità di massa atomica');
  rel(MU0 / (4 * PI), 1e-7, 1e-9, 'μ0/4π ≈ 10⁻⁷ entro una parte su un miliardo');
  rel(leggiValore('50 mT', 'campo_magnetico'), 0.05, 1e-15, 'mT');
  rel(leggiValore('3 G', 'campo_magnetico'), 3e-4, 1e-15, 'gauss');
  rel(leggiValore('200 μA', 'corrente'), 2e-4, 1e-15, 'μA');
  rel(leggiValore('20 u', 'massa'), 20 * COSTANTI.u, 1e-15, 'u');
  rel(leggiValore('8,5e28 m⁻³', 'densita_portatori'), 8.5e28, 1e-15, 'm⁻³');
  rel(leggiValore('1e16 cm-3', 'densita_portatori'), 1e22, 1e-15, 'cm⁻³');
  rel(leggiValore('2 MeV', 'energia'), 2e6 * QE, 1e-15, 'MeV');
  lancia(() => leggiValore('3 kg', 'campo_magnetico'), /unità/);
  uguale(unitaComoda('campo_magnetico', [4e-5]).u, 'μT');
  uguale(unitaComoda('campo_magnetico', [0.5]).u, 'mT');
  uguale(unitaComoda('potenziale', [6.24e-3]).u, 'mV');
  uguale(unitaComoda('potenziale', [1e5]).u, 'kV');
  uguale(unitaComoda('campo_magnetico', [0]).u, 'T', 'lo zero nell\'unità SI');
  uguale(fmtCampo(1e22), '1e22'); uguale(fmtCampo(5e-4), '5e-4'); uguale(fmtCampo(2.5e7), '2,5e7');
});

prova('integrali ellittici: E(k) contro la quadratura, cel di Bulirsch contro K', () => {
  const Eq = k => { let s = 0; const n = 20000; for (let i = 0; i <= n; i++) { const f = PI / 2 * i / n; s += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * Math.sqrt(1 - k * k * Math.sin(f) ** 2); } return s * PI / 2 / n / 3; };
  for (const k of [0, 0.2, 0.6, 0.9, 0.99]) rel(ellE(k), Eq(k), 1e-12, `E(${k})`);
  vicino(ellE(0), PI / 2, 1e-15, 'E(0)'); vicino(ellE(1), 1, 0, 'E(1)');
  // cel(kc, 1, 1, 1) = K(k) con kc = √(1 − k²)
  for (const k of [0.1, 0.5, 0.95]) rel(cel(Math.sqrt(1 - k * k), 1, 1, 1), ellK(k), 1e-13, `cel = K(${k})`);
});

// ---------------------------------------------------------------- fili
prova('filo: B = μ0I/2πr, regola della mano destra, sovrapposizione; le linee sono le curve di livello di A_z', () => {
  const f = [{ I: 10, p: [0, 0] }];
  const c = campoFili(f, 0.05, 0);
  rel(Math.hypot(...c.B), MU0 * 10 / (2 * PI * 0.05), 1e-14, 'modulo');
  vero(c.B[1] > 0 && Math.abs(c.B[0]) < 1e-20, 'I esce dal foglio: B antiorario (a destra del filo punta in su)');
  // due fili opposti: nel punto medio i campi si sommano
  const due = campoFili([{ I: 5, p: [-0.02, 0] }, { I: -5, p: [0.02, 0] }], 0, 0);
  rel(due.B[1], 2 * MU0 * 5 / (2 * PI * 0.02), 1e-13, 'fili opposti, punto medio: si sommano (verso +y)');
  // B è perpendicolare al gradiente di A_z (quindi tangente alle curve di livello)
  const fili = [{ I: 7, p: [-0.03, 0.01] }, { I: -3, p: [0.02, -0.01] }, { I: 4, p: [0, 0.04] }];
  for (const [x, y] of [[0.01, 0.02], [-0.05, -0.03], [0.04, 0.05]]) {
    const h = 1e-7, g = [(campoFili(fili, x + h, y).A - campoFili(fili, x - h, y).A) / (2 * h), (campoFili(fili, x, y + h).A - campoFili(fili, x, y - h).A) / (2 * h)], B = campoFili(fili, x, y).B;
    vicino((g[0] * B[0] + g[1] * B[1]) / (Math.hypot(...g) * Math.hypot(...B)), 0, 1e-6, 'B ⟂ ∇A_z');
    rel(Math.hypot(...g), Math.hypot(...B), 1e-6, '|∇A_z| = |B|');
  }
});

prova('fili: forze μ0 I1 I2 L/(2πd), attrattive tra correnti concordi, terza legge; sonda troppo vicina', () => {
  const s = sim({ scena: 'fili', fili: [{ I: '10 A', x: '-2 cm', y: 0 }, { I: '10 A', x: '2 cm', y: 0 }], parametri: { xP: 0, yP: '3 cm', L: '2 m' } });
  const F = MU0 * 100 * 2 / (2 * PI * 0.04);
  rel(s.riep.F1, F, 1e-13, 'F1'); rel(s.riep.F2, F, 1e-13, 'F2');
  const S = s.stato(0), f1 = S.forze.find(f => f.corpo === 'filo1' && f.tipo === 'FBtot'), f2 = S.forze.find(f => f.corpo === 'filo2' && f.tipo === 'FBtot');
  vero(f1.F[0] > 0 && f2.F[0] < 0, 'si attraggono');
  vicino(f1.F[0] + f2.F[0], 0, 1e-12 * F, 'terza legge');
  // B in P per sovrapposizione
  const r2 = 0.02 ** 2 + 0.03 ** 2, k = MU0 * 10 / (2 * PI * r2);
  rel(s.riep.Bx_P, -2 * k * 0.03, 1e-13, 'Bx in P'); vicino(s.riep.By_P, 0, 1e-18, 'By in P (simmetria)');
  const r = sim({ scena: 'fili', fili: [{ I: 10, x: -0.02, y: 0 }, { I: -10, x: 0.02, y: 0 }], parametri: { xP: 0, yP: 0 } });
  vero(r.stato(0).forze.find(f => f.corpo === 'filo1' && f.tipo === 'FBtot').F[0] < 0, 'correnti opposte: si respingono');
  const v = sim({ scena: 'fili', fili: [{ I: 1, x: 0, y: 0 }, { I: 1, x: 0.1, y: 0 }], parametri: { xP: 1e-5, yP: 0 } });
  vero(Number.isNaN(v.riep.B_P) && v.avvisi.some(a => /diverge/.test(a)), 'sonda sopra un filo: niente valori');
});

prova('forza tra due fili visti di lato: valore, verso, campo dell\'uno sull\'altro', () => {
  const s = sim({ scena: 'forza_fili', parametri: { I1: '5 A', I2: '-3 A', d: '1 cm', L: '50 cm' } });
  rel(s.riep.F, MU0 * 15 * 0.5 / (2 * PI * 0.01), 1e-13, 'F');
  rel(s.riep.f, MU0 * 15 / (2 * PI * 0.01), 1e-13, 'F/L');
  rel(s.riep.B1, MU0 * 5 / (2 * PI * 0.01), 1e-13, 'B1');
  contiene(s.riep.verso, 'repulsiva');
  const S = s.stato(0);
  vero(S.forze.find(f => f.corpo === 'filo1').F[1] > 0, 'repulsiva: il filo di sopra è spinto in su');
  // la vecchia definizione dell'ampere: 1 A, 1 m → 2·10⁻⁷ N/m (con μ0 CODATA 2022)
  rel(sim({ scena: 'forza_fili', parametri: { I1: 1, I2: 1, d: 1, L: 1 } }).riep.f, 2e-7, 1e-9, 'ampere');
});

// ---------------------------------------------------------------- spira e solenoide
prova('spira: integrali ellittici contro Biot-Savart numerico, asse, centro, dipolo lontano, legge di Ampère', () => {
  const a = 0.1, I = 5;
  const bs = (x, z) => { const B = [0, 0, 0], n = 20000; for (let i = 0; i < n; i++) { const f = 2 * PI * (i + 0.5) / n, p = [a * Math.cos(f), a * Math.sin(f)], dl = [-a * Math.sin(f) * 2 * PI / n, a * Math.cos(f) * 2 * PI / n], r = [x - p[0], -p[1], z], rm = Math.hypot(...r) ** 3; B[0] += MU0 * I / (4 * PI) * (dl[1] * r[2]) / rm; B[2] += MU0 * I / (4 * PI) * (dl[0] * r[1] - dl[1] * r[0]) / rm; } return B; };
  for (const [rho, z] of [[0.05, 0.03], [0.15, 0.02], [0.02, -0.08], [0.3, 0.4], [0.098, 0.002]]) {
    const s = campoSpira(a, I, rho, z), n = bs(rho, z), m = Math.hypot(n[0], n[2]);
    vicino(s.Br, n[0], 1e-9 * m, `Bρ in (${rho}, ${z})`); vicino(s.Bz, n[2], 1e-9 * m, `Bz in (${rho}, ${z})`);
  }
  for (const z of [0, 0.05, -0.2]) rel(campoSpira(a, I, 0, z).Bz, spiraAsse(a, I, z), 1e-13, 'sull\'asse');
  const s = sim({ scena: 'spira', parametri: { R: '10 cm', I: '5 A', N: 20, xP: '2 m', yP: '0,5 m' } });
  rel(s.riep.B_centro, MU0 * 100 / (2 * 0.1), 1e-14, 'centro, N spire');
  vero(Math.abs(s.riep.err_dip) < 0.5, `lontano (20 R) il dipolo sbaglia di ${s.riep.err_dip} %`);
  rel(s.riep.m_mag, 20 * 5 * PI * 0.01, 1e-14, 'momento magnetico');
  // Ampère sull'asse (chiuso all'infinito): ∫ B dz = μ0 I (qui fino a ±Z: μ0 I·Z/√(a² + Z²))
  const Z = 50 * a, n = 20000;
  let integ = 0;
  for (let i = 0; i <= n; i++) { const z = -Z + 2 * Z * i / n; integ += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * spiraAsse(a, I, z); }
  rel(integ * 2 * Z / n / 3, MU0 * I * Z / Math.hypot(a, Z), 1e-9, 'Ampère sull\'asse');
});

prova('solenoide: forma chiusa contro la somma delle spire, asse, μ0nI se è lungo, induttanza', () => {
  const R = 0.04, l = 0.3, N = 4000, I = 2, n = N / l;
  const somma = (rho, z) => { let Br = 0, Bz = 0; for (let i = 0; i < N; i++) { const s = campoSpira(R, I, rho, z - (-l / 2 + l * (i + 0.5) / N)); Br += s.Br; Bz += s.Bz; } return [Br, Bz]; };
  for (const [rho, z] of [[0, 0], [0.02, 0.1], [0.06, 0.02], [0.03, 0.2], [0.1, -0.3]]) {
    const s = campoSolenoide(R, l, n, I, rho, z), q = somma(rho, z), m = Math.hypot(...q);
    vicino(s.Br, q[0], 1e-5 * m, `Bρ in (${rho}, ${z})`); vicino(s.Bz, q[1], 1e-5 * m, `Bz in (${rho}, ${z})`);
  }
  for (const z of [0, 0.1, 0.15, 0.4]) rel(campoSolenoide(R, l, n, I, 0, z).Bz, solenoideAsse(R, l, n, I, z), 1e-12, `asse z = ${z}`);
  const s = sim({ scena: 'solenoide', parametri: { N: 1000, l: '1 m', R: '1 cm', I: '3 A', xP: 0, yP: '0,5 cm' } });
  rel(s.riep.B_ideale, MU0 * 1000 * 3, 1e-14, 'μ0nI');
  vero(Math.abs(s.riep.scarto) < 0.02, `solenoide lungo (l = 100 R): scarto ${s.riep.scarto} %`);
  rel(s.riep.B_estremo, s.riep.B_centro / 2, 1e-3, 'all\'estremità circa metà');
  rel(s.riep.L_ind, MU0 * 1e6 * PI * 1e-4, 1e-14, 'induttanza');
  rel(s.riep.U_B, 0.5 * s.riep.L_ind * 9, 1e-14, 'energia');
  const corto = sim({ scena: 'solenoide', parametri: { N: 2, l: '2 cm', R: '2 cm', I: 1 } });
  vero(corto.avvisi.some(a => /corto/.test(a)) && corto.avvisi.some(a => /poco fitte/.test(a)), 'avvisi: solenoide corto e spire rade');
});

prova('linee di B chiuse: attorno a un filo sono cerchi, per la spira tornano al punto di partenza', () => {
  const f = [{ I: 3, p: [0, 0] }], Bf = (x, y) => campoFili(f, x, y).B;
  const l = lineaChiusa(Bf, [0.02, 0], { box: [-0.1, -0.1, 0.1, 0.1], passo: 0.001 });
  vero(l.chiusa, 'chiusa');
  for (const p of l.pts) vicino(Math.hypot(...p), 0.02, 1e-6, 'sul cerchio');
  // nel verso di B (antiorario): il secondo punto è sopra il primo
  vero(l.pts[1][1] > 0, 'nel verso di B');
  const a = 0.05, Bs = (x, y) => { const s = campoSpira(a, 1, Math.abs(y), x); return [s.Bz, Math.sign(y) * s.Br]; };
  const m = lineaChiusa(Bs, [0, 0.04], { box: [-0.3, -0.3, 0.3, 0.3], passo: 0.6 / 170 });
  vero(m.chiusa, 'la linea attorno al filo della spira si chiude');
});

// ---------------------------------------------------------------- effetto Hall
prova('effetto Hall: V_H = IB/(n|q|t), segno dei portatori, forze bilanciate', () => {
  const p = { I: '10 mA', B: '0,5 T', n: '1e22 m⁻³', t: '0,5 mm', w: '5 mm' };
  const e = sim({ scena: 'effetto_hall', parametri: { ...p, portatori: 'elettroni' } }), h = sim({ scena: 'effetto_hall', parametri: { ...p, portatori: 'lacune' } });
  const VH = 0.01 * 0.5 / (1e22 * QE * 5e-4);
  rel(e.riep.V_H, VH, 1e-13, 'elettroni: V_H > 0'); rel(h.riep.V_H, -VH, 1e-13, 'lacune: V_H < 0');
  rel(e.riep.v_d, 0.01 / (1e22 * QE * 5e-3 * 5e-4), 1e-13, 'velocità di deriva');
  rel(e.riep.E_H * 5e-3, VH, 1e-13, 'E_H·w = V_H');
  vero(e.riep.R_H < 0 && h.riep.R_H > 0, 'R_H con il segno dei portatori');
  rel(e.riep.F_B, e.riep.F_E, 1e-13, 'forze uguali');
  const S = e.stato(0), FB = S.forze.find(f => f.tipo === 'FB'), FE = S.forze.find(f => f.tipo === 'FE');
  vicino(FB.F[1] + FE.F[1], 0, 1e-12 * Math.abs(FB.F[1]), 'risultante nulla');
  vero(FB.F[1] < 0, 'B esce dal foglio, I verso +x: i portatori vanno verso −y');
  contiene(e.riep.accumulo, 'inferiore');
});

// ---------------------------------------------------------------- cariche in moto
prova('carica tra due armature: parabola esatta, deflessione, schermo, urto, energia; peso trascurato', () => {
  const s = sim({ scena: 'carica_E', parametri: { particella: 'elettrone', E: '1e4 N/C', d: '2 cm', Lp: '5 cm', D: '10 cm', v0: '2e7 m/s', alpha: 0 } });
  const a = -QE * 1e4 / COSTANTI.me, t1 = 0.05 / 2e7;
  rel(s.riep.a, a, 1e-14, 'a = qE/m');
  rel(s.riep.y_usc, a * t1 * t1 / 2, 1e-12, 'y all\'uscita');
  rel(s.riep.y_schermo, a * t1 * t1 / 2 + a * t1 * 0.1 / 2e7, 1e-12, 'y sullo schermo');
  rel(s.riep.theta_usc, Math.atan2(a * t1, 2e7) * 180 / PI, 1e-12, 'angolo');
  uguale(s.eventi.length, 2, 'esce e arriva sullo schermo');
  // l'energia K + U si conserva
  const c = s.stato(0).E, Emec = c.K + c.Ue;
  for (const t of [s.T * 0.2, s.T * 0.4, s.T * 0.8]) { const E = s.stato(t).E; rel(E.K + E.Ue, Emec, 1e-12, `K + U a t = ${t}`); }
  // con un campo più forte urta l'armatura: y = −d/2 nel punto x_urto
  const u = sim({ scena: 'carica_E', parametri: { particella: 'elettrone', E: '5e4 N/C', d: '2 cm', Lp: '5 cm', v0: '2e7 m/s' } });
  const tu = Math.sqrt(2 * 0.01 / (QE * 5e4 / COSTANTI.me));
  rel(u.riep.x_urto, 2e7 * tu, 1e-12, 'dove urta'); contiene(u.riep.esito, 'inferiore');
  vero(Number.isNaN(u.riep.y_usc), 'non esce');
  // una goccia carica pesante: avviso sul peso
  const g = sim({ scena: 'carica_E', parametri: { particella: 'altra', q: '1e-15 C', m: '1e-12 kg', E: '1e4 N/C', v0: '1 m/s', Lp: '1 cm', D: 0 } });
  vero(g.avvisi.some(x => /peso/.test(x)), 'avviso sul peso');
});

prova('carica in B (Boris): elica esatta, raggio, periodo, passo; energia costante; v ∥ B; verso', () => {
  const s = sim({ scena: 'carica_B', parametri: { particella: 'protone', B: '0,1 T', v: '1e6 m/s', alpha: '60°' } });
  const m = COSTANTI.mp, w = QE * 0.1 / m, vp = 1e6 * Math.sin(PI / 3), va = 1e6 * Math.cos(PI / 3), r = vp / w;
  rel(s.riep.r, m * vp / (QE * 0.1), 1e-13, 'r = mv⊥/|q|B');
  rel(s.riep.T, 2 * PI * m / (QE * 0.1), 1e-13, 'T = 2πm/|q|B');
  rel(s.riep.passo, va * s.riep.T, 1e-13, 'passo');
  vero(s.controllo.dK_rel < 1e-12, `energia: scostamento ${s.controllo.dK_rel}`);
  // la traiettoria di Boris contro l'elica esatta (centro in (0, −r) per qB > 0)
  for (const t of [0.13, 0.5, 1.37, 2.2].map(f => f * s.riep.T)) {
    const c = s.stato(t).corpi.particella, ex = [r * Math.sin(w * t), -r * (1 - Math.cos(w * t)), va * t];
    vicino(c.centro[0], ex[0], 1e-4 * r, `x a t = ${t}`); vicino(c.centro[1], ex[1], 1e-4 * r, `y a t = ${t}`); vicino(c.z, ex[2], 1e-4 * r, `z a t = ${t}`);
  }
  contiene(s.riep.verso, 'orario');
  const e = sim({ scena: 'carica_B', parametri: { particella: 'elettrone', B: '1 mT', v: '1e6 m/s' } });
  contiene(e.riep.verso, 'antiorario'); vicino(e.riep.passo, 0, 0, 'cerchio: passo nullo');
  vero(e.stato(e.T / 3).corpi.particella.z === 0, 'a 90° resta nel piano (niente deriva lungo B)');
  const par = sim({ scena: 'carica_B', parametri: { particella: 'protone', B: '1 T', v: '1e5 m/s', alpha: 0 } });
  uguale(par.riep.F, 0, 'v ∥ B: nessuna forza'); contiene(par.riep.regime, 'rettilineo');
  vicino(par.stato(par.T).corpi.particella.z, 1e5 * par.T, 1e-9 * 1e5 * par.T, 'moto uniforme lungo B');
  // Boris da solo: in un campo B puro |v| resta quello iniziale a meno degli arrotondamenti, per 100 giri
  const B = 2, qm = 1e8, Tc = 2 * PI / (qm * B), b = integraBoris(qm, () => ({ E: [0, 0, 0], B: [0.3, -0.5, B] }), [0, 0, 0], [1e5, 2e4, -3e4], Tc / 200, 100 * Tc);
  const v0 = Math.hypot(1e5, 2e4, -3e4);
  let dv = 0;
  for (let i = 0; i < b.t.length; i++) dv = Math.max(dv, Math.abs(Math.hypot(b.v[0][i], b.v[1][i], b.v[2][i]) - v0) / v0);
  vero(dv < 1e-12, `Boris, 100 giri: |v| cambia di ${dv}`);
});

prova('selettore di velocità: v = E/B passa dritta (con qualsiasi carica e massa), altrimenti la cicloide esatta', () => {
  const base = { E: '2e4 N/C', B: '0,1 T', d: '2 cm', Lp: '10 cm', w: '2 mm' };
  for (const particella of ['protone', 'alfa', 'elettrone', 'deutone']) {
    const s = sim({ scena: 'selettore_velocita', parametri: { ...base, particella, v: '2e5 m/s' } });
    contiene(s.riep.esito, 'passa dalla fenditura', particella);
    vicino(s.riep.y_usc, 0, 1e-9 * 0.02, `${particella}: dritta`);
    contiene(s.riep.regime, 'si bilanciano');
  }
  // più veloce: prevale la forza magnetica (q > 0: verso l'alto); il punto d'uscita è quello della cicloide esatta
  const v = 2.2e5, s = sim({ scena: 'selettore_velocita', parametri: { ...base, particella: 'protone', v: `${v} m/s` } });
  const m = COSTANTI.mp, w = QE * 0.1 / m, vd = 2e4 / 0.1, u0 = v - vd;
  let t = 0.1 / vd;
  for (let i = 0; i < 50; i++) t -= (vd * t + u0 / w * Math.sin(w * t) - 0.1) / (vd + u0 * Math.cos(w * t));
  rel(s.riep.y_usc, u0 / w * (1 - Math.cos(w * t)), 1e-5, 'y all\'uscita (cicloide)');
  contiene(s.riep.regime, "verso l'alto"); contiene(s.riep.esito, 'non passa dalla fenditura');
  rel(s.riep.v_sel, 2e5, 1e-14, 'E/B');
  // la formula esatta contro l'integratore di Boris (che le prove controllano anche da solo)
  const b = integraBoris(QE / m, () => ({ E: [0, -2e4, 0], B: [0, 0, -0.1] }), [0, 0, 0], [v, 0, 0], 2 * PI / w / 2000, s.eventi[0].t);
  rel(b.x[1].at(-1), s.riep.y_usc, 1e-5, 'Boris all\'uscita'); rel(b.x[0].at(-1), 0.1, 1e-6, 'Boris: x all\'uscita');
  // K + U si conserva anche qui (la forza magnetica non fa lavoro)
  const E0 = s.stato(0).E, E1 = s.stato(s.eventi[0].t * 0.7).E;
  rel(E1.K + E1.Ue, E0.K + E0.Ue, 1e-12, 'K + U');
});

prova('ciclotrone: frequenza indipendente dal raggio, mezzi giri esatti, energia in uscita, limiti', () => {
  const s = sim({ scena: 'ciclotrone', parametri: { particella: 'protone', B: '1 T', R: '30 cm', dV: '100 kV' } });
  const m = COSTANTI.mp, w = QE / m, N = Math.floor((0.3 * 1) ** 2 * QE / (2 * m * 1e5));
  rel(s.riep.f, w / (2 * PI), 1e-14, 'f = qB/2πm');
  rel(s.riep.K_max, (QE * 0.3) ** 2 / (2 * m), 1e-14, 'K_max = q²B²R²/2m');
  rel(s.riep.N_giri, N / 2, 0, 'giri'); rel(s.riep.K_usc, N * QE * 1e5, 1e-14, 'energia in uscita');
  vero(s.riep.K_usc <= s.riep.K_max && s.riep.K_max < (N + 1) * QE * 1e5, 'K_usc ≤ K_max < K_usc + qΔV');
  rel(s.riep.r1, Math.sqrt(2 * m * 1e5 / QE), 1e-13, 'primo raggio');
  // ogni mezzo giro dura πm/(qB): agli istanti k·T/2 la particella è nella fessura (x = 0), con il raggio giusto
  const Th = PI / w;
  for (const k of [1, 5, 12, N - 1]) {
    const S = s.stato(k * Th), c = S.corpi.particella.centro;
    vicino(c[0], 0, 1e-9 * 0.3, `nella fessura dopo ${k} mezzi giri`);
    rel(S.val.K, (k + 1) * QE * 1e5, 1e-9, `energia nel mezzo giro ${k + 1}`);
  }
  rel(s.stato(2.5 * Th).val.r, Math.sqrt(2 * 3 * m * 1e5 / QE), 1e-12, 'raggio del terzo mezzo giro');
  lancia(() => sim({ scena: 'ciclotrone', parametri: { particella: 'elettrone', B: '1 T', R: '30 cm', dV: '100 kV' } }), /luce/);
  lancia(() => sim({ scena: 'ciclotrone', parametri: { particella: 'protone', B: '0,01 T', R: '1 cm', dV: '100 kV' } }), /mezzo giro/);
});

prova('spettrometro: raggi e punti d\'arrivo degli isotopi, tempi di volo, ioni negativi a sinistra', () => {
  const u = COSTANTI.u, s = sim({ scena: 'spettrometro', parametri: { dV: '1 kV', B: '0,2 T' }, ioni: [{ m: '20 u', z: 1 }, { m: '22 u', z: 1 }, { m: '35 u', z: -1 }] });
  const r = mm => Math.sqrt(2 * mm * u * 1000 / QE) / 0.2;
  rel(s.riep.r1, r(20), 1e-13, 'r1'); rel(s.riep.r2, r(22), 1e-13, 'r2');
  rel(s.riep.x1, 2 * r(20), 1e-13, 'x1'); rel(s.riep.x3, -2 * r(35), 1e-13, 'carica negativa: a sinistra');
  rel(s.riep.dx, 2 * (r(22) - r(20)), 1e-12, 'Δx');
  rel(s.riep.v1, Math.sqrt(2 * QE * 1000 / (20 * u)), 1e-13, 'v1');
  const t1 = PI * 20 * u / (QE * 0.2);
  rel(s.eventi[0].t, t1, 1e-13, 'tempo di volo πm/qB');
  const c = s.stato(t1).corpi.ione1.centro;
  vicino(c[0], 2 * r(20), 1e-9, 'sulla lastra'); vicino(c[1], 0, 1e-9, 'y = 0');
  lancia(() => sim({ scena: 'spettrometro', ioni: [{ m: '20 u', z: 0 }] }), /carica/);
});

// ---------------------------------------------------------------- il blocco
prova('blocco: particelle per nome, «altra» con q e m, elenco degli ioni, unità e limiti', () => {
  const d = leggiBlocco('{"scena":"carica_B","parametri":{"particella":"Alfa","B":"20 mT","v":"3e5 m/s"}}', cat);
  uguale(d.p.particella, 'alfa');
  lancia(() => leggiBlocco('{"scena":"carica_B","parametri":{"particella":"neutrone"}}', cat), /particella/);
  const a = leggiBlocco('{"scena":"carica_B","parametri":{"particella":"altra","q":"-2 nC","m":"1 g","B":"1 T","v":"1 m/s"}}', cat);
  rel(a.p.q, -2e-9, 1e-15, 'q'); rel(a.p.m, 1e-3, 1e-15, 'm');
  lancia(() => leggiBlocco('{"scena":"carica_B","parametri":{"v":"4e8 m/s"}}', cat), /limiti/);
  const io = leggiBlocco('{"scena":"spettrometro","ioni":[{"m":"35 u","z":1},{"m":"37 u"}]}', cat);
  rel(io.p.ioni[1].m, 37 * COSTANTI.u, 1e-14, 'massa in u'); uguale(io.p.ioni[1].z, 1, 'z di base');
  const e = lancia(() => leggiBlocco('{"scena":"spettrometro","ioni":[{"m":"35 u","z":1.5},{"massa":3},{"m":"1 kg"}]}', cat));
  vero(e instanceof FisError);
  contiene(e.message, 'intero'); contiene(e.message, 'sconosciuto'); contiene(e.message, 'limiti');
  lancia(() => leggiBlocco(`{"scena":"spettrometro","ioni":${JSON.stringify(Array(5).fill({ m: '20 u' }))}}`, cat), /da 1 a 4/);
  const f = leggiBlocco('{"scena":"fili","fili":[{"I":"2 A","x":"1 cm","y":0}]}', cat);
  rel(f.p.fili[0].x, 0.01, 1e-15, 'filo in cm');
});

prova('vista 2D: i fili e la sonda si trascinano; le scene in moto si disegnano a ogni istante', async () => {
  const { creaVista2d } = await import('/js/fisica/vista2d.js');
  const { DISEGNI } = await import('/js/fisica/disegni2d.js');
  const { campiona } = await import('/js/fisica/motore.js');
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:640px;height:420px;display:flex';
  document.body.appendChild(host);
  try {
    const d = leggiBlocco('{"scena":"fili"}', cat), m = simula(d);
    const mosse = [];
    const v = creaVista2d(host, { onTrascina: (id, xy, fine) => mosse.push([id, fine]) });
    v.mostra(d, m, DISEGNI.fili, { linee: true, forze: true, campo: true }, campiona(m));
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const prese = [...v.el.querySelectorAll('[data-man]')].map(x => x.dataset.man);
    uguale(prese, ['f1', 'f2', 'P'], 'maniglie');
    vero(v.el.querySelectorAll('.f2-lb').length > 6, 'linee di B');
    const p1 = v.el.querySelector('[data-man="f1"]');
    p1.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    uguale(mosse.at(-1), ['f1', true], 'con la tastiera');
    const p = { ...d.p, fili: d.p.fili.map(x => ({ ...x })) };
    uguale(DISEGNI.fili.sposta(p, 'f2', [0.05, 0.01]), ['fili']); uguale(p.fili[1].x, 0.05);
    v.dispose();
    for (const sc of ['carica_B', 'ciclotrone', 'spettrometro', 'selettore_velocita', 'carica_E']) {
      const dd = leggiBlocco(`{"scena":"${sc}"}`, cat), mm = simula(dd), w = creaVista2d(host);
      w.mostra(dd, mm, DISEGNI[sc], { forze: true, velocita: true, traiettoria: true }, campiona(mm));
      await new Promise(r => requestAnimationFrame(r));
      for (const t of [0, mm.T * 0.37, mm.T]) { w.frame(t); vero(!w.el.innerHTML.includes('NaN'), `${sc} a t = ${t}`); }
      vero(w.el.querySelector('.f2-traccia, path.f2-traccia'), `${sc}: traiettoria`);
      w.dispose();
    }
  } finally { host.remove(); }
});

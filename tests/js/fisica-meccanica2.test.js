// Laboratorio fisica, Fisica 1 (fase 2): oscillatore smorzato e forzato, Atwood e carrucole, blocchi a contatto e
// sovrapposti, moto circolare, giro della morte, curva sopraelevata, urti, rotazioni, momento angolare, orbite.
// Confronti con le soluzioni analitiche; tolleranze: esatte 1e-9 (relativa), RK4 1e-6, integrali su griglia 1e-6.
import { prova, uguale, vicino, vero } from './prova.js';
import { catalogo, leggiBlocco } from '/js/fisica/blocco.js';
import { simula } from '/js/fisica/scene/index.js';
import { integraVerlet, rad, deg } from '/js/fisica/motore.js';
import { COSTANTI } from '/js/fisica/unita.js';

const cat = await catalogo();
const g = 9.81, G = COSTANTI.G;
const sim = o => simula(leggiBlocco(JSON.stringify(o), cat));
const rel = (a, b, tol, msg) => vicino(a, b, Math.abs(b) * tol + 1e-300, msg);
function bilancio(m, tol = 1e-9) {
  const E = S => (S.E.K || 0) + (S.E.Krot || 0) + (S.E.Ug || 0) + (S.E.Uel || 0) + (S.E.Ed || 0) - (S.E.W || 0);
  const E0 = E(m.stato(0)), scala = Math.max(Math.abs(E0), ...[0.25, 0.5, 0.75, 1].map(f => Math.abs(m.stato(m.T * f).E.K || 0) + Math.abs(m.stato(m.T * f).E.Krot || 0)), 1e-12);
  for (const f of [0.1, 0.33, 0.5, 0.77, 0.99, 1]) vicino(E(m.stato(m.T * f)), E0, scala * tol, `energia a t = ${(m.T * f).toFixed(3)} s`);
}

// ---------------------------------------------------------------- oscillatore
prova('oscillatore smorzato: sotto, critico e sovrasmorzato contro le formule', () => {
  const m = 0.5, k = 20, w0 = Math.sqrt(k / m);
  const s = sim({ scena: 'oscillatore', variante: 'smorzato', parametri: { m, k, b: 0.4 }, iniziali: { x0: 0.1 } });
  const ga = 0.4 / (2 * m), wd = Math.sqrt(w0 * w0 - ga * ga);
  uguale(s.riep.regime, 'sottosmorzato');
  for (const t of [0.3, 1.1, 2.7]) rel(s.stato(t).val.x, Math.exp(-ga * t) * (0.1 * Math.cos(wd * t) + ga * 0.1 / wd * Math.sin(wd * t)), 1e-12, `x(${t})`);
  rel(s.riep.T_d, 2 * Math.PI / wd, 1e-14, 'pseudoperiodo'); rel(s.riep.Q, w0 / (2 * ga), 1e-14, 'Q');
  bilancio(s, 1e-6);
  const bc = 2 * Math.sqrt(k * m), c = sim({ scena: 'oscillatore', variante: 'smorzato', parametri: { m, k, b: bc }, iniziali: { x0: 0.1, v0: 0.5 } });
  uguale(c.riep.regime, 'criticamente smorzato');
  for (const t of [0.2, 0.9]) rel(c.stato(t).val.x, (0.1 + (0.5 + w0 * 0.1) * t) * Math.exp(-w0 * t), 1e-9, `critico x(${t})`);
  const o = sim({ scena: 'oscillatore', variante: 'smorzato', parametri: { m, k, b: 3 * bc }, iniziali: { x0: 0.1 } });
  uguale(o.riep.regime, 'sovrasmorzato');
  const gg = 3 * bc / (2 * m), sq = Math.sqrt(gg * gg - w0 * w0), r1 = -gg + sq, r2 = -gg - sq, C1 = -r2 * 0.1 / (r1 - r2);
  rel(o.stato(0.7).val.x, C1 * Math.exp(r1 * 0.7) + (0.1 - C1) * Math.exp(r2 * 0.7), 1e-12, 'sovrasmorzato x(0,7)');
  bilancio(o, 1e-6);
});

prova('oscillatore forzato: regime, fase, risonanza; senza smorzamento alla risonanza cresce', () => {
  const m = 0.5, k = 20, b = 0.4, F0 = 1, wf = 5, w0 = Math.sqrt(k / m), ga = b / (2 * m);
  const f = sim({ scena: 'oscillatore', variante: 'forzato', parametri: { m, k, b, F0, omega_f: wf } });
  const A = F0 / m / Math.hypot(w0 * w0 - wf * wf, 2 * ga * wf), fi = Math.atan2(2 * ga * wf, w0 * w0 - wf * wf);
  rel(f.riep.A_regime, A, 1e-14, 'A'); rel(f.riep.fase, deg(fi), 1e-12, 'fase');
  const t = f.T;   // il transitorio è sceso sotto l'1 % e oltre
  vicino(f.stato(t).val.x, A * Math.cos(wf * t - fi), A * Math.exp(-ga * t) * 10 + 1e-12, 'a regime');
  rel(f.riep.omega_ris, Math.sqrt(w0 * w0 - 2 * ga * ga), 1e-14, 'ω di risonanza');
  vero(f.riep.A_ris >= A, 'alla risonanza l\'ampiezza è massima');
  const c = f.curve.risonanza; vero(c.x.length > 100 && c.punto[0] === wf, 'curva di risonanza');
  bilancio(f, 1e-6);
  const r = sim({ scena: 'oscillatore', variante: 'forzato', parametri: { m, k, b: 0, F0, omega_f: w0 } });
  for (const tt of [1, 3.3]) rel(r.stato(tt).val.x, F0 / (2 * m * w0) * tt * Math.sin(w0 * tt), 1e-10, `crescita x(${tt})`);
  vero(r.avvisi.length === 1, 'avviso della risonanza senza smorzamento');
});

// ---------------------------------------------------------------- Atwood e carrucole
prova('Atwood: carrucola ideale e con massa, masse uguali', () => {
  const s = sim({ scena: 'atwood', parametri: { m1: 2, m2: 3, h: 1.5 } });
  const a = g / 5;
  rel(s.riep.a, a, 1e-14, 'a'); rel(s.riep.T, 2 * 2 * 3 * g / 5, 1e-14, 'T = 2m1m2g/(m1+m2)'); rel(s.riep.t_fine, Math.sqrt(3 / a), 1e-12, 't');
  bilancio(s);
  const c = sim({ scena: 'atwood', parametri: { m1: 2, m2: 3, M: 2, h: 1.5 } });
  rel(c.riep.a, g / 6, 1e-14, 'a con M'); rel(c.riep.T2 - c.riep.T1, 1 * g / 6, 1e-12, 'T2 − T1 = (M/2)a'); bilancio(c);
  uguale(sim({ scena: 'atwood', parametri: { m1: 2, m2: 2 } }).riep.regime, 'restano fermi');
  const v = sim({ scena: 'atwood', parametri: { m1: 2, m2: 2, h: 1 }, iniziali: { v0: 0.5 } });
  uguale(v.riep.a, 0); rel(v.riep.t_fine, 2, 1e-12, 'velocità costante');
});

prova('blocco sul tavolo con massa appesa, carrucola mobile', () => {
  uguale(sim({ scena: 'atwood', variante: 'tavolo', parametri: { m1: 4, m2: 1, mu_s: 0.3, mu_d: 0.2 } }).riep.regime, 'restano fermi');
  const t = sim({ scena: 'atwood', variante: 'tavolo', parametri: { m1: 2, m2: 3, mu_s: 0.3, mu_d: 0.2, h: 1 } });
  const a = (3 * g - 0.2 * 2 * g) / 5;
  rel(t.riep.a, a, 1e-14, 'a'); rel(t.riep.T2, 3 * (g - a), 1e-14, 'T'); rel(t.riep.f, 0.2 * 2 * g, 1e-14, 'attrito'); bilancio(t);
  const mb = sim({ scena: 'atwood', variante: 'carrucola_mobile', parametri: { m1: 2, m2: 3, h: 1 } });
  const a1 = 2 * g * (4 - 3) / (8 + 3);
  rel(mb.riep.a, a1, 1e-14, 'a1'); rel(mb.riep.a2, a1 / 2, 1e-14, 'a2'); rel(mb.riep.T, 2 * (g - a1), 1e-14, 'T'); bilancio(mb);
  uguale(sim({ scena: 'atwood', variante: 'carrucola_mobile', parametri: { m1: 1.5, m2: 3 } }).riep.regime, 'restano fermi');
});

// ---------------------------------------------------------------- blocchi
prova('blocchi a contatto: accelerazione e forze di contatto, soglia statica', () => {
  const s = sim({ scena: 'blocchi_contatto', parametri: { n: 3, m1: 3, m2: 2, m3: 1, F: 30, mu_s: 0.3, mu_d: 0.2 } });
  const a = (30 - 0.2 * 6 * g) / 6;
  rel(s.riep.a, a, 1e-14, 'a'); rel(s.riep.C12, 3 * (a + 0.2 * g), 1e-12, 'C12'); rel(s.riep.C23, 1 * (a + 0.2 * g), 1e-12, 'C23');
  bilancio(s);
  uguale(sim({ scena: 'blocchi_contatto', parametri: { n: 2, F: 10, mu_s: 0.3, mu_d: 0.2 } }).riep.regime, 'restano fermi');
  const z = sim({ scena: 'blocchi_contatto', parametri: { n: 2, m1: 1, m2: 3, F: 8, mu_s: 0, mu_d: 0 } });
  rel(z.riep.C12, 3 * 8 / 4, 1e-14, 'senza attrito C12 = m2·F/(m1+m2)');
});

prova('blocchi sovrapposti: insieme sotto la soglia, oltre il blocco sopra striscia (F sotto e sopra)', () => {
  const base = { m1: 3, m2: 1, mu_s: 0.4, mu_d: 0.3, L1: 1.2 };
  const Flim = 0.4 * g * 4;
  const ins = sim({ scena: 'blocchi_contatto', variante: 'sovrapposti', parametri: { ...base, F: Flim * 0.99 } });
  uguale(ins.riep.regime, 'si muovono insieme'); rel(ins.riep.a, Flim * 0.99 / 4, 1e-14, 'a insieme'); rel(ins.riep.F_lim, Flim, 1e-14, 'F limite');
  bilancio(ins);
  const st = sim({ scena: 'blocchi_contatto', variante: 'sovrapposti', parametri: { ...base, F: 30 } });
  vero(st.riep.regime.includes('striscia'), st.riep.regime);
  rel(st.riep.a2, 0.3 * g, 1e-14, 'a2 = μd g'); rel(st.riep.a1, (30 - 0.3 * g) / 3, 1e-14, 'a1');
  rel(st.riep.t_caduta, Math.sqrt(2 * (1.2 - Math.min(0.3 * 1.2, 0.4)) / (st.riep.a1 - st.riep.a2)), 1e-12, 'istante in cui cade');
  bilancio(st);
  const so = sim({ scena: 'blocchi_contatto', variante: 'sovrapposti', parametri: { ...base, F: 10, dove: 'sopra' } });
  vero(so.riep.regime.includes('striscia'), so.riep.regime);
  rel(so.riep.a2, (10 - 0.3 * g) / 1, 1e-14, 'a2 (F sopra)'); rel(so.riep.a1, 0.3 * g / 3, 1e-14, 'a1 (F sopra, pavimento liscio)');
  bilancio(so);
});

// ---------------------------------------------------------------- moto circolare
prova('moto circolare uniforme e non uniforme', () => {
  const u = sim({ scena: 'circolare', parametri: { r: 2, m: 0.5, v: 3 } });
  rel(u.riep.omega, 1.5, 1e-14, 'ω'); rel(u.riep.periodo, 2 * Math.PI * 2 / 3, 1e-14, 'periodo'); rel(u.riep.a_c, 4.5, 1e-14, 'a_c'); rel(u.riep.T_fune, 2.25, 1e-14, 'T');
  rel(u.riep.n_giri, 2, 1e-12, 'due giri nella scena');
  const n = sim({ scena: 'circolare', variante: 'non_uniforme', parametri: { r: 1, m: 1, v0: 1, a_t: 0.5 } });
  rel(n.stato(2).val.theta, deg((1 * 2 + 0.5 * 0.5 * 4) / 1), 1e-12, 'θ(2)'); rel(n.stato(2).val.a_c, 4, 1e-12, 'a_c(2)');
  rel(n.riep.a, Math.hypot(1, 0.5), 1e-14, 'a totale iniziale'); bilancio(n);
});

// ---------------------------------------------------------------- giro della morte
const sullAnello = (m, testo) => m.eventi.find(e => e.testo.includes(testo));
prova('giro della morte: velocità in cima, reazione, altezza minima (blocco 2,5R, sfera 2,7R)', () => {
  const R = 1, h = 3;
  const b = sim({ scena: 'giro_della_morte', parametri: { R, h, m: 0.5 } });
  uguale(b.riep.regime, 'fa il giro completo');
  rel(b.riep.v_cima, Math.sqrt(2 * g * (h - 2 * R)), 1e-14, 'v in cima (formula)');
  const cima = sullAnello(b, 'in cima');
  rel(b.stato(cima.t).val.v, b.riep.v_cima, 2e-3, 'v in cima (simulazione, al passo)');
  rel(b.riep.N_cima, 0.5 * (2 * g * (h - 2 * R) / R - g), 1e-12, 'N in cima'); rel(b.riep.h_min, 2.5, 1e-14, 'h minima');
  bilancio(b, 1e-6);
  uguale(sim({ scena: 'giro_della_morte', parametri: { R, h: 2.45 } }).riep.regime, 'si stacca dalla guida e cade');
  const sf = sim({ scena: 'giro_della_morte', parametri: { R, h: 2.75, corpo: 'sfera' } });
  uguale(sf.riep.regime, 'fa il giro completo'); rel(sf.riep.h_min, 2.7, 1e-14, 'sfera: 2,7R'); bilancio(sf, 1e-6);
  uguale(sim({ scena: 'giro_della_morte', parametri: { R, h: 2.65, corpo: 'sfera' } }).riep.regime, 'si stacca dalla guida e cade');
  uguale(sim({ scena: 'giro_della_morte', parametri: { R, h: 0.8 } }).riep.regime, 'non supera metà anello: torna indietro');
});

prova('giro della morte: distacco all\'angolo previsto (cos φ = (2 − v²/gR)/3), poi volo', () => {
  const m = sim({ scena: 'giro_della_morte', parametri: { R: 1, h: 2 } });
  rel(m.riep.phi_distacco, deg(Math.acos(-2 / 3)), 1e-12, 'φ di distacco (formula)');
  const d = sullAnello(m, 'si stacca');
  vero(d, 'evento del distacco');
  rel(m.stato(d.t - 1e-9).val.phi, m.riep.phi_distacco, 1e-6, 'φ di distacco (simulazione)');
  vicino(m.stato(d.t - 1e-9).val.N, 0, 1e-6, 'N = 0 al distacco');
  bilancio(m, 1e-6);
  const l = sim({ scena: 'giro_della_morte', variante: 'lanciato', parametri: { R: 1, v0: Math.sqrt(5 * g) * 1.01 } });
  uguale(l.riep.regime, 'fa il giro completo'); rel(l.riep.v_min, Math.sqrt(5 * g), 1e-14, 'v minima = √(5gR)');
});

// ---------------------------------------------------------------- curva sopraelevata
prova('curva sopraelevata: velocità ideale senza attrito, minima e massima', () => {
  const R = 50, th = rad(15), vi = Math.sqrt(g * R * Math.tan(th));
  const i = sim({ scena: 'curva_sopraelevata', parametri: { R, theta: 15, v: vi, mu_s: 0 } });
  vicino(i.riep.f, 0, 1e-9, 'alla velocità ideale niente attrito'); rel(i.riep.v_ideale, vi, 1e-14, 'v ideale');
  rel(i.riep.N, 1000 * g / Math.cos(th), 1e-12, 'N = mg/cosθ');
  const vmax = Math.sqrt(g * R * (Math.sin(th) + 0.5 * Math.cos(th)) / (Math.cos(th) - 0.5 * Math.sin(th)));
  const c = sim({ scena: 'curva_sopraelevata', parametri: { R, theta: 15, mu_s: 0.5, v: vmax * 0.999 } });
  vero(c.riep.regime.startsWith('tiene'), c.riep.regime); rel(c.riep.v_max, vmax, 1e-14, 'v max');
  uguale(sim({ scena: 'curva_sopraelevata', parametri: { R, theta: 15, mu_s: 0.5, v: vmax * 1.01 } }).riep.regime, 'slitta verso l\'esterno della curva');
  uguale(sim({ scena: 'curva_sopraelevata', parametri: { R, theta: 40, mu_s: 0.1, v: 2 } }).riep.regime, 'slitta verso l\'interno della curva');
});

// ---------------------------------------------------------------- urti
prova('urti in 1D: elastico, perfettamente anelastico, quantità di moto, energia persa', () => {
  const e1 = sim({ scena: 'urti', parametri: { m1: 1, m2: 1, v1: 3, v2: 0, e: 1 } });
  vicino(e1.riep.v1f, 0, 1e-14, 'masse uguali: si scambiano'); rel(e1.riep.v2f, 3, 1e-14, 'v2\'');
  const m1 = 2, m2 = 1, v1 = 3, v2 = -1;
  const el = sim({ scena: 'urti', parametri: { m1, m2, v1, v2, e: 1 } });
  rel(el.riep.v1f, ((m1 - m2) * v1 + 2 * m2 * v2) / (m1 + m2), 1e-14, 'elastico v1\''); rel(el.riep.v2f, ((m2 - m1) * v2 + 2 * m1 * v1) / (m1 + m2), 1e-14, 'elastico v2\'');
  rel(el.riep.K_f, el.riep.K_i, 1e-14, 'si conserva K');
  const an = sim({ scena: 'urti', parametri: { m1, m2, v1, v2, e: 0 } });
  rel(an.riep.v1f, (m1 * v1 + m2 * v2) / 3, 1e-14, 'restano attaccati'); rel(an.riep.v2f, an.riep.v1f, 1e-14, 'stessa velocità');
  const e5 = sim({ scena: 'urti', parametri: { m1, m2, v1, v2, e: 0.5 } });
  rel(e5.riep.K_persa, 0.5 * (m1 * m2 / 3) * (1 - 0.25) * 16, 1e-12, 'ΔK = ½μ(1 − e²)v_rel²');
  for (const x of [el, an, e5]) { rel(x.stato(0).val.p, x.stato(x.T).val.p, 1e-14, 'p si conserva'); bilancio(x, 1e-12); }
  uguale(sim({ scena: 'urti', parametri: { v1: 1, v2: 2 } }).riep.regime, 'non si urtano');
});

prova('urti tra dischi: elastico a masse uguali → 90°, frontale come in 1D, quantità di moto vettoriale', () => {
  const o = sim({ scena: 'urti', variante: 'bi', parametri: { m1: 1, m2: 1, r1: 0.1, r2: 0.1, v1: 2, b: 0.12, e: 1 } });
  rel(o.riep.angolo_tra, 90, 1e-9, 'angolo di 90°'); rel(o.riep.K_f, o.riep.K_i, 1e-13, 'K'); rel(o.riep.p, 2, 1e-14, 'p');
  const S0 = o.stato(0), S1 = o.stato(o.T);
  const P = S => [S.cin[0].V[0] + S.cin[1].V[0], S.cin[0].V[1] + S.cin[1].V[1]];
  vicino(P(S1)[0], P(S0)[0], 1e-12, 'px'); vicino(P(S1)[1], P(S0)[1], 1e-12, 'py');
  const fr = sim({ scena: 'urti', variante: 'bi', parametri: { m1: 2, m2: 1, v1: 3, b: 0, e: 1 } });
  rel(fr.riep.v1f, 1, 1e-12, 'frontale: come in 1D'); rel(fr.riep.v2f, 4, 1e-12, 'frontale v2\'');
  uguale(sim({ scena: 'urti', variante: 'bi', parametri: { r1: 0.1, r2: 0.1, b: 0.25 } }).riep.regime, 'non si urtano');
});

// ---------------------------------------------------------------- rotazioni
prova('rotazione con momento costante e con la massa appesa', () => {
  const I = { disco: 0.5, anello: 1, sfera: 0.4, asta_centro: 1 / 12, asta_estremo: 1 / 3 };
  for (const [corpo, k] of Object.entries(I)) {
    const r = sim({ scena: 'rotazione_asse', parametri: { corpo, M: 2, R: 0.2, tau: 0.5 } });
    rel(r.riep.I, k * 2 * 0.04, 1e-14, corpo + ' I'); rel(r.riep.alpha_ang, 0.5 / (k * 0.08), 1e-14, corpo + ' α'); bilancio(r);
  }
  const ma = sim({ scena: 'rotazione_asse', variante: 'massa_appesa', parametri: { corpo: 'disco', M: 2, R: 0.2, m: 0.5, h: 1.5 } });
  const Id = 0.5 * 2 * 0.04, a = 0.5 * g / (0.5 + Id / 0.04);
  rel(ma.riep.a, a, 1e-14, 'a = mg/(m + I/R²)'); rel(ma.riep.T, 0.5 * (g - a), 1e-14, 'T'); rel(ma.riep.t_fine, Math.sqrt(3 / a), 1e-14, 't');
  bilancio(ma);
});

prova('momento angolare: pattinatrice e dischi', () => {
  const pt = sim({ scena: 'momento_angolare', parametri: { I_c: 1.2, m: 2, r1: 0.8, r2: 0.2, omega1: 3 } });
  const I1 = 1.2 + 4 * 0.64, I2 = 1.2 + 4 * 0.04;
  rel(pt.riep.omega_f, I1 * 3 / I2, 1e-14, 'ω finale');
  for (const t of [0.3, 1.0, 1.4, pt.T]) { const S = pt.stato(t); rel(S.val.omega * S.val.I, I1 * 3, 1e-12, `L costante a t = ${t}`); }
  rel(pt.riep.W, pt.riep.K_f - pt.riep.K_i, 1e-14, 'lavoro delle braccia'); vero(pt.riep.K_f > pt.riep.K_i, 'K cresce');
  const d = sim({ scena: 'momento_angolare', variante: 'dischi', parametri: { M1: 2, R1: 0.3, omega1: 10, M2: 1, R2: 0.2, omega2: 0 } });
  const J1 = 0.5 * 2 * 0.09, J2 = 0.5 * 1 * 0.04;
  rel(d.riep.I1, J1, 1e-14, 'I₁ = ½M₁R₁²'); rel(d.riep.I2, J2, 1e-14, 'I₂ = ½M₂R₂² (il disco 2, F15)'); rel(d.riep.I_tot, J1 + J2, 1e-14, 'I_tot');
  rel(d.riep.omega_f, J1 * 10 / (J1 + J2), 1e-14, 'ω finale dei dischi'); rel(d.riep.K_persa, 0.5 * J1 * 100 - 0.5 * (J1 + J2) * d.riep.omega_f ** 2, 1e-12, 'ΔK');
  bilancio(d, 1e-12);
});

// ---------------------------------------------------------------- orbite
prova('orbita circolare ed ellittica: Keplero esatto, terza legge, energia e momento angolare costanti', () => {
  const M = 5.972e24, r0 = 7e6, mu = G * M, vc = Math.sqrt(mu / r0);
  const c = sim({ scena: 'orbita', parametri: { M, r0, v0: vc } });
  uguale(c.riep.regime, 'orbita circolare'); rel(c.riep.periodo, 2 * Math.PI * Math.sqrt(r0 ** 3 / mu), 1e-12, 'periodo');
  const q = c.stato(c.riep.periodo / 4).corpi.satellite.centro;
  vicino(q[0], 0, r0 * 1e-9, 'dopo un quarto di periodo: x = 0'); rel(q[1], r0, 1e-9, 'y = r0');
  const e = sim({ scena: 'orbita', parametri: { M, r0, v0: 8500, angolo: 10 } });
  uguale(e.riep.regime, 'orbita ellittica');
  rel(e.riep.periodo, 2 * Math.PI * Math.sqrt(e.riep.a ** 3 / mu), 1e-12, 'terza legge');
  rel(e.riep.r_peri * e.riep.v_peri, e.riep.r_apo * e.riep.v_apo, 1e-12, 'r·v uguale al peri e all\'apocentro');
  const L = S => { const [x, y] = S.corpi.satellite.centro, [vx, vy] = S.cin[0].V; return x * vy - y * vx; };
  const E = S => S.E.K + S.E.Ug;
  for (const f of [0.2, 0.5, 0.9]) { const S = e.stato(e.T * f); rel(L(S), L(e.stato(0)), 1e-10, 'L'); rel(E(S), E(e.stato(0)), 1e-10, 'E'); }
});

prova('Keplero esatto contro Störmer-Verlet (simplettico): stessa posizione dopo un periodo', () => {
  const M = 5.972e24, mu = G * M, r0 = 7e6, v0 = 8500, be = rad(10);
  const e = sim({ scena: 'orbita', parametri: { M, r0, v0, angolo: 10 } }), T = e.riep.periodo;
  const acc = q => { const r3 = Math.hypot(q[0], q[1]) ** 3; return [-mu * q[0] / r3, -mu * q[1] / r3]; };
  const r = integraVerlet(acc, [r0, 0], [v0 * Math.sin(be), v0 * Math.cos(be)], T / 200000, T);
  const n = r.t.length - 1, esatta = e.stato(T).corpi.satellite.centro;
  vicino(Math.hypot(r.q[0][n] - esatta[0], r.q[1][n] - esatta[1]) / r0, 0, 1e-5, 'differenza relativa');
  vicino(Math.hypot(esatta[0] - r0, esatta[1]), 0, r0 * 1e-9, 'dopo un periodo torna al punto di partenza');
});

prova('traiettorie aperte e impatto; lancio verticale contro la formula esatta (cicloide)', () => {
  const M = 5.972e24, mu = G * M, r0 = 7e6, vf = Math.sqrt(2 * mu / r0);
  vero(sim({ scena: 'orbita', parametri: { M, r0, v0: vf * 1.2 } }).riep.regime.includes('iperbolica'), 'iperbole');
  const pa = sim({ scena: 'orbita', parametri: { M, r0, v0: vf } });
  vero(pa.riep.regime.includes('parabolica'), pa.riep.regime); vicino(pa.riep.E, 0, 1e-6 * 1000 * mu / r0, 'energia nulla');
  vero(sim({ scena: 'orbita', parametri: { M, r0, v0: 3000 } }).riep.regime === 'cade sul corpo centrale', 'impatto');
  const R = 6.371e6, v0 = 6000;
  const f = sim({ scena: 'orbita', variante: 'fuga', parametri: { M, R, v0 } });
  const rMax = 1 / (1 / R - v0 * v0 / (2 * mu));
  uguale(f.riep.regime, 'ricade sulla superficie'); rel(f.riep.h_max, rMax - R, 1e-12, 'h max');
  rel(f.T, f.riep.t_volo, 1e-6, 'tempo di volo: RK4 contro formula esatta');
  bilancio(f, 1e-6);
  uguale(sim({ scena: 'orbita', variante: 'fuga', parametri: { M, R, v0: 12000 } }).riep.regime, 'sfugge');
});

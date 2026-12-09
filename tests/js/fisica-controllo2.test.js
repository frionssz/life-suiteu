// Laboratorio fisica, controllo 2: i problemi trovati rileggendo le scene (F1–F10 di tests/RAPPORTO-2.md), ognuno
// ricalcolato con la soluzione esatta. Le prove ancora [BUG] mostrano un problema aperto.
import { prova, vero, vicino, uguale } from './prova.js';
import { catalogo, sceltaDiBase, leggiBlocco, confronta } from '/js/fisica/blocco.js';
import { simula } from '/js/fisica/scene/index.js';

const cat = await catalogo();
const con = (scena, variante, extra) => {
  const b = sceltaDiBase(cat, scena, variante || cat.scene.get(scena).varianti[0].id);
  const d = { ...b, p: { ...b.p, ...extra } };
  const t0 = performance.now(), m = simula(d);
  return { d, m, ms: performance.now() - t0 };
};

prova('confronto con il tutor: «10 m» non vale come giusto per 14,9 m (tolleranza di mezza cifra su un numero tondo)', () => {
  const d = leggiBlocco({ scena: 'proiettile', risultati: { gittata: '10 m', h_max: '100 m' } }, cat);
  const [g, h] = confronta(d.risultati, { gittata: 14.9, h_max: 149 }, d.sc);
  uguale(g.stato, 'diverso', '«10 m» contro 14,9 m (errore del 33 %)');
  uguale(h.stato, 'diverso', '«100 m» contro 149 m');
  // i valori scritti con le cifre giuste restano «ok»
  const e = leggiBlocco({ scena: 'proiettile', risultati: { gittata: '14,9 m' } }, cat);
  uguale(confronta(e.risultati, { gittata: 14.93 }, e.sc)[0].stato, 'ok');
});

prova('confronto con il tutor: «0 N/C» nel punto medio di due cariche uguali vale come giusto', () => {
  const d = leggiBlocco({ scena: 'cariche', cariche: [{ q: '1 nC', x: '0.1 m', y: 0 }, { q: '1 nC', x: '0.3 m', y: 0 }],
    parametri: { xP: '0.2 m', yP: 0 }, risultati: { E_P: '0 N/C' } }, cat);
  const m = simula(d);
  vero(Math.abs(m.riep.E_P) < 1e-6, `E calcolato ${m.riep.E_P}`);
  uguale(confronta(d.risultati, m.riep, d.sc)[0].stato, 'ok', `il tutor scrive 0, l'app ${m.riep.E_P} (rumore numerico)`);
});

prova('proiettile con aria quadratica da 1000 m: il volo dura 121,9 s e finisce a terra (non a 84 s, a 312 m di quota)', () => {
  const p = { aria: 'quadratica', m: 0.0027, c: 3.9e-4, h0: 1000, v0: 0, alpha: 0 };
  const { m } = con('proiettile', 'base', p);
  // caduta da ferma: y(t) = h0 − (vl²/g)·ln cosh(g t/vl), vl = √(mg/c) → a terra per t = (vl/g)·acosh(e^(h0 g/vl²))
  const vl = Math.sqrt(p.m * 9.81 / p.c), tVolo = (vl / 9.81) * Math.acosh(Math.exp(p.h0 * 9.81 / vl ** 2));
  vicino(tVolo, 121.93, 0.05, 'soluzione esatta');
  vero(Math.abs(m.riep.t_volo - tVolo) < 0.01 * tVolo, `tempo di volo mostrato ${m.riep.t_volo.toFixed(1)} s, esatto ${tVolo.toFixed(1)} s`);
  const y = m.stato(m.T).corpi.palla.centro[1];
  vero(Math.abs(y) < 0.01, `«tocca il suolo» con la palla a ${y.toFixed(1)} m di quota`);
});

prova('proiettile con aria quadratica: un volo troppo lungo da calcolare lo dice, invece di «tocca il suolo» a metà strada', () => {
  // una piuma (1 g, c = 1000 kg/m) da 100 km: vl = 3 mm/s, servirebbero miliardi di passi
  const { m } = con('proiettile', 'base', { aria: 'quadratica', m: 0.001, c: 1000, h0: 100000, v0: 0, alpha: 0 });
  vero(!(m.eventi || []).some(e => /suolo/.test(e.testo)), 'evento «tocca il suolo» a metà del volo');
  vero(m.avvisi.some(a => /troppo lungo/.test(a)), 'manca l\'avviso');
  vero(m.riep.t_volo == null && m.riep.gittata == null, `tempo di volo ${m.riep.t_volo}, gittata ${m.riep.gittata}`);
  vero(m.stato(m.T).regime === 'scende', m.stato(m.T).regime);
});

prova('selettore di velocità: elettrone con v = E/B lento non blocca la pagina', () => {
  // E = 1 V/m, B = 0,5 T, v = 2 m/s: passa dritto; il calcolo fa un passo ogni 1/64 di giro di ciclotrone (10⁻¹² s).
  // Con armature di 0,3 mm servono già 2 s, con quelle di base (10 cm) circa 12 minuti di pagina ferma
  const { m, ms } = con('selettore_velocita', null, { particella: 'elettrone', E: 1, B: 0.5, v: 2, Lp: 3e-4 });
  vero(/passa/.test(m.riep.esito), m.riep.esito);
  vero(ms < 300, `${ms.toFixed(0)} ms per armature di 0,3 mm`);
});

prova('lancio verticale legato oltre 20 raggi: «ricade sulla superficie» quando ricade davvero', () => {
  const { m, d } = con('orbita', 'fuga', { v0: 11000 });        // Terra: v0 < v_fuga = 11,19 km/s, h_max ≈ 29 R
  const ricade = (m.eventi || []).find(e => /ricade/.test(e.testo));
  vero(ricade, 'nessun evento «ricade»');
  vero(Math.abs(ricade.t - m.riep.t_volo) < 1e-6 * m.riep.t_volo,
    `evento «ricade» a ${(ricade.t / 3600).toFixed(1)} h, tempo di volo ${(m.riep.t_volo / 3600).toFixed(1)} h`);
  const r = m.stato(ricade.t).val.r;
  vero(Math.abs(r / d.p.R - 1) < 1e-3, `all'evento «ricade» è a r = ${(r / d.p.R).toFixed(1)} R`);
});

prova('pendolo con asta a 180° e fermo: equilibrio instabile, non «fa il giro completo»', () => {
  const { m } = con('pendolo', 'semplice', { vincolo: 'asta', theta0: 180, omega0: 0 });
  vero(!/giro completo/.test(m.riep.regime), `mostrato «${m.riep.regime}», ω max ${m.riep.omega_max}`);
  vero(!(m.riep.omega_max > 1e-6), `ω max ${m.riep.omega_max} rad/s: la massa resta ferma`);
});

prova('blocchi a contatto lanciati all\'indietro: energia dissipata dal cammino percorso (bilancio K − K0 = W − Ed)', () => {
  const { m, d } = con('blocchi_contatto', 'affiancati', { n: 2, m1: 3, m2: 2, F: 30, mu_d: 0.2, v0: -2 });
  const K0 = 0.5 * (d.p.m1 + d.p.m2) * d.p.v0 ** 2;
  for (const t of [0.5, 1, 2]) {
    const E = m.stato(t).E;
    vero(Math.abs(E.K - K0 - (E.W - E.Ed)) < 1e-6 * Math.max(1, E.W), `t = ${t} s: K − K0 = ${(E.K - K0).toFixed(2)} J, W − Ed = ${(E.W - E.Ed).toFixed(2)} J (Ed = ${E.Ed.toFixed(2)} J)`);
  }
});

prova('[BUG] vista 3D: cambiando i parametri le geometrie della scena di prima vengono liberate (la memoria non cresce)', async () => {
  const THREE = await import('three');
  const { creaVista3d } = await import('/js/fisica/vista3d.js');
  const { SCENE3D } = await import('/js/fisica/disegni3d.js');
  let liberate = 0;
  const orig = THREE.BufferGeometry.prototype.dispose;
  THREE.BufferGeometry.prototype.dispose = function (...a) { liberate++; return orig.apply(this, a); };
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:480px;height:320px';
  document.body.appendChild(host);
  try {
    const v = creaVista3d(host);
    if (v.failed) return;                       // niente WebGL in questo Chrome: non si può provare
    // una scena per gruppo di disegni (meccanica, orbite, magnetismo): oggi solo quelle con un loro dispose liberano
    const senza = [];
    for (const id of ['piano_inclinato', 'orbita', 'fili']) {
      const b = sceltaDiBase(cat, id), m = simula(b), prima = liberate;
      for (let i = 0; i < 10; i++) v.mostra(b, m, SCENE3D[id], { forze: true }, null, { tieni: true });
      if (liberate === prima) senza.push(id);
    }
    vero(!senza.length, `10 ricostruzioni 3D senza liberare nessuna geometria: ${senza.join(', ')}`);
    v.dispose();
  } finally { THREE.BufferGeometry.prototype.dispose = orig; host.remove(); }
});

prova('vista 3D: i materiali condivisi di mat() non si liberano a ogni ricostruzione, e si liberano alla chiusura', async () => {
  const THREE = await import('three');
  const { creaVista3d } = await import('/js/fisica/vista3d.js');
  const { SCENE3D } = await import('/js/fisica/disegni3d.js');
  const liberati = new Set(), orig = THREE.Material.prototype.dispose;
  THREE.Material.prototype.dispose = function (...a) { liberati.add(this); return orig.apply(this, a); };
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:480px;height:320px';
  document.body.appendChild(host);
  try {
    const v = creaVista3d(host);
    if (v.failed) return;
    let condiviso = null;
    const b = sceltaDiBase(cat, 'piano_inclinato'), m = simula(b);
    const costruttore = (ctx, ...r) => { condiviso = ctx.mat('#123456'); return SCENE3D.piano_inclinato(ctx, ...r); };
    for (let i = 0; i < 5; i++) v.mostra(b, m, costruttore, { forze: true }, null, { tieni: true });
    vero(liberati.size > 0, 'nessun materiale della scena di prima è stato liberato');
    vero(!liberati.has(condiviso), 'un materiale di mat() è stato liberato mentre la scena nuova lo usa');
    v.dispose();
    vero(liberati.has(condiviso), 'alla chiusura i materiali condivisi restano nella memoria della scheda grafica');
  } finally { THREE.Material.prototype.dispose = orig; host.remove(); }
});

// ---------------------------------------------------------------- verifiche analitiche delle scene corrette (gruppo 1)
import { integraRK4 } from '/js/fisica/motore.js';
const GG = 6.6743e-11;

prova('orbite (scena corretta): Keplero contro l\'integrazione numerica, energia e momento angolare, anche quasi radiali', () => {
  const b = sceltaDiBase(cat, 'orbita', 'orbita');
  for (const extra of [{}, { v0: 9000 }, { v0: 6500, angolo: 30 }, { v0: 3000, angolo: -60 }, { v0: 50, angolo: 10 }, { v0: 2, angolo: 89 }, { v0: 0.001 }]) {
    const d = { ...b, p: { ...b.p, ...extra } }, m = simula(d), p = d.p, mu = GG * p.M;
    const S0 = m.stato(0), E0 = S0.E.K + S0.E.Ug, L0 = p.m * (S0.corpi.satellite.centro[0] * S0.cin[0].V[1] - S0.corpi.satellite.centro[1] * S0.cin[0].V[0]);
    vicino(S0.corpi.satellite.centro[0], p.r0, 1e-6 * p.r0, `${JSON.stringify(extra)}: parte da r0`);
    // l'integrazione numerica indipendente (RK4 a passo piccolo) sul primo 30 % della scena
    const tf = 0.3 * m.T, v0 = [p.v0 * Math.sin(p.angolo * Math.PI / 180), p.v0 * Math.cos(p.angolo * Math.PI / 180)];
    const f = (t, y) => { const r3 = Math.hypot(y[0], y[1]) ** 3; return [y[2], y[3], -mu * y[0] / r3, -mu * y[1] / r3]; };
    const num = integraRK4(f, 0, [p.r0, 0, ...v0], tf / 20000, tf);
    const yN = num.y.map(c => c[c.length - 1]), S = m.stato(tf), P = S.corpi.satellite.centro;
    const dist = Math.hypot(P[0] - yN[0], P[1] - yN[1]), scala = Math.hypot(yN[0], yN[1]);
    vero(dist < 1e-6 * scala, `${JSON.stringify(extra)}: a t = ${tf.toPrecision(3)} s Keplero e RK4 distano ${dist.toPrecision(3)} m (r = ${scala.toPrecision(3)} m)`);
    for (const t of [0.1, 0.5, 0.9].map(x => x * m.T)) {
      const Sx = m.stato(t), Q = Sx.corpi.satellite.centro, V = Sx.cin[0].V;
      vicino(Sx.E.K + Sx.E.Ug, E0, 1e-8 * Math.abs(E0) + 1e-6, `${JSON.stringify(extra)}: energia a t = ${t.toPrecision(3)}`);
      vicino(p.m * (Q[0] * V[1] - Q[1] * V[0]), L0, 1e-7 * Math.abs(L0) + 1e-9, `${JSON.stringify(extra)}: momento angolare`);
    }
    if (m.riep.E < 0) { vero(!/parabolica|iperbolica/.test(m.riep.regime), m.riep.regime); vicino(m.riep.a, -mu * p.m / (2 * m.riep.E), 1e-9 * m.riep.a, 'a = −μm/2E'); }
  }
});

prova('lancio verticale (scena corretta): «ricade» al tempo di volo esatto e all\'altezza massima esatta, anche oltre 20 raggi', () => {
  const b = sceltaDiBase(cat, 'orbita', 'fuga');
  for (const v0 of [3000, 6000, 9000, 10500, 11000, 11150]) {
    const d = { ...b, p: { ...b.p, v0 } }, m = simula(d), { R, M } = d.p, mu = GG * M;
    const rMax = 1 / (1 / R - v0 * v0 / (2 * mu)), k = Math.sqrt(rMax ** 3 / (8 * mu)), eta = Math.acos(1 - 2 * R / rMax);
    const tVolo = 2 * k * (Math.PI - (eta - Math.sin(eta)));          // cicloide radiale
    vicino(m.T, tVolo, 1e-6 * tVolo, `v0 = ${v0}: durata della scena`);
    vicino(m.riep.h_max, rMax - R, 1e-9 * rMax, `v0 = ${v0}: altezza massima`);
    vicino(m.stato(tVolo / 2).val.r, rMax, 1e-5 * rMax, `v0 = ${v0}: a metà volo è all'apogeo`);
  }
});

prova('proiettile con aria quadratica (scena corretta): cadute da ferme contro la formula esatta, da 10 m a 5 km', () => {
  for (const [mm, c, h0] of [[1, 0.005, 10], [0.0027, 3.9e-4, 1000], [0.5, 0.02, 5000], [0.0027, 3.9e-4, 5000]]) {
    const { m } = con('proiettile', 'base', { aria: 'quadratica', m: mm, c, h0, v0: 0, alpha: 0 });
    const vl = Math.sqrt(mm * 9.81 / c), x = h0 * 9.81 / vl ** 2;
    const tEsatto = (vl / 9.81) * (x > 700 ? x + Math.LN2 : Math.acosh(Math.exp(x)));
    vicino(m.riep.t_volo, tEsatto, 1e-6 * tEsatto, `m = ${mm}, c = ${c}, h0 = ${h0}: tempo di volo`);
    vicino(m.riep.v_impatto, vl * Math.sqrt(1 - Math.exp(-2 * x)), 1e-6 * vl, 'velocità all\'impatto');
    vicino(m.stato(m.T).corpi.palla.centro[1], 0, 1e-6, 'a terra');
  }
});

prova('blocchi a contatto (scena corretta): posizione a tratti esatta e bilancio dell\'energia, in avanti e all\'indietro', () => {
  for (const v0 of [-3, -2, -0.5, 0, 1.5]) {
    const { m, d } = con('blocchi_contatto', 'affiancati', { n: 3, m1: 3, m2: 2, m3: 1, F: 30, mu_s: 0.3, mu_d: 0.2, v0 });
    const p = d.p, Mt = 6, fa = p.mu_d * Mt * 9.81, K0 = 0.5 * Mt * v0 * v0;
    // all'indietro: decelera con (F + fa)/Mt fino a fermarsi, poi riparte in avanti con (F − fa)/Mt
    const a1 = (p.F + fa) / Mt, a2 = (p.F - fa) / Mt, tS = v0 < 0 ? -v0 / a1 : 0, xS = v0 < 0 ? -v0 * v0 / (2 * a1) : 0;
    for (const t of [0.2, 0.7, 1.5, 2.5]) {
      const x = v0 < 0 && t < tS ? v0 * t + 0.5 * a1 * t * t : v0 < 0 ? xS + 0.5 * a2 * (t - tS) ** 2 : v0 * t + 0.5 * a2 * t * t;
      const cam = v0 < 0 ? (t < tS ? -x : -xS + (x - xS)) : x;
      const S = m.stato(t);
      vicino(S.val.x, x, 1e-9, `v0 = ${v0}, t = ${t}: posizione`);
      vicino(S.E.Ed, fa * cam, 1e-9, `v0 = ${v0}, t = ${t}: energia dissipata = μd·N·cammino`);
      vicino(S.E.K - K0, S.E.W - S.E.Ed, 1e-9, `v0 = ${v0}, t = ${t}: K − K0 = W − Ed`);
    }
  }
});

prova('pendolo (scena corretta): asta ferma in cima resta ferma; appena spostata o con la fune, cade; il resto come prima', () => {
  for (const th of [180, -180]) {
    const { m } = con('pendolo', 'semplice', { vincolo: 'asta', theta0: th, omega0: 0 });
    uguale(m.riep.regime, 'equilibrio instabile');
    vicino(m.stato(m.T).val.theta, th, 1e-9, 'resta in cima');
  }
  vero(/giro completo|oscilla/.test(con('pendolo', 'semplice', { vincolo: 'asta', theta0: 179, omega0: 0 }).m.riep.regime), '179°: oscilla');
  uguale(con('pendolo', 'semplice', { vincolo: 'fune', theta0: 180, omega0: 0 }).m.riep.regime, 'la fune si allenta');
  const { m } = con('pendolo', 'fisico', { corpo: 'asta', theta0: 180, omega0: 0 });
  uguale(m.riep.regime, 'equilibrio instabile');
});

prova('selettore di velocità (scena corretta): uscita, urto e passaggio contro la soluzione esatta campionata fitta', () => {
  // la cicloide esatta, campionata a 1/400 di giro su tutto il tempo (solo dove i giri sono pochi): il primo istante in cui
  // esce da x = Lp, tocca un'armatura o torna indietro
  const esatto = (q, mm, E, B, v, d, Lp) => {
    const W = q * B / mm, vd = E / B, u0 = v - vd, x = t => vd * t + u0 / W * Math.sin(W * t), y = t => u0 / W * (1 - Math.cos(W * t));
    const g = t => Math.min(Lp - x(t), x(t) + 1e-9 * Lp, d / 2 - Math.abs(y(t)));
    const Tg = 2 * Math.PI / Math.abs(W), dt = Math.min(Tg / 400, Lp / v / 400), tmax = 50 * Lp / Math.max(vd, 1e-30) + 2 * Tg;
    let t0 = 0;
    for (let t = dt; t < tmax; t += dt) if (g(t) <= 0) { let lo = t0, hi = t; for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (g(mid) <= 0) hi = mid; else lo = mid; } return { t: hi, y: y(hi), x: x(hi) }; } else t0 = t;
    return null;
  };
  const casi = [
    { particella: 'protone' },                                               // valori di base
    { particella: 'protone', v: 2.1e5 }, { particella: 'protone', v: 1.5e5 }, { particella: 'protone', v: 5e5 },
    { particella: 'elettrone', E: 2e4, B: 0.1, v: 2e5, Lp: 0.1 }, { particella: 'elettrone', E: 2e4, B: 0.1, v: 2.2e5, Lp: 0.02 },
    { particella: 'alfa', E: 5e4, B: 0.2, v: 2.4e5 }, { particella: 'protone', E: 1e3, B: 0.5, v: 1e5, d: 0.2 },
  ];
  for (const x of casi) {
    const { m, d } = con('selettore_velocita', null, x), p = d.p, part = { protone: [1.602176634e-19, 1.67262192595e-27], elettrone: [-1.602176634e-19, 9.1093837139e-31], alfa: [3.204353268e-19, 6.6446573450e-27] }[p.particella];
    const r = esatto(part[0], part[1], p.E, p.B, p.v, p.d, p.Lp);
    vero(r, `${JSON.stringify(x)}: nessuna uscita nella soluzione esatta`);
    const ev = m.eventi[0];
    vicino(ev.t, r.t, 1e-6 * r.t, `${JSON.stringify(x)}: istante dell'uscita o dell'urto (${ev.testo})`);
    if (Number.isFinite(m.riep.y_usc)) vicino(m.riep.y_usc, r.y, 1e-6 * p.d, `${JSON.stringify(x)}: quota all'uscita`);
  }
});

prova('cariche (scena corretta): il campo nella sonda è la somma di Coulomb; zero solo dove si annulla per simmetria', () => {
  const K = 8.9875517862e9;
  const casi = [
    [[[1e-9, -0.1, 0], [1e-9, 0.1, 0]], [0, 0], true], [[[1e-9, -0.1, 0], [-1e-9, 0.1, 0]], [0, 0.05], false],
    [[[3e-9, -0.04, 0], [-1e-9, 0.04, 0], [2e-9, 0, 0.03]], [0.01, -0.02], false], [[[2e-9, 0, 0.1], [2e-9, 0, -0.1], [-1e-9, 0.2, 0]], [0.05, 0], false],
  ];
  for (const [cs, [xP, yP], nullo] of casi) {
    const d = leggiBlocco({ scena: 'cariche', cariche: cs.map(([q, x, y]) => ({ q, x, y })), parametri: { xP, yP } }, cat), m = simula(d);
    const E = [0, 0];
    for (const [q, x, y] of cs) { const dx = xP - x, dy = yP - y, r = Math.hypot(dx, dy); E[0] += K * q * dx / r ** 3; E[1] += K * q * dy / r ** 3; }
    const Em = Math.hypot(...E);
    if (nullo) uguale(m.riep.E_P, 0, 'nel punto di simmetria');
    else vicino(m.riep.E_P, Em, 1e-9 * Em, `E nella sonda (${xP}, ${yP})`);
  }
});

prova('confronto con il tutor (corretto): interi tondi all\'1 %, decimali a mezza unità dell\'ultima cifra', () => {
  const c = (scritto, app) => { const d = leggiBlocco({ scena: 'proiettile', risultati: { gittata: scritto } }, cat); return confronta(d.risultati, { gittata: app }, d.sc)[0].stato; };
  uguale([c('10 m', 14.9), c('10 m', 10.04), c('100 m', 149), c('100 m', 100.6), c('3000 m', 3020), c('3000 m', 3040)], ['diverso', 'ok', 'diverso', 'ok', 'ok', 'diverso']);
  uguale([c('15 m', 14.9), c('14,9 m', 14.93), c('1,5 m', 1.469), c('3,2 m', 2.78), c('2·10³ m', 2400), c('1,2e3 m', 1260)], ['ok', 'ok', 'ok', 'diverso', 'ok', 'diverso']);
  uguale([c('0 m', 0), c('0 m', 0.4)], ['ok', 'diverso']);
});

// ---------------------------------------------------------------- gruppo C (F13, F14, F15), contro le soluzioni esatte
import { campiona } from '/js/fisica/motore.js';

prova('giro della morte con rampa altissima (h/R = 50.000): arriva in fondo, tempi e velocità esatti, nessun avviso', () => {
  for (const corpo of ['blocco', 'sfera']) {
    const p = { R: 0.01, h: 500, m: 0.5, g: 9.81, corpo }, k = corpo === 'sfera' ? 2 / 5 : 0;
    const { m, ms } = con('giro_della_morte', 'rampa', p);
    // rampa a 45°: a = g·sin45/(1+k) costante, lunga h/sin45; poi il piano lungo 0,6 R a velocità vb = √(2gh/(1+k))
    const a = p.g * Math.SQRT1_2 / (1 + k), Lr = p.h / Math.SQRT1_2, vb = Math.sqrt(2 * p.g * p.h / (1 + k));
    const tIn = Math.sqrt(2 * Lr / a) + 0.6 * p.R / vb;
    uguale(m.avvisi, [], `${corpo}: avvisi`);
    const ev = n => m.eventi.find(e => e.testo.startsWith(n));
    vero(ev('entra') && ev('in cima') && ev('esce'), `${corpo}: eventi ${JSON.stringify(m.eventi.map(e => e.testo))}`);
    vicino(ev('entra').t, tIn, 1e-9 * tIn, `${corpo}: ingresso nell'anello`);
    vicino(m.riep.v_basso, vb, 1e-9 * vb, `${corpo}: v nel punto più basso`);
    const vc = Math.sqrt(vb * vb - 4 * p.g * p.R / (1 + k));
    vicino(m.stato(ev('in cima').t).val.v, vc, 1e-6 * vc, `${corpo}: v in cima (simulata)`);
    vicino(m.riep.v_cima, vc, 1e-9 * vc, `${corpo}: v in cima (riepilogo)`);
    vicino(m.stato(m.T).val.v, vb, 1e-6 * vb, `${corpo}: v all'uscita (di nuovo a quota zero)`);
    vero(m.T > ev('esce').t, `${corpo}: la scena finisce dopo l'uscita`);
    vero(ms < 4000, `${corpo}: calcolo in ${ms.toFixed(0)} ms`);
  }
  // le scene di sempre restano come prima: h = 3R e il lancio a 8 m/s
  for (const [v, extra] of [['rampa', {}], ['lanciato', {}]]) {
    const { m } = con('giro_della_morte', v, extra);
    uguale(m.avvisi, [], `${v} di base: avvisi`);
    vero(m.eventi.length >= 1, `${v} di base: eventi`);
  }
});

prova('oscillatore con molla molto rigida e poco smorzamento: 150 periodi, lo dice, grafici fitti, energia che torna', () => {
  for (const [variante, extra] of [['smorzato', { m: 0.01, k: 20000, b: 0.001, x0: 0.1, v0: 0 }], ['forzato', { m: 0.01, k: 20000, b: 0.001, F0: 1, omega_f: 3000, x0: 0.1, v0: 0 }]]) {
    const { m } = con('oscillatore', variante, extra);
    const w0 = Math.sqrt(extra.k / extra.m), T0 = 2 * Math.PI / w0, Tr = Math.min(T0, extra.omega_f ? 2 * Math.PI / extra.omega_f : Infinity);
    vero(m.T <= 150 * Tr * (1 + 1e-12), `${variante}: la scena dura ${m.T} s, cioè ${(m.T / Tr).toFixed(0)} periodi`);
    vero(m.avvisi.some(a => a.startsWith('Oscillazioni molto rapide')), `${variante}: avviso ${JSON.stringify(m.avvisi)}`);
    const camp = campiona(m);
    vero(camp.t.length / (m.T / Tr) >= 24, `${variante}: ${(camp.t.length / (m.T / Tr)).toFixed(1)} punti per periodo nei grafici`);
    // bilancio dell'energia: K + Uel = E0 + W − Ed, a metà e alla fine
    for (const t of [m.T / 2, m.T]) {
      const E = m.stato(t).E, E0 = m.riep.E0;
      vicino(E.K + E.Uel - (E0 + (E.W || 0) - E.Ed), 0, 1e-6 * E0, `${variante}: bilancio a t = ${t}`);
    }
    if (variante === 'smorzato') {
      // x(t) = e^(−γt)·(x0·cos ωd t + (γ x0/ωd)·sin ωd t)
      const g = extra.b / (2 * extra.m), wd = Math.sqrt(w0 * w0 - g * g), t = m.T;
      vicino(m.stato(t).val.x, Math.exp(-g * t) * (0.1 * Math.cos(wd * t) + g * 0.1 / wd * Math.sin(wd * t)), 1e-9, 'x alla fine');
    }
  }
  // la scena di base non cambia: nessun avviso e i soliti 480 punti
  const { m } = con('oscillatore', 'smorzato', {});
  uguale(m.avvisi, [], 'scena di base: avvisi');
  uguale(campiona(m).t.length >= 481 && campiona(m).t.length < 490, true, 'scena di base: punti dei grafici');
});

prova('momento angolare, due dischi: I2 è il disco 2 (½M₂R₂²), la somma è I_tot, e il confronto col tutor lo dà giusto', () => {
  const d = leggiBlocco({ scena: 'momento_angolare', variante: 'dischi', parametri: { M1: 2, R1: 0.3, omega1: 10, M2: 1, R2: 0.2, omega2: 0 },
    risultati: { I1: '0,09 kg·m²', I2: '0,02 kg·m²', I_tot: '0,11 kg·m²', omega_f: '8,18 rad/s' } }, cat);
  const m = simula(d);
  vicino(m.riep.I1, 0.09, 1e-12, 'I1 = ½·2·0,3²'); vicino(m.riep.I2, 0.02, 1e-12, 'I2 = ½·1·0,2²'); vicino(m.riep.I_tot, 0.11, 1e-12, 'I_tot');
  vicino(m.riep.omega_f, 0.9 / 0.11, 1e-12, 'ωf = I1 ω1 / (I1 + I2)');
  uguale(confronta(d.risultati, m.riep, d.sc).map(r => r.stato), ['ok', 'ok', 'ok', 'ok'], 'confronto');
  vero(cat.scene.get('momento_angolare').grandezze.I_tot, 'I_tot nel catalogo (lo legge anche il tutor)');
});

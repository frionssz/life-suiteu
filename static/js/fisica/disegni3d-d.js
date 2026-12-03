// ============ LABORATORIO FISICA: MAGNETISMO E CARICHE IN MOTO IN 3D (fase 4) ============
// Come disegni3d.js: stesse coordinate del 2D (x, y nel foglio, z verso chi guarda), in unità della scena. I fili sono
// cilindri con un cono nel verso della corrente; le linee di B (viola) sono quelle del 2D: per fili rettilinei ripetute
// a più quote lungo i fili, per spira e solenoide ruotate attorno all'asse. Le cariche in moto lasciano la traccia
// (in 3D anche l'elica, che nel 2D si vede dall'alto).
import { vettori3d } from './vista3d.js';
import { misura, radice } from './disegni3d.js';
import { lineaCampo, trasparente, sfera, nofit, colQ } from './disegni3d-c.js';
import { griglia2d, curveLivello } from './campi.js';
import { campoFili, lineaChiusa } from './campib.js';
import { Bspira, Bsolenoide } from './scene/magneto.js';
import { COSTANTI } from './unita.js';
import { pedice } from './scene/elettro.js';

const METALLO = '#b8bcc4', RAME = '#c98a4b';
// una linea (punti del mondo, scalati di k) come oggetto 3D, senza freccia
function linea(ctx, pts, k, col, opacita = 0.7) {
  const { THREE, V } = ctx, g = new THREE.BufferGeometry().setFromPoints(pts.map(p => V(p[0] * k, p[1] * k, (p[2] || 0) * k)));
  return nofit(new THREE.Line(g, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: opacita })));
}
// un cono nel verso della corrente (o di un campo), centrato in c, lungo la direzione dir
function cono(ctx, c, dir, col, r = 1.3, h = 3.4) {
  const { THREE, V } = ctx, m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 16), ctx.mat(col, { r: 0.4 }));
  m.position.copy(c); m.quaternion.setFromUnitVectors(V(0, 1, 0), dir.clone().normalize());
  return m;
}
// un filo: cilindro da a a b (vettori della scena) con i coni della corrente (verso: +1 da a a b)
function filo(ctx, a, b, verso, r = 1.1, col = METALLO) {
  const { THREE, V } = ctx, d = b.clone().sub(a), L = d.length(), g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, 20), ctx.mat(col, { r: 0.35, m: 0.6 }));
  m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), d.clone().normalize());
  g.add(m);
  if (verso) for (const t of [0.25, 0.75]) g.add(cono(ctx, a.clone().add(d.clone().multiplyScalar(t)), d.clone().multiplyScalar(verso), ctx.C.ink, r * 1.9, r * 4));
  return g;
}
// frecce di un campo uniforme (B lungo z, viola) su una griglia di punti
function frecceUniformi(ctx, punti, vett, col) {
  const g = new ctx.THREE.Group();
  for (const p of punti) { const f = ctx.freccia(col, 0.26, 1.8); f.set(p.clone().sub(vett.clone().multiplyScalar(0.5)), vett); g.add(f); }
  return nofit(g);
}
// linee di B nella sezione con l'asse (x): ruotate attorno all'asse x di 0°, 60°, 120° (sei mezzi piani)
function lineeAttornoAsse(ctx, Bf, R, n, box, k, col) {
  const g = new ctx.THREE.Group(), lato = Math.min(box[2] - box[0], box[3] - box[1]);
  const lin = [];
  for (let i = 1; i <= n; i++) { const l = lineaChiusa(Bf, [0, R * (i - 0.5) / n], { box, passo: lato / 140 }); lin.push(l.pts, l.pts.map(p => [p[0], -p[1]])); }
  for (const f of [0, Math.PI / 3, 2 * Math.PI / 3]) for (const pts of lin) {
    const P = pts.map(p => ctx.V(p[0] * k, p[1] * Math.cos(f) * k, p[1] * Math.sin(f) * k));
    if (P.length > 1) g.add(lineaCampo(ctx, P, col, f === 0 ? 0.75 : 0.4));
  }
  return nofit(g);
}
const sonda3d = (ctx, S0, P, k) => { const s = sfera(ctx, 1.1, '#f4f4f6', { r: 0.4 }); s.position.set(P[0] * k, P[1] * k, 0); S0.add(s); ctx.etichetta(s, 'P', () => s.position.clone().add(ctx.V(-2.6, -2.6, 0)), () => true); };

// ================================================================ FILI PARALLELI
function fili(ctx, moto, d) {
  const { THREE, V, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'fili'), k = M.k, [root, S0] = radice(ctx, M), Z = 0.42 * Math.max(M.w, M.h);
  g.sorg.forEach(s => {
    const x = s.p[0] * k, y = s.p[1] * k;
    S0.add(filo(ctx, V(x, y, -Z), V(x, y, Z), Math.sign(s.I)));
    const t = S0.children[S0.children.length - 1];
    ctx.etichetta(t, s.membri.map(i => 'I' + pedice(i + 1)).join('+'), () => V(x + 2.5, y + 2.5, Z), () => true);
  });
  sonda3d(ctx, S0, g.P, k);
  // le linee di B: le curve di livello di A_z del 2D (un po' più rade), a tre quote
  const linee = new THREE.Group(), box = [M.x0, M.y0, M.x1, M.y1], Bf = (x, y) => campoFili(g.sorg, x, y).B;
  let lo = Infinity, hi = -Infinity;
  const rStop = 2.5 / k;
  const G = griglia2d((x, y) => { const c = campoFili(g.sorg, x, y); if (c.rmin > rStop) { lo = Math.min(lo, c.A); hi = Math.max(hi, c.A); } return c.A; }, box, 90, 70);
  const Imax = Math.max(...g.sorg.map(f => Math.abs(f.I)));
  if (Imax > 0 && hi > lo) {
    const dA = Math.max(COSTANTI.mu0 * Imax / (2 * Math.PI) * Math.log(1.8), (hi - lo) / 24);
    for (let j = Math.ceil(lo / dA); j * dA <= hi; j++) for (const l of curveLivello(G, j * dA)) {
      if (l.length < 3) continue;
      const m = l[Math.floor(l.length / 2)], n = l[Math.min(l.length - 1, Math.floor(l.length / 2) + 1)], B = Bf(...m);
      const pts = (n[0] - m[0]) * B[0] + (n[1] - m[1]) * B[1] < 0 ? l.slice().reverse() : l;
      for (const z of [-Z * 0.6, 0, Z * 0.6]) linee.add(lineaCampo(ctx, pts.map(p => V(p[0] * k, p[1] * k, z)), C.B, z === 0 ? 0.7 : 0.35));
    }
  }
  S0.add(nofit(linee));
  const vett = vettori3d(ctx, S0, k, 100);
  return { root, size: [M.w * 1.05, M.h * 1.1], moto, dir: V(0.55, 0.45, 1).normalize(), aggiorna(S, opz) { linee.visible = opz.linee !== false; vett(S, opz); } };
}

// ================================================================ FORZA TRA DUE FILI
function forza_fili(ctx, moto, d) {
  const { THREE, V, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'forza_fili'), k = M.k, [root, S0] = radice(ctx, M), D = g.d * k;
  S0.add(filo(ctx, V(-2 * D, D / 2, 0), V(2 * D, D / 2, 0), Math.sign(g.I1)), filo(ctx, V(-2 * D, -D / 2, 0), V(2 * D, -D / 2, 0), Math.sign(g.I2)));
  ctx.etichetta(S0.children[0], 'I₁', () => V(-2 * D - 3, D / 2, 0), () => true);
  ctx.etichetta(S0.children[1], 'I₂', () => V(-2 * D - 3, -D / 2, 0), () => true);
  // le linee del campo di ciascun filo che passano per l'altro (cerchi di raggio d nel piano yz), con la freccia
  const linee = new THREE.Group();
  for (const [yc, I] of [[D / 2, g.I1], [-D / 2, g.I2]]) {
    if (!I) continue;
    for (const x of [-D, 0, D]) {
      const pts = [];
      for (let i = 0; i <= 64; i++) { const a = 2 * Math.PI * i / 64 * Math.sign(I); pts.push(V(x, yc + D * Math.cos(a), D * Math.sin(a))); }
      linee.add(lineaCampo(ctx, pts, C.B, x === 0 ? 0.7 : 0.35));
    }
  }
  S0.add(nofit(linee));
  const vett = vettori3d(ctx, S0, k, 100);
  return { root, size: [M.w * 1.05, M.h * 1.2], moto, dir: V(0.35, 0.4, 1).normalize(), aggiorna(S, opz) { linee.visible = opz.linee !== false; vett(S, opz); } };
}

// ================================================================ SPIRA E SOLENOIDE
function spira(ctx, moto, d) {
  const { THREE, V, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'spira'), k = M.k, [root, S0] = radice(ctx, M), R = g.R * k;
  const anello = new THREE.Mesh(new THREE.TorusGeometry(R, Math.max(0.6, R * 0.04), 16, 96), ctx.mat(RAME, { r: 0.35, m: 0.6 }));
  anello.rotation.y = Math.PI / 2;
  S0.add(anello);
  // il verso della corrente: antioraria vista da +x se I > 0 (in alto esce dal foglio, verso +z)
  if (g.I) for (let i = 0; i < 4; i++) { const a = Math.PI / 2 + i * Math.PI / 2, p = V(0, R * Math.cos(a), R * Math.sin(a)), t = V(0, -Math.sin(a), Math.cos(a)).multiplyScalar(Math.sign(g.I)); S0.add(cono(ctx, p, t, C.ink, 1.1, 3)); }
  const p = { R: g.R, I: g.I, N: g.N }, linee = g.I ? lineeAttornoAsse(ctx, (x, y) => Bspira(p, x, y), g.R, 6, [M.x0, M.y0, M.x1, M.y1], k, C.B) : new THREE.Group();
  S0.add(linee);
  sonda3d(ctx, S0, g.P, k);
  const vett = vettori3d(ctx, S0, k, 100);
  return { root, size: [M.w * 1.05, M.h * 1.1], moto, dir: V(0.75, 0.35, 1).normalize(), aggiorna(S, opz) { linee.visible = opz.linee !== false; vett(S, opz); } };
}
function solenoide(ctx, moto, d) {
  const { THREE, V, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'solenoide'), k = M.k, [root, S0] = radice(ctx, M), R = g.R * k, l = g.l * k;
  // l'avvolgimento: un'elica (al più 30 spire disegnate); con I > 0 in alto la corrente esce dal foglio
  const nv = Math.min(g.N, 30), pts = [], n = nv * 28;
  for (let i = 0; i <= n; i++) { const t = i / n, a = Math.PI / 2 + 2 * Math.PI * nv * t; pts.push(V(-l / 2 + l * t, R * Math.cos(a), R * Math.sin(a))); }
  const curva = new THREE.CatmullRomCurve3(pts);
  S0.add(new THREE.Mesh(new THREE.TubeGeometry(curva, n, Math.max(0.35, Math.min(R * 0.06, l / nv / 4)), 6, false), ctx.mat(RAME, { r: 0.35, m: 0.6 })));
  const p = { N: g.N, l: g.l, R: g.R, I: g.I }, linee = g.I ? lineeAttornoAsse(ctx, (x, y) => Bsolenoide(p, x, y), g.R, 5, [M.x0, M.y0, M.x1, M.y1], k, C.B) : new THREE.Group();
  S0.add(linee);
  sonda3d(ctx, S0, g.P, k);
  const vett = vettori3d(ctx, S0, k, 100);
  return { root, size: [M.w * 1.05, M.h * 1.1], moto, dir: V(0.6, 0.4, 1).normalize(), aggiorna(S, opz) { linee.visible = opz.linee !== false; vett(S, opz); } };
}

// ================================================================ EFFETTO HALL
function effetto_hall(ctx, moto, d) {
  const { THREE, V, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'effetto_hall'), k = M.k, [root, S0] = radice(ctx, M), w = g.w * k, t = Math.max(g.t, 0.12 * g.w) * k;
  const lastra = new THREE.Mesh(new THREE.BoxGeometry(3 * w, w, t), trasparente(ctx, C.corpo2, 0.55));
  S0.add(nofit(lastra));
  S0.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(3 * w, w, t)), new THREE.LineBasicMaterial({ color: C.ink2 })));
  // i lati carichi: il lato dove arrivano i portatori ha il loro segno
  if (g.lato) for (const [y, q] of [[g.lato * w / 2, g.q], [-g.lato * w / 2, -g.q]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(3 * w, w * 0.04, t * 1.02), ctx.mat(colQ(C, q), { r: 0.5 }));
    m.position.set(0, y - Math.sign(y) * w * 0.02, 0); S0.add(m);
  }
  const port = sfera(ctx, Math.max(0.9, w * 0.05), colQ(C, g.q));
  S0.add(port);
  if (g.I) S0.add(filo(ctx, V(-2.1 * w, 0, 0), V(-1.5 * w, 0, 0), Math.sign(g.I), 0.5), filo(ctx, V(1.5 * w, 0, 0), V(1.75 * w, 0, 0), 0, 0.5));
  const campo = g.B ? frecceUniformi(ctx, [-w, 0, w].flatMap(x => [-0.3 * w, 0.3 * w].map(y => V(x, y, 0))), V(0, 0, Math.sign(g.B) * Math.max(t * 3, 0.35 * w)), C.B) : new THREE.Group();
  S0.add(campo);
  const vett = vettori3d(ctx, S0, k, 100);
  return { root, size: [M.w * 1.05, M.h * 1.15], moto, dir: V(0.35, 0.55, 1).normalize(), aggiorna(S, opz) { vett(S, opz); } };
}

// ================================================================ CARICHE IN MOTO
function armature3d(ctx, Lp, d, prof, su, k) {
  const { THREE } = ctx, g = new THREE.Group(), t = Math.max(0.5, 0.04 * d * k);
  for (const [y, s] of [[d / 2, su], [-d / 2, -su]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(Lp * k, t, prof * k), ctx.mat(s ? colQ(ctx.C, s) : METALLO, { r: 0.45, m: 0.3 }));
    m.position.set(Lp * k / 2, y * k + Math.sign(y) * t / 2, 0); g.add(m);
  }
  return g;
}
function particella3d(ctx, S0, q, r = 1.3) { const s = sfera(ctx, r, colQ(ctx.C, q)); S0.add(s); return s; }
function carica_E(ctx, moto, d) {
  const { THREE, V, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'carica_E'), k = M.k, [root, S0] = radice(ctx, M), prof = Math.max(g.d, 0.3 * g.Lp);
  S0.add(armature3d(ctx, g.Lp, g.d, prof, -Math.sign(g.E), k));
  const linee = new THREE.Group();
  if (g.E) for (let i = 0; i < 5; i++) for (const z of [-0.3, 0.3]) { const x = g.Lp * (i + 0.5) / 5 * k, a = V(x, g.d / 2 * k, z * prof * k), b = V(x, -g.d / 2 * k, z * prof * k); linee.add(lineaCampo(ctx, g.E > 0 ? [b, a] : [a, b], C.ink2, 0.5)); }
  S0.add(nofit(linee));
  if (g.D > 0) { const h = (M.y1 - M.y0) * k * 0.9, s = new THREE.Mesh(new THREE.BoxGeometry(0.5, h, prof * k * 1.4), trasparente(ctx, '#9a9aa2', 0.45)); s.position.set((g.Lp + g.D) * k, (M.y0 + M.y1) / 2 * k, 0); S0.add(nofit(s)); }
  const tr = linea(ctx, g.traccia, k, C.ink2, 0.75);
  S0.add(tr);
  const par = particella3d(ctx, S0, g.q);
  const vett = vettori3d(ctx, S0, k, 100);
  return {
    root, size: [M.w * 1.05, M.h * 1.15], moto, dir: V(0.3, 0.35, 1).normalize(),
    aggiorna(S, opz) { const c = S.corpi.particella.centro; par.position.set(c[0] * k, c[1] * k, 0); tr.visible = opz.traiettoria !== false; linee.visible = opz.linee !== false; vett(S, opz); },
  };
}
function carica_B(ctx, moto, d) {
  const { V, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'carica_B'), k = M.k, [root, S0] = radice(ctx, M);
  const tr = linea(ctx, g.traccia, k, C.ink2, 0.8);
  S0.add(tr);
  const zs = g.traccia.map(p => p[2]), z0 = Math.min(0, ...zs) * k, z1 = Math.max(0, ...zs) * k, lz = Math.max(z1 - z0, 0.5 * M.w);
  const cx = (M.x0 + M.x1) / 2 * k, cy = (M.y0 + M.y1) / 2 * k;
  if (g.B) S0.add(frecceUniformi(ctx, [-0.38, 0, 0.38].flatMap(a => [-0.38, 0.38].map(b => V(cx + a * M.w, cy + b * M.h, (z0 + z1) / 2))), V(0, 0, Math.sign(g.B) * lz * 0.9), C.B));
  const par = particella3d(ctx, S0, g.q);
  const vett = vettori3d(ctx, S0, k, 100);
  return {
    root, size: [M.w * 1.05, M.h * 1.1], moto, dir: V(1, 0.55, 0.75).normalize(),
    aggiorna(S, opz) { const c = S.corpi.particella; par.position.set(c.centro[0] * k, c.centro[1] * k, (c.z || 0) * k); tr.visible = opz.traiettoria !== false; vett(S, opz); },
  };
}
function selettore_velocita(ctx, moto, d) {
  const { THREE, V, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'selettore_velocita'), k = M.k, [root, S0] = radice(ctx, M), prof = Math.max(g.d, 0.25 * g.Lp);
  S0.add(armature3d(ctx, g.Lp, g.d, prof, g.E > 0 ? 1 : 0, k));
  if (g.B > 0) S0.add(frecceUniformi(ctx, [0.2, 0.5, 0.8].map(x => V(x * g.Lp * k, 0, 0)), V(0, 0, -prof * k * 0.8), C.B));
  // lo schermo con la fenditura
  const h = (g.d / 2 - g.w / 2) * k;
  for (const s of [1, -1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, h, prof * k), trasparente(ctx, '#9a9aa2', 0.6)); m.position.set(g.Lp * k + 0.6, s * (g.w / 2 * k + h / 2), 0); S0.add(nofit(m)); }
  const tr = linea(ctx, g.traccia, k, C.ink2, 0.75);
  S0.add(tr);
  const par = particella3d(ctx, S0, g.q);
  const vett = vettori3d(ctx, S0, k, 100);
  return {
    root, size: [M.w * 1.05, M.h * 1.2], moto, dir: V(0.3, 0.35, 1).normalize(),
    aggiorna(S, opz) { const c = S.corpi.particella.centro; par.position.set(c[0] * k, c[1] * k, 0); tr.visible = opz.traiettoria !== false; vett(S, opz); },
  };
}
function ciclotrone(ctx, moto, d) {
  const { THREE, V, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'ciclotrone'), k = M.k, [root, S0] = radice(ctx, M), R = g.R * k, h = 0.07 * R, gap = 0.035 * R;
  for (const v of [1, -1]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(R, R, h, 48, 1, false, v > 0 ? 0 : Math.PI, Math.PI), trasparente(ctx, METALLO, 0.16, { m: 0.4 }));
    m.rotation.x = Math.PI / 2; m.position.x = v * gap / 2; S0.add(nofit(m));
  }
  // la spirale: le mezze circonferenze campionate (al più ~20 000 punti in tutto)
  const pts = [[0, 0]], per = Math.max(6, Math.min(40, Math.floor(20000 / Math.max(1, g.N))));
  for (let kk = 1; kk <= g.N; kk++) {
    const r = g.rk[kk], c = kk % 2 ? g.yc[kk - 1] - r : g.yc[kk - 1] + r, t0 = kk % 2 ? Math.PI / 2 : -Math.PI / 2;
    for (let i = 1; i <= per; i++) { const th = t0 - Math.PI * i / per; pts.push([r * Math.cos(th), g.s * (c + r * Math.sin(th))]); }
  }
  const tr = linea(ctx, pts, k, C.ink2, 0.7);
  S0.add(tr);
  if (g.B) S0.add(frecceUniformi(ctx, [-0.5, 0.5].flatMap(x => [-0.5, 0.5].map(y => V(x * R, y * R, 0))), V(0, 0, Math.sign(g.B) * h * 2.6), C.B));
  const par = particella3d(ctx, S0, g.q, 1.1);
  const vett = vettori3d(ctx, S0, k, 100);
  return {
    root, size: [M.w * 1.05, M.h * 1.05], moto, dir: V(0.25, -0.55, 1).normalize(),
    aggiorna(S, opz) { const c = S.corpi.particella.centro; par.position.set(c[0] * k, c[1] * k, 0); tr.visible = opz.traiettoria !== false; vett(S, opz); },
  };
}
function spettrometro(ctx, moto, d) {
  const { THREE, V, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'spettrometro'), k = M.k, [root, S0] = radice(ctx, M);
  const W = (M.x1 - M.x0) * k, cx = (M.x0 + M.x1) / 2 * k, Hb = M.y1 * k, prof = 0.4 * W;
  const zona = new THREE.Mesh(new THREE.BoxGeometry(W, Hb, prof), trasparente(ctx, C.B, 0.06));
  zona.position.set(cx, Hb / 2, 0); S0.add(nofit(zona));
  const lastra = new THREE.Mesh(new THREE.BoxGeometry(W, 0.6, prof), ctx.mat('#6e6e76', { r: 0.6 }));
  lastra.position.set(cx, -0.3, 0); S0.add(lastra);
  for (const y of [-0.1, -0.32]) { const X = Math.max(...g.ioni.map(i => 2 * i.r)) * k, m = new THREE.Mesh(new THREE.BoxGeometry(0.16 * W, 0.3, prof * 0.5), trasparente(ctx, METALLO, 0.6)); m.position.set(0, y * X, 0); S0.add(nofit(m)); }
  if (g.B) S0.add(frecceUniformi(ctx, [0.25, 0.5, 0.75].map(f => V(M.x0 * k + f * W, Hb * 0.55, 0)), V(0, 0, Math.sign(g.B) * prof * 0.7), C.B));
  const tracce = [], pall = [];
  g.ioni.forEach((io, i) => {
    const pts = [];
    for (let j = 0; j <= 80; j++) { const th = Math.PI - Math.PI * j / 80; pts.push([io.s * io.r * (1 + Math.cos(th)), io.r * Math.sin(th)]); }
    const tr = linea(ctx, pts, k, C.ink2, 0.75); S0.add(tr); tracce.push(tr);
    const s = particella3d(ctx, S0, io.q, 1); pall.push(s);
    ctx.etichetta(s, String(i + 1), () => s.position.clone().add(V(1.8, 1.8, 0)), () => true);
  });
  const vett = vettori3d(ctx, S0, k, 100);
  return {
    root, size: [M.w * 1.05, M.h * 1.1], moto, dir: V(0.3, 0.45, 1).normalize(),
    aggiorna(S, opz) {
      pall.forEach((s, i) => { const c = S.corpi['ione' + (i + 1)].centro; s.position.set(c[0] * k, c[1] * k, 0); });
      tracce.forEach(t => { t.visible = opz.traiettoria !== false; });
      vett(S, opz);
    },
  };
}

export const SCENE3D_D = { fili, forza_fili, spira, solenoide, effetto_hall, carica_E, carica_B, selettore_velocita, ciclotrone, spettrometro };

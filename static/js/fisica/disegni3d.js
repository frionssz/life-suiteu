// ============ LABORATORIO FISICA: LE SCENE IN 3D (fase 1) ============
// Ogni scena costruisce i suoi solidi (in unità della scena: ~100 per il lato lungo) e li muove a ogni fotogramma con
// lo stato calcolato dalla fisica, uguale a quello del 2D. ctx: { THREE, V, mat, freccia, C, camp, opz, etichetta }.
import { DISEGNI } from './disegni2d.js';
import { vettori3d } from './vista3d.js';
import { SCENE3D_B } from './disegni3d-b.js';
import { SCENE3D_C } from './disegni3d-c.js';
import { SCENE3D_D } from './disegni3d-d.js';
import { SCENE3D_E } from './disegni3d-e.js';

// misura comune: l'ingombro del disegno 2D → fattore di scala e centro
export function misura(ctx, moto, d, chiave) {
  const [x0, y0, x1, y1] = DISEGNI[chiave].ingombro(moto, d, { camp: ctx.camp });
  const span = Math.max(x1 - x0, y1 - y0, 1e-9), k = 100 / span;
  return { k, x0, y0, x1, y1, cx: (x0 + x1) / 2 * k, cy: (y0 + y1) / 2 * k, w: (x1 - x0) * k, h: (y1 - y0) * k };
}
// un cilindro sottile tra due punti (funi, aste)
export function asta(ctx, col, r) {
  const { THREE } = ctx, m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 10), ctx.mat(col, { r: 0.7 })), su = ctx.V(0, 1, 0);
  m.tra = (a, b) => {
    const d = b.clone().sub(a), L = d.length();
    m.visible = L > 1e-6;
    if (!m.visible) return;
    m.scale.set(1, L, 1); m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(su, d.normalize());
  };
  return m;
}
export function suolo(ctx, M, z, y = 0) {
  const { THREE } = ctx, m = new THREE.Mesh(new THREE.BoxGeometry(M.w * 1.15, 0.8, z), ctx.mat(ctx.C.suolo, { r: 0.9 }));
  m.position.set(M.cx, y * M.k - 0.4, 0);
  return m;
}
// l'insieme spostato in modo che il centro dell'ingombro sia nell'origine (la camera gira attorno al centro)
export function radice(ctx, M) {
  const g = new ctx.THREE.Group(), dentro = new ctx.THREE.Group();
  dentro.position.set(-M.cx, -M.cy, 0);
  g.add(dentro);
  return [g, dentro];
}

// ================================================================ PIANO INCLINATO
function piano_inclinato(ctx, moto, d) {
  const { THREE, V, mat, C } = ctx, geo = moto.geo, G = geo.G, M = misura(ctx, moto, d, 'piano_inclinato'), k = M.k;
  const [root, S0] = radice(ctx, M);
  const Z = Math.max(0.35 * G.L * k, 18);
  S0.add(suolo(ctx, M, Z * 1.6));
  // il piano: un cuneo (triangolo estruso) o una lastra se è quasi orizzontale o verticale
  let cuneo;
  if (G.H > 0.015 * G.L && G.B[0] > 0.015 * G.L) {
    const s = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(G.B[0] * k, 0), new THREE.Vector2(0, G.H * k)]);
    const gm = new THREE.ExtrudeGeometry(s, { depth: Z, bevelEnabled: false });
    gm.translate(0, 0, -Z / 2);
    cuneo = new THREE.Mesh(gm, mat(C.piano, { r: 0.75 }));
  } else if (G.H <= 0.015 * G.L) {
    cuneo = new THREE.Mesh(new THREE.BoxGeometry(G.L * k, 0.035 * G.L * k, Z), mat(C.piano, { r: 0.75 }));
    cuneo.position.set(G.L * k / 2, -0.0175 * G.L * k, 0);
  } else {
    cuneo = new THREE.Mesh(new THREE.BoxGeometry(0.035 * G.L * k, G.L * k, Z), mat(C.piano, { r: 0.75 }));
    cuneo.position.set(-0.0175 * G.L * k, G.L * k / 2, 0);
  }
  S0.add(cuneo);
  const spessore = Math.min(Z * 0.7, (geo.b || 2 * (geo.R || 0.1)) * k * 1.1);
  const scatola = (b, col = C.corpo) => new THREE.Mesh(new THREE.BoxGeometry(b * k, b * k, spessore), mat(col, { r: 0.5 }));
  const mobili = {};
  if (geo.tipo === 'rotola') {
    const R = geo.R * k, lung = Math.min(Z * 0.7, 2.4 * R), c = geo.corpo;
    let corpo;
    if (c === 'sfera_piena' || c === 'sfera_cava') corpo = new THREE.Mesh(new THREE.SphereGeometry(R, 40, 24), mat(c === 'sfera_cava' ? C.corpo : C.corpo2, { r: 0.35, m: 0.1, a: c === 'sfera_cava' ? 0.55 : undefined }));
    else if (c === 'anello') corpo = new THREE.Mesh(new THREE.TorusGeometry(R * 0.9, R * 0.1, 16, 48), mat(C.metallo, { r: 0.3, m: 0.6 }));
    else if (c === 'cilindro_cavo') { corpo = new THREE.Mesh(new THREE.CylinderGeometry(R, R, lung, 48, 1, true), mat(C.corpo2, { r: 0.4, doppio: true })); corpo.rotation.x = Math.PI / 2; }
    else if (c === 'cilindro_spesso') {
      const s = new THREE.Shape(); s.absarc(0, 0, R, 0, Math.PI * 2);
      const h = new THREE.Path(); h.absarc(0, 0, R * geo.rInt / geo.R, 0, Math.PI * 2, true); s.holes.push(h);
      const gm = new THREE.ExtrudeGeometry(s, { depth: lung, bevelEnabled: false, curveSegments: 40 }); gm.translate(0, 0, -lung / 2);
      corpo = new THREE.Mesh(gm, mat(C.corpo2, { r: 0.4 }));
    } else { corpo = new THREE.Mesh(new THREE.CylinderGeometry(R, R, c === 'disco' ? 0.35 * R : lung, 48), mat(C.corpo2, { r: 0.4 })); corpo.rotation.x = Math.PI / 2; }
    // un segno sul bordo mostra la rotazione
    const ruota = new THREE.Group(), segno = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.5, R * 0.14), 12, 8), mat('#ff9500', { r: 0.4 }));
    segno.position.set(R * 0.86, 0, c === 'sfera_piena' || c === 'sfera_cava' ? R * 0.5 : (c === 'disco' ? 0.2 * R : lung / 2 + 0.05));
    ruota.add(corpo, segno);
    S0.add(ruota);
    mobili.agg = S => { const x = S.corpi.corpo; ruota.position.set(x.centro[0] * k, x.centro[1] * k, 0); ruota.rotation.z = -x.phi; };
  } else if (geo.tipo === 'appeso') {
    const b1 = scatola(geo.b), b2 = scatola(geo.b), pul = new THREE.Mesh(new THREE.CylinderGeometry(geo.rp * k, geo.rp * k, spessore * 0.5, 40), mat(C.metallo, { r: 0.3, m: 0.6 }));
    pul.rotation.x = Math.PI / 2; pul.position.set(geo.C[0] * k, geo.C[1] * k, 0);
    const perno = asta(ctx, C.fune, 0.5); perno.tra(V(G.A[0] * k, G.A[1] * k, 0), V(geo.C[0] * k, geo.C[1] * k, 0));
    const f1 = asta(ctx, C.fune, 0.22), f2 = asta(ctx, C.fune, 0.22);
    S0.add(b1, b2, pul, perno, f1, f2);
    mobili.agg = S => {
      const c1 = S.corpi.b1.centro, c2 = S.corpi.b2.centro;
      b1.position.set(c1[0] * k, c1[1] * k, 0); b1.rotation.z = -G.th;
      b2.position.set(c2[0] * k, c2[1] * k, 0);
      pul.rotation.y = -S.corpi.carrucola.ang;
      f1.tra(V(c1[0] * k, c1[1] * k, 0), V(geo.C[0] * k, (geo.C[1] + geo.rp) * k, 0));
      f2.tra(V((geo.C[0] - geo.rp) * k, geo.C[1] * k, 0), V(c2[0] * k, (c2[1] + geo.b / 2) * k, 0));
    };
  } else if (geo.tipo === 'sul_piano') {
    const b1 = scatola(geo.b), b2 = scatola(geo.b), f = asta(ctx, C.fune, 0.22);
    S0.add(b1, b2, f);
    mobili.agg = S => {
      const c1 = S.corpi.b1.centro, c2 = S.corpi.b2.centro;
      b1.position.set(c1[0] * k, c1[1] * k, 0); b2.position.set(c2[0] * k, c2[1] * k, 0); b1.rotation.z = b2.rotation.z = -G.th;
      f.tra(V(c1[0] * k, c1[1] * k, 0), V(c2[0] * k, c2[1] * k, 0));
    };
  } else {
    const b = scatola(geo.b), fune = geo.fune ? asta(ctx, C.fune, 0.22) : null;
    S0.add(b); if (fune) S0.add(fune);
    mobili.agg = S => {
      const c = S.corpi.blocco.centro;
      b.position.set(c[0] * k, c[1] * k, 0); b.rotation.z = S.corpi.blocco.volo ? 0 : -G.th;
      if (fune) { const F = S.forze.find(x => x.tipo === 'T'); if (F) { const n = Math.hypot(...F.F) || 1, l = 0.18 * G.L; fune.tra(V(c[0] * k, c[1] * k, 0), V((c[0] + F.F[0] / n * l) * k, (c[1] + F.F[1] / n * l) * k, 0)); } }
    };
  }
  const vett = vettori3d(ctx, S0, k, 100);
  return { root, size: [M.w * 1.05, M.h * 1.1], moto, aggiorna(S, opz) { mobili.agg(S); vett(S, opz); } };
}

// ================================================================ PROIETTILE
function proiettile(ctx, moto, d) {
  const { THREE, mat, C } = ctx, geo = moto.geo, M = misura(ctx, moto, d, 'proiettile'), k = M.k;
  const [root, S0] = radice(ctx, M);
  S0.add(suolo(ctx, M, 30));
  if (geo.h0 > 0) { const t = new THREE.Mesh(new THREE.BoxGeometry(2.2, geo.h0 * k, 6), mat(C.piano, { r: 0.8 })); t.position.set(-1.1, geo.h0 * k / 2, 0); S0.add(t); }
  const linea = (pts, materiale) => {
    const g = new THREE.BufferGeometry().setFromPoints(pts.map(p => new THREE.Vector3(p[0] * k, p[1] * k, 0)));
    const l = new THREE.Line(g, materiale); l.userData.noFit = true; return l;
  };
  const traccia = linea(geo.traccia, new THREE.LineBasicMaterial({ color: C.ink2, transparent: true, opacity: 0.7 }));
  S0.add(traccia);
  if (geo.ombra.length) { const o = linea(geo.ombra, new THREE.LineDashedMaterial({ color: C.ink2, dashSize: 1.2, gapSize: 1.6, transparent: true, opacity: 0.6 })); o.computeLineDistances(); S0.add(o); }
  const palla = new THREE.Mesh(new THREE.SphereGeometry(1.4, 24, 16), mat(C.corpo2, { r: 0.35, m: 0.1 }));
  S0.add(palla);
  const vett = vettori3d(ctx, S0, k, 100);
  return {
    root, size: [M.w * 1.05, M.h * 1.1], moto,
    aggiorna(S, opz) { const c = S.corpi.palla.centro; palla.position.set(c[0] * k, c[1] * k, 0); traccia.visible = opz.traiettoria !== false; vett(S, opz); },
  };
}

// ================================================================ MOLLA
// un'elica lungo x, lunga L0 (la molla a riposo): si allunga e si accorcia scalandola di lunghezza / L0
export function elica(ctx, L0, r, spire, filo) {
  const { THREE } = ctx;
  class Elica extends THREE.Curve { getPoint(t) { const a = t * spire * Math.PI * 2; return new THREE.Vector3(t * L0, r * Math.cos(a), r * Math.sin(a)); } }
  const m = new THREE.Mesh(new THREE.TubeGeometry(new Elica(), spire * 28, filo, 8, false), ctx.mat(ctx.C.metallo, { r: 0.3, m: 0.7 }));
  m.lunga = l => m.scale.set(Math.max(0.01, l) / L0, 1, 1);
  return m;
}
function molla(ctx, moto, d) {
  const { THREE, mat, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'molla'), k = M.k;
  const [root, S0] = radice(ctx, M);
  const b = g.b * k, L0 = (g.l0 + (g.tipo === 'molla_v' ? g.deq : 0)) * k;
  const mol = elica(ctx, L0, b * 0.26, 12, Math.max(0.22, Math.min(b * 0.03, L0 / 12 * 0.18))), blocco = new THREE.Mesh(new THREE.BoxGeometry(b, b, b), mat(C.corpo, { r: 0.5 }));
  S0.add(mol, blocco);
  let agg;
  if (g.tipo === 'molla_v') {
    const top = (g.l0 + g.deq + g.b / 2) * k, soff = new THREE.Mesh(new THREE.BoxGeometry(b * 2.4, 1.2, b * 2.4), mat(C.suolo, { r: 0.9 }));
    soff.position.set(0, top + 0.6, 0); S0.add(soff);
    mol.rotation.z = -Math.PI / 2; mol.position.set(0, top, 0);
    agg = S => { const y = -S.corpi.massa.y * k; blocco.position.set(0, y, 0); mol.lunga(top - (y + b / 2)); };
  } else {
    const xw = (-g.l0 - g.b / 2) * k;
    const pav = new THREE.Mesh(new THREE.BoxGeometry(M.w * 1.15, 0.8, b * 2.6), mat(C.suolo, { r: 0.9 }));
    pav.position.set(M.cx, -0.4, 0);
    const muro = new THREE.Mesh(new THREE.BoxGeometry(1.2, (g.b + 0.35 * g.l0) * k, b * 2.6), mat(C.piano, { r: 0.8 }));
    muro.position.set(xw - 0.6, (g.b + 0.35 * g.l0) * k / 2, 0);
    S0.add(pav, muro);
    mol.position.set(xw, b / 2, 0);
    agg = S => { const x = S.corpi.massa.x * k; blocco.position.set(x, b / 2, 0); mol.lunga(x - b / 2 - xw); };
  }
  const vett = vettori3d(ctx, S0, k, 100);
  return { root, size: [M.w * 1.05, M.h * 1.1], moto, aggiorna(S, opz) { agg(S); vett(S, opz); } };
}

// ================================================================ PENDOLO
function pendolo(ctx, moto, d) {
  const { THREE, V, mat, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'pendolo'), k = M.k;
  const [root, S0] = radice(ctx, M);
  const sup = new THREE.Mesh(new THREE.BoxGeometry(14, 1.4, 10), mat(C.suolo, { r: 0.9 }));
  sup.position.set(0, 1.2, 0); S0.add(sup);
  let agg;
  if (g.tipo === 'pendolo_f') {
    const grp = new THREE.Group();
    let corpo;
    if (g.corpo === 'asta') corpo = new THREE.Mesh(new THREE.BoxGeometry(Math.max(1.2, 0.05 * g.ell * k), g.ell * k, 2.2), mat(C.corpo2, { r: 0.45 }));
    else if (g.corpo === 'anello') corpo = new THREE.Mesh(new THREE.TorusGeometry(g.R * k * 0.95, g.R * k * 0.05, 16, 64), mat(C.metallo, { r: 0.3, m: 0.6 }));
    else { corpo = new THREE.Mesh(new THREE.CylinderGeometry(g.R * k, g.R * k, 2.2, 48), mat(C.corpo2, { r: 0.45 })); corpo.rotation.x = Math.PI / 2; }
    corpo.position.set(0, -g.d * k, 0);
    const perno = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 6, 16), mat(C.metallo, { r: 0.3, m: 0.7 }));
    perno.rotation.x = Math.PI / 2;
    grp.add(corpo); S0.add(grp, perno);
    agg = S => { grp.rotation.z = S.corpi.massa.th; };
  } else {
    const r = Math.max(1.6, 0.07 * g.L * k), palla = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 20), mat(C.corpo2, { r: 0.35, m: 0.1 }));
    const fune = asta(ctx, g.fune ? C.fune : C.metallo, g.fune ? 0.18 : 0.45);
    S0.add(palla, fune);
    agg = S => { const c = S.corpi.massa.centro; palla.position.set(c[0] * k, c[1] * k, 0); fune.tra(V(0, 0, 0), V(c[0] * k, c[1] * k, 0)); };
  }
  const vett = vettori3d(ctx, S0, k, 100);
  return { root, size: [M.w * 1.05, M.h * 1.1], moto, aggiorna(S, opz) { agg(S); vett(S, opz); } };
}

export const SCENE3D = { piano_inclinato, proiettile, molla, pendolo, ...SCENE3D_B, ...SCENE3D_C, ...SCENE3D_D, ...SCENE3D_E };

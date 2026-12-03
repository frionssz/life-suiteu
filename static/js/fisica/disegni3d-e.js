// ============ LABORATORIO FISICA: L'INDUZIONE IN 3D (fase 5) ============
// Come disegni3d.js. Binari con la barra di rame e la superficie del flusso velata di viola; spira di rame che
// attraversa la lastra del campo; alternatore con le espansioni polari N e S e la bobina che gira. Le frecce del campo
// B sono viola; i coni arancioni sul circuito danno il verso della corrente indotta (nascosti se la corrente è nulla).
import { vettori3d } from './vista3d.js';
import { misura, radice, asta } from './disegni3d.js';
import { trasparente, nofit } from './disegni3d-c.js';

const RAME = '#c98a4b', METALLO = '#b8bcc4';
// frecce di un campo uniforme su una griglia di punti (centri)
function frecceUniformi(ctx, punti, vett, col) {
  const g = new ctx.THREE.Group();
  for (const p of punti) { const f = ctx.freccia(col, 0.24, 1.7); f.set(p.clone().sub(vett.clone().multiplyScalar(0.5)), vett); g.add(f); }
  return nofit(g);
}
// un cono della corrente: si mette nel punto c, nel verso dir (o si nasconde con dir nulla)
function conoCorrente(ctx, r = 1) {
  const { THREE, V } = ctx, m = new THREE.Mesh(new THREE.ConeGeometry(r, 2.6 * r, 14), ctx.mat(ctx.C.qpos, { r: 0.4 }));
  m.metti = (c, dir) => {
    m.visible = dir.lengthSq() > 0;
    if (!m.visible) return;
    m.position.copy(c); m.quaternion.setFromUnitVectors(V(0, 1, 0), dir.clone().normalize());
  };
  return nofit(m);
}

// ================================================================ BARRA SUI BINARI
function barra_binari(ctx, moto, d) {
  const { THREE, V, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'barra_binari'), k = M.k, [root, S0] = radice(ctx, M), L = g.L * k;
  const X1 = M.x1 * k, Xr = (Number.isFinite(g.xcam) ? g.xmax + 2 * g.L : M.x1) * k, r = Math.max(0.35, 0.025 * L);
  // i binari possono essere molto più lunghi della vista (la barra trainata va lontano): non contano per l'inquadratura
  for (const y of [L / 2, -L / 2]) { const b = asta(ctx, METALLO, r); b.tra(V(0, y, 0), V(Xr, y, 0)); S0.add(nofit(b)); }
  const res = new THREE.Mesh(new THREE.BoxGeometry(1.6 * r, L * 0.6, 1.6 * r), ctx.mat('#3a3a40', { r: 0.6 }));
  S0.add(res);
  const fili = asta(ctx, METALLO, r * 0.6); fili.tra(V(0, L / 2, 0), V(0, -L / 2, 0)); S0.add(fili);
  const barra = asta(ctx, RAME, r * 1.6);
  S0.add(barra);
  // la superficie del flusso: un rettangolo da x = 0 alla barra
  const sup = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), trasparente(ctx, C.B, 0.14));
  S0.add(nofit(sup));
  // il campo resta fermo anche quando la vista segue la barra (sta fuori dal gruppo che si sposta)
  if (g.B) { const fb = frecceUniformi(ctx, [0.2, 0.5, 0.8].flatMap(f => [-0.25, 0.25].map(y => V(M.x0 * k + f * (X1 - M.x0 * k), y * L, 0))), V(0, 0, Math.sign(g.B) * L * 0.5), C.B); fb.position.copy(S0.position); root.add(fb); }
  const sx = S0.position.x;
  const coni = [0, 1, 2, 3].map(() => { const c = conoCorrente(ctx, r * 1.3); S0.add(c); return c; });
  const vett = vettori3d(ctx, S0, k, 100);
  return {
    root, size: [M.w * 1.05, M.h * 1.2], moto, dir: V(0.12, -0.75, 0.66).normalize(),
    aggiorna(S, opz) {
      const x = S.corpi.barra.x * k, I = opz.corrente !== false ? Math.sign(S.val.I) : 0;
      S0.position.x = sx - Math.max(0, S.corpi.barra.x - g.xcam) * k;
      barra.tra(V(x, -L / 2 - 0.08 * L, 0), V(x, L / 2 + 0.08 * L, 0));
      sup.visible = x > 0.01; sup.scale.set(Math.max(0.01, x), L, 1); sup.position.set(x / 2, 0, 0);
      // il verso antiorario: binario sotto +x, barra +y, binario sopra −x, resistenza −y
      const lati = [[V(x / 2, -L / 2, 0), V(1, 0, 0)], [V(x, 0, 0), V(0, 1, 0)], [V(x / 2, L / 2, 0), V(-1, 0, 0)], [V(0, 0, 0), V(0, -1, 0)]];
      coni.forEach((c, i) => c.metti(lati[i][0], lati[i][1].multiplyScalar(I)));
      vett(S, opz);
    },
  };
}

// ================================================================ SPIRA CHE ATTRAVERSA UNA ZONA DI CAMPO
function spira_campo(ctx, moto, d) {
  const { THREE, V, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'spira_campo'), k = M.k, [root, S0] = radice(ctx, M);
  const H = (M.y1 - M.y0) * k * 0.8, Dz = H * 0.5;
  const zona = new THREE.Mesh(new THREE.BoxGeometry(g.D * k, H, Dz), trasparente(ctx, C.B, 0.08));
  zona.position.set(g.D * k / 2, 0, 0); S0.add(nofit(zona));
  if (g.B) S0.add(frecceUniformi(ctx, [0.25, 0.75].flatMap(f => [-0.3, 0.3].map(y => V(f * g.D * k, y * H, 0))), V(0, 0, Math.sign(g.B) * Dz * 0.9), C.B));
  const a = g.a * k, b = g.b * k, r = Math.max(0.3, 0.035 * Math.min(a, b));
  const spira = new THREE.Group(), angoli = [V(0, -b / 2, 0), V(a, -b / 2, 0), V(a, b / 2, 0), V(0, b / 2, 0)];
  for (let i = 0; i < 4; i++) { const s = asta(ctx, RAME, r); s.tra(angoli[i], angoli[(i + 1) % 4]); spira.add(s); }
  S0.add(spira);
  const coni = [0, 1, 2, 3].map(() => { const c = conoCorrente(ctx, r * 1.5); spira.add(c); return c; });
  const vett = vettori3d(ctx, S0, k, 100);
  return {
    root, size: [M.w * 1.05, M.h * 1.15], moto, dir: V(0.15, -0.7, 0.7).normalize(),
    aggiorna(S, opz) {
      spira.position.set(S.corpi.spira.x * k, 0, 0);
      const I = opz.corrente !== false ? Math.sign(S.val.I) : 0;
      const lati = [[V(a / 2, -b / 2, 0), V(1, 0, 0)], [V(a, 0, 0), V(0, 1, 0)], [V(a / 2, b / 2, 0), V(-1, 0, 0)], [V(0, 0, 0), V(0, -1, 0)]];
      coni.forEach((c, i) => c.metti(lati[i][0], lati[i][1].multiplyScalar(I)));
      vett(S, opz);
    },
  };
}

// ================================================================ ALTERNATORE
function alternatore(ctx, moto, d) {
  const { THREE, V, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'alternatore'), k = M.k, [root, S0] = radice(ctx, M), a = g.a * k, b = g.b * k;
  // le espansioni polari (N arancione a sinistra, S blu a destra)
  for (const [x, col] of [[-0.93, C.qpos], [0.93, C.qneg]]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.3 * a, 1.24 * a, Math.max(b * 1.3, 0.6 * a)), ctx.mat(col, { r: 0.5 }));
    p.position.set(x * a, 0, 0); S0.add(p);
  }
  if (g.B) S0.add(frecceUniformi(ctx, [-0.4, 0, 0.4].flatMap(y => [-0.35, 0.35].map(z => V(0, y * a, z * b))), V(1.45 * a, 0, 0), C.B));
  // la bobina: due lati lungo l'asse z (in y = ±a/2 quando θ = 0) e due tratti che li uniscono; gira attorno a z
  const r = Math.max(0.4, 0.03 * a), bob = new THREE.Group(), P = [V(0, a / 2, -b / 2), V(0, a / 2, b / 2), V(0, -a / 2, b / 2), V(0, -a / 2, -b / 2)];
  for (let i = 0; i < 4; i++) { const s = asta(ctx, RAME, r); s.tra(P[i], P[(i + 1) % 4]); bob.add(s); }
  const asse = asta(ctx, '#55555c', r * 0.6); asse.tra(V(0, 0, -b * 0.85), V(0, 0, b * 0.85));
  S0.add(bob, asse);
  const coni = [conoCorrente(ctx, r * 1.6), conoCorrente(ctx, r * 1.6)];
  coni.forEach(c => bob.add(c));
  const vett = vettori3d(ctx, S0, k, 100);
  return {
    root, size: [M.w * 1.05, M.h * 1.1], moto, dir: V(0.35, 0.45, 1).normalize(),
    aggiorna(S, opz) {
      bob.rotation.z = S.corpi.spira.th;
      const I = opz.corrente !== false ? Math.sign(S.corpi.spira.Ic) : 0;
      // nel lato 1 (y = +a/2 nel sistema della bobina) la corrente va verso +z se I > 0
      coni[0].metti(V(0, a / 2, 0), V(0, 0, I)); coni[1].metti(V(0, -a / 2, 0), V(0, 0, -I));
      vett(S, opz);
    },
  };
}

export const SCENE3D_E = { barra_binari, spira_campo, alternatore };

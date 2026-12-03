// ============ LABORATORIO FISICA: L'ELETTROSTATICA IN 3D (fase 3) ============
// Come disegni3d.js. Le cariche sono sfere (+ arancione, − blu); le linee di campo partono nello spazio (non solo nel
// piano del 2D) e le superfici equipotenziali sono trasparenti, del colore del segno; si calcolano solo quando le
// accendi. Superfici gaussiane arancioni trasparenti con le frecce del campo (verde acqua) che le attraversano.
import { vettori3d } from './vista3d.js';
import { misura, asta, radice } from './disegni3d.js';
import { lineeCampo, griglia3d, superficie, potenziale, campo, livelliV } from './campi.js';
import { pedice } from './scene/elettro.js';
import { COSTANTI } from './unita.js';

export const nofit = o => { o.userData.noFit = true; o.traverse?.(x => { x.userData.noFit = true; }); return o; };
export const colQ = (C, q) => (q > 0 ? C.qpos : q < 0 ? C.qneg : '#9a9aa2');
export function trasparente(ctx, col, opacita, o = {}) {
  return new ctx.THREE.MeshStandardMaterial({ color: col, transparent: true, opacity: opacita, roughness: 0.5, metalness: o.m ?? 0, side: ctx.THREE.DoubleSide, depthWrite: false });
}
// una linea (punti già in unità della scena) con una punta a metà, nel verso dei punti
export function lineaCampo(ctx, pts, col, opacita = 0.75) {
  const { THREE } = ctx, g = new THREE.Group();
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: opacita }));
  g.add(line);
  if (pts.length > 3) {
    let tot = 0;
    const l = [];
    for (let i = 1; i < pts.length; i++) { const d = pts[i].distanceTo(pts[i - 1]); l.push(d); tot += d; }
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      if (acc + l[i - 1] >= tot / 2 && l[i - 1] > 0) {
        const dir = pts[i].clone().sub(pts[i - 1]).normalize(), c = new THREE.Mesh(new THREE.ConeGeometry(0.75, 2.4, 10), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: Math.min(1, opacita + 0.15) }));
        c.position.copy(pts[i - 1]).add(dir.clone().multiplyScalar(tot / 2 - acc));
        c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        g.add(c);
        break;
      }
      acc += l[i - 1];
    }
  }
  return nofit(g);
}
export function sfera(ctx, r, col, o) { return new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(r, 32, 20), ctx.mat(col, o || { r: 0.35, m: 0.1 })); }
// una freccia del campo (senza lettera): la freccia comune, del colore di E
function frecciaE(ctx, da, vett) { const f = ctx.freccia(ctx.C.E, 0.28, 1.9); f.set(da, vett); return f; }

// ================================================================ CARICHE PUNTIFORMI (e il campo del dipolo)
function cariche(ctx, moto, d) {
  const { THREE, V, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, d.scena), k = M.k;
  const [root, S0] = radice(ctx, M);
  const lato = Math.max(M.x1 - M.x0, M.y1 - M.y0), rq = 2.6;
  // le cariche
  for (const s of g.sorg) {
    const m = sfera(ctx, rq, colQ(C, s.q));
    m.position.set(s.p[0] * k, s.p[1] * k, s.p[2] * k);
    S0.add(m);
    const nome = g.dipolo ? (s.q > 0 ? '+q' : '−q') : s.membri.map(i => 'q' + pedice(i + 1)).join('+');
    ctx.etichetta(m, nome, () => m.position.clone().add(V(rq * 1.3, rq * 1.3, 0)), () => true);
  }
  // la sonda
  const sonda = sfera(ctx, 1.1, '#f4f4f6', { r: 0.4 });
  sonda.position.set(g.P[0] * k, g.P[1] * k, g.P[2] * k);
  S0.add(sonda);
  ctx.etichetta(sonda, 'P', () => sonda.position.clone().add(V(-2.6, -2.6, 0)), () => true);
  // le linee di campo nello spazio (tagliate a una sfera attorno alla scena)
  const linee = new THREE.Group(), centro = V((M.x0 + M.x1) / 2 * k, (M.y0 + M.y1) / 2 * k, 0), Rmax = lato * k * 0.85;
  for (const l of lineeCampo(g.sorg, { box: [M.x0, M.y0, M.x1, M.y1], d3: true, n0: 22, rStop: rq * 1.05 / k })) {
    const pts = [];
    for (const p of l.pts) { const q = V(p[0] * k, p[1] * k, p[2] * k); if (q.distanceTo(centro) > Rmax) break; pts.push(q); }
    if (pts.length > 1) linee.add(lineaCampo(ctx, pts, C.ink2, 0.6));
  }
  S0.add(nofit(linee));
  // le superfici equipotenziali: due livelli per segno (dove la superficie ha una misura leggibile) e lo zero
  let sup = null;
  const costruisciSuperfici = () => {
    sup = new THREE.Group();
    const qm = Math.max(...g.sorg.map(s => Math.abs(s.q))), K = COSTANTI.k, h = lato * 0.62;
    const scelti = livelliV(g.sorg, lato).filter(L => L === 0 || (K * qm / Math.abs(L) > lato * 0.07 && K * qm / Math.abs(L) < lato * 0.3));
    const pos = scelti.filter(L => L > 0).slice(-2), neg = scelti.filter(L => L < 0).slice(0, 2), lv = [...pos, ...neg, ...(scelti.includes(0) ? [0] : [])];
    const cx = (M.x0 + M.x1) / 2, cy = (M.y0 + M.y1) / 2;
    const G = griglia3d((x, y, z) => potenziale(g.sorg, x, y, z, 1e3 * Math.max(1, ...lv.map(Math.abs))), [cx - h, cy - h, -h, cx + h, cy + h, h], 34);
    for (const L of lv) {
      const s = superficie(G, L, (x, y, z) => campo(g.sorg, x, y, z).E);
      if (!s.pos.length) continue;
      const pos3 = s.pos.map(x => x * k), geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.BufferAttribute(pos3, 3));
      geom.setAttribute('normal', new THREE.BufferAttribute(s.nor, 3));
      const m = new THREE.Mesh(geom, trasparente(ctx, L > 0 ? C.qpos : L < 0 ? C.qneg : '#9a9aa2', L === 0 ? 0.12 : 0.2));
      m.renderOrder = 2;
      sup.add(m);
    }
    S0.add(nofit(sup));
  };
  const vett = vettori3d(ctx, S0, k, 100);
  return {
    root, size: [M.w * 1.05, M.h * 1.1], moto,
    aggiorna(S, opz) {
      linee.visible = opz.linee !== false;
      if (opz.equipotenziali !== false && !sup) costruisciSuperfici();
      if (sup) sup.visible = opz.equipotenziali !== false;
      vett(S, opz);
    },
  };
}

// ================================================================ DIPOLO
function dipolo(ctx, moto, d) {
  if (moto.geo.tipo !== 'dipolo_campo') return cariche(ctx, moto, d);
  const { THREE, V, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'dipolo'), k = M.k;
  const [root, S0] = radice(ctx, M);
  const rq = 2.6, piu = sfera(ctx, rq, C.qpos), meno = sfera(ctx, rq, C.qneg), barra = asta(ctx, '#b8bcc4', 0.45);
  const perno = sfera(ctx, 0.9, '#55555c');
  S0.add(piu, meno, barra, perno);
  // le linee del campo uniforme: parallele a x, su una griglia nel piano y-z
  const linee = new THREE.Group(), L = M.w * 0.62;
  if (g.E0 > 0) for (const y of [-0.6, -0.3, 0, 0.3, 0.6]) for (const z of [-0.45, 0, 0.45]) {
    linee.add(lineaCampo(ctx, [V(-L, y * M.h, z * M.h), V(L, y * M.h, z * M.h)], C.ink2, 0.45));
  }
  S0.add(nofit(linee));
  const vett = vettori3d(ctx, S0, k, 100);
  return {
    root, size: [M.w * 1.05, M.h * 1.15], moto,
    aggiorna(S, opz) {
      const c = S.corpi.dipolo, a = V(c.piu[0] * k, c.piu[1] * k, 0), b = V(c.meno[0] * k, c.meno[1] * k, 0);
      piu.position.copy(a); meno.position.copy(b); barra.tra(b, a);
      linee.visible = opz.linee !== false;
      vett(S, opz);
    },
  };
}

// ================================================================ LEGGE DI GAUSS
function gauss(ctx, moto, d) {
  const { THREE, V, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'gauss'), k = M.k;
  const [root, S0] = radice(ctx, M);
  const q = g.Q ?? g.lambda ?? g.sigma, col = colQ(C, q), verso = q >= 0 ? 1 : -1;
  const lungE = E => (g.Eref > 0 ? Math.min(30, 17 * Math.abs(E) / g.Eref) : 0);
  const frecce = new THREE.Group(), linee = new THREE.Group();
  const gs = (geom) => { const m = new THREE.Mesh(geom, trasparente(ctx, C.gauss, 0.13)); m.renderOrder = 3; const w = new THREE.LineSegments(new THREE.WireframeGeometry(geom), new THREE.LineBasicMaterial({ color: C.gauss, transparent: true, opacity: 0.35 })); return nofit(new THREE.Group().add(m, w)); };
  if (g.forma === 'sfera') {
    const R = g.R * k, r = g.r * k;
    const corpo = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 32), trasparente(ctx, col, g.corpo === 'isolante' ? 0.42 : 0.28, { m: g.corpo === 'conduttore' ? 0.4 : 0 }));
    S0.add(corpo, gs(new THREE.SphereGeometry(r, 28, 18)));
    const l = lungE(g.E), n = 16, oro = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < n; i++) {
      const z = 1 - 2 * (i + 0.5) / n, rr = Math.sqrt(1 - z * z), u = V(rr * Math.cos(oro * i), rr * Math.sin(oro * i), z);
      if (l >= 1) frecce.add(frecciaE(ctx, u.clone().multiplyScalar(verso > 0 ? r : r + l), u.clone().multiplyScalar(verso * l)));
      if (q) linee.add(lineaCampo(ctx, verso > 0 ? [u.clone().multiplyScalar(R), u.clone().multiplyScalar(M.w * 0.75)] : [u.clone().multiplyScalar(M.w * 0.75), u.clone().multiplyScalar(R)], C.ink2, 0.4));
    }
  } else if (g.forma === 'cilindro') {
    const R = Math.max(0.5, (g.R || 0) * k), r = g.r * k, h = g.h * k, lungo = M.w * 1.5;
    const corpo = new THREE.Mesh(new THREE.CylinderGeometry(R, R, lungo, 40, 1, true), trasparente(ctx, col, g.corpo === 'filo' ? 0.9 : 0.35));
    corpo.rotation.z = Math.PI / 2;
    const gcil = gs(new THREE.CylinderGeometry(r, r, h, 32, 1, false)); gcil.rotation.z = Math.PI / 2;
    S0.add(nofit(corpo), gcil);
    const l = lungE(g.E);
    for (const x of [-h / 3, 0, h / 3]) for (let j = 0; j < 8; j++) {
      const a = 2 * Math.PI * j / 8, u = V(0, Math.cos(a), Math.sin(a));
      if (l >= 1) frecce.add(frecciaE(ctx, u.clone().multiplyScalar(verso > 0 ? r : r + l).add(V(x, 0, 0)), u.clone().multiplyScalar(verso * l)));
    }
    if (q) for (const x of [-0.4, 0, 0.4]) for (let j = 0; j < 8; j++) {
      const a = 2 * Math.PI * (j + 0.5) / 8, u = V(0, Math.cos(a), Math.sin(a)), a1 = u.clone().multiplyScalar(R).add(V(x * M.w, 0, 0)), b1 = u.clone().multiplyScalar(M.h * 0.8).add(V(x * M.w, 0, 0));
      linee.add(lineaCampo(ctx, verso > 0 ? [a1, b1] : [b1, a1], C.ink2, 0.4));
    }
  } else {
    const sp = Math.max(0.6, (g.corpo === 'lastra' ? g.s : 0) * k), lato = M.h * 1.7, a = Math.sqrt(g.A / Math.PI) * k, x = g.x * k;
    S0.add(nofit(new THREE.Mesh(new THREE.BoxGeometry(sp, lato, lato), trasparente(ctx, col, 0.35))));
    const gcil = gs(new THREE.CylinderGeometry(a, a, 2 * x, 32, 1, false)); gcil.rotation.z = Math.PI / 2;
    S0.add(gcil);
    const l = lungE(g.E);
    for (const s of [-1, 1]) for (const [y, z] of [[0, 0], [0.55, 0], [-0.55, 0], [0, 0.55], [0, -0.55]]) {
      if (l >= 1) frecce.add(frecciaE(ctx, V(s * (verso > 0 ? x : x + l), y * a, z * a), V(s * verso * l, 0, 0)));
    }
    if (q) for (const s of [-1, 1]) for (const y of [-0.6, -0.2, 0.2, 0.6]) for (const z of [-0.5, 0, 0.5]) {
      const a1 = V(s * sp / 2, y * lato / 2, z * lato / 2), b1 = V(s * M.w * 0.6, y * lato / 2, z * lato / 2);
      linee.add(lineaCampo(ctx, verso > 0 ? [a1, b1] : [b1, a1], C.ink2, 0.35));
    }
  }
  S0.add(nofit(frecce), nofit(linee));
  return {
    root, size: [M.w * 1.05, M.h * 1.1], moto,
    aggiorna(S, opz) { frecce.visible = opz.campo !== false; linee.visible = !!opz.linee; },
  };
}

// ================================================================ CONDENSATORI
const gapVis = (d, w) => Math.min(Math.max(d, 0.14 * w), 0.42 * w);
function armature3d(ctx, w, prof, gv, x0, k, q) {
  const { THREE, C } = ctx, g = new THREE.Group(), t = Math.max(0.5, 0.035 * w * k);
  for (const [y, s] of [[gv / 2, 1], [-gv / 2, -1]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w * k, t, prof * k), ctx.mat(colQ(C, s * q), { r: 0.45, m: 0.3 }));
    m.position.set((x0 + w / 2) * k, y * k + s * t / 2, 0);
    g.add(m);
  }
  return g;
}
function condensatore(ctx, moto, d) {
  const { THREE, V, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'condensatore'), k = M.k;
  const [root, S0] = radice(ctx, M);
  const linee = new THREE.Group();
  let lastra = null, tieni = null;
  if (g.tipo === 'dielettrico') {
    const gv = gapVis(g.d, g.a);
    S0.add(armature3d(ctx, g.a, g.b, gv, 0, k, 1));
    lastra = new THREE.Mesh(new THREE.BoxGeometry(g.a * k, gv * 0.86 * k, g.b * k * 0.98), trasparente(ctx, C.diel, 0.75));
    S0.add(lastra);
    // le linee del campo tra le armature: tante quante ne disegna il 2D (proporzionali a E)
    const Emax = Math.max(...ctx.camp.stati.map(z => z.val.E));
    let nPrima = -1;
    tieni = S => {
      const n = Math.max(2, Math.round(7 * S.val.E / Emax));
      if (n === nPrima) return;
      nPrima = n;
      linee.children.forEach(x => x.traverse(o => o.geometry?.dispose()));
      linee.clear();
      for (let i = 0; i < n; i++) for (const z of [-0.3, 0.3]) { const x = g.a * (i + 0.5) / n * k; linee.add(lineaCampo(ctx, [V(x, gv / 2 * k, z * g.b * k), V(x, -gv / 2 * k, z * g.b * k)], C.ink2, 0.55)); }
    };
  } else if (g.forma === 'piano') {
    const w = Math.sqrt(g.A), gv = gapVis(g.d, w), x0 = -w / 2;
    S0.add(armature3d(ctx, w, w, gv, x0, k, g.Q));
    if (g.f > 0 && g.er !== 1) {
      const m = g.strato ? new THREE.Mesh(new THREE.BoxGeometry(w * k, gv * g.f * k, w * k), trasparente(ctx, C.diel, 0.6)) : new THREE.Mesh(new THREE.BoxGeometry(w * g.f * k, gv * k, w * k), trasparente(ctx, C.diel, 0.6));
      if (g.strato) m.position.set(0, (-gv / 2 + gv * g.f / 2) * k, 0); else m.position.set((w / 2 - w * g.f / 2) * k, 0, 0);
      S0.add(m);
    }
    const ogni = g.strato && g.f > 0 && g.er > 1.05 ? Math.max(1, Math.round(g.er)) : 1, yd = (-gv / 2 + gv * g.f) * k;
    if (g.Q) for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
      const x = (x0 + w * (i + 0.5) / 5) * k, z = (-w / 2 + w * (j + 0.5) / 5) * k, ferma = ogni > 1 && (i * 5 + j) % ogni !== 0 ? yd : -gv / 2 * k;
      const a = V(x, gv / 2 * k, z), b = V(x, ferma, z);
      linee.add(lineaCampo(ctx, g.Q > 0 ? [a, b] : [b, a], C.ink2, 0.55));
    }
  } else {
    const R1 = g.R1 * k, R2 = g.R2 * k, sf = g.forma === 'sferico', Ld = Math.min(g.L || 0, 4 * g.R2) * k;
    const interna = sf ? sfera(ctx, R1, colQ(C, g.Q), { r: 0.4, m: 0.3 }) : new THREE.Mesh(new THREE.CylinderGeometry(R1, R1, Ld, 40), ctx.mat(colQ(C, g.Q), { r: 0.4, m: 0.3 }));
    const esterna = new THREE.Mesh(sf ? new THREE.SphereGeometry(R2, 48, 32) : new THREE.CylinderGeometry(R2, R2, Ld, 48, 1, true), trasparente(ctx, g.er !== 1 ? C.diel : colQ(C, -g.Q), 0.22));
    if (!sf) { interna.rotation.z = esterna.rotation.z = Math.PI / 2; }
    S0.add(interna, nofit(esterna));
    if (g.Q) {
      const dirs = [];
      if (sf) { const n = 22, oro = Math.PI * (3 - Math.sqrt(5)); for (let i = 0; i < n; i++) { const z = 1 - 2 * (i + 0.5) / n, rr = Math.sqrt(1 - z * z); dirs.push([V(rr * Math.cos(oro * i), rr * Math.sin(oro * i), z), V(0, 0, 0)]); } }
      else for (const x of [-0.35, 0, 0.35]) for (let j = 0; j < 8; j++) { const a = 2 * Math.PI * j / 8; dirs.push([V(0, Math.cos(a), Math.sin(a)), V(x * Ld, 0, 0)]); }
      for (const [u, o] of dirs) { const a = u.clone().multiplyScalar(R1).add(o), b = u.clone().multiplyScalar(R2).add(o); linee.add(lineaCampo(ctx, g.Q > 0 ? [a, b] : [b, a], C.ink2, 0.6)); }
    }
  }
  S0.add(nofit(linee));
  const vett = vettori3d(ctx, S0, k, 100);
  return {
    root, size: [M.w * 1.05, M.h * 1.25], moto, dir: g.forma === 'sferico' ? V(0.3, 0.4, 1).normalize() : V(0.28, 0.24, 1).normalize(),
    aggiorna(S, opz) {
      if (lastra) { lastra.position.set((S.corpi.lastra.x - g.a / 2) * k, 0, 0); tieni(S); }
      linee.visible = opz.linee !== false;
      vett(S, opz);
    },
  };
}

export const SCENE3D_C = { cariche, dipolo, gauss, condensatore };

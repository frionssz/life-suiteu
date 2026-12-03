// ============ LABORATORIO FISICA: LE SCENE IN 3D (fase 2) ============
// Come disegni3d.js. Le scene viste dall'alto nel 2D (moto circolare, dischi, orbite, urti tra dischi) qui stanno su un
// piano orizzontale: il gruppo «piatto» porta il piano x-y del 2D in orizzontale (z del gruppo verso l'alto).
import { vettori3d } from './vista3d.js';
import { misura, asta, suolo, radice, elica } from './disegni3d.js';

const piatto = (ctx, padre) => { const g = new ctx.THREE.Group(); g.rotation.x = -Math.PI / 2; padre.add(g); return g; };
const sopra = (V) => V(0.18, 1, 0.55).normalize();
function scatola(ctx, w, h, d, col, o) { return new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(w, h, d), ctx.mat(col, o || { r: 0.5 })); }
function cilindro(ctx, r, h, col, o) { return new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(r, r, h, 40), ctx.mat(col, o || { r: 0.45 })); }
function linea(ctx, pts, k, col, tratteggio = false) {
  const { THREE } = ctx, g = new THREE.BufferGeometry().setFromPoints(pts.map(p => new THREE.Vector3(p[0] * k, p[1] * k, 0)));
  const l = new THREE.Line(g, tratteggio ? new THREE.LineDashedMaterial({ color: col, dashSize: 1.2, gapSize: 1.4, transparent: true, opacity: 0.7 }) : new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.7 }));
  if (tratteggio) l.computeLineDistances();
  l.userData.noFit = true;
  return l;
}

// ================================================================ OSCILLATORE
function oscillatore(ctx, moto, d) {
  const { THREE, mat, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'oscillatore'), k = M.k;
  const [root, S0] = radice(ctx, M);
  const b = g.b * k, xw = (-g.l0 - g.b / 2) * k, L0 = g.l0 * k;
  const pav = scatola(ctx, M.w * 1.15, 0.8, b * 2.6, C.suolo, { r: 0.9 }); pav.position.set(M.cx, -0.4, 0);
  const muro = scatola(ctx, 1.2, (g.b + 0.35 * g.l0) * k, b * 2.6, C.piano, { r: 0.8 }); muro.position.set(xw - 0.6, (g.b + 0.35 * g.l0) * k / 2, 0);
  const mol = elica(ctx, L0, b * 0.18, 12, Math.max(0.2, b * 0.025)), blocco = scatola(ctx, b, b, b, C.corpo);
  mol.position.set(xw, (g.smorz ? 0.72 : 0.5) * b, -b * 0.2);
  S0.add(pav, muro, mol, blocco);
  let cil = null, stelo = null;
  if (g.smorz) {
    cil = cilindro(ctx, b * 0.12, 1, C.piano, { r: 0.4, m: 0.3 }); cil.rotation.z = Math.PI / 2;
    stelo = cilindro(ctx, b * 0.04, 1, C.metallo, { r: 0.3, m: 0.7 }); stelo.rotation.z = Math.PI / 2;
    S0.add(cil, stelo);
  }
  const vett = vettori3d(ctx, S0, k, 100);
  return {
    root, size: [M.w * 1.05, M.h * 1.1], moto,
    aggiorna(S, opz) {
      const x = S.corpi.massa.x * k, L = x - b / 2 - xw;
      blocco.position.set(x, b / 2, 0); mol.lunga(L);
      if (cil) { const y = 0.28 * b, lc = L * 0.55; cil.scale.set(1, lc, 1); cil.position.set(xw + L * 0.2 + lc / 2, y, b * 0.2); stelo.scale.set(1, L * 0.6, 1); stelo.position.set(x - b / 2 - L * 0.3, y, b * 0.2); }
      vett(S, opz);
    },
  };
}

// ================================================================ ATWOOD E CARRUCOLE
function atwood(ctx, moto, d) {
  const { THREE, V, mat, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'atwood'), k = M.k, b = g.b * k, rp = g.rp * k;
  const [root, S0] = radice(ctx, M);
  S0.add(suolo(ctx, M, 30));
  const pul = (x, y) => { const p = cilindro(ctx, rp, b * 0.35, C.metallo, { r: 0.3, m: 0.6 }); p.rotation.x = Math.PI / 2; p.position.set(x, y, 0); S0.add(p); return p; };
  const b1 = scatola(ctx, b, b, b, C.corpo), b2 = scatola(ctx, b, b, b, C.corpo);
  S0.add(b1, b2);
  const funi = [0, 1, 2, 3, 4].map(() => { const f = asta(ctx, C.fune, 0.2); S0.add(f); return f; });
  let p1, p2 = null;
  const top = (g.Hp + g.rp + 0.25 * g.b) * k;
  if (g.variante === 'tavolo') {
    const tav = scatola(ctx, (g.h + 2.4 * g.b) * k, 0.12 * g.b * k, b * 2.4, C.piano, { r: 0.8 }); tav.position.set(-(g.h + 2.4 * g.b) * k / 2, g.Hp * k - 0.06 * g.b * k, 0); S0.add(tav);
    p1 = pul(0, (g.Hp + g.b / 2 - g.rp) * k);
  } else {
    const soff = scatola(ctx, 6 * rp + 4, 1, b * 2.4, C.suolo, { r: 0.9 }); soff.position.set(g.variante === 'carrucola_mobile' ? -rp : 0, top + 0.5, 0); S0.add(soff);
    p1 = pul(0, g.Hp * k);
    if (g.variante === 'carrucola_mobile') p2 = pul(-2 * rp, 0);
  }
  const vett = vettori3d(ctx, S0, k, 100);
  return {
    root, size: [M.w * 1.05, M.h * 1.1], moto,
    aggiorna(S, opz) {
      const c1 = S.corpi.b1.centro, c2 = S.corpi.b2.centro, a = S.corpi.carrucola.ang;
      b1.position.set(c1[0] * k, c1[1] * k, 0); b2.position.set(c2[0] * k, c2[1] * k, 0);
      p1.rotation.y = -a;
      funi.forEach(f => { f.visible = false; });
      const P = (x, y) => V(x, y, 0);
      if (g.variante === 'tavolo') {
        const yc = (g.Hp + g.b / 2) * k;
        funi[0].tra(P(c1[0] * k, yc), P(0, yc)); funi[1].tra(P(rp, p1.position.y), P(c2[0] * k, (c2[1] + g.b / 2) * k));
      } else if (g.variante === 'carrucola_mobile') {
        const ym = (c2[1] + g.b / 2 + 1.3 * g.rp) * k;
        p2.position.y = ym; p2.rotation.y = a / 2;
        funi[0].tra(P(-3 * rp, top), P(-3 * rp, ym)); funi[1].tra(P(-rp, ym), P(-rp, g.Hp * k)); funi[2].tra(P(rp, g.Hp * k), P(c1[0] * k, (c1[1] + g.b / 2) * k));
        funi[3].tra(P(-2 * rp, ym), P(c2[0] * k, (c2[1] + g.b / 2) * k)); funi[4].tra(P(0, top), P(0, g.Hp * k));
      } else {
        funi[0].tra(P(-rp, g.Hp * k), P(c1[0] * k, (c1[1] + g.b / 2) * k)); funi[1].tra(P(rp, g.Hp * k), P(c2[0] * k, (c2[1] + g.b / 2) * k)); funi[2].tra(P(0, top), P(0, g.Hp * k));
      }
      vett(S, opz);
    },
  };
}

// ================================================================ BLOCCHI (la scena segue il blocco 1)
function blocchi(ctx, moto, d) {
  const { THREE, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'blocchi_contatto'), k = M.k;
  const [root, S0] = radice(ctx, M);
  const xs = ctx.camp.canali.x || [0], xmin = Math.min(...xs), xmax = Math.max(...xs);
  const lung = (xmax - xmin) * k + M.w * 3, pav = scatola(ctx, lung, 0.8, 40, C.suolo, { r: 0.9 });
  pav.position.set((xmin + xmax) / 2 * k + M.cx, -0.4, 0); pav.userData.noFit = true; S0.add(pav);
  // le tacche sul pavimento, per vedere che si muove
  const passo = 0.5 * k, n = Math.min(400, Math.ceil(lung / passo));
  for (let i = 0; i <= n; i++) { const t = scatola(ctx, 0.25, 0.05, 30, C.ink2, { r: 0.8 }); t.position.set(pav.position.x - lung / 2 + i * passo, 0.03, 0); t.userData.noFit = true; S0.add(t); }
  const corpi = {};
  if (g.variante === 'sovrapposti') {
    corpi.b1 = scatola(ctx, g.L1 * k, g.h1 * k, 14, C.corpo); corpi.b2 = scatola(ctx, g.b2 * k, g.b2 * k, 10, C.corpo2);
  } else g.larg.forEach((w, i) => { corpi['b' + (i + 1)] = scatola(ctx, w * k, w * k, w * k, i % 2 ? C.corpo2 : C.corpo); });
  Object.values(corpi).forEach(c => S0.add(c));
  const vett = vettori3d(ctx, S0, k, 100);
  return {
    root, size: [M.w * 1.05, M.h * 1.1], moto,
    aggiorna(S, opz) {
      for (const [id, m] of Object.entries(corpi)) { const c = S.corpi[id].centro; m.position.set(c[0] * k, c[1] * k, 0); }
      S0.position.x = -M.cx - (S.corpi.b1.x || 0) * k;    // la telecamera segue il blocco 1
      vett(S, opz);
    },
  };
}

// ================================================================ MOTO CIRCOLARE (su un tavolo)
function circolare(ctx, moto, d) {
  const { THREE, C } = ctx, r = moto.geo.r, M = misura(ctx, moto, d, 'circolare'), k = M.k;
  const [root, S0] = radice(ctx, M), P = piatto(ctx, S0);
  const tav = cilindro(ctx, 1.3 * r * k, 1.2, C.piano, { r: 0.85 }); tav.rotation.x = Math.PI / 2; tav.position.z = -0.6 - 1.2; P.add(tav);
  const perno = cilindro(ctx, 0.9, 5, C.metallo, { r: 0.3, m: 0.7 }); perno.rotation.x = Math.PI / 2; P.add(perno);
  const corpo = new THREE.Mesh(new THREE.SphereGeometry(Math.max(1.5, 0.07 * r * k), 28, 18), ctx.mat(C.corpo2, { r: 0.35 }));
  const fune = asta(ctx, C.fune, 0.2);
  P.add(corpo, fune, linea(ctx, Array.from({ length: 73 }, (_, i) => [r * Math.cos(i / 72 * 2 * Math.PI), r * Math.sin(i / 72 * 2 * Math.PI)]), k, C.ink2, true));
  const vett = vettori3d(ctx, P, k, 100);
  return {
    root, size: [M.w, M.h], dir: sopra(ctx.V), moto,
    aggiorna(S, opz) { const c = S.corpi.corpo.centro; corpo.position.set(c[0] * k, c[1] * k, 0); fune.tra(ctx.V(0, 0, 0), ctx.V(c[0] * k, c[1] * k, 0)); vett(S, opz); },
  };
}

// ================================================================ GIRO DELLA MORTE
function giro(ctx, moto, d) {
  const { THREE, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'giro_della_morte'), k = M.k;
  const [root, S0] = radice(ctx, M);
  S0.add(suolo(ctx, M, 20, -0.04 * g.R));
  const curva = new THREE.CatmullRomCurve3(g.guida.map(p => new THREE.Vector3(p[0] * k, p[1] * k, 0)), false, 'centripetal');
  const tubo = new THREE.Mesh(new THREE.TubeGeometry(curva, 600, Math.max(0.35, 0.025 * g.R * k), 10, false), ctx.mat(C.metallo, { r: 0.35, m: 0.6 }));
  S0.add(tubo);
  const r = Math.max(1.2, 0.07 * g.R * k);
  const corpo = g.sfera ? new THREE.Mesh(new THREE.SphereGeometry(r, 28, 18), ctx.mat(C.corpo2, { r: 0.35 })) : scatola(ctx, 2 * r, 2 * r, 2 * r, C.corpo);
  S0.add(corpo);
  const vett = vettori3d(ctx, S0, k, 100);
  return {
    root, size: [M.w * 1.05, M.h * 1.1], moto,
    aggiorna(S, opz) {
      const c = S.corpi.corpo.centro, n = S.assi?.n || [0, 1];
      corpo.position.set((c[0] + n[0] * 0.07 * g.R) * k, (c[1] + n[1] * 0.07 * g.R) * k, 0);
      if (!g.sfera && S.assi) corpo.rotation.z = Math.atan2(S.assi.u[1], S.assi.u[0]);
      vett(S, opz);
    },
  };
}

// ================================================================ CURVA SOPRAELEVATA (l'auto gira sulla pista inclinata)
function curva(ctx, moto) {
  const { THREE, V, C, freccia } = ctx, g = moto.geo, R = g.R, k = 100 / (2.6 * R), L = Math.max(g.largo * 1.6, 0.08 * R), th = g.th;
  const root = new THREE.Group();
  // la pista: un anello conico (sale verso l'esterno di tanθ)
  const prof = [new THREE.Vector2((R - L) * k, -L * Math.tan(th) * k), new THREE.Vector2((R + L) * k, L * Math.tan(th) * k)];
  const pista = new THREE.Mesh(new THREE.LatheGeometry(prof, 120), ctx.mat('#5c5c63', { r: 0.9, doppio: true }));
  const prato = new THREE.Mesh(new THREE.CylinderGeometry((R + 1.6 * L) * k, (R + 1.6 * L) * k, 0.6, 96), ctx.mat('#a9cf9a', { r: 0.95 }));
  prato.position.y = (-L * Math.tan(th) - 0.05 * L) * k - 0.3;
  root.add(pista, prato);
  // l'auto è disegnata più grande del vero (rispetto alla curva), per vederla
  const auto = new THREE.Group(), s = Math.max(5, g.largo * k);
  const corpo = new THREE.Mesh(new THREE.BoxGeometry(s * 0.9, s * 0.45, s * 2), ctx.mat('#ff9500', { r: 0.4, m: 0.2 }));
  corpo.position.y = s * 0.4; auto.add(corpo);
  for (const [x, z] of [[-0.45, -0.65], [0.45, -0.65], [-0.45, 0.65], [0.45, 0.65]]) { const w = cilindro(ctx, s * 0.18, s * 0.12, '#2a2a2e', { r: 0.8 }); w.rotation.z = Math.PI / 2; w.position.set(x * s, s * 0.18, z * s); auto.add(w); }
  root.add(auto);
  // le forze nel piano della sezione (radiale e verticale), con la stessa scala per tutte
  const mx = ctx.camp.max.F, kF = mx > 0 ? 18 / mx : 0, frecce = new Map();
  const col = t => (t === 'P' ? C.P : t === 'N' ? C.N : t === 'f' ? C.f : C.ink2);
  return {
    root, size: [2.4 * R * k, 2.4 * R * k], dir: V(0.25, 0.75, 1).normalize(), moto,
    aggiorna(S, opz) {
      const a = S.corpi.auto.ang, ur = V(Math.cos(a), 0, -Math.sin(a)), pos = ur.clone().multiplyScalar(R * k);
      auto.position.copy(pos); auto.rotation.set(0, a, 0); auto.rotateZ(th);
      const centro = pos.clone().add(V(0, s * 0.45, 0));
      const lista = [...S.forze.map(f => ({ t: f.tipo, v: f.F, f })), ...(opz.accelerazione ? S.cin.filter(c => c.tipo === 'a').map(c => ({ t: 'a', v: c.V, f: c })) : [])];
      for (const [kk, fr] of frecce) fr.visible = false;
      for (const x of lista) {
        if (!frecce.has(x.t)) {
          const fr = freccia(col(x.t), x.t === 'a' ? 0.24 : 0.32); root.add(fr); const rec = { fr, punta: V(0, 0, 0), on: true };
          ctx.etichetta(fr, x.t === 'f' ? 'f<sub>s</sub>' : x.t, () => rec.punta, () => rec.on); frecce.set(x.t, fr); fr.rec = rec;
        }
        const fr = frecce.get(x.t), kk = x.t === 'a' ? 10 / Math.max(1e-9, Math.hypot(...x.v)) : kF;
        const w = ur.clone().multiplyScalar(-x.v[0] * kk).add(V(0, x.v[1] * kk, 0));   // 2D: x positiva verso l'esterno… qui −x è il centro
        fr.set(centro, w); fr.rec.on = x.t === 'a' ? !!opz.accelerazione : opz.forze !== false; if (!fr.rec.on) fr.visible = false;
        fr.rec.punta.copy(centro).add(w);
      }
    },
  };
}

// ================================================================ URTI
function urti(ctx, moto, d) {
  const { THREE, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'urti'), k = M.k;
  const [root, S0] = radice(ctx, M);
  let c1, c2, cm, agg;
  if (g.tipo === 'urti1d') {
    const rot = scatola(ctx, M.w * 1.2, 0.6, 8, C.metallo, { r: 0.4, m: 0.5 }); rot.position.set(M.cx, -0.3, 0); S0.add(rot);
    c1 = scatola(ctx, g.w1 * k, 0.18 * k, 0.6 * g.w1 * k, C.corpo); c2 = scatola(ctx, g.w2 * k, 0.18 * k, 0.6 * g.w2 * k, '#ffcc80');
    cm = new THREE.Mesh(new THREE.SphereGeometry(0.9, 16, 12), ctx.mat(C.ink2, { r: 0.4 }));
    S0.add(c1, c2, cm);
    agg = S => { c1.position.set(S.corpi.b1.centro[0] * k, 0.14 * k, 0); c2.position.set(S.corpi.b2.centro[0] * k, 0.14 * k, 0); cm.position.set(S.corpi.cm.centro[0] * k, 0.42 * k, 0); };
  } else {
    const P = piatto(ctx, S0), tav = scatola(ctx, M.w * 1.1, M.h * 1.1, 0.8, C.piano, { r: 0.85 }); tav.position.set(M.cx, M.cy, -0.4 - 1); P.add(tav);
    c1 = cilindro(ctx, g.r1 * k, 1.2, C.corpo2); c2 = cilindro(ctx, g.r2 * k, 1.2, '#ffcc80'); c1.rotation.x = c2.rotation.x = Math.PI / 2;
    cm = new THREE.Mesh(new THREE.SphereGeometry(0.8, 16, 12), ctx.mat(C.ink2, { r: 0.4 }));
    P.add(c1, c2, cm, ...g.tracce.map(tr => linea(ctx, tr, k, C.ink2, true)));
    const vt = vettori3d(ctx, P, k, 100);
    return {
      root, size: [M.w, M.h], dir: sopra(ctx.V), moto,
      aggiorna(S, opz) { for (const [m, id] of [[c1, 'b1'], [c2, 'b2'], [cm, 'cm']]) { const c = S.corpi[id].centro; m.position.set(c[0] * k, c[1] * k, id === 'cm' ? 1 : 0); } vt(S, opz); },
    };
  }
  const vett = vettori3d(ctx, S0, k, 100);
  return { root, size: [M.w * 1.05, M.h * 1.1], moto, aggiorna(S, opz) { agg(S); vett(S, opz); } };
}

// ================================================================ ROTAZIONE ATTORNO A UN ASSE
function corpoRotante(ctx, corpo, R, k) {
  const { THREE, C } = ctx;
  if (corpo === 'sfera') return new THREE.Mesh(new THREE.SphereGeometry(R * k, 36, 24), ctx.mat(C.corpo2, { r: 0.35 }));
  if (corpo === 'anello') return new THREE.Mesh(new THREE.TorusGeometry(R * k * 0.94, R * k * 0.06, 16, 64), ctx.mat(C.metallo, { r: 0.3, m: 0.6 }));
  if (corpo.startsWith('asta')) {
    const g = new THREE.Group(), a = scatola(ctx, R * k, Math.max(1, 0.05 * R * k), Math.max(1, 0.05 * R * k), C.corpo2);
    a.position.x = corpo === 'asta_estremo' ? R * k / 2 : 0; g.add(a); return g;
  }
  const disco = cilindro(ctx, R * k, Math.max(1, 0.15 * R * k), C.corpo2); disco.rotation.x = Math.PI / 2;
  const g = new THREE.Group(); g.add(disco); return g;
}
function rotazione_asse(ctx, moto, d) {
  const { THREE, V, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'rotazione_asse'), k = M.k;
  const [root, S0] = radice(ctx, M);
  const ruota = new THREE.Group(), corpo = corpoRotante(ctx, g.corpo, g.R, k);
  const segno = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.5, 0.06 * g.R * k), 12, 8), ctx.mat('#ff9500', { r: 0.4 }));
  segno.position.set((g.corpo === 'asta_centro' ? 0.5 : g.corpo === 'asta_estremo' ? 1 : 0.86) * g.R * k, 0, Math.max(1, 0.1 * g.R * k));
  ruota.add(corpo, segno);
  const asse = cilindro(ctx, 0.6, Math.max(6, 0.4 * g.R * k), C.metallo, { r: 0.3, m: 0.7 }); asse.rotation.x = Math.PI / 2;
  S0.add(ruota, asse);
  let massa = null, fune = null;
  if (g.appesa) {
    ruota.position.y = asse.position.y = g.Hc * k;
    S0.add(suolo(ctx, M, 20));
    const sup = asta(ctx, C.fune, 0.5); sup.tra(V(0, g.Hc * k, 0), V(0, (g.Hc + 1.15 * g.R + 0.1) * k, 0)); S0.add(sup);
    if (g.corpo.startsWith('asta')) { const roc = cilindro(ctx, g.rf * k, 1.2, C.metallo, { r: 0.3, m: 0.6 }); roc.rotation.x = Math.PI / 2; ruota.add(roc); }
    massa = scatola(ctx, 0.16 * k, 0.16 * k, 0.16 * k, C.corpo); fune = asta(ctx, C.fune, 0.2); S0.add(massa, fune);
  }
  const vett = vettori3d(ctx, S0, k, 100);
  return {
    root, size: [M.w * 1.05, M.h * 1.1], moto,
    aggiorna(S, opz) {
      ruota.rotation.z = S.corpi.ruota.th;
      if (massa) { const m = S.corpi.massa.centro; massa.position.set(m[0] * k, m[1] * k, 0); fune.tra(V(g.rf * k, g.Hc * k, 0), V(m[0] * k, (m[1] + 0.08) * k, 0)); }
      vett(S, opz);
    },
  };
}

// ================================================================ MOMENTO ANGOLARE (asse verticale)
function momento_angolare(ctx, moto, d) {
  const { THREE, V, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'momento_angolare'), k = M.k;
  const [root, S0] = radice(ctx, M), P = piatto(ctx, S0);
  const pav = cilindro(ctx, 1.25 * Math.max(M.w, M.h) / 2, 0.8, g.tipo === 'dischi' ? C.suolo : '#dceaf5', { r: 0.6 }); pav.rotation.x = Math.PI / 2; pav.position.z = -0.4; P.add(pav);
  const gira1 = new THREE.Group(), gira2 = new THREE.Group();
  P.add(gira1, gira2);
  const vert = o => { o.rotation.x = Math.PI / 2; return o; };   // un cilindro con l'asse verticale (z del piatto)
  let agg;
  if (g.tipo === 'dischi') {
    const d1 = vert(cilindro(ctx, g.R1 * k, 2, C.corpo)), d2 = vert(cilindro(ctx, g.R2 * k, 2, C.corpo2));
    d1.position.z = 1; gira1.add(d1); gira2.add(d2);
    for (const [gr, R] of [[gira1, g.R1], [gira2, g.R2]]) { const s = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.6, 0.07 * R * k), 12, 8), ctx.mat('#ff9500', { r: 0.4 })); s.position.set(0.85 * R * k, 0, gr === gira1 ? 2.2 : 0); gr.add(s); }
    const albero = vert(cilindro(ctx, 0.5, 18, C.metallo, { r: 0.3, m: 0.7 })); albero.position.z = 6; P.add(albero);
    agg = S => { gira1.rotation.z = S.corpi.d1.th; gira2.rotation.z = S.corpi.d2.th; gira2.position.z = 3 + S.corpi.d2.quota * 10; };
  } else {
    const h = Math.max(0.5, 1.4 * Math.max(g.r1, g.r2)) * k, corpo = vert(cilindro(ctx, Math.max(1.5, 0.16 * h), h, '#ffb3c7'));
    corpo.position.z = h / 2; gira1.add(corpo);
    const testa = new THREE.Mesh(new THREE.SphereGeometry(Math.max(1.2, 0.12 * h), 18, 12), ctx.mat('#ffd7b0', { r: 0.6 })); testa.position.z = h * 1.08; gira1.add(testa);
    const braccia = [0, 1].map(() => { const a = asta(ctx, '#ffb3c7', 0.5); P.add(a); return a; });
    const pesi = [0, 1].map(() => { const s = new THREE.Mesh(new THREE.SphereGeometry(Math.max(1, 0.06 * k), 16, 10), ctx.mat(C.metallo, { r: 0.3, m: 0.7 })); P.add(s); return s; });
    agg = S => {
      const p = S.corpi.pattinatrice; gira1.rotation.z = p.th;
      [0, 1].forEach(i => { const a = p.th + i * Math.PI, x = p.r * k * Math.cos(a), y = p.r * k * Math.sin(a); pesi[i].position.set(x, y, h * 0.75); braccia[i].tra(V(0, 0, h * 0.78), V(x, y, h * 0.75)); });
    };
  }
  const vett = vettori3d(ctx, P, k, 100);
  return { root, size: [M.w, M.h], dir: sopra(V), moto, aggiorna(S, opz) { agg(S); vett(S, opz); } };
}

// ================================================================ ORBITE
function orbita(ctx, moto, d) {
  const { THREE, V, C } = ctx, g = moto.geo, M = misura(ctx, moto, d, 'orbita'), k = M.k;
  const [root, S0] = radice(ctx, M), fuga = g.tipo === 'fuga', P = fuga ? S0 : piatto(ctx, S0);
  const pianeta = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.8, g.R * k), 48, 32), ctx.mat('#4a90d9', { r: 0.7 }));
  P.add(pianeta);
  const sat = new THREE.Mesh(new THREE.SphereGeometry(1.1, 18, 12), ctx.mat('#ffcc80', { r: 0.4, m: 0.2 }));
  P.add(sat);
  let traccia = null;
  if (fuga) P.add(linea(ctx, [[0, 0], [0, g.rTop]], k, C.ink2, true));
  else {
    traccia = linea(ctx, g.traccia, k, C.ink2); P.add(traccia);
    for (const a of g.aree) {
      const sh = new THREE.Shape(a.pts.map(p => new THREE.Vector2(p[0] * k, p[1] * k)));
      const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), new THREE.MeshBasicMaterial({ color: '#eb6834', transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }));
      m.userData.noFit = true; P.add(m);
    }
  }
  const vett = vettori3d(ctx, P, k, 100);
  return {
    root, size: [M.w, M.h], dir: fuga ? undefined : sopra(V), moto,
    aggiorna(S, opz) { const c = S.corpi.satellite.centro; sat.position.set(c[0] * k, c[1] * k, 0); if (traccia) traccia.visible = opz.traiettoria !== false; vett(S, opz); },
  };
}

export const SCENE3D_B = { oscillatore, atwood, blocchi_contatto: blocchi, circolare, giro_della_morte: giro, curva_sopraelevata: curva, urti, rotazione_asse, momento_angolare, orbita };

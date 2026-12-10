// ============ CIRCUITI DEL TUTOR: LA SCHEDA IN 3D ("stile KiCad") ============
// La scheda nasce dallo schema 2D, con le stesse posizioni: un passo della griglia vale 1,27 mm, come in KiCad.
// - le piste seguono i fili dello schema; dove due fili si incrociano, uno passa sul lato di sotto (con due fori metallizzati);
// - i componenti sono forme semplici generate qui, niente modelli esterni: resistori con le bande del loro valore,
//   condensatori ceramici ed elettrolitici, induttori, diodi, LED che si accendono, transistor TO-92, integrati,
//   morsetti a vite per i generatori, pulsanti, deviatori per gli ingressi delle reti logiche;
// - non è lo sbroglio vero di un circuito stampato: serve a vedere com'è fatto il circuito montato.
// Three.js (static/vendor/three) si carica solo insieme a questo modulo, quando apri la vista 3D.
import * as THREE from 'three';
import { createStage } from './view3d.js';
import { LED_COL, fmtSI, TYPES } from './circuit.js';
import { I, esc } from './util.js';

const MM = 1.27, TH = 1.6;   // passo della griglia (mm) e spessore della scheda
const isLogic = t => !!(TYPES[t]?.gate || TYPES[t]?.logic);

// ---------------------------------------------------------------- materiali e forme condivisi (non si liberano mai)
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0, ...o });
const MAT = {
  mask: std(0x145a30, { roughness: 0.42 }),            // solder mask verde
  edge: std(0xc9bb8c, { roughness: 0.85 }),            // vetronite, sul bordo
  copper: std(0x2f8a4b, { roughness: 0.36 }),          // rame sotto il solder mask: un verde più chiaro
  gold: std(0xd6b05a, { roughness: 0.26, metalness: 0.95 }),
  hole: std(0x0f1113, { roughness: 0.95 }),
  silk: new THREE.MeshBasicMaterial({ color: 0xf0f0ea }),
  tin: std(0xc9cdd3, { roughness: 0.26, metalness: 0.9 }),
  black: std(0x1c1d20, { roughness: 0.55 }),
  gloss: std(0x232427, { roughness: 0.22 }),
  res: std(0xd9c196, { roughness: 0.55 }),
  ind: std(0x7fb98d, { roughness: 0.5 }),
  ceramic: std(0xd2862c, { roughness: 0.42 }),
  elco: std(0x223f7a, { roughness: 0.32 }),
  elcoTop: std(0xb8bdc5, { roughness: 0.28, metalness: 0.85 }),
  stripe: std(0xd9dde3, { roughness: 0.4 }),
  termGreen: std(0x2e8b4c, { roughness: 0.55 }),
  termBlue: std(0x2a5fc4, { roughness: 0.55 }),
  screw: std(0xc4c8ce, { roughness: 0.3, metalness: 0.9 }),
  red: std(0xd8392e, { roughness: 0.4 }),
  slider: std(0x2457c5, { roughness: 0.45 }),
  white: std(0xededed, { roughness: 0.55 }),
  grey: std(0x9097a0, { roughness: 0.45 }),
  sel: new THREE.LineBasicMaterial({ color: 0x30d158 }),
};
const BAND = [0x1b1b1b, 0x6e3b16, 0xd2241a, 0xef7316, 0xf2cf1d, 0x2c9b46, 0x2558d6, 0x8b3fc4, 0x8a8a8a, 0xf4f4f4];
const bandMats = new Map();
const bandMat = hex => { if (!bandMats.has(hex)) bandMats.set(hex, std(hex, { roughness: 0.45 })); return bandMats.get(hex); };
// codice dei colori a 4 bande: due cifre, moltiplicatore, tolleranza (oro). 4,7 kΩ → giallo, viola, rosso, oro
export function colorCode(v) {
  if (!(v > 0)) return null;
  let e = Math.floor(Math.log10(v) + 1e-9) - 1, d = Math.round(v / 10 ** e);
  if (d >= 100) { d = 10; e++; }
  return [BAND[Math.floor(d / 10)], BAND[d % 10], e === -1 ? 0xc9a13b : e === -2 ? 0xc0c4c9 : BAND[Math.max(0, Math.min(9, e))], 0xc9a13b];
}
const GEO = {
  pad: new THREE.CylinderGeometry(0.95, 0.95, 0.05, 24), hole: new THREE.CylinderGeometry(0.42, 0.42, 0.07, 16),
  via: new THREE.CylinderGeometry(0.5, 0.5, 0.05, 16), viaHole: new THREE.CylinderGeometry(0.22, 0.22, 0.07, 12),
  cap: new THREE.CylinderGeometry(0.3, 0.3, 0.04, 14), smd: new THREE.BoxGeometry(1.6, 0.05, 0.62),
  joint: new THREE.SphereGeometry(0.28, 10, 8),
};
const CONDIVISI = new Set([...Object.values(MAT), ...Object.values(GEO)]);   // quello che le schede si riusano: mai da liberare
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };
// un cilindro dal punto a al punto b (reofori)
function rod(a, b, r, mat, seg = 10) {
  const d = b.clone().sub(a), len = d.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, Math.max(len, 0.01), seg), mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  if (len > 1e-6) m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
  return m;
}
// un reoforo piegato che passa per più punti (con un "gomito" tondo a ogni piega)
function lead(g, pts, r = 0.26) {
  for (let i = 1; i < pts.length; i++) g.add(rod(pts[i - 1], pts[i], r, MAT.tin));
  pts.slice(1, -1).forEach(p => { const j = mesh(GEO.joint, MAT.tin, p.x, p.y, p.z); j.scale.setScalar(r / 0.28); g.add(j); });
}
// testo (serigrafia sulla scheda o scritta stampata su un componente): un rettangolo con una texture disegnata su canvas
function textMesh(text, h, color, owner, { bold = true } = {}) {
  const px = 72, font = `${bold ? 700 : 500} ${px}px -apple-system, "SF Pro Text", "Helvetica Neue", Arial, sans-serif`;
  const c = document.createElement('canvas'), g0 = c.getContext('2d');
  g0.font = font;
  c.width = Math.ceil(g0.measureText(text).width) + 20; c.height = px + 24;
  const g = c.getContext('2d');
  g.font = font; g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(text, 10, c.height / 2 + 3);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(h * c.width / c.height, h), mat);
  owner.push(tex, mat, m.geometry);
  return m;
}
// alone luminoso dei LED accesi (sprite con un gradiente radiale, sommato alla luce)
let glowTex = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c); glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

// ---------------------------------------------------------------- la scheda di un circuito
// L è l'impaginazione dello schema 2D (circuit.layout): posizioni, orientamenti, piedini, fili, simboli di massa
function buildBoard(L, sim, st) {
  const root = new THREE.Group(), own = [], updates = [], parts = new Map(), padsAt = new Set();
  const W = L.W, gx = x => x * MM, gz = y => y * MM;
  // ---- piste: i fili dello schema; quelli che incrociano un altro filo passano sotto la scheda
  const segs = [];
  L.nets.forEach(n => n.segs.forEach(([a, b]) => segs.push({ n: n.k, a, b, bottom: false })));
  for (let q = 0; q < W * L.H; q++) {
    if (!L.R.crossed[q]) continue;
    const x = q % W, y = (q / W) | 0, owner = L.R.own[q];
    for (const s of segs) {
      if (s.n === owner) continue;
      const inX = s.a[1] === y && s.b[1] === y && Math.min(s.a[0], s.b[0]) < x && x < Math.max(s.a[0], s.b[0]);
      const inY = s.a[0] === x && s.b[0] === x && Math.min(s.a[1], s.b[1]) < y && y < Math.max(s.a[1], s.b[1]);
      if (inX || inY) s.bottom = true;
    }
  }
  const tracks = new THREE.Group(); root.add(tracks);
  const trackOf = (a, b, bottom, w = 0.6) => {
    const y = bottom ? -TH - 0.025 : 0.025, d = b.clone().sub(a), len = d.length();
    if (len < 1e-6) return;
    const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.04, w), MAT.copper);
    m.position.set((a.x + b.x) / 2, y, (a.z + b.z) / 2); m.rotation.y = -Math.atan2(d.z, d.x);
    own.push(m.geometry); tracks.add(m);
    for (const p of [a, b]) tracks.add(mesh(GEO.cap, MAT.copper, p.x, y, p.z));
  };
  const viaAt = p => { tracks.add(mesh(GEO.via, MAT.gold, p.x, 0.03, p.z), mesh(GEO.viaHole, MAT.hole, p.x, 0.05, p.z), mesh(GEO.via, MAT.gold, p.x, -TH - 0.03, p.z)); };
  // ---- componenti, ognuno nel suo sistema di riferimento (quello del simbolo nello schema), poi ruotato al suo posto
  for (const it of L.items) {
    const grp = new THREE.Group(), body = new THREE.Group(), txt = new THREE.Group();
    grp.position.set(gx(it.gx), 0, gz(it.gy));
    grp.rotation.y = -it.o[0] * Math.PI / 180;
    body.scale.x = it.o[1] ? -1 : 1;
    grp.add(body, txt);
    grp.userData.uid = it.uid;
    const flipX = x => (it.o[1] ? -x : x);
    const ctx = {
      it, body, own, updates, sim, st,
      lp: (x, y, h = 0) => V(x * MM, h, y * MM),     // punto locale (in passi di griglia) a un'altezza in mm
      pad: (x, y) => { body.add(mesh(GEO.pad, MAT.gold, x * MM, 0.03, y * MM), mesh(GEO.hole, MAT.hole, x * MM, 0.045, y * MM), mesh(GEO.pad, MAT.gold, x * MM, -TH - 0.03, y * MM)); },
      smd: (x, y, rot = 0) => { const m = mesh(GEO.smd, MAT.gold, x * MM, 0.03, y * MM); m.rotation.y = rot; body.add(m); },
      // un breve tratto di pista dalla piazzola del componente al punto dove arriva il filo dello schema
      stub: (from, to) => {
        const a = V(from[0] * MM, 0, from[1] * MM), c = V(to[0] * MM, 0, from[1] * MM), b = V(to[0] * MM, 0, to[1] * MM);
        const loc = new THREE.Group(); body.add(loc);
        const seg = (p, q) => {
          const d = q.clone().sub(p), len = d.length(); if (len < 1e-6) return;
          const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.04, 0.6), MAT.copper);
          m.position.set((p.x + q.x) / 2, 0.025, (p.z + q.z) / 2); m.rotation.y = -Math.atan2(d.z, d.x);
          own.push(m.geometry); loc.add(m); loc.add(mesh(GEO.cap, MAT.copper, q.x, 0.025, q.z));
        };
        seg(a, c); seg(c, b);
      },
      text: (s, x, y, h, color = '#f0f0ea', yy = 0.06, o = {}) => {
        const m = textMesh(s, h, color, own, o);
        m.rotation.x = -Math.PI / 2; m.position.set(flipX(x) * MM, yy, y * MM);
        txt.add(m); return m;
      },
    };
    (BUILD[it.tipo] || BUILD.gate)(ctx);
    root.add(grp);
    parts.set(it.uid, grp);
    // dove il piedino dello schema è proprio una piazzola a foro passante, una pista sotto la scheda non ha bisogno di un foro
    const tht = ['R', 'C', 'L', 'D', 'LED', 'SW', 'V', 'I', 'GND'].includes(it.tipo) ? it.P : it.tipo === 'OP' ? it.P.slice(0, 2) : [];
    tht.forEach(([x, y]) => padsAt.add(x + ',' + y));
  }
  // ---- piste (dopo i componenti: servono le piazzole per decidere dove mettere i fori metallizzati)
  for (const s of segs) {
    const a = V(gx(s.a[0]), 0, gz(s.a[1])), b = V(gx(s.b[0]), 0, gz(s.b[1]));
    trackOf(a, b, s.bottom);
    if (s.bottom) [s.a, s.b].forEach(([x, y], i) => { if (!padsAt.has(x + ',' + y)) viaAt(i ? b : a); });
  }
  // ---- punti di prova: massa e nodi indicati con il nome (collegamenti che lo schema non riusciva a tracciare)
  const testPoint = (x, y, name) => {
    const p = V(gx(x), 0, gz(y));
    root.add(mesh(GEO.pad, MAT.gold, p.x, 0.03, p.z), mesh(GEO.hole, MAT.hole, p.x, 0.045, p.z));
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.16, 8, 20, Math.PI), MAT.tin);
    loop.position.set(p.x, 0, p.z); own.push(loop.geometry); root.add(loop);
    const t = textMesh(name, 1.5, '#f0f0ea', own); t.rotation.x = -Math.PI / 2; t.position.set(p.x, 0.06, p.z + 2.2); root.add(t);
  };
  L.gsym.forEach(([x, y]) => testPoint(x, y, 'GND'));
  L.tags.forEach(t => testPoint(t.x, t.y, t.text));
  // ---- serigrafia: i nomi dei componenti dove li mette lo schema (pixel dello schema → mm), un po' più lontani dal
  // componente perché in 3D i corpi sono più alti e coprirebbero le scritte che stanno dietro
  for (const l of L.labels) {
    const m = textMesh(l.lines.map(([t]) => t).join('  '), 1.6, '#f0f0ea', own);
    m.rotation.x = -Math.PI / 2;
    const lw = Math.max(...l.lines.map(([t, b]) => String(t).length * (b ? 6.7 : 6.1) + 2));
    let x = (l.x + lw / 2) * MM / 10, z = (l.y + l.lines.length * 6) * MM / 10;   // centro dell'etichetta dello schema
    const dx = x - l.it.gx * MM, dz = z - l.it.gy * MM, len = Math.hypot(dx, dz) || 1;
    x += dx / len * 1.4; z += dz / len * 1.4;
    m.position.set(x, 0.06, z);
    root.add(m);
  }
  // ---- la scheda: un rettangolo arrotondato attorno a tutto, con i fori di fissaggio agli angoli
  const box = new THREE.Box3().setFromObject(root);
  const pad = 3.2, x0 = box.min.x - pad, x1 = box.max.x + pad, z0 = box.min.z - pad, z1 = box.max.z + pad;
  const w = Math.max(x1 - x0, 24), d = Math.max(z1 - z0, 18), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const shape = new THREE.Shape(), r = 2.4, hx = w / 2, hz = d / 2;
  shape.moveTo(-hx + r, -hz); shape.lineTo(hx - r, -hz); shape.quadraticCurveTo(hx, -hz, hx, -hz + r); shape.lineTo(hx, hz - r);
  shape.quadraticCurveTo(hx, hz, hx - r, hz); shape.lineTo(-hx + r, hz); shape.quadraticCurveTo(-hx, hz, -hx, hz - r);
  shape.lineTo(-hx, -hz + r); shape.quadraticCurveTo(-hx, -hz, -hx + r, -hz);
  if (w > 40 && d > 30) for (const [a, b] of [[-hx + 3, -hz + 3], [hx - 3, -hz + 3], [hx - 3, hz - 3], [-hx + 3, hz - 3]]) {
    const h = new THREE.Path(); h.absarc(a, b, 1.4, 0, Math.PI * 2, true); shape.holes.push(h);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: TH, bevelEnabled: false, curveSegments: 12 });
  geo.rotateX(Math.PI / 2);   // spessore verso il basso: la faccia di sopra sta a y = 0
  own.push(geo);
  const board = new THREE.Mesh(geo, [MAT.mask, MAT.edge]);
  board.position.set(cx, 0, cz);
  root.add(board);
  root.position.set(-cx, 0, -cz);   // la scheda al centro della scena
  return { root, own, updates, parts, size: [w, d] };
}

// ---------------------------------------------------------------- i componenti (coordinate locali del simbolo, in mm)
const BUILD = {
  R(c) { axial(c, { L: 6.3, r: 1.2, mat: MAT.res, bands: colorCode(c.it.val) }); },
  L(c) { axial(c, { L: 6.6, r: 1.25, mat: MAT.ind, bands: colorCode(c.it.val * 1e6) }); },     // codice dei colori in µH
  D(c) { axial(c, { L: 4.2, r: 1.0, mat: MAT.gloss, cathode: true }); },
  C(c) { (c.it.opts.pol || c.it.val >= 1e-6) ? elco(c) : ceramic(c); },
  LED(c) { led(c, LED_COL[c.it.opts.colore] || LED_COL.rosso, 2.5, () => { const i = c.sim?.pins.get(c.it.id)?.[0]; return i != null && i > 1e-4; }); },
  SW(c) { tact(c); },
  V(c) { terminal(c, MAT.termGreen, ['+', '−']); },
  I(c) { terminal(c, MAT.termBlue, ['→', '']); },
  Q(c) { to92(c, c.it.valore || c.it.opts.modello.toUpperCase()); },
  M(c) { /^(IR|STP|IRL)/i.test(c.it.valore || '') ? to220(c, c.it.valore) : to92(c, c.it.valore || '2N7000'); },
  OP(c) { dip8(c, c.it.valore || 'LM741'); },
  GND(c) { c.pad(0, 0); c.body.add(rod(c.lp(-0.4, 0, 0), c.lp(-0.4, 0, 1.6), 0.16, MAT.tin)); c.text('GND', 0, 1.6, 1.4); },
  IN(c) { if (!isAnalog(c)) { slide(c); c.text(c.it.id, -5.4, 0, 2.3); } else { probe(c, -1); c.text(c.it.id, -2.6, 0, 1.7); } },
  OUT(c) {
    if (!isAnalog(c)) { led(c, LED_COL.verde, 1.5, () => c.sim?.logic?.val.get(c.it.id) === 1, true); c.text(c.it.id, 4.8, 0, 2.3); }
    else { probe(c, 1); c.text(c.it.id, 2.8, 0, 1.7); }
  },
  gate(c) { gateChip(c); },
};
const isAnalog = c => !c.sim?.logic;

// componenti assiali tra i due piedini (-3, 0) e (3, 0): corpo sollevato, reofori piegati verso i fori
function axial(c, { L, r, mat, bands = null, cathode = false }) {
  c.pad(-3, 0); c.pad(3, 0);
  const H = r + 0.5, g = c.body, half = 3 * MM;
  const bodyM = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.2, L - 2 * r), 6, 20), mat);
  bodyM.rotation.z = Math.PI / 2; bodyM.position.y = H; c.own.push(bodyM.geometry); g.add(bodyM);
  const ring = (t, m, wdt = 0.55) => { const b = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.035, r * 1.035, wdt, 20), m); b.rotation.z = Math.PI / 2; b.position.set(-L / 2 + t * L, H, 0); c.own.push(b.geometry); g.add(b); };
  if (bands) [0.24, 0.37, 0.5, 0.78].forEach((t, i) => ring(t, bandMat(bands[i])));
  if (cathode) ring(0.82, MAT.grey, 0.7);
  for (const s of [-1, 1]) lead(g, [V(s * (L / 2 - 0.4), H, 0), V(s * half, H, 0), V(s * half, -0.3, 0)]);
}

function ceramic(c) {
  c.pad(-3, 0); c.pad(3, 0);
  const g = c.body, disc = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 1.3, 28), MAT.ceramic);
  disc.rotation.x = Math.PI / 2; disc.position.y = 4.6; c.own.push(disc.geometry); g.add(disc);
  for (const s of [-1, 1]) lead(g, [V(s * 1.27, 2.6, 0), V(s * 1.27, 1.4, 0), V(s * 3 * MM, 0.4, 0), V(s * 3 * MM, -0.3, 0)], 0.22);
}

function elco(c) {
  c.pad(-3, 0); c.pad(3, 0);
  const g = c.body, f = Math.log10(Math.max(c.it.val, 1e-7) / 1e-6);
  const rr = Math.max(2.4, Math.min(4.2, 2.6 + 0.55 * f)), hh = 2.3 * rr + 1.2, y0 = 0.9;
  const can = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, hh, 32), MAT.elco);
  can.position.y = y0 + hh / 2; c.own.push(can.geometry); g.add(can);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.92, rr * 0.92, 0.12, 32), MAT.elcoTop);
  top.position.y = y0 + hh + 0.02; c.own.push(top.geometry); g.add(top);
  // fascia chiara sul lato del − (il secondo nodo) e la croce della valvola di sfogo sul coperchio
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(rr * 1.01, rr * 1.01, hh * 0.98, 24, 1, true, Math.PI / 2 - 0.45, 0.9), MAT.stripe);
  stripe.position.y = y0 + hh / 2; c.own.push(stripe.geometry); g.add(stripe);
  for (const a of [0, Math.PI / 2]) { const k = new THREE.Mesh(new THREE.BoxGeometry(rr * 1.4, 0.06, 0.18), MAT.black); k.position.y = y0 + hh + 0.09; k.rotation.y = a; c.own.push(k.geometry); g.add(k); }
  for (const s of [-1, 1]) lead(g, [V(s * 1.25, y0, 0), V(s * 3 * MM, 0.35, 0), V(s * 3 * MM, -0.3, 0)], 0.24);
}

// LED: corpo trasparente colorato; acceso brilla e ha un alone. small = LED da 3 mm delle uscite logiche
function led(c, color, r, isOn, small = false) {
  const g = c.body;
  let ax, cx2, cx = 0;
  if (small) { cx = 2; ax = 1; cx2 = 3; c.pad(1, 0); c.pad(3, 0); c.stub([1, 0], [0, 0]); }
  else { ax = -3; cx2 = 3; c.pad(-3, 0); c.pad(3, 0); }
  const col = new THREE.Color(color), x = cx * MM, y0 = small ? 1.6 : 2.6, bh = small ? 3.2 : 4.6;
  const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.18, transparent: true, opacity: 0.78, emissive: col, emissiveIntensity: 0.06 });
  c.own.push(mat);
  const flange = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.15, r * 1.15, 0.9, 28), mat);
  flange.position.set(x, y0 + 0.45, 0);
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, bh, 28), mat);
  cyl.position.set(x, y0 + 0.9 + bh / 2, 0);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), mat);
  dome.position.set(x, y0 + 0.9 + bh, 0);
  [flange, cyl, dome].forEach(m => { c.own.push(m.geometry); g.add(m); });
  for (const [px, lx] of [[ax, -0.25], [cx2, 0.25]]) lead(g, [V(x + lx * MM * (small ? 1 : 1.0), y0, 0), V(px * MM, 0.4, 0), V(px * MM, -0.3, 0)], 0.22);
  const sm = new THREE.SpriteMaterial({ map: glowTexture(), color: col, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
  c.own.push(sm);
  const glow = new THREE.Sprite(sm);
  glow.position.set(x, y0 + bh * 0.75, 0); glow.scale.setScalar(small ? 9 : 14);
  g.add(glow);
  c.updates.push(sim => {
    c.sim = sim;
    const on = !!isOn();
    mat.emissiveIntensity = on ? 1.4 : 0.06; mat.opacity = on ? 0.92 : 0.78; glow.visible = on;
  });
}

// pulsante 6x6 mm: chiuso = tasto premuto
function tact(c) {
  c.pad(-3, 0); c.pad(3, 0);
  const g = c.body, base = new THREE.Mesh(new THREE.BoxGeometry(6, 3.4, 6), MAT.black);
  base.position.y = 1.7 + 0.2; c.own.push(base.geometry); g.add(base);
  const capM = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 1.6, 24), MAT.red);
  c.own.push(capM.geometry); g.add(capM);
  for (const s of [-1, 1]) lead(g, [V(s * 2.9, 0.4, 0), V(s * 3 * MM, 0.2, 0), V(s * 3 * MM, -0.3, 0)], 0.2);
  c.updates.push((sim, st) => {
    const closed = st?.sw && c.it.id in st.sw ? st.sw[c.it.id] : !!c.it.opts.chiuso;
    capM.position.y = 3.6 + (closed ? 0.35 : 1.0);
  });
}

// morsetto a vite a due poli (generatori): + e − scritti accanto, il valore sotto
function terminal(c, mat, marks) {
  c.pad(-3, 0); c.pad(3, 0);
  const g = c.body, w = 3 * MM * 2 + 4.6, h = 8.6, dd = 7.4;
  const blk = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), mat);
  blk.position.set(0, h / 2 + 0.1, 0.9); c.own.push(blk.geometry); g.add(blk);
  for (const s of [-1, 1]) {
    const head = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.55, 0.5, 24), MAT.screw);
    head.position.set(s * 3 * MM, h + 0.35, 1.6); c.own.push(head.geometry); g.add(head);
    const slot = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 0.42), MAT.black);
    slot.position.set(s * 3 * MM, h + 0.62, 1.6); slot.rotation.y = 0.6; c.own.push(slot.geometry); g.add(slot);
    const entry = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.6, 0.2), MAT.black);
    entry.position.set(s * 3 * MM, 3.2, 0.9 + dd / 2 + 0.05); c.own.push(entry.geometry); g.add(entry);
  }
  if (marks[0]) c.text(marks[0], -3, -2.4, 2.2);
  if (marks[1]) c.text(marks[1], 3, -2.4, 2.2);
  c.text(fmtSI(c.it.val, TYPES[c.it.tipo].unit), 0, 6.4, 1.7);
}

// transistor TO-92: tre piazzole in fila sotto il corpo, piste corte fino ai punti dello schema
function to92(c, name) {
  const g = c.body, pins = c.it.sym.pins, fp = pins.map(([, y]) => [-1, Math.sign(y) * 2]);
  fp.forEach(([x, y], i) => { c.pad(x, y); c.stub([x, y], pins[i]); });
  const s = new THREE.Shape(), a0 = Math.atan2(-1.0, 2.05);
  s.moveTo(-2.05, -1.0); s.lineTo(2.05, -1.0); s.absarc(0, 0, Math.hypot(2.05, 1.0), a0, Math.PI - a0, false); s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 4.6, bevelEnabled: false, curveSegments: 18 });
  geo.rotateX(-Math.PI / 2);   // estrusione verso l'alto; la faccia piatta guarda verso +x dopo la rotazione qui sotto
  geo.rotateY(Math.PI / 2);
  c.own.push(geo);
  const bodyM = new THREE.Mesh(geo, MAT.black);
  bodyM.position.set(-1 * MM, 3.0, 0); g.add(bodyM);
  fp.forEach(([x, y]) => lead(g, [V(x * MM, 3.0, y * MM * 0.55), V(x * MM, 1.2, y * MM), V(x * MM, -0.3, y * MM)], 0.2));
  const t = c.text(name, -1 + 1.25 / MM, 0, 1.05, '#9aa0a8', 0.01, { bold: false });
  t.rotation.set(0, Math.PI / 2 * (c.it.o[1] ? -1 : 1), 0);
  t.position.set((c.it.o[1] ? -1 : 1) * (-1 * MM + 1.02), 5.3, 0);
}

function to220(c, name) {
  const g = c.body, pins = c.it.sym.pins, fp = pins.map(([, y]) => [-1, Math.sign(y) * 2]);
  fp.forEach(([x, y], i) => { c.pad(x, y); c.stub([x, y], pins[i]); });
  const bodyM = new THREE.Mesh(new THREE.BoxGeometry(4.5, 9, 10), MAT.black);
  bodyM.position.set(-1 * MM - 0.4, 5.6, 0); c.own.push(bodyM.geometry); g.add(bodyM);
  const tab = new THREE.Mesh(new THREE.BoxGeometry(1.3, 6.2, 10), MAT.screw);
  tab.position.set(-1 * MM - 3.2, 13.1, 0); c.own.push(tab.geometry); g.add(tab);
  fp.forEach(([x, y]) => lead(g, [V(x * MM, 1.2, y * MM), V(x * MM, -0.3, y * MM)], 0.3));
  const t = c.text(name, -1, 0, 1.3, '#9aa0a8', 0.01, { bold: false });
  t.rotation.set(0, Math.PI / 2 * (c.it.o[1] ? -1 : 1), 0);
  t.position.set((c.it.o[1] ? -1 : 1) * (-1 * MM + 1.86), 6.5, 0);
}

// operazionale in DIP-8: gli ingressi − e + coincidono con i piedini 2 e 3, l'uscita (piedino 6) ha una pista corta
function dip8(c, name) {
  const g = c.body, P = [[-3, -3], [-3, -1], [-3, 1], [-3, 3], [3, 3], [3, 1], [3, -1], [3, -3]];
  P.forEach(([x, y]) => c.pad(x, y));
  c.stub([3, 1], [3, 0]);
  const bodyM = new THREE.Mesh(new THREE.BoxGeometry(6.35, 3.3, 9.6), MAT.black);
  bodyM.position.y = 0.6 + 1.65; c.own.push(bodyM.geometry); g.add(bodyM);
  const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.05, 16), MAT.grey);
  dot.position.set(-2, 3.93, -3.6); c.own.push(dot.geometry); g.add(dot);
  P.forEach(([x, y]) => { const s = Math.sign(x); lead(g, [V(s * 3.2, 1.6, y * MM), V(s * 3 * MM, 1.2, y * MM), V(s * 3 * MM, -0.3, y * MM)], 0.24); });
  c.text(name, 0, 0, 1.4, '#c3c7cd', 3.95, { bold: false }).rotation.z = Math.PI / 2;
}

// porta logica: un piccolo integrato a montaggio superficiale (una porta per chip, come i 74LVC1G…)
const PART = { AND: '1G08', OR: '1G32', NAND: '1G00', NOR: '1G02', XOR: '1G86', NOT: '1G04' };
function gateChip(c) {
  const g = c.body, pins = c.it.sym.pins, n = pins.length - 1, big = n > 2;
  const side = big ? [-3, -2, -1, 0, 1, 2, 3] : [-1.5, -0.5, 0.5, 1.5], px = big ? 2.6 : 2.15;
  // gli ingressi (dall'alto in basso) vanno su piedini distribuiti in modo uniforme sul lato sinistro, l'uscita al centro a destra
  const ins = pins.slice(0, -1).map(([, y], i) => [i, y]).sort((a, b) => a[1] - b[1]), S = side.length;
  side.forEach(z => { c.smd(-px, z); c.smd(px, z); });
  ins.forEach(([i], k) => c.stub([-px, side[n > 1 ? Math.round(k * (S - 1) / (n - 1)) : Math.floor(S / 2)]], pins[i]));
  c.stub([px, side[Math.floor(S / 2)]], pins[n]);
  const len = (side.length - 1) * MM + 1.6, bodyM = new THREE.Mesh(new THREE.BoxGeometry(3.9, 1.5, len), MAT.black);
  bodyM.position.y = 0.95; c.own.push(bodyM.geometry); g.add(bodyM);
  side.forEach(z => [-1, 1].forEach(s => lead(g, [V(s * 1.95, 0.9, z * MM), V(s * (px * MM - 0.5), 0.9, z * MM), V(s * (px * MM - 0.2), 0.08, z * MM)], 0.16)));
  const base = c.it.tipo, part = big ? ({ AND: '74HC21', NAND: '74HC20', OR: '74HC4072', NOR: '74HC4002' }[base] || '74HC') : `74LVC${PART[base] || ''}`;
  c.text(part, 0, 0, 0.95, '#c3c7cd', 1.72, { bold: false }).rotation.z = Math.PI / 2;
}

// ingresso di una rete logica: un deviatore a slitta; la levetta sta dalla parte del livello scelto
function slide(c) {
  const g = c.body;
  [[-2.4, -2], [-2.4, 0], [-2.4, 2]].forEach(([x, y]) => c.pad(x, y));
  c.stub([-2.4, 0], [0, 0]);
  const bodyM = new THREE.Mesh(new THREE.BoxGeometry(3.6, 3.4, 8.6), MAT.slider);
  bodyM.position.set(-2.4 * MM, 1.9, 0); c.own.push(bodyM.geometry); g.add(bodyM);
  const knob = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 2.2), MAT.white);
  c.own.push(knob.geometry); g.add(knob);
  c.text('1', -4.6, -2.4, 1.3); c.text('0', -4.6, 2.4, 1.3);
  c.updates.push((sim, st) => {
    const v = sim?.logic?.val.get(c.it.id) ?? c.it.val;
    knob.position.set(-2.4 * MM, 4.1, v ? -1.8 : 1.8);
  });
}

// punto di prova (nodi da osservare nei circuiti): una piazzola con un anello di filo
function probe(c, side) {
  const g = c.body;
  c.pad(side, 0); c.stub([side, 0], [0, 0]);
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.16, 8, 20, Math.PI), MAT.tin);
  loop.position.set(side * MM, 0, 0); c.own.push(loop.geometry); g.add(loop);
}


// ---------------------------------------------------------------- il visualizzatore
// host: l'elemento che lo contiene. onPick(uid): un componente toccato; onToggle(uid): un interruttore o un ingresso toccato.
// La vista (camera, pulsanti, inquadratura, PNG) è quella comune dei laboratori (view3d.js)
export function createViewer(host, { onPick = () => {}, onToggle = () => {} } = {}) {
  let board = null, sel = null, selBox = null, lastSim = null;
  const partAt = ev => {
    if (!board) return null;
    const hit = stage.hits(ev, [...board.parts.values()]).find(h => h.object.visible && !(h.object instanceof THREE.Sprite));
    let o = hit?.object;
    while (o && !o.userData.uid) o = o.parent;
    return o ? o.userData.uid : null;
  };
  const clear = () => {
    if (!board) return;
    stage.clearContent();
    board.own.forEach(x => x.dispose?.());
    board = null;
    if (selBox) { stage.scene.remove(selBox); selBox.geometry.dispose(); selBox = null; }
  };
  const stage = createStage(host, {
    // togliendo la scheda si liberano tutte le geometrie, i materiali e le texture, tranne quelli condivisi (L8): i reofori
    // creano una geometria nuova a ogni scheda, e senza questo la memoria della scheda grafica cresce a ogni circuito
    libera: r => !(r === glowTex || CONDIVISI.has(r) || [...bandMats.values()].includes(r)),
    // toccare un componente (senza trascinare): seleziona, oppure apre/chiude interruttori e ingressi
    onClick(e) {
      const uid = partAt(e), it = uid && board.items.get(uid);
      if (it && (it.tipo === 'SW' || (it.tipo === 'IN' && lastSim?.logic))) return onToggle(uid);
      onPick(uid);
    },
    onHover(e) {
      const uid = partAt(e), it = uid && board?.items.get(uid);
      stage.renderer.domElement.style.cursor = it ? 'pointer' : '';
      if (!it) return stage.tip('');
      const v = it.tipo in TYPES && TYPES[it.tipo].unit ? fmtSI(it.val, TYPES[it.tipo].unit) : (it.valore || '');
      stage.tip(`<b>${esc(it.id)}</b>${v ? ' · ' + esc(v) : ''}`, e);
    },
    onDispose: () => clear(),
  });
  if (stage.failed) return { el: stage.el, show() {}, update() {}, select() {}, exportPNG: async () => { throw new Error('vista 3D non disponibile'); }, dispose() { stage.dispose(); } };

  const api = {
    el: stage.el, camera: stage.camera, controls: stage.controls, renderer: stage.renderer,
    get selected() { return sel; },
    get parts() { return board?.parts || new Map(); },
    // un circuito (con lo schema già impaginato) sulla scheda; la vista si inquadra da sola la prima volta
    show(spec, L, sim, st) {
      clear();
      board = buildBoard(L, sim, st);
      board.items = new Map(L.items.map(it => [it.uid, it]));
      api.update(sim, st);
      // inquadratura: tutta la scheda, guardata dall'alto e un po' di lato
      stage.setContent(board.root, { size: board.size, dir: new THREE.Vector3(0.18, 0.78, 0.72) });
      sel = null;
    },
    // interruttori, ingressi e LED seguono lo stato del circuito (quello dello schema 2D)
    update(sim, st) {
      lastSim = sim;
      board?.updates.forEach(f => f(sim, st));
      stage.loop();
    },
    // il componente scelto (nello schema o qui) ha un riquadro verde attorno
    select(uid) {
      sel = uid && board?.parts.has(uid) ? uid : null;
      if (selBox) { stage.scene.remove(selBox); selBox.geometry.dispose(); selBox = null; }
      if (sel) {
        const b = new THREE.Box3().setFromObject(board.parts.get(sel)).expandByScalar(0.6);
        selBox = new THREE.Box3Helper(b, 0x30d158);
        stage.scene.add(selBox);
      }
      stage.loop();
    },
    exportPNG: () => stage.exportPNG(),
    dispose: () => stage.dispose(),
    get alive() { return stage.alive; },
  };
  stage.el._v3 = api;
  return api;
}

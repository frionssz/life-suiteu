// ============ MOLECOLE DEL TUTOR: IL MODELLO 3D ============
// Le posizioni degli atomi le calcola l'app (molgeom.js: VSEPR, lunghezze misurate, campo di forze); qui diventano un
// modello da girare con il mouse o con le dita, nella stessa vista 3D del Laboratorio circuiti (view3d.js):
// - tre modelli: sfere e bastoncini (con i legami doppi, tripli e quelli "medi" della risonanza o dell'anello aromatico,
//   disegnati pieno + tratteggiato), spazio pieno (raggi di van der Waals; per gli ioni il raggio ionico) e bastoncini;
// - a richiesta: gli angoli di legame con il loro valore, la polarità (dipoli dei legami, δ+ e δ−, il momento dipolare
//   della molecola come freccia) e i doppietti liberi degli atomi centrali;
// - i composti ionici come reticolo (cella del salgemma, della fluorite…; con ioni poliatomici una disposizione
//   schematica, con la scritta), oppure ione per ione;
// - toccando un atomo lo si seleziona (anche nel disegno 2D e nella scheda dell'elemento: lo decide chi usa la vista).
// I colori degli atomi sono quelli CPK di Jmol (PubChem), con il carbonio un po' più scuro per leggerlo sul fondo chiaro.
import * as THREE from 'three';
import { createStage } from './view3d.js';
import { esc } from './util.js';
import { fmtNum, fmtCarica } from './chem.js';
import { raggioIonico } from './elements.js';
import { SPERIMENTALI } from './molib.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(...a) || 1; return mul(a, 1 / l); };
const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const ione = (s, q) => s + (Math.abs(q) > 1 ? [...String(Math.abs(q))].map(d => SUP[d]).join('') : '') + (q > 0 ? '⁺' : '⁻');

// ---------------------------------------------------------------- preferenze (uguali per tutte le molecole)
export const MODI = [
  ['sfere', 'Sfere e bastoncini', 'Sfere e bastoncini: si vedono i legami doppi e tripli'],
  ['pieno', 'Spazio pieno', 'Spazio pieno: ogni atomo grande quanto il suo raggio di van der Waals (gli ioni quanto il raggio ionico)'],
  ['bastoncini', 'Bastoncini', 'Bastoncini: solo i legami'],
];
const KEY = 'ls-mol3d';
const DEF = { modo: 'sfere', angoli: true, polarita: false, doppietti: false, reticolo: true };
const pref = (() => { try { const p = JSON.parse(localStorage.getItem(KEY)); return { ...DEF, ...(p && typeof p === 'object' ? p : {}) }; } catch { return { ...DEF }; } })();
if (!MODI.some(([k]) => k === pref.modo)) pref.modo = 'sfere';
const savePref = () => { try { localStorage.setItem(KEY, JSON.stringify(pref)); } catch { } };

// ---------------------------------------------------------------- materiali e forme condivisi (non si liberano mai)
const SPH = new THREE.SphereGeometry(1, 40, 28);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true);
const CYLC = new THREE.CylinderGeometry(1, 1, 1, 14, 1, false);
const CONE = new THREE.ConeGeometry(1, 1, 22);
const mats = new Map();
const COLORE = { C: '#62666d', H: '#f2f3f5' };
export const coloreAtomo = e => COLORE[e.s] || e.cpk || '#ff1493';
const matAtomo = hex => {
  if (!mats.has(hex)) mats.set(hex, new THREE.MeshStandardMaterial({ color: hex, roughness: 0.34, metalness: 0.02 }));
  return mats.get(hex);
};
const MAT = {
  hb: new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.6 }),
  lobo: new THREE.MeshStandardMaterial({ color: 0x9b7cf6, roughness: 0.45, transparent: true, opacity: 0.42, depthWrite: false }),
  punto: new THREE.MeshStandardMaterial({ color: 0x3d2a7a, roughness: 0.5 }),
  arco: new THREE.MeshBasicMaterial({ color: 0x0a8f86, depthTest: false, transparent: true, opacity: 0.95 }),
  mu: new THREE.MeshBasicMaterial({ color: 0xc2185b, depthTest: false, transparent: true, opacity: 0.93 }),
  dip: new THREE.MeshBasicMaterial({ color: 0xe0779f, depthTest: false, transparent: true, opacity: 0.9 }),
  alone: new THREE.MeshBasicMaterial({ color: 0x30b0c7, transparent: true, opacity: 0.34, depthWrite: false }),
  cella: new THREE.LineBasicMaterial({ color: 0x7d8794, transparent: true, opacity: 0.8 }),
};
const Y = V(0, 1, 0), Z = V(0, 0, 1);

// un cilindro da a a b (raggio r)
function cil(a, b, r, mat, geo = CYL) {
  const d = b.clone().sub(a), L = d.length(), m = new THREE.Mesh(geo, mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.scale.set(r, Math.max(L, 1e-4), r);
  if (L > 1e-9) m.quaternion.setFromUnitVectors(Y, d.divideScalar(L));
  return m;
}
// un legame in due colori (metà per atomo), spostato di off
function bastone(g, pa, pb, r, ma, mb, off = null) {
  const a = off ? pa.clone().add(off) : pa, b = off ? pb.clone().add(off) : pb, mid = a.clone().lerp(b, 0.5);
  g.add(cil(a, mid, r, ma), cil(mid, b, r, mb));
}
// un legame tratteggiato (la parte "in più" dei legami medi, i legami a idrogeno)
function tratteggio(g, pa, pb, r, ma, mb = ma, off = null, passo = 0.24) {
  const a = off ? pa.clone().add(off) : pa, b = off ? pb.clone().add(off) : pb, L = a.distanceTo(b), n = Math.max(3, Math.round(L / passo));
  for (let k = 0; k < n; k++) {
    const t0 = (k + 0.2) / n, t1 = (k + 0.8) / n;
    g.add(cil(a.clone().lerp(b, t0), a.clone().lerp(b, t1), r, (t0 + t1) / 2 < 0.5 ? ma : mb, CYLC));
  }
}
// una direzione perpendicolare a u (verso l'alto, se si può)
const perp = u => { const w = Y.clone().addScaledVector(u, -Y.dot(u)); return w.lengthSq() > 1e-6 ? w.normalize() : V(1, 0, 0).addScaledVector(u, -u.x).normalize(); };

// una scritta sempre leggibile (sopra al modello, rivolta verso chi guarda)
function scritta(text, h, own, { color = '#075e58', bg = 'rgba(255,255,255,0.92)' } = {}) {
  const px = 60, font = `700 ${px}px -apple-system, "SF Pro Text", "Helvetica Neue", Arial, sans-serif`;
  const c = document.createElement('canvas'), g0 = c.getContext('2d');
  g0.font = font;
  const H = px + 26;
  c.width = Math.ceil(g0.measureText(text).width) + 40; c.height = H;
  const g = c.getContext('2d');
  if (bg) {
    g.fillStyle = bg; g.beginPath();
    if (g.roundRect) g.roundRect(0, 0, c.width, H, H / 2); else g.rect(0, 0, c.width, H);
    g.fill();
  }
  g.font = font; g.fillStyle = color; g.textBaseline = 'middle'; g.textAlign = 'center';
  g.fillText(text, c.width / 2, H / 2 + 3);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true });
  const s = new THREE.Sprite(mat);
  s.scale.set(h * c.width / H, h, 1); s.renderOrder = 30;
  s.userData.testo = text;
  own.push(tex, mat);
  return s;
}
// una freccia da a a b, con la coda a croce (il "+" del dipolo, come nei libri: ⟼)
function freccia(g, a, b, r, mat) {
  const d = b.clone().sub(a), L = d.length(), u = d.clone().normalize(), head = Math.min(L * 0.32, r * 7);
  const parts = [cil(a, b.clone().addScaledVector(u, -head * 0.9), r, mat, CYLC)];
  const cone = new THREE.Mesh(CONE, mat);
  cone.scale.set(r * 2.7, head, r * 2.7);
  cone.position.copy(b).addScaledVector(u, -head / 2);
  cone.quaternion.setFromUnitVectors(Y, u);
  parts.push(cone);
  const t = a.clone().addScaledVector(u, Math.min(L * 0.16, r * 6)), p1 = perp(u), p2 = u.clone().cross(p1), w = r * 3.6;
  parts.push(cil(t.clone().addScaledVector(p1, -w), t.clone().addScaledVector(p1, w), r * 0.8, mat, CYLC));
  parts.push(cil(t.clone().addScaledVector(p2, -w), t.clone().addScaledVector(p2, w), r * 0.8, mat, CYLC));
  parts.forEach(p => { p.renderOrder = 15; p.userData.noFit = true; g.add(p); });
}

// ---------------------------------------------------------------- orientamento iniziale
// Gli assi principali della molecola: la più lunga in orizzontale, le molecole piane di fronte, quelle con un asse di
// simmetria (NH₃, PCl₅) con l'asse in verticale, quelle "sferiche" (CH₄, SF₆) con un legame in verticale; la parte più
// pesante in alto. Solo rotazioni (mai specchi): le molecole chirali restano quelle che sono.
function autovettori(A) {
  const a = A.map(r => r.slice()), v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 60; it++) {
    let p = 0, q = 1;
    if (Math.abs(a[0][2]) > Math.abs(a[p][q])) { p = 0; q = 2; }
    if (Math.abs(a[1][2]) > Math.abs(a[p][q])) { p = 1; q = 2; }
    if (Math.abs(a[p][q]) < 1e-13) break;
    const th = (a[q][q] - a[p][p]) / (2 * a[p][q]);
    const t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
    for (let k = 0; k < 3; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = v[k][p], y = v[k][q]; v[k][p] = c * x - s * y; v[k][q] = s * x + c * y; }
  }
  return { vals: [a[0][0], a[1][1], a[2][2]], vecs: [0, 1, 2].map(j => [v[0][j], v[1][j], v[2][j]]) };
}
export function orienta(an, pos) {
  const n = pos.length;
  if (n < 2) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of pos) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[r][c] += p[r] * p[c] / n;
  const { vals, vecs } = autovettori(C), ord = [0, 1, 2].sort((a, b) => vals[b] - vals[a]);
  const [l1, l2, l3] = ord.map(k => vals[k]), [e1, e2, e3] = ord.map(k => vecs[k]);
  const near = (a, b) => Math.abs(a - b) < 0.1 * l1;
  let x = e1, y = e2;
  if (l2 < 0.01 * l1 || l3 < 0.004 * l1) { x = e1; y = e2; }        // lineare (asse in orizzontale) o piana (di fronte)
  else if (near(l1, l2) && near(l2, l3)) {                            // "sferica": un legame dell'atomo centrale in verticale
    const c = an.atoms.filter(a => a.e.s !== 'H').sort((p, q) => q.cov.length - p.cov.length)[0];
    if (c && c.cov.length >= 2) {
      y = unit(sub(pos[c.cov[0].j], pos[c.i]));
      // il secondo legame più lontano dalla verticale (in SF₆ quello opposto al primo non serve)
      const w = c.cov.slice(1).map(q => { const v = sub(pos[q.j], pos[c.i]); return sub(v, mul(y, dot(v, y))); }).sort((p, q) => Math.hypot(...q) - Math.hypot(...p))[0];
      if (Math.hypot(...w) > 1e-3) x = unit(w); else y = e2;
    }
  } else if (near(l1, l2)) { y = e3; x = e1; }                         // a disco con un asse (NH₃): l'asse in verticale
  else if (near(l2, l3)) { y = e1; x = e2; }                           // allungata con un asse (PCl₅): l'asse in verticale
  const m = an.atoms.map(a => a.e.massa);
  const verso = v => { let s3 = 0, s1 = 0; pos.forEach((p, i) => { const c = dot(p, v); s3 += m[i] * c ** 3; s1 += m[i] * c; }); return Math.abs(s3) > 1e-6 ? s3 : s1; };
  if (verso(y) < 0) y = mul(y, -1);
  if (verso(x) < 0) x = mul(x, -1);
  return [x, y, cross(x, y)];
}

// nei composti ionici catione e anione devono distinguersi: se i colori CPK si somigliano (Ca²⁺ e F⁻ tutti e due verdi,
// K⁺ e il manganese del permanganato tutti e due viola) il catione prende un colore che stacca
const rgb = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16));
const distColore = (a, b) => { const x = rgb(a), y = rgb(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
function coloriIonici(an) {
  if (an.tipo !== 'composto ionico') return null;
  const cat = new Set(), ani = new Set();
  for (const c of an.componenti) for (const i of c.atoms) (c.carica > 0 ? cat : ani).add(an.atoms[i].e);
  const out = {};
  for (const e of cat) {
    const lontani = [...ani].map(x => coloreAtomo(x));
    if (lontani.every(h => distColore(coloreAtomo(e), h) >= 120)) continue;
    out[e.s] = ['#ffb000', '#7c5cff', '#ff5ea8', '#30b0ff'].find(h => lontani.every(x => distColore(h, x) >= 140)) || '#ffb000';
  }
  return Object.keys(out).length ? out : null;
}

// ---------------------------------------------------------------- dimensioni degli atomi
const ioneR = a => (!a.cov.length && a.fc ? raggioIonico(a.e.s, a.fc, 6) : null);   // pm, solo gli ioni monoatomici
function raggio(a, modo) {
  const ion = ioneR(a), vdw = (a.e.rvdw ?? 170) / 100;
  if (modo === 'pieno') return ion ? ion / 100 : vdw;
  if (modo === 'bastoncini') return ion ? Math.max(0.24, ion / 100 * 0.32) : 0.15;
  return ion ? ion / 100 * 0.45 : clamp(0.23 * vdw, 0.24, 0.5);
}

// ---------------------------------------------------------------- il modello di una molecola (o di un'unità di formula)
// st: { m, P (posizioni già orientate, Vector3), rot }. Restituisce { g, atomi: [{i, key, mesh, r, p}], R, own }
function modelloMolecola(st, o) {
  const { m, P } = st, an = m.an, g = new THREE.Group(), own = [], atomi = [];
  let R = 0;
  for (const a of an.atoms) {
    const r = raggio(a, o.modo), mesh = new THREE.Mesh(SPH, matAtomo(st.colore(a.e)));
    mesh.position.copy(P[a.i]); mesh.scale.setScalar(r);
    mesh.userData.i = a.i;
    g.add(mesh);
    atomi.push({ i: a.i, key: String(a.i), mesh, r, p: P[a.i] });
    R = Math.max(R, P[a.i].length() + r);
  }
  if (o.modo !== 'pieno') {
    const fatti = new Map();   // per i legami doppi senza riferimento (CO₂): il piano già usato dall'atomo
    const ordine = b => an.risonanza?.ordini?.[b.i] ?? b.order;
    for (const b of an.bonds) {
      const pa = P[b.a], pb = P[b.b], ma = matAtomo(st.colore(an.atoms[b.a].e)), mb = matAtomo(st.colore(an.atoms[b.b].e));
      if (b.kind === 'hb') { tratteggio(g, pa, pb, 0.035, MAT.hb); continue; }
      if (b.kind !== 'cov') continue;
      const o2 = ordine(b);
      if (o.modo === 'bastoncini' || o2 < 1.05) { bastone(g, pa, pb, o.modo === 'bastoncini' ? 0.15 : 0.1, ma, mb); continue; }
      // il piano del legame multiplo: quello dei sostituenti (o verso il centro dell'anello)
      const u = pb.clone().sub(pa).normalize();
      let n = null;
      const anello = (an.anelli || []).filter(r => r.atoms.includes(b.a) && r.atoms.includes(b.b)).sort((p, q) => p.atoms.length - q.atoms.length)[0];
      if (anello) { const c = V(); anello.atoms.forEach(i => c.add(P[i])); c.divideScalar(anello.atoms.length).sub(pa); n = c.addScaledVector(u, -c.dot(u)); }
      else {
        for (const [x, y] of [[b.a, b.b], [b.b, b.a]]) for (const q of an.atoms[x].cov) {
          if (n || q.j === y) continue;
          const w = P[q.j].clone().sub(P[x]); w.addScaledVector(u, -w.dot(u));
          if (w.lengthSq() > 1e-4) n = w;
        }
      }
      if (!n || n.lengthSq() < 1e-6) {
        const prima = fatti.get(b.a) || fatti.get(b.b);
        n = prima ? u.clone().cross(prima) : perp(u);
      }
      n.normalize();
      fatti.set(b.a, n); fatti.set(b.b, n);
      if (o2 >= 2.5) [-0.17, 0, 0.17].forEach(k => bastone(g, pa, pb, 0.062, ma, mb, n.clone().multiplyScalar(k)));
      else if (o2 >= 1.75) [-0.11, 0.11].forEach(k => bastone(g, pa, pb, 0.072, ma, mb, n.clone().multiplyScalar(k)));
      else { bastone(g, pa, pb, 0.085, ma, mb, n.clone().multiplyScalar(-0.07)); tratteggio(g, pa, pb, 0.055, ma, mb, n.clone().multiplyScalar(0.14), 0.2); }
    }
  }
  // doppietti liberi degli atomi centrali: un lobo viola con i due elettroni
  if (o.doppietti) {
    for (const a of an.atoms) {
      if (!a.lp || !a.cov.length || a.vsepr?.terminale) continue;
      const r = raggio(a, o.modo);
      for (const d0 of m.geo.lp[a.i] || []) {
        const d = V(dot(d0, st.rot[0]), dot(d0, st.rot[1]), dot(d0, st.rot[2])).normalize();
        const c = P[a.i].clone().addScaledVector(d, o.modo === 'pieno' ? r * 0.8 + 0.3 : r * 0.5 + 0.46);
        const lobo = new THREE.Mesh(SPH, MAT.lobo);
        lobo.position.copy(c); lobo.scale.set(0.21, 0.21, 0.44); lobo.quaternion.setFromUnitVectors(Z, d);
        lobo.renderOrder = 2; lobo.userData.noFit = true;
        g.add(lobo);
        const w = perp(d);
        for (const s of [-1, 1]) { const e = new THREE.Mesh(SPH, MAT.punto); e.position.copy(c).addScaledVector(w, s * 0.075).addScaledVector(d, 0.05); e.scale.setScalar(0.045); g.add(e); }
      }
    }
  }
  return { g, atomi, R, own };
}

// ---------------------------------------------------------------- il reticolo dei composti ionici
// La cella convenzionale (ioni sui vertici, sulle facce e sugli spigoli compresi): NaCl ha i classici 27 ioni.
const firma = (an, c) => c.atoms.map(i => an.atoms[i].e.s).sort().join('') + '|' + c.carica;
export function chiaveIone(an, i) {
  const c = an.componenti[an.compOf[i]];
  return `${firma(an, c)}#${c.atoms.indexOf(i)}`;
}
function datiReticolo(st) {
  if (st.lat !== undefined) return st.lat;
  const { m } = st, an = m.an, ret = m.ret;
  if (!ret?.tipo || !ret.siti) return (st.lat = null);
  const locale = c => {
    const ps = c.atoms.map(i => m.geo.pos[i]), k = ps.reduce((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0]).map(v => v / ps.length);
    return c.atoms.map((i, j) => ({ i, p: sub(ps[j], k) }));
  };
  const ingombro = (c, cn) => {
    if (c.atoms.length === 1) { const a = an.atoms[c.atoms[0]]; return (raggioIonico(a.e.s, c.carica, cn) ?? a.e.rvdw ?? 150) / 100; }
    return Math.max(...locale(c).map(x => Math.hypot(...x.p))) + 0.75;
  };
  const punti = fr => {
    const out = [], seen = new Set();
    for (const f of fr) for (const tx of [-1, 0, 1]) for (const ty of [-1, 0, 1]) for (const tz of [-1, 0, 1]) {
      const q = [f[0] + tx, f[1] + ty, f[2] + tz];
      if (!q.every(x => x > -1e-6 && x < 1 + 1e-6)) continue;
      const k = q.map(x => x.toFixed(4)).join();
      if (!seen.has(k)) { seen.add(k); out.push(q); }
    }
    return out;
  };
  const ca = ret.ca || 1, cart = (q, a) => V((q[0] - 0.5) * a, (q[2] - 0.5) * a * ca, (q[1] - 0.5) * a);
  const sc = punti(ret.siti.c), sa = punti(ret.siti.a);
  let dmin = Infinity;
  for (const p of sc) for (const q of sa) dmin = Math.min(dmin, cart(p, 1).distanceTo(cart(q, 1)));
  const rc = ingombro(ret.catione, ret.cn[0]), ra = ingombro(ret.anione, ret.cn[1]);
  const a = ret.a ? ret.a / 100 : (rc + ra) * 1.08 / dmin;
  return (st.lat = { a, ca, dmin: dmin * a, siti: [...sc.map(q => ['c', cart(q, a)]), ...sa.map(q => ['a', cart(q, a)])], ioni: { c: ret.catione, a: ret.anione }, locale, R: Math.hypot(a, a, a * ca) / 2 });
}
function modelloReticolo(st, o) {
  const { m } = st, an = m.an, L = datiReticolo(st), g = new THREE.Group(), own = [], atomi = [];
  const mono = { c: L.ioni.c.atoms.length === 1, a: L.ioni.a.atoms.length === 1 };
  const loc = { c: L.locale(L.ioni.c), a: L.locale(L.ioni.a) };
  let R = 0;
  for (const [k, centro] of L.siti) {
    for (const { i, p } of loc[k]) {
      const at = an.atoms[i], r = raggio(at, o.modo), pp = centro.clone().add(V(...p));
      const mesh = new THREE.Mesh(SPH, matAtomo(st.colore(at.e)));
      mesh.position.copy(pp); mesh.scale.setScalar(r); mesh.userData.i = i;
      g.add(mesh);
      atomi.push({ i, key: chiaveIone(an, i), mesh, r, p: pp, ruolo: k });
      R = Math.max(R, pp.length() + r);
    }
    // i legami covalenti dentro gli ioni poliatomici
    if (!mono[k] && o.modo !== 'pieno') {
      for (const b of an.bonds) {
        if (b.kind !== 'cov' || !L.ioni[k].atoms.includes(b.a) || !L.ioni[k].atoms.includes(b.b)) continue;
        const pa = centro.clone().add(V(...loc[k].find(x => x.i === b.a).p)), pb = centro.clone().add(V(...loc[k].find(x => x.i === b.b).p));
        bastone(g, pa, pb, o.modo === 'bastoncini' ? 0.13 : 0.08, matAtomo(st.colore(an.atoms[b.a].e)), matAtomo(st.colore(an.atoms[b.b].e)));
      }
    }
  }
  // tra ioni monoatomici vicini, un bastoncino sottile (la coordinazione si conta a vista)
  if (mono.c && mono.a && o.modo !== 'pieno') {
    const cs = atomi.filter(x => x.ruolo === 'c'), as = atomi.filter(x => x.ruolo === 'a');
    for (const x of cs) for (const y of as) if (x.p.distanceTo(y.p) <= L.dmin * 1.04) bastone(g, x.p, y.p, o.modo === 'bastoncini' ? 0.11 : 0.06, x.mesh.material, y.mesh.material);
  }
  // gli spigoli della cella
  const a = L.a, c = L.a * L.ca, h = [a / 2, c / 2, a / 2], pts = [];
  for (const [p, q] of [[[-1, -1, -1], [1, -1, -1]], [[-1, 1, -1], [1, 1, -1]], [[-1, -1, 1], [1, -1, 1]], [[-1, 1, 1], [1, 1, 1]],
    [[-1, -1, -1], [-1, 1, -1]], [[1, -1, -1], [1, 1, -1]], [[-1, -1, 1], [-1, 1, 1]], [[1, -1, 1], [1, 1, 1]],
    [[-1, -1, -1], [-1, -1, 1]], [[1, -1, -1], [1, -1, 1]], [[-1, 1, -1], [-1, 1, 1]], [[1, 1, -1], [1, 1, 1]]]) pts.push(V(...p.map((s, k) => s * h[k])), V(...q.map((s, k) => s * h[k])));
  const lg = new THREE.BufferGeometry().setFromPoints(pts);
  own.push(lg);
  g.add(new THREE.LineSegments(lg, MAT.cella));
  return { g, atomi, R, own };
}

// ---------------------------------------------------------------- angoli, polarità, selezione (sopra al modello)
// quali angoli: attorno all'atomo scelto; senza scelta, attorno agli atomi centrali se sono uno o due, altrimenti attorno
// a quello più "centrale" (più legami), con l'invito a toccare gli altri
function angoliDa(st, sel) {
  const an = st.m.an, centri = an.atoms.filter(a => a.e.s !== 'H' && a.cov.length >= 2);
  if (sel != null && an.atoms[sel]?.cov.length >= 2) return { quali: [sel] };
  if (centri.length <= 2) return { quali: centri.map(a => a.i) };
  const pesanti = a => a.cov.filter(q => an.atoms[q.j].e.s !== 'H').length;
  const c = [...centri].sort((p, q) => pesanti(q) - pesanti(p) || q.cov.length - p.cov.length || p.i - q.i)[0];
  return { quali: centri.length <= 8 ? [c.i] : [], tocca: true };
}
// gli archi da disegnare attorno agli atomi quali: uno per ogni valore diverso (al massimo tre), il più piccolo vicino all'atomo
function archi(st, quali, h) {
  const { m, P } = st, an = m.an, out = [];
  for (const ci of quali) {
    const lista = m.geo.misure.angoli.filter(x => x.centro === ci), gruppi = [];
    for (const x of lista) if (!gruppi.some(y => Math.abs(y.gradi - x.gradi) < 0.6)) gruppi.push(x);
    const mostra = gruppi.filter(x => x.gradi < 179.5 || gruppi.length === 1).sort((p, q) => p.gradi - q.gradi).slice(0, 3);
    const rb = Math.min(...an.atoms[ci].cov.map(q => P[q.j].distanceTo(P[ci])));
    mostra.forEach((x, n) => {
      const c = P[ci], u1 = P[x.a].clone().sub(c).normalize(), u2 = P[x.b].clone().sub(c).normalize(), th = u1.angleTo(u2);
      let ax = u1.clone().cross(u2);
      if (ax.lengthSq() < 1e-8) ax = u1.clone().cross(perp(u1));
      ax.normalize();
      const rad = clamp(rb * 0.42, 0.42, 0.8) + n * 0.1, bis = u1.clone().applyAxisAngle(ax, th / 2);
      // due angoli con la bisettrice quasi uguale (nell'altalena di SF₄: 101° e 171°): la seconda scritta va più in fuori
      const p = c.clone().addScaledVector(bis, rad + h * 0.9);
      for (let k = 0; k < 5 && out.some(y => y.scritta.distanceTo(p) < h * 1.5); k++) p.addScaledVector(bis, h * 1.1);
      out.push({ c, u1, ax, th, rad, gradi: x.gradi, scritta: p });
    });
  }
  return out;
}
const altezzaScritte = R => clamp(0.1 + 0.1 * R, 0.26, 0.75);
// da dove guardare all'inizio: vicino alla direzione di base, quella in cui atomi e scritte degli angoli si coprono di meno
function vistaMigliore(st) {
  const def = V(0.2, 0.26, 1).normalize(), an = st.m.an, n = an.atoms.length;
  if (n < 3 || n > 40) return def;
  const R = Math.max(...st.P.map(p => p.length())) + 0.4, h = altezzaScritte(R);
  const pts = an.atoms.map(a => ({ p: st.P[a.i], r: raggio(a, 'sfere') }));
  for (const x of archi(st, angoliDa(st, null).quali, h)) pts.push({ p: x.scritta, r: h * 1.25 });
  const cand = [def];
  for (let k = 0; k < 240; k++) {
    const z = 1 - (k + 0.5) / 240 * 2, r = Math.sqrt(1 - z * z), t = k * 2.399963;
    const d = V(r * Math.cos(t), r * Math.sin(t), z);
    if (d.z > 0.3 && Math.abs(d.y) < 0.8) cand.push(d);
  }
  let best = def, bestS = -Infinity;
  for (const d of cand) {
    const right = Y.clone().cross(d).normalize(), up = d.clone().cross(right);
    let mn = Infinity;
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
      const v = pts[i].p.clone().sub(pts[j].p);
      mn = Math.min(mn, Math.hypot(v.dot(right), v.dot(up)) - 0.8 * (pts[i].r + pts[j].r));
    }
    const sc = mn - 0.35 * d.angleTo(def);
    if (sc > bestS + 1e-9) { bestS = sc; best = d; }
  }
  return best;
}
function sopra(st, base, o, sel) {
  const { m, P } = st, an = m.an, g = new THREE.Group(), own = [], note = [];
  const h = altezzaScritte(base.R), posti = [];
  let Rs = 0;
  // una scritta in p; se ne copre un'altra si sposta lungo push. Un segnaposto invisibile la tiene nell'inquadratura
  const posa = (spr, p, push) => {
    for (let k = 0; k < 6 && posti.some(q => q.distanceTo(p) < h * 1.5); k++) p.addScaledVector(push, h * 0.9);
    spr.position.copy(p); posti.push(p); g.add(spr);
    const f = new THREE.Mesh(SPH, MAT.alone); f.visible = false; f.position.copy(p); f.scale.setScalar(h * 1.2); g.add(f);
    Rs = Math.max(Rs, p.length() + h * 1.6);
  };
  // selezione: un alone attorno all'atomo (nel reticolo, a tutti gli ioni uguali)
  if (sel != null) {
    const k = st.lattice ? chiaveIone(an, sel) : String(sel);
    for (const x of base.atomi) if (x.key === k) { const s = new THREE.Mesh(SPH, MAT.alone); s.position.copy(x.p); s.scale.setScalar(x.r + (o.modo === 'pieno' ? 0.1 : 0.14)); s.userData.noFit = true; s.renderOrder = 3; g.add(s); }
  }
  if (st.lattice) return { g, own, note, R: 0 };
  // angoli: un arco tra i due legami e il valore (uno per valore diverso attorno a ogni atomo)
  if (o.angoli) {
    const { quali, tocca } = angoliDa(st, sel);
    if (tocca) note.push('Tocca un atomo per vedere i suoi angoli');
    for (const x of archi(st, quali, h)) {
      const N = Math.max(10, Math.round(x.th / 0.05)), pts = [];
      for (let k = 0; k <= N; k++) pts.push(x.u1.clone().applyAxisAngle(x.ax, x.th * k / N).multiplyScalar(x.rad).add(x.c));
      const tg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), N * 2, 0.022, 6, false);
      own.push(tg);
      const arc = new THREE.Mesh(tg, MAT.arco); arc.renderOrder = 20; arc.userData.noFit = true; g.add(arc);
      posa(scritta(`${fmtNum(x.gradi, 1)}°`, h, own), x.scritta.clone(), x.scritta.clone().sub(x.c).normalize());
    }
  }
  // polarità: dipoli dei legami (Δχ ≥ 0,4) accanto ai legami, δ+ e δ−, e il momento dipolare totale
  if (o.polarita && m.pol?.definita) {
    const rot = v => V(dot(v, st.rot[0]), dot(v, st.rot[1]), dot(v, st.rot[2]));
    let n = 0;
    for (const d of m.pol.dipoli) {
      if (d.dchi < 0.4) continue;
      n++;
      const pa = P[d.da], pb = P[d.a], u = pb.clone().sub(pa), L = u.length(); u.normalize();
      const mid = pa.clone().lerp(pb, 0.5), w = mid.clone().addScaledVector(u, -mid.dot(u));
      const side = w.lengthSq() > 1e-4 ? w.normalize() : perp(u), off = side.multiplyScalar(o.modo === 'pieno' ? 0.5 : 0.36);
      freccia(g, mid.clone().addScaledVector(u, -0.3 * L).add(off), mid.clone().addScaledVector(u, 0.3 * L).add(off), 0.026, MAT.dip);
    }
    // δ+ e δ−: chi attira gli elettroni dei suoi legami (e le cariche formali medie della risonanza, come nell'ozono)
    if (an.atoms.length <= 14) {
      const q = an.risonanza?.cariche || an.atoms.map(a => a.fc);
      for (const a of an.atoms) {
        let s = -2 * (q[a.i] || 0);
        for (const { j } of a.cov) if (a.e.en != null && an.atoms[j].e.en != null) s += a.e.en - an.atoms[j].e.en;
        if (Math.abs(s) < 0.4) continue;
        const dir = P[a.i].lengthSq() > 1e-3 ? P[a.i].clone().normalize() : V(0, 1, 0), r = raggio(a, o.modo);
        const t = scritta(s > 0 ? 'δ−' : 'δ+', h * 0.95, own, { color: s > 0 ? '#c62828' : '#1f5fbf' });
        posa(t, P[a.i].clone().addScaledVector(dir, r + h * 0.9).addScaledVector(V(0, 1, 0), r * 0.4), dir);
      }
    }
    if (m.pol.polare) {
      const v = rot(m.pol.vettore).normalize(), L = clamp(1.3 + 0.9 * m.pol.intensita, 1.6, Math.max(1.6, base.R * 1.5));
      freccia(g, v.clone().multiplyScalar(-L / 2), v.clone().multiplyScalar(L / 2), 0.05, MAT.mu);
      const mu = m.lib ? SPERIMENTALI[m.lib.k]?.mu : null;
      posa(scritta(mu != null ? `μ = ${fmtNum(mu, 2)} D` : 'μ', h, own, { color: '#9c1450' }), v.clone().multiplyScalar(L / 2 + h * 1.2), v);
      note.push(`Polare: la freccia μ va dalla parte δ+ alla parte δ−${mu != null ? ' (μ misurato, CRC)' : ''}`);
    } else note.push(n ? 'Apolare: i dipoli dei legami si annullano' : 'Apolare: legami quasi apolari');
  }
  return { g, own, note, R: Rs };
}

// ---------------------------------------------------------------- il visualizzatore
// host: dove metterlo. onPick(i): un atomo toccato (i = indice nella molecola, null = niente)
export function createMolViewer(host, { onPick = () => {} } = {}) {
  let st = null, base = null, over = null, sel = null;
  const stage = createStage(host, {
    cls: 'm3', fov: 30, near: 0.05, far: 2000, minDistance: 1.2, maxDistance: 400, maxPolar: Math.PI,
    onClick(e) { const i = atomAt(e); onPick(i != null && i === sel ? null : i); },
    onHover(e) {
      const i = atomAt(e);
      stage.renderer.domElement.style.cursor = i != null ? 'pointer' : '';
      if (i == null) return stage.tip('');
      const a = st.m.an.atoms[i];
      const nome = st.lattice && !a.cov.length && a.fc ? `${ione(a.e.s, a.fc)} · ${esc(a.e.nome)}` : `${esc(a.id)} · ${esc(a.e.nome)}`;
      stage.tip(`<b>${nome}</b>${a.fc && !st.lattice ? ` · carica ${fmtCarica(a.fc)}` : ''}`, e);
    },
    onDispose: () => { liberaModello(); },
  });
  if (stage.failed) return { el: stage.el, show() {}, select() {}, exportPNG: async () => { throw new Error('vista 3D non disponibile'); }, dispose() { stage.dispose(); } };
  const el = stage.el;
  el.insertAdjacentHTML('beforeend', `<div class="m3-leg"></div><div class="m3-bar">
      <div class="m3-seg" role="group" aria-label="Tipo di modello">${MODI.map(([k, l, t]) => `<button type="button" data-m3-modo="${k}" title="${t}">${l}</button>`).join('')}</div>
      <div class="m3-tg">
        <button type="button" data-m3-tg="angoli" title="Gli angoli di legame calcolati dall'app">Angoli</button>
        <button type="button" data-m3-tg="polarita" title="Dipoli dei legami, δ+ e δ−, momento dipolare">Polarità</button>
        <button type="button" data-m3-tg="doppietti" title="I doppietti liberi degli atomi centrali (quelli che decidono la forma)">Doppietti</button>
        <button type="button" data-m3-tg="reticolo" title="Il cristallo (cella) oppure gli ioni di un'unità di formula" hidden>Reticolo</button>
      </div></div>`);
  const atomAt = e => {
    if (!base) return null;
    const hit = stage.hits(e, base.atomi.map(x => x.mesh))[0];
    return hit ? hit.object.userData.i : null;
  };
  const liberaSopra = () => { if (over) { base?.g.remove(over.g); over.own.forEach(x => x.dispose?.()); over = null; } };
  const liberaModello = () => { liberaSopra(); if (base) { base.own.forEach(x => x.dispose?.()); base = null; } };
  const disponibili = () => {
    const an = st.m.an, lat = st.lattice;
    return {
      reticolo: an.tipo === 'composto ionico' && !!datiReticolo(st),
      angoli: !lat && an.atoms.some(a => a.cov.length >= 2) ? '' : lat ? 'Nel reticolo non ci sono angoli di legame: spegni «Reticolo» per vedere gli ioni' : 'Qui non ci sono angoli di legame (servono almeno tre atomi legati)',
      polarita: !lat && st.m.pol?.definita ? '' : (st.m.pol?.motivo ? st.m.pol.motivo[0].toUpperCase() + st.m.pol.motivo.slice(1) : 'Polarità non definita'),
      doppietti: !lat && an.atoms.some(a => a.lp && a.cov.length && !a.vsepr?.terminale) ? '' : lat ? 'Spegni «Reticolo» per vedere gli ioni' : 'Nessun doppietto libero sugli atomi centrali',
    };
  };
  const legenda = note => {
    const an = st.m.an, simboli = [...new Set(an.atoms.map(a => a.e.s))].sort((p, q) => (p === 'C' ? -2 : p === 'H' ? -1 : 0) - (q === 'C' ? -2 : q === 'H' ? -1 : 0) || p.localeCompare(q));
    const dot = s => `<span><i style="background:${st.colore(an.atoms.find(a => a.e.s === s).e)}"></i>${esc(s)}</span>`;
    let info = '';
    if (st.lattice) {
      const L = datiReticolo(st), r = st.m.ret, nome = c => (c.atoms.length === 1 ? ione(an.atoms[c.atoms[0]].e.s, c.carica) : 'ione poliatomico');
      info = `Reticolo ${esc(r.tipo)} (${nome(r.catione)}, ${nome(r.anione)}) · coordinazione ${r.cn.join(':')} · cella ${fmtNum(L.a * 100, 0)} pm${r.schematico ? ' · <b>disposizione schematica</b>' : ''}`;
    } else if (an.tipo === 'composto ionico') info = datiReticolo(st) ? 'Gli ioni di un\'unità di formula (accendi «Reticolo» per il cristallo)' : esc(st.m.ret?.motivo ? st.m.ret.motivo[0].toUpperCase() + st.m.ret.motivo.slice(1) : '');
    else if (an.tipo === 'ione') info = `Ione, carica ${fmtCarica(an.carica)}`;
    const righe = [info, ...note.map(esc)].filter(Boolean);
    el.querySelector('.m3-leg').innerHTML = `<div class="m3-dots">${simboli.map(dot).join('')}</div>${righe.map(t => `<small>${t}</small>`).join('')}`;
  };
  const barra = () => {
    const d = disponibili();
    el.querySelectorAll('[data-m3-modo]').forEach(b => b.classList.toggle('on', b.dataset.m3Modo === pref.modo));
    el.querySelectorAll('[data-m3-tg]').forEach(b => {
      const k = b.dataset.m3Tg;
      if (k === 'reticolo') { b.hidden = !d.reticolo; b.classList.toggle('on', !!pref.reticolo); return; }
      if (!b.dataset.t) b.dataset.t = b.title;
      b.disabled = !!d[k];
      b.title = d[k] || b.dataset.t;
      b.classList.toggle('on', !!pref[k] && !d[k]);
      b.setAttribute('aria-pressed', String(!!pref[k] && !d[k]));
    });
  };
  // ricostruisce il modello (keep: tiene l'inquadratura di adesso)
  const costruisci = keep => {
    liberaModello();
    st.lattice = st.m.an.tipo === 'composto ionico' && pref.reticolo && !!datiReticolo(st);
    base = st.lattice ? modelloReticolo(st, pref) : modelloMolecola(st, pref);
    over = sopra(st, base, pref, sel);
    base.g.add(over.g);
    metti(keep);
    barra(); legenda(over.note);
  };
  const metti = keep => {
    const R = Math.max(base.R, over?.R || 0, 1.2);
    stage.setContent(base.g, { size: [2 * R, 2 * R], dir: st.lattice ? V(0.95, 0.62, 1.55).normalize() : st.dir, keep });
  };
  const aggiornaSopra = () => {
    if (!base) return;
    liberaSopra();
    over = sopra(st, base, pref, sel);
    base.g.add(over.g);
    metti(true);
    legenda(over.note);
    stage.loop();
  };
  el.querySelector('.m3-bar').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled || !st) return;
    if (b.dataset.m3Modo) { if (pref.modo === b.dataset.m3Modo) return; pref.modo = b.dataset.m3Modo; savePref(); return costruisci(true); }
    const k = b.dataset.m3Tg; if (!k) return;
    pref[k] = !pref[k]; savePref();
    if (k === 'reticolo') return costruisci(false);
    if (k === 'doppietti') return costruisci(true);
    aggiornaSopra(); barra();
  });

  const api = {
    el, camera: stage.camera, controls: stage.controls, renderer: stage.renderer,
    get selected() { return sel; },
    get lattice() { return !!st?.lattice; },
    get atomi() { return base?.atomi || []; },
    // quello che c'è in scena (per le prove): scritte, lobi dei doppietti, aloni della selezione, righe della legenda
    get stato() {
      const scritte = [];
      let lobi = 0, aloni = 0;
      base?.g.traverse(o => {
        if (o.isSprite && o.userData.testo) scritte.push(o.userData.testo);
        if (o.isMesh && o.material === MAT.lobo) lobi++;
        if (o.isMesh && o.material === MAT.alone && o.visible) aloni++;
      });
      return { modo: pref.modo, lattice: !!st?.lattice, atomi: base?.atomi.length || 0, scritte, lobi, aloni, sel, legenda: el.querySelector('.m3-leg')?.innerText || '' };
    },
    // una molecola preparata da molecule.prepara (già controllata)
    show(m) {
      const rot = orienta(m.an, m.geo.pos);
      st = { m, rot, P: m.geo.pos.map(p => V(dot(p, rot[0]), dot(p, rot[1]), dot(p, rot[2]))) };
      const cambi = coloriIonici(m.an);
      st.colore = e => cambi?.[e.s] || coloreAtomo(e);
      st.dir = vistaMigliore(st);
      sel = null;
      costruisci(false);
    },
    select(i) {
      sel = i == null || !st?.m.an.atoms[i] ? null : i;
      aggiornaSopra();
    },
    exportPNG: () => stage.exportPNG(),
    dispose: () => stage.dispose(),
    get alive() { return stage.alive; },
  };
  el._v3 = api;
  return api;
}

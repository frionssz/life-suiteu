// ============ LABORATORIO FISICA: LA SCENA IN 3D ============
// Sopra il palcoscenico comune dei laboratori (view3d.js: luci, riflessi, camera che gira, «Ruota», PNG) le scene della
// fisica: il moto è lo stesso del 2D (piano x-y, y verso l'alto), qui con i solidi veri e le frecce in 3D (punta di
// misura fissa, lettera accanto). Three.js si carica solo quando apri la vista 3D.
import * as THREE from 'three';
import { createStage } from '../view3d.js';
import { esc } from '../util.js';
import { letteraTesto } from './vista2d.js';
import { campiona } from './motore.js';

const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
// i colori: quelli delle variabili CSS del tema (letti quando la scena nasce)
const css = (k, d) => (getComputedStyle(document.documentElement).getPropertyValue(k).trim() || d);
// con il tema scuro lo sfondo della scena è scuro: le frecce «nere» (tensione, forze applicate…) diventano chiare
const scuro = () => document.documentElement.dataset.mode === 'dark';
function colori() {
  return {
    P: css('--fv-P', '#2a78d6'), N: css('--fv-N', '#1baf7a'), f: css('--fv-f', '#eb6834'), ink: scuro() ? '#dcdce2' : '#3a3a40', ink2: scuro() ? '#a0a0a8' : '#6e6e76',
    E: css('--fv-E', '#1baf7a'), B: css('--fv-B', '#8e5bd6'), qpos: css('--fq-pos', '#eb6834'), qneg: css('--fq-neg', '#2a78d6'), gauss: '#eb6834', diel: '#d9c79a',
    corpo: '#c9d6ea', corpo2: '#9fb4d6', piano: '#e6e6ea', suolo: '#d4d4da', fune: '#55555c', metallo: '#b8bcc4',
  };
}

export function creaVista3d(host) {
  const labs = document.createElement('div');
  labs.className = 'f3-labs';
  let sc = null, lab = [], C = null;
  const mats = new Map();     // i materiali di mat(), riusati tra una scena e l'altra
  const stage = createStage(host, {
    cls: 'f3', fov: 32, near: 0.5, far: 6000, minDistance: 8, maxDistance: 2000,
    // il PNG esportato ha lo sfondo del tema, così le frecce restano leggibili
    bg: scuro() ? ['#2c2f36', '#1b1d22'] : ['#f4f6fa', '#d6dde8'],
    beforeRender: () => etichette(),
    onDispose: () => { sc?.dispose?.(); mats.forEach(m => m.dispose()); mats.clear(); },
    // a ogni ricostruzione si liberano le risorse della scena di prima, tranne i materiali di mat() (riusati)
    libera: r => ![...mats.values()].includes(r),
  });
  if (stage.failed) return { failed: true, el: stage.el, mostra() {}, frame() {}, opzioni() {}, dispose() { stage.dispose(); } };
  stage.el.appendChild(labs);
  const mat = (col, o = {}) => {
    const k = col + JSON.stringify(o);
    if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color: col, roughness: o.r ?? 0.55, metalness: o.m ?? 0.05, side: o.doppio ? THREE.DoubleSide : THREE.FrontSide, transparent: !!o.a, opacity: o.a ?? 1 }));
    return mats.get(k);
  };
  // una freccia: asta (cilindro) e punta (cono) di misura fissa, orientate lungo il vettore
  const asse = V(0, 1, 0);
  function freccia(col, raggio = 0.32, punta = 2.2) {
    const g = new THREE.Group();
    // le frecce si vedono sempre, anche dentro il piano o dietro un corpo (come nei disegni del libro)
    const m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.4, metalness: 0.05, depthTest: false, transparent: true });
    const asta = new THREE.Mesh(new THREE.CylinderGeometry(raggio, raggio, 1, 12), m);
    const cono = new THREE.Mesh(new THREE.ConeGeometry(raggio * 2.6, punta, 16), m);
    asta.renderOrder = cono.renderOrder = 10;
    asta.userData.noFit = cono.userData.noFit = true;
    g.add(asta, cono);
    g.userData.noFit = true;
    g.set = (da, vett) => {
      const L = vett.length();
      if (L < 0.05) { g.visible = false; return; }
      g.visible = true;
      const h = Math.min(punta, L * 0.8), l = Math.max(0.001, L - h);
      asta.scale.set(1, l, 1); asta.position.set(0, l / 2, 0);
      cono.scale.set(1, h / punta, 1); cono.position.set(0, l + h / 2, 0);
      g.position.copy(da);
      g.quaternion.setFromUnitVectors(asse, vett.clone().normalize());
    };
    return g;
  }
  // le etichette (lettere dei vettori) sopra il disegno, nella posizione proiettata della punta
  function etichette() {
    if (!lab.length) return;
    const r = stage.el.getBoundingClientRect(), P = new THREE.Vector3();
    for (const e of lab) {
      if (!e.obj.visible || !e.on()) { e.el.hidden = true; continue; }
      P.copy(e.punto());
      e.obj.parent?.localToWorld(P);          // la punta è nelle coordinate della scena spostata al centro
      P.project(stage.camera);
      if (P.z > 1) { e.el.hidden = true; continue; }
      e.el.hidden = false;
      e.el.style.transform = `translate(${((P.x + 1) / 2 * r.width).toFixed(1)}px, ${((1 - P.y) / 2 * r.height).toFixed(1)}px)`;
    }
  }
  const v = {
    el: stage.el,
    // tieni: la camera resta dov'è (sono cambiati i parametri di una scena statica)
    mostra(d, moto, costruttore, opz, camp = null, { tieni = false } = {}) {
      if (sc) { stage.clearContent(); sc.dispose?.(); }
      labs.innerHTML = ''; lab = [];
      C = colori();
      const ctx = { THREE, V, mat, freccia, C, camp: camp || campiona(moto), opz: { ...opz }, etichetta };
      sc = costruttore(ctx, moto, d);
      sc.ctx = ctx;
      stage.setContent(sc.root, { size: sc.size, dir: sc.dir || V(0.28, 0.32, 1).normalize(), keep: tieni });
      v.frame(0);
    },
    opzioni(o) { if (sc) { Object.assign(sc.ctx.opz, o); stage.loop(); } },
    frame(t) {
      if (!sc) return;
      sc.aggiorna(sc.moto.stato(Math.min(t, sc.moto.T)), sc.ctx.opz);
      stage.loop();
    },
    exportPNG: () => stage.exportPNG(),
    dispose() { stage.dispose(); },
  };
  function etichetta(obj, testo, punto, on) {
    const el = document.createElement('span');
    el.className = 'f3-lab';
    el.innerHTML = testo;
    labs.appendChild(el);
    lab.push({ obj, el, punto, on });
  }
  return v;
}

// ---------------------------------------------------------------- i vettori di una scena (forze, v, a) in 3D
// scala: unità della scena per metro. Le forze di uno stesso tipo e corpo hanno sempre la stessa freccia
export function vettori3d(ctx, root, scala, lato) {
  const { freccia, C, camp } = ctx, mx = camp.max;
  const kF = mx.F > 0 ? lato * 0.3 / mx.F : 0, kv = mx.v > 0 ? lato * 0.25 / mx.v : 0, ka = mx.a > 0 ? lato * 0.25 / mx.a : 0, kE = mx.E > 0 ? lato * 0.22 / mx.E : 0, kB = mx.B > 0 ? lato * 0.22 / mx.B : 0;
  const frecce = new Map();
  const colore = t => (t === 'P' ? C.P : t === 'N' ? C.N : t === 'E' ? C.E : t === 'B' || t === 'FB' ? C.B : t === 'f' || t === 'Fa' ? C.f : t === 'v' || t === 'a' || t === 'Ftot' || t === 'FBtot' ? C.ink2 : C.ink);
  const prendi = (chiave, tipo, f) => {
    if (!frecce.has(chiave)) {
      const fr = freccia(colore(tipo), tipo === 'v' || tipo === 'a' ? 0.24 : 0.32);
      root.add(fr);
      const testo = tipo === 'v' || tipo === 'a' ? tipo : esc(letteraTesto(f)).replace(/_(.+)$/, '<sub>$1</sub>');
      const rec = { fr, tipo, punta: V(0, 0, 0) };
      ctx.etichetta(fr, testo, () => rec.punta, () => rec.on);
      frecce.set(chiave, rec);
    }
    return frecce.get(chiave);
  };
  return (S, opz) => {
    const visti = new Set();
    const metti = (chiave, tipo, f, da, vett, k, on) => {
      const r = prendi(chiave, tipo, f);
      visti.add(chiave);
      r.on = on;
      // anche con la componente z (la carica che gira attorno a B fa un'elica)
      const a = V(da[0] * scala, da[1] * scala, (da[2] || 0) * scala + 0.01), w = V(vett[0] * k, vett[1] * k, (vett[2] || 0) * k);
      r.fr.set(a, w);
      if (!on) r.fr.visible = false;
      const L = w.length() || 1;
      r.punta.copy(a).add(w).add(w.clone().multiplyScalar(2.2 / L));
    };
    for (const f of S.forze || []) if (f.scena !== false) metti(`F${f.corpo}${f.tipo}${f.ped ?? ''}`, f.tipo, f, f.da, f.F, kF, opz.forze !== false);
    for (const c of S.cin || []) metti(`C${c.corpo}${c.tipo}`, c.tipo, c, c.da, c.V, c.tipo === 'v' ? kv : c.tipo === 'E' ? kE : c.tipo === 'B' ? kB : ka, c.tipo === 'v' ? !!opz.velocita : c.tipo === 'E' || c.tipo === 'B' ? opz.campo !== false : !!opz.accelerazione);
    for (const [k, r] of frecce) if (!visti.has(k)) { r.fr.visible = false; r.on = false; }
  };
}

// ============ LA VISTA 3D DEI LABORATORI (circuiti e molecole) ============
// Il "palcoscenico" comune: scena Three.js con luci e riflessi, camera che gira attorno al centro (mouse, dita, «Ruota»),
// pulsanti in alto a destra (Ruota, vista iniziale, avvicina, allontana), suggerimento al passaggio del mouse, inquadratura
// che resta tutta in vista quando cambia la misura, esportazione in PNG. Cosa c'è in scena lo decide chi la usa:
// circuit3d.js (la scheda stampata) e molecule3d.js (il modello della molecola).
// - si ridisegna solo quando qualcosa si muove, e solo se si vede (fuori schermo non lavora);
// - tolta dalla pagina libera la scheda grafica da sola.
import * as THREE from 'three';
import { OrbitControls } from '/vendor/three/OrbitControls.js';
import { I } from './util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// un "ambiente" da riflettere, generato qui (cielo chiaro, pavimento scuro, due pannelli luminosi): senza, i metalli
// (piazzole dorate, reofori, viti) verrebbero quasi neri e le sfere degli atomi senza lucentezza
export function environment(renderer) {
  const pm = new THREE.PMREMGenerator(renderer), s = new THREE.Scene(), trash = [];
  const geo = new THREE.SphereGeometry(50, 32, 16), col = [], pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / 50, v = y > 0 ? 0.62 + 0.38 * y : 0.32 + 0.3 * (1 + y); col.push(v, v, v * 1.04); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const sky = new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true });
  s.add(new THREE.Mesh(geo, sky));
  const lit = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(3, 3, 3), side: THREE.DoubleSide });
  for (const [x, y, z] of [[0, 38, 22], [-34, 26, -18]]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(26, 16), lit); p.position.set(x, y, z); p.lookAt(0, 0, 0); s.add(p); trash.push(p.geometry);
  }
  const env = pm.fromScene(s, 0.035).texture;
  pm.dispose(); geo.dispose(); sky.dispose(); lit.dispose(); trash.forEach(g => g.dispose());
  return env;
}

// host: l'elemento che la contiene. Opzioni:
// - cls: classe in più (es. 'm3' per le molecole); fov, near, far, minDistance, maxDistance, maxPolar: la camera;
// - onClick(ev): un tocco senza trascinare; onHover(ev): il mouse si muove (al massimo una volta per fotogramma);
// - onDispose(): la vista sta per essere liberata (chi la usa libera quello che ha messo in scena);
// - bg: i due colori dello sfondo del PNG esportato.
export function createStage(host, o = {}) {
  const el = document.createElement('div');
  el.className = 'c3' + (o.cls ? ' ' + o.cls : '');
  el.innerHTML = `<div class="c3-ui">
      <button type="button" class="c3-rot" data-c3="rot" title="Ruota da sola">${I.refresh}<span>Ruota</span></button>
      <button type="button" data-c3="home" title="Vista iniziale">${I.cube}</button>
      <button type="button" data-c3="in" title="Avvicina">+</button><button type="button" data-c3="out" title="Allontana">−</button>
    </div><div class="c3-hov" hidden></div><div class="c3-msg" hidden></div>`;
  host.appendChild(el);
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power', preserveDrawingBuffer: false });
  } catch (e) {
    el.querySelector('.c3-msg').hidden = false;
    el.querySelector('.c3-msg').textContent = 'La vista 3D non è disponibile su questo dispositivo (WebGL spento o non supportato).';
    return { el, failed: true, dispose() { el.remove(); } };
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  el.prepend(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(o.fov ?? 34, 1, o.near ?? 1, o.far ?? 4000);
  const env = environment(renderer);
  scene.environment = env;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x404858, 0.9));
  const sun = new THREE.DirectionalLight(0xffffff, 1.9); sun.position.set(70, 140, 90); scene.add(sun);
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.5); fill.position.set(-90, 60, -70); scene.add(fill);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.12; controls.autoRotateSpeed = 1.4;
  controls.maxPolarAngle = o.maxPolar ?? Math.PI * 0.94; controls.minDistance = o.minDistance ?? 15; controls.maxDistance = o.maxDistance ?? 900;
  let content = null, home = null, alive = true, visible = true, raf = 0, dragging = false;

  // si ridisegna solo quando qualcosa si muove (rotazione, zoom, "Ruota") e solo se la vista si vede
  const frame = () => {
    raf = 0;
    if (!alive) return;
    if (!el.isConnected) return stage.dispose();
    const moving = controls.update();
    o.beforeRender?.();
    renderer.render(scene, camera);
    if ((moving || dragging || controls.autoRotate) && visible) loop();
  };
  const loop = () => { if (!raf && visible && alive) raf = requestAnimationFrame(frame); };
  controls.addEventListener('change', loop);
  controls.addEventListener('start', () => { dragging = true; loop(); });
  controls.addEventListener('end', () => { dragging = false; loop(); });
  // ---- inquadratura: quello che c'è in scena (gli 8 spigoli del suo ingombro, senza scritte e aloni) dentro la vista.
  // reach dice quanto arriva verso i bordi (1 = proprio sul bordo); con all, a ogni angolo di «Ruota»
  let corners = [];
  const P = new THREE.Vector3(), LIMIT = 0.96;
  const boxCorners = root => {
    const b = new THREE.Box3(), t = new THREE.Box3();
    root.updateMatrixWorld(true);
    root.traverse(m => {
      if (!m.isMesh || !m.geometry || m.userData.noFit) return;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      b.union(t.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld));
    });
    if (b.isEmpty()) return [];
    const out = [];
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) out.push(V(x, y, z));
    return out;
  };
  const reach = all => {
    camera.updateMatrixWorld();
    const t = controls.target;
    let m = 0;
    for (let i = 0; i < (all ? 24 : 1); i++) {
      const c = Math.cos(i * Math.PI / 12), s = Math.sin(i * Math.PI / 12);
      for (const k of corners) {
        const x = k.x - t.x, z = k.z - t.z;   // girato attorno all'asse verticale, come fa «Ruota»
        P.set(t.x + x * c - z * s, k.y, t.z + x * s + z * c).project(camera);
        if (P.z > 1) return Infinity;
        m = Math.max(m, Math.abs(P.x), Math.abs(P.y));
      }
    }
    return m;
  };
  // se esce dai bordi la camera si allontana (stessa direzione), mai si avvicina: lo zoom resta tuo
  const ensureFit = all => {
    if (!corners.length) return;
    for (let i = 0; i < 8; i++) {
      const m = reach(all);
      if (m <= LIMIT) break;
      camera.position.sub(controls.target).multiplyScalar(Number.isFinite(m) ? m / LIMIT * 1.02 : 1.5).add(controls.target);
    }
    const d = camera.position.distanceTo(controls.target);
    if (d > controls.maxDistance) controls.maxDistance = d * 1.2;
  };
  // cambia misura (finestra, divisori del laboratorio): stesse proporzioni, quindi niente deformazioni. L'angolo da cui la
  // guardi non cambia e la distanza segue la nuova forma (come l'inquadratura iniziale); se prima si vedeva tutto, resta
  // tutto in vista. Si ridisegna subito: mentre trascini un divisore non passa nessun fotogramma vuoto
  const fitOf = a => Math.max(content.size[1] * 1.05, content.size[0] / a * 1.05);
  const ro = new ResizeObserver(() => {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h || !alive) return;
    const a0 = camera.aspect, a = w / h, spin = controls.autoRotate;
    const whole = !!content && a0 > 0 && reach(spin) <= LIMIT + 0.03;
    renderer.setSize(w, h, false);
    if (content && a0 > 0 && Math.abs(a - a0) > 1e-4) {
      const k = fitOf(a) / fitOf(a0);
      if (Number.isFinite(k) && k > 0) {
        camera.position.sub(controls.target).multiplyScalar(k).add(controls.target);
        if (home) home.pos.sub(home.target).multiplyScalar(k).add(home.target);
      }
    }
    camera.aspect = a; camera.updateProjectionMatrix();
    if (whole) ensureFit(spin);
    if (visible) { o.beforeRender?.(); renderer.render(scene, camera); }
    loop();
  });
  ro.observe(el);
  // fuori schermo (o nascosta) non si disegna; tolta dalla pagina, libera la scheda grafica
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!el.isConnected) return stage.dispose();
    visible = e.isIntersecting;
    if (visible) loop();
  }));
  io.observe(el);

  // ---- tocchi (senza trascinare) e passaggi del mouse: li interpreta chi usa la vista
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let down = null;
  renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    down = null;
    o.onClick?.(e);
  });
  const hov = el.querySelector('.c3-hov');
  let hovT = 0;
  renderer.domElement.addEventListener('pointermove', e => {
    if (hovT || e.buttons) return;
    hovT = requestAnimationFrame(() => { hovT = 0; if (alive) o.onHover?.(e); });
  });
  renderer.domElement.addEventListener('pointerleave', () => { hov.hidden = true; });

  // ---- pulsanti: "Ruota", vista iniziale, zoom
  el.querySelector('.c3-ui').addEventListener('click', e => {
    const b = e.target.closest('[data-c3]'); if (!b) return;
    const k = b.dataset.c3;
    // girando, tutto resta in vista a ogni angolo (se serve la camera si allontana un poco)
    if (k === 'rot') { controls.autoRotate = !controls.autoRotate; b.classList.toggle('on', controls.autoRotate); if (controls.autoRotate) ensureFit(true); loop(); }
    if (k === 'home' && home) { camera.position.copy(home.pos); controls.target.copy(home.target); controls.update(); ensureFit(controls.autoRotate); loop(); }
    if (k === 'in' || k === 'out') {
      const t = controls.target, f = k === 'in' ? 0.8 : 1.25;
      camera.position.sub(t).multiplyScalar(f).add(t);
      const d = camera.position.distanceTo(t);
      if (d < controls.minDistance || d > controls.maxDistance) camera.position.sub(t).setLength(Math.max(controls.minDistance, Math.min(controls.maxDistance, d))).add(t);
      controls.update(); loop();
    }
  });

  const stage = {
    el, scene, camera, controls, renderer, hov, loop,
    get alive() { return alive; },
    // cosa c'è sotto il puntatore (tra gli oggetti dati)
    hits(ev, objects) {
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      return ray.intersectObjects(objects, true);
    },
    // il suggerimento accanto al puntatore (html già sicuro), oppure nascosto con html vuoto
    tip(html, ev) {
      if (!html) { hov.hidden = true; return; }
      const r = el.getBoundingClientRect();
      hov.innerHTML = html;
      hov.hidden = false;
      hov.style.left = Math.max(6, Math.min(r.width - hov.offsetWidth - 6, ev.clientX - r.left + 12)) + 'px';
      hov.style.top = Math.max(6, ev.clientY - r.top - 30) + 'px';
    },
    // mette in scena root (size = [larghezza, profondità] da inquadrare; dir = da dove guarda la camera, moltiplicato per
    // la distanza). keep: tiene l'angolo e la distanza di adesso (es. cambiando il tipo di modello), allontanandosi solo se serve
    setContent(root, { size, dir = V(0.18, 0.78, 0.72), keep = false }) {
      if (content) scene.remove(content.root);
      const had = !!content && !!home;
      content = { root, size };
      scene.add(root);
      corners = boxCorners(root);
      if (keep && had) { ensureFit(controls.autoRotate); loop(); return; }
      // inquadratura: tutto, anche in una finestra stretta (la larghezza conta in base alle proporzioni)
      const aspect = el.clientWidth && el.clientHeight ? el.clientWidth / el.clientHeight : 1.6;
      camera.aspect = aspect; camera.updateProjectionMatrix();
      const [w, d] = size, fit = Math.max(d * 1.05, w / aspect * 1.05);
      const dist = fit / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.12;
      home = { pos: dir.clone().multiplyScalar(dist), target: V(0, 0, 0) };
      camera.position.copy(home.pos); controls.target.copy(home.target); controls.update();
      // in uno spazio molto basso o stretto la stima sopra non basta: si controlla su quello che c'è davvero
      ensureFit(controls.autoRotate);
      home.pos.copy(camera.position);
      loop();
    },
    clearContent() {
      if (content) {
        scene.remove(content.root);
        // chi lo chiede (o.libera) fa liberare geometrie, materiali e texture della scena tolta: senza, ogni cursore mosso
        // lascia la sua scena nella memoria della scheda grafica. o.libera(risorsa) dice quali si possono liberare
        // (quelle condivise e riusate restano)
        if (o.libera) {
          const fatte = new Set(), libera = r => { if (r && !fatte.has(r) && o.libera(r)) { fatte.add(r); r.dispose(); } };
          content.root.traverse(ob => {
            libera(ob.geometry);
            for (const m of [].concat(ob.material || [])) {
              if (m && o.libera(m)) for (const k in m) if (m[k] && m[k].isTexture) libera(m[k]);
              libera(m);
            }
          });
        }
      }
      content = null; corners = [];
    },
    // PNG su fondo chiaro, a risoluzione doppia
    async exportPNG() {
      const pr = renderer.getPixelRatio();
      renderer.setPixelRatio(Math.max(2, pr));
      renderer.setSize(el.clientWidth, el.clientHeight, false);
      o.beforeRender?.();
      renderer.render(scene, camera);
      const src = renderer.domElement, out = document.createElement('canvas');
      out.width = src.width; out.height = src.height;
      const g = out.getContext('2d'), grad = g.createLinearGradient(0, 0, 0, out.height), [c0, c1] = o.bg || ['#f1f4f8', '#cfd8e3'];
      grad.addColorStop(0, c0); grad.addColorStop(1, c1);
      g.fillStyle = grad; g.fillRect(0, 0, out.width, out.height);
      g.drawImage(src, 0, 0);
      renderer.setPixelRatio(pr); renderer.setSize(el.clientWidth, el.clientHeight, false); loop();
      return { blob: await new Promise(r => out.toBlob(r, 'image/png')), ext: 'png' };
    },
    dispose() {
      if (!alive) return;
      alive = false;
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); controls.dispose();
      try { o.onDispose?.(); } catch { }
      stage.clearContent();
      env.dispose();
      renderer.dispose(); renderer.forceContextLoss();
      el.remove();
    },
  };
  return stage;
}

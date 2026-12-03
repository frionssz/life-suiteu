// ============ MOLECOLE: DISPOSIZIONE IN 2D (Laboratorio molecole) ============
// Dove va ogni atomo sul foglio, come nei libri:
// - struttura di Lewis: tutti gli atomi, con i legami a croce attorno agli atomi con quattro domini (come CH4 e NH3),
//   a 120° negli atomi trigonali, in linea negli atomi sp; le molecole piegate (H2O, SO2) restano piegate;
// - formula a scheletro (solo per l'organica): i carboni sono i vertici di una linea a zig-zag, gli idrogeni sui
//   carboni non si scrivono, quelli sugli altri atomi sì (OH, NH2);
// - gli anelli sono poligoni regolari, quelli fusi condividono un lato; gabbie e ponti (cubano, adamantano) vengono
//   dalla vista 3D proiettata;
// - i doppi legami rispettano E/Z; gli stereocentri hanno il cuneo (pieno = verso di te, tratteggiato = dietro);
// - ioni e sali: ogni ione per conto suo, uno accanto all'altro.
// Unità: la lunghezza di un legame = 1. Le direzioni dei doppietti si calcolano al momento del disegno (renderer).
import { descrittoreRS } from './chem.js';

const RAD = Math.PI / 180;
const ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const at = (p, t, d = 1) => [p[0] + d * Math.cos(t), p[1] + d * Math.sin(t)];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const norm = t => { while (t <= -Math.PI) t += 2 * Math.PI; while (t > Math.PI) t -= 2 * Math.PI; return t; };

// formula a scheletro solo per le molecole organiche vere (almeno 3 carboni, o un anello di carboni)
export function organica(an) {
  const nC = an.atoms.filter(a => a.e.s === 'C').length;
  return nC >= 3 || (an.anelli || []).some(r => r.atoms.some(i => an.atoms[i].e.s === 'C'));
}

// ---------------------------------------------------------------- anelli in 2D
function sistemi(an, visibili) {
  const rings = (an.anelli || []).filter(r => r.atoms.every(i => visibili.has(i)));
  const groups = [];
  rings.forEach(r => {
    const hit = groups.filter(g => g.rings.some(x => x.atoms.some(i => r.atoms.includes(i))));
    const g = { rings: [r], atoms: new Set(r.atoms) };
    for (const h of hit) { h.rings.forEach(x => g.rings.push(x)); h.atoms.forEach(i => g.atoms.add(i)); groups.splice(groups.indexOf(h), 1); }
    groups.push(g);
  });
  return groups.sort((x, y) => y.atoms.size - x.atoms.size);
}
const gabbia = g => {
  for (const i of g.atoms) if (g.rings.filter(r => r.atoms.includes(i)).length >= 3) return true;
  for (let x = 0; x < g.rings.length; x++) for (let y = x + 1; y < g.rings.length; y++) if (g.rings[x].atoms.filter(i => g.rings[y].atoms.includes(i)).length >= 3) return true;
  return false;
};
// poligoni regolari: il primo con un vertice in alto, i fusi dall'altra parte del lato in comune, gli spiro all'esterno
function anelli2D(g) {
  const P = new Map(), ordered = g.rings.slice().sort((a, b) => b.atoms.length - a.atoms.length);
  const first = ordered[0], n0 = first.atoms.length, R0 = 1 / (2 * Math.sin(Math.PI / n0));
  first.atoms.forEach((i, k) => P.set(i, at([0, 0], Math.PI / 2 + 2 * Math.PI * k / n0, R0)));
  const done = new Set([first]);
  for (let pass = 0; pass < 20 && done.size < ordered.length; pass++) {
    for (const r of ordered) {
      if (done.has(r)) continue;
      const have = r.atoms.filter(i => P.has(i)), n = r.atoms.length, R = 1 / (2 * Math.sin(Math.PI / n));
      if (!have.length) continue;
      const cen = [...P.values()].reduce((s, p) => [s[0] + p[0] / P.size, s[1] + p[1] / P.size], [0, 0]);
      if (have.length === 2) {
        const [x, y] = have, ix = r.atoms.indexOf(x), iy = r.atoms.indexOf(y);
        if (Math.abs(ix - iy) !== 1 && Math.abs(ix - iy) !== n - 1) continue;
        const px = P.get(x), py = P.get(y), mid = [(px[0] + py[0]) / 2, (px[1] + py[1]) / 2];
        let out = ang(cen, mid);
        // dalla parte opposta al centro di ciò che c'è già, perpendicolare al lato
        const edge = ang(px, py), perp1 = edge + Math.PI / 2, perp2 = edge - Math.PI / 2;
        out = Math.abs(norm(perp1 - out)) < Math.abs(norm(perp2 - out)) ? perp1 : perp2;
        const c = at(mid, out, R * Math.cos(Math.PI / n));
        const tx = ang(c, px), ty = ang(c, py), s = norm(ty - tx) > 0 ? 1 : -1;
        const dir = r.atoms[(iy + 1) % n] === x ? -1 : 1;
        for (let k = 1; k <= n - 2; k++) {
          const i = r.atoms[((iy + dir * k) % n + n) % n];
          if (!P.has(i)) P.set(i, at(c, ty + s * k * 2 * Math.PI / n, R));
        }
        done.add(r);
      } else if (have.length === 1) {
        const x = have[0], px = P.get(x), out = ang(cen, px), c = at(px, out, R), ix = r.atoms.indexOf(x);
        for (let k = 1; k < n; k++) { const i = r.atoms[(ix + k) % n]; if (!P.has(i)) P.set(i, at(c, out + Math.PI + 2 * Math.PI * k / n, R)); }
        done.add(r);
      }
    }
  }
  return P;
}
// gabbie: la vista 3D proiettata sul piano che la mostra meglio (le due direzioni più larghe)
function proietta(ids, pos3) {
  const P = ids.map(i => pos3[i]), n = P.length, c = [0, 1, 2].map(k => P.reduce((s, p) => s + p[k], 0) / n);
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  P.forEach(p => { const d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]]; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += d[a] * d[b]; });
  // due autovettori principali con le potenze iterate (deflazione)
  const pot = (M, skip) => { let v = [0.3, 0.7, 0.6]; for (let it = 0; it < 80; it++) { let w = [0, 1, 2].map(a => M[a][0] * v[0] + M[a][1] * v[1] + M[a][2] * v[2]); if (skip) { const d = w[0] * skip[0] + w[1] * skip[1] + w[2] * skip[2]; w = w.map((x, k) => x - d * skip[k]); } const l = Math.hypot(...w) || 1; v = w.map(x => x / l); } return v; };
  const e1 = pot(C), e2 = pot(C, e1);
  // una piccola rotazione per non avere atomi uno sopra l'altro (come in un disegno in prospettiva)
  const m = new Map();
  ids.forEach((i, k) => { const d = [P[k][0] - c[0], P[k][1] - c[1], P[k][2] - c[2]]; m.set(i, [d[0] * e1[0] + d[1] * e1[1] + d[2] * e1[2], d[0] * e2[0] + d[1] * e2[1] + d[2] * e2[2]]); });
  return m;
}

// ---------------------------------------------------------------- la disposizione completa
// an: analisi di chem.js; scheletro: formula a scheletro; geo: la geometria 3D (per gabbie e cunei), facoltativa
export function disposizione2D(an, { scheletro = false, geo = null } = {}) {
  const N = an.atoms.length;
  const pesante = i => an.atoms[i].e.s !== 'H';
  // gli atomi da disegnare: nella formula a scheletro solo quelli pesanti (gli H vanno nell'etichetta dell'atomo)
  const vis = new Set(an.atoms.map(a => a.i).filter(i => !scheletro || pesante(i)));
  const nb = i => an.atoms[i].cov.filter(x => vis.has(x.j));
  const pos = new Array(N).fill(null);
  const parti = [];
  for (const comp of an.componenti) {
    const ids = comp.atoms.filter(i => vis.has(i));
    if (!ids.length) continue;
    const P = new Map(), parent = new Map(), lato = new Map();
    const sys = sistemi(an, new Set(ids));
    // 1. il sistema di anelli più grande al centro
    const placeSys = (g, anchor = null) => {
      let M = gabbia(g) && geo ? proietta([...g.atoms], geo.pos) : anelli2D(g);
      if (gabbia(g) && geo) { // riporta i legami a lunghezza 1 in media
        let s = 0, k = 0;
        for (const i of g.atoms) for (const x of nb(i)) if (g.atoms.has(x.j) && i < x.j) { s += dist(M.get(i), M.get(x.j)); k++; }
        const f = k ? k / s : 1; for (const [i, p] of M) M.set(i, [p[0] * f, p[1] * f]);
      }
      if (anchor) {
        // il blocco attaccato a un atomo già messo: ruotato perché il legame esca dal lato giusto
        const { a, c, pc } = anchor;
        const cen = [...M.values()].reduce((s, p) => [s[0] + p[0] / M.size, s[1] + p[1] / M.size], [0, 0]);
        const t0 = ang(cen, M.get(c)), t1 = ang(pc, P.get(a)), rot = t1 - t0;
        const mc = M.get(c);
        for (const [i, p] of M) { const d = [p[0] - mc[0], p[1] - mc[1]], r = [d[0] * Math.cos(rot) - d[1] * Math.sin(rot), d[0] * Math.sin(rot) + d[1] * Math.cos(rot)]; P.set(i, [pc[0] + r[0], pc[1] + r[1]]); }
      } else for (const [i, p] of M) P.set(i, p);
    };
    const sysOf = new Map();
    sys.forEach(g => g.atoms.forEach(i => sysOf.set(i, g)));
    const placed = new Set();
    let queue = [];
    if (sys.length) { placeSys(sys[0]); sys[0].atoms.forEach(i => { placed.add(i); queue.push(i); }); }
    else {
      // radice: in una catena lunga un capo della catena (si legge da sinistra a destra), altrimenti l'atomo centrale
      const heavy = ids.filter(pesante), base = heavy.length ? heavy : ids;
      const far = s => { const d = new Map([[s, 0]]), q = [s]; while (q.length) { const x = q.shift(); for (const y of nb(x)) if (!d.has(y.j) && base.includes(y.j)) { d.set(y.j, d.get(x) + 1); q.push(y.j); } } let best = s; for (const [k, v] of d) if (v > d.get(best)) best = k; return [best, d.get(best)]; };
      const [e1] = far(base[0]), [e2, diam] = far(e1);
      let root;
      if (diam >= 3 || (scheletro && diam >= 2)) root = an.atoms[e1].e.s === 'C' || an.atoms[e2].e.s !== 'C' ? e1 : e2;
      else root = base.slice().sort((x, y) => nb(y).length - nb(x).length || (an.atoms[x].e.en ?? 9) - (an.atoms[y].e.en ?? 9))[0];
      P.set(root, [0, 0]); placed.add(root); queue = [root];
      lato.set(root, 1);
    }
    // percorso principale (per tenere dritta la catena)
    const principale = new Set();
    {
      const heavy = ids.filter(pesante);
      if (heavy.length > 2) {
        const bfs = s => { const prev = new Map([[s, null]]), q = [s]; let last = s; while (q.length) { const x = q.shift(); last = x; for (const y of nb(x)) if (!prev.has(y.j) && pesante(y.j)) { prev.set(y.j, x); q.push(y.j); } } return { last, prev }; };
        const a = bfs(heavy[0]).last, { last: b, prev } = bfs(a);
        for (let x = b; x != null; x = prev.get(x)) principale.add(x);
      }
    }
    // 2. atomo per atomo
    while (queue.length) {
      const a = queue.shift(), A = an.atoms[a];
      const kids = nb(a).map(x => x.j).filter(j => !placed.has(j));
      if (!kids.length) continue;
      const done = nb(a).map(x => x.j).filter(j => placed.has(j));
      const n = nb(a).length, sn = A.vsepr?.SN ?? n, lp = A.lp || 0;
      // l'ordine dei figli: prima chi continua la catena principale, poi gli atomi pesanti, poi gli idrogeni
      kids.sort((x, y) => (principale.has(y) - principale.has(x)) || (pesante(y) - pesante(x)) || (an.atoms[y].e.z - an.atoms[x].e.z));
      let slots;
      if (!done.length) {
        // radice: con il primo figlio verso destra
        if (scheletro) slots = n === 1 ? [30 * RAD] : n === 2 ? [30 * RAD, 150 * RAD] : Array.from({ length: n }, (_, k) => (30 + 360 * k / n) * RAD);
        else if (n === 1) slots = [0];
        else if (n === 2) slots = sn === 4 ? [-38 * RAD, -142 * RAD] : sn === 3 ? [-30 * RAD, -150 * RAD] : [0, Math.PI];   // piegata (H2O, SO2) o lineare
        else if (n === 3) slots = sn >= 4 ? [0, Math.PI, -Math.PI / 2] : [Math.PI / 2, Math.PI / 2 + 2 * Math.PI / 3, Math.PI / 2 + 4 * Math.PI / 3];   // piramidale e a T: doppietti in alto
        else if (n === 4) slots = [0, Math.PI / 2, Math.PI, -Math.PI / 2];   // a croce (CH4, XeF4, SF4)
        else slots = Array.from({ length: n }, (_, k) => Math.PI / 2 + 2 * Math.PI * k / n);
      } else if (sysOf.has(a) && done.every(j => sysOf.get(j) === sysOf.get(a))) {
        // atomo di un anello: i sostituenti verso l'esterno (bisettrice esterna)
        const us = done.map(j => ang(P.get(a), P.get(j)));
        const sx = us.reduce((s, t) => s + Math.cos(t), 0), sy = us.reduce((s, t) => s + Math.sin(t), 0);
        const out = Math.atan2(-sy, -sx);
        slots = kids.length === 1 ? [out] : kids.length === 2 ? [out - 32 * RAD, out + 32 * RAD] : kids.map((_, k) => out + (k - (kids.length - 1) / 2) * 40 * RAD);
      } else {
        const back = ang(P.get(a), P.get(done[0]));
        const s = -(lato.get(done[0]) || 1);
        lato.set(a, s);
        if (sn === 2 || (n === 2 && A.vsepr?.SN === 2)) slots = [back + Math.PI];
        else if (scheletro) {
          slots = n === 2 ? [back + s * 120 * RAD] : n === 3 ? [back + s * 120 * RAD, back - s * 120 * RAD] : n === 4 ? [back + Math.PI, back + s * 90 * RAD, back - s * 90 * RAD] : Array.from({ length: n - 1 }, (_, k) => back + 2 * Math.PI * (k + 1) / n);
        } else if (n === 2) slots = [back + s * 120 * RAD];                                // piegato
        else if (n === 3 && sn === 4 && lp) slots = [back + Math.PI / 2, back - Math.PI / 2];   // piramidale: doppietto davanti
        else if (n === 3) slots = [back + s * 120 * RAD, back - s * 120 * RAD];
        else if (n === 4) slots = [back + Math.PI, back + Math.PI / 2, back - Math.PI / 2]; // a croce
        else slots = Array.from({ length: n - 1 }, (_, k) => back + 2 * Math.PI * (k + 1) / n);
        // se mancano posti (atomi con più vicini già messi), si dividono gli spazi rimasti
        if (slots.length < kids.length) slots = Array.from({ length: kids.length }, (_, k) => back + 2 * Math.PI * (k + 1) / (kids.length + 1));
      }
      // doppio legame con E/Z: il sostituente "importante" dalla parte voluta
      kids.forEach((j, k) => {
        let t = slots[k % slots.length];
        const g = sysOf.get(j);
        if (g && !placedSys(g, P)) {
          const pc = at(P.get(a), t);
          placeSys(g, { a, c: j, pc });
          g.atoms.forEach(i => { if (!placed.has(i)) { placed.add(i); queue.push(i); parent.set(i, a); } });
          return;
        }
        P.set(j, at(P.get(a), t)); placed.add(j); parent.set(j, a); queue.push(j);
      });
      ezSistema(an, a, P, nb);
    }
    // 3. sovrapposizioni: si ribalta un ramo attorno al suo legame finché non ci sono atomi uno sull'altro
    sistemaSovrapposizioni(an, ids, P, parent, nb, sysOf);
    parti.push({ comp, ids, P });
  }
  // le parti una accanto all'altra (ioni di un sale: il catione in mezzo se ci sono più anioni)
  let ordered = parti;
  if (an.tipo === 'composto ionico' && parti.length > 2) {
    const cat = parti.filter(p => p.comp.carica > 0), anions = parti.filter(p => p.comp.carica < 0);
    if (cat.length === 1) { const half = Math.ceil(anions.length / 2); ordered = [...anions.slice(0, half), cat[0], ...anions.slice(half)]; }
    else ordered = [...cat, ...anions];
  } else if (an.tipo === 'composto ionico') ordered = parti.slice().sort((x, y) => y.comp.carica - x.comp.carica);
  let x0 = 0;
  for (const p of ordered) {
    const xs = [...p.P.values()].map(q => q[0]), ys = [...p.P.values()].map(q => q[1]);
    const minx = Math.min(...xs), maxx = Math.max(...xs), cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const gap = an.tipo === 'composto ionico' ? 1.9 : 1.6;
    for (const [i, q] of p.P) pos[i] = [q[0] - minx + x0, q[1] - cy];
    x0 += maxx - minx + gap;
  }
  const cunei = geo ? cuneiStereo(an, pos, geo, vis, scheletro) : new Map();
  return { pos, visibili: vis, scheletro, cunei, parti: ordered.map(p => p.ids) };
}
const placedSys = (g, P) => [...g.atoms].some(i => P.has(i));

// doppio legame E/Z: se il sostituente "importante" di a è dalla parte sbagliata rispetto a quello dell'altro atomo,
// i figli di a si specchiano attorno all'asse del legame
function ezSistema(an, a, P, nb) {
  for (const d of an.stereo?.doppi || []) {
    if (d.a !== a && d.c !== a) continue;
    const other = d.a === a ? d.c : d.a, topA = d.a === a ? d.ta : d.tb, topO = d.a === a ? d.tb : d.ta;
    if (!P.has(other) || !P.has(topA) || !P.has(topO)) continue;
    const pa = P.get(a), po = P.get(other);
    const side = q => Math.sign((pa[0] - po[0]) * (q[1] - po[1]) - (pa[1] - po[1]) * (q[0] - po[0]));
    const cis = side(P.get(topA)) === side(P.get(topO));
    const voluto = d.voluto || 'E';
    if ((voluto === 'Z') === cis) continue;
    // specchio dei sostituenti di a (non l'altro atomo del doppio legame)
    const t = ang(po, pa);
    for (const { j } of nb(a)) {
      if (j === other || !P.has(j)) continue;
      const q = P.get(j), r = [q[0] - pa[0], q[1] - pa[1]], c2 = Math.cos(2 * t), s2 = Math.sin(2 * t);
      P.set(j, [pa[0] + r[0] * c2 + r[1] * s2, pa[1] + r[0] * s2 - r[1] * c2]);
    }
  }
}

function sistemaSovrapposizioni(an, ids, P, parent, nb, sysOf) {
  const lim = 0.55;
  const conta = () => { let n = 0; for (let x = 0; x < ids.length; x++) for (let y = x + 1; y < ids.length; y++) { const a = ids[x], b = ids[y]; if (!P.has(a) || !P.has(b)) continue; if (nb(a).some(q => q.j === b)) continue; if (dist(P.get(a), P.get(b)) < lim) n++; } return n; };
  let tot = conta();
  if (!tot) return;
  const discendenti = r => { const out = new Set([r]), q = [r]; while (q.length) { const x = q.shift(); for (const [k, p] of parent) if (p === x && !out.has(k)) { out.add(k); q.push(k); } } return out; };
  for (let it = 0; it < 30 && tot; it++) {
    let improved = false;
    for (const [c, p] of parent) {
      if (sysOf.get(c) && sysOf.get(c) === sysOf.get(p)) continue;
      const sub = discendenti(c), pp = P.get(p), t = ang(pp, P.get(c));
      const save = new Map([...sub].map(i => [i, P.get(i)]));
      // specchio del ramo attorno al legame p–c
      const c2 = Math.cos(2 * t), s2 = Math.sin(2 * t);
      for (const i of sub) { const q = P.get(i), r = [q[0] - pp[0], q[1] - pp[1]]; P.set(i, [pp[0] + r[0] * c2 + r[1] * s2, pp[1] + r[0] * s2 - r[1] * c2]); }
      const now = conta();
      if (now < tot) { tot = now; improved = true; } else for (const [i, q] of save) P.set(i, q);
    }
    if (!improved) break;
  }
}

// cunei degli stereocentri: su un legame verso un sostituente fuori dagli anelli (nella Lewis l'idrogeno), pieno se
// quel sostituente viene verso di te, tratteggiato se va dietro, perché la configurazione R/S sia quella del modello 3D
function cuneiStereo(an, pos, geo, vis, scheletro) {
  const out = new Map();
  const inRing = (x, y) => (an.anelli || []).some(r => r.atoms.includes(x) && r.atoms.includes(y));
  for (const c of an.stereo?.centri || []) {
    const ordine = c.ordine, center = c.i;
    if (!pos[center]) continue;
    const vero = descrittoreRS(geo.pos, center, ordine);
    const cand = an.atoms[center].cov.map(x => x.j).filter(j => vis.has(j) && pos[j] && !inRing(center, j))
      .sort((x, y) => (scheletro ? 0 : (an.atoms[x].e.s === 'H' ? -1 : 0) - (an.atoms[y].e.s === 'H' ? -1 : 0)) || an.atoms[x].e.z - an.atoms[y].e.z);
    if (!cand.length) continue;
    const w = cand[0];
    // i quattro vicini in uno pseudo-3D: il legame scelto in su, l'idrogeno nascosto (se c'è) dalla parte opposta
    const pseudo = z => {
      const p = pos.map(q => (q ? [q[0], q[1], 0] : null));
      p[w] = [pos[w][0], pos[w][1], z];
      for (const j of an.atoms[center].cov.map(x => x.j)) if (!pos[j]) {
        const drawn = an.atoms[center].cov.map(x => x.j).filter(k => pos[k]);
        const sx = drawn.reduce((s, k) => s + pos[k][0] - pos[center][0], 0), sy = drawn.reduce((s, k) => s + pos[k][1] - pos[center][1], 0);
        p[j] = [pos[center][0] - 0.3 * sx, pos[center][1] - 0.3 * sy, -z];
      }
      return p;
    };
    out.set(an.bonds.find(b => (b.a === center && b.b === w) || (b.b === center && b.a === w)).i, { da: center, tipo: descrittoreRS(pseudo(1), center, ordine) === vero ? 'su' : 'giu' });
  }
  return out;
}

// le direzioni dei doppietti (e degli elettroni spaiati) attorno a un atomo, negli spazi più grandi tra i legami
export function direzioniLibere(angoliLegami, k) {
  if (!k) return [];
  if (!angoliLegami.length) return Array.from({ length: k }, (_, i) => Math.PI / 2 + 2 * Math.PI * i / k);
  const a = angoliLegami.map(norm).sort((x, y) => x - y);
  const gaps = a.map((t, i) => { const nx = i + 1 < a.length ? a[i + 1] : a[0] + 2 * Math.PI; return { from: t, size: nx - t, n: 0 }; });
  for (let i = 0; i < k; i++) gaps.reduce((b, g) => (g.size / (g.n + 1) > b.size / (b.n + 1) ? g : b)).n++;
  const out = [];
  for (const g of gaps) for (let j = 1; j <= g.n; j++) out.push(g.from + g.size * j / (g.n + 1));
  return out;
}

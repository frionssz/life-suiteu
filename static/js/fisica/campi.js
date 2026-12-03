// ============ LABORATORIO FISICA: I CAMPI (fase 3) ============
// Campo elettrico e potenziale di cariche puntiformi per sovrapposizione esatta (legge di Coulomb), linee di campo,
// curve equipotenziali (2D) e superfici equipotenziali (3D). Tutto scritto qui, senza librerie:
// - linee di campo: RK4 sulla direzione del campo (dx/ds = E/|E|), con passo adattivo: piccolo vicino alle cariche e
//   dimezzato quando in un passo la direzione gira troppo. Partono dalle cariche positive, in numero proporzionale alla
//   carica (dalle negative, all'indietro, se la carica totale è negativa) e si fermano su una carica, fuori dal riquadro
//   allargato o in un punto dove il campo si annulla;
// - curve di livello: marching squares su una griglia, con i segmenti uniti in linee (per disegnarle e scriverci il valore);
// - superfici: marching tetrahedra (ogni cubo della griglia diviso in 6 tetraedri), con la normale data dal campo.
// Vicino a una carica il campo diverge: sotto un raggio minimo non si calcolano valori (lo decide chi chiama).
import { COSTANTI } from './unita.js';

const K = COSTANTI.k;

// ---------------------------------------------------------------- campo e potenziale
// sorg: [{ q, p: [x, y, z] }]. Restituisce E (N/C), V (V), la distanza dalla carica più vicina e il suo indice
export function campo(sorg, x, y, z = 0) {
  let Ex = 0, Ey = 0, Ez = 0, V = 0, rmin = Infinity, imin = -1;
  for (let i = 0; i < sorg.length; i++) {
    const s = sorg[i], dx = x - s.p[0], dy = y - s.p[1], dz = z - s.p[2], r2 = dx * dx + dy * dy + dz * dz, r = Math.sqrt(r2);
    if (r < rmin) { rmin = r; imin = i; }
    if (s.q === 0) continue;
    if (r === 0) return { E: [NaN, NaN, NaN], V: NaN, rmin: 0, imin: i };
    const kq = K * s.q, r3 = r2 * r;
    Ex += kq * dx / r3; Ey += kq * dy / r3; Ez += kq * dz / r3; V += kq / r;
  }
  return { E: [Ex, Ey, Ez], V, rmin, imin };
}
// solo il potenziale (per le griglie): veloce, con un tetto vicino alle cariche (dove diverge)
export function potenziale(sorg, x, y, z, tetto) {
  let V = 0;
  for (let i = 0; i < sorg.length; i++) {
    const s = sorg[i], dx = x - s.p[0], dy = y - s.p[1], dz = z - s.p[2];
    V += K * s.q / Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  return Number.isFinite(V) ? Math.max(-tetto, Math.min(tetto, V)) : (V > 0 ? tetto : -tetto);
}
// le cariche nello stesso punto diventano una sola (sommate); membri: gli indici di partenza
export function unisci(cariche, tol) {
  const sorg = [];
  cariche.forEach((c, i) => {
    const p = [c.x, c.y, c.z || 0];
    const s = sorg.find(o => Math.hypot(o.p[0] - p[0], o.p[1] - p[1], o.p[2] - p[2]) <= tol);
    if (s) { s.q += c.q; s.membri.push(i); } else sorg.push({ q: c.q, p, membri: [i] });
  });
  return sorg;
}

// ---------------------------------------------------------------- linee di campo
// o: { box: [x0, y0, x1, y1] (quello che si vede), d3: false (nel piano z = 0) | true (nello spazio), n0: linee della
// carica più grande, rStop: raggio attorno a una carica dove la linea finisce }. Restituisce [{ pts, da, a }]: i punti
// [x, y, z] in ordine dal + al −, la carica di partenza e quella d'arrivo (o null se esce)
export function lineeCampo(sorg, o) {
  const attive = sorg.filter(s => s.q !== 0);
  if (!attive.length) return [];
  const [x0, y0, x1, y1] = o.box, w = x1 - x0, h = y1 - y0, diag = Math.hypot(w, h), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const Q = attive.reduce((a, s) => a + s.q, 0), segno = Q >= 0 ? 1 : -1;
  const qmax = Math.max(...attive.map(s => Math.abs(s.q)));
  const rStop = o.rStop ?? diag * 0.012, hmax = diag / 70, hmin = Math.min(rStop * 0.05, diag * 1e-5);
  const lontano = 3.2 * Math.max(w, h), Lmax = 14 * diag;
  const d3 = !!o.d3, n0 = o.n0 ?? (d3 ? 30 : 16);
  // la direzione del campo (all'indietro se si parte dalle negative); null dove non è definita
  const u = (p, out) => {
    const c = campo(sorg, p[0], p[1], d3 ? p[2] : 0), E = c.E, m = Math.hypot(E[0], E[1], d3 ? E[2] : 0);
    if (!(m > 0) || !Number.isFinite(m)) return null;
    out[0] = segno * E[0] / m; out[1] = segno * E[1] / m; out[2] = d3 ? segno * E[2] / m : 0;
    return c;
  };
  const linee = [], k1 = [0, 0, 0], k2 = [0, 0, 0], k3 = [0, 0, 0], k4 = [0, 0, 0], q = [0, 0, 0];
  sorg.forEach((s, is) => {
    if (s.q === 0 || Math.sign(s.q) !== segno) return;
    const n = Math.max(d3 ? 3 : 2, Math.round(n0 * Math.abs(s.q) / qmax));
    const semi = [];
    if (d3) {
      // punti di partenza uniformi sulla sfera (spirale di Fibonacci)
      const oro = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < n; i++) { const zz = 1 - 2 * (i + 0.5) / n, rr = Math.sqrt(1 - zz * zz); semi.push([rr * Math.cos(oro * i), rr * Math.sin(oro * i), zz]); }
    } else for (let i = 0; i < n; i++) { const a = 2 * Math.PI * i / n; semi.push([Math.cos(a), Math.sin(a), 0]); }
    for (const dir of semi) {
      const p = [s.p[0] + dir[0] * rStop, s.p[1] + dir[1] * rStop, (d3 ? s.p[2] : 0) + dir[2] * rStop];
      const pts = [[...s.p], [...p]];
      let L = 0, a = null, h = Math.min(hmax, rStop * 0.5), passi = 0, prec = null;
      while (passi++ < 5000) {
        const c0 = u(p, k1);
        if (!c0) break;
        // il passo: una frazione della distanza dalla carica più vicina (piccolo dove il campo cambia in fretta)
        h = Math.max(hmin, Math.min(hmax, 0.22 * c0.rmin, h * 1.6));
        let ok = false;
        for (let prova = 0; prova < 8; prova++) {
          for (let i = 0; i < 3; i++) q[i] = p[i] + 0.5 * h * k1[i];
          if (!u(q, k2)) break;
          for (let i = 0; i < 3; i++) q[i] = p[i] + 0.5 * h * k2[i];
          if (!u(q, k3)) break;
          for (let i = 0; i < 3; i++) q[i] = p[i] + h * k3[i];
          if (!u(q, k4)) break;
          // la direzione gira di più di 0,15 rad nel passo: passo dimezzato
          const cos = k1[0] * k4[0] + k1[1] * k4[1] + k1[2] * k4[2];
          if (cos < 0.989 && h > hmin * 1.01) { h = Math.max(hmin, h / 2); continue; }
          ok = true;
          break;
        }
        if (!ok) break;
        for (let i = 0; i < 3; i++) p[i] += h / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
        L += h;
        // in un punto dove il campo si annulla la direzione si rovescia: la linea finisce lì
        if (prec && prec[0] * k1[0] + prec[1] * k1[1] + prec[2] * k1[2] < -0.3) break;
        prec = [k1[0], k1[1], k1[2]];
        pts.push([p[0], p[1], p[2]]);
        const c = campo(sorg, p[0], p[1], d3 ? p[2] : 0);
        if (c.rmin < rStop && c.imin !== is) { a = c.imin; pts.push([...sorg[c.imin].p]); break; }
        if (c.rmin < rStop * 0.5 && L > 4 * rStop) { a = c.imin; break; }
        if (Math.abs(p[0] - cx) > lontano || Math.abs(p[1] - cy) > lontano || Math.abs(p[2]) > lontano || L > Lmax) break;
      }
      // con la carica totale negativa le linee sono state seguite all'indietro: si girano, dal + al −
      linee.push(segno > 0 ? { pts, da: is, a } : { pts: pts.reverse(), da: a, a: is });
    }
  });
  return linee;
}

// ---------------------------------------------------------------- griglie
// la griglia dei valori di f(x, y) su box, con nx × ny celle
export function griglia2d(f, box, nx, ny) {
  const [x0, y0, x1, y1] = box, v = new Float64Array((nx + 1) * (ny + 1));
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) v[j * (nx + 1) + i] = f(x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny);
  return { box, nx, ny, v };
}

// ---------------------------------------------------------------- curve di livello (marching squares)
// Restituisce le linee [[ [x, y], … ], …] dove f = livello (chiuse se il primo punto è uguale all'ultimo)
export function curveLivello(G, livello) {
  const { box: [x0, y0, x1, y1], nx, ny, v } = G, dx = (x1 - x0) / nx, dy = (y1 - y0) / ny, W = nx + 1;
  const nH = W * (ny + 1);
  // un punto su un lato della griglia (lati orizzontali: i, j → i+1, j; verticali: i, j → i, j+1), chiave numerica
  const punti = new Map();
  const punto = (orizz, i, j) => {
    const k = orizz ? j * W + i : nH + j * W + i;
    if (!punti.has(k)) {
      const a = v[j * W + i], b = orizz ? v[j * W + i + 1] : v[(j + 1) * W + i], t = Math.min(1, Math.max(0, (livello - a) / ((b - a) || 1e-300)));
      punti.set(k, orizz ? [x0 + (i + t) * dx, y0 + j * dy] : [x0 + i * dx, y0 + (j + t) * dy]);
    }
    return k;
  };
  const segmenti = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = v[j * W + i], b = v[j * W + i + 1], c = v[(j + 1) * W + i + 1], d = v[(j + 1) * W + i];
    const caso = (a >= livello ? 1 : 0) | (b >= livello ? 2 : 0) | (c >= livello ? 4 : 0) | (d >= livello ? 8 : 0);
    if (caso === 0 || caso === 15) continue;
    const S = () => punto(true, i, j), R = () => punto(false, i + 1, j), N = () => punto(true, i, j + 1), O = () => punto(false, i, j);
    switch (caso) {
      case 1: case 14: segmenti.push([O(), S()]); break;
      case 2: case 13: segmenti.push([S(), R()]); break;
      case 3: case 12: segmenti.push([O(), R()]); break;
      case 4: case 11: segmenti.push([R(), N()]); break;
      case 6: case 9: segmenti.push([S(), N()]); break;
      case 7: case 8: segmenti.push([O(), N()]); break;
      case 5: case 10: {
        // sella: decide il valore al centro della cella
        const centro = (a + b + c + d) / 4 >= livello;
        if ((caso === 5) === centro) segmenti.push([O(), N()], [S(), R()]);
        else segmenti.push([O(), S()], [R(), N()]);
        break;
      }
    }
  }
  // i segmenti uniti in linee: ogni punto di un lato appartiene al più a due segmenti
  const vicini = new Map();
  segmenti.forEach(([p, q], i) => { for (const k of [p, q]) { if (!vicini.has(k)) vicini.set(k, []); vicini.get(k).push(i); } });
  const usato = new Uint8Array(segmenti.length), linee = [];
  const segui = (k, catena) => {
    for (;;) {
      const prossimo = (vicini.get(k) || []).find(i => !usato[i]);
      if (prossimo == null) return;
      usato[prossimo] = 1;
      const [p, q] = segmenti[prossimo];
      k = p === k ? q : p;
      catena.push(k);
    }
  };
  for (let i = 0; i < segmenti.length; i++) {
    if (usato[i]) continue;
    usato[i] = 1;
    const avanti = [segmenti[i][0], segmenti[i][1]];
    segui(avanti[1], avanti);
    const indietro = [avanti[0]];
    segui(avanti[0], indietro);
    linee.push([...indietro.reverse(), ...avanti.slice(1)].map(k => punti.get(k)));
  }
  return linee;
}

// i livelli delle equipotenziali di un insieme di cariche: valori «belli» (1, 2, 5 × 10ⁿ) attorno al potenziale a un
// quarto del riquadro dalla carica più grande, dei segni presenti, più lo zero se ci sono cariche dei due segni
export function livelliV(sorg, lato) {
  const qs = sorg.map(s => s.q).filter(q => q !== 0);
  if (!qs.length) return [];
  const qmax = Math.max(...qs.map(Math.abs)), Vref = K * qmax / (lato * 0.25);
  const belli = [];
  for (let e = Math.floor(Math.log10(Vref / 25)); e <= Math.ceil(Math.log10(Vref * 4)); e++) for (const m of [1, 2, 5]) {
    const x = m * Math.pow(10, e);
    if (x >= Vref / 25 && x <= Vref * 4) belli.push(x);
  }
  const out = [];
  if (qs.some(q => q > 0)) out.push(...belli);
  if (qs.some(q => q < 0)) out.push(...belli.map(x => -x));
  if (qs.some(q => q > 0) && qs.some(q => q < 0)) out.push(0);
  return out.sort((a, b) => a - b);
}

// ---------------------------------------------------------------- superfici di livello (marching tetrahedra)
// f(x, y, z) sulla griglia box3 = [x0, y0, z0, x1, y1, z1] con n celle per lato; normale(x, y, z) → [nx, ny, nz]
// (facoltativa). Restituisce { pos: Float32Array, nor: Float32Array } dei triangoli
const CUBO = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
const TETRA = [[0, 5, 1, 6], [0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6], [0, 7, 4, 6], [0, 4, 5, 6]];
export function griglia3d(f, box3, n) {
  const N = n + 1, v = new Float64Array(N * N * N), [x0, y0, z0, x1, y1, z1] = box3;
  for (let k = 0; k <= n; k++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++)
    v[(k * N + j) * N + i] = f(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * j / n, z0 + (z1 - z0) * k / n);
  return { box3, n, v };
}
export function superficie(G, livello, normale = null) {
  const { box3: [x0, y0, z0, x1, y1, z1], n, v } = G, N = n + 1, dx = (x1 - x0) / n, dy = (y1 - y0) / n, dz = (z1 - z0) / n;
  const pos = [];
  const val = new Float64Array(8), P = Array.from({ length: 8 }, () => [0, 0, 0]);
  const taglio = (a, b) => {
    const t = Math.min(1, Math.max(0, (livello - val[a]) / ((val[b] - val[a]) || 1e-300)));
    return [P[a][0] + (P[b][0] - P[a][0]) * t, P[a][1] + (P[b][1] - P[a][1]) * t, P[a][2] + (P[b][2] - P[a][2]) * t];
  };
  const tri = (a, b, c) => pos.push(...a, ...b, ...c);
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let sopra = 0;
    for (let c = 0; c < 8; c++) {
      const [a, b, e] = CUBO[c];
      val[c] = v[((k + e) * N + j + b) * N + i + a];
      P[c][0] = x0 + (i + a) * dx; P[c][1] = y0 + (j + b) * dy; P[c][2] = z0 + (k + e) * dz;
      if (val[c] >= livello) sopra++;
    }
    if (sopra === 0 || sopra === 8) continue;
    for (const T of TETRA) {
      const su = T.filter(c => val[c] >= livello), giu = T.filter(c => val[c] < livello);
      if (su.length === 1) tri(taglio(su[0], giu[0]), taglio(su[0], giu[1]), taglio(su[0], giu[2]));
      else if (su.length === 3) tri(taglio(giu[0], su[0]), taglio(giu[0], su[1]), taglio(giu[0], su[2]));
      else if (su.length === 2) {
        const a = taglio(su[0], giu[0]), b = taglio(su[0], giu[1]), c = taglio(su[1], giu[1]), d = taglio(su[1], giu[0]);
        tri(a, b, c); tri(a, c, d);
      }
    }
  }
  const p32 = new Float32Array(pos), nor = new Float32Array(pos.length);
  if (normale) for (let i = 0; i < pos.length; i += 3) {
    const m = normale(pos[i], pos[i + 1], pos[i + 2]), l = Math.hypot(m[0], m[1], m[2]) || 1;
    nor[i] = m[0] / l; nor[i + 1] = m[1] / l; nor[i + 2] = m[2] / l;
  }
  return { pos: p32, nor };
}

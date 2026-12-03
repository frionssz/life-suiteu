// ============ LABORATORIO FISICA: I DISEGNI 2D DELL'ELETTROSTATICA (fase 3) ============
// Come disegni2d.js (ingombro, fisso, mobile), più:
// - maniglie(st, S): i punti trascinabili (cariche, sonda, superficie gaussiana) e sposta(p, id, [x, y]): cosa cambia
//   nei parametri quando li trascini (restituisce i nomi cambiati);
// - i campi si calcolano sul riquadro visibile (D.mondo()) e si tengono finché cariche, riquadro e spunte non cambiano.
// Cariche: + arancione e − blu con il segno scritto; linee di campo grigie con una freccia a metà; equipotenziali del
// colore del segno con il valore in volt (lo zero tratteggiato).
import { pt, freccia } from './vista2d.js';
import { n2, testo, estremi, allarga } from './disegni2d.js';
import { esc } from '../util.js';
import { fmt } from './unita.js';
import { campo, lineeCampo, griglia2d, curveLivello, livelliV, potenziale } from './campi.js';
import { pedice } from './scene/elettro.js';

export const RQ = 11;                                       // raggio delle cariche, in pixel
export const segnoDi = q => (q > 0 ? 'pos' : q < 0 ? 'neg' : 'zero');
const dentro = (x, y, W, H, m = 0) => x >= -m && x <= W + m && y >= -m && y <= H + m;

// una linea del mondo in pixel, senza i punti a meno di 1,2 px dal precedente
export function inPixel(D, pts) {
  const out = [];
  for (const p of pts) {
    const [x, y] = D.P(p), u = out[out.length - 1];
    if (u && Math.hypot(x - u[0], y - u[1]) < 1.2) continue;
    out.push([x, y]);
  }
  return out;
}
export const polilinea = (P, cls) => `<polyline class="${cls}" points="${P.map(p => pt(p[0], p[1])).join(' ')}"/>`;
// la punta di freccia a metà del tratto visibile di una linea di campo (il verso del campo)
export function frecciaMeta(P, W, H, cls = 'f2-lcf') {
  let tot = 0;
  const lun = [];
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i], l = dentro(a[0], a[1], W, H) && dentro(b[0], b[1], W, H) ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 0;
    lun.push(l); tot += l;
  }
  if (tot < 36) return '';
  let acc = 0;
  for (let i = 1; i < P.length; i++) {
    const l = lun[i - 1];
    if (l > 0 && acc + l >= tot / 2) {
      const a = P[i - 1], b = P[i], t = (tot / 2 - acc) / l, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
      return punta(x + ux * 4, y + uy * 4, ux, uy, 8, 3.6, cls);
    }
    acc += l;
  }
  return '';
}
export const punta = (x, y, ux, uy, h = 8, w = 3.6, cls = 'f2-lcf') => `<polygon class="${cls}" points="${pt(x, y)} ${pt(x - ux * h - uy * w, y - uy * h + ux * w)} ${pt(x - ux * h + uy * w, y - uy * h - ux * w)}"/>`;
// i segni + o − sparsi in un disco (spirale aurea: sempre gli stessi punti) o lungo un segmento
const spirale = (n, R) => Array.from({ length: n }, (_, i) => { const r = R * Math.sqrt((i + 0.5) / n), a = i * 2.399963; return [r * Math.cos(a), r * Math.sin(a)]; });
export const segno = (x, y, q, cls = '') => `<text class="f2-segno ${segnoDi(q)} ${cls}" x="${n2(x)}" y="${n2(y + 4)}" text-anchor="middle">${q > 0 ? '+' : q < 0 ? '−' : ''}</text>`;

// ================================================================ CARICHE PUNTIFORMI (e il campo del dipolo)
// il campo nel riquadro visibile: equipotenziali, linee, frecce. Si ricalcola solo se qualcosa è cambiato
function campoCariche(D, st) {
  const g = st.moto.geo, o = st.opz, box = D.mondo(), W = D.W, H = D.H;
  const chiave = JSON.stringify([g.sorg.map(s => [s.q, ...s.p]), box.map(x => +x.toPrecision(7)), W, H, o.linee !== false, o.equipotenziali !== false, !!o.frecce]);
  if (st._campo?.chiave === chiave) return st._campo.svg;
  const out = [], lato = Math.min(box[2] - box[0], box[3] - box[1]), rStop = (RQ + 1) / D.s;
  // equipotenziali (curve di livello di V nel piano z = 0) con il valore sulla linea più lunga di ogni livello
  if (o.equipotenziali !== false) {
    const liv = livelliV(g.sorg, lato), tetto = 1e3 * Math.max(1, ...liv.map(Math.abs));
    const G = griglia2d((x, y) => potenziale(g.sorg, x, y, 0, tetto), box, Math.max(40, Math.round(W / 5)), Math.max(30, Math.round(H / 5)));
    const scritte = [], etich = [];
    for (const L of liv) {
      const cls = L > 0 ? 'pos' : L < 0 ? 'neg' : 'zero';
      let lunga = null, lmax = 0;
      for (const l of curveLivello(G, L)) {
        const P = inPixel(D, l);
        if (P.length < 2) continue;
        out.push(polilinea(P, `f2-eq ${cls}`));
        let lun = 0;
        for (let i = 1; i < P.length; i++) lun += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
        if (lun > lmax) { lmax = lun; lunga = P; }
      }
      if (!lunga || lmax < 110) continue;
      // la scritta nel punto più in alto della linea, dentro il riquadro e lontano dalle altre
      const testoV = fmt(L, 'V', 2), w = testoV.length * 5.6 + 6;
      // non sopra una carica: almeno 2 raggi lontano
      const qpx = g.cariche.map(c => D.P([c.x, c.y]));
      const cand = lunga.filter(p => p[0] > w / 2 + 4 && p[0] < W - w / 2 - 4 && p[1] > 14 && p[1] < H - 30 && qpx.every(q => Math.hypot(q[0] - p[0], q[1] - p[1]) > 2.4 * RQ + w / 2)).sort((a, b) => a[1] - b[1]);
      const p = cand.find(c => !etich.some(e => Math.abs(e[0] - c[0]) < (e[2] + w) / 2 && Math.abs(e[1] - c[1]) < 13));
      if (!p) continue;
      etich.push([p[0], p[1], w]);
      scritte.push(`<text class="f2-eqt ${cls}" x="${n2(p[0])}" y="${n2(p[1] - 3)}" text-anchor="middle">${esc(testoV)}</text>`);
    }
    out.push(...scritte);
  }
  // linee di campo: solo con le cariche nel piano (con cariche fuori dal piano le linee si vedono in 3D)
  if (o.linee !== false && g.piano) {
    for (const l of lineeCampo(g.sorg, { box, n0: 16, rStop })) {
      const P = inPixel(D, l.pts);
      if (P.length < 2) continue;
      out.push(polilinea(P, 'f2-lc') + frecciaMeta(P, W, H));
    }
  }
  // le frecce del campo nel piano: direzione del campo, più scure dove il campo è più intenso
  if (o.frecce) {
    const passo = 34, val = [];
    for (let y = passo / 2; y < H; y += passo) for (let x = passo / 2; x < W; x += passo) {
      const w = [(x - D.ox) / D.s, (D.oy - y) / D.s], c = campo(g.sorg, w[0], w[1], 0), m = Math.hypot(c.E[0], c.E[1]);
      if (c.rmin < 2 * rStop || !(m > 0)) continue;
      val.push([x, y, c.E[0] / m, -c.E[1] / m, m]);
    }
    const lm = val.map(v => Math.log10(v[4])).sort((a, b) => a - b), lo = lm[Math.floor(lm.length * 0.05)] ?? 0, hi = lm[Math.floor(lm.length * 0.95)] ?? 1;
    out.push(`<g class="f2-frecce">${val.map(([x, y, ux, uy, m]) => {
      const a = Math.min(1, Math.max(0.15, (Math.log10(m) - lo) / ((hi - lo) || 1))).toFixed(2);
      return `<g opacity="${a}"><line x1="${n2(x - ux * 8)}" y1="${n2(y - uy * 8)}" x2="${n2(x + ux * 4)}" y2="${n2(y + uy * 4)}" stroke-width="1.3"/>${punta(x + ux * 9, y + uy * 9, ux, uy, 6, 3)}</g>`;
    }).join('')}</g>`);
  }
  if (!g.piano && o.linee !== false) out.push(testo(10, 16, 'Cariche fuori dal piano xy: qui il piano z = 0; le linee di campo sono nella vista 3D', 'f2-nota', 'start'));
  const svg = out.join('');
  st._campo = { chiave, svg };
  return svg;
}
function disegnaCariche(D, st) {
  const g = st.moto.geo;
  let s = '';
  // il dipolo: la freccia di p da −q a +q, sotto
  if (g.dipolo) {
    const [x1, y1] = D.P([-g.dipolo.d / 2, 0]), [x2, y2] = D.P([g.dipolo.d / 2, 0]), dy = RQ + 16;
    if (x2 - x1 > 2 * RQ + 10) s += freccia(x1 + RQ, y1 + dy, x2 - RQ, y2 + dy, { cls: 'fv-Ftot', spessore: 1.6 }) + `<text class="fv-t" x="${n2((x1 + x2) / 2)}" y="${n2(y1 + dy + 15)}" text-anchor="middle">p</text>`;
  }
  // le cariche nello stesso punto hanno un'etichetta sola (q₁+q₂)
  const gruppi = g.sorg.map(sg => sg.membri);
  for (const membri of gruppi) {
    const c = g.cariche[membri[0]], q = membri.reduce((a, i) => a + g.cariche[i].q, 0), [x, y] = D.P([c.x, c.y]);
    s += `<circle class="fq ${segnoDi(q)}${c.z ? ' fuori' : ''}" cx="${n2(x)}" cy="${n2(y)}" r="${RQ}"/><text class="fq-s" x="${n2(x)}" y="${n2(y + 5)}" text-anchor="middle">${q > 0 ? '+' : q < 0 ? '−' : '0'}</text>`;
    const nome = g.dipolo ? (q > 0 ? '+q' : '−q') : membri.map(i => 'q' + pedice(i + 1)).join('+');
    s += `<text class="fq-n" x="${n2(x + RQ + 3)}" y="${n2(y - RQ + 1)}">${esc(nome)}${c.z ? ` (z = ${esc(fmt(c.z, 'm'))})` : ''}</text>`;
  }
  return s;
}
const cariche = {
  ingombro(moto) {
    const g = moto.geo, pts = [...g.cariche.map(c => [c.x, c.y]), [g.P[0], g.P[1]]];
    let [x0, y0, x1, y1] = estremi(pts);
    const lato = Math.max(x1 - x0, y1 - y0, g.scala * 0.2, 1e-9), pad = lato * 0.42;
    return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
  },
  fisso(D, st) { return campoCariche(D, st) + disegnaCariche(D, st); },
  mobile(D, S, st) {
    const g = st.moto.geo, [x, y] = D.P([g.P[0], g.P[1]]);
    return `<circle class="f2-sonda" cx="${n2(x)}" cy="${n2(y)}" r="5"/><line class="f2-sonda-x" x1="${n2(x - 3)}" y1="${n2(y)}" x2="${n2(x + 3)}" y2="${n2(y)}"/><line class="f2-sonda-x" x1="${n2(x)}" y1="${n2(y - 3)}" x2="${n2(x)}" y2="${n2(y + 3)}"/>`
      + `<text class="fq-n" x="${n2(x - 9)}" y="${n2(y + 16)}" text-anchor="end">P${g.vicino ? ' (troppo vicina)' : ''}</text>`;
  },
  maniglie(st) {
    const g = st.moto.geo, m = g.dipolo ? [] : g.cariche.map((c, i) => ({ id: 'q' + (i + 1), c: [c.x, c.y], titolo: `carica q${pedice(i + 1)}` }));
    return [...m, { id: 'P', c: [g.P[0], g.P[1]], titolo: 'sonda P', r: 13 }];
  },
  sposta(p, id, [x, y]) {
    if (id === 'P') { p.xP = x; p.yP = y; return ['xP', 'yP']; }
    const i = +id.slice(1) - 1;
    if (!p.cariche?.[i]) return [];
    p.cariche[i] = { ...p.cariche[i], x, y };
    return ['cariche'];
  },
};

// ================================================================ DIPOLO
// il campo: come le cariche. In un campo uniforme: le linee orizzontali del campo, l'asta che ruota, l'angolo φ
const dipoloUniforme = {
  ingombro(moto) { const d = moto.geo.d; return [-0.95 * d, -0.8 * d, 0.95 * d, 0.8 * d]; },
  fisso(D, st) {
    const o = st.opz, box = D.mondo(), W = D.W, H = D.H, g = st.moto.geo;
    let s = '';
    if (o.linee !== false && g.E0 > 0) {
      const passo = Math.max(28, H / 9);
      for (let y = passo / 2; y < H; y += passo) s += `<line class="f2-lc" x1="0" y1="${n2(y)}" x2="${W}" y2="${n2(y)}"/>${punta(W * 0.18, y, 1, 0)}${punta(W * 0.82, y, 1, 0)}`;
    }
    void box;
    s += testo(10, 16, g.E0 > 0 ? `E₀ = ${fmt(g.E0, 'N/C')} →` : 'nessun campo (E₀ = 0)', 'f2-nota', 'start');
    return s;
  },
  mobile(D, S) {
    const c = S.corpi.dipolo, [px, py] = D.P(c.piu), [mx, my] = D.P(c.meno), [ox, oy] = D.P([0, 0]);
    const r = Math.hypot(px - ox, py - oy) * 0.42, f = c.ang;
    // l'angolo φ tra p (da − a +) ed E (lungo x)
    let s = `<line class="f2-ang" x1="${n2(ox)}" y1="${n2(oy)}" x2="${n2(ox + r * 1.5)}" y2="${n2(oy)}" stroke-dasharray="3 3"/>`;
    const fn = Math.atan2(Math.sin(f), Math.cos(f));
    if (Math.abs(fn) > 0.05) s += `<path class="f2-ang" d="M ${pt(ox + r, oy)} A ${n2(r)} ${n2(r)} 0 0 ${fn > 0 ? 0 : 1} ${pt(ox + r * Math.cos(fn), oy - r * Math.sin(fn))}"/>` + testo(ox + (r + 10) * Math.cos(fn / 2), oy - (r + 10) * Math.sin(fn / 2) + 4, 'φ');
    s += `<line class="f2-asta sottile" x1="${n2(mx)}" y1="${n2(my)}" x2="${n2(px)}" y2="${n2(py)}"/><circle class="f2-perno" cx="${n2(ox)}" cy="${n2(oy)}" r="3"/>`;
    for (const [x, y, q] of [[px, py, 1], [mx, my, -1]]) s += `<circle class="fq ${segnoDi(q)}" cx="${n2(x)}" cy="${n2(y)}" r="${RQ}"/><text class="fq-s" x="${n2(x)}" y="${n2(y + 5)}" text-anchor="middle">${q > 0 ? '+' : '−'}</text>`;
    return s;
  },
};
const dipolo = {
  ingombro: (moto, d, st) => (moto.geo.tipo === 'dipolo_campo' ? dipoloUniforme : cariche).ingombro(moto, d, st),
  fisso: (D, st) => (st.moto.geo.tipo === 'dipolo_campo' ? dipoloUniforme : cariche).fisso(D, st),
  mobile: (D, S, st) => (st.moto.geo.tipo === 'dipolo_campo' ? dipoloUniforme : cariche).mobile(D, S, st),
  maniglie: st => (st.moto.geo.tipo === 'dipolo_campo' ? [] : cariche.maniglie(st)),
  sposta: (p, id, xy) => cariche.sposta(p, id, xy),
};

// ================================================================ LEGGE DI GAUSS
// la lunghezza in pixel di una freccia del campo: rispetto al campo di riferimento della scena (sulla superficie del
// corpo, o σ/2ε0), così trascinando la superficie gaussiana la freccia cambia davvero
const lungE = (D, st, E) => { const g = st.moto.geo, lato = Math.min(D.W, D.H); return g.Eref > 0 ? Math.min(lato * 0.32, lato * 0.17 * Math.abs(E) / g.Eref) : 0; };
const gauss = {
  ingombro(moto) {
    const g = moto.geo;
    if (g.forma === 'sfera') { const L = Math.max(1.3 * g.r, 1.35 * g.R); return [-L, -L, L, L]; }
    if (g.forma === 'cilindro') { const a = Math.max(g.r, g.R || 0) * 1.45, b = Math.max(g.h * 0.75, a * 1.2); return [-b, -a, b, a]; }
    const a = Math.max(Math.sqrt(g.A / Math.PI), g.x * 0.5, g.s) * 1.5, b = Math.max(g.x * 1.6, g.s * 1.2, a * 0.9);
    return [-b, -a, b, a];
  },
  fisso(D, st) {
    const g = st.moto.geo, o = st.opz, W = D.W, H = D.H, sg = segnoDi(g.Q ?? g.lambda ?? g.sigma), q = g.Q ?? g.lambda ?? g.sigma;
    const [ox, oy] = D.P([0, 0]), s0 = D.s;
    let s = '';
    if (g.forma === 'sfera') {
      const R = g.R * s0, r = g.r * s0, cond = g.corpo !== 'isolante';
      // le linee del campo: radiali, dalla superficie verso fuori (verso dentro se la carica è negativa)
      if (o.linee && q) for (let i = 0; i < 16; i++) {
        const a = 2 * Math.PI * (i + 0.5) / 16, ux = Math.cos(a), uy = Math.sin(a), L = Math.hypot(W, H);
        s += `<line class="f2-lc" x1="${n2(ox + ux * R)}" y1="${n2(oy + uy * R)}" x2="${n2(ox + ux * L)}" y2="${n2(oy + uy * L)}"/>` + punta(ox + ux * (R + 40), oy + uy * (R + 40), q > 0 ? ux : -ux, q > 0 ? uy : -uy, 7, 3);
      }
      s += `<circle class="f2-carico ${sg}${cond ? ' cond' : ''}" cx="${n2(ox)}" cy="${n2(oy)}" r="${n2(R)}"${g.corpo === 'guscio' ? ' fill="none" stroke-width="2"' : ''}/>`;
      const pts = g.corpo === 'isolante' ? spirale(14, R * 0.86) : Array.from({ length: 14 }, (_, i) => { const a = 2 * Math.PI * i / 14; return [R * 0.86 * Math.cos(a), R * 0.86 * Math.sin(a)]; });
      if (R > 14) for (const [x, y] of pts) s += segno(ox + x, oy + y, q);
      s += `<circle class="f2-gs f2-gsf" cx="${n2(ox)}" cy="${n2(oy)}" r="${n2(r)}"/>`;
      s += `<line class="f2-raggio" x1="${n2(ox)}" y1="${n2(oy)}" x2="${n2(ox - R * 0.71)}" y2="${n2(oy + R * 0.71)}"/>` + testo(ox - R * 0.38 - 8, oy + R * 0.38 + 4, 'R');
      s += `<line class="f2-ang" x1="${n2(ox)}" y1="${n2(oy)}" x2="${n2(ox + r)}" y2="${n2(oy)}" stroke-dasharray="3 3"/>` + testo(ox + r * 0.55, oy - 5, 'r');
      // il campo sulla superficie gaussiana: 8 frecce radiali (nessuna se E = 0)
      const l = lungE(D, st, g.E);
      if (o.campo !== false && l >= 3) for (let i = 0; i < 8; i++) {
        const a = 2 * Math.PI * (i + 0.25) / 8, ux = Math.cos(a), uy = -Math.sin(a), x = ox + ux * r, y = oy + uy * r, v = q > 0 ? 1 : -1;
        s += freccia(x, y, x + v * ux * l, y + v * uy * l, { cls: 'fv-E', spessore: 2 });
        if (i === 0) s += `<text class="fv-t" x="${n2(x + v * ux * (l + 12))}" y="${n2(y + v * uy * (l + 12) + 4)}" text-anchor="middle">E</text>`;
      }
      if (o.campo !== false && l < 3 && g.r < g.R) s += testo(ox, oy + r + 16, 'E = 0', 'f2-nota');
    } else if (g.forma === 'cilindro') {
      const [x0, , x1] = D.mondo(), R = (g.R || 0) * s0, r = g.r * s0, h2 = g.h / 2 * s0, fili = g.corpo === 'filo';
      if (o.linee && q) for (const yy of [-1, 1]) for (let i = -6; i <= 6; i++) {
        const x = ox + i * Math.max(24, h2 / 2.2), y0 = oy + yy * Math.max(R, 2), y1 = yy > 0 ? H : 0;
        s += `<line class="f2-lc" x1="${n2(x)}" y1="${n2(y0)}" x2="${n2(x)}" y2="${n2(y1)}"/>` + punta(x, oy + yy * (Math.max(R, 2) + 30), 0, q > 0 ? yy : -yy, 7, 3);
      }
      if (fili) s += `<line class="f2-carico ${sg}" x1="${n2(D.X(x0))}" y1="${n2(oy)}" x2="${n2(D.X(x1))}" y2="${n2(oy)}" stroke-width="4"/>`;
      else s += `<rect class="f2-carico ${sg}${g.corpo === 'conduttore' ? ' cond' : ''}" x="${n2(D.X(x0) - 5)}" y="${n2(oy - R)}" width="${n2(D.X(x1) - D.X(x0) + 10)}" height="${n2(2 * R)}"/>`;
      for (let i = -8; i <= 8; i++) {
        const x = ox + i * 22;
        if (!dentro(x, oy, W, H)) continue;
        if (fili) s += segno(x, oy - 9, q);
        else if (g.corpo === 'conduttore') s += segno(x, oy - R + 9, q) + segno(x + 11, oy + R - 9, q);
        else if (R > 14) s += segno(x + (i % 2) * 11, oy + (i % 3 - 1) * R * 0.5, q);
      }
      // il cilindro gaussiano: superficie laterale e le due basi (ellissi, viste di sbieco)
      s += `<rect class="f2-gsf" x="${n2(ox - h2)}" y="${n2(oy - r)}" width="${n2(2 * h2)}" height="${n2(2 * r)}"/><line class="f2-gs" x1="${n2(ox - h2)}" y1="${n2(oy - r)}" x2="${n2(ox + h2)}" y2="${n2(oy - r)}"/><line class="f2-gs" x1="${n2(ox - h2)}" y1="${n2(oy + r)}" x2="${n2(ox + h2)}" y2="${n2(oy + r)}"/>`;
      for (const xx of [-h2, h2]) s += `<ellipse class="f2-gs" cx="${n2(ox + xx)}" cy="${n2(oy)}" rx="${n2(Math.max(4, r * 0.22))}" ry="${n2(r)}"/>`;
      const rx = Math.max(4, r * 0.22);
      s += testo(ox + h2 + rx + 6, oy - 10, 'base: Φ = 0', 'f2-nota', 'start') + testo(ox - h2 - rx - 6, oy - r + 4, `h = ${fmt(g.h, 'm')}`, 'f2-nota', 'end');
      const l = lungE(D, st, g.E);
      if (o.campo !== false && l >= 3) for (const xx of [-h2 * 0.6, 0, h2 * 0.6]) for (const yy of [-1, 1]) {
        const v = q > 0 ? yy : -yy, y = oy + yy * r;
        s += freccia(ox + xx, y, ox + xx, y + v * l, { cls: 'fv-E', spessore: 2 });
        if (xx === 0 && yy === -1) s += `<text class="fv-t" x="${n2(ox + 12)}" y="${n2(y + v * l * 0.6)}" text-anchor="start">E</text>`;
      }
      if (o.campo !== false && l < 3 && g.r < g.R) s += testo(ox, oy + 4, 'E = 0', 'f2-nota');
    } else {
      // il piano (di taglio, verticale) o la lastra, con il cilindro gaussiano che lo attraversa
      const sp = g.corpo === 'lastra' ? Math.max(3, g.s * s0) : 0, xg = g.x * s0, a = Math.sqrt(g.A / Math.PI) * s0;
      if (o.linee && q) for (const xx of [-1, 1]) for (let i = -7; i <= 7; i++) {
        const y = oy + i * Math.max(22, a / 2), x0 = ox + xx * Math.max(sp / 2, 2), x1 = xx > 0 ? W : 0;
        s += `<line class="f2-lc" x1="${n2(x0)}" y1="${n2(y)}" x2="${n2(x1)}" y2="${n2(y)}"/>` + punta(ox + xx * (sp / 2 + 34), y, q > 0 ? xx : -xx, 0, 7, 3);
      }
      if (sp) s += `<rect class="f2-carico ${sg}" x="${n2(ox - sp / 2)}" y="-5" width="${n2(sp)}" height="${H + 10}"/>`;
      else s += `<line class="f2-carico ${sg}" x1="${n2(ox)}" y1="0" x2="${n2(ox)}" y2="${H}" stroke-width="4"/>`;
      for (let i = -9; i <= 9; i++) { const y = oy + i * 20; if (y > 0 && y < H) s += segno(ox + (sp ? (i % 2 ? -sp / 4 : sp / 4) : -9), y, q); }
      s += `<rect class="f2-gsf" x="${n2(ox - xg)}" y="${n2(oy - a)}" width="${n2(2 * xg)}" height="${n2(2 * a)}"/><line class="f2-gs" x1="${n2(ox - xg)}" y1="${n2(oy - a)}" x2="${n2(ox + xg)}" y2="${n2(oy - a)}"/><line class="f2-gs" x1="${n2(ox - xg)}" y1="${n2(oy + a)}" x2="${n2(ox + xg)}" y2="${n2(oy + a)}"/>`;
      for (const xx of [-xg, xg]) s += `<ellipse class="f2-gs" cx="${n2(ox + xx)}" cy="${n2(oy)}" rx="${n2(Math.max(4, a * 0.22))}" ry="${n2(a)}"/>`;
      s += testo(ox + xg + Math.max(4, a * 0.22) + 6, oy - a + 4, 'laterale: Φ = 0', 'f2-nota', 'start');
      const l = lungE(D, st, g.E);
      if (o.campo !== false && l >= 3) for (const xx of [-1, 1]) {
        const v = q > 0 ? xx : -xx, x = ox + xx * xg;
        s += freccia(x, oy, x + v * l, oy, { cls: 'fv-E', spessore: 2 });
        if (xx === 1) s += `<text class="fv-t" x="${n2(x + v * l + v * 10)}" y="${n2(oy - 8)}" text-anchor="middle">E</text>`;
      }
      s += testo(ox + xg, oy + a + 15, `x = ${fmt(g.x, 'm')}`, 'f2-nota');
    }
    return s;
  },
  mobile() { return ''; },
  maniglie(st) {
    const g = st.moto.geo;
    if (g.forma === 'sfera') return [{ id: 'r', c: [g.r * Math.SQRT1_2, g.r * Math.SQRT1_2], titolo: 'raggio della superficie gaussiana' }];
    if (g.forma === 'cilindro') return [{ id: 'r', c: [-g.h * 0.25, g.r], titolo: 'raggio del cilindro gaussiano' }, { id: 'h', c: [g.h / 2, 0], titolo: 'altezza del cilindro gaussiano' }];
    return [{ id: 'x', c: [g.x, 0], titolo: 'distanza delle basi dal piano' }];
  },
  sposta(p, id, [x, y]) {
    const minimo = 1e-6;
    // sfera: la distanza dal centro; cilindro (visto di lato): la distanza dall'asse
    if (id === 'r') { p.r = Math.max(minimo, p.h !== undefined ? Math.abs(y) : Math.hypot(x, y)); return ['r']; }
    if (id === 'h') { p.h = Math.max(minimo, 2 * Math.abs(x)); return ['h']; }
    if (id === 'x') { p.x = Math.max(minimo, Math.abs(x)); return ['x']; }
    return [];
  },
};

// ================================================================ CONDENSATORI
// il condensatore piano di taglio: armature orizzontali (+ sopra), la distanza non in scala (al più metà del lato)
const gapVis = (d, w) => Math.min(Math.max(d, 0.14 * w), 0.42 * w);
const spessoreArm = (D, w) => Math.max(4, Math.min(12, 0.02 * w * D.s));
function armature(D, w, gv, x0, nSegni, q) {
  const t = spessoreArm(D, w);
  let s = '';
  for (const [y, sg] of [[gv / 2, 1], [-gv / 2, -1]]) {
    const [ax, ay] = D.P([x0, y]), [bx] = D.P([x0 + w, y]), yy = sg > 0 ? ay - t : ay;
    s += `<rect class="f2-arm ${sg * q > 0 ? 'pos' : sg * q < 0 ? 'neg' : ''}" x="${n2(ax)}" y="${n2(yy)}" width="${n2(bx - ax)}" height="${n2(t)}" rx="1.5"/>`;
    for (let i = 0; i < nSegni; i++) { const x = ax + (bx - ax) * (i + 0.5) / nSegni; s += segno(x, sg > 0 ? ay - t - 8 : ay + t + 8, sg * q); }
  }
  return s;
}
// le linee del campo tra le armature (dall'alto in basso se Q > 0); nel dielettrico (strato) ne prosegue una su εr
function lineeGap(D, w, gv, x0, n, q, taglio = null) {
  let s = '';
  for (let i = 0; i < n; i++) {
    const x = x0 + w * (i + 0.5) / n, [px, ya] = D.P([x, gv / 2]), [, yb] = D.P([x, -gv / 2]);
    const ferma = taglio && i % taglio.ogni !== Math.floor(taglio.ogni / 2) ? D.Y(taglio.y) : yb;
    if (Math.abs(ferma - ya) < 6) continue;          // il dielettrico arriva fino all'armatura: questa linea non c'è
    s += `<line class="f2-lc" x1="${n2(px)}" y1="${n2(ya)}" x2="${n2(px)}" y2="${n2(ferma)}"/>` + punta(px, (ya + ferma) / 2 + (q > 0 ? 4 : -4), 0, q > 0 ? 1 : -1, 7, 3);
  }
  return s;
}
const condensatore = {
  ingombro(moto) {
    const g = moto.geo;
    if (g.tipo === 'dielettrico') { const gv = gapVis(g.d, g.a); return [-1.08 * g.a, -gv * 1.6, g.a * 1.45, gv * 1.25]; }
    if (g.forma === 'piano') { const w = Math.sqrt(g.A), gv = gapVis(g.d, w); return [-w * 0.62, -gv / 2 - w * 0.16, w * 0.62, gv / 2 + w * 0.08]; }
    const L = g.R2 * 1.3; return [-L, -L, L, L];
  },
  fisso(D, st) {
    const g = st.moto.geo, o = st.opz;
    if (g.tipo === 'dielettrico') {
      const gv = gapVis(g.d, g.a), [x1, y1] = D.P([g.a, gv / 2]), [, y2] = D.P([g.a, -gv / 2]), xb = x1 + Math.max(26, g.a * D.s * 0.2), ym = (y1 + y2) / 2;
      // la batteria a destra (o i fili aperti, se è isolato)
      let s = `<polyline class="f2-fune" fill="none" points="${pt(x1, y1 - 2)} ${pt(xb, y1 - 2)} ${pt(xb, ym - 7)}"/><polyline class="f2-fune" fill="none" points="${pt(x1, y2 + 2)} ${pt(xb, y2 + 2)} ${pt(xb, ym + 7)}"/>`;
      if (g.batt) s += `<line class="f2-asta" stroke-width="2" x1="${n2(xb - 12)}" y1="${n2(ym - 7)}" x2="${n2(xb + 12)}" y2="${n2(ym - 7)}"/><line class="f2-asta" stroke-width="4" x1="${n2(xb - 6)}" y1="${n2(ym + 1)}" x2="${n2(xb + 6)}" y2="${n2(ym + 1)}"/><line class="f2-fune" x1="${n2(xb)}" y1="${n2(ym + 1)}" x2="${n2(xb)}" y2="${n2(ym + 7)}"/>` + testo(xb + 16, ym + 4, 'V₀', 'f2-nota', 'start');
      else s += `<circle class="f2-buco" cx="${n2(xb)}" cy="${n2(ym - 7)}" r="2.5"/><circle class="f2-buco" cx="${n2(xb)}" cy="${n2(ym + 7)}" r="2.5"/>` + testo(xb + 8, ym + 4, 'isolato', 'f2-nota', 'start');
      return s;
    }
    if (g.forma === 'piano') {
      const w = Math.sqrt(g.A), gv = gapVis(g.d, w), x0 = -w / 2, q = g.Q;
      let s = '';
      // il dielettrico: strato contro l'armatura negativa, oppure di fianco su una parte dell'area
      if (g.f > 0 && g.er !== 1) {
        if (g.strato) { const [ax, ay] = D.P([x0, -gv / 2 + gv * g.f]), [bx, by] = D.P([x0 + w, -gv / 2]); s += `<rect class="f2-diel" x="${n2(ax)}" y="${n2(ay)}" width="${n2(bx - ax)}" height="${n2(by - ay)}"/>`; if (g.f < 1) for (let i = 0; i < 10; i++) { const x = ax + (bx - ax) * (i + 0.5) / 10; s += `<text class="f2-segno ${segnoDi(-q)}" x="${n2(x)}" y="${n2(ay + 9)}" text-anchor="middle" font-size="9">${q > 0 ? '−' : '+'}</text>`; } }
        else { const [ax, ay] = D.P([x0 + w * (1 - g.f), gv / 2]), [bx, by] = D.P([x0 + w, -gv / 2]); s += `<rect class="f2-diel" x="${n2(ax)}" y="${n2(ay)}" width="${n2(bx - ax)}" height="${n2(by - ay)}"/>`; }
        const [tx, ty] = D.P([x0 + w * (g.strato ? 0.5 : 1 - g.f / 2), g.strato ? -gv / 2 + gv * g.f / 2 : 0]);
        s += testo(tx, ty + 4, `εr = ${fmt(g.er, '', 3)}`, 'f2-nota');
      }
      if (o.linee !== false && q) s += lineeGap(D, w, gv, x0, 11, q, g.strato && g.f > 0 && g.er > 1.05 ? { y: -gv / 2 + gv * g.f, ogni: Math.max(1, Math.round(g.er)) } : null);
      s += armature(D, w, gv, x0, 10, q);
      const [dx, dy1] = D.P([x0 - w * 0.06, gv / 2]), [, dy2] = D.P([x0 - w * 0.06, -gv / 2]);
      s += `<line class="f2-ang" x1="${n2(dx)}" y1="${n2(dy1)}" x2="${n2(dx)}" y2="${n2(dy2)}"/>` + testo(dx - 6, (dy1 + dy2) / 2 + 4, 'd', 'f2-nota', 'end');
      if (gv !== g.d) s += testo(D.X(0), D.Y(-gv / 2) + spessoreArm(D, w) + 30, 'distanza tra le armature non in scala', 'f2-nota');
      return s;
    }
    // sferico e cilindrico: sezione con le due armature concentriche e le linee radiali
    const [ox, oy] = D.P([0, 0]), R1 = g.R1 * D.s, R2 = g.R2 * D.s, q = g.Q;
    let s = '';
    if (g.er !== 1) s += `<path class="f2-diel" fill-rule="evenodd" d="M ${n2(ox + R2)} ${n2(oy)} A ${n2(R2)} ${n2(R2)} 0 1 0 ${n2(ox - R2)} ${n2(oy)} A ${n2(R2)} ${n2(R2)} 0 1 0 ${n2(ox + R2)} ${n2(oy)} Z M ${n2(ox + R1)} ${n2(oy)} A ${n2(R1)} ${n2(R1)} 0 1 0 ${n2(ox - R1)} ${n2(oy)} A ${n2(R1)} ${n2(R1)} 0 1 0 ${n2(ox + R1)} ${n2(oy)} Z"/>`;
    if (o.linee !== false && q) for (let i = 0; i < 16; i++) {
      const a = 2 * Math.PI * (i + 0.5) / 16, ux = Math.cos(a), uy = Math.sin(a);
      s += `<line class="f2-lc" x1="${n2(ox + ux * R1)}" y1="${n2(oy + uy * R1)}" x2="${n2(ox + ux * R2)}" y2="${n2(oy + uy * R2)}"/>` + punta(ox + ux * (R1 + R2) / 2, oy + uy * (R1 + R2) / 2, q > 0 ? ux : -ux, q > 0 ? uy : -uy, 7, 3);
    }
    s += `<circle class="f2-carico ${segnoDi(q)} cond" cx="${n2(ox)}" cy="${n2(oy)}" r="${n2(R1)}"/><circle class="f2-carico ${segnoDi(-q)} cond" cx="${n2(ox)}" cy="${n2(oy)}" r="${n2(R2)}" fill="none"/>`;
    for (let i = 0; i < 12; i++) { const a = 2 * Math.PI * i / 12; s += segno(ox + Math.cos(a) * (R1 - 8), oy + Math.sin(a) * (R1 - 8), q) + segno(ox + Math.cos(a + 0.26) * (R2 + 9), oy + Math.sin(a + 0.26) * (R2 + 9), -q); }
    s += testo(ox, oy + 4, 'R₁', 'f2-nota') + testo(ox + R2 * 0.71 + 12, oy - R2 * 0.71 - 6, 'R₂', 'f2-nota', 'start');
    if (g.forma === 'cilindrico') s += testo(10, 16, 'sezione perpendicolare all\'asse', 'f2-nota', 'start');
    if (g.er !== 1) s += testo(ox, oy - (R1 + R2) / 2 + 4, `εr = ${fmt(g.er, '', 3)}`, 'f2-nota');
    return s;
  },
  mobile(D, S, st) {
    const g = st.moto.geo;
    if (g.tipo !== 'dielettrico') return '';
    const gv = gapVis(g.d, g.a), x = S.corpi.lastra.x, v = S.val, Qmax = Math.max(...st.camp.stati.map(z => z.val.Q)), Emax = Math.max(...st.camp.stati.map(z => z.val.E));
    const [ax, ay] = D.P([x - g.a, gv / 2 * 0.86]), [bx, by] = D.P([x, -gv / 2 * 0.86]);
    let s = `<rect class="f2-diel" x="${n2(ax)}" y="${n2(ay)}" width="${n2(bx - ax)}" height="${n2(by - ay)}" rx="2"/>` + testo((ax + bx) / 2, (ay + by) / 2 + 4, `εr = ${fmt(g.er, '', 3)}`, 'f2-nota');
    if (st.opz.linee !== false) s += lineeGap(D, g.a, gv, 0, Math.max(2, Math.round(11 * v.E / Emax)), 1);
    s += armature(D, g.a, gv, 0, Math.max(3, Math.round(12 * v.Q / Qmax)), 1);
    return s;
  },
};

export const DISEGNI_C = { cariche, dipolo, gauss, condensatore };

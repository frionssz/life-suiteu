// ============ LABORATORIO FISICA: I GRAFICI ============
// Un grafico per ogni grandezza scelta (x, v, a… nel tempo: un asse solo per grafico, mai due scale), tutti con lo
// stesso asse dei tempi, più le energie: le linee nel tempo (cinetica, potenziale, dissipata, meccanica) con la legenda
// e le barre dell'istante attuale. Il cursore segue l'animazione; passando con il mouse una linea verticale legge i
// valori, un clic (o un trascinamento) porta la scena a quell'istante. Linee di 2 px, griglia sottile, testi in nero/
// grigio (mai del colore della serie). I dati sono quelli già calcolati dalla scena (campiona in motore.js).
import { esc } from '../util.js';
import { fmt, fmtNum, unitaDi, fattore } from './unita.js';

const n2 = x => (Math.round(x * 100) / 100).toString();
// le energie: la famiglia dà il colore (variabili --fe-* di app.css)
export const ENERGIE = [
  { k: 'K', nome: 'cinetica', fam: 'K' }, { k: 'Krot', nome: 'cinetica di rotazione', fam: 'K' },
  { k: 'Ug', nome: 'potenziale gravitazionale', fam: 'U' }, { k: 'Uel', nome: 'potenziale elastica', fam: 'U' }, { k: 'Ue', nome: 'potenziale elettrica', fam: 'U' },
  { k: 'Ed', nome: 'dissipata', fam: 'D' }, { k: 'W', nome: 'lavoro della forza esterna', fam: 'W' },
];
const LINEE_E = [
  { k: 'K', nome: 'cinetica', cls: 'fe-K', val: E => (E.K || 0) + (E.Krot || 0) },
  { k: 'U', nome: 'potenziale', cls: 'fe-U', val: E => (E.Ug || 0) + (E.Uel || 0) + (E.Ue || 0) },
  { k: 'D', nome: 'dissipata', cls: 'fe-D', val: E => E.Ed, se: E => E.Ed != null },
  { k: 'W', nome: 'lavoro esterno', cls: 'fe-W', val: E => E.W, se: E => E.W != null },
  { k: 'M', nome: 'meccanica (K + U)', cls: 'fe-M', val: E => (E.K || 0) + (E.Krot || 0) + (E.Ug || 0) + (E.Uel || 0) + (E.Ue || 0) },
];

// il numero di una tacca: tanti decimali quanti ne servono al passo (0,2 e non 0,200), virgola decimale
export function fmtTacca(x, passo) {
  if (x === 0) return '0';
  const a = Math.abs(x);
  if (a >= 1e5 || a < 1e-3) return fmtNum(x, 2);
  const dec = Math.max(0, -Math.floor(Math.log10(passo) + 1e-9));
  return (x < 0 ? '−' : '') + a.toFixed(dec).replace('.', ',');
}
// tacche «belle» per un intervallo
export function tacche(a, b, n = 4) {
  if (!(b > a)) { const d = Math.abs(a) || 1; a -= d * 0.5; b += d * 0.5; }
  const passo0 = (b - a) / n, e = Math.pow(10, Math.floor(Math.log10(passo0))), m = passo0 / e;
  const passo = (m >= 5 ? 5 : m >= 2 ? 2 : 1) * e * (m > 5 ? 2 : 1);
  const lo = Math.floor(a / passo) * passo, hi = Math.ceil(b / passo) * passo, out = [];
  for (let x = lo; x <= hi + passo * 1e-9; x += passo) out.push(Math.abs(x) < passo * 1e-9 ? 0 : x);
  return { lo, hi, passo, tacche: out };
}

let uid = 0;
export function creaGrafici(host, { onSeek } = {}) {
  const el = document.createElement('div');
  el.className = 'fgr';
  host.appendChild(el);
  let dati = null, t = 0, grafici = [];
  const v = {
    el,
    // camp: campiona(moto); canali: [{k, nome, simbolo, dim, tipo}]; energie: bool; T: durata; curve: le curve x-y
    // della scena (es. la risonanza), per i canali con tipo «curva»
    mostra(camp, canali, energie, T, curve = {}) { dati = { camp, canali, energie, T, curve }; costruisci(); v.cursore(t); },
    cursore(tt) {
      t = tt;
      for (const g of grafici) g.cursore(t);
    },
    dispose() { ro.disconnect(); el.remove(); },
  };
  function costruisci() {
    el.innerHTML = '';
    grafici = [];
    if (!dati) return;
    const { camp, canali, energie } = dati;
    const n = canali.length + (energie ? 1 : 0);
    if (!n) { el.innerHTML = '<div class="fgr-vuoto">Scegli nel pannello quali grafici vedere.</div>'; return; }
    for (const c of canali) {
      if (c.tipo === 'curva') { if (dati.curve?.[c.k]) grafici.push(graficoCurva(c, dati.curve[c.k])); }
      else if (camp.canali[c.k]) grafici.push(graficoLinea(c, camp, dati.T));
    }
    if (energie && Object.keys(camp.energie).length) grafici.push(graficoEnergie(camp, dati.T));
  }
  // ---------------------------------------------------------------- una grandezza nel tempo
  function graficoLinea(c, camp, T) {
    const box = document.createElement('div');
    box.className = 'fgr-g';
    // un'unità scelta dal catalogo (es. MeV per le energie delle particelle): i valori si dividono per il suo fattore
    const u = c.unita || unitaDi(c.dim), f = c.unita ? fattore(c.dim, c.unita) : 1;
    box.innerHTML = `<div class="fgr-h"><b>${esc(c.simbolo)}</b> <span>${esc(c.nome)}${u ? ` (${esc(u)})` : ''}</span><output class="fgr-v"></output></div><svg class="fgr-svg" role="img" aria-label="${esc(c.nome)} nel tempo"></svg>`;
    el.appendChild(box);
    const svg = box.querySelector('svg'), out = box.querySelector('.fgr-v'), ys = f === 1 ? camp.canali[c.k] : camp.canali[c.k].map(y => y / f), ts = camp.t;
    let geo = null;
    const disegna = () => {
      const r = svg.getBoundingClientRect(), W = Math.round(r.width), H = Math.round(r.height);
      if (!W || !H) return;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      let lo = Infinity, hi = -Infinity;
      for (const y of ys) if (Number.isFinite(y)) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
      if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
      if (lo > 0 && lo < 0.25 * hi) lo = 0;
      if (hi < 0 && hi > 0.25 * lo) hi = 0;
      const ty = tacche(lo, hi, H > 120 ? 4 : 3), ml = 46, mr = 10, mt = 6, mb = 18;
      // sull'asse dei tempi tante tacche quante ne stanno con la scritta più lunga (2,0·10⁻⁷ è più larga di 0,5)
      let tx = tacche(0, T, Math.max(3, Math.min(8, Math.floor(W / 80))));
      for (let n = 7; n >= 2; n--) {
        const lun = Math.max(...tx.tacche.map(x => fmtTacca(x, tx.passo).length)) * 5.6 + 10;
        if (lun * tx.tacche.length <= W - ml - mr) break;
        tx = tacche(0, T, n);
      }
      const X = x => ml + (W - ml - mr) * (x / (T || 1)), Y = y => mt + (H - mt - mb) * (1 - (y - ty.lo) / (ty.hi - ty.lo || 1));
      geo = { X, Y, W, H, ml, mr, mt, mb };
      let s = '';
      for (const y of ty.tacche) s += `<line class="fgr-grid" x1="${ml}" x2="${W - mr}" y1="${n2(Y(y))}" y2="${n2(Y(y))}"/><text class="fgr-tk" x="${ml - 5}" y="${n2(Y(y) + 3.5)}" text-anchor="end">${esc(fmtTacca(y, ty.passo))}</text>`;
      for (const x of tx.tacche) if (x <= T * (1 + 1e-9)) s += `<text class="fgr-tk" x="${n2(X(x))}" y="${H - 4}" text-anchor="middle">${esc(fmtTacca(x, tx.passo))}</text>`;
      if (ty.lo < 0 && ty.hi > 0) s += `<line class="fgr-zero" x1="${ml}" x2="${W - mr}" y1="${n2(Y(0))}" y2="${n2(Y(0))}"/>`;
      s += `<polyline class="fgr-l" points="${ts.map((x, i) => (Number.isFinite(ys[i]) ? `${n2(X(x))},${n2(Y(ys[i]))}` : '')).filter(Boolean).join(' ')}"/>`;
      s += '<line class="fgr-cur" y1="0" y2="0"/><circle class="fgr-pt" r="4"/><line class="fgr-hov" y1="0" y2="0" display="none"/><text class="fgr-ht" display="none"></text>';
      svg.innerHTML = s;
      g.cursore(t);
    };
    const valoreA = tt => {
      let i = 0;
      while (i < ts.length - 1 && ts[i + 1] <= tt) i++;
      if (i >= ts.length - 1) return ys[ts.length - 1];
      const w = (tt - ts[i]) / ((ts[i + 1] - ts[i]) || 1);
      return ys[i] + (ys[i + 1] - ys[i]) * w;
    };
    const g = {
      cursore(tt) {
        if (!geo) return;
        const y = valoreA(Math.min(tt, T)), x = geo.X(Math.min(tt, T));
        const cur = svg.querySelector('.fgr-cur'), p = svg.querySelector('.fgr-pt');
        if (!cur) return;
        cur.setAttribute('x1', n2(x)); cur.setAttribute('x2', n2(x)); cur.setAttribute('y1', geo.mt); cur.setAttribute('y2', geo.H - geo.mb);
        p.setAttribute('cx', n2(x)); p.setAttribute('cy', n2(Number.isFinite(y) ? geo.Y(y) : -99));
        out.textContent = fmt(y, u);
      },
      ridisegna: disegna,
    };
    lettore(svg, () => geo, tt => [[c.simbolo, fmt(valoreA(tt), u)]], T);
    requestAnimationFrame(disegna);
    return g;
  }
  // ---------------------------------------------------------------- una curva y(x) (la risonanza A(ωf), E(r), V(x)…)
  // cu: { x, y, xnome, xdim, punto: [x, y] (dove sta la scena), ymin, ymax (l'intervallo da mostrare: oltre si taglia),
  // rif: { y, nome } (una seconda curva tratteggiata per confronto, es. il dipolo puntiforme), punti: [[x, y, nome]]
  // (altri punti segnati, es. gli isotopi) }. I NaN interrompono la linea (es. sopra una carica, dove il campo diverge)
  function graficoCurva(c, cu) {
    const box = document.createElement('div');
    box.className = 'fgr-g';
    const u = unitaDi(c.dim), ux = unitaDi(cu.xdim), id = 'fgrc' + (++uid);
    box.innerHTML = `<div class="fgr-h"><b>${esc(c.simbolo)}</b> <span>${esc(c.nome)}${u ? ` (${esc(u)})` : ''}</span>${cu.rif ? `<span class="fgr-leg"><span><i class="fe-K"></i>esatto</span><span><i class="fgr-rifk"></i>${esc(cu.rif.nome)}</span></span>` : ''}<output class="fgr-v"></output></div><svg class="fgr-svg" role="img" aria-label="${esc(c.nome)}"></svg>`;
    el.appendChild(box);
    const svg = box.querySelector('svg'), out = box.querySelector('.fgr-v'), xs = cu.x, ys = cu.y, x0 = xs[0], x1 = xs[xs.length - 1];
    if (cu.punto) out.textContent = `${fmt(cu.punto[1], u)} a ${fmt(cu.punto[0], ux)}`;
    let geo = null;
    const percorso = (Y, X, vals) => { let d = '', su = false; vals.forEach((y, i) => { const py = Number.isFinite(y) ? Y(y) : NaN, px = X(xs[i]); if (Number.isFinite(py) && Number.isFinite(px)) { d += `${su ? 'L' : 'M'}${n2(px)},${n2(py)}`; su = true; } else su = false; }); return d; };
    // scala logaritmica (cu.logx, cu.logy): le potenze di 10, e 2 e 5 se le decadi sono poche
    const lg = Math.log10, tackLog = (a, b) => {
      const out = [], dec = Math.ceil(lg(b) - 1e-9) - Math.floor(lg(a) + 1e-9), passi = dec <= 2 ? [1, 2, 5] : [1];
      for (let e = Math.floor(lg(a)); e <= Math.ceil(lg(b)); e += dec > 6 ? 2 : 1) for (const m of passi) { const x = m * Math.pow(10, e); if (x >= a * (1 - 1e-9) && x <= b * (1 + 1e-9)) out.push(x); }
      return out;
    };
    const disegna = () => {
      const r = svg.getBoundingClientRect(), W = Math.round(r.width), H = Math.round(r.height);
      if (!W || !H) return;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      const fin = [...ys, ...(cu.rif?.y || [])].filter(Number.isFinite);
      const ml = 46, mr = 10, mt = 6, mb = 18;
      let X, Y, tyT, txT, fy, fx;
      if (cu.logy) {
        const pos = fin.filter(y => y > 0), a = Math.pow(10, Math.floor(lg(cu.ymin ?? Math.min(...pos)))), b = Math.pow(10, Math.ceil(lg(cu.ymax ?? Math.max(...pos))));
        Y = y => (y > 0 ? mt + (H - mt - mb) * (1 - (lg(y) - lg(a)) / ((lg(b) - lg(a)) || 1)) : NaN);
        tyT = tackLog(a, b).filter((_, i, v) => v.length <= 6 || i % Math.ceil(v.length / 6) === 0); fy = y => fmtNum(y, 1);
      } else {
        const ty = tacche(cu.ymin ?? Math.min(0, ...fin), cu.ymax ?? Math.max(...fin, 0), 3);
        Y = y => mt + (H - mt - mb) * (1 - (y - ty.lo) / (ty.hi - ty.lo || 1));
        tyT = ty.tacche; fy = y => fmtTacca(y, ty.passo);
        if (ty.lo < 0 && ty.hi > 0) tyT.zero = true;
      }
      if (cu.logx) {
        X = x => (x > 0 ? ml + (W - ml - mr) * (lg(x) - lg(x0)) / ((lg(x1) - lg(x0)) || 1) : NaN);
        txT = tackLog(x0, x1); fx = x => fmtNum(x, 1);
      } else {
        // tante tacche quante ne stanno con la scritta più lunga (2,0·10⁻⁴ è più larga di 0,1)
        let tx = tacche(x0, x1, Math.max(3, Math.min(7, Math.floor(W / 80))));
        for (let n = 6; n >= 2; n--) {
          const lun = Math.max(...tx.tacche.map(x => fmtTacca(x, tx.passo).length)) * 5.6 + 10;
          if (lun * tx.tacche.length <= W - ml - mr) break;
          tx = tacche(x0, x1, n);
        }
        X = x => ml + (W - ml - mr) * ((x - x0) / ((x1 - x0) || 1));
        txT = tx.tacche.filter(x => x >= x0 - (x1 - x0) * 1e-9 && x <= x1 + (x1 - x0) * 1e-9); fx = x => fmtTacca(x, tx.passo);
      }
      geo = { X, Y, W, H, ml, mr, mt, mb };
      let s = `<clipPath id="${id}"><rect x="${ml}" y="${mt}" width="${W - ml - mr}" height="${H - mt - mb}"/></clipPath>`;
      for (const y of tyT) s += `<line class="fgr-grid" x1="${ml}" x2="${W - mr}" y1="${n2(Y(y))}" y2="${n2(Y(y))}"/><text class="fgr-tk" x="${ml - 5}" y="${n2(Y(y) + 3.5)}" text-anchor="end">${esc(fy(y))}</text>`;
      // la tacca vicino al bordo destro si allinea a destra (non esce dal riquadro)
      for (const x of txT) { const px = X(x); s += `<text class="fgr-tk" x="${n2(px)}" y="${H - 4}" text-anchor="${px > W - mr - 14 ? 'end' : 'middle'}">${esc(fx(x))}</text>`; }
      if (tyT.zero) s += `<line class="fgr-zero" x1="${ml}" x2="${W - mr}" y1="${n2(Y(0))}" y2="${n2(Y(0))}"/>`;
      if (cu.logx || cu.logy) s += `<text class="fgr-tk" x="${ml + 4}" y="${mt + 10}">scala logaritmica</text>`;
      s += `<text class="fgr-tk" x="${W - mr}" y="${mt + 10}" text-anchor="end">${esc(cu.xnome || '')}${ux ? ` (${esc(ux)})` : ''} →</text>`;
      if (cu.rif) s += `<path class="fgr-l fgr-rif" clip-path="url(#${id})" d="${percorso(Y, X, cu.rif.y)}"/>`;
      s += `<path class="fgr-l" clip-path="url(#${id})" d="${percorso(Y, X, ys)}"/>`;
      for (const q of cu.punti || []) if (Number.isFinite(q[1])) s += `<circle class="fgr-pt" cx="${n2(X(q[0]))}" cy="${n2(Y(q[1]))}" r="3.5"/><text class="fgr-tk" x="${n2(X(q[0]))}" y="${n2(Y(q[1]) - 7)}" text-anchor="middle">${esc(q[2] || '')}</text>`;
      if (cu.punto && Number.isFinite(cu.punto[1])) s += `<line class="fgr-cur" x1="${n2(X(cu.punto[0]))}" x2="${n2(X(cu.punto[0]))}" y1="${mt}" y2="${H - mb}"/><circle class="fgr-pt" cx="${n2(X(cu.punto[0]))}" cy="${n2(Math.max(mt, Math.min(H - mb, Y(cu.punto[1]))))}" r="4.5"/>`;
      s += '<line class="fgr-hov" display="none"/><text class="fgr-ht" display="none"></text>';
      svg.innerHTML = s;
    };
    // passando con il mouse si legge il valore della curva a quella x
    const valore = (vals, i, w) => (Number.isFinite(vals[i]) && Number.isFinite(vals[i + 1]) ? vals[i] + (vals[i + 1] - vals[i]) * w : NaN);
    svg.addEventListener('pointermove', e => {
      if (!geo) return;
      const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * geo.W / r.width;
      const t = Math.max(0, Math.min(1, (x - geo.ml) / (geo.W - geo.ml - geo.mr)));
      const xv = cu.logx ? Math.pow(10, lg(x0) + t * (lg(x1) - lg(x0))) : x0 + t * (x1 - x0);
      let i = 0; while (i < xs.length - 2 && xs[i + 1] < xv) i++;
      const w = (xv - xs[i]) / ((xs[i + 1] - xs[i]) || 1), yv = valore(ys, i, w);
      const h = svg.querySelector('.fgr-hov'), tx = svg.querySelector('.fgr-ht'), X = geo.X(xv);
      h.removeAttribute('display'); h.setAttribute('x1', n2(X)); h.setAttribute('x2', n2(X)); h.setAttribute('y1', geo.mt); h.setAttribute('y2', geo.H - geo.mb);
      tx.removeAttribute('display'); tx.textContent = `${fmt(xv, ux)} · ${c.simbolo} ${Number.isFinite(yv) ? fmt(yv, u) : '—'}${cu.rif ? ` (${fmt(valore(cu.rif.y, i, w), u)})` : ''}`;
      const dx = X > geo.W / 2 ? -8 : 8; tx.setAttribute('x', n2(X + dx)); tx.setAttribute('y', geo.mt + 24); tx.setAttribute('text-anchor', dx < 0 ? 'end' : 'start');
    });
    svg.addEventListener('pointerleave', () => { svg.querySelector('.fgr-hov')?.setAttribute('display', 'none'); svg.querySelector('.fgr-ht')?.setAttribute('display', 'none'); });
    requestAnimationFrame(disegna);
    return { cursore() {}, ridisegna: disegna };
  }
  // ---------------------------------------------------------------- le energie
  function graficoEnergie(camp, T) {
    const box = document.createElement('div');
    box.className = 'fgr-g fgr-e';
    const Es = camp.stati.map(S => S.E);
    const linee = LINEE_E.filter(l => !l.se || Es.some(E => l.se(E)));
    const barre = ENERGIE.filter(e => Es.some(E => E[e.k] != null));
    box.innerHTML = `<div class="fgr-h"><b>E</b> <span>energie (J)</span>
      <span class="fgr-leg">${linee.map(l => `<span><i class="${l.cls}"></i>${esc(l.nome)}</span>`).join('')}</span></div>
      <div class="fgr-ebox"><svg class="fgr-svg" role="img" aria-label="Energie nel tempo"></svg><div class="fgr-bar" aria-label="Energie all'istante attuale"></div></div>`;
    el.appendChild(box);
    const svg = box.querySelector('svg'), bar = box.querySelector('.fgr-bar');
    const serie = linee.map(l => Es.map(E => l.val(E) ?? 0));
    let geo = null;
    let maxBar = 0;
    for (const E of Es) for (const e of barre) maxBar = Math.max(maxBar, Math.abs(E[e.k] || 0));
    bar.innerHTML = barre.map(e => `<div class="fgr-br"><span class="fgr-bn">${esc(e.nome)}</span><span class="fgr-bt"><i class="fe-${e.fam}"></i></span><output></output></div>`).join('');
    const disegna = () => {
      const r = svg.getBoundingClientRect(), W = Math.round(r.width), H = Math.round(r.height);
      if (!W || !H) return;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      let lo = 0, hi = 0;
      for (const s of serie) for (const y of s) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
      const ty = tacche(lo, hi || 1, 3), tx = tacche(0, T, Math.max(3, Math.min(6, Math.floor(W / 80))));
      const ml = 46, mr = 10, mt = 6, mb = 18;
      const X = x => ml + (W - ml - mr) * (x / (T || 1)), Y = y => mt + (H - mt - mb) * (1 - (y - ty.lo) / (ty.hi - ty.lo || 1));
      geo = { X, Y, W, H, ml, mr, mt, mb };
      let s = '';
      for (const y of ty.tacche) s += `<line class="fgr-grid" x1="${ml}" x2="${W - mr}" y1="${n2(Y(y))}" y2="${n2(Y(y))}"/><text class="fgr-tk" x="${ml - 5}" y="${n2(Y(y) + 3.5)}" text-anchor="end">${esc(fmtTacca(y, ty.passo))}</text>`;
      for (const x of tx.tacche) if (x <= T * (1 + 1e-9)) s += `<text class="fgr-tk" x="${n2(X(x))}" y="${H - 4}" text-anchor="middle">${esc(fmtTacca(x, tx.passo))}</text>`;
      linee.forEach((l, j) => { s += `<polyline class="fgr-l ${l.cls}" points="${camp.t.map((x, i) => `${n2(X(x))},${n2(Y(serie[j][i]))}`).join(' ')}"/>`; });
      s += '<line class="fgr-cur"/><line class="fgr-hov" display="none"/><text class="fgr-ht" display="none"></text>';
      svg.innerHTML = s;
      g.cursore(t);
    };
    const statoA = tt => { let i = 0; while (i < camp.t.length - 1 && camp.t[i + 1] <= tt) i++; return i; };
    const g = {
      cursore(tt) {
        if (!geo) return;
        const x = geo.X(Math.min(tt, T)), cur = svg.querySelector('.fgr-cur');
        if (cur) { cur.setAttribute('x1', n2(x)); cur.setAttribute('x2', n2(x)); cur.setAttribute('y1', geo.mt); cur.setAttribute('y2', geo.H - geo.mb); }
        const E = Es[statoA(Math.min(tt, T))] || {};
        bar.querySelectorAll('.fgr-br').forEach((row, j) => {
          const val = E[barre[j].k] || 0;
          row.querySelector('i').style.width = (maxBar > 0 ? Math.abs(val) / maxBar * 100 : 0).toFixed(2) + '%';
          row.querySelector('output').textContent = fmt(val, 'J');
        });
      },
      ridisegna: disegna,
    };
    lettore(svg, () => geo, tt => { const E = Es[statoA(tt)] || {}; return linee.map(l => [l.nome, fmt(l.val(E) ?? 0, 'J')]); }, T);
    requestAnimationFrame(disegna);
    return g;
  }
  // ---------------------------------------------------------------- lettura con il mouse e clic per spostarsi nel tempo
  function lettore(svg, geoF, righe, T) {
    let premuto = false;
    const tDi = e => { const geo = geoF(); if (!geo) return null; const r = svg.getBoundingClientRect(); const x = (e.clientX - r.left) * geo.W / r.width; return Math.max(0, Math.min(T, (x - geo.ml) / (geo.W - geo.ml - geo.mr) * T)); };
    svg.addEventListener('pointermove', e => {
      const geo = geoF(), tt = tDi(e); if (tt == null) return;
      const h = svg.querySelector('.fgr-hov'), tx = svg.querySelector('.fgr-ht');
      if (!h) return;
      const x = geo.X(tt);
      h.removeAttribute('display'); h.setAttribute('x1', n2(x)); h.setAttribute('x2', n2(x)); h.setAttribute('y1', geo.mt); h.setAttribute('y2', geo.H - geo.mb);
      tx.removeAttribute('display');
      const testo = `t = ${fmt(tt, 's')} · ` + righe(tt).map(([a, b]) => `${a} ${b}`).join(' · ');
      tx.textContent = testo;
      const dx = x > geo.W / 2 ? -8 : 8;
      tx.setAttribute('x', n2(x + dx)); tx.setAttribute('y', geo.mt + 12); tx.setAttribute('text-anchor', dx < 0 ? 'end' : 'start');
      if (premuto) onSeek?.(tt);
    });
    svg.addEventListener('pointerleave', () => { svg.querySelector('.fgr-hov')?.setAttribute('display', 'none'); svg.querySelector('.fgr-ht')?.setAttribute('display', 'none'); premuto = false; });
    svg.addEventListener('pointerdown', e => { premuto = true; const tt = tDi(e); if (tt != null) onSeek?.(tt); try { svg.setPointerCapture(e.pointerId); } catch { } });
    svg.addEventListener('pointerup', () => { premuto = false; });
  }
  const ro = new ResizeObserver(() => { for (const g of grafici) g.ridisegna(); });
  ro.observe(el);
  return v;
}

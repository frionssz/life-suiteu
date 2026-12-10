// ============ GRAFICI E DISEGNI DEL TUTOR ============
// L'AI non genera immagini: scrive COSA disegnare. Un blocco ```grafico contiene un JSON con funzioni e regioni,
// che qui vengono calcolate punto per punto e disegnate con Plotly (2D e 3D girevole); un blocco ```svg contiene
// uno schema, mostrato come immagine (dentro <img> un SVG non può eseguire codice né caricare nulla da fuori).
import { S, api, changed, convAperte } from './store.js';
import { esc, I, toast } from './util.js';

// ---------------------------------------------------------------- interprete delle espressioni
// Nessun eval: solo numeri, le variabili ammesse, le funzioni qui sotto e gli operatori matematici e logici.
const FN = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  arcsin: Math.asin, arccos: Math.acos, arctan: Math.atan, atan2: Math.atan2,
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, exp: Math.exp, ln: Math.log, log: Math.log,
  log10: Math.log10, log2: Math.log2, sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, sign: Math.sign,
  floor: Math.floor, ceil: Math.ceil, round: Math.round, min: Math.min, max: Math.max, pow: Math.pow,
  cot: x => 1 / Math.tan(x), sec: x => 1 / Math.cos(x), csc: x => 1 / Math.sin(x),
};
const CONST = { pi: Math.PI, e: Math.E };
const CMP = {
  '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '>=': (a, b) => a >= b,
  '==': (a, b) => Math.abs(a - b) < 1e-9, '=': (a, b) => Math.abs(a - b) < 1e-9, '!=': (a, b) => Math.abs(a - b) >= 1e-9,
};

function tokenize(src) {
  if (String(src).length > 600) throw new Error('espressione troppo lunga');   // B11 (e niente parentesi annidate all'infinito)
  const s = String(src).replace(/π/g, 'pi').replace(/[·×]/g, '*').replace(/[−–]/g, '-').replace(/\*\*/g, '^')
    .replace(/√/g, 'sqrt').replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/≠/g, '!=');
  const toks = [];
  let i = 0, m;
  while (i < s.length) {
    const rest = s.slice(i);
    if (/^\s/.test(rest)) { i++; continue; }
    if ((m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(rest))) toks.push({ k: 'n', v: parseFloat(m[0]) });
    else if ((m = /^[a-zA-Z_][a-zA-Z_0-9]*/.exec(rest))) toks.push({ k: 'id', v: m[0] });
    else if ((m = /^(<=|>=|==|!=|&&|\|\||[-+*/^(),<>!=|])/.exec(rest))) toks.push({ k: 'op', v: m[0] });
    else throw new Error(`carattere non valido "${rest[0]}" in "${src}"`);
    i += m[0].length;
  }
  return toks;
}

export function compile(src, vars = []) {
  if (typeof src === 'number') return () => src;
  const t = tokenize(src);
  let p = 0;
  const op = v => t[p]?.k === 'op' && t[p].v === v;
  const word = w => t[p]?.k === 'id' && t[p].v === w;
  const expect = v => { if (!op(v)) throw new Error(`manca "${v}" in "${src}"`); p++; };

  function or() { let a = and(); while (op('||') || word('or')) { p++; const l = a, r = and(); a = e => (l(e) || r(e)) ? 1 : 0; } return a; }
  function and() { let a = cmp(); while (op('&&') || word('and')) { p++; const l = a, r = cmp(); a = e => (l(e) && r(e)) ? 1 : 0; } return a; }
  // anche catene come 0 <= x <= 2
  function cmp() {
    const terms = [add()], fs = [];
    while (t[p]?.k === 'op' && CMP[t[p].v]) { fs.push(CMP[t[p++].v]); terms.push(add()); }
    if (!fs.length) return terms[0];
    return e => { const v = terms.map(f => f(e)); return fs.every((f, i) => f(v[i], v[i + 1])) ? 1 : 0; };
  }
  function add() {
    let a = mul();
    while (op('+') || op('-')) { const o = t[p++].v, l = a, r = mul(); a = o === '+' ? e => l(e) + r(e) : e => l(e) - r(e); }
    return a;
  }
  // moltiplicazione esplicita e implicita (2x, 2(x+1), (x+1)(x-1))
  function mul() {
    let a = unary();
    for (; ;) {
      if (op('*') || op('/')) { const o = t[p++].v, l = a, r = unary(); a = o === '*' ? e => l(e) * r(e) : e => l(e) / r(e); continue; }
      const n = t[p];
      if (n && (n.k === 'n' || (n.k === 'id' && !['and', 'or', 'not'].includes(n.v)) || op('('))) { const l = a, r = unary(); a = e => l(e) * r(e); continue; }
      return a;
    }
  }
  function unary() {
    if (op('-')) { p++; const a = unary(); return e => -a(e); }
    if (op('+')) { p++; return unary(); }
    if (op('!') || word('not')) { p++; const a = unary(); return e => a(e) ? 0 : 1; }
    return power();
  }
  function power() {
    const b = primary();
    if (op('^')) { p++; const x = unary(); return e => Math.pow(b(e), x(e)); }
    return b;
  }
  function primary() {
    const k = t[p];
    if (!k) throw new Error(`espressione incompleta: "${src}"`);
    if (k.k === 'n') { p++; return () => k.v; }
    if (op('(')) { p++; const a = or(); expect(')'); return a; }
    if (op('|')) { p++; const a = add(); expect('|'); return e => Math.abs(a(e)); }
    if (k.k === 'id') {
      p++;
      if (Object.hasOwn(FN, k.v) && op('(')) {
        p++; const args = [];
        if (!op(')')) { args.push(or()); while (op(',')) { p++; args.push(or()); } }
        expect(')');
        const f = FN[k.v];
        return args.length === 1 ? (a => e => f(a(e)))(args[0]) : e => f(...args.map(a => a(e)));
      }
      if (vars.includes(k.v)) return e => e[k.v];
      if (Object.hasOwn(CONST, k.v)) { const c = CONST[k.v]; return () => c; }
      throw new Error(`non conosco "${k.v}" in "${src}"`);
    }
    throw new Error(`simbolo inatteso "${k.v}" in "${src}"`);
  }

  const root = or();
  if (p < t.length) throw new Error(`simbolo inatteso "${t[p].v}" in "${src}"`);
  return e => Number(root(e));
}

// ---------------------------------------------------------------- aiuti per i dati
const arr = v => (Array.isArray(v) ? v : v ? [v] : []);
// B11: un blocco scritto dall'AI non può chiedere centinaia di griglie da 260×260 o di curve: ogni gruppo ha il suo tetto
// (oltre, il resto si ignora). I tetti sono larghi per un uso normale
const TETTO = { funzioni: 30, parametriche: 30, curve: 30, regioni: 8, implicite: 12, livelli: 6, valori: 24, superfici: 8,
                vettori: 100, segmenti: 100, rette: 60, punti: 500 };
const tanti = (v, gruppo) => arr(v).slice(0, TETTO[gruppo]);
const num = v => (typeof v === 'number' ? v : compile(String(v))({}));
const rng = (r, d) => {
  if (!Array.isArray(r) || r.length !== 2) return d;
  const v = r.map(num);
  return v.every(Number.isFinite) && v[1] > v[0] ? v : d;
};
const lin = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1));
const fin = v => (Number.isFinite(v) ? v : null);
const PAL = ['#3b82f6', '#ef4444', '#22c55e', '#f59e0b', '#8b5cf6', '#14b8a6', '#ec4899', '#64748b'];
const rgba = (hex, a) => { const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };
const mixWhite = (hex, k) => { const n = parseInt(hex.replace('#', '').slice(0, 6), 16), c = [n >> 16 & 255, n >> 8 & 255, n & 255].map(x => Math.round(x + (255 - x) * k)); return `rgb(${c.join(',')})`; };
const okColor = c => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : null);

function theme(light) {
  if (light || document.documentElement.dataset.mode !== 'dark')
    return { ink: '#1f2937', soft: '#6b7280', grid: 'rgba(0,0,0,.08)', axis: 'rgba(0,0,0,.45)', bg: light ? '#ffffff' : 'rgba(0,0,0,0)' };
  return { ink: '#ece8f2', soft: '#a7a1b3', grid: 'rgba(255,255,255,.08)', axis: 'rgba(255,255,255,.5)', bg: 'rgba(0,0,0,0)' };
}

function baseLayout(s, th) {
  return {
    title: s.titolo ? { text: esc(s.titolo), font: { size: 15 }, x: 0.02, xanchor: 'left' } : undefined,
    paper_bgcolor: th.bg, plot_bgcolor: th.bg,
    font: { family: '-apple-system, BlinkMacSystemFont, system-ui, sans-serif', color: th.ink, size: 12 },
    margin: { l: 50, r: 20, t: s.titolo ? 48 : 20, b: 44 },
    legend: { orientation: 'h', x: 0, y: -0.14, bgcolor: 'rgba(0,0,0,0)' },
    modebar: { bgcolor: 'rgba(0,0,0,0)', color: th.soft, activecolor: th.ink },
    hovermode: 'closest',
    uirevision: 'tutor', // ridisegnando (cambio di tema) restano zoom e rotazione che hai scelto
  };
}

// ---------------------------------------------------------------- grafici 2D
export function fig2d(s, th) {
  const data = [], ann = [], shapes = [], seen = { x: [], y: [] };
  let ci = 0;
  const col = o => okColor(o.colore) || PAL[ci++ % PAL.length];
  const ax = arr(s.assi);
  const fnTraces = [];
  let X = rng(s.x, null), Y = rng(s.y, null);

  // curve parametriche, punti, vettori e segmenti non dipendono dal riquadro: servono anche a sceglierlo
  for (const o of tanti(s.parametriche, 'parametriche')) {
    const fx = compile(o.x, ['t']), fy = compile(o.y, ['t']), T = rng(o.t, [0, 2 * Math.PI]), c = col(o);
    const ts = lin(T[0], T[1], 900), xs = ts.map(t => fin(fx({ t }))), ys = ts.map(t => fin(fy({ t })));
    seen.x.push(...xs.filter(v => v != null)); seen.y.push(...ys.filter(v => v != null));
    data.push({ type: 'scatter', mode: 'lines', x: xs, y: ys, name: o.nome || 'curva', line: { color: c, width: 2.6, dash: o.tratteggiato ? 'dash' : 'solid' } });
  }
  for (const o of tanti(s.segmenti, 'segmenti')) {
    const a = arr(o.da).map(num), b = arr(o.a).map(num), c = col(o);
    seen.x.push(a[0], b[0]); seen.y.push(a[1], b[1]);
    data.push({ type: 'scatter', mode: 'lines', x: [a[0], b[0]], y: [a[1], b[1]], name: o.nome || '', showlegend: !!o.nome, line: { color: c, width: 2, dash: o.tratteggiato === false ? 'solid' : o.tratteggiato ? 'dash' : 'solid' }, hoverinfo: 'skip' });
  }
  for (const o of tanti(s.vettori, 'vettori')) {
    const a = o.da ? arr(o.da).map(num) : [0, 0], b = arr(o.a).map(num), c = col(o);
    seen.x.push(a[0], b[0]); seen.y.push(a[1], b[1]);
    ann.push({ x: b[0], y: b[1], ax: a[0], ay: a[1], xref: 'x', yref: 'y', axref: 'x', ayref: 'y', showarrow: true, arrowhead: 3, arrowsize: 1.2, arrowwidth: 2.4, arrowcolor: c, text: '' });
    if (o.nome) ann.push({ x: b[0], y: b[1], xref: 'x', yref: 'y', text: `<b>${esc(o.nome)}</b>`, showarrow: false, xshift: 12, yshift: 10, font: { color: c, size: 13 } });
  }
  const pts = tanti(s.punti, 'punti').map(o => ({ x: num(o.x), y: num(o.y), nome: o.nome || '', c: okColor(o.colore) }));
  for (const q of pts) { seen.x.push(q.x); seen.y.push(q.y); }

  // riquadro: quello indicato, altrimenti dai dati
  const span = (vals, pad) => { const v = vals.filter(Number.isFinite); if (!v.length) return null; let a = Math.min(...v, 0), b = Math.max(...v, 0); if (b - a < 1e-9) { a -= 1; b += 1; } const d = (b - a) * pad; return [a - d, b + d]; };
  if (!X) X = arr(s.funzioni).length || !seen.x.length ? [-5, 5] : span(seen.x, 0.15);

  for (const o of tanti(s.funzioni, 'funzioni')) {
    const f = compile(o.f, ['x']), c = col(o), xs = lin(X[0], X[1], 900);
    const ys = xs.map(x => fin(f({ x })));
    fnTraces.push(ys);
    data.push({ type: 'scatter', mode: 'lines', x: xs, y: ys, name: o.nome || `y = ${o.f}`, line: { color: c, width: 2.6, dash: o.tratteggiato ? 'dash' : 'solid' } });
  }
  if (!Y) {
    const v = fnTraces.flat().filter(x => x != null).sort((a, b) => a - b);
    if (v.length) {
      let a = v[Math.floor(v.length * 0.02)], b = v[Math.ceil(v.length * 0.98) - 1];
      a = Math.min(a, ...seen.y.filter(Number.isFinite)); b = Math.max(b, ...seen.y.filter(Number.isFinite));
      if (b - a < 1e-9) { a -= 1; b += 1; }
      const d = (b - a) * 0.12; Y = [a - d, b + d];
    } else Y = seen.y.length ? span(seen.y, 0.15) : s.x ? X.slice() : [-5, 5];
  }
  // asintoti: niente linee verticali finte dove la funzione esplode o salta
  const H = Y[1] - Y[0];
  for (const ys of fnTraces) {
    for (let i = 0; i < ys.length; i++) {
      if (ys[i] != null && (ys[i] < Y[0] - 3 * H || ys[i] > Y[1] + 3 * H)) ys[i] = null;
      if (i && ys[i] != null && ys[i - 1] != null && Math.abs(ys[i] - ys[i - 1]) > 1.5 * H) ys[i] = null;
    }
  }

  // regioni, curve implicite e curve di livello: calcolate su una griglia del riquadro
  const grid = (n, f) => {
    const xs = lin(X[0], X[1], n), ys = lin(Y[0], Y[1], n);
    return { xs, ys, z: ys.map(y => xs.map(x => f(x, y))) };
  };
  for (const o of tanti(s.regioni, 'regioni')) {
    const cond = compile(o.condizione || o.f, ['x', 'y']), c = col(o);
    const g = grid(260, (x, y) => (cond({ x, y }) ? 1 : 0));
    data.unshift(
      { type: 'heatmap', x: g.xs, y: g.ys, z: g.z.map(r => r.map(v => (v ? 1 : null))), colorscale: [[0, rgba(c, 0.3)], [1, rgba(c, 0.3)]], showscale: false, hoverinfo: 'skip', zsmooth: false },
      { type: 'contour', x: g.xs, y: g.ys, z: g.z, autocontour: false, contours: { start: 0.5, end: 0.5, size: 1, coloring: 'lines' }, colorscale: [[0, c], [1, c]], line: { width: 1.6 }, showscale: false, hoverinfo: 'skip', showlegend: false },
      { type: 'scatter', x: [null], y: [null], mode: 'markers', marker: { symbol: 'square', size: 13, color: rgba(c, 0.45), line: { color: c, width: 1 } }, name: o.nome || 'regione' },
    );
  }
  for (const o of tanti(s.implicite, 'implicite')) {
    const f = compile(o.f, ['x', 'y']), c = col(o), g = grid(240, (x, y) => fin(f({ x, y })));
    data.push({ type: 'contour', x: g.xs, y: g.ys, z: g.z, autocontour: false, contours: { start: 0, end: 0, size: 1, coloring: 'lines' }, colorscale: [[0, c], [1, c]], line: { width: 2.6, dash: o.tratteggiato ? 'dash' : 'solid' }, showscale: false, hoverinfo: 'skip', name: o.nome || `${o.f} = 0`, showlegend: true });
  }
  for (const o of tanti(s.livelli, 'livelli')) {
    const f = compile(o.f, ['x', 'y']), c = col(o), g = grid(220, (x, y) => fin(f({ x, y })));
    const vals = tanti(o.valori, 'valori').map(num).filter(Number.isFinite);
    const lab = { showlabels: true, labelfont: { size: 11, color: th.ink } };
    if (vals.length) vals.forEach((v, i) => data.push({ type: 'contour', x: g.xs, y: g.ys, z: g.z, autocontour: false, contours: { start: v, end: v, size: 1, coloring: 'lines', ...lab }, colorscale: [[0, PAL[(ci + i) % PAL.length]], [1, PAL[(ci + i) % PAL.length]]], line: { width: 2 }, showscale: false, name: `${o.nome || 'f'} = ${v}`, showlegend: true, hoverinfo: 'skip' }));
    else data.push({ type: 'contour', x: g.xs, y: g.ys, z: g.z, ncontours: 12, contours: { coloring: 'lines', ...lab }, colorscale: [[0, mixWhite(c, 0.6)], [1, c]], line: { width: 1.8 }, showscale: false, name: o.nome || 'curve di livello', showlegend: true, hoverinfo: 'skip' });
  }
  for (const o of tanti(s.rette, 'rette')) {
    const c = col(o), line = { color: c, width: 1.8, dash: o.tratteggiato === false ? 'solid' : 'dash' };
    if (o.x != null) shapes.push({ type: 'line', xref: 'x', yref: 'paper', x0: num(o.x), x1: num(o.x), y0: 0, y1: 1, line });
    if (o.y != null) shapes.push({ type: 'line', xref: 'paper', yref: 'y', x0: 0, x1: 1, y0: num(o.y), y1: num(o.y), line });
    if (o.nome) ann.push({ xref: o.x != null ? 'x' : 'paper', yref: o.y != null ? 'y' : 'paper', x: o.x != null ? num(o.x) : 1, y: o.y != null ? num(o.y) : 1, text: esc(o.nome), showarrow: false, xanchor: o.x != null ? 'left' : 'right', yanchor: 'bottom', xshift: 4, font: { color: c } });
  }
  if (pts.length) data.push({ type: 'scatter', mode: 'markers+text', x: pts.map(q => q.x), y: pts.map(q => q.y), text: pts.map(q => esc(q.nome)), textposition: 'top right', marker: { size: 9, color: pts.map(q => q.c || th.ink), line: { color: th.bg === '#ffffff' ? '#fff' : 'rgba(0,0,0,.4)', width: 1 } }, textfont: { size: 13, color: th.ink }, showlegend: false, hovertemplate: '(%{x:.3g}, %{y:.3g})<extra></extra>' });

  const axis = (title, r) => ({ range: r, title: { text: esc(title || '') }, zeroline: true, zerolinecolor: th.axis, zerolinewidth: 1.6, gridcolor: th.grid, linecolor: th.grid, tickcolor: th.grid, automargin: true });
  // stessa scala: si restringe il riquadro, non si allargano gli assi (il disegno resta grande e centrato)
  const same = s.stessa_scala ? { constrain: 'domain' } : {};
  const layout = { ...baseLayout(s, th), xaxis: { ...axis(ax[0] || 'x', X), ...same }, yaxis: { ...axis(ax[1] || 'y', Y), ...same, ...(s.stessa_scala ? { scaleanchor: 'x', scaleratio: 1 } : {}) }, annotations: ann, shapes };
  layout.showlegend = data.some(d => d.showlegend !== false && d.name);
  return { data, layout };
}

// ---------------------------------------------------------------- grafici 3D
export function fig3d(s, th) {
  const data = [], X = rng(s.x, [-3, 3]), Y = rng(s.y, X), Z = rng(s.z, null), ax = arr(s.assi);
  let ci = 0;
  const col = o => okColor(o.colore) || PAL[ci++ % PAL.length];
  const clipZ = v => (v == null || !Z ? v : v < Z[0] - 1e-9 || v > Z[1] + 1e-9 ? null : v);

  for (const o of tanti(s.superfici, 'superfici')) {
    const f = compile(o.z || o.f, ['x', 'y']), dove = o.dove ? compile(o.dove, ['x', 'y']) : null, c = col(o);
    const xs = lin(X[0], X[1], 80), ys = lin(Y[0], Y[1], 80);
    const z = ys.map(y => xs.map(x => (dove && !dove({ x, y }) ? null : clipZ(fin(f({ x, y }))))));
    data.push({ type: 'surface', x: xs, y: ys, z, colorscale: [[0, mixWhite(c, 0.65)], [1, c]], showscale: false, opacity: o.opacita ?? 0.92, name: o.nome || `z = ${o.z || o.f}`, showlegend: true, contours: { z: { show: true, usecolormap: true, highlightcolor: '#ffffff', project: { z: false } } } });
  }
  for (const o of tanti(s.parametriche, 'parametriche')) {
    const fx = compile(o.x, ['u', 'v']), fy = compile(o.y, ['u', 'v']), fz = compile(o.z, ['u', 'v']), c = col(o);
    const us = lin(...rng(o.u, [0, 2 * Math.PI]), 70), vs = lin(...rng(o.v, [0, Math.PI]), 70);
    const P = vs.map(v => us.map(u => [fin(fx({ u, v })), fin(fy({ u, v })), fin(fz({ u, v }))]));
    data.push({ type: 'surface', x: P.map(r => r.map(q => q[0])), y: P.map(r => r.map(q => q[1])), z: P.map(r => r.map(q => q[2])), colorscale: [[0, mixWhite(c, 0.65)], [1, c]], showscale: false, opacity: o.opacita ?? 0.9, name: o.nome || 'superficie', showlegend: true });
  }
  for (const o of tanti(s.curve, 'curve')) {
    const fx = compile(o.x, ['t']), fy = compile(o.y, ['t']), fz = compile(o.z, ['t']), c = col(o), ts = lin(...rng(o.t, [0, 2 * Math.PI]), 600);
    data.push({ type: 'scatter3d', mode: 'lines', x: ts.map(t => fin(fx({ t }))), y: ts.map(t => fin(fy({ t }))), z: ts.map(t => fin(fz({ t }))), line: { color: c, width: 6 }, name: o.nome || 'curva' });
  }
  for (const o of tanti(s.vettori, 'vettori')) {
    const a = o.da ? arr(o.da).map(num) : [0, 0, 0], b = arr(o.a).map(num), c = col(o), d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const len = Math.hypot(...d) || 1;
    data.push({ type: 'scatter3d', mode: 'lines', x: [a[0], b[0]], y: [a[1], b[1]], z: [a[2], b[2]], line: { color: c, width: 7 }, name: o.nome || 'vettore', showlegend: !!o.nome });
    data.push({ type: 'cone', x: [b[0]], y: [b[1]], z: [b[2]], u: [d[0] / len], v: [d[1] / len], w: [d[2] / len], anchor: 'tip', sizemode: 'absolute', sizeref: Math.max(0.12, len * 0.14), colorscale: [[0, c], [1, c]], showscale: false, hoverinfo: 'skip' });
  }
  const pts = tanti(s.punti, 'punti');
  if (pts.length) data.push({ type: 'scatter3d', mode: 'markers+text', x: pts.map(q => num(q.x)), y: pts.map(q => num(q.y)), z: pts.map(q => num(q.z)), text: pts.map(q => esc(q.nome || '')), marker: { size: 5, color: pts.map(q => okColor(q.colore) || th.ink) }, textfont: { color: th.ink }, showlegend: false });

  const axis = (t, r) => ({ title: { text: esc(t) }, range: r || undefined, gridcolor: th.grid, zerolinecolor: th.axis, backgroundcolor: 'rgba(0,0,0,0)', showbackground: false, color: th.ink });
  return {
    data,
    layout: {
      ...baseLayout(s, th), margin: { l: 0, r: 0, t: s.titolo ? 44 : 6, b: 0 },
      scene: {
        xaxis: axis(ax[0] || 'x', s.x ? X : null), yaxis: axis(ax[1] || 'y', s.y ? Y : null), zaxis: axis(ax[2] || 'z', Z),
        aspectmode: s.stessa_scala ? 'data' : 'cube', camera: { eye: { x: 1.55, y: 1.55, z: 1.05 } },
      },
      showlegend: data.filter(d => d.showlegend !== false && d.name).length > 1,
    },
  };
}

// ---------------------------------------------------------------- disegno nella chat
let plotly = null;
const loadPlotly = () => plotly || (plotly = new Promise((res, rej) => {
  if (window.Plotly) return res(window.Plotly);
  const sc = document.createElement('script');
  sc.src = '/vendor/plotly.min.js';
  sc.onload = () => res(window.Plotly);
  sc.onerror = () => { plotly = null; rej(new Error('non riesco a caricare la libreria dei grafici')); };
  document.head.appendChild(sc);
}));

function parseSpec(code) {
  try { return JSON.parse(code); } catch { }
  // tolleranza: commenti e virgole finali che a volte compaiono nei JSON scritti a mano
  const fixed = code.replace(/\/\/[^\n"]*$/gm, '').replace(/,\s*([}\]])/g, '$1');
  try { return JSON.parse(fixed); } catch (e) { throw new Error('la descrizione del grafico non è un JSON valido'); }
}

const CONFIG = { displaylogo: false, modeBarButtonsToRemove: ['select2d', 'lasso2d', 'toImage', 'autoScale2d'] };

// il grafico segue la larghezza del suo riquadro (anche quando si apre o si chiude il pannello del PDF)
const sizer = new ResizeObserver(list => list.forEach(({ target: el }) => {
  clearTimeout(el._rt);
  el._rt = setTimeout(() => { if (el.isConnected && el.offsetWidth && el._fullLayout) window.Plotly?.Plots.resize(el).catch(() => { }); }, 80);
}));
// I grafici di Plotly tengono dati, contesti WebGL (il 3D) e ascoltatori finché non si chiama purge (A8). Quelli ancora
// vivi sono qui: si liberano a mano (releasePlots(box) prima di svuotare una chat) e, in ogni caso, quelli tolti dalla pagina
// si liberano quando ne nasce uno nuovo
const plotAttivi = new Set();
function liberaPlot(el) {
  plotAttivi.delete(el);
  clearTimeout(el._rt);
  try { sizer.unobserve(el); } catch { }
  try { window.Plotly?.purge(el); } catch { }
}
export function releasePlots(root = null) {
  for (const el of [...plotAttivi]) if (root ? root.contains(el) : !el.isConnected) liberaPlot(el);
}
// e segue la modalità chiara/scura: i grafici già disegnati cambiano colori dei testi e della griglia
new MutationObserver(() => document.querySelectorAll('figure.viz').forEach(b => b._retheme?.()))
  .observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode'] });

const toolbar = o => `<div class="viz-bar"><button type="button" class="btn ghost sm" data-viz-dl>${I.download} Scarica</button>${o.courseId ? `<button type="button" class="btn ghost sm" data-viz-save>${I.save} Salva nei materiali</button>` : ''}</div>`;

async function drawPlot(box, code, o) {
  const spec = parseSpec(code);
  releasePlots();   // quelli di messaggi già tolti dalla pagina
  const build = light => (spec.tipo === '3d' ? fig3d : fig2d)(spec, theme(light));
  const fig = build(false); // prima i calcoli: gli errori nelle formule escono subito
  const P = await loadPlotly();
  const el = box.querySelector('.viz-plot');
  el.textContent = '';
  await P.newPlot(el, fig.data, fig.layout, CONFIG);
  el._mode = document.documentElement.dataset.mode;
  sizer.observe(el);
  plotAttivi.add(el);
  box._retheme = () => {
    const m = document.documentElement.dataset.mode;
    if (m === el._mode || !el.isConnected) return;
    el._mode = m;
    const g = build(false);
    P.react(el, g.data, g.layout, CONFIG);
  };
  box._title = spec.titolo || (spec.tipo === '3d' ? 'Grafico 3D' : 'Grafico');
  // per scaricare e salvare: versione chiara su fondo bianco, con la stessa inquadratura che stai guardando
  box._export = async () => {
    const g = build(true), is3d = spec.tipo === '3d', w = 1100, h = is3d ? 820 : 700;
    if (is3d && el.layout?.scene?.camera) g.layout.scene.camera = el.layout.scene.camera;
    if (!is3d && el.layout?.xaxis?.range) { g.layout.xaxis.range = el.layout.xaxis.range; g.layout.yaxis.range = el.layout.yaxis.range; }
    let url;
    try { url = await P.toImage({ data: g.data, layout: { ...g.layout, width: w, height: h } }, { format: 'png', width: w, height: h, scale: 2 }); }
    catch (err) {
      // riserva per il 3D (alcuni browser non concedono un secondo contesto grafico): fotografo il grafico come lo vedi
      const sc = is3d && el._fullLayout?.scene?._scene;
      if (!sc) throw err;
      url = await flatten(sc.toImage('png'), el.clientWidth, el.clientHeight);
    }
    return { blob: await (await fetch(url)).blob(), ext: 'png' };
  };
}

// mette l'immagine su un fondo pieno (chiaro o scuro come l'app), così il PNG resta leggibile ovunque
async function flatten(src, w, h) {
  const img = new Image(); img.src = src; await img.decode();
  const cv = document.createElement('canvas'); cv.width = img.naturalWidth || w; cv.height = img.naturalHeight || h;
  const g = cv.getContext('2d');
  g.fillStyle = document.documentElement.dataset.mode === 'dark' ? '#1d1d23' : '#ffffff';
  g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
  return cv.toDataURL('image/png');
}

// controlla il disegno e gli dà sempre viewBox, larghezza e altezza (così si vede uguale ovunque)
function normSvg(code) {
  const m = code.match(/<svg[\s\S]*<\/svg>/i);
  if (!m) throw new Error('nel blocco non c\'è un disegno SVG');
  const doc = new DOMParser().parseFromString(m[0], 'image/svg+xml');
  const root = doc.documentElement;
  if (doc.querySelector('parsererror') || root.nodeName.toLowerCase() !== 'svg') throw new Error('il disegno SVG non è scritto correttamente');
  root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const vb = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  const dim = a => { const v = root.getAttribute(a) || ''; return /%/.test(v) ? NaN : parseFloat(v); };
  let w = dim('width'), h = dim('height');
  if (!(w > 0 && h > 0)) [w, h] = vb.length === 4 && vb[2] > 0 && vb[3] > 0 ? [vb[2], vb[3]] : [600, 400];
  if (vb.length !== 4) root.setAttribute('viewBox', `0 0 ${w} ${h}`);
  root.setAttribute('width', w); root.setAttribute('height', h);
  return { root, w, h, text: new XMLSerializer().serializeToString(root) };
}

async function drawSvg(box, code) {
  const { root, w, h, text } = normSvg(code);
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
  box.querySelector('.viz-plot').outerHTML = `<div class="viz-paper"><img alt="Disegno del tutor" src="${url}" style="width:min(100%,${Math.max(w, 560)}px);aspect-ratio:${w}/${h}"></div>`;
  const img = box.querySelector('img');
  try { await img.decode(); } catch { throw new Error('il disegno SVG non si riesce a mostrare'); }
  box._title = root.querySelector('title')?.textContent?.trim() || 'Schema';
  box._export = async () => {
    const k = Math.min(3, 2200 / w), cv = document.createElement('canvas');
    cv.width = Math.round(w * k); cv.height = Math.round(h * k);
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
    return { blob: await new Promise(r => cv.toBlob(r, 'image/png')), ext: 'png' };
  };
}

// i circuiti (blocco ```circuito) hanno un modulo a parte, caricato solo quando ne compare uno
let circuitMod = null;
const loadCircuit = () => circuitMod || (circuitMod = import('./circuit.js').catch(() => { circuitMod = null; throw new Error('non riesco a caricare il disegno dei circuiti'); }));
// anche le molecole (blocco ```molecola): controlli, calcoli e disegno in molecule.js, caricato solo quando serve
let moleculeMod = null;
const loadMolecule = () => moleculeMod || (moleculeMod = import('./molecule.js').catch(() => { moleculeMod = null; throw new Error('non riesco a caricare il disegno delle molecole'); }));
// e le scene di fisica (blocco ```fisica): controllo, calcoli e anteprima in fisica.js, caricato solo quando serve
let fisicaMod = null;
const loadFisica = () => fisicaMod || (fisicaMod = import('./fisica.js').catch(() => { fisicaMod = null; throw new Error('non riesco a caricare il laboratorio di fisica'); }));

// ciò che compare un attimo dopo la chat (un riquadro d'errore) non deve far perdere il fondo della conversazione
const keepEnd = (box, fn) => {
  const m = box.closest('.msgs'), end = m && m.scrollHeight - m.scrollTop - m.clientHeight < 60;
  fn();
  if (end) m.scrollTop = m.scrollHeight;
};

function fail(box, err, code, kind) {
  box.className = 'viz viz-err';
  box.innerHTML = `<b>Non riesco a disegnare ${kind === 'grafico' ? 'questo grafico' : kind === 'circuito' ? 'questo circuito' : kind === 'molecola' ? 'questa molecola' : kind === 'fisica' ? 'questa scena' : 'questo schema'}</b>
    <span>${esc(err.message)}. Chiedi al tutor di ${kind === 'molecola' || kind === 'fisica' ? 'correggerla' : 'correggerlo'}.</span>
    <details><summary>Vedi la descrizione</summary><pre><code>${esc(code)}</code></pre></details>`;
}

const fileName = (title, ext) => `${(title || 'grafico').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'grafico'} ${new Date().toISOString().slice(0, 16).replace('T', ' ').replace(':', '.')}.${ext}`;

async function onBar(e, box, o) {
  const dl = e.target.closest('[data-viz-dl]'), sv = e.target.closest('[data-viz-save]');
  if ((!dl && !sv) || !box._export) return;
  return figureAction(dl ? 'dl' : 'save', box, o, dl || sv);
}

// Scarica o Salva nei materiali: per i grafici e i disegni della chat e per il circuito nel laboratorio del tutor
// (target ha _title e _export, che restituisce il file: PNG per grafici e disegni, SVG per gli schemi dei circuiti)
export async function figureAction(which, target, o, btn) {
  if (!target?._export || btn.disabled) return;
  btn.disabled = true;
  const dl = which === 'dl';
  try {
    const { blob, ext } = await target._export();
    const box = target;
    if (dl) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = fileName(box._title, ext); a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      btn.disabled = false;
      return;
    }
    const day = new Date().toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
    // la conversazione del tutor aperta in quel momento: il file la ricorda e la riapre («Creati dal tutor»)
    const qs = new URLSearchParams({ course_id: o.courseId, topic_id: '', title: `${box._title} (tutor, ${day})`, origin: 'tutor', conversation_id: convAperte[o.courseId] || '' });
    const r = await api('upload?' + qs, { method: 'POST', raw: blob, headers: { 'X-Filename': encodeURIComponent(fileName(box._title, ext)), 'X-Mime': /svg$/.test(ext) ? 'image/svg+xml' : /json$/.test(ext) ? 'application/json' : 'image/png' } });
    S.materials.push(r); changed('materials');
    btn.innerHTML = btn.classList.contains('icon-btn') ? I.check : `${I.check} Salvato nei materiali`;
    btn.title = 'Salvato nei materiali';
    toast('Salvato nei materiali, tra i «Creati dal tutor» ✓');
  } catch (err) {
    btn.disabled = false;
    toast('Non riesco a salvarlo: ' + err.message, 'err');
  }
}

// trasforma i blocchi ```grafico, ```svg, ```circuito, ```molecola e ```fisica già scritti da md() in grafici e disegni veri
export function hydrate(root, o = {}) {
  root.querySelectorAll('pre.viz-src').forEach(pre => {
    if (pre.dataset.viz === 'circuito') {
      // un circuito: intestazione, schema e i soliti pulsanti (nel laboratorio del tutor diventa una scheda compatta)
      const code = pre.textContent, box = document.createElement('figure');
      box.className = 'viz circ';
      box.innerHTML = `<div class="circ-head"></div><div class="circ-draw">Disegno il circuito…</div>${toolbar(o)}`;
      box.addEventListener('click', e => onBar(e, box, o));
      pre.replaceWith(box);
      loadCircuit().then(m => m.drawCircuit(box, code, o)).catch(err => keepEnd(box, () => fail(box, err, code, 'circuito')));
      return;
    }
    if (pre.dataset.viz === 'molecola') {
      // una molecola: intestazione, struttura 2D, scheda informazioni e i soliti pulsanti
      const code = pre.textContent, box = document.createElement('figure');
      box.className = 'viz mol';
      box.innerHTML = `<div class="mol-head"></div><div class="mol-draw">Disegno la molecola…</div>${toolbar(o)}`;
      box.addEventListener('click', e => onBar(e, box, o));
      pre.replaceWith(box);
      loadMolecule().then(m => m.drawMolecule(box, code, o)).catch(err => keepEnd(box, () => fail(box, err, code, 'molecola')));
      return;
    }
    if (pre.dataset.viz === 'fisica') {
      // una scena di fisica: intestazione, anteprima con le forze, dati e verifica (nel laboratorio del tutor si anima)
      const code = pre.textContent, box = document.createElement('figure');
      box.className = 'viz fis';
      box.innerHTML = `<div class="fis-head"></div><div class="fis-prev">Preparo la scena…</div>${toolbar(o)}`;
      box.addEventListener('click', e => onBar(e, box, o));
      pre.replaceWith(box);
      loadFisica().then(m => m.drawFisica(box, code, o)).catch(err => keepEnd(box, () => fail(box, err, code, 'fisica')));
      return;
    }
    const kind = pre.dataset.viz === 'grafico' ? 'grafico' : 'svg', code = pre.textContent;
    let is3d = false;
    try { is3d = kind === 'grafico' && JSON.parse(code).tipo === '3d'; } catch { }
    const box = document.createElement('figure');
    box.className = 'viz';
    box.innerHTML = `<div class="viz-plot ${kind === 'svg' ? 'sv' : is3d ? 'd3' : ''}">${kind === 'svg' ? 'Preparo il disegno…' : 'Disegno il grafico…'}</div>${toolbar(o)}`;
    box.addEventListener('click', e => onBar(e, box, o));
    pre.replaceWith(box);
    (kind === 'grafico' ? drawPlot(box, code, o) : drawSvg(box, code)).catch(err => fail(box, err, code, kind));
  });
  // i blocchi di codice delle chat di un esame: sotto, «Apri nel laboratorio» (il CSS lo mostra solo nei tutor con il
  // Laboratorio codice acceso, .tutor.lab-k; il clic lo gestisce studio.js con codelab.js)
  if (o.courseId) root.querySelectorAll('pre[data-lang]').forEach(pre => {
    if (!CODE_LANG.has(pre.dataset.lang) || pre.nextElementSibling?.classList.contains('code-bar')) return;
    pre.insertAdjacentHTML('afterend', `<div class="code-bar"><button type="button" class="btn ghost sm" data-code-block title="Copia questo codice nell'editor del laboratorio">${I.code} Apri nel laboratorio</button></div>`);
  });
}
const CODE_LANG = new Set(['python', 'py', 'python3', 'c', 'h', 'cpp', 'c++', 'cc', 'cxx', 'hpp', 'octave', 'matlab']);

// ---------------------------------------------------------------- per le dispense in PDF
// Un grafico diventa un'immagine chiara su fondo bianco, un disegno resta vettoriale: la stampa li tiene nitidi.
const blobUrl = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });
export async function printFigure(kind, code) {
  try {
    if (kind === 'circuito') return (await loadCircuit()).printCircuit(code);
    if (kind === 'molecola') return (await loadMolecule()).printMolecule(code);
    if (kind === 'fisica') return (await loadFisica()).printFisica(code);
    if (kind === 'grafico') {
      const spec = parseSpec(code), is3d = spec.tipo === '3d';
      const fig = (is3d ? fig3d : fig2d)(spec, theme(true));
      // disegnato piccolo e ingrandito 3 volte: sulla pagina stampata numeri e scritte restano leggibili
      const P = await loadPlotly(), w = 620, h = is3d ? 480 : spec.stessa_scala ? 560 : 420;
      fig.layout.title = undefined; fig.layout.margin = { ...fig.layout.margin, t: is3d ? 6 : 14 };
      fig.layout.font = { ...fig.layout.font, size: 13 };
      const url = await P.toImage({ data: fig.data, layout: { ...fig.layout, width: w, height: h } }, { format: 'png', width: w, height: h, scale: 3 });
      const cap = spec.titolo || (is3d ? 'Grafico 3D' : 'Grafico');
      return `<figure class="plot"><img alt="${esc(cap)}" src="${url}" style="width:${is3d ? 70 : spec.stessa_scala ? 64 : 76}%"><figcaption>${esc(cap)}</figcaption></figure>`;
    }
    const { root, w, h, text } = normSvg(code);
    const cap = root.querySelector('title')?.textContent?.trim() || 'Schema';
    const url = await blobUrl(new Blob([text], { type: 'image/svg+xml' }));
    return `<figure class="svg"><img alt="${esc(cap)}" src="${url}" style="width:${Math.min(80, Math.max(40, w / 7.2))}%;aspect-ratio:${w}/${h}"><figcaption>${esc(cap)}</figcaption></figure>`;
  } catch (err) {
    return `<figure class="err">${kind === 'grafico' ? 'Grafico' : kind === 'circuito' ? 'Circuito' : kind === 'molecola' ? 'Molecola' : kind === 'fisica' ? 'Scena di fisica' : 'Disegno'} non disponibile: ${esc(err.message)}</figure>`;
  }
}

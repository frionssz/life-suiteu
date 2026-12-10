// ============ CIRCUITI DEL TUTOR (blocco ```circuito) ============
// L'AI non disegna: scrive SOLO un JSON con i componenti e i nodi a cui è collegato ogni piedino (la netlist).
// Qui il circuito viene controllato (niente eval: JSON.parse e ogni campo verificato), i componenti vengono
// disposti su una griglia, i fili tracciati ad angolo retto attorno ai componenti e tutto diventa un disegno SVG
// con i simboli europei (le porte logiche con le forme distintive, come nei libri).
// Il modulo si carica solo quando nella chat compare un circuito.
// Fase 3: tensioni e correnti (analisi nodale in continua), puntini che scorrono nei fili, reti logiche da toccare.
import { esc, I } from './util.js';
import { S } from './store.js';
import { splitHTML, sizeBtnHTML, applySplit } from './split.js';

const G = 10;                   // passo della griglia dei fili, in pixel
const CELL = 10;                // una casella di "pos" è larga e alta 10 passi
export const COLS = 12, ROWS = 8;
const MARGIN = 4;               // passi liberi tutt'intorno, per far girare i fili
const MAX_COMP = 40, MAX_NODES = 60, MAX_IO = 8;
const BEND = 4, CROSS = 9, NEAR = 0.35;          // costi del percorso dei fili: ogni curva, ogni incrocio, rasente un componente
const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];   // destra, giù, sinistra, su: l'opposto di d è d ^ 2
const DIR = { r: 0, d: 1, l: 2, u: 3 };

// ---------------------------------------------------------------- tipi di componente
export const TYPES = {
  R: { nome: 'Resistore', pins: ['a', 'b'], unit: 'Ω', need: 'pos' },
  C: { nome: 'Condensatore', pins: ['a', 'b'], unit: 'F', need: 'pos' },
  L: { nome: 'Induttore', pins: ['a', 'b'], unit: 'H', need: 'pos' },
  V: { nome: 'Generatore di tensione', pins: ['+', '−'], unit: 'V', need: 'num' },
  I: { nome: 'Generatore di corrente', pins: ['da', 'a'], unit: 'A', need: 'num' },
  D: { nome: 'Diodo', pins: ['anodo', 'catodo'] },
  LED: { nome: 'LED', pins: ['anodo', 'catodo'] },
  Q: { nome: 'Transistor BJT', pins: ['C', 'B', 'E'] },
  M: { nome: 'MOSFET', pins: ['D', 'G', 'S'] },
  OP: { nome: 'Amplificatore operazionale', pins: ['+', '−', 'uscita'] },
  AND: { nome: 'Porta AND', gate: true }, OR: { nome: 'Porta OR', gate: true }, NAND: { nome: 'Porta NAND', gate: true },
  NOR: { nome: 'Porta NOR', gate: true }, XOR: { nome: 'Porta XOR', gate: true },
  NOT: { nome: 'Porta NOT', pins: ['ingresso', 'uscita'], logic: true },
  SW: { nome: 'Interruttore', pins: ['a', 'b'] },
  GND: { nome: 'Massa', pins: ['massa'] },
};
const ALIAS = {
  RES: 'R', RESISTORE: 'R', RESISTENZA: 'R', CAP: 'C', CONDENSATORE: 'C', IND: 'L', INDUTTORE: 'L', INDUTTANZA: 'L',
  VDC: 'V', BATTERIA: 'V', PILA: 'V', GENERATORE: 'V', IDC: 'I', DIODO: 'D', BJT: 'Q', TRANSISTOR: 'Q', MOS: 'M',
  OPAMP: 'OP', 'OP-AMP': 'OP', OPERAZIONALE: 'OP', INTERRUTTORE: 'SW', SWITCH: 'SW', MASSA: 'GND', TERRA: 'GND',
  INV: 'NOT', INVERTER: 'NOT', INVERTITORE: 'NOT',
};
const isLogic = t => !!(TYPES[t]?.gate || TYPES[t]?.logic);
const GROUND = new Set(['0', 'GND', 'MASSA', 'TERRA', 'GROUND']);
export const LED_COL = { rosso: '#ff3b30', verde: '#34c759', giallo: '#ffcc00', blu: '#007aff', bianco: '#c9c9cf', arancione: '#ff9500' };
const LED_EN = { red: 'rosso', green: 'verde', yellow: 'giallo', blue: 'blu', white: 'bianco', orange: 'arancione' };
const clip = s => String(s ?? '').slice(0, 24);

// ---------------------------------------------------------------- valori con i multipli (4,7k · 100n · 4k7 · 2,2 mA)
const PREF = { p: -12, n: -9, u: -6, m: -3, k: 3, K: 3, M: 6, G: 9 };
export function parseVal(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (typeof v !== 'string') return NaN;
  const s = v.trim().replace(/[\u2212\u2013\u2014]/g, '-').replace(/\s+/g, '').replace(/[µμ]/g, 'u').replace(/Ω|ohm/gi, '').replace(',', '.').replace(/[VAFHW]$/i, '');
  const m = s.match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(meg|[pnumkKMG])?(\d*)$/);
  if (!m) return NaN;
  let num = m[1];
  if (m[3]) { if (!m[2] || /[.e]/i.test(num)) return NaN; num += '.' + m[3]; }   // 4k7 = 4,7k
  return parseFloat(num) * Math.pow(10, m[2] === 'meg' ? 6 : PREF[m[2]] ?? 0);
}
const SI = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']];
export function fmtSI(x, unit, digits = 3) {
  if (!Number.isFinite(x)) return '–';
  if (Math.abs(x) < 1e-15) return `0 ${unit}`;
  const a = Math.abs(x), [k, p] = SI.find(([k]) => a >= k * 0.9995) || SI[SI.length - 1];
  return `${String(Number((x / k).toPrecision(digits))).replace('.', ',')} ${p}${unit}`;
}

// ---------------------------------------------------------------- lettura e controllo del JSON
function normNode(n, who) {
  if (typeof n === 'number' && Number.isFinite(n)) n = String(n);
  if (typeof n !== 'string' || !n.trim()) throw new Error(`${who}: ogni nodo deve avere un nome (es. "A", "out", oppure "0" per la massa)`);
  n = n.trim();
  if (GROUND.has(n.toUpperCase())) return '0';
  if (n.length > 16 || !/^[\p{L}\p{N}_+\-.']+$/u.test(n)) throw new Error(`${who}: nome di nodo non valido «${clip(n)}»`);
  return n;
}

function parseComp(o, i, ids) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error(`il componente n. ${i + 1} non è scritto correttamente`);
  const id = String(o.id ?? '').trim();
  if (!/^[A-Za-z][A-Za-z0-9_]{0,11}$/.test(id)) throw new Error(`il componente n. ${i + 1} ha un id non valido («${clip(id)}»): usa lettere e numeri, ad esempio R1`);
  if (ids.has(id.toUpperCase())) throw new Error(`l'id ${id} è usato due volte`);
  ids.add(id.toUpperCase());
  let raw = String(o.tipo ?? o.type ?? '').trim().toUpperCase().replace(/\s+/g, '');
  const opts = {};
  if (raw === 'NPN' || raw === 'PNP') { opts.modello = raw.toLowerCase(); raw = 'Q'; }
  if (raw === 'NMOS' || raw === 'PMOS') { opts.canale = raw[0].toLowerCase(); raw = 'M'; }
  let tipo = TYPES[raw] ? raw : ALIAS[raw];
  if (!tipo) throw new Error(`${id}: tipo «${clip(o.tipo ?? o.type)}» sconosciuto (ammessi: ${Object.keys(TYPES).join(', ')})`);
  // tolleranza: un diodo scritto come "LED rosso" è un LED (con il suo colore)
  if (tipo === 'D' && /\bled\b/i.test(String(o.valore ?? o.value ?? ''))) {
    tipo = 'LED';
    if (o.colore == null) { const k = Object.keys(LED_COL).find(n => new RegExp(`\\b${n}`, 'i').test(String(o.valore))); if (k) opts.colore = k; }
  }
  const def = TYPES[tipo];
  const nin = o.nodi ?? o.nodes;
  if (!Array.isArray(nin)) throw new Error(`${id}: mancano i «nodi» a cui è collegato`);
  const nodi = nin.map(n => normNode(n, id));
  if (def.gate) {
    if (nodi.length < 3 || nodi.length > 5) throw new Error(`${id}: una ${def.nome.toLowerCase()} ha da 2 a 4 ingressi più l'uscita (qui ${nodi.length} nodi)`);
  } else if (nodi.length !== def.pins.length) {
    const k = def.pins.length;
    throw new Error(`${id} ha ${nodi.length} nod${nodi.length === 1 ? 'o' : 'i'}, ne ${k === 1 ? 'serve 1' : `servono ${k}`} (${def.pins.join(', ')})`);
  }
  const valore = o.valore ?? o.value;
  let val = null;
  if (def.need) {
    if (valore == null || valore === '') throw new Error(`${id}: manca il «valore» (es. ${{ R: '"10k"', C: '"100n"', L: '"10m"', V: '"12 V"', I: '"2 mA"' }[tipo]})`);
    val = parseVal(valore);
    if (!Number.isFinite(val)) throw new Error(`${id}: valore «${clip(valore)}» non valido`);
    if (def.need === 'pos' && !(val > 0)) throw new Error(`${id}: il valore deve essere maggiore di zero`);
    if (Math.abs(val) > 1e12) throw new Error(`${id}: valore fuori scala`);
  }
  if (tipo === 'Q') {
    const m = String(o.modello ?? opts.modello ?? 'npn').toLowerCase();
    if (m !== 'npn' && m !== 'pnp') throw new Error(`${id}: «modello» deve essere "npn" oppure "pnp"`);
    opts.modello = m;
  }
  if (tipo === 'M') {
    const c = String(o.canale ?? opts.canale ?? 'n').toLowerCase().replace(/^canale\s*/, '');
    if (c !== 'n' && c !== 'p') throw new Error(`${id}: «canale» deve essere "n" oppure "p"`);
    opts.canale = c;
  }
  if (tipo === 'SW') opts.chiuso = o.chiuso === true || o.chiuso === 'true' || String(o.stato ?? '').toLowerCase() === 'chiuso';
  if (tipo === 'LED') { const k = String(o.colore ?? opts.colore ?? 'rosso').toLowerCase(); opts.colore = LED_COL[k] ? k : LED_EN[k] || 'rosso'; }
  if (tipo === 'C') opts.pol = o.elettrolitico === true || o.polarizzato === true;
  if (tipo === 'OP') { const v = Math.abs(parseVal(String(o.alimentazione ?? o.vcc ?? '').replace(/^±/, ''))); if (v > 0) opts.vsat = v; }
  // la posizione è facoltativa e tollerante: fuori dalla griglia si ignora e il componente viene sistemato da solo
  let pos = null;
  const p = o.pos ?? o.posizione;
  if (Array.isArray(p) && p.length === 2 && p.every(v => v !== null && v !== '' && Number.isFinite(Number(v)))) {
    const x = Math.round(Number(p[0])), y = Math.round(Number(p[1]));
    if (x >= 0 && y >= 0 && x < COLS && y < ROWS) pos = [x, y];
  }
  let rot = null;
  const r = o.rot ?? o.rotazione;
  if (r != null && r !== '' && Number.isFinite(Number(r))) rot = ((Math.round(Number(r) / 90) * 90) % 360 + 360) % 360;
  return { id, tipo, nodi, val, valore: valore == null ? '' : clip(valore), pos, rot, flip: o.specchio === true, opts };
}

export function parseCircuit(code) {
  let s = code;
  if (typeof code === 'string') {
    try { s = JSON.parse(code); } catch {
      // tolleranza: commenti e virgole finali che a volte compaiono nei JSON scritti a mano
      const fixed = code.replace(/\/\/[^\n"]*$/gm, '').replace(/,\s*([}\]])/g, '$1');
      try { s = JSON.parse(fixed); } catch { throw new Error('la descrizione del circuito non è un JSON valido'); }
    }
  }
  if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('il circuito deve essere un oggetto JSON con l\'elenco «componenti»');
  const list = s.componenti ?? s.components;
  if (!Array.isArray(list) || !list.length) throw new Error('manca l\'elenco «componenti»');
  if (list.length > MAX_COMP) throw new Error(`troppi componenti (${list.length}): al massimo ${MAX_COMP}`);
  const ids = new Set(), comps = list.map((o, i) => parseComp(o, i, ids));
  const used = new Set(comps.flatMap(c => c.nodi));
  if (used.size > MAX_NODES) throw new Error(`troppi nodi (${used.size}): al massimo ${MAX_NODES}`);
  // ingressi (interruttori 0/1 delle reti logiche) e uscite (LED delle reti logiche, punti da osservare nei circuiti)
  const ins = new Map(), outs = new Set();
  const iv = s.ingressi ?? s.inputs, ov = s.uscite ?? s.outputs;
  const on = v => v === true || v === 1 || v === '1' || String(v).toLowerCase() === 'alto';
  if (Array.isArray(iv)) iv.forEach(n => ins.set(normNode(n, 'ingressi'), 0));
  else if (iv && typeof iv === 'object') Object.entries(iv).forEach(([n, v]) => ins.set(normNode(n, 'ingressi'), on(v) ? 1 : 0));
  (Array.isArray(ov) ? ov : typeof ov === 'string' ? [ov] : []).forEach(n => outs.add(normNode(n, 'uscite')));
  for (const n of ins.keys()) {
    if (n === '0') throw new Error('la massa non può essere un ingresso');
    if (!used.has(n)) throw new Error(`l'ingresso «${n}» non è collegato a nessun componente`);
  }
  for (const n of outs) {
    if (n === '0') throw new Error('la massa non può essere un\'uscita');
    if (!used.has(n)) throw new Error(`l'uscita «${n}» non è collegata a nessun componente`);
    if (ins.has(n)) throw new Error(`«${n}» non può essere insieme ingresso e uscita`);
  }
  if (ins.size > MAX_IO || outs.size > MAX_IO) throw new Error(`al massimo ${MAX_IO} ingressi e ${MAX_IO} uscite`);
  const kind = comps.every(c => isLogic(c.tipo) || c.tipo === 'GND') ? 'logico' : comps.some(c => isLogic(c.tipo)) ? 'misto' : 'analogico';
  const titolo = String(s.titolo ?? s.title ?? '').trim().slice(0, 90) || (kind === 'logico' ? 'Rete logica' : 'Circuito');
  const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  return { titolo, comps, ingressi: [...ins], uscite: [...outs], kind, correnti: obj(s.correnti), scheda: obj(s.scheda), nodes: [...used] };
}

// una chiave stabile per riconoscere lo stesso circuito (nella chat e nel laboratorio)
export function keyOf(code) {
  const s = String(code).replace(/\s+/g, ' ').trim();
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

export function summary(spec) {
  const n = spec.comps.filter(c => c.tipo !== 'GND').length;
  if (spec.kind === 'logico') return `Rete logica · ${n} port${n === 1 ? 'a' : 'e'}`;
  return `${n} component${n === 1 ? 'e' : 'i'}${spec.kind === 'misto' ? ' · con porte logiche' : ''}`;
}

// ---------------------------------------------------------------- simboli
// Coordinate locali in pixel, componente orizzontale (rot 0) centrato nell'origine. pins e box sono in passi di griglia;
// dirs dice da che lato esce il filo da ogni piedino; marks sono segni (+, −) che restano dritti anche ruotando.
const f1 = v => Math.round(v * 10) / 10;
function arrowHead(x0, y0, x1, y1, t = 0.75, len = 7, w = 3.6) {
  const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l;
  const tx = x0 + dx * t, ty = y0 + dy * t, bx = tx - ux * len, by = ty - uy * len;
  return `M${f1(tx)} ${f1(ty)}L${f1(bx - uy * w)} ${f1(by + ux * w)}L${f1(bx + uy * w)} ${f1(by - ux * w)}Z`;
}
const GND_D = '<path class="cx-s" d="M0 0V9M-10 9H10M-6.5 13.5H6.5M-3 18H3"/>';

function gate(it) {
  const n = it.nodi.length - 1, ys = Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * 20);
  const bh = Math.max(18, (n - 1) * 10 + 8), k = Math.ceil(bh / 10), t = it.tipo;
  const base = t === 'NAND' ? 'AND' : t === 'NOR' ? 'OR' : t;
  let body, back = () => -20;
  if (base === 'AND') body = `<path class="cx-b" d="M-20 ${-bh}H0A18 ${bh} 0 0 1 0 ${bh}H-20Z"/>`;
  else {
    body = `<path class="cx-b" d="M-22 ${-bh}Q0 ${-bh} 18 0Q0 ${bh} -22 ${bh}Q-12 0 -22 ${-bh}Z"/>`;
    back = y => { const u = (y / bh + 1) / 2; return -22 + 20 * u * (1 - u); };
    if (base === 'XOR') { body += `<path class="cx-s" d="M-28 ${-bh}Q-18 0 -28 ${bh}"/>`; const b0 = back; back = y => b0(y) - 6; }
  }
  const neg = t === 'NAND' || t === 'NOR';
  const out = neg ? '<circle class="cx-b" cx="21.6" r="3.6"/><path class="cx-s" d="M25.2 0H30"/>' : '<path class="cx-s" d="M18 0H30"/>';
  return {
    pins: [...ys.map(y => [-3, y / 10]), [3, 0]], dirs: [...ys.map(() => 'l'), 'r'], box: [-3, -k, 3, k],
    d: `<path class="cx-s" d="${ys.map(y => `M-30 ${y}H${f1(back(y))}`).join('')}"/>${body}${out}`,
  };
}

function symbol(it, spec) {
  const two = (d, box = [-3, -1, 3, 1], extra = {}) => ({ pins: [[-3, 0], [3, 0]], dirs: ['l', 'r'], box, d, ...extra });
  const o = it.opts || {};
  switch (it.tipo) {
    case 'R': return two('<path class="cx-s" d="M-30 0H-15M15 0H30"/><rect class="cx-b" x="-15" y="-6" width="30" height="12"/>');
    case 'C': return o.pol
      ? two('<path class="cx-s" d="M-30 0H-4M4.6 0H30"/><path class="cx-s cx-plate" d="M-4 -12V12M7 -12Q2 0 7 12"/>', [-3, -2, 3, 2], { marks: [[-11, -9, '+']] })
      : two('<path class="cx-s" d="M-30 0H-4M4 0H30"/><path class="cx-s cx-plate" d="M-4 -12V12M4 -12V12"/>', [-3, -2, 3, 2]);
    case 'L': return two('<path class="cx-s" d="M-30 0H-20a5 5 0 0 1 10 0a5 5 0 0 1 10 0a5 5 0 0 1 10 0a5 5 0 0 1 10 0H30"/>');
    case 'V': return two('<path class="cx-s" d="M-30 0H-11M11 0H30"/><circle class="cx-b" r="11"/>', [-3, -2, 3, 2], { marks: [[-5.5, 0, '+'], [5.5, 0, '−']] });
    case 'I': return two(`<path class="cx-s" d="M-30 0H-11M11 0H30"/><circle class="cx-b" r="11"/><path class="cx-s" d="M-6.5 0H2"/><path class="cx-f" d="${arrowHead(-6.5, 0, 7, 0, 1, 6, 3.6)}"/>`, [-3, -2, 3, 2]);
    case 'D': return two('<path class="cx-s" d="M-30 0H-7M7 0H30M7 -8V8"/><path class="cx-b" d="M-7 -8V8L7 0Z"/>');
    case 'LED': {
      const col = LED_COL[o.colore] || LED_COL.rosso;
      return two(`<path class="cx-s" d="M-30 0H-7M7 0H30M7 -8V8"/><path class="cx-led" fill="${col}" style="--led:${col}" d="M-7 -8V8L7 0Z"/>`
        + `<path class="cx-s cx-thin" d="M-1 -11L4 -16M4 -9L9 -14"/><path class="cx-f" d="${arrowHead(-1, -11, 6, -18, 1, 4.6, 2.6)}${arrowHead(4, -9, 11, -16, 1, 4.6, 2.6)}"/>`, [-3, -2, 3, 1]);
    }
    case 'SW': return two(`<path class="cx-s" d="M-30 0H-11.2M11.2 0H30"/><circle class="cx-b" cx="-9" r="2.2"/><circle class="cx-b" cx="9" r="2.2"/><path class="cx-s cx-lever" d="${o.chiuso ? 'M-7.5 -1.6L9 -2.2' : 'M-7.5 -1.6L8 -10.5'}"/>`, [-3, -2, 3, 1]);
    case 'Q': {
      // npn con il collettore in alto, pnp con l'emettitore in alto (come sui libri); la freccia sta sull'emettitore
      const pnp = o.modello === 'pnp';
      const arrow = pnp ? arrowHead(0, -14, -12, -4, 0.62) : arrowHead(-12, 4, 0, 14, 0.82);
      return {
        pins: pnp ? [[0, 3], [-3, 0], [0, -3]] : [[0, -3], [-3, 0], [0, 3]], dirs: pnp ? ['d', 'l', 'u'] : ['u', 'l', 'd'], box: [-3, -3, 1, 3],
        d: `<path class="cx-s" d="M-30 0H-12M-12 -4L0 -14V-30M-12 4L0 14V30"/><path class="cx-s cx-bar" d="M-12 -11V11"/><path class="cx-f" d="${arrow}"/>`,
      };
    }
    case 'M': {
      // MOSFET ad arricchimento, substrato collegato al source; canale n: drain in alto, canale p: source in alto
      const p = o.canale === 'p';
      const arrow = p ? arrowHead(-8, 0, 0, 0, 0.92, 6, 3.4) : arrowHead(0, 0, -8, 0, 0.96, 6, 3.4);
      return {
        pins: p ? [[0, 3], [-3, 0], [0, -3]] : [[0, -3], [-3, 0], [0, 3]], dirs: p ? ['d', 'l', 'u'] : ['u', 'l', 'd'], box: [-3, -3, 1, 3],
        d: `<path class="cx-s" d="M-30 0H-14M-14 -11V11M-8 -9.5H0V-30M-8 9.5H0V30M-8 0H0${p ? 'V-9.5' : 'V9.5'}"/><path class="cx-s cx-bar" d="M-8 -13V-6M-8 -3V3M-8 6V13"/><path class="cx-f" d="${arrow}"/>`,
      };
    }
    case 'OP': return {
      pins: [[-3, 1], [-3, -1], [3, 0]], dirs: ['l', 'l', 'r'], box: [-3, -3, 3, 3],
      d: '<path class="cx-s" d="M-30 -10H-20M-30 10H-20M22 0H30"/><path class="cx-b" d="M-20 -24V24L22 0Z"/>', marks: [[-13, -10, '−'], [-13, 10, '+']],
    };
    case 'NOT': return two('<path class="cx-s" d="M-30 0H-18M21.6 0H30"/><path class="cx-b" d="M-18 -12V12L14 0Z"/><circle class="cx-b" cx="18" r="3.6"/>', [-3, -2, 3, 2]);
    case 'GND': return { pins: [[0, 0]], dirs: ['u'], box: [-1, 0, 1, 2], d: GND_D };
    // ingressi e uscite: nelle reti logiche un interruttore 0/1 e un LED, nei circuiti un morsetto con il nome del nodo
    case 'IN': return spec.kind === 'analogico'
      ? { pins: [[0, 0]], dirs: ['r'], box: [-1, -1, 0, 1], d: '<path class="cx-s" d="M-6 0H0"/><circle class="cx-b cx-term" cx="-9.5" r="3.5"/>', name: [-16, 'end'] }
      : { pins: [[0, 0]], dirs: ['r'], box: [-4, -1, 0, 1], d: '<path class="cx-s" d="M-8 0H0"/><rect class="cx-b cx-in" x="-34" y="-9" width="26" height="18" rx="5"/>', name: [-40, 'end'], state: -21 };
    case 'OUT': return spec.kind === 'analogico'
      ? { pins: [[0, 0]], dirs: ['l'], box: [0, -1, 1, 1], d: '<path class="cx-s" d="M0 0H6"/><circle class="cx-b cx-term" cx="9.5" r="3.5"/>', name: [16, 'start'] }
      : { pins: [[0, 0]], dirs: ['l'], box: [0, -1, 3, 1], d: '<path class="cx-s" d="M0 0H8"/><circle class="cx-b cx-lamp" cx="16" r="8"/>', name: [29, 'start'] };
    default: return gate(it);
  }
}

// rotazione (in senso orario, a passi di 90°) dopo l'eventuale specchio orizzontale
const tf = (x, y, rot, flip) => { if (flip) x = -x; return rot === 90 ? [-y, x] : rot === 180 ? [-x, -y] : rot === 270 ? [y, -x] : [x, y]; };
const rotD = (d, [rot, flip]) => ((flip && d % 2 === 0 ? d ^ 2 : d) + rot / 90) % 4;
const pinAt = (it, i, o = it.o) => { const [x, y] = it.sym.pins[i], [a, b] = tf(x, y, o[0], o[1]); return [it.gx + a, it.gy + b]; };

// ---------------------------------------------------------------- disposizione sulla griglia
function buildItems(spec) {
  const items = spec.comps.map(c => ({ ...c, uid: c.id, kind: 'comp' }));
  spec.ingressi.forEach(([n, v]) => items.push({ id: n, uid: 'in:' + n, tipo: 'IN', nodi: [n], val: v, kind: 'io', pos: null, rot: null }));
  spec.uscite.forEach(n => items.push({ id: n, uid: 'out:' + n, tipo: 'OUT', nodi: [n], kind: 'io', pos: null, rot: null }));
  items.forEach(it => { it.sym = symbol(it, spec); });
  return items;
}

function place(items, spec) {
  const taken = new Map(), K = (x, y) => x + ',' + y;
  const put = (it, x, y) => { it.cell = [x, y]; taken.set(K(x, y), it); };
  for (const it of items) if (it.pos && !taken.has(K(...it.pos))) put(it, ...it.pos);
  const byNet = new Map();
  items.forEach(it => it.nodi.forEach(n => { if (n !== '0') { if (!byNet.has(n)) byNet.set(n, []); byNet.get(n).push(it); } }));
  const nbrs = it => [...new Set(it.nodi.filter(n => n !== '0').flatMap(n => byNet.get(n) || []))].filter(x => x !== it);
  const free = (x, y) => !taken.has(K(x, y));
  if (!items.some(it => it.cell)) autoPlace(items, spec, nbrs, put, free);
  // chi non ha una casella: vicino ai componenti a cui è collegato (ingressi a sinistra, uscite a destra)
  for (let guard = 0; items.some(it => !it.cell) && guard < 200; guard++) {
    const rest = items.filter(it => !it.cell);
    const it = rest.find(x => nbrs(x).some(n => n.cell)) || rest[0];
    const near = nbrs(it).filter(n => n.cell);
    let tx = near.length ? near.reduce((s, n) => s + n.cell[0], 0) / near.length : 0;
    const ty = near.length ? near.reduce((s, n) => s + n.cell[1], 0) / near.length : 0;
    if (it.tipo === 'IN') tx = (near.length ? Math.min(...near.map(n => n.cell[0])) : 0) - 1;
    if (it.tipo === 'OUT') tx = (near.length ? Math.max(...near.map(n => n.cell[0])) : 0) + 1;
    let best = null, bd = Infinity;
    for (let y = -1; y <= ROWS + 1; y++) for (let x = -1; x <= COLS + 1; x++) {
      if (!free(x, y)) continue;
      const d = Math.abs(x - tx) * 1.05 + Math.abs(y - ty) + (x < 0 || y < 0 ? 0.6 : 0);
      if (d < bd) { bd = d; best = [x, y]; }
    }
    put(it, ...best);
  }
  // si riparte da 0, 0 e si tolgono righe e colonne vuote (l'ordine resta quello scelto): lo schema è più compatto
  const xs = [...new Set(items.map(it => it.cell[0]))].sort((a, b) => a - b), ys = [...new Set(items.map(it => it.cell[1]))].sort((a, b) => a - b);
  items.forEach(it => { it.cell = [xs.indexOf(it.cell[0]), ys.indexOf(it.cell[1])]; });
}

// senza nessuna posizione: colonne dalla profondità del segnale (reti logiche) o dalla distanza dal primo
// generatore (circuiti, senza contare la massa); nei circuiti chi va a massa sta in basso
function autoPlace(items, spec, nbrs, put, free) {
  const lvl = new Map();
  if (items.some(it => isLogic(it.tipo))) {
    const driver = new Map();
    items.forEach(it => { if (isLogic(it.tipo)) driver.set(it.nodi[it.nodi.length - 1], it); else if (it.tipo === 'IN') driver.set(it.nodi[0], it); });
    const depth = (it, stack) => {
      if (lvl.has(it)) return lvl.get(it);
      if (it.tipo === 'IN') return 0;
      if (stack.has(it)) return 1;
      stack.add(it);
      let d = 1;
      for (const n of it.nodi.slice(0, -1)) { const dr = driver.get(n); if (dr && dr !== it) d = Math.max(d, depth(dr, stack) + 1); }
      stack.delete(it); lvl.set(it, d); return d;
    };
    items.forEach(it => { if (it.tipo === 'IN') lvl.set(it, 0); });
    items.filter(it => isLogic(it.tipo)).forEach(it => depth(it, new Set()));
  }
  const root = items.find(it => it.tipo === 'V' || it.tipo === 'I') || items.find(it => !lvl.has(it) && it.tipo !== 'OUT') || items[0];
  if (!lvl.has(root)) lvl.set(root, 0);
  for (let grew = true; grew;) {
    grew = false;
    const queue = [...lvl.keys()];
    while (queue.length) {
      const it = queue.shift();
      for (const n of nbrs(it)) if (!lvl.has(n) && n.tipo !== 'OUT') { lvl.set(n, lvl.get(it) + 1); queue.push(n); grew = true; }
    }
    const lone = items.find(it => !lvl.has(it) && it.tipo !== 'OUT');
    if (lone) { lvl.set(lone, Math.max(...lvl.values()) + 1); grew = true; }
  }
  const maxL = Math.max(0, ...lvl.values());
  items.filter(it => it.tipo === 'OUT').forEach(it => lvl.set(it, maxL + 1));
  const analog = spec.kind === 'analogico';
  if (analog) {
    // circuiti: una "scala" come sui libri, i componenti in serie in alto e quelli verso massa in basso,
    // uno accanto all'altro (due resistori in parallelo stanno affiancati, non uno sotto l'altro)
    const next = [0, 0];
    [...items].sort((a, b) => lvl.get(a) - lvl.get(b)).forEach(it => {
      const r = it.nodi.includes('0') ? 1 : 0;
      let x = Math.max(lvl.get(it), next[r]);
      while (!free(x, r)) x++;
      put(it, x, r); next[r] = x + 1;
    });
    return;
  }
  const cols = [...new Set(lvl.values())].sort((a, b) => a - b);
  for (const c of cols) {
    const col = items.filter(it => lvl.get(it) === c);
    const bary = it => { const p = nbrs(it).filter(n => n.cell); return p.length ? p.reduce((s, n) => s + n.cell[1], 0) / p.length : 0; };
    col.sort((a, b) => bary(a) - bary(b));
    col.forEach((it, i) => {
      let y = analog ? (it.nodi.includes('0') ? 1 : 0) : Math.max(0, Math.round(c === 0 ? i : bary(it)));
      while (!free(c, y)) y++;
      put(it, c, y);
    });
  }
}

// orientamento: dove non è indicato, quello che avvicina ogni piedino ai piedini a cui va collegato
function orient(items, nets, groundLocal) {
  const cands = it => {
    if (it.rot != null) return [[it.rot, !!it.flip]];
    if (it.tipo === 'Q' || it.tipo === 'M') return [[0, false], [0, true]];
    if (it.tipo === 'OP') return [[0, false], [180, true], [180, false], [0, true]];
    if (it.kind === 'io' || it.tipo === 'GND' || isLogic(it.tipo)) return [[0, false]];
    return [[0, false], [90, false], [180, false], [270, false]];
  };
  items.forEach(it => {
    const cs = cands(it);
    it.o = cs[0];
    if (cs.length === 4 && it.nodi.includes('0')) it.o = [it.nodi[1] === '0' ? 90 : 270, false];   // verso massa: in piedi, massa in basso
  });
  const score = (it, o) => {
    let s = 0;
    it.nodi.forEach((n, i) => {
      const [px, py] = pinAt(it, i, o), d = rotD(DIR[it.sym.dirs[i]], o);
      if (n === '0' && groundLocal) { s += d === 1 ? 0 : d === 3 ? 6 : 3; return; }
      const others = nets.get(n).pins.filter(p => p.it !== it);
      if (!others.length) return;
      let tx = 0, ty = 0;
      others.forEach(p => { const [x, y] = pinAt(p.it, p.i); tx += x; ty += y; });
      tx /= others.length; ty /= others.length;
      s += Math.abs(px - tx) + Math.abs(py - ty);
      if (DX[d] * (tx - px) + DY[d] * (ty - py) < 0) s += 3;   // il piedino deve guardare verso dove va il filo
      if (n === '0') s += d === 1 ? 0 : d === 3 ? 8 : 2;          // la massa verso il basso
    });
    if ((it.tipo === 'V' || it.tipo === 'I') && it.nodi.includes('0') && o[0] % 180 === 0) s += 14;   // generatori in piedi
    if (it.tipo === 'V' && o[0] === 270 && !it.nodi.includes('0')) s += 1;
    return s;
  };
  for (let pass = 0; pass < 3; pass++) for (const it of items) {
    const cs = cands(it);
    if (cs.length < 2) continue;
    let best = it.o, bs = score(it, it.o);
    for (const o of cs) { const v = score(it, o); if (v < bs - 1e-9) { bs = v; best = o; } }
    it.o = best;
  }
}

// ---------------------------------------------------------------- fili: percorsi ad angolo retto (Dijkstra sulla griglia)
class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(k, v) {
    const K = this.k, V = this.v;
    let i = K.length; K.push(k); V.push(v);
    while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; }
    K[i] = k; V[i] = v;
  }
  pop() {
    const K = this.k, V = this.v, top = V[0];
    this.top = K[0];
    const lk = K.pop(), lv = V.pop(), n = K.length;
    if (n) {
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= lk) break; K[i] = K[c]; V[i] = V[c]; i = c; }
      K[i] = lk; V[i] = lv;
    }
    return top;
  }
}

function router(W, H) {
  const N = W * H;
  const R = {
    W, H, blocked: new Uint8Array(N), own: new Int16Array(N).fill(-1), node: new Uint8Array(N), axis: new Int8Array(N).fill(-1),
    crossed: new Uint8Array(N), pinDir: new Int8Array(N).fill(-1), near: new Uint8Array(N),
  };
  R.search = (src, tree, k) => {
    const { blocked, own, node, axis, crossed, pinDir, near } = R;
    // Float64: con Float32 i costi con i decimali (0,35) tornerebbero arrotondati e lo stato verrebbe scartato
    const dist = new Float64Array(N * 4).fill(Infinity), prev = new Int32Array(N * 4).fill(-1), heap = new Heap();
    const sd = pinDir[src], s0 = src * 4 + sd;
    dist[s0] = 0; heap.push(0, s0);
    while (heap.size) {
      const s = heap.pop(), c = heap.top;
      if (c > dist[s]) continue;
      const p = s >> 2, d = s & 3;
      if (p !== src && tree.has(p)) {
        const path = [];
        for (let x = s; x >= 0; x = prev[x]) path.push(x >> 2);
        return path.reverse();
      }
      const crossing = own[p] >= 0 && own[p] !== k;   // si sta attraversando un filo di un'altra rete: si va dritti
      for (let nd = 0; nd < 4; nd++) {
        if (nd === (d ^ 2) || (p === src && nd !== sd) || (crossing && nd !== d)) continue;
        const x = p % W + DX[nd], y = ((p / W) | 0) + DY[nd];
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const q = y * W + x;
        let cost = 1 + (nd !== d ? BEND : 0) + (near[q] ? NEAR : 0);
        if (own[q] === k) {
          if (!tree.has(q) || crossed[q]) continue;                     // si arriva solo su punti già collegati
          if (pinDir[q] >= 0 && nd !== (pinDir[q] ^ 2)) continue;       // in un piedino si entra di fronte
        } else if (own[q] >= 0) {
          if (node[q] || crossed[q] || axis[q] < 0 || axis[q] === (nd & 1)) continue;   // incroci solo ad angolo retto
          cost += CROSS;
        } else if (blocked[q]) continue;
        const ns = q * 4 + nd, nc = c + cost;
        if (nc < dist[ns]) { dist[ns] = nc; prev[ns] = s; heap.push(nc, ns); }
      }
    }
    return null;
  };
  R.commit = (path, k, tree, edges) => {
    const { own, node, axis, crossed } = R;
    const dirOf = (a, b) => (b === a + 1 ? 0 : b === a - 1 ? 2 : b > a ? 1 : 3);
    for (let i = 0; i < path.length; i++) {
      const q = path[i];
      if (i) edges.push([path[i - 1], q]);
      if (own[q] >= 0 && own[q] !== k) { crossed[q] = 1; continue; }   // incrocio: il punto resta dell'altra rete
      const end = i === 0 || i === path.length - 1;
      if (own[q] === k) { node[q] = 1; axis[q] = -1; }                   // giunzione su un filo della stessa rete
      else {
        own[q] = k;
        if (end || dirOf(path[i - 1], q) !== dirOf(q, path[i + 1])) node[q] = 1;
        else axis[q] = dirOf(path[i - 1], q) & 1;
      }
      tree.add(q);
    }
  };
  return R;
}

// ---------------------------------------------------------------- impaginazione completa
export function layout(spec) {
  const items = buildItems(spec);
  place(items, spec);
  items.forEach(it => { it.gx = MARGIN + it.cell[0] * CELL + CELL / 2; it.gy = MARGIN + it.cell[1] * CELL + CELL / 2; });
  // le reti: un nodo = tutti i piedini con lo stesso nome
  const nets = new Map();
  items.forEach(it => it.nodi.forEach((n, i) => { if (!nets.has(n)) nets.set(n, { name: n, pins: [] }); nets.get(n).pins.push({ it, i }); }));
  const gndComp = items.some(it => it.tipo === 'GND');
  const gpins = nets.get('0')?.pins.length || 0;
  const groundLocal = !gndComp && gpins > 6;   // tante masse: un simbolo vicino a ogni piedino invece di un filo lungo
  orient(items, nets, groundLocal);
  items.forEach(it => {
    it.P = it.sym.pins.map((_, i) => pinAt(it, i));
    it.D = it.sym.dirs.map(d => rotD(DIR[d], it.o));
    const [a, b, c, d] = it.sym.box, p1 = tf(a, b, it.o[0], it.o[1]), p2 = tf(c, d, it.o[0], it.o[1]);
    it.B = [it.gx + Math.min(p1[0], p2[0]), it.gy + Math.min(p1[1], p2[1]), it.gx + Math.max(p1[0], p2[0]), it.gy + Math.max(p1[1], p2[1])];
  });
  const cols = Math.max(...items.map(it => it.cell[0])) + 1, rows = Math.max(...items.map(it => it.cell[1])) + 1;
  const W = MARGIN * 2 + cols * CELL + 1, H = MARGIN * 2 + rows * CELL + 1;
  const R = router(W, H), at = (x, y) => y * W + x;
  for (const it of items) {
    const [x0, y0, x1, y1] = it.B;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x >= 0 && y >= 0 && x < W && y < H) R.blocked[at(x, y)] = 1;
  }
  for (let q = 0; q < W * H; q++) if (R.blocked[q]) for (let d = 0; d < 4; d++) {
    const x = q % W + DX[d], y = ((q / W) | 0) + DY[d];
    if (x >= 0 && y >= 0 && x < W && y < H && !R.blocked[at(x, y)]) R.near[at(x, y)] = 1;
  }
  const list = [...nets.values()];
  list.forEach((n, k) => {
    n.k = k; n.edges = []; n.failed = []; n.extra = []; n.virtual = [];   // virtual: simboli di massa e nomi dei nodi
    n.local = n.name === '0' && groundLocal;
    n.pins.forEach(p => {
      const [x, y] = p.it.P[p.i], q = at(x, y);
      p.q = q; p.dir = p.it.D[p.i];
      R.blocked[q] = 0; R.near[q] = 0; R.own[q] = k; R.node[q] = 1; R.pinDir[q] = p.dir;
    });
  });
  // prima le reti corte, la massa per ultima
  const span = n => { const xs = n.pins.map(p => p.it.P[p.i][0]), ys = n.pins.map(p => p.it.P[p.i][1]); return Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys); };
  const order = list.filter(n => !n.local && n.pins.length > 1).sort((a, b) => (a.name === '0') - (b.name === '0') || span(a) - span(b));
  for (const n of order) {
    const pts = n.pins.map(p => p.q), tree = new Set([pts[0]]);
    const todo = n.pins.slice(1);
    const xy = q => [q % W, (q / W) | 0];
    while (todo.length) {
      // il piedino più vicino a ciò che è già collegato
      let bi = 0, bd = Infinity;
      todo.forEach((p, i) => { const [x, y] = xy(p.q); for (const t of tree) { const [a, b] = xy(t); const d = Math.abs(a - x) + Math.abs(b - y); if (d < bd) { bd = d; bi = i; } } });
      const p = todo.splice(bi, 1)[0];
      const path = R.search(p.q, tree, n.k);
      if (path) R.commit(path, n.k, tree, n.edges);
      else n.failed.push(p);
    }
    n.tree = tree;
  }
  // massa: un solo simbolo sotto il punto più basso del filo di massa, oppure uno per piedino
  const gsym = [];
  const g = nets.get('0');
  if (g && !gndComp) {
    const freeAt = (x, y) => x >= 0 && y >= 0 && x < W && y < H && R.own[at(x, y)] < 0 && !R.blocked[at(x, y)];
    let spot = null;
    if (!g.local) {
      const pts = g.tree ? [...g.tree] : [g.pins[0].q];
      const mid = pts.reduce((s, q) => s + (q % W), 0) / pts.length;
      let best = -Infinity;
      for (const q of pts) {
        const x = q % W, y = (q / W) | 0;
        if (R.crossed[q] || (R.pinDir[q] >= 0 && R.pinDir[q] !== 1)) continue;
        if (![[0, 1], [0, 2], [-1, 2], [1, 2], [0, 3]].every(([a, b]) => freeAt(x + a, y + b))) continue;
        const v = y * 100 - Math.abs(x - mid);
        if (v > best) { best = v; spot = [x, y]; }
      }
    }
    if (spot) {
      const [x, y] = spot;
      g.extra.push([[x, y], [x, y + 1]]);
      gsym.push([x, y + 1]); g.virtual.push([x, y + 1]);
    } else {
      // un simbolo vicino a ogni piedino di massa, con un breve tratto di filo
      for (const p of g.pins) {
        const [x, y] = p.it.P[p.i], e = [x + DX[p.dir], y + DY[p.dir]];
        g.extra.push([[x, y], e]);
        gsym.push(e); g.virtual.push(e);
      }
      g.edges = []; g.failed = [];
    }
  }
  // i collegamenti che non si riescono a tracciare: un tratto di filo con il nome del nodo (stesso nome = collegati)
  const tags = [];
  for (const n of list) if (n.failed.length) {
    const p0 = n.pins.find(p => !n.failed.includes(p));
    for (const p of [p0, ...n.failed].filter(Boolean)) {
      const [x, y] = p.it.P[p.i], e = [x + DX[p.dir], y + DY[p.dir]];
      n.extra.push([[x, y], e]); n.virtual.push(e);
      tags.push({ x: e[0], y: e[1], dir: p.dir, text: n.name });
    }
  }
  // dai passi unitari ai segmenti dritti; pallini dove si incontrano tre o più conduttori
  const junctions = [];
  for (const n of list) {
    const pinSet = new Set(n.pins.map(p => p.q));
    const adj = new Map(), add = (a, b) => { if (!adj.has(a)) adj.set(a, []); adj.get(a).push(b); };
    n.edges.forEach(([a, b]) => { add(a, b); add(b, a); });
    const dirOf = (a, b) => (b === a + 1 ? 0 : b === a - 1 ? 2 : b > a ? 1 : 3);
    const isNode = p => { const ns = adj.get(p); return ns.length !== 2 || pinSet.has(p) || dirOf(ns[0], p) !== dirOf(p, ns[1]); };
    const seen = new Set(), segs = [];
    for (const [p, ns] of adj) {
      if (!isNode(p)) continue;
      for (const q0 of ns) {
        if (seen.has(p + ':' + q0)) continue;
        let prev = p, cur = q0;
        seen.add(p + ':' + q0);
        while (!isNode(cur)) { const nx = adj.get(cur).find(x => x !== prev); seen.add(cur + ':' + nx); prev = cur; cur = nx; }
        seen.add(cur + ':' + prev);
        segs.push([[p % W, (p / W) | 0], [cur % W, (cur / W) | 0]]);
      }
    }
    n.extra.forEach(e => segs.push(e));
    n.segs = segs;
    for (const [p, ns] of adj) if (ns.length + (pinSet.has(p) ? 1 : 0) >= 3) junctions.push([p % W, (p / W) | 0]);
  }
  // spot di massa su un filo: diventa una giunzione
  for (const [x, y] of gsym) {
    const q = at(x, y - 1);
    if (g && g.tree?.has(q) && !g.pins.some(p => p.q === q)) {
      const deg = g.edges.filter(([a, b]) => a === q || b === q).length;
      if (deg >= 2) junctions.push([x, y - 1]);
    }
  }
  const L = { spec, items, nets: list, junctions, gsym, tags, W, H, R };
  L.labels = placeLabels(L);
  frame(L);
  return L;
}

// ---------------------------------------------------------------- etichette dei componenti
const textW = (t, bold) => String(t).length * (bold ? 6.7 : 6.1) + 2;
function valueText(it) {
  const t = TYPES[it.tipo];
  if (t?.unit) return fmtSI(it.val, t.unit);
  if (it.tipo === 'SW') return it.opts.chiuso ? 'chiuso' : 'aperto';
  if (it.tipo === 'Q') return it.valore || it.opts.modello;
  if (it.tipo === 'M') return it.valore || `canale ${it.opts.canale}`;
  return it.valore || '';
}
function placeLabels(L) {
  const px = r => r.map(v => v * G);
  const obst = [];
  L.items.forEach(it => obst.push(px(it.B)));
  L.nets.forEach(n => n.segs.forEach(([a, b]) => obst.push([Math.min(a[0], b[0]) * G - 3, Math.min(a[1], b[1]) * G - 3, Math.max(a[0], b[0]) * G + 3, Math.max(a[1], b[1]) * G + 3])));
  L.gsym.forEach(([x, y]) => obst.push([x * G - 11, y * G, x * G + 11, y * G + 19]));
  L.items.filter(it => it.sym.name).forEach(it => {
    const [dx, a] = it.sym.name, w = textW(it.id, true), x = it.gx * G + dx;
    obst.push(a === 'end' ? [x - w, it.gy * G - 7, x, it.gy * G + 7] : [x, it.gy * G - 7, x + w, it.gy * G + 7]);
  });
  const area = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const out = [];
  for (const it of L.items) {
    if (it.kind === 'io' || it.tipo === 'GND' || isLogic(it.tipo)) continue;
    const lines = [[it.id, true], [valueText(it), false]].filter(([t]) => t);
    const w = Math.max(...lines.map(([t, b]) => textW(t, b))), h = lines.length * 12 + 1;
    const B = px(it.B), cx = (B[0] + B[2]) / 2, cy = (B[1] + B[3]) / 2;
    const C = {
      right: [B[2] + 4, cy - h / 2], left: [B[0] - 4 - w, cy - h / 2],
      above: [cx - w / 2, B[1] - 2 - h], below: [cx - w / 2, B[3] + 2],
    };
    const vertical = it.sym.pins.length === 2 && it.o[0] % 180 === 90;
    const seq = it.tipo === 'Q' || it.tipo === 'M' ? (it.o[1] ? ['left', 'right', 'above', 'below'] : ['right', 'left', 'above', 'below'])
      : vertical ? ['right', 'left', 'above', 'below'] : ['above', 'below', 'right', 'left'];
    let best = null, bv = Infinity;
    for (const k of seq) {
      const [x, y] = C[k], r = [x, y, x + w, y + h];
      const v = obst.reduce((s, o) => s + area(r, o), 0);
      if (v < bv - 0.5) { bv = v; best = r; }
      if (!v) break;
    }
    obst.push(best);
    out.push({ it, x: best[0], y: best[1], lines });
  }
  return out;
}

// il riquadro del disegno: tutto ciò che è stato disegnato, più un margine
function frame(L) {
  const xs = [], ys = [];
  const add = (x0, y0, x1, y1) => { xs.push(x0, x1); ys.push(y0, y1); };
  L.items.forEach(it => {
    add(it.B[0] * G, it.B[1] * G, it.B[2] * G, it.B[3] * G);
    if (it.sym.name) { const [dx, a] = it.sym.name, w = textW(it.id, true), x = it.gx * G + dx; add(a === 'end' ? x - w : x, it.gy * G - 8, a === 'end' ? x : x + w, it.gy * G + 8); }
  });
  L.nets.forEach(n => n.segs.forEach(([a, b]) => add(a[0] * G, a[1] * G, b[0] * G, b[1] * G)));
  L.gsym.forEach(([x, y]) => add(x * G - 11, y * G, x * G + 11, y * G + 19));
  L.labels.forEach(l => add(l.x, l.y, l.x + Math.max(...l.lines.map(([t, b]) => textW(t, b))), l.y + l.lines.length * 12));
  L.tags.forEach(t => add(t.x * G - 50, t.y * G - 10, t.x * G + 50, t.y * G + 10));
  const pad = 14, x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad, x1 = Math.max(...xs) + pad, y1 = Math.max(...ys) + pad;
  L.view = [Math.floor(x0), Math.floor(y0), Math.ceil(x1 - x0), Math.ceil(y1 - y0)];
  L.width = L.view[2]; L.height = L.view[3];
}

// ---------------------------------------------------------------- SVG
// Nella pagina i colori vengono da app.css (seguono il tema chiaro o scuro); scaricato o stampato il disegno porta
// con sé i colori chiari, su fondo bianco.
const PRINT_CSS = '.cx-w,.cx-s{fill:none;stroke:#2c2c30;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}.cx-s{stroke:#1d1d1f}'
  + '.cx-b{fill:#fff;stroke:#1d1d1f;stroke-width:1.7;stroke-linejoin:round}.cx-f,.cx-j{fill:#1d1d1f}.cx-bar{stroke-width:2.6}.cx-plate{stroke-width:2.4}'
  + '.cx-thin{stroke-width:1.3}.cx-led{fill-opacity:.35;stroke:#1d1d1f;stroke-width:1.7}.cx-hit{display:none}'
  + 'text{font-family:-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif}.cx-id{font-size:11px;font-weight:700;fill:#1d1d1f}'
  + '.cx-v{font-size:10.5px;fill:#5a5a60}.cx-m{font-size:12px;font-weight:700;fill:#1d1d1f}.cx-nm{font-size:11.5px;font-weight:700;fill:#1d1d1f}'
  + '.cx-st{font-size:11px;font-weight:700;fill:#1d1d1f}.cx-tag{font-size:10.5px;font-weight:600;fill:#5a5a60}';

// standalone + meta: il file .circuito.svg salvato nei materiali porta dentro la descrizione del circuito (il JSON del
// blocco ```circuito), così si riapre nel laboratorio; per tutti gli altri programmi è un'immagine come un'altra
export function svgOf(L, { standalone = false, meta = '' } = {}) {
  const [vx, vy, vw, vh] = L.view, P = v => v * G;
  let s = '';
  for (const n of L.nets) n.segs.forEach(([a, b], j) => { s += `<path class="cx-w" data-n="${n.k}" data-s="${j}" d="M${P(a[0])} ${P(a[1])}L${P(b[0])} ${P(b[1])}"/>`; });
  if (!standalone) {
    // nella pagina: lo strato dei flussi (puntini che scorrono) e i fili "larghi" per leggere la tensione di un nodo
    s += '<g class="cx-flows"></g>';
    for (const n of L.nets) n.segs.forEach(([a, b]) => { s += `<path class="cx-wh" data-n="${n.k}" d="M${P(a[0])} ${P(a[1])}L${P(b[0])} ${P(b[1])}"/>`; });
  }
  L.gsym.forEach(([x, y]) => { s += `<g class="cx-gnd" transform="translate(${P(x)} ${P(y)})">${GND_D}</g>`; });
  for (const it of L.items) {
    const [r, fl] = it.o, B = it.B;
    let g = `<rect class="cx-hit" x="${P(B[0]) - 3}" y="${P(B[1]) - 3}" width="${P(B[2] - B[0]) + 6}" height="${P(B[3] - B[1]) + 6}"/>`;
    g += `<g transform="translate(${P(it.gx)} ${P(it.gy)})${r ? ` rotate(${r})` : ''}${fl ? ' scale(-1 1)' : ''}">${it.sym.d}</g>`;
    (it.sym.marks || []).forEach(([mx, my, t]) => {
      const [a, b] = tf(mx, my, r, fl);
      g += `<text class="cx-m" x="${f1(P(it.gx) + a)}" y="${f1(P(it.gy) + b + 4)}" text-anchor="middle">${t}</text>`;
    });
    if (it.sym.name) { const [dx, a] = it.sym.name; g += `<text class="cx-nm" x="${P(it.gx) + dx}" y="${P(it.gy) + 4}" text-anchor="${a}">${esc(it.id)}</text>`; }
    if (it.sym.state != null) g += `<text class="cx-st" x="${P(it.gx) + it.sym.state}" y="${P(it.gy) + 4}" text-anchor="middle">${it.val ? 1 : 0}</text>`;
    s += `<g class="cx-c${it.kind === 'io' ? ' cx-io' : ''}" data-id="${esc(it.uid)}">${g}</g>`;
  }
  L.junctions.forEach(([x, y]) => { s += `<circle class="cx-j" cx="${P(x)}" cy="${P(y)}" r="3"/>`; });
  L.labels.forEach(l => {
    s += `<g class="cx-lab" data-for="${esc(l.it.uid)}">` + l.lines.map(([t, b], i) => `<text class="${b ? 'cx-id' : 'cx-v'}" x="${f1(l.x)}" y="${f1(l.y + 10 + i * 12)}">${esc(t)}</text>`).join('') + '</g>';
  });
  L.tags.forEach(t => {
    const a = t.dir === 0 ? 'start' : t.dir === 2 ? 'end' : 'middle', dx = t.dir === 0 ? 4 : t.dir === 2 ? -4 : 0, dy = t.dir === 1 ? 12 : t.dir === 3 ? -5 : 4;
    s += `<text class="cx-tag" x="${P(t.x) + dx}" y="${P(t.y) + dy}" text-anchor="${a}">${esc(t.text)}</text>`;
  });
  const title = esc(L.spec.titolo);
  if (!standalone) return `<svg class="cx" viewBox="${vx} ${vy} ${vw} ${vh}" role="img" aria-label="Schema: ${title}">${s}</svg>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${vw}" height="${vh}"><title>${title}</title>`
    + (meta ? `<metadata id="ls-circuito">${esc(meta)}</metadata>` : '')
    + `<style>${PRINT_CSS}</style><rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="#fff"/>${s}</svg>`;
}

// ---------------------------------------------------------------- simulazione
// Circuiti lineari (R, C, L, generatori, interruttori, operazionale ideale): analisi nodale modificata (MNA) in regime
// continuo, con i condensatori aperti e gli induttori come fili. Con diodi, LED e transistor non si calcola: valgono le
// correnti indicate dal tutor nel campo "correnti", completate con le leggi di Kirchhoff dove si può.
// Reti logiche: i livelli 0/1 porta per porta, a partire dagli ingressi.
const NONLIN = new Set(['D', 'LED', 'Q', 'M']);
const LOGIC = {
  AND: a => a.every(Boolean), OR: a => a.some(Boolean), NAND: a => !a.every(Boolean), NOR: a => !a.some(Boolean),
  XOR: a => a.filter(Boolean).length % 2 === 1, NOT: a => !a[0],
};
// Object.hasOwn: un interruttore che si chiama «toString» o «constructor» non va confuso con le proprietà degli oggetti
const swClosed = (c, st) => (st.sw && Object.hasOwn(st.sw, c.id) ? st.sw[c.id] : !!c.opts.chiuso);

export function simulate(spec, st = {}) {
  const out = { mode: 'nessuno', V: new Map(), pins: new Map(), warn: [], err: null, logic: null, given: false };
  const gates = spec.comps.some(c => isLogic(c.tipo));
  if (gates) out.logic = logicEval(spec, st.ins || {});
  const analog = spec.comps.filter(c => !isLogic(c.tipo) && c.tipo !== 'GND');
  if (!analog.length) out.mode = 'logico';
  else if (gates || analog.some(c => NONLIN.has(c.tipo))) tutorCurrents(spec, st, out);
  else mna(spec, st, out);
  return out;
}

export function logicEval(spec, ins = {}) {
  const val = new Map();
  spec.ingressi.forEach(([n, v]) => val.set(n, Object.hasOwn(ins, n) ? ins[n] : v));
  const gates = spec.comps.filter(c => isLogic(c.tipo)), outOf = g => g.nodi[g.nodi.length - 1];
  const drive = new Map();
  gates.forEach(g => drive.set(outOf(g), (drive.get(outOf(g)) || 0) + 1));
  const conflict = [...drive].filter(([n, k]) => k > 1 || val.has(n)).map(([n]) => n);
  let stable = false;
  for (let it = 0; it < 4 * gates.length + 4 && !stable; it++) {
    stable = true;
    for (const g of gates) {
      const inp = g.nodi.slice(0, -1).map(n => val.get(n));
      if (inp.some(v => v === undefined)) continue;
      const o = LOGIC[g.tipo](inp) ? 1 : 0;
      if (val.get(outOf(g)) !== o) { val.set(outOf(g), o); stable = false; }
    }
  }
  return { val, stable, conflict, undef: gates.filter(g => val.get(outOf(g)) === undefined).map(g => g.id) };
}

function mna(spec, st, out) {
  const comps = spec.comps.filter(c => c.tipo !== 'GND');
  const nets = [...new Set(comps.flatMap(c => c.nodi))];
  let ref = '0';
  if (!nets.includes('0')) {
    ref = comps.find(c => c.tipo === 'V')?.nodi[1] || nets[0];
    out.warn.push(`Nel circuito manca la massa: le tensioni sono misurate rispetto al nodo «${ref}».`);
  }
  const wire = c => c.tipo === 'L' || (c.tipo === 'SW' && swClosed(c, st));   // in continua sono fili
  // prima i fili: uno che chiude un anello di soli fili (due induttori in parallelo, un interruttore chiuso su un
  // induttore) non cambia le tensioni; la corrente fra i due rami dipenderebbe dalle loro resistenze, che qui sono zero:
  // si fa passare tutta dagli altri e lo si dice. Poi i generatori di tensione: uno che chiude un anello (con fili o
  // altri generatori) è un cortocircuito, e il circuito non ha soluzione
  const par = new Map(), find = x => { while (par.has(x)) x = par.get(x); return x; };
  const parallel = new Set();
  for (const c of comps.filter(wire)) {
    const a = find(c.nodi[0]), b = find(c.nodi[1]);
    if (a === b) { parallel.add(c); continue; }
    par.set(a, b);
  }
  for (const c of comps.filter(c => c.tipo === 'V')) {
    const a = find(c.nodi[0]), b = find(c.nodi[1]);
    if (a === b) { out.err = `${c.id} chiude un anello con altri generatori di tensione, induttori o interruttori chiusi: in continua è un cortocircuito e il circuito non ha soluzione`; return; }
    par.set(a, b);
  }
  if (parallel.size) out.warn.push(`${[...parallel].map(c => c.id).join(', ')}: in continua è un filo in parallelo ad altri fili o induttori; le tensioni non cambiano, ma come si divide la corrente fra loro dipende dalle resistenze dei fili (qui la corrente passa dagli altri rami).`);
  // nodi senza un collegamento in continua con il resto: la loro tensione non è definita
  const adj = new Map(), link = (a, b) => { [a, b].forEach(x => { if (!adj.has(x)) adj.set(x, new Set()); }); adj.get(a).add(b); adj.get(b).add(a); };
  comps.forEach(c => { if (c.tipo === 'R' || c.tipo === 'V' || wire(c)) link(c.nodi[0], c.nodi[1]); if (c.tipo === 'OP') link(c.nodi[2], ref); });
  const reach = new Set([ref]), todo = [ref];
  while (todo.length) for (const m of adj.get(todo.pop()) || []) if (!reach.has(m)) { reach.add(m); todo.push(m); }
  const floating = new Set(nets.filter(n => !reach.has(n)));
  const lost = comps.find(c => c.tipo === 'I' && (floating.has(c.nodi[0]) || floating.has(c.nodi[1])));
  if (lost) { out.err = `${lost.id} non ha un percorso chiuso in continua: la sua corrente non ha dove passare`; return; }
  if (floating.size) out.warn.push(`${[...floating].map(n => `«${n}»`).join(', ')}: senza un collegamento in continua con il resto del circuito, la tensione non è definita.`);
  // il sistema: una riga per nodo (legge di Kirchhoff delle correnti) e una per ogni ramo con la corrente incognita
  const idx = new Map();
  nets.filter(n => n !== ref).forEach((n, i) => idx.set(n, i));
  const nn = idx.size, ix = n => (n === ref ? -1 : idx.get(n));
  const branch = comps.filter(c => c.tipo === 'V' || c.tipo === 'OP' || (wire(c) && !parallel.has(c)));
  const N = nn + branch.length, A = Array.from({ length: N }, () => new Float64Array(N)), b = new Float64Array(N);
  // solo i nodi isolati hanno una conduttanza piccolissima verso massa, così non bloccano il calcolo; negli altri nodi
  // non deve esserci: farebbe passare correnti fantasma di qualche pA (e i puntini si muoverebbero a interruttore aperto)
  for (const n of floating) A[idx.get(n)][idx.get(n)] += 1e-12;
  for (const c of comps) {
    const i = ix(c.nodi[0]), j = ix(c.nodi[1]);
    if (c.tipo === 'R') {
      const g = 1 / c.val;
      if (i >= 0) A[i][i] += g;
      if (j >= 0) A[j][j] += g;
      if (i >= 0 && j >= 0) { A[i][j] -= g; A[j][i] -= g; }
    }
    if (c.tipo === 'I') { if (i >= 0) b[i] -= c.val; if (j >= 0) b[j] += c.val; }
  }
  branch.forEach((c, k) => {
    const r = nn + k;
    if (c.tipo === 'OP') {   // operazionale ideale: V+ = V−, l'uscita dà la corrente che serve
      const p = ix(c.nodi[0]), m = ix(c.nodi[1]), o = ix(c.nodi[2]);
      if (o >= 0) A[o][r] -= 1;
      if (p >= 0) A[r][p] += 1;
      if (m >= 0) A[r][m] -= 1;
      return;
    }
    const p = ix(c.nodi[0]), m = ix(c.nodi[1]);
    if (p >= 0) { A[p][r] += 1; A[r][p] += 1; }
    if (m >= 0) { A[m][r] -= 1; A[r][m] -= 1; }
    b[r] = c.tipo === 'V' ? c.val : 0;
  });
  const x = solve(A, b);
  if (!x) {
    out.err = comps.some(c => c.tipo === 'OP') ? 'con l\'operazionale ideale il circuito non ha una soluzione: serve una retroazione negativa, dall\'uscita all\'ingresso −' : 'il circuito non ha una soluzione unica in continua';
    return;
  }
  const Vn = n => (n === ref ? 0 : x[idx.get(n)]);
  // retroazione positiva (L7): con l'operazionale ideale i conti tornano lo stesso, ma quella soluzione è instabile e
  // nel circuito vero l'uscita satura. Si guarda il segno dell'anello: si fissa l'uscita a 1 V, si spengono i
  // generatori e si misura V+ − V−; se è positivo, un'uscita più alta spinge ancora più in alto
  for (const [k, c] of branch.entries()) {
    if (c.tipo !== 'OP') continue;
    const o = ix(c.nodi[2]), p = ix(c.nodi[0]), m = ix(c.nodi[1]);
    if (o < 0) continue;
    const A2 = A.map(r => Float64Array.from(r)), b2 = new Float64Array(N);
    A2[nn + k].fill(0); A2[nn + k][o] = 1; b2[nn + k] = 1;
    const y = solve(A2, b2);
    if (y && (p >= 0 ? y[p] : 0) - (m >= 0 ? y[m] : 0) > 1e-9)
      out.warn.push(`${c.id}: la retroazione è positiva (dall'uscita all'ingresso +): il valore calcolato qui è instabile, nel circuito vero l'uscita va in saturazione.`);
  }
  if (nets.some(n => !floating.has(n) && Math.abs(Vn(n)) > 1e7)) { out.err = 'i valori vengono fuori scala: controlla i generatori di corrente e i collegamenti'; return; }
  nets.forEach(n => out.V.set(n, floating.has(n) ? NaN : Vn(n)));
  for (const c of comps) {
    const k = branch.indexOf(c);
    let pi;
    if (c.tipo === 'R') { const i = (Vn(c.nodi[0]) - Vn(c.nodi[1])) / c.val; pi = [i, -i]; }
    else if (c.tipo === 'I') pi = [c.val, -c.val];
    else if (c.tipo === 'OP') {
      pi = [0, 0, -x[nn + k]];
      const vo = Vn(c.nodi[2]);
      if (c.opts.vsat && Math.abs(vo) > c.opts.vsat) out.warn.push(`${c.id}: l'uscita (${fmtSI(vo, 'V')}) supera l'alimentazione (±${fmtSI(c.opts.vsat, 'V')}), in realtà sarebbe in saturazione.`);
    } else if (k >= 0) pi = [x[nn + k], -x[nn + k]];
    else pi = c.nodi.map(() => 0);   // condensatori e interruttori aperti
    out.pins.set(c.id, pi);
  }
  out.mode = 'calcolato';
}

// eliminazione di Gauss con pivot parziale; null se il sistema non ha una soluzione unica
function solve(A, b) {
  const n = b.length, M = A.map(r => Float64Array.from(r)), y = Float64Array.from(b);
  let scale = 0;
  M.forEach(r => r.forEach(v => { scale = Math.max(scale, Math.abs(v)); }));
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) <= scale * 1e-15) return null;
    if (p !== c) { [M[c], M[p]] = [M[p], M[c]]; [y[c], y[p]] = [y[p], y[c]]; }
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      if (!f) continue;
      for (let k = c; k < n; k++) M[r][k] -= f * M[c][k];
      y[r] -= f * y[c];
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) { let s = y[r]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; }
  return x.every(Number.isFinite) ? x : null;
}

// diodi, LED, transistor: le correnti del campo "correnti". Convenzioni: componenti a due piedini dal primo nodo al
// secondo; generatori di tensione la corrente che esce dal +; transistor {"C": collettore, "B": base}; MOSFET il drain
function tutorCurrents(spec, st, out) {
  out.mode = 'tutor';
  const given = Object.create(null);
  Object.entries(spec.correnti || {}).forEach(([k, v]) => { given[k.toUpperCase()] = v; });
  out.given = Object.keys(given).length > 0;
  // le correnti del tutor valgono con gli interruttori come li ha disegnati lui: se ne cambi uno, non valgono più
  const moved = spec.comps.filter(c => c.tipo === 'SW' && st.sw && Object.hasOwn(st.sw, c.id) && st.sw[c.id] !== !!c.opts.chiuso);
  if (moved.length && out.given) {
    out.moved = moved.map(c => c.id); out.given = false;
    spec.comps.forEach(c => out.pins.set(c.id, c.nodi.map(() => null)));
    return;
  }
  const num = v => { if (v == null || v === '' || typeof v === 'object') return null; const x = parseVal(typeof v === 'number' ? v : String(v)); return Number.isFinite(x) ? x : null; };
  for (const c of spec.comps) {
    const g = given[c.id.toUpperCase()], o = g && typeof g === 'object' ? g : null;
    let pi = c.nodi.map(() => null);
    if (c.tipo === 'GND') pi = [0];
    else if (isLogic(c.tipo)) pi = [...c.nodi.slice(0, -1).map(() => 0), null];   // ingressi ideali; l'uscita si ricava, se si può
    else if (c.tipo === 'C' || (c.tipo === 'SW' && !swClosed(c, st))) pi = [0, 0];
    else if (c.tipo === 'I') pi = [c.val, -c.val];
    else if (c.tipo === 'OP') { const i = num(o ? o.uscita ?? o.out : g); pi = [0, 0, i == null ? null : -i]; }
    else if (g != null) {
      if (c.tipo === 'V') { const i = num(g); if (i != null) pi = [-i, i]; }
      else if (c.tipo === 'Q') {
        const s = c.opts.modello === 'pnp' ? -1 : 1, ic = num(o ? o.C ?? o.c : g), ib = num(o ? o.B ?? o.b : null) ?? 0;
        if (ic != null) pi = [s * ic, s * ib, -s * (ic + ib)];
      } else if (c.tipo === 'M') {
        const s = c.opts.canale === 'p' ? -1 : 1, id = num(o ? o.D ?? o.d : g);
        if (id != null) pi = [s * id, 0, -s * id];
      } else { const i = num(g); if (i != null) pi = [i, -i]; }
    }
    out.pins.set(c.id, pi);
  }
  // Kirchhoff: dove manca una sola corrente (in un nodo, o fra i piedini di un componente) si ricava dalle altre
  const byNet = new Map();
  spec.comps.forEach(c => c.nodi.forEach((n, i) => { if (!byNet.has(n)) byNet.set(n, []); byNet.get(n).push([c.id, i]); }));
  for (let grew = true; grew;) {
    grew = false;
    for (const c of spec.comps) {
      if (isLogic(c.tipo) || c.tipo === 'OP' || c.tipo === 'GND') continue;   // hanno un'alimentazione che non si vede
      const pi = out.pins.get(c.id);
      if (pi.filter(v => v == null).length === 1) { pi[pi.indexOf(null)] = -pi.reduce((a, v) => a + (v ?? 0), 0); grew = true; }
    }
    for (const list of byNet.values()) {
      const u = list.filter(([id, i]) => out.pins.get(id)[i] == null);
      if (u.length === 1) { const [id, i] = u[0]; out.pins.get(id)[i] = -list.reduce((a, [d, j]) => a + (out.pins.get(d)[j] ?? 0), 0); grew = true; }
    }
  }
}

// tabella di verità di una rete logica (fino a 5 ingressi)
export function truthTable(spec) {
  const ins = spec.ingressi.map(([n]) => n), gates = spec.comps.filter(c => isLogic(c.tipo));
  if (!ins.length || ins.length > 5 || !gates.length) return null;
  let outs = spec.uscite.slice();
  if (!outs.length) {
    const used = new Set(gates.flatMap(g => g.nodi.slice(0, -1)));
    outs = [...new Set(gates.map(g => g.nodi[g.nodi.length - 1]))].filter(n => !used.has(n));
  }
  if (!outs.length) return null;
  const rows = [];
  for (let k = 0; k < 1 << ins.length; k++) {
    const st = {};
    ins.forEach((n, i) => { st[n] = (k >> (ins.length - 1 - i)) & 1; });
    const r = logicEval(spec, st);
    rows.push({ k, ins: ins.map(n => st[n]), outs: outs.map(n => r.val.get(n)) });
  }
  return { ins, outs, rows };
}

// ---------------------------------------------------------------- flussi nei fili
// Ogni piedino immette nel suo nodo la corrente che esce dal componente. I fili di un nodo formano un albero: la
// corrente in un tratto è la somma di ciò che entra dalla sua parte (legge di Kirchhoff). Nelle reti logiche il
// "flusso" va dall'uscita che comanda il filo agli ingressi che lo leggono, solo quando il livello è 1.
function wireFlows(L, sim) {
  const W = L.W, res = new Map(), lv = sim.logic?.val, driver = new Map();
  if (lv) L.items.forEach(it => {
    if (isLogic(it.tipo)) driver.set(it.nodi[it.nodi.length - 1], [it, it.nodi.length - 1]);
    else if (it.tipo === 'IN') driver.set(it.nodi[0], [it, 0]);
  });
  for (const n of L.nets) {
    const sup = new Map(), add = (q, v) => sup.set(q, (sup.get(q) || 0) + v);
    let logic = false, unknown = false;
    if (lv && driver.has(n.name)) {
      if (lv.get(n.name) !== 1) continue;
      const [dit, di] = driver.get(n.name), loads = n.pins.filter(p => !(p.it === dit && p.i === di));
      if (!loads.length) continue;
      logic = true;
      n.pins.forEach(p => add(p.q, p.it === dit && p.i === di ? 1 : -1 / loads.length));
    } else {
      if (sim.mode !== 'calcolato' && sim.mode !== 'tutor') continue;
      for (const p of n.pins) {
        if (p.it.kind === 'io') continue;
        const v = sim.pins.get(p.it.id)?.[p.i];
        if (v == null || !Number.isFinite(v)) { unknown = true; break; }
        add(p.q, -v);
      }
      if (unknown) continue;
    }
    const adj = new Map(), link = (a, b) => { [a, b].forEach(x => { if (!adj.has(x)) adj.set(x, []); }); adj.get(a).push(b); adj.get(b).push(a); };
    n.edges.forEach(([a, b]) => link(a, b));
    n.extra.forEach(([a, b]) => link(a[1] * W + a[0], b[1] * W + b[0]));
    // le radici sono i punti "virtuali" (simbolo di massa, nome del nodo): lì entra o esce ciò che non torna nel tratto
    const cur = new Map(), seen = new Set();
    for (const r of [...n.virtual.map(([x, y]) => y * W + x), ...adj.keys()]) {
      if (seen.has(r) || !adj.has(r)) continue;
      const order = [], parent = new Map([[r, -1]]), stack = [r];
      seen.add(r);
      while (stack.length) { const u = stack.pop(); order.push(u); for (const v of adj.get(u)) if (!seen.has(v)) { seen.add(v); parent.set(v, u); stack.push(v); } }
      const sum = new Map();
      for (let i = order.length - 1; i >= 0; i--) {
        const u = order[i], s = (sum.get(u) || 0) + (sup.get(u) || 0), pu = parent.get(u);
        if (pu >= 0) { sum.set(pu, (sum.get(pu) || 0) + s); cur.set(u + '>' + pu, s); cur.set(pu + '>' + u, -s); }
      }
    }
    n.segs.forEach(([a, b], j) => {
      const qa = a[1] * W + a[0], step = Math.sign(b[0] - a[0]) + Math.sign(b[1] - a[1]) * W, v = cur.get(qa + '>' + (qa + step));
      if (v != null) res.set(n.k + ':' + j, { v, logic });
    });
  }
  return res;
}

// puntini che scorrono nel verso della corrente: più veloci e più grossi quando la corrente è più intensa
function flowSVG(L, fl) {
  const mags = [...fl.values()].filter(f => !f.logic).map(f => Math.abs(f.v)).filter(v => v > 0);
  const max = mags.length ? Math.max(...mags) : 0, min = mags.length ? Math.max(Math.min(...mags), max * 1e-3) : 0;
  let s = '';
  for (const n of L.nets) n.segs.forEach(([a, b], j) => {
    const f = fl.get(n.k + ':' + j);
    if (!f) return;
    let t = 0.4;
    if (!f.logic) {
      const m = Math.abs(f.v);
      if (m < max * 1e-6 || m < 1e-12) return;
      t = max > min * 1.0001 ? Math.min(1, Math.max(0, Math.log(m / min) / Math.log(max / min))) : 1;
    } else if (Math.abs(f.v) < 1e-9) return;
    const [p, q] = f.v > 0 ? [a, b] : [b, a], P = v => v * G, len = (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1])) * G;
    const speed = f.logic ? 22 : 14 + 50 * t;   // pixel al secondo
    s += `<path class="cx-flow${f.logic ? ' lg' : ''}" style="--d:${(12 / speed).toFixed(3)}s;stroke-width:${(f.logic ? 2.6 : 2.3 + 1.7 * t).toFixed(1)}" d="M${P(p[0])} ${P(p[1])}L${P(q[0])} ${P(q[1])}"/>`;
    if (len >= 40 && !f.logic) {
      const mx = (P(p[0]) + P(q[0])) / 2, my = (P(p[1]) + P(q[1])) / 2, dx = Math.sign(q[0] - p[0]), dy = Math.sign(q[1] - p[1]);
      s += `<path class="cx-arr" d="M${mx + dx * 4.5} ${my + dy * 4.5}L${mx - dx * 3 - dy * 3.8} ${my - dy * 3 + dx * 3.8}L${mx - dx * 3 + dy * 3.8} ${my - dy * 3 - dx * 3.8}Z"/>`;
    }
  });
  return s;
}

// ---------------------------------------------------------------- nella pagina: disegno, valori, interruttori e ingressi
const nodeName = n => (n === '0' ? 'massa' : `«${esc(n)}»`);
const fA = x => fmtSI(Math.abs(x), 'A'), fW = x => fmtSI(Math.abs(x), 'W');
const fV = x => (Number.isFinite(x) ? fmtSI(x, 'V') : 'non definita');
const row = (k, v, x = '') => `<em><b>${k}</b> ${v}${x ? ` <i>${x}</i>` : ''}</em>`;

// tensione, corrente e potenza di un componente (calcolate, oppure le correnti indicate dal tutor)
function values(it, sim) {
  const pi = sim.pins.get(it.id);
  if (!pi) return '';
  const [a, b] = it.nodi, way = i => (Math.abs(i) < 1e-12 ? '' : i > 0 ? `da ${nodeName(a)} a ${nodeName(b)}` : `da ${nodeName(b)} a ${nodeName(a)}`);
  if (sim.mode === 'tutor') {
    const src = '<em class="cx-src">indicata dal tutor, non calcolata</em>';
    if (it.tipo === 'Q') return pi[0] == null ? '' : row('I<sub>C</sub>', fA(pi[0])) + row('I<sub>B</sub>', fA(pi[1] ?? 0)) + src;
    if (it.tipo === 'M') return pi[0] == null ? '' : row('I<sub>D</sub>', fA(pi[0])) + src;
    if (it.tipo === 'V') return pi[0] == null ? '' : row('I', fA(pi[0]), pi[0] <= 0 ? 'esce dal +' : 'entra nel +') + src;
    if (it.tipo === 'OP') return pi[2] == null ? '' : row('I uscita', fA(pi[2])) + src;
    if (it.tipo === 'C') return row('I', '0 A', 'in continua è un circuito aperto');
    if (pi[0] == null) return '<em class="cx-src">corrente non indicata dal tutor</em>';
    return row('I', fA(pi[0]), way(pi[0])) + src;
  }
  if (sim.mode !== 'calcolato') return '';
  const V = n => sim.V.get(n), P = it.nodi.reduce((s, n, k) => s + (V(n) || 0) * (pi[k] || 0), 0), vab = V(a) - V(b), i = pi[0];
  switch (it.tipo) {
    case 'R': return row('V', fV(vab)) + row('I', fA(i), way(i)) + row('P', fW(P), 'dissipata');
    case 'C': return row('V', fV(vab)) + row('I', '0 A', 'in continua è un circuito aperto') + row('E', fmtSI(0.5 * it.val * vab * vab, 'J'), '½CV²');
    case 'L': return row('I', fA(i), way(i)) + row('V', '0 V', 'in continua è un filo') + row('E', fmtSI(0.5 * it.val * i * i, 'J'), '½LI²');
    case 'V': return row('I', fA(i), i <= 0 ? 'esce dal +' : 'entra nel +') + row('P', fW(P), P <= 0 ? 'erogata' : 'assorbita');
    case 'I': return row('V', fV(V(b) - V(a)), `tra ${nodeName(b)} e ${nodeName(a)}`) + row('P', fW(P), P <= 0 ? 'erogata' : 'assorbita');
    case 'SW': return it._closed ? row('I', fA(i), way(i)) + row('V', '0 V') : row('V', fV(vab), 'ai capi') + row('I', '0 A');
    case 'OP': {
      const vo = V(it.nodi[2]), io = -pi[2];
      return row('V uscita', fV(vo)) + row('I uscita', fA(io), io >= 0 ? 'esce' : 'entra') + row('V+ = V−', fV(V(it.nodi[0])), 'cortocircuito virtuale');
    }
    default: return '';
  }
}

function info(it, L, sim, flows) {
  const spec = L.spec, lv = sim?.logic?.val, calc = flows && sim?.mode === 'calcolato';
  if (it.tipo === 'IN') {
    if (spec.kind === 'analogico') return `<b>Morsetto ${esc(it.id)}</b>${calc ? row('V', fV(sim.V.get(it.id)), 'rispetto a massa') : '<span>Morsetto del circuito</span>'}`;
    const v = lv?.get(it.id) ?? it.val;
    return `<b>Ingresso ${esc(it.id)} = ${v}</b><span>Tocca per portarlo a ${v ? 0 : 1}</span>`;
  }
  if (it.tipo === 'OUT') {
    if (spec.kind === 'analogico') return `<b>Nodo ${esc(it.id)}</b>${calc ? row('V', fV(sim.V.get(it.id)), 'rispetto a massa') : '<span>Punto da osservare</span>'}`;
    const v = lv?.get(it.id);
    return `<b>Uscita ${esc(it.id)} = ${v ?? '?'}</b><span>${v === undefined ? 'Non definita' : 'Si aggiorna quando cambi gli ingressi'}</span>`;
  }
  const t = TYPES[it.tipo], v = it.tipo === 'SW' && it._closed !== undefined ? (it._closed ? 'chiuso' : 'aperto') : valueText(it);
  let conn;
  if (t.gate || it.tipo === 'NOT') conn = `ingress${it.nodi.length > 2 ? 'i' : 'o'} ${it.nodi.slice(0, -1).map(nodeName).join(', ')} → uscita ${nodeName(it.nodi[it.nodi.length - 1])}`;
  else if (it.tipo === 'V') conn = `+ su ${nodeName(it.nodi[0])}, − su ${nodeName(it.nodi[1])}`;
  else if (it.tipo === 'I') conn = `corrente da ${nodeName(it.nodi[0])} verso ${nodeName(it.nodi[1])}`;
  else if (t.pins.length === 2 && !['D', 'LED'].includes(it.tipo)) conn = `tra ${nodeName(it.nodi[0])} e ${nodeName(it.nodi[1])}`;
  else conn = t.pins.map((p, i) => `${p} ${nodeName(it.nodi[i])}`).join(' · ');
  let vals = '';
  if (isLogic(it.tipo) && lv) vals = row('Ingressi', it.nodi.slice(0, -1).map(n => lv.get(n) ?? '?').join(', '), `→ uscita ${lv.get(it.nodi[it.nodi.length - 1]) ?? '?'}`);
  else if (flows && sim) vals = values(it, sim);
  if (it.tipo === 'SW') vals += '<em class="cx-src">tocca per aprirlo o chiuderlo</em>';
  return `<b>${esc(it.id)}</b><span>${t.nome}${v && !t.gate ? ' · ' + esc(v) : ''}</span>${vals}<small>${conn}</small>`;
}

function nodeInfo(n, sim, flows) {
  const lv = sim?.logic?.val;
  if (lv?.has(n.name)) return `<b>${nodeName(n.name)} = ${lv.get(n.name)}</b><span>Livello logico del filo</span>`;
  if (n.name === '0') return `<b>Massa</b>${row('V', '0 V', 'riferimento delle tensioni')}`;
  if (flows && sim?.mode === 'calcolato') return `<b>Nodo ${nodeName(n.name)}</b>${row('V', fV(sim.V.get(n.name)), 'rispetto a massa')}`;
  return `<b>Nodo ${nodeName(n.name)}</b><span>Tutti i fili di questo nodo sono evidenziati</span>`;
}

// la nota sotto lo schema: che cosa si sta vedendo e gli eventuali avvisi
function noteOf(spec, sim, flows) {
  const parts = [];
  let cls = '';
  if (sim.logic) {
    parts.push('Tocca gli ingressi per cambiarli: uscite e fili si aggiornano.');
    if (sim.logic.undef.length) { parts.push(`${sim.logic.undef.join(', ')}: uscita non definita (un ingresso scollegato o una retroazione).`); cls = 'warn'; }
    if (sim.logic.conflict.length) { parts.push(`${sim.logic.conflict.map(n => `«${esc(n)}»`).join(', ')}: comandato da più uscite.`); cls = 'warn'; }
  }
  if (flows) {
    if (sim.err) { parts.push(`Correnti non calcolate: ${esc(sim.err)}.`); cls = 'warn'; }
    else if (sim.mode === 'calcolato') {
      parts.push('Tensioni e correnti calcolate in continua (analisi nodale): tocca o passa su componenti e fili per leggerle.');
      if (sim.warn.length) { parts.push(...sim.warn.map(esc)); cls = 'warn'; }
    } else if (sim.mode === 'tutor') {
      parts.push(sim.moved ? `Con ${sim.moved.join(', ')} in questa posizione le correnti indicate dal tutor non valgono più: chiedigli come cambiano.`
        : sim.given ? 'Con diodi e transistor i versi delle correnti sono quelli indicati dal tutor, non calcolati.'
          : 'Con diodi e transistor le correnti non si calcolano, e il tutor non le ha indicate.');
      cls = cls || 'tutor';
    }
  }
  return parts.length ? `<div class="cx-note ${cls}">${parts.join(' ')}</div>` : '';
}

function ttHTML(tt, cur, open) {
  const head = tt.ins.map(n => `<th>${esc(n)}</th>`).join('') + '<th class="sep"></th>' + tt.outs.map(n => `<th>${esc(n)}</th>`).join('');
  const rows = tt.rows.map(r => `<tr${r.k === cur ? ' class="cur"' : ''}>${r.ins.map(v => `<td>${v}</td>`).join('')}<td class="sep"></td>`
    + `${r.outs.map(v => `<td class="o${v === 1 ? ' hi' : ''}">${v ?? '?'}</td>`).join('')}</tr>`).join('');
  return `<details class="cx-tt"${open ? ' open' : ''}><summary>Tabella di verità</summary><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></details>`;
}

// le animazioni si fermano quando lo schema non si vede (fuori schermo, laboratorio nascosto, scheda compatta)
const watch = typeof IntersectionObserver === 'function'
  ? new IntersectionObserver(es => es.forEach(e => e.target.classList.toggle('cx-off', !e.isIntersecting))) : null;

// "Simulazione flussi" del laboratorio dell'esame; fuori dagli esami (assistente) sempre attiva
const flowsFor = id => { const c = id && S.courses.find(x => x.id === id), f = c?.features?.circuiti; return !c || !!(f?.on && f.flussi !== false); };

export function mountSchematic(host, L, { flows = true, side = null } = {}) {
  host.innerHTML = svgOf(L) + '<div class="cx-tip" hidden></div>';
  const svg = host.querySelector('svg'), tip = host.querySelector('.cx-tip'), spec = L.spec;
  const byId = new Map(L.items.map(it => [it.uid, it])), q = id => svg.querySelector(`.cx-c[data-id="${CSS.escape(id)}"]`);
  const st = { sw: Object.create(null), ins: Object.create(null) }, tt = spec.kind !== 'analogico' ? truthTable(spec) : null;
  const extra = document.createElement('div');
  extra.className = 'cx-extra';
  if (side) side.insertBefore(extra, side.querySelector(':scope > .viz-bar'));
  watch?.observe(svg);
  let sim = null, sel = null;
  const place = el => {
    const h = host.getBoundingClientRect(), r = el.getBoundingClientRect();
    tip.hidden = false;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let x = r.left - h.left + r.width / 2 - tw / 2, y = r.top - h.top - th - 8;
    if (y < 4) y = r.bottom - h.top + 8;
    tip.style.left = Math.max(4, Math.min(h.width - tw - 4, x)) + 'px';
    tip.style.top = Math.max(4, y) + 'px';
  };
  const show = g => { const it = g && byId.get(g.dataset.id); if (!it) return; tip.innerHTML = info(it, L, sim, flows); place(g); };
  const clearNet = () => svg.querySelectorAll('.cx-w.nhl').forEach(x => x.classList.remove('nhl'));
  const showNet = w => {
    const n = L.nets[+w.dataset.n];
    clearNet();
    svg.querySelectorAll(`.cx-w[data-n="${n.k}"]`).forEach(x => x.classList.add('nhl'));
    tip.innerHTML = nodeInfo(n, sim, flows); place(w);
  };
  function paint() {
    const lv = sim.logic?.val;
    for (const it of L.items) {
      if (it.tipo === 'SW') {
        const closed = swClosed(it, st), g = q(it.uid)?.querySelector(':scope > g');
        it._closed = closed;
        if (g && g.dataset.closed !== String(closed)) { g.innerHTML = symbol({ ...it, opts: { ...it.opts, chiuso: closed } }, spec).d; g.dataset.closed = closed; }
        const lab = svg.querySelector(`.cx-lab[data-for="${CSS.escape(it.uid)}"] .cx-v`);
        if (lab) lab.textContent = closed ? 'chiuso' : 'aperto';
      } else if (spec.kind !== 'analogico' && it.tipo === 'IN') {
        const v = lv?.get(it.id) ?? it.val, g = q(it.uid);
        g.querySelector('.cx-st').textContent = v;
        g.querySelector('.cx-in')?.classList.toggle('on', v === 1);
      } else if (spec.kind !== 'analogico' && it.tipo === 'OUT') {
        const v = lv?.get(it.id), lamp = q(it.uid)?.querySelector('.cx-lamp');
        lamp?.classList.toggle('on', v === 1); lamp?.classList.toggle('unk', v === undefined);
      } else if (it.tipo === 'LED') {
        const i = sim.pins.get(it.id)?.[0];
        q(it.uid)?.querySelector('.cx-led')?.classList.toggle('on', flows && i != null && i > 1e-4);
      }
    }
    svg.querySelectorAll('.cx-w').forEach(w => { const v = lv?.get(L.nets[+w.dataset.n].name); w.classList.toggle('cx-hi', v === 1); w.classList.toggle('cx-lo', v === 0); });
    svg.querySelector('.cx-flows').innerHTML = flows && !sim.err ? flowSVG(L, wireFlows(L, sim)) : '';
    const open = extra.querySelector('.cx-tt')?.open;
    extra.innerHTML = noteOf(spec, sim, flows) + (tt ? ttHTML(tt, tt.ins.reduce((a, n) => a * 2 + (lv?.get(n) ?? 0), 0), open) : '');
    if (sel) show(q(sel));
  }
  // dopo ogni calcolo lo stato va anche alla vista 3D (LED, interruttori, ingressi)
  const run = () => { sim = simulate(spec, st); paint(); host.dispatchEvent(new CustomEvent('ls:circsim', { bubbles: true, detail: { sim, st } })); };
  svg.addEventListener('pointerover', e => {
    const g = e.target.closest('.cx-c');
    if (g) return show(g);
    const w = e.target.closest('.cx-wh');
    if (w) showNet(w);
  });
  svg.addEventListener('pointerout', e => {
    const t = e.target.closest('.cx-c, .cx-wh');
    if (!t || t.contains(e.relatedTarget)) return;
    if (t.classList.contains('cx-wh')) clearNet();
    if (sel) show(q(sel)); else tip.hidden = true;
  });
  const ctl = {
    svg, L, state: st,
    get sim() { return sim; },
    select(id) {
      sel = id && byId.has(id) ? id : null;
      svg.querySelectorAll('.cx-c.sel').forEach(g => g.classList.remove('sel'));
      if (!sel) { tip.hidden = true; return; }
      const g = q(sel);
      g.classList.add('sel'); show(g);
    },
    setFlows(v) { flows = !!v; paint(); },
    destroy() { watch?.unobserve(svg); },
    // interruttori e ingressi delle reti logiche si toccano per cambiarli (qui o nella vista 3D)
    toggle(id) {
      const it = byId.get(id);
      if (it?.tipo === 'SW') st.sw[it.id] = !swClosed(it, st);
      else if (it?.tipo === 'IN' && spec.kind !== 'analogico') st.ins[it.id] = (sim.logic?.val.get(it.id) ?? it.val) ? 0 : 1;
      else return false;
      run(); show(q(id));
      return true;
    },
  };
  svg.addEventListener('click', e => {
    const g = e.target.closest('.cx-c');
    if (g && ctl.toggle(g.dataset.id)) return;
    // un filo toccato (sul telefono): resta la tensione del suo nodo, fino al tocco successivo
    const w = !g && e.target.closest('.cx-wh');
    if (w) { ctl.select(null); showNet(w); return; }
    clearNet();
    ctl.select(g && g.dataset.id !== sel ? g.dataset.id : null);
    host.dispatchEvent(new CustomEvent('ls:circsel', { bubbles: true, detail: { id: sel } }));
  });
  run();
  return ctl;
}

// Scarica e Salva: un file .circuito.svg (immagine dello schema con dentro la descrizione, che si riapre nel laboratorio)
const exportOf = (L, code) => async () => ({ blob: new Blob([svgOf(L, { standalone: true, meta: code })], { type: 'image/svg+xml' }), ext: code ? 'circuito.svg' : 'svg' });
export const isCircuitFile = m => /\.circuito\.svg$/i.test(m?.filename || '');
export function circuitFile(code) {
  const text = typeof code === 'string' ? code : JSON.stringify(code, null, 1);
  return new Blob([svgOf(layout(parseCircuit(text)), { standalone: true, meta: text })], { type: 'image/svg+xml' });
}
// dal file salvato alla descrizione del circuito
export function readCircuitFile(svgText) {
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  const meta = doc.getElementById('ls-circuito')?.textContent;
  if (!meta) throw new Error('questo file non contiene la descrizione di un circuito');
  return { code: meta, spec: parseCircuit(meta) };
}

// un circuito dentro un messaggio della chat (il riquadro lo prepara visual.hydrate)
export function drawCircuit(box, code, o = {}) {
  const spec = parseCircuit(code), L = layout(spec), base = keyOf(code);
  // lo stesso circuito ripetuto più avanti nella chat resta una scheda a sé (frecce e selezione nel laboratorio)
  const same = [...(box.closest('.msgs') || document).querySelectorAll('figure.circ')].filter(f => f !== box && f._circ?.base === base).length;
  const key = `${base}.${same}`;
  box.dataset.key = key;
  box._circ = { key, base, spec, code };
  box._title = spec.titolo;
  box._export = exportOf(L, code);
  box.querySelector('.circ-head').innerHTML = `<i class="circ-ic">${I.circuit}</i><span class="circ-t"><b>${esc(spec.titolo)}</b><small>${esc(summary(spec))}</small></span>`
    + `<span class="circ-go">Nel laboratorio ${I.right}</span>`;
  const draw = box.querySelector('.circ-draw');
  // il disegno arriva un attimo dopo la chat: se eri in fondo alla conversazione, ci resti
  const msgs = box.closest('.msgs'), atEnd = msgs && msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 60;
  draw.style.setProperty('--cw', L.width + 'px');
  box._view = mountSchematic(draw, L, { flows: flowsFor(o.courseId), side: box });
  // la vista 3D sotto lo schema (quando il laboratorio non è a schermo: finestra stretta, PDF accanto, telefono)
  box.addEventListener('ls:circsim', e => box._v3?.update(e.detail.sim, e.detail.st));
  box.addEventListener('ls:circsel', e => box._v3?.select(e.detail.id));
  setChat3D(box, view3dFor(o.courseId));
  if (atEnd) msgs.scrollTop = msgs.scrollHeight;
  box.dispatchEvent(new CustomEvent('ls:circuit', { bubbles: true }));
}

const view3dFor = id => { const c = id && S.courses.find(x => x.id === id), f = c?.features?.circuiti; return !!(f?.on && f.vista3d !== false); };
// il pulsante «Vista 3D» sotto un circuito della chat: c'è finché l'esame ha il laboratorio acceso con la vista 3D
// (lab.js lo aggiorna quando accendi o spegni dal pannello del tutor; spegnendo, la vista aperta si chiude)
export function setChat3D(box, on) {
  const btn = box.querySelector('[data-c3d]');
  if (on && !btn) {
    box.querySelector('.viz-bar')?.insertAdjacentHTML('beforeend', `<button type="button" class="btn ghost sm" data-c3d>${I.cube} Vista 3D</button>`);
    box.querySelector('[data-c3d]')?.addEventListener('click', e => toggle3D(box, e.currentTarget));
  } else if (!on && btn) {
    if (box._v3) toggle3D(box, btn);
    btn.remove();
  }
}
// nella chat una sola vista 3D aperta alla volta (ognuna usa la scheda grafica)
let open3D = null;
// Aperta la vista 3D, schema e scheda si dividono un riquadro uno sopra l'altro, con la maniglia in mezzo e un pulsante
// a scatti per ciascuno (accanto al titolo per lo schema, tra i pulsanti della scheda per il 3D): vedi split.js
function closeDuo(box) {
  const duo = box.querySelector(':scope > .circ-duo'), draw = duo?.querySelector(':scope > .circ-draw');
  if (duo) { if (draw) duo.before(draw); duo.remove(); }
  box.querySelector('.circ-3d')?.remove();
  box.querySelector('.circ-head [data-lab-size]')?.remove();
}
async function toggle3D(box, btn) {
  if (box._v3) {
    box._v3.dispose(); box._v3 = null;
    closeDuo(box);
    btn.innerHTML = `${I.cube} Vista 3D`;
    if (open3D === box) open3D = null;
    return;
  }
  if (open3D && open3D !== box && open3D._v3) toggle3D(open3D, open3D.querySelector('[data-c3d]'));
  btn.disabled = true;
  try {
    const m3 = await import('./circuit3d.js');
    const draw = box.querySelector('.circ-draw'), duo = document.createElement('div'), wrap = document.createElement('div'), v2 = box._view;
    duo.className = 'circ-duo';
    wrap.className = 'circ-3d';
    draw.before(duo);
    duo.append(draw);
    duo.insertAdjacentHTML('beforeend', splitHTML());
    duo.append(wrap);
    box.querySelector('.circ-head')?.insertAdjacentHTML('beforeend', sizeBtnHTML('2d'));
    applySplit(duo);   // le misure scelte, prima di creare la scheda (che nasce già della misura giusta)
    box._v3 = m3.createViewer(wrap, { onPick: id => { v2.select(id); box._v3?.select(id); }, onToggle: id => v2.toggle(id) });
    wrap.querySelector('.c3-ui')?.insertAdjacentHTML('afterbegin', sizeBtnHTML('3d', ''));
    applySplit(duo);
    box._v3.show(box._circ.spec, v2.L, v2.sim, v2.state);
    open3D = box;
    btn.innerHTML = `${I.x} Chiudi la vista 3D`;
    duo.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } catch (err) {
    console.error(err);
    box._v3?.dispose?.(); box._v3 = null;
    closeDuo(box);
  } finally { btn.disabled = false; }
}

// il circuito nel laboratorio del tutor
export function renderStage(host, spec, o = {}) {
  const L = layout(spec);
  host.innerHTML = `<div class="circ-stage"><div class="lab-cap"><b>${esc(spec.titolo)}</b><small>${esc(summary(spec))}</small></div><div class="circ-fit"></div></div>`;
  const stage = host.firstChild, fit = host.querySelector('.circ-fit');
  const view = mountSchematic(fit, L, { flows: o.flows ?? true, side: stage });
  view.svg.style.maxWidth = Math.round(L.width * 2) + 'px';
  view.svg.style.maxHeight = Math.round(L.height * 2) + 'px';
  return { title: spec.titolo, export: exportOf(L, o.code), view, L };
}

// per le dispense in PDF: lo schema vettoriale, chiaro su fondo bianco
export async function printCircuit(code) {
  const spec = parseCircuit(code), L = layout(spec), svg = svgOf(L, { standalone: true });
  const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(new Blob([svg], { type: 'image/svg+xml' })); });
  return `<figure class="svg"><img alt="${esc(spec.titolo)}" src="${url}" style="width:${Math.round(Math.min(84, Math.max(34, L.width / 7)))}%;aspect-ratio:${L.width}/${L.height}"><figcaption>${esc(spec.titolo)}</figcaption></figure>`;
}

// ---------------------------------------------------------------- esempi pronti (provare il laboratorio senza chiedere all'AI)
export const EXAMPLES = {
  partitore: {
    titolo: 'Partitore di tensione',
    componenti: [
      { id: 'V1', tipo: 'V', valore: '12 V', nodi: ['in', '0'], pos: [0, 1] },
      { id: 'S1', tipo: 'SW', chiuso: true, nodi: ['in', 's'], pos: [1, 0] },
      { id: 'R1', tipo: 'R', valore: '10k', nodi: ['s', 'out'], pos: [2, 0] },
      { id: 'R2', tipo: 'R', valore: '4,7k', nodi: ['out', '0'], pos: [3, 1] },
    ],
    uscite: ['out'],
  },
  transistor: {
    titolo: 'Transistor come interruttore',
    componenti: [
      { id: 'V2', tipo: 'V', valore: '5 V', nodi: ['in', '0'], pos: [0, 2] },
      { id: 'RB', tipo: 'R', valore: '10k', nodi: ['in', 'b'], pos: [1, 2] },
      { id: 'Q1', tipo: 'Q', modello: 'npn', valore: 'BC547', nodi: ['c', 'b', '0'], pos: [2, 2] },
      { id: 'D1', tipo: 'LED', colore: 'rosso', nodi: ['a', 'c'], pos: [2, 1], rot: 90 },
      { id: 'RC', tipo: 'R', valore: '330', nodi: ['vcc', 'a'], pos: [2, 0], rot: 90 },
      { id: 'V1', tipo: 'V', valore: '9 V', nodi: ['vcc', '0'], pos: [3, 1] },
    ],
    correnti: { V1: '20,6 mA', RC: '20,6 mA', D1: '20,6 mA', V2: '0,43 mA', RB: '0,43 mA', Q1: { C: '20,6 mA', B: '0,43 mA' } },
  },
  logica: {
    titolo: 'Rete logica: Y = (A AND B) OR (NOT C)',
    componenti: [
      { id: 'U1', tipo: 'AND', nodi: ['A', 'B', 'n1'] },
      { id: 'U2', tipo: 'NOT', nodi: ['C', 'n2'] },
      { id: 'U3', tipo: 'OR', nodi: ['n1', 'n2', 'Y'] },
    ],
    ingressi: { A: 1, B: 1, C: 0 },
    uscite: ['Y'],
  },
};
export const EXAMPLE_NAMES = { partitore: 'Partitore di tensione', transistor: 'Transistor come interruttore', logica: 'Porta logica' };

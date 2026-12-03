// ============ MOLECOLE: LETTURA, CONTROLLI E CALCOLI (Laboratorio molecole) ============
// L'AI non disegna e non scrive coordinate: nel blocco ```molecola mette SOLO un JSON con gli atomi (elemento, carica
// formale, doppietti liberi), i legami e il tipo. Qui:
// - la descrizione viene letta e controllata campo per campo (niente eval: solo JSON.parse);
// - la struttura viene controllata con le regole della chimica: carica formale di ogni atomo, regola dell'ottetto
//   (espanso dal 3° periodo, incompleto per B, Be e Al), valenze, carica totale, tipo e formula. Se qualcosa non torna
//   c'è un errore che dice cosa e dove, e la molecola non si disegna;
// - si calcolano massa molare, composizione, elettroni di valenza, VSEPR e ibridazione, anelli aromatici (Hückel),
//   formule limite di risonanza, numeri di ossidazione, tipo dei legami, stereocentri (regole CIP).
// Le coordinate 2D e 3D, gli angoli, la polarità e i reticoli li calcola molgeom.js. Nessuna dipendenza dalla pagina.
import { elemento, elettroniValenza, ELEMENTI } from './elements.js';

export const MAX_ATOMI = 150;
export class MolError extends Error { }

// ---------------------------------------------------------------- piccoli aiuti
const MENO = '−';
export const fmtCarica = q => (q > 0 ? `+${q}` : q < 0 ? `${MENO}${-q}` : '0');
export const fmtNum = (x, d) => x.toFixed(d).replace('.', ',').replace('-', MENO);
const plur = (n, s, p) => `${n} ${n === 1 ? s : p}`;
const nomeAtomo = a => `${a.id} (${a.e.nome.toLowerCase()})`;
// «lo zolfo», «l'arsenico», «il fosforo»
export const articolo = nome => {
  const n = nome.toLowerCase();
  return /^[aeiou]/.test(n) ? `l'${n}` : /^(z|s[^aeiou]|gn|ps|x)/.test(n) ? `lo ${n}` : `il ${n}`;
};
const elenco = xs => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);

// una carica scritta in qualsiasi modo: 1, -1, "+1", "−2", "2-", "+"; null se manca, NaN se non si capisce
function caricaDi(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isInteger(v) ? v : NaN;
  const s = String(v).trim().replace(/[−–]/g, '-').replace(/\s+/g, '');
  if (/^[+-]?\d+$/.test(s)) return parseInt(s, 10);
  const m = s.match(/^(\d*)([+-])$/);
  if (m) return (m[2] === '-' ? -1 : 1) * (m[1] ? parseInt(m[1], 10) : 1);
  return NaN;
}
function interoNonNeg(v, cosa) {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).trim());
  if (!Number.isInteger(n) || n < 0 || n > 8) throw new MolError(`${cosa} devono essere un numero intero tra 0 e 8`);
  return n;
}
const C1 = { kind: 'cov', order: 1, ar: false }, C2 = { kind: 'cov', order: 2, ar: false }, C3 = { kind: 'cov', order: 3, ar: false };
const AR = { kind: 'cov', order: 1, ar: true }, ION = { kind: 'ion', order: 0, ar: false }, HB = { kind: 'hb', order: 0, ar: false };
function tipoLegame(t) {
  if (t == null || t === '') return C1;
  if (typeof t === 'number') return t === 1 ? C1 : t === 2 ? C2 : t === 3 ? C3 : t === 1.5 ? AR : null;
  const tipi = {
    1: C1, singolo: C1, semplice: C1, single: C1, 2: C2, doppio: C2, double: C2, 3: C3, triplo: C3, triple: C3,
    aromatico: AR, aromatic: AR, ar: AR, '1.5': AR, '1,5': AR, ionico: ION, ionic: ION,
    idrogeno: HB, 'a idrogeno': HB, 'legame a idrogeno': HB, hydrogen: HB, h: HB,
  }, k = String(t).trim().toLowerCase();
  return Object.hasOwn(tipi, k) ? tipi[k] : null;   // «constructor» o «tostring» non sono tipi di legame
}
function tipoMolecola(t) {
  if (t == null || t === '') return null;
  const s = String(t).trim().toLowerCase();
  if (['molecola', 'molecule', 'molecolare'].includes(s)) return 'molecola';
  if (['ione', 'ion', 'ione poliatomico', 'catione', 'anione'].includes(s)) return 'ione';
  if (['composto ionico', 'composto', 'ionico', 'sale', 'ionic', 'ionic compound', 'reticolo'].includes(s)) return 'composto ionico';
  throw new MolError(`«tipo» deve essere "molecola", "ione" o "composto ionico" (non «${String(t).slice(0, 24)}»)`);
}

// ---------------------------------------------------------------- formule: lettura, Hill, scrittura bella
const SUB = '₀₁₂₃₄₅₆₇₈₉', SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
// "H2SO4", "Ca(OH)2", "NH4^+", "SO4^2-", "SO4 2-", "SO₄²⁻", "[Fe(CN)6]3-", "CuSO4·5H2O" → le letture possibili
// (con "SO42-" non si sa se 42 è un indice o 4 più la carica: si provano tutte e due), ognuna {conteggi, carica}
const normFormula = text => String(text ?? '').trim()
  .replace(/[₀-₉]/g, c => String(SUB.indexOf(c)))
  .replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹]*)([⁺⁻])/g, (_, d, g) => '^' + [...d].map(c => SUP.indexOf(c)).join('') + (g === '⁺' ? '+' : '-'))
  .replace(/[−–]/g, '-').replace(/[·•∙*]/g, '.').replace(/\s+\./g, '.').replace(/\.\s+/g, '.');
// corpo e carica: con "^" o uno spazio la carica è chiara; "SO42-" invece si può leggere in due modi
function separaCarica(s) {
  const q = (d, g) => (g === '-' ? -1 : 1) * (d ? +d : 1);
  let m = s.match(/^(.*?)\s*\^\s*\(?(\d*)\s*([+-])\)?$/);
  if (m) return [[m[1], q(m[2], m[3])]];
  if ((m = s.match(/^(.*?)\s*\^\s*([+-])(\d*)$/))) return [[m[1], q(m[3], m[2])]];
  if ((m = s.match(/^(.*\S)\s+(\d*)([+-])$/))) return [[m[1], q(m[2], m[3])]];
  if ((m = s.match(/^(.*[\])}])(\d*)([+-])$/))) return [[m[1], q(m[2], m[3])]];
  if ((m = s.match(/^(.*?)(\d*)([+-])$/))) {
    const out = [[m[1] + m[2], q('', m[3])]];
    if (m[2]) out.push([m[1] + m[2].slice(0, -1), q(m[2].slice(-1), m[3])]);
    return out;
  }
  return [[s, null]];
}
export function leggiFormula(text) {
  const s = normFormula(text);
  if (!s) return [];
  const out = [];
  for (const [body, q] of separaCarica(s)) {
    const c = corpoFormula(body);
    if (c && !out.some(o => o.carica === q && sameCounts(o.conteggi, c))) out.push({ conteggi: c, carica: q });
  }
  return out;
}
function corpoFormula(body) {
  const parts = body.split('.').filter(Boolean), tot = new Map();
  if (!parts.length) return null;
  for (let p of parts) {
    let mult = 1;
    const lead = p.match(/^(\d+)(?=[A-Z([])/);
    if (lead) { mult = +lead[1]; p = p.slice(lead[1].length); }
    let i = 0;
    const group = () => {
      const c = new Map();
      while (i < p.length) {
        const ch = p[i];
        if (ch === '(' || ch === '[' || ch === '{') {
          i++;
          const inner = group();
          if (inner == null || !')]}'.includes(p[i] || '')) return null;
          i++;
          const n = num();
          inner.forEach((v, k) => c.set(k, (c.get(k) || 0) + v * n));
        } else if (ch === ')' || ch === ']' || ch === '}') return c;
        else if (/[A-Z]/.test(ch)) {
          let sym = ch; i++;
          if (/[a-z]/.test(p[i] || '')) sym += p[i++];
          if (!elemento(sym) || elemento(sym).s !== sym) return null;
          const n = num();
          c.set(sym, (c.get(sym) || 0) + n);
        } else return null;
      }
      return c;
    };
    const num = () => { let d = ''; while (/\d/.test(p[i] || '')) d += p[i++]; return d ? +d : 1; };
    const c = group();
    if (!c || i < p.length) return null;
    c.forEach((v, k) => tot.set(k, (tot.get(k) || 0) + v * mult));
  }
  return tot.size ? tot : null;
}
function sameCounts(a, b) {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) if (b.get(k) !== v) return false;
  return true;
}
// formula di Hill: C, poi H, poi gli altri in ordine alfabetico (senza carbonio: tutti in ordine alfabetico)
export function hill(counts) {
  const keys = [...counts.keys()];
  const order = counts.has('C') ? ['C', ...(counts.has('H') ? ['H'] : []), ...keys.filter(k => k !== 'C' && k !== 'H').sort()] : keys.sort();
  return order.map(k => k + (counts.get(k) > 1 ? counts.get(k) : '')).join('');
}
// "SO4^2-" → "SO₄²⁻", "NH4+" → "NH₄⁺" (testo per il titolo e la scheda)
export function formulaBella(text, carica = null) {
  const s = normFormula(text);
  if (!s) return '';
  const opts = separaCarica(s);
  const [corpo, q] = opts.find(([, x]) => carica != null && x === carica) || opts.find(([, x]) => x == null && !carica) || opts[0];
  const qq = q ?? carica ?? 0;
  const sup = qq ? (Math.abs(qq) > 1 ? [...String(Math.abs(qq))].map(c => SUP[+c]).join('') : '') + (qq < 0 ? '⁻' : '⁺') : '';
  return corpo.replace(/\./g, '·').replace(/(^|·)(\d+)/g, (_, a, d) => a + d + ' ')
    .replace(/([A-Za-z)\]}])(\d+)/g, (_, a, d) => a + [...d].map(c => SUB[+c]).join('')) + sup;
}

// ---------------------------------------------------------------- lettura del JSON
export function leggiMolecola(code) {
  let s = code;
  if (typeof code === 'string') {
    try { s = JSON.parse(code); } catch {
      // tolleranza: commenti e virgole finali che a volte compaiono nei JSON scritti a mano
      const fixed = code.replace(/\/\/[^\n"]*$/gm, '').replace(/,\s*([}\]])/g, '$1');
      try { s = JSON.parse(fixed); } catch { throw new MolError('la descrizione della molecola non è un JSON valido'); }
    }
  }
  if (!s || typeof s !== 'object' || Array.isArray(s)) throw new MolError('la molecola deve essere un oggetto JSON con l\'elenco «atomi»');
  const lista = s.atomi ?? s.atoms;
  if (!Array.isArray(lista) || !lista.length) throw new MolError('manca l\'elenco «atomi»');
  if (lista.length > MAX_ATOMI) throw new MolError(`troppi atomi (${lista.length}): al massimo ${MAX_ATOMI}`);
  const atoms = [], byId = new Map(), hs = [];
  lista.forEach((o, n) => {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new MolError(`l'atomo n. ${n + 1} deve essere un oggetto, per esempio {"id": "O1", "el": "O"}`);
    const id = o.id == null ? '' : String(o.id).trim().slice(0, 16);
    if (!id) throw new MolError(`all'atomo n. ${n + 1} manca «id»`);
    if (byId.has(id)) throw new MolError(`l'id «${id}» è usato da due atomi`);
    const sym = o.el ?? o.elemento ?? o.simbolo ?? o.element;
    const e = elemento(sym);
    if (!e) throw new MolError(sym == null || sym === '' ? `all'atomo «${id}» manca l'elemento («el»)` : `«${String(sym).slice(0, 8)}» (atomo «${id}») non è il simbolo di un elemento`);
    const fc = caricaDi(o.carica ?? o.carica_formale ?? o.cf);
    if (Number.isNaN(fc)) throw new MolError(`la carica di «${id}» non è un numero intero`);
    const a = {
      i: atoms.length, id, e, fc, lp: interoNonNeg(o.doppietti ?? o.doppietti_liberi ?? o.lp, `i doppietti di «${id}»`),
      U: interoNonNeg(o.spaiati ?? o.elettroni_spaiati, `gli elettroni spaiati di «${id}»`) ?? 0, implicito: false,
    };
    const h = interoNonNeg(o.h ?? o.idrogeni, `gli idrogeni («h») di «${id}»`) ?? 0;
    if (h > 4) throw new MolError(`«${id}» non può avere ${h} idrogeni`);
    atoms.push(a); byId.set(id, a);
    if (h) hs.push([a, h]);
  });
  const bl = s.legami ?? s.bonds ?? [];
  if (!Array.isArray(bl)) throw new MolError('«legami» deve essere un elenco, per esempio [["O", "H1"], ["O", "H2"]]');
  const bonds = [], seen = new Set();
  const addBond = (A, B, t, n) => {
    if (A === B) throw new MolError(`il legame n. ${n} collega «${A.id}» con se stesso`);
    const key = A.i < B.i ? `${A.i}-${B.i}` : `${B.i}-${A.i}`;
    if (seen.has(key)) throw new MolError(`il legame tra «${A.id}» e «${B.id}» è scritto due volte`);
    seen.add(key);
    bonds.push({ i: bonds.length, a: A.i, b: B.i, kind: t.kind, order: t.order, ar: t.ar, order0: t.order });
  };
  bl.forEach((o, k) => {
    let a, b, t;
    if (Array.isArray(o)) [a, b, t] = o;
    else if (o && typeof o === 'object') { a = o.da ?? o.a1 ?? o.atomi?.[0]; b = o.a ?? o.a2 ?? o.atomi?.[1]; t = o.tipo ?? o.ordine; }
    else throw new MolError(`il legame n. ${k + 1} va scritto come ["A", "B"] oppure ["A", "B", 2]`);
    const A = byId.get(String(a ?? '').trim()), B = byId.get(String(b ?? '').trim());
    if (!A || !B) throw new MolError(`il legame n. ${k + 1} (${a ?? '?'}–${b ?? '?'}) collega un atomo che non c'è`);
    const tipo = tipoLegame(t);
    if (!tipo) throw new MolError(`tipo di legame sconosciuto: «${String(t).slice(0, 20)}» (usa 1, 2, 3, "aromatico", "ionico" o "idrogeno")`);
    addBond(A, B, tipo, k + 1);
  });
  // "h": 3 su un atomo = tre idrogeni legati a lui (scorciatoia per l'organica)
  for (const [A, h] of hs) {
    for (let k = 1; k <= h; k++) {
      let id = `${A.id}H${h > 1 ? k : ''}`;
      while (byId.has(id)) id += "'";
      const H = { i: atoms.length, id, e: elemento('H'), fc: 0, lp: 0, U: 0, implicito: true };
      atoms.push(H); byId.set(id, H);
      addBond(A, H, C1, bonds.length + 1);
    }
  }
  if (atoms.length > MAX_ATOMI) throw new MolError(`troppi atomi (${atoms.length}, idrogeni compresi): al massimo ${MAX_ATOMI}`);
  const carica = caricaDi(s.carica ?? s.charge);
  if (Number.isNaN(carica)) throw new MolError('«carica» deve essere un numero intero (per esempio -1)');
  const stereo = {};
  const st = s.stereo;
  if (st != null) {
    if (typeof st !== 'object' || Array.isArray(st)) throw new MolError('«stereo» deve essere un oggetto, per esempio {"C2": "R"}');
    for (const [k, v] of Object.entries(st)) {
      const val = String(v).trim().toUpperCase();
      const dbl = k.split('=').map(x => x.trim());
      if (dbl.length === 2) {
        if (!byId.has(dbl[0]) || !byId.has(dbl[1])) throw new MolError(`in «stereo» il doppio legame «${k}» usa un atomo che non c'è`);
        const ez = { E: 'E', Z: 'Z', TRANS: 'E', CIS: 'Z' }[val];
        if (!ez) throw new MolError(`in «stereo» il doppio legame «${k}» deve essere "E" o "Z"`);
        stereo[`${byId.get(dbl[0]).i}=${byId.get(dbl[1]).i}`] = ez;
      } else {
        if (!byId.has(k)) throw new MolError(`in «stereo» l'atomo «${k}» non c'è`);
        if (val !== 'R' && val !== 'S') throw new MolError(`in «stereo» l'atomo «${k}» deve essere "R" o "S"`);
        stereo[byId.get(k).i] = val;
      }
    }
  }
  const txt = (v, n) => (v == null ? '' : String(v).trim().slice(0, n));
  return {
    nome: txt(s.nome ?? s.name, 90), iupac: txt(s.iupac, 120), formula: txt(s.formula, 40), tipo: tipoMolecola(s.tipo),
    carica, stereo, reticolo: txt(s.reticolo, 30).toLowerCase(), nota: txt(s.nota, 240), atoms, bonds,
  };
}

// ---------------------------------------------------------------- analisi completa
const err = (an, testo, atomi = []) => an.problemi.push({ livello: 'errore', testo, atomi });
const nota = (an, testo, atomi = []) => an.problemi.push({ livello: 'nota', testo, atomi });

// code: il testo del blocco (o l'oggetto già letto). Lancia MolError solo se la descrizione non si legge;
// i problemi di chimica finiscono in an.problemi (livello "errore": non si disegna; "nota": si disegna e si avvisa)
export function analizza(code) {
  const spec = typeof code === 'object' && code?.atoms ? code : leggiMolecola(code);
  const atoms = spec.atoms.map(a => ({ ...a, cov: [] })), bonds = spec.bonds.map(b => ({ ...b }));
  const an = { spec, atoms, bonds, problemi: [] };
  for (const b of bonds) {
    if (b.kind !== 'cov') continue;
    atoms[b.a].cov.push({ j: b.b, b });
    atoms[b.b].cov.push({ j: b.a, b });
  }
  if (!kekule(an)) return fine(an);
  elettroni(an);
  ottetto(an);
  componenti(an);
  cariche(an);
  formula(an);
  an.anelli = anelli(an);
  aromatici(an);
  legamiIdrogenoIonici(an);
  if (!an.problemi.some(p => p.livello === 'errore')) {
    risonanza(an);
    vsepr(an);
    ossidazione(an);
    classiLegami(an);
    stereocentri(an);
  }
  massa(an);
  return fine(an);
}
function fine(an) {
  an.errori = an.problemi.filter(p => p.livello === 'errore');
  an.note = an.problemi.filter(p => p.livello === 'nota');
  an.ok = an.errori.length === 0;
  return an;
}

// ---- anelli aromatici scritti come "aromatico": si sceglie una struttura di Kekulé (singoli e doppi alterni)
function kekule(an) {
  const { atoms, bonds } = an;
  const arB = bonds.filter(b => b.kind === 'cov' && b.ar);
  if (!arB.length) return true;
  const need = new Map();
  for (const a of atoms) {
    const mine = a.cov.filter(x => x.b.ar);
    if (!mine.length) continue;
    const altri = a.cov.filter(x => !x.b.ar).reduce((s, x) => s + x.b.order, 0);
    const e = elettroniValenza(a.e) - (a.fc ?? 0) - a.U - altri - mine.length;
    const n = a.lp != null ? e - 2 * a.lp : e < 0 ? -1 : e % 2;
    if (n !== 0 && n !== 1) {
      err(an, `${nomeAtomo(a)} non può stare in un anello aromatico così: con ${plur(a.cov.length, 'legame', 'legami')}${a.lp != null ? ` e ${plur(a.lp, 'doppietto', 'doppietti')}` : ''} gli elettroni non tornano`, [a.id]);
      return false;
    }
    need.set(a.i, n);
  }
  const cand = new Map([...need].filter(([, n]) => n === 1).map(([i]) => [i, atoms[i].cov.filter(x => x.b.ar && need.get(x.j) === 1)]));
  const match = new Map();
  let steps = 0;
  const solve = () => {
    if (++steps > 20000) return false;
    let best = null, opts = null;
    for (const [i, o] of cand) {
      if (match.has(i)) continue;
      const free = o.filter(x => !match.has(x.j));
      if (!free.length) return false;
      if (best == null || free.length < opts.length) { best = i; opts = free; }
    }
    if (best == null) return true;
    for (const x of opts) {
      match.set(best, x); match.set(x.j, { j: best, b: x.b });
      if (solve()) return true;
      match.delete(best); match.delete(x.j);
    }
    return false;
  };
  if (!solve()) {
    err(an, 'gli anelli aromatici non si possono scrivere con legami singoli e doppi alterni: controlla gli idrogeni e le cariche degli atomi dell\'anello',
      [...need.keys()].map(i => atoms[i].id));
    return false;
  }
  for (const b of arB) b.order = 1;
  for (const [, x] of match) x.b.order = 2;
  return true;
}

// ---- elettroni di ogni atomo: carica formale = elettroni di valenza − elettroni dei doppietti − spaiati − legami
function elettroni(an) {
  for (const a of an.atoms) {
    const V = elettroniValenza(a.e), B = a.cov.reduce((s, x) => s + x.b.order, 0), U = a.U;
    a.V = V; a.B = B; a.sigma = a.cov.length;
    if (a.e.s === 'H' && a.sigma > 1) {
      err(an, `${nomeAtomo(a)} forma ${a.sigma} legami: l'idrogeno ne forma uno solo`, [a.id]);
      a.lp = a.lp ?? 0; a.fc = a.fc ?? 0; a.bad = true; a.n = 2 * a.lp + U + 2 * B;
      continue;
    }
    if (a.lp == null) {
      const f = a.fc ?? 0, x = (V - f - U - B) / 2;
      if (x < 0) {
        err(an, `${nomeAtomo(a)} ha ${plur(B, 'legame', 'legami')} (contando doppi e tripli): troppi per ${plur(V, 'elettrone', 'elettroni')} di valenza${f ? ` con carica ${fmtCarica(f)}` : ''}`, [a.id]);
        a.lp = 0; a.fc = f; a.bad = true;
      } else if (!Number.isInteger(x)) {
        err(an, `${nomeAtomo(a)}: con ${plur(B, 'legame', 'legami')} e carica ${fmtCarica(f)} i suoi ${V} elettroni di valenza non formano doppietti interi: manca una carica formale o un legame?`, [a.id]);
        a.lp = Math.floor(x); a.fc = f; a.bad = true;
      } else { a.lp = x; a.fc = f; }
    } else {
      const calc = V - 2 * a.lp - U - B;
      if (a.fc == null) a.fc = calc;
      else if (a.fc !== calc) {
        err(an, `carica formale di ${nomeAtomo(a)}: hai scritto ${fmtCarica(a.fc)}, ma con ${plur(a.lp, 'doppietto', 'doppietti')}${U ? `, ${plur(U, 'elettrone spaiato', 'elettroni spaiati')}` : ''} e ${plur(B, 'legame', 'legami')} viene ${fmtCarica(calc)} (${V} elettroni di valenza − ${2 * a.lp} dei doppietti${U ? ` − ${U}` : ''} − ${B} dei legami)`, [a.id]);
        a.bad = true;
      }
    }
    a.n = 2 * a.lp + U + 2 * B;   // elettroni attorno all'atomo (regola dell'ottetto)
  }
}

// ---- regola dell'ottetto (e del duetto per l'idrogeno)
const TRANSIZIONE = e => e.blocco === 'd' || e.blocco === 'f';
function ottetto(an) {
  const espansi = [], incompleti = [], radicali = [], tm = [];
  for (const a of an.atoms) {
    if (a.bad) continue;
    const e = a.e, n = a.n, p = e.periodo, g = e.gruppo;
    if (a.U) radicali.push(a.id);
    if (TRANSIZIONE(e)) { if (a.sigma) tm.push(a.id); continue; }
    if (p === 1) {
      if (a.sigma > 1) err(an, `${nomeAtomo(a)} forma ${a.sigma} legami: l'idrogeno ne forma uno solo`, [a.id]);
      else if (e.s === 'H' && a.B > 1) err(an, `${nomeAtomo(a)} ha un legame ${a.B === 2 ? 'doppio' : 'triplo'}: l'idrogeno forma solo legami singoli`, [a.id]);
      else if (n > 2) err(an, `${nomeAtomo(a)} ha ${n} elettroni attorno: l'idrogeno (e l'elio) ne può avere al massimo 2`, [a.id]);
      continue;
    }
    if (e.s === 'F' && a.B > 1) { err(an, `${nomeAtomo(a)} forma ${plur(a.B, 'legame', 'legami')}: il fluoro ne forma uno solo`, [a.id]); continue; }
    if (n > 8) {
      if (p === 2) err(an, `${nomeAtomo(a)} ha ${n} elettroni attorno: un atomo del 2° periodo ne può avere al massimo 8 (regola dell'ottetto)`, [a.id]);
      else if (n > 14) err(an, `${nomeAtomo(a)} ha ${n} elettroni attorno: troppi anche per un ottetto espanso`, [a.id]);
      else espansi.push(`${a.id} (${n})`);
      continue;
    }
    if (n === 8 || n === 0) continue;                         // ottetto pieno, oppure catione senza elettroni (Na⁺, Mg²⁺)
    if (a.U) continue;                                        // radicale: un elettrone resta spaiato
    if (g <= 2 || g === 13) { incompleti.push(`${a.id} (${n})`); continue; }   // B, Be, Al… e metalli dei gruppi 1-2
    if (e.s === 'C' && n === 6 && a.fc === 1) { nota(an, `${a.id} è un carbocatione: ha solo 6 elettroni (ottetto incompleto), è una specie molto reattiva`, [a.id]); continue; }
    if (e.s === 'C' && n === 6 && a.fc === 0 && a.lp === 1) { nota(an, `${a.id} è un carbene: ha solo 6 elettroni, è una specie molto reattiva`, [a.id]); continue; }
    if ((e.s === 'N' || e.s === 'O') && n === 6 && a.fc === 1) { nota(an, `${a.id} ha solo 6 elettroni: è una specie molto reattiva`, [a.id]); continue; }
    if (g === 18 && n === 2 * a.lp && a.sigma === 0) continue;
    err(an, `${nomeAtomo(a)} ha solo ${n} elettroni attorno: per la regola dell'ottetto gliene servono 8 (manca un legame o un doppietto?)`, [a.id]);
  }
  if (espansi.length) nota(an, `Ottetto espanso: ${elenco(espansi)} elettroni. Succede dal 3° periodo in poi (P, S, Cl, Xe…), che hanno posto per più di 8 elettroni.`, espansi.map(x => x.split(' ')[0]));
  if (incompleti.length) nota(an, `Ottetto incompleto: ${elenco(incompleti)} elettroni, come capita a B, Be e Al.`, incompleti.map(x => x.split(' ')[0]));
  if (radicali.length) nota(an, `Radicale: ${elenco(radicali)} ${radicali.length === 1 ? 'ha' : 'hanno'} un elettrone spaiato.`, radicali);
  if (tm.length) nota(an, 'Con i metalli di transizione la regola dell\'ottetto e la VSEPR non valgono: struttura e forma sono solo indicative.', tm);
}

// ---- parti staccate (legate solo da legami ionici o a idrogeno)
function componenti(an) {
  const seen = new Array(an.atoms.length).fill(-1), comps = [];
  for (const a of an.atoms) {
    if (seen[a.i] >= 0) continue;
    const c = { atoms: [], carica: 0 }, q = [a.i];
    seen[a.i] = comps.length;
    while (q.length) {
      const i = q.pop(), x = an.atoms[i];
      c.atoms.push(i); c.carica += x.fc;
      for (const { j } of x.cov) if (seen[j] < 0) { seen[j] = comps.length; q.push(j); }
    }
    comps.push(c);
  }
  an.componenti = comps;
  an.compOf = seen;
}

// ---- carica totale e tipo (molecola, ione, composto ionico)
function cariche(an) {
  const { spec, componenti: comps } = an;
  const Q = an.atoms.reduce((s, a) => s + a.fc, 0);
  an.carica = Q;
  if (spec.carica != null && spec.carica !== Q) err(an, `la somma delle cariche formali è ${fmtCarica(Q)}, ma la carica dichiarata è ${fmtCarica(spec.carica)}`);
  const ionici = an.bonds.some(b => b.kind === 'ion');
  const tuttiIoni = comps.length > 1 && comps.every(c => c.carica !== 0) && comps.some(c => c.carica > 0) && comps.some(c => c.carica < 0);
  const dedotto = ionici || (tuttiIoni && Q === 0) ? 'composto ionico' : Q !== 0 ? 'ione' : 'molecola';
  const tipo = spec.tipo || dedotto;
  an.tipo = tipo;
  if (tipo === 'molecola') {
    if (Q !== 0) err(an, `una molecola è neutra, ma qui la somma delle cariche formali è ${fmtCarica(Q)}: è uno ione?`);
    else if (ionici || tuttiIoni) err(an, 'ci sono ioni di segno opposto: è un composto ionico («tipo»: "composto ionico"), non una molecola');
  } else if (tipo === 'ione') {
    if (Q === 0) err(an, 'uno ione ha una carica, ma qui la somma delle cariche formali è 0: è una molecola?');
    else if (ionici || tuttiIoni) err(an, 'ci sono ioni di segno opposto: è un composto ionico («tipo»: "composto ionico")');
  } else {
    if (Q !== 0) err(an, `un composto ionico è neutro, ma qui la somma delle cariche è ${fmtCarica(Q)}`);
    const neutri = comps.filter(c => c.carica === 0);
    if (neutri.length) err(an, `in un composto ionico ogni parte è uno ione, ma ${elenco(neutri.map(c => an.atoms[c.atoms[0]].id))} ${neutri.length === 1 ? 'è neutro' : 'sono neutri'}`);
    if (!comps.some(c => c.carica > 0) || !comps.some(c => c.carica < 0)) err(an, 'un composto ionico ha almeno un catione (+) e un anione (−)');
  }
  if (tipo !== 'composto ionico' && comps.length > 1) {
    // più molecole vanno bene solo se i legami a idrogeno le tengono tutte insieme (per esempio due molecole d'acqua)
    const up = comps.map((_, k) => k), root = k => (up[k] === k ? k : (up[k] = root(up[k])));
    for (const b of an.bonds) if (b.kind === 'hb') up[root(an.compOf[b.a])] = root(an.compOf[b.b]);
    const gruppi = new Set(comps.map((_, k) => root(k))).size;
    if (gruppi > 1) err(an, `ci sono ${gruppi} parti staccate: un blocco descrive una sola molecola, uno ione o un composto ionico (più molecole solo se unite da legami a idrogeno)`);
  }
}

// ---- la formula scritta deve corrispondere agli atomi
function formula(an) {
  const counts = new Map();
  for (const a of an.atoms) counts.set(a.e.s, (counts.get(a.e.s) || 0) + 1);
  an.conteggi = counts;
  an.hill = hill(counts);
  const scritta = an.spec.formula;
  an.formula = scritta || an.hill;
  if (!scritta) return;
  const cand = leggiFormula(scritta);
  if (!cand.length) { nota(an, `Non riesco a leggere la formula «${scritta}»: mostro quella calcolata dagli atomi.`); an.formula = an.hill; return; }
  const giusta = cand.find(c => sameCounts(c.conteggi, counts));
  if (!giusta) {
    const c = cand[0].conteggi, diff = [];
    for (const k of new Set([...c.keys(), ...counts.keys()])) {
      const w = c.get(k) || 0, n = counts.get(k) || 0;
      if (w !== n) diff.push(`${k}: ${w} nella formula, ${n} negli atomi`);
    }
    err(an, `la formula scritta (${scritta}) non corrisponde agli atomi, che danno ${hill(counts)} (${diff.join('; ')})`);
    return;
  }
  if (giusta.carica != null && giusta.carica !== an.carica) err(an, `la formula indica carica ${fmtCarica(giusta.carica)}, ma la somma delle cariche formali è ${fmtCarica(an.carica)}`);
  else if (giusta.carica == null && an.carica !== 0 && an.tipo !== 'composto ionico') nota(an, `Nella formula manca la carica (${fmtCarica(an.carica)}).`);
}

// ---- anelli: insieme più piccolo di anelli indipendenti (SSSR), dai cicli più corti che passano per ogni legame
function anelli(an) {
  const n = an.atoms.length, cov = an.bonds.filter(b => b.kind === 'cov');
  const nComp = an.componenti.length, need = cov.length - n + nComp;
  if (need <= 0) return [];
  const cands = [];
  for (const b of cov) {
    // il percorso più corto da a a b senza usare il legame b: con il legame forma il ciclo più piccolo che lo contiene
    const prev = new Map([[b.a, null]]), q = [b.a];
    while (q.length && !prev.has(b.b)) {
      const i = q.shift();
      for (const { j, b: bb } of an.atoms[i].cov) if (bb !== b && !prev.has(j)) { prev.set(j, { i, bb }); q.push(j); }
    }
    if (!prev.has(b.b)) continue;
    const path = [b.b], edges = [b.i];
    for (let x = prev.get(b.b); x; x = prev.get(x.i)) { path.push(x.i); edges.push(x.bb.i); }
    cands.push({ atoms: path, edges });
  }
  cands.sort((x, y) => x.atoms.length - y.atoms.length);
  const basis = [], rings = [], seen = new Set();
  for (const c of cands) {
    let v = 0n;
    for (const e of c.edges) v ^= 1n << BigInt(e);
    const key = v.toString(16);
    if (seen.has(key)) continue;
    seen.add(key);
    // eliminazione di Gauss in GF(2): il ciclo entra solo se è indipendente da quelli già scelti
    let r = v;
    for (const [piv, bv] of basis) if ((r >> piv) & 1n) r ^= bv;
    if (r === 0n) continue;
    let piv = 0n;
    while (!((r >> piv) & 1n)) piv++;
    for (const k of basis) if ((k[1] >> piv) & 1n) k[1] ^= r;
    basis.push([piv, r]);
    rings.push({ atoms: c.atoms.slice(), bonds: c.edges.slice() });
    if (rings.length === need) break;
  }
  // gli atomi nell'ordine del giro
  for (const r of rings) {
    const set = new Set(r.atoms), order = [r.atoms[0]];
    while (order.length < r.atoms.length) {
      const last = order[order.length - 1], prevA = order[order.length - 2];
      const nx = an.atoms[last].cov.find(x => set.has(x.j) && x.j !== prevA && !order.includes(x.j) && r.bonds.includes(x.b.i));
      if (!nx) break;
      order.push(nx.j);
    }
    r.atoms = order;
  }
  return rings;
}

// ---- aromaticità (regola di Hückel: 4n + 2 elettroni π in un anello di atomi tutti sp²)
function piDi(an, a, set) {
  const inRing = a.cov.some(x => set.has(x.j) && x.b.order === 2);
  if (inRing) return 1;
  const exo = a.cov.find(x => !set.has(x.j) && x.b.order === 2);
  if (exo) return ['O', 'N', 'S'].includes(an.atoms[exo.j].e.s) ? 0 : null;
  if (a.lp > 0 && a.sigma <= 3) return 2;
  if (a.lp === 0 && a.sigma === 3 && (a.fc === 1 || a.e.s === 'B')) return 0;
  return null;
}
function aromatici(an) {
  an.aromatici = [];
  const prova = atomsList => {
    const set = new Set(atomsList);
    let pi = 0;
    for (const i of atomsList) { const c = piDi(an, an.atoms[i], set); if (c == null) return null; pi += c; }
    return pi;
  };
  const marca = (atomsList, pi) => {
    const set = new Set(atomsList);
    atomsList.forEach(i => { an.atoms[i].arom = true; });
    an.bonds.forEach(b => { if (b.kind === 'cov' && set.has(b.a) && set.has(b.b) && an.anelli.some(r => r.bonds.includes(b.i) && r.atoms.every(x => set.has(x)))) b.arom = true; });
    an.aromatici.push({ atoms: atomsList, pi });
  };
  const rings = an.anelli.filter(r => r.atoms.length >= 3 && r.atoms.length <= 8);
  for (const r of rings) {
    const pi = prova(r.atoms);
    if (pi != null && pi >= 2 && (pi - 2) % 4 === 0) marca(r.atoms, pi);
  }
  // anelli fusi (naftalene, azulene…): conta l'insieme dei due anelli
  for (let x = 0; x < rings.length; x++) for (let y = x + 1; y < rings.length; y++) {
    const A = rings[x], B = rings[y];
    if (!A.bonds.some(b => B.bonds.includes(b))) continue;
    if (A.atoms.every(i => an.atoms[i].arom) && B.atoms.every(i => an.atoms[i].arom)) continue;
    const union = [...new Set([...A.atoms, ...B.atoms])], pi = prova(union);
    if (pi != null && pi >= 2 && (pi - 2) % 4 === 0) marca(union, pi);
  }
  // legami scritti "aromatico" in un anello che per Hückel non lo è
  const dichiarati = an.bonds.filter(b => b.ar && !b.arom);
  if (dichiarati.length) nota(an, 'Alcuni legami sono scritti «aromatico», ma secondo la regola di Hückel (4n + 2 elettroni π) quell\'anello non è aromatico.', [...new Set(dichiarati.flatMap(b => [an.atoms[b.a].id, an.atoms[b.b].id]))]);
}

// ---- legami a idrogeno e legami ionici: controlli di buon senso
function legamiIdrogenoIonici(an) {
  for (const b of an.bonds) {
    const A = an.atoms[b.a], B = an.atoms[b.b];
    if (b.kind === 'hb') {
      const [h, acc] = A.e.s === 'H' ? [A, B] : B.e.s === 'H' ? [B, A] : [null, null];
      if (!h) { err(an, `il legame a idrogeno ${A.id}···${B.id} deve partire da un idrogeno`, [A.id, B.id]); continue; }
      const don = h.cov[0] && an.atoms[h.cov[0].j];
      if (!don || !['N', 'O', 'F'].includes(don.e.s)) nota(an, `Il legame a idrogeno ${h.id}···${acc.id} è debole: l'idrogeno non è legato a N, O o F.`, [h.id]);
      if (!['N', 'O', 'F'].includes(acc.e.s) || !acc.lp) nota(an, `Il legame a idrogeno ${h.id}···${acc.id} è insolito: di solito l'accettore è N, O o F con un doppietto libero.`, [acc.id]);
    } else if (b.kind === 'ion') {
      const qa = an.componenti[an.compOf[A.i]].carica, qb = an.componenti[an.compOf[B.i]].carica;
      if (!(qa * qb < 0)) err(an, `il legame ionico ${A.id}–${B.id} deve unire due ioni di segno opposto`, [A.id, B.id]);
    }
  }
}

// ---- formule limite di risonanza equivalenti
// Lo scheletro dei legami σ resta fermo; si spostano solo legami π e doppietti (come con le frecce curve), con ogni
// atomo che tiene i suoi elettroni (quindi l'ottetto) e le stesse cariche formali, solo su atomi diversi. Così si
// trovano le formule limite equivalenti di O3, NO3⁻, CO3²⁻, del benzene (le due di Kekulé), dei carbossilati…
function risonanza(an) {
  const { atoms, bonds } = an;
  // con i metalli di transizione solo i legami con atomi terminali (gli ossoanioni: MnO₄⁻, CrO₄²⁻, Cr₂O₇²⁻…)
  const terminale = i => atoms[i].cov.length === 1;
  const cand = bonds.filter(b => b.kind === 'cov' && atoms[b.a].e.s !== 'H' && atoms[b.b].e.s !== 'H'
    && (!TRANSIZIONE(atoms[b.a].e) || terminale(b.b)) && (!TRANSIZIONE(atoms[b.b].e) || terminale(b.a)));
  const forme0 = { ordini: bonds.map(b => b.order), lp: atoms.map(a => a.lp), fc: atoms.map(a => a.fc) };
  an.risonanza = { forme: [forme0], ordini: bonds.map(b => b.order), cariche: atoms.map(a => a.fc), doppietti: atoms.map(a => a.lp) };
  if (!cand.length || cand.length > 60) return;
  // coppie di elettroni libere per i legami π: elettroni attorno all'atomo − spaiati − 2 per ogni legame σ
  const cap = atoms.map(a => (a.n - a.U - 2 * a.sigma) / 2);
  const sigmaPi = bonds.map(b => (b.kind === 'cov' ? b.order - 1 : 0));
  const pi = new Array(bonds.length).fill(0);
  // gli atomi toccati dai legami candidati: per gli altri i π restano quelli che sono
  const used = cap.map(() => 0);
  bonds.forEach(b => { if (b.kind === 'cov' && !cand.includes(b)) { used[b.a] += sigmaPi[b.i]; used[b.b] += sigmaPi[b.i]; pi[b.i] = sigmaPi[b.i]; } });
  const target = new Map();
  for (const a of atoms) { const k = `${a.e.s}${a.fc}`; target.set(k, (target.get(k) || 0) + 1); }
  const left = new Map(cand.map(b => [b.i, 0]));
  const remaining = atoms.map(a => cand.filter(b => b.a === a.i || b.b === a.i).length);
  const done = atoms.map((a, i) => remaining[i] === 0);
  const fcOf = i => { const a = atoms[i], lp = cap[i] - used[i]; return a.V - 2 * lp - a.U - a.sigma - used[i]; };
  const forme = [];
  let nodes = 0;
  const finalize = (i, sign) => {
    const k = `${atoms[i].e.s}${fcOf(i)}`;
    target.set(k, (target.get(k) || 0) - sign);
    return (target.get(k) || 0) >= 0;
  };
  const rec = k => {
    if (forme.length >= 24 || ++nodes > 200000) return;
    if (k === cand.length) {
      forme.push({ ordini: bonds.map(b => (b.kind === 'cov' ? 1 + pi[b.i] : b.order)), lp: atoms.map((a, i) => cap[i] - used[i]), fc: atoms.map((a, i) => fcOf(i)) });
      return;
    }
    const b = cand[k];
    const maxPi = Math.min(2, cap[b.a] - used[b.a], cap[b.b] - used[b.b]);
    for (let p = 0; p <= maxPi; p++) {
      pi[b.i] = p; used[b.a] += p; used[b.b] += p;
      remaining[b.a]--; remaining[b.b]--;
      let ok = true;
      const fin = [];
      for (const i of [b.a, b.b]) if (remaining[i] === 0 && !done[i]) { done[i] = true; fin.push(i); if (!finalize(i, 1)) ok = false; }
      if (ok) rec(k + 1);
      for (const i of fin) { finalize(i, -1); done[i] = false; }
      remaining[b.a]++; remaining[b.b]++;
      used[b.a] -= p; used[b.b] -= p; pi[b.i] = 0;
    }
  };
  // gli atomi senza legami candidati sono già fissati: tolgo subito le loro cariche dal conto
  atoms.forEach((a, i) => { if (done[i]) finalize(i, 1); });
  rec(0);
  if (forme.length < 2) return;
  // la struttura scritta dall'AI per prima
  const same = f => f.ordini.every((o, i) => o === bonds[i].order);
  forme.sort((x, y) => same(y) - same(x));
  const media = arr => arr[0].map((_, i) => arr.reduce((s, f) => s + f[i], 0) / arr.length);
  an.risonanza = {
    forme, ordini: media(forme.map(f => f.ordini)), cariche: media(forme.map(f => f.fc)), doppietti: media(forme.map(f => f.lp)),
    troppe: forme.length >= 24,
  };
}

// ---- VSEPR: domini attorno a ogni atomo (legami σ + doppietti), forma, ibridazione
const FORME = {
  '2,0': 'lineare', '3,0': 'trigonale planare', '3,1': 'angolata', '4,0': 'tetraedrica', '4,1': 'piramidale trigonale',
  '4,2': 'angolata', '5,0': 'bipiramidale trigonale', '5,1': 'ad altalena', '5,2': 'a T', '5,3': 'lineare',
  '6,0': 'ottaedrica', '6,1': 'piramidale a base quadrata', '6,2': 'planare quadrata', '6,3': 'a T', '6,4': 'lineare',
  '7,0': 'bipiramidale pentagonale', '7,1': 'piramidale pentagonale', '7,2': 'planare pentagonale',
};
export const GEOMETRIE_ELETTRONICHE = { 2: 'lineare', 3: 'trigonale planare', 4: 'tetraedrica', 5: 'bipiramidale trigonale', 6: 'ottaedrica', 7: 'bipiramidale pentagonale' };
export const IBRIDI = { 2: 'sp', 3: 'sp²', 4: 'sp³', 5: 'sp³d', 6: 'sp³d²', 7: 'sp³d³' };
const ANGOLI_IDEALI = { 2: '180°', 3: '120°', 4: '109,5°', 5: '90°, 120° e 180°', 6: '90° e 180°', 7: '72°, 90° e 180°' };
// regola di Drago: atomi centrali dal 3° periodo (gruppi 15 e 16) con doppietti e solo idrogeni attorno non si
// ibridano: gli angoli restano vicini a 90° (H2S 92,1°, PH3 93,3°: NIST CCCBDB)
export const DRAGO = { P: 93.3, As: 92.1, Sb: 91.6, S: 92.1, Se: 90.9, Te: 90.3 };
function vsepr(an) {
  const conj = a => a.cov.some(x => { const b = an.atoms[x.j]; return b.cov.some(y => y.b.order >= 2 && y.j !== a.i) || b.arom; });
  for (const a of an.atoms) {
    const m = a.sigma, E = a.lp + (a.U ? 1 : 0), SN = m + E;
    const v = { m, E, SN, sigla: `AX${m === 1 ? '' : m}${E ? 'E' + (E > 1 ? E : '') : ''}` };
    a.vsepr = v;
    if (m === 0) { v.isolato = true; continue; }          // ione monoatomico (Na⁺, Cl⁻) o atomo da solo
    if (a.e.s === 'H' || SN < 2) { v.terminale = true; continue; }
    if (TRANSIZIONE(a.e)) { v.fuori = 'metallo di transizione: la VSEPR non vale'; continue; }
    if (SN > 7) { v.fuori = 'più di 7 domini: fuori dalla VSEPR'; continue; }
    v.ibrido = IBRIDI[SN];
    v.elettronica = GEOMETRIE_ELETTRONICHE[SN];
    v.ideali = ANGOLI_IDEALI[SN];
    if (m >= 2) v.forma = FORME[`${SN},${E}`] || null;
    else if (m === 1) v.terminale = true;
    // atomi dell'anello aromatico (anche con il doppietto nell'anello, come l'azoto del pirrolo): sp², planari
    if (a.arom && SN === 4 && a.lp >= 1 && m <= 3) { v.ibrido = 'sp²'; v.planare = true; v.motivo = 'il doppietto fa parte dell\'anello aromatico'; v.forma = m === 3 ? 'trigonale planare' : 'angolata'; }
    // azoto con doppietto vicino a un legame doppio (ammidi, anilina): per risonanza è quasi planare
    else if (a.e.s === 'N' && SN === 4 && a.lp === 1 && m === 3 && conj(a)) { v.ibrido = 'sp²'; v.planare = true; v.motivo = 'il doppietto è in risonanza con il legame doppio vicino'; v.forma = 'trigonale planare'; }
    if (DRAGO[a.e.s] && a.lp >= 1 && m >= 2 && a.cov.every(x => an.atoms[x.j].e.s === 'H')) {
      v.drago = DRAGO[a.e.s];
      v.motivo = `regola di Drago: con soli idrogeni attorno ${articolo(a.e.nome)} usa quasi solo orbitali p (angolo ≈ ${fmtNum(v.drago, 1)}°)`;
    }
  }
}

// ---- numeri di ossidazione: gli elettroni di ogni legame vanno all'atomo più elettronegativo
function ossidazione(an) {
  const chi = a => a.e.en ?? 0;
  for (const a of an.atoms) a.ox = a.V - 2 * a.lp - a.U;
  for (const b of an.bonds) {
    if (b.kind !== 'cov') continue;
    const A = an.atoms[b.a], B = an.atoms[b.b], e = 2 * b.order;
    if (chi(A) > chi(B)) A.ox -= e;
    else if (chi(B) > chi(A)) B.ox -= e;
    else { A.ox -= e / 2; B.ox -= e / 2; }
  }
  // un elemento da solo (O2, O3, N2) ha numero di ossidazione 0; uno ione di un solo elemento (I3⁻, N3⁻, O2²⁻) la sua
  // carica divisa per gli atomi: qui non contano le cariche formali delle singole formule limite
  for (const c of an.componenti) {
    if (c.atoms.length > 1 && c.atoms.every(i => an.atoms[i].e.s === an.atoms[c.atoms[0]].e.s)) c.atoms.forEach(i => { an.atoms[i].ox = c.carica / c.atoms.length; });
  }
}
// +7, −2, 0, −1/3
export function fmtOx(x) {
  if (Number.isInteger(x)) return x > 0 ? `+${x}` : x < 0 ? `${MENO}${-x}` : '0';
  for (let d = 2; d <= 12; d++) { const n = Math.round(x * d); if (Math.abs(n / d - x) < 1e-9) return `${x < 0 ? MENO : '+'}${Math.abs(n)}/${d}`; }
  return fmtNum(x, 2);
}

// ---- tipo dei legami dalla differenza di elettronegatività (soglie dei libri: 0,4 e 1,9) e % di carattere ionico
function classiLegami(an) {
  for (const b of an.bonds) {
    const A = an.atoms[b.a], B = an.atoms[b.b];
    if (b.kind === 'hb') { b.classe = 'legame a idrogeno'; continue; }
    if (A.e.en == null || B.e.en == null) { b.classe = b.kind === 'ion' ? 'ionico' : 'covalente'; continue; }
    const d = Math.round(Math.abs(A.e.en - B.e.en) * 100) / 100;   // 3,44 − 3,04 = 0,40 (non 0,3999…)
    b.dchi = d;
    b.ionicita = 1 - Math.exp(-d * d / 4);          // Pauling
    b.classe = b.kind === 'ion' ? 'ionico' : d < 0.4 ? 'covalente puro' : d < 1.9 ? 'covalente polare' : 'covalente molto polare (al limite con lo ionico)';
  }
}

// ---- stereocentri e regole CIP (solo la regola 1: numeri atomici, con gli atomi duplicati dei legami multipli)
// Ogni ramo che parte dal centro si esplora a sfere: prima si confrontano i numeri atomici dei vicini, poi gli insiemi
// dei loro sostituenti (in ordine di precedenza), e così via finché si trova una differenza.
const FANTASMA = { z: 0, i: -1, dup: true, anc: null };
function figli(an, node) {
  // node: { z, i (atomo; -1 = fantasma), from (atomo da cui si arriva), dup (atomo duplicato), anc (atomi già sul percorso) }
  if (node.i < 0) return [];
  if (node.dup) return [FANTASMA, FANTASMA, FANTASMA];
  const a = an.atoms[node.i], out = [];
  for (const { j, b } of a.cov) {
    const z = an.atoms[j].e.z;
    // tornando su un atomo già percorso (anello) si mette un suo duplicato, e lì il ramo finisce
    if (j !== node.from) out.push(node.anc.has(j) ? { z, i: j, dup: true } : { z, i: j, from: node.i, dup: false, anc: new Set([...node.anc, j]) });
    for (let k = 1; k < b.order; k++) out.push({ z, i: j, dup: true });   // legami multipli: atomi duplicati
  }
  while (out.length < 3) out.push(FANTASMA);   // doppietti liberi e posti vuoti: numero atomico 0
  return out;
}
const lex = (a, b) => { for (let k = 0; k < Math.max(a.length, b.length); k++) { const d = (a[k] ?? -1) - (b[k] ?? -1); if (d) return d; } return 0; };
function confrontaRami(an, center, x, y) {
  const start = i => [{ z: an.atoms[i].e.z, i, from: center, dup: false, anc: new Set([center, i]) }];
  let A = start(x), B = start(y);
  for (let depth = 0; depth < 10; depth++) {
    const sa = A.map(n => n.z), sb = B.map(n => n.z);
    for (let k = 0; k < Math.max(sa.length, sb.length); k++) {
      const d = (sa[k] ?? -1) - (sb[k] ?? -1);
      if (d) return d;
    }
    // la sfera successiva: i sostituenti di ogni nodo in ordine decrescente; i nodi in un ordine che non dipende da come
    // è scritta la molecola (prima il numero atomico, poi i sostituenti), così due rami uguali risultano davvero uguali
    const next = nodes => nodes.map(n => ({ n, kids: figli(an, n).sort((p, q) => q.z - p.z) }))
      .sort((x, y) => lex([y.n.z, ...y.kids.map(k => k.z)], [x.n.z, ...x.kids.map(k => k.z)]))
      .flatMap(x => x.kids);
    A = next(A); B = next(B);
    if ((!A.length && !B.length) || A.length > 4000 || B.length > 4000) return 0;
  }
  return 0;
}
function ordineCIP(an, center) {
  const nb = an.atoms[center].cov.map(x => x.j);
  const sorted = nb.slice().sort((x, y) => confrontaRami(an, center, y, x));
  for (let k = 1; k < sorted.length; k++) if (confrontaRami(an, center, sorted[k - 1], sorted[k]) === 0) return null;
  return sorted;
}
function stereocentri(an) {
  an.stereo = { centri: [], doppi: [] };
  for (const a of an.atoms) {
    if (a.e.s === 'H' || a.sigma !== 4 || a.lp !== 0 || a.vsepr?.SN !== 4) continue;
    const ord = ordineCIP(an, a.i);
    if (ord) an.stereo.centri.push({ i: a.i, ordine: ord, voluto: an.spec.stereo[a.i] || null });
  }
  for (const b of an.bonds) {
    if (b.kind !== 'cov' || b.order !== 2 || b.arom) continue;
    if (an.anelli.some(r => r.bonds.includes(b.i) && r.atoms.length < 8)) continue;
    const A = an.atoms[b.a], B = an.atoms[b.b];
    const subs = (X, other) => X.cov.filter(x => x.j !== other.i).map(x => x.j);
    const sa = subs(A, B), sb = subs(B, A);
    if (!sa.length || !sb.length || sa.length > 2 || sb.length > 2) continue;
    const top = (X, list) => (list.length === 1 ? list[0] : (() => { const d = confrontaRami(an, X.i, list[0], list[1]); return d === 0 ? null : d > 0 ? list[0] : list[1]; })());
    const ta = top(A, sa), tb = top(B, sb);
    if (ta == null || tb == null) continue;
    const key = `${b.a}=${b.b}`, rev = `${b.b}=${b.a}`;
    an.stereo.doppi.push({ b: b.i, a: b.a, c: b.b, ta, tb, voluto: an.spec.stereo[key] || an.spec.stereo[rev] || null });
  }
  // stereo richiesto su atomi che non sono stereocentri
  for (const k of Object.keys(an.spec.stereo)) {
    if (k.includes('=')) { if (!an.stereo.doppi.some(d => `${d.a}=${d.c}` === k || `${d.c}=${d.a}` === k)) nota(an, `«stereo» indica E/Z per un doppio legame che non ha isomeri geometrici: lo ignoro.`); }
    else if (!an.stereo.centri.some(c => String(c.i) === k)) nota(an, `«stereo» indica R/S per ${an.atoms[+k].id}, che non è uno stereocentro: lo ignoro.`, [an.atoms[+k].id]);
  }
  const liberi = an.stereo.centri.filter(c => !c.voluto);
  if (liberi.length) {
    nota(an, `${liberi.length === 1 ? 'Lo stereocentro' : 'Gli stereocentri'} ${elenco(liberi.map(c => an.atoms[c.i].id))} non ${liberi.length === 1 ? 'ha' : 'hanno'} R/S in «stereo»: il modello 3D mostra una delle configurazioni possibili.`, liberi.map(c => an.atoms[c.i].id));
  }
  const dl = an.stereo.doppi.filter(d => !d.voluto);
  if (dl.length) nota(an, `Per ${dl.length === 1 ? 'il doppio legame' : 'i doppi legami'} ${elenco(dl.map(d => `${an.atoms[d.a].id}=${an.atoms[d.c].id}`))} non c'è E/Z in «stereo»: il modello mostra l'isomero E (trans).`);
}
// R o S dalle coordinate (vicini in ordine CIP, il quarto è il meno importante): guardando con il quarto dietro,
// 1 → 2 → 3 in senso orario = R
export function descrittoreRS(pos, center, ordine) {
  const c = pos[center], v = k => [pos[ordine[k]][0] - c[0], pos[ordine[k]][1] - c[1], pos[ordine[k]][2] - c[2]];
  const [a, b, d] = [v(0), v(1), v(2)];
  const t = a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0]);
  return t < 0 ? 'R' : 'S';
}

// ---- massa molare (pesi atomici IUPAC), incertezza, composizione percentuale, elettroni di valenza
export const MASSA_ELETTRONE = 0.000548579909;   // g/mol (CODATA)
function massa(an) {
  const counts = an.conteggi;
  if (!counts) return;
  let M = 0, u = 0, instabili = [];
  for (const [s, n] of counts) {
    const e = elemento(s);
    M += n * e.massa;
    if (e.inc != null) u += n * e.inc; else instabili.push(s);
  }
  const atomi = M;
  M -= (an.carica || 0) * MASSA_ELETTRONE;   // uno ione ha elettroni in più (anione) o in meno (catione)
  // si scrive fino alla cifra dove comincia l'incertezza (regola della metrologia)
  const dec = u > 0 ? Math.max(0, Math.min(5, -Math.floor(Math.log10(u)))) : 2;
  an.massa = { valore: M, inc: u, decimali: dec, testo: fmtNum(M, dec), instabili };
  an.composizione = [...counts].map(([s, n]) => ({ s, n, perc: (100 * n * elemento(s).massa) / atomi }))
    .sort((x, y) => y.perc - x.perc);
  an.elettroniValenza = an.atoms.reduce((s, a) => s + (a.V ?? elettroniValenza(a.e)), 0) - (an.carica || 0);
  if (instabili.length) nota(an, `${elenco(instabili)} non ha isotopi stabili: per la massa uso il numero di massa dell'isotopo più stabile, quindi è approssimata.`);
}

// ---------------------------------------------------------------- per i test e la scheda
export const elementi = ELEMENTI;
export const ordineCIPDi = ordineCIP;

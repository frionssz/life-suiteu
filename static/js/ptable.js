// ============ TAVOLA PERIODICA INTERATTIVA (Laboratorio molecole) ============
// Con la spunta «Tavola periodica» (courses.features.molecole.tavola) prende il posto della struttura 2D e del modello
// 3D: sopra la tavola, sotto la scheda dell'elemento scelto, con la maniglia in mezzo (split.js). Sul telefono e nelle
// finestre strette si apre in una finestra (mollab.js). I dati sono solo quelli di elements.js, con le loro fonti.
// Le caselle sono i riquadri della barra laterale (.sb-ic, stile Opaco o Vetro come nelle Impostazioni), con la tinta
// che sceglie «Colora per»: famiglia (.pt-<famiglia>, la stessa della mini-tavola nella scheda dell'atomo), blocco
// (i colori della barra), oppure una proprietà numerica (una tinta sola, più piena per i valori più alti; grigio
// tratteggiato dove il dato manca). La legenda sta nello spazio vuoto sopra il blocco d, come nelle tavole stampate.
// Tastiera: le frecce si spostano tra le caselle (saltano i buchi e passano alle righe di lantanidi e attinidi), Home e
// Fine vanno all'inizio e alla fine della riga; spostarsi sceglie l'elemento.
import { esc, I } from './util.js';
import { ELEMENTI, FAMIGLIE } from './elements.js';
import { cella, datiElemento, massaBreve, normCerca } from './molecule.js';
import { fmtNum } from './chem.js';

const BY_Z = new Map(ELEMENTI.map(e => [e.z, e]));
const POS = new Map(ELEMENTI.map(e => [e.z, cella(e)]));             // numero atomico → [riga, colonna]
const AT = new Map(ELEMENTI.map(e => [cella(e).join(','), e.z]));    // «riga,colonna» → numero atomico
let scelto = null;   // l'elemento scelto (numero atomico): resta finché la pagina è aperta

// ---------------------------------------------------------------- «Colora per» (la scelta resta in questo browser)
const MODI = [['fam', 'Famiglia'], ['blk', 'Blocco s p d f'], ['en', 'Elettronegatività'], ['rc', 'Raggio covalente'], ['massa', 'Massa atomica']];
const FAM_ORD = ['ma', 'mt', 'mtr', 'mp', 'sm', 'nm', 'al', 'gn', 'la', 'ac'];   // da sinistra a destra nella tavola
const BLOCCHI = ['s', 'p', 'd', 'f'];
const NUM = {
  en: { val: e => e.en, titolo: 'Elettronegatività (Pauling)', fmt: v => fmtNum(v, 2), u: '' },
  rc: { val: e => e.rc[0], titolo: 'Raggio covalente (legame singolo)', fmt: v => fmtNum(v, 0), u: ' pm' },
  massa: { val: e => e.massa, titolo: 'Massa atomica', fmt: v => fmtNum(v, v < 10 ? 3 : 0), u: ' u' },
};
for (const n of Object.values(NUM)) {
  const xs = ELEMENTI.map(n.val).filter(v => v != null);
  n.min = Math.min(...xs); n.max = Math.max(...xs);
}
const KEY = 'ls-ptable';
let modo = (() => { try { const m = JSON.parse(localStorage.getItem(KEY))?.col; return MODI.some(([k]) => k === m) ? m : 'fam'; } catch { return 'fam'; } })();
const salva = () => { try { localStorage.setItem(KEY, JSON.stringify({ col: modo })); } catch { } };
const colAttr = () => (NUM[modo] ? 'num' : modo);
// il valore dell'elemento nella scala da 0 a 1, oppure null se il dato manca
const quota = e => { const n = NUM[modo], v = n?.val(e); return v == null ? null : (v - n.min) / (n.max - n.min || 1); };
// colori della casella (o del riquadro grande della scheda) secondo «Colora per»
function colora(b, e) {
  const q = NUM[modo] ? quota(e) : null;
  b.classList.toggle('pt-nd', !!NUM[modo] && q == null);
  if (q != null) b.style.setProperty('--v', q.toFixed(3)); else b.style.removeProperty('--v');
}
const suggerimento = e => {
  const n = NUM[modo], v = n?.val(e);
  return `${e.nome} · ${n ? `${n.titolo}: ${v == null ? 'non noto' : n.fmt(v) + n.u}` : massaBreve(e)}`;
};

// ---------------------------------------------------------------- la tavola
// numero atomico in alto a sinistra, simbolo al centro; nome e massa si vedono solo con le caselle grandi (app.css)
const dentro = e => `<small class="pt-z">${e.z}</small><b class="pt-s">${e.s}</b><span class="pt-n">${esc(e.nome)}</span><small class="pt-m">${massaBreve(e)}</small>`;
export function tavolaHTML() {
  const celle = ELEMENTI.map(e => {
    const [r, c] = POS.get(e.z);
    return `<button type="button" class="sb-ic sb-c pt-tile pt-${e.famiglia}" style="grid-area:${r}/${c}" data-z="${e.z}" data-b="${e.blocco}" tabindex="${e.z === 1 ? 0 : -1}" aria-label="${esc(e.nome)}, numero atomico ${e.z}" aria-pressed="false">${dentro(e)}</button>`;
  }).join('');
  // al posto di lantanidi e attinidi nel gruppo 3, un segnaposto; le due righe sotto hanno il loro nome
  const posto = (r, t, nome) => `<span class="pt-ph pt-hole" style="grid-area:${r}/3" title="${nome}: nella riga sotto" aria-hidden="true"><small>${t}</small></span>`;
  const riga = (r, nome) => `<span class="pt-flab" style="grid-area:${r}/1/${r + 1}/3" aria-hidden="true">${nome}</span>`;
  return `<div class="pt-wrap"><div class="ptab" role="group" aria-label="Tavola periodica" data-col="${colAttr()}">${celle}
    ${posto(6, '57–71', 'Lantanidi')}${posto(7, '89–103', 'Attinidi')}${riga(9, 'Lantanidi')}${riga(10, 'Attinidi')}
    <div class="pt-leg" style="grid-area:1/3/4/13"></div></div></div>`;
}
// la legenda, nello spazio sopra il blocco d: passando (o con il fuoco) su una voce si accendono solo le sue caselle
function legendaHTML() {
  const voce = (k, cls, nome) => `<button type="button" class="pt-li" data-k="${k}"><i class="sb-ic sb-c pt-tile pt-sw ${cls}" data-b="${modo === 'blk' ? k : ''}"></i><span>${nome}</span></button>`;
  if (modo === 'fam') return `<b class="pt-lt">Famiglie</b><div class="pt-lis">${FAM_ORD.map(k => voce(k, `pt-${k}`, esc(FAMIGLIE[k]))).join('')}</div>`;
  if (modo === 'blk') return `<b class="pt-lt">Blocchi</b><div class="pt-lis">${BLOCCHI.map(k => voce(k, '', `blocco ${k}`)).join('')}</div>`;
  const n = NUM[modo];
  return `<b class="pt-lt">${n.titolo}</b>
    <div class="pt-scale"><span>${n.fmt(n.min)}${n.u}</span><i class="pt-bar" aria-hidden="true"></i><span>${n.fmt(n.max)}${n.u}</span></div>
    <span class="pt-li pt-nd-li"><i class="sb-ic sb-c pt-tile pt-sw pt-nd"></i><span>non noto</span></span>`;
}

// ---------------------------------------------------------------- la scheda dell'elemento
const VUOTA = `<div class="lab-empty"><i class="mol">${I.ptable}</i><b>Tocca un elemento</b><span>Qui vedrai la sua scheda: massa atomica, configurazione elettronica, elettronegatività, raggi e numeri di ossidazione.</span></div>`;
const dl = rows => `<dl class="me-dl">${rows.map(([k, x]) => `<dt>${k}</dt><dd>${x}</dd>`).join('')}</dl>`;
// «dello zolfo», «del sodio», «dell'ossigeno», «dello iodio» (i nomi degli elementi sono tutti maschili)
function delNome(nome) {
  const n = nome.toLowerCase();
  if (/^(s[^aeiou]|z|x|gn|ps|pn|i[aeiou])/.test(n)) return `dello ${n}`;
  if (/^[aeiouh]/.test(n)) return `dell'${n}`;
  return `del ${n}`;
}
export const domandaTutor = e => `Spiegami le proprietà principali ${delNome(e.nome)} e i suoi composti più comuni`;
export function schedaTavolaHTML(e) {
  if (!e) return VUOTA;
  const d = datiElemento(e), fam = FAMIGLIE[e.famiglia] || '';
  const gruppo = e.gruppo != null ? String(e.gruppo) : `— <small>(${e.famiglia === 'la' ? 'lantanidi' : 'attinidi'})</small>`;
  const cpk = /^#[0-9a-f]{6}$/i.test(e.cpk || '') ? `<span class="pt-cpk" style="background:${e.cpk}"></span>${e.cpk.toUpperCase()}` : 'non noto';
  // due colonne, come nella scheda dell'atomo: dove sta nella tavola, poi le proprietà
  const posto = [d.massa, ['Periodo', String(e.periodo)], ['Gruppo', gruppo], ['Blocco', e.blocco], ['Famiglia', esc(fam)], ['Colore CPK', cpk]];
  const prop = [d.conf, d.en, d.rc, d.rvdw, d.ox];
  return `<div class="mol-el pt-card">
    <div class="me-top">
      <span class="sb-ic sb-c pt-tile pt-big pt-${e.famiglia} on" data-b="${e.blocco}" aria-hidden="true"><small class="pt-z">${e.z}</small><b class="pt-s">${e.s}</b></span>
      <div class="me-name"><b>${esc(e.nome)}</b><span>${esc(fam)}</span><small>numero atomico ${e.z}</small></div>
      <button type="button" class="btn ghost sm pt-ask" data-pt-ask="${esc(domandaTutor(e))}" title="Scrive la domanda nella chat del tutor, senza inviarla">${I.chat} Chiedi al tutor</button>
    </div>
    <div class="me-cols">${dl(posto)}${dl(prop)}</div>
  </div>`;
}

// ---------------------------------------------------------------- cercare un elemento
// per numero atomico («16»), simbolo esatto («S», «fe»), inizio del nome («zol»), nome che contiene il testo; senza
// badare ad accenti e maiuscole
export function trova(q) {
  const t = String(q ?? '').trim();
  if (!t) return null;
  if (/^\d{1,3}$/.test(t)) return BY_Z.get(+t) || null;
  const low = t.toLowerCase(), n = normCerca(t);
  if (!n) return null;
  return ELEMENTI.find(e => e.s.toLowerCase() === low) || ELEMENTI.find(e => normCerca(e.nome).startsWith(n))
    || ELEMENTI.find(e => normCerca(e.nome).includes(n)) || null;
}
const ctlHTML = () => `<span class="pt-ctl">
    <label class="pt-col"><span>Colora per</span><select class="in">${MODI.map(([k, l]) => `<option value="${k}" ${k === modo ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <span class="pt-q"><input class="in" type="search" placeholder="Cerca elemento" aria-label="Cerca un elemento per nome, simbolo o numero atomico" autocomplete="off" spellcheck="false"><small class="pt-qmsg" role="status" aria-live="polite"></small></span>
  </span>`;

// ---------------------------------------------------------------- la tastiera: il prossimo elemento in una direzione
function passo(z, dr, dc) {
  let [r, c] = POS.get(z);
  for (let i = 0; i < 18; i++) {
    r += dr; c += dc;
    if (r < 1 || r > 10 || c < 1 || c > 18) return null;
    const k = AT.get(`${r},${c}`);
    if (k) return k;
  }
  return null;
}
const capoRiga = (z, fine) => { const r = POS.get(z)[0], cs = [...AT.keys()].filter(k => +k.split(',')[0] === r).map(k => +k.split(',')[1]); return AT.get(`${r},${fine ? Math.max(...cs) : Math.min(...cs)}`); };

// ---------------------------------------------------------------- montare (nel laboratorio o in una finestra)
// box contiene la tavola (tavolaHTML); card è dove va la scheda; tools dove vanno «Colora per» e la ricerca.
// Restituisce select(z) e focus(). Più tavole aperte insieme (laboratorio e finestra) cambiano colore insieme
const APERTE = new Set();
export function mountTavola(box, { card, tools } = {}) {
  const grid = box.querySelector('.ptab');
  if (!grid) return null;
  const tiles = new Map([...grid.querySelectorAll('.pt-tile[data-z]')].map(b => [+b.dataset.z, b]));
  const leg = grid.querySelector('.pt-leg');
  const select = (z, { focus = false } = {}) => {
    const e = BY_Z.get(z) || null;
    scelto = e ? e.z : null;
    for (const b of grid.querySelectorAll('.pt-tile.on')) { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); }
    const b = e && tiles.get(e.z);
    if (b) { b.classList.add('on'); b.setAttribute('aria-pressed', 'true'); }
    for (const [k, t] of tiles) t.tabIndex = k === (scelto ?? 1) ? 0 : -1;   // una sola casella raggiungibile con Tab
    if (card) { card.innerHTML = schedaTavolaHTML(e); const big = card.querySelector('.pt-big'); if (big) colora(big, e); }
    if (b && focus) { b.focus(); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    return b;
  };
  const ricolora = () => {
    grid.dataset.col = colAttr();
    if (card) card.dataset.col = colAttr();
    for (const [z, b] of tiles) { const e = BY_Z.get(z); colora(b, e); b.title = suggerimento(e); }
    if (leg) leg.innerHTML = legendaHTML();
    const big = card?.querySelector('.pt-big');
    if (big && scelto) colora(big, BY_Z.get(scelto));
    const sel = tools?.querySelector('.pt-col select');
    if (sel && sel.value !== modo) sel.value = modo;
  };
  grid.addEventListener('click', ev => { const b = ev.target.closest('.pt-tile[data-z]'); if (b) select(+b.dataset.z); });
  grid.addEventListener('keydown', ev => {
    const b = ev.target.closest?.('.pt-tile[data-z]');
    if (!b) return;
    const z = +b.dataset.z;
    const n = { ArrowRight: () => passo(z, 0, 1), ArrowLeft: () => passo(z, 0, -1), ArrowDown: () => passo(z, 1, 0), ArrowUp: () => passo(z, -1, 0),
      Home: () => capoRiga(z, false), End: () => capoRiga(z, true) }[ev.key];
    if (!n) return;
    ev.preventDefault();
    const k = n();
    if (k) select(k, { focus: true });
  });
  // la legenda: passando su una voce restano piene solo le sue caselle
  const accendi = k => {
    grid.toggleAttribute('data-hl', !!k);
    for (const [z, b] of tiles) { const e = BY_Z.get(z); b.classList.toggle('hl', !!k && (modo === 'fam' ? e.famiglia === k : e.blocco === k)); }
  };
  leg?.addEventListener('pointerover', ev => accendi(ev.target.closest('.pt-li[data-k]')?.dataset.k || null));
  leg?.addEventListener('pointerleave', () => accendi(null));
  leg?.addEventListener('focusin', ev => accendi(ev.target.closest('.pt-li[data-k]')?.dataset.k || null));
  leg?.addEventListener('focusout', () => accendi(null));
  if (tools) {
    tools.innerHTML = ctlHTML();
    tools.querySelector('.pt-col select').addEventListener('change', ev => {
      modo = ev.target.value; salva();
      for (const t of APERTE) if (t.vivo()) t.ricolora(); else APERTE.delete(t);
    });
    const q = tools.querySelector('.pt-q input'), msg = tools.querySelector('.pt-qmsg');
    q.addEventListener('input', () => {
      const e = trova(q.value), vuoto = !q.value.trim();
      msg.textContent = !vuoto && !e ? 'Nessun elemento' : '';
      q.toggleAttribute('aria-invalid', !vuoto && !e);
      if (e) { select(e.z); tiles.get(e.z)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    });
    q.addEventListener('keydown', ev => {
      if (ev.key === 'Enter') { ev.preventDefault(); const e = trova(q.value); if (e) select(e.z, { focus: true }); }
      else if (ev.key === 'Escape' && q.value) { ev.preventDefault(); ev.stopPropagation(); q.value = ''; q.dispatchEvent(new Event('input')); }
    });
  }
  const api = { select, ricolora, vivo: () => grid.isConnected, get scelto() { return scelto; },
    focus() { (grid.querySelector('.pt-tile.on') || tiles.get(1)).focus(); } };
  APERTE.add(api);
  ricolora();
  select(scelto);
  return api;
}

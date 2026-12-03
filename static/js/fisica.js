// ============ LABORATORIO FISICA: IL BLOCCO ```fisica NELLA CHAT ============
// Il tutor scrive solo la scena e i parametri; qui il blocco si legge e si controlla (fisica/blocco.js), l'app calcola
// il moto (fisica/scene) e nella chat compare la scheda: anteprima della scena all'istante iniziale con le forze, i dati,
// i risultati del tutor confrontati con quelli calcolati, le domande dell'esercizio con la risposta nascosta.
// «Apri nel laboratorio» (o un tocco sulla scheda, con il laboratorio a schermo) la porta nel Laboratorio fisica
// (fislab.js), dove si anima e si cambiano i parametri. Caricato solo quando nella chat compare un blocco ```fisica.
import { esc, I } from './util.js';
import { catalogo, leggiBlocco, confronta, FisError, rilevante, MOSTRA_BOOL } from './fisica/blocco.js';
import { simula } from './fisica/scene/index.js';
import { campiona } from './fisica/motore.js';
import { fmt, unitaComoda, fattore, unitaDi } from './fisica/unita.js';
import { creaVista2d, VETTORI } from './fisica/vista2d.js';
import { DISEGNI } from './fisica/disegni2d.js';

// l'icona del laboratorio: un piano inclinato con un blocco e la freccia del peso
export const ICONA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 20h18L3 8z"/><path d="m8.2 9.4 3.3 2.2-2.2 3.3-3.3-2.2z"/><path d="M15 4v6m-2-2 2 2 2-2"/></svg>';

// ---------------------------------------------------------------- dalla descrizione ai calcoli
// code: il testo del blocco (o un oggetto). Restituisce { d, moto, camp } oppure lancia FisError
export async function prepara(code) {
  const cat = await catalogo();
  const d = leggiBlocco(code, cat);
  const moto = simula(d);
  return { d, moto, camp: campiona(moto) };
}
// le opzioni di disegno dalla descrizione (mostra del blocco)
export const opzioniDi = d => ({ forze: true, componenti: false, velocita: false, accelerazione: false, traiettoria: true, assi: 'orizzontali', ...d.mostra });

// ---------------------------------------------------------------- testi comuni (chat e laboratorio)
export const titoloDi = d => d.titolo || d.v.titolo || d.sc.titolo;
export const sottotitoloDi = d => (d.sc.varianti.length > 1 ? `${d.sc.titolo} · ${d.v.titolo}` : d.sc.titolo);
// un valore calcolato, con la sua unità (o il testo, per «cosa succede»)
export function valoreDi(sc, k, x) {
  const g = sc.grandezze[k];
  if (x == null || (typeof x === 'number' && !Number.isFinite(x))) return '—';
  if (g?.tipo === 'testo' || typeof x === 'string') return String(x);
  return g.unita ? fmtIn(x, g.dim, g.unita) : fmtComodo(x, g.dim);
}
// in un'unità scelta dal catalogo (le energie delle particelle in eV o MeV, le masse degli ioni in u)
export const fmtIn = (x, dim, u) => fmt(x / fattore(dim, u), u);
// con il prefisso adatto per cariche, capacità e densità di carica (3,00 nC e non 3,00·10⁻⁹ C)
export const fmtComodo = (x, dim) => { const { u, f } = unitaComoda(dim, [x]); return fmt(x / f, u); };
// i parametri come etichette: «m = 2,00 kg», quelli presi di base più chiari
export function chipsHTML(d) {
  return [...d.v.parametri, ...d.v.iniziali].map(k => {
    const def = d.sc.parametri[k], x = d.p[k];
    if (!rilevante(d.sc, k, d.p)) return '';
    const testo = def.tipo === 'scelta' ? def.valori[x] : fmtComodo(x, def.dim);
    return `<span class="fis-chip${d.dibase.has(k) ? ' base' : ''}" title="${esc(def.nome)}${d.dibase.has(k) ? ' (valore di base)' : ''}"><b>${esc(def.simbolo || k)}</b> ${esc(def.tipo === 'scelta' ? testo : '= ' + testo)}</span>`;
  }).join('') + (d.v.elenchi || []).map(k => elencoChips(d, k)).join('');
}
// gli elementi di un elenco: «q₁ = 3,00 nC in (−0,0400; 0) m», «I₁ = 10,0 A in (…) m», «m₁ = 20,0 u, z = 1»
const PED = '₀₁₂₃₄₅₆₇₈₉';
export function valoreElemento(el, c, x) {
  const def = el.campi[c];
  return def.unita ? fmtIn(x, def.dim, def.unita) : fmtComodo(x, def.dim);
}
function elencoChips(d, k) {
  const el = d.sc.elenchi[k], base = d.dibase.has(k), xs = d.p[k] || [], pr = el.principale || 'q';
  return xs.map((e, i) => {
    const pos = ['x', 'y', 'z'].filter(c => el.campi[c] && (c !== 'z' || e.z)).map(c => fmt(e[c]).replace(/ /g, '')).join('; ');
    const altri = Object.keys(el.campi).filter(c => c !== pr && !['x', 'y', 'z'].includes(c)).map(c => `, ${c} = ${fmt(e[c])}`).join('');
    const s = el.sigla || el.campi[pr]?.simbolo || k[0];
    return `<span class="fis-chip${base ? ' base' : ''}" title="${esc(el.nome)}${base ? ' (valori di base)' : ''}"><b>${esc(s + String(i + 1).replace(/\d/g, c => PED[c]))}</b> = ${esc(valoreElemento(el, pr, e[pr]))}${pos ? ` in (${esc(pos)}) m` : ''}${esc(altri)}</span>`;
  }).join('');
}
// i risultati del tutor confrontati con quelli dell'app
export function verificaHTML(d, moto) {
  if (!d.risultati.length) return '';
  const righe = confronta(d.risultati, moto.riep, d.sc).map(r => {
    const app = valoreDi(d.sc, r.k, r.app);
    const stato = r.stato === 'ok' ? `<i class="fis-ok" aria-label="giusto">${I.check}</i>` : r.stato === 'nd' ? '<i class="fis-nd" aria-label="non calcolato">–</i>' : '<i class="fis-ko" aria-label="diverso">!</i>';
    const diff = r.stato === 'diverso' && r.rel != null ? ` <small>(${r.rel > 0 ? '+' : '−'}${Math.abs(r.rel * 100) >= 10 ? Math.round(Math.abs(r.rel * 100)) : (Math.abs(r.rel * 100)).toFixed(1).replace('.', ',')} %)</small>` : '';
    return `<li class="fis-v-${r.stato}">${stato}<span><b>${esc(d.sc.grandezze[r.k]?.simbolo || r.k)}</b> ${esc(r.nome)}</span>
      <span class="fis-v-n"><span>tutor <b>${esc(r.scritto ?? r.testo)}</b></span><span>app <b>${esc(app)}</b>${diff}</span></span></li>`;
  });
  const ko = righe.filter(r => r.includes('fis-v-diverso')).length;
  return `<div class="fis-verifica${ko ? ' ko' : ''}"><h5>${ko ? `${ko === 1 ? 'Un risultato non torna' : `${ko} risultati non tornano`} con i calcoli dell'app` : 'Risultati del tutor controllati dall\'app'}</h5><ul>${righe.join('')}</ul></div>`;
}
// le domande dell'esercizio: la risposta calcolata dall'app resta nascosta finché non la chiedi
export function domandeHTML(d, moto) {
  if (!d.domande.length) return '';
  return `<div class="fis-domande"><h5>Domande</h5><ol>${d.domande.map(q => `<li><span>${esc(q.testo)}</span>${q.grandezza ? `<details><summary>Mostra il risultato</summary><b>${esc(d.sc.grandezze[q.grandezza]?.simbolo || q.grandezza)} = ${esc(valoreDi(d.sc, q.grandezza, moto.riep[q.grandezza]))}</b></details>` : ''}</li>`).join('')}</ol></div>`;
}
// la legenda dei vettori presenti (colore accanto al nome: il colore non è l'unico segno, c'è anche la lettera)
export function legendaHTML(camp) {
  const tipi = [...new Set(camp.stati.flatMap(S => [...(S.forze || []).map(f => f.tipo), ...(S.cin || []).filter(c => c.tipo === 'E' || c.tipo === 'B').map(c => c.tipo)]))];
  return tipi.length ? `<div class="fis-leg">${tipi.map(t => `<span><i class="fv-k fv-${t}"></i><b>${esc(VETTORI[t].lettera)}${VETTORI[t].pedice ? `<sub>${esc(VETTORI[t].pedice)}</sub>` : ''}</b> ${esc(VETTORI[t].nome)}</span>`).join('')}</div>` : '';
}

// ---------------------------------------------------------------- i valori in righe (pannello, tutor, file salvati)
// i valori all'istante dello stato Sx: [simbolo, nome, valore con l'unità]; le energie già scritte come grandezza della
// scena (es. K in MeV nel ciclotrone) non si ripetono
const NOMI_E = { K: ['K', 'energia cinetica'], Krot: ['K_rot', 'cinetica di rotazione'], Ug: ['U_g', 'potenziale gravitazionale'], Uel: ['U_el', 'potenziale elastica'], Ue: ['U_e', 'potenziale elettrica'], Ed: ['E_d', 'energia dissipata'], W: ['W', 'lavoro della forza esterna'] };
export function valoriIstante(d, Sx) {
  const righe = [];
  for (const [k, c] of Object.entries(d.sc.canali)) if (k !== 'energie' && c.tipo !== 'curva' && typeof Sx.val?.[k] === 'number') righe.push([c.simbolo, c.nome, c.unita ? fmtIn(Sx.val[k], c.dim, c.unita) : fmtComodo(Sx.val[k], c.dim)]);
  const E = Sx.E || {};
  for (const [k, [s, n]] of Object.entries(NOMI_E)) if (typeof E[k] === 'number' && typeof Sx.val?.[k] !== 'number') righe.push([s, n, fmt(E[k], 'J')]);
  return righe;
}
// i risultati calcolati dall'app (le grandezze della variante): [simbolo, nome, valore o testo, chiave]
export const risultatiRighe = (d, riep) => d.v.grandezze.filter(k => riep[k] != null && !(typeof riep[k] === 'number' && !Number.isFinite(riep[k])))
  .map(k => [d.sc.grandezze[k].simbolo || '', d.sc.grandezze[k].nome, valoreDi(d.sc, k, riep[k]), k]);

// ---------------------------------------------------------------- la scena com'è adesso, come blocco ```fisica
// Per «Chiedi al tutor» e per i file .fisica.json: i valori scritti con l'unità dell'app e tutte le cifre (15), così il
// blocco si rilegge identico (blocco.js) e il tutor lo legge come quelli che scrive lui
// (le grandezze con un'unità scelta nel catalogo, come le masse degli ioni in u, si scrivono in quella)
const num = x => Number(Number(x).toPrecision(15));
function conUnita(x, def) {
  if (def?.tipo === 'scelta') return x;
  const u = def?.unita || unitaDi(def?.dim), f = def?.unita ? fattore(def.dim, def.unita) : 1;
  return u ? `${num(x / f)}${u === '°' ? '' : ' '}${u}` : num(x);
}
export function bloccoDi(d, opz = null) {
  const b = { scena: d.scena, variante: d.v.id, titolo: d.titolo };
  for (const campo of ['parametri', 'iniziali']) {
    const o = {};
    for (const k of d.v[campo]) if (d.p[k] !== undefined) o[k] = conUnita(d.p[k], d.sc.parametri[k]);
    if (Object.keys(o).length) b[campo] = o;
  }
  for (const k of d.v.elenchi || []) {
    const campi = d.sc.elenchi[k].campi;
    b[k] = (d.p[k] || []).map(e => Object.fromEntries(Object.entries(e).filter(([c]) => campi[c]).map(([c, x]) => [c, conUnita(x, campi[c])])));
  }
  // cosa si vede: vista, interruttori, assi e grafici (solo le voci che il blocco accetta)
  if (opz) {
    const m = {};
    if (opz.vista === '2d' || opz.vista === '3d') m.vista = opz.vista;
    for (const k of MOSTRA_BOOL) if (typeof opz[k] === 'boolean') m[k] = opz[k];
    if (opz.assi === 'orizzontali' || opz.assi === 'lungo_il_piano') m.assi = opz.assi;
    const gr = (opz.grafici || []).filter(g => d.v.grafici.includes(g)).slice(0, 4);
    if (gr.length) m.grafici = gr;
    b.mostra = m;
  }
  if (d.domande?.length) b.domande = d.domande.map(q => (q.grandezza ? { testo: q.testo, grandezza: q.grandezza } : { testo: q.testo }));
  return b;
}
// le righe di testo con quello che l'app ha calcolato (risultati, eventi, avvisi e, per le scene che si muovono, i
// valori all'istante t): per il tutor e dentro i file salvati
// (gli spazi che non vanno a capo, utili nel pannello, nel testo per il tutor diventano spazi normali)
const riga = ([s, n, x]) => (s ? `${s} = ${x} · ${n}` : `${n}: ${x}`).replace(/\u00a0/g, ' ');
export function calcolatiDi(d, moto, t = 0) {
  const tt = moto.statico ? 0 : Math.max(0, Math.min(moto.T, t)), Sx = moto.stato(tt);
  return {
    risultati: risultatiRighe(d, moto.riep).map(riga),
    eventi: (moto.eventi || []).map(e => `t = ${fmt(e.t, 's')}: ${e.testo}`.replace(/\u00a0/g, ' ')),
    avvisi: [...(d.avvisi || []), ...(moto.avvisi || [])],
    istante: moto.statico ? null : tt,
    valori: [...(Sx.regime ? [`stato: ${Sx.regime}`] : []), ...valoriIstante(d, Sx).map(riga)],
  };
}
const elenco = (tit, xs) => (xs.length ? `${tit}\n${xs.map(x => `- ${x}`).join('\n')}\n` : '');
// il testo da allegare al messaggio per il tutor (<laboratorio-fisica>): la scena e i numeri dell'app
export function allegatoFisica(d, moto, { t = 0, opz = null } = {}) {
  const c = calcolatiDi(d, moto, t);
  return `<laboratorio-fisica>\nLa scena aperta ora nel laboratorio, con i valori scelti dall'utente (i numeri sotto li ha calcolati l'app):\n`
    + '```fisica\n' + JSON.stringify(bloccoDi(d, opz)) + '\n```\n'
    + elenco('Risultati calcolati dall\'app:', c.risultati) + elenco('Eventi:', c.eventi) + elenco('Avvisi:', c.avvisi)
    + (c.istante != null ? elenco(`Valori all'istante mostrato, t = ${fmt(c.istante, 's')}:`, c.valori) : '')
    + '</laboratorio-fisica>';
}

// ---------------------------------------------------------------- i file .fisica.json (nei materiali)
// la scena (il blocco), l'istante e cosa si vede; i numeri calcolati sono una copia per chi legge il file (il tutor):
// riaprendolo, l'app li ricalcola
export const FORMATO = 'life-suite/fisica';
export function fileFisica(d, moto, { t = 0, opz = null } = {}) {
  const c = calcolatiDi(d, moto, t);
  return {
    formato: FORMATO, versione: 1, titolo: titoloDi(d), sottotitolo: sottotitoloDi(d), salvato: new Date().toISOString(),
    scena: bloccoDi(d, opz), istante: c.istante,
    calcolati: { risultati: c.risultati, eventi: c.eventi, avvisi: c.avvisi, valori: c.valori },
  };
}
// un file salvato → { d, t } (o un errore leggibile)
export function leggiFileFisica(testo, cat) {
  if (String(testo).length > 300000) throw new Error('il file è troppo grande');
  let f;
  try { f = JSON.parse(testo); } catch { throw new Error('il file non è un JSON valido'); }
  if (!f || typeof f !== 'object' || f.formato !== FORMATO || !f.scena || typeof f.scena !== 'object') throw new Error('questo file non contiene una scena del Laboratorio fisica');
  const d = leggiBlocco(f.scena, cat);
  return { d, t: Number.isFinite(f.istante) && f.istante > 0 ? f.istante : 0 };
}

// ---------------------------------------------------------------- un SVG in PNG (per Scarica e Salva)
export function svgPng(svg, W, H, scala = 2) {
  return new Promise((ok, ko) => {
    const img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = Math.round(W * scala); c.height = Math.round(H * scala);
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(b => (b ? ok({ blob: b, ext: 'png' }) : ko(new Error('immagine non creata'))), 'image/png');
    };
    img.onerror = () => { URL.revokeObjectURL(url); ko(new Error('immagine non creata')); };
    img.src = url;
  });
}

// ---------------------------------------------------------------- la scheda nella chat
const chiaveDi = code => { let h = 2166136261; for (const ch of String(code)) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return (h >>> 0).toString(36); };

export async function drawFisica(box, code, o = {}) {
  let r;
  try { r = await prepara(code); } catch (e) {
    const errs = e instanceof FisError ? e.errori : [e.message || 'la scena non si riesce a calcolare'];
    box.className = 'viz fis fis-err';
    box.innerHTML = erroreHTML(errs, code, !!o.courseId);
    box._fix = `La scena di fisica che hai scritto non va: \n${errs.map(x => '- ' + x).join('\n')}\nCorreggi il blocco \`\`\`fisica (solo scene e parametri del catalogo), oppure, se la scena non c'è nel laboratorio, spiega a parole o con un blocco svg.`;
    return;
  }
  const { d, moto, camp } = r, base = chiaveDi(code);
  const same = [...(box.closest('.msgs') || document).querySelectorAll('figure.fis')].filter(f => f !== box && f._fis?.base === base).length;
  const key = `${base}.${same}`;
  box.dataset.key = key;
  box._fis = { key, base, code: typeof code === 'string' ? code : JSON.stringify(code), d, moto, camp };
  box._title = titoloDi(d);
  const msgs = box.closest('.msgs'), atEnd = msgs && msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 60;
  box.querySelector('.fis-head').innerHTML = `<i class="fis-ic">${ICONA}</i><span class="circ-t"><b>${esc(titoloDi(d))}</b><small>${esc(sottotitoloDi(d))}</small></span><span class="circ-go">Nel laboratorio ${I.right}</span>`;
  const prev = box.querySelector('.fis-prev');
  prev.textContent = '';
  const v2 = creaVista2d(prev);
  v2.mostra(d, moto, DISEGNI[d.scena], opzioniDi(d), camp);
  box._v2 = v2;
  box._export = async () => { const r2 = v2.el.getBoundingClientRect(); return svgPng(v2.svgAutonomo(), r2.width, r2.height); };
  prev.insertAdjacentHTML('afterend', `${legendaHTML(camp)}<div class="fis-chips">${chipsHTML(d)}</div>
    ${moto.riep.regime ? `<p class="fis-regime">${esc(String(moto.riep.regime)[0].toUpperCase() + String(moto.riep.regime).slice(1))}.</p>` : ''}
    ${verificaHTML(d, moto)}${domandeHTML(d, moto)}
    ${[...d.avvisi, ...moto.avvisi].map(a => `<p class="fis-avv">${esc(a)}</p>`).join('')}`);
  const bar = box.querySelector('.viz-bar');
  bar?.insertAdjacentHTML('afterbegin', `<button type="button" class="btn sm fis-apri" data-fis-open>${ICONA} Apri nel laboratorio</button>`);
  if (atEnd) msgs.scrollTop = msgs.scrollHeight;
  box.dispatchEvent(new CustomEvent('ls:fisica', { bubbles: true }));
}

function erroreHTML(errs, code, conTutor) {
  return `<div class="fis-head"><i class="fis-ic err">${ICONA}</i><span class="circ-t"><b>Non riesco a impostare questa scena</b><small>Laboratorio fisica</small></span></div>
    <ul class="mol-probs">${errs.slice(0, 12).map(e => `<li>${esc(e[0].toUpperCase() + e.slice(1))}.</li>`).join('')}</ul>
    <div class="mol-err-acts">${conTutor ? '<button type="button" class="btn sm" data-fis-fix>Chiedi al tutor di correggerla</button>' : ''}
      <details><summary>Vedi la descrizione</summary><pre><code>${esc(typeof code === 'string' ? code : JSON.stringify(code, null, 1))}</code></pre></details></div>`;
}

// ---------------------------------------------------------------- nelle dispense in PDF: la scena all'istante iniziale
export async function printFisica(code) {
  const { d, moto, camp } = await prepara(code);
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-10000px;top:0;width:640px;height:360px;display:flex';
  document.body.appendChild(host);
  try {
    const v2 = creaVista2d(host);
    v2.mostra(d, moto, DISEGNI[d.scena], opzioniDi(d), camp);
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    v2.frame(0);
    const svg = v2.svgAutonomo();
    v2.dispose();
    // come gli altri disegni delle dispense: un'immagine SVG (resta nitida sulla pagina stampata)
    const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(new Blob([svg], { type: 'image/svg+xml' })); });
    const cap = `${titoloDi(d)} — ${sottotitoloDi(d)}`;
    return `<figure class="svg"><img alt="${esc(cap)}" src="${url}" style="width:72%;aspect-ratio:640/360"><figcaption>${esc(cap)}</figcaption></figure>`;
  } finally { host.remove(); }
}

// ============ QUALE LABORATORIO SI VEDE ============
// Un esame può avere accesi più laboratori (circuiti, molecole, fisica, codice): al centro se ne vede uno alla volta,
// con il selettore «Circuiti | Molecole | Fisica | Codice» in cima. Passa da solo all'ultimo circuito, molecola o scena arrivati
// nella chat (il codice no: in programmazione ne arriva di continuo; si apre dal selettore o con «Apri nel
// laboratorio»); quello che scegli a mano resta finché non arriva un blocco di un altro tipo. La scelta vale per questo
// esame e finché la pagina è aperta.
import { applyChat } from './split.js';

const scelto = new Map();   // id dell'esame → 'circ' | 'mol' | 'fis' | 'code'
const NOMI = { circ: 'Circuiti', mol: 'Molecole', fis: 'Fisica', code: 'Codice' };

export const labVisibile = cid => scelto.get(cid) || null;
// più di un laboratorio a schermo (allora i laboratori si danno il cambio)
export const piuLab = () => document.querySelectorAll('.lab-stage[data-lab]').length > 1;
// il selettore, nell'intestazione di ognuno dei laboratori accesi (presenti, nell'ordine circ, mol, fis, code)
export const selettoreHTML = (attivo, presenti = ['circ', 'mol']) => `<div class="lab-which seg" role="tablist" aria-label="Laboratorio da mostrare">
  ${presenti.map(k => `<button type="button" role="tab" data-lab-which="${k}" class="${attivo === k ? 'on' : ''}">${NOMI[k]}</button>`).join('\n  ')}</div>`;
// nel data-lk dei laboratori: 0/1 come prima che ci fossero codice e fisica (così il disegno di un esame senza codice e
// senza fisica non cambia)
export const lkLabs = labs => (labs.includes('code') || labs.includes('fis') ? labs.join(',') : String(+(labs.length > 1)));
export function mostraLab(which, cid) {
  const stages = [...document.querySelectorAll('.lab-stage[data-lab]')];
  if (stages.length < 2 || !stages.some(s => s.dataset.lab === which)) return;
  if (cid) scelto.set(cid, which);
  stages.forEach(s => { s.hidden = s.dataset.lab !== which; });
  document.querySelectorAll('[data-lab-which]').forEach(b => { b.classList.toggle('on', b.dataset.labWhich === which); b.setAttribute('aria-selected', b.dataset.labWhich === which); });
  applyChat(stages[0].closest('.tutor'));   // con la tavola periodica a schermo la chat ha la sua larghezza (split.js)
  document.dispatchEvent(new CustomEvent('ls:labshow', { detail: { which } }));
}
// all'apertura, senza una scelta: il laboratorio dell'ultimo blocco della chat (o il primo acceso)
export function sceltaIniziale(cid) {
  if (scelto.has(cid)) return mostraLab(scelto.get(cid));
  const figs = [...document.querySelectorAll('#tutor-chat figure.circ, #tutor-chat figure.mol, #tutor-chat figure.fis')];
  const last = figs[figs.length - 1], primo = document.querySelector('.lab-stage[data-lab]')?.dataset.lab;
  const vuole = last ? (last.classList.contains('mol') ? 'mol' : last.classList.contains('fis') ? 'fis' : 'circ') : primo;
  mostraLab(document.querySelector(`.lab-stage[data-lab="${vuole}"]`) ? vuole : primo);
}

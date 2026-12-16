// ============ Eliminare più eventi insieme ============
// Una sola strada per tutte le eliminazioni multiple: la selezione dell'Agenda, «Elimina tutto il gruppo» e la scheda
// proposta dal tutor e dall'Assistente. Gli eventi vanno nel cestino (si possono rimettere) e la notifica offre «Annulla».
import { S, api, changed, loadAll, catColor } from './store.js';
import { esc, I, modal, toast, fmtShort, parse } from './util.js';

export const ANNULLA_MS = 10000;     // quanto resta la notifica con «Annulla»

const quando = e => `${fmtShort(e.date)} ${parse(e.date).getFullYear()} · ${e.all_day || !e.start ? 'tutto il giorno' : esc(e.start) + (e.end ? '–' + esc(e.end) : '')}`;

// l'elenco degli eventi (data, ora, titolo, esame): solo testo, tutto con esc()
export function elencoHTML(evs) {
  return `<ul class="sel-list">${evs.map(e => {
    const corso = e.course || S.courses.find(c => c.id === e.course_id)?.name || '';
    return `<li style="--k:${catColor(e.category)}"><span class="sel-dot"></span><div class="grow"><b>${esc(e.title)}</b>
      <small>${quando(e)}${e.category ? ' · ' + esc(e.category) : ''}${corso ? ' · ' + esc(corso) : ''}</small></div></li>`;
  }).join('')}</ul>`;
}

const nEventi = n => `${n} ${n === 1 ? 'evento' : 'eventi'}`;

// La conferma con l'elenco. Restituisce true solo se l'utente preme «Elimina».
export function confermaElimina(evs, { titolo, nota = '' } = {}) {
  return new Promise(res => {
    let scelta = false;
    const m = modal({
      title: esc(titolo || `Eliminare ${nEventi(evs.length)}?`),
      body: `<p class="sel-note">${nota || 'Finiranno nel cestino: subito dopo potrai premere «Annulla», oppure riaverli da Impostazioni → Dati e backup.'}</p>${elencoHTML(evs)}`,
      footer: `<button class="btn ghost" data-close>Annulla</button><button class="btn danger" data-ok>${I.trash} Elimina ${nEventi(evs.length)}</button>`,
      onClose: () => res(scelta),
    });
    m.el.querySelector('[data-ok]').onclick = () => { scelta = true; m.close(); };
  });
}

// Manda nel cestino gli eventi (id) e toglie dalla pagina quelli eliminati. Restituisce quanti ne ha eliminati.
export async function eliminaEventi(ids) {
  const r = await api('agenda/eventi/elimina', { method: 'POST', body: { ids } });
  const via = new Set(r.eliminati.map(x => x.id).concat(r.mancanti));
  S.events = S.events.filter(e => !via.has(e.id));
  changed('events');
  const n = r.eliminati.length;
  if (n) {
    const trash = r.eliminati.map(x => x.trash_id);
    toast(`${nEventi(n)} ${n === 1 ? 'eliminato' : 'eliminati'} · ${n === 1 ? 'è' : 'sono'} nel cestino`, '', { action: 'Annulla', ms: ANNULLA_MS, onAction: () => ripristina(trash) });
  } else toast('Gli eventi non c\'erano più', 'err');
  return n;
}

async function ripristina(trash_ids) {
  try {
    const r = await api('agenda/eventi/ripristina', { method: 'POST', body: { trash_ids } });
    await loadAll();
    toast(r.errori.length ? `Rimessi ${r.ripristinati} su ${trash_ids.length}: ${r.errori[0]}` : `${nEventi(r.ripristinati)} ${r.ripristinati === 1 ? 'rimesso' : 'rimessi'} in agenda ✓`, r.errori.length ? 'err' : '');
  } catch (e) { toast(e.message, 'err'); }
}

// conferma con l'elenco e poi elimina; true se è stato eliminato qualcosa
export async function eliminaConConferma(evs, opz = {}) {
  if (!evs.length) return false;
  if (!await confermaElimina(evs, opz)) return false;
  try { return (await eliminaEventi(evs.map(e => e.id))) > 0; } catch (e) { toast(e.message, 'err'); return false; }
}

// gli eventi creati insieme a questo (stesso gruppo), compreso lui
export const delGruppo = ev => ev?.group_id ? S.events.filter(e => e.group_id === ev.group_id) : [];

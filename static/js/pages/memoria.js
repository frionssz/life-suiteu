// ============ MEMORIA: le schede di tutti gli esami e il ripasso di oggi ============
// Il secondo cervello visto tutto insieme: quante schede ripassare oggi (per esame), le statistiche, tutte le schede con
// ricerca e filtri, le impostazioni del ripasso. La logica sta in ../memoria.js; i palazzi della memoria arriveranno qui.
import { S } from '../store.js';
import { I } from '../util.js';
import { secHead, emptyState } from './suite.js';
import { memOn, todayRowsHTML, totalToDo, totalCards, cardListHTML, mountCardList, mountCardStats, I_PALACE } from '../memoria.js';
import { palacesHTML, mountPalaces } from '../palazzi.js';

export function render(view) {
  if (!memOn()) {
    view.innerHTML = `<section class="card glass span-12">${emptyState(I.brain, 'Memoria in arrivo', 'Le schede e il ripasso saranno disponibili dopo il riavvio del server della Life SuiteU.')}</section>`;
    return;
  }
  const m = S.memoria, n = totalToDo(), tot = totalCards(), rows = todayRowsHTML({ all: true });
  const fatti = m.fatti_oggi, serie = m.serie?.giorni || 0;
  const sub = n ? `${n === 1 ? 'Una scheda ti aspetta' : `${n} schede ti aspettano`} oggi${fatti ? `, ne hai già ripassate ${fatti}` : ''}.`
    : tot ? (fatti ? `Ripasso di oggi finito: ${fatti} valutazion${fatti === 1 ? 'e' : 'i'}. Torna domani.` : 'Oggi non c\'è niente da ripassare.')
      : 'Qui raccogli i concetti da ricordare di tutti gli esami. Ogni scheda torna quando stai per dimenticarla.';
  view.innerHTML = `<section class="memo-hero glass span-12">
      <span class="sb-ic sb-blue memo-ic" aria-hidden="true">${I.brain}</span>
      <div class="memo-txt"><h2>Memoria</h2><p>${sub}</p></div>
      <div class="memo-acts">
        ${serie ? `<span class="memo-streak" title="Giorni di fila con almeno un ripasso">${I.bolt}<b>${serie}</b> giorn${serie === 1 ? 'o' : 'i'} di fila</span>` : ''}
        <a class="icon-btn" href="/docs/guida-memoria.pdf" target="_blank" rel="noopener" title="Guida alla Memoria (PDF)" aria-label="Guida alla Memoria (PDF)">${I.bookOpen}</a>
        <button type="button" class="icon-btn" data-mem-set title="Impostazioni del ripasso" aria-label="Impostazioni del ripasso">${I.gear}</button>
        <button type="button" class="btn ghost" data-sk-new>${I.plus} Nuova scheda</button>
        ${n ? `<button type="button" class="btn accent" data-rv-all>${I.brain} Ripassa tutto <span class="rip-n">${n}</span></button>` : ''}
      </div></section>
    <section class="card glass span-4 memo-side">
      ${secHead(I.calCheck, 'red', 'Ripasso di oggi', { count: n ? `${n} da fare` : '' })}
      ${rows ? `<div class="rip-list">${rows}</div>` : emptyState(I.cards, 'Nessuna scheda', 'Apri un esame nello Studio AI e crea le prime schede, oppure salvale dal tutor, dalle flashcard e dai quiz.', `<a class="btn tint sm" href="#/studio">Studio AI ${I.right}</a>`)}
      <div data-skstats="*"></div>
    </section>
    <section class="card glass span-8 memo-all">
      ${secHead(I.cards, 'blue', 'Tutte le schede', { count: tot ? String(tot) : '' })}
      ${cardListHTML('*')}
    </section>
    <section class="card glass span-12 memo-pal">
      ${secHead(I_PALACE, 'violet', 'Palazzi della memoria', { sub: 'Luoghi che conosci bene: a ogni postazione un concetto e un\'immagine vivida. Passeggiata per impararli, Richiamo per ripassarli.', right: `<button type="button" class="btn tint sm" data-pal-new>${I.plus} Palazzo</button>` })}
      ${palacesHTML()}
    </section>`;
  mountCardStats(view.querySelector('[data-skstats]'), null);
  mountCardList(view.querySelector('[data-sklist]'), { courseId: null });
  mountPalaces(view.querySelector('[data-pal-list]'));
}

export function bind() { }

export const title = 'Memoria';
export const subtitle = 'Schede e ripasso';

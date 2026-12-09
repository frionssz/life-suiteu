// Google Gemini: il primo collegamento guidato (3 passi, per chi non sa cos'è una chiave API) e l'avviso sulla privacy.
// Si carica solo quando serve (import() da ai.js e settings.js). La chiave non torna mai alla pagina: il passo 3 la
// manda al server, che la prova e la salva solo se funziona. Le richieste a Google partono solo dal server.
import { S, api, saveSettings, changed } from './store.js';
import { $, esc, safeUrl, modal, toast } from './util.js';

// indirizzi ufficiali, controllati il 7 dicembre 2026 (ai.google.dev ora rimanda a aistudio.google.com/docs)
export const LINK_GEMINI = {
  chiavi: 'https://aistudio.google.com/apikey',
  guida_chiavi: 'https://aistudio.google.com/docs/api-key',
  prezzi: 'https://aistudio.google.com/docs/pricing',
  termini: 'https://aistudio.google.com/docs/terms',
};
const GUIDA = '/docs/guida-gemini.pdf';   // la guida dell'app (un percorso nostro: safeUrl accetta solo http(s), quindi non passa di lì)
const a = (href, testo) => `<a href="${esc(safeUrl(href))}" target="_blank" rel="noopener noreferrer">${testo}</a>`;

// l'avviso sempre visibile accanto al fornitore (con il piano a pagamento si toglie: resta nella guida)
export const PRIVACY_BREVE = 'Con il piano gratuito Google può usare quello che mandi a Gemini (domande, appunti, allegati, materiali) per migliorare i suoi prodotti. Non mandare materiali personali o riservati.';
export function avvisoPrivacyHTML() {
  return `<div class="note gm-privacy" role="note"><b>Privacy · piano gratuito.</b> Con la chiave del piano gratuito Google può usare i contenuti che mandi (domande, appunti, allegati, materiali) per migliorare i suoi prodotti, e alcune persone possono leggerli; con il piano a pagamento no. Consiglio: non mandare materiali personali o riservati con il piano gratuito. ${a(LINK_GEMINI.termini, 'Termini di Gemini')} · ${a(LINK_GEMINI.prezzi, 'Prezzi')}</div>`;
}

// la finestra della prima volta che si sceglie Gemini: true con «Ho capito» (e non si chiede più), false se si chiude
export function confermaPrivacy() {
  if (S.settings?.ai?.gemini_avviso_visto) return Promise.resolve(true);
  return new Promise(res => {
    let ok = false;
    const m = modal({
      title: 'Prima di usare Gemini',
      body: `<div class="gm-conferma"><p>Gemini è il servizio di intelligenza artificiale di Google. La Life SuiteU gli manda le tue domande, gli appunti, gli allegati e i materiali che scegli.</p>
        <ul><li><b>Piano gratuito:</b> Google può usare questi contenuti per migliorare i suoi prodotti, e alcune persone possono leggerli.</li>
        <li><b>Piano a pagamento:</b> Google non li usa per migliorare i prodotti.</li></ul>
        <p>Consiglio: con il piano gratuito non mandare materiali personali o riservati.</p>
        <p class="muted">${a(LINK_GEMINI.termini, 'Termini di Gemini')} · ${a(LINK_GEMINI.prezzi, 'Prezzi e piani')}</p></div>`,
      footer: `<button class="btn ghost" data-close>Annulla</button><button class="btn accent" data-ok>Ho capito</button>`,
      onClose: () => res(ok),
    });
    m.el.querySelector('[data-ok]').addEventListener('click', async () => {
      try { await saveSettings({ ai: { gemini_avviso_visto: true } }); ok = true; m.close(); }
      catch (err) { toast(err.message, 'err'); }
    });
  });
}

// ---------------------------------------------------------------- i disegni dei tre passi (SVG, colori del tema)
const SVG = {
  // una finestra del browser con il pulsante «Crea chiave API»
  crea: `<svg viewBox="0 0 220 120" aria-hidden="true"><rect x="6" y="8" width="208" height="104" rx="10" class="gs-carta"/>
    <rect x="6" y="8" width="208" height="20" rx="10" class="gs-barra"/><rect x="6" y="20" width="208" height="8" class="gs-barra"/>
    <circle cx="20" cy="18" r="3.5" class="gs-p1"/><circle cx="31" cy="18" r="3.5" class="gs-p2"/><circle cx="42" cy="18" r="3.5" class="gs-p3"/>
    <rect x="56" y="13" width="120" height="10" rx="5" class="gs-campo"/>
    <rect x="22" y="42" width="90" height="8" rx="4" class="gs-riga"/><rect x="22" y="56" width="130" height="6" rx="3" class="gs-riga2"/>
    <rect x="22" y="80" width="98" height="22" rx="11" class="gs-bott"/><text x="71" y="95" text-anchor="middle" class="gs-tbott">Crea chiave API</text>
    <path d="M128 98 l12 -4 l-4 12 z" class="gs-cursore"/></svg>`,
  // la chiave con l'icona «copia»
  copia: `<svg viewBox="0 0 220 120" aria-hidden="true"><rect x="14" y="34" width="192" height="40" rx="10" class="gs-carta"/>
    <circle cx="40" cy="54" r="11" class="gs-chiave" fill="none" stroke-width="5"/><path d="M51 54 h24 m-7 0 v8 m-8 -8 v6" class="gs-chiave" stroke-width="5" fill="none" stroke-linecap="round"/>
    <text x="88" y="59" class="gs-codice">AIza·····················</text>
    <rect x="160" y="84" width="40" height="26" rx="7" class="gs-bott"/><rect x="171" y="89" width="12" height="14" rx="2" class="gs-icona"/><rect x="176" y="93" width="12" height="14" rx="2" class="gs-icona"/></svg>`,
  // il campo della Life SuiteU con la chiave incollata e la spunta
  incolla: `<svg viewBox="0 0 220 120" aria-hidden="true"><rect x="10" y="20" width="200" height="82" rx="12" class="gs-carta"/>
    <text x="24" y="42" class="gs-etichetta">Chiave di Gemini</text>
    <rect x="22" y="50" width="140" height="26" rx="8" class="gs-campo"/><text x="32" y="67" class="gs-codice">••••••••••••••</text>
    <circle cx="186" cy="63" r="15" class="gs-ok"/><path d="M178 63 l6 6 l11 -12" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="24" y="94" class="gs-etichetta gs-verde">Collegato ✓</text></svg>`,
};

const PASSI = [
  { titolo: 'Crea la tua chiave gratuita', svg: SVG.crea, testo: () => `<p>Una <b>chiave API</b> è un codice personale che permette alla Life SuiteU di usare Gemini a tuo nome, come una password fatta per le app. Si crea gratis:</p>
      <ol><li>premi il pulsante qui sotto: si apre Google AI Studio;</li><li>accedi con il tuo account Google e accetta i termini;</li><li>premi <b>«Crea chiave API»</b> (in inglese «Create API key»).</li></ol>
      <p><a class="btn accent sm" href="${esc(safeUrl(LINK_GEMINI.chiavi))}" target="_blank" rel="noopener noreferrer">Apri Google AI Studio</a></p>` },
  { titolo: 'Copia la chiave', svg: SVG.copia, testo: () => `<p>Google ti mostra la chiave: è un <b>codice lungo</b> di lettere e numeri. Copiala <b>per intero</b> con l'icona di copia accanto (o selezionala tutta e Cmd+C).</p>
      <p class="gm-attenzione"><b>Non darla a nessuno</b> e non pubblicarla: chi ce l'ha usa i tuoi limiti gratuiti o il tuo credito. Se pensi che qualcuno l'abbia vista, cancellala su Google AI Studio e creane una nuova.</p>` },
  { titolo: 'Incollala qui', svg: SVG.incolla, testo: () => `<p>Incolla la chiave nel campo: la Life SuiteU la prova subito.</p>
      <div class="row"><input class="in grow" type="password" id="gp-chiave" placeholder="Incolla qui la chiave" autocomplete="off" spellcheck="false" aria-label="Chiave di Gemini"><button class="btn dark sm" id="gp-prova">Prova la chiave</button></div>
      <p id="gp-esito" class="gm-stato muted" role="status"></p>
      <p class="muted" style="font-size:12px">La chiave resta solo su questo computer: non torna al browser e non finisce nei backup scaricati.</p>` },
];

const GRATIS = `<details class="gm-gratis"><summary>Gratis o a pagamento?</summary>
  <p><b>Gratis:</b> con il piano gratuito usi i modelli Flash entro dei limiti di richieste al minuto e al giorno, che per studiare di solito bastano. Se li superi, la Life SuiteU te lo dice e puoi riprovare più tardi o usare un altro fornitore.</p>
  <p><b>A pagamento:</b> attivando la fatturazione su Google AI Studio hai limiti più alti e i modelli migliori, e paghi a consumo, in base a quanto usi.</p>
  <p>${a(LINK_GEMINI.prezzi, 'Prezzi e limiti aggiornati su Google AI Studio')}</p></details>`;

// la procedura: true se alla fine c'è una chiave che funziona (salvata dal server), false se si chiude prima
export function apriProcedura({ guida = false } = {}) {
  return new Promise(res => {
    let passo = 0, collegato = false;
    const m = modal({
      title: 'Collega Google Gemini',
      wide: true,
      body: `<div class="gm-proc"><ol class="gm-passi" aria-label="Passi">${PASSI.map((p, i) => `<li data-gp="${i}"><span>${i + 1}</span>${esc(p.titolo)}</li>`).join('')}</ol>
        <div class="gm-corpo" id="gp-corpo"></div>${GRATIS}
        <p class="muted gm-piede">${guida ? `<a href="${GUIDA}" target="_blank" rel="noopener">Guida completa</a>` : a(LINK_GEMINI.guida_chiavi, 'Guida completa')} · Si usa solo la tua chiave API: l'abbonamento Google (AI Plus, Pro, Ultra) non si può collegare a un'app come questa.</p></div>`,
      footer: `<button class="btn ghost" id="gp-indietro">Indietro</button><button class="btn accent" id="gp-avanti">Avanti</button>`,
      onClose: () => res(collegato),
    });
    const el = m.el;
    const disegna = () => {
      const p = PASSI[passo];
      $('#gp-corpo', el).innerHTML = `<div class="gm-figura">${p.svg}</div><div class="gm-testo"><h3>Passo ${passo + 1} · ${esc(p.titolo)}</h3>${p.testo()}</div>`;
      el.querySelectorAll('[data-gp]').forEach(li => { li.classList.toggle('on', +li.dataset.gp === passo); li.classList.toggle('fatto', +li.dataset.gp < passo); });
      $('#gp-indietro', el).style.visibility = passo ? 'visible' : 'hidden';
      $('#gp-avanti', el).textContent = passo < 2 ? 'Avanti' : collegato ? 'Fine' : 'Chiudi';
      if (passo === 2) setTimeout(() => $('#gp-chiave', el)?.focus(), 60);
    };
    const prova = async () => {
      const campo = $('#gp-chiave', el), esito = $('#gp-esito', el), k = campo?.value.trim() || '';
      if (!k) { esito.className = 'gm-stato ko'; esito.textContent = 'Incolla prima la chiave nel campo.'; return; }
      esito.className = 'gm-stato muted'; esito.textContent = 'Provo la chiave…';
      try {
        const x = await api('ai/gemini/prova', { method: 'POST', body: { chiave: k } });
        if (x.status) { S.ai = x.status; changed('ai'); }
        if (!x.ok) { esito.className = 'gm-stato ko'; esito.textContent = x.motivo; return; }
        collegato = true; campo.value = '';
        await saveSettings({});
        esito.className = 'gm-stato ok';
        esito.textContent = `Collegato ✓ · ${x.modelli === 1 ? '1 modello disponibile' : `${x.modelli} modelli disponibili`}`;
        $('#gp-avanti', el).textContent = 'Fine';
      } catch (err) { esito.className = 'gm-stato ko'; esito.textContent = err.message; }
    };
    el.addEventListener('click', e => {
      if (e.target.closest('#gp-indietro') && passo > 0) { passo--; disegna(); }
      else if (e.target.closest('#gp-avanti')) { if (passo < 2) { passo++; disegna(); } else m.close(); }
      else if (e.target.closest('#gp-prova')) prova();
      else { const li = e.target.closest('[data-gp]'); if (li) { passo = +li.dataset.gp; disegna(); } }
    });
    // incollata la chiave, la prova parte da sola
    el.addEventListener('paste', e => { if (e.target.id === 'gp-chiave') setTimeout(prova, 30); });
    el.addEventListener('keydown', e => { if (e.target.id === 'gp-chiave' && e.key === 'Enter') { e.preventDefault(); prova(); } });
    disegna();
  });
}

// scegliere Gemini (fornitore, riga di un'attività, chat, riserva): la prima volta la conferma sulla privacy, poi, se
// manca la chiave, la procedura. true = si può usare Gemini
export async function preparaGemini({ guida = false } = {}) {
  if (!await confermaPrivacy()) return false;
  if (S.settings?.ai?.has_gemini_key) return true;
  return apriProcedura({ guida });
}

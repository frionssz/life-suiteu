// ============ impostazioni ============
import { S, api, saveSettings, changed, loadAll, restoreTrash, dispositivo } from './store.js';
import { $, $$, esc, safeColor, safeUrl, I, modal, toast, confirmBox, debounce, MESI } from './util.js';
import { PROVIDER_LABEL, loadModels, syncModelUI, gruppiHTML, overrideOf, capacitaLocale } from './ai.js';
import { widgetPane, montaWidgetPane } from './widgets-impostazioni.js';
import { studioPane, montaStudioPane } from './studio-impostazioni.js';
import { montaIndici } from './indici.js';

// ogni tema: nome, colore dello sfondo (tinta unita, vedi app.css) e colore principale
export const THEMES = {
  terracotta: ['Terracotta', '#f6efea', '#e0705a'], aurora: ['Aurora', '#eeebf8', '#7b61ff'],
  oceano: ['Oceano', '#eaf0f8', '#007aff'], salvia: ['Salvia', '#ebf2ed', '#2f9e63'],
  sabbia: ['Sabbia', '#f5f0e6', '#c2861d'], notte: ['Notte', '#0e0f1c', '#8f7bff'],
};
// nel tema chiaro (dal 30/11/2026) il fondo è grigio chiarissimo per tutti e gli accenti sono più vivi (vedi app.css)
const LIGHT = { terracotta: '#cf471f', aurora: '#745cf2', oceano: '#1e72e0', salvia: '#228552', sabbia: '#a8651f' };
const swatch = (k, bg, ac) => { const l = document.documentElement.dataset.mode !== 'dark' && LIGHT[k]; return l ? ['#f2f2f7', l] : [bg, ac]; };
const mq = window.matchMedia('(prefers-color-scheme: dark)');

export function applyTheme(t = S.settings?.theme || {}) {
  const r = document.documentElement;
  r.dataset.theme = t.preset || 'terracotta';
  const dark = t.preset === 'notte' || t.mode === 'scuro' || (t.mode !== 'chiaro' && mq.matches);
  r.dataset.mode = dark ? 'dark' : 'light';
  // stile della barra laterale: «opaco» (di base) o «vetro» (vedi app.css, variabili --sb-*)
  r.dataset.sbar = t.side === 'vetro' ? 'vetro' : 'opaco';
  const bg = $('.bg');
  // lo sfondo attivo è l'id di un'immagine della galleria (salvato nel tema, quindi uguale su tutti i dispositivi);
  // un id che non c'è più (eliminato, o arrivato da un vecchio backup) vuol dire «nessuna immagine»
  // (server non ancora riavviato dopo l'aggiornamento: niente galleria, vale lo sfondo unico di prima)
  const id = t.bg_image, prima = S.backgrounds === undefined, has = !!id && (prima || S.backgrounds.some(b => b.id === id));
  if (has) { bg.style.backgroundImage = prima ? `url(/api/background?v=${encodeURIComponent(id)})` : `url(/api/backgrounds/${encodeURIComponent(id)}/file)`; bg.classList.add('has-image'); }
  else { bg.style.backgroundImage = ''; bg.classList.remove('has-image'); }
  const meta = document.querySelector('meta[name=theme-color]'); if (meta) meta.content = getComputedStyle(r).getPropertyValue('--bg-base').trim();
}
mq.addEventListener?.('change', () => applyTheme());

const TABS = [['generale', 'Generale', I.user], ['aspetto', 'Aspetto', I.palette], ['widget', 'Widget', I.widgets], ['ai', 'Intelligenza artificiale', I.spark], ['studio', 'Studio', I.clock], ['sicurezza', 'PIN e sicurezza', I.shield], ['codice', 'Laboratorio codice', I.code], ['dati', 'Dati e backup', I.db], ['guide', 'Guide', I.bookOpen]];

function generale() {
  const s = S.settings;
  return `<label class="f">Il tuo nome<input class="in" id="s-name" value="${esc(s.name)}" placeholder="Come vuoi essere chiamato?"></label>
    <h4>Città per il meteo</h4>
    <div class="row"><input class="in grow" id="s-city" placeholder="Cerca una città…" value="${esc(s.city?.name || '')}"><button class="btn dark" id="s-citygo">${I.search} Cerca</button></div>
    <div class="muted" style="font-size:12px">${s.city?.label ? `Attuale: <b>${esc(s.city.label)}</b>` : 'Nessuna città impostata.'}</div>
    <div class="city-res" id="s-cityres"></div>
    <h4>Categorie degli eventi</h4>
    <div class="list" id="s-cats">${(s.categories || []).map((c, i) => `<div class="cat-row" data-i="${i}" data-orig="${esc(c.name)}"><input type="color" value="${esc(safeColor(c.color))}" data-cc><input class="in" value="${esc(c.name)}" data-cn><button class="x-btn" data-cdel title="Rimuovi">${I.trash}</button></div>`).join('')}</div>
    <button class="btn ghost sm" id="s-catadd" style="align-self:flex-start">${I.plus} Aggiungi categoria</button>`;
}

function aspetto() {
  const t = S.settings.theme;
  return `<h4>Tema</h4><div class="themes">${Object.entries(THEMES).map(([k, [n, ...c]]) => { const [bg, ac] = swatch(k, ...c); return `<button class="theme-opt ${t.preset === k ? 'on' : ''}" data-th="${k}"><i style="background:${bg}"><b style="background:${ac}"></b></i>${n}</button>`; }).join('')}</div>
    <h4>Stile icone <small class="h4-sub">barra laterale e titoli della Suite</small></h4><div class="sbars">${[['opaco', 'Opaco', 'Rilievo morbido, superficie opaca'], ['vetro', 'Vetro', 'Vetro scuro, riquadri tinti e luminosi']].map(([k, n, d]) => `<button class="sbar-opt ${(t.side || 'opaco') === k ? 'on' : ''}" data-sbar-opt="${k}" title="${d}">
      <span class="sbar-bd"><span class="sbar-prev ${k}"><i class="sb-ic">${I.sidebar}</i><i class="sb-ic sb-orange">${I.home}</i><i class="sb-ic sb-red">${I.cal}</i><i class="sb-ic sb-violet">${I.sheet}</i><i class="sb-ic sb-round sb-gold">${I.plus}</i></span></span>${n}</button>`).join('')}</div>
    <h4>Modalità</h4><div class="seg" id="s-mode" style="align-self:flex-start">${[['auto', 'Automatica'], ['chiaro', 'Chiara'], ['scuro', 'Scura']].map(([k, l]) => `<button data-m="${k}" class="${(t.mode || 'auto') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <h4>Immagine di sfondo</h4>${galleria(t)}`;
}
// la galleria degli sfondi: «Nessuna immagine» (il colore del tema) e le immagini salvate, quella attiva evidenziata.
// Ogni miniatura ha il cestino: solo lì un'immagine si elimina davvero (va nel cestino dell'app, recuperabile)
const BG_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
function galleria(t) {
  if (S.backgrounds === undefined) return '<div class="note">La galleria degli sfondi sarà disponibile dopo il riavvio del server della Life SuiteU. Lo sfondo di adesso resta com\'è.</div>';
  const bgs = S.backgrounds, cur = bgs.some(b => b.id === t.bg_image) ? t.bg_image : '';
  const base = 'var(--bg-base)';   // il colore vero del fondo (chiaro o scuro)
  const dims = b => (b.width && b.height ? ` · ${b.width}×${b.height}` : '');
  return `<div class="bgs" role="radiogroup" aria-label="Immagine di sfondo">
      <div class="bg-opt ${cur ? '' : 'on'}"><button type="button" class="bg-pick" data-bgset="" role="radio" aria-checked="${!cur}"><i class="bg-none" style="background:${base}"></i></button><span>Nessuna immagine</span></div>
      ${bgs.map(b => `<div class="bg-opt ${b.id === cur ? 'on' : ''}"><button type="button" class="bg-pick" data-bgset="${b.id}" role="radio" aria-checked="${b.id === cur}" title="${esc(b.filename || 'Sfondo')}${dims(b)}"><img src="/api/backgrounds/${b.id}/thumb" alt="" loading="lazy" decoding="async"></button>
        <span>${esc((b.filename || 'Sfondo').replace(/\.[a-z0-9]+$/i, ''))}</span>
        <button type="button" class="bg-del" data-bgdel="${b.id}" title="Elimina (va nel cestino)" aria-label="Elimina ${esc(b.filename || 'sfondo')}">${I.trash}</button></div>`).join('')}
    </div>
    <div class="row"><button class="btn ghost" id="s-bgup">${I.upload} Aggiungi immagine</button>${cur ? `<button class="btn ghost" id="s-bgoff">Togli sfondo</button>` : ''}<input type="file" accept="${BG_TYPES.join(',')}" id="s-bgfile" hidden></div>
    <div class="muted" style="font-size:12px;line-height:1.5">Al posto della tinta unita puoi mettere una tua foto: si vede tra un pannello e l'altro. Le immagini restano qui: «Togli sfondo» torna al colore del tema senza cancellarle, il cestino su una miniatura la manda nel cestino dell'app (Dati e backup). JPG, PNG, WebP, GIF o AVIF, fino a 15 MB.</div>`;
}
// la miniatura (JPG largo 360 px) e le misure vere, fatte dal browser da un file scelto o da un'immagine già salvata
async function miniatura(src) {
  const url = typeof src === 'string' ? src : URL.createObjectURL(src);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight, tw = Math.min(360, w), th = Math.max(1, Math.round(h * tw / w));
    const c = document.createElement('canvas'); c.width = tw; c.height = th;
    c.getContext('2d').drawImage(img, 0, 0, tw, th);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
    return { blob, w, h };
  } finally { if (typeof src !== 'string') URL.revokeObjectURL(url); }
}
const putThumb = (id, th) => api(`backgrounds/${id}/thumb`, { method: 'PUT', raw: th.blob, headers: { 'X-Width': th.w, 'X-Height': th.h } });

function aiPane() {
  const a = S.settings.ai, ok = S.ai || {};
  const prov = (k, title, desc, badge) => `<label class="switch" style="align-items:flex-start;cursor:pointer;${a.provider === k ? 'outline:2px solid var(--accent)' : ''}">
    <span style="display:flex;flex-direction:column;gap:3px"><span>${title} ${badge || ''}</span><span class="muted" style="font-weight:500;font-size:12px;line-height:1.45">${desc}</span></span>
    <input type="radio" name="prov" value="${k}" ${a.provider === k ? 'checked' : ''} style="accent-color:var(--accent);width:18px;height:18px;flex:none"></label>`;
  return `<h4>Fornitore predefinito <small class="h4-sub">per le attività a cui non scegli un modello</small></h4>
    ${prov('claude_code', 'Claude Code · piano Pro', 'Usa Claude Code installato sul ' + dispositivo() + ' e i crediti del tuo abbonamento. Nessuna API key, nessun costo extra.', ok.claude_code ? '<span class="pill" style="color:var(--good)">● trovato</span>' : '<span class="pill" style="color:var(--bad)">● non trovato</span>')}
    ${prov('anthropic', 'API Anthropic', 'Il modo più veloce e completo, legge anche PDF e immagini. Serve una API key da console.anthropic.com e si paga a consumo.')}
    ${prov('ollama', 'Ollama · 100% locale', 'Modelli open source eseguiti sul ' + dispositivo() + ', gratis e offline. Meno capaci. Installa Ollama e scarica un modello, ad esempio <code>ollama pull qwen3.5:9b</code>. Puoi anche usarli solo per alcune attività, qui sotto.')}
    ${prov('gemini', 'Google Gemini · con la tua chiave API', 'I modelli di Google con una chiave gratuita di Google AI Studio (piano gratuito con dei limiti di richieste) o a pagamento. Non usa il tuo abbonamento Google. Puoi anche usarlo solo per alcune attività, qui sotto.', a.has_gemini_key ? '<span class="pill" style="color:var(--good)">● chiave salvata</span>' : '')}
    ${a.gemini_pagamento ? '' : `<p class="gm-privacy-breve"><b>Gemini e la privacy:</b> con il piano gratuito Google può usare quello che mandi (domande, appunti, allegati, materiali) per migliorare i suoi prodotti; non mandare materiali personali o riservati. Dettagli e link nel riquadro di Gemini, qui sotto.</p>`}
    <div id="s-ai-opts" class="fgrid"></div>
    <div id="s-tasks"></div>
    <h4>Indici dei materiali</h4>
    <div class="note">Per organizzare lo studio di più esami, l'Assistente usa un indice di ogni materiale: pagine, sezioni, argomenti e ore di studio stimate. Si ricava dai file sul tuo ${dispositivo()}, uno alla volta in sottofondo, e si aggiorna quando il materiale cambia. Il tutor di un esame continua invece a leggere i materiali interi che spunti.</div>
    <div id="s-indici"></div>
    <h4>Se il fornitore non è disponibile</h4>
    <div class="fgrid"><label class="f">Prima prova<span id="s-ris-box-0"><select class="in" disabled><option>Carico i modelli…</option></select></span></label>
    <label class="f">Poi prova<span id="s-ris-box-1"><select class="in" disabled><option>Carico i modelli…</option></select></span></label></div>
    <div class="note">Scatta quando Claude o Gemini non rispondono per mancanza di internet, limite del piano o limite gratuito, Claude Code non trovato, login scaduto o chiave che non funziona, o un problema del servizio; non per un errore della richiesta (es. un file non valido, una risposta bloccata dai filtri). Si provano in ordine, es. Claude → Gemini Flash → Qwen 3.5 9B; sotto la risposta vedi chi ha risposto e perché. Dopo un fallimento, per qualche minuto le domande saltano quel fornitore (con il limite, fino al reset), poi lo si riprova; nel tutor e nell'assistente «Riprova» lo fa subito. Un modello locale scelto per un'attività non ha riserve.</div>
    <h4>Agenda per il tutor e l'assistente</h4>
    <label class="f">Fin dove vedono l'agenda<span class="row" style="gap:8px"><input class="in" type="number" id="s-agenda-giorni" min="14" max="365" step="1" value="${+a.agenda_giorni || 90}" style="max-width:110px" aria-describedby="s-agenda-nota"><span class="muted">giorni da oggi</span></span></label>
    <div class="note" id="s-agenda-nota">I prossimi 14 giorni arrivano completi; dopo, fino a questo limite, una riga per evento. Se nomini un esame o una categoria («fisica 2», «salute») arrivano tutti i suoi eventi, a qualsiasi data. Da 14 a 365 giorni.</div>
    <div class="row"><button class="btn dark" id="s-aitest">${I.spark} Prova connessione</button><span id="s-aires" class="muted" style="font-size:13px"></span></div>`;
}

function aiOpts() {
  const a = S.settings.ai;
  const chiave = `<label class="f full">API key ${a.has_api_key ? '<span class="pill" style="color:var(--good)">salvata ✓</span>' : ''}<div class="row"><input class="in grow" type="password" id="s-key" placeholder="${a.has_api_key ? '••••••••••• (lascia vuoto per non cambiarla)' : 'sk-ant-…'}" autocomplete="off">${a.has_api_key ? `<button class="btn danger sm" id="s-keydel">Rimuovi</button>` : ''}</div></label>
    <div class="note full">La chiave resta solo nel database sul tuo ${dispositivo()} e non viene mai rimandata al browser. Il modello si sceglie per ogni attività, qui sotto.</div>`;
  // Ollama: l'indirizzo c'è sempre (anche solo alcune attività possono usarlo); il modello predefinito solo se è il fornitore predefinito
  const ollama = `<label class="f">Indirizzo Ollama<input class="in" id="s-ourl" value="${esc(a.ollama_url)}"></label>
    <div class="f s-ostato-box"><span>Stato di Ollama</span><span id="s-ostato" class="muted">controllo…</span></div>
    <label class="f">Tieni il modello in memoria<select class="in" id="s-keep">${[['5m', '5 minuti dopo la risposta (predefinito)'], ['30m', '30 minuti'], ['0', 'Toglilo subito']].map(([v, l]) => `<option value="${v}" ${(a.ollama_keep_alive || '5m') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <div class="note full">«Toglilo subito» libera la RAM appena finisce la risposta (la domanda dopo è più lenta); 30 minuti la tiene occupata ma risponde subito. Il contesto di ogni richiesta si adatta da solo al modello e alla RAM del ${dispositivo()}.</div>
    ${a.provider === 'ollama' ? '<label class="f full">Modello predefinito<span id="s-omodel-box"></span></label>' : ''}`;
  // Gemini: la chiave (mai rimandata alla pagina: solo «salvata» e gli ultimi 4 caratteri), la prova, il modello predefinito
  const gem = `<div class="f full gm-box" id="s-gemini"><span>Google Gemini ${a.has_gemini_key ? `<span class="pill" style="color:var(--good)">Chiave salvata ✓ ···${esc(a.gemini_key_fine || '')}</span>` : ''}</span>
      ${a.has_gemini_key
        ? `<div class="row"><button class="btn ghost sm" id="s-gtest">Prova la chiave</button><button class="btn danger sm" id="s-gdel">Rimuovi la chiave</button></div>`
        : `<div class="row"><input class="in grow" type="password" id="s-gkey" placeholder="Incolla qui la chiave di Google AI Studio" autocomplete="off" spellcheck="false"><button class="btn dark sm" id="s-gtest">Prova la chiave</button></div>`}
      <span id="s-gres" class="gm-stato muted" role="status"></span>
      <div class="row"><button class="btn ghost sm" id="s-gguida">Come creo la chiave?</button></div>
      ${a.has_gemini_key ? '<label class="f">Modello predefinito di Gemini<span id="s-gmodel-box"><select class="in" disabled><option>Carico i modelli…</option></select></span></label>' : ''}
      <label class="switch"><span>La mia chiave è del piano a pagamento<small class="muted" style="display:block;font-weight:500">Toglie l'avviso ripetuto sulla privacy (la spiegazione resta nella guida)</small></span><input type="checkbox" id="s-gpaga" ${a.gemini_pagamento ? 'checked' : ''}></label>
      ${a.gemini_pagamento ? '' : `<div class="note gm-privacy" role="note"><b>Privacy · piano gratuito.</b> Con la chiave del piano gratuito Google può usare i contenuti che mandi (domande, appunti, allegati, materiali) per migliorare i suoi prodotti, e alcune persone possono leggerli; con il piano a pagamento no. Consiglio: non mandare materiali personali o riservati con il piano gratuito. <a href="${esc(safeUrl('https://aistudio.google.com/docs/terms'))}" target="_blank" rel="noopener noreferrer">Termini di Gemini</a> · <a href="${esc(safeUrl('https://aistudio.google.com/docs/pricing'))}" target="_blank" rel="noopener noreferrer">Prezzi</a></div>`}
      <div class="note">Ogni studente usa la sua chiave: la crei gratis su <a href="${esc(safeUrl('https://aistudio.google.com/apikey'))}" target="_blank" rel="noopener noreferrer">Google AI Studio</a> con il tuo account Google. La chiave resta solo nel database su questo ${dispositivo()}, non viene mai rimandata al browser e non finisce nei backup scaricati; le richieste a Gemini partono dal ${dispositivo()}. L'abbonamento Google (AI Plus, Pro, Ultra) non si può usare: Google non lo permette alle app come questa.</div></div>`;
  const gemini = a.provider === 'gemini' || a.has_gemini_key ? gem
    : `<details class="full"><summary class="muted" style="cursor:pointer;font-size:13px">Aggiungi una chiave di Google Gemini (facoltativa, per usarlo in alcune attività)</summary><div class="fgrid" style="margin-top:8px">${gem}</div></details>`;
  if (a.provider === 'claude_code') return `<div class="note full">Le risposte consumano i limiti del tuo piano come le chat su claude.ai. Nel pannello dell'assistente vedi la percentuale d'uso. Il modello si sceglie per ogni attività, qui sotto.</div>
    ${a.has_api_key ? chiave : `<details class="full"><summary class="muted" style="cursor:pointer;font-size:13px">Aggiungi una API key Anthropic (facoltativa, per usare l'API in alcune attività)</summary><div class="fgrid" style="margin-top:8px">${chiave}</div></details>`}${gemini}${ollama}`;
  if (a.provider === 'anthropic') return chiave + gemini + ollama;
  if (a.provider === 'gemini') return gemini + ollama;
  return ollama + gemini;
}

// il menu del modello predefinito di Gemini: dall'elenco dei modelli che la chiave può usare (mai scritto a mano)
function geminiStato(pane, m) {
  const box = $('#s-gmodel-box', pane), g = m?.gemini; if (!box || !g) return;
  const scelte = m.groups.find(x => x.provider === 'gemini')?.choices || [], cur = g.model || g.predefinito;
  box.innerHTML = g.ok
    ? `<select class="in" id="s-gmodel">${scelte.map(c => `<option value="${esc(c.id)}" ${c.id === cur ? 'selected' : ''}>${esc(c.label)}${c.id === g.predefinito ? ' · proposto' : ''}</option>`).join('')}${cur && !scelte.some(c => c.id === cur) ? `<option value="${esc(cur)}" selected>${esc(cur)} (non trovato)</option>` : ''}</select>`
    : `<span class="gm-stato ko">${esc(g.errore || 'Gemini non risponde')}</span>`;
}

// lo stato di Ollama (acceso, quanti modelli) e il menu del modello predefinito: dall'elenco di Ollama, non da scrivere a mano
function ollamaStato(pane, m) {
  const st = $('#s-ostato', pane), o = m?.ollama;
  if (st && o) st.innerHTML = o.running ? `<span style="color:var(--good)">● acceso</span> · ${o.installed.length === 1 ? '1 modello' : `${o.installed.length} modelli`}` : '<span style="color:var(--bad)">● non risponde</span>: apri l\'app Ollama';
  // «Se il fornitore non è disponibile»: due menu in ordine, con i modelli di Gemini e di Ollama (o nessuno)
  const ris = riserveAttuali();
  [0, 1].forEach(i => {
    const rb = $(`#s-ris-box-${i}`, pane); if (!rb || !o) return;
    const cur = ris[i] ? `${ris[i].provider}|${ris[i].model}` : '';
    const gr = m.groups.filter(g => g.provider === 'gemini' || g.provider === 'ollama').map(g => {
      if (g.provider === 'gemini' && !m.gemini?.has_key) return `<optgroup label="Google Gemini"><option value="gemini|">Collega Gemini con la tua chiave…</option></optgroup>`;
      const vuoto = g.provider === 'ollama' && !g.available ? '<option disabled>Ollama non risponde: avvialo</option>' : g.provider === 'gemini' && !g.available ? `<option disabled>${esc(m.gemini?.errore || 'Gemini non risponde')}</option>` : '';
      return `<optgroup label="${esc(g.label)}">${g.choices.map(c => { const v = `${g.provider}|${c.id}`; return `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(c.label)}${g.provider === 'ollama' ? ' · locale' : ''}</option>`; }).join('')}${vuoto}</optgroup>`;
    }).join('');
    const trovato = !cur || m.groups.some(g => g.choices.some(c => `${g.provider}|${c.id}` === cur));
    rb.innerHTML = `<select class="in" id="s-ris-${i}" data-riserva="${i}"><option value="" ${cur ? '' : 'selected'}>${i ? 'Nessun altro' : 'Non passare a un altro modello'}</option>${gr}${trovato ? '' : `<option value="${esc(cur)}" selected>${esc(ris[i].model)} (non trovato)</option>`}</select>`;
  });
  const box = $('#s-omodel-box', pane);
  if (box && o) box.innerHTML = o.running && o.installed.length
    ? `<select class="in" id="s-omodel">${o.installed.map(x => `<option value="${esc(x)}" ${x === o.model ? 'selected' : ''}>${esc(x)}</option>`).join('')}${o.installed.includes(o.model) ? '' : `<option value="${esc(o.model)}" selected>${esc(o.model)} (non trovato)</option>`}</select>`
    : `<input class="in" id="s-omodel" value="${esc(o.model)}" placeholder="qwen3.5:9b"><small class="muted">Con Ollama acceso qui compare l'elenco dei modelli.</small>`;
}

// i modelli di riserva salvati: «riserve» (in ordine), oppure il modello di Ollama di «riserva» (le impostazioni di prima)
function riserveAttuali() {
  const a = S.settings.ai;
  if (Array.isArray(a.riserve)) return a.riserve;
  return a.riserva ? [{ provider: 'ollama', model: a.riserva }] : [];
}

// «Modello per attività»: una riga per ogni tipo di richiesta, con fornitore e modello insieme (Claude Code, API, Ollama)
// e lo sforzo (solo Claude); con un modello locale che sa ragionare, al suo posto l'interruttore «Ragiona»
function tasksHTML(m) {
  if (!m || !m.tasks) return '';
  const eff = t => t.provider === 'ollama'
    ? (capacitaLocale(t.model)?.thinking
      ? `<label class="tk-think" title="Il modello ragiona prima di rispondere: più lento, meglio per matematica e fisica. Il ragionamento si apre sopra la risposta"><input type="checkbox" data-task-think="${t.id}" ${t.think ? 'checked' : ''}><span>Ragiona</span></label>`
      : `<span class="muted tk-loc" title="Questo modello locale non ha lo sforzo né il ragionamento">—</span>`)
    : `<select class="in" data-task-effort="${t.id}" aria-label="Sforzo · ${esc(t.label)}">${m.efforts.map(o => `<option value="${o.id}" ${o.id === t.effort ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
  const spento = t => t.provider === 'gemini' ? (!m.gemini?.has_key ? `<small class="tk-warn">Manca la chiave di Gemini: aggiungila qui sopra</small>` : !m.gemini.ok ? `<small class="tk-warn">${esc(m.gemini.errore || 'Gemini non risponde')}</small>` : !(m.groups.find(g => g.provider === 'gemini')?.choices || []).some(c => c.id === t.model) ? `<small class="tk-warn">«${esc(t.model)}» non è tra i modelli della tua chiave di Gemini</small>` : '')
    : t.provider === 'ollama' && !m.ollama?.running ? `<small class="tk-warn">Ollama non risponde: avvialo (la scelta resta)</small>` : t.provider === 'ollama' && !m.ollama?.installed.includes(t.model) ? `<small class="tk-warn">«${esc(t.model)}» non è tra i modelli di Ollama: scaricalo con ollama pull</small>` : '';
  return `<h4>Modello per attività</h4>
    <div class="note">Ogni tipo di richiesta usa il fornitore e il modello più adatti. Con Claude: <b>Haiku</b> è veloce e leggero, <b>Sonnet</b> è equilibrato, <b>Opus</b> serve per i compiti più difficili (consuma di più del piano). I modelli di <b>Ollama</b> girano sul ${dispositivo()}, gratis e offline, ma sono meno capaci. Il menu del modello nel tutor e nell'assistente cambia solo la chat aperta.</div>
    <div class="tk-head"><span>Attività</span><span>Modello</span><span>Sforzo</span></div>
    ${m.tasks.map(t => `<div class="tk-row"><span class="tk-n">${esc(t.label)}</span><select class="in" data-task-model="${t.id}" aria-label="Modello · ${esc(t.label)}">${gruppiHTML(`${t.provider}|${t.model}`)}</select>${eff(t)}${spento(t)}</div>`).join('')}
    <div class="row"><button class="btn ghost sm" id="s-tasks-reset">${I.undo} Ripristina predefiniti</button></div>`;
}
async function showTasks(pane) {
  const box = $('#s-tasks', pane); if (!box) return;
  const m = await loadModels(true);
  box.innerHTML = tasksHTML(m);
  ollamaStato(pane, m);
  geminiStato(pane, m);
}

function sicurezza() {
  const s = S.settings, lan = S.server?.lan_ip ? `http://${S.server.lan_ip}:${S.server.port}` : null;
  return `<div class="note">${s.pin_set ? '🔒 Il PIN è attivo. La pagina si blocca all\'avvio e dopo il tempo di inattività scelto.' : '🔓 Nessun PIN impostato. Chiunque usi questo ' + dispositivo() + ' può aprire la pagina, e dagli altri dispositivi non è accessibile.'}</div>
    <form class="fgrid" id="s-pinf" autocomplete="off">
      ${s.pin_set ? `<label class="f full">PIN attuale<input class="in" type="password" inputmode="numeric" pattern="\\d{4,8}" id="s-pcur" required></label>` : ''}
      <label class="f">${s.pin_set ? 'Nuovo PIN' : 'Scegli un PIN'} (4-8 cifre)<input class="in" type="password" inputmode="numeric" pattern="\\d{4,8}" id="s-pnew" ${s.pin_set ? '' : 'required'}></label>
      <label class="f">Ripeti il PIN<input class="in" type="password" inputmode="numeric" id="s-pnew2"></label>
      <div class="row full"><button class="btn accent">${s.pin_set ? 'Cambia PIN' : 'Attiva il PIN'}</button>${s.pin_set && S.server?.local ? `<button type="button" class="btn danger" id="s-pindel">Rimuovi PIN</button>` : ''}</div>
      ${s.pin_set && !S.server?.local ? '<p class="muted" style="font-size:12px">Il PIN si può togliere solo dal ' + dispositivo() + ' dove gira la Life SuiteU.</p>' : ''}
    </form>
    <label class="f">Blocco automatico dopo inattività<select class="in" id="s-autolock" style="max-width:260px">${[[0, 'Mai'], [5, '5 minuti'], [10, '10 minuti'], [15, '15 minuti'], [30, '30 minuti'], [60, '1 ora']].map(([v, l]) => `<option value="${v}" ${+s.security.autolock_min === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <h4>Accesso da altri dispositivi</h4>
    <label class="switch" style="cursor:pointer"><span style="display:flex;flex-direction:column;gap:3px"><span>Accesso dalla rete</span><span class="muted" style="font-weight:500;font-size:12px;line-height:1.45">Telefono e tablet sulla stessa rete Wi-Fi, sempre con il PIN</span></span><input type="checkbox" id="s-lan" ${s.security.lan ? 'checked' : ''}></label>
    <div class="note">${lanNote(s, lan)}</div>`;
}

// Laboratorio codice: i compilatori trovati e, su Windows, la conferma che C e C++ girano senza isolamento (una volta sola)
const WIN_AVVISO = `Su Windows i programmi C e C++ girano con i tuoi permessi e <b>senza isolamento</b>: <b>possono leggere i tuoi file e usare la rete</b>. Windows li limita solo in memoria, tempo di calcolo e numero di processi, e li chiude insieme quando si fermano. Esegui solo codice che capisci, anche quello proposto dal tutor: niente parte da solo, serve sempre Avvia.`;
function codice() {
  const c = S.server?.code, win = S.server?.sistema === 'Windows', ok = !!S.settings.codice_windows?.ok, qui = !!S.server?.local;
  const comp = !qui ? 'C e C++ si eseguono solo dal computer dove gira la Life SuiteU, non da questo dispositivo.'
    : !c ? 'Cerco i compilatori…'
    : (c.c || c.cpp) ? `${['c', 'cpp'].filter(k => c[k]).map(k => `${k === 'c' ? 'C' : 'C++'}: <b>${esc(c[k].nome)}</b>${c[k].sanitizer ? '' : ' (senza Modalità studio)'}`).join(' · ')}`
    : 'Nessun compilatore C o C++ trovato su questo computer: la guida spiega come installarlo.';
  const iso = c?.sandbox ? 'I programmi girano dentro <b>sandbox-exec</b> di macOS: niente rete, scrittura solo nella loro cartella temporanea, nessuna lettura dei tuoi documenti.'
    : win ? 'Su Windows: limiti di memoria, di tempo di calcolo e di processi con un <b>Job Object</b>. Nessun isolamento dei file e della rete.'
    : 'Su questo sistema valgono i limiti di tempo, di memoria e di output, senza isolamento in più.';
  return `<div class="note">Python gira nel browser, isolato dall'app. C e C++ si compilano ed eseguono su questo ${dispositivo()}, solo da qui e solo dopo aver spuntato «Ho letto le avvertenze» nell'esame.</div>
    <h4>Compilatori</h4><div class="note">${comp}</div>
    <h4>Isolamento</h4><div class="note">${iso}</div>
    ${win ? `<h4>C e C++ su Windows</h4>
      <div class="note" style="border:1px solid var(--bad)">${WIN_AVVISO}</div>
      <label class="switch" style="cursor:pointer"><span style="display:flex;flex-direction:column;gap:3px"><span>Consento a C e C++ di girare su questo PC</span><span class="muted" style="font-weight:500;font-size:12px;line-height:1.45">${ok ? `Acceso${S.settings.codice_windows.quando ? ' il ' + esc(S.settings.codice_windows.quando) : ''}. Lo spegni quando vuoi.` : 'Spento: finché non lo accendi, C e C++ non partono (Python sì).'}</span></span><input type="checkbox" id="s-cwin" ${ok ? 'checked' : ''} ${qui ? '' : 'disabled'}></label>` : ''}
    <a class="btn ghost sm" href="/docs/guida-laboratorio-codice.pdf" target="_blank" rel="noopener" style="align-self:flex-start">${I.ext} Apri la guida al laboratorio codice</a>`;
}

// «Accesso dalla rete» vale dal riavvio della Life SuiteU: la nota dice com'è adesso e, se l'interruttore è cambiato, come applicarlo
function lanNote(s, lan) {
  const now = S.server?.lan ?? !!lan, want = !!s.security.lan;
  if (want !== now) return `<b>Il cambio vale dal prossimo riavvio della Life SuiteU.</b> ${want ? 'Per ora si apre ancora solo da questo ' + dispositivo() + '.' : 'Fino ad allora resta raggiungibile dalla rete.'} ${S.server?.sistema === 'Windows' ? 'Per riavviarla: riavvia il PC, oppure chiudila (Gestione attività › Python) e fai doppio clic su <code>avvia.bat</code> nella cartella della Life SuiteU.' : `Per riavviarla: riavvia il ${dispositivo()}, oppure fai doppio clic su <code>avvio-automatico-attiva.command</code> nella cartella della Life SuiteU.`}`;
  if (!now) return 'Spento: la Life SuiteU si apre solo da questo ' + dispositivo() + '. Accendilo per usarla anche dal telefono (serve il PIN).';
  return `Acceso: ${lan ? `dal telefono o dal tablet apri <b>${lan}</b>` : 'la Life SuiteU è raggiungibile dalla rete'}${s.pin_set ? '' : ' dopo aver impostato un PIN qui sopra (senza PIN gli altri dispositivi restano fuori)'}. Chiunque sia sulla stessa rete (anche all'università o su un hotspot) arriva alla schermata del PIN: spegnilo se non ti serve.`;
}

// le guide in PDF dell'app (static/docs): si aprono in una nuova scheda o si scaricano. Si rigenerano con gli script di
// strumenti/ (crea-guida-memoria.py, crea-guida-codice.py, crea-guida-gemini.py)
const GUIDE = [
  ['guida-memoria.pdf', 'Memoria: schede, ripasso e palazzi', 'Schede, ripasso dilazionato, collegamenti e grafo, palazzi della memoria, un metodo di studio, dove stanno i dati e tutte le prove da fare a mano.', I.brain],
  ['guida-laboratorio-codice.pdf', 'Laboratorio codice', 'Come funziona, avvertenze, installare i compilatori, primi passi e problemi comuni.', I.code],
  ['guida-gemini.pdf', 'Collegare Google Gemini', 'La tua chiave API in tre passi, gratis o a pagamento, privacy, PDF e immagini, Gemini come riserva, i messaggi d\'errore e perché l\'abbonamento Google non si può usare.', I.sparkAi],
];
function guide() {
  return `<div class="note">Le guide in PDF spiegano come funzionano le parti più grandi dell'app e come usarle. Si aprono in una nuova scheda del browser; da lì le puoi stampare o salvare.</div>
    <div class="list">${GUIDE.map(([f, t, d, ic]) => `<div class="file guida-row"><div class="fi" style="background:var(--purple)">${ic.replace('<svg', '<svg width="20" height="20"')}</div>
      <div class="grow"><b>${t}</b><small>${d}</small></div>
      <a class="btn accent sm" href="/docs/${f}" target="_blank" rel="noopener">${I.ext} Apri</a><a class="icon-btn sm" href="/docs/${f}" download title="Scarica il PDF" aria-label="Scarica il PDF">${I.download}</a></div>`).join('')}</div>`;
}

function dati() {
  return `<div class="note">Tutto è salvato in un database SQLite sul tuo ${dispositivo()}: <code>life-suite/data/life-suite.db</code>. Niente viene cancellato per davvero: ciò che elimini va nel <b>cestino</b>, e ogni giorno il server salva una copia completa del database (ultimi 30 giorni).</div>
    <h4>${I.archive.replace('<svg', '<svg width="13" height="13" style="vertical-align:-2px"')} Cestino</h4>
    <div id="trash-box" class="list"><span class="muted">Carico…</span></div>
    <h4>${I.save.replace('<svg', '<svg width="13" height="13" style="vertical-align:-2px"')} Backup del database</h4>
    <div class="row"><button class="btn dark" id="s-bknow">${I.save} Crea un backup adesso</button><span class="muted" style="font-size:12px">Uno automatico viene creato ogni giorno.</span></div>
    <div id="bk-box" class="list"><span class="muted">Carico…</span></div>
    <h4>Esporta</h4>
    <div class="row"><a class="btn dark" href="/api/export?formato=zip" download>${I.download} Esporta tutto (.zip)</a></div>
    <div class="muted" style="font-size:12px">Un archivio .zip con i dati in JSON (eventi, attività, obiettivi, corsi, argomenti, link, mappe, schede della Memoria con i loro ripassi, palazzi e impostazioni) e le immagini della Memoria. I file caricati nei materiali e le chiavi (API, Twelve Data) non sono inclusi.</div>
    <h4>Importa</h4>
    <div class="row"><button class="btn ghost" id="s-imp">${I.upload} Scegli il file (.zip o .json)…</button><input type="file" accept="application/zip,.zip,application/json,.json" id="s-impfile" hidden></div>
    <div id="s-impres"></div>`;
}

export function openSettings(tab = 'generale') {
  const m = modal({ title: 'Impostazioni', wide: true, body: `<div class="set-layout"><nav class="set-nav">${TABS.map(([k, l, ic]) => `<button data-st="${k}">${ic}${l}</button>`).join('')}</nav><div class="set-pane" id="spane"></div></div>`, footer: `<button class="btn accent" data-close>Fatto</button>` });
  const pane = $('#spane', m.el);
  const show = k => {
    tab = k; $$('[data-st]', m.el).forEach(b => b.classList.toggle('on', b.dataset.st === k));
    pane.innerHTML = { generale, aspetto, widget: widgetPane, ai: aiPane, studio: studioPane, sicurezza, codice, dati, guide }[k]();
    if (k === 'widget') montaWidgetPane(pane);
    if (k === 'studio') montaStudioPane(pane, () => { if (tab === 'studio') { const y = pane.scrollTop; show('studio'); pane.scrollTop = y; } });
    if (k === 'ai') { $('#s-ai-opts', pane).innerHTML = aiOpts(); showTasks(pane); montaIndici($('#s-indici', pane)); }
    if (k === 'dati') { loadTrash(); loadBackups(); }
    if (k === 'aspetto') fillThumbs();
  };
  // le immagini senza miniatura (lo sfondo spostato dalla versione di prima): il browser la fa una volta e la salva
  async function fillThumbs() {
    for (const b of (S.backgrounds || []).filter(x => !x.has_thumb)) {
      try {
        Object.assign(b, await putThumb(b.id, await miniatura(`/api/backgrounds/${b.id}/file`)));
        const img = pane.querySelector(`[data-bgset="${b.id}"] img`); if (img) img.src = `/api/backgrounds/${b.id}/thumb?v=${Date.now()}`;
      } catch { }
    }
  }
  async function addBackground(f) {
    if (!BG_TYPES.includes(f.type) && !/\.(jpe?g|png|webp|gif|avif)$/i.test(f.name)) return toast(`«${f.name}» non è un formato supportato: usa JPG, PNG, WebP, GIF o AVIF${/\.hei[cf]$/i.test(f.name) ? ' (le foto HEIC dell\'iPhone vanno prima convertite in JPG)' : ''}`, 'err');
    if (f.size > 15 * 1024 * 1024) return toast(`Immagine troppo grande (${(f.size / 1048576).toFixed(1)} MB): al massimo 15 MB`, 'err');
    let th;
    try { th = await miniatura(f); } catch { return toast(`Non riesco ad aprire «${f.name}»: il file sembra rovinato o non è un'immagine`, 'err'); }
    try {
      const row = await api('backgrounds', { method: 'POST', raw: f, headers: { 'X-Filename': encodeURIComponent(f.name), 'X-Width': th.w, 'X-Height': th.h } });
      try { Object.assign(row, await putThumb(row.id, th)); } catch { }
      (S.backgrounds ||= []).push(row);
      setTheme({ bg_image: row.id }); show('aspetto'); toast('Sfondo aggiunto e attivato');
    } catch (err) { toast('Non riesco a salvarlo: ' + err.message, 'err'); }
  }

  const fmtWhen = s => { if (!s) return ''; const d = new Date(s); return `${d.getDate()} ${MESI[d.getMonth()].slice(0, 3)} ${d.getFullYear()}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const KIND_IC = { events: '📅', tasks: '✅', goals: '🎯', courses: '🎓', topics: '📚', materials: '📎', links: '🔗', maps: '🧠', chat: '💬', conversations: '💬', versione: '📝', cards: '🗂️', memimg: '🖼️' };
  const EXTRA = { topics: 'argomenti', links: 'link', maps: 'mappe', materials: 'materiali', folders: 'cartelle', cards: 'schede' };
  async function loadTrash() {
    const box = $('#trash-box', pane); if (!box) return;
    try {
      const items = await api('trash');
      box.innerHTML = items.length ? items.map(t => {
        const extra = Object.entries(t.extra || {}).map(([k, n]) => `${n} ${EXTRA[k] || k}`).concat(t.messages ? [`${t.messages} messaggi`] : []).join(', ');
        return `<div class="file"><div class="fi" style="background:var(--chip-strong);font-size:18px">${KIND_IC[t.kind] || '🗂️'}</div>
          <div class="grow"><b>${esc(t.label)}</b><small>${esc(t.kind_label)} · ${t.kind === 'versione' ? 'sostituita' : 'eliminato'} il ${fmtWhen(t.deleted_at)}${extra ? ' · con ' + esc(extra) : ''}${t.kind === 'versione' ? ' · ripristinata torna tra i materiali come file a parte' : ''}</small></div>
          <button class="btn accent sm" data-trestore="${t.id}">${I.undo} Ripristina</button><button class="icon-btn sm" data-tpurge="${t.id}" title="Elimina definitivamente">${I.x}</button></div>`;
      }).join('') + `<button class="btn danger sm" id="s-tempty" style="align-self:flex-start">Svuota il cestino (${items.length})</button>`
        : '<div class="note">Il cestino è vuoto.</div>';
    } catch (e) { box.innerHTML = `<span style="color:var(--bad)">${esc(e.message)}</span>`; }
  }
  async function loadBackups() {
    const box = $('#bk-box', pane); if (!box) return;
    try {
      const items = await api('backups');
      box.innerHTML = items.length ? items.slice(0, 40).map(b => `<div class="file"><div class="fi" style="background:${b.auto ? '#14b8a6' : '#6366f1'}">${I.save.replace('<svg', '<svg width="18" height="18"')}</div>
          <div class="grow"><b>${fmtWhen(b.when)}</b><small>Backup ${esc(b.kind)} · ${(b.size / 1024).toFixed(0)} KB</small></div>
          <a class="icon-btn sm" href="/api/backups/${encodeURIComponent(b.name)}" download title="Scarica una copia (.zip con le immagini della Memoria, senza chiavi e senza PIN)">${I.download}</a>
          <button class="btn ghost sm" data-bkrestore="${esc(b.name)}">${I.undo} Ripristina</button></div>`).join('')
        : '<div class="note">Ancora nessun backup: il primo viene creato automaticamente oggi.</div>';
    } catch (e) { box.innerHTML = `<span style="color:var(--bad)">${esc(e.message)}</span>`; }
  }
  $('.set-nav', m.el).onclick = e => { const b = e.target.closest('[data-st]'); if (b) show(b.dataset.st); };
  show(tab);

  const saveTheme = debounce(() => saveSettings({ theme: S.settings.theme }), 400);
  const setTheme = patch => { Object.assign(S.settings.theme, patch); applyTheme(); saveTheme(); };
  // U10: rinominando una categoria, gli eventi e gli obiettivi che la usavano la seguono (prima restavano orfani)
  const saveCats = debounce(async () => {
    const cambio = {};
    $$('.cat-row', pane).forEach(r => { const c = S.settings.categories[+r.dataset.i]; if (c && r.dataset.orig !== c.name) cambio[r.dataset.orig] = c.name; });
    try {
      await saveSettings({ categories: S.settings.categories, ...(Object.keys(cambio).length ? { categorie_cambio: cambio } : {}) });
      $$('.cat-row', pane).forEach(r => { const c = S.settings.categories[+r.dataset.i]; if (c) r.dataset.orig = c.name; });
      if (Object.keys(cambio).length) await loadAll();
    } catch (e) { toast(`Non salvato: ${e.message}`, 'err'); }
  }, 500);
  const saveName = debounce(() => saveSettings({ name: S.settings.name }), 500);

  pane.addEventListener('input', e => {
    const id = e.target.id;
    if (id === 's-name') { S.settings.name = e.target.value; saveName(); }
    const row = e.target.closest('.cat-row');
    if (row) {
      const c = S.settings.categories[+row.dataset.i];
      if (e.target.matches('[data-cc]')) c.color = e.target.value;
      if (e.target.matches('[data-cn]')) c.name = e.target.value.trim() || c.name;
      saveCats();
    }
  });
  pane.addEventListener('change', async e => {
    const id = e.target.id;
    if (e.target.name === 'prov') {
      if (e.target.value === 'gemini' && !(S.settings.ai.gemini_avviso_visto && S.settings.ai.has_gemini_key)) {
        const scelta = e.target;
        $$('input[name=prov]', pane).forEach(r => { r.checked = r.value === S.settings.ai.provider; });
        const { preparaGemini } = await import('./gemini.js');
        if (!await preparaGemini({ guida: (await loadModels()).gemini?.guida })) { show('ai'); return; }
        scelta.checked = true;
      }
      await saveSettings({ ai: { provider: e.target.value } }); S.ai = await api('ai/status'); changed('ai');
      await loadModels(true); syncModelUI(); show('ai');
    }
    // «Modello per attività»: si salva la riga cambiata, le altre restano come sono
    const tk = e.target.dataset.taskModel || e.target.dataset.taskEffort || e.target.dataset.taskThink;
    if (tk) {
      const m = await loadModels(), t = m.tasks.find(x => x.id === tk);
      if (e.target.dataset.taskModel) {
        const o = overrideOf(e.target.value);
        // passando da un modello locale a Claude lo sforzo riparte da quello predefinito dell'attività
        Object.assign(t, { provider: o.provider, model: o.model, effort: o.provider === 'ollama' ? null : (t.effort || t.effort_claude),
          think: o.provider === 'ollama' ? (t.think ?? t.think_default) : null });
      } else if (e.target.dataset.taskThink) t.think = e.target.checked;
      else t.effort = e.target.value;
      // si salvano solo le scelte diverse dal predefinito: se un giorno cambiano i predefiniti, chi non ha scelto li segue
      const diversa = x => x.provider !== x.default.provider || x.model !== x.default.model || (x.provider === 'ollama' ? x.think !== x.think_default : x.effort !== x.default.effort);
      const tasks = Object.fromEntries(m.tasks.filter(diversa).map(x => [x.id, x.provider === 'ollama'
        ? { provider: 'ollama', model: x.model, ...(x.think !== x.think_default ? { think: x.think } : {}) }
        : { provider: x.provider, model: x.model, effort: x.effort }]));
      await saveSettings({ ai: { tasks } });
      await loadModels(true); syncModelUI(); showTasks(pane); toast('Salvato');
    }
    if (id === 's-gmodel') { await saveSettings({ ai: { gemini_model: e.target.value } }); S.ai = await api('ai/status'); changed('ai'); await loadModels(true); syncModelUI(); showTasks(pane); toast('Salvato'); }
    if (id === 's-keep') { await saveSettings({ ai: { ollama_keep_alive: e.target.value } }); toast('Salvato'); }
    if (e.target.dataset.riserva !== undefined && id.startsWith('s-ris-')) {
      const ris = riserveAttuali().slice(), i = +e.target.dataset.riserva, [p, ...r] = e.target.value.split('|');
      if (e.target.value) ris[i] = { provider: p, model: r.join('|') }; else ris.splice(i, 1);
      const nuove = ris.filter(Boolean).filter((x, k, arr) => arr.findIndex(y => y.provider === x.provider && y.model === x.model) === k);
      await saveSettings({ ai: { riserve: nuove } }); S.ai = await api('ai/status'); changed('ai');
      const m = await loadModels(); ollamaStato(pane, m);
      toast(nuove.length ? `Se il fornitore non è disponibile: ${nuove.map(x => x.provider === 'ollama' ? `${x.model} (locale)` : x.model).join(', poi ')}` : 'Se il fornitore non è disponibile non passo a un altro modello');
    }
    if (id === 's-gpaga') { await saveSettings({ ai: { gemini_pagamento: e.target.checked } }); S.ai = await api('ai/status'); changed('ai'); show('ai'); toast(e.target.checked ? 'Piano a pagamento: l\'avviso ripetuto sulla privacy non compare più' : 'Piano gratuito: l\'avviso sulla privacy torna visibile'); }
    if (id === 's-ourl') { await saveSettings({ ai: { ollama_url: e.target.value.trim() } }); S.ai = await api('ai/status'); changed('ai'); await loadModels(true); syncModelUI(); showTasks(pane); }
    if (id === 's-omodel') { await saveSettings({ ai: { ollama_model: e.target.value.trim() } }); S.ai = await api('ai/status'); changed('ai'); await loadModels(true); syncModelUI(); showTasks(pane); toast('Salvato'); }
    if (id === 's-agenda-giorni') {
      const n = Math.max(14, Math.min(365, Math.round(+e.target.value) || 90));
      e.target.value = n; await saveSettings({ ai: { agenda_giorni: n } }); toast(`L'AI vede l'agenda fino a ${n} giorni da oggi`);
    }
    if (id === 's-key' && e.target.value.trim()) { await saveSettings({ ai: { api_key: e.target.value.trim() } }); S.ai = await api('ai/status'); toast('API key salvata'); show('ai'); }
    if (id === 's-autolock') { await saveSettings({ security: { autolock_min: +e.target.value } }); changed('security'); toast('Salvato'); }
    if (id === 's-cwin') {
      const voglio = e.target.checked;
      if (voglio && !await confirmBox(WIN_AVVISO + '<br><br>Vuoi accendere C e C++ su questo PC?', { ok: 'Sì, accendi', danger: false })) { e.target.checked = false; return; }
      try {
        const r = await fetch('/api/code/windows-consenso', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-LS-Code': '1' }, body: JSON.stringify({ ok: voglio }) });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'errore ' + r.status);
        S.settings.codice_windows = await r.json();
        toast(voglio ? 'C e C++ acceso su questo PC' : 'C e C++ spento'); show('codice');
      } catch (err) { e.target.checked = !voglio; toast('Non sono riuscito a salvare: ' + err.message, 'err'); }
    }
    if (id === 's-lan') { await saveSettings({ security: { lan: e.target.checked } }); toast('Salvato: vale dal prossimo riavvio'); show('sicurezza'); }
    if (id === 's-bgfile' && e.target.files[0]) { const f = e.target.files[0]; e.target.value = ''; addBackground(f); }
    if (id === 's-impfile' && e.target.files[0]) importFile(e.target.files[0]);
  });
  pane.addEventListener('click', async e => {
    const el = e.target;
    const th = el.closest('[data-th]'); if (th) { setTheme({ preset: th.dataset.th }); $$('[data-th]', pane).forEach(b => b.classList.toggle('on', b === th)); }
    const sb = el.closest('[data-sbar-opt]'); if (sb) { setTheme({ side: sb.dataset.sbarOpt }); $$('[data-sbar-opt]', pane).forEach(b => b.classList.toggle('on', b === sb)); }
    const md = el.closest('#s-mode button'); if (md) { setTheme({ mode: md.dataset.m }); $$('#s-mode button', pane).forEach(b => b.classList.toggle('on', b === md)); }
    if (el.closest('#s-bgup')) $('#s-bgfile').click();
    // una miniatura: diventa lo sfondo; «Togli sfondo»: solo il colore del tema (l'immagine resta nella galleria)
    const bs = el.closest('[data-bgset]'); if (bs) { setTheme({ bg_image: bs.dataset.bgset }); show('aspetto'); }
    if (el.closest('#s-bgoff')) { setTheme({ bg_image: '' }); show('aspetto'); }
    const bd = el.closest('[data-bgdel]');
    if (bd) {
      const b = (S.backgrounds || []).find(x => x.id === bd.dataset.bgdel); if (!b) return;
      if (!await confirmBox(`Eliminare «${esc(b.filename || 'questo sfondo')}»? Va nel cestino dell'app: lo recuperi da Dati e backup.`, { ok: 'Elimina' })) return;
      try {
        const r = await api(`backgrounds/${b.id}`, { method: 'DELETE' });
        S.backgrounds = S.backgrounds.filter(x => x.id !== b.id);
        if (S.settings.theme.bg_image === b.id) { S.settings.theme.bg_image = ''; applyTheme(); }   // il server l'ha già tolto
        show('aspetto');
        toast('Sfondo nel cestino', '', { action: 'Annulla', onAction: async () => { await restoreTrash(r.trash_id); if (pane.isConnected && tab === 'aspetto') show('aspetto'); } });
      } catch (err) { toast('Non riesco a eliminarlo: ' + err.message, 'err'); }
    }
    if (el.closest('#s-citygo')) searchCity();
    const cr = el.closest('[data-city]');
    if (cr) { const c = JSON.parse(cr.dataset.city); await saveSettings({ city: c }); S.weather = null; changed('city'); toast('Città impostata: ' + c.label); show('generale'); }
    if (el.closest('#s-catadd')) { await saveCats.flush(); S.settings.categories.push({ name: 'Nuova categoria', color: '#888888' }); await saveSettings({ categories: S.settings.categories }); show('generale'); }
    const cd = el.closest('[data-cdel]');
    if (cd) {
      await saveCats.flush();      // un nome appena cambiato si salva prima, così non rimette la categoria tolta
      if (S.settings.categories.length <= 1) return toast('Serve almeno una categoria', 'err');
      const i = +cd.closest('.cat-row').dataset.i, tolta = S.settings.categories[i].name;
      const resto = S.settings.categories.filter((_, k) => k !== i), verso = resto[0].name;
      const usati = S.events.filter(x => x.category === tolta).length + S.goals.filter(x => x.category === tolta).length;
      if (usati && !await confirmBox(`<b>${esc(tolta)}</b> è usata da ${usati} ${usati === 1 ? 'evento od obiettivo' : 'tra eventi e obiettivi'}: passeranno a <b>${esc(verso)}</b>. Togliere la categoria?`, { ok: 'Togli' })) return;
      try {
        await saveSettings({ categories: resto, ...(usati ? { categorie_cambio: { [tolta]: verso } } : {}) });
        if (usati) await loadAll();
      } catch (err) { return toast(`Categoria non tolta: ${err.message}`, 'err'); }
      show('generale');
    }
    if (el.closest('#s-tasks-reset')) { await saveSettings({ ai: { tasks: {} } }); await loadModels(true); syncModelUI(); showTasks(pane); toast('Modelli predefiniti ripristinati'); return; }
    // Gemini: «Prova la chiave» (quella incollata, che si salva solo se funziona, o quella salvata) e «Rimuovi la chiave»
    if (el.closest('#s-gtest')) {
      const r = $('#s-gres', pane), k = $('#s-gkey', pane)?.value.trim() || '';
      if ($('#s-gkey', pane) && !k) { r.className = 'gm-stato ko'; r.textContent = 'Incolla prima la chiave nel campo.'; return; }
      r.className = 'gm-stato muted'; r.textContent = 'Provo la chiave…';
      try {
        const x = await api('ai/gemini/prova', { method: 'POST', body: k ? { chiave: k } : {} });
        S.ai = x.status; changed('ai');
        if (!x.ok) { r.className = 'gm-stato ko'; r.textContent = x.motivo; return; }
        if (x.salvata) { await saveSettings({}); await loadModels(true); syncModelUI(); show('ai'); toast('Collegato ✓'); return; }
        r.className = 'gm-stato ok'; r.textContent = `Collegato ✓ · ${x.modelli === 1 ? '1 modello disponibile' : `${x.modelli} modelli disponibili`}`;
      } catch (err) { r.className = 'gm-stato ko'; r.textContent = err.message; }
    }
    if (el.closest('#s-gguida')) {
      const { apriProcedura } = await import('./gemini.js');
      if (await apriProcedura({ guida: (await loadModels()).gemini?.guida })) { await loadModels(true); syncModelUI(); show('ai'); }
    }
    if (el.closest('#s-gdel')) {
      if (!await confirmBox('Rimuovere la chiave di Gemini da questo ' + dispositivo() + '? Le attività che usano Gemini non risponderanno finché non ne aggiungi una.', { ok: 'Rimuovi' })) return;
      const x = await api('ai/gemini/chiave', { method: 'DELETE' }); S.ai = x.status;
      await saveSettings({}); await loadModels(true); syncModelUI(); changed('ai'); show('ai'); toast('Chiave di Gemini rimossa');
    }
    if (el.closest('#s-keydel')) { await saveSettings({ ai: { clear_api_key: true } }); S.ai = await api('ai/status'); show('ai'); toast('API key rimossa'); }
    if (el.closest('#s-aitest')) {
      const r = $('#s-aires'); r.textContent = 'Provo…';
      try { const x = await api('ai/test', { method: 'POST' }); r.innerHTML = `<b style="color:var(--good)">${esc(x.reply)}</b>`; S.ai = x.status; changed('ai'); }
      catch (err) { r.innerHTML = `<span style="color:var(--bad)">${esc(err.message)}</span>`; }
    }
    if (el.closest('#s-pindel')) {
      const cur = $('#s-pcur').value; if (!cur) return toast('Inserisci il PIN attuale', 'err');
      // U11: senza PIN la Life SuiteU si apre solo da questo Mac; dagli altri dispositivi non si entra più
      if (!await confirmBox('Togliere il PIN? La Life SuiteU si aprirà senza codice da questo ' + dispositivo() + ', e dagli altri dispositivi (telefono, tablet) non si potrà più entrare finché non ne imposti uno nuovo.', { ok: 'Togli il PIN' })) return;
      try { await api('auth/pin', { method: 'POST', body: { current: cur, new: '' } }); S.settings.pin_set = false; changed('security'); toast('PIN rimosso'); show('sicurezza'); } catch (err) { toast(err.message, 'err'); }
    }
    if (el.closest('#s-imp')) $('#s-impfile').click();
    const tr = el.closest('[data-trestore]');
    if (tr) { await restoreTrash(+tr.dataset.trestore); return loadTrash(); }
    const tp = el.closest('[data-tpurge]');
    if (tp && await confirmBox('Eliminare <b>definitivamente</b> questo elemento? Non si potrà più recuperare dall\'app. Per 30 giorni resta nei backup giornalieri del database, e i suoi file in <code>data/trash-files/.eliminati</code>.', { ok: 'Elimina per sempre' })) {
      await api('trash/' + tp.dataset.tpurge, { method: 'DELETE' }); toast('Eliminato definitivamente'); return loadTrash();
    }
    if (el.closest('#s-tempty') && await confirmBox('Svuotare il cestino? Gli elementi non si potranno più recuperare dall\'app. Per 30 giorni restano nei backup giornalieri del database, e i loro file in <code>data/trash-files/.eliminati</code>.', { ok: 'Svuota' })) {
      await api('trash', { method: 'DELETE' }); toast('Cestino svuotato'); return loadTrash();
    }
    if (el.closest('#s-bknow')) { try { await api('backups', { method: 'POST' }); toast('Backup creato ✓'); loadBackups(); } catch (err) { toast(err.message, 'err'); } return; }
    const br = el.closest('[data-bkrestore]');
    if (br && await confirmBox(`Riportare tutti i dati allo stato di questo backup? Prima viene salvata automaticamente una copia della situazione attuale, quindi potrai sempre tornare indietro. PIN e impostazioni AI restano quelli attuali.`, { ok: 'Ripristina il backup', danger: false })) {
      try { const r = await api(`backups/${encodeURIComponent(br.dataset.bkrestore)}/restore`, { method: 'POST' }); await loadAll(); applyTheme(); toast(r?.file_mancanti ? `Backup ripristinato ✓ (${r.file_mancanti} file non si trovano più: vanno ricaricati)` : 'Backup ripristinato ✓'); loadBackups(); loadTrash(); }
      catch (err) { toast(err.message, 'err'); }
    }
  });
  pane.addEventListener('keydown', e => { if (e.target.id === 's-city' && e.key === 'Enter') { e.preventDefault(); searchCity(); } });
  pane.addEventListener('submit', async e => {
    if (e.target.id !== 's-pinf') return; e.preventDefault();
    const n1 = $('#s-pnew').value, n2 = $('#s-pnew2').value;
    if (!/^\d{4,8}$/.test(n1)) return toast('Il PIN deve avere da 4 a 8 cifre', 'err');
    if (n1 !== n2) return toast('I due PIN non coincidono', 'err');
    try { await api('auth/pin', { method: 'POST', body: { current: $('#s-pcur')?.value || '', new: n1 } }); S.settings.pin_set = true; changed('security'); toast('PIN attivato 🔒'); show('sicurezza'); }
    catch (err) { toast(err.message, 'err'); }
  });

  async function searchCity() {
    const q = $('#s-city').value.trim(), box = $('#s-cityres'); if (!q) return;
    box.innerHTML = '<span class="muted">Cerco…</span>';
    try {
      const res = await api('geocode?q=' + encodeURIComponent(q));
      box.innerHTML = res.length ? res.map(c => `<button data-city='${esc(JSON.stringify(c))}'>${I.pin.replace('<svg', '<svg width="13" height="13" style="vertical-align:-2px"')} ${esc(c.label)}</button>`).join('') : '<span class="muted">Nessuna città trovata.</span>';
    } catch (err) { box.innerHTML = `<span style="color:var(--bad)">${esc(err.message)}</span>`; }
  }

  async function importFile(file) {
    // un'esportazione .zip (dati e immagini della Memoria) va al server così com'è; un .json di prima si legge qui
    const zip = /\.zip$/i.test(file.name) || file.type === 'application/zip' || new Uint8Array(await file.slice(0, 4).arrayBuffer()).join() === '80,75,3,4';
    let data = null, n;
    if (zip) n = `un archivio .zip di ${(file.size / 1048576).toFixed(1).replace('.', ',')} MB`;
    else {
      try { data = JSON.parse(await file.text()); } catch { return toast('Il file non è un JSON valido', 'err'); }
      if (data.app !== 'life-suite') return toast('Questo JSON non è un export della Life SuiteU', 'err');
      n = ['events', 'tasks', 'goals', 'courses', 'topics', 'links', 'maps', 'cards'].map(k => `${(data[k] || []).length} ${k}`).join(', ');
    }
    const box = $('#s-impres');
    box.innerHTML = `<div class="note">Il file contiene: ${esc(n)}.${data ? ` Esportato il ${esc((data.exported_at || '').replace('T', ' alle '))}.` : ''}</div>
      <div class="row" style="margin-top:8px"><button class="btn accent" data-impmode="merge">Unisci ai dati attuali</button><button class="btn danger" data-impmode="replace">Sostituisci tutto</button></div>`;
    box.onclick = async e => {
      const b = e.target.closest('button[data-impmode]'); if (!b) return;
      if (b.dataset.impmode === 'replace' && !await confirmBox('Sostituire <b>tutti</b> i dati attuali con quelli del file? Viene fatto prima un backup automatico.', { ok: 'Sostituisci' })) return;
      if (box.dataset.busy) return;
      box.dataset.busy = '1';
      try {
        const r = zip ? await api(`import?mode=${b.dataset.impmode}`, { method: 'POST', raw: file, headers: { 'Content-Type': 'application/zip' } })
          : await api('import', { method: 'POST', body: { data, mode: b.dataset.impmode } });
        await loadAll(); applyTheme();
        const k = r?.counts || {};
        // «Unisci»: vince il più recente, e il riepilogo dice cosa è successo (D7)
        const unione = b.dataset.impmode === 'merge' && 'aggiunti' in k ? `: ${k.aggiunti} aggiunti, ${k.aggiornati} aggiornati perché più recenti nel file, ${k.tenuti} tenuti come erano` : '';
        toast(`Importazione completata ✓${unione}${k.immagini ? ` (${k.immagini} immagini)` : ''}`); box.innerHTML = '';
      } catch (err) { toast(err.message, 'err'); }
      finally { delete box.dataset.busy; }
    };
  }
}

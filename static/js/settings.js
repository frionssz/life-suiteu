// ============ impostazioni ============
import { S, api, saveSettings, changed, loadAll, restoreTrash } from './store.js';
import { $, $$, esc, safeColor, I, modal, toast, confirmBox, debounce, MESI } from './util.js';
import { PROVIDER_LABEL, loadModels, syncModelUI } from './ai.js';
import { widgetPane, montaWidgetPane } from './widgets-impostazioni.js';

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

const TABS = [['generale', 'Generale', I.user], ['aspetto', 'Aspetto', I.palette], ['widget', 'Widget', I.widgets], ['ai', 'Intelligenza artificiale', I.spark], ['sicurezza', 'PIN e sicurezza', I.shield], ['dati', 'Dati e backup', I.db], ['guide', 'Guide', I.bookOpen]];

function generale() {
  const s = S.settings;
  return `<label class="f">Il tuo nome<input class="in" id="s-name" value="${esc(s.name)}" placeholder="Come vuoi essere chiamato?"></label>
    <h4>Città per il meteo</h4>
    <div class="row"><input class="in grow" id="s-city" placeholder="Cerca una città…" value="${esc(s.city?.name || '')}"><button class="btn dark" id="s-citygo">${I.search} Cerca</button></div>
    <div class="muted" style="font-size:12px">${s.city?.label ? `Attuale: <b>${esc(s.city.label)}</b>` : 'Nessuna città impostata.'}</div>
    <div class="city-res" id="s-cityres"></div>
    <h4>Categorie degli eventi</h4>
    <div class="list" id="s-cats">${(s.categories || []).map((c, i) => `<div class="cat-row" data-i="${i}"><input type="color" value="${esc(safeColor(c.color))}" data-cc><input class="in" value="${esc(c.name)}" data-cn><button class="x-btn" data-cdel title="Rimuovi">${I.trash}</button></div>`).join('')}</div>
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
  if (S.backgrounds === undefined) return '<div class="note">La galleria degli sfondi sarà disponibile dopo il riavvio del server della Life Suite. Lo sfondo di adesso resta com\'è.</div>';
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
  return `<h4>Fornitore</h4>
    ${prov('claude_code', 'Claude Code · piano Pro', 'Usa Claude Code installato sul Mac e i crediti del tuo abbonamento. Nessuna API key, nessun costo extra.', ok.claude_code ? '<span class="pill" style="color:var(--good)">● trovato</span>' : '<span class="pill" style="color:var(--bad)">● non trovato</span>')}
    ${prov('anthropic', 'API Anthropic', 'Il modo più veloce e completo, legge anche PDF e immagini. Serve una API key da console.anthropic.com e si paga a consumo.')}
    ${prov('ollama', 'Ollama · 100% locale', 'Modelli open source eseguiti sul Mac, gratis e offline. Meno capaci. Installa Ollama e scarica un modello, ad esempio <code>ollama pull llama3.1</code>.')}
    <div id="s-ai-opts" class="fgrid"></div>
    <div id="s-tasks"></div>
    <div class="row"><button class="btn dark" id="s-aitest">${I.spark} Prova connessione</button><span id="s-aires" class="muted" style="font-size:13px"></span></div>`;
}

function aiOpts() {
  const a = S.settings.ai;
  if (a.provider === 'claude_code') return `<div class="note full">Le risposte consumano i limiti del tuo piano come le chat su claude.ai. Nel pannello dell'assistente vedi la percentuale d'uso. Il modello si sceglie per ogni attività, qui sotto.</div>`;
  if (a.provider === 'anthropic') return `<label class="f full">API key ${a.has_api_key ? '<span class="pill" style="color:var(--good)">salvata ✓</span>' : ''}<div class="row"><input class="in grow" type="password" id="s-key" placeholder="${a.has_api_key ? '••••••••••• (lascia vuoto per non cambiarla)' : 'sk-ant-…'}" autocomplete="off">${a.has_api_key ? `<button class="btn danger sm" id="s-keydel">Rimuovi</button>` : ''}</div></label>
    <div class="note full">La chiave resta solo nel database sul tuo Mac e non viene mai rimandata al browser. Il modello si sceglie per ogni attività, qui sotto.</div>`;
  return `<label class="f">Indirizzo Ollama<input class="in" id="s-ourl" value="${esc(a.ollama_url)}"></label><label class="f">Modello<input class="in" id="s-omodel" value="${esc(a.ollama_model)}" placeholder="llama3.1, qwen2.5, mistral…"></label>`;
}

// «Modello per attività»: una riga per ogni tipo di richiesta, con il modello e lo sforzo (Ollama: un solo modello, sopra)
function tasksHTML(m) {
  if (!m || !m.tasks) return '';
  if (m.provider === 'ollama') return `<h4>Modello per attività</h4><div class="note">Con Ollama c'è un solo modello, quello scelto qui sopra, e lo sforzo di ragionamento non conta: tutte le attività usano quello.</div>`;
  const sel = (attr, t, opts, cur) => `<select class="in" ${attr}="${t.id}" aria-label="${esc(attr === 'data-task-model' ? 'Modello' : 'Sforzo')} · ${esc(t.label)}">${opts.map(o => `<option value="${o.id}" ${o.id === cur ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
  return `<h4>Modello per attività</h4>
    <div class="note">Ogni tipo di richiesta usa il modello e lo sforzo più adatti. <b>Haiku</b> è veloce e leggero, <b>Sonnet</b> è equilibrato, <b>Opus</b> serve per i compiti più difficili (consuma di più del piano). Il menu del modello nel tutor e nell'assistente cambia solo la chat aperta.</div>
    <div class="tk-head"><span>Attività</span><span>Modello</span><span>Sforzo</span></div>
    ${m.tasks.map(t => `<div class="tk-row"><span class="tk-n">${esc(t.label)}</span>${sel('data-task-model', t, m.choices, t.model)}${sel('data-task-effort', t, m.efforts, t.effort)}</div>`).join('')}
    <div class="row"><button class="btn ghost sm" id="s-tasks-reset">${I.undo} Ripristina predefiniti</button></div>`;
}
async function showTasks(pane) {
  const box = $('#s-tasks', pane); if (!box) return;
  box.innerHTML = tasksHTML(await loadModels(true));
}

function sicurezza() {
  const s = S.settings, lan = S.server?.lan_ip ? `http://${S.server.lan_ip}:${S.server.port}` : null;
  return `<div class="note">${s.pin_set ? '🔒 Il PIN è attivo. La pagina si blocca all\'avvio e dopo il tempo di inattività scelto.' : '🔓 Nessun PIN impostato. Chiunque usi questo Mac può aprire la pagina, e dagli altri dispositivi non è accessibile.'}</div>
    <form class="fgrid" id="s-pinf" autocomplete="off">
      ${s.pin_set ? `<label class="f full">PIN attuale<input class="in" type="password" inputmode="numeric" pattern="\\d{4,8}" id="s-pcur" required></label>` : ''}
      <label class="f">${s.pin_set ? 'Nuovo PIN' : 'Scegli un PIN'} (4-8 cifre)<input class="in" type="password" inputmode="numeric" pattern="\\d{4,8}" id="s-pnew" ${s.pin_set ? '' : 'required'}></label>
      <label class="f">Ripeti il PIN<input class="in" type="password" inputmode="numeric" id="s-pnew2"></label>
      <div class="row full"><button class="btn accent">${s.pin_set ? 'Cambia PIN' : 'Attiva il PIN'}</button>${s.pin_set ? `<button type="button" class="btn danger" id="s-pindel">Rimuovi PIN</button>` : ''}</div>
    </form>
    <label class="f">Blocco automatico dopo inattività<select class="in" id="s-autolock" style="max-width:260px">${[[0, 'Mai'], [5, '5 minuti'], [10, '10 minuti'], [15, '15 minuti'], [30, '30 minuti'], [60, '1 ora']].map(([v, l]) => `<option value="${v}" ${+s.security.autolock_min === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <h4>Accesso da altri dispositivi</h4>
    <label class="switch" style="cursor:pointer"><span style="display:flex;flex-direction:column;gap:3px"><span>Accesso dalla rete</span><span class="muted" style="font-weight:500;font-size:12px;line-height:1.45">Telefono e tablet sulla stessa rete Wi-Fi, sempre con il PIN</span></span><input type="checkbox" id="s-lan" ${s.security.lan ? 'checked' : ''}></label>
    <div class="note">${lanNote(s, lan)}</div>`;
}

// «Accesso dalla rete» vale dal riavvio della Life Suite: la nota dice com'è adesso e, se l'interruttore è cambiato, come applicarlo
function lanNote(s, lan) {
  const now = S.server?.lan ?? !!lan, want = !!s.security.lan;
  if (want !== now) return `<b>Il cambio vale dal prossimo riavvio della Life Suite.</b> ${want ? 'Per ora si apre ancora solo da questo Mac.' : 'Fino ad allora resta raggiungibile dalla rete.'} Per riavviarla: riavvia il Mac, oppure fai doppio clic su <code>avvio-automatico-attiva.command</code> nella cartella della Life Suite.`;
  if (!now) return 'Spento: la Life Suite si apre solo da questo Mac. Accendilo per usarla anche dal telefono (serve il PIN).';
  return `Acceso: ${lan ? `dal telefono o dal tablet apri <b>${lan}</b>` : 'la Life Suite è raggiungibile dalla rete'}${s.pin_set ? '' : ' dopo aver impostato un PIN qui sopra (senza PIN gli altri dispositivi restano fuori)'}. Chiunque sia sulla stessa rete (anche all'università o su un hotspot) arriva alla schermata del PIN: spegnilo se non ti serve.`;
}

// le guide in PDF dell'app (static/docs): si aprono in una nuova scheda o si scaricano. Si rigenerano con gli script di
// strumenti/ (crea-guida-memoria.py, crea-guida-codice.py)
const GUIDE = [
  ['guida-memoria.pdf', 'Memoria: schede, ripasso e palazzi', 'Schede, ripasso dilazionato, collegamenti e grafo, palazzi della memoria, un metodo di studio, dove stanno i dati e tutte le prove da fare a mano.', I.brain],
  ['guida-laboratorio-codice.pdf', 'Laboratorio codice', 'Come funziona, avvertenze, installare i compilatori, primi passi e problemi comuni.', I.code],
];
function guide() {
  return `<div class="note">Le guide in PDF spiegano come funzionano le parti più grandi dell'app e come usarle. Si aprono in una nuova scheda del browser; da lì le puoi stampare o salvare.</div>
    <div class="list">${GUIDE.map(([f, t, d, ic]) => `<div class="file guida-row"><div class="fi" style="background:var(--purple)">${ic.replace('<svg', '<svg width="20" height="20"')}</div>
      <div class="grow"><b>${t}</b><small>${d}</small></div>
      <a class="btn accent sm" href="/docs/${f}" target="_blank" rel="noopener">${I.ext} Apri</a><a class="icon-btn sm" href="/docs/${f}" download title="Scarica il PDF" aria-label="Scarica il PDF">${I.download}</a></div>`).join('')}</div>`;
}

function dati() {
  return `<div class="note">Tutto è salvato in un database SQLite sul tuo Mac: <code>life-suite/data/life-suite.db</code>. Niente viene cancellato per davvero: ciò che elimini va nel <b>cestino</b>, e ogni giorno il server salva una copia completa del database (ultimi 30 giorni).</div>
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
    pane.innerHTML = { generale, aspetto, widget: widgetPane, ai: aiPane, sicurezza, dati, guide }[k]();
    if (k === 'widget') montaWidgetPane(pane);
    if (k === 'ai') { $('#s-ai-opts', pane).innerHTML = aiOpts(); showTasks(pane); }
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
  const saveCats = debounce(() => saveSettings({ categories: S.settings.categories }), 500);
  const saveName = debounce(() => saveSettings({ name: S.settings.name }), 500);
  const saveAI = debounce(async patch => { await saveSettings({ ai: patch }); S.ai = await api('ai/status'); changed('ai'); }, 300);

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
      await saveSettings({ ai: { provider: e.target.value } }); S.ai = await api('ai/status'); changed('ai');
      await loadModels(true); syncModelUI(); show('ai');
    }
    // «Modello per attività»: si salva la riga cambiata, le altre restano come sono
    const tk = e.target.dataset.taskModel || e.target.dataset.taskEffort;
    if (tk) {
      const m = await loadModels(), t = m.tasks.find(x => x.id === tk), mod = e.target.dataset.taskModel ? e.target.value : t.model, eff = e.target.dataset.taskEffort ? e.target.value : t.effort;
      Object.assign(t, { model: mod, effort: eff });
      // si salvano solo le scelte diverse dal predefinito: se un giorno cambiano i predefiniti, chi non ha scelto li segue
      const tasks = Object.fromEntries(m.tasks.filter(x => x.model !== x.default.model || x.effort !== x.default.effort).map(x => [x.id, { model: x.model, effort: x.effort }]));
      await saveSettings({ ai: { tasks } });
      await loadModels(true); syncModelUI(); showTasks(pane); toast('Salvato');
    }
    if (id === 's-ourl') saveAI({ ollama_url: e.target.value.trim() });
    if (id === 's-omodel') saveAI({ ollama_model: e.target.value.trim() });
    if (id === 's-key' && e.target.value.trim()) { await saveSettings({ ai: { api_key: e.target.value.trim() } }); S.ai = await api('ai/status'); toast('API key salvata'); show('ai'); }
    if (id === 's-autolock') { await saveSettings({ security: { autolock_min: +e.target.value } }); changed('security'); toast('Salvato'); }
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
    if (el.closest('#s-catadd')) { S.settings.categories.push({ name: 'Nuova categoria', color: '#888888' }); await saveSettings({ categories: S.settings.categories }); show('generale'); }
    const cd = el.closest('[data-cdel]');
    if (cd) { if (S.settings.categories.length <= 1) return toast('Serve almeno una categoria', 'err'); S.settings.categories.splice(+cd.closest('.cat-row').dataset.i, 1); await saveSettings({ categories: S.settings.categories }); show('generale'); }
    if (el.closest('#s-tasks-reset')) { await saveSettings({ ai: { tasks: {} } }); await loadModels(true); syncModelUI(); showTasks(pane); toast('Modelli predefiniti ripristinati'); return; }
    if (el.closest('#s-keydel')) { await saveSettings({ ai: { clear_api_key: true } }); S.ai = await api('ai/status'); show('ai'); toast('API key rimossa'); }
    if (el.closest('#s-aitest')) {
      const r = $('#s-aires'); r.textContent = 'Provo…';
      try { const x = await api('ai/test', { method: 'POST' }); r.innerHTML = `<b style="color:var(--good)">${esc(x.reply)}</b>`; S.ai = x.status; changed('ai'); }
      catch (err) { r.innerHTML = `<span style="color:var(--bad)">${esc(err.message)}</span>`; }
    }
    if (el.closest('#s-pindel')) {
      const cur = $('#s-pcur').value; if (!cur) return toast('Inserisci il PIN attuale', 'err');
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
      try { await api(`backups/${encodeURIComponent(br.dataset.bkrestore)}/restore`, { method: 'POST' }); await loadAll(); applyTheme(); toast('Backup ripristinato ✓'); loadBackups(); loadTrash(); }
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
      if (data.app !== 'life-suite') return toast('Questo JSON non è un export della Life Suite', 'err');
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
        toast(`Importazione completata ✓${r?.counts?.immagini ? ` (${r.counts.immagini} immagini)` : ''}`); box.innerHTML = '';
      } catch (err) { toast(err.message, 'err'); }
      finally { delete box.dataset.busy; }
    };
  }
}

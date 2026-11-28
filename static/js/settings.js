// ============ impostazioni ============
import { S, api, saveSettings, changed, loadAll, restoreTrash } from './store.js';
import { $, $$, esc, I, modal, toast, confirmBox, debounce, MESI } from './util.js';
import { PROVIDER_LABEL } from './ai.js';

// ogni tema: nome, colore dello sfondo (tinta unita, vedi app.css) e colore principale
export const THEMES = {
  terracotta: ['Terracotta', '#f6efea', '#e0705a'], aurora: ['Aurora', '#eeebf8', '#7b61ff'],
  oceano: ['Oceano', '#eaf0f8', '#007aff'], salvia: ['Salvia', '#ebf2ed', '#2f9e63'],
  sabbia: ['Sabbia', '#f5f0e6', '#c2861d'], notte: ['Notte', '#0e0f1c', '#8f7bff'],
};
const mq = window.matchMedia('(prefers-color-scheme: dark)');

export function applyTheme(t = S.settings?.theme || {}) {
  const r = document.documentElement;
  r.dataset.theme = t.preset || 'terracotta';
  const dark = t.preset === 'notte' || t.mode === 'scuro' || (t.mode !== 'chiaro' && mq.matches);
  r.dataset.mode = dark ? 'dark' : 'light';
  const bg = $('.bg');
  if (t.bg_image) { bg.style.backgroundImage = `url(/api/background?v=${t.bg_image})`; bg.classList.add('has-image'); }
  else { bg.style.backgroundImage = ''; bg.classList.remove('has-image'); }
  const meta = document.querySelector('meta[name=theme-color]'); if (meta) meta.content = getComputedStyle(r).getPropertyValue('--bg-base').trim();
}
mq.addEventListener?.('change', () => applyTheme());

const TABS = [['generale', 'Generale', I.user], ['aspetto', 'Aspetto', I.palette], ['ai', 'Intelligenza artificiale', I.spark], ['sicurezza', 'PIN e sicurezza', I.shield], ['dati', 'Dati e backup', I.db]];

function generale() {
  const s = S.settings;
  return `<label class="f">Il tuo nome<input class="in" id="s-name" value="${esc(s.name)}" placeholder="Come vuoi essere chiamato?"></label>
    <h4>Città per il meteo</h4>
    <div class="row"><input class="in grow" id="s-city" placeholder="Cerca una città…" value="${esc(s.city?.name || '')}"><button class="btn dark" id="s-citygo">${I.search} Cerca</button></div>
    <div class="muted" style="font-size:12px">${s.city?.label ? `Attuale: <b>${esc(s.city.label)}</b>` : 'Nessuna città impostata.'}</div>
    <div class="city-res" id="s-cityres"></div>
    <h4>Categorie degli eventi</h4>
    <div class="list" id="s-cats">${(s.categories || []).map((c, i) => `<div class="cat-row" data-i="${i}"><input type="color" value="${c.color}" data-cc><input class="in" value="${esc(c.name)}" data-cn><button class="x-btn" data-cdel title="Rimuovi">${I.trash}</button></div>`).join('')}</div>
    <button class="btn ghost sm" id="s-catadd" style="align-self:flex-start">${I.plus} Aggiungi categoria</button>`;
}

function aspetto() {
  const t = S.settings.theme;
  return `<h4>Tema</h4><div class="themes">${Object.entries(THEMES).map(([k, [n, bg, ac]]) => `<button class="theme-opt ${t.preset === k ? 'on' : ''}" data-th="${k}"><i style="background:${bg}"><b style="background:${ac}"></b></i>${n}</button>`).join('')}</div>
    <h4>Modalità</h4><div class="seg" id="s-mode" style="align-self:flex-start">${[['auto', 'Automatica'], ['chiaro', 'Chiara'], ['scuro', 'Scura']].map(([k, l]) => `<button data-m="${k}" class="${(t.mode || 'auto') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <h4>Immagine di sfondo</h4>
    <div class="row"><button class="btn ghost" id="s-bgup">${I.upload} Carica immagine</button>${t.bg_image ? `<button class="btn danger" id="s-bgdel">Rimuovi</button>` : ''}<input type="file" accept="image/*" id="s-bgfile" hidden></div>
    <div class="muted" style="font-size:12px">Al posto della tinta unita puoi mettere una tua foto: si vede tra un pannello e l'altro.</div>`;
}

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
    <div class="row"><button class="btn dark" id="s-aitest">${I.spark} Prova connessione</button><span id="s-aires" class="muted" style="font-size:13px"></span></div>`;
}

function aiOpts() {
  const a = S.settings.ai;
  const effort = `<label class="f">Impegno di ragionamento<select class="in" id="s-effort">${[['low', 'Basso · più veloce'], ['medium', 'Medio · consigliato'], ['high', 'Alto · più accurato']].map(([k, l]) => `<option value="${k}" ${a.effort === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  if (a.provider === 'claude_code') return `<label class="f">Modello<select class="in" id="s-ccmodel">${[['opus', 'Opus · il migliore per studio e ragionamento'], ['sonnet', 'Sonnet · veloce ed equilibrato'], ['haiku', 'Haiku · rapidissimo']].map(([k, l]) => `<option value="${k}" ${a.claude_code_model === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>${effort}
    <div class="note full">Le risposte consumano i limiti del tuo piano come le chat su claude.ai. Nel pannello dell'assistente vedi la percentuale d'uso.</div>`;
  if (a.provider === 'anthropic') return `<label class="f">Modello<select class="in" id="s-apimodel">${[['claude-opus-5-5', 'Claude Opus 5.5 (consigliato)'], ['claude-sonnet-5-5', 'Claude Sonnet 5.5'], ['claude-haiku-5-5', 'Claude Haiku 5.5'], ['claude-fable-5-2', 'Claude Fable 5.2 (il più capace)']].map(([k, l]) => `<option value="${k}" ${a.api_model === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>${effort}
    <label class="f full">API key ${a.has_api_key ? '<span class="pill" style="color:var(--good)">salvata ✓</span>' : ''}<div class="row"><input class="in grow" type="password" id="s-key" placeholder="${a.has_api_key ? '••••••••••• (lascia vuoto per non cambiarla)' : 'sk-ant-…'}" autocomplete="off">${a.has_api_key ? `<button class="btn danger sm" id="s-keydel">Rimuovi</button>` : ''}</div></label>
    <div class="note full">La chiave resta solo nel database sul tuo Mac e non viene mai rimandata al browser.</div>`;
  return `<label class="f">Indirizzo Ollama<input class="in" id="s-ourl" value="${esc(a.ollama_url)}"></label><label class="f">Modello<input class="in" id="s-omodel" value="${esc(a.ollama_model)}" placeholder="llama3.1, qwen2.5, mistral…"></label>`;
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
    <div class="note">${lan ? `Con il PIN attivo puoi aprire la Life Suite da telefono o tablet sulla stessa rete Wi-Fi: <b>${lan}</b>` : 'Il server non è raggiungibile dalla rete locale.'}</div>`;
}

function dati() {
  return `<div class="note">Tutto è salvato in un database SQLite sul tuo Mac: <code>life-suite/data/life-suite.db</code>. Niente viene cancellato per davvero: ciò che elimini va nel <b>cestino</b>, e ogni giorno il server salva una copia completa del database (ultimi 30 giorni).</div>
    <h4>${I.archive.replace('<svg', '<svg width="13" height="13" style="vertical-align:-2px"')} Cestino</h4>
    <div id="trash-box" class="list"><span class="muted">Carico…</span></div>
    <h4>${I.save.replace('<svg', '<svg width="13" height="13" style="vertical-align:-2px"')} Backup del database</h4>
    <div class="row"><button class="btn dark" id="s-bknow">${I.save} Crea un backup adesso</button><span class="muted" style="font-size:12px">Uno automatico viene creato ogni giorno.</span></div>
    <div id="bk-box" class="list"><span class="muted">Carico…</span></div>
    <h4>Esporta</h4>
    <div class="row"><a class="btn dark" href="/api/export" download>${I.download} Esporta tutto in JSON</a></div>
    <div class="muted" style="font-size:12px">Contiene eventi, attività, obiettivi, corsi, argomenti, link, mappe e impostazioni. I file caricati e la API key non sono inclusi.</div>
    <h4>Importa</h4>
    <div class="row"><button class="btn ghost" id="s-imp">${I.upload} Scegli file JSON…</button><input type="file" accept="application/json,.json" id="s-impfile" hidden></div>
    <div id="s-impres"></div>`;
}

export function openSettings(tab = 'generale') {
  const m = modal({ title: 'Impostazioni', wide: true, body: `<div class="set-layout"><nav class="set-nav">${TABS.map(([k, l, ic]) => `<button data-st="${k}">${ic}${l}</button>`).join('')}</nav><div class="set-pane" id="spane"></div></div>`, footer: `<button class="btn accent" data-close>Fatto</button>` });
  const pane = $('#spane', m.el);
  const show = k => {
    tab = k; $$('[data-st]', m.el).forEach(b => b.classList.toggle('on', b.dataset.st === k));
    pane.innerHTML = { generale, aspetto, ai: aiPane, sicurezza, dati }[k]();
    if (k === 'ai') $('#s-ai-opts', pane).innerHTML = aiOpts();
    if (k === 'dati') { loadTrash(); loadBackups(); }
  };

  const fmtWhen = s => { if (!s) return ''; const d = new Date(s); return `${d.getDate()} ${MESI[d.getMonth()].slice(0, 3)} ${d.getFullYear()}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const KIND_IC = { events: '📅', tasks: '✅', goals: '🎯', courses: '🎓', topics: '📚', materials: '📎', links: '🔗', maps: '🧠', chat: '💬' };
  const EXTRA = { topics: 'argomenti', links: 'link', maps: 'mappe', materials: 'materiali', folders: 'cartelle' };
  async function loadTrash() {
    const box = $('#trash-box', pane); if (!box) return;
    try {
      const items = await api('trash');
      box.innerHTML = items.length ? items.map(t => {
        const extra = Object.entries(t.extra || {}).map(([k, n]) => `${n} ${EXTRA[k] || k}`).concat(t.messages ? [`${t.messages} messaggi`] : []).join(', ');
        return `<div class="file"><div class="fi" style="background:var(--chip-strong);font-size:18px">${KIND_IC[t.kind] || '🗂️'}</div>
          <div class="grow"><b>${esc(t.label)}</b><small>${esc(t.kind_label)} · eliminato il ${fmtWhen(t.deleted_at)}${extra ? ' · con ' + esc(extra) : ''}</small></div>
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
          <a class="icon-btn sm" href="/api/backups/${encodeURIComponent(b.name)}" download title="Scarica una copia">${I.download}</a>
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
    if (e.target.name === 'prov') { S.settings.ai.provider = e.target.value; await saveAI({ provider: e.target.value }); show('ai'); }
    if (id === 's-ccmodel') saveAI({ claude_code_model: e.target.value });
    if (id === 's-apimodel') saveAI({ api_model: e.target.value });
    if (id === 's-effort') saveAI({ effort: e.target.value });
    if (id === 's-ourl') saveAI({ ollama_url: e.target.value.trim() });
    if (id === 's-omodel') saveAI({ ollama_model: e.target.value.trim() });
    if (id === 's-key' && e.target.value.trim()) { await saveSettings({ ai: { api_key: e.target.value.trim() } }); S.ai = await api('ai/status'); toast('API key salvata'); show('ai'); }
    if (id === 's-autolock') { await saveSettings({ security: { autolock_min: +e.target.value } }); changed('security'); toast('Salvato'); }
    if (id === 's-bgfile' && e.target.files[0]) {
      const f = e.target.files[0];
      try { await api('background', { method: 'POST', raw: f }); setTheme({ bg_image: Date.now().toString(36) }); show('aspetto'); toast('Sfondo aggiornato'); } catch (err) { toast(err.message, 'err'); }
    }
    if (id === 's-impfile' && e.target.files[0]) importFile(e.target.files[0]);
  });
  pane.addEventListener('click', async e => {
    const el = e.target;
    const th = el.closest('[data-th]'); if (th) { setTheme({ preset: th.dataset.th }); $$('[data-th]', pane).forEach(b => b.classList.toggle('on', b === th)); }
    const md = el.closest('#s-mode button'); if (md) { setTheme({ mode: md.dataset.m }); $$('#s-mode button', pane).forEach(b => b.classList.toggle('on', b === md)); }
    if (el.closest('#s-bgup')) $('#s-bgfile').click();
    if (el.closest('#s-bgdel')) { await api('background', { method: 'DELETE' }); setTheme({ bg_image: '' }); show('aspetto'); }
    if (el.closest('#s-citygo')) searchCity();
    const cr = el.closest('[data-city]');
    if (cr) { const c = JSON.parse(cr.dataset.city); await saveSettings({ city: c }); S.weather = null; changed('city'); toast('Città impostata: ' + c.label); show('generale'); }
    if (el.closest('#s-catadd')) { S.settings.categories.push({ name: 'Nuova categoria', color: '#888888' }); await saveSettings({ categories: S.settings.categories }); show('generale'); }
    const cd = el.closest('[data-cdel]');
    if (cd) { if (S.settings.categories.length <= 1) return toast('Serve almeno una categoria', 'err'); S.settings.categories.splice(+cd.closest('.cat-row').dataset.i, 1); await saveSettings({ categories: S.settings.categories }); show('generale'); }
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
    if (tp && await confirmBox('Eliminare <b>definitivamente</b> questo elemento? Questa volta non si potrà più recuperare (resta solo nei backup giornalieri).', { ok: 'Elimina per sempre' })) {
      await api('trash/' + tp.dataset.tpurge, { method: 'DELETE' }); toast('Eliminato definitivamente'); return loadTrash();
    }
    if (el.closest('#s-tempty') && await confirmBox('Svuotare il cestino? Gli elementi non si potranno più recuperare dall\'app (restano nei backup giornalieri).', { ok: 'Svuota' })) {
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
    let data;
    try { data = JSON.parse(await file.text()); } catch { return toast('Il file non è un JSON valido', 'err'); }
    if (data.app !== 'life-suite') return toast('Questo JSON non è un export della Life Suite', 'err');
    const n = ['events', 'tasks', 'goals', 'courses', 'topics', 'links', 'maps'].map(k => `${(data[k] || []).length} ${k}`).join(', ');
    const box = $('#s-impres');
    box.innerHTML = `<div class="note">Il file contiene: ${n}. Esportato il ${esc((data.exported_at || '').replace('T', ' alle '))}.</div>
      <div class="row" style="margin-top:8px"><button class="btn accent" data-impmode="merge">Unisci ai dati attuali</button><button class="btn danger" data-impmode="replace">Sostituisci tutto</button></div>`;
    box.onclick = async e => {
      const b = e.target.closest('button[data-impmode]'); if (!b) return;
      if (b.dataset.impmode === 'replace' && !await confirmBox('Sostituire <b>tutti</b> i dati attuali con quelli del file? Viene fatto prima un backup automatico.', { ok: 'Sostituisci' })) return;
      try { await api('import', { method: 'POST', body: { data, mode: b.dataset.impmode } }); await loadAll(); applyTheme(); toast('Importazione completata ✓'); box.innerHTML = ''; }
      catch (err) { toast(err.message, 'err'); }
    };
  }
}

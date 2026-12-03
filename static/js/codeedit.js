// ============ L'EDITOR DEL LABORATORIO CODICE ============
// CodeMirror 6 (static/vendor/codemirror, collegato dalla mappa degli import di index.html), caricato solo quando il
// laboratorio compare. Un solo editor alla volta; ogni file ha il suo «stato» (testo, annulla e ripeti, selezione), che
// resta in memoria anche quando l'editor passa dal laboratorio alla finestra a tutto schermo e ritorno.
// Colori e caratteri vengono dalle variabili CSS dell'app (app.css, «Laboratorio codice»): seguono chiaro e scuro da soli.
import { EditorState, StateEffect, StateField } from '@codemirror/state';
import {
  EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, dropCursor,
  highlightSpecialChars, rectangularSelection, Decoration,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { indentOnInput, bracketMatching, syntaxHighlighting, HighlightStyle, StreamLanguage, indentUnit } from '@codemirror/language';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { search, searchKeymap, highlightSelectionMatches, openSearchPanel } from '@codemirror/search';
import { setDiagnostics } from '@codemirror/lint';
import { python } from '@codemirror/lang-python';
import { cpp } from '@codemirror/lang-cpp';
import { octave } from '@codemirror/legacy-modes/mode/octave';
import { tags as t } from '@lezer/highlight';

// le scritte di CodeMirror (cerca e sostituisci, vai alla riga) in italiano
const FRASI = {
  Find: 'Cerca', Replace: 'Sostituisci', next: 'successivo', previous: 'precedente', all: 'tutti', 'match case': 'maiuscole',
  regexp: 'espressione regolare', 'by word': 'parola intera', replace: 'sostituisci', 'replace all': 'sostituisci tutti',
  close: 'chiudi', 'current match': 'risultato attuale', 'on line': 'alla riga', 'replaced $ matches': 'sostituiti $ risultati',
  'replaced match on line $': 'sostituito il risultato alla riga $', 'Go to line': 'Vai alla riga', go: 'vai',
  'Control character': 'Carattere di controllo', 'Selection deleted': 'Selezione eliminata', Diagnostics: 'Errori',
  'No diagnostics': 'Nessun errore', 'folded code': 'codice ripiegato', unfold: 'espandi', Completions: 'Completamenti',
};

// i colori della sintassi: variabili CSS, così cambiano con il tema
const COLORI = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.moduleKeyword, t.definitionKeyword, t.modifier], color: 'var(--cm-kw)', fontWeight: '600' },
  { tag: [t.string, t.special(t.string), t.character], color: 'var(--cm-str)' },
  { tag: [t.number, t.bool, t.null, t.atom], color: 'var(--cm-num)' },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: 'var(--cm-com)', fontStyle: 'italic' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.macroName], color: 'var(--cm-fn)' },
  { tag: [t.definition(t.variableName), t.definition(t.function(t.variableName))], color: 'var(--cm-def)' },
  { tag: [t.typeName, t.className, t.standard(t.typeName), t.namespace], color: 'var(--cm-type)' },
  { tag: [t.processingInstruction, t.meta, t.annotation], color: 'var(--cm-meta)' },
  { tag: [t.self, t.special(t.variableName)], color: 'var(--cm-kw)' },
  { tag: t.invalid, color: 'var(--red)' },
]);

const TEMA = EditorView.theme({
  '&': { height: '100%', fontSize: '13.5px', color: 'var(--ink)', backgroundColor: 'transparent' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace', lineHeight: '1.6' },
  '.cm-content': { padding: '8px 0', caretColor: 'var(--accent)' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--accent)', borderLeftWidth: '2px' },
  '.cm-gutters': { backgroundColor: 'transparent', color: 'var(--ink-3)', border: 'none', paddingLeft: '4px' },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 10px 0 6px', minWidth: '28px' },
  '.cm-activeLine': { backgroundColor: 'var(--cm-active)' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--ink-2)', fontWeight: '600' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'var(--cm-sel) !important' },
  '.cm-matchingBracket': { backgroundColor: 'var(--cm-match)', outline: '1px solid var(--cm-match-line)', borderRadius: '2px' },
  '.cm-nonmatchingBracket': { backgroundColor: 'color-mix(in srgb, var(--red) 22%, transparent)' },
  '.cm-selectionMatch': { backgroundColor: 'var(--cm-match)' },
  '.cm-searchMatch': { backgroundColor: 'color-mix(in srgb, var(--yellow) 35%, transparent)', borderRadius: '2px' },
  '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'color-mix(in srgb, var(--orange) 45%, transparent)' },
  '.cm-panels': { backgroundColor: 'var(--chip)', color: 'var(--ink)' },
  '.cm-panels.cm-panels-bottom': { borderTop: '1px solid var(--hair)' },
  '.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--hair)' },
  '.cm-panel.cm-search': { padding: '8px 10px', fontSize: '12.5px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' },
  '.cm-panel.cm-search input.cm-textfield': { font: 'inherit', fontSize: '12.5px', padding: '4px 8px', borderRadius: '8px', border: '1px solid var(--line)', background: 'var(--card-solid)', color: 'var(--ink)' },
  '.cm-panel.cm-search button.cm-button': { font: 'inherit', fontSize: '12px', padding: '4px 9px', borderRadius: '8px', border: 'none', background: 'var(--fill)', backgroundImage: 'none', color: 'var(--ink)', cursor: 'pointer' },
  '.cm-panel.cm-search label': { display: 'inline-flex', alignItems: 'center', gap: '4px', color: 'var(--ink-2)' },
  '.cm-panel.cm-search [name=close]': { fontSize: '18px', color: 'var(--ink-3)', right: '8px' },
  '.cm-diagnostic-error': { borderLeft: '3px solid var(--red)' },
  '.cm-diagnostic-warning': { borderLeft: '3px solid var(--orange)' },
  '.cm-lintRange-error': { backgroundImage: 'none', textDecoration: 'underline wavy var(--red)', textUnderlineOffset: '3px' },
  '.cm-lintRange-warning': { backgroundImage: 'none', textDecoration: 'underline wavy var(--orange)', textUnderlineOffset: '3px' },
  '.cm-tooltip': { backgroundColor: 'var(--card-solid)', color: 'var(--ink)', border: '1px solid var(--hair)', borderRadius: '10px', boxShadow: '0 6px 24px rgba(0,0,0,.14)', fontSize: '12.5px' },
  '.cm-tooltip-lint': { padding: '2px 0' },
  '.cm-ls-flash': { animation: 'cm-ls-flash 1.8s ease-out' },
  '.cm-ls-err': { backgroundColor: 'color-mix(in srgb, var(--red) 11%, transparent)' },
});

// ---------------------------------------------------------------- linguaggio dal nome del file
export const lingua = nome => {
  const e = (nome.split('.').pop() || '').toLowerCase();
  return e === 'py' ? 'python' : ['c', 'h'].includes(e) ? 'c' : ['cpp', 'cc', 'cxx', 'hpp', 'hh', 'hxx'].includes(e) ? 'cpp' : e === 'm' ? 'octave' : 'testo';
};
const supporto = (nome, progetto) => {
  const l = lingua(nome);
  if (l === 'python') return python();
  if (l === 'c' || l === 'cpp') return cpp();
  if (l === 'octave') return StreamLanguage.define(octave);
  return progetto === 'python' ? python() : [];
};

// ---------------------------------------------------------------- evidenziare una riga (un errore cliccato nella console)
const flash = StateEffect.define();
const flashField = StateField.define({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) if (e.is(flash)) deco = e.value == null ? Decoration.none : Decoration.set([Decoration.line({ class: e.value.cls }).range(e.value.pos)]);
    return deco;
  },
  provide: f => EditorView.decorations.from(f),
});

// chi ascolta: il laboratorio aperto adesso (codelab.js). Così gli stati dei file non dipendono da un editor in particolare
export const ON = { change: null, run: null, save: null };

// lo stato di un file: testo, linguaggio, annulla e ripeti
export function statoFile(testo, nome, progetto) {
  return EditorState.create({
    doc: testo,
    extensions: [
      lineNumbers(), highlightActiveLineGutter(), highlightSpecialChars(), history(), drawSelection(), dropCursor(),
      EditorState.allowMultipleSelections.of(true), indentOnInput(), syntaxHighlighting(COLORI), bracketMatching(),
      closeBrackets(), rectangularSelection(), highlightActiveLine(), highlightSelectionMatches(),
      search({ top: true }), indentUnit.of('    '), EditorState.tabSize.of(4), EditorState.phrases.of(FRASI),
      keymap.of([
        { key: 'Mod-Enter', run: () => { ON.run?.(); return true; }, preventDefault: true },
        { key: 'Mod-s', run: () => { ON.save?.(); return true; }, preventDefault: true },
        ...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, indentWithTab,
      ]),
      supporto(nome, progetto), TEMA, flashField,
      EditorView.updateListener.of(u => { if (u.docChanged) ON.change?.(u.state); }),
      EditorView.contentAttributes.of({ 'aria-label': `Codice di ${nome}`, spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }),
    ],
  });
}

// lo stato di un file senza gli errori sottolineati (un'esecuzione nuova), o con questi errori: [{ riga, col, msg, grave }]
export const senzaErrori = st => st.update(setDiagnostics(st, [])).state;
const diagnosi = (doc, list) => list.filter(d => d.riga >= 1 && d.riga <= doc.lines).map(d => {
  const line = doc.line(d.riga), from = Math.min(line.to, line.from + Math.max(0, (d.col || 1) - 1));
  return { from, to: Math.max(from, line.to), severity: d.grave === false ? 'warning' : 'error', message: d.msg };
});
export const conErrori = (st, list) => st.update(setDiagnostics(st, diagnosi(st.doc, list))).state;

// l'editor dentro host. setState cambia file (lo stato del file uscente resta a chi lo ha chiesto)
export function creaEditor(host) {
  const view = new EditorView({ parent: host, state: EditorState.create({ doc: '' }) });
  let flashT = 0;
  return {
    view,
    get state() { return view.state; },
    setState(st) { view.setState(st); },
    focus() { view.focus(); },
    cerca() { openSearchPanel(view); },
    // porta il cursore alla riga (e colonna) e la evidenzia per un momento; err = resta segnata in rosso
    vaiA(riga, col = 1, { err = false } = {}) {
      const doc = view.state.doc, n = Math.max(1, Math.min(doc.lines, riga | 0)), line = doc.line(n);
      const pos = Math.min(line.to, line.from + Math.max(0, (col | 0) - 1));
      view.dispatch({ selection: { anchor: pos }, effects: [EditorView.scrollIntoView(pos, { y: 'center' }), flash.of({ pos: line.from, cls: err ? 'cm-ls-err cm-ls-flash' : 'cm-ls-flash' })] });
      clearTimeout(flashT);
      if (!err) flashT = setTimeout(() => view.dispatch({ effects: flash.of(null) }), 1900);
      view.focus();
    },
    pulisci() { view.dispatch({ effects: flash.of(null), ...setDiagnostics(view.state, []) }); },
    // errori del compilatore o di Python sotto le righe: [{ riga, col, msg, grave }]
    errori(list) { view.dispatch(setDiagnostics(view.state, diagnosi(view.state.doc, list))); },
    destroy() { clearTimeout(flashT); view.destroy(); },
  };
}

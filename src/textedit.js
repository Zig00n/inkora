// Textfelder: Formatierung, Tabellen, Tab-Taste, To-dos, Rechtschreibprüfung.
import { seenAt } from './draw.js';
import { h, icon, iconBtn, menu, modal, uid, escapeHtml, numCombo } from './util.js';
import * as ON from './schreibhilfen.js';
import { attachGrammar, detachGrammar } from './grammar.js';
import { cleanRichText } from './sicher.js';

const FONT_CANDIDATES = ['Calibri', 'Segoe UI', 'Arial', 'Verdana', 'Times New Roman', 'Georgia', 'Cambria', 'Consolas', 'Comic Sans MS', 'Segoe Print', 'Ink Free',
  'Aptos', 'Aptos Display', 'Aptos Serif', 'Arial Black', 'Arial Narrow', 'Arial Rounded MT Bold', 'Bahnschrift', 'Baskerville Old Face', 'Bell MT', 'Book Antiqua', 'Bookman Old Style', 'Bradley Hand ITC', 'Brush Script MT', 'Calibri Light', 'Candara', 'Cascadia Code', 'Castellar', 'Century', 'Century Gothic', 'Century Schoolbook', 'Constantia', 'Cooper Black', 'Corbel', 'Courier New', 'Curlz MT', 'Ebrima', 'Elephant', 'Footlight MT Light', 'Forte', 'Franklin Gothic Medium', 'Freestyle Script', 'French Script MT', 'Gabriola', 'Garamond', 'Gill Sans MT', 'Goudy Old Style', 'Harrington', 'Impact', 'Jokerman', 'Kristen ITC', 'Leelawadee UI', 'Lucida Bright', 'Lucida Calligraphy', 'Lucida Console', 'Lucida Handwriting', 'Lucida Sans Unicode', 'Magneto', 'Microsoft Sans Serif', 'Mistral', 'Monotype Corsiva', 'MV Boli', 'Old English Text MT', 'Palace Script MT', 'Palatino Linotype', 'Papyrus', 'Perpetua', 'Ravie', 'Rockwell', 'Script MT Bold', 'Segoe Script', 'Showcard Gothic', 'Sitka Text', 'Stencil', 'Sylfaen', 'Tahoma', 'Tempus Sans ITC', 'Trebuchet MS', 'Tw Cen MT', 'Viner Hand ITC', 'Vivaldi', 'Vladimir Script',
  // macOS
  'Helvetica Neue', 'Avenir Next', 'American Typewriter', 'Apple Chancery', 'Baskerville', 'Bradley Hand', 'Chalkboard SE', 'Chalkduster', 'Charter', 'Cochin', 'Copperplate', 'Didot', 'Futura', 'Gill Sans', 'Hoefler Text', 'Marker Felt', 'Menlo', 'Monaco', 'Noteworthy', 'Optima', 'Palatino', 'Snell Roundhand', 'Zapfino'];
/** Nur Schriften anbieten, die auf diesem Computer installiert sind (Breitenvergleich mit Ersatzschriften) */
const installed = (() => {
  const g = document.createElement('canvas').getContext('2d');
  const width = (f) => { g.font = '72px ' + f; return g.measureText('mmmmwwwwllliii@#Qg').width; };
  const base = { monospace: width('monospace'), serif: width('serif') };
  return (f) => Object.keys(base).some((b) => width(`"${f}", ${b}`) !== base[b]);
})();
export const FONTS = FONT_CANDIDATES.filter((f, i) => i < 1 || installed(f));
/** Absatzformate: [Schlüssel, Name, Element, Klasse] */
const BLOCKS = [['div', 'Normal', 'div', ''], ['title', 'Titel', 'h1', 'title'], ['sub', 'Untertitel', 'h2', 'sub'],
  ...[1, 2, 3, 4, 5, 6].map((n) => ['h' + n, 'Überschrift ' + n, 'h' + n, '']),
  ['line', 'Überschrift mit Linie', 'h2', 'line'], ['bar', 'Überschrift farbig hinterlegt', 'h2', 'bar'], ['side', 'Überschrift mit Balken', 'h2', 'side'],
  ['blockquote', 'Zitat', 'blockquote', ''], ['hint', 'Hinweis-Kasten', 'blockquote', 'hint'], ['warn', 'Achtung-Kasten', 'blockquote', 'warn'], ['pre', 'Code', 'pre', '']];
const SIZES = [6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 40, 48, 60, 72, 96, 120];
const MARKER = ['#fff176', '#a5f3a1', '#9ad7ff', '#ffb3d9', '#ffcc80', '#d1c4ff', 'transparent'];
const TEXT_COLORS = ['#111111', '#555555', '#d32f2f', '#e8590c', '#f2b400', '#2f9e44', '#1971c2', '#7048e8', '#c2255c', '#ffffff'];
const BOX_BG = [null, '#fffbe6', '#eef6ff', '#effaf0', '#fff0f6', '#f4f0ff', '#ffffff', '#f1f3f5'];

export class TextEditor {
  constructor(app) {
    this.app = app;
    this.bar = document.getElementById('textbar');
    this.savedRange = null;
    this.buildBar();
    document.addEventListener('selectionchange', () => {
      const el = this.el();
      const sel = getSelection();
      if (el && sel.rangeCount && el.contains(sel.anchorNode)) {
        this.savedRange = sel.getRangeAt(0).cloneRange();
        this.updateBarState();
      }
    });
  }

  get viewer() { return this.app.viewer; }
  get editing() { return this.viewer?.editing; }
  el() {
    const e = this.editing;
    return e && this.viewer.objElement(e.pageId, e.annotId);
  }

  /* ---------- Beginnen / Beenden ---------- */
  /** (x, y) = Klickpunkt: die Schreibmarke der ersten Zeile landet genau dort */
  create(viewer, pageId, x, y) {
    if (viewer.editing) this.finish();
    const doc = viewer.doc;
    const snap = doc.snapshot();
    const s = this.app.settings;
    const size = this.lastSize || s.textSize || 14; // zuletzt gewählte Größe gilt auch für das nächste neue Feld
    const auto = s.textAutoGrow !== false;
    // Rahmen 1 + Innenabstand 6/4 (siehe .tb), Zeile mittig auf dem Cursor
    x -= 7;
    y -= 5 + (size * 1.35) / 2;
    if (!doc.pageById(pageId).grow) { x = Math.max(0, x); y = Math.max(0, y); }
    const a = { id: uid(), type: 'text', x, y, w: auto ? 40 : s.textWidth || 320, h: 24, ...(auto ? { auto: true } : {}), html: '', font: s.textFont, size, ...(s.textColor && s.textColor !== '#000000' ? { fg: s.textColor } : {}) };
    doc.pageById(pageId).annots.push(a);
    viewer.renderObjects(viewer.views.get(pageId));
    this.start(viewer, pageId, a.id, snap, true);
    return a;
  }

  edit(viewer, pageId, annotId, cx, cy) {
    if (viewer.editing?.annotId === annotId) return;
    if (viewer.editing) this.finish();
    this.start(viewer, pageId, annotId, viewer.doc.snapshot(), false, cx, cy);
  }

  start(viewer, pageId, annotId, snap, isNew, cx, cy) {
    const el = viewer.objElement(pageId, annotId);
    if (!el) return;
    const a = viewer.doc.pageById(pageId).annots.find((q) => q.id === annotId);
    viewer.clearSelection();
    viewer.editing = { pageId, annotId, snap, isNew, orig: a.html };
    el.contentEditable = 'true';
    el.spellcheck = this.app.settings.spellcheck;
    el.lang = this.app.settings.spellLang || 'de';
    el.classList.add('editing');
    // Automatisch erweitern: Feld wächst mit dem Text, Umbruch erst am Seitenrand
    if (a.auto && this.app.settings.textAutoGrow !== false) {
      // endlose Seite hat keinen Rand: umbrechen wie auf der Grundgröße, weiter rechts nach einer Zeilenlänge
      const pg = viewer.doc.pageById(pageId), pw = pg.grow ? Math.max(pg.base[0], a.x + 420) : viewer.doc.pageSize(pg).w;
      Object.assign(el.style, { width: 'max-content', minWidth: '40px', maxWidth: Math.max(60, pw - a.x - 8) + 'px' });
    }
    el.focus({ preventScroll: true });
    document.execCommand('styleWithCSS', false, true);
    document.execCommand('defaultParagraphSeparator', false, 'div');
    const sel = getSelection();
    let placed = false;
    if (cx != null) {
      let pos = document.caretPositionFromPoint?.(cx, cy);
      if (!pos && document.caretRangeFromPoint) { // Safari/WebKit (macOS)
        const r = document.caretRangeFromPoint(cx, cy);
        if (r) pos = { offsetNode: r.startContainer, offset: r.startOffset };
      }
      if (pos && el.contains(pos.offsetNode)) {
        sel.collapse(pos.offsetNode, pos.offset);
        placed = true;
      }
    }
    if (!placed) {
      sel.selectAllChildren(el);
      sel.collapseToEnd();
    }
    el.onkeydown = (e) => this.onKey(e);
    el.oninput = () => this.onInput();
    // AutoKorrektur über beforeinput: funktioniert auch mit Bildschirmtastatur & Handschrift-Eingabe
    el.onbeforeinput = (e) => {
      if (e.inputType !== 'insertText' || !e.data || !/^[ .,!?;:]$/.test(e.data)) return;
      const r = this.autoFormat(e.data);
      if (!r) return;
      e.preventDefault();
      if (r === 'changed') document.execCommand('insertText', false, e.data);
    };
    el.onpaste = (e) => this.onPaste(e);
    // Markierten Text im Feld verschieben macht der Browser; alles von außen geht denselben geprüften Weg wie Einfügen
    let own = false;
    el.ondragstart = () => { own = true; };
    el.ondragend = () => { own = false; };
    el.ondrop = (e) => { if (!own && !e.dataTransfer.types.includes('Files')) this.onDrop(e); };
    el.onmousedown = (e) => this.todoClick(e);
    if (this.app.settings.grammar) attachGrammar(el, this.app.settings);
    this.syncBar();
    this.updateBarState();
    this.app.onEditingChanged?.();
  }

  finish() {
    const viewer = this.viewer;
    const ed = viewer?.editing;
    if (!ed) return;
    const el = viewer.objElement(ed.pageId, ed.annotId);
    viewer.editing = null;
    detachGrammar();
    this.syncBar();
    const doc = viewer.doc;
    const page = doc.pageById(ed.pageId);
    const a = page?.annots.find((q) => q.id === ed.annotId);
    if (el) {
      el.contentEditable = 'false';
      el.classList.remove('editing');
      el.onkeydown = el.oninput = el.onpaste = el.onmousedown = el.onbeforeinput = el.ondragstart = el.ondragend = el.ondrop = null;
    }
    const clearGrow = () => { if (el) el.style.minWidth = el.style.maxWidth = ''; };
    if (a && el) {
      const empty = !el.textContent.replace(/​/g, '').trim() && !el.querySelector('table,img,li');
      if (empty) {
        viewer.dropParts([a]);
        page.annots = page.annots.filter((q) => q.id !== a.id);
        if (!ed.isNew) doc.pushUndo(ed.snap);
      } else {
        a.html = cleanRichText(el.innerHTML, { edit: true });
        const w0 = a.w;
        // Größe an den Text anpassen (Auto-Wachsen oder Button „An Text anpassen“), mit etwas Spielraum
        const fit = !!this.app.toolOpts.text?.fit;
        if (fit && el.style.width !== 'max-content') Object.assign(el.style, { width: 'max-content', maxWidth: a.w + 'px' });
        if (el.style.width === 'max-content') a.w = Math.ceil(el.offsetWidth) + (fit ? 12 : 2);
        a.h = Math.ceil(el.offsetHeight) + (fit ? 4 : 0);
        // auch reine Größenänderung speichern: repariert zu schmal gespeicherte Felder schon durch Rein- und Rausklicken
        if (ed.isNew || a.html !== ed.orig || a.w !== w0) doc.pushUndo(ed.snap);
      }
    }
    clearGrow();
    getSelection().removeAllRanges();
    viewer.redrawPage(ed.pageId);
    this.app.onEditingChanged?.();
  }

  /** Text im offenen Feld ins Dokument übernehmen, ohne das Feld zu schließen (automatisches Speichern beim Tippen) */
  flush(doc) {
    const ed = this.viewer?.editing;
    if (!ed || this.viewer.doc !== doc) return;
    const el = this.viewer.objElement(ed.pageId, ed.annotId);
    const a = doc.pageById(ed.pageId)?.annots.find((q) => q.id === ed.annotId);
    if (!el || !a || !el.textContent.replace(/​/g, '').trim()) return;
    a.html = cleanRichText(el.innerHTML, { edit: true });
    a.h = Math.max(a.h, Math.ceil(el.offsetHeight)); // gewachsener Text wird nicht abgeschnitten
    // mitwachsendes Feld: Breite mitspeichern, sonst bleibt die Startbreite (40) und der Text bricht nach dem Öffnen nach jeder Silbe um
    if (el.style.width === 'max-content') a.w = Math.max(a.w, Math.ceil(el.offsetWidth) + 2);
  }

  onInput() {
    const el = this.el();
    if (!el) return;
    // neue To-do-Einträge nicht schon als erledigt markieren
    el.querySelectorAll('ul.todo > li.done').forEach((li) => { if (!li.textContent.trim()) li.classList.remove('done'); });
    this.viewer.doc.markDirty();
    const v = this.viewer.views.get(this.editing.pageId);
    if (v) this.viewer.makeRoom(v, false, { r: el.offsetLeft + el.offsetWidth, b: el.offsetTop + el.offsetHeight });
    this.followCaret();
  }

  /** Schreibmarke beim Tippen im Fenster halten */
  followCaret() {
    const sel = getSelection(), el = this.el();
    if (!el || !sel.rangeCount || !el.contains(sel.focusNode)) return;
    const range = document.createRange();
    range.setStart(sel.focusNode, sel.focusOffset);
    let c = range.getClientRects()[0];
    if (!c) c = (sel.focusNode.nodeType === 1 ? sel.focusNode.childNodes[sel.focusOffset] : null)?.getBoundingClientRect?.() || (sel.focusNode.nodeType === 1 ? sel.focusNode : sel.focusNode.parentElement).getBoundingClientRect(); // leere Zeile
    const box = this.viewer.el, R = box.getBoundingClientRect(), gap = 24;
    const L = R.left + gap, T = R.top + gap, X = R.left + box.clientWidth - gap, Y = R.top + box.clientHeight - gap;
    const dx = c.left > X ? c.left - X : c.left < L ? c.left - L : 0, dy = c.bottom > Y ? c.bottom - Y : c.top < T ? c.top - T : 0;
    if (dx || dy) box.scrollBy({ left: dx, top: dy, behavior: 'instant' });
  }

  /** Tabellen formatiert, sonst nur den Text einfügen. false = nichts davon dabei */
  insertData(data) {
    const html = data.getData('text/html'), text = data.getData('text/plain');
    if (html && /<table/i.test(html)) document.execCommand('insertHTML', false, cleanRichText(html, { edit: true }));
    else if (text) document.execCommand('insertText', false, text);
    else return false;
    return true;
  }

  onDrop(e) {
    e.preventDefault();
    const el = this.el(), pos = document.caretPositionFromPoint?.(e.clientX, e.clientY), r = pos ? null : document.caretRangeFromPoint?.(e.clientX, e.clientY);
    const node = pos ? pos.offsetNode : r?.startContainer;
    el.focus({ preventScroll: true });
    if (node && el.contains(node)) getSelection().collapse(node, pos ? pos.offset : r.startOffset);
    this.insertData(e.dataTransfer);
  }

  onPaste(e) {
    e.preventDefault();
    if (!this.insertData(e.clipboardData)) {
      // Bild aus Zwischenablage → als Bild-Anmerkung einfügen
      const item = [...e.clipboardData.items].find((i) => i.type.startsWith('image/'));
      if (item) this.app.pasteImageFile(item.getAsFile());
    }
  }

  todoClick(e) {
    const li = e.target.closest?.('ul.todo > li');
    if (li && e.clientX < li.getBoundingClientRect().left) {
      e.preventDefault();
      li.classList.toggle('done');
      this.viewer.doc.markDirty();
    }
  }

  /** Checkbox anklicken, ohne im Bearbeitungsmodus zu sein (cx, cy am Bildschirm, x, y auf der Seite) */
  toggleTodoAt(viewer, v, cx, cy, x, y) {
    for (const li of v.el.querySelectorAll('.obj-layer ul.todo > li')) {
      const r = li.getBoundingClientRect();
      const em = parseFloat(getComputedStyle(li).fontSize) * viewer.scale;
      if (cx >= r.left - 1.45 * em && cx <= r.left && cy >= r.top && cy <= r.top + 1.3 * em) {
        const tb = li.closest('.tb');
        const page = viewer.doc.pageById(v.id);
        const a = seenAt(page.annots, x, y).find((q) => q.id === tb.dataset.aid);
        if (!a) continue; // unter einem Bild
        viewer.doc.checkpoint();
        li.classList.toggle('done');
        a.html = cleanRichText(tb.innerHTML, { edit: true });
        viewer.redrawPage(v.id);
        return true;
      }
    }
    return false;
  }

  /* ---------- Tastatur ---------- */
  onKey(e) {
    e.stopPropagation();
    const k = e.key;
    if (k === 'Escape') {
      e.preventDefault();
      const ed = this.editing;
      this.finish();
      if (ed) this.viewer.setSelection(ed.pageId, [ed.annotId]);
      return;
    }
    if (k === 'Tab') {
      e.preventDefault();
      this.handleTab(e.shiftKey);
      return;
    }
    if (k === 'Enter' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && this.autoFormat('Enter') === 'consumed') {
      e.preventDefault();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && k === '1') { e.preventDefault(); this.toggleTodo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (k === '>' || k === '<')) { e.preventDefault(); this.stepFontSize(k === '>' ? 1 : -1); return; }
    if (e.altKey && e.shiftKey && (k === 'D' || k === 'd')) { e.preventDefault(); this.insertDate(); return; }
    if (e.altKey && e.shiftKey && (k === 'T' || k === 't')) { e.preventDefault(); this.insertTime(); return; }
    if ((e.ctrlKey || e.metaKey) && (k === 's' || k === 'S' || k === 'p' || k === 'z' || k === 'y')) {
      if (k === 's' || k === 'S' || k === 'p') { e.preventDefault(); this.finish(); this.app.handleKey(e); }
      // Strg+Z/Y bleiben im Editor (Text-Undo)
    }
    if ((e.ctrlKey || e.metaKey) && e.altKey && k === 't') { e.preventDefault(); this.insertTable(2, 2); }
  }

  /** Schreibhilfen beim Tippen. 'consumed' = Zeichen nicht einfügen, 'changed' = Text vor dem Cursor geändert, false = nichts. */
  autoFormat(k) {
    const s = this.app.settings;
    const sel = getSelection();
    const el = this.el();
    if (!el || !sel.isCollapsed || !sel.anchorNode || !el.contains(sel.anchorNode)) return false;
    const node = sel.anchorNode, off = sel.anchorOffset;
    const block = (node.nodeType === 1 ? node : node.parentElement).closest('li,td,th,div,p');
    const start = block && el.contains(block) ? block : el;
    const r = document.createRange();
    r.setStart(start, 0);
    r.setEnd(node, off);
    const line = r.toString();
    const replaceTail = (len, text) => {
      if (node.nodeType !== 3 || off < len) return false;
      const rr = document.createRange();
      rr.setStart(node, off - len);
      rr.setEnd(node, off);
      sel.removeAllRanges();
      sel.addRange(rr);
      document.execCommand(text ? 'insertText' : 'delete', false, text);
      return true;
    };
    // Rechnen: „12*3=“ + Leertaste/Enter
    if ((k === ' ' || k === 'Enter') && s.autoMath !== false && line.endsWith('=')) {
      const res = ON.mathAtEnd(line);
      if (res) { document.execCommand('insertText', false, res); return 'changed'; }
    }
    // Listen: „-“ / „1.“ am Absatzanfang + Leertaste
    if (k === ' ' && s.autoLists !== false && !start.closest('li')) {
      const cmd = ON.listTrigger(line);
      if (cmd && replaceTail(line.length, '')) { document.execCommand(cmd); return 'consumed'; }
    }
    if (s.autoCorrect === false) return false;
    const fix = ON.correctWord(line, { replace: s.acReplace, twoCaps: s.acTwoCaps, weekdays: s.acWeekdays, capSentence: s.acCapSentence });
    return fix && replaceTail(fix.len, fix.text) ? 'changed' : false;
  }

  handleTab(shift) {
    const sel = getSelection();
    const node = sel.anchorNode;
    const cell = (node?.nodeType === 1 ? node : node?.parentElement)?.closest('td,th');
    const el = this.el();
    if (cell && el.contains(cell)) {
      const cells = [...cell.closest('table').querySelectorAll('td,th')];
      let i = cells.indexOf(cell) + (shift ? -1 : 1);
      if (i >= cells.length) {
        this.tableOp('rowBelow', cells[cells.length - 1]);
        const all = [...cell.closest('table').querySelectorAll('td,th')];
        i = cells.length;
        this.selectCell(all[i]);
        return;
      }
      if (i < 0) return;
      this.selectCell(cells[i]);
      return;
    }
    const li = (node?.nodeType === 1 ? node : node?.parentElement)?.closest('li');
    if (li && el.contains(li)) {
      document.execCommand(shift ? 'outdent' : 'indent');
      return;
    }
    if (shift) {
      // Tab vor dem Cursor entfernen
      if (node?.nodeType === 3 && sel.anchorOffset > 0 && node.data[sel.anchorOffset - 1] === '\t') {
        const r = document.createRange();
        r.setStart(node, sel.anchorOffset - 1);
        r.setEnd(node, sel.anchorOffset);
        sel.removeAllRanges();
        sel.addRange(r);
        document.execCommand('delete');
      }
      return;
    }
    document.execCommand('insertText', false, '\t');
  }

  selectCell(td) {
    const sel = getSelection();
    const r = document.createRange();
    r.selectNodeContents(td);
    if (!td.textContent) r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);
  }

  /* ---------- Befehle ---------- */
  restore() {
    const el = this.el();
    if (!el) return false;
    el.focus({ preventScroll: true });
    if (this.savedRange) {
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(this.savedRange);
    }
    return true;
  }

  exec(cmd, val = null) {
    if (!this.restore()) return;
    document.execCommand('styleWithCSS', false, true);
    document.execCommand(cmd, false, val);
    this.onInput();
    this.updateBarState();
  }

  /** Text-Optionen sichtbar, sobald das Text-Werkzeug aktiv ist (nicht erst beim Schreiben) */
  syncBar() {
    const show = !!this.editing || (this.app.tool === 'text' && !!this.app.doc); // ohne Dokument keine Textleiste
    this.bar.hidden = !show;
    if (show && !this.editing) {
      const s = this.app.settings;
      this.showFont(s.textFont);
      this.sizeSel.value = this.lastSize || s.textSize;
    }
  }

  setFontSize(px) {
    this.lastSize = px;
    if (!this.editing) { this.app.settings.textSize = px; this.app.saveSettings(); return; } // Standard für neue Textfelder
    if (!this.restore()) return;
    const sel = getSelection();
    if (sel.isCollapsed) return this.caretStyle({ fontSize: px + 'px' }); // ohne Auswahl: nur der Text, der ab hier getippt wird
    document.execCommand('styleWithCSS', false, true);
    document.execCommand('fontSize', false, '7');
    this.el().querySelectorAll('span[style*="xxx-large"], font[size="7"]').forEach((n) => {
      if (n.localName === 'span') { n.style.fontSize = px + 'px'; return; } // fett, Farbe … stehen im selben Element
      const s = document.createElement('span');
      s.style.fontSize = px + 'px';
      s.innerHTML = n.innerHTML;
      n.replaceWith(s);
    });
    this.onInput();
  }

  /** Textfarbe: markierter Text, ohne Auswahl der ab der Schreibmarke getippte Text – nie die ganze Box */
  setColor(c) {
    if (!this.restore()) return;
    if (getSelection().isCollapsed) this.caretStyle({ color: c });
    else this.exec('foreColor', c);
  }

  /** Stil für den Text, der an der Schreibmarke als Nächstes getippt wird: leerer Span mit Nullbreite-Zeichen (cleanRichText entfernt es) */
  caretStyle(css) {
    const sel = getSelection();
    if (!sel.rangeCount) return;
    const r = sel.getRangeAt(0);
    const span = document.createElement('span');
    Object.assign(span.style, css);
    const t = document.createTextNode('​');
    span.append(t);
    r.insertNode(span);
    sel.collapse(t, 1);
    this.savedRange = sel.getRangeAt(0).cloneRange();
    this.onInput();
  }

  /** Absatzformat: Element per formatBlock, Variante als Klasse */
  setBlock(key) {
    const b = BLOCKS.find(([k]) => k === key);
    if (!b || !this.restore()) return;
    this.exec('formatBlock', b[2]);
    const sel = getSelection();
    const range = sel.rangeCount && sel.getRangeAt(0);
    if (range) for (const el of this.el().querySelectorAll(b[2])) if (range.intersectsNode(el)) { if (b[3]) el.className = b[3]; else if (BLOCKS.some((x) => x[3] && x[3] === el.className)) el.removeAttribute('class'); }
    this.onInput();
    this.updateBarState();
  }

  fontOptions() {
    const own = (this.app.settings.customFonts || []).filter((f) => !FONTS.includes(f));
    this.fontSel.replaceChildren(...[...FONTS].sort((a, b) => a.localeCompare(b)).concat(own).map((f) => h('option', { value: f, style: { fontFamily: `"${f}"` } }, f)), h('option', { value: '+' }, 'Andere Schrift …'));
  }
  showFont(f) {
    if (![...this.fontSel.options].some((o) => o.value === f)) this.fontSel.prepend(h('option', { value: f }, f));
    this.fontSel.value = f;
  }
  async pickFont(f) {
    if (f !== '+') return this.setFont(f);
    const inp = h('input.mini', { placeholder: 'Name der Schriftart', style: { width: '240px' } });
    setTimeout(() => inp.focus(), 50);
    const ok = await modal('Andere Schrift', h('div', {}, h('p', { style: { marginTop: 0 } }, 'Name einer auf diesem Computer installierten Schriftart:'), inp), [{ label: 'Abbrechen', value: false }, { label: 'OK', value: true, primary: true }], { enterValue: true });
    f = inp.value.trim().replace(/["';<>]/g, '');
    if (!ok || !f) return this.showFont(this.app.settings.textFont);
    if (!FONTS.includes(f) && !(this.app.settings.customFonts || []).includes(f)) (this.app.settings.customFonts ||= []).push(f);
    this.app.saveSettings();
    this.fontOptions();
    this.showFont(f);
    this.setFont(f);
  }

  stepFontSize(dir) {
    const cur = parseFloat(this.sizeSel.value) || 14;
    const i = SIZES.findIndex((s) => s >= cur);
    const next = SIZES[Math.max(0, Math.min(SIZES.length - 1, (i < 0 ? SIZES.length - 1 : i) + dir))];
    this.sizeSel.value = next;
    this.setFontSize(next);
  }

  setFont(f) {
    if (!this.editing) { this.app.settings.textFont = f; this.app.saveSettings(); return; } // Standard für neue Textfelder
    if (!this.restore()) return;
    if (getSelection().isCollapsed) {
      this.annot().font = f;
      this.el().style.fontFamily = f;
      return;
    }
    this.exec('fontName', f);
  }

  annot() {
    const e = this.editing;
    return e && this.viewer.doc.pageById(e.pageId).annots.find((a) => a.id === e.annotId);
  }

  toggleTodo() {
    if (!this.restore()) return;
    const sel = getSelection();
    const node = sel.anchorNode;
    const li = (node?.nodeType === 1 ? node : node?.parentElement)?.closest('li');
    const ul = li?.parentElement;
    if (li && ul?.classList.contains('todo')) {
      li.classList.toggle('done');
    } else if (li && ul) {
      ul.classList.add('todo');
    } else {
      document.execCommand('insertUnorderedList');
      const n2 = getSelection().anchorNode;
      const ul2 = (n2?.nodeType === 1 ? n2 : n2?.parentElement)?.closest('ul');
      ul2?.classList.add('todo');
    }
    this.onInput();
  }

  insertTable(rows, cols) {
    if (!this.restore()) return;
    const row = '<tr>' + '<td><br></td>'.repeat(cols) + '</tr>';
    document.execCommand('insertHTML', false, `<table><tbody>${row.repeat(rows)}</tbody></table><div><br></div>`);
    // Cursor in erste Zelle
    const tables = this.el().querySelectorAll('table');
    const t = [...tables].find((tb) => tb.contains(getSelection().anchorNode)) || tables[tables.length - 1];
    const prev = t?.querySelector('td');
    if (prev) this.selectCell(prev);
    this.onInput();
  }

  currentCell() {
    const n = this.savedRange?.startContainer;
    const c = (n?.nodeType === 1 ? n : n?.parentElement)?.closest('td,th');
    return c && this.el()?.contains(c) ? c : null;
  }

  tableOp(op, cell = this.currentCell()) {
    if (!cell) return;
    const tr = cell.parentElement;
    const table = cell.closest('table');
    const col = [...tr.children].indexOf(cell);
    const mkCell = () => { const td = document.createElement('td'); td.innerHTML = '<br>'; return td; };
    switch (op) {
      case 'rowAbove':
      case 'rowBelow': {
        const nr = document.createElement('tr');
        for (let i = 0; i < tr.children.length; i++) nr.append(mkCell());
        op === 'rowAbove' ? tr.before(nr) : tr.after(nr);
        break;
      }
      case 'colLeft':
      case 'colRight':
        for (const r of table.rows) {
          const ref = r.children[col];
          if (ref) op === 'colLeft' ? ref.before(mkCell()) : ref.after(mkCell());
        }
        break;
      case 'delRow':
        if (table.rows.length > 1) tr.remove(); else table.remove();
        break;
      case 'delCol':
        if (tr.children.length > 1) for (const r of table.rows) r.children[col]?.remove();
        else table.remove();
        break;
      case 'delTable':
        table.remove();
        break;
      case 'header':
        for (const c of table.rows[0].children) c.style.fontWeight = c.style.fontWeight === '700' ? '' : '700';
        for (const c of table.rows[0].children) c.style.background = c.style.fontWeight ? '#eef1f6' : '';
        break;
    }
    this.onInput();
  }

  insertDate() { this.exec('insertText', new Date().toLocaleDateString(document.documentElement.lang || 'de', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })); }
  insertTime() { this.exec('insertText', new Date().toLocaleTimeString(document.documentElement.lang || 'de', { hour: '2-digit', minute: '2-digit' })); }

  setBoxBg(c) {
    const a = this.annot();
    if (!a) return;
    a.bg = c;
    this.el().style.background = c || '';
    this.restore();
  }

  toggleSpell() {
    const s = this.app.settings;
    s.spellcheck = !s.spellcheck;
    this.app.saveSettings();
    const el = this.el();
    if (el) {
      el.spellcheck = s.spellcheck;
      // Neu-Prüfung erzwingen
      const html = el.innerHTML;
      el.innerHTML = html;
      el.focus();
    }
    this.updateBarState();
    this.app.toast(s.spellcheck ? 'Rechtschreibprüfung an' : 'Rechtschreibprüfung aus');
  }

  /* ---------- Formatierungsleiste ---------- */
  buildBar() {
    const kb = (iconName, title, fn) => iconBtn(iconName, title, fn, { keepFocus: true, small: false });
    const keepSel = (sel) => {
      sel.addEventListener('mousedown', () => { /* Range ist schon gespeichert */ });
      return sel;
    };
    this.fontSel = keepSel(h('select.mini', { title: 'Schriftart', onchange: (e) => this.pickFont(e.target.value), style: { maxWidth: '120px' } }));
    this.fontOptions();
    const size = numCombo(14, SIZES, (v) => this.setFontSize(v), 'Schriftgröße', { min: 4, max: 400 });
    this.sizeSel = size.input;
    this.blockSel = keepSel(h('select.mini', { title: 'Absatzformat', onchange: (e) => this.setBlock(e.target.value), style: { maxWidth: '104px' } },
      BLOCKS.map(([k, l]) => h('option', { value: k }, l))));

    this.btn = {};
    const B = (key, iconName, title, fn) => (this.btn[key] = kb(iconName, title, fn));
    const colorMenu = (anchor, colors, fn, allowCustom = true) => {
      const r = anchor.getBoundingClientRect();
      const row = h('div', { style: { display: 'flex', gap: '6px', padding: '8px', flexWrap: 'wrap', width: '190px' } },
        colors.map((c) => h('button.swatch', {
          style: { background: c === 'transparent' || !c ? 'repeating-linear-gradient(45deg,#fff 0 4px,#ddd 4px 8px)' : c },
          title: !c || c === 'transparent' ? 'Kein Hintergrund' : c,
          onmousedown: (e) => e.preventDefault(),
          onclick: () => { m.close(); fn(c); },
        })));
      const items = [row];
      if (allowCustom) {
        const inp = h('input', { type: 'color', style: { width: '100%' }, onchange: (e) => { m.close(); fn(e.target.value); } });
        items.push(h('div', { style: { padding: '0 8px 8px' } }, h('small', {}, 'Eigene Farbe: '), inp));
      }
      const m = menu(r.left, r.bottom + 4, items);
    };

    const tableBtn = kb('Table', 'Tabelle einfügen (Strg+Alt+T)', (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      const grid = h('div.grid-picker');
      const label = h('div.grid-label', {}, 'Tabelle');
      for (let i = 0; i < 64; i++) {
        const c = h('div');
        const rr = Math.floor(i / 8) + 1, cc = (i % 8) + 1;
        c.onmouseenter = () => {
          label.textContent = `${cc} × ${rr}`;
          [...grid.children].forEach((g, j) => g.classList.toggle('on', Math.floor(j / 8) < rr && (j % 8) < cc));
        };
        c.onmousedown = (ev) => ev.preventDefault();
        c.onclick = () => { m.close(); this.insertTable(rr, cc); };
        grid.append(c);
      }
      const m = menu(r.left, r.bottom + 4, [grid, label]);
    });
    const tableOps = kb('TableProperties', 'Tabelle bearbeiten', (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      const has = !!this.currentCell();
      const op = (o) => () => { this.restore(); this.tableOp(o); };
      menu(r.left, r.bottom + 4, [
        { label: 'Zeile oberhalb', icon: 'ArrowUpToLine', onclick: op('rowAbove'), disabled: !has },
        { label: 'Zeile unterhalb', icon: 'ArrowDownToLine', onclick: op('rowBelow'), disabled: !has },
        { label: 'Spalte links', icon: 'ArrowLeftToLine', onclick: op('colLeft'), disabled: !has },
        { label: 'Spalte rechts', icon: 'ArrowRightToLine', onclick: op('colRight'), disabled: !has },
        '-',
        { label: 'Kopfzeile hervorheben', icon: 'Heading', onclick: op('header'), disabled: !has },
        '-',
        { label: 'Zeile löschen', icon: 'Trash2', onclick: op('delRow'), disabled: !has },
        { label: 'Spalte löschen', icon: 'Trash2', onclick: op('delCol'), disabled: !has },
        { label: 'Tabelle löschen', icon: 'Trash', onclick: op('delTable'), disabled: !has },
      ]);
    });

    const drop = (iconName, title, items, key) => {
      const b = kb(iconName, title, () => { const r = b.getBoundingClientRect(); menu(r.left, r.bottom + 4, items()); });
      b.classList.add('drop');
      b.append(icon('ChevronDown'));
      if (key) this.btn[key] = b;
      return b;
    };
    const g = (...kids) => h('div.group', {}, ...kids);
    this.bar.append(
      g(this.fontSel, size.el, this.blockSel),
      g(
        B('bold', 'Bold', 'Fett (Strg+B)', () => this.exec('bold')),
        B('italic', 'Italic', 'Kursiv (Strg+I)', () => this.exec('italic')),
        B('underline', 'Underline', 'Unterstrichen (Strg+U)', () => this.exec('underline')),
        B('strike', 'Strikethrough', 'Durchgestrichen', () => this.exec('strikeThrough')),
        kb('Baseline', 'Schriftfarbe', (e) => colorMenu(e.currentTarget, TEXT_COLORS, (c) => this.exec('foreColor', c))),
        kb('Highlighter', 'Text hervorheben', (e) => colorMenu(e.currentTarget, MARKER, (c) => this.exec('hiliteColor', c), false)),
        kb('RemoveFormatting', 'Formatierung entfernen', () => this.exec('removeFormat')),
      ),
      g(
        // Aufklappmenüs statt Einzelknöpfen: hält die Leiste kurz (keine Scrollleiste)
        this.btn.list = drop('List', 'Listen & Einzug', () => [
          { label: 'Aufzählung', icon: 'List', onclick: () => this.exec('insertUnorderedList') },
          { label: 'Nummerierung', icon: 'ListOrdered', onclick: () => this.exec('insertOrderedList') },
          { label: 'To-do-Liste / abhaken', icon: 'ListTodo', kbd: 'Strg+1', onclick: () => this.toggleTodo() },
          '-',
          { label: 'Einzug verkleinern', icon: 'IndentDecrease', kbd: 'Umschalt+Tab', onclick: () => this.exec('outdent') },
          { label: 'Einzug vergrößern', icon: 'IndentIncrease', kbd: 'Tab', onclick: () => this.exec('indent') },
        ]),
        drop('AlignLeft', 'Ausrichtung', () => [
          { label: 'Linksbündig', icon: 'AlignLeft', onclick: () => this.exec('justifyLeft') },
          { label: 'Zentriert', icon: 'AlignCenter', onclick: () => this.exec('justifyCenter') },
          { label: 'Rechtsbündig', icon: 'AlignRight', onclick: () => this.exec('justifyRight') },
        ]),
      ),
      g(tableBtn, tableOps),
      g(
        drop('Plus', 'Datum, Uhrzeit oder Emoji einfügen', () => [
          { label: 'Datum', icon: 'CalendarDays', kbd: 'Alt+Umschalt+D', onclick: () => this.insertDate() },
          { label: 'Uhrzeit', icon: 'Clock', kbd: 'Alt+Umschalt+T', onclick: () => this.insertTime() },
          { label: 'Emoji …', icon: 'Smile', onclick: () => {
            const r = this.btn.ins.getBoundingClientRect();
            import('./emoji.js').then(({ emojiPicker }) => {
              const m = menu(r.left, r.bottom + 4, [emojiPicker((em) => { m.close(); this.exec('insertText', em); })]);
            });
          } },
        ], 'ins'),
        kb('PaintBucket', 'Hintergrund des Textfelds', (e) => colorMenu(e.currentTarget, BOX_BG, (c) => this.setBoxBg(c))),
      ),
      g(B('spell', 'SpellCheck', 'Rechtschreibprüfung (Deutsch + Englisch) an/aus – Vorschläge per Rechtsklick', () => this.toggleSpell())),
      g(kb('Check', 'Fertig (Esc)', () => this.finish())),
    );
  }

  updateBarState() {
    if (this.bar.hidden) return;
    const q = (c) => { try { return document.queryCommandState(c); } catch { return false; } };
    this.btn.bold.classList.toggle('active', q('bold'));
    this.btn.italic.classList.toggle('active', q('italic'));
    this.btn.underline.classList.toggle('active', q('underline'));
    this.btn.strike.classList.toggle('active', q('strikeThrough'));
    let inList = q('insertUnorderedList') || q('insertOrderedList');
    this.btn.spell.classList.toggle('active', !!this.app.settings.spellcheck);
    const n = getSelection().anchorNode;
    const pe = n && (n.nodeType === 1 ? n : n.parentElement);
    if (pe && this.el()?.contains(pe)) {
      const cs = getComputedStyle(pe);
      const size = Math.round(parseFloat(cs.fontSize));
      if (document.activeElement !== this.sizeSel) this.sizeSel.value = size;
      const fam = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
      this.showFont(fam);
      const blk = pe.closest('h1,h2,h3,h4,h5,h6,blockquote,pre');
      this.blockSel.value = blk && this.el().contains(blk) ? BLOCKS.find(([, , t, c]) => t === blk.tagName.toLowerCase() && c === blk.className)?.[0] || 'div' : 'div';
      inList ||= !!pe.closest('ul.todo');
    }
    this.btn.list.classList.toggle('active', inList);
  }
}

export { escapeHtml, icon };

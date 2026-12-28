// Räumt eine PDF vor dem Schreiben auf. pdf-lib nimmt entfernte Seiten nur aus der Seitenliste und schreibt sonst jedes Objekt mit:
// ihre Texte und Bilder, Kapitelnamen, Formularwerte und Anhänge lägen weiter lesbar in der Datei.
import { PDFName, PDFDict, PDFArray, PDFRef, PDFNull, PDFNumber, PDFStream, PDFString, PDFHexString } from 'pdf-lib';

const N = (s) => PDFName.of(s);
const PAGE = N('Page'), GOTO = N('GoTo'), WIDGET = N('Widget');
const textOf = (o) => (o instanceof PDFString || o instanceof PDFHexString || o instanceof PDFName ? o.decodeText() : null);

/** Anhänge entfernen (sie werden aus doc.attachments neu geschrieben), auch aus verzweigten Namensbäumen */
export function removeAttachments(pdfDoc) {
  const { get, look } = reader(pdfDoc), cat = pdfDoc.catalog, names = get(cat, 'Names', PDFDict), specs = new Set();
  for (const [, v] of nameTree(pdfDoc, get(names, 'EmbeddedFiles', PDFDict))) specs.add(look(v));
  names?.delete(N('EmbeddedFiles'));
  const af = get(cat, 'AF', PDFArray), rest = af?.asArray().filter((r) => !specs.has(look(r)));
  if (rest?.length) cat.set(N('AF'), pdfDoc.context.obj(rest)); else if (af) cat.delete(N('AF'));
}

/** Nach pdfDoc.attach(): pdf-lib schreibt den Namen ungeschützt in das alte Namensfeld – eine Klammer darin macht die ganze Datei unlesbar.
 *  Dort nur einfache Zeichen, der echte Name steht im Feld für alle Schriften (UF) */
export async function safeAttachmentNames(pdfDoc) {
  await pdfDoc.flush();
  const { get, look } = reader(pdfDoc);
  for (const [name, v] of nameTree(pdfDoc, get(get(pdfDoc.catalog, 'Names', PDFDict), 'EmbeddedFiles', PDFDict))) look(v).set(N('F'), PDFString.of(name.replace(/[^ -~]|[()\\]/g, '_')));
}

const NR = 'InkoraNr';
/** Vor dem Umbau der Seitenliste: Seiten nummerieren. Beim Kopieren legt pdf-lib von verlinkten Seiten weitere Kopien an;
 *  an der Nummer erkennt sweep(), welche Seite im fertigen Dokument gemeint ist */
export function numberPages(pdfDoc, from = 0) {
  const pages = pdfDoc.getPages();
  pages.forEach((p, i) => p.node.set(N(NR), PDFNumber.of(from + i)));
  return from + pages.length;
}

/** Verweise auf Seiten kappen, die nicht (mehr) dazugehören, und alles löschen, worauf danach nichts mehr zeigt */
export async function sweep(pdfDoc) {
  await pdfDoc.flush(); // Eingebettetes (Anhänge, Schriften, Vorlagen) steht erst danach in der Datei
  const ctx = pdfDoc.context, pages = pdfDoc.getPages(), refs = new Set(pages.map((p) => p.ref)), byNr = new Map();
  for (const { node, ref } of pages) { const nr = node.get(N(NR)); if (nr && !byNr.has(nr.asNumber())) byNr.set(nr.asNumber(), ref); }
  const lost = (ref, o = ctx.lookup(ref)) => o instanceof PDFDict && o.get(N('Type')) === PAGE && !refs.has(ref);
  /** Seite im fertigen Dokument, die mit einer Seite außerhalb der Seitenliste gemeint ist; null = weggelassen */
  const same = (o) => { const nr = o.get(N(NR)); return (nr instanceof PDFNumber && byNr.get(nr.asNumber())) || null; };
  const dropped = new Set();
  if (ctx.enumerateIndirectObjects().some(([ref, o]) => lost(ref, o))) cutLoose(pdfDoc, (ref) => (lost(ref) ? same(ctx.lookup(ref)) : ref), dropped);

  const fix = (ref) => { const o = ctx.lookup(ref); return dropped.has(o) ? null : lost(ref, o) ? same(o) : ref; }; // null = Verweis fällt weg
  const live = new Set(), todo = Object.values(ctx.trailerInfo);
  const next = (v, put) => {
    if (!(v instanceof PDFRef)) { if (v instanceof PDFDict || v instanceof PDFArray || v instanceof PDFStream) todo.push(v); return; }
    const r = fix(v);
    if (r !== v) put(r);
    if (r && !live.has(r)) { live.add(r); todo.push(ctx.lookup(r)); }
  };
  while (todo.length) {
    let o = todo.pop();
    if (o instanceof PDFRef) { next(o); continue; }
    if (o instanceof PDFStream) o = o.dict;
    if (o instanceof PDFDict) for (const [k, v] of o.entries()) next(v, (r) => (r ? o.set(k, r) : o.delete(k)));
    else if (o instanceof PDFArray) for (let i = 0; i < o.size(); i++) next(o.get(i), (r) => o.set(i, r || PDFNull));
  }
  for (const [ref] of ctx.enumerateIndirectObjects()) if (!live.has(ref)) ctx.delete(ref);
  for (const p of pages) p.node.delete(N(NR));
}

/** Gliederung, benannte Ziele, Links, Formularfelder und Struktur um die weggelassenen Seiten kürzen.
 *  pageOf(ref): Verweis auf die Seite im fertigen Dokument oder null; dropped sammelt weggefallene Teile */
function cutLoose(pdfDoc, pageOf, dropped) {
  const ctx = pdfDoc.context, cat = pdfDoc.catalog, { get, look } = reader(pdfDoc);
  const isPage = (v) => v instanceof PDFRef && look(v) instanceof PDFDict && look(v).get(N('Type')) === PAGE;
  const names = get(cat, 'Names', PDFDict), tree = get(names, 'Dests', PDFDict), old = get(cat, 'Dests', PDFDict);
  const named = new Map([...(old?.entries() || []).map(([k, v]) => [k.decodeText(), v]), ...nameTree(pdfDoc, tree)]);
  /** Fehlt die Seite, auf die ein Ziel zeigt? (Ziel: Liste, Name oder { D: … }) */
  const missing = (d, deep = 0) => {
    d = look(d);
    if (textOf(d) !== null) return deep < 5 && named.has(textOf(d)) && missing(named.get(textOf(d)), deep + 1);
    if (d instanceof PDFDict) return deep < 5 && missing(d.get(N('D')), deep + 1);
    return d instanceof PDFArray && d.size() > 0 && isPage(d.get(0)) && !pageOf(d.get(0));
  };
  const deadLink = (o) => { const a = get(o, 'A', PDFDict); return missing(o.get(N('Dest'))) || (a?.get(N('S')) === GOTO && missing(a.get(N('D')))); };

  // Gliederung: Einträge ohne Seite fallen weg, außer es bleibt ein Unterpunkt
  const seen = new Set();
  const siftItems = (parent, depth = 0) => {
    const keep = [];
    let shown = 0;
    for (let r = parent.get(N('First')); r instanceof PDFRef && !seen.has(r) && depth < 200;) {
      seen.add(r);
      const it = look(r);
      if (!(it instanceof PDFDict)) break;
      const open = !(get(it, 'Count', PDFNumber)?.asNumber() < 0), kids = siftItems(it, depth + 1);
      r = [r, it.get(N('Next'))];
      if (kids || !deadLink(it)) {
        keep.push([r[0], it]);
        shown += 1 + (open ? kids : 0);
        if (kids) it.set(N('Count'), ctx.obj(open ? kids : -kids)); else it.delete(N('Count'));
        if (deadLink(it)) { it.delete(N('Dest')); it.delete(N('A')); }
      }
      r = r[1];
    }
    const link = (o, k, e) => (e ? o.set(N(k), e[0]) : o.delete(N(k)));
    keep.forEach(([, it], i) => { link(it, 'Prev', keep[i - 1]); link(it, 'Next', keep[i + 1]); });
    link(parent, 'First', keep[0]); link(parent, 'Last', keep[keep.length - 1]);
    return shown;
  };
  const outline = get(cat, 'Outlines', PDFDict);
  if (outline) { const n = siftItems(outline); if (n) outline.set(N('Count'), ctx.obj(n)); else cat.delete(N('Outlines')); }

  // Links und Startseite
  const onPage = new Set();
  for (const p of pdfDoc.getPages()) for (const r of get(p.node, 'Annots', PDFArray)?.asArray() || []) {
    const a = look(r);
    if (!(a instanceof PDFDict)) continue;
    onPage.add(a);
    if (deadLink(a)) { a.delete(N('Dest')); a.delete(N('A')); }
  }
  const start = look(cat.get(N('OpenAction')));
  if (start instanceof PDFDict ? start.get(N('S')) === GOTO && missing(start.get(N('D'))) : missing(start)) cat.delete(N('OpenAction'));

  // benannte Ziele
  for (const [k, v] of old?.entries() || []) if (missing(v)) old.delete(k);
  nameTree(pdfDoc, tree, (v) => !missing(v));

  // Formularfelder, die nur auf weggelassenen Seiten stehen, samt ihren Werten
  const known = new Map();
  const keepField = (r, depth = 0) => {
    const f = look(r);
    if (!(f instanceof PDFDict) || depth > 100) return true;
    if (known.has(f)) return known.get(f);
    known.set(f, true);
    const kids = get(f, 'Kids', PDFArray), left = kids?.asArray().filter((k) => keepField(k, depth + 1));
    const ok = kids?.size() ? left.length > 0 : f.get(N('Subtype')) !== WIDGET || onPage.has(f);
    if (!ok) dropped.add(f); else if (kids && left.length < kids.size()) f.set(N('Kids'), ctx.obj(left));
    known.set(f, ok);
    return ok;
  };
  for (const a of onPage) if (a.get(N('Subtype')) === WIDGET) { let top = a; for (let i = 0; i < 100 && get(top, 'Parent', PDFDict); i++) top = get(top, 'Parent', PDFDict); keepField(top); }
  const form = get(cat, 'AcroForm', PDFDict);
  if (form) {
    form.delete(N('XFA')); // zweite Fassung des ganzen Formulars, lässt sich nicht kürzen
    for (const key of ['Fields', 'CO']) { const l = get(form, key, PDFArray); if (l) form.set(N(key), ctx.obj(l.asArray().filter((r) => keepField(r)))); }
  }

  // Struktur für Vorleseprogramme (mit Bildbeschreibungen). page: Verweis, null = weggelassen, undefined = unbekannt
  const done = new Map();
  const keepPart = (r, page, depth = 0) => {
    const o = look(r);
    if (!(o instanceof PDFDict)) return page !== null;
    if (done.has(o) || depth > 500) return done.get(o) ?? true;
    done.set(o, true);
    const pg = o.get(N('Pg')), here = isPage(pg) ? pageOf(pg) : page, k = o.get(N('K')), list = look(k) instanceof PDFArray ? look(k).asArray() : k ? [k] : [];
    const left = list.filter((x) => keepPart(x, here, depth + 1)), ok = list.length ? left.length > 0 : here !== null;
    if (!ok) dropped.add(o); else if (left.length < list.length) o.set(N('K'), ctx.obj(left));
    done.set(o, ok);
    return ok;
  };
  const struct = get(cat, 'StructTreeRoot', PDFDict);
  if (struct && !keepPart(struct)) { cat.delete(N('StructTreeRoot')); cat.delete(N('MarkInfo')); }
}

/** Lesen ohne Ausnahmen: fremde Dateien halten sich nicht immer an die erwarteten Typen */
function reader(pdfDoc) {
  const look = (o) => (o === undefined ? undefined : pdfDoc.context.lookup(o));
  return { look, get: (d, key, type) => { const o = d && look(d.get(N(key))); return o instanceof type ? o : undefined; } };
}

/** Alle Einträge [Name, Wert] eines Namensbaums; keep(Wert) = false wirft einen Eintrag hinaus */
function nameTree(pdfDoc, root, keep) {
  const { get, look } = reader(pdfDoc), out = [], seen = new Set(), todo = root ? [root] : [];
  while (todo.length) {
    const node = todo.pop();
    if (!(node instanceof PDFDict) || seen.has(node)) continue;
    seen.add(node);
    for (const k of get(node, 'Kids', PDFArray)?.asArray() || []) todo.push(look(k));
    const l = get(node, 'Names', PDFArray)?.asArray();
    if (!l) continue;
    const rest = [];
    for (let i = 0; i + 1 < l.length; i += 2) if (!keep || keep(l[i + 1])) { rest.push(l[i], l[i + 1]); if (look(l[i + 1]) instanceof PDFDict || look(l[i + 1]) instanceof PDFArray) out.push([textOf(look(l[i])) ?? '', l[i + 1]]); }
    if (rest.length < l.length) node.set(N('Names'), pdfDoc.context.obj(rest));
  }
  return out;
}

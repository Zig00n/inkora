// Platzhalter für Kopf-/Fußzeilen und Seitenzahlen in jeder App-Sprache.
// Erkannt werden immer alle Sprachen (auch die deutschen Namen), angezeigt die der App-Sprache.

const KEYS = ['seite', 'seiten', 'datum', 'zeit', 'datei'];

// Sprache → [Namen der fünf Platzhalter], Beschriftung, Vorlage „Seitenzahlen“, Vorlage „Kopf-/Fußzeile“
const PH = {
  de: [['seite', 'seiten', 'datum', 'zeit', 'datei'], 'Platzhalter', 'Seite {seite} von {seiten}', 'Seite {seite} / {seiten}'],
  en: [['page', 'pages', 'date', 'time', 'file'], 'Placeholders', 'Page {page} of {pages}', 'Page {page} / {pages}'],
  fr: [['page', 'pages', 'date', 'heure', 'fichier'], 'Variables', 'Page {page} sur {pages}', 'Page {page} / {pages}'],
  es: [['página', 'páginas', 'fecha', 'hora', 'archivo'], 'Variables', 'Página {página} de {páginas}', 'Página {página} / {páginas}'],
  it: [['pagina', 'pagine', 'data', 'ora', 'file'], 'Segnaposto', 'Pagina {pagina} di {pagine}', 'Pagina {pagina} / {pagine}'],
  pt: [['página', 'páginas', 'data', 'hora', 'arquivo'], 'Variáveis', 'Página {página} de {páginas}', 'Página {página} / {páginas}'],
  nl: [['pagina', 'paginas', 'datum', 'tijd', 'bestand'], 'Variabelen', 'Pagina {pagina} van {paginas}', 'Pagina {pagina} / {paginas}'],
  pl: [['strona', 'strony', 'data', 'godzina', 'plik'], 'Zmienne', 'Strona {strona} z {strony}', 'Strona {strona} / {strony}'],
  tr: [['sayfa', 'sayfalar', 'tarih', 'saat', 'dosya'], 'Yer tutucular', 'Sayfa {sayfa} / {sayfalar}', 'Sayfa {sayfa} / {sayfalar}'],
  ru: [['страница', 'страниц', 'дата', 'время', 'файл'], 'Переменные', 'Страница {страница} из {страниц}', 'Страница {страница} / {страниц}'],
  uk: [['сторінка', 'сторінок', 'дата', 'час', 'файл'], 'Змінні', 'Сторінка {сторінка} з {сторінок}', 'Сторінка {сторінка} / {сторінок}'],
  zh: [['页', '总页数', '日期', '时间', '文件'], '占位符', '第 {页} 页，共 {总页数} 页', '{页} / {总页数}'],
  ja: [['ページ', '総ページ', '日付', '時刻', 'ファイル'], 'プレースホルダー', '{ページ} / {総ページ} ページ', '{ページ} / {総ページ}'],
  ko: [['페이지', '전체페이지', '날짜', '시간', '파일'], '자리 표시자', '{페이지} / {전체페이지} 페이지', '{페이지} / {전체페이지}'],
};

const lang = () => (PH[document.documentElement.lang] ? document.documentElement.lang : 'de');

/** Name aus irgendeiner Sprache → interner Schlüssel (seite, seiten, …) */
const ALIAS = new Map();
for (const [names] of Object.values(PH)) names.forEach((n, i) => ALIAS.set(n.toLowerCase(), KEYS[i]));

/** Platzhalter in der App-Sprache: {seite: '{page}', …} */
export function placeholderNames() {
  const names = PH[lang()][0];
  return Object.fromEntries(KEYS.map((k, i) => [k, `{${names[i]}}`]));
}

/** Zeile unter den Feldern, z. B. „Placeholders: {page} {pages} {date} {time} {file}“ */
export const placeholderHint = () => `${PH[lang()][1]}: ${Object.values(placeholderNames()).join(' ')}`;

/** Vorgaben der Felder in der App-Sprache */
export function placeholderDefaults() {
  const p = placeholderNames();
  return { pagenum: PH[lang()][2], footer: PH[lang()][3], header: p.datei, date: p.datum };
}

/** Platzhalter (jeder Sprache) durch Werte ersetzen */
export function fillPlaceholders(text, values) {
  return text.replace(/\{([^{}]+)\}/g, (m, name) => {
    const k = ALIAS.get(name.trim().toLowerCase());
    return k && values[k] != null ? String(values[k]) : m;
  });
}

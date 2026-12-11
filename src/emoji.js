// Emoji-Auswahl (Stempel, Text): alle Emojis nach Kategorien, dazu „Zuletzt benutzt“.
import { h } from './util.js';
import { EMOJI_GROUPS } from './emoji-data.js';

const RECENT_KEY = 'inkora.emoji.recent';
const recent = () => { try { return JSON.parse(localStorage.getItem(RECENT_KEY)) || []; } catch { return []; } };

/** Element für ein Menü. onPick(emoji) beim Klick. */
export function emojiPicker(onPick) {
  const groups = [['Zuletzt benutzt', recent()], ...EMOJI_GROUPS.map(([name, list]) => [name, list.split(' ')])].filter(([, l]) => l.length);
  const grid = h('div.emoji-grid');
  const title = h('div.emoji-title');
  const tabs = groups.map(([name, list], i) => h('button.emoji-tab', { title: name, type: 'button', onclick: () => show(i) }, list[0]));
  const show = (i) => {
    const [name, list] = groups[i];
    tabs.forEach((t, j) => t.classList.toggle('active', i === j));
    title.textContent = name;
    grid.replaceChildren(...list.map((e) => h('button.emoji', { type: 'button', onclick: () => pick(e) }, e)));
    grid.scrollTop = 0;
  };
  const pick = (e) => {
    localStorage.setItem(RECENT_KEY, JSON.stringify([e, ...recent().filter((x) => x !== e)].slice(0, 32)));
    onPick(e);
  };
  show(0);
  // mousedown abfangen: Textfeld behält Fokus und Schreibmarke
  return h('div.emoji-picker', { onmousedown: (e) => e.preventDefault() }, h('div.emoji-tabs', {}, tabs), title, grid);
}

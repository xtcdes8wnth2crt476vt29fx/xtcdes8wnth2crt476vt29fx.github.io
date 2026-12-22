// Start-up, the menu, and which screen shows for which address.
import * as store from './store.js';
import { t, lang } from './i18n.js';
import { h, $, toast, touch } from './ui.js';
import { icon } from './icons.js';
import { todayKey, isKey } from './dates.js';
import { dayView, wireMoves } from './flow.js';
import { summaryView, closeDialogs } from './summary.js';
import { deepView } from './deep.js';
import { settingsView } from './settings.js';

const MENU = [
  ['today', 'today'],
  ['sum', 'grid', 'summaries'],
  ['deep', 'moon', 'deep'],
  ['settings', 'gear', 'settings'],
];

const fab = $('#fab');
let onFab = null;
fab.addEventListener('click', () => onFab?.());
// Keep the text box focused until the tap is over: losing focus brings the menu back and
// moves this button away from under the finger.
fab.addEventListener('mousedown', (e) => e.preventDefault());
function setFab(label, run) {
  fab.hidden = !label;
  if (label && fab.textContent !== label) fab.textContent = label;
  onFab = run;
}

let screen = null;   // what is showing now
let drawnFor = '';   // which day counted as today when it was drawn
let lastSpan;        // the summary last looked at: week, month or year

function read() {
  const [a, b, c, d] = location.hash.slice(1).split('/');
  if (a === 'day' && isKey(b)) return { place: 'today', date: b, step: c };
  if (a === 'sum') return { place: 'sum', span: b, date: c, flag: d };
  if (a === 'deep') return { place: 'deep', type: b, id: c, step: Number(d) };
  if (a === 'settings') return { place: 'settings' };
  return { place: 'today', date: todayKey(), step: b };
}

export function draw() {
  const was = screen;
  const r = read();
  drawnFor = todayKey();
  document.documentElement.lang = lang();
  setFab(null);
  closeDialogs();

  let out;
  if (r.place === 'today') out = dayView({ ...r, setFab, span: lastSpan });
  else if (r.place === 'sum') { out = summaryView(r); lastSpan = out.span; }
  else if (r.place === 'deep') out = deepView({ ...r, setFab });
  else out = settingsView({ applyTheme, install });

  screen = { ...out, place: r.place };
  $('#top').replaceChildren(...out.header);
  const view = $('#view');
  view.replaceChildren(out.body);
  $('#col').classList.toggle('wide', !!out.wide);
  const near = was?.flow && was.flow === out.flow; // the page before or after, not another place
  view.className = near && was.index !== out.index ? (out.index > was.index ? 'from-right' : 'from-left') : '';
  scrollTo(0, 0);
  if (was) ((out.focus || (near && !touch)) && $('textarea', view) || view).focus({ preventScroll: true });
  document.title = out.title ? `${out.title} · JournalMe` : 'JournalMe';
  drawMenu(r.place);
  out.after?.();
}

function drawMenu(place) {
  const menu = $('#menu');
  menu.setAttribute('aria-label', 'Menu');
  menu.replaceChildren(...MENU.map(([id, ic, text = id]) => h('a', {
    href: `#${id}`, 'aria-current': id === place ? 'page' : null,
  }, icon(ic, 23), h('span', null, t(text)))));
}

export function applyTheme() {
  const { theme } = store.settings;
  const root = document.documentElement;
  if (theme === 'auto') delete root.dataset.theme; else root.dataset.theme = theme;
  $('meta[name=theme-color]').content = getComputedStyle(document.body).backgroundColor;
}

// Browsers offer to install the app through this event; Settings then shows a button for it.
let install = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  install = async () => {
    install = null;
    await e.prompt();
    draw();
  };
  if (screen?.place === 'settings') draw();
});
addEventListener('appinstalled', () => {
  install = null;
  store.askToKeep();
  if (screen?.place === 'settings') draw();
});

const ok = await store.open();
applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
addEventListener('hashchange', draw);
draw();
wireMoves(() => screen.move);

store.bus.addEventListener('saved', () => {
  const s = $('#saved');
  if (!s) return;
  s.classList.remove('on');
  void s.offsetWidth;
  s.classList.add('on');
});
store.bus.addEventListener('failed', () => toast(t('saveFailed')));
// Written in another window: show it here too, unless this is the one being typed in.
store.bus.addEventListener('outside', () => {
  if (!document.hidden && document.hasFocus()) return;
  const y = scrollY;
  draw();
  scrollTo(0, y);
});
if (!ok) toast(t('saveFailed'));

// Left open since yesterday? Come back to the new day.
addEventListener('visibilitychange', () => {
  if (!document.hidden && drawnFor !== todayKey()) {
    if (location.hash.startsWith('#today/')) location.hash = '#today'; else draw();
  }
});

// Installed, or in use for a few days: ask the browser never to clear the diary.
if (matchMedia('(display-mode: standalone)').matches || store.days.size > 2) store.askToKeep();

// The app's own files are kept on the device so it opens offline. Not on a development
// server, where changes should show at once (add ?sw to the address to try it there).
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.search.startsWith('?sw'))) {
  const sw = navigator.serviceWorker;
  const reg = await sw.register('sw.js');
  const offer = (worker) => toast(t('newVersion'), {
    label: t('update'),
    run: async () => {
      sw.addEventListener('controllerchange', () => location.reload());
      await store.flush();
      worker.postMessage('go');
    },
  });
  if (reg.waiting && sw.controller) offer(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const worker = reg.installing;
    worker.addEventListener('statechange', () => { if (worker.state === 'installed' && sw.controller) offer(worker); });
  });
}

// The pages of one day, and moving between them.
import { h, $ } from './ui.js';
import { icon } from './icons.js';
import { t } from './i18n.js';
import { days, settings, setSection, filled, flush } from './store.js';
import { todayKey, longDate, shortDate, isKey } from './dates.js';
import { checkPage } from './check.js';
import { vomitPage, gratPage, stoicPage, linePage, tasksPage, freePage } from './write.js';

export const STEPS = [
  { id: 'check', icon: 'face', page: checkPage },
  { id: 'vomit', icon: 'bubble', page: vomitPage },
  { id: 'grat', icon: 'hands', page: gratPage },
  { id: 'stoic', icon: 'column', page: stoicPage },
  { id: 'line', icon: 'quote', page: linePage },
  { id: 'tasks', icon: 'list', page: tasksPage },
  { id: 'free', icon: 'pen', page: freePage },
];

export const steps = () => STEPS.filter((s) => s.id !== 'stoic' || settings.stoic);
export const dayLink = (date, step = 'check') => (date === todayKey() ? `#today/${step}` : `#day/${date}/${step}`);

// `span` is the summary (week, month or year) last looked at, to go back to.
export function dayView({ date, step, setFab, span = 'month' }) {
  const list = steps();
  const i = Math.max(0, list.findIndex((s) => s.id === step));
  const now = list[i];
  const isToday = date === todayKey();
  const last = i === list.length - 1;

  const go = (by) => {
    const to = list[i + by];
    if (to) location.hash = dayLink(date, to.id);
    else if (by > 0) { flush(); location.hash = `#sum/${isToday ? 'month' : span}/${date}/done`; }
  };

  const tabs = list.map((s, n) => h('a', {
    href: dayLink(date, s.id), class: 'tab', title: t(`p_${s.id}`),
    'aria-label': t(`p_${s.id}`), 'aria-current': n === i ? 'step' : null,
  }, icon(s.icon, 22), h('span', { class: 'name' }, t(`p_${s.id}`)), h('i')));

  const mark = () => {
    const day = days.get(date);
    list.forEach((s, n) => tabs[n].classList.toggle('full', filled(day, s.id)));
    setFab(last ? t('done') : filled(day, now.id) ? t('next') : t('skip'), () => go(1));
  };

  const picker = h('input', {
    type: 'date', class: 'ghost', max: todayKey(), value: date, tabindex: '-1', 'aria-hidden': 'true',
    onchange: () => { if (isKey(picker.value)) location.hash = dayLink(picker.value); },
  });
  const header = [
    h('div', { class: 'bar' },
      i > 0 || !isToday
        ? h('button', {
          type: 'button', class: 'round', 'aria-label': t('back'),
          onclick: () => { if (isToday) go(-1); else location.hash = `#sum/${span}/${date}/open`; },
        }, icon('back', 26))
        : h('span'),
      h('button', {
        type: 'button', class: 'date', 'aria-label': `${longDate(date)}. ${t('pickDay')}`,
        onclick: () => picker.showPicker?.(),
      }, longDate(date), icon('down', 16), picker),
      isToday ? h('span', { id: 'saved' }, t('saved')) : h('a', { class: 'right', href: '#today' }, t('goToday'))),
    h('nav', { class: 'tabs', 'aria-label': t('steps') }, tabs),
  ];

  const body = now.page({
    date,
    value: days.get(date)?.[now.id],
    save: (value) => { setSection(date, now.id, value); mark(); },
    touch: mark, // another section of this day changed
  });
  mark();
  return { header, body, title: `${t(`p_${now.id}`)}, ${shortDate(date)}`, flow: date, index: i, move: go };
}

// Swipe left and right between pages; Ctrl+Enter for the next one on a keyboard.
// `current` gives the function of the screen showing, or nothing if it has no pages.
export function wireMoves(current) {
  let from = null;
  addEventListener('touchstart', (e) => {
    const p = e.touches[0];
    const edge = p.clientX < 28 || p.clientX > innerWidth - 28; // leave the edges to Android's back gesture
    from = e.touches.length === 1 && !edge && !e.target.closest('input[type=range], .noswipe, dialog, #menu') ? { x: p.clientX, y: p.clientY } : null;
  }, { passive: true });
  addEventListener('touchend', (e) => {
    if (!from) return;
    const p = e.changedTouches[0];
    const dx = p.clientX - from.x;
    const dy = p.clientY - from.y;
    from = null;
    if (Math.abs(dx) > 70 && Math.abs(dx) > 2.2 * Math.abs(dy) && !String(getSelection())) current()?.(dx < 0 ? 1 : -1);
  }, { passive: true });
  addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !$('dialog[open]')) {
      e.preventDefault();
      current()?.(e.shiftKey ? -1 : 1);
    }
  });
}

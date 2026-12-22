// Week, month and year: the mood grid, the line plot, and the preview of a day.
import { h, segmented, toast, confirmSheet } from './ui.js';
import { icon, face } from './icons.js';
import { t, hours } from './i18n.js';
import { days, filled, hasAny, moodOf, clearDay, flush } from './store.js';
import {
  add, addMonths, daysInMonth, firstOfMonth, fmt, inText, isKey, longDate, monday, monthName, parse, shortDate, todayKey,
} from './dates.js';
import { STEPS, dayLink } from './flow.js';
import { tagInfo, GROUPS } from './tags.js';
import { trendPlot, trendTable, average } from './plot.js';
import { copyReminder } from './settings.js';

const wide = matchMedia('(min-width: 1180px)');
const range = (from, n) => Array.from({ length: n }, (_, i) => add(from, i));
const pick = (date) => {
  const c = days.get(date)?.check || {};
  return { mood: c.mood ?? null, sleep: c.sleep ?? null, screen: c.screen ?? null };
};

const SPANS = {
  week: {
    start: monday,
    move: (d, n) => add(d, 7 * n),
    title: (d) => {
      const [a, b] = [monday(d), add(monday(d), 6)];
      const same = a.slice(0, 7) === b.slice(0, 7);
      return `${fmt(a, same ? { day: 'numeric' } : { day: 'numeric', month: 'short' })} – ${fmt(b, { day: 'numeric', month: 'long', year: 'numeric' })}`;
    },
    points: (d) => range(monday(d), 7).map((x) => ({ name: longDate(x), tick: fmt(x, { weekday: 'short' }).slice(0, 3), ...pick(x) })),
  },
  month: {
    start: firstOfMonth,
    move: addMonths,
    title: monthName,
    points: (d) => {
      const all = range(firstOfMonth(d), daysInMonth(d));
      return all.map((x, i) => ({ name: longDate(x), tick: i === 0 || (i + 1) % 5 === 0 ? String(i + 1) : '', ...pick(x) }));
    },
  },
  year: {
    start: (d) => `${d.slice(0, 4)}-01-01`,
    move: (d, n) => `${Number(d.slice(0, 4)) + n}-01-01`,
    title: (d) => d.slice(0, 4),
    points: (d) => { // one point per week
      const y = d.slice(0, 4);
      const list = [];
      let seen = '';
      for (let w = monday(`${y}-01-01`); w <= `${y}-12-31`; w = add(w, 7)) {
        const each = range(w, 7).filter((x) => x.startsWith(y));
        const vals = each.map(pick);
        const m = each[0].slice(5, 7);
        list.push({
          name: t('weekOf', inText(each[0], { day: 'numeric', month: 'short' })),
          tick: m !== seen ? fmt(each[0], { month: 'narrow' }) : '',
          mood: average(vals, 'mood'), sleep: average(vals, 'sleep'), screen: average(vals, 'screen'),
        });
        seen = m;
      }
      return list;
    },
  },
};

let chosen = null; // the day whose preview is showing

export function summaryView({ span, date, flag }) {
  const kind = SPANS[span] ? span : 'month';
  const S = SPANS[kind];
  const today = todayKey();
  const at = isKey(date) ? date : today;
  const start = S.start(at);
  const next = S.move(start, 1);
  const address = (k, d, f) => `#sum/${k}/${d}${f ? `/${f}` : ''}`;

  const arrow = (dir, target, label) => (target
    ? h('a', { class: `round ${dir}`, href: address(kind, target), 'aria-label': label }, icon(dir === 'l' ? 'back' : 'next', 24))
    : h('span'));
  const header = [
    h('div', { class: 'bar' },
      arrow('l', S.move(start, -1), t('before')),
      h('h1', { class: 'date' }, S.title(start)),
      arrow('r', next <= today ? next : null, t('after'))),
    segmented('span', t('span'), ['week', 'month', 'year'].map((k) => [k, t(k)]), kind, (k) => {
      location.hash = address(k, start <= today && today < next ? today : at);
    }),
  ];

  const panel = h('aside', { class: 'peek', 'aria-live': 'polite' });
  const grid = kind === 'year' ? yearGrid(start, today, choose) : calendar(kind, start, today, choose);
  const points = S.points(start);
  const some = points.some((p) => p.mood != null || p.sleep != null || p.screen != null);

  const main = h('div', { class: 'stack' },
    copyReminder(),
    h('section', { class: 'card' }, grid, scale()),
    h('section', { class: 'card' },
      h('h2', null, t('trend')),
      some ? [
        trendPlot({ points, dots: kind === 'week' }),
        kind === 'year' && h('p', { class: 'muted small' }, t('weekly')),
        trendTable(points, kind === 'year' ? t('weekCol') : t('dayCol')),
      ] : h('p', { class: 'muted' }, t('noTrend'))));

  function choose(d, quiet) {
    chosen = d;
    grid.querySelectorAll('[data-date]').forEach((el) => el.classList.toggle('sel', el.dataset.date === d));
    if (wide.matches) {
      panel.replaceChildren(...dayPreview(d, choose));
      if (!quiet) history.replaceState(null, '', address(kind, d));
    } else if (!quiet) {
      history.replaceState(null, '', address(kind, d, 'open'));
      openPreview(d, () => {
        grid.querySelectorAll('.sel').forEach((el) => el.classList.remove('sel'));
        if (location.hash === address(kind, chosen, 'open')) history.replaceState(null, '', address(kind, chosen));
      });
    }
  }

  // On a computer the preview sits beside the grid from the start.
  const inside = (d) => d && d >= start && d < next && d <= today;
  if (wide.matches) {
    const latest = [...days.keys()].filter((d) => inside(d) && hasAny(days.get(d))).sort().at(-1);
    choose(inside(date) ? date : latest || (inside(today) ? today : start), true);
  }

  return {
    header,
    body: h('div', { class: 'sum' }, main, panel),
    title: S.title(start),
    span: kind,
    wide: true,
    move: (by) => { if (by < 0 || next <= today) location.hash = address(kind, S.move(start, by)); },
    after: () => {
      if (flag === 'done') {
        history.replaceState(null, '', address(kind, at));
        grid.querySelector(`[data-date="${at}"]`)?.classList.add('pop');
        toast(t('dayDone'));
      }
      if (flag === 'open' && !wide.matches) choose(at);
    },
  };
}
wide.addEventListener('change', () => { if (location.hash.startsWith('#sum')) dispatchEvent(new Event('hashchange')); });

// ---------------------------------------------------------------- grids
const describe = (d) => {
  const day = days.get(d);
  const mood = moodOf(d);
  return `${longDate(d)}: ${mood ? t(`mood${mood}`) : t(hasAny(day || {}) ? 'p_check' : 'notWritten')}${day?.line ? `. ${day.line}` : ''}`;
};

function dayCell(d, today, choose) {
  const num = String(parse(d).getDate());
  if (d > today) return h('span', { class: 'day future' }, num);
  const mood = moodOf(d);
  const some = hasAny(days.get(d) || {});
  return h('button', {
    type: 'button', data: { date: d }, 'aria-label': describe(d),
    class: `day ${mood ? `on m${mood}` : some ? 'some' : 'none'}${d === today ? ' today' : ''}`,
    onclick: () => choose(d),
  }, h('b', null, num), mood && face(mood, 26));
}

function calendar(kind, start, today, choose) {
  const list = range(start, kind === 'week' ? 7 : daysInMonth(start));
  const lead = kind === 'week' ? 0 : (parse(start).getDay() + 6) % 7;
  return h('div', { class: `cal ${kind}` },
    range(monday(start), 7).map((d) => h('span', { class: 'wd', 'aria-hidden': 'true' }, fmt(d, { weekday: 'short' }).slice(0, 3))),
    Array.from({ length: lead }, () => h('span')),
    list.map((d) => dayCell(d, today, choose)));
}

function yearGrid(start, today, choose) {
  const y = start.slice(0, 4);
  return h('div', { class: 'year' },
    h('div', { class: 'ym nums', 'aria-hidden': 'true' }, h('span'),
      Array.from({ length: 31 }, (_, i) => h('span', null, i === 0 || (i + 1) % 5 === 0 ? String(i + 1) : ''))),
    Array.from({ length: 12 }, (_, m) => {
      const first = `${y}-${String(m + 1).padStart(2, '0')}-01`;
      return h('div', { class: 'ym' },
        h('a', { href: `#sum/month/${first}`, 'aria-label': monthName(first) },
          h('span', { class: 'short' }, fmt(first, { month: 'narrow' })), h('span', { class: 'long' }, fmt(first, { month: 'short' }))),
        range(first, daysInMonth(first)).map((d) => {
          if (d > today) return h('span', { class: 'px' });
          const mood = moodOf(d);
          const text = describe(d);
          return h('button', {
            type: 'button', data: { date: d }, title: text, 'aria-label': text,
            class: `px ${mood ? `on m${mood}` : hasAny(days.get(d) || {}) ? 'some' : 'none'}${d === today ? ' today' : ''}`,
            onclick: () => choose(d),
          });
        }));
    }));
}

const scale = () => h('div', { class: 'scale' },
  h('span', null, t('mood1')),
  h('span', { class: 'ramp', 'aria-hidden': 'true' }, [1, 2, 3, 4, 5].map((m) => h('i', { class: `m${m}` }))),
  h('span', null, t('mood5')));

// ---------------------------------------------------------------- the preview of one day
function openPreview(date, closed) {
  const dlg = h('dialog', { class: 'sheet peek', 'aria-label': longDate(date) });
  const show = (d) => {
    chosen = d;
    dlg.setAttribute('aria-label', longDate(d));
    const [k] = location.hash.slice(5).split('/');
    history.replaceState(null, '', `#sum/${k || 'month'}/${d}/open`);
    const arrows = () => [...dlg.querySelectorAll('.peek-bar .round')];
    const at = arrows().indexOf(document.activeElement); // stay on the same arrow while leafing through days
    dlg.replaceChildren(h('div', { class: 'sheet-in' }, ...dayPreview(d, show, () => dlg.close())));
    arrows()[at]?.focus();
    dlg.scrollTop = 0;
  };
  show(date);
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => { dlg.remove(); closed(); });
  document.body.append(dlg);
  dlg.showModal();
}

function dayPreview(date, go, close) {
  const day = days.get(date);
  const mood = moodOf(date);
  const today = todayKey();
  const later = add(date, 1) <= today ? add(date, 1) : null;
  const top = h('div', { class: 'peek-bar' },
    h('button', { type: 'button', class: 'round', 'aria-label': t('prevDay'), onclick: () => go(add(date, -1)) }, icon('back', 22)),
    h('h2', close ? { tabindex: '-1', autofocus: true } : null, longDate(date)),
    h('button', { type: 'button', class: 'round', 'aria-label': t('nextDay'), disabled: !later, onclick: () => go(later) }, icon('next', 22)),
    close && h('button', { type: 'button', class: 'round', 'aria-label': t('close'), onclick: close }, icon('close', 22)));
  if (!hasAny(day || {})) {
    return [top, h('div', { class: 'nothing' },
      h('p', { class: 'muted' }, t('noDay')),
      h('a', { class: 'btn main', href: dayLink(date) }, t('fillDay')))];
  }
  const cap = h('a', { class: 'cap', href: dayLink(date, day.line ? 'line' : 'check') },
    h('span', { class: `tile ${mood ? `on m${mood}` : ''}` }, mood ? face(mood, 40) : h('b', null, String(parse(date).getDate()))),
    h('span', null,
      h('b', null, mood ? t(`mood${mood}`) : t('p_check')),
      day.line && h('span', { class: 'said' }, day.line)));
  const parts = STEPS.filter((s) => s.id !== 'line' && (s.id !== 'stoic' || filled(day, 'stoic')));
  return [top, cap,
    h('div', { class: 'parts' }, parts.map((s) => {
      const has = filled(day, s.id);
      return h('a', { class: `part ${has ? '' : 'void'}`, href: dayLink(date, s.id) },
        h('span', { class: 'part-h' }, icon(s.icon, 19), h('b', null, t(`p_${s.id}`)),
          !has && h('span', { class: 'muted' }, t('notWritten')), icon('next', 15)),
        has && SHOW[s.id](day[s.id]));
    })),
    h('button', {
      type: 'button', class: 'link wipe',
      onclick: async () => {
        if (!(await confirmSheet(t('wipeQ'), t('wipeText', shortDate(date)), t('wipe'), t('cancel')))) return;
        const undo = clearDay(date);
        const again = () => { flush(); dispatchEvent(new Event('hashchange')); };
        close?.();
        again();
        toast(t('wiped'), { label: t('undo'), run: () => { undo(); again(); } });
      },
    }, t('wipeDay'))];
}

const line = (label, text) => (text?.trim() ? h('span', { class: 'said' }, label && h('span', { class: 'muted' }, `${label}: `), text.trim()) : null);
const SHOW = {
  check: (c) => h('span', { class: 'facts' },
    c.sleep != null && h('span', null, icon('bed', 18), hours(c.sleep)),
    c.screen != null && h('span', null, icon('phone', 18), hours(c.screen)),
    GROUPS.flatMap((g) => c[g.id] || []).map((id) => tagInfo(id)).filter(Boolean).map((x) => h('span', { class: 'mini' }, icon(x.icon, 16), x.label))),
  vomit: (v) => ['v', 'o', 'm', 'i', 't'].map((k) => {
    const text = k === 'o' ? (v.o || []).map((x) => x.t.trim()).filter(Boolean).join('\n') : (v[k] || '').trim();
    return text && h('span', { class: 'with' }, h('b', { class: `letter tiny v-${k}` }, k.toUpperCase()), h('span', { class: 'said' }, text));
  }),
  grat: (g) => [
    (g.good || []).filter((x) => x.t?.trim()).map((x, i) => h('span', { class: 'with' }, h('b', { class: 'letter tiny' }, String(i + 1)),
      h('span', { class: 'said' }, x.t.trim(), x.w?.trim() && h('span', { class: 'muted' }, ` (${x.w.trim()})`)))),
    line(t('forward'), g.next), line(t('better'), g.better)],
  stoic: (s) => ['a', 'b', 'c'].map((k) => s[k]?.trim() && h('span', { class: 'said' }, h('span', { class: 'muted block' }, t(`stoic_${k}`)), s[k].trim())),
  tasks: (list) => list.filter((x) => x.t.trim()).map((x) => h('span', { class: `with ${x.done ? 'done' : ''}` },
    h('span', { class: 'tickbox small' }, x.done && icon('tick', 13)), h('span', { class: 'said' }, x.t))),
  free: (f) => h('span', { class: 'said long' }, f.trim()),
};

export const closeDialogs = () => document.querySelectorAll('dialog[open]').forEach((d) => d.close());

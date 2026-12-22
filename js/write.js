// Pages 2 to 7: VOMIT, gratitude, Stoic review, one line, tasks for tomorrow, free page.
import { h, area, uid } from './ui.js';
import { icon, face } from './icons.js';
import { t } from './i18n.js';
import { days, setSection, filled, moodOf } from './store.js';
import { add, parse, inText } from './dates.js';

// A card that is one big text box. Its label carries the question.
export function box({ id, letter, pic, name, q, value, input, rows, ph }) {
  return h('label', { class: 'card box' },
    h('span', { class: 'head' },
      pic && h('b', { class: 'letter', 'aria-hidden': 'true' }, icon(pic, 21)),
      letter && h('b', { class: `letter v-${letter.toLowerCase()}`, 'aria-hidden': 'true' }, letter),
      h('span', null, name && h('strong', null, name), q && h('span', { class: 'q' }, q))),
    area({ id, value: value || '', rows: rows || 1, placeholder: ph || ' ', oninput: (e) => input(e.target.value) }));
}

// ---------------------------------------------------------------- lists that grow as you type
// The last row is always empty and ready. Enter goes to the next one.
export function lines({ items, label, ph, change, side }) {
  const ul = h('ul', { class: 'lines' });
  const rows = [];
  const emit = () => change(rows.map((r) => r.item).filter((x) => x.t.trim()));

  function make(item, at = rows.length) {
    const r = { item };
    r.field = area({
      value: item.t, 'aria-label': label, placeholder: ph, enterkeyhint: 'next',
      oninput: () => {
        const parts = r.field.value.split('\n');
        if (parts.length > 1) { // pasted several lines at once
          r.field.value = parts[0];
          const rest = parts.slice(1).filter((x) => x.trim());
          rest.forEach((text, n) => make({ id: uid(), t: text.trim() }, rows.indexOf(r) + 1 + n));
        }
        item.t = r.field.value;
        r.refresh?.();
        if (rows.at(-1).item.t.trim()) make({ id: uid(), t: '' });
        emit();
      },
      onkeydown: (e) => {
        if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.isComposing) { e.preventDefault(); move(1); }
        if (e.key === 'Backspace' && !r.field.value && rows.length > 1 && rows.indexOf(r) > 0) { e.preventDefault(); move(-1); }
      },
      onbeforeinput: (e) => { if (e.inputType === 'insertLineBreak') { e.preventDefault(); move(1); } },
      onblur: () => { // drop rows left empty in the middle
        if (!item.t.trim() && r !== rows.at(-1)) { rows.splice(rows.indexOf(r), 1); r.li.remove(); emit(); }
      },
    });
    const move = (by) => {
      const to = rows[rows.indexOf(r) + by];
      if (!to) return;
      to.field.focus();
      to.field.setSelectionRange(to.field.value.length, to.field.value.length);
    };
    const extra = side?.(item);
    r.refresh = () => { r.li.classList.toggle('empty', !item.t.trim()); extra?.refresh?.(); };
    r.li = h('li', null, h('i'), r.field, extra?.el);
    rows.splice(at, 0, r);
    ul.insertBefore(r.li, ul.children[at] || null);
    r.refresh();
    return r;
  }
  items.forEach((x) => make({ ...x }));
  make({ id: uid(), t: '' });
  return { el: ul, add: (text, more) => { make({ id: uid(), t: text, ...more }, rows.length - 1); emit(); } };
}

// ---------------------------------------------------------------- tasks shared between pages
const tasksOf = (date) => days.get(date)?.tasks || [];
const sentTo = (date, id) => tasksOf(date).find((x) => x.from === id);

function toggleSent(date, item) {
  const list = tasksOf(date);
  setSection(date, 'tasks', sentTo(date, item.id)
    ? list.filter((x) => x.from !== item.id)
    : [...list, { id: uid(), t: item.t.trim(), done: false, from: item.id }]);
}

// The small "Tomorrow" button beside an obligation or an unfinished task.
function sendButton(date, item, after) {
  const el = h('button', {
    type: 'button', class: 'send',
    onclick: () => { toggleSent(date, item); refresh(); after?.(); },
  });
  const refresh = () => {
    const linked = sentTo(date, item.id);
    if (linked && linked.t !== item.t.trim() && item.t.trim()) {
      setSection(date, 'tasks', tasksOf(date).map((x) => (x === linked ? { ...x, t: item.t.trim() } : x)));
    }
    el.setAttribute('aria-pressed', String(!!linked));
    el.setAttribute('aria-label', `${t('toTomorrow')}: ${item.t}`);
    el.replaceChildren(icon(linked ? 'tick' : 'next', 15), t('p_tasks'));
  };
  refresh();
  return { el, refresh };
}

// The latest list written for a day before this one (a skipped evening doesn't lose it).
function lastPlan(date) {
  for (let i = 1; i <= 7; i++) if (filled(days.get(add(date, -i)), 'tasks')) return add(date, -i);
  return null;
}

// On top of the daily check: what you planned the evening before.
export function planCard({ date, touch }) {
  const from = lastPlan(date);
  if (!from || (from !== add(date, -1) && tasksOf(from).every((x) => x.done))) return null;
  const ul = h('ul', { class: 'plan' });
  let all = false;
  const draw = () => {
    const list = tasksOf(from).filter((x) => x.t.trim());
    const show = all ? list : list.slice(0, 5);
    ul.replaceChildren(...show.map((x) => {
      const move = sendButton(date, x, touch);
      const li = h('li', { class: x.done ? 'done' : '' },
        h('label', null,
          h('input', {
            type: 'checkbox', checked: !!x.done,
            onchange: (e) => {
              const done = e.target.checked;
              setSection(from, 'tasks', tasksOf(from).map((y) => (y.id === x.id ? { ...y, done } : y)));
              if (done && sentTo(date, x.id)) toggleSent(date, x); // finished after all
              draw();
              touch();
            },
          }),
          h('span', { class: 'tickbox' }, icon('tick', 16)),
          h('span', { class: 'txt' }, x.t)),
        !x.done && move.el);
      return li;
    }), ...(list.length > show.length
      ? [h('li', null, h('button', { type: 'button', class: 'link', onclick: () => { all = true; draw(); } }, t('more')))]
      : []));
  };
  draw();
  const title = from === add(date, -1) ? t('planToday') : t('planFrom', inText(from, { weekday: 'long', day: 'numeric' }));
  return h('section', { class: 'card' }, h('h2', null, title), ul);
}

// ---------------------------------------------------------------- the pages
export function vomitPage({ date, value, save, touch }) {
  const v = { v: '', o: [], m: '', i: '', t: '', ...value };
  const put = (patch) => { Object.assign(v, patch); save({ ...v }); };
  const text = (k) => box({
    id: `vomit-${k}`, letter: k.toUpperCase(), name: t(`v_${k}`), q: t(`v_${k}q`), value: v[k], input: (x) => put({ [k]: x }),
  });
  const duties = lines({
    items: v.o, label: t('v_o'), ph: t('add'), change: (o) => put({ o }), side: (item) => sendButton(date, item, touch),
  });
  return h('div', { class: 'stack tight' },
    h('h1', null, t('vomitH')),
    text('v'),
    h('section', { class: 'card box' },
      h('span', { class: 'head' },
        h('b', { class: 'letter v-o', 'aria-hidden': 'true' }, 'O'),
        h('span', null, h('strong', null, t('v_o')), h('span', { class: 'q' }, t('v_oq')))),
      duties.el),
    text('m'), text('i'), text('t'));
}

export function gratPage({ value, save }) {
  const v = { good: [], next: '', better: '', ...value };
  const good = [0, 1, 2].map((n) => ({ t: '', w: '', ...v.good[n] }));
  const put = () => save({ ...v, good: good.map((x) => ({ ...x })) });
  return h('div', { class: 'stack' },
    h('div', null, h('h1', null, t('gratH')), h('p', { class: 'muted' }, t('gratQ'))),
    h('ol', { class: 'three' }, good.map((g, n) => {
      const why = area({
        class: 'why', value: g.w, placeholder: t('why'), 'aria-label': `${n + 1}. ${t('why')}`,
        oninput: (e) => { g.w = e.target.value; put(); },
      });
      const show = () => { why.hidden = !g.t.trim() && !g.w.trim(); };
      show();
      return h('li', { class: 'card' },
        h('b', { class: 'letter', 'aria-hidden': 'true' }, String(n + 1)),
        h('div', null,
          area({
            value: g.t, id: `good-${n}`, 'aria-label': `${t('gratH')}, ${n + 1}`, placeholder: t(`gratEx${n + 1}`),
            oninput: (e) => { g.t = e.target.value; show(); put(); },
          }), why));
    })),
    box({ id: 'grat-next', name: t('gratNext'), value: v.next, input: (x) => { v.next = x; put(); } }),
    box({ id: 'grat-better', name: t('gratBetter'), value: v.better, input: (x) => { v.better = x; put(); } }));
}

export function stoicPage({ value, save }) {
  const v = { a: '', b: '', c: '', ...value };
  return h('div', { class: 'stack' },
    h('div', null, h('h1', null, t('stoicH')), h('p', { class: 'muted' }, t('stoicNote'))),
    ['a', 'b', 'c'].map((k) => box({
      id: `stoic-${k}`, name: t(`stoic_${k}`), q: t(`stoic_${k}d`), value: v[k], input: (x) => { v[k] = x; save({ ...v }); },
    })));
}

export function linePage({ date, value, save }) {
  const mood = moodOf(date);
  return h('div', { class: 'stack' },
    h('h1', null, t('lineH')),
    h('label', { class: 'card caption' },
      h('span', { class: `tile ${mood ? `m${mood}` : ''}`, 'aria-hidden': 'true' },
        h('b', null, String(parse(date).getDate())), mood ? face(mood, 30) : null),
      area({
        id: 'line', value: value || '', rows: 2, maxlength: 200, 'aria-label': t('lineH'), placeholder: t('linePh'),
        enterkeyhint: 'done', oninput: (e) => save(e.target.value.replace(/\n/g, ' ')),
      })),
    h('p', { class: 'muted small' }, t('lineNote')));
}

export function tasksPage({ date, value, save }) {
  const list = lines({ items: value || [], label: t('tasksH'), ph: t('addTask'), change: (x) => { save(x); offer(); } });
  const chips = h('div', { class: 'chips' });
  const left = h('section', { class: 'card' }, h('h2', null, t('pickUp')), chips);
  // Obligations not sent yet, and today's tasks still open: one tap adds them.
  const offer = () => {
    const from = lastPlan(date);
    const open = [
      ...(from ? tasksOf(from).filter((x) => !x.done && x.t.trim()) : []),
      ...(days.get(date)?.vomit?.o || []),
    ].filter((x) => !sentTo(date, x.id));
    left.hidden = !open.length;
    chips.replaceChildren(...open.map((x) => h('button', {
      type: 'button', class: 'chip', onclick: () => list.add(x.t.trim(), { from: x.id, done: false }),
    }, icon('plus', 18), x.t)));
  };
  offer();
  return h('div', { class: 'stack' },
    h('h1', null, t('tasksH')),
    h('section', { class: 'card box' }, list.el),
    left,
    h('p', { class: 'muted small' }, t('tasksNote')));
}

export function freePage({ value, save }) {
  return h('div', { class: 'stack' },
    h('h1', null, h('label', { for: 'free' }, t('freeH'))),
    area({ id: 'free', class: 'free', value: value || '', placeholder: t('freePh'), oninput: (e) => save(e.target.value) }));
}

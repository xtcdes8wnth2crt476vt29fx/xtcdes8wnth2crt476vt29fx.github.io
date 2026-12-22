// "Once in a while": two deeper exercises, kept apart from the daily pages.
//   #deep                  what there is, and what you wrote so far
//   #deep/cbt/<id>/<step>  the CBT thought record, one question per screen
//   #deep/cbt/<id>         the finished record, before and after
//   #deep/bps/<id>         best possible self, four boxes
import { h, area, slider, sheet, confirmSheet, toast, uid } from './ui.js';
import { icon } from './icons.js';
import { t, pick } from './i18n.js';
import { deep, saveDeep, flush } from './store.js';
import { todayKey, longDate, shortDate } from './dates.js';
import { box } from './write.js';

const FEELINGS = {
  anxiety: ['Ansia', 'Anxiety'],
  sadness: ['Tristezza', 'Sadness'],
  anger: ['Rabbia', 'Anger'],
  fear: ['Paura', 'Fear'],
  guilt: ['Colpa', 'Guilt'],
  shame: ['Vergogna', 'Shame'],
  letdown: ['Delusione', 'Disappointment'],
  frustration: ['Frustrazione', 'Frustration'],
  loneliness: ['Solitudine', 'Loneliness'],
};
export const feeling = (e) => (Object.hasOwn(FEELINGS, e) ? pick(FEELINGS[e]) : e);
const percent = (n) => `${n}%`;

// The seven questions of the record, in order; the last one rates the same feelings again.
const ASK = ['what', 'thought', 'feel', 'pro', 'con', 'fair', 'after'];
const AREAS = { work: 'briefcase', people: 'friends', health: 'apple', me: 'star' };
const KINDS = {
  cbt: { icon: 'lens', blank: () => ({ what: '', thought: '', feel: [], pro: '', con: '', fair: '' }) },
  bps: { icon: 'star', blank: () => ({ work: '', people: '', health: '', me: '' }) },
};

const answered = (d, k) => (k === 'feel' ? d.feel.length > 0 : k === 'after' ? d.feel.some((f) => f.b != null) : !!d[k]?.trim());
const written = (x) => !x.gone && Object.keys(KINDS[x.type]?.blank() || {}).some((k) => answered(x.data, k));
const load = (type, id) => {
  const x = deep.get(id);
  return x && !x.gone ? x : { id, type, date: todayKey(), data: KINDS[type].blank() };
};

export function deepView({ type, id, step, setFab }) {
  if (id && KINDS[type]) {
    const entry = load(type, id);
    if (type === 'bps') return bestSelf(entry, setFab);
    if (step >= 1) return record(entry, Math.min(step, ASK.length), setFab);
    if (written(entry)) return result(entry, setFab);
  }
  return overview();
}

const top = (title, back) => h('div', { class: 'bar' },
  h('a', { class: 'round', href: back, 'aria-label': t('back') }, icon('back', 26)),
  h('span', { class: 'date' }, title),
  h('span', { id: 'saved' }, t('saved')));

// ---------------------------------------------------------------- the first screen
function overview() {
  const start = (type) => h('button', {
    type: 'button', class: 'card go',
    onclick: () => { location.hash = `#deep/${type}/${uid()}${type === 'cbt' ? '/1' : ''}`; },
  }, h('b', { class: 'letter', 'aria-hidden': 'true' }, icon(KINDS[type].icon, 22)),
  h('span', null, h('strong', null, t(type)), h('span', { class: 'q' }, t(`${type}D`)), h('span', { class: 'time' }, icon('clock', 16), t(`${type}T`))));

  const list = [...deep.values()].filter(written).sort((a, b) => (a.date === b.date ? (a.id < b.id ? 1 : -1) : a.date < b.date ? 1 : -1));
  return {
    header: [h('div', { class: 'bar' }, h('span'), h('h1', { class: 'date' }, t('deep')), h('span'))],
    body: h('div', { class: 'stack' },
      h('p', { class: 'muted' }, t('deepNote')),
      h('div', { class: 'duo' }, start('cbt'), start('bps')),
      list.length > 0 && h('h2', { class: 'past' }, t('soFar')),
      h('div', { class: 'parts' }, list.map(row))),
    title: t('deep'),
  };
}

function row(x) {
  const d = x.data;
  const open = x.type === 'cbt' && !x.done;
  const next = ASK.findIndex((k) => !answered(d, k)) + 1 || ASK.length;
  const text = x.type === 'cbt' ? d.thought || d.what || d.fair : Object.keys(AREAS).map((k) => d[k].trim()).filter(Boolean).join(' · ');
  const rated = x.type === 'cbt' ? d.feel.filter((f) => f.a != null && f.b != null) : [];
  return h('a', { class: 'part', href: `#deep/${x.type}/${x.id}${open ? `/${next}` : ''}` },
    h('span', { class: 'part-h' }, icon(KINDS[x.type].icon, 19), h('b', null, longDate(x.date)),
      open && h('span', { class: 'badge' }, t('unfinished')), icon('next', 15)),
    h('span', { class: 'said brief' }, text),
    rated.length > 0 && h('span', { class: 'muted small' }, rated.map((f) => `${feeling(f.e)} ${f.a}% → ${f.b}%`).join(', ')));
}

// ---------------------------------------------------------------- the thought record
function record(entry, step, setFab) {
  const d = entry.data;
  const n = step === 7 && !d.feel.length ? 6 : step;
  const k = ASK[n - 1];
  // With no feeling chosen there is nothing to rate again at the end.
  const total = n > 3 && !d.feel.length ? 6 : 7;
  const go = (by) => {
    const to = n + by;
    if (to < 1) location.hash = '#deep';
    else if (to <= total) location.hash = `#deep/cbt/${entry.id}/${to}`;
    else finish();
  };
  const finish = () => {
    if (!written(entry)) { location.hash = '#deep'; return; }
    entry.done = true;
    saveDeep(entry);
    flush();
    location.hash = `#deep/cbt/${entry.id}`;
  };
  const fab = () => setFab(n === total ? t('done') : answered(d, k) ? t('next') : t('skip'), () => go(1));
  const put = (patch) => { Object.assign(d, patch); saveDeep(entry); fab(); };
  fab();

  const recall = (name, text) => text.trim() && h('p', { class: 'recall' }, h('span', { class: 'muted' }, t(name)), text.trim());
  const field = k === 'feel' ? feelings(d, put)
    : k === 'after' ? d.feel.map((f, i) => slider({
      id: `after-${i}`, title: feeling(f.e), max: 100, step: 5, marks: [0, 25, 50, 75, 100], start: f.a ?? 50, text: percent,
      value: f.b, was: f.a, set: (b) => { f.b = b; put({}); },
    }))
      : area({ id: `cbt-${k}`, class: 'free short', value: d[k], 'aria-label': t(`c_${k}`), placeholder: t(`c_${k}p`), oninput: (e) => put({ [k]: e.target.value }) });

  return {
    header: [top(t('cbt'), n === 1 ? '#deep' : `#deep/cbt/${entry.id}/${n - 1}`),
      h('div', { class: 'pips', role: 'img', 'aria-label': t('stepOf', n, total) }, Array.from({ length: total }, (_, i) => h('i', { class: i < n ? 'on' : '' })))],
    body: h('div', { class: 'stack' },
      h('div', null, h('h1', null, t(`c_${k}`)), h('p', { class: 'muted' }, t(`c_${k}d`))),
      n > 3 && recall('thoughtWas', d.thought),
      k === 'fair' && [recall('proWas', d.pro), recall('conWas', d.con)],
      field),
    title: t('cbt'), flow: entry.id, index: n, move: go, focus: k !== 'feel' && k !== 'after',
  };
}

function feelings(d, put) {
  const chips = h('div', { class: 'chips' });
  const rates = h('div', { class: 'stack' });
  const toggle = (e) => {
    put({ feel: d.feel.some((f) => f.e === e) ? d.feel.filter((f) => f.e !== e) : [...d.feel, { e, a: null, b: null }] });
    draw();
  };
  const own = async () => {
    const name = await sheet(t('newFeeling'), (close) => {
      const input = h('input', { type: 'text', id: 'feeling-name', maxlength: 24, placeholder: t('feelingEx'), autocomplete: 'off', enterkeyhint: 'done' });
      setTimeout(() => input.focus(), 60);
      return h('form', { class: 'stack', onsubmit: (e) => { e.preventDefault(); close(input.value.trim()); } },
        h('label', { class: 'field' }, h('span', null, t('tagName')), input),
        h('div', { class: 'row end' },
          h('button', { type: 'button', class: 'btn', onclick: () => close() }, t('cancel')),
          h('button', { type: 'submit', class: 'btn main' }, t('add'))));
    });
    if (!name) return;
    const same = Object.keys(FEELINGS).find((e) => feeling(e).toLowerCase() === name.toLowerCase()) || name;
    if (!d.feel.some((f) => f.e === same)) toggle(same);
  };
  function draw() {
    const all = [...Object.keys(FEELINGS), ...d.feel.map((f) => f.e).filter((e) => !Object.hasOwn(FEELINGS, e))];
    chips.replaceChildren(
      ...all.map((e) => h('button', {
        type: 'button', class: 'chip plain', 'aria-pressed': String(d.feel.some((f) => f.e === e)), onclick: () => toggle(e),
      }, feeling(e))),
      h('button', { type: 'button', class: 'chip new', onclick: own }, icon('plus', 20), t('create')));
    rates.replaceChildren(...d.feel.map((f, i) => slider({
      id: `feel-${i}`, title: feeling(f.e), max: 100, step: 5, marks: [0, 25, 50, 75, 100], start: 50, text: percent,
      value: f.a, set: (a) => { f.a = a; put({}); },
    })));
  }
  draw();
  return [chips, rates];
}

function result(entry, setFab) {
  const d = entry.data;
  const link = (k) => `#deep/cbt/${entry.id}/${ASK.indexOf(k) + 1}`;
  const words = (name, k) => h('a', { class: 'words', href: link(k) }, h('span', { class: 'muted' }, t(name)), h('q', null, d[k].trim() || '…'));
  const meter = (n, cls) => n != null && h('i', { class: cls, vars: { '--w': percent(n) } });
  setFab(t('done'), () => { location.hash = '#deep'; });
  return {
    header: [top(longDate(entry.date), '#deep')],
    body: h('div', { class: 'stack' },
      h('h1', null, t('beforeAfter')),
      h('section', { class: 'card ba' },
        words('beforeW', 'thought'),
        d.feel.length > 0 && h('div', { class: 'rates' }, d.feel.map((f) => h('div', null,
          h('span', { class: 'row' }, h('b', null, feeling(f.e)),
            h('span', null, [f.a, f.b].map((x) => (x == null ? '–' : percent(x))).join(' → '))),
          meter(f.a, 'meter'), meter(f.b, 'meter now')))),
        words('nowW', 'fair')),
      h('div', { class: 'parts' }, ['what', 'pro', 'con'].filter((k) => answered(d, k)).map((k) => h('a', { class: 'part', href: link(k) },
        h('span', { class: 'part-h' }, h('b', null, t(`c_${k}`)), icon('next', 15)),
        h('span', { class: 'said' }, d[k].trim())))),
      erase(entry)),
    title: t('cbt'), flow: entry.id, index: ASK.length + 1,
  };
}

// ---------------------------------------------------------------- best possible self
function bestSelf(entry, setFab) {
  const isNew = !deep.has(entry.id);
  setFab(t('done'), () => {
    flush();
    if (written(entry)) toast(t('savedDeep'));
    location.hash = '#deep';
  });
  return {
    header: [top(isNew ? t('bps') : longDate(entry.date), '#deep')],
    body: h('div', { class: 'stack' },
      h('div', null, h('h1', null, t('bps')), h('p', { class: 'muted' }, t('bpsQ'))),
      Object.entries(AREAS).map(([k, pic]) => box({
        id: `bps-${k}`, pic, name: t(`b_${k}`), q: t(`b_${k}d`), rows: 2, value: entry.data[k],
        input: (x) => { entry.data[k] = x; saveDeep(entry); },
      })),
      !isNew && erase(entry)),
    title: t('bps'),
  };
}

const erase = (entry) => h('button', {
  type: 'button', class: 'link wipe',
  onclick: async () => {
    if (!(await confirmSheet(t('eraseQ'), t('eraseText', t(entry.type), shortDate(entry.date)), t('wipe'), t('cancel')))) return;
    const { data, done } = entry;
    saveDeep({ ...entry, data: KINDS[entry.type].blank(), gone: true });
    flush();
    location.hash = '#deep';
    toast(t('erased'), {
      label: t('undo'),
      run: () => { saveDeep({ ...entry, data, done }); flush(); dispatchEvent(new Event('hashchange')); },
    });
  },
}, t('wipe'));

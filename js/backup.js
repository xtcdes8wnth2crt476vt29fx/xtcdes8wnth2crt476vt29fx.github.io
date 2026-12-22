// The file that carries the diary between devices. It is itself a web page: open it in any
// browser to read every day, or import it in the app. With a password, only the app can open it.
import { h, uid } from './ui.js';
import { t, lang, hours } from './i18n.js';
import { days, deep, everything, hasAny, SECTIONS } from './store.js';
import { fmt, isKey, longDate, monthName, todayKey } from './dates.js';
import { GROUPS, tagInfo } from './tags.js';
import { feeling } from './deep.js';

const ID = 'diario-data';

export async function makeFile(password) {
  const data = JSON.stringify({ app: 'diario', v: 1, made: Date.now(), ...everything() });
  const page = password
    ? wrap(h('main', null, h('h1', null, t('lockedH')), h('p', null, t('lockedP'))), JSON.stringify(await lock(data, password)))
    : wrap(reader(), data);
  return new File([page], `JournalMe-${todayKey()}.html`, { type: 'text/html' });
}

// `unlock(open)` asks for the password; `open(password)` gives the data or throws.
export async function readFile(file, askPassword) {
  let data = null;
  if (file.size < 80e6) {
    const text = await file.text();
    const found = text.match(new RegExp(`<script type="application/json" id="${ID}">([\\s\\S]*?)</script>`));
    try { data = JSON.parse(found ? found[1] : text); } catch { /* not ours */ }
  }
  if (data?.app !== 'diario') throw new Error('not a diary');
  if (data.locked) data = await askPassword(async (password) => JSON.parse(await unlock(data, password)));
  return data && clean(data);
}

// ---------------------------------------------------------------- password (AES-256, key from PBKDF2)
const ROUNDS = 600000;
const to64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
};
const from64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function keyFrom(password, salt, rounds) {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, raw,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function lock(text, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const box = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(password, salt, ROUNDS), new TextEncoder().encode(text));
  return { app: 'diario', v: 1, locked: true, rounds: ROUNDS, salt: to64(salt), iv: to64(iv), data: to64(new Uint8Array(box)) };
}
async function unlock(file, password) {
  const key = await keyFrom(password, from64(file.salt), file.rounds);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: from64(file.iv) }, key, from64(file.data)));
}

// ---------------------------------------------------------------- only known shapes get in
const str = (x) => (typeof x === 'string' ? x : '');
const num = (x, min, max) => (typeof x === 'number' && x >= min && x <= max ? x : null);
const list = (x) => (Array.isArray(x) ? x : []);
const words = (x) => list(x).filter((y) => typeof y === 'string');
const flags = (x, keys) => Object.fromEntries(keys.filter((k) => typeof x?.[k] === 'boolean').map((k) => [k, x[k]]));
const items = (x) => list(x).map((y) => ({ id: str(y?.id) || uid(), t: str(y?.t), ...flags(y, ['done']), ...(y?.from ? { from: str(y.from) } : {}) }));
const texts = (x, keys) => Object.fromEntries(keys.map((k) => [k, str(x?.[k])]));
const PAGE = {
  check: (c) => ({
    mood: Number.isInteger(c.mood) ? num(c.mood, 1, 5) : null, who: words(c.who), what: words(c.what), where: words(c.where), sleep: num(c.sleep, 0, 24), screen: num(c.screen, 0, 24),
  }),
  vomit: (v) => ({ ...texts(v, ['v', 'm', 'i', 't']), o: items(v.o) }),
  grat: (g) => ({ ...texts(g, ['next', 'better']), good: list(g.good).slice(0, 3).map((x) => texts(x, ['t', 'w'])) }),
  stoic: (s) => texts(s, ['a', 'b', 'c']),
  line: str,
  tasks: items,
  free: str,
};
const EXERCISE = {
  cbt: (d) => ({
    ...texts(d, ['what', 'thought', 'pro', 'con', 'fair']),
    feel: list(d?.feel).filter((f) => str(f?.e)).map((f) => ({ e: f.e, a: num(f.a, 0, 100), b: num(f.b, 0, 100) })),
  }),
  bps: (d) => texts(d, ['work', 'people', 'health', 'me']),
};
function clean(data) {
  return {
    days: list(data.days).filter((d) => isKey(d?.date)).map((d) => {
      const out = { date: d.date, ts: {} };
      for (const s of SECTIONS) {
        if (!num(d.ts?.[s], 1, Infinity)) continue;
        out[s] = d[s] == null ? null : PAGE[s](d[s]);
        out.ts[s] = d.ts[s];
      }
      return out;
    }),
    deep: list(data.deep).filter((x) => str(x?.id) && Object.hasOwn(EXERCISE, x.type) && isKey(x.date)).map((x) => ({
      id: x.id, type: x.type, date: x.date, ts: num(x.ts, 1, Infinity) || 1, ...flags(x, ['done', 'gone']), data: EXERCISE[x.type](x.data),
    })),
    tags: list(data.tags).filter((x) => str(x?.id) && GROUPS.some((g) => g.id === x.group)).map((x) => ({
      id: x.id, group: x.group, label: str(x.label).slice(0, 24), icon: str(x.icon) || 'tag', made: num(x.made, 0, Infinity) || 0, ts: num(x.ts, 1, Infinity) || 1, ...flags(x, ['gone']),
    })),
  };
}

// ---------------------------------------------------------------- the page to read
const CSS = `
:root{color-scheme:light dark}
body{margin:0;background:light-dark(#fff,#121212);color:light-dark(#1d1d1d,#f2f2f2);font:16px/1.55 system-ui,"Segoe UI",Roboto,sans-serif}
main{max-width:680px;margin:0 auto;padding:40px 20px 80px}
h1{font-size:28px;margin:0 0 4px}h2{font-size:21px;margin:56px 0 16px}h3{font-size:17px;margin:0;display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center}
p{margin:0}nav{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:20px}a{color:inherit}
article{border:1px solid light-dark(#e4e4e4,#303030);border-radius:14px;padding:16px 18px;margin:0 0 14px;break-inside:avoid}
.mood{font-size:13px;font-weight:600;padding:2px 11px;border-radius:99px;background:var(--c);color:#111}
.m1{--c:#df514a}.m2{--c:#ee8b47}.m3{--c:#f2c94c}.m4{--c:#9ccb5a}.m5{--c:#3da35d}
.line{font-size:18px;margin-top:6px}.soft,dt{color:light-dark(#5e5e5e,#ababab)}.soft{font-size:14.5px;margin-top:4px}
h4{font-size:15px;margin:16px 0 4px}dl{margin:0}dt{font-size:14px;margin-top:6px}dd{margin:0;white-space:pre-line;overflow-wrap:anywhere}`;

const wrap = (body, data) => `<!doctype html>
<html lang="${lang()}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>JournalMe</title>
<style>${CSS}</style>
</head>
<body>
${body.outerHTML}
<script type="application/json" id="${ID}">${data.replaceAll('<', '\\u003c')}</script>
</body>
</html>
`;

function reader() {
  const list = [...days.values()].filter(hasAny).sort((a, b) => (a.date < b.date ? -1 : 1));
  const months = [...new Set(list.map((d) => d.date.slice(0, 7)))];
  const extra = [...deep.values()].filter((x) => !x.gone).sort((a, b) => (a.date < b.date ? -1 : 1));
  const full = (k) => fmt(k, { day: 'numeric', month: 'long', year: 'numeric' });
  return h('main', null,
    h('h1', null, 'JournalMe'),
    list.length > 1 && h('p', { class: 'soft' }, t('fileSpan', list.length, full(list[0].date), full(list.at(-1).date))),
    h('nav', null, months.map((m) => h('a', { href: `#m${m}` }, monthName(`${m}-01`))), extra.length > 0 && h('a', { href: '#deep' }, t('deep'))),
    months.map((m) => [h('h2', { id: `m${m}` }, monthName(`${m}-01`)), list.filter((d) => d.date.startsWith(m)).map(readDay)]),
    extra.length > 0 && h('h2', { id: 'deep' }, t('deep')),
    extra.map((x) => readDeep(x, full(x.date))));
}

const block = (title, rows) => {
  const some = rows.filter(([, text]) => text?.trim());
  return some.length > 0 && [title && h('h4', null, title), h('dl', null, some.map(([name, text]) => [name && h('dt', null, name), h('dd', null, text.trim())]))];
};
const lines = (x, mark = () => '– ') => list(x).filter((y) => y.t.trim()).map((y) => mark(y) + y.t.trim()).join('\n');

function readDay({ date, check: c, vomit: v, grat: g, stoic: s, line, tasks, free }) {
  const facts = [
    c?.sleep != null && `${t('sleep')} ${hours(c.sleep)}`, c?.screen != null && `${t('screen')} ${hours(c.screen)}`,
    ...GROUPS.flatMap((x) => c?.[x.id] || []).map((id) => tagInfo(id)?.label),
  ].filter(Boolean);
  return h('article', null,
    h('h3', null, longDate(date), c?.mood && h('span', { class: `mood m${c.mood}` }, t(`mood${c.mood}`))),
    line?.trim() && h('p', { class: 'line' }, line.trim()),
    facts.length > 0 && h('p', { class: 'soft' }, facts.join(' · ')),
    v && block(t('p_vomit'), ['v', 'o', 'm', 'i', 't'].map((k) => [t(`v_${k}`), k === 'o' ? lines(v.o) : v[k]])),
    g && block(t('p_grat'), [
      [null, list(g.good).filter((x) => x.t.trim()).map((x) => `– ${x.t.trim()}${x.w?.trim() ? ` (${x.w.trim()})` : ''}`).join('\n')],
      [t('gratNext'), g.next], [t('gratBetter'), g.better]]),
    s && block(t('p_stoic'), ['a', 'b', 'c'].map((k) => [t(`stoic_${k}`), s[k]])),
    block(t('tasksH'), [[null, lines(tasks, (x) => (x.done ? '☑ ' : '☐ '))]]),
    block(t('p_free'), [[null, free]]));
}

function readDeep(x, when) {
  const d = x.data;
  return h('article', null, h('h3', null, `${t(x.type)}, ${when}`),
    x.type === 'cbt'
      ? block(null, [
        [t('c_what'), d.what], [t('c_thought'), d.thought],
        [t('c_feel'), d.feel.map((f) => `${feeling(f.e)} ${[f.a, f.b].map((n) => (n == null ? '–' : `${n}%`)).join(' → ')}`).join('\n')],
        [t('c_pro'), d.pro], [t('c_con'), d.con], [t('c_fair'), d.fair]])
      : block(null, ['work', 'people', 'health', 'me'].map((k) => [t(`b_${k}`), d[k]])));
}

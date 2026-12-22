// Everything lives in this browser's own database (IndexedDB). Nothing is sent anywhere.
//
// A day is { date, ts: {section: time}, check, vomit, grat, stoic, line, tasks, free }.
// Each section carries its own time of last change, so a phone and a computer
// can be merged section by section without one wiping out the other.

export const SECTIONS = ['check', 'vomit', 'grat', 'stoic', 'line', 'tasks', 'free'];

export const days = new Map();
export const deep = new Map();
export const tags = new Map();
export const settings = {
  lang: null, theme: 'auto', dayEnds: 4, stoic: true, remindAt: '21:30', lastBackup: 0, firstUse: 0, askAgain: 0,
};

export const bus = new EventTarget();
const tell = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));

let db = null;
let channel = null;
const STORES = { days: 'date', deep: 'id', tags: 'id', meta: 'k' };

const wait = (tx) => new Promise((ok, no) => {
  tx.oncomplete = () => ok();
  tx.onerror = () => no(tx.error);
  tx.onabort = () => no(tx.error);
});
const all = (name) => new Promise((ok, no) => {
  const r = db.transaction(name).objectStore(name).getAll();
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});

export async function open() {
  try {
    db = await new Promise((ok, no) => {
      const r = indexedDB.open('diario', 1);
      r.onupgradeneeded = () => {
        for (const [name, keyPath] of Object.entries(STORES)) r.result.createObjectStore(name, { keyPath });
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
    for (const d of await all('days')) days.set(d.date, d);
    for (const d of await all('deep')) deep.set(d.id, d);
    for (const d of await all('tags')) tags.set(d.id, d);
    for (const m of await all('meta')) if (m.k === 'settings') Object.assign(settings, m.v);
  } catch (e) {
    console.error(e);
    db = null;
    return false;
  }
  if (!settings.firstUse) saveSettings({ firstUse: Date.now() });

  // Two tabs open at once keep each other up to date.
  if ('BroadcastChannel' in self) {
    channel = new BroadcastChannel('diario');
    channel.onmessage = async ({ data }) => {
      if (data.reload) { location.reload(); return; }
      const tx = db.transaction(['days', 'deep']);
      for (const date of data.days) {
        const r = tx.objectStore('days').get(date);
        r.onsuccess = () => { if (r.result && !dirty.has(date)) days.set(date, r.result); };
      }
      for (const id of data.deep) {
        const r = tx.objectStore('deep').get(id);
        r.onsuccess = () => { if (r.result && !dirtyDeep.has(id)) deep.set(id, r.result); };
      }
      await wait(tx);
      tell('outside', data);
    };
  }
  addEventListener('visibilitychange', () => { if (document.hidden) leave(); });
  addEventListener('pagehide', leave);
  await pickUp();
  return true;
}

// Ask the browser not to clear the diary when space runs low.
export async function askToKeep() {
  try {
    return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- days

const blank = (date) => ({ date, ts: {} });
const dirty = new Map();
const dirtyDeep = new Set();
let timer = 0;
const soon = () => { clearTimeout(timer); timer = setTimeout(flush, 300); };

export function setSection(date, section, value) {
  const day = days.get(date) || blank(date);
  day[section] = value;
  day.ts[section] = Date.now();
  days.set(date, day);
  if (!dirty.has(date)) dirty.set(date, new Set());
  dirty.get(date).add(section);
  soon();
}

// The deeper exercises: { id, type, date, ts, data, done, gone }. A deleted one keeps its id and `gone`.
export function saveDeep(entry) {
  entry.ts = Date.now();
  deep.set(entry.id, entry);
  dirtyDeep.add(entry.id);
  soon();
}

// Emptying a day keeps the time of the change, so a merge doesn't bring it back.
export function clearDay(date) {
  const copy = structuredClone(days.get(date));
  SECTIONS.forEach((s) => setSection(date, s, null));
  return () => SECTIONS.forEach((s) => setSection(date, s, copy[s] ?? null));
}

export async function flush() {
  clearTimeout(timer);
  if (!dirty.size && !dirtyDeep.size) return;
  const work = [...dirty];
  const ids = [...dirtyDeep];
  dirty.clear();
  dirtyDeep.clear();
  try {
    if (!db) throw new Error('no database');
    const tx = db.transaction(['days', 'deep'], 'readwrite');
    const st = tx.objectStore('days');
    ids.forEach((id) => tx.objectStore('deep').put(structuredClone(deep.get(id))));
    for (const [date, sections] of work) {
      const mine = structuredClone(days.get(date));
      const r = st.get(date);
      r.onsuccess = () => {
        const rec = r.result || blank(date);
        for (const s of sections) {
          rec[s] = mine[s];
          rec.ts[s] = mine.ts[s];
        }
        st.put(rec);
      };
    }
    await wait(tx);
    localStorage.removeItem(ASIDE);
    channel?.postMessage({ days: work.map(([d]) => d), deep: ids });
    tell('saved');
  } catch (e) {
    console.error(e);
    for (const [date, sections] of work) {
      if (!dirty.has(date)) dirty.set(date, new Set());
      for (const s of sections) dirty.get(date).add(s);
    }
    ids.forEach((id) => dirtyDeep.add(id));
    tell('failed');
  }
}

// The page can be gone before the database has answered. Whatever isn't saved yet is therefore
// also put aside in localStorage, which is immediate, and picked up at the next start.
const ASIDE = `unsaved-${Math.random().toString(36).slice(2)}`;
function leave() {
  if (!dirty.size && !dirtyDeep.size) return;
  try {
    localStorage.setItem(ASIDE, JSON.stringify({
      days: [...dirty].map(([date, sections]) => {
        const day = days.get(date);
        const only = (from) => Object.fromEntries([...sections].map((s) => [s, from[s]]));
        return { date, ...only(day), ts: only(day.ts) };
      }),
      deep: [...dirtyDeep].map((id) => deep.get(id)),
      tags: [],
    }));
  } catch (e) { console.error(e); }
  flush();
}
const aside = () => Object.keys(localStorage).filter((k) => k.startsWith('unsaved-'));
async function pickUp() {
  for (const k of aside()) {
    try {
      await absorb(JSON.parse(localStorage.getItem(k)));
      localStorage.removeItem(k); // only once it is safely in the database
    } catch (e) { console.error(e); }
  }
}

const any = (v) => {
  if (typeof v === 'string') return v.trim() !== '';
  if (typeof v === 'number') return true;
  if (Array.isArray(v)) return v.some(any);
  if (v && typeof v === 'object') return Object.values(v).some(any);
  return false;
};
export function filled(day, section) {
  const v = day?.[section];
  if (section === 'tasks') return Array.isArray(v) && v.some((x) => any(x.t));
  return any(v);
}
export const hasAny = (day) => SECTIONS.some((s) => filled(day, s));
export const moodOf = (date) => days.get(date)?.check?.mood || null;

// ---------------------------------------------------------------- the rest

async function put(name, value) {
  try {
    if (!db) throw new Error('no database');
    const tx = db.transaction(name, 'readwrite');
    tx.objectStore(name).put(structuredClone(value));
    await wait(tx);
    channel?.postMessage({ reload: true });
    return true;
  } catch (e) {
    console.error(e);
    tell('failed');
    return false;
  }
}

export function saveSettings(patch) {
  Object.assign(settings, patch);
  return put('meta', { k: 'settings', v: { ...settings } });
}
export function saveTag(tag) {
  const rec = { ...tag, ts: Date.now() };
  tags.set(rec.id, rec);
  return put('tags', rec);
}

// ---------------------------------------------------------------- moving between devices

export const everything = () => ({ days: [...days.values()], deep: [...deep.values()], tags: [...tags.values()] });

// Writes a set of records ({ days, deep, tags }, each a Map of key to record, or to nothing to
// remove it) and returns the same set as it was before, which is also the way to undo it.
async function swap(changes) {
  const maps = Object.entries({ days, deep, tags });
  const before = {};
  const tx = db.transaction(['days', 'deep', 'tags'], 'readwrite');
  for (const [name, map] of maps) {
    before[name] = new Map();
    for (const [k, rec] of changes[name]) {
      before[name].set(k, map.get(k));
      if (rec) tx.objectStore(name).put(structuredClone(rec)); else tx.objectStore(name).delete(k);
    }
  }
  await wait(tx);
  for (const [name, map] of maps) for (const [k, rec] of changes[name]) if (rec) map.set(k, rec); else map.delete(k);
  if (Object.values(changes).some((c) => c.size)) channel?.postMessage({ reload: true });
  return before;
}

// Takes in a file from another device. For each page of each day the most recent version wins,
// so nothing newer written here is lost.
export async function absorb(from) {
  await flush();
  const changes = { days: new Map(), deep: new Map(), tags: new Map() };
  for (const theirs of from.days) {
    const mine = days.get(theirs.date);
    const newer = SECTIONS.filter((s) => (theirs.ts[s] || 0) > (mine?.ts[s] || 0));
    if (!newer.length) continue;
    const rec = mine ? structuredClone(mine) : blank(theirs.date);
    for (const s of newer) { rec[s] = theirs[s]; rec.ts[s] = theirs.ts[s]; }
    changes.days.set(rec.date, rec);
  }
  for (const [name, map] of [['deep', deep], ['tags', tags]]) {
    for (const theirs of from[name]) if (theirs.ts > (map.get(theirs.id)?.ts || 0)) changes[name].set(theirs.id, theirs);
  }
  const before = await swap(changes);
  return { days: changes.days.size, deep: changes.deep.size, tags: changes.tags.size, undo: () => swap(before) };
}

// Everything written on this device; language and appearance stay.
export async function wipeAll() {
  await flush();
  const none = (map) => new Map([...map.keys()].map((k) => [k, null]));
  await swap({ days: none(days), deep: none(deep), tags: none(tags) });
  aside().forEach((k) => localStorage.removeItem(k));
  await saveSettings({ lastBackup: 0, askAgain: 0, firstUse: Date.now() });
}

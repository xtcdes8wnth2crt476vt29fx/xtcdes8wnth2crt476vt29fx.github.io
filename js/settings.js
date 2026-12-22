// Settings: moving the diary between devices, language, appearance, the day's pages, tags.
import { h, segmented, sheet, toast, touch } from './ui.js';
import { icon } from './icons.js';
import { t, lang, locale } from './i18n.js';
import { settings, saveSettings, saveTag, absorb, wipeAll, days, tags, hasAny } from './store.js';
import { ownTags, tagInfo } from './tags.js';
import { todayKey } from './dates.js';
import { makeFile, readFile } from './backup.js';

const redraw = () => dispatchEvent(new Event('hashchange'));
const DAY = 864e5;

export function settingsView({ applyTheme, install }) {
  const set = (patch) => saveSettings(patch).then(redraw);
  const card = (title, ...kids) => h('section', { class: 'card set' }, title && h('h2', null, title), ...kids);
  const field = (name, control) => h('div', { class: 'field' }, h('span', null, name), control);

  const mine = ownTags();
  return {
    header: [h('div', { class: 'bar' }, h('span'), h('h1', { class: 'date' }, t('settings')), h('span'))],
    body: h('div', { class: 'stack' },
      card(t('devices'),
        h('p', { class: 'muted small' }, t('devicesNote')),
        h('div', { class: 'pair' },
          h('button', { type: 'button', class: 'btn main', onclick: saveCopy }, icon('save', 20), t('saveCopy')),
          h('button', { type: 'button', class: 'btn', onclick: bringIn }, icon('load', 20), t('bringIn'))),
        h('p', { class: 'muted small' }, t('lastCopy', settings.lastBackup ? ago(settings.lastBackup) : t('never')))),
      install && card(t('installH'),
        h('p', { class: 'muted small' }, t('installNote')),
        h('button', { type: 'button', class: 'btn main', onclick: install }, t('installGo'))),
      card(t('look'),
        field(t('language'), segmented('lang', t('language'), [['it', 'Italiano'], ['en', 'English']], lang(), (x) => set({ lang: x }))),
        field(t('theme'), segmented('theme', t('theme'), ['auto', 'light', 'dark'].map((x) => [x, t(x)]), settings.theme,
          (x) => { saveSettings({ theme: x }); applyTheme(); }))),
      card(t('yourDay'),
        h('label', { class: 'switch' },
          h('span', null, t('stoicOn'), h('span', { class: 'q' }, t('stoicOnNote'))),
          h('input', { type: 'checkbox', role: 'switch', checked: settings.stoic, onchange: (e) => saveSettings({ stoic: e.target.checked }) }), h('i')),
        h('label', { class: 'switch' },
          h('span', null, t('dayEnds'), h('span', { class: 'q' }, t('dayEndsNote'))),
          h('select', { onchange: (e) => saveSettings({ dayEnds: Number(e.target.value) }) },
            [0, 1, 2, 3, 4, 5, 6].map((n) => h('option', { value: String(n), selected: n === settings.dayEnds }, n ? `${n}:00` : t('midnight')))))),
      card(t('reminder'), h('p', { class: 'muted small' }, t('reminderNote')), reminder()),
      mine.length > 0 && card(t('yourTags'),
        h('p', { class: 'muted small' }, t('yourTagsNote')),
        h('div', { class: 'chips' }, mine.map((id) => {
          const x = tagInfo(id);
          return h('button', { type: 'button', class: 'chip', 'aria-label': `${t('wipe')}: ${x.label}`, onclick: () => dropTag(id) }, icon(x.icon, 20), x.label, icon('close', 15));
        }))),
      h('button', { type: 'button', class: 'link wipe', onclick: eraseAll }, t('eraseAll'))),
    title: t('settings'),
  };
}

// A web app without a server can't wake itself up, so the calendar does it. The link opens a
// daily event ready to save; only the app's name and the time are in it.
function reminder() {
  const link = h('a', { class: 'btn', target: '_blank', rel: 'noopener noreferrer' }, t('reminderGo'));
  const set = (at) => {
    const day = todayKey().replaceAll('-', '');
    const [hh, mm] = at.split(':');
    link.href = `https://calendar.google.com/calendar/render?${new URLSearchParams({
      action: 'TEMPLATE', text: 'JournalMe', recur: 'RRULE:FREQ=DAILY',
      dates: `${day}T${hh}${mm}00/${day}T${hh}${mm}00`, ctz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    })}`;
  };
  set(settings.remindAt);
  return h('div', { class: 'pair' },
    h('input', {
      type: 'time', 'aria-label': t('reminderAt'), value: settings.remindAt,
      onchange: (e) => { if (e.target.value) { saveSettings({ remindAt: e.target.value }); set(e.target.value); } },
    }), link);
}

const ago = (when) => {
  const n = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(when).setHours(0, 0, 0, 0)) / DAY);
  return new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }).format(-n, 'day');
};

function dropTag(id) {
  saveTag({ ...tags.get(id), gone: true });
  redraw();
  toast(t('tagGone'), { label: t('undo'), run: () => { saveTag({ ...tags.get(id), gone: false }); redraw(); } });
}

// ---------------------------------------------------------------- saving a copy
export function saveCopy() {
  return sheet(t('saveCopy'), (close) => {
    const password = h('input', { type: 'text', id: 'pw', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: t('passwordNone') });
    const problem = h('p', { class: 'problem', role: 'alert', hidden: true });
    const buttons = [];
    let ready = null; // [password, file] already made
    const make = async () => {
      if (ready?.[0] !== password.value) ready = [password.value, await makeFile(password.value)];
      return ready[1];
    };
    const run = (work) => async () => {
      buttons.forEach((b) => { b.disabled = true; });
      problem.hidden = true;
      try {
        if (await work(await make())) {
          await saveSettings({ lastBackup: Date.now(), askAgain: 0 });
          close();
          redraw();
          toast(t('copySaved'));
        }
      } catch (e) {
        console.error(e);
        problem.textContent = t('copyFailed');
        problem.hidden = false;
      }
      buttons.forEach((b) => { b.disabled = false; });
    };
    const share = async (file) => {
      try {
        await navigator.share({ files: [file], title: file.name });
        return true;
      } catch (e) {
        if (e.name === 'AbortError') return false;
        // Took too long since the tap: the file is ready now, so the next tap shares at once.
        if (e.name === 'NotAllowedError') { problem.textContent = t('tapAgain'); problem.hidden = false; return false; }
        throw e;
      }
    };
    const download = (file) => {
      const url = URL.createObjectURL(file);
      h('a', { href: url, download: file.name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      return true;
    };
    const shares = navigator.canShare?.({ files: [new File(['x'], 'x.html', { type: 'text/html' })] });
    const button = (main, name, pic, work) => h('button', { type: 'button', class: `btn ${main ? 'main' : ''}`, onclick: run(work) }, icon(pic, 20), name);
    const phone = touch && shares; // on a phone sending is the usual way, on a computer saving is
    if (shares) buttons.push(button(phone, t('share'), 'share', share));
    buttons.push(button(!phone, t(touch ? 'keepHere' : 'download'), 'save', download));
    if (!phone) buttons.reverse();
    return h('div', { class: 'stack' },
      h('label', { class: 'field' }, h('span', null, t('passwordOpt')), password),
      h('p', { class: 'muted small' }, t('passwordNote')),
      problem,
      h('div', { class: 'pair' }, buttons));
  });
}

// ---------------------------------------------------------------- bringing one in
function bringIn() {
  const input = h('input', {
    type: 'file', accept: touch ? null : '.html,.htm', // Android greys out files whose type it can't tell
    onchange: async () => {
      const file = input.files[0];
      if (!file) return;
      let data;
      try {
        data = await readFile(file, askPassword);
      } catch (e) {
        console.error(e);
        toast(t('notDiary'));
        return;
      }
      if (!data) return;
      try {
        const done = await absorb(data);
        const n = done.days + done.deep + done.tags;
        redraw();
        if (!n) { toast(t('nothingNew')); return; }
        toast(done.days === 1 ? t('oneDayIn') : t('daysIn', done.days), {
          label: t('undo'), run: async () => { await done.undo(); redraw(); },
        });
      } catch (e) {
        console.error(e);
        toast(t('saveFailed'));
      }
    },
  });
  input.click();
}

const askPassword = (open) => sheet(t('passwordAsk'), (close) => {
  const input = h('input', { type: 'text', id: 'pw-in', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'done' });
  const wrong = h('p', { class: 'problem', role: 'alert', hidden: true }, t('passwordWrong'));
  const ok = h('button', { type: 'submit', class: 'btn main' }, t('openIt'));
  setTimeout(() => input.focus(), 60);
  return h('form', {
    class: 'stack',
    onsubmit: async (e) => {
      e.preventDefault();
      ok.disabled = true;
      wrong.hidden = true;
      try { close(await open(input.value)); } catch { wrong.hidden = false; }
      ok.disabled = false;
    },
  }, h('label', { class: 'field' }, h('span', null, t('passwordFor')), input), wrong,
  h('div', { class: 'row end' }, h('button', { type: 'button', class: 'btn', onclick: () => close() }, t('cancel')), ok));
});

// ---------------------------------------------------------------- reminder and erasing
const written = () => [...days.values()].filter(hasAny).length;

// A gentle card, once two weeks have gone by without a copy.
export function copyReminder() {
  const since = Math.max(settings.lastBackup, settings.firstUse, settings.askAgain);
  if (Date.now() - since < 14 * DAY || written() < 5) return null;
  const el = h('section', { class: 'card remind' },
    h('p', null, settings.lastBackup ? t('remindOld', ago(settings.lastBackup)) : t('remindNever')),
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn main', onclick: saveCopy }, t('saveCopy')),
      h('button', { type: 'button', class: 'btn', onclick: () => { saveSettings({ askAgain: Date.now() - 7 * DAY }); el.remove(); } }, t('later'))));
  return el;
}

async function eraseAll() {
  const word = t('eraseWord');
  const sure = await sheet(t('eraseAllQ'), (close) => {
    const ok = h('button', { type: 'submit', class: 'btn main', disabled: true }, t('eraseAll'));
    const input = h('input', { type: 'text', id: 'erase', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', oninput: () => { ok.disabled = input.value.trim().toLowerCase() !== word; } });
    return h('form', { class: 'stack', onsubmit: (e) => { e.preventDefault(); close(!ok.disabled); } },
      h('p', { class: 'muted' }, t('eraseAllText', written())),
      h('label', { class: 'field' }, h('span', null, t('eraseType', word)), input),
      h('div', { class: 'row end' }, h('button', { type: 'button', class: 'btn', onclick: () => close() }, t('cancel')), ok));
  });
  if (!sure) return;
  await wipeAll();
  redraw();
  toast(t('erasedAll'));
}

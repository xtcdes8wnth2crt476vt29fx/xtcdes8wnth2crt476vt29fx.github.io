// Page 1: the daily check. Mood, tags, sleep, screen time.
import { h, slider, sheet, uid } from './ui.js';
import { icon, face } from './icons.js';
import { t, pick } from './i18n.js';
import { GROUPS, tagInfo, allTags, suggested } from './tags.js';
import { saveTag } from './store.js';
import { planCard } from './write.js';

const NEW_TAG_ICONS = ['tag', 'star', 'heart', 'friends', 'chat', 'sun', 'leaf', 'paw', 'run', 'bike', 'dumbbell', 'lotus',
  'music', 'brush', 'camera', 'book', 'code', 'briefcase', 'coin', 'pot', 'cup', 'glass', 'plane', 'mountain', 'waves', 'home', 'cross', 'bolt'];

export function checkPage({ date, value, save, touch }) {
  const v = { mood: null, who: [], what: [], where: [], sleep: null, screen: null, ...value };
  const put = (patch) => { Object.assign(v, patch); save({ ...v }); };

  return h('div', { class: 'stack' },
    planCard({ date, touch }),
    moodRow(v, put),
    GROUPS.map((g) => tagCard(g, v, put)),
    slider({ id: 'sleep', title: t('sleepQ'), max: 12, marks: [0, 3, 6, 9, 12], start: 7, value: v.sleep, set: (x) => put({ sleep: x }) }),
    slider({ id: 'screen', title: t('screenQ'), max: 16, marks: [0, 4, 8, 12, 16], start: 4, value: v.screen, set: (x) => put({ screen: x }) }));
}

function moodRow(v, put) {
  return h('section', { class: 'hero' },
    h('h1', { id: 'mood-q' }, t('moodQ')),
    h('div', { class: 'moods', role: 'radiogroup', 'aria-labelledby': 'mood-q' },
      [1, 2, 3, 4, 5].map((m) => h('label', { class: 'mood' },
        h('input', {
          type: 'radio', name: 'mood', value: String(m), checked: v.mood === m,
          onclick: (e) => {
            // A second tap takes the answer back.
            if (v.mood === m) { e.target.checked = false; put({ mood: null }); } else put({ mood: m });
          },
        }),
        face(m),
        h('span', null, t(`mood${m}`))))));
}

function tagCard(g, v, put) {
  let open = false;
  const chips = h('div', { class: 'chips' });
  const more = h('button', {
    type: 'button', class: 'link', 'aria-expanded': 'false',
    onclick: () => { open = !open; draw(); },
  });

  const chip = (id) => {
    const info = tagInfo(id);
    if (!info) return null;
    return h('button', {
      type: 'button', class: 'chip', 'aria-pressed': String(v[g.id].includes(id)),
      onclick: (e) => {
        const on = !v[g.id].includes(id);
        put({ [g.id]: on ? [...v[g.id], id] : v[g.id].filter((x) => x !== id) });
        e.currentTarget.setAttribute('aria-pressed', String(on));
      },
    }, icon(info.icon, 20), info.label);
  };

  const make = h('button', {
    type: 'button', class: 'chip new',
    onclick: async () => {
      const id = await newTag(g);
      if (!id) return;
      if (!v[g.id].includes(id)) put({ [g.id]: [...v[g.id], id] });
      draw();
    },
  }, icon('plus', 20), t('create'));

  function draw() {
    chips.replaceChildren(make, ...(open ? allTags(g) : suggested(g, v[g.id])).map(chip).filter(Boolean));
    more.textContent = open ? t('less') : t('more');
    more.setAttribute('aria-expanded', String(open));
  }
  draw();

  return h('section', { class: 'card' },
    h('h2', null, pick(g.q)),
    h('p', { class: 'sub' }, t('suggested')),
    chips, more);
}

// "+ Create": a name, an icon, done. A name that already exists is simply selected.
function newTag(g) {
  return sheet(t('newTag'), (close) => {
    let chosen = 'tag';
    const name = h('input', {
      type: 'text', id: 'tag-name', maxlength: 24, placeholder: t('tagEx'), autocomplete: 'off', enterkeyhint: 'done',
      oninput: () => { ok.disabled = !name.value.trim(); },
    });
    const ok = h('button', { type: 'submit', class: 'btn main', disabled: true }, t('create'));
    const submit = (e) => {
      e.preventDefault();
      const label = name.value.trim();
      if (!label) return;
      const same = allTags(g).find((id) => tagInfo(id)?.label.toLowerCase() === label.toLowerCase());
      if (same) { close(same); return; }
      const id = `my-${uid()}`;
      saveTag({ id, group: g.id, label, icon: chosen, made: Date.now() });
      close(id);
    };
    setTimeout(() => name.focus(), 60);
    return h('form', { class: 'stack', onsubmit: submit },
      h('label', { class: 'field' }, h('span', null, t('tagName')), name),
      h('fieldset', { class: 'icons' },
        h('legend', null, t('tagIcon')),
        NEW_TAG_ICONS.map((n) => h('label', null,
          h('input', { type: 'radio', name: 'tag-icon', value: n, 'aria-label': n, checked: n === chosen, onchange: () => { chosen = n; } }),
          icon(n, 22)))),
      h('div', { class: 'row end' },
        h('button', { type: 'button', class: 'btn', onclick: () => close() }, t('cancel')), ok));
  });
}

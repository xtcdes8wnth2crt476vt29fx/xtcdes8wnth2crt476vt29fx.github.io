// Small DOM helpers. Text always goes in as text nodes, never as HTML.
import { icon } from './icons.js';
import { t, hours } from './i18n.js';

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'vars') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k === 'data') Object.assign(el.dataset, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((x) => x != null && x !== false && x !== ''));
  return el;
}

export const $ = (sel, root = document) => root.querySelector(sel);

// A growing text box. `field-sizing` does it in recent browsers, this covers the rest.
// No red underlines on computers: a diary is often written in more than one language.
const grows = CSS.supports('field-sizing', 'content');
export const touch = matchMedia('(pointer: coarse)').matches;
export function area(props) {
  const el = h('textarea', { rows: 1, ...props });
  if (!touch) el.spellcheck = false;
  if (!grows) {
    const fit = () => {
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight + 2}px`;
    };
    el.addEventListener('input', fit);
    requestAnimationFrame(fit);
  }
  return el;
}

// A slider card. Until it is touched it holds no value, so a skipped question stays skipped.
// `was` marks an earlier answer on the track.
export function slider({ id, title, max, step = 0.5, marks, start, text = hours, value, was, set }) {
  let now = value ?? null;
  const out = h('output', { for: `s-${id}` });
  const pick = (x) => { now = x; set(x); show(); };
  const input = h('input', {
    type: 'range', id: `s-${id}`, min: '0', max: String(max), step: String(step), value: String(now ?? start), 'aria-label': title,
    oninput: () => pick(Number(input.value)),
    // Tapping the handle without moving it also counts as an answer.
    onclick: () => { if (now == null) pick(Number(input.value)); },
  });
  const clear = h('button', {
    type: 'button', class: 'clear', 'aria-label': `${t('clear')}: ${title}`, onclick: () => pick(null),
  }, icon('close', 16));
  const card = h('section', { class: 'card slider' },
    h('div', { class: 'row' }, h('h2', null, title), out, clear),
    h('div', { class: 'track' }, was != null && h('i', { class: 'was', vars: { '--w': String(was / max) } }), input),
    h('div', { class: 'marks', 'aria-hidden': 'true' }, marks.map((m) => h('span', null, String(m)))));
  function show() {
    card.classList.toggle('unset', now == null);
    out.textContent = now == null ? t('slide') : text(now);
    input.setAttribute('aria-valuetext', now == null ? '–' : text(now));
    input.style.setProperty('--p', `${(Number(input.value) / max) * 100}%`);
    clear.hidden = now == null;
  }
  show();
  return card;
}

let toastTimer;
export function toast(text, action) {
  const box = $('#toast');
  box.replaceChildren(h('span', null, text));
  if (action) {
    box.append(h('button', {
      type: 'button',
      onclick: () => { hideToast(); action.run(); },
    }, action.label));
  }
  box.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, action ? 9000 : 2600);
}
export function hideToast() {
  $('#toast').classList.remove('on');
}

// A bottom sheet on phones, a centred window on computers. Resolves with what `close` is given.
export function sheet(title, build) {
  return new Promise((resolve) => {
    let result = null;
    const dlg = h('dialog', { class: 'sheet', 'aria-label': title });
    const close = (value = null) => { result = value; dlg.close(); };
    dlg.append(h('div', { class: 'sheet-in' },
      // Focus starts on the title, so a phone doesn't open its keyboard for an optional field.
      h('h2', { tabindex: '-1', autofocus: true }, title), build(close)));
    dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
    dlg.addEventListener('close', () => { dlg.remove(); resolve(result); });
    document.body.append(dlg);
    dlg.showModal();
  });
}

// "Yes / no" question in the app's own style.
export function confirmSheet(title, text, yes, no) {
  return sheet(title, (close) => h('div', { class: 'stack' },
    h('p', { class: 'muted' }, text),
    h('div', { class: 'row end' },
      h('button', { type: 'button', class: 'btn', onclick: () => close(false) }, no),
      h('button', { type: 'button', class: 'btn main', onclick: () => close(true) }, yes))));
}

// One-of-several switch (language, theme, week or month).
export function segmented(name, label, options, value, onpick) {
  return h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label },
    options.map(([id, text]) => h('label', null,
      h('input', {
        type: 'radio', name, value: id, checked: id === value, onchange: () => onpick(id),
      }),
      h('span', null, text))));
}

export const pad = (n) => String(n).padStart(2, '0');
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

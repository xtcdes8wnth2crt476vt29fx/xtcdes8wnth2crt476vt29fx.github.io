// The line plot: mood on top (1 to 5), sleep and screen time below (hours), over the same days.
// Two joined strips rather than one plot with two scales, where lines would seem to
// follow each other only because of how the scales were lined up.
import { h } from './ui.js';
import { faceMarkup } from './icons.js';
import { t, hours, locale } from './i18n.js';

const LEFT = 38;
const RIGHT = 10;
const INSET = 8;
const MOOD_H = 112;
const HOURS_H = 128;
const PAD = 10;

function s(tag, attrs, ...kids) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null) el.setAttribute(k, v);
  el.append(...kids.flat().filter(Boolean));
  return el;
}

const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);
export const average = (points, k) => mean(points.map((p) => p[k]).filter((x) => x != null));
export const oneDecimal = (n) => new Intl.NumberFormat(locale(), { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(n);

const SERIES = {
  mood: { cls: 'l-mood', text: (v) => (Number.isInteger(v) ? t(`mood${v}`) : t('of5', oneDecimal(v))) },
  sleep: { cls: 'l-sleep', text: hours },
  screen: { cls: 'l-screen', text: hours },
};

// points: [{ name, tick, mood, sleep, screen }]; tick is the label under the axis, or ''
export function trendPlot({ points, dots }) {
  const n = points.length;
  const top = Math.max(8, ...points.flatMap((p) => [p.sleep ?? 0, p.screen ?? 0]));
  const maxH = Math.ceil(top / 4) * 4;
  let W = 0;
  let at = null;

  const upper = s('svg', { class: 'strip', height: MOOD_H + PAD * 2, 'aria-hidden': 'true' });
  const lower = s('svg', { class: 'strip', height: HOURS_H + PAD * 2 + 22, 'aria-hidden': 'true' });
  const tip = h('div', { class: 'tip', role: 'status', hidden: true });

  const x = (i) => (n === 1 ? (LEFT + W - RIGHT) / 2 : LEFT + INSET + (i * (W - LEFT - RIGHT - INSET * 2)) / (n - 1));
  const yMood = (v) => PAD + ((5 - v) / 4) * MOOD_H;
  const yHours = (v) => PAD + (1 - v / maxH) * HOURS_H;

  // Real days joined by a full line; a thin pale one crosses days with no data.
  function line(k, y) {
    const known = points.map((p, i) => [i, p[k]]).filter(([, v]) => v != null);
    let solid = '';
    let thin = '';
    known.forEach(([i, v], j) => {
      const xy = `${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
      const prev = known[j - 1];
      if (prev && prev[0] === i - 1) solid += `L${xy}`;
      else {
        if (prev) thin += `M${x(prev[0]).toFixed(1)} ${y(prev[1]).toFixed(1)}L${xy}`;
        solid += `M${xy}`;
      }
    });
    const alone = known.filter(([i], j) => dots || (known[j - 1]?.[0] !== i - 1 && known[j + 1]?.[0] !== i + 1));
    return s('g', { class: `line ${SERIES[k].cls}` },
      s('path', { class: 'thin', d: thin }), s('path', { d: solid }),
      alone.map(([i, v]) => s('circle', { cx: x(i), cy: y(v), r: 4 })));
  }

  const rule = (y) => s('line', { class: 'rule', x1: LEFT, x2: W - RIGHT, y1: y, y2: y });

  function draw() {
    for (const svg of [upper, lower]) svg.setAttribute('width', W);
    upper.replaceChildren(
      ...[1, 2, 3, 4, 5].flatMap((m) => {
        const f = s('svg', { class: `m${m}`, x: 6, y: yMood(m) - 10, width: 20, height: 20, viewBox: '0 0 48 48' });
        f.innerHTML = faceMarkup(m);
        return [rule(yMood(m)), f];
      }),
      line('mood', yMood), s('g', { class: 'here' }));
    const steps = [];
    for (let v = 0; v <= maxH; v += 4) steps.push(v);
    lower.replaceChildren(
      ...steps.flatMap((v) => [rule(yHours(v)), s('text', { x: LEFT - 9, y: yHours(v) + 4.5, 'text-anchor': 'end' }, `${v}h`)]),
      ...points.map((p, i) => (p.tick ? s('text', { x: x(i), y: HOURS_H + PAD * 2 + 15, 'text-anchor': 'middle' }, p.tick) : null)).filter(Boolean),
      line('screen', yHours), line('sleep', yHours), s('g', { class: 'here' }));
    mark();
  }

  // One vertical line and one readout for all three values of the nearest day.
  function mark() {
    const [a, b] = [upper.querySelector('.here'), lower.querySelector('.here')];
    a?.replaceChildren();
    b?.replaceChildren();
    tip.hidden = at == null;
    if (at == null) return;
    const p = points[at];
    a.append(s('line', { x1: x(at), x2: x(at), y1: PAD, y2: MOOD_H + PAD * 2 }));
    b.append(s('line', { x1: x(at), x2: x(at), y1: 0, y2: HOURS_H + PAD }));
    if (p.mood != null) a.append(s('circle', { class: 'l-mood', cx: x(at), cy: yMood(p.mood), r: 5 }));
    for (const k of ['screen', 'sleep']) if (p[k] != null) b.append(s('circle', { class: SERIES[k].cls, cx: x(at), cy: yHours(p[k]), r: 5 }));
    const rows = Object.entries(SERIES).map(([k, d]) => h('div', { class: 'tip-row' },
      h('i', { class: `dash ${d.cls}` }), h('b', null, p[k] == null ? '–' : d.text(p[k])), h('span', null, t(k).toLowerCase())));
    tip.replaceChildren(h('div', { class: 'tip-day' }, p.name), ...rows);
    // Beside the line, on the side with more room, so it never hides the day it describes.
    const left = x(at) < W / 2 ? x(at) + 12 : x(at) - 12 - tip.offsetWidth;
    tip.style.setProperty('left', `${Math.min(W - tip.offsetWidth, Math.max(0, left))}px`);
  }
  const show = (i) => { at = i; mark(); };

  const legend = (keys) => h('div', { class: 'keys' }, keys.map((k) => {
    const avg = average(points, k);
    const text = avg == null ? '–' : k === 'mood' ? t('of5', oneDecimal(avg)) : hours(Math.round(avg * 12) / 12);
    return h('span', { class: 'key' }, h('i', { class: `dash ${SERIES[k].cls}` }), h('b', null, t(k)), h('span', { class: 'muted' }, t('avg', text)));
  }));

  const box = h('div', {
    class: 'plot noswipe', tabindex: '0', role: 'group', 'aria-label': t('trendHelp'),
    onpointermove: (e) => near(e), onpointerdown: (e) => near(e),
    onpointerleave: (e) => { if (e.pointerType === 'mouse') show(null); },
    onblur: () => show(null),
    onkeydown: (e) => {
      const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!by) return;
      e.preventDefault();
      show(Math.min(n - 1, Math.max(0, at == null ? (by > 0 ? 0 : n - 1) : at + by)));
    },
  }, legend(['mood']), upper, legend(['sleep', 'screen']), lower, tip);
  function near(e) {
    const px = e.clientX - box.getBoundingClientRect().left;
    const step = n === 1 ? 1 : x(1) - x(0);
    show(Math.min(n - 1, Math.max(0, Math.round((px - x(0)) / step))));
  }

  new ResizeObserver(() => {
    if (box.clientWidth && box.clientWidth !== W) { W = box.clientWidth; draw(); }
  }).observe(box);
  return box;
}

// The same values as a plain table, for screen readers and for copying.
export function trendTable(points, firstCol) {
  const cell = (k, v) => (v == null ? '–' : k === 'mood' ? oneDecimal(v) : hours(v));
  return h('details', { class: 'nums' },
    h('summary', null, t('numbers')),
    h('table', null,
      h('thead', null, h('tr', null, [firstCol, t('mood'), t('sleep'), t('screen')].map((x) => h('th', { scope: 'col' }, x)))),
      h('tbody', null, points.filter((p) => p.mood != null || p.sleep != null || p.screen != null).map((p) => h('tr', null,
        h('th', { scope: 'row' }, p.name),
        ['mood', 'sleep', 'screen'].map((k) => h('td', null, cell(k, p[k]))))))));
}

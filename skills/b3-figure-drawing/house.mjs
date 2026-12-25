/**
 * house — the look b3-figure-drawing and b3-chart-drawing share.
 *
 * Palette, type, the page frame (label, title, subtitle, legend row, body,
 * notes and source) and the small text helpers. Both skills ship a copy of this
 * file, byte for byte; `cmp skills/b3-figure-drawing/house.mjs
 * skills/b3-chart-drawing/house.mjs` is the check. Change one, copy it to the
 * other, redraw both sets.
 *
 * ## Palette
 *
 * One blue ramp, navy to pale, plus a cyan family and two greys. Two names for
 * the same blues, because the two libraries ask different questions:
 *
 *   chart tones   b1…b5 blue, c1…c3 cyan, g1 g2 grey   → --b1 (fill), --b1-t (text on it)
 *   figure tones  ink mid pale open hatch               → --ink-f fill, -s stroke, -t text, -u small text
 *
 * `ink` is b1, `mid` is b4, `pale` is a step lighter than b5, `open` and
 * `hatch` are the page with a b2 outline. Every value has a dark twin in a
 * `prefers-color-scheme` block; the ramp flips so "darkest" still means "most
 * contrast with the page".
 *
 * ## Type
 *
 * Serif for the title only. Everything else, labels and numbers, is sans: small
 * numbers read better without serifs.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const SERIF = "Georgia, 'Times New Roman', 'DejaVu Serif', serif";
export const SANS = "'Helvetica Neue', Helvetica, Arial, 'DejaVu Sans', sans-serif";

export const CHART_TONES = ['b1', 'b2', 'b3', 'b4', 'b5', 'c1', 'c2', 'c3', 'g1', 'g2'];
export const FIGURE_TONES = ['ink', 'mid', 'pale', 'open', 'hatch'];

const BASE = ['bg', 'tx', 'mu', 'fa', 'rule', 'grid', 'track', 'ar', 'hl'];

const LIGHT = {
  bg: '#FFFFFF', tx: '#16181C', mu: '#5A5F66', fa: '#8A9099', rule: '#C9CDD2', grid: '#ECEEF1',
  track: '#EDEFF2', ar: '#5A5F66', hl: '#1F4E9C',
  // [fill, text on that fill]
  b1: ['#0B2A5B', '#FFFFFF'], b2: ['#1F4E9C', '#FFFFFF'], b3: ['#3F7FD6', '#FFFFFF'],
  b4: ['#86B2EC', '#0F1A2E'], b5: ['#C7DCF7', '#0F1A2E'],
  c1: ['#0A7FA6', '#FFFFFF'], c2: ['#2BB3DE', '#0F1A2E'], c3: ['#A4DEF1', '#0F1A2E'],
  g1: ['#E3E5E8', '#16181C'], g2: ['#6E7278', '#FFFFFF'],
  // [fill, stroke, text on the fill, small text on the fill]
  ink:   ['#0B2A5B', '#0B2A5B', '#FFFFFF', '#C7DCF7'],
  mid:   ['#86B2EC', '#1F4E9C', '#0F1A2E', '#2A3B57'],
  pale:  ['#E4EEFB', '#1F4E9C', '#0F1A2E', '#2A3B57'],
  open:  ['#FFFFFF', '#1F4E9C', '#16181C', '#5A5F66'],
  hatch: ['#FFFFFF', '#1F4E9C', '#16181C', '#5A5F66'],
};

const DARK = {
  bg: '#14161A', tx: '#E8EAED', mu: '#A8ACB1', fa: '#7F858C', rule: '#3E4248', grid: '#24272B',
  track: '#23262A', ar: '#8A8F94', hl: '#9FC0F1',
  b1: ['#DCE8FB', '#0E1116'], b2: ['#9FC0F1', '#0E1116'], b3: ['#5D93E3', '#0E1116'],
  b4: ['#33609F', '#F0F3F8'], b5: ['#1F3A63', '#F0F3F8'],
  c1: ['#8EE0F7', '#0E1116'], c2: ['#33B5DE', '#0E1116'], c3: ['#1A5E77', '#F0F3F8'],
  g1: ['#34373C', '#E8EAED'], g2: ['#9AA0A8', '#0E1116'],
  ink:   ['#DCE8FB', '#DCE8FB', '#0E1116', '#33609F'],
  mid:   ['#33609F', '#9FC0F1', '#F0F3F8', '#C7D6EE'],
  pale:  ['#1A2A44', '#9FC0F1', '#F0F3F8', '#B0BED3'],
  open:  ['#14161A', '#9FC0F1', '#F0F3F8', '#A8ACB1'],
  hatch: ['#14161A', '#9FC0F1', '#F0F3F8', '#A8ACB1'],
};

function vars(p) {
  const out = BASE.map((k) => `--${k}:${p[k]}`);
  for (const k of CHART_TONES) out.push(`--${k}:${p[k][0]}`, `--${k}-t:${p[k][1]}`);
  for (const k of FIGURE_TONES) {
    const [f, s, t, u] = p[k];
    out.push(`--${k}-f:${f}`, `--${k}-s:${s}`, `--${k}-t:${t}`, `--${k}-u:${u}`);
  }
  return out.join(';');
}

const STYLE = `<style>svg{${vars(LIGHT)}}@media (prefers-color-scheme:dark){svg{${vars(DARK)}}}</style>`;

const DEFS =
  `<defs>` +
  `<marker id='ah' viewBox='0 0 10 10' refX='8' refY='5' markerWidth='7' markerHeight='7' ` +
  `orient='auto-start-reverse'><path d='M0,0 L10,5 L0,10 z' fill='var(--ar)'/></marker>` +
  `<pattern id='hx' patternUnits='userSpaceOnUse' width='7' height='7' patternTransform='rotate(45)'>` +
  `<rect width='7' height='7' fill='var(--bg)'/>` +
  `<line x1='0' y1='0' x2='0' y2='7' stroke='var(--hl)' stroke-width='1.5'/>` +
  `</pattern>` +
  `</defs>`;

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const r = (n) => Math.round(n * 10) / 10;

/** Vietnamese number: decimal comma, no trailing `.0`. */
export function vnum(n, digits) {
  const d = digits ?? (Number.isInteger(n) ? 0 : String(n).split('.')[1]?.length ?? 1);
  return n.toFixed(Math.min(d, 4)).replace('.', ',');
}

/** Split a string into lines of at most `max` characters. */
export function wrap(s, max) {
  const lines = [];
  let cur = '';
  // A slash is a break point too ("Personal/individual"), and it stays on the line it ends.
  const words = String(s).split(/\s+/).flatMap((w) => w.split(/(?<=\/)/).map((p, i, a) => (i < a.length - 1 ? p + '\u0000' : p)));
  for (const w of words) {
    if (!w) continue;
    const glue = cur.endsWith('\u0000') ? '' : ' ';
    if (cur && (cur + glue + w).replace(/\u0000/g, '').length > max) {
      lines.push(cur);
      cur = w;
    } else cur = cur ? cur + glue + w : w;
  }
  if (cur) lines.push(cur);
  return lines.length ? lines.map((l) => l.replace(/\u0000/g, '')) : [''];
}

/**
 * A caller's number, finite and clamped, else `dflt`. Anything that lands in an
 * SVG attribute goes through this or `r()`, so only digits reach the markup.
 */
export const num = (v, dflt, lo = -Infinity, hi = Infinity) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};

/**
 * Axis values from `min` to `max` by `step`. Throws on a step that would loop
 * forever (0, negative, NaN) or draw more than `limit` ticks.
 */
export function tickValues(min, max, step, limit = 200) {
  if (![min, max, step].every(Number.isFinite) || step <= 0 || max < min || (max - min) / step > limit)
    throw new Error(`axis: min ${min}, max ${max}, step ${step}: need numbers, step > 0, at most ${limit} ticks`);
  const out = [];
  for (let i = 0; min + i * step <= max + 1e-9; i++) out.push(min + i * step);
  return out;
}

// Width estimates. No font metrics in Node, so these err wide.
export const tw = (s, size, serif = false) => String(s).length * size * (serif ? 0.5 : 0.56);
export const wrapPx = (s, px, size, serif = false) => wrap(s, Math.max(4, Math.floor(px / (size * (serif ? 0.5 : 0.56)))));

/**
 * One line of text. Colour always goes in `fill` as a CSS variable; no classes,
 * so nothing in <style> can override a fill set on the element.
 */
export function T(x, y, s, o = {}) {
  const fill = o.fill ?? 'var(--tx)';
  const tr = o.rotate ? ` transform='rotate(${o.rotate} ${r(x)} ${r(y)})'` : '';
  const ff = o.serif ? ` font-family="${SERIF}"` : '';
  const st = o.style ? ` font-style='${o.style}'` : '';
  return (
    `<text x='${r(x)}' y='${r(y)}' text-anchor='${o.anchor ?? 'start'}' font-size='${o.size ?? 12}' ` +
    `font-weight='${o.weight ?? 400}' fill='${fill}'${ff}${st}${tr}>${esc(s)}</text>`
  );
}

export function svg(w, h, body) {
  return (
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${r(w)} ${r(h)}' width='${r(w)}' height='${r(h)}' font-family="${SANS}">` +
    STYLE + DEFS + `<rect x='0' y='0' width='${r(w)}' height='${r(h)}' fill='var(--bg)'/>` + body + `</svg>`
  );
}

export const PAD = 24;

/**
 * Swatch row, wrapping. Items are `{ name, fill, stroke? }`; `dots` draws circles
 * (for dot plots). Returns { body, h }.
 */
export function legendRow(items, x0, y0, maxW, dots = false) {
  if (!items?.length) return { body: '', h: 0 };
  let x = x0;
  let y = y0;
  let b = '';
  for (const it of items) {
    const w = 18 + tw(it.name, 11.5) + 16;
    if (x > x0 && x + w > x0 + maxW) {
      x = x0;
      y += 18;
    }
    const st = it.stroke ? ` stroke='${it.stroke}' stroke-width='1.2'` : '';
    b += dots
      ? `<circle cx='${r(x + 6)}' cy='${r(y - 4)}' r='5.5' fill='${it.fill}'${st}/>`
      : `<rect x='${r(x)}' y='${r(y - 10)}' width='12' height='12' fill='${it.fill}'${st}/>`;
    b += T(x + 18, y, it.name, { size: 11.5, fill: 'var(--mu)' });
    x += w;
  }
  return { body: b, h: y - y0 + 18 };
}

/**
 * The page: a small label ("Exhibit 3", "Figure 2"), the title in serif, a bold
 * subtitle with the unit, the legend row, the body, then notes and the source.
 *
 * `o`: { label, title, subtitle, unit, notes[], source, locale }.
 * `draw(top)` returns { body, h }; the page is sized around it.
 */
export function page(o, W, draw, { legend, dots = false } = {}) {
  let b = '';
  let y = PAD;
  if (o.label != null && o.label !== '') {
    y += 10;
    b += T(PAD, y, o.label, { size: 11.5, fill: 'var(--mu)' });
    y += 14;
  }
  if (o.title) {
    for (const l of wrapPx(o.title, W - 2 * PAD, 20, true)) {
      y += 24;
      b += T(PAD, y, l, { size: 20, weight: 700, serif: true });
    }
    y += 8;
  }
  if (o.subtitle || o.unit) {
    const sub = [o.subtitle, o.unit].filter(Boolean).join(', ');
    for (const l of wrapPx(sub, W - 2 * PAD, 12.5)) {
      y += 17;
      b += T(PAD, y, l, { size: 12.5, weight: 700 });
    }
    y += 4;
  }
  const lg = legendRow(legend, PAD, y + 18, W - 2 * PAD, dots);
  if (lg.h) {
    b += lg.body;
    y += lg.h + 8;
  }
  y += 12;
  const body = draw(y);
  b += body.body;
  y += body.h + 14;
  const src = o.locale === 'vi' ? 'Nguồn' : 'Source';
  const foot = [...(o.notes ?? []), ...(o.source ? [`${src}: ${o.source}`] : [])];
  for (const n of foot) {
    for (const l of wrapPx(n, W - 2 * PAD, 11)) {
      y += 14;
      b += T(PAD, y, l, { size: 11, fill: 'var(--mu)' });
    }
  }
  return svg(W, y + PAD, b);
}

/** Write an SVG to `path`, making the folder. Returns the path. */
export function render(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  return path;
}

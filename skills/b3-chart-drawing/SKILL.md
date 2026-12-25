---
name: b3-chart-drawing
description: |
  Draw survey-report charts ("exhibits") as SVG: ranked bars on a track,
  stacked and 100% bars, a diverging decrease/increase scale with "don't know"
  set apart, stacked or grouped columns, small multiples, a heatmap, a two-dot
  gap plot, and a trend line beside stacked columns. Each chart gets a headline,
  a subtitle with the unit, a legend, notes and a source line, in one blue
  scale with a built-in dark mode. Load when a report, deck or wiki page shows
  shares of respondents or compares groups across categories. For concept
  figures with no data (process, layers, SWOT), use b3-figure-drawing.
metadata:
  version: "1.1.0"
  library: chartlib.mjs
---

# b3-chart-drawing

Nine builders that take data and own every coordinate. A spin-off of
`b3-figure-drawing`: the same "data in, SVG out, never hand-written" rule, but
for the charts a survey report is made of, so it has colour where that one has
none.

Needs Node 18+ on PATH. No dependencies, no build step.

## Pick the builder by the data's shape

| Data | Builder | Example |
|---|---|---|
| One share per group, ranked, maybe a Total | `trackBars` | "% who built software in-house instead of buying", by industry |
| Two to four buckets that don't reach 100% | `stackBars` | cost decrease by ≥20% / 11–19% / ≤10%, the other answers not shown |
| Every answer, adding up to 100% | `shareBars` | scaling / piloting / experimenting / not at all / don't know |
| A decrease-to-increase scale | `shareBars` with `apart` and `sums` | head count change, 7 steps plus "don't know" |
| The 100% split over a few years, in columns | `shareColumns` | agent use in 2025 and 2026, small vs large companies |
| Two groups compared per category | `groupColumns` | high performers vs everyone else, by function |
| The same, for many categories in a grid | `groupColumns` with `panels` | 16 risks, 8 a row |
| One list of rows read across 2–4 groups | `panelBars` | effects of AI on work, by role |
| Rows × columns of one measure | `heatmap` | agent scaling, function × industry |
| Two groups per row, with a sentence of row text | `dotRows` | best practices, others vs high performers |
| A trend, then the latest years broken down | `lineWithStack` | AI use since 2017, then phase of use |

Three pairs get confused:

- **`stackBars` vs `shareBars`.** If the segments are *all* the answers, the bar
  is a whole and must read as one: `shareBars`. If some answers are left out
  ("no change" and "don't know" not shown), the bar is a part, and its length
  is the finding: `stackBars`, which also ranks by that length.
- **`groupColumns` vs `panelBars`.** Few categories and the comparison is the
  point (two bars touching): `groupColumns`. Many rows that each need a long
  label, read across groups: `panelBars`.
- **`dotRows` vs `groupColumns`.** When each row needs a sentence of text, or
  the distance between the two groups is the finding, use `dotRows`.

## Colour

One blue scale, not a set of hues. Tones are named, darkest first:

- `b1`…`b5` blue, navy to pale. Darker means more: the strongest answer, the
  biggest change.
- `c1`…`c3` cyan. The other side of a diverging scale (increase, when blue is
  decrease) and the highlighted group in a two-group chart (`c2` against
  `b1`).
- `g1` light grey for "no change" or "not at all", `g2` dark grey for "don't
  know". Grey means "neither"; never give it to a real answer.

Rules:

- **Order the tones like the answers.** "≥30%" gets the darker tone and "<10%"
  the paler one. A reader takes darker to mean more, so a scale that runs the
  other way gets misread.
- **"Don't know" goes apart** (`apart: true` on its series): it is drawn after a
  gap, aligned across rows, so it never shifts the scale it doesn't belong to.
- **Five tones of one family is the ceiling.** Past that, merge buckets or split
  the chart.

Every tone carries its own text colour, and the dark palette flips the ramp, so
a number inside a segment stays readable in both themes. Don't pass raw colours;
there is no parameter for them.

Palette, type and the page frame live in `house.mjs` next to `chartlib.mjs`,
shared byte for byte with `b3-figure-drawing`, so a chart and a figure in one
document look like one set. `locale: 'vi'` also prints "Hình N" and "Nguồn:".

## Words on the chart

- **The title states the finding, as a sentence**: "Larger companies are scaling
  agents faster", not "Agent use by company size". The subtitle says what was
  measured, and `unit` says in what ("% of respondents").
- **Every string is prose.** Load `b3-write-human` before writing titles,
  labels, notes or source lines. For Vietnamese, pass `locale: 'vi'` so `61.5`
  prints `61,5`.
- **`notes` say what the eye can't get**: who was asked, what isn't shown,
  "figures may not sum to 100% because of rounding". **`source` is required for
  survey data.** Name the survey, its size and its dates. Numbers must match
  the text beside the chart.
- **No publisher branding.** The layout borrows the exhibit convention; logos,
  house fonts and "© Firm" lines belong to whoever drew the original.

## How to run it

`chartlib.mjs` sits **next to this SKILL.md**. Import it by absolute path; if
you lost the directory, `find ~/.claude ~/.agents -name chartlib.mjs` finds it.

```js
import { shareBars, render } from '<skill-dir>/chartlib.mjs';

render('/tmp/ex3.svg', shareBars({
  exhibit: 3,
  title: 'Larger companies report higher rates of scaling across AI tools.',
  subtitle: 'Phase of use of AI tools, by revenue size', unit: '% of respondents',
  series: [
    { name: 'At least scaling', tone: 'b1' }, { name: 'Piloting', tone: 'b3' },
    { name: 'Experimenting', tone: 'b4' }, { name: 'Not at all', tone: 'g1' },
    { name: "Don't know", tone: 'g2', apart: true },
  ],
  panels: [{ title: '<$1 billion revenue' }, { title: '≥$1 billion revenue' }],
  rows: [
    { label: 'AI chatbots', values: [[39, 24, 24, 13, 0], [64, 16, 14, 7, 0]] },
    { label: 'Software coding agents', group: 'Agentic AI', values: [[17, 15, 21, 40, 7], [31, 16, 21, 21, 11]] },
  ],
  notes: ['Figures may not sum to 100%, because of rounding.'],
  source: 'Survey on the state of AI, 1,719 participants, May 4–June 8, 2026',
}));
```

**Read the docstring above the builder you picked** in `chartlib.mjs` for its
parameters. They are documented there and only there, because a second copy
drifts. Every builder also takes `exhibit`, `title`, `subtitle`, `unit`,
`notes`, `source`, `width` (default 760), `locale` and `digits`.

## Always look at what you drew

An SVG that parses is not a chart that reads. Rasterise it in both themes:

```bash
google-chrome-stable --headless=new --hide-scrollbars --window-size=760,700 \
  --screenshot=/tmp/ex3.png file:///tmp/ex3.svg
# dark: add --force-dark-mode --blink-settings=preferredColorScheme=0
```

`chromium` or a Playwright Chromium work the same way. Look for:

- a number missing from a segment: the builder hides a number that doesn't fit
  and prints it small under the bar, so check that the one you care about is
  readable;
- a row label wrapped into three lines;
- slanted heatmap heads cut at the right edge;
- two series names beside a column pushed into each other.

## Hard rules

1. **Never hand-write SVG.** If no builder fits, say so. Don't patch the output.
2. **A bar starts at zero.** `max` may stretch a scale, never crop it.
3. **One unit per chart.** Shares and counts don't share an axis; draw two charts.
4. **No 3D, no pies, no dual axes.** A pie of seven answers can't be read; the
   100% bar holds the same data and lines up across rows.

## Where it came from

The nine shapes are the 20 exhibits of a 2026 management-consulting survey
report on AI adoption, redrawn from its numbers. `dev/b3-chart-drawing/draw-all.mjs`
in the b3-skills repo redraws all 20 and is the regression check for this
library. The palette, type, and code are this repo's own. Only the layout
convention (headline finding, unit subtitle, legend row, notes and source) and
the chart shapes were taken from the report.

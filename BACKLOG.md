# Backlog

Ideas approved for later, not scheduled. Each item names its owner machine (POLICY.md rule 9).

## status-line 0.6.0: a band that reads on a phone (approved 24/11/2026, next)

- Owner: Arch. Designed on the Mac, approved by Ban 24/11/2026.
- Problem: on a phone (about 50 columns, on a Z-Flip 4 and an iPhone 17 Pro), a line still too wide after the bars are dropped gets squeezed by the engine, which wraps text inside each cell. `(M)`, `✓` and `56%` fall onto a second line under their own cell. Powerline arrows also suggest an order between cells that are independent readings.
- Design A, labels and dots:
  - No background colours and no powerline separators.
  - A label (`ct`, `7d`, the model's name) is drawn in `MUTED`; the value is drawn in its own colour.
  - Cells are joined by ` · ` in `MUTED`.
  - Icons and every other colour stay as they are. The `isWorking` dim stays.
  - Applies to the band and to the `/sl settings` preview (both build from `Part`).
- Fitting, per line, first rule that fits:
  1. Full.
  2. Drop the quota bars (exists today).
  3. Effort shows `(M)` only, without `▮▮▯▯▯`. Folder names cut to 12 characters plus `…`.
  4. a. Drop the reset on `7d` and on a per-model week.
     b. Drop the reset on `5h`. Pro's 5h countdown is the one a person waits on, so it goes last.
  5. Wrap at a ` · `, moving whole cells to a new row.
  - Never let a cell's text shrink or wrap inside the cell.
  - `/sl debug` still prints every reset.
- Context colour, set in `/sl settings`:
  - Thresholds are in tokens: amber from 200k, red from 400k, picked from a list.
  - On a small window, whichever comes first applies: the token threshold or today's 60/85 %.
  - Today `ct` shares `barColor` (`hooks/register.ts:219`, 60/85 %) with the quotas, so 200k tokens on a 1M window still reads green.
  - The quota bars keep 60/85 %.
- Preview, Mac only, not in the repo: `band-preview.py` in the Mac session's scratchpad. Modes: `ultra-pro` and `ct`, at 120, 52, 44 and 36 columns. At 44 columns:
  - Ultra: `ct 20% · 7d 56% · fable 51% · cache cold`.
  - Pro (assumed 5h + 7d, no per-model week): `ct 20% · 5h 9% ↻2h14m · 7d 39% · cache cold`.
- Unknown: whether `bodyColumns` already leaves room for bgh's `[−]` close mark. Check on a phone.
- Tests:
  - 120, 52, 44 and 36 columns, for Ultra and Pro readings: no line wider than `bodyColumns`, and no cell split.
  - `ct` at 150k, 250k and 450k on a 1M window, and on a 200k window.
- Docs:
  - README and README.vi band sections, redrawn through `docs/figures/draw.mjs`.
  - The Nerd Font rows stay byte-identical.
- Estimate: half a day with docs and figures. Minor bump to 0.6.0.

## Shipped

- bgh 0.11.0, an `amd` route for AMD Token Lab: done on Arch 17/11/2026 with Ban's go-ahead for this
  item (bgh is otherwise Mac's). As designed, plus one thing found live: the route sends
  `reasoning_effort: 'none'`, because MiniCPM5-2B otherwise spends the 400-token cap reasoning and
  answers `null`. Both model ids were checked against `GET /models`. Older `.env` files get the new key
  names appended, commented. See `mods/bgh/README.md`.
- status-line 0.5.0, guard asks only on a threat: done on Arch 16/11/2026. The two items that were here
  (the approved design and the earlier "backs up instead of asking" it superseded) are in
  `mods/status-line/README.md`, "Asking only when something is at risk". One change from the design:
  `rm` and `git clean` targets are copied to the trash, not moved, so the command runs exactly as
  written (an `rm -r` whose target had gone would fail).

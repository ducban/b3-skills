import type { EngineInterface, Register, SessionRateLimit } from 'claude-code'

// A status line in the band above the prompt.
//
// Why a mod and not a `statusLine` command: the command it replaces costs ~57 ms
// a render here, nearly all of it Node starting up, and then it reads 127 MB of
// transcripts to total the tokens. A mod is loaded once, so the draw is a
// function call.
//
// The shape that keeps it that way: nothing expensive happens while drawing.
// `session.measure` PUSHES usage here whenever a figure moves, git and the
// project version are refreshed on a timer, and the `ui.render` hooks only read
// what those left behind.

// --- Two palettes, and the person's theme picks one ---------------------------
// Tokyo Night Moon for a dark theme -- what the old status line was already
// using -- and Tokyo Night Day for a light one. The band paints its own
// backgrounds, so it reads on either; the palette is what keeps it from looking
// pasted on. `bg` is four background steps, darkest first (lightest first on
// Day): each cell takes the next one, which is what gives a row its depth.
//
// The Moon steps were a shade too close to the terminal's own background: on
// 2026-10-22 a reader could not make the cells out from the row behind them, so
// each step is now one notch up the palette, and `muted` is the palette's
// comment colour rather than its gutter.
type Palette = {
  blue: string
  pink: string
  green: string
  cyan: string
  fg: string
  amber: string
  red: string
  muted: string
}
const MOON: Palette = {
  blue: '#82aaff',
  pink: '#fca7ea',
  green: '#c3e88d',
  cyan: '#86e1fc',
  fg: '#c0caf5',
  amber: '#ffc777',
  red: '#ff757f',
  muted: '#636da6',
}
const DAY: Palette = {
  blue: '#2e7de9',
  pink: '#9854f1',
  green: '#587539',
  cyan: '#007197',
  fg: '#3760bf',
  amber: '#8c6c3e',
  red: '#f52a65',
  muted: '#848cb5',
}

// Module-level and reassigned, not read through an object, so the drawing code
// below names a colour the way it always did.
let BLUE = MOON.blue
let PINK = MOON.pink
let GREEN = MOON.green
let CYAN = MOON.cyan
let FG = MOON.fg
let AMBER = MOON.amber
let RED = MOON.red
let MUTED = MOON.muted

type Scheme = 'dark' | 'light'
let scheme: Scheme = 'dark'
// How the palette was decided, in words, for /sl debug.
let themeNote = 'not read yet'

function applyScheme(s: Scheme) {
  const p = s === 'light' ? DAY : MOON
  scheme = s
  BLUE = p.blue
  PINK = p.pink
  GREEN = p.green
  CYAN = p.cyan
  FG = p.fg
  AMBER = p.amber
  RED = p.red
  MUTED = p.muted
}

// What the theme row settles on its own. `dark`, `light` and their
// `-daltonized` pair paint their own background, so the name is the answer.
// The `-ansi` pair hand the colours to the terminal and are a declaration, not
// a measurement; `auto` (/theme's "match Terminal") is measured by the engine,
// which keeps the answer to itself -- the row still reads `auto`; a terminal's
// own theme reads `custom:<name>`. For those the name says nothing, and the OS
// is asked instead. On 2026-11-11 a Mac on `dark-ansi` over a light Terminal
// profile had drawn navy cells across a white row for a month this way.
const declaredScheme = (theme: unknown): Scheme | null => {
  if (typeof theme !== 'string' || theme.endsWith('-ansi')) return null
  if (theme.startsWith('light')) return 'light'
  if (theme.startsWith('dark')) return 'dark'

  return null
}

// The system appearance, where the OS has one. A terminal that follows the
// system makes the system the truth about its background. macOS: `defaults
// read -g AppleInterfaceStyle` prints `Dark` in dark mode and, in light mode,
// exits 1 with "Could not find key", because the key is absent rather than set
// to Light. A desktop Linux that keeps freedesktop's setting answers
// `gsettings`, where `prefer-dark` is dark and anything else light. A box with
// neither (a server, a bare window manager) answers null. `process.run`
// rejects when a command cannot start, which is how a missing `defaults` or
// `gsettings` reads: caught, next probe.
async function askOs($: EngineInterface): Promise<{ scheme: Scheme | null; note: string }> {
  try {
    const mac = await $.process.run(['defaults', 'read', '-g', 'AppleInterfaceStyle'], { timeoutMs: 2000 })
    const style = mac.stdout.trim()
    if (mac.exitCode === 0) return { scheme: style === 'Dark' ? 'dark' : 'light', note: `macOS says ${style}` }
    if (mac.stderr.includes('Could not find key')) {
      return { scheme: 'light', note: 'macOS has no AppleInterfaceStyle, which is light' }
    }
  } catch {
    // Not macOS, or no `defaults` on the PATH.
  }
  try {
    const gnome = await $.process.run(['gsettings', 'get', 'org.gnome.desktop.interface', 'color-scheme'], {
      timeoutMs: 2000,
    })
    const setting = gnome.stdout.trim()
    if (gnome.exitCode === 0) {
      return { scheme: setting.includes('prefer-dark') ? 'dark' : 'light', note: `gsettings says ${setting}` }
    }
  } catch {
    // No gsettings either.
  }

  return { scheme: null, note: 'no system appearance to read' }
}

// Theme name first, the OS where the name says nothing, the name's prefix as
// the last resort (`light-ansi` on a server is still more likely light).
// Redraws only when the palette moves, since this also runs on a timer.
async function settleTheme($: EngineInterface, theme: unknown) {
  const was = scheme
  const declared = declaredScheme(theme)
  if (declared) {
    themeNote = `theme ${String(theme)} paints its own background`
    applyScheme(declared)
  } else {
    const os = await askOs($)
    const byName: Scheme = typeof theme === 'string' && theme.startsWith('light') ? 'light' : 'dark'
    themeNote = os.scheme
      ? `theme ${String(theme)} leaves it to the terminal; ${os.note}`
      : `theme ${String(theme)} leaves it to the terminal; ${os.note}; so ${byName}, from the name`
    applyScheme(os.scheme ?? byName)
  }
  if (scheme !== was) $.ui.invalidate('ui.render')
}

// Read at start, on the `config.set` that changes the theme, and on the minute
// timer, so a desktop that turns dark at sunset takes the band with it within a
// minute. A failure reading the row keeps what stands, Moon at first, which is
// the band as it has always been drawn.
async function refreshTheme($: EngineInterface) {
  let theme: unknown
  try {
    theme = (await $.config.list()).find(row => row.key === 'theme')?.value
  } catch {
    return
  }
  await settleTheme($, theme)
}

// --- Glyphs ------------------------------------------------------------------
// Every one written as a `\u{...}` escape. Written as characters they were lost
// in a file write once already, and the symptom was quiet: every icon became an
// empty string, and the powerline separator drew nothing at all for four
// commits.
//
// Measured with `fc-list :charset=<cp>`, because a glyph JetBrains Mono does not
// carry is drawn by whichever fallback font fontconfig reaches, at that font's
// metrics -- which is why some of these sit a shade smaller than the row.
//
//   in JetBrains Mono    2302 2713 25CF 21E1 25B2 25BC 00B7 25A0 25A1 2588 2591 2593
//   from a fallback      F07B F1B2 E725 (Nerd Font) and 25B0 25B1 25AE 25AF 21BB
const ICON = {
  folder: '\u{F07B}', // nf-fa-folder
  model: '\u{F1B2}', // nf-fa-cube
  branch: '\u{E725}', // nf-dev-git_branch
  version: '\u{2302}', // house
  dirty: '\u{25CF}', // uncommitted changes
  ahead: '\u{21E1}', // ahead of upstream
  clean: '\u{2713}', // nothing to commit
  dot: '\u{00B7}',
  reset: '\u{21BB}', // before the countdown to a window's reset
  warn: '\u{26A0}', // before a held command
  cross: '\u{2717}', // a subagent that did not answer
  up: '\u{25B2}',
  down: '\u{25BC}',
}

// --- Gauges ------------------------------------------------------------------
// Five segments of 20%, rounded UP: 19% has to show one segment, not none. A
// quota must never read lower than it is. Only a true zero is empty.
const FILLED = '\u{25B0}'
const EMPTY = '\u{25B1}'
const bar = (percent: number) => {
  const on = percent <= 0 ? 0 : Math.min(5, Math.ceil(percent / 20))

  return FILLED.repeat(on) + EMPTY.repeat(5 - on)
}

// Colour follows the reading, not the segment: green until it is worth a look,
// red once it is nearly gone.
const barColor = (percent: number) => (percent >= 85 ? RED : percent >= 60 ? AMBER : GREEN)

// Context reads by tokens, not by share of the window: 20% is 200k on a 1M
// window and 40k on a 200k one, and what wears a model down is the count. Amber
// from `ctWarn`, red from twice that, picked in /sl settings; `off` leaves only
// the share. Whichever of the two rules says more wins, so a small window still
// turns at 60/85% (Ban, 24/11/2026).
const CT_WARN_CHOICES = [100_000, 200_000, 300_000, null] as const
type CtWarn = (typeof CT_WARN_CHOICES)[number]
let ctWarn: CtWarn = 200_000
const ctWarnName = (w: CtWarn) => (w === null ? 'off' : `${w / 1000}k/${(w * 2) / 1000}k`)
const ctColor = (percent: number) => {
  const byShare = barColor(percent)
  if (ctWarn === null || contextWindow === null) return byShare
  const used = (percent / 100) * contextWindow
  const byTokens = used >= ctWarn * 2 ? RED : used >= ctWarn ? AMBER : GREEN
  const rank = (c: string) => (c === RED ? 2 : c === AMBER ? 1 : 0)

  return rank(byTokens) >= rank(byShare) ? byTokens : byShare
}

// Effort uses a different glyph family from the quota bars on purpose. One is
// the level you chose, the other is how much you have spent.
const EFFORT_FILLED = '\u{25AE}'
const EFFORT_EMPTY = '\u{25AF}'
const EFFORT_STEPS = ['low', 'medium', 'high', 'xhigh', 'max'] as const
const EFFORT_LETTER: Record<string, string> = {
  low: 'L',
  medium: 'M',
  high: 'H',
  xhigh: 'X',
  max: '\u{2726}',
}

const effortBar = (level: string | undefined) => {
  if (!level) return null
  const step = EFFORT_STEPS.indexOf(level as (typeof EFFORT_STEPS)[number]) + 1
  if (step === 0) return { bar: EFFORT_EMPTY.repeat(5), letter: '?' }

  return {
    bar: EFFORT_FILLED.repeat(step) + EFFORT_EMPTY.repeat(5 - step),
    letter: EFFORT_LETTER[level] ?? '?',
  }
}

// `$.session.model()` answers the id, `claude-opus-5`. The display name lives in
// the status line payload, which a mod never sees, so the names are here.
// Anything unmapped is derived rather than printed raw, so a model added after
// this was written still reads as a name.
const MODEL_NAME: Record<string, string> = {
  'claude-opus-5': 'Opus 5',
  'claude-opus-5-5': 'Opus 5.5',
  'claude-fable-5-1': 'Fable 5.1',
  'claude-sonnet-5': 'Sonnet 5',
  'claude-haiku-4-5-20251001': 'Haiku 4.5',
}
const modelName = (id: string) => {
  const known = MODEL_NAME[id]
  if (known) return known
  const parts = id.replace(/^claude-/, '').replace(/-\d{8}$/, '').split('-')
  const family = parts.shift() ?? id
  const version = parts.join('.')

  return version ? `${family.charAt(0).toUpperCase() + family.slice(1)} ${version}` : family
}

// --- What can be on the band, and where -------------------------------------
// One entry per item, in the order they are drawn within a line. The hotkey is
// what presses that item's row in the settings pane: one digit or one lowercase
// letter, which is all a Button takes -- `$` was refused.
type ItemKey =
  | 'dir'
  | 'model'
  | 'git'
  | 'version'
  | 'context'
  | 'five_hour'
  | 'seven_day'
  | 'scoped'
  | 'spend'
  | 'other'
  | 'input'
  | 'output'
  | 'cache'
  | 'speed'
  | 'turn'
  | 'agents'

const ITEMS: { key: ItemKey; hotkey: string; name: string; about: string }[] = [
  { key: 'dir', hotkey: 'd', name: 'dir', about: 'the working directory, last segment only' },
  { key: 'model', hotkey: 'm', name: 'model', about: 'the model, with the effort it is sending' },
  { key: 'git', hotkey: 'g', name: 'git', about: 'branch, and whether it is clean' },
  { key: 'version', hotkey: 'v', name: 'version', about: "the open project's own version" },
  { key: 'context', hotkey: 'c', name: 'context', about: 'how full the context window is' },
  { key: 'five_hour', hotkey: '5', name: '5h', about: 'the five-hour window' },
  { key: 'seven_day', hotkey: '7', name: '7d', about: 'the seven-day window' },
  { key: 'scoped', hotkey: 'f', name: 'scoped', about: 'a window scoped to one model' },
  { key: 'spend', hotkey: 'p', name: 'spend', about: "a gateway's spend limit" },
  { key: 'other', hotkey: 'x', name: 'other', about: 'any other window, under its own name' },
  { key: 'input', hotkey: 'i', name: 'input', about: 'uncached input tokens this session' },
  { key: 'output', hotkey: 'o', name: 'output', about: 'output tokens this session' },
  { key: 'cache', hotkey: 'h', name: 'cache', about: 'the hour left on the prompt cache, and the hit rate once it is low' },
  { key: 'speed', hotkey: 's', name: 'speed', about: 'output tokens a second, over the last request' },
  { key: 'turn', hotkey: 'n', name: 'turn', about: 'output tokens of the last turn, and how long it ran' },
  { key: 'agents', hotkey: 'b', name: 'agents', about: 'how many subagents are running; /sl agents lists them' },
]

// How the settings pane groups the items: what you are, what you have left,
// what it is costing. Every item is in exactly one group.
const SETTINGS_GROUPS: { title: string; keys: ItemKey[] }[] = [
  { title: 'Identity', keys: ['dir', 'model', 'git', 'version'] },
  { title: 'Budget', keys: ['context', 'five_hour', 'seven_day', 'scoped', 'spend', 'other', 'cache', 'agents'] },
  { title: 'Tokens', keys: ['input', 'output', 'speed', 'turn'] },
]

// 0 is off; 1 to 4 is which line it sits on. Four lines is the cap.
const MAX_LINES = 4
type Layout = Record<ItemKey, number>
const DEFAULT_LAYOUT: Layout = {
  dir: 1,
  model: 1,
  git: 1,
  version: 1,
  context: 2,
  five_hour: 2,
  seven_day: 2,
  scoped: 2,
  spend: 2,
  other: 2,
  input: 0,
  output: 0,
  cache: 2,
  speed: 0,
  turn: 0,
  agents: 2,
}
let layout: Layout = { ...DEFAULT_LAYOUT }

// Which item a rate-limit window belongs to, so one toggle covers every window
// of that sort. The engine says `five_hour` and `seven_day`; the usage endpoint
// says `session`, `weekly_all` and `weekly_scoped`. A window carrying a scope is
// labelled with the model it is scoped to.
// `resetsAt` is epoch milliseconds, or null when the reading did not say.
type Window = { kind: string; percentUsed: number; scope?: string | null; resetsAt?: number | null }
const itemForWindow = (w: Window): ItemKey => {
  if (w.scope) return 'scoped'
  if (w.kind === 'five_hour' || w.kind === 'session') return 'five_hour'
  if (w.kind === 'seven_day' || w.kind === 'weekly_all') return 'seven_day'
  if (w.kind === 'spend_limit') return 'spend'

  return 'other'
}
const labelForWindow = (w: Window) => {
  if (w.scope) return w.scope.toLowerCase()
  const item = itemForWindow(w)
  if (item === 'five_hour') return '5h'
  if (item === 'seven_day') return '7d'
  if (item === 'spend') return 'spend'

  return w.kind
}

// The engine spells a reset as an ISO 8601 string and the usage endpoint as
// `resets_at`, RFC 3339 as well. The status line payload this mod replaced
// carried epoch seconds, so a number is taken too. Anything else is "did not
// say", and a window that did not say draws no countdown.
const parseReset = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return v < 1e12 ? v * 1000 : v
  if (typeof v === 'string') {
    const ms = Date.parse(v)

    return Number.isFinite(ms) ? ms : null
  }

  return null
}

const fromEngine = (ws: SessionRateLimit[]): Window[] =>
  ws.map(w => ({ kind: w.kind, percentUsed: w.percentUsed, resetsAt: parseReset(w.resetsAt) }))

// Time left as `3d15h`, `2h14m`, `48m`, or `now` once the moment has passed:
// the engine sends the next reset with the next reading, not at the stroke of
// the hour, and a negative number would be inventing a window nobody has
// reported. Minutes round UP for the same reason the bars do.
const countdown = (resetsAt: number, now: number) => {
  const minutes = Math.ceil((resetsAt - now) / 60_000)
  if (minutes <= 0) return 'now'
  const d = Math.floor(minutes / 1440)
  const h = Math.floor((minutes % 1440) / 60)
  const m = minutes % 60
  if (d > 0) return `${d}d${String(h).padStart(2, '0')}h`

  return h > 0 ? `${h}h${String(m).padStart(2, '0')}m` : `${m}m`
}

// A turn's length as `38s`, `2m05s`, `1h02m`.
const elapsed = (ms: number) => {
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m${String(s % 60).padStart(2, '0')}s`

  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}m`
}

// `Oct 6 11:00pm`, in the terminal's own time zone. Local getters rather than
// toLocaleString, whose spelling depends on which ICU data the runtime shipped.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const calendar = (at: number) => {
  const d = new Date(at)
  const h = d.getHours()
  const hour = h % 12 === 0 ? 12 : h % 12

  return `${MONTHS[d.getMonth()]} ${d.getDate()} ${hour}:${String(d.getMinutes()).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`
}

// --- What the drawing reads --------------------------------------------------
// Module-level, so a redraw costs nothing. They go back to their defaults when
// the module reloads, and each is filled again by the hook that owns it.
type Effort = (typeof EFFORT_STEPS)[number]
let contextPercent: number | null = null
// Kept so a compaction can recompute the percent from the token count it
// reports. Every reading of usage carries it, so it costs nothing to hold.
let contextWindow: number | null = null
// Which hook last wrote the gauge, and when, for /sl debug. A gauge that holds
// an old number looks the same whether the engine stopped reporting or the band
// stopped listening, and on 2026-10-19 it took another session's /context to
// tell the two apart.
let contextSource = 'none'
let contextAt: number | null = null
// How many messages the main loop's last request carried. A request carrying
// fewer than half of them is the first one after a compaction (or a /clear):
// the transcript was rewritten under it. That makes `turn.step` a compaction
// signal of the mod's own, one nothing seats itself in front of, and one that
// fires on the first request after the compaction rather than on a tick.
// The halving test is Karan Bansal's, from cache-tax (see ACKNOWLEDGEMENTS.md).
let mainMessages = 0
let windows: Window[] = []
let effort: string | undefined
let branch: string | null = null
let isDirty = false
let isAhead = false
let isHidden = false
// The guard: off until switched on in /sl settings, stored like the layout.
let guardOn = false
// The cold gate: off until switched on in /sl settings, stored like the guard.
// Once the cache's hour has gone, the next prompt typed is dropped once with
// what re-warming costs in tokens, and the one after goes through. `coldAskedAt`
// is when it asked; a main-loop request clears it.
let coldGateOn = false
let coldAskedAt: number | null = null
// The text of the prompt the gate dropped, until it is sent or put back. The
// engine restores the draft on a drop, but Esc then empties the box and nothing
// else holds the text: a dropped prompt reaches neither history.jsonl nor the
// transcript, and one was lost that way on 2026-11-13. Stored, so a restart
// does not lose it either; `/sl restore` fills it back.
let coldDropped: { at: number; text: string } | null = null
// Under this many tokens the re-read is cents, and a gate on cents is a nag.
const COLD_GATE_FLOOR = 50_000
// The countdown after the 5h bar. A preference like the layout, so it is stored
// and shared by every session on the machine.
let showReset = true
let projectVersion: string | null = null
// Why each polled figure has nothing, in words. An empty cell looks identical
// whether the probe answered "no branch" or threw on its way to asking, and
// this repo has been caught out by that kind of silence more than once.
let gitNote = 'not probed yet'
let versionNote = 'not probed yet'

// The rotate keys and `/sl effort` set this, and nothing else does. While it is
// null the `turn.step` hook passes every request through untouched, so the band
// reports the session's own effort rather than quietly steering it.
let effortOverride: Effort | null = null

// Token counts, summed over the session's priced responses. The engine hands a
// mod one money figure -- the session total -- and no split, so `input` and
// `output` here are token counts and not dollars. Turning them into dollars
// would mean a price table in this file, and a price table in a file is a number
// that goes wrong silently the day the prices change.
let tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }

// The main loop's last request in output tokens a second, timed from its first
// chunk to its stop so the wait for the first token is left out; a request too
// short to time is not scored. And the last finished turn: the session total
// at its end less the total at its start -- the one money figure a mod gets --
// with the engine's own length. Both johnnyvizz's, from session-band (see
// ACKNOWLEDGEMENTS.md).
let speed: number | null = null
const SPEED_MIN_TOKENS = 20
const SPEED_MIN_MS = 1_000
let turnOutput: number | null = null
let lastTurn: { output: number | null; ms: number } | null = null

// The session's subagents, one row each, from the events their loops raise:
// `agent.spawn` opens a row, each `turn.step` in that loop adds a request and
// its tokens, `turn.complete` closes it. The cell counts the open rows; the
// /sl agents pane lists them all, checking the open ones against the engine's
// own list when drawn, since a loop the engine killed raises no completion.
// Thirty rows are kept; a session that spawns more is a session reading its
// own history, not the band. The ledger is johnnyvizz's idea, from
// savvy-progress (see ACKNOWLEDGEMENTS.md).
type AgentRun = {
  id: string
  type: string
  description: string
  model: string | null
  status: 'running' | 'done' | 'failed'
  startedAt: number
  endedAt: number | null
  steps: number
  tokens: number
}
let agents: AgentRun[] = []
const AGENTS_KEPT = 30
const agentsRunning = () => agents.filter(a => a.status === 'running').length

// The prompt cache lives an hour from the last request that touched it, and a
// request after that re-reads the whole transcript at the uncached price. The
// cell counts that hour down from the main loop's last request -- `turn.step`
// is where a request is seen -- and says `cold` once it has gone. Green, amber
// inside twenty minutes, red inside ten: here the colours are the gauge's,
// because running out IS the trouble. The countdown is johnnyvizz's, from
// session-band; the hour from the last request is Karan Bansal's, from
// cache-tax (see ACKNOWLEDGEMENTS.md). A session in usage overage drops to a
// five-minute cache, which nothing tells a mod; the cell then reads warm for
// longer than it is.
const CACHE_TTL_MS = 60 * 60_000
const CACHE_AMBER_MS = 20 * 60_000
const CACHE_RED_MS = 10 * 60_000
let cacheWarmAt: number | null = null

// Cache hit is a number that reads 98-100% nearly always, and when it drops the
// money is already spent. So it is not drawn until it is worth acting on.
const CACHE_ALERT_BELOW = 70
const cacheHit = () => {
  const prompt = tokens.input + tokens.cacheRead + tokens.cacheWrite
  if (prompt === 0) return null

  return Math.round((tokens.cacheRead / prompt) * 100)
}

const tk = (n: number) =>
  n >= 1e9
    ? `${(n / 1e9).toFixed(1)}B`
    : n >= 1e6
      ? `${(n / 1e6).toFixed(1)}M`
      : n >= 1e3
        ? `${(n / 1e3).toFixed(1)}k`
        : String(n)

// Pane ids are `<mod>-<view>` and titles `<mod> <view>`, the verb's own name
// in both, the way /bgh names its panes.
const LEGEND = 'sl-help'
const SETTINGS = 'sl-settings'
const AGENTS = 'sl-agents'
const VERB_HINT = 'settings | help | agents | effort <level> | restore | undo | guard log | debug | on | off'

// The engine draws no title for a lone pane and a tab strip the moment a second
// one is open -- "one shown, the rest tabs" (PaneOpenArgs.title). So the tabs
// are not a widget to build: they are what two open panes already look like.
// Every verb that has a pane opens all three and raises its own, which is why
// `show` is opened last: `focus: true` raises as well as focuses.
const PANES: { id: string; title: string }[] = [
  { id: LEGEND, title: 'sl help' },
  { id: SETTINGS, title: 'sl settings' },
  { id: AGENTS, title: 'sl agents' },
]

const PANE_IDS = new Set(PANES.map(pane => pane.id))

// The tabs are one window. Closes every one but `except`; each close raises
// ui.close with origin plugin, which the hook lets through, so nothing loops.
async function closePanes($: EngineInterface, except?: string): Promise<void> {
  for (const pane of PANES) if (pane.id !== except) await $.ui.close({ id: pane.id }).catch(() => undefined)
}

// Opens the tabs and says so in a line, or says why nothing was drawn: on a
// terminal too narrow to seat a pane the engine keeps it open but undrawn.
async function openTabs($: EngineInterface, show: string) {
  for (const pane of PANES) {
    if (pane.id === show) continue
    await $.ui.open({ id: pane.id, title: pane.title, closeOnEscape: true })
  }
  const front = PANES.find(pane => pane.id === show)
  if (!front) return {}
  const opened = await $.ui.open({ ...front, focus: true, closeOnEscape: true })

  return {
    text: opened.isPlaced
      ? `${front.title} open. Esc closes it.`
      : `${front.title} is waiting undrawn: ${opened.reason}`,
  }
}

// --- Where the windows come from --------------------------------------------
// The engine hands a mod two windows, `five_hour` and `seven_day`. The per-model
// week -- "Current week (Fable)" in /usage -- reaches neither a mod nor the
// status line payload, because the engine filters it out of both.
//
// `$.session.authorize()` gets round that without a credential ever reaching
// here. It answers an opaque handle for the session's own Anthropic token, and
// `$.http.fetch(url, { auth: handle })` spends it against a first-party host.
// The mod never reads .credentials.json and never refreshes anything, so the
// token rotation that can kill a Claude Code session is not in play.
const USAGE_URL = 'https://api.anthropic.com/api/oauth/usage'
const USAGE_BETA = 'oauth-2025-04-20'
const POLL_MS = 180_000
// Past this the reading isn't drawn and the engine's two live windows are used
// instead. Fewer bars is honest; a bar holding an hour-old number isn't.
const STALE_MS = 15 * 60_000

type Reading = {
  windows: Window[]
  at: number | null // when this came back, by $.clock.now()
  note: string // why there's nothing, in words, for /sl debug
}
let reading: Reading = { windows: [], at: null, note: 'not fetched yet' }
// Where the current reading came from, for /sl debug: this session's own
// fetch, or another session's through the shared store.
let readingSource = 'none'

// Anthropic rate-limits this endpoint, and this mod is not the only caller: ccuc
// polls the same account from three machines every five minutes, and a mod runs
// on each machine with Claude Code open. So a 429 has to mean stop, not try
// again in three minutes.
let nextAllowedAt = 0
const DEFAULT_BACKOFF_MS = 10 * 60_000
const MAX_BACKOFF_MS = 60 * 60_000

// One reading per machine, not per session. Every open session runs its own
// copy of this mod with its own POLL_MS timer, so N sessions made N calls per
// period against one token, plus one per session start -- and the endpoint's
// limit is per token: on 2026-10-11 four sessions plus ccuc on one Mac kept it
// at 429 for hours while the same account from another machine answered 200.
// $.store is one file per machine that every session shares, so the reading
// lives there: whoever finds it older than POLL_MS fetches and writes it back,
// everyone else adopts it. The 429 backoff is shared the same way, so one 429
// silences the machine, not one session. The get-then-set race the docs warn
// about is real but cheap here: timers in different sessions are out of phase,
// so at worst two sessions fetch inside one call's ~200 ms, not N.
//
// Both times are $.clock.now(), which the contract defines as milliseconds
// since the epoch, so one session's fetchedAt and nextAllowedAt read correctly
// in another. The tests run on the mock clock for the same reason.
type SharedUsage = { windows: Window[]; fetchedAt: number; nextAllowedAt: number }
const SHARED_KEY = 'usage'

async function refreshUsage($: EngineInterface) {
  const now = await $.clock.now()

  const shared = (await $.store.get(SHARED_KEY)) as SharedUsage | undefined
  if (shared && typeof shared.fetchedAt === 'number' && Array.isArray(shared.windows)) {
    const age = now - shared.fetchedAt
    if (age >= 0 && age < POLL_MS) {
      reading = {
        windows: shared.windows,
        at: shared.windows.length > 0 ? shared.fetchedAt : null,
        note: shared.windows.length > 0 ? '' : 'the body carried no windows',
      }
      readingSource = `shared, fetched ${Math.round(age / 1000)}s ago by another session`

      return
    }
    if (typeof shared.nextAllowedAt === 'number' && shared.nextAllowedAt > nextAllowedAt) {
      nextAllowedAt = shared.nextAllowedAt
    }
  }

  if (now < nextAllowedAt) {
    reading = {
      ...reading,
      note: `backing off for ${Math.ceil((nextAllowedAt - now) / 1000)}s more`,
    }

    return
  }

  let auth
  try {
    auth = await $.session.authorize()
  } catch (err) {
    reading = { ...reading, note: `authorize threw: ${String(err).slice(0, 80)}` }

    return
  }
  // Null behind a gateway, on a third-party provider, or with nobody logged in.
  if (!auth) {
    reading = { ...reading, note: 'no first-party credential to spend' }

    return
  }

  let res
  try {
    res = await $.http.fetch(USAGE_URL, {
      auth: auth.handle,
      headers: { 'anthropic-beta': USAGE_BETA },
    })
  } catch (err) {
    reading = { ...reading, note: `unreachable: ${String(err).slice(0, 80)}` }

    return
  }
  if (!res.ok) {
    if (res.status === 429) {
      // Retry-After is seconds or an HTTP date; take seconds and sanity-bound
      // it, since a header asking for a week would silence the row until a
      // restart.
      const asked = Number(res.headers['retry-after'] ?? res.headers['Retry-After'])
      const wait =
        Number.isFinite(asked) && asked > 0 ? Math.min(asked * 1000, MAX_BACKOFF_MS) : DEFAULT_BACKOFF_MS
      nextAllowedAt = now + wait
      reading = { ...reading, note: `rate limited, waiting ${Math.round(wait / 1000)}s` }
      // Keep whatever reading the machine has; only the backoff moves.
      await $.store.set(SHARED_KEY, {
        windows: shared?.windows ?? reading.windows,
        fetchedAt: shared?.fetchedAt ?? 0,
        nextAllowedAt,
      } satisfies SharedUsage)

      return
    }
    reading = { ...reading, note: `http ${res.status}` }

    return
  }

  let limits: unknown
  try {
    limits = (JSON.parse(res.text) as Record<string, unknown>).limits
  } catch {
    reading = { ...reading, note: 'response was not JSON' }

    return
  }
  if (!Array.isArray(limits)) {
    reading = { ...reading, note: 'no limits array in the body' }

    return
  }

  const fetched = limits.flatMap(entry => {
    const one = entry as Record<string, any>
    const kind = typeof one.kind === 'string' ? one.kind : null
    const percent = typeof one.percent === 'number' ? one.percent : null
    if (kind === null || percent === null) return []

    return [
      {
        kind,
        percentUsed: percent,
        scope: one.scope?.model?.display_name ?? null,
        resetsAt: parseReset(one.resets_at),
      },
    ]
  })

  // An empty array means the account has no window to report. Drawing zeroes
  // would be inventing them, so nothing is drawn.
  nextAllowedAt = 0
  reading = {
    windows: fetched,
    at: fetched.length > 0 ? now : null,
    note: fetched.length > 0 ? '' : 'the body carried no windows',
  }
  readingSource = 'fetched by this session'
  await $.store.set(SHARED_KEY, { windows: fetched, fetchedAt: now, nextAllowedAt: 0 } satisfies SharedUsage)
}

// --- The open project's version ---------------------------------------------
// Whatever the repo in the cwd declares, in the order a repo is most likely to
// declare it. Nothing found means the cell is not drawn: `⌂ ?` says less than
// no cell at all.
//
// A version read from a git tag gets `+N` when HEAD has moved past it, because
// then the thing running is not the thing the tag names. A version read from a
// file gets no mark: claude-powerline's `✓` is its GIT-CLEAN symbol, not a
// version one, and the git cell two along already draws that.
const VERSION_FILES: { path: string; read: (text: string) => string | null }[] = [
  { path: 'package.json', read: t => (JSON.parse(t) as { version?: string }).version ?? null },
  {
    path: '.claude-plugin/plugin.json',
    read: t => (JSON.parse(t) as { version?: string }).version ?? null,
  },
  { path: 'pyproject.toml', read: t => t.match(/^\s*version\s*=\s*["']([^"']+)["']/m)?.[1] ?? null },
  { path: 'Cargo.toml', read: t => t.match(/^\s*version\s*=\s*["']([^"']+)["']/m)?.[1] ?? null },
]

async function refreshVersion($: EngineInterface) {
  for (const source of VERSION_FILES) {
    try {
      if (!(await $.fs.exists(source.path))) continue
      const found = source.read(await $.fs.read(source.path))
      if (found) {
        projectVersion = found
        versionNote = `from ${source.path}`

        return
      }
    } catch {
      // A malformed or unreadable file is not an error worth a cell; try the
      // next source.
    }
  }

  // Guarded, all of it. These two were bare, and a throw here left `session.start`
  // without its timers and without `next(e)` -- so one repo with no tags could
  // take the git poll down with it and leave no trace but a dim transcript line.
  try {
    const tag = await $.process.run(['git', 'describe', '--tags', '--abbrev=0'], { timeoutMs: 3000 })
    if (tag.exitCode !== 0) {
      projectVersion = null
      versionNote = 'no version file, and no tag to describe'

      return
    }
    const name = tag.stdout.trim()
    const since = await $.process.run(['git', 'rev-list', '--count', `${name}..HEAD`], {
      timeoutMs: 3000,
    })
    const ahead = since.exitCode === 0 ? Number(since.stdout.trim()) : 0
    projectVersion = ahead > 0 ? `${name}+${ahead}` : name
    versionNote = `from git describe${ahead > 0 ? `, ${ahead} commit(s) past it` : ''}`
  } catch (err) {
    projectVersion = null
    versionNote = `git describe threw: ${String(err).slice(0, 80)}`
  }
}

async function refreshGit($: EngineInterface) {
  // `--porcelain=v2 --branch` answers all three questions in one call: the
  // branch name, whether anything is modified, and how far ahead of upstream.
  let exitCode: number
  let stdout: string
  try {
    const run = await $.process.run(['git', 'status', '--porcelain=v2', '--branch'], {
      timeoutMs: 3000,
    })
    exitCode = run.exitCode
    stdout = run.stdout
  } catch (err) {
    branch = null
    gitNote = `git status threw: ${String(err).slice(0, 80)}`

    return
  }
  if (exitCode !== 0) {
    branch = null
    gitNote = `git status exited ${exitCode}`

    return
  }
  const lines = stdout.split('\n')
  const head = lines.find(l => l.startsWith('# branch.head '))
  branch = head ? head.slice('# branch.head '.length).trim() : null
  if (branch === '(detached)') branch = null
  isDirty = lines.some(l => /^[12u?] /.test(l))
  const ab = lines.find(l => l.startsWith('# branch.ab '))
  isAhead = ab ? Number(ab.split(' ')[2] ?? '+0') > 0 : false
  gitNote = branch === null ? 'no branch.head line, or detached' : 'ok'
}

// The four token counts of the last response, which is the only place a mod can
// read them: `context.breakdown.apiUsage`, and the breakdown is computed only
// when asked for. `summary` estimates locally and sends no request.
//
// Called from `session.measure` and only when `cost` moved, which is the
// engine's own word for "a priced response landed". Sampling on a timer instead
// would miss responses and undercount; sampling on every measurement would
// double-count the same response.
const wantsTokens = () =>
  layout.input > 0 || layout.output > 0 || layout.cache > 0

async function sampleTokens($: EngineInterface) {
  if (!wantsTokens()) return
  try {
    const usage = await $.session.usage({ breakdown: 'summary' })
    const api = usage.context.breakdown?.apiUsage
    if (!api) return
    tokens = {
      input: tokens.input + api.input_tokens,
      output: tokens.output + api.output_tokens,
      cacheRead: tokens.cacheRead + api.cache_read_input_tokens,
      cacheWrite: tokens.cacheWrite + api.cache_creation_input_tokens,
    }
  } catch {
    // A breakdown the engine declines to compute is not worth failing a hook
    // the whole band draws from.
  }
}

// The fill as /context reports it: estimated locally over the transcript, no
// request sent. It is the only figure that exists right after a compaction.
// `context.percent` is "the last response's input against the window", and the
// engine does not hold a stale one -- it drops the field, so `usage.context` is
// `{ window }` and nothing else until the next response lands. Ban's session on
// 2026-10-19: /context said 9%, the band said 20% from before the compaction,
// and the backstop had asked, been given no `percent`, and kept what it had.
//
// It measures against the compaction window (`rawMaxTokens`), which can be
// smaller than `window`, so it may read a point or two above `percent` for the
// same transcript. That is also what /context shows, which is the number Ban
// compares the band against.
async function breakdownPercent($: EngineInterface): Promise<number | null> {
  try {
    const usage = await $.session.usage({ breakdown: 'summary' })
    const p = usage.context.breakdown?.percentage

    return typeof p === 'number' ? Math.round(p) : null
  } catch {
    return null
  }
}

async function setContext($: EngineInterface, percent: number, source: string) {
  contextPercent = percent
  contextSource = source
  contextAt = await $.clock.now()
}

// Effort is chosen outright, never nudged. Nudging needs a baseline, and the
// baseline was a guess: the engine does not hand a mod the session's effort
// until something reports it, so a relative press from an unknown start landed
// on `medium + 1 = high` and showed `(H)` for a session that was not on high.
// A list you pick from cannot be wrong about where it started.
//
// `null` is the first choice and means "no opinion": the band then reports
// whatever the session is doing, and `turn.step` passes every request through
// untouched.
//
// Declared up here, not inside `register`: `claude plugin validate` follows `$`
// only into a function declared at the top of the file, and refuses a closure it
// cannot trace. tsc was happy with it either way.
const EFFORT_CHOICES: (Effort | null)[] = [null, ...EFFORT_STEPS]

function cycleEffort($: EngineInterface) {
  const at = EFFORT_CHOICES.indexOf(effortOverride)
  effortOverride = EFFORT_CHOICES[(at + 1) % EFFORT_CHOICES.length] ?? null
  // Not stored. The layout is a preference that outlives the session; the
  // effort of the requests this session sends is not.
  $.ui.invalidate('ui.render')
}

// One press moves an item on: 1, 2, 3, 4, off, 1. One key per item and no
// cursor to keep track of, which is the whole reason the pane is shaped this
// way.
async function cycleItem($: EngineInterface, key: ItemKey) {
  layout = { ...layout, [key]: (layout[key] + 1) % (MAX_LINES + 1) }
  await $.store.set('layout', layout)
  $.ui.invalidate('ui.render')
}

async function resetLayout($: EngineInterface) {
  layout = { ...DEFAULT_LAYOUT }
  await $.store.set('layout', layout)
  $.ui.invalidate('ui.render')
}

async function toggleReset($: EngineInterface) {
  showReset = !showReset
  await $.store.set('showReset', showReset)
  $.ui.invalidate('ui.render')
}

// The countdown is the one cell that moves while nothing else does: every other
// figure is pushed or polled, and the band redraws when one lands. So it gets a
// tick of its own, one a minute, which is the countdown's own resolution and
// what turns the week's cell over. A redraw is a function call; while the
// countdown is off there is nothing to move.
function tickCountdown($: EngineInterface) {
  if (showReset || (layout.cache > 0 && cacheWarmAt !== null) || agentsRunning() > 0) $.ui.invalidate('ui.render')
}

// --- A compaction nothing told the band about --------------------------------
// Three hooks hear a compaction: `session.compact`, `classic.PostCompact`, and
// `session.measure` one response later. On a machine with managed settings, or
// a Team or Enterprise account, Claude Code 2.1.310 seats its bundled
// `cc-plugin-sec-default@builtin` outermost, and that module passes neither
// compaction event on: the engine logs `sl-mod: its session.compact hook was
// skipped. "cc-plugin-sec-default" runs first and sent the event on past it`,
// and the same for `classic.PostCompact`. vibe-island-on-arch, 2026-10-26:
// /compact took the transcript from 202k tokens to 15k and the band held 20%
// while /context said 6%. Neither hook of this mod's ever ran.
//
// A timer is the mod's own, and nothing seats itself in front of it. So the
// gauge checks its own premise every few seconds. The engine drops
// `context.percent` the moment a compaction lands and does not put it back
// until the next response, so a gauge that holds a number while the reading
// has none is exactly a gauge that missed a compaction -- and it takes the
// breakdown, as the hooks would have. The rest of the time the reading has a
// percent and the tick does nothing: one local call, no estimate, no redraw.
const RESYNC_MS = 10_000
async function resyncContext($: EngineInterface) {
  if (contextPercent === null) return
  try {
    const usage = await $.session.usage()
    if (typeof usage.context.percent === 'number') return

    const estimate = await breakdownPercent($)
    if (estimate === null || estimate === contextPercent) return
    await setContext($, estimate, 'tick breakdown')
    $.ui.invalidate('ui.render')
  } catch {
    // The reading is the engine's own and does not fail; if it ever does, the
    // gauge keeps what it has, which is what it did before this tick existed.
  }
}

// What the gauge does once something says a compaction has happened but not
// what it came down to. The breakdown is the live estimate and is taken as it
// comes. Failing that, the plain reading is taken only if it moved DOWN: it is
// the last response's figure, and the only way it is present here is if it has
// not caught up yet, in which case it is the pre-compaction one and writing it
// back would re-pin the stale number. `source` names the caller for /sl debug.
async function afterCompaction($: EngineInterface, source: string) {
  const estimate = await breakdownPercent($)
  if (estimate !== null) {
    await setContext($, estimate, `${source} breakdown`)
    $.ui.invalidate('ui.render')

    return
  }

  const usage = await $.session.usage()
  const now = usage.context.percent ?? null
  if (now !== null && (contextPercent === null || now < contextPercent)) {
    await setContext($, now, `${source} percent`)
    contextWindow = usage.context.window ?? contextWindow
    $.ui.invalidate('ui.render')
  }
}

// --- The guard: a risky shell command waits for you ---------------------------
// `rm -rf`, `git reset --hard`, `git clean` and a force push each throw
// something away that git or the disk will not give back. When Claude asks Bash
// for one, the call is held, what it would destroy is measured and drawn in the
// band -- this mod owns the band, so there is nothing to fight for it -- and the
// command runs only on `1`. `2`, Esc, an interrupted turn, an error here, or ten
// minutes of silence all refuse it, and Claude is told why so it does not try
// again. The idea, and the shape of the hold, are Blast Radius's, by Claude
// Code DevRel at Anthropic (Apache-2.0); the code here is this repo's own. See
// ACKNOWLEDGEMENTS.md.
//
// It reads the command text and does not parse shell: `$(...)`, `eval`,
// `bash -c "..."`, `xargs rm`, `find -delete` and scripts that call rm are not
// caught. It is a net, not a permission system; a hard block belongs in the
// permission rules.
type Risk =
  | { kind: 'rm'; label: string; targets: string[]; dir: string | null }
  | { kind: 'git-reset'; label: string; ref: string | null; dir: string | null }
  | { kind: 'git-clean'; label: string; args: string[]; dir: string | null }
  | { kind: 'git-push-force'; label: string; args: string[]; dir: string | null }
// What `1` keeps before a threatening command runs: copies of the paths, the
// work tree and HEAD as refs, or the remote head a force push would replace.
type Keep =
  | { kind: 'files'; paths: string[] }
  | { kind: 'git-reset' }
  | { kind: 'push'; ref: string; remote: string; branch: string }
// `threat` is false only when the measure found nothing a person would miss;
// a report that leaves it out, a failed measure included, is a threat.
type Report = {
  summary: string
  lines: string[]
  more: number
  note: string
  threat?: boolean
  keep?: Keep | null
  keepNote?: string
}
type Decision = 'run' | 'auto' | 'refuse' | 'interrupted' | 'timeout' | 'error'
type Held = { command: string; risk: Risk; report: Report | null; decision: Decision | null; autoAt: number | null; cwd: string | null }
// The call being held, or null. One at a time: a second risky call waits.
let held: Held | null = null
const GUARD_HOLD_MS = 10 * 60_000
const GUARD_POLL = ['sleep', '0.25'] as const
const GUARD_LIST = 3
// A command with nothing at risk runs by itself after this many seconds; null
// asks every time. Picked with `u` in /sl settings and kept in $.store.
const AUTO_RUN_CHOICES = [5, 10, 15, null] as const
type AutoRun = (typeof AUTO_RUN_CHOICES)[number]
let autoRunSec: AutoRun = 5
const autoRunName = (a: AutoRun) => (a === null ? 'off' : `${a}s`)
// Above this, nothing is kept and the report says so.
const GUARD_KEEP_MAX_KB = 500 * 1024
// Kept copies and refs older than this go at session.start.
const GUARD_KEEP_DAYS = 7
// How long the band offers `/sl undo` after a kept run.
const GUARD_UNDO_SHOW_MS = 10 * 60_000
const GUARD_LOG_MAX = 50
// A force push measured against a fetch older than this cannot say what the
// remote holds now.
const GUARD_FETCH_STALE_MS = 24 * 60 * 60_000
// Folders a build or an install makes again. Inside one, deleting is safe even
// when git ignores it; anything else gitignored (`.env`) is a threat.
const BUILD_DIRS = new Set([
  'node_modules', 'dist', 'build', 'out', '.next', '.nuxt', '.svelte-kit', '.turbo', '.parcel-cache',
  '.cache', 'target', 'coverage', '__pycache__', '.pytest_cache', '.mypy_cache', '.ruff_cache', '.venv',
  '.gradle', 'DerivedData', '.build', 'vendor', '.dart_tool', 'zig-cache', 'zig-out',
])
const inBuildDir = (path: string) => path.split('/').some(part => BUILD_DIRS.has(part))

// Words the shell would see, quotes honoured. Enough to read flags and paths.
const shellWords = (text: string): string[] => {
  const out: string[] = []
  const re = /"((?:[^"\\]|\\.)*)"|'([^']*)'|(\S+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) out.push(m[1] ?? m[2] ?? m[3] ?? '')

  return out
}

// Where a `cd` lands, relative to where the line was so far.
const joinDir = (dir: string | null, to: string | undefined) => {
  if (to === undefined || to === '~' || to.startsWith('/') || to.startsWith('~/')) return to ?? '~'

  return dir === null ? to : `${dir}/${to}`
}

// Words that sit in front of the real command and change nothing about it.
const WRAPPERS = new Set(['command', 'exec', 'env', 'nohup', 'time', 'then', 'do', 'else'])

// sudo's flags that take a value: `sudo -u root rm -rf x` runs rm, not root.
const SUDO_VALUE_FLAGS = new Set([
  '-u', '-g', '-C', '-D', '-h', '-p', '-r', '-t', '-U', '-T',
  '--user', '--group', '--chdir', '--close-from', '--host', '--prompt', '--role', '--type', '--other-user', '--command-timeout',
])

// The line cut into simple commands at `;`, `|`, `||`, `&`, `&&` and newlines,
// outside quotes only, with heredoc bodies left out: a commit message or a
// heredoc that says `rm -rf build` is text, not a command. `2>&1` and `&>` are
// redirections, not separators.
function splitCommands(command: string): string[] {
  const out: string[] = []
  let cur = ''
  let quote: string | null = null
  let heredocs: string[] = []
  let i = 0
  while (i < command.length) {
    const c = command[i] ?? ''
    const after = command[i + 1] ?? ''
    if (quote !== null) {
      if (c === '\\' && quote === '"') {
        cur += c + after
        i += 2
        continue
      }
      if (c === quote) quote = null
      cur += c
      i += 1
      continue
    }
    if (c === '\\') {
      cur += c + after
      i += 2
      continue
    }
    if (c === '"' || c === "'") {
      quote = c
      cur += c
      i += 1
      continue
    }
    if (c === '<' && after === '<' && command[i + 2] !== '<') {
      const m = /^<<-?\s*(['"]?)([A-Za-z0-9_]+)\1/.exec(command.slice(i))
      if (m !== null) {
        heredocs.push(m[2] ?? '')
        cur += m[0]
        i += m[0].length
        continue
      }
    }
    if (c === '\n') {
      out.push(cur)
      cur = ''
      i += 1
      for (const end of heredocs) {
        while (i < command.length) {
          const nl = command.indexOf('\n', i)
          const line = command.slice(i, nl === -1 ? command.length : nl)
          i = nl === -1 ? command.length : nl + 1
          if (line.replace(/^\t+/, '') === end) break
        }
      }
      heredocs = []
      continue
    }
    const prev = command[i - 1] ?? ''
    if (c === ';' || c === '|' || (c === '&' && prev !== '>' && prev !== '<' && after !== '>')) {
      out.push(cur)
      cur = ''
      i += (c === '|' || c === '&') && after === c ? 2 : 1
      continue
    }
    cur += c
    i += 1
  }
  out.push(cur)

  return out
}

// The first risky segment of a command line, or null. A `cd` earlier on the
// line moves where the next segment is measured.
function classifyCommand(command: string): Risk | null {
  let dir: string | null = null
  for (const raw of splitCommands(command)) {
    const words = shellWords(raw.trim().replace(/^[({\s]+/, '').replace(/[)}\s]+$/, ''))
    while (words.length > 0 && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0] ?? '')) words.shift()
    if (words[0] === 'sudo' || words[0] === 'doas') {
      words.shift()
      while (words.length > 0 && (words[0] ?? '').startsWith('-')) {
        const flag = words.shift() ?? ''
        if (flag === '--') break
        if (SUDO_VALUE_FLAGS.has(flag)) words.shift()
      }
    }
    while (words.length > 0 && WRAPPERS.has(words[0] ?? '')) words.shift()
    const [first, ...args] = words
    if (first === undefined) continue
    const cmd = first.replace(/^\\/, '')

    if (cmd === 'cd') {
      dir = joinDir(dir, args[0])
      continue
    }

    if (cmd === 'rm' || cmd.endsWith('/rm')) {
      const flags = args.filter(a => a.startsWith('-') && a !== '-')
      const recursive = flags.some(f => f === '--recursive' || (/^-[^-]/.test(f) && /[rR]/.test(f)))
      const force = flags.some(f => f === '--force' || (/^-[^-]/.test(f) && f.includes('f')))
      if (recursive || force) {
        return { kind: 'rm', label: `rm ${flags.join(' ')}`.trim(), targets: args.filter(a => !flags.includes(a)), dir }
      }
    }

    if (cmd === 'git') {
      let at = 0
      let gitDir = dir
      while (at < args.length && (args[at] ?? '').startsWith('-')) {
        if (args[at] === '-C' || args[at] === '-c') {
          if (args[at] === '-C') gitDir = joinDir(gitDir, args[at + 1])
          at += 2
        } else {
          at += 1
        }
      }
      const sub = args[at]
      const rest = args.slice(at + 1)
      if (sub === 'reset' && rest.includes('--hard')) {
        const ref = rest.find(a => !a.startsWith('-'))
        return { kind: 'git-reset', label: 'git reset --hard', ref: ref ?? null, dir: gitDir }
      }
      if (sub === 'clean') return { kind: 'git-clean', label: 'git clean', args: rest, dir: gitDir }
      if (
        sub === 'push' &&
        rest.some(a => a === '--force' || /^-[a-zA-Z]*f[a-zA-Z]*$/.test(a) || a.startsWith('--force-with-lease') || (a.startsWith('+') && a.length > 1))
      ) {
        return { kind: 'git-push-force', label: 'git push --force', args: rest, dir: gitDir }
      }
    }
  }

  return null
}

// The folder a `cd` names, absolute, or null when it is not there. The name is
// an argument to bash, never part of its source, so nothing in it runs.
async function resolveDir($: EngineInterface, from: string, dir: string): Promise<string | null> {
  const script = 'd="$1"; case "$d" in "~") d="$HOME";; "~/"*) d="$HOME/${d#\\~/}";; esac; cd -- "$d" 2>/dev/null && pwd -P'
  const run = await $.process.run(['bash', '-c', script, 'status-line-guard', dir], { cwd: from, timeoutMs: 5000 })
  const out = run.stdout.trim()

  return run.exitCode === 0 && out !== '' ? out : null
}

// Paths are arguments to bash, never source. A glob is expanded by the shell
// itself, with nullglob so a miss is nothing rather than the pattern; a
// relative path gets ./ in front so find never reads a file name as an action.
const RM_SCRIPT = [
  'shopt -s nullglob dotglob',
  'found=()',
  'for p in "$@"; do',
  '  case "$p" in "~") p="$HOME";; "~/"*) p="$HOME/${p#\\~/}";; esac',
  '  case "$p" in *[\\*\\?\\[]*) for m in $p; do found+=("$m"); done;; *) if [ -e "$p" ] || [ -L "$p" ]; then found+=("$p"); fi;; esac',
  'done',
  'if [ "${#found[@]}" -eq 0 ]; then echo "0 0 0"; exit 0; fi',
  'for i in "${!found[@]}"; do case "${found[$i]}" in /*|./*|../*) ;; *) found[$i]="./${found[$i]}";; esac; done',
  'n=$(find "${found[@]}" -type f -o -type l 2>/dev/null | wc -l | tr -d " ")',
  'kb=$(du -skc "${found[@]}" 2>/dev/null | tail -n 1 | cut -f1)',
  'echo "$n $(( ${kb:-0} * 1024 )) ${#found[@]}"',
  `find "\${found[@]}" -type f -o -type l 2>/dev/null | head -n ${GUARD_LIST}`,
].join('\n')

// Each found path made absolute, with the home folder and the temp folder
// first, so the threat test compares like with like (macOS's /tmp is
// /private/tmp). Same expansion rules as RM_SCRIPT.
const RM_PATHS_SCRIPT = [
  'shopt -s nullglob dotglob',
  'printf "H\\t%s\\n" "$(cd ~ 2>/dev/null && pwd -P)"',
  'printf "T\\t%s\\n" "$(cd "${TMPDIR:-/tmp}" 2>/dev/null && pwd -P)"',
  'for p in "$@"; do',
  '  case "$p" in "~") p="$HOME";; "~/"*) p="$HOME/${p#\\~/}";; esac',
  '  matches=()',
  '  case "$p" in *[\\*\\?\\[]*) for m in $p; do matches+=("$m"); done;; *) if [ -e "$p" ] || [ -L "$p" ]; then matches+=("$p"); fi;; esac',
  '  for m in "${matches[@]}"; do',
  '    b=$(basename -- "$m")',
  '    case "$b" in .|..|/) a=$(cd -- "$m" 2>/dev/null && pwd -P) && printf "P\\t%s\\n" "$a"; continue;; esac',
  '    a=$(cd -- "$(dirname -- "$m")" 2>/dev/null && pwd -P) || continue',
  '    printf "P\\t%s/%s\\n" "${a%/}" "$b"',
  '  done',
  'done',
].join('\n')

// Copies the paths into status-line's own trash before the command runs, so
// the command itself runs exactly as written: an `rm -r` that found its target
// gone would fail. The trash is a folder of this mod's, the same on macOS and
// Linux, so /sl undo knows where everything went. Prints `from<TAB>copy` a path,
// then `DIR<TAB>folder`. Exit 3: over the size cap.
const KEEP_FILES_SCRIPT = [
  'case "$(uname -s)" in Darwin) base="$HOME/Library/Caches";; *) base="${XDG_CACHE_HOME:-$HOME/.cache}";; esac',
  'dir="$base/status-line/trash/$1"; max="$2"; shift 2',
  'kb=$(du -skc -- "$@" 2>/dev/null | tail -n 1 | cut -f1)',
  'if [ "${kb:-0}" -gt "$max" ]; then echo "over the size cap: $(( ${kb:-0} / 1024 )) MB"; exit 3; fi',
  'mkdir -p -- "$dir" || exit 4',
  'i=0',
  'for p in "$@"; do',
  '  i=$((i + 1))',
  '  mkdir -p -- "$dir/$i" || exit 4',
  '  cp -RPp -- "$p" "$dir/$i/" || exit 5',
  '  printf "%s\\t%s\\n" "$p" "$dir/$i/$(basename -- "$p")" | tee -a "$dir/manifest.tsv"',
  'done',
  'printf "DIR\\t%s\\n" "$dir"',
].join('\n')

// Moves kept copies back where they came from; a path that exists again is
// left alone and said. Arguments are pairs: original, copy.
const UNDO_FILES_SCRIPT = [
  'while [ "$#" -ge 2 ]; do',
  '  from="$1"; copy="$2"; shift 2',
  '  if [ -e "$from" ] || [ -L "$from" ]; then printf "skipped\\t%s\\n" "$from"; continue; fi',
  '  if [ ! -e "$copy" ] && [ ! -L "$copy" ]; then printf "missing\\t%s\\n" "$from"; continue; fi',
  '  mkdir -p -- "$(dirname -- "$from")" && mv -- "$copy" "$from" && printf "restored\\t%s\\n" "$from" || printf "failed\\t%s\\n" "$from"',
  'done',
].join('\n')

// Trash folders past their days, by modification time.
const EXPIRE_TRASH_SCRIPT = [
  'case "$(uname -s)" in Darwin) base="$HOME/Library/Caches";; *) base="${XDG_CACHE_HOME:-$HOME/.cache}";; esac',
  'dir="$base/status-line/trash"',
  '[ -d "$dir" ] || exit 0',
  'find "$dir" -mindepth 1 -maxdepth 1 -type d -mtime "+$1" -exec rm -rf -- {} +',
].join('\n')

const bytes = (n: number) => {
  if (!Number.isFinite(n) || n < 1024) return `${n || 0} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = n
  let i = -1
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i += 1
  }

  return `${v.toFixed(v < 10 ? 1 : 0)} ${units[i]}`
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

// What the command would do, in a sentence and a short list. Never throws: a
// measurement that failed is said, not hidden, and the command is still held.
async function measureRisk($: EngineInterface, risk: Risk, cwd: string): Promise<Report> {
  try {
    if (risk.kind === 'rm') {
      if (risk.targets.length === 0) return { summary: 'rm with no paths', lines: [], more: 0, note: 'nothing to expand', threat: false }
      // A variable or a command substitution is filled in by the shell when the
      // command runs; measured as written it matches nothing and would read as harmless.
      const expands = risk.targets.filter(t => /[$`]/.test(t))
      if (expands.length > 0) {
        return {
          summary: `can't measure: ${expands.join(' ')} expands at run time`,
          lines: [],
          more: 0,
          note: 'the shell fills it in when the command runs; check what it holds before you press 1',
        }
      }
      const run = await $.process.run(['bash', '-c', RM_SCRIPT, 'status-line-guard', ...risk.targets], { cwd, timeoutMs: 15000 })
      const [head = '0 0 0', ...names] = run.stdout.split('\n').filter(l => l !== '')
      const [files = 0, size = 0, found = 0] = head.split(' ').map(Number)
      if (found === 0) return { summary: `delete nothing: no file matches ${risk.targets.join(' ')}`, lines: [], more: 0, note: 'the paths are not there', threat: false }
      if (files === 0) return { summary: `delete ${plural(found, 'empty path')}`, lines: [], more: 0, note: risk.targets.join(' '), threat: false }
      const summary = `delete ${plural(files, 'file')} ${ICON.dot} ${bytes(size)}`
      const shown = names.map(n => n.replace(/^\.\//, ''))
      const judged = await judgeDeletes($, risk.targets, cwd)
      const keepSize = judged.threat ? await sizeOf($, judged.keep, cwd) : 0
      const tooBig = keepSize > GUARD_KEEP_MAX_KB * 1024

      return {
        summary,
        lines: shown,
        more: Math.max(0, files - names.length),
        note: judged.threat ? judged.reasons.join('; ') : judged.reasons.join('; ') || 'nothing here that git or a rebuild cannot bring back',
        threat: judged.threat,
        keep: judged.threat && !tooBig && judged.keep.length > 0 ? { kind: 'files', paths: judged.keep } : null,
        keepNote: tooBig ? overCap(keepSize) : judged.keep.length === 0 ? "won't be kept: the paths could not be resolved" : '',
      }
    }

    if (risk.kind === 'git-clean') {
      const flags: string[] = []
      const paths: string[] = []
      for (let i = 0; i < risk.args.length; i += 1) {
        const a = risk.args[i] ?? ''
        if (a === '--') {
          paths.push(...risk.args.slice(i + 1))
          break
        }
        if (a === '-e' || a === '--exclude') {
          flags.push(a, risk.args[i + 1] ?? '')
          i += 1
        } else if (a.startsWith('--exclude=') || /^-e./.test(a)) {
          flags.push(a)
        } else if (/^-[a-zA-Z]+$/.test(a)) {
          // -n is added below; -f, -i and -q would change the dry run.
          const kept = a.replace(/[finq]/g, '')
          if (kept !== '-') flags.push(kept)
        } else if (!a.startsWith('-')) {
          paths.push(a)
        }
      }
      const run = await $.process.run(['git', 'clean', '-n', ...flags, '--', ...paths], { cwd, timeoutMs: 15000 })
      if (run.exitCode !== 0) return { summary: 'git clean (could not dry-run it)', lines: [], more: 0, note: run.stderr.trim().slice(0, 160) }
      const gone = run.stdout.split('\n').filter(l => l.startsWith('Would remove ')).map(l => l.slice('Would remove '.length))

      if (gone.length === 0) return { summary: 'remove nothing: no untracked file matches', lines: [], more: 0, note: '', threat: false }
      const kept = gone.map(g => `${cwd.replace(/\/+$/, '')}/${g.replace(/\/+$/, '')}`)
      const keepSize = await sizeOf($, kept, cwd)
      const tooBig = keepSize > GUARD_KEEP_MAX_KB * 1024

      return {
        summary: `remove ${plural(gone.length, 'untracked path')}`,
        lines: gone.slice(0, GUARD_LIST),
        more: Math.max(0, gone.length - GUARD_LIST),
        note: 'untracked files are not in git and cannot be recovered',
        threat: true,
        keep: tooBig ? null : { kind: 'files', paths: kept },
        keepNote: tooBig ? overCap(keepSize) : '',
      }
    }

    if (risk.kind === 'git-push-force') {
      const positional = risk.args.filter(a => !a.startsWith('-'))
      const remote = positional[0] ?? 'origin'
      const spec = (positional[1] ?? '').replace(/^\+/, '')
      let [source, branch] = spec.includes(':') ? spec.split(':') : [spec, spec]
      branch = (branch ?? '').replace(/^refs\/heads\//, '')
      if (branch === '' || branch === 'HEAD') {
        const head = await $.process.run(['git', 'rev-parse', '--abbrev-ref', 'HEAD'], { cwd, timeoutMs: 10000 })
        branch = head.stdout.trim()
        source = 'HEAD'
      }
      source = source || 'HEAD'
      const ref = `${remote}/${branch}`
      const known = await $.process.run(['git', 'rev-parse', '--verify', '--quiet', ref], { cwd, timeoutMs: 10000 })
      if (known.exitCode !== 0) {
        return {
          summary: `force-push to ${ref}`,
          lines: [],
          more: 0,
          note: `no local copy of ${ref}, so the dropped commits cannot be listed; git fetch first`,
          threat: true,
          keep: null,
          keepNote: `won't be kept: there is no local copy of ${ref} to keep`,
        }
      }
      const log = await $.process.run(['git', 'log', '--oneline', '--no-decorate', `${source}..${ref}`], { cwd, timeoutMs: 15000 })
      const dropped = log.stdout.split('\n').filter(l => l !== '')

      const fetchAge = await lastFetchAge($, cwd)
      const stale = fetchAge === null || fetchAge > GUARD_FETCH_STALE_MS
      const staleNote = fetchAge === null ? 'never fetched here, so the remote may hold commits this cannot see' : `last fetch ${elapsed(fetchAge)} ago, so the remote may hold commits this cannot see`

      return {
        summary: dropped.length === 0 ? `force-push to ${ref}: drops no commits` : `force-push to ${ref}: drops ${plural(dropped.length, 'commit')}`,
        lines: dropped.slice(0, GUARD_LIST),
        more: Math.max(0, dropped.length - GUARD_LIST),
        note: [dropped.length === 0 ? '' : `on ${ref} and not on ${source}, as of the last fetch`, stale ? staleNote : ''].filter(n => n !== '').join('; '),
        threat: dropped.length > 0 || stale,
        keep: { kind: 'push', ref, remote, branch },
        keepNote: '',
      }
    }

    // git reset --hard: staged and unstaged changes both go, and with a ref the
    // commits between it and HEAD leave the branch too.
    const status = await $.process.run(['git', 'status', '--porcelain'], { cwd, timeoutMs: 15000 })
    if (status.exitCode !== 0) return { summary: `${risk.label} (not a git repo here?)`, lines: [], more: 0, note: status.stderr.trim().slice(0, 160) }
    const rows = status.stdout.split('\n').filter(l => l.length > 3 && !l.startsWith('??'))
    const stat = await $.process.run(['git', 'diff', '--shortstat', 'HEAD'], { cwd, timeoutMs: 15000 })
    let leaving: string[] = []
    let refNote = ''
    if (risk.ref !== null && risk.ref !== 'HEAD') {
      if (/[$`]/.test(risk.ref)) {
        refNote = `${risk.ref} expands at run time, so the commits it drops could not be listed`
      } else {
        const log = await $.process.run(['git', 'log', '--oneline', '--no-decorate', `${risk.ref}..HEAD`, '--'], { cwd, timeoutMs: 15000 })
        if (log.exitCode === 0) leaving = log.stdout.split('\n').filter(l => l !== '')
        else refNote = `git does not know ${risk.ref}, so the commits it drops could not be listed`
      }
    }
    const parts: string[] = []
    if (rows.length > 0) parts.push(`discard uncommitted changes in ${plural(rows.length, 'file')}`)
    if (leaving.length > 0) parts.push(`move the branch back ${plural(leaving.length, 'commit')}`)
    const shown = [...leaving.map(l => `commit ${l}`), ...rows.map(l => `${l.slice(0, 2)} ${l.slice(3)}`)]
    const notes = [
      stat.stdout.trim() === '' ? '' : `${stat.stdout.trim()}; uncommitted changes cannot be recovered`,
      leaving.length > 0 ? `the commits stay in the reflog for a while (git reflog)` : '',
      refNote,
    ].filter(n => n !== '')

    return {
      summary: parts.length === 0 ? 'discard nothing: no uncommitted changes, no commits leave the branch' : parts.join(' and '),
      lines: shown.slice(0, GUARD_LIST),
      more: Math.max(0, shown.length - GUARD_LIST),
      note: notes.join('; '),
      threat: parts.length > 0 || refNote !== '',
      keep: { kind: 'git-reset' },
      keepNote: '',
    }
  } catch (error) {
    return { summary: `${risk.label} (could not measure it)`, lines: [], more: 0, note: String((error as Error)?.message ?? error).slice(0, 160) }
  }
}

// Whether deleting these targets loses anything: a threat is the home folder,
// the root or the repo root; a file git does not hold clean (untracked,
// changed, or gitignored, since `.env` is gitignored); or a path outside git
// altogether. Safe: temp folders, gitignored build output below the repo root,
// and files git holds unchanged. A folder name only counts below the repo
// root and only for what git ignores, so a repo under ~/build/ or a changed
// file in a committed vendor/ is judged like anything else. `keep` is the
// targets that make it a threat, the only ones worth a copy.
async function judgeDeletes($: EngineInterface, targets: string[], cwd: string): Promise<{ threat: boolean; reasons: string[]; paths: string[]; keep: string[] }> {
  const run = await $.process.run(['bash', '-c', RM_PATHS_SCRIPT, 'status-line-guard', ...targets], { cwd, timeoutMs: 15000 })
  const rows = run.stdout.split('\n').filter(l => l !== '')
  const home = rows.find(r => r.startsWith('H\t'))?.slice(2) ?? ''
  const tmp = rows.find(r => r.startsWith('T\t'))?.slice(2) ?? ''
  const paths = rows.filter(r => r.startsWith('P\t')).map(r => r.slice(2))
  const reasons: string[] = []
  const top = await $.process.run(['git', 'rev-parse', '--show-toplevel'], { cwd, timeoutMs: 10000 })
  const root = top.exitCode === 0 ? top.stdout.trim() : ''
  const tmpRoots = ['/tmp', '/private/tmp', '/var/tmp', tmp].filter(t => t !== '' && t !== '/')
  const underTmp = (path: string) => tmpRoots.some(t => path === t || path.startsWith(`${t}/`))

  const inGit: string[] = []
  const keep = new Set<string>()
  const threat = (path: string, reason: string) => {
    reasons.push(reason)
    keep.add(path)
  }
  for (const path of paths) {
    if (path === '/' || path === home) threat(path, `deletes ${path === '/' ? 'the root' : 'your home folder'}`)
    else if (root !== '' && path === root) threat(path, 'deletes the whole repository')
    else if (underTmp(path)) continue
    else if (root !== '' && path.startsWith(`${root}/`)) inGit.push(path)
    else threat(path, `${path} is not in git`)
  }
  if (inGit.length > 0) {
    const status = await $.process.run(
      ['git', '-c', 'core.quotePath=false', 'status', '--porcelain', '--ignored', '--untracked-files=all', '--', ...inGit],
      { cwd: root, timeoutMs: 15000 },
    )
    if (status.exitCode !== 0) reasons.push('git could not say what is tracked')
    if (status.exitCode !== 0) inGit.forEach(path => keep.add(path))
    for (const line of status.stdout.split('\n')) {
      if (line.length < 4) continue
      const code = line.slice(0, 2)
      const file = line.slice(3)
      if (code === '!!' && inBuildDir(file)) continue
      // The target this status line falls under; a folder target covers its files.
      const abs = `${root}/${file.replace(/\/+$/, '')}`
      const target = inGit.find(t => abs === t || abs.startsWith(`${t}/`) || t.startsWith(`${abs}/`)) ?? abs
      threat(target, code === '!!' ? `gitignored: ${file}` : code === '??' ? `untracked: ${file}` : `uncommitted changes: ${file}`)
    }
  }
  if (paths.length === 0) reasons.push('the paths could not be resolved')
  const shown = reasons.slice(0, 3)
  if (reasons.length > 3) shown.push(`${reasons.length - 3} more`)

  return { threat: reasons.length > 0, reasons: shown, paths, keep: [...keep] }
}

// Bytes on disk under these paths, measured as RM_SCRIPT measures a delete.
async function sizeOf($: EngineInterface, paths: string[], cwd: string): Promise<number> {
  if (paths.length === 0) return 0
  const run = await $.process.run(['bash', '-c', RM_SCRIPT, 'status-line-guard', ...paths], { cwd, timeoutMs: 15000 })
  const [, size = 0] = (run.stdout.split('\n')[0] ?? '').split(' ').map(Number)

  return Number.isFinite(size) ? size : 0
}

const overCap = (size: number) => `won't be kept: ${bytes(size)} is over the ${GUARD_KEEP_MAX_KB / 1024} MB cap`

// How long ago this repo last fetched, from FETCH_HEAD's time, or null.
async function lastFetchAge($: EngineInterface, cwd: string): Promise<number | null> {
  try {
    const common = await $.process.run(['git', 'rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd, timeoutMs: 10000 })
    if (common.exitCode !== 0) return null
    const entry = (await $.fs.list(common.stdout.trim())).find(f => f.name === 'FETCH_HEAD')
    if (entry === undefined) return null

    return Math.max(0, (await $.clock.now()) - entry.mtimeMs)
  } catch {
    return null
  }
}

// A sortable stamp that is also a valid ref and folder name.
const keepStamp = (at: number) => new Date(at).toISOString().replace(/[-:]/g, '').replace(/\..*$/, '')

// What /sl undo puts back: copies to move home, or git commands to print.
type Undo =
  | { at: number; kind: 'files'; dir: string; pairs: [string, string][] }
  | { at: number; kind: 'git'; text: string }
let lastUndo: Undo | null = null
// The last command that ran by itself, shown on the band for a while after so
// an auto-run is never silent.
let lastAuto: { at: number; label: string; summary: string } | null = null
const GUARD_AUTO_SHOW_MS = 10_000

// Keeps what a threatening command would destroy, before it runs. Never throws.
async function keepBeforeRun($: EngineInterface, keep: Keep, cwd: string, at: number): Promise<{ undo: Undo } | { error: string }> {
  const stamp = keepStamp(at)
  try {
    if (keep.kind === 'files') {
      const run = await $.process.run(['bash', '-c', KEEP_FILES_SCRIPT, 'status-line-guard', stamp, String(GUARD_KEEP_MAX_KB), ...keep.paths], { cwd, timeoutMs: 120000 })
      if (run.exitCode !== 0) return { error: run.stdout.trim() || run.stderr.trim().slice(0, 160) || `copy failed (exit ${run.exitCode})` }
      const rows = run.stdout.split('\n').filter(l => l !== '')
      const dir = rows.find(r => r.startsWith('DIR\t'))?.slice(4) ?? ''
      const pairs = rows.filter(r => !r.startsWith('DIR\t')).map(r => r.split('\t') as [string, string])

      return { undo: { at, kind: 'files', dir, pairs } }
    }
    const git = (args: string[]) => $.process.run(['git', ...args], { cwd, timeoutMs: 15000 })
    if (keep.kind === 'git-reset') {
      const head = (await git(['rev-parse', 'HEAD'])).stdout.trim()
      const stash = (await git(['stash', 'create'])).stdout.trim()
      if (head === '') return { error: 'no HEAD to keep' }
      const base = `refs/status-line/guard/${stamp}`
      if ((await git(['update-ref', `${base}/head`, head])).exitCode !== 0) return { error: 'git update-ref failed' }
      if (stash !== '' && (await git(['update-ref', `${base}/stash`, stash])).exitCode !== 0) return { error: 'git update-ref failed' }
      const text = [`git reset --hard ${base}/head`, ...(stash === '' ? [] : [`git stash apply ${base}/stash`])].join(' && ')

      return { undo: { at, kind: 'git', text } }
    }
    const sha = (await git(['rev-parse', '--verify', '--quiet', keep.ref])).stdout.trim()
    if (sha === '') return { error: `no local copy of ${keep.ref}` }
    const name = `refs/status-line/pushed-over/${stamp}`
    if ((await git(['update-ref', name, sha])).exitCode !== 0) return { error: 'git update-ref failed' }

    return { undo: { at, kind: 'git', text: `git push --force-with-lease ${keep.remote} ${name}:refs/heads/${keep.branch}` } }
  } catch (error) {
    return { error: String((error as Error)?.message ?? error).slice(0, 160) }
  }
}

// The last decisions, kept across sessions for /sl debug and /sl guard log.
type GuardLogEntry = { at: number; decision: Decision; command: string; measure: string; kept?: string }
async function logDecision($: EngineInterface, entry: GuardLogEntry) {
  try {
    const was = await $.store.get('guardLog')
    const list = Array.isArray(was) ? (was as GuardLogEntry[]) : []
    await $.store.set('guardLog', [...list, { ...entry, command: entry.command.slice(0, 300) }].slice(-GUARD_LOG_MAX))
  } catch {
    // a log that cannot be written is not worth a refused command
  }
}

async function readLog($: EngineInterface): Promise<GuardLogEntry[]> {
  const was = await $.store.get('guardLog')

  return Array.isArray(was) ? (was as GuardLogEntry[]) : []
}

const logLine = (l: GuardLogEntry) =>
  `${new Date(l.at).toISOString().replace('T', ' ').replace(/\..*$/, '')} ${l.decision.padEnd(11)} ${l.command.replace(/\s+/g, ' ').slice(0, 80)} -- ${l.measure}${l.kept ? ` -- kept: ${l.kept}` : ''}`

async function undoLast($: EngineInterface): Promise<{ text: string }> {
  const undo = lastUndo ?? ((await $.store.get('guardUndo')) as Undo | undefined) ?? null
  if (undo === null) return { text: 'Nothing to undo: the guard has kept nothing.' }
  if (undo.kind === 'git') return { text: `The guard kept a ref. To put it back, run:\n  ${undo.text}` }
  const run = await $.process.run(['bash', '-c', UNDO_FILES_SCRIPT, 'status-line-guard', ...undo.pairs.flat()], { timeoutMs: 120000 })
  const rows = run.stdout.split('\n').filter(l => l !== '').map(l => l.split('\t'))
  lastUndo = null
  await $.store.set('guardUndo', null)
  $.ui.invalidate('ui.render')
  const said = rows.map(([what, path]) =>
    what === 'restored' ? `restored ${path}` : what === 'skipped' ? `left ${path}: something is there again` : what === 'missing' ? `lost ${path}: the copy is gone` : `could not restore ${path}`,
  )

  return { text: said.length > 0 ? said.join('\n') : 'Nothing was restored.' }
}

// Kept copies and refs past their days go when a session starts. Refs live in
// each repo, so only the one this session opens in is swept.
async function expireKept($: EngineInterface, cwd: string) {
  try {
    await $.process.run(['bash', '-c', EXPIRE_TRASH_SCRIPT, 'status-line-guard', String(GUARD_KEEP_DAYS)], { timeoutMs: 30000 })
    const refs = await $.process.run(['git', 'for-each-ref', '--format=%(refname)', 'refs/status-line/'], { cwd, timeoutMs: 10000 })
    const cutoff = keepStamp((await $.clock.now()) - GUARD_KEEP_DAYS * 24 * 60 * 60_000)
    for (const ref of refs.stdout.split('\n')) {
      const stamp = /refs\/status-line\/[^/]+\/(\d{8}T\d{6})/.exec(ref)?.[1]
      if (stamp !== undefined && stamp < cutoff) await $.process.run(['git', 'update-ref', '-d', ref], { cwd, timeoutMs: 10000 })
    }
  } catch {
    // nothing to sweep, or not a repo
  }
}

const guardRefusal = (label: string, summary: string, why: string) =>
  `status-line guard held this command and did not run it: ${why}. It would have: ${summary}. Do not retry it unless the user asks you to.`

async function toggleGuard($: EngineInterface) {
  guardOn = !guardOn
  await $.store.set('guard', guardOn)
  $.ui.invalidate('ui.render')
}

async function cycleAutoRun($: EngineInterface) {
  autoRunSec = AUTO_RUN_CHOICES[(AUTO_RUN_CHOICES.indexOf(autoRunSec) + 1) % AUTO_RUN_CHOICES.length] ?? null
  await $.store.set('guardAutoRun', autoRunName(autoRunSec))
  $.ui.invalidate('ui.render')
}

async function cycleCtWarn($: EngineInterface) {
  ctWarn = CT_WARN_CHOICES[(CT_WARN_CHOICES.indexOf(ctWarn) + 1) % CT_WARN_CHOICES.length] ?? null
  await $.store.set('ctWarn', ctWarnName(ctWarn))
  $.ui.invalidate('ui.render')
}

async function toggleColdGate($: EngineInterface) {
  coldGateOn = !coldGateOn
  await $.store.set('coldGate', coldGateOn)
  $.ui.invalidate('ui.render')
}

// The reason a dropped prompt shows. The size is the last response's input --
// what the next request re-reads -- and absent before any response has landed.
const coldReason = (coldFor: string, size: number | undefined) =>
  `status-line cold gate: the prompt cache has been cold for ${coldFor}, so this request re-reads ${
    size === undefined ? 'the whole transcript' : `about ${tk(size)} tokens`
  } at the uncached price before it answers. Enter again sends it as it is; /clear starts a fresh window if this is a new task. Esc empties the box; /sl restore brings the text back.`

const rememberDropped = async ($: EngineInterface, at: number, text: string) => {
  coldDropped = { at, text }
  await $.store.set('coldDropped', coldDropped)
}
const forgetDropped = async ($: EngineInterface) => {
  coldDropped = null
  await $.store.set('coldDropped', null)
}

// Puts the dropped prompt back in the box. The text stays saved until the box
// has taken it: under a dialog, or with no box, the fill is refused.
async function restoreDropped($: EngineInterface) {
  if (coldDropped === null) {
    return { text: 'Nothing to restore: the cold gate has not dropped a prompt, or the one it dropped was sent.' }
  }
  const filled = await $.prompt.fill({ text: coldDropped.text })
  if (!filled.isFilled) {
    return { text: `The prompt box did not take it${filled.refusal ? ` (${filled.refusal})` : ''}; the text is still saved, so try again.` }
  }
  const said = `Back in the box: the ${coldDropped.text.length}-character prompt the cold gate dropped at ${new Date(coldDropped.at).toISOString()}.`
  await forgetDropped($)

  return { text: said }
}

// --- Turning state into cells ------------------------------------------------
// Pure data: a colour and a string, no elements. Both the band and the settings
// pane's preview build from this, so the preview cannot describe a row the band
// is not drawing.
// `tail` is a second run of text in the same cell, in its own colour: the reset
// after a bar, which must not borrow the bar's colour or it reads as part of the
// quota.
// `label` is the word in front, `ct` or `5h`: drawn muted, so the colour sits
// on the figure and a figure that turns amber stands out from its neighbours.
type Part = { fg: string; text: string; label?: string; tail?: { fg: string; text: string } }
const plain = (p: Part) => `${p.label ? `${p.label} ` : ''}${p.text}${p.tail ? ` ${p.tail.text}` : ''}`
// How hard a line has been squeezed to fit, from 0 (as wide as it likes) to
// FIT_LEVELS. Each step keeps every figure and drops only what the next one
// can live without:
//   1  the quota and cache bars: `5h 8%` for `5h ▰▱▱▱▱ 8%`
//   2  the effort bar, leaving `(M)`; a folder name past 12 characters is cut
//   3  the icons, which only decorate: `Fable 5.2 (M)` reads as a model and
//      `main ✓` as a branch without them; the version turns `⌂ 0.5.6` into
//      `v0.5.6`, the one cell that needs a word to say what it is
//   4  the reset on the week and on a per-model week
//   5  the reset on the five hours, the one a person waits on, so it goes last
// Past 5 the line wraps between cells. `/sl debug` still prints every reset.
const FIT_LEVELS = 5
const ICONLESS = 3
// An identity cell's icon and the gap after it, or nothing once the line has
// dropped its icons.
const iconOf = (ctx: Ctx, icon: string, gap = '  ') => (levelOf(ctx) >= ICONLESS ? '' : `${icon}${gap}`)
type Ctx = { folder: string; model: string; windows: Window[]; now: number; level?: number }
const levelOf = (ctx: Ctx) => ctx.level ?? 0

// The two windows you wait out carry their reset after the percent, in the
// bar's colour. The five-hour one counts down, `↻2h14m`: you will still be here
// when it comes round. The week is days off, so its cell turns over each minute
// between the countdown, `↻3d15h`, and the date, `↻Oct 6 11:00pm` -- the one
// you would put in a calendar. Off by the `reset` key in /sl settings, and
// absent -- not `↻?` -- when the reading did not say.
//
// Its colour follows how far off the reset is, as a share of the window's own
// length -- within the hour for 5h, within the day and a bit for 7d -- and it is
// never green, amber or red: those are the quota's colours, and a red countdown
// next to a green bar would read as a quota in trouble.
const WINDOW_MS: Partial<Record<ItemKey, number>> = {
  five_hour: 5 * 3_600_000,
  seven_day: 7 * 86_400_000,
}
const resetColor = (left: number, window: number) =>
  left <= window * 0.2 ? CYAN : left <= window * 0.6 ? BLUE : FG
const resetFor = (w: Window, now: number, level = 0): Part['tail'] => {
  if (!showReset || typeof w.resetsAt !== 'number') return undefined
  const item = itemForWindow(w)
  if (level >= 5 || (level >= 4 && item !== 'five_hour')) return undefined
  const compact = level >= 1
  const window = WINDOW_MS[item]
  if (window === undefined) return undefined
  const fg = resetColor(w.resetsAt - now, window)
  if (item === 'five_hour') return { fg, text: `${ICON.reset}${countdown(w.resetsAt, now)}` }
  // Odd minutes show the date. The tick below fires once a minute, so each tick
  // lands on the other face. A compact line keeps to the countdown, the shorter
  // of the two.
  const date = !compact && Math.floor(now / 60_000) % 2 === 1

  return { fg, text: `${ICON.reset}${date ? calendar(w.resetsAt) : countdown(w.resetsAt, now)}` }
}

function partsFor(key: ItemKey, ctx: Ctx): Part[] {
  if (key === 'dir') {
    const folder = levelOf(ctx) >= 2 && [...ctx.folder].length > 12 ? `${[...ctx.folder].slice(0, 11).join('')}\u{2026}` : ctx.folder

    return [{ fg: BLUE, text: `${iconOf(ctx, ICON.folder)}${folder}` }]
  }

  if (key === 'model') {
    // Draw the override when there is one, so the row shows what will be sent
    // rather than what was last seen.
    const eff = effortBar(effortOverride ?? effort)
    const name = modelName(ctx.model)

    return [
      {
        fg: PINK,
        text: !eff
          ? `${iconOf(ctx, ICON.model)}${name}`
          : levelOf(ctx) >= 2
            ? `${iconOf(ctx, ICON.model)}${name} (${eff.letter})`
            : `${iconOf(ctx, ICON.model)}${name} ${eff.bar} (${eff.letter})`,
      },
    ]
  }

  if (key === 'git') {
    if (branch === null) return []

    return [
      {
        fg: isDirty ? AMBER : isAhead ? CYAN : GREEN,
        text: `${iconOf(ctx, ICON.branch)}${branch} ${isDirty ? ICON.dirty : isAhead ? ICON.ahead : ICON.clean}`,
      },
    ]
  }

  if (key === 'version') {
    if (projectVersion === null) return []

    return [
      {
        fg: FG,
        text: levelOf(ctx) >= ICONLESS ? `${/^v/i.test(projectVersion) ? '' : 'v'}${projectVersion}` : `${ICON.version} ${projectVersion}`,
      },
    ]
  }

  if (key === 'context') {
    if (contextPercent === null) return []

    return [
      {
        fg: ctColor(contextPercent),
        label: 'ct',
        text: levelOf(ctx) >= 1 ? `${contextPercent}%` : `${bar(contextPercent)} ${contextPercent}%`,
      },
    ]
  }

  if (key === 'input') {
    if (tokens.input === 0) return []

    return [{ fg: FG, label: 'i', text: tk(tokens.input) }]
  }

  if (key === 'output') {
    if (tokens.output === 0) return []

    return [{ fg: FG, label: 'o', text: tk(tokens.output) }]
  }

  if (key === 'cache') {
    const parts: Part[] = []
    // Nothing until the first request: before it there is no cache to time.
    if (cacheWarmAt !== null) {
      const expiresAt = cacheWarmAt + CACHE_TTL_MS
      const left = expiresAt - ctx.now
      if (left <= 0) {
        // While the gate has asked, the cell says what answers it.
        parts.push({ fg: RED, label: 'cache', text: coldAskedAt !== null && levelOf(ctx) < 1 ? 'cold: enter sends it' : 'cold' })
      } else {
        // The bar drains: five segments of the hour left, rounded up like the
        // quotas, so a minute left still shows one.
        const fg = left <= CACHE_RED_MS ? RED : left <= CACHE_AMBER_MS ? AMBER : GREEN
        const time = countdown(expiresAt, ctx.now)
        parts.push({
          fg,
          label: 'cache',
          text: levelOf(ctx) >= 1 ? time : `${bar((left / CACHE_TTL_MS) * 100)} ${time}`,
        })
      }
    }
    const hit = cacheHit()
    // The hit rate stays silent while it is healthy. A permanent cell for a
    // number that reads 99% is spent width, and the drop is the only moment it
    // says anything.
    if (hit !== null && hit < CACHE_ALERT_BELOW) parts.push({ fg: RED, label: 'ch', text: `${hit}%` })

    return parts
  }

  if (key === 'speed') {
    if (speed === null) return []

    return [{ fg: FG, text: `${speed} tok/s` }]
  }

  if (key === 'turn') {
    if (lastTurn === null) return []
    const out = lastTurn.output === null ? '' : `${tk(lastTurn.output)} out `

    return [{ fg: FG, label: 'turn', text: `${out}${elapsed(lastTurn.ms)}` }]
  }

  if (key === 'agents') {
    const n = agentsRunning()
    if (n === 0) return []

    return [levelOf(ctx) >= 1 ? { fg: FG, label: 'ag', text: `${n}` } : { fg: FG, text: `${n} agent${n === 1 ? '' : 's'} running` }]
  }

  // Everything left is a rate-limit window, and there may be several of a kind.
  return ctx.windows
    .filter(w => itemForWindow(w) === key)
    .map(w => ({
      fg: barColor(w.percentUsed),
      label: labelForWindow(w),
      text: levelOf(ctx) >= 1 ? `${Math.round(w.percentUsed)}%` : `${bar(w.percentUsed)} ${Math.round(w.percentUsed)}%`,
      tail: resetFor(w, ctx.now, levelOf(ctx)),
    }))
}

// The band, line by line. An item whose data is missing draws nothing even when
// it is switched on -- an empty bar reads as "nothing spent yet", which is the
// kind of green-because-it-was-attempted reading this repo keeps finding. A line
// with nothing on it is dropped rather than left as a gap.
//
// `columns` is what the surface gives the band (`bodyColumns`, the `[-]`
// already taken off). A line wider than that is built again one fit level
// down (see FIT_LEVELS), line by line, so one crowded line does not strip the
// others. Past the last level the line wraps between cells, never inside one:
// on a phone at 50 columns the engine squeezed a powerline row and `(M)`, `✓`
// and `56%` each fell under their own cell (24/11/2026). The width counted is
// the width drawn: the label and its space, the figure, the tail and its
// space, and ` · ` between two cells.
// What the band's frame takes from each row: two borders, one space of padding
// on each side.
const BAND_FRAME = 4
const SEP_WIDTH = 3
const cellWidth = (p: Part) =>
  (p.label ? [...p.label].length + 1 : 0) + [...p.text].length + (p.tail ? [...p.tail.text].length + 1 : 0)
const lineWidth = (line: Part[]) => line.reduce((n, p) => n + cellWidth(p), 0) + SEP_WIDTH * Math.max(0, line.length - 1)
const lineFor = (n: number, ctx: Ctx): Part[] =>
  ITEMS.filter(item => layout[item.key] === n).flatMap(item => partsFor(item.key, ctx))

const ctxOf = (cwd: string, model: string, now: number): Ctx => ({
  folder: cwd.replace(/\/+$/, '').split('/').pop() || '/',
  model,
  windows: shownWindows(now),
  now,
})

// One drawn row: `line` is the layout line it belongs to, so a line that
// wrapped onto two rows still goes as one when the guard takes line one's place.
type Row = { line: number; parts: Part[] }

function buildLines(ctx: Ctx, columns = Infinity): Row[] {
  const rows: Row[] = []
  for (let n = 1; n <= MAX_LINES; n += 1) {
    let level = 0
    let parts = lineFor(n, { ...ctx, level })
    while (lineWidth(parts) > columns && level < FIT_LEVELS) {
      level += 1
      parts = lineFor(n, { ...ctx, level })
    }
    if (parts.length === 0) continue
    // Still too wide: whole cells move to the next row.
    let cur: Part[] = []
    for (const p of parts) {
      if (cur.length > 0 && lineWidth([...cur, p]) > columns) {
        rows.push({ line: n, parts: cur })
        cur = []
      }
      cur.push(p)
    }
    rows.push({ line: n, parts: cur })
  }

  return rows
}

// For /sl debug: where a window's reset comes from, or why there is none.
const resetDebug = (ws: Window[], now: number, item: ItemKey) => {
  const w = ws.find(one => itemForWindow(one) === item)
  if (!w) return 'no such window in the shown reading'
  if (typeof w.resetsAt !== 'number') return 'the shown reading did not say'

  return `${new Date(w.resetsAt).toISOString()} (${countdown(w.resetsAt, now)}, ${calendar(w.resetsAt)}) ${showReset ? 'drawn' : 'off by the reset key'}`
}

// Which reading to draw. The remote one is preferred because it is the only one
// carrying the per-model week, but only while it is fresh: past the staleness
// bound the engine's two live windows are used instead.
//
// A shared reading may have been written by a session running a mod from before
// the reset existed, and then it carries none: on 2026-10-22 a VPS session on
// 0.1.6 drew no reset at all because a 0.1.4 session on the same box had
// fetched last, and the two took turns as their timers came round. The engine's
// own windows carry the reset for the same two periods, so a window that did not
// say takes it from there. Nothing is invented: a scoped week has no live twin
// and stays as it came.
function shownWindows(now: number): Window[] {
  const age = reading.at === null ? null : now - reading.at
  const fresh = reading.windows.length > 0 && age !== null && age < STALE_MS
  if (!fresh) return windows

  return reading.windows.map(w => {
    if (typeof w.resetsAt === 'number' || w.scope) return w
    const live = windows.find(l => itemForWindow(l) === itemForWindow(w))

    return typeof live?.resetsAt === 'number' ? { ...w, resetsAt: live.resetsAt } : w
  })
}

// The two verbs with a body of their own. Top-level, as the loader asks of
// any function `$` is handed to.
async function setEffort($: EngineInterface, askedRaw: string) {
  const asked = askedRaw.trim().toLowerCase()
  if (asked === 'off' || asked === 'reset') {
    effortOverride = null
    $.ui.invalidate('ui.render')
    $.ui.toast('sl: effort override cleared')

    return { text: 'Effort override cleared; the session decides again.' }
  }
  if (!EFFORT_STEPS.includes(asked as Effort)) {
    return { text: `Effort is one of ${EFFORT_STEPS.join(', ')}, or off to stop overriding.` }
  }
  effortOverride = asked as Effort
  $.ui.invalidate('ui.render')
  $.ui.toast(`sl: effort ${asked}`)

  return { text: `Effort set to ${asked} for the requests this session sends from now on.` }
}

async function debugText($: EngineInterface) {
  const [usage, model, estimate, now] = await Promise.all([
    $.session.usage(),
    $.session.model(),
    breakdownPercent($),
    $.clock.now(),
  ])
  const age = contextAt === null ? '' : `, ${Math.round((now - contextAt) / 1000)}s ago`
  const guardLog = await readLog($).catch(() => [] as GuardLogEntry[])

  return {
    text: [
      `rateLimits: ${usage.rateLimits.length} entry(s)`,
      ...usage.rateLimits.map((w, i) => `  [${i}] ${JSON.stringify(w)}`),
      `  5h resets: ${resetDebug(shownWindows(now), now, 'five_hour')}`,
      `  7d resets: ${resetDebug(shownWindows(now), now, 'seven_day')}`,
      `context: ${JSON.stringify(usage.context)}`,
      `  band ct: ${contextPercent === null ? 'none' : `${contextPercent}%`} window=${contextWindow ?? 'none'} warn=${ctWarnName(ctWarn)} from=${contextSource}${age}`,
      `  breakdown (what /context shows): ${estimate === null ? 'none' : `${estimate}%`}`,
      `model: ${model}`,
      `effort (from turn.step): ${effort ?? 'not seen yet'}`,
      `effort override: ${effortOverride ?? 'none'}`,
      `git: branch=${branch} dirty=${isDirty} ahead=${isAhead} -- ${gitNote}`,
      `project version: ${projectVersion ?? 'none found'} -- ${versionNote}`,
      `tokens: ${JSON.stringify(tokens)} cacheHit=${cacheHit() ?? 'n/a'}%`,
      `cache: ${cacheWarmAt === null ? 'no request seen yet' : `warm at ${new Date(cacheWarmAt).toISOString()}, ${countdown(cacheWarmAt + CACHE_TTL_MS, now)} left`}`,
      `speed: ${speed === null ? 'not timed yet' : `${speed} tok/s`}; last turn: ${lastTurn === null ? 'none' : `${lastTurn.output === null ? 'tokens unknown' : `${tk(lastTurn.output)} out`}, ${elapsed(lastTurn.ms)}`}`,
      `agents: ${agentsRunning()} running, ${agents.filter(a => a.status === 'done').length} done, ${agents.filter(a => a.status === 'failed').length} failed`,
      `settings carried from: ${migratedFrom}`,
      `layout: ${ITEMS.map(i => `${i.name}=${layout[i.key] || 'off'}`).join(' ')}`,
      `guard: ${guardOn ? 'on' : 'off'}, auto-run ${autoRunName(autoRunSec)}${held === null ? '' : `, holding ${held.risk.label}`}`,
      `  last kept: ${lastUndo === null ? 'none' : `${new Date(lastUndo.at).toISOString()} ${lastUndo.kind === 'files' ? `${lastUndo.pairs.length} path(s) in ${lastUndo.dir}` : lastUndo.text}`}`,
      `  decisions: ${guardLog.length === 0 ? 'none yet' : `${guardLog.length}, newest last (/sl guard log for all)`}`,
      ...guardLog.slice(-5).map(l => `    ${logLine(l)}`),
      `cold gate: ${coldGateOn ? 'on' : 'off'}${coldAskedAt === null ? '' : `, asked at ${new Date(coldAskedAt).toISOString()}`}`,
      `  dropped prompt: ${coldDropped === null ? 'none' : `${coldDropped.text.length} chars at ${new Date(coldDropped.at).toISOString()}, /sl restore puts it back`}`,
      `usage endpoint: ${reading.windows.length} window(s)`,
      ...reading.windows.map(w => `  ${w.kind}${w.scope ? ` (${w.scope})` : ''} ${w.percentUsed}%`),
      `  note=${reading.note || 'ok'}`,
      `  source=${readingSource}`,
      `palette: ${scheme} -- ${themeNote}`,
    ].join('\n'),
  }
}

// The mod was `sl-mod` until 0.3.0. The engine keeps a plugin's store in
// `<config>/plugins/store/<plugin>_<marketplace>-<hash>.json`, so a new name or a
// new marketplace starts on an empty one. The first start under this name copies
// the preferences from the newest `sl-mod_*` file that holds any, once: a newer
// one can hold only the usage cache, as `sl-mod@b3-skills` did after the move
// from its own marketplace, and copying from it would carry nothing. The usage cache and a
// dropped prompt stay behind: both are stale by then. A failure leaves the
// defaults, as a fresh install would.
const LEGACY_STORE = /^sl-mod_.+\.json$/
const CARRIED_KEYS = ['isHidden', 'showReset', 'guard', 'coldGate', 'layout'] as const

// What the migration found, for /sl debug.
let migratedFrom = 'not checked yet'

// The marker 0.3.0 wrote could name a store that held only the usage cache, so
// 0.3.2 keeps its own marker and scans once more. Re-running is safe: a key the
// new store already holds is never written over.
const MIGRATED_MARK = 'migratedFrom2'

async function migrateStore($: EngineInterface) {
  const done = await $.store.get(MIGRATED_MARK)
  if (typeof done === 'string') {
    migratedFrom = done
    return
  }
  let from = 'none'
  try {
    const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))
    const config = (await $.env.get('CLAUDE_CONFIG_DIR')) ?? (home === undefined ? undefined : `${home}/.claude`)
    if (config !== undefined) {
      const dir = `${config}/plugins/store`
      const candidates = (await $.fs.list(dir))
        .filter(f => f.kind === 'file' && LEGACY_STORE.test(f.name))
        .sort((a, b) => b.mtimeMs - a.mtimeMs)
      for (const old of candidates) {
        let saved: Record<string, unknown>
        try {
          const parsed: unknown = JSON.parse(String(await $.fs.read(`${dir}/${old.name}`)))
          if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) continue
          saved = parsed as Record<string, unknown>
        } catch {
          continue
        }
        if (!CARRIED_KEYS.some(key => saved[key] !== undefined)) continue
        for (const key of CARRIED_KEYS) {
          if (saved[key] !== undefined && (await $.store.get(key)) === undefined) await $.store.set(key, saved[key])
        }
        from = old.name
        break
      }
    }
  } catch (error) {
    // The folder could not be listed: the defaults stand for now, and no marker
    // is written, so the next start tries again.
    migratedFrom = `not yet: ${String((error as Error)?.message ?? error).slice(0, 80)}`
    return
  }
  await $.store.set(MIGRATED_MARK, from)
  migratedFrom = from
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await migrateStore($)

    // One command, verbs after it, the shape /bgh uses: the typeahead lists
    // `/sl` once and the hint names the verbs. `immediate` lets a view open
    // and the band switch mid-turn.
    await $.command.register({
      name: 'sl',
      description: 'The status line band: settings, help, agents, effort, restore, undo, guard log, debug, on, off',
      argumentHint: VERB_HINT,
      immediate: true,
    })

    // Hiding the band and the layout are both preferences, so they outlive the
    // session. `$.store` is shared by every session on the machine, which is
    // what is wanted: the band is either the shape you want above your prompt
    // or it is not.
    isHidden = (await $.store.get('isHidden')) === true
    showReset = (await $.store.get('showReset')) !== false
    guardOn = (await $.store.get('guard')) === true
    const auto = await $.store.get('guardAutoRun')
    autoRunSec = AUTO_RUN_CHOICES.find(a => autoRunName(a) === auto) ?? (auto === 'off' ? null : 5)
    coldGateOn = (await $.store.get('coldGate')) === true
    const warn = await $.store.get('ctWarn')
    ctWarn = CT_WARN_CHOICES.find(w => ctWarnName(w) === warn) ?? (warn === 'off' ? null : 200_000)
    const dropped = await $.store.get('coldDropped')
    if (dropped && typeof dropped === 'object' && typeof (dropped as { text?: unknown }).text === 'string') {
      coldDropped = dropped as { at: number; text: string }
    }
    const undo = await $.store.get('guardUndo')
    if (undo && typeof undo === 'object' && typeof (undo as { at?: unknown }).at === 'number') lastUndo = undo as Undo
    // Kept copies and refs past their days, off the start path.
    void expireKept($, e.cwd).catch(() => undefined)
    const saved = await $.store.get('layout')
    if (saved && typeof saved === 'object') {
      // Merged over the defaults, never used as-is: a layout stored before an
      // item existed would leave that item undefined, and `undefined < 1` is
      // false, so it would draw on line NaN.
      const asRecord = saved as Record<string, unknown>
      const merged = { ...DEFAULT_LAYOUT }
      for (const item of ITEMS) {
        const n = asRecord[item.key]
        if (typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= MAX_LINES) {
          merged[item.key] = n
        }
      }
      layout = merged
    }

    // The first readings, before any measurement has been pushed.
    const usage = await $.session.usage()
    contextWindow = usage.context.window ?? null
    if (typeof usage.context.percent === 'number') {
      await setContext($, usage.context.percent, 'session.start')
    }
    windows = fromEngine(usage.rateLimits)
    await refreshTheme($)

    // Timers FIRST, then the probes. The other way round, a probe that threw
    // left this hook without its timers and without `next(e)`: `session.start`
    // is a gating hook, which `claude plugin validate` says in as many words,
    // and one repo with no tags was enough to take the git poll down with it.
    //
    // Git is the one figure nothing pushes, so it is what gets polled -- off the
    // draw path, where its cost does not show. The version rides a slower timer:
    // it changes when someone edits package.json.
    $.clock.every(5000, () => void refreshGit($))
    $.clock.every(60_000, () => void refreshVersion($))
    $.clock.every(60_000, () => tickCountdown($))
    // The system appearance can change under a running session (sunset, or a
    // hand on the switch); the theme row cannot, it raises config.set.
    $.clock.every(60_000, () => void refreshTheme($))
    // The gauge's check on itself, for a compaction no hook was allowed to hear.
    $.clock.every(RESYNC_MS, () => void resyncContext($))
    // Off the draw path, always: a network call must never sit between a
    // keystroke and a frame.
    $.clock.every(POLL_MS, () => void refreshUsage($))

    void refreshGit($)
    void refreshVersion($)
    void refreshUsage($)

    return next(e)
  })

  // `session.start` does not fire after /clear, /resume or /branch -- the guide
  // is explicit about it -- so the readings would quietly age from whenever the
  // session began. This picks them up again. It also happens to be the only
  // event a test can raise, which is how the fallback paths below are covered.
  on('classic.SessionStart', async ($, e, next) => {
    // /clear starts an empty transcript: nothing is cached and nothing would be
    // re-read, so the cache hour and the gate start over.
    if (e.source === 'clear') {
      cacheWarmAt = null
      coldAskedAt = null
      mainMessages = 0
    }
    const usage = await $.session.usage()
    contextWindow = usage.context.window ?? null
    if (typeof usage.context.percent === 'number') {
      await setContext($, usage.context.percent, 'classic.SessionStart')
    }
    windows = fromEngine(usage.rateLimits)
    // Awaited here, not fired and forgotten: this is the only event a test can
    // raise, so the probes have to have finished before the test looks. Each one
    // swallows its own failure, which is what makes awaiting them safe in a
    // gating hook.
    await refreshGit($)
    await refreshVersion($)
    await refreshUsage($)
    await refreshTheme($)

    return next(e)
  })

  // The person changed theme in /config: redraw in the other palette, once the
  // change has gone through.
  on('config.set', { key: 'theme' }, async ($, e, next) => {
    const done = await next(e)
    if (done.deny === undefined) await settleTheme($, e.value)

    return done
  })

  // Pushed, not polled: this fires when a figure actually moves.
  on('session.measure', async ($, e, next) => {
    if (typeof e.context.percent === 'number') {
      await setContext($, e.context.percent, 'session.measure')
    }
    contextWindow = e.context.window ?? contextWindow
    windows = fromEngine(e.rateLimits)
    // `cost` in `changed` is the engine saying a priced response landed, which
    // is exactly once per response: the dedup signal the token counts need.
    if (e.changed.includes('cost')) await sampleTokens($)

    return next(e)
  })

  // A compaction empties most of the window, and `session.measure` does not fire
  // for it: Ban watched a session compact and the `ct` gauge sit at 38%. The
  // number was not wrong when it was taken, which is the worst kind of wrong --
  // it reads as current.
  //
  // The compaction's own result carries what the window came down to, so this
  // takes the figure from the event rather than asking again. Asking again does
  // not help on its own: `context.tokens` is "input tokens the LAST RESPONSE was
  // answered over", and right after a compaction there has not been one yet.
  // Neither this hook nor the backstop below runs when a module seated outside
  // this one keeps the event; see resyncContext for the case that happened.
  on('session.compact', async ($, e, next) => {
    const done = await next(e)
    if (done.skip !== undefined) return done

    if (typeof done.tokensAfter === 'number' && contextWindow) {
      await setContext($, Math.round((done.tokensAfter / contextWindow) * 100), 'session.compact tokensAfter')
      $.ui.invalidate('ui.render')
    } else {
      const estimate = await breakdownPercent($)
      if (estimate !== null) {
        await setContext($, estimate, 'session.compact breakdown')
        $.ui.invalidate('ui.render')
      }
    }

    return done
  })

  // The backstop, for a compaction the hook above did not see or could not
  // size; see afterCompaction for what it takes.
  on('classic.PostCompact', async ($, e, next) => {
    await afterCompaction($, 'classic.PostCompact')

    return next(e)
  })

  // The only place effort can be read. `$.env.get('CLAUDE_EFFORT')` is
  // `undefined` in here -- the engine exports that variable to hook commands and
  // to Bash, not to a hooks module, which cost an afternoon to find out. So it
  // is unknown until the first model request of the session, and what shows
  // afterwards is the effort actually sent, after any silent downgrade.
  //
  // It is also the one compaction signal nothing seats itself in front of. The
  // main loop's request after a compaction carries a fraction of the messages
  // the one before it did -- the transcript was rewritten under it -- so a count
  // that fell below half is taken as one, on the first request rather than on
  // the next tick. A subagent's loop starts small and is not the transcript.
  // A /clear halves it too, and the breakdown then reads an emptied window,
  // which is right. The reading cannot fail; if it does, the request goes on.
  on('turn.step', async function* ($, e, next) {
    if (typeof e.effort === 'string') effort = e.effort
    if (e.agentId === undefined) {
      if (e.messageCount * 2 < mainMessages) {
        try {
          await afterCompaction($, 'turn.step')
        } catch {
          // the gauge keeps what it has; the model request is not the place to fail
        }
      }
      mainMessages = e.messageCount
      // The cache's hour runs from the request; the response's end is the
      // later, safer mark, and the cell takes it below.
      cacheWarmAt = await $.clock.now()
      coldAskedAt = null
    }
    // Only the main loop's request, and only one that already carries an effort:
    // a subagent's model, or one with no effort setting, may refuse it.
    const override = e.agentId === undefined && typeof e.effort === 'string' && effortOverride !== null && effortOverride !== e.effort
    const stream = override && effortOverride !== null ? next({ ...e, effort: effortOverride }) : next(e)
    let firstAt: number | null = null
    for await (const chunk of stream) {
      if (e.agentId === undefined) {
        if (firstAt === null) firstAt = await $.clock.now()
        if (chunk.kind === 'stop' && chunk.usage !== null) {
          const ms = (await $.clock.now()) - firstAt
          const out = chunk.usage.output_tokens
          turnOutput = (turnOutput ?? 0) + out
          if (out >= SPEED_MIN_TOKENS && ms >= SPEED_MIN_MS) speed = Math.round((out / ms) * 1000)
        }
      }
      yield chunk
    }
    const result = await stream.result
    if (e.agentId !== undefined) {
      const run = agents.find(a => a.id === e.agentId)
      if (run !== undefined) {
        run.steps += 1
        if (result.usage !== null) {
          const u = result.usage
          run.tokens += u.input_tokens + u.output_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens
          run.model = u.model || e.model
        }
        $.ui.invalidate('ui.render')
      }
    }
    if (e.agentId === undefined) {
      cacheWarmAt = await $.clock.now()
      $.ui.invalidate('ui.render')
    }

    return result
  })

  // A turn's output is summed from the main loop's own responses, counted in
  // `turn.step` as each one stops. A subagent's turn is not the one you asked for.
  on('turn.start', async ($, e, next) => {
    turnOutput = 0

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (e.agentId !== undefined) {
      const run = agents.find(a => a.id === e.agentId)
      if (run !== undefined) {
        run.status = e.reason === 'answer' ? 'done' : 'failed'
        run.endedAt = await $.clock.now()
        $.ui.invalidate('ui.render')
      }
    }
    if (e.agentId === undefined) {
      lastTurn = { output: turnOutput, ms: e.durationMs }
      $.ui.invalidate('ui.render')
    }

    return result
  })

  // A subagent's row opens once the engine says it started. Not a guard: a
  // spawn this hook fails on starts anyway, and the row is simply missing.
  on('agent.spawn', async ($, e, next) => {
    const started = await next(e)
    if (started.agentId !== undefined) {
      agents.push({
        id: started.agentId,
        type: e.subagentType,
        description: e.description,
        model: started.model ?? e.model ?? null,
        status: 'running',
        startedAt: await $.clock.now(),
        endedAt: null,
        steps: 0,
        tokens: 0,
      })
      if (agents.length > AGENTS_KEPT) agents = agents.slice(-AGENTS_KEPT)
      $.ui.invalidate('ui.render')
    }

    return started
  })

  // The second source for effort, and the one that actually answers. `turn.step`
  // carries `effort` only where the request names one -- "the session's setting
  // or the model's default, absent for a model without effort" -- and in this
  // session it never did, so the model cell showed no level until a press put
  // one there. The classic hooks carry `effort.level` instead, "after any silent
  // downgrade", on anything that fires inside a tool-use context.
  //
  // PostToolUse for a turn that uses tools, Stop for one that does not. Both do
  // nothing but read a string, and both pass the event straight on.
  on('classic.PostToolUse', async ($, e, next) => {
    if (e.effort?.level) effort = e.effort.level

    return next(e)
  })

  on('classic.Stop', async ($, e, next) => {
    if (e.effort?.level) effort = e.effort.level

    return next(e)
  })

  // One handler, the verb picked off the front of the arguments. Bare `/sl`
  // opens settings, as bare `/bgh` opens its own; the band is switched with
  // `on` and `off`, which say so in a toast as well as in the line below.
  on('command.run', { command: 'sl' }, async ($, e) => {
    const [verb = '', ...rest] = (e.args ?? '').trim().split(/\s+/)
    switch (verb.toLowerCase()) {
      case '':
      case 'settings':
        return openTabs($, SETTINGS)
      case 'help':
        return openTabs($, LEGEND)
      case 'agents':
        return openTabs($, AGENTS)
      case 'on':
      case 'off': {
        isHidden = verb.toLowerCase() === 'off'
        await $.store.set('isHidden', isHidden)
        $.ui.invalidate('ui.render')
        const said = isHidden ? 'Status line hidden. `/sl on` brings it back.' : 'Status line shown.'
        $.ui.toast(`sl: ${isHidden ? 'band hidden' : 'band shown'}`)

        return { text: said }
      }
      case 'effort':
        return setEffort($, rest[0] ?? '')
      case 'restore':
        return restoreDropped($)
      case 'undo':
        return undoLast($)
      case 'guard': {
        if ((rest[0] ?? '').toLowerCase() !== 'log') return { text: '/sl guard log prints the guard\'s last decisions. The guard is switched in /sl settings.' }
        const log = await readLog($)

        return { text: log.length === 0 ? 'The guard has decided nothing yet.' : log.map(logLine).join('\n') }
      }
      case 'debug':
        return debugText($)
      default:
        return { text: `/sl takes one of: ${VERB_HINT}` }
    }
  })

  // The guard. Holding needs the hook to wait, and a hook has ten seconds of
  // its own time; time inside a `$` call is not its own, so the wait is a loop
  // of short sleeps run as a child process, until a Button's press, the turn's
  // interruption, or the ten-minute limit sets the decision. A guard that
  // throws fails open unless its registration says otherwise, so it does.
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    if (!guardOn) return next(e)
    const risk = classifyCommand(String(e.command ?? ''))
    if (risk === null) return next(e)

    // One at a time. `held` is claimed with no await between the check and the
    // claim, so two waiting calls cannot both get through.
    while (held !== null) {
      if (next.signal.aborted) return { deny: guardRefusal(risk.label, risk.label, 'the turn was interrupted') }
      await $.process.run([...GUARD_POLL], { timeoutMs: 5000 })
    }
    const mine: Held = { command: String(e.command), risk, report: null, decision: null, autoAt: null, cwd: null }
    held = mine

    try {
      const from = await $.session.cwd()
      const expandsDir = risk.dir !== null && /[$`]/.test(risk.dir)
      const cwd = risk.dir === null ? from : expandsDir ? null : await resolveDir($, from, risk.dir)
      mine.cwd = cwd
      mine.report =
        expandsDir
          ? { summary: `can't measure: ${risk.label} in ${risk.dir}`, lines: [], more: 0, note: 'the folder expands at run time; check what it holds before you press 1' }
          : cwd === null
          ? { summary: `${risk.label} in ${risk.dir}`, lines: [], more: 0, note: `the folder ${risk.dir} is not there, so this could not be measured` }
          : await measureRisk($, risk, cwd)
      const startedAt = await $.clock.now()
      // Nothing at risk: it runs by itself unless 2 refuses it first. The toast
      // says so wherever the band is; a timer of its own redraws the count, so
      // the seconds move whatever the hold loop is waiting on.
      let ticker: { cancel: () => void } | null = null
      if (mine.report.threat === false && autoRunSec !== null) {
        mine.autoAt = startedAt + autoRunSec * 1000
        $.ui.toast(`status-line guard: nothing at risk, auto-run in ${autoRunSec}s ${ICON.dot} 2 refuses`)
        ticker = $.clock.every(250, () => $.ui.invalidate('ui.render'))
      }
      $.ui.invalidate('ui.render')

      while (mine.decision === null) {
        if (next.signal.aborted) {
          mine.decision = 'interrupted'
          break
        }
        if (mine.autoAt !== null && (await $.clock.now()) >= mine.autoAt) {
          mine.decision = 'auto'
          break
        }
        if ((await $.clock.now()) - startedAt > GUARD_HOLD_MS) {
          mine.decision = 'timeout'
          break
        }
        await $.process.run([...GUARD_POLL], { timeoutMs: 5000 })
      }
      ticker?.cancel()
    } catch {
      mine.decision = 'error'
    } finally {
      if (held === mine) held = null
      $.ui.invalidate('ui.render')
    }

    const at = await $.clock.now()
    const measure = mine.report?.summary ?? risk.label
    if (mine.decision === 'auto') {
      await logDecision($, { at, decision: 'auto', command: mine.command, measure })
      lastAuto = { at, label: risk.label, summary: measure }
      $.clock.after(GUARD_AUTO_SHOW_MS + 100, () => $.ui.invalidate('ui.render'))

      return next(e)
    }
    if (mine.decision === 'run') {
      const keep = mine.report?.threat !== false ? (mine.report?.keep ?? null) : null
      if (keep !== null && mine.cwd !== null) {
        const kept = await keepBeforeRun($, keep, mine.cwd, at)
        if ('error' in kept) {
          await logDecision($, { at, decision: 'error', command: mine.command, measure: `${measure}; could not keep a copy: ${kept.error}` })

          return { deny: guardRefusal(risk.label, measure, `the guard could not keep a copy first (${kept.error}), so it did not run it`) }
        }
        lastUndo = kept.undo
        await $.store.set('guardUndo', kept.undo)
        const where = kept.undo.kind === 'files' ? kept.undo.dir : kept.undo.text
        await logDecision($, { at, decision: 'run', command: mine.command, measure, kept: where })
        $.ui.toast('status-line guard: kept a copy, running it. /sl undo puts it back')
      } else {
        await logDecision($, { at, decision: 'run', command: mine.command, measure })
        $.ui.toast('status-line guard: running it')
      }

      return next(e)
    }
    await logDecision($, { at, decision: mine.decision ?? 'error', command: mine.command, measure })
    const why: Record<Exclude<Decision, 'run' | 'auto'>, string> = {
      refuse: 'the user pressed refuse',
      interrupted: 'the turn was interrupted',
      timeout: 'no answer within ten minutes',
      error: 'the guard hit an error while holding it',
    }

    return { deny: guardRefusal(risk.label, mine.report?.summary ?? risk.label, why[mine.decision ?? 'error']) }
  }).catch(() => ({
    deny: 'status-line guard hit an error while holding this command and did not run it. Do not retry it unless the user asks you to.',
  }))

  // --- The cold gate: the prompt after a cold hour costs one more Enter ------
  // The cell says `cache cold`; this makes it cost a keystroke. A prompt typed
  // at the composer after the hour has gone is dropped once, with the re-read
  // in tokens, and the next Enter sends it. Only the person's own Enter is
  // gated: a scheduled trigger, a peer or a plugin has nobody there to send it
  // again, a slash command is not a model request, and a prompt typed into a
  // running turn lands on a cache that turn is keeping warm. Under
  // COLD_GATE_FLOOR tokens it stays quiet. In tokens, not dollars, for the same
  // reason `i` and `o` are. Asking once per cold spell, the floor, and letting
  // a slash command and an unattended prompt by are Karan Bansal's, from
  // cache-tax (see ACKNOWLEDGEMENTS.md). A gate that breaks lets the prompt
  // through -- the engine's default, and the right one for a nudge about money.
  on('prompt.submit', async ($, e, next) => {
    if (!coldGateOn || e.origin.kind !== 'composer' || e.turnId !== undefined || cacheWarmAt === null) return next(e)
    if (e.text.trimStart().startsWith('/')) return next(e)
    const now = await $.clock.now()
    const coldAt = cacheWarmAt + CACHE_TTL_MS
    if (now < coldAt) return next(e)
    if (coldAskedAt !== null) {
      // Asked already, and nothing sent since: this Enter is the answer. The
      // saved copy goes once the same text is on its way; a different prompt
      // leaves it, since the dropped one may still be wanted.
      coldAskedAt = null
      if (coldDropped !== null && coldDropped.text.trim() === e.text.trim()) await forgetDropped($)

      return next(e)
    }
    const size = (await $.session.usage()).context.tokens
    if (size !== undefined && size < COLD_GATE_FLOOR) return next(e)
    coldAskedAt = now
    await rememberDropped($, now, e.text)
    $.ui.invalidate('ui.render')
    // The engine empties the box at Enter and puts the draft back on a drop,
    // so the text is left to it: a fill here reads an empty box mid-submit and
    // ends with the prompt twice over (0.1.17).

    return { drop: coldReason(countdown(now, coldAt), size) }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    // A survey owns the band while it is up; stand aside rather than fight it.
    // A held command is drawn even while the band is hidden: it is a question,
    // and ten minutes of silence would refuse it.
    const holding = held !== null && held.report !== null ? held : null
    if (e.props.hasSurvey || (isHidden && holding === null)) return next(e)

    const { Box, Button, Text } = $.ui.resolve(e)
    const cwd = await $.session.cwd()
    const model = await $.session.model()
    const now = await $.clock.now()
    const undoLeft = lastUndo === null ? 0 : lastUndo.at + GUARD_UNDO_SHOW_MS - now
    const autoShown = lastAuto !== null && now - lastAuto.at < GUARD_AUTO_SHOW_MS ? lastAuto : null

    // While Claude works the spinner is what matters, so the row steps back.
    const dim = e.props.isWorking

    let lines = buildLines(ctxOf(cwd, model, now), Math.max(1, e.props.bodyColumns - BAND_FRAME))
    // While a command is held, its report takes line one's place, every row of
    // it: the budget rows stay, the identity row is the one you need least then.
    if (holding !== null && isHidden) lines = []
    else if (holding !== null) lines = lines.filter(r => r.line !== 1)
    if (lines.length === 0 && holding === null && undoLeft <= 0 && autoShown === null) return next(e)

    // One row of cells, ` · ` between them. No background and no powerline
    // arrow: the cells are separate readings, and an arrow read as an order
    // between them. The label is muted so the colour sits on the figure.
    // Each cell is a Box that does not shrink, so a row the engine finds too
    // wide is cut at its end, never split inside a cell; buildLines has already
    // fitted it to bodyColumns.
    //
    // No `key` on the Texts. `Text` does not take one, and a prop an element
    // does not take makes the engine throw the whole tree away and draw its own
    // band instead -- silently, apart from one dim line in the transcript.
    const row = (parts: Part[]) =>
      parts.flatMap((part, i) => [
        ...(i === 0 ? [] : [Text({ color: MUTED, dimColor: dim, children: [` ${ICON.dot} `] })]),
        Box({
          flexDirection: 'row',
          flexShrink: 0,
          children: [
            Text({
              color: part.fg,
              dimColor: dim,
              children: [
                ...(part.label ? [Text({ color: MUTED, dimColor: dim, children: [`${part.label} `] })] : []),
                part.text,
                ...(part.tail ? [Text({ color: part.tail.fg, dimColor: dim, children: [` ${part.tail.text}`] })] : []),
              ],
            }),
          ],
        }),
      ])

    // The held command's report. The buttons answer the call this was drawn
    // for, never whichever one is held by the time the key lands. `refuse` has
    // the focus, so Enter refuses.
    const guard = (h: Held & { report: Report }) => {
      const decide = (choice: Decision) => () => {
        if (h.decision === null) h.decision = choice
      }
      const label = (left: string, right: string, color: string) =>
        Box({
          flexDirection: 'row',
          children: [Text({ color: MUTED, children: [left.padEnd(8)] }), Text({ color, bold: true, wrap: 'truncate-end', children: [right] })],
        })

      const safe = h.report.threat === false
      const autoIn = h.autoAt === null ? 0 : Math.max(0, Math.ceil((h.autoAt - now) / 1000))
      const keeps = !safe && h.report.keep !== null && h.report.keep !== undefined
      const keepLine = safe
        ? ''
        : keeps
          ? '1 keeps a copy first, for 7 days; /sl undo puts it back'
          : h.report.keepNote || "won't be kept"

      return Box({
        flexDirection: 'column',
        borderStyle: 'round',
        borderColor: safe ? MUTED : AMBER,
        paddingX: 1,
        children: [
          Text({ color: safe ? MUTED : AMBER, bold: true, children: [`${safe ? '' : `${ICON.warn} `}guard ${ICON.dot} ${h.risk.label}${safe ? ` ${ICON.dot} nothing at risk` : ''}`] }),
          label('command', h.command, FG),
          label('would', h.report.summary, safe ? FG : RED),
          ...h.report.lines.map(l => Text({ color: FG, wrap: 'truncate-end', children: [`  ${l}`] })),
          ...(h.report.more > 0 ? [Text({ color: MUTED, children: [`  + ${h.report.more} more`] })] : []),
          ...(h.report.note !== '' ? [Text({ color: MUTED, italic: true, wrap: 'wrap', children: [h.report.note] })] : []),
          ...(keepLine !== '' ? [Text({ color: keeps ? FG : RED, wrap: 'wrap', children: [keepLine] })] : []),
          Box({
            flexDirection: 'row',
            columnGap: 2,
            children: [
              Button({ key: 'guard-run', label: safe ? 'run now' : 'run', hotkey: '1', plain: true, onPress: decide('run') }),
              Button({ key: 'guard-refuse', label: 'refuse', hotkey: '2', plain: true, autoFocus: true, onPress: decide('refuse') }),
              Text({ color: MUTED, children: [h.autoAt !== null ? `auto-run in ${autoIn}s` : safe ? 'auto-run is off; Claude is waiting on your answer' : 'Claude is waiting on your answer'] }),
            ],
          }),
        ],
      })
    }

    return Box({
      flexDirection: 'column',
      children: [
        ...(holding !== null ? [guard(holding as Held & { report: Report })] : []),
        ...(holding === null && autoShown !== null
          ? [Text({ color: MUTED, wrap: 'truncate-end', children: [`guard: ran ${autoShown.label} ${ICON.dot} nothing at risk ${ICON.dot} ${autoShown.summary}`] })]
          : []),
        ...(holding === null && undoLeft > 0
          ? [Text({ color: MUTED, children: [`undo: /sl undo ${ICON.dot} ${Math.ceil(undoLeft / 60_000)}m`] })]
          : []),
        // The rows sit in a round frame, the way Claude Code draws its own
        // notices (a feedback draft): the band reads as one block, apart from
        // the transcript above it. The frame dims with the text while Claude works.
        ...(lines.length > 0
          ? [
              Box({
                flexDirection: 'column',
                borderStyle: 'round',
                borderColor: MUTED,
                borderDimColor: dim,
                paddingX: 1,
                children: lines.map(r => Box({ flexDirection: 'row', children: row(r.parts) })),
              }),
            ]
          : []),
      ],
    })
  })

  // The settings pane. One key per item, and a press moves that item on:
  // 1, 2, 3, 4, off, 1. No cursor to keep track of.
  // Esc, or the close mark, on any sl tab closes all three: one press, not one per tab.
  on('ui.close', async ($, e, next) => {
    const result = await next(e)
    if (e.origin.kind === 'person' && PANE_IDS.has(e.id)) await closePanes($, e.id)

    return result
  }).catch(() => undefined)

  on('ui.render', { component: 'Pane', requestId: SETTINGS }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const cwd = await $.session.cwd()
    const model = await $.session.model()
    const now = await $.clock.now()
    const ctx: Ctx = {
      folder: cwd.replace(/\/+$/, '').split('/').pop() || '/',
      model,
      windows: shownWindows(now),
      now,
    }

    // One row shape for everything on this pane: the key, the button, the
    // state, then what the item draws or what the switch does. Under seventy
    // columns the last column goes, as the band's bars do.
    const narrow = e.props.bodyColumns < 70
    const row = (
      hotkey: string,
      key: string,
      label: string,
      state: string,
      isOn: boolean,
      tail: string,
      tailColor: string,
      onPress: () => void,
    ) =>
      Box({
        flexDirection: 'row',
        columnGap: 1,
        children: [
          Text({ color: MUTED, children: [` ${hotkey}`] }),
          Button({ key, label: label.padEnd(10), hotkey, plain: true, onPress }),
          Text({ color: isOn ? BLUE : MUTED, children: [state.padEnd(7)] }),
          ...(narrow ? [] : [Text({ color: tailColor, wrap: 'truncate-end', children: [tail] })]),
        ],
      })
    const itemRow = (key: ItemKey) => {
      const item = ITEMS.find(i => i.key === key)!
      const n = layout[key]
      const parts = partsFor(key, ctx)
      const preview = parts.length > 0 ? parts.map(plain).join('  ') : '(nothing to show yet)'

      return row(item.hotkey, `item-${key}`, item.name, n > 0 ? `line ${n}` : 'off', n > 0, preview, parts.length > 0 ? FG : MUTED, () => void cycleItem($, key))
    }
    const header = (title: string) => Text({ color: BLUE, bold: true, children: [title] })
    const rule = () => Text({ color: MUTED, children: ['\u2500'.repeat(Math.max(20, e.props.bodyColumns - 2))] })

    const lines = buildLines(ctx, e.props.bodyColumns)

    // The five levels spelled out, with the one in force in brackets. `session`
    // is a choice like any other and the first one: it means this mod has no
    // opinion and the band reports whatever the session is doing.
    const choices = EFFORT_CHOICES.map(choice => {
      const name = choice === null ? 'session' : (EFFORT_LETTER[choice] ?? choice)

      return choice === effortOverride ? `[${name}]` : ` ${name} `
    }).join('')

    return Box({
      flexDirection: 'column',
      children: [
        Text({ color: MUTED, wrap: 'wrap', children: ['A key moves its item on: line 1, 2, 3, 4, off. The switches turn on and off.'] }),
        rule(),
        ...SETTINGS_GROUPS.flatMap(group => [header(group.title), ...group.keys.map(itemRow)]),
        header('Behaviour'),
        row('t', 'item-reset', 'reset', showReset ? 'on' : 'off', showReset, `${ICON.reset} after 5h and 7d: time to the reset; the week also turns to a date`, MUTED, () => void toggleReset($)),
        row('a', 'item-guard', 'guard', guardOn ? 'on' : 'off', guardOn, 'hold rm -rf, git reset --hard, git clean and a force push; 1 runs, 2 refuses', MUTED, () => void toggleGuard($)),
        row('u', 'item-auto-run', 'auto-run', autoRunName(autoRunSec), autoRunSec !== null, `guard: nothing at risk runs by itself after ${AUTO_RUN_CHOICES.map(autoRunName).join(', ')}; off asks every time`, MUTED, () => void cycleAutoRun($)),
        row('w', 'item-ct-warn', 'ct warn', ctWarnName(ctWarn), ctWarn !== null, `context turns amber, then red, at ${CT_WARN_CHOICES.map(ctWarnName).join(', ')} tokens; also at 60/85% of the window`, MUTED, () => void cycleCtWarn($)),
        row('k', 'item-cold-gate', 'cold gate', coldGateOn ? 'on' : 'off', coldGateOn, 'cold cache: drop the next prompt once, with the re-read; enter again sends it', MUTED, () => void toggleColdGate($)),
        row('e', 'item-effort', 'effort', effortOverride ?? 'session', effortOverride !== null, choices, effortOverride === null ? MUTED : BLUE, () => cycleEffort($)),
        Text({
          color: MUTED,
          wrap: 'wrap',
          children: [
            `             the session itself reports ${effort ?? 'nothing yet -- it is read off the first tool call or the end of the first turn'}`,
          ],
        }),
        rule(),
        Box({
          flexDirection: 'column',
          borderStyle: 'round',
          borderColor: MUTED,
          paddingX: 1,
          children: [
            Text({ color: BLUE, bold: true, children: ['as the band will draw it'] }),
            ...(lines.length === 0
              ? [Text({ color: MUTED, children: ['nothing switched on'] })]
              : lines.map(r =>
                  Text({ color: FG, wrap: 'truncate-end', children: [`${r.line}  ${r.parts.map(plain).join(` ${ICON.dot} `)}`] }),
                )),
          ],
        }),
        Box({
          flexDirection: 'row',
          columnGap: 1,
          children: [
            Text({ color: MUTED, children: [' r'] }),
            Button({
              key: 'reset',
              label: 'defaults'.padEnd(10),
              hotkey: 'r',
              plain: true,
              onPress: () => void resetLayout($),
            }),
            Text({
              color: MUTED,
              children: [`${ICON.dot} esc closes ${ICON.dot} tab to help or agents and enter, or click a tab`],
            }),
          ],
        }),
        Button({ key: 'close', label: 'close', hotkey: 'q', plain: true, onPress: () => void closePanes($) }),
      ],
    })
  })

  // The legend. A pane rather than a toast: a toast is gone in four seconds and
  // this is a page to read. It is drawn from the same values the band uses, so
  // it cannot describe a row the band is not showing.
  // The subagents, newest last. A row still open is checked against the
  // engine's list: a loop the engine killed or that failed raises no completion
  // this ledger hears, and a row that read `running` for ever would be a lie.
  on('ui.render', { component: 'Pane', requestId: AGENTS }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const now = await $.clock.now()
    try {
      const live = await $.agent.list()
      for (const run of agents) {
        if (run.status !== 'running') continue
        const known = live.find(a => a.id === run.id)
        if (known === undefined) continue
        if (known.status === 'completed') run.status = 'done'
        else if (known.status === 'failed' || known.status === 'killed') run.status = 'failed'
        if (run.status !== 'running') run.endedAt = now
      }
    } catch {
      // the ledger stands on its own
    }
    const glyph = (run: AgentRun) =>
      run.status === 'running' ? { fg: AMBER, text: ICON.dirty } : run.status === 'done' ? { fg: GREEN, text: ICON.clean } : { fg: RED, text: ICON.cross }
    const row = (run: AgentRun) => {
      const g = glyph(run)
      const span = elapsed((run.endedAt ?? now) - run.startedAt)
      const figures = `${run.steps} req ${ICON.dot} ${tk(run.tokens)} tok ${ICON.dot} ${span}`

      const live = run.status === 'running'

      return Box({
        flexDirection: 'row',
        columnGap: 1,
        children: [
          Text({ color: g.fg, children: [g.text] }),
          Text({ color: live ? AMBER : FG, children: [run.type.slice(0, 16).padEnd(16)] }),
          Text({ color: live ? AMBER : MUTED, children: [figures.padEnd(30)] }),
          Text({ color: FG, wrap: 'truncate-end', children: [run.description] }),
        ],
      })
    }
    const head = Box({
      flexDirection: 'row',
      columnGap: 1,
      children: [
        Text({ color: MUTED, children: [' '] }),
        Text({ color: MUTED, children: ['type'.padEnd(16)] }),
        Text({ color: MUTED, children: [`requests ${ICON.dot} tokens ${ICON.dot} ran`.padEnd(30)] }),
        Text({ color: MUTED, children: ['task'] }),
      ],
    })

    return Box({
      flexDirection: 'column',
      children: [
        Text({ color: BLUE, bold: true, children: [`Subagents this session ${ICON.dot} ${agentsRunning()} running`] }),
        Text({ color: MUTED, wrap: 'wrap', children: [`${ICON.dirty} running  ${ICON.clean} answered  ${ICON.cross} failed, aborted or killed; requests, tokens over them, and how long the loop ran`] }),
        Text({ children: [' '] }),
        ...(agents.length === 0 ? [Text({ color: MUTED, children: ['none spawned yet'] })] : [head, ...agents.map(row)]),
        Text({ children: [' '] }),
        Text({ color: MUTED, children: [`${ICON.dot} esc closes ${ICON.dot} tab to the other sl tabs and enter, or click one`] }),
        Button({ key: 'close', label: 'close', hotkey: 'q', plain: true, onPress: () => void closePanes($) }),
      ],
    })
  })

  on('ui.render', { component: 'Pane', requestId: LEGEND }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const line = (left: string, right: string) =>
      Box({
        flexDirection: 'row',
        children: [
          Text({ color: FG, children: [left.padEnd(22)] }),
          Text({ color: MUTED, wrap: 'wrap', children: [right] }),
        ],
      })
    const gap = Text({ children: [' '] })

    return Box({
      flexDirection: 'column',
      children: [
        Text({ color: BLUE, bold: true, children: ['What can be on the band'] }),
        Text({ color: MUTED, wrap: 'wrap', children: ['what each item means; which line it is on, and the switches, are in /sl settings'] }),
        ...ITEMS.map(item =>
          line(`${item.name} (${item.hotkey})`, item.about),
        ),
        line('reset (t)', `${ICON.reset}2h14m after 5h, ${ICON.reset}3d15h or ${ICON.reset}Oct 6 11:00pm after 7d, turn by turn`),
        line('reset colour', 'cyan when the reset is close, blue midway, plain further out -- never the gauge colours'),
        line('narrow', 'a line with no room drops, in turn, the bars, the effort bar, the icons, the week reset, the 5h reset, then wraps between cells'),
        line('theme', 'Tokyo Night Moon on a dark theme, Day on a light one; follows /config'),
        gap,
        Text({ color: BLUE, bold: true, children: ['Reading a gauge'] }),
        line(`${bar(10)}  1-20%`, 'five segments of 20%, rounded UP'),
        line(`${bar(30)}  21-40%`, 'so 19% shows one segment, never none'),
        line(`${bar(90)}  81-100%`, 'a quota must not read lower than it is'),
        line('colour', 'green under 60%, amber from 60, red from 85; ct also turns at its token warn'),
        line('ct warn (w)', 'in /sl settings: context amber from 100k, 200k or 300k tokens, red from twice that, or off'),
        line('cache', 'the hour left on the prompt cache, from the last request: amber inside 20m, red inside 10m, `cold` once gone'),
        line('ch', `cache hit, joins the cell only under ${CACHE_ALERT_BELOW}% -- above that it has nothing to say`),
        gap,
        Text({ color: BLUE, bold: true, children: ['Row one'] }),
        line(`${ICON.clean} ${ICON.dirty} ${ICON.ahead}`, 'clean, uncommitted changes, ahead of upstream'),
        line(
          `${EFFORT_FILLED.repeat(2)}${EFFORT_EMPTY.repeat(3)} (M)`,
          'a different glyph from the gauges on purpose: the level you picked, not what you spent',
        ),
        line(`L M H X ${EFFORT_LETTER.max}`, 'low, medium, high, xhigh, max'),
        gap,
        Text({ color: BLUE, bold: true, children: ['Keys and commands'] }),
        line('effort (e)', 'in /sl settings: session, low, medium, high, xhigh, max -- picked outright, never nudged'),
        line('guard (a)', 'in /sl settings: hold a risky shell command in the band until 1 runs it or 2 refuses it'),
        line('cold gate (k)', 'in /sl settings: after a cold hour, the next prompt is dropped once with the re-read in tokens; enter again sends it'),
        line('/sl restore', 'put the prompt the cold gate dropped back in the box, if Esc emptied it'),
        line('/sl undo', 'put back what the guard kept before the last command it ran'),
        line('/sl guard log', "the guard's last 50 decisions"),
        line('/sl agents', 'the subagents this session has run, one row each'),
        line('/sl on, /sl off', 'show or hide the band; bare /sl opens settings'),
        line('/sl settings', 'choose what shows, and on which line'),
        line('/sl effort <level>', 'set it outright, or `off` to stop overriding'),
        line('/sl debug', 'print what the engine reports -- text, so it can be copied out'),
        line('tabs', 'help, settings and agents open together; click a tab, or tab onto it and enter'),
        line('Esc', 'close this pane'),
        gap,
        Text({
          color: MUTED,
          wrap: 'wrap',
          children: [
            'Effort is blank until the first model request: the engine does not hand a mod the session setting, only what each request carries.',
          ],
        }),
        Text({
          color: MUTED,
          wrap: 'wrap',
          children: [
            'input and output are token counts, not dollars. The engine hands a mod one money figure -- the session total -- and no split between the two, and a price table in a mod is a number that goes wrong silently.',
          ],
        }),
        Button({ key: 'close', label: 'close', hotkey: 'q', plain: true, onPress: () => void closePanes($) }),
      ],
    })
  })
}

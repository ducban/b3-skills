// Pure logic of bgh (B3 Grammar Helper): nothing here touches the engine, so `bun test` covers it.

export type Env = Record<string, string | undefined>

// One fix the box shows: replace [start, end) of the draft with `to`. Offsets are UTF-16 code
// units, the unit PromptBox `cursor` and PromptDecoration use.
export type Issue = {
  start: number
  end: number
  to: string
  source: 'harper' | 'llm'
  message: string
  // Who said so, for the band: 'harper', 'openrouter qwen3-235b', 'cache'.
  by?: string
}

export type Range = { start: number; end: number }
export type Sentence = Range & { text: string }

// ---------------------------------------------------------------------------
// What gets checked

const MIN_WORDS = 4

// Letters Vietnamese uses and English never does. A few of them in a draft mean it isn't English.
const VIETNAMESE =
  /[\u0103\u00e2\u0111\u00ea\u00f4\u01a1\u01b0\u1ea1\u1ea3\u1ea5\u1ea7\u1ea9\u1eab\u1ead\u1eaf\u1eb1\u1eb3\u1eb5\u1eb7\u1eb9\u1ebb\u1ebd\u1ebf\u1ec1\u1ec3\u1ec5\u1ec7\u1ec9\u1ecb\u1ecd\u1ecf\u1ed1\u1ed3\u1ed5\u1ed7\u1ed9\u1edb\u1edd\u1edf\u1ee1\u1ee3\u1ee5\u1ee7\u1ee9\u1eeb\u1eed\u1eef\u1ef1\u1ef3\u1ef5\u1ef7\u1ef9\u0102\u00c2\u0110\u00ca\u00d4\u01a0\u01af]/g

export function shouldCheck(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed) return false
  // Slash commands, shell escapes and memory notes aren't prose.
  if (/^[/!#]/.test(trimmed)) return false
  if (wordCount(trimmed) < MIN_WORDS) return false
  const letters = trimmed.match(/\p{L}/gu)?.length ?? 0
  const viet = trimmed.match(VIETNAMESE)?.length ?? 0
  return letters > 0 && viet / letters < 0.02
}

export const wordCount = (text: string): number => text.match(/[\p{L}']+/gu)?.length ?? 0

// Spans no fix may touch: code, URLs, paths, flags, @mentions, {placeholders}.
const PROTECTED: RegExp[] = [
  /```[\s\S]*?(```|$)/g,
  /`[^`\n]*`/g,
  /\bhttps?:\/\/\S+/g,
  /[\w.~-]*\/[\w.\-/~]+/g, // paths, relative or not (also eats "and/or", which is fine)
  /\b[\w.-]+\.(?:ts|tsx|js|json|md|py|go|rs|sh|toml|ya?ml|css|html)\b/g,
  /(?:^|\s)--?[a-zA-Z][\w-]*/g,
  /@[\w./-]+/g,
  /\{\{?[^}\n]*\}?\}/g,
  /\b[a-z]+[A-Z]\w*\b/g, // camelCase identifiers
  /\b\w+_\w+\b/g, // snake_case identifiers
  // Acronyms, PRD or APIs: Harper reads PRD as a misspelt PTO (26/12/2026).
  /\b[A-Z][A-Z0-9]{1,7}s?\b/g,
]

// Vietnamese typed without its marks: syllables that are not English words, so
// a hit is Vietnamese and never a typo. Three of them in one draft and they are
// all left alone (26/12/2026: `toi muon biet tai sao` came back as `too moon but tan say`).
const VIET_BARE = new Set(
  ('khong duoc nhung cua voi minh toi muon biet tai sao loi khi chay nhe nha vay nhieu truoc phai gio ' +
    'chua xong kiem xoa viec nguoi cung nhu neu rat dau nhau thay thoi duong trong ngoai giup xem dieu ' +
    'nhanh cham luon nua moi dung ko dc nhat tren duoi chinh thuc tiep').split(' '),
)
const VIET_BARE_MIN = 3

// Words Harper and the model must not touch because they are Vietnamese: any
// word with a letter only Vietnamese uses, and, once a draft holds enough of
// them, the bare syllables above.
export function vietnameseRanges(text: string): Range[] {
  const words = [...text.matchAll(/\p{L}+/gu)]
  const marked = words.filter((m) => new RegExp(VIETNAMESE.source).test(m[0]))
  const bare = words.filter((m) => VIET_BARE.has(m[0].toLowerCase()))
  const keep = bare.length >= VIET_BARE_MIN ? [...marked, ...bare] : marked
  return keep.map((m) => ({ start: m.index, end: m.index + m[0].length }))
}

export function protectedRanges(text: string): Range[] {
  const out: Range[] = []
  for (const re of PROTECTED) {
    for (const m of text.matchAll(re)) out.push({ start: m.index, end: m.index + m[0].length })
  }
  return [...out, ...vietnameseRanges(text)]
}

export const overlaps = (a: Range, b: Range): boolean =>
  a.start < b.end && b.start < a.end ||
  // An insertion point inside a protected span counts too.
  (a.start === a.end && a.start > b.start && a.start < b.end)

export function sentences(text: string): Sentence[] {
  const out: Sentence[] = []
  for (const m of text.matchAll(/[^.!?\n]+(?:[.!?]+|$)/gm)) {
    const raw = m[0]
    const lead = raw.length - raw.trimStart().length
    const body = raw.trim()
    if (!body) continue
    const start = m.index + lead
    out.push({ start, end: start + body.length, text: body })
  }
  return out
}

// ---------------------------------------------------------------------------
// Harper

type HarperLint = {
  rule: string
  kind: string
  span: { char_start: number; char_end: number }
  message: string
  suggestions: string[]
  matched_text: string
}

// Harper counts characters (code points); the box counts UTF-16 units.
export function codePointToUtf16(text: string, cp: number): number {
  let units = 0
  let seen = 0
  for (const ch of text) {
    if (seen === cp) return units
    units += ch.length
    seen += 1
  }
  return units
}

// What one Harper suggestion string asks for, as the text that goes over the matched span.
// Shapes seen in harper-cli JSON: `Replace with: “x”`, `Insert “x”`, `Remove error`.
export function harperReplacement(suggestion: string, matched: string): string | undefined {
  const quoted = suggestion.match(/[\u201c"](.*)[\u201d"]\s*$/s)?.[1]
  if (/^replace with/i.test(suggestion) && quoted !== undefined) return quoted
  if (/^insert/i.test(suggestion) && quoted !== undefined) return matched + quoted
  if (/^remove/i.test(suggestion)) return ''
  return undefined
}

// harper-cli prints one JSON array of file results, or one file result; accept either.
export function parseHarper(stdout: string, text: string): Issue[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(stdout)
  } catch {
    return []
  }
  const files = (Array.isArray(parsed) ? parsed : [parsed]) as { lints?: HarperLint[] }[]
  const issues: Issue[] = []
  for (const file of files) {
    for (const lint of file.lints ?? []) {
      const first = lint.suggestions?.[0]
      if (first === undefined) continue
      const to = harperReplacement(first, lint.matched_text)
      if (to === undefined) continue
      const start = codePointToUtf16(text, lint.span.char_start)
      const end = codePointToUtf16(text, lint.span.char_end)
      if (text.slice(start, end) === to) continue
      issues.push({ start, end, to, source: 'harper', message: lint.message })
    }
  }
  return issues
}

// ---------------------------------------------------------------------------
// LLM routes, the way b3-dict picks them

export const ROUTES = ['openrouter', 'openai', 'fireworks', 'amd'] as const
export type BuiltinRoute = (typeof ROUTES)[number]
// A built-in route, or a provider the .env file names (see customProviders).
export type ApiRoute = string
export type Route = ApiRoute
export const isBuiltin = (route: string): route is BuiltinRoute => (ROUTES as readonly string[]).includes(route)

export const DEFAULT_MODEL: Record<BuiltinRoute | 'claude', string> = {
  openrouter: 'qwen/qwen3-235b-a22b-2507',
  openai: 'gpt-5.4-mini',
  fireworks: 'accounts/fireworks/models/minimax-m3',
  amd: 'DeepSeek-V4.1-Flash',
  claude: 'haiku',
}

export const KEY_NAME: Record<BuiltinRoute, string> = {
  openrouter: 'OPENROUTER_API_KEY',
  openai: 'OPENAI_API_KEY',
  fireworks: 'FIREWORKS_API_KEY',
  amd: 'AMD_API_KEY',
}

// `baseUrl` is set on API hops; chatRequest falls back to the route's own when it is missing.
export type Hop = { route: Route; model: string; apiKey?: string; baseUrl?: string }

const read = (env: Env, name: string): string | undefined => env[name]?.trim() || undefined

// Each API route's OpenAI-compatible base; `/models` and `/chat/completions` sit below it.
// <ROUTE>_BASE_URL (AMD_BASE_URL, OPENAI_BASE_URL…) moves one, so a moved endpoint needs no release.
export const AMD_BASE_URL = 'https://api.tokenlab.amd.com/v1'
const BASE_URL: Record<BuiltinRoute, string> = {
  openrouter: 'https://openrouter.ai/api/v1',
  openai: 'https://api.openai.com/v1',
  fireworks: 'https://api.fireworks.ai/inference/v1',
  amd: AMD_BASE_URL,
}
export const baseUrlOf = (route: ApiRoute, env: Env = {}): string =>
  ((isBuiltin(route) ? (read(env, `${route.toUpperCase()}_BASE_URL`) ?? BASE_URL[route]) : providerOf(route, env)?.baseUrl) ?? '').replace(/\/+$/, '')

// A provider the .env file adds: BGH_PROVIDER_<NAME>_BASE_URL (any OpenAI-compatible endpoint),
// _MODEL (one model, or several split by commas, the first the default) and _API_KEY (optional,
// for an endpoint that takes none). It runs once BASE_URL and MODEL are set; NAME becomes the
// route, lowercased, '_' read as '-'. A built-in route's name, 'claude' or 'auto' is refused.
export type Provider = { name: string; baseUrl: string; keyName: string; models: string[] }
const PROVIDER_LINE = /^BGH_PROVIDER_([A-Z0-9][A-Z0-9_]*?)_BASE_URL$/
export function customProviders(env: Env): Provider[] {
  const out: Provider[] = []
  for (const k of Object.keys(env).sort()) {
    const id = PROVIDER_LINE.exec(k)?.[1]
    const baseUrl = read(env, k)
    if (!id || !baseUrl) continue
    const name = id.toLowerCase().replace(/_/g, '-')
    if (isBuiltin(name) || name === 'claude' || name === 'auto' || out.some((p) => p.name === name)) continue
    const models = (read(env, `BGH_PROVIDER_${id}_MODEL`) ?? '').split(',').map((m) => m.trim()).filter(Boolean)
    if (models.length) out.push({ name, baseUrl, keyName: `BGH_PROVIDER_${id}_API_KEY`, models })
  }
  return out
}
const providerOf = (route: string, env: Env): Provider | undefined => customProviders(env).find((p) => p.name === route)

// Every API route this .env can name: the built-ins, then its own providers.
export const apiRoutes = (env: Env = {}): ApiRoute[] => [...ROUTES, ...customProviders(env).map((p) => p.name)]
export const keyNameOf = (route: ApiRoute, env: Env = {}): string =>
  isBuiltin(route) ? KEY_NAME[route] : (providerOf(route, env)?.keyName ?? '')
// A route's pick list, the first entry its default; a provider's comes from its _MODEL line.
export const modelChoicesOf = (route: Route, env: Env = {}): string[] =>
  route === 'claude' || isBuiltin(route) ? MODEL_CHOICES[route] : (providerOf(route, env)?.models ?? [])

// What the settings pane keeps in `$.store`. Keys stay in the .env file, never here.
export type Prefs = {
  enabled: boolean
  llm: boolean
  langfuse: boolean
  // The route tried first; 'auto' keeps the .env order (B3_GRAMMAR_PROVIDER, then key order).
  first: Route | 'auto'
  // A model per route the person picked; a route left out runs its default.
  models: Partial<Record<Route, string>>
  // Routes switched off on the Providers tab; their keys stay in the .env file.
  off: Route[]
  // The order the Providers tab set, first to last; a route left out keeps its place after them.
  order: Route[]
  llmDelayMs: number
}

export const DEFAULT_PREFS: Prefs = {
  enabled: true,
  llm: true,
  langfuse: true,
  first: 'auto',
  models: {},
  off: [],
  order: [],
  llmDelayMs: 1500,
}

// Whatever an older or hand-edited store holds, read back as a whole Prefs.
export function readPrefs(saved: unknown): Prefs {
  const o = (saved && typeof saved === 'object' ? saved : {}) as Partial<Prefs>
  const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d)
  // A provider from the .env may be gone by now; chain skips a route it can't run.
  const isRoute = (v: unknown): v is string => typeof v === 'string' && ROUTE_NAME.test(v) && v !== 'auto'
  const models: Partial<Record<Route, string>> = {}
  if (o.models && typeof o.models === 'object') {
    for (const [k, v] of Object.entries(o.models)) {
      if (isRoute(k) && typeof v === 'string' && v.trim()) models[k] = v.trim()
    }
  }
  const off = Array.isArray(o.off) ? [...new Set(o.off.filter(isRoute))] : []
  const order = Array.isArray(o.order) ? [...new Set(o.order.filter(isRoute))] : []
  return {
    enabled: bool(o.enabled, DEFAULT_PREFS.enabled),
    llm: bool(o.llm, DEFAULT_PREFS.llm),
    langfuse: bool(o.langfuse, DEFAULT_PREFS.langfuse),
    first: isRoute(o.first) ? o.first : 'auto',
    models,
    off,
    order,
    llmDelayMs: LLM_DELAYS.includes(o.llmDelayMs as number) ? (o.llmDelayMs as number) : DEFAULT_PREFS.llmDelayMs,
  }
}

const ROUTE_NAME = /^[a-z0-9][a-z0-9-]*$/

// The pane's pick lists. The first entry of each is the default.
export const MODEL_CHOICES: Record<BuiltinRoute | 'claude', string[]> = {
  openrouter: ['qwen/qwen3-235b-a22b-2507', 'openai/gpt-5-mini', 'google/gemini-2.5-flash-lite'],
  openai: ['gpt-5.4-mini', 'gpt-5.4-nano'],
  fireworks: ['accounts/fireworks/models/minimax-m3'],
  amd: ['DeepSeek-V4.1-Flash', 'Qwen4-35B-A3B'],
  claude: ['haiku', 'sonnet'],
}
export const LLM_DELAYS = [800, 1500, 3000]

// The next entry after `current`, wrapping; an unknown current starts the list over.
export function cycle<T>(list: readonly T[], current: T): T {
  const i = list.indexOf(current)
  return list[(i + 1) % list.length] as T
}

// The chain the LLM stage walks: routeOrder's routes that are on and can run (a built-in needs its
// key, a provider from the .env its model), Haiku through the session last unless moved. Each hop
// runs the pane's model for its route, else B3_GRAMMAR_MODEL on the first hop, else the default.
export function chain(env: Env, prefs: Prefs = DEFAULT_PREFS): Hop[] {
  if (read(env, 'B3_GRAMMAR_LLM') === 'off' || !prefs.llm) return []
  const routes = routeOrder(env, prefs).filter((r) => !prefs.off.includes(r))
  const hops: Hop[] = []
  for (const route of routes) {
    if (route === 'claude') {
      hops.push({ route, model: DEFAULT_MODEL.claude })
      continue
    }
    const apiKey = read(env, keyNameOf(route, env))
    if (isBuiltin(route)) {
      if (apiKey) hops.push({ route, model: DEFAULT_MODEL[route], apiKey, baseUrl: baseUrlOf(route, env) })
      continue
    }
    const model = modelChoicesOf(route, env)[0]
    if (model) hops.push({ route, model, ...(apiKey ? { apiKey } : {}), baseUrl: baseUrlOf(route, env) })
  }
  const model = read(env, 'B3_GRAMMAR_MODEL')
  if (model && hops[0]) hops[0] = { ...hops[0], model }
  return hops.map((h) => (prefs.models[h.route] ? { ...h, model: prefs.models[h.route]! } : h))
}

// Every route in the order the chain tries them, switched off or not: the Providers tab's order,
// else the first route (the pane's older pick, else B3_GRAMMAR_PROVIDER), then the rest as listed.
export function routeOrder(env: Env, prefs: Prefs = DEFAULT_PREFS): Route[] {
  const all: Route[] = [...apiRoutes(env), 'claude']
  const forced = prefs.first !== 'auto' ? prefs.first : read(env, 'B3_GRAMMAR_PROVIDER')
  const lead = prefs.order.length ? prefs.order : forced ? [forced] : []
  const head = lead.filter((r) => all.includes(r))
  return [...head, ...all.filter((r) => !head.includes(r))]
}

// One step up (-1) or down (+1) for `route` in the order shown, saved whole so it sticks.
export function moveRoute(order: Route[], route: Route, by: -1 | 1): Route[] {
  const out = [...order]
  const i = out.indexOf(route)
  const j = i + by
  if (i < 0 || j < 0 || j >= out.length) return out
  ;[out[i], out[j]] = [out[j]!, out[i]!]
  return out
}

// Routes that can run here: each with a key, and the session's own model.
export const availableRoutes = (env: Env): Route[] => [
  ...ROUTES.filter((r) => read(env, KEY_NAME[r])),
  ...customProviders(env).map((p) => p.name),
  'claude',
]

// ---------------------------------------------------------------------------
// Which models the providers still serve

// Each provider's model list. OpenRouter's needs no key and carries dates and prices.
export const modelsUrl = (route: ApiRoute, env: Env = {}): string => `${baseUrlOf(route, env)}/models`
// A list younger than this is reused from `$.store` instead of fetched again.
export const MODELS_TTL_MS = 12 * 60 * 60 * 1000

// `created` in seconds; `price` is prompt plus completion per token, where the provider says.
export type ListedModel = { id: string; created?: number; price?: number }

export function parseModelList(text: string): ListedModel[] | undefined {
  try {
    const json = JSON.parse(text) as { data?: unknown }
    if (!Array.isArray(json.data)) return undefined
    const out: ListedModel[] = []
    for (const m of json.data as Record<string, unknown>[]) {
      if (!m || typeof m !== 'object' || typeof m.id !== 'string') continue
      const entry: ListedModel = { id: m.id }
      if (typeof m.created === 'number') entry.created = m.created
      const p = m.pricing as { prompt?: unknown; completion?: unknown } | undefined
      const price = p ? Number(p.prompt) + Number(p.completion) : NaN
      if (Number.isFinite(price) && price >= 0) entry.price = price
      out.push(entry)
    }
    return out.length ? out : undefined
  } catch {
    return undefined
  }
}

// The model a hop runs: the one asked for while the provider lists it, else its successor (see
// successorOf), else the first pick-list entry it does list. No list, or nothing to stand in, keeps
// the one asked for. `successor` says the stand-in is a successor, so a saved pick can move to it.
export function liveModel(
  route: ApiRoute,
  model: string,
  listed: ListedModel[] | undefined,
  env: Env = {},
): { model: string; gone: boolean; successor?: boolean } {
  if (!listed?.length || listed.some((m) => m.id === model)) return { model, gone: false }
  const heir = successorOf(model, listed)
  if (heir) return { model: heir, gone: true, successor: true }
  const next = modelChoicesOf(route, env).find((c) => listed.some((m) => m.id === c))
  return { model: next ?? model, gone: true }
}

// Words that make a model a different kind of thing; a sibling has the same set.
const VARIANT_WORDS = new Set(['mini', 'nano', 'lite', 'flash', 'pro', 'small', 'large', 'turbo', 'coder', 'vl', 'thinking', 'instruct', 'image', 'audio', 'preview', 'free', 'codex', 'chat', 'search', 'realtime', 'oss', 'deep', 'research', 'guard', 'embed', 'tts', 'transcribe', 'diarize', 'translate', 'moderation', 'embedding', 'whisper', 'live', 'healthcare'])
const variantsOf = (name: string): string => name.split('-').filter((w) => VARIANT_WORDS.has(w)).sort().join('-')

// A newer OpenRouter model of the same vendor, family and kind that costs the same or less.
// 'qwen/qwen3-235b-a22b-2507' looks for 'qwen/qwen3-…'. Only ever a hint; nothing switches.
export function newerSibling(model: string, listed: ListedModel[] | undefined): string | undefined {
  const cur = listed?.find((m) => m.id === model)
  if (!listed || !cur?.created || cur.price === undefined) return undefined
  const [vendor, name = ''] = model.split('/')
  const family = name.split('-')[0]
  const kind = variantsOf(name)
  let best: ListedModel | undefined
  for (const m of listed) {
    const [v, n = ''] = m.id.split('/')
    if (m.id === model || m.id.includes(':') || v !== vendor || n.split('-')[0] !== family || variantsOf(n) !== kind) continue
    if (!m.created || m.created <= cur.created || m.price === undefined || m.price > cur.price) continue
    if (!best || m.created > (best.created ?? 0)) best = m
  }
  return best?.id
}

// The newest listed model that replaces a gone one: same vendor, same family (the letters the
// name opens with: 'gpt-5-mini' is 'gpt', 'qwen3-235b' is 'qwen') and the same kind words, so a
// gone mini becomes the newest mini, never a nano or a realtime model. Dated snapshots
// ('…-2026-03-17') and ':' variants are skipped; a model with no `created` can't be ranked. A name
// with a size ('235b') only passes to one within half to twice that size.
export function successorOf(model: string, listed: ListedModel[] | undefined): string | undefined {
  if (!listed) return undefined
  const split = (id: string) => (id.includes('/') ? [id.slice(0, id.lastIndexOf('/')), id.slice(id.lastIndexOf('/') + 1)] : ['', id])
  const familyOf = (name: string) => /^[a-z]+/i.exec(name)?.[0]?.toLowerCase() ?? ''
  const [vendor, name = ''] = split(model)
  const family = familyOf(name)
  const kind = variantsOf(name)
  const sizeOf = (n: string) => Number(/(?:^|-)(\d+(?:\.\d+)?)b(?:-|$)/i.exec(n)?.[1] ?? NaN)
  const size = sizeOf(name)
  if (!family) return undefined
  let best: ListedModel | undefined
  for (const m of listed) {
    const [v, n = ''] = split(m.id)
    if (m.id === model || m.id.includes(':') || /-\d{4}-\d{2}-\d{2}$/.test(n)) continue
    if (v !== vendor || familyOf(n) !== family || variantsOf(n) !== kind || !m.created) continue
    if (Number.isFinite(size) && !(sizeOf(n) >= size / 2 && sizeOf(n) <= size * 2)) continue
    if (!best || m.created > (best.created ?? 0)) best = m
  }
  return best?.id
}

// ---------------------------------------------------------------------------
// How often each model's fixes are taken

// Per model ('openrouter qwen3-235b-a22b-2507', or 'harper' when no LLM spoke): fixes applied
// with alt+a, and drafts sent with fixes still showing.
export type Tally = Record<string, { yes: number; no: number }>

export function readTally(saved: unknown): Tally {
  const out: Tally = {}
  if (!saved || typeof saved !== 'object') return out
  for (const [k, v] of Object.entries(saved as Record<string, unknown>)) {
    const o = v as { yes?: unknown; no?: unknown } | null
    if (o && typeof o.yes === 'number' && typeof o.no === 'number') out[k] = { yes: o.yes, no: o.no }
  }
  return out
}

export function addTally(t: Tally, who: string, accepted: boolean): Tally {
  const was = t[who] ?? { yes: 0, no: 0 }
  return { ...t, [who]: accepted ? { yes: was.yes + 1, no: was.no } : { yes: was.yes, no: was.no + 1 } }
}

// Who the tally credits for the fixes shown: the model behind the first LLM fix, else Harper. A
// hop that answered with no edits gets nothing.
export function creditOf(issues: Issue[]): string {
  const llm = issues.find((i) => i.source === 'llm' && i.by)
  return llm?.by?.replace(/ \(cached\)$/, '') ?? 'harper'
}

// The store file is per machine, so two sessions write it. Each write re-reads it and adds only
// what this session changed since it last read or wrote.

// `fresh` (the store now) plus this session's counts since `base`.
export function mergeTally(fresh: Tally, base: Tally, local: Tally): Tally {
  const out: Tally = { ...fresh }
  for (const [who, now] of Object.entries(local)) {
    const was = base[who] ?? { yes: 0, no: 0 }
    const there = out[who] ?? { yes: 0, no: 0 }
    out[who] = { yes: there.yes + now.yes - was.yes, no: there.no + now.no - was.no }
  }
  return out
}

// The stored word list with this session's additions and removals.
export function mergeWords(fresh: unknown, add: string[], remove: string[]): string[] {
  const set = new Set(Array.isArray(fresh) ? fresh.filter((w): w is string => typeof w === 'string') : [])
  for (const w of add) set.add(w)
  for (const w of remove) set.delete(w)
  return [...set]
}

// One page of the ignore list as the settings pane shows it: sorted, `size` a page, the page
// number clamped so a list that shrank under the pane still lands on a real page.
export const IGNORE_PAGE_SIZE = 9
export function pageOf(words: Iterable<string>, page: number, size: number = IGNORE_PAGE_SIZE): { words: string[]; page: number; pages: number; total: number } {
  const all = [...words].sort()
  const pages = Math.max(1, Math.ceil(all.length / size))
  const at = Math.min(Math.max(0, Math.floor(page) || 0), pages - 1)
  return { words: all.slice(at * size, at * size + size), page: at, pages, total: all.length }
}

// The stored answers with ours laid over them (ours win, ours count as newest), at most `max`.
export function mergeCache<T>(fresh: unknown, ours: [string, T][], max: number): [string, T][] {
  const map = new Map<string, T>(Array.isArray(fresh) ? (fresh as [string, T][]).filter((e) => Array.isArray(e) && typeof e[0] === 'string') : [])
  for (const [k, v] of ours) {
    map.delete(k)
    map.set(k, v)
  }
  return [...map.entries()].slice(-max)
}

// 'qwen3-235b-a22b-2507 72% (40) · haiku 55% (31)', busiest first, at most `max`.
export function tallyLine(t: Tally, max = 5): string {
  const rows = Object.entries(t)
    .map(([who, { yes, no }]) => ({ who: who.split(' ').pop() ?? who, n: yes + no, pct: Math.round((100 * yes) / Math.max(1, yes + no)) }))
    .filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n)
  if (!rows.length) return 'nothing yet'
  return rows.slice(0, max).map((r) => `${r.who} ${r.pct}% (${r.n})`).join(' \u{b7} ')
}

// ---------------------------------------------------------------------------
// Where files go, on Linux, macOS and Windows

// Windows has no HOME (USERPROFILE instead) and keeps settings under APPDATA, caches under
// LOCALAPPDATA. Elsewhere the XDG names win, then ~/.config and ~/.cache, macOS included.
export function dirsFor(env: Env): { config: string; cache: string; sep: string } {
  const windows = !read(env, 'HOME') && !!(read(env, 'APPDATA') || read(env, 'USERPROFILE'))
  if (windows) {
    const home = read(env, 'USERPROFILE') ?? 'C:\\'
    const config = read(env, 'APPDATA') ?? `${home}\\AppData\\Roaming`
    const cache = read(env, 'LOCALAPPDATA') ?? `${home}\\AppData\\Local`
    return { config: `${config}\\bgh`, cache: `${cache}\\bgh`, sep: '\\' }
  }
  const home = read(env, 'HOME') ?? '.'
  const config = read(env, 'XDG_CONFIG_HOME') ?? `${home}/.config`
  const cache = read(env, 'XDG_CACHE_HOME') ?? `${home}/.cache`
  return { config: `${config}/bgh`, cache: `${cache}/bgh`, sep: '/' }
}

export const SYSTEM_PROMPT = [
  'You are a copy editor for English prompts a developer types to an AI coding assistant.',
  'For each numbered sentence, propose the smallest edits that fix grammar, spelling, word choice,',
  'or clearly awkward phrasing so it reads as natural English.',
  'Never change meaning, tone, technical terms, code, file paths, commands, names, or placeholders.',
  'Do not add politeness or filler. If a sentence is fine, propose nothing for it.',
  'Reply with JSON only, no prose:',
  '{"edits":[{"i":<sentence number>,"from":"<exact substring of that sentence>","to":"<replacement>"}]}',
].join(' ')

export const userPrompt = (batch: string[]): string => batch.map((s, i) => `${i}: ${s}`).join('\n')

export type HttpRequest = { url: string; headers: Record<string, string>; body: string }

export function chatRequest(hop: Hop & { route: ApiRoute }, user: string): HttpRequest {
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: user },
  ]
  let body: Record<string, unknown>
  if (hop.route === 'openai') {
    // gpt-5 models reason by default and count it against the cap; keep it minimal.
    body = { model: hop.model, messages, max_completion_tokens: 800 }
    if (hop.model.startsWith('gpt-5')) body.reasoning_effort = 'minimal'
  } else if (hop.route === 'openrouter') {
    body = { model: hop.model, messages, max_tokens: 400, temperature: 0, usage: { include: true } }
    // OpenAI's endpoints on OpenRouter refuse reasoning off (b3-dict found this out).
    if (!hop.model.startsWith('openai/')) body.reasoning = { enabled: false }
  } else {
    body = { model: hop.model, messages, max_tokens: 400, temperature: 0 }
    // AMD Token Lab's MiniCPM5-2B reasons by default, spends the 400 tokens on it and answers
    // null; `reasoning_effort` is the knob it takes (it refuses `reasoning.enabled`).
    if (hop.route === 'amd') body.reasoning_effort = 'none'
  }
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  // A provider from the .env may take no key (a local server).
  if (hop.apiKey) headers.Authorization = `Bearer ${hop.apiKey}`
  if (hop.route === 'openrouter') headers['X-Title'] = 'B3 Grammar Helper'
  return { url: `${(hop.baseUrl ?? baseUrlOf(hop.route)).replace(/\/+$/, '')}/chat/completions`, headers, body: JSON.stringify(body) }
}

export type Usage = { input: number; output: number; cost?: number }

export function parseChat(text: string): { content: string; usage: Usage } | { error: string } {
  try {
    const json = JSON.parse(text) as {
      choices?: { message?: { content?: string } }[]
      usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number }
      error?: { message?: string }
    }
    if (json.error) return { error: json.error.message ?? 'provider error' }
    const content = json.choices?.[0]?.message?.content
    if (typeof content !== 'string') return { error: 'no content' }
    const usage: Usage = { input: json.usage?.prompt_tokens ?? 0, output: json.usage?.completion_tokens ?? 0 }
    if (typeof json.usage?.cost === 'number') usage.cost = json.usage.cost
    return { content, usage }
  } catch {
    return { error: 'response was not JSON' }
  }
}

export type Edit = { i: number; from: string; to: string }

// The model's reply as edits. Reasoning blocks and code fences around the JSON are dropped.
export function parseEdits(content: string): Edit[] | undefined {
  const cleaned = content.replace(/<think>[\s\S]*?<\/think>/g, '')
  const json = cleaned.match(/\{[\s\S]*\}/)?.[0]
  if (!json) return undefined
  try {
    const parsed = JSON.parse(json) as { edits?: unknown }
    if (!Array.isArray(parsed.edits)) return undefined
    return parsed.edits.filter(
      (e): e is Edit =>
        typeof e === 'object' && e !== null &&
        typeof (e as Edit).i === 'number' && typeof (e as Edit).from === 'string' &&
        typeof (e as Edit).to === 'string' && (e as Edit).from !== (e as Edit).to && (e as Edit).from !== '',
    )
  } catch {
    return undefined
  }
}

// Edits of one sentence, placed in the draft.
export function placeEdits(sentence: Sentence, edits: Omit<Edit, 'i'>[]): Issue[] {
  const issues: Issue[] = []
  for (const edit of edits) {
    const at = sentence.text.indexOf(edit.from)
    if (at < 0) continue
    const start = sentence.start + at
    issues.push({ start, end: start + edit.from.length, to: edit.to, source: 'llm', message: 'style' })
  }
  return issues
}

// ---------------------------------------------------------------------------
// Merging, painting, applying

// The LLM wins a clash (Harper is the instant preview it refines); nothing lands on a protected
// span; no two issues overlap.
export function merge(harper: Issue[], llm: Issue[], guard: Range[]): Issue[] {
  const out: Issue[] = []
  for (const issue of [...llm, ...harper]) {
    if (guard.some((g) => overlaps(issue, g))) continue
    if (out.some((o) => overlaps(issue, o) || overlaps(o, issue) || (o.start === issue.start && o.end === issue.end))) continue
    out.push(issue)
  }
  return out.sort((a, b) => a.start - b.start)
}

// The person's "leave this word alone" list, matched case-insensitively on the flagged text.
export const normalizeWord = (word: string): string => word.trim().toLowerCase()

export function dropIgnored(text: string, issues: Issue[], ignore: ReadonlySet<string>): Issue[] {
  return issues.filter((i) => i.end === i.start || !ignore.has(normalizeWord(text.slice(i.start, i.end))))
}

export const fixesOf = (text: string, issues: Issue[]): { from: string; to: string; by: string }[] =>
  issues.map((i) => ({ from: text.slice(i.start, i.end), to: i.to, by: i.by ?? i.source }))

// The band's header: every source that has a fix showing, in order of first appearance.
export const sourcesOf = (fixes: { by: string }[]): string => [...new Set(fixes.map((f) => f.by))].join(' + ')

// A model id short enough for one line: 'accounts/fireworks/models/minimax-m3' → 'minimax-m3'.
export const shortModel = (model: string): string => model.split('/').pop() ?? model

export type Decoration = {
  start: number
  end: number
  virtualText?: string
  color?: string
  dimColor?: boolean
  underline?: boolean
  strikethrough?: boolean
}

export function decorations(issues: Issue[]): Decoration[] {
  const out: Decoration[] = []
  for (const issue of issues) {
    if (issue.end > issue.start) {
      out.push({ start: issue.start, end: issue.end, color: 'warning', underline: true, strikethrough: issue.to === '' })
    }
    if (issue.to !== '') {
      out.push({ start: issue.end, end: issue.end, virtualText: ` \u{2192}${issue.to}`, dimColor: true })
    }
  }
  return out
}

export function applyIssues(text: string, cursor: number, issues: Issue[]): { text: string; cursor: number } {
  let out = text
  let caret = cursor
  for (const issue of [...issues].sort((a, b) => b.start - a.start)) {
    out = out.slice(0, issue.start) + issue.to + out.slice(issue.end)
    const delta = issue.to.length - (issue.end - issue.start)
    if (caret >= issue.end) caret += delta
    else if (caret > issue.start) caret = issue.start + issue.to.length
  }
  return { text: out, cursor: caret }
}

// ---------------------------------------------------------------------------
// Settings file and Langfuse

export function parseDotenv(text: string): Env {
  const env: Env = {}
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)
    const name = m?.[1]
    if (!m || !name) continue
    let value = m[2] ?? ''
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1)
    else value = value.replace(/\s+#.*$/, '')
    env[name] = value
  }
  return env
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

export function base64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const n = ((bytes[i] ?? 0) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    out += B64.charAt((n >> 18) & 63) + B64.charAt((n >> 12) & 63)
    out += i + 1 < bytes.length ? B64.charAt((n >> 6) & 63) : '='
    out += i + 2 < bytes.length ? B64.charAt(n & 63) : '='
  }
  return out
}

export function hexId(bytes: number): string {
  const buf = new Uint8Array(bytes)
  crypto.getRandomValues(buf)
  return [...buf].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export type LangfuseKeys = { publicKey: string; secretKey: string; baseUrl: string }

export function langfuseKeys(env: Env): LangfuseKeys | undefined {
  const publicKey = read(env, 'LANGFUSE_PUBLIC_KEY')
  const secretKey = read(env, 'LANGFUSE_SECRET_KEY')
  if (!publicKey || !secretKey) return undefined
  const baseUrl = (read(env, 'LANGFUSE_BASE_URL') ?? 'https://cloud.langfuse.com').replace(/\/+$/, '')
  return { publicKey, secretKey, baseUrl }
}

export type SpanRecord = {
  name: string
  startMs: number
  endMs: number
  attrs: Record<string, string | number | boolean | string[] | undefined>
}

type OtlpValue =
  | { stringValue: string }
  | { intValue: string }
  | { doubleValue: number }
  | { boolValue: boolean }
  | { arrayValue: { values: { stringValue: string }[] } }

function otlpValue(v: string | number | boolean | string[]): OtlpValue {
  if (Array.isArray(v)) return { arrayValue: { values: v.map((s) => ({ stringValue: s })) } }
  if (typeof v === 'boolean') return { boolValue: v }
  if (typeof v === 'number') return Number.isInteger(v) ? { intValue: String(v) } : { doubleValue: v }
  return { stringValue: v }
}

const ns = (ms: number): string => `${Math.round(ms)}000000`

// One OTLP/HTTP JSON body: a root span carrying the trace attributes and its children.
export function otlpTrace(traceId: string, root: SpanRecord, children: SpanRecord[], release: string): string {
  const rootId = hexId(8)
  const span = (s: SpanRecord, spanId: string, parentSpanId?: string) => ({
    traceId,
    spanId,
    ...(parentSpanId ? { parentSpanId } : {}),
    name: s.name,
    kind: 1,
    startTimeUnixNano: ns(s.startMs),
    endTimeUnixNano: ns(s.endMs),
    attributes: Object.entries(s.attrs)
      .filter((kv): kv is [string, string | number | boolean | string[]] => kv[1] !== undefined)
      .map(([key, value]) => ({ key, value: otlpValue(value) })),
  })
  return JSON.stringify({
    resourceSpans: [
      {
        resource: {
          attributes: [
            { key: 'service.name', value: { stringValue: 'bgh' } },
            { key: 'service.version', value: { stringValue: release } },
          ],
        },
        scopeSpans: [
          {
            scope: { name: 'bgh', version: release },
            spans: [span(root, rootId), ...children.map((c) => span(c, hexId(8), rootId))],
          },
        ],
      },
    ],
  })
}

// ---------------------------------------------------------------------------
// The keys file a new machine starts with: every name, every value blank.

export const ENV_TEMPLATE = `# B3 Grammar Helper (bgh) keys. Fill in what you have, then run: /bgh reload
# Variables already in the environment win over this file. Leave a line blank to skip it.

# LLM routes, tried in this order when set. With none, Haiku runs through your Claude login.
OPENROUTER_API_KEY=
OPENAI_API_KEY=
FIREWORKS_API_KEY=
AMD_API_KEY=
# AMD Token Lab endpoint; blank means https://api.tokenlab.amd.com/v1
AMD_BASE_URL=
# Any route's endpoint moves the same way; blank means the provider's own.
#OPENROUTER_BASE_URL=
#OPENAI_BASE_URL=
#FIREWORKS_BASE_URL=

# Another OpenAI-compatible provider: three lines per provider, <NAME> your own (GROQ, LOCAL…),
# tried after the routes above. _MODEL takes one model or several split by commas; _API_KEY may
# stay unset for an endpoint that takes none. The providers tab (/bgh providers) switches any route off.
#   BGH_PROVIDER_<NAME>_BASE_URL  e.g. https://api.groq.com/openai/v1
#   BGH_PROVIDER_<NAME>_MODEL
#   BGH_PROVIDER_<NAME>_API_KEY

# Optional: put one route first (openrouter | openai | fireworks | amd | claude | a provider's name) and pick its model.
# The providers tab (/bgh providers) sets the order and models, and wins over these.
#B3_GRAMMAR_PROVIDER=
#B3_GRAMMAR_MODEL=
# Harper only, no LLM:
#B3_GRAMMAR_LLM=off

# Langfuse tracing, on only when both keys are set. The draft text is sent.
LANGFUSE_PUBLIC_KEY=
LANGFUSE_SECRET_KEY=
# Region your keys were made in; blank means EU (https://cloud.langfuse.com). Others:
# https://us.cloud.langfuse.com \u{b7} https://jp.cloud.langfuse.com \u{b7} https://hipaa.cloud.langfuse.com
LANGFUSE_BASE_URL=
`

// Names the template has and the file never mentions, set, blank or commented. A file made from an
// older template gets these appended, commented, so a new route's keys show up without anything
// already there being touched.
const NAME_LINE = /^\s*#?\s*([A-Z][A-Z0-9_]*)\s*=/
export function missingKeyNames(fileText: string, template: string = ENV_TEMPLATE): string[] {
  const has = new Set(fileText.split(/\r?\n/).map((l) => NAME_LINE.exec(l)?.[1]).filter(Boolean))
  const out: string[] = []
  for (const line of template.split('\n')) {
    const name = NAME_LINE.exec(line)?.[1]
    if (name && !has.has(name) && !out.includes(name)) out.push(name)
  }
  return out
}

// The lines appended for `missingKeyNames`: a dated-by-version comment, then `#NAME=` each.
export const keyNamesAppendix = (fileText: string, names: string[], release: string): string =>
  `${fileText.endsWith('\n') || fileText === '' ? '' : '\n'}\n# Added by bgh ${release}\n${names.map((n) => `#${n}=`).join('\n')}\n`

// A file that holds nothing but blanks and comments needs the template; one with a value doesn't.
export const needsTemplate = (text: string | undefined): boolean =>
  text === undefined || !text.split(/\r?\n/).some((l) => l.trim() && !l.trim().startsWith('#'))

// Where harper-cli comes from, per machine. Release builds need no Rust.
export const HARPER_RELEASES = 'https://github.com/Automattic/harper/releases/latest'

// ---------------------------------------------------------------------------
// The setup guide the settings pane draws: what this machine still needs, and how.

export type Platform = { os: 'linux' | 'darwin' | 'windows' | 'unknown'; distro: string; arch: string }

// From `uname -s`, `uname -m` and /etc/os-release; Windows has none of them, so a failed uname
// on a machine with Windows folders reads as Windows.
export function platformOf(uname: string | undefined, machine: string | undefined, osRelease: string | undefined, windowsDirs: boolean): Platform {
  const s = (uname ?? '').trim().toLowerCase()
  const os: Platform['os'] = s === 'linux' ? 'linux' : s === 'darwin' ? 'darwin' : !s && windowsDirs ? 'windows' : 'unknown'
  const distro = osRelease?.match(/^ID="?([\w.-]+)"?$/m)?.[1]?.toLowerCase() ?? ''
  const m = (machine ?? '').trim().toLowerCase()
  const arch = m === 'arm64' || m === 'aarch64' ? 'aarch64' : 'x86_64'
  return { os, distro, arch }
}

const RELEASE_URL = 'https://github.com/Automattic/harper/releases/latest/download'

// One command that puts harper-cli on PATH here: the package manager where there is one Harper
// ships for, else the release build.
export function harperInstall(p: Platform): string {
  if (p.os === 'darwin') return 'brew install harper'
  if (p.os === 'windows') return `download ${RELEASE_URL}/harper-cli-x86_64-pc-windows-msvc.zip, put harper-cli.exe on PATH`
  if (p.distro === 'arch' || p.distro === 'cachyos' || p.distro === 'endeavouros' || p.distro === 'manjaro')
    return 'sudo pacman -S harper'
  return `mkdir -p ~/.local/bin && curl -sL ${RELEASE_URL}/harper-cli-${p.arch}-unknown-linux-gnu.tar.gz | tar xz -C ~/.local/bin`
}

// ---------------------------------------------------------------------------
// Setup key k (and /bgh keys): bind the band's two actions in keybindings.json. No terminal
// setting is touched. alt+a and alt+i come first; a key another action holds is left to it and the
// next candidate is tried. Candidates are single strokes: a ctrl+x chord never reached these two
// actions when tried in Orca on 14/11/2026, from the Global block or the Chat one.

export type FileEdit = { status: 'ok' | 'set' | 'manual'; text?: string; note: string }

// One action, the name the report gives it, and its keys, most wanted first.
export type KeyWant = { label: string; action: string; keys: string[] }

type KeybindingsDoc = { bindings?: unknown } & Record<string, unknown>
type Block = { context?: unknown; bindings?: Record<string, unknown> }

// Every [key, action] pair in every block, skipping blocks that aren't the expected shape.
function bindingEntries(blocks: unknown[]): [string, unknown][] {
  return blocks.flatMap((b) => {
    const binds = (b as Block | null)?.bindings
    return b && typeof b === 'object' && binds && typeof binds === 'object' ? Object.entries(binds) : []
  })
}

// One spelling per physical key: meta, opt and option are alt; modifiers sorted; lower case.
export function sameKey(key: string): string {
  return key
    .toLowerCase()
    .split(' ')
    .filter(Boolean)
    .map((stroke) => {
      const parts = stroke.split('+').map((part) => (/^(opt|option|meta)$/.test(part) ? 'alt' : part))
      const last = parts.pop() ?? ''
      return [...new Set(parts)].sort().concat(last).join('+')
    })
    .join(' ')
}

// Every key the file binds to `action`, in any context.
export function keysFor(text: string | undefined, action: string): string[] {
  try {
    const doc = JSON.parse(text ?? '') as KeybindingsDoc
    if (!Array.isArray(doc.bindings)) return []
    return bindingEntries(doc.bindings).filter(([, a]) => a === action).map(([k]) => k)
  } catch {
    return []
  }
}

// A key as the OS names it: `alt + shift + a` on Linux and Windows, `Option + Shift + a` on a Mac.
export function keyName(key: string, os: string): string {
  const mac = os === 'darwin'
  return key
    .split(' ')
    .filter(Boolean)
    .map((stroke) => {
      const parts = stroke.split('+')
      const last = parts.pop() ?? ''
      const mods = parts.map((part) => {
        if (/^(alt|opt|option|meta)$/i.test(part)) return mac ? 'Option' : 'alt'
        return mac ? part.charAt(0).toUpperCase() + part.slice(1).toLowerCase() : part.toLowerCase()
      })
      return [...mods, last].join(' + ')
    })
    .join(' ')
}

// What the band's buttons, the help and setup show: the keys bound to an action, or the default.
export const keyLabel = (keys: string[], fallback: string, os: string): string =>
  (keys.length ? keys : [fallback]).map((k) => keyName(k, os)).join(' / ')

export function addKeys(text: string | undefined, wants: KeyWant[]): FileEdit {
  let doc: KeybindingsDoc
  if (text === undefined || !text.trim()) {
    doc = { $schema: 'https://www.schemastore.org/claude-code-keybindings.json', bindings: [] }
  } else {
    try {
      doc = JSON.parse(text) as KeybindingsDoc
    } catch {
      return { status: 'manual', note: 'not valid JSON, left alone' }
    }
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return { status: 'manual', note: 'not a JSON object, left alone' }
  if (doc.bindings === undefined) doc.bindings = []
  if (!Array.isArray(doc.bindings)) return { status: 'manual', note: '"bindings" is not a list, left alone' }
  const blocks = doc.bindings as Block[]
  // A key bound to null is one the person unbound: free to use.
  const held = new Map<string, unknown>()
  const bound = new Set<unknown>()
  for (const [k, a] of bindingEntries(blocks)) {
    if (a === null) continue
    held.set(sameKey(k), a)
    bound.add(a)
  }
  let global = blocks.find((b) => b?.context === 'Global')
  const added: string[] = []
  const passed: string[] = []
  const missing: string[] = []
  for (const want of wants) {
    if (bound.has(want.action)) continue
    const free = want.keys.find((k) => !held.has(sameKey(k)))
    for (const k of want.keys) {
      if (k === free) break
      passed.push(`${k} runs ${String(held.get(sameKey(k)))}`)
    }
    if (!free) {
      missing.push(want.action)
      continue
    }
    if (!global) {
      global = { context: 'Global', bindings: {} }
      blocks.unshift(global)
    }
    if (!global.bindings || typeof global.bindings !== 'object') global.bindings = {}
    global.bindings[free] = want.action
    held.set(sameKey(free), want.action)
    bound.add(want.action)
    added.push(free)
  }
  const tail = [passed.length && `skipped ${passed.join(', ')}`, missing.length && `no free key left for ${missing.join(', ')}`].filter(Boolean).join('; ')
  if (!added.length) {
    return missing.length ? { status: 'manual', note: `${tail}: bind it by hand` } : { status: 'ok', note: 'keys bound already' }
  }
  return {
    status: missing.length ? 'manual' : 'set',
    text: `${JSON.stringify(doc, null, 2)}\n`,
    note: `bound ${added.join(', ')}${tail ? `; ${tail}` : ''}`,
  }
}

export type KeyLine = { name: string; status: 'ok' | 'set' | 'manual' | 'failed'; note: string }

// One line per item for the setup pane and /bgh keys.
export function keyLines(lines: KeyLine[]): string[] {
  const mark = { ok: '\u{2713}', set: '+', manual: '!', failed: '\u{2717}' } as const
  const width = Math.max(0, ...lines.map((l) => l.name.length))
  return lines.map((l) => `${mark[l.status]} ${l.name.padEnd(width)}  ${l.note}`)
}

export type TraceResult = { at: number; ok: boolean; detail: string }

// "ok 14:02 (2 min ago)" or "HTTP 401 14:02 (just now)": the pane's last-trace line.
export function traceLine(last: TraceResult | undefined, now: number): string {
  if (!last) return 'none sent yet: type an English sentence and wait for the LLM'
  const d = new Date(last.at)
  const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  const mins = Math.floor((now - last.at) / 60_000)
  const ago = mins < 1 ? 'just now' : mins < 60 ? `${mins} min ago` : `${Math.floor(mins / 60)} h ago`
  return `${last.ok ? 'ok' : last.detail} ${hhmm} (${ago})`
}

// The guide lists every machine, the one it runs on marked, so a page read on Arch still tells
// you what the Mac needs.
export function harperInstallAll(p: Platform): { label: string; cmd: string; here: boolean }[] {
  const arch = p.os === 'linux' ? p.arch : 'x86_64'
  const pacman = harperInstall({ os: 'linux', distro: 'arch', arch })
  const other = harperInstall({ os: 'linux', distro: '', arch })
  const isPacman = harperInstall(p) === pacman && p.os === 'linux'
  return [
    { label: 'macOS', cmd: harperInstall({ os: 'darwin', distro: '', arch }), here: p.os === 'darwin' },
    { label: 'Arch Linux', cmd: pacman, here: isPacman },
    { label: 'other Linux', cmd: other, here: p.os === 'linux' && !isPacman },
  ]
}

// Names a file sets only on a commented line (`#LANGFUSE_BASE_URL=https://…`): a value someone
// meant to use and the mod never reads. The debug and setup panes point at them.
export function commentedOnly(text: string | undefined, names: string[]): string[] {
  if (!text) return []
  const set = parseDotenv(text)
  return names.filter((n) => !set[n]?.trim() && new RegExp(`^\\s*#\\s*${n}\\s*=\\s*\\S`, 'm').test(text))
}

// Langfuse keys work only in the region they were made in. Said with the URL in use, so a 401
// names the fix instead of guessing one.
export const LANGFUSE_REGIONS = 'cloud.langfuse.com (EU), us.cloud.langfuse.com, jp.cloud.langfuse.com, hipaa.cloud.langfuse.com'
export const langfuse401 = (baseUrl: string): string =>
  `HTTP 401: these keys don't belong to ${baseUrl}. Keys only work in the region they were made in (${LANGFUSE_REGIONS}); set LANGFUSE_BASE_URL to yours, without a # in front.`

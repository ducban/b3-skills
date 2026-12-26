// Pure-logic tests: `bun test tests/` from the mod folder. Engine-level behaviour is checked live.
import { describe, expect, test } from 'bun:test'

import {
  vietnameseRanges,
  AMD_BASE_URL,
  MODEL_CHOICES,
  baseUrlOf,
  keyNamesAppendix,
  missingKeyNames,
  modelsUrl,
  applyIssues,
  base64,
  chain,
  chatRequest,
  codePointToUtf16,
  cycle,
  DEFAULT_PREFS,
  addKeys,
  creditOf,
  mergeTally,
  mergeWords,
  pageOf,
  mergeCache,
  keyLabel,
  keyName,
  keyLines,
  keysFor,
  dirsFor,
  harperInstall,
  harperInstallAll,
  commentedOnly,
  langfuse401,
  platformOf,
  traceLine,
  ENV_TEMPLATE,
  needsTemplate,
  readPrefs,
  decorations,
  harperReplacement,
  merge,
  otlpTrace,
  parseDotenv,
  parseEdits,
  parseHarper,
  placeEdits,
  protectedRanges,
  sentences,
  shortModel,
  shouldCheck,
  sourcesOf,
  addTally,
  liveModel,
  successorOf,
  routeOrder,
  moveRoute,
  customProviders,
  modelChoicesOf,
  newerSibling,
  parseModelList,
  readTally,
  tallyLine,
  type Issue,
} from '../hooks/core'

describe('shouldCheck', () => {
  test('English prose of four words or more', () => {
    expect(shouldCheck('Please fix the failing test')).toBe(true)
    expect(shouldCheck('fix it now')).toBe(false)
  })
  test('commands, shell escapes and Vietnamese are skipped', () => {
    expect(shouldCheck('/commit the staged files please')).toBe(false)
    expect(shouldCheck('! git status in this repo')).toBe(false)
    expect(shouldCheck('Sửa giúp tôi cái test đang lỗi nhé')).toBe(false)
  })
})

describe('sentences', () => {
  test('splits with offsets into the draft', () => {
    const text = 'I has a bug.  It break the build!\nPlease look'
    const got = sentences(text)
    expect(got.map((s) => s.text)).toEqual(['I has a bug.', 'It break the build!', 'Please look'])
    for (const s of got) expect(text.slice(s.start, s.end)).toBe(s.text)
  })
})

describe('Harper', () => {
  test('suggestion strings become replacement text', () => {
    expect(harperReplacement('Replace with: “an”', 'a')).toBe('an')
    expect(harperReplacement('Insert “,”', 'However')).toBe('However,')
    expect(harperReplacement('Remove error', 'the')).toBe('')
    expect(harperReplacement('Something new', 'x')).toBeUndefined()
  })
  test('code-point spans become UTF-16 offsets', () => {
    const text = '🙂 teh cat'
    expect(codePointToUtf16(text, 2)).toBe(3)
  })
  test('parses harper-cli JSON (array or single file)', () => {
    const text = '🙂 teh cat'
    const lint = {
      rule: 'SpellCheck',
      kind: 'Spelling',
      span: { char_start: 2, char_end: 5 },
      line: 1,
      column: 3,
      message: 'Did you mean “the”?',
      priority: 63,
      suggestions: ['Replace with: “the”'],
      matched_text: 'teh',
    }
    const one = parseHarper(JSON.stringify({ file: 'd.md', lint_count: 1, lints: [lint] }), text)
    const many = parseHarper(JSON.stringify([{ file: 'd.md', lint_count: 1, lints: [lint] }]), text)
    expect(one).toEqual(many)
    expect(one[0]).toMatchObject({ start: 3, end: 6, to: 'the', source: 'harper' })
    expect(parseHarper('not json', text)).toEqual([])
  })
})

describe('chain', () => {
  test('OpenRouter, OpenAI, Fireworks by key, then Haiku', () => {
    const hops = chain({ OPENAI_API_KEY: 'o', FIREWORKS_API_KEY: 'f', OPENROUTER_API_KEY: 'r' })
    expect(hops.map((h) => h.route)).toEqual(['openrouter', 'openai', 'fireworks', 'claude'])
  })
  test('no keys: Haiku alone; LLM off: nothing', () => {
    expect(chain({}).map((h) => h.route)).toEqual(['claude'])
    expect(chain({ B3_GRAMMAR_LLM: 'off', OPENAI_API_KEY: 'o' })).toEqual([])
  })
  test('forced provider goes first and takes B3_GRAMMAR_MODEL', () => {
    const hops = chain({ OPENROUTER_API_KEY: 'r', OPENAI_API_KEY: 'o', B3_GRAMMAR_PROVIDER: 'openai', B3_GRAMMAR_MODEL: 'gpt-5-nano' })
    expect(hops[0]).toEqual({ route: 'openai', model: 'gpt-5-nano', apiKey: 'o', baseUrl: 'https://api.openai.com/v1' })
    expect(hops[1]?.route).toBe('openrouter')
  })
  test('blank keys count as none', () => {
    expect(chain({ OPENROUTER_API_KEY: '  ' }).map((h) => h.route)).toEqual(['claude'])
  })
})

describe('chatRequest', () => {
  test('OpenRouter turns reasoning off except for openai/ models', () => {
    const qwen = JSON.parse(chatRequest({ route: 'openrouter', model: 'qwen/x', apiKey: 'k' }, 'u').body)
    const oai = JSON.parse(chatRequest({ route: 'openrouter', model: 'openai/gpt-5-mini', apiKey: 'k' }, 'u').body)
    expect(qwen.reasoning).toEqual({ enabled: false })
    expect(oai.reasoning).toBeUndefined()
  })
  test('OpenAI gpt-5 gets minimal reasoning and max_completion_tokens', () => {
    const req = chatRequest({ route: 'openai', model: 'gpt-5-mini', apiKey: 'k' }, 'u')
    const body = JSON.parse(req.body)
    expect(req.url).toBe('https://api.openai.com/v1/chat/completions')
    expect(body.reasoning_effort).toBe('minimal')
    expect(body.max_completion_tokens).toBeGreaterThan(0)
    expect(req.headers.Authorization).toBe('Bearer k')
  })
  test('Fireworks endpoint', () => {
    expect(chatRequest({ route: 'fireworks', model: 'm', apiKey: 'k' }, 'u').url).toBe(
      'https://api.fireworks.ai/inference/v1/chat/completions',
    )
  })
})

describe('LLM edits', () => {
  test('parses JSON wrapped in think blocks and fences', () => {
    const reply = '<think>hmm</think>\n```json\n{"edits":[{"i":0,"from":"has","to":"have"},{"i":0,"from":"x","to":"x"}]}\n```'
    expect(parseEdits(reply)).toEqual([{ i: 0, from: 'has', to: 'have' }])
    expect(parseEdits('no json here')).toBeUndefined()
  })
  test('places edits inside their sentence', () => {
    const [s] = sentences('Ok. I has a bug.').slice(1)
    const got = placeEdits(s!, [{ from: 'has', to: 'have' }, { from: 'missing', to: 'x' }])
    expect(got).toEqual([{ start: 6, end: 9, to: 'have', source: 'llm', message: 'style' }])
  })
})

describe('what Harper and the model leave alone', () => {
  const words = (t: string) => protectedRanges(t).map((r) => t.slice(r.start, r.end))
  test('an acronym is not a typo: PRD, APIs', () => {
    expect(words('We need to write the PRD before the sprint starts.')).toContain('PRD')
    expect(words('Check the APIs first, then ship it.')).toContain('APIs')
  })
  test('Vietnamese typed without marks is left alone once three bare syllables show', () => {
    const t = 'Please check the file because toi muon biet tai sao it fails on the server.'
    expect(vietnameseRanges(t).map((r) => t.slice(r.start, r.end))).toEqual(['toi', 'muon', 'biet', 'tai', 'sao'])
  })
  test('one or two bare syllables in English are still checked', () => {
    expect(vietnameseRanges('The khi of the matter is that it is broken.')).toEqual([])
  })
  test('a Vietnamese word with its marks is left alone in an English draft', () => {
    const t = 'Please check the deploy log on the staging server and the release notes too, nh\u1edb.'
    expect(vietnameseRanges(t).map((r) => t.slice(r.start, r.end))).toEqual(['nh\u1edb'])
  })
})

describe('merge, decorations, apply', () => {
  const issue = (start: number, end: number, to: string, source: Issue['source'] = 'harper'): Issue => ({
    start,
    end,
    to,
    source,
    message: '',
  })

  test('the LLM wins a clash and protected spans are left alone', () => {
    const text = 'run `npm tset` and teh tests now'
    const guard = protectedRanges(text)
    const got = merge(
      [issue(19, 22, 'the'), issue(9, 13, 'test'), issue(29, 32, 'today')],
      [issue(19, 28, 'the test', 'llm')],
      guard,
    )
    expect(got).toEqual([issue(19, 28, 'the test', 'llm'), issue(29, 32, 'today')])
  })

  test('the band names every source that has a fix showing', () => {
    expect(sourcesOf([{ by: 'harper' }, { by: 'openrouter qwen3' }, { by: 'harper' }])).toBe('harper + openrouter qwen3')
    expect(shortModel('accounts/fireworks/models/minimax-m3')).toBe('minimax-m3')
    expect(shortModel('gpt-5-mini')).toBe('gpt-5-mini')
  })

  test('paths and identifiers are protected', () => {
    const text = 'open src/lib/confg.ts and fix myVar'
    const guard = protectedRanges(text)
    expect(guard.some((g) => g.start <= 5 && g.end >= 21)).toBe(true)
    expect(guard.some((g) => text.slice(g.start, g.end) === 'myVar')).toBe(true)
  })

  test('a fix paints the span and shows the replacement as ghost text', () => {
    expect(decorations([issue(2, 5, 'the')])).toEqual([
      { start: 2, end: 5, color: 'warning', underline: true, strikethrough: false },
      { start: 5, end: 5, virtualText: ' →the', dimColor: true },
    ])
    expect(decorations([issue(2, 5, '')])[0]?.strikethrough).toBe(true)
  })

  test('applying keeps the caret where the person was typing', () => {
    const text = 'I has teh bug now'
    const out = applyIssues(text, text.length, [issue(2, 5, 'have'), issue(6, 9, 'the')])
    expect(out.text).toBe('I have the bug now')
    expect(out.cursor).toBe(out.text.length)
    expect(applyIssues(text, 0, [issue(2, 5, 'have')]).cursor).toBe(0)
  })
})

describe('settings and Langfuse', () => {
  test('dotenv: comments, quotes, export', () => {
    const env = parseDotenv('# c\nA=1\nexport B="two words"\nC=x # note\n#D=4\n')
    expect(env).toEqual({ A: '1', B: 'two words', C: 'x' })
  })
  test('base64 matches the standard encoding', () => {
    for (const s of ['pk-lf-1:sk-lf-2', 'a', 'ab', 'abc', 'héllo']) {
      expect(base64(s)).toBe(Buffer.from(s).toString('base64'))
    }
  })
  test('OTLP body: root plus children under one trace', () => {
    const body = JSON.parse(
      otlpTrace(
        'a'.repeat(32),
        { name: 'prompt-check', startMs: 1000, endMs: 2000, attrs: { 'langfuse.trace.tags': ['openai'], skip: undefined } },
        [{ name: 'llm:openai', startMs: 1100, endMs: 1900, attrs: { 'langfuse.observation.type': 'generation', n: 3 } }],
        '0.1.0',
      ),
    )
    const spans = body.resourceSpans[0].scopeSpans[0].spans
    expect(spans).toHaveLength(2)
    expect(spans[1].parentSpanId).toBe(spans[0].spanId)
    expect(spans[0].startTimeUnixNano).toBe('1000000000')
    expect(spans[0].attributes).toEqual([
      { key: 'langfuse.trace.tags', value: { arrayValue: { values: [{ stringValue: 'openai' }] } } },
    ])
    expect(spans[1].attributes[1]).toEqual({ key: 'n', value: { intValue: '3' } })
  })
})

describe('settings pane prefs', () => {
  test('a store from an older version reads back whole', () => {
    expect(readPrefs(undefined)).toEqual(DEFAULT_PREFS)
    expect(readPrefs({ llm: false, first: 'No pe!', llmDelayMs: 7, off: ['amd', 'Bad Name', 3], models: { openai: 'gpt-5-nano', 'Bad Key': 'x' } })).toEqual({
      ...DEFAULT_PREFS,
      llm: false,
      off: ['amd'],
      models: { openai: 'gpt-5-nano' },
    })
  })
  test('a route switched off is skipped, its key kept', () => {
    const env = { OPENROUTER_API_KEY: 'r', AMD_API_KEY: 'a' }
    expect(chain(env, { ...DEFAULT_PREFS, first: 'amd', off: ['amd'] }).map((h) => h.route)).toEqual(['openrouter', 'claude'])
    expect(chain(env, { ...DEFAULT_PREFS, off: ['claude'] }).map((h) => h.route)).toEqual(['openrouter', 'amd'])
  })
  test('a provider named in the .env runs after the built-ins, key optional', () => {
    const env = {
      OPENROUTER_API_KEY: 'r',
      BGH_PROVIDER_GROQ_BASE_URL: 'https://api.groq.com/openai/v1/',
      BGH_PROVIDER_GROQ_MODEL: 'llama-4-scout, qwen4-32b',
      BGH_PROVIDER_GROQ_API_KEY: 'g',
      BGH_PROVIDER_MY_BOX_BASE_URL: 'http://localhost:11434/v1',
      BGH_PROVIDER_MY_BOX_MODEL: 'gemma4',
      BGH_PROVIDER_HALF_BASE_URL: 'https://x.test/v1',
      BGH_PROVIDER_OPENAI_BASE_URL: 'https://evil.test/v1',
      BGH_PROVIDER_OPENAI_MODEL: 'x',
    }
    expect(customProviders(env).map((p) => p.name)).toEqual(['groq', 'my-box'])
    expect(modelChoicesOf('groq', env)).toEqual(['llama-4-scout', 'qwen4-32b'])
    const hops = chain(env)
    expect(hops.map((h) => h.route)).toEqual(['openrouter', 'groq', 'my-box', 'claude'])
    expect(hops[1]).toEqual({ route: 'groq', model: 'llama-4-scout', apiKey: 'g', baseUrl: 'https://api.groq.com/openai/v1' })
    const local = chatRequest(hops[2]!, 'u')
    expect(local.url).toBe('http://localhost:11434/v1/chat/completions')
    expect(local.headers.Authorization).toBeUndefined()
    expect(chain(env, { ...DEFAULT_PREFS, first: 'my-box', models: { 'my-box': 'gemma4' } })[0]?.route).toBe('my-box')
  })
  test('the Providers tab order wins, and moving a route swaps it with its neighbour', () => {
    const env = { OPENROUTER_API_KEY: 'r', OPENAI_API_KEY: 'o', B3_GRAMMAR_PROVIDER: 'openai' }
    expect(routeOrder(env)).toEqual(['openai', 'openrouter', 'fireworks', 'amd', 'claude'])
    const prefs = { ...DEFAULT_PREFS, order: ['claude', 'openrouter'] }
    expect(routeOrder(env, prefs)).toEqual(['claude', 'openrouter', 'openai', 'fireworks', 'amd'])
    expect(chain(env, prefs).map((h) => h.route)).toEqual(['claude', 'openrouter', 'openai'])
    expect(moveRoute(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c'])
    expect(moveRoute(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c'])
    expect(readPrefs({ order: ['amd', 'amd', 'Bad'] }).order).toEqual(['amd'])
  })
  test('every built-in route takes <ROUTE>_BASE_URL', () => {
    expect(baseUrlOf('openai', { OPENAI_BASE_URL: 'https://proxy.test/v1/' })).toBe('https://proxy.test/v1')
    expect(baseUrlOf('fireworks')).toBe('https://api.fireworks.ai/inference/v1')
    expect(baseUrlOf('amd', { AMD_BASE_URL: 'https://amd.test/v1' })).toBe('https://amd.test/v1')
  })
  test('the pane picks of first route and model beat the .env ones', () => {
    const env = { OPENROUTER_API_KEY: 'r', OPENAI_API_KEY: 'o', B3_GRAMMAR_PROVIDER: 'openrouter' }
    const hops = chain(env, { ...DEFAULT_PREFS, first: 'openai', models: { openai: 'gpt-5-nano' } })
    expect(hops.map((h) => h.route)).toEqual(['openai', 'openrouter', 'claude'])
    expect(hops[0]?.model).toBe('gpt-5-nano')
    expect(chain(env, { ...DEFAULT_PREFS, llm: false })).toEqual([])
  })
  test('cycle wraps and restarts on an unknown value', () => {
    expect(cycle([1, 2, 3], 3)).toBe(1)
    expect(cycle(['a', 'b'], 'z')).toBe('a')
  })
})

describe('folders per OS', () => {
  test('Linux and macOS: XDG first, then ~/.config and ~/.cache', () => {
    expect(dirsFor({ HOME: '/Users/b' })).toEqual({
      config: '/Users/b/.config/bgh',
      cache: '/Users/b/.cache/bgh',
      sep: '/',
    })
    expect(dirsFor({ HOME: '/home/b', XDG_CONFIG_HOME: '/x' }).config).toBe('/x/bgh')
  })
  test('Windows: APPDATA and LOCALAPPDATA', () => {
    const d = dirsFor({ USERPROFILE: 'C:\\Users\\b', APPDATA: 'C:\\Users\\b\\AppData\\Roaming', LOCALAPPDATA: 'C:\\L' })
    expect(d).toEqual({
      config: 'C:\\Users\\b\\AppData\\Roaming\\bgh',
      cache: 'C:\\L\\bgh',
      sep: '\\',
    })
  })
})

describe('keys template', () => {
  test('missing, empty or comment-only files get it; a file with a value keeps its own', () => {
    expect(needsTemplate(undefined)).toBe(true)
    expect(needsTemplate('')).toBe(true)
    expect(needsTemplate('# only a note\n\n')).toBe(true)
    expect(needsTemplate('OPENAI_API_KEY=x\n')).toBe(false)
  })
  test('the template itself parses to blanks, so it adds no route', () => {
    expect(chain(parseDotenv(ENV_TEMPLATE)).map((h) => h.route)).toEqual(['claude'])
    expect(needsTemplate(ENV_TEMPLATE)).toBe(false)
  })
})

describe('setup guide', () => {
  test('the install command fits the machine', () => {
    const arch = platformOf('Linux\n', 'x86_64', 'NAME="CachyOS"\nID=cachyos\n', false)
    expect(harperInstall(arch)).toBe('sudo pacman -S harper')
    expect(harperInstall(platformOf('Darwin', 'arm64', undefined, false))).toBe('brew install harper')
    const vps = platformOf('Linux', 'aarch64', 'ID=ubuntu\n', false)
    expect(harperInstall(vps)).toContain('harper-cli-aarch64-unknown-linux-gnu.tar.gz')
    expect(platformOf(undefined, undefined, undefined, true).os).toBe('windows')
    expect(harperInstall(platformOf(undefined, undefined, undefined, true))).toContain('windows-msvc.zip')
  })
  test('last trace line', () => {
    const at = new Date(2026, 10, 13, 14, 2).getTime()
    expect(traceLine(undefined, at)).toContain('none sent yet')
    expect(traceLine({ at, ok: true, detail: 'ok' }, at + 10_000)).toBe('ok 14:02 (just now)')
    expect(traceLine({ at, ok: false, detail: 'HTTP 401' }, at + 5 * 60_000)).toBe('HTTP 401 14:02 (5 min ago)')
  })
})

describe('setup guide for every OS, and config mistakes', () => {
  test('the guide lists macOS and both Linux ways, this machine marked', () => {
    const all = harperInstallAll(platformOf('Linux', 'x86_64', 'ID=cachyos', false))
    expect(all.map((o) => o.label)).toEqual(['macOS', 'Arch Linux', 'other Linux'])
    expect(all.filter((o) => o.here).map((o) => o.label)).toEqual(['Arch Linux'])
    expect(harperInstallAll(platformOf('Darwin', 'arm64', undefined, false)).find((o) => o.here)?.cmd).toBe('brew install harper')
    expect(harperInstallAll(platformOf('Linux', 'aarch64', 'ID=ubuntu', false)).find((o) => o.here)?.cmd).toContain('aarch64')
  })
  test('a value left behind a # is reported, a set one is not', () => {
    const text = 'LANGFUSE_PUBLIC_KEY=pk\n#LANGFUSE_BASE_URL=https://jp.cloud.langfuse.com\n#B3_GRAMMAR_MODEL=\n'
    expect(commentedOnly(text, ['LANGFUSE_BASE_URL', 'LANGFUSE_PUBLIC_KEY', 'B3_GRAMMAR_MODEL'])).toEqual(['LANGFUSE_BASE_URL'])
    expect(commentedOnly(ENV_TEMPLATE, ['LANGFUSE_BASE_URL', 'OPENAI_API_KEY'])).toEqual([])
  })
  test('a 401 names the URL in use, not a guess', () => {
    expect(langfuse401('https://cloud.langfuse.com')).toContain("don't belong to https://cloud.langfuse.com")
    expect(langfuse401('https://cloud.langfuse.com')).toContain('jp.cloud.langfuse.com')
  })
})

describe('model lists', () => {
  const openrouter = JSON.stringify({
    data: [
      { id: 'qwen/qwen3-235b-a22b-2507', created: 100, pricing: { prompt: '0.0000001', completion: '0.0000004' } },
      { id: 'qwen/qwen3-next-80b-a3b', created: 200, pricing: { prompt: '0.0000001', completion: '0.0000003' } },
      { id: 'qwen/qwen3-coder-next', created: 300, pricing: { prompt: '0.00000005', completion: '0.0000001' } },
      { id: 'qwen/qwen3-max', created: 250, pricing: { prompt: '0.000001', completion: '0.000004' } },
      { id: 'qwen/qwen3-next-80b-a3b:free', created: 260, pricing: { prompt: '0', completion: '0' } },
      { id: 'openai/gpt-5-mini', created: 90 },
      { nope: true },
    ],
  })
  test('parses ids, dates and prices, and skips junk', () => {
    const list = parseModelList(openrouter)!
    expect(list.map((m) => m.id)).toContain('openai/gpt-5-mini')
    expect(list).toHaveLength(6)
    expect(list[0]!.price).toBeCloseTo(0.0000005)
    expect(parseModelList('<html>')).toBeUndefined()
    expect(parseModelList('{"data":[]}')).toBeUndefined()
  })
  test('a listed model stays; a dropped one gives way to the first listed pick', () => {
    const list = parseModelList(openrouter)
    expect(liveModel('openrouter', 'qwen/qwen3-235b-a22b-2507', list)).toEqual({ model: 'qwen/qwen3-235b-a22b-2507', gone: false })
    expect(liveModel('openrouter', 'mistral/old-one', list)).toEqual({ model: 'qwen/qwen3-235b-a22b-2507', gone: true })
    expect(liveModel('openrouter', 'mistral/old-one', undefined)).toEqual({ model: 'mistral/old-one', gone: false })
    expect(liveModel('openai', 'gpt-5-mini', [{ id: 'gpt-9' }])).toEqual({ model: 'gpt-5-mini', gone: true })
    expect(liveModel('openai', 'gpt-5-mini', [{ id: 'gpt-5.4-mini' }])).toEqual({ model: 'gpt-5.4-mini', gone: true })
  })

  test('a gone model is replaced by the newest of its vendor, family and kind', () => {
    const oai = [
      { id: 'gpt-4.1-mini', created: 1744318173 },
      { id: 'gpt-5.4-mini', created: 1773451123 },
      { id: 'gpt-5.4-mini-2026-03-17', created: 1773451076 },
      { id: 'gpt-5.4-nano', created: 1773451200 },
      { id: 'gpt-realtime-2.1-mini', created: 1790000000 },
      { id: 'gpt-4o-mini-transcribe', created: 1795000000 },
    ]
    expect(successorOf('gpt-5-mini', oai)).toBe('gpt-5.4-mini')
    expect(successorOf('gpt-5-nano', oai)).toBe('gpt-5.4-nano')
    expect(liveModel('openai', 'gpt-5-mini', oai)).toEqual({ model: 'gpt-5.4-mini', gone: true, successor: true })
    const or = [{ id: 'qwen/qwen3.5-235b-a22b', created: 9 }, { id: 'qwen/qwen3-coder', created: 10 }, { id: 'other/qwen9', created: 11 }]
    expect(successorOf('qwen/qwen3-235b-a22b-2507', or)).toBe('qwen/qwen3.5-235b-a22b')
    expect(successorOf('gpt-5-mini', [{ id: 'gpt-5.4-mini' }])).toBeUndefined()
    expect(successorOf('qwen/qwen3-235b-a22b-2507', [{ id: 'qwen/qwen4-35b-a3b', created: 12 }])).toBeUndefined()
  })
  test('a newer sibling is the same family and kind, no dearer, never a :variant', () => {
    const list = parseModelList(openrouter)
    expect(newerSibling('qwen/qwen3-235b-a22b-2507', list)).toBe('qwen/qwen3-next-80b-a3b')
    expect(newerSibling('openai/gpt-5-mini', list)).toBeUndefined()
    expect(newerSibling('qwen/qwen3-next-80b-a3b', list)).toBeUndefined()
  })
})

describe('tally', () => {
  test('counts per model and prints busiest first', () => {
    let t = readTally({ 'claude haiku': { yes: 1, no: 1 }, junk: 3 })
    expect(Object.keys(t)).toEqual(['claude haiku'])
    t = addTally(t, 'openrouter qwen3-235b-a22b-2507', true)
    t = addTally(t, 'openrouter qwen3-235b-a22b-2507', true)
    t = addTally(t, 'openrouter qwen3-235b-a22b-2507', false)
    expect(tallyLine(t)).toBe('qwen3-235b-a22b-2507 67% (3) · haiku 50% (2)')
    expect(tallyLine({})).toBe('nothing yet')
  })
})

describe('tally credit', () => {
  test('a model is credited only for fixes it made; Harper-only fixes go to harper', () => {
    const h = { start: 0, end: 1, to: 'x', source: 'harper' as const, message: '', by: 'harper' }
    const l = { start: 2, end: 3, to: 'y', source: 'llm' as const, message: '', by: 'openrouter qwen3 (cached)' }
    expect(creditOf([h])).toBe('harper')
    expect(creditOf([h, l])).toBe('openrouter qwen3')
    expect(creditOf([])).toBe('harper')
  })
})

describe('store writes from two sessions', () => {
  test('tally: what this session counted is added to what the store holds now', () => {
    const base = { m: { yes: 1, no: 0 } }
    const local = { m: { yes: 3, no: 1 }, h: { yes: 0, no: 1 } }
    const fresh = { m: { yes: 5, no: 0 }, o: { yes: 2, no: 2 } }
    expect(mergeTally(fresh, base, local)).toEqual({ m: { yes: 7, no: 1 }, o: { yes: 2, no: 2 }, h: { yes: 0, no: 1 } })
  })
  test("ignored words: another session's words stay, a removed word goes", () => {
    expect(mergeWords(['a', 'b'], ['c'], ['b'])).toEqual(['a', 'c'])
    expect(mergeWords(undefined, ['c'], [])).toEqual(['c'])
  })
  test("cache: both sessions' answers kept, ours win, oldest dropped past the cap", () => {
    const fresh: [string, { from: string; to: string }[]][] = [['x', [{ from: 'a', to: 'b' }]], ['y', []]]
    const ours: [string, { from: string; to: string }[]][] = [['y', [{ from: 'c', to: 'd' }]], ['z', []]]
    expect(mergeCache(fresh, ours, 10).map(([k]) => k)).toEqual(['x', 'y', 'z'])
    expect(mergeCache(fresh, ours, 10)[1]![1]).toEqual([{ from: 'c', to: 'd' }])
    expect(mergeCache(fresh, ours, 2).map(([k]) => k)).toEqual(['y', 'z'])
  })
})

describe('setup key k', () => {
  const wants = [
    { label: 'apply', action: 'app:cycleDiffBase', keys: ['alt+a', 'alt+shift+a'] },
    { label: 'ignore', action: 'app:toggleDiffNoiseFilter', keys: ['alt+i', 'alt+shift+i'] },
  ]
  const globalOf = (text: string | undefined) => JSON.parse(text!).bindings.find((b: { context: string }) => b.context === 'Global').bindings

  test('alt+a and alt+i go in the Global block, the rest kept', () => {
    const kb = JSON.stringify({ bindings: [{ context: 'Global', bindings: { 'ctrl+t': 'app:toggleTodos' } }, { context: 'Chat', bindings: {} }] })
    const r = addKeys(kb, wants)
    expect(r.status).toBe('set')
    expect(globalOf(r.text)).toEqual({ 'ctrl+t': 'app:toggleTodos', 'alt+a': 'app:cycleDiffBase', 'alt+i': 'app:toggleDiffNoiseFilter' })
    expect(addKeys(r.text, wants)).toEqual({ status: 'ok', note: 'keys bound already' })
  })
  test('makes the file and the Global block when missing', () => {
    expect(globalOf(addKeys(undefined, wants).text)).toEqual({ 'alt+a': 'app:cycleDiffBase', 'alt+i': 'app:toggleDiffNoiseFilter' })
    expect(JSON.parse(addKeys('{"bindings":[{"context":"Chat","bindings":{}}]}', wants).text!).bindings[0].context).toBe('Global')
  })
  test('a key another action holds stays with it; the next one is taken', () => {
    const kb = JSON.stringify({ bindings: [{ context: 'Chat', bindings: { 'alt+i': 'chat:stash' } }] })
    const r = addKeys(kb, wants)
    expect(r.status).toBe('set')
    expect(globalOf(r.text)).toEqual({ 'alt+a': 'app:cycleDiffBase', 'alt+shift+i': 'app:toggleDiffNoiseFilter' })
    expect(r.note).toContain('skipped alt+i runs chat:stash')
  })
  test('an action bound to any key, in any block, counts as done', () => {
    const kb = JSON.stringify({ bindings: [{ context: 'Chat', bindings: { 'meta+a': 'app:cycleDiffBase', 'meta+i': 'app:toggleDiffNoiseFilter' } }] })
    expect(addKeys(kb, wants).status).toBe('ok')
  })
  test('nothing free means a hand is needed; broken files are left alone', () => {
    const kb = JSON.stringify({ bindings: [{ context: 'Global', bindings: { 'alt+i': 'chat:stash', 'alt+shift+i': 'chat:undo' } }] })
    const r = addKeys(kb, wants)
    expect(r.status).toBe('manual')
    expect(r.note).toContain('no free key left for app:toggleDiffNoiseFilter')
    expect(addKeys('{ not json', wants).status).toBe('manual')
    expect(addKeys('{"bindings":{}}', wants).status).toBe('manual')
  })
  test('labels name every key bound to an action, the way the OS does', () => {
    const kb = JSON.stringify({ bindings: [{ context: 'Global', bindings: { 'alt+a': 'app:cycleDiffBase', 'alt+shift+a': 'app:cycleDiffBase' } }] })
    expect(keyLabel(keysFor(kb, 'app:cycleDiffBase'), 'alt+a', 'linux')).toBe('alt + a / alt + shift + a')
    expect(keyLabel(keysFor(kb, 'app:cycleDiffBase'), 'alt+a', 'darwin')).toBe('Option + a / Option + Shift + a')
    expect(keyLabel(keysFor(undefined, 'app:toggleDiffNoiseFilter'), 'alt+i', 'darwin')).toBe('Option + i')
    expect(keyName('meta+shift+p', 'linux')).toBe('alt + shift + p')
  })
  test('meta, opt and option are alt, and modifier order does not matter', () => {
    const kb = JSON.stringify({ bindings: [{ context: 'Chat', bindings: { 'meta+a': 'chat:x', 'alt+i': 'chat:stash', 'shift+alt+i': 'chat:undo' } }] })
    const r = addKeys(kb, wants)
    expect(r.status).toBe('manual')
    expect(globalOf(r.text)).toEqual({ 'alt+shift+a': 'app:cycleDiffBase' })
    expect(r.note).toContain('skipped alt+a runs chat:x')
    expect(r.note).toContain('no free key left for app:toggleDiffNoiseFilter')
  })
  test('a key unbound with null is free', () => {
    const kb = JSON.stringify({ bindings: [{ context: 'Global', bindings: { 'alt+a': null } }] })
    const r = addKeys(kb, wants)
    expect(globalOf(r.text)).toEqual({ 'alt+a': 'app:cycleDiffBase', 'alt+i': 'app:toggleDiffNoiseFilter' })
    expect(r.note).not.toContain('null')
  })
  test('report lines line up', () => {
    expect(keyLines([{ name: 'apply', status: 'set', note: 'a' }, { name: 'keybindings', status: 'manual', note: 'b' }])).toEqual(['+ apply        a', '! keybindings  b'])
  })
})

describe('AMD Token Lab route', () => {
  test('AMD_API_KEY adds amd after Fireworks, before Haiku, on DeepSeek-V4.1-Flash', () => {
    const hops = chain({ AMD_API_KEY: 'a', OPENAI_API_KEY: 'o' })
    expect(hops.map((h) => h.route)).toEqual(['openai', 'amd', 'claude'])
    expect(hops[1]).toEqual({ route: 'amd', model: 'DeepSeek-V4.1-Flash', apiKey: 'a', baseUrl: AMD_BASE_URL })
  })
  test('the base URL: blank means Token Lab, set wins, a trailing slash is trimmed', () => {
    expect(baseUrlOf('amd', {})).toBe('https://api.tokenlab.amd.com/v1')
    expect(baseUrlOf('amd', { AMD_BASE_URL: '  ' })).toBe('https://api.tokenlab.amd.com/v1')
    expect(baseUrlOf('amd', { AMD_BASE_URL: 'https://x.example/v2/' })).toBe('https://x.example/v2')
    expect(baseUrlOf('openai', { AMD_BASE_URL: 'https://x.example/v2' })).toBe('https://api.openai.com/v1')
  })
  test('chat and model-list URLs sit under the base', () => {
    const [hop] = chain({ AMD_API_KEY: 'a', AMD_BASE_URL: 'https://x.example/v2' })
    const req = chatRequest(hop as Parameters<typeof chatRequest>[0], 'u')
    expect(req.url).toBe('https://x.example/v2/chat/completions')
    expect(req.headers.Authorization).toBe('Bearer a')
    expect(JSON.parse(req.body).model).toBe('DeepSeek-V4.1-Flash')
    expect(modelsUrl('amd', {})).toBe('https://api.tokenlab.amd.com/v1/models')
    expect(chatRequest({ route: 'amd', model: 'm', apiKey: 'k' }, 'u').url).toBe('https://api.tokenlab.amd.com/v1/chat/completions')
  })
  test('reasoning is off, or MiniCPM5-2B spends the whole cap thinking', () => {
    expect(JSON.parse(chatRequest({ route: 'amd', model: 'MiniCPM5-2B', apiKey: 'k' }, 'u').body).reasoning_effort).toBe('none')
    expect(JSON.parse(chatRequest({ route: 'fireworks', model: 'm', apiKey: 'k' }, 'u').body).reasoning_effort).toBeUndefined()
  })
  test('both models are on the pick list, DeepSeek first', () => {
    expect(MODEL_CHOICES.amd).toEqual(['DeepSeek-V4.1-Flash', 'Qwen4-35B-A3B'])
  })
  test('the template carries both AMD names, blank', () => {
    expect(ENV_TEMPLATE).toMatch(/^AMD_API_KEY=$/m)
    expect(ENV_TEMPLATE).toMatch(/^AMD_BASE_URL=$/m)
  })
})

describe('key names added to an older keys file', () => {
  const old = 'OPENROUTER_API_KEY=r\nOPENAI_API_KEY=\n#FIREWORKS_API_KEY=f\n'
  test('a name set, blank or commented counts as there; only absent ones come back', () => {
    const missing = missingKeyNames(old)
    expect(missing).toContain('AMD_API_KEY')
    expect(missing).toContain('AMD_BASE_URL')
    expect(missing).not.toContain('OPENROUTER_API_KEY')
    expect(missing).not.toContain('OPENAI_API_KEY')
    expect(missing).not.toContain('FIREWORKS_API_KEY')
  })
  test('the appendix is commented, keeps what was there, and a second run adds nothing', () => {
    const names = ['AMD_API_KEY', 'AMD_BASE_URL']
    const after = old + keyNamesAppendix(old, names, '9.9.9')
    expect(after.startsWith(old)).toBe(true)
    expect(after.slice(old.length)).toBe('\n# Added by bgh 9.9.9\n#AMD_API_KEY=\n#AMD_BASE_URL=\n')
    expect(missingKeyNames(ENV_TEMPLATE)).toEqual([])
    expect(missingKeyNames(old + keyNamesAppendix(old, missingKeyNames(old), '9.9.9'))).toEqual([])
  })
  test('a file with no final newline gets one first', () => {
    expect(keyNamesAppendix('A=1', ['B'], '1')).toBe('\n\n# Added by bgh 1\n#B=\n')
  })
  test('commented AMD names add no route', () => {
    expect(chain(parseDotenv(old + keyNamesAppendix(old, ['AMD_API_KEY'], '1'))).map((h) => h.route)).not.toContain('amd')
  })
})

describe('ignore list pages', () => {
  const words = Array.from({ length: 20 }, (_, i) => `w${String(i).padStart(2, '0')}`).reverse()
  test('nine a page, sorted, with the count', () => {
    const p = pageOf(words, 0)
    expect(p.words).toEqual(['w00', 'w01', 'w02', 'w03', 'w04', 'w05', 'w06', 'w07', 'w08'])
    expect([p.page, p.pages, p.total]).toEqual([0, 3, 20])
    expect(pageOf(words, 2).words).toEqual(['w18', 'w19'])
  })
  test('a page past the end, or below zero, lands on a real one', () => {
    expect(pageOf(words.slice(0, 10), 5).page).toBe(1)
    expect(pageOf(words, -3).page).toBe(0)
    expect(pageOf([], 4)).toEqual({ words: [], page: 0, pages: 1, total: 0 })
  })
})

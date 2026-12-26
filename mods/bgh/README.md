# B3 Grammar Helper (`bgh`)

Grammar ghost text in the Claude Code prompt box. A wrong word gets a yellow underline and the fix shows dim right after it. A band above the prompt, in a dim round frame like Claude Code's own notices, lists every fix and who suggested it; the source in bold on top, the fixes below it, then a blank line and the buttons, so a narrow screen wraps them instead of squeezing the fixes.

```
pause 0.3 s ─► harper-cli (offline)              ─► underline + ghost text
pause 1.5 s ─► LLM chain, sentences not cached    ─► word choice, phrasing (wins a clash)
               OpenRouter → OpenAI → Fireworks → AMD → Haiku (session)
every check ─► Langfuse trace (OTLP) · alt+a = score accepted 1 · send unfixed = 0
session start ─► model lists (12 h) · a dropped model gives way · tally per model
```

## Install

```
/plugin marketplace add ducban/b3-skills
/plugin install bgh@b3-skills
```

Coming from `b3-grammar-helper` (0.4.x and earlier)? The mod's short name is now `bgh`, so the command is `/bgh`. Swap the plugin once:

```
/plugin uninstall b3-grammar-helper@b3-skills
/plugin install bgh@b3-skills
```

Your keys file moves to the new folder by itself on first start. Settings, the ignore list and the cache live in the plugin's own store, which goes by the plugin's name, so they start fresh.

The same install works on Linux, macOS and Windows. The mod is plain JavaScript run by Claude Code; only the pieces below differ per machine.

| | Arch Linux | macOS | Windows |
|---|---|---|---|
| Harper | `sudo pacman -S harper` | `brew install harper` | `harper-cli-x86_64-pc-windows-msvc.zip` from the releases page, `harper-cli.exe` on PATH |
| Keys file | `~/.config/bgh/.env` | `~/.config/bgh/.env` | `%APPDATA%\bgh\.env` |
| Cache | `~/.cache/bgh/` | `~/.cache/bgh/` | `%LOCALAPPDATA%\bgh\` |
| Keys | `k` on the install tab binds alt+a, alt+i | `k` binds Option+a, Option+i; the terminal must send Option as Alt | `k` binds alt+a, alt+i |

Any other Linux (a VPS, Ubuntu, Debian) takes the release build. No Rust needed:

```bash
mkdir -p ~/.local/bin
curl -sL https://github.com/Automattic/harper/releases/latest/download/harper-cli-x86_64-unknown-linux-gnu.tar.gz | tar xz -C ~/.local/bin
harper-cli --version
```

Use `aarch64` in the file name on an ARM machine, and make sure `~/.local/bin` is on PATH. Every build is on [the releases page](https://github.com/Automattic/harper/releases/latest). Then press `h` on the install tab.

Without Harper the LLM stage still runs. `XDG_CONFIG_HOME` and `XDG_CACHE_HOME` move the folders on Linux and macOS.

## Keys for alt+a and alt+i

alt+a applies every fix on the band. alt+i ignores the first flagged word from then on.

The band's buttons borrow two engine actions that do nothing while you're in the chat. Press `k` on the install tab, or run `/bgh keys`, and the mod binds them in the `Global` block of `~/.claude/keybindings.json`. It copies the old file to the cache folder first.

```json
"alt+a": "app:cycleDiffBase",
"alt+i": "app:toggleDiffNoiseFilter"
```

A key another action already holds stays with it, and `k` takes the next one: alt+shift+a to apply, alt+shift+i to ignore. `meta`, `opt` and `option` count as alt, and the order of the modifiers doesn't matter, so `meta+a` holds alt+a. A key you unbound with `null` counts as free. Only single strokes are tried. Single ctrl+letters stay out, as the prompt uses them to edit the line, and a ctrl+x chord never reached these two actions when tried.

On a Mac these are Option keys, and Option types `å` unless the terminal sends it as Alt. The mod leaves terminal settings to you, and doesn't try to read them either: each terminal keeps the setting somewhere else (Orca in a database, Terminal in a plist), so a check would guess more than it knows. Orca does it out of the box, Ghostty with `macos-option-as-alt = true`, and Terminal with Settings › Profiles › Keyboard › Use Option as Meta key. The band's buttons, the help and the install tab name the keys the way the machine calls them: `alt + a` on Linux and Windows, `Option + a` on a Mac.

## Commands

| Command | Does |
|---|---|
| `/bgh` | the install tab while something is missing, settings once all is ✓ |
| `/bgh install` | what this machine still needs; `setup` and `setup-guide` still work |
| `/bgh settings` | grammar, LLM pass, delay, Langfuse, cache, ignored words |
| `/bgh providers` | each LLM route on one screen: on or off, its model, the order they're tried |
| `/bgh debug` | versions, which keys are set (names only), routes, model lists, accepted % per model, last trace, last check with timings |
| `/bgh test` | runs every route and Langfuse once on a sample sentence; each row on the debug tab shows `testing…` and turns ✓ or ✗ with its time; the model lists are fetched again |
| `/bgh status` | opens the debug tab |
| `/bgh on`, `off` | switch checking on or off |
| `/bgh reload` | read the keys file again |
| `/bgh keys` | bind apply and ignore: alt+a and alt+i, else alt+shift+a and alt+shift+i; same as `k` on the install tab |
| `/bgh ignore <word>`, `unignore <word>` | add to or take off the ignore list |
| `/bgh ignored` | prints the whole list, then opens the settings tab |
| `/bgh clear-cache` | forget the remembered LLM answers |
| `/bgh help` | the help tab: every command and every key |

Commands you read open a pane; the five open together as tabs (`install`, `settings`, `providers`, `debug`, `help`), the one you asked for in front. Each tab opens with a heading that says whose tab it is, such as `BGH > Providers`. Every tab ends with the same three keys: `n` next tab, `b` previous tab, `q` close all. Esc closes them too. The arrows scroll a long tab; left and right belong to Claude Code. Commands that do one thing (`on`, `off`, `reload`, `ignore`, `unignore`, `clear-cache`) stay text and pop a toast. Where a pane can't be drawn, every command answers in text instead.

### Install

Four steps, each ✓ or ✗ with the fix under it, and the button that does it or looks again right below the fix. Harper's step lists macOS, Arch and other Linux together, this machine marked, so the page read on one machine still tells you what the other needs.

| Step | ✓ when | ✗ shows |
|---|---|---|
| 1. Harper | `harper-cli` runs | `brew install harper` · `sudo pacman -S harper` · the release-build `curl` line; `h` looks again |
| 2. API keys | a route key is set, or a provider of your own | the keys file to fill in; `r` reloads it |
| 3. shortcuts | both actions are in `keybindings.json` | what `k` binds, and Option-as-Meta for macOS |
| 4. Langfuse | no keys (it's optional), or the last trace got through | when it was sent, the HTTP status, what to change |

A key or `LANGFUSE_*` line left behind a `#` in the keys file is flagged on top, since the mod never reads it. `x` runs `/bgh test`.

### Settings

| Key | Setting |
|---|---|
| `g` | grammar check on or off |
| `l` | LLM pass on or off (off = Harper only) |
| `d` | pause before the LLM is asked: 800, 1500 or 3000 ms |
| `t` | Langfuse tracing on or off |
| `c` | forget the cached LLM answers |
| `1`–`9` | take a word off the ignore list |
| `[`, `]` | previous and next page of the ignore list, nine words a page; shown only past nine |

Choices are saved in the mod's own store and carry over to the next session; each machine keeps its own.

### Providers

One row per route, in the order the chain tries them, the first that answers winning: built-ins, providers from the keys file, and `claude` (Haiku on your login). Each row shows on or off, the model it runs, and what's wrong if anything is: no key, a model list that failed (`HTTP 401`), a model gone.

```
▸ 1  amd          off  DeepSeek-V4.1-Flash      model list failed: HTTP 401
  2  openrouter   on   qwen3-235b-a22b-2507     458 listed
  3  openai       on   gpt-5.4-mini             95 listed
```

| Key | Does |
|---|---|
| `1`–`9` | pick that row |
| `o` | switch the picked route off or on; its key stays in the file |
| `m` | the picked route's next model; a model the provider dropped shows `(gone)` and is skipped |
| `u`, `d` | move the picked route up or down; the order is saved |
| `x` | test every route |

The order replaces the old `first` pick, which an older store still carries until you move a row.

### Models that disappear, and which one you keep

The pick lists are written into the mod, and providers retire models. So at session start, at most every 12 hours, the mod fetches each provider's model list: OpenRouter's always (it needs no key), OpenAI's, Fireworks' and AMD's when their key is set. `/bgh test` fetches them again.

- A model the provider no longer lists is marked `(gone)` on the providers tab and skipped when you press `m`. The route runs its successor instead: the newest listed model of the same vendor, family and kind, and within half to twice its size when the name gives one (`235b`), so a gone `gpt-5-mini` becomes `gpt-5.4-mini`, never a nano or a realtime model. A pick you saved moves to the successor for good. With no successor the route runs the first listed pick and your choice stays saved, so it comes back if the model does. A toast names the swap once, and `/bgh debug` keeps it.
- On OpenRouter, a newer model of the same vendor, family and kind that costs the same or less shows as `newer: …`. It's a hint. Nothing switches by itself.
- Every fix you take with alt+a counts as accepted, and every draft sent with fixes still showing counts as passed up. The tally is kept per model, on this machine, and reads like `qwen3-235b-a22b-2507 72% (40) · haiku 55% (31)` in `/bgh debug`. It's the number to pick a model by. Langfuse traces carry the model as a tag too, so the `accepted` score splits the same way there.

### Langfuse regions

Keys only work in the region they were made in. Leave `LANGFUSE_BASE_URL` blank for EU (`https://cloud.langfuse.com`), or set `https://us.cloud.langfuse.com`, `https://jp.cloud.langfuse.com` or `https://hipaa.cloud.langfuse.com`. A 401 from `/bgh test` names the URL the mod used.

## Keys

API keys never go in the pane. Put them in the environment or in the keys file from the table above. On first start the mod writes that file with every key name and blank values, owner-only on Linux and macOS; fill in what you have and run `/bgh reload`. It never writes over a file that already holds a value. When a release adds a key name, a file that already has values gets the new names appended at the end, commented out (`#AMD_API_KEY=`), under a `# Added by bgh <version>` line; nothing above is changed. Point `B3_GRAMMAR_ENV_FILE` at b3-dict's `.env` to share it. The environment wins over the file.

| Variable | Does |
|---|---|
| `OPENROUTER_API_KEY`, `OPENAI_API_KEY`, `FIREWORKS_API_KEY`, `AMD_API_KEY` | Each key adds its route to the chain, in that order |
| `AMD_BASE_URL` | AMD Token Lab's OpenAI-compatible endpoint; blank means `https://api.tokenlab.amd.com/v1`. Models: `DeepSeek-V4.1-Flash` (default), `Qwen4-35B-A3B` |
| `OPENROUTER_BASE_URL`, `OPENAI_BASE_URL`, `FIREWORKS_BASE_URL` | Move a route to another endpoint, such as a proxy; blank means the provider's own |
| `BGH_PROVIDER_<NAME>_BASE_URL`, `_MODEL`, `_API_KEY` | Add a provider: any OpenAI-compatible endpoint, tried after the built-ins. `<NAME>` is yours (`GROQ`, `MY_BOX`) and becomes the route `groq`, `my-box`. `_MODEL` takes one model or several split by commas, the first the default. `_API_KEY` may stay unset for a server that takes none. The route runs once `_BASE_URL` and `_MODEL` are set |
| `B3_GRAMMAR_PROVIDER` | Route to put first when the pane says `auto` |
| `B3_GRAMMAR_MODEL` | Model of the first route when the providers tab hasn't picked one |
| `B3_GRAMMAR_LLM=off` | Harper only, whatever the pane says |
| `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_BASE_URL` | Tracing, only when both keys are set. The draft text is sent |

No key at all still works: the chain falls through to Haiku on the session's own login.

A provider added in the file, here a local Ollama:

```
BGH_PROVIDER_MY_BOX_BASE_URL=http://localhost:11434/v1
BGH_PROVIDER_MY_BOX_MODEL=gemma4
```

Run `/bgh reload`, and `my-box` shows in `/bgh` beside the other routes. Its model list is fetched like theirs, so a model it drops gives way to a successor too.

## What it skips

Drafts under four words, slash commands, `!` shell lines, Vietnamese, and anything inside code, paths, URLs, flags, `@mentions`, `{placeholders}`, identifiers and acronyms such as `PRD` or `APIs`. Words on the ignore list too. Inside an English draft, any word with a Vietnamese letter is left alone, and so is Vietnamese typed without its marks (`toi muon biet tai sao`) once three such syllables show: Harper only knows English, and read them as `too moon but tan say`.

A shell line is caught two ways: a draft that starts with `!`, and the box's shell mode, where the engine keeps the `!` out of the text. The engine doesn't report that mode, so the mod reads it off a `!` typed into an empty box, and drops it once the box is empty again or the line is sent. `/bgh debug` shows it as `shell mode`. Before 0.11.2 a shell line was checked like prose: `claude` came back as `clade`.

## Cost

LLM replies are cached per sentence across sessions, and a call that a newer edit made stale is dropped. The settings pane shows the session's spend where the provider reports cost (OpenRouter does).

## Tests

`bun test tests/` covers the pure logic in `hooks/core.ts`, Windows folders included.

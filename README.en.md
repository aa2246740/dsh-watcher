[中文](./README.md) · English

# Watcher

[![npm version](https://img.shields.io/npm/v/dsh-watcher)](https://www.npmjs.com/package/dsh-watcher)

## Install / Update

### Install on DeepSeek Harness web or desktop

Fill `dsh-watcher` in the **Add plugin** wizard's search box, and click **Install**:

![Add plugin wizard](https://raw.githubusercontent.com/aa2246740/dsh-watcher/main/docs/add-plugin-wizard.png)

### Install with `dsh` cli

Install [`dsh-watcher`](https://www.npmjs.com/package/dsh-watcher) plugin from [DeepSeek Harness](https://www.npmjs.com/package/@deepseek-ai/dsh):

```sh
dsh plugin --profile web add dsh-watcher
```

Or update the `dsh-watcher` plugin:

```sh
dsh plugin --profile web update dsh-watcher@latest
```

Then start the web UI with `dsh web`. No build step, no restart.

This official CLI command writes only the `web` profile; it cannot modify the Desktop App profile — use the in-app **Add plugin** wizard above for desktop. This release commits `lib/`; normal use needs no clone, build, or DSHX installation.

DeepSeek Harness **0.3.0-rc.2** (`@deepseek-ai/dsh@0.3.0-rc.2`, `@deepseek-ai/cordis@~4.2.0`, `@deepseek-ai/schemastery@~3.20.0`); the 0.2.0, 0.2.1, and 0.2.2 lines from 0.2.0-rc.2 on still work. The `@deepseek-ai/dsh-*` peer and `engines.dsh` range is `>=0.2.0-rc.2 <0.2.1-0 || >=0.2.1-rc.1 <0.2.2-0 || >=0.2.2-rc.1 <0.2.3-0 || >=0.3.0-rc.1 <0.3.1-0`: it accepts 0.2.0 release candidates from **rc.2**, 0.2.1 and 0.2.2 release candidates from **rc.1**, stable **0.2.0**, **0.2.1**, and **0.2.2**, 0.3.0 release candidates from **rc.1**, and stable **0.3.0**. It rejects every alpha, **0.2.0-rc.1**, every **0.2.3** prerelease or release, **0.3.0** alphas, and every **0.3.1** prerelease or release. The range is spelled this way so the Harness installer (which compares prereleases) and npm / pnpm peer checks (which do not) reach the same answer. This release checked types, Cordis inject, and runtime exports on **0.3.0-rc.2**. The 0.2 lines stay in the range because `register`, `snapshot`, `useSessionStatus`, `sessions.list()`, `sessions.binding()`, and the primitives package-root import are the same calls on 0.3.0-rc.2; those lines were tested earlier on **0.2.0-rc.2**, **0.2.1-rc.5**, and **0.2.2-rc.5**. Other accepted versions are untested. Stable **0.3.0** is not published yet; that acceptance is the semver check. Watcher's own Node engine remains `^22.19.0` or `>=24`. Harness 0.3.0-rc.2 itself requires Node `^24.22.3` or `>=26.13.1`.

A read-only plugin for DeepSeek Harness Web. Open the eye in the session header. A Session becomes a foldable work path: how many steps ran, how many tools fired, how long it took. Open a step for parallel branches, a tool result, or a reasoning row that stays folded until you ask.

It does not inject messages, invent hidden chain-of-thought, or replace the official Trajectory.

![Switching from itemized to grouped: two package.json edits collapse to ×2](docs/screenshots/switch-mode.gif)

![Three collapsed turns with phase counts, executions, and tok/s](docs/screenshots/collapsed-turns.png)

![Turn 3 expanded: the parallel step stays on its original Step](docs/screenshots/overview.png)

![Step 2: glob and grep running as two parallel branches](docs/screenshots/parallel.png)

![Grouped: edit package.json ×2, still steps 5 and 6 when opened](docs/screenshots/grouped.png)

Grouped view only stacks what it can prove. Two different bash calls stay apart. The model stage shows only provider-visible reasoning already written into the Session. If nothing was recorded, it says so.

### Advanced installs

Pin to a GitHub tag:

```sh
dsh plugin --profile web add github:aa2246740/dsh-watcher#v0.8.0
```

From a clone (development/local testing):

```sh
git clone https://github.com/aa2246740/dsh-watcher.git
dsh plugin --profile web add ./dsh-watcher
```

That path also needs pnpm, then reopen that Web Host and reload the page.

```sh
dsh plugin --profile web remove dsh-watcher
```

The public CLI manages `web` only; use the in-app “Add plugin” entry above for the Desktop App.

The settings summary and session HUD show **Estimated cost** (not “total value”) next to total tokens. Input / output / cache buckets are priced from `pricing/models.yaml`. A missing row is **Unknown**, never $0. A partial estimate keeps the known dollar in the main number and footnotes **Some models unpriced**. It is an estimate, not a bill. The default table covers mainstream DeepSeek, MiniMax, OpenAI, Anthropic, Gemini, Grok, GLM, and Qwen rows and is static (no live fetch). Override it in Watcher settings (`localStorage` key `dsh-watcher:pricing-override:v1`). PRs to the default table are welcome.

The interaction contract lives in [DESIGN.md](./DESIGN.md). MIT.

## What's new in 0.12.1

- Dev pins move from `@deepseek-ai/dsh-*@0.3.0-rc.1` to `0.3.0-rc.2`. `@deepseek-ai/cordis` stays `4.2.0`. `engines.dsh` and the `@deepseek-ai/dsh-*` peer ranges are unchanged, so `0.3.0-rc.2` and stable `0.3.0` stay accepted.
- DSH 0.3 serves `ctx.uiSession.sessionStatus` as the Cordis service `uiSession.sessionStatus`. Reading it without that inject throws `cannot get property "uiSession.sessionStatus" without inject`, and the Better Sidebar Watcher tab stayed on the waiting screen. Cordis 4.0–4.2 treats every inject name as required, so the dotted name stays off the top-level `inject` list; listing it would leave the plugin pending on 0.2 hosts. The sidebar reads a nested inject that runs only when the split service exists, and falls back to `ctx.get` when the property access throws. On 0.2 it still reads the property on `uiSession`.
- The header calls `useSessionStatus` only when the slot passed a function. A host without the status table no longer throws `useSessionStatus is not a function`.
- `@deepseek-ai/dsh-client-ui-session-status` is an optional peer and is not a `dsh.client.inject` entry. 0.2 web compositions have no such row, and a boot edge on that package would stall those hosts. The client bundle does not import it at runtime.

## What's new in 0.12.0

- Targets official DeepSeek Harness **0.3.0-rc.1** (`@deepseek-ai/dsh@0.3.0-rc.1`, `@deepseek-ai/cordis@4.2.0`, `@deepseek-ai/schemastery@~3.20.0`). `@deepseek-ai/dsh-*` dev pins are `0.3.0-rc.1`. The cordis peer is `~4.0.4 || ~4.1.0 || ~4.2.0`. Client types follow React 19.3; the bundle still leaves `react` on the host module table.
- `SessionStatusSnapshot` and `useSessionStatus` now come from `@deepseek-ai/dsh-client-ui-session-status`. At runtime the header slot still passes `useSessionStatus`, and the sidebar still reads `ctx.uiSession.sessionStatus`. The new package is not a peer: 0.2 hosts provide the same prop from `dsh-client-ui-session`, and that package is not in the 0.2 registry. The 0.3 web composition mounts it.
- Host `sessionProjections.register()` is still awaitable on 0.3.0. State cells now live on the host's `sessionData`, and `snapshot(session, keys)` forwards to `getProjections`. Warm-up still computes only `watcherInsights`. `sessions.list()` and client `sessions.binding(id).session` are both still there.
- The primitives package root is an empty host `apply` in Node. The browser module table still resolves that specifier to the `/client` icons and readers. The four icon names are unchanged, and `useAnchoredPosition` is still absent.
- Session events, `settings.section`, the conversation node definition, and slot registration still match the existing calls. The fold and the six surfaces are unchanged.

## 0.11.0

- Redesigned all six Watcher surfaces: 32×32 session-header trigger, top-right anchored floating work-picture popover with left/bottom/bottom-left viewport-clamped resize handles, Better Sidebar tab with full HUD, compact two-row HUD with expandable `TimingPanel`, `ExecutionInspector` / `RequestInspector` with breadcrumb stepper and per-request cost estimate, and a three-tab Settings page.
- Inspection adapts to actual popover width (`< 780 px` drill-down vs `>= 780 px` docked side-by-side); alert "定位现场" selects and scrolls directly to the failing step in both itemized and grouped views.
- Added a structured row-based `PricingEditor` with tab-switch draft preservation and extended `stateVersion: 5` settlement buckets with optional per-bucket breakdown fields so windowed and "全部" views share one ledger while keeping legacy v5 caches compatible and honest.
- Replaced per-event `structuredClone` in `src/insights/engine.mjs` with copy-on-write (#56) and verified end-to-end on local official DeepSeek Harness `0.2.2-rc.5` Web Host.

## 0.10.0

- Targets official DeepSeek Harness **0.2.2-rc.5** (`dsh-v0.2.2-rc.5`, commit `9c2670d3`). Dev pins are `0.2.2-rc.5`; `@deepseek-ai/cordis` is pinned to `4.1.0` for development and peers on `~4.0.4 || ~4.1.0`.
- 0.2.2-rc.5 removed `useAnchoredPosition` from the primitives package, and earlier Watcher builds called it unconditionally while rendering the session-header eye button, so on 0.2.2 they threw as soon as a session was shown, without a click. Watcher now carries the same placement logic itself, and one package serves all three Harness lines.
- On the host, `sessionProjections.register()` returns an awaitable registration handle in 0.2.2. Watcher's `apply` now waits for it before warm-up, and a failed registration fails plugin loading instead of only being logged. Warm-up computes only the `watcherInsights` key.
- `watcherInsights` stays in Session summaries (the 0.2.2 default), so Insights still reads it from `session.list()`.

## 0.9.1

- The Better Sidebar Watcher page now reads the plugin's own session context. It previously received the sidebar host context, which cannot see `uiConversation` or `uiSession`, so the page stayed on "waiting for the session record…".

## 0.9.0

- Targets official DeepSeek Harness **0.2.1-rc.2** (`dsh-v0.2.1-rc.2`, SHA `687f282e8625c6b8d11ff58211a90524be2e4317`). `@deepseek-ai/dsh-*` peers and `engines.dsh` are `>=0.2.1-rc.1 <0.2.2`: the range accepts `0.2.1-rc.2` and stable `0.2.1`, rejects alphas, and rejects `0.2.0-rc.2`.
- Icons stay `IconChevronRightOutlineRegular`, `IconRefreshOutlineRegular`, `IconCheckOutlineRegular`, and `IconCopyOutlineRegular`. Those four names are still exported by primitives at `0.2.1-rc.2`. The size-suffixed names are still absent.
- Terminal card labels add the required `commandLine` copy (`命令行 N`) introduced in `0.2.1`.

## 0.8.0

- The daily chart books each token settlement on the local calendar day. A session total is no longer piled onto the last active day. Version 1 caches keep the old display until that session is refolded into version 2.
- With dsh-better-sidebar installed, the right sidebar gains a Watcher page for the work picture. Without it, the header button and the settings section stay as they are. The sidebar package is not a dependency.

## 0.7.0

- Targets official DeepSeek Harness **0.2.0-rc.2** (`dsh-v0.2.0-rc.2`, SHA `639ed015397290b3745d163aafe02ffee4aa3f84`). `@deepseek-ai/dsh-*` peers are `>=0.2.0-rc.1 <0.2.1`: the range accepts `0.2.0-rc.2` and stable `0.2.0`, rejects alphas, and rejects `0.1.7-rc.2`.
- Icons stay `IconChevronRightOutlineRegular`, `IconRefreshOutlineRegular`, `IconCheckOutlineRegular`, and `IconCopyOutlineRegular`. Those four names are still exported by primitives at `dsh-v0.2.0-rc.2`. The size-suffixed names are still absent.

## 0.6.1

- Checked on official DeepSeek Harness **0.1.7-rc.2**. `@deepseek-ai/dsh-*` peers stay `>=0.1.7-rc.1 <0.1.8`, so install accepts `0.1.7-rc.1` and `0.1.7-rc.2` and rejects `0.1.7-alpha.*`.
- Icons stay `IconChevronRightOutlineRegular`, `IconRefreshOutlineRegular`, `IconCheckOutlineRegular`, and `IconCopyOutlineRegular`. rc.2 still does not export the size-suffixed names.

## 0.6.0

- Targets official DeepSeek Harness **0.1.7-rc.1**. `@deepseek-ai/dsh-*` peers are `>=0.1.7-rc.1 <0.1.8`, so install accepts `0.1.7-rc.1` and rejects `0.1.7-alpha.*`.
- Icons are `IconChevronRightOutlineRegular`, `IconRefreshOutlineRegular`, `IconCheckOutlineRegular`, and `IconCopyOutlineRegular`. rc.1 removed the size-suffixed exports and ships no aliases.

## 0.5.0

- **The panel resizes.** Drag the right edge, the bottom edge, or the corner grip; the frame stays put while it grows, and it can never shrink below the size it opened at.
- **The HUD folds to one line.** A `▾` next to the scope switch collapses the timing panel to just the top bar, and the choice is remembered.
- **"定位现场" lands on the actual failure.** It now selects the exact failing step and opens the inspector on it instead of scrolling to a bare turn header.
- **Repeated failures no longer stack.** One failure chain updates one card, and the title names its turn (`第 N 轮`).

Plus the 0.4.5 fixes: the inspector back control no longer re-arms follow, the first range pick no longer rescans sessions, the projection state no longer stores a copy of its own view, and the timing panel's non-terminal slice is labelled correctly.

Older releases: [CHANGELOG.md](./CHANGELOG.md).

## Build from source

Skip this for a normal install. Rebuild the committed `lib/` with **pnpm** after TypeScript changes. The pnpm version is pinned by `packageManager` in `package.json` (pnpm 12.20.0); pnpm 10 and later switch to it on their own:

```sh
pnpm install
pnpm test
pnpm build
```

A normal `pnpm build` uses the vendored `tools/client-build.js` adapter and `devDependencies`, so it does not need a local Harness checkout. Set `DSHX_HARNESS` only if `tools/client-build.js` is absent, or run `node scripts/link-harness-dependencies.mjs /path/to/harness` only when targeting an unpublished local Harness checkout. Do not use this path to install the plugin.

Watcher waits for the Chat projection on cold sessions before mounting its panel.

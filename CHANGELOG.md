# Changelog

## 0.12.1 — 2026-12-14

- Dev pins move from `@deepseek-ai/dsh-*@0.3.0-rc.1` to `0.3.0-rc.2`. `@deepseek-ai/cordis` stays `4.2.0`. `engines.dsh` and the `@deepseek-ai/dsh-*` peer ranges stay `>=0.2.0-rc.2 <0.2.1-0 || >=0.2.1-rc.1 <0.2.2-0 || >=0.2.2-rc.1 <0.2.3-0 || >=0.3.0-rc.1 <0.3.1-0`. That range accepts `0.3.0-rc.2` and stable `0.3.0`, and still rejects `0.3.0` alphas and all of `0.3.1`. Checked on `0.3.0-rc.2`. Stable `0.3.0` is not on the registry yet; compatibility with it is the semver check. Harness `0.3.0-rc.2` still requires Node `^24.22.3 || >=26.13.1`. Watcher's Node engine is unchanged.
- DSH 0.3 reads `ctx.uiSession.sessionStatus` as the Cordis service `uiSession.sessionStatus`. A fiber that did not inject that name throws `cannot get property "uiSession.sessionStatus" without inject`, and the Better Sidebar tab stayed on the waiting screen. Cordis 4.0.5, 4.1.0, and 4.2.0 treat every inject name as required. `{ required, optional }` is not an inject shape. A missing required name leaves the plugin pending, so the dotted service stays off the top-level `inject` list: on 0.2 hosts it is not a service and the table is a property of `uiSession`. The client starts a nested `ctx.inject(['uiSession.sessionStatus'], ...)` that runs only when the split service exists. The sidebar reads that child first. If the property access throws the inject error, the read continues with `ctx.get('uiSession.sessionStatus')`, which does not require an inject declaration. On 0.2 the property read succeeds and `ctx.get` returns undefined.
- The header calls `useSessionStatus` only when the slot passed a function. A host without the status table no longer throws `useSessionStatus is not a function`.
- `@deepseek-ai/dsh-client-ui-session-status` is an optional peer (`peerDependenciesMeta.optional: true`) on the same range as the other `@deepseek-ai/dsh-*` peers. pnpm 12 does not auto-install a missing optional peer, and the Harness installer uses `engines.dsh` and ignores peers when that field is set, so a 0.2 install that does not have the package still succeeds. It is not a `dsh.client.inject` entry. That list is a client boot edge, and 0.2 web compositions do not ship the package row. The client bundle does not import the package at runtime.

## 0.12.0 — 2026-12-14

- Target official DeepSeek Harness **0.3.0-rc.1** (`dsh-v0.3.0-rc.1`, `@deepseek-ai/dsh@0.3.0-rc.1`, `@deepseek-ai/cordis@~4.2.0`, `@deepseek-ai/schemastery@~3.20.0`). Dev pins are `0.3.0-rc.1` and `@deepseek-ai/cordis` `4.2.0`. The cordis peer is `~4.0.4 || ~4.1.0 || ~4.2.0`. Client typecheck uses React 19.3 (`react` / `react-dom` `^19.3.1`, `@types/react` `~19.3.3`, `@types/react-dom` `~19.3.0`). The client bundle still externalizes React, so a 0.2 host keeps supplying React 18.
- `@deepseek-ai/dsh-*` peers and `engines.dsh` are `>=0.2.0-rc.2 <0.2.1-0 || >=0.2.1-rc.1 <0.2.2-0 || >=0.2.2-rc.1 <0.2.3-0 || >=0.3.0-rc.1 <0.3.1-0`. The 0.2 lines stay because the runtime calls did not have to fork. It accepts 0.3.0 from `rc.1` and stable `0.3.0`, and rejects `0.3.0` alphas and all of `0.3.1`. Checked on `0.3.0-rc.1`. The 0.2 lines were tested earlier on `0.2.0-rc.2`, `0.2.1-rc.5`, and `0.2.2-rc.5`.
- `@deepseek-ai/dsh-client-ui-session@0.3.0-rc.1` no longer exports `SessionStatusSnapshot` or puts `useSessionStatus` on header props. Those moved to `@deepseek-ai/dsh-client-ui-session-status`, which the 0.3 web composition mounts as `ctx.uiSession.sessionStatus`. Watcher imports that client entry for types only. It is not a peer or a runtime dependency: 0.2 hosts still pass the same `useSessionStatus` prop from `dsh-client-ui-session`, and publishing a dependency on the new package would fail those installs.
- `sessionProjections.register()` is still an awaitable handle. The registry now injects `sessionData` and keeps state cells there; `snapshot(session, keys)` forwards to `getProjections` and does not warn. Warm-up still awaits registration and then calls `snapshot(session, ['watcherInsights'])`. Host `sessions.list()` and client `sessions.binding(id).session` (`loadOlder`, `blank`, `running`, `hasMore`) are unchanged. Session list rows still carry `projections.values`, including summary key `watcherInsights`.
- `@deepseek-ai/dsh-client-ui-primitives@0.3.0-rc.1` package root is a host `apply()` with no component exports. `./client` assigns the same names the browser module loader serves for the package root. `IconChevronRightOutlineRegular`, `IconRefreshOutlineRegular`, `IconCheckOutlineRegular`, and `IconCopyOutlineRegular` are still exported. `useAnchoredPosition` is still absent.
- `settings.section`, `conversation.session.header.utilities`, `ConversationNodeDefinition`, and the folded session events (`request/header`, `request/context`, `user/message`, `assistant/attempt`, `assistant/message`, `tool/call`, `tool/result`, and the turn/step brackets) still match the existing calls. No fold or surface behavior change.
- Watcher's `engines.node` stays `^22.19.0 || >=24.0.0`. Harness 0.3.0-rc.1 itself requires Node `^24.22.3 || >=26.13.1`.

## 0.11.0 — 2026-12-04

- Redesign all six Watcher surfaces around the neutral light/dark token grammar: session-header trigger, work-picture floating popover, Better Sidebar Watcher tab, TimingPanel, ExecutionInspector / RequestInspector, and the Settings global insights page.
- Anchor the floating work-picture popover at the top-right with left, bottom, and bottom-left resize handles clamped inside the viewport, switching cleanly between `< 780 px` single-column drill-down and `>= 780 px` two-column docked inspection even on mid-width screens.
- Compact the session HUD into a two-row bar with an expandable, scroll-bounded `TimingPanel`, add single-request estimated cost to `RequestInspector`, add navigation breadcrumb and step switcher to `ExecutionInspector`, and fix alert "定位现场" navigation in both itemized and grouped views.
- Reorganize the Settings page into three persistent tabs ("概览与趋势", "消耗明细", "配置与价格表") with draft preservation across tab switches, a structured row-based `PricingEditor`, sortable model comparison, and unified windowed cost / cache / reasoning accounting.
- Extend `stateVersion: 5` settlement buckets (`days[].models[]`) with optional per-bucket `calls`, `input`, `output`, `cacheRead`, `cacheWrite`, `cacheReports`, `reasoning`, `reasoningReports`, `modelMs`, `firstMs`, and `firstSamples` fields without breaking existing v5 caches. Windowed and "全部" views share one ledger: legacy buckets without breakdown fields are apportioned from the remaining unattributed session totals, marked approximate when scaled, and excluded from unverified cache or reasoning denominators.
- Replace per-event `structuredClone` in `src/insights/engine.mjs` with copy-on-write state updates (#56).
- Verified end-to-end on local official DeepSeek Harness `0.2.2-rc.5` Web Host (header trigger, work-picture HUD, TimingPanel, RequestInspector, ExecutionInspector, left-edge resize, reload restore, and Settings global insights) with zero console or page errors.

## 0.10.0 — 2026-11-20

- Target official DeepSeek Harness **0.2.2-rc.5** (`dsh-v0.2.2-rc.5`, `@deepseek-ai/dsh@0.2.2-rc.5`, commit `9c2670d3`). Dev pins are `0.2.2-rc.5` and `@deepseek-ai/cordis` `4.1.0`, the version those packages require (`~4.1.0`). The cordis peer is `~4.0.4 || ~4.1.0`.
- `@deepseek-ai/dsh-*` peers and `engines.dsh` are `>=0.2.0-rc.2 <0.2.1-0 || >=0.2.1-rc.1 <0.2.2-0 || >=0.2.2-rc.1 <0.2.3-0`. It accepts 0.2.0 release candidates from `rc.2`, 0.2.1 and 0.2.2 release candidates from `rc.1`, and stable `0.2.0`, `0.2.1`, and `0.2.2`. It rejects every alpha, `0.2.0-rc.1`, and all of `0.2.3`. The split form gives the same answer with and without prerelease matching. Tested on `0.2.0-rc.2`, `0.2.1-rc.5`, and `0.2.2-rc.5` only. The old `<0.2.2` bound rejected stable `0.2.2`, and the Harness installer (prerelease matching on) still let 0.9.1 install on `0.2.2-rc.5`, where it threw as soon as a session header rendered.
- `@deepseek-ai/dsh-client-ui-primitives@0.2.2-rc.5` no longer exports `useAnchoredPosition`. The injected import was `undefined`, and 0.9.1 called it unconditionally while rendering the session-header Watcher button, so the header threw as soon as a session was shown, before anyone clicked. Watcher now owns the below-anchor placement (`src/client/anchored-position.ts`, copied from the MIT 0.2.1-rc.5 hook).
- `sessionProjections.register()` returns an awaitable handle in 0.2.2 and callers must await it. `apply` is async and awaits registration before the warm-up reads. A registration failure now rejects plugin activation. On 0.2.0 / 0.2.1 the call returns a disposer and `await` passes it through. The `SessionProjectionStateMap` augmentation is gone because 0.2.2 removed that map. Warm-up calls `snapshot(session, ['watcherInsights'])`, so it no longer forces other plugins' views.
- `watcherInsights` keeps the default `summary: true`. 0.2.2 list rows carry only summary keys, and Insights reads this key from `session.list()`.
- Runtime `zod` is `4.6.6`, the version the 0.2.2-rc.5 projection packages use. The host only calls `.parse()`, so older hosts are unaffected.
- CI: `pnpm-workspace.yaml` now sets `autoInstallPeers: false`. Dependabot runs pnpm 12, which ignores that setting in `.npmrc`, so its lockfiles failed the frozen install (#44, #45).
- Dev tools: eslint `10.14.0`, size-limit and `@size-limit/file` `14.3.0`.
- Context 水面 now falls after compaction (#43). Recorded `user/message` events carry the UserMessage itself as `data`, but the fold read `data.message`, so every user message priced 0 and returned early. That also skipped each compaction checkpoint, a `user/message` with `surfaceOp: { op: "replace" }`, so nothing was ever subtracted. `agent/inbox/spliced` is only the pending input queue and stays ignored. Replacements now splice by surface position, like Harness `foldSurface`; a second compaction's range can start at a checkpoint whose seq is higher than its end. Projection `stateVersion` stays 5. A state this version creates carries `surfaceRev` 1. A cached row without that marker, folded by 0.9.1 or earlier, keeps its statistics. Its surface is partial from then on, because those `surfaceNodes` omit user-message nodes and a positional replace on them cannot be trusted. Raising `stateVersion` would not refold closed sessions: the host skips a cached row whose version differs, and sessions that are not attached are listed from the cache only, so they would disappear from the statistics page until reopened.
- The panel's 水面 reads the host's `contextPressure` projection (the Composer context meter) for the open session when it exists, and falls back to Watcher's estimate when that projection is absent. The statistics page does not render 水面; it reads the folded totals, cost, and daily chart. Only the open session exposes the host indicator. ● marks only an unmoved provider-reported prompt (shown as 最近一发). The host's `projectedTokens` and Watcher's own fold stay ○ 估算, and a partial fold says 部分历史未载入.
- A compressor that rewrites a request outside the Harness session surface writes no `compaction/*` event and no `surfaceOp`. The fold cannot see it, so that shrinkage is visible only through the host indicator. While the indicator is the reading, "提示词里装着什么" shows the Harness surface as percentages, and the per-request "较上一发" delta is not presented as the prompt's real change. Hover titles on the composition bar still carry a `~` estimate.
- On 2026-11-20 the same local `dsh-v0.2.2-rc.5` Web Host opened the eye button, kept a pre-0.10 v5 statistics row without `surfaceRev`, and showed host `contextPressure` as percentages. Model replies came from a local test service. The installed Desktop app was not part of that run.

## 0.9.1 — 2026-11-03

- The Better Sidebar Watcher tab reads `sessions`, `uiConversation`, and `uiSession` from Watcher's own context. Better Sidebar's host context does not inject those services, so the tab stayed on "Watcher 正在等待会话记录…". The client inject list now includes `uiSession`. A failed source read is logged once at debug level.
- The Better Sidebar Watcher tab passes the conversation service it already resolved into the history loader. Copying `uiConversation` onto an object that inherits a Cordis context throws `cannot set property "uiConversation" in multiple fibers` on Cordis 4.0.5, and the tab stayed on "Watcher 正在等待会话记录…". CSS module class hashes now use a package-relative filename, so a fresh `pnpm run build` matches the committed client bundle on another checkout path.

## 0.9.0 — 2026-10-17

- Target official DeepSeek Harness **0.2.1-rc.2** (`dsh-v0.2.1-rc.2`, `@deepseek-ai/dsh@0.2.1-rc.2`, commit `687f282e8625c6b8d11ff58211a90524be2e4317`). Dev pins are `0.2.1-rc.2`. `@deepseek-ai/dsh-*` peers and `engines.dsh` are `>=0.2.1-rc.1 <0.2.2`, matching DSHX 0.9.7: accepts `0.2.1-rc.1` / `0.2.1-rc.2` / stable `0.2.1`, rejects `0.2.1` alphas and `0.2.0-rc.2`. `@deepseek-ai/cordis` stays `~4.0.4`.
- Icons stay `IconChevronRightOutlineRegular`, `IconRefreshOutlineRegular`, `IconCheckOutlineRegular`, and `IconCopyOutlineRegular`. Those exports are still present in `@deepseek-ai/dsh-client-ui-primitives@0.2.1-rc.2`. Size-suffixed names remain absent.
- Terminal card labels gain required `commandLine` for overflowing authored command lines (`命令行 N`). Client bundle rebuilt; host entry `lib/dsh-watcher.js` kept from the prior full commit (tsdown 0.22 still stubs that entry).
- Daily token buckets are quarter-hour UTC instants (`days[].start`). The browser places each bucket on its own local calendar day, so a host started in UTC no longer shifts 00:00–08:00 Asia/Shanghai usage onto the previous day. The day axis steps by local midnight across DST. Projection `stateVersion` is 5. Caches without `start` still render through the old `days[].key`, turn, or `updatedAt` fallback until that session is refolded.
- Dev pin `@deepseek-ai/cordis` is `4.0.5`, the version `@deepseek-ai/dsh@0.2.1-rc.2` and `@deepseek-ai/dsh-session@0.2.1-rc.2` require (`~4.0.5`). The peer range stays `~4.0.4`.

## 0.8.0 — 2026-10-07

- The daily token chart books each settlement on the host's local calendar day. A session's whole total is no longer piled onto `updatedAt`. Projection `stateVersion` is 2. Version 1 caches still render through the old fallback until that session is refolded.
- An optional Better Sidebar page, `dsh-watcher:picture`, shows the work picture when `dsh-better-sidebar` is installed. The header button and the settings section stay as they are when it is not. The sidebar package is not a dependency.

## 0.7.0 — 2026-09-28

- Target official DeepSeek Harness **0.2.0-rc.1** (`dsh-v0.2.0-rc.1`, `@deepseek-ai/dsh@0.2.0-rc.1`, commit `4878cdabd87d4041bdaff61d04c966883b9fd07a`). Dev pins are `0.2.0-rc.1`. `@deepseek-ai/dsh-*` peers are `>=0.2.0-rc.1 <0.2.1`, which accepts `0.2.0-rc.1` and stable `0.2.0`, rejects `0.2.0` alphas, and rejects `0.1.7-rc.2`. `@deepseek-ai/cordis` stays `~4.0.4`.
- Icons stay `IconChevronRightOutlineRegular`, `IconRefreshOutlineRegular`, `IconCheckOutlineRegular`, and `IconCopyOutlineRegular`. Those exports are still present in `@deepseek-ai/dsh-client-ui-primitives` at SHA `4878cdabd87d4041bdaff61d04c966883b9fd07a`. `IconChevronRightOutline14`, `IconRefreshOutline14`, `IconCheckOutline16`, and `IconCopyOutline16` are still absent. Issue #17's Desktop screenshot is Watcher 0.5.0, which imported the removed size-suffixed names.
- Client source is unchanged, so the vendored `lib/client.js` from 0.6.1 stays. The vendored client-build adapter remains the build path.
- The `v0.7.0` tag itself was built and tested against DeepSeek Harness **0.2.0-rc.2** (commit `639ed015397290b3745d163aafe02ffee4aa3f84`), on macOS arm64 only. The rc.1 public plugin interfaces stay inside the peer range.

## 0.6.1 — 2026-09-24

- Prove Watcher on official DeepSeek Harness **0.1.7-rc.2** (`dsh-v0.1.7-rc.2`, `@deepseek-ai/dsh@0.1.7-rc.2`, commit `477b4f420553e8a52c2fbccc464d7561b239c443`). Dev pins are `0.1.7-rc.2`. `@deepseek-ai/dsh-*` peers stay `>=0.1.7-rc.1 <0.1.8`, which already accepts `0.1.7-rc.2` and still rejects `0.1.7-alpha.*`. `@deepseek-ai/cordis` stays `~4.0.4`.
- Keep the rc.1 stroke icons: `IconChevronRightOutlineRegular`, `IconRefreshOutlineRegular`, `IconCheckOutlineRegular`, and `IconCopyOutlineRegular`. rc.2 still does not export `IconChevronRightOutline14`, `IconRefreshOutline14`, `IconCheckOutline16`, or `IconCopyOutline16`.
- The vendored client-build adapter from PR #13 remains the build path. The Watcher client entry, CSS modules, and Regular icon names are the same bytes this release ships.

## 0.6.0 — 2026-09-23

- Target official DeepSeek Harness **0.1.7-rc.1** (`dsh-v0.1.7-rc.1`, `@deepseek-ai/dsh@0.1.7-rc.1`, commit `46a7f68b0922371ce7144b668b90e377d8e799f4`). `@deepseek-ai/dsh-*` peers are `>=0.1.7-rc.1 <0.1.8`, which accepts `0.1.7-rc.1` and rejects `0.1.7-alpha.*`. `@deepseek-ai/cordis` peer is `~4.0.4`.
- Client icons follow the rc.1 stroke set: `IconChevronRightOutlineRegular`, `IconRefreshOutlineRegular`, `IconCheckOutlineRegular`, and `IconCopyOutlineRegular`. rc.1 removed the size-suffixed names (`Outline14` / `Outline16`) with no aliases. Main at 0.5.1 still used those names because 0.1.5-rc.3 still exported them.
- Read, diff, and terminal cards supply the rc.1 toolbar and `noExitCode` labels. The diff card no longer passes the removed `files` label.
- The header utility reads the waiting interaction from `useSessionStatus`. rc.1 no longer passes `useSessionPendingInteraction` into that slot.
- A running tool call in the `preparing` phase has no arguments yet. Only the `start` phase supplies `argsRaw`.

## 0.5.1 — 2026-09-22

- Target official DeepSeek Harness **0.1.5-rc.3** (`dsh-v0.1.5-rc.3`, `@deepseek-ai/dsh@0.1.5-rc.3`). `@deepseek-ai/dsh-*` peers are `^0.1.5-rc.3`, which accepts `0.1.5-rc.3`. The previous `^0.1.2-rc.1` range does not.
- Client icons stay `IconChevronRightOutline14`, `IconRefreshOutline14`, `IconCheckOutline16`, and `IconCopyOutline16`. Those exports still exist on 0.1.5-rc.3.
- `pnpm test` typechecks against the 0.1.5-rc.3 packages. `@types/node` is a devDependency so that check resolves Node types without a Harness checkout.

## 0.5.0 — 2026-09-21

- The panel is resizable from its right edge, bottom edge, and the corner grip. The panel frame stays put while dragging — only the size changes — and the floor is the size it opened at, so it can grow but never shrink below the layout it needs.
- The insights HUD collapses to its one-line top bar via a `▾` toggle next to the scope switch; the choice is remembered in `localStorage`.
- `定位现场` now actually lands on the failing work: it finds the item matching the alert's turn and step, opens the inspector on it, and scrolls the rail to that turn instead of scrolling to a bare turn header with nothing highlighted.
- Repeated-failure cards no longer duplicate: the finding id is anchored on the operation signature instead of the first failing seq, so a chain that grows past the trimmed history updates its single card in place. Titles now name the turn (`第 N 轮 · 同一操作连续失败 N 次`).

## 0.4.5 — 2026-09-21

- Closing the inspector no longer silently re-arms follow. The `←` back control now clears the pinned selection and leaves the rail where the user left it; only the `查看最新` unread pill still jumps to the newest work.
- Insights settings no longer rescans the whole session list on the first manual range pick: `userPickedRange` is a ref now, so the scan effect runs once per `remote` change. The manual refresh button also no longer writes state after the panel unmounts.
- The Host projection state no longer stores a copy of its own wire view. `viewOf` now derives and caches the view by state identity, so every persisted checkpoint and every per-event `structuredClone` stops carrying a redundant snapshot of itself.
- Timing panel hover card stops claiming the non-terminal slice is "文件读写": it is every non-bash tool, so the title, total, per-call average and verdict labels now say what the number actually is.
- Removed the dead auto-load `useEffect` stub in the Watcher panel and the contract test that pinned it; the test now asserts the explicit history-load button instead.
- Removed the unused `PRICING_OVERRIDE_FILE` constant that pointed at a file path nothing ever wrote.
- Projection warm-up failures are logged via `ctx.logger.warn` instead of being silently swallowed.

## 0.4.4 — 2026-09-19

- Fixed the docked detail column having no way back. `返回工作路径` was hidden by CSS at desktop width, so an opened inspector could not be collapsed at all.
- Closing and opening the inspector is one motion instead of an instant mount/unmount: the detail content leaves toward the work path first, then the column narrows, so the closing edge never slices a readable line. Opening runs the same beats in reverse.
- Fixed the whole Watcher panel flicking left and right during that motion. A clamped panel derives its inline `left` from its own width, and the resize observer re-derived it a frame after layout; the measured frame is now pinned for the transition so only the left edge moves.
- Fixed the inspector header's status line (`对话轮次 … · … 个步骤 · …`) slipping under the work-path card: docked children now use `border-box`, and an over-long status or metadata line wraps instead of being covered.
- Contract tests now pin the docked close control, the content-first collapse beat, the header line staying inside the column, and the pinned panel frame.


## 0.4.3 — 2026-09-19

- npm release of the estimated-cost feature set (same as git `0.4.2`). Use this tag on the registry; `0.4.2` was staged but never became installable.

## 0.4.2 — 2026-09-19

- Added **估算费用 / Estimated cost** next to total token usage on the Watcher insights HUD and the settings summary. Input, output, and cache buckets are priced from the matching rate; a missing model or missing bucket shows **未知 / Unknown** and is never treated as $0.
- Default list prices live in `pricing/models.yaml` (USD per 1M tokens). Official preferred rows win for DeepSeek off-peak (2026-09-18), MiniMax-M2.7 / highspeed pay-as-you-go (2026-09-18), and Anthropic flagship (2026-09-19). Other mainstream OpenAI / Gemini / Grok / GLM / Qwen rows are OpenRouter USD/1M as of 2026-09-19 and may differ from vendor list prices. Rates lag official pages. v1 does not fetch live prices.
- Settings hero Token / 估算费用 share one two-column skeleton (caption, same-size number). The caption already says 估算费用, so **估算，非账单** is not repeated under the dollar. Partial estimates keep the known dollar in the main number and add a quiet **含未标价模型 / Some models unpriced** line only when needed — never `$x + 未知`.
- Settings price editor opens with the **currently effective** table (defaults filled in). Save stores only the diff vs defaults in `localStorage['dsh-watcher:pricing-override:v1']`; reset restores defaults in the editor. Missing rates still show 未知, never $0.

## 0.4.1 — 2026-09-18

- Fixed chart hover cards being cut off at the panel edge. Bar, stacked-line, and heatmap popovers are now portalled to the document body and clamped into the viewport, so a card opened on a late bar keeps its model names, token values, and percentages readable instead of losing its right-hand side to the panel's `overflow: hidden`.
- Hover cards are anchored to the measured bar/cell/point rectangle rather than a percentage of the chart width, so they follow their own bar instead of the chart's midpoint.
- The heatmap popover now closes when the pointer leaves the chart area.

- First-turn `本轮` HUD now copies `request/header` into the open `turn.route`, so the tag shows the real model instead of the initial `unknown` snapshot.
- Stock install is `dsh plugin --profile web add github:aa2246740/dsh-watcher` (pnpm on PATH, then restart the Host and reload). `dsh.bundle.patch` and committed `lib/` make that git spec boot without a `prepare` script.

- Opening Watcher now restores every older conversation Turn automatically through RC8's public Session paging API. Normal use has no manual "load all" step; paging progress is passive, and a retry appears only when the official loader is busy or cannot advance.
- Added whole-session Turn/Step projections so the progressive UI can show loaded-versus-total evidence while RC8 pages arrive.

- Added independent disclosure for conversation Turns, phases, Steps, and repeated-operation clusters.
- Added `逐项 / 归类` observation modes over the same immutable execution evidence.
- Kept singleton actions direct in grouped mode and made every `×N` summary expandable to its exact source occurrences.
- Restricted grouping so different Bash, Glob, Grep, and search arguments never merge from a shared cwd, path, tool name, or translated label.
- Added evidence-backed grouping for repeated exact calls, mutable operations on one target, and reads of one exact file target.
- Fixed delayed approval/interaction records re-inserting an earlier Step below a later Step; Turn and Step coordinates now own the rail order, while event sequence only orders records inside one Step.
- Replaced the ambiguous mathematical lower-bound label (`≥`) with `已记录 … · 开头未载入` when RC8 omits a Turn's starting boundary.

## 0.3.0 — 2026-08-21

- Added a session wall-clock ledger: complete/current-window span, time inside conversation Turns, and gaps between Turns.
- Added elapsed time at every diagnostic level: conversation Turn, phase, Step, and individual execution.
- Added per-conversation-turn total duration and live elapsed time.
- Added model time, tool time, first-token latency, and measured decode throughput.
- Kept token speed evidence-based: provider output tokens divided by decode time only, with no fallback estimates.
- Fixed live tool results falling into session preparation when Trajectory omitted their location but the official Chat index still had it.
- Replaced the action-implying `需要处理` label with evidence-only `有失败记录`; only a pending approval or question says `等待你`.
- Replaced the game-like Chinese term `回合` with `对话轮次` labels.

## 0.2.0 — 2026-08-20

- First public release under the Watcher name.
- Added a truthful four-level work path: turns, phases, steps, and executions.
- Preserved parallel branches and individual execution evidence.
- Added typed result readers for terminal output, files, diffs, JSON, Markdown, and raw data.
- Added Follow behavior, responsive drill-down, reduced-motion support, and subtle live eye motion.
- Targeted DeepSeek Harness `0.1.0-rc.8` and the dshx external client build contract.

# Watcher agent notes

Read-only DeepSeek Harness plugin. It folds a session into a work picture and prices token use from `pricing/models.yaml`. It does not send session text anywhere.

## Commands

```commands
pnpm install
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
pnpm test:list
pnpm test:coverage
pnpm boundaries
pnpm deadcode
pnpm duplicates
pnpm size
pnpm check:todos
pnpm check:agents
pnpm build
```

`pnpm test` compiles with `tsc`, then runs Vitest in isolated processes and prints `test-suite-duration-ms`. `pnpm test:list` lists test names and does not run them. `pnpm test:coverage` enforces the line, function, and branch floors in `vitest.config.mjs`. `pnpm deadcode` compiles `lib/types/` with `tsc` before knip runs: knip maps tests' `lib/types/` imports back to `src/`, so without that step a fresh clone and a tree that has already run `pnpm test` gave different answers. `pnpm boundaries` checks that `observation`, `insights`, and `hub` do not import the client panel.

`pnpm build` refreshes the committed `lib/` bundle. `tools/client-build.js` is vendored, so a normal build does not need a Harness checkout. Set `DSHX_HARNESS` only when that adapter file is missing.

Do not reformat `src/` or `tests/` with Prettier. `tests/presentation-contract.test.mjs` locks JSX and CSS source text. Prettier covers Markdown, YAML, and JSON. ESLint covers `src/` and `tests/`.

## Environment

Copy `.env.example`. None of these are required for `pnpm test`.

- `DSHX_HARNESS`: absolute Harness checkout, only if `tools/client-build.js` is absent.
- `DSH_TEST_URL`: local Host only (`127.0.0.1`, `localhost`, or `[::1]`). The startup token, if the host printed one, belongs in this URL. Watcher has no account of its own.
- `DSH_TEST_WORKSPACE`: exact workspace name already visible in that host.
- `DSH_TEST_SESSION`: exact session title already visible in that workspace.
- `WATCHER_GOLDEN_DIR`: optional fixture directory for `tests/golden-replay.test.mjs`. Without it, that test skips.

## Interactive check

1. Install dependencies with `pnpm install`. The pnpm version is `packageManager` in `package.json` (pnpm 12.20.0); CI, publish, and Dependabot use the same one, and a global pnpm 10 or later switches to it.
2. Install the plugin into the local web profile: `dsh plugin --profile web add ./dsh-watcher`. Official `dsh` is `@deepseek-ai/dsh`; this package targets Harness `0.3.0-rc.1` (`@deepseek-ai/cordis@~4.2.0`, `@deepseek-ai/schemastery@~3.20.0`). `engines.dsh` accepts 0.2.0 release candidates from `rc.2`, 0.2.1 and 0.2.2 release candidates from `rc.1`, stable `0.2.0` to `0.2.2`, 0.3.0 release candidates from `rc.1`, and stable `0.3.0`, and rejects every alpha. This release checked `0.3.0-rc.1`. The 0.2 lines were tested earlier on `0.2.0-rc.2`, `0.2.1-rc.5`, and `0.2.2-rc.5`. Watcher's Node engine is `^22.19.0` or `>=24`. Harness 0.3.0-rc.1 itself requires Node `^24.22.3` or `>=26.13.1`.
3. Start the host with `dsh web`. If it prints a local URL with a startup token, that URL is the auth gate. There is no second login inside Watcher.
4. In the host, select a workspace and a session. Remember the exact workspace name and session title.
5. Either click the session-header button named Watcher and wait for the dialog `Watcher 工作图`, or run the scripted path:

```sh
DSH_TEST_URL='http://127.0.0.1:<port>' \
DSH_TEST_WORKSPACE='<workspace>' \
DSH_TEST_SESSION='<session title>' \
node tests/acceptance/restore-session.mjs
```

The script opens the workspace, opens the session, reloads, clicks Watcher, and requires the work-picture dialog. It does not create a host or a session.

## Naming

Functions and variables are camelCase. React components and their files are PascalCase (`Watcher.tsx`, `Insights.tsx`). Other modules stay kebab-case or a single lowercase word. CSS module classes are camelCase. Do not rename a file just to match a new rule; the contract tests match source text.

## Data and logs

Prohibitions: never send session text, tool output, or token counts outside the host process; pricing must never use the network; never use `console.error` on paths that can see a host error (`src/log.ts` redacts token, key, secret, password, and bearer values before `logInfo` / `logError`). Requires explicit owner approval before running irreversible or external actions: publishing to npm, pushing `v*` release tags, creating GitHub Releases, or mutating a user's live `dsh` Host profile. Details are in `docs/data-handling.md`. When the button is missing, the price says 未知, or the plugin should be removed, follow `docs/runbook.md`. The host load line must remain the text `[my-plugins/dsh-watcher] loaded` (`dshx.yml` marker).

## While editing

- Projection math lives in `src/insights/engine.mjs` and `src/observation/`. The panel lives in `src/client/`.
- Keep `lib/` built before publishing. `lib/types/` is a `tsc` output and is gitignored.
- A `TODO`, `FIXME`, `HACK`, or `XXX` must name an issue: `TODO(#12)`. `pnpm check:todos` enforces that.
- File length and function complexity are capped in `eslint.config.js`.
- `src/observation` does not import `client`, `hub`, or `insights`. `src/insights` and `src/hub` do not import `client`. `pnpm boundaries` enforces that.

## Current status

Current release is `v0.12.0` (DeepSeek Harness `0.3.0-rc.1`). No unreleased feature work is in progress.

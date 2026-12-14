import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'vitest'
import ts from 'typescript'
import vm from 'node:vm'
import { Context, Service } from '@deepseek-ai/cordis'

// Cordis 4.2 `const enum FiberState` is erased from the runtime build.
const FIBER_PENDING = 0
const FIBER_ACTIVE = 2

const reactStub = {
  useMemo: fn => fn(),
  useCallback: fn => fn,
  useRef: value => ({ current: value }),
  useState: value => [typeof value === 'function' ? value() : value, () => {}],
  useEffect: () => {},
  useLayoutEffect: () => {},
  useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
}

function jsx(type, props) {
  return { type, props }
}

const logCalls = []
const seenSnapshots = []

function loadModule(file, requireMap = {}) {
  const source = readFileSync(new URL(file, import.meta.url), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
  } }).outputText
  const exports = {}
  const requireFn = (name) => {
    if (name in requireMap) return requireMap[name]
    throw new Error(`session status inject test did not expect require(${name})`)
  }
  vm.runInNewContext(code, { exports, require: requireFn })
  return exports
}

const sidebar = loadModule('../src/client/SidebarTab.tsx', {
  react: reactStub,
  'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
  '../log.ts': { logDebug(message) { logCalls.push(String(message)) } },
  './Watcher.module.css': { sidebarHost: 'sidebarHost' },
  './history-loader.ts': { createCompleteHistoryLoader: () => () => Promise.resolve({}) },
  './Watcher.tsx': {
    WorkPicturePanel: () => null,
    useObservedPicture: (_sessionId, snapshot) => {
      seenSnapshots.push(snapshot)
      return { picture: {}, performanceByTurn: new Map() }
    },
  },
})

const client = loadModule('../src/client/index.tsx', {
  './SidebarTab.tsx': sidebar,
  './history-loader.ts': { createCompleteHistoryLoader: () => () => Promise.resolve({}) },
  './Watcher.tsx': { Watcher: () => null },
  './Insights.tsx': { InsightsSettings: () => null },
  './model-trace-definition.ts': {
    registerModelTraceDefinition(ctx) { ctx.uiConversation.events.register({}) },
  },
})

function observable(value) {
  return {
    getSnapshot: () => value,
    subscribe: () => () => {},
  }
}

class SlotsService extends Service {
  constructor(ctx) {
    super(ctx, 'slots')
    this.inject = () => {}
    this.register = () => {}
  }
}

class SessionsService extends Service {
  constructor(ctx, sessionId, face) {
    super(ctx, 'sessions')
    this.binding = (id) => (id === sessionId ? { session: face } : undefined)
  }
}

class ConversationService extends Service {
  constructor(ctx, sessionId, conversation) {
    super(ctx, 'uiConversation')
    this.events = { register() {} }
    this.binding = (id) => {
      if (id !== sessionId) throw new Error('binding is not current')
      return { snapshot: conversation }
    }
  }
}

/** DSH 0.3: `uiSession` has no sessionStatus property. The table is a sibling service. */
class SplitUiSession extends Service {
  constructor(ctx) {
    super(ctx, 'uiSession')
  }
}

class SplitSessionStatus extends Service {
  constructor(ctx, table) {
    super(ctx, 'uiSession.sessionStatus')
    this.getSnapshot = () => table
    this.subscribe = () => () => {}
  }
}

/** DSH 0.2: the table is a plain property. No `uiSession.sessionStatus` service exists. */
class LegacyUiSession extends Service {
  constructor(ctx, table) {
    super(ctx, 'uiSession')
    this.sessionStatus = observable(table)
  }
}

function sessionFace() {
  return {
    getSnapshot: () => ({ blank: false, running: false, hasMore: false, loadingOlder: false }),
    subscribe: () => () => {},
    loadOlder: async () => {},
    projections: { faceOf: () => undefined },
  }
}

function throwingHost() {
  return new Proxy({}, {
    get(_target, prop) {
      if (typeof prop === 'symbol') return undefined
      throw new Error(`cannot get property "${String(prop)}" without inject`)
    },
  })
}

function renderTab(descriptor, sessionId) {
  const element = descriptor.component({
    ctx: throwingHost(),
    scope: { sessionId },
    visible: true,
  })
  let rendered = element.type(element.props)
  if (rendered !== null && typeof rendered === 'object' && typeof rendered.type === 'function') {
    rendered = rendered.type(rendered.props)
  }
  return rendered
}

async function settle() {
  await new Promise(resolve => { globalThis.setImmediate(resolve) })
}

async function activate(mode) {
  const sessionId = 'session-1'
  const pending = { kind: 'approval' }
  const table = new Map([[sessionId, { pendingInteraction: pending }]])
  const chat = { legacy: { nodes: [{ seq: 1 }], turnTimings: [], runningCalls: [] } }
  const conversation = observable({ views: new Map([['chat', chat]]) })
  const registered = []
  const root = new Context()
  const host = await root.plugin({
    name: 'host-services',
    apply(ctx) {
      new SlotsService(ctx)
      new SessionsService(ctx, sessionId, sessionFace())
      new ConversationService(ctx, sessionId, conversation)
      if (mode === 'split') {
        new SplitUiSession(ctx)
        new SplitSessionStatus(ctx, table)
      } else {
        new LegacyUiSession(ctx, table)
      }
      ctx.provide('betterSidebar', {
        registerTab(descriptor) {
          registered.push(descriptor)
          return () => {}
        },
      })
    },
  })
  let pluginCtx
  const watcher = await root.plugin({
    name: client.name,
    inject: client.inject,
    apply(ctx) {
      pluginCtx = ctx
      client.apply(ctx)
    },
  })
  await settle()
  return { root, host, watcher, pluginCtx, registered, sessionId, pending, table }
}

test('dsh-watcher client keeps uiSession.sessionStatus off its required inject', () => {
  assert.equal(client.name, 'dsh-watcher-client')
  assert.deepEqual(Array.from(client.inject), ['slots', 'sessions', 'uiConversation', 'uiSession'])
  assert.equal(client.inject.includes('uiSession.sessionStatus'), false)
})

test('case A: a DSH 0.3 split uiSession.sessionStatus service is read with no inject error', async () => {
  const logCount = logCalls.length
  const seenCount = seenSnapshots.length
  const { root, host, watcher, pluginCtx, registered, sessionId, pending, table } = await activate('split')
  let dependentApplied = false
  const dependent = await root.plugin({
    name: 'requires-split-status',
    inject: ['uiSession.sessionStatus'],
    apply() { dependentApplied = true },
  })
  await settle()
  try {
    assert.equal(watcher.state, FIBER_ACTIVE, 'watcher client did not activate on the split host')
    assert.equal(dependentApplied, true, 'split service was not registered')
    assert.equal(dependent.state, FIBER_ACTIVE)
    assert.throws(
      () => pluginCtx.uiSession.sessionStatus,
      /cannot get property "uiSession\.sessionStatus" without inject/,
    )
    assert.equal(pluginCtx.get('uiSession.sessionStatus').getSnapshot(), table)
    assert.equal(registered.length, 1, 'sidebar tab was not registered')
    const rendered = renderTab(registered[0], sessionId)
    assert.equal(rendered.props['data-watcher-sidebar'], 'picture')
    assert.equal(seenSnapshots[seenCount].pending[0], pending)
    assert.deepEqual(logCalls.slice(logCount), [])
  } finally {
    await dependent.dispose()
    await watcher.dispose()
    await host.dispose()
    await root.fiber.dispose()
  }
})

test('case B: a DSH 0.2 uiSession.sessionStatus property is read and the client still activates', async () => {
  const logCount = logCalls.length
  const seenCount = seenSnapshots.length
  const { root, host, watcher, pluginCtx, registered, sessionId, pending, table } = await activate('legacy')
  let blockedApplied = false
  const blocked = await root.plugin({
    name: 'requires-split-status',
    inject: ['slots', 'sessions', 'uiConversation', 'uiSession', 'uiSession.sessionStatus'],
    apply() { blockedApplied = true },
  })
  await settle()
  try {
    assert.equal(watcher.state, FIBER_ACTIVE, 'watcher client did not activate on the legacy host')
    assert.equal(blockedApplied, false, 'a required uiSession.sessionStatus inject activated without the service')
    assert.equal(blocked.state, FIBER_PENDING)
    const direct = pluginCtx.uiSession.sessionStatus
    assert.equal(direct.getSnapshot(), table)
    assert.equal(pluginCtx.get('uiSession.sessionStatus'), undefined)
    assert.equal(registered.length, 1, 'sidebar tab was not registered')
    const rendered = renderTab(registered[0], sessionId)
    assert.equal(rendered.props['data-watcher-sidebar'], 'picture')
    assert.equal(seenSnapshots[seenCount].pending[0], pending)
    assert.deepEqual(logCalls.slice(logCount), [])
  } finally {
    await blocked.dispose()
    await watcher.dispose()
    await host.dispose()
    await root.fiber.dispose()
  }
})

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'vitest'
import vm from 'node:vm'
import ts from 'typescript'

test('Watcher waits for chat projection, then mounts its ready child', () => {
  const source = readFileSync(new URL('../src/client/Watcher.tsx', import.meta.url), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText
  const exports = {}
  const jsx = (type, props) => ({ type, props })
  const react = { useMemo: fn => fn(), useRef: () => ({ current: null }), useState: value => [value, () => {}] }
  vm.runInNewContext(code, { exports, require: name => {
    if (name === 'react') return react
    if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx }
    return new Proxy({}, { get: () => () => null })
  } })
  let views = new Map()
  const props = { sessionId: 'cold', useConversation: select => select({ views }),
    useSession: select => select({}), useSessionStatus: select => select(new Map()) }
  const cold = exports.Watcher(props)
  assert.equal(cold.type, 'div')
  assert.equal(cold.props['data-dsh-watcher'], 'header')
  const trigger = cold.props.children
  assert.equal(trigger.type, 'button')
  assert.equal(trigger.props.type, 'button')
  assert.equal(trigger.props['data-waiting'], '')
  assert.equal(trigger.props['aria-disabled'], 'true')
  assert.match(trigger.props.title, /正在等待会话记录/)
  assert.match(trigger.props['aria-label'], /正在等待会话记录/)
  assert.equal(typeof trigger.props.children.type, 'function')
  views = new Map([['chat', {}]])
  const ready = exports.Watcher(props)
  assert.equal(typeof ready.type, 'function')
  assert.equal(ready.props.sessionId, 'cold')
  assert.match(source, /pendingInteractionOf\(useSessionStatus, sessionId\)/)
  assert.equal(exports.pendingInteractionOf(undefined, 'cold'), undefined)
  assert.equal(exports.pendingInteractionOf('missing', 'cold'), undefined)
  const pending = { id: 'ask' }
  const table = new Map([['cold', { pendingInteraction: pending }]])
  assert.equal(exports.pendingInteractionOf(select => select(table), 'cold'), pending)
  assert.equal(exports.pendingInteractionOf(select => select(table), 'other'), undefined)
})

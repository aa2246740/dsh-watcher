import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { test } from 'vitest'

const tsxUrl = new URL('../src/client/TimingPanel.tsx', import.meta.url)
const cssUrl = new URL('../src/client/TimingPanel.module.css', import.meta.url)

const FRAGMENT = Symbol.for('react.fragment')

/** 在独立 vm 上下文中编译并挂载 TimingPanel，支持有状态 Hook 重渲染。 */
function mountTimingPanel(initialProps) {
  const source = readFileSync(tsxUrl, 'utf8')
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText

  const states = []
  let hookIndex = 0
  let idCounter = 0

  const jsx = (type, props) => ({ type, props: props ?? {} })
  const react = {
    useId: () => {
      const idx = hookIndex++
      if (states[idx] === undefined) states[idx] = `timing-test-id-${++idCounter}`
      return states[idx]
    },
    useState: initial => {
      const idx = hookIndex++
      if (!(idx in states)) {
        states[idx] = typeof initial === 'function' ? initial() : initial
      }
      const setState = next => {
        states[idx] = typeof next === 'function' ? next(states[idx]) : next
      }
      return [states[idx], setState]
    },
  }

  const cssProxy = new Proxy({}, {
    get: (_, prop) => {
      if (prop === '__esModule') return true
      if (prop === 'default') return cssProxy
      return String(prop)
    },
  })
  const exports = {}
  vm.runInNewContext(code, {
    exports,
    Intl,
    require: name => {
      if (name === 'react') return react
      if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: FRAGMENT }
      if (name.endsWith('.module.css')) return cssProxy
      return {}
    },
  })

  let currentProps = initialProps
  const render = (nextProps = currentProps) => {
    currentProps = nextProps
    hookIndex = 0
    return exports.TimingPanel(currentProps)
  }

  return { render }
}

/** 递归收集满足条件的虚拟节点。 */
function findAll(node, predicate, out = []) {
  if (node === null || node === undefined || typeof node === 'boolean') return out
  if (Array.isArray(node)) {
    for (const child of node) findAll(child, predicate, out)
    return out
  }
  if (typeof node === 'object') {
    if (predicate(node)) out.push(node)
    if (node.props && 'children' in node.props) {
      findAll(node.props.children, predicate, out)
    }
  }
  return out
}

/** 提取子树内所有纯文本内容。 */
function textOf(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (typeof node === 'object' && node.props && 'children' in node.props) {
    return textOf(node.props.children)
  }
  return ''
}

function makeStats(overrides = {}) {
  return {
    calls: 0,
    reported: 0,
    exactTotals: 0,
    tokens: 0,
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
    cacheReports: 0,
    reasoning: 0,
    reasoningReports: 0,
    modelMs: 0,
    timedCalls: 0,
    firstMs: 0,
    firstSamples: 0,
    reasoningMs: 0,
    tools: 0,
    toolErrors: 0,
    toolMs: 0,
    bashMs: 0,
    retries: 0,
    ...overrides,
  }
}

test('渲染 5 个独立对比行，按最大值比例计算条宽且无虚假总耗时与主观评语', () => {
  const stats = makeStats({
    firstMs: 1200,
    firstSamples: 3,
    reasoningMs: 3000,
    reasoning: 0,
    reasoningReports: 0,
    modelMs: 12000,
    calls: 4,
    timedCalls: 3,
    toolMs: 6000,
    bashMs: 4500,
    tools: 9,
    output: 2400,
  })
  const { render } = mountTimingPanel({ stats, scope: 'turn' })
  const tree = render()
  const fullText = textOf(tree)

  assert.equal(tree.props['aria-label'], '本轮耗时对比')
  assert.match(fullText, /各项耗时可并行重叠，不直接相加/)

  // 严禁出现虚假叠加总耗时（12000 + 6000 = 18.0 秒）或倒推正文耗时（12000 - 1200 - 3000 = 7.8 秒）与失真速率。
  assert.doesNotMatch(fullText, /18\.0 秒/)
  assert.doesNotMatch(fullText, /7\.8 秒/)
  assert.doesNotMatch(fullText, /Token\/秒|t\/s|占模型|占工具|主要耗时/)

  const buttons = findAll(tree, n => n.type === 'button')
  assert.equal(buttons.length, 5)
  for (const btn of buttons) {
    assert.equal(btn.props.type, 'button')
  }

  const rows = buttons.map(btn => {
    const label = textOf(findAll(btn, n => n.props?.className === 'rowLabel')[0])
    const value = textOf(findAll(btn, n => n.props?.className === 'rowValue')[0])
    const fill = findAll(btn, n => n.props?.className === 'barFill')[0]
    return { key: btn.props['data-metric'], label, value, width: fill?.props?.style?.width }
  })

  assert.deepEqual(rows, [
    { key: 'first', label: '首响应等待', value: '1.2 秒', width: '10%' },
    { key: 'reasoning', label: '可见推理', value: '3.0 秒', width: '25%' },
    { key: 'model', label: '模型总请求', value: '12.0 秒', width: '100%' },
    { key: 'bash', label: '终端 Bash', value: '4.5 秒', width: '37.5%' },
    { key: 'otherTools', label: '其他工具', value: '1.5 秒', width: '12.5%' },
  ])
})

test('点击、键盘聚焦与悬停均在行正下方展示准确口径明细，且 Bash 与其他工具不混用全量工具计数', () => {
  const stats = makeStats({
    firstMs: 2400,
    firstSamples: 3,
    reasoningMs: 3600,
    reasoning: 0,
    reasoningReports: 0,
    modelMs: 10000,
    calls: 5,
    timedCalls: 4,
    retries: 2,
    toolMs: 6000,
    bashMs: 4500,
    tools: 19,
    toolErrors: 4,
  })
  const { render } = mountTimingPanel({ stats, scope: 'session' })
  let tree = render()

  const detailText = root => textOf(findAll(root, n => n.props?.className === 'detailBox')[0])
  const buttonOf = (root, key) => findAll(root, n => n.type === 'button' && n.props['data-metric'] === key)[0]

  // 初始态标题旁无明细，行下方有默认提示。
  assert.equal(tree.props['aria-label'], '全会话耗时对比')
  assert.match(detailText(tree), /点击、聚焦或悬停任一行/)

  // 1. 点击「首响应等待」：样本数、均值与不可等同于思考耗时的口径说明。
  buttonOf(tree, 'first').props.onClick()
  tree = render()
  assert.equal(buttonOf(tree, 'first').props['aria-pressed'], true)
  assert.equal(buttonOf(tree, 'first').props['data-active'], '')
  assert.match(detailText(tree), /共 3 次采样，均值 800 ms/)
  assert.match(detailText(tree), /包含排队、网络、输入预填充及内部推理，不可等同于思考耗时/)

  // 2. 键盘聚焦「可见推理」（未上报）：明确说明推理 Token 未上报。
  buttonOf(tree, 'reasoning').props.onFocus()
  tree = render()
  assert.match(detailText(tree), /推理 Token 未上报/)

  // 厂商上报推理 Token 时显示精确数值。
  tree = render({ stats: makeStats({ ...stats, reasoningReports: 2, reasoning: 1280 }), scope: 'session' })
  assert.match(detailText(tree), /厂商上报推理 1,280 Token/)
  assert.doesNotMatch(detailText(tree), /未上报/)

  // 3. 悬停「模型总请求」：展示调用数、计时次数与重试次数。
  buttonOf(tree, 'model').props.onMouseEnter()
  tree = render({ stats, scope: 'session' })
  assert.match(detailText(tree), /共 5 次调用，计时 4 次，含 2 次重试/)
  buttonOf(tree, 'model').props.onMouseLeave()

  // 4. 点击「终端 Bash」：严禁将 stats.tools (19) 或 stats.toolErrors (4) 冒充 Bash 次数或退出码。
  buttonOf(tree, 'reasoning').props.onBlur()
  buttonOf(tree, 'bash').props.onClick()
  tree = render({ stats, scope: 'session' })
  const bashDetail = detailText(tree)
  assert.match(bashDetail, /终端命令累计耗时/)
  assert.match(bashDetail, /并行工具调用之间可重叠/)
  assert.doesNotMatch(bashDetail, /19|非零退出码|4 次/)

  // 5. 点击「其他工具」：严禁拿含 Bash 的 toolMs / tools (316 ms) 或 19 冒充其他工具均值与次数。
  buttonOf(tree, 'otherTools').props.onClick()
  tree = render({ stats, scope: 'session' })
  const otherDetail = detailText(tree)
  assert.match(otherDetail, /非 Bash 工具累计耗时/)
  assert.doesNotMatch(otherDetail, /316|19|ms \/ 次/)

  // 再次点击当前锁定项可取消锁定。
  buttonOf(tree, 'otherTools').props.onClick()
  tree = render({ stats, scope: 'session' })
  assert.equal(buttonOf(tree, 'otherTools').props['aria-pressed'], false)
  assert.match(detailText(tree), /点击、聚焦或悬停任一行/)
})

test('底栏客观区分工具报错与重试，0 报错有重试时不吞重试', () => {
  const cases = [
    { toolErrors: 0, retries: 0, expectedText: '0 报错 · 0 重试', expectedTone: 'ok' },
    { toolErrors: 0, retries: 3, expectedText: '0 报错 · 3 次重试', expectedTone: 'warn' },
    { toolErrors: 2, retries: 0, expectedText: '2 次工具报错 · 0 重试', expectedTone: 'error' },
    { toolErrors: 2, retries: 1, expectedText: '2 次工具报错 · 1 次重试', expectedTone: 'error' },
  ]

  for (const item of cases) {
    const { render } = mountTimingPanel({
      stats: makeStats({ modelMs: 1000, calls: 1, timedCalls: 1, toolErrors: item.toolErrors, retries: item.retries }),
      scope: 'turn',
    })
    const tree = render()
    const statusNode = findAll(tree, n => n.props && 'data-status' in n.props)[0]
    assert.ok(statusNode)
    assert.equal(textOf(statusNode), item.expectedText)
    assert.equal(statusNode.props['data-status'], item.expectedTone)
    assert.doesNotMatch(textOf(tree), /稳定|网络重试排队/)
  }
})

test('全零耗时显示简洁空态并保留状态行，缺省或越界 bashMs 不产生负数或 NaN', () => {
  const emptyMount = mountTimingPanel({
    stats: makeStats({ retries: 2 }),
    scope: 'turn',
  })
  const emptyTree = emptyMount.render()
  assert.equal(findAll(emptyTree, n => n.type === 'button').length, 0)
  assert.match(textOf(emptyTree), /暂无耗时记录/)
  assert.match(textOf(emptyTree), /0 报错 · 2 次重试/)

  // bashMs 缺失时其他工具完整承接 toolMs；bashMs > toolMs 时其他工具归零被过滤。
  const missingBash = mountTimingPanel({
    stats: makeStats({ toolMs: 2500, bashMs: undefined }),
    scope: 'turn',
  }).render()
  const missingRows = findAll(missingBash, n => n.type === 'button').map(b => b.props['data-metric'])
  assert.deepEqual(missingRows, ['otherTools'])
  assert.match(textOf(missingBash), /2\.5 秒/)
  assert.doesNotMatch(textOf(missingBash), /NaN|-/)

  const overBash = mountTimingPanel({
    stats: makeStats({ toolMs: 1000, bashMs: 3000 }),
    scope: 'turn',
  }).render()
  const overRows = findAll(overBash, n => n.type === 'button').map(b => b.props['data-metric'])
  assert.deepEqual(overRows, ['bash'])
  assert.doesNotMatch(textOf(overBash), /NaN|-/)

  // 耗时格式化边界：59960 ms 归整为 1 分 0 秒（不显示 60.0 秒），小时级清晰显示。
  const boundaryTree = mountTimingPanel({
    stats: makeStats({ firstMs: 59960, modelMs: 3900000, calls: 1, timedCalls: 1 }),
    scope: 'session',
  }).render()
  assert.match(textOf(boundaryTree), /1 分 0 秒/)
  assert.match(textOf(boundaryTree), /1 小时 5 分/)
  assert.doesNotMatch(textOf(boundaryTree), /60\.0 秒/)
})

test('源码与样式严格遵守 DESIGN.md 2026-09-09 契约', () => {
  const tsx = readFileSync(tsxUrl, 'utf8')
  const css = readFileSync(cssUrl, 'utf8')

  // 禁止旧版堆叠、主观评语、暗色硬编码浮层与旧五色变量。
  for (const banned of [
    /极度敏捷/,
    /推导节奏健康/,
    /本地开销极小/,
    /云端排队/,
    /网络重试排队/,
    /毫秒级极速执行/,
    /tokensPerSecond/,
    /combinedMs/,
    /modelTotalMs \+ toolTotalMs/,
    /modelTotalMs - ttftMs - thinkMs/,
    /#0f172a/i,
    /--c-ttft|--c-think|--c-output|--c-bash|--c-file/,
    /popover/,
    /[！]/,
    /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u,
  ]) {
    assert.doesNotMatch(tsx, banned, `TimingPanel.tsx 不应包含 ${banned}`)
    assert.doesNotMatch(css, banned, `TimingPanel.module.css 不应包含 ${banned}`)
  }

  // 配色锁定、固定 8px 柱高、固定明细高度防跳动、无障碍点击高度与焦点样式契约。
  assert.match(css, /background:\s*#4d6bfe/)
  assert.match(css, /background:\s*#304fc4/)
  assert.match(css, /background:\s*#e9edf5/)
  assert.match(css, /height:\s*8px/)
  assert.match(css, /height:\s*48px/)
  assert.match(css, /min-height:\s*28px/)
  assert.match(css, /:focus-visible/)
  assert.match(css, /prefers-reduced-motion:\s*reduce/)
})

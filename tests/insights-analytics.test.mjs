import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'vitest'
import { initialState, reduceEvent, viewOf } from '../src/insights/engine.mjs'
import { defaultPricing, mergePricing } from '../src/insights/pricing.mjs'
import {
  calcCacheHitPct,
  computeInsightsAnalytics,
  modelRouteKey,
  sessionDisplayTitle,
  sortModelRows,
  sortSessionRows,
  summarizeReliability,
} from '../src/client/insights-analytics.ts'

const DAY_MS = 24 * 60 * 60 * 1000
const MILLION = 1_000_000
const PRICING = mergePricing(defaultPricing(), null)
const NOW = new Date(2026, 9, 20, 14, 30, 0).getTime()

function makeModel(overrides = {}) {
  const input = overrides.input ?? 0
  const output = overrides.output ?? 0
  const cacheRead = overrides.cacheRead ?? 0
  const cacheWrite = overrides.cacheWrite ?? 0
  const tokens = overrides.tokens ?? (input + output + cacheRead + cacheWrite)
  return {
    provider: 'deepseek',
    model: 'deepseek-flash',
    calls: 1,
    reported: 1,
    exactTotals: 1,
    tokens,
    input,
    output,
    cacheRead,
    cacheWrite,
    cacheReports: 1,
    reasoning: 0,
    reasoningReports: 0,
    modelMs: 1000,
    timedCalls: 1,
    firstMs: 500,
    firstSamples: 1,
    reasoningMs: 0,
    tools: 0,
    toolErrors: 0,
    toolMs: 0,
    bashMs: 0,
    retries: 0,
    ...overrides,
  }
}

function makeView(sessionId, { models = [], days = [], turns = [], totals = {}, prompts = 1, cwd = '/workspace/app' } = {}) {
  const sum = key => models.reduce((acc, m) => acc + (m[key] ?? 0), 0)
  return {
    version: 5,
    sessionId,
    seq: 10,
    updatedAt: NOW,
    cwd,
    prompts,
    models,
    days,
    turns,
    toolStats: [],
    skillStats: [],
    findings: [],
    totals: {
      calls: sum('calls'),
      reported: sum('reported'),
      exactTotals: sum('exactTotals'),
      tokens: sum('tokens'),
      input: sum('input'),
      output: sum('output'),
      cacheRead: sum('cacheRead'),
      cacheWrite: sum('cacheWrite'),
      cacheReports: sum('cacheReports'),
      reasoning: sum('reasoning'),
      reasoningReports: sum('reasoningReports'),
      modelMs: sum('modelMs'),
      timedCalls: sum('timedCalls'),
      firstMs: sum('firstMs'),
      firstSamples: sum('firstSamples'),
      reasoningMs: sum('reasoningMs'),
      tools: 0,
      toolErrors: 0,
      toolMs: 0,
      bashMs: 0,
      retries: 0,
      ...totals,
    },
  }
}

test('时间窗口 Hero、日图与模型费用按 days 结算桶严格裁切且避免浮点误判 partial', () => {
  const tenDaysAgo = NOW - 10 * DAY_MS
  // 跨天会话：10 天前 200k，今天 100k（1/3 比例检验浮点舍入不误触 partial）
  const crossDay = makeView('sess-cross', {
    models: [
      makeModel({
        provider: 'deepseek',
        model: 'deepseek-flash',
        calls: 3,
        input: 100_000,
        output: 200_000,
        cacheRead: 0,
        cacheWrite: 0,
        tokens: 300_000,
        firstMs: 3000,
        firstSamples: 3,
      }),
    ],
    days: [
      { start: tenDaysAgo, tokens: 200_000, models: [{ provider: 'deepseek', model: 'deepseek-flash', tokens: 200_000 }] },
      { start: NOW, tokens: 100_000, models: [{ provider: 'deepseek', model: 'deepseek-flash', tokens: 100_000 }] },
    ],
  })

  // 仅 10 天前有消耗但今天被重新打开刷新 updatedAt 的老会话：不应进入今天或近 7 天
  const staleReopened = makeView('sess-stale', {
    models: [
      makeModel({
        provider: 'openai',
        model: 'gpt-5',
        input: 500_000,
        output: 0,
        tokens: 500_000,
      }),
    ],
    days: [
      { start: tenDaysAgo, tokens: 500_000, models: [{ provider: 'openai', model: 'gpt-5', tokens: 500_000 }] },
    ],
  })

  const snapshot = {
    total: 2,
    selected: 2,
    rows: [
      { sessionId: 'sess-cross', updatedAt: NOW, cwd: '/workspace/app', value: crossDay },
      { sessionId: 'sess-stale', updatedAt: NOW, cwd: '/workspace/app', value: staleReopened },
    ],
  }

  const today = computeInsightsAnalytics(snapshot, '1', PRICING, NOW)
  assert.equal(today.validCount, 1)
  assert.equal(today.totalTokens, 100_000)
  const daySum = today.daySeries.reduce((s, d) => s + d.total, 0)
  assert.equal(daySum, today.totalTokens)
  // 1/3 缩放旧桶：input=33333.333... * 0.15/1M + output=66666.666... * 0.6/1M = 0.045 USD，并显式标近似且不伪造缓存
  assert.equal(today.estimatedCost.status, 'priced')
  assert.equal(today.estimatedCost.unknown, false)
  assert.equal(today.estimatedCost.approximate, true)
  assert.ok(Math.abs((today.estimatedCost.usd ?? 0) - 0.045) < 1e-9)
  assert.equal(today.cacheHitPct, null)
  assert.equal(today.modelRows.length, 1)
  assert.equal(today.modelRows[0].tokens, 100_000)
  assert.equal(today.modelRows[0].avgFirstMs, 1000)
  assert.equal(today.modelRows[0].cacheHitPct, null)
  assert.equal(today.scopedSessions[0].cacheHitPct, null)

  // 近 30 天两个会话都应计入，总 Token = 800_000，日图总和等于 Hero 总和
  const month = computeInsightsAnalytics(snapshot, '30', PRICING, NOW)
  assert.equal(month.validCount, 2)
  assert.equal(month.totalTokens, 800_000)
  assert.equal(month.daySeries.reduce((s, d) => s + d.total, 0), 800_000)
})

test('无 days 桶的旧版 v1 会话按 turns 或 updatedAt 回退裁切', () => {
  const twoDaysAgo = NOW - 2 * DAY_MS
  const twentyDaysAgo = NOW - 20 * DAY_MS

  const v1WithTurns = makeView('v1-turns', {
    models: [makeModel({ input: 400_000, output: 0, tokens: 400_000 })],
    days: [],
    turns: [
      { n: 1, start: twentyDaysAgo, end: twentyDaysAgo + 1000, tokens: 300_000, tools: 1, calls: 1 },
      { n: 2, start: twoDaysAgo, end: twoDaysAgo + 1000, tokens: 100_000, tools: 2, calls: 1 },
    ],
  })
  delete v1WithTurns.days

  const v1UpdatedOnly = makeView('v1-updated', {
    models: [makeModel({ input: 50_000, output: 0, tokens: 50_000 })],
    days: [],
    turns: [],
  })
  delete v1UpdatedOnly.days

  const snapshot = {
    total: 2,
    selected: 2,
    rows: [
      { sessionId: 'v1-turns', updatedAt: twoDaysAgo, value: v1WithTurns },
      { sessionId: 'v1-updated', updatedAt: NOW, value: v1UpdatedOnly },
    ],
  }

  const week = computeInsightsAnalytics(snapshot, '7', PRICING, NOW)
  assert.equal(week.validCount, 2)
  assert.equal(week.totalTokens, 150_000)
  assert.equal(week.daySeries.reduce((s, d) => s + d.total, 0), 150_000)

  const today = computeInsightsAnalytics(snapshot, '1', PRICING, NOW)
  assert.equal(today.validCount, 1)
  assert.equal(today.totalTokens, 50_000)
})

test('26 周热力图统一读 days 桶且不受顶部时间范围切换影响', () => {
  const twentyDaysAgo = NOW - 20 * DAY_MS
  // turns 刻意为空，验证热力图优先读 days 桶而不是漏掉历史日
  const view = makeView('sess-heat', {
    models: [makeModel({ input: 300_000, output: 0, tokens: 300_000 })],
    days: [
      { start: twentyDaysAgo, tokens: 220_000, models: [{ provider: 'deepseek', model: 'deepseek-flash', tokens: 220_000 }] },
      { start: NOW, tokens: 80_000, models: [{ provider: 'deepseek', model: 'deepseek-flash', tokens: 80_000 }] },
    ],
    turns: [],
  })

  const snapshot = {
    total: 1,
    selected: 1,
    rows: [{ sessionId: 'sess-heat', updatedAt: NOW, value: view }],
  }

  const today = computeInsightsAnalytics(snapshot, '1', PRICING, NOW)
  // 顶部窗口为今天：Hero 只有 80k，但 26 周热力图仍完整保留两天共 300k
  assert.equal(today.totalTokens, 80_000)
  assert.equal(today.heatmapStats.activeDays, 2)
  assert.equal(today.heatmapStats.totalHeatmapTokens, 300_000)
  assert.equal(today.heatmapStats.maxHeatmapDayTokens, 220_000)
  assert.equal(today.heatmapWeeks.length, 26)
  const todayCell = today.heatmapWeeks.flatMap(w => w.days).find(d => d.isToday)
  assert.equal(todayCell?.tokens, 80_000)
})

test('模型支出份额图按美元费用排序并标注未标价模型，同时保留 Token 视图', () => {
  const view = makeView('sess-mix', {
    models: [
      // 便宜但 Token 最多：10M input * $0.15 = $1.50
      makeModel({ provider: 'deepseek', model: 'deepseek-flash', input: 10 * MILLION, tokens: 10 * MILLION }),
      // 昂贵但 Token 较少：1M input * $5.00 = $5.00
      makeModel({ provider: 'anthropic', model: 'claude-opus-5', input: 1 * MILLION, tokens: 1 * MILLION }),
      // 未标价本地模型：5M input -> unknown
      makeModel({ provider: 'local', model: 'unpriced-gguf', input: 5 * MILLION, tokens: 5 * MILLION }),
    ],
    days: [
      {
        start: NOW,
        tokens: 16 * MILLION,
        models: [
          { provider: 'deepseek', model: 'deepseek-flash', tokens: 10 * MILLION },
          { provider: 'anthropic', model: 'claude-opus-5', tokens: 1 * MILLION },
          { provider: 'local', model: 'unpriced-gguf', tokens: 5 * MILLION },
        ],
      },
    ],
  })

  const analytics = computeInsightsAnalytics(
    { total: 1, selected: 1, rows: [{ sessionId: 'sess-mix', updatedAt: NOW, value: view }] },
    '7',
    PRICING,
    NOW,
  )

  assert.equal(analytics.costDonut.hasUnpriced, true)
  assert.equal(analytics.costDonut.unpricedCount, 1)
  assert.deepEqual(
    analytics.costDonut.segments.map(s => s.model),
    ['anthropic/claude-opus-5', 'deepseek/deepseek-flash'],
  )
  assert.ok(Math.abs(analytics.costDonut.total - 6.5) < 1e-9)

  assert.deepEqual(
    analytics.tokenDonut.segments.map(s => s.model),
    ['deepseek/deepseek-flash', 'local/unpriced-gguf', 'anthropic/claude-opus-5'],
  )
})

test('缓存未上报（cacheReports === 0）返回 null，严禁伪造为 0%', () => {
  assert.equal(calcCacheHitPct(5000, 0, 0), null)
  assert.equal(calcCacheHitPct(2500, 7500, 1), 75)

  const unreportedView = makeView('sess-nocache', {
    models: [
      makeModel({
        provider: 'p',
        model: 'deepseek-flash',
        input: 10_000,
        output: 2_000,
        cacheRead: 0,
        cacheWrite: 0,
        cacheReports: 0,
      }),
    ],
    days: [{ start: NOW, tokens: 12_000, models: [{ provider: 'p', model: 'deepseek-flash', tokens: 12_000 }] }],
  })

  const res = computeInsightsAnalytics(
    { total: 1, selected: 1, rows: [{ sessionId: 'sess-nocache', updatedAt: NOW, value: unreportedView }] },
    '7',
    PRICING,
    NOW,
  )
  assert.equal(res.cacheHitPct, null)
  assert.equal(res.modelRows[0].cacheHitPct, null)
  assert.equal(res.scopedSessions[0].cacheHitPct, null)
})

test('可靠度绝不吞重试：0 报错但有重试时为 warn 态', () => {
  assert.deepEqual(summarizeReliability(0, 0), {
    status: 'ok',
    label: '0 次工具报错 · 0 次重试',
    totalErrors: 0,
    totalRetries: 0,
  })
  assert.deepEqual(summarizeReliability(0, 3), {
    status: 'warn',
    label: '0 次工具报错 · 3 次重试',
    totalErrors: 0,
    totalRetries: 3,
  })
  assert.deepEqual(summarizeReliability(2, 1), {
    status: 'error',
    label: '2 次工具报错 · 1 次重试',
    totalErrors: 2,
    totalRetries: 1,
  })

  const retryOnlyView = makeView('sess-retry', {
    models: [makeModel({ input: 1000, tokens: 1000 })],
    days: [{ start: NOW, tokens: 1000, models: [{ provider: 'deepseek', model: 'deepseek-flash', tokens: 1000 }] }],
    totals: { toolErrors: 0, retries: 4, toolMs: 5000, bashMs: 3000, tools: 2 },
  })
  const analytics = computeInsightsAnalytics(
    { total: 1, selected: 1, rows: [{ sessionId: 'sess-retry', updatedAt: NOW, value: retryOnlyView }] },
    '7',
    PRICING,
    NOW,
  )
  assert.equal(analytics.reliability.status, 'warn')
  assert.equal(analytics.reliability.label, '0 次工具报错 · 4 次重试')
  assert.equal(analytics.totalBashMs, 3000)
  assert.equal(analytics.totalFileMs, 2000)
  assert.equal(analytics.errorSessions.length, 1)
})

test('扫描总量超过 300 条上限时生成精确截断提示', () => {
  const truncated = computeInsightsAnalytics({ total: 412, selected: 300, rows: [] }, '7', PRICING, NOW)
  assert.equal(truncated.truncationNotice, '当前共 412 个会话，本页汇总最近 300 个')

  const complete = computeInsightsAnalytics({ total: 18, selected: 18, rows: [] }, '7', PRICING, NOW)
  assert.equal(complete.truncationNotice, null)
})

test('模型对比表排序：缺失值在升序和降序下均固定排末尾，模型名使用 Intl.Collator', () => {
  const rows = [
    {
      key: modelRouteKey('openai', 'gpt-10'),
      model: 'openai/gpt-10',
      provider: 'openai',
      pricingModel: 'gpt-10',
      calls: 2,
      tokens: 200,
      input: 200,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      cacheReports: 0,
      reasoning: 0,
      reasoningReports: 0,
      modelMs: 100,
      firstMs: 0,
      firstSamples: 0,
      cost: { status: 'unknown', usd: null, unknown: true, totalTokens: 200 },
      costUsd: null,
      costSharePct: null,
      avgFirstMs: null,
      cacheHitPct: null,
      reasoningPct: null,
    },
    {
      key: modelRouteKey('openai', 'gpt-2'),
      model: 'openai/gpt-2',
      provider: 'openai',
      pricingModel: 'gpt-2',
      calls: 5,
      tokens: 100,
      input: 100,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      cacheReports: 1,
      reasoning: 20,
      reasoningReports: 1,
      modelMs: 200,
      firstMs: 1200,
      firstSamples: 2,
      cost: { status: 'priced', usd: 0.2, unknown: false, totalTokens: 100 },
      costUsd: 0.2,
      costSharePct: 20,
      avgFirstMs: 600,
      cacheHitPct: 40,
      reasoningPct: 20,
    },
    {
      key: modelRouteKey('anthropic', 'claude-opus-5'),
      model: 'anthropic/claude-opus-5',
      provider: 'anthropic',
      pricingModel: 'claude-opus-5',
      calls: 1,
      tokens: 50,
      input: 50,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      cacheReports: 1,
      reasoning: 40,
      reasoningReports: 1,
      modelMs: 300,
      firstMs: 1500,
      firstSamples: 1,
      cost: { status: 'priced', usd: 0.8, unknown: false, totalTokens: 50 },
      costUsd: 0.8,
      costSharePct: 80,
      avgFirstMs: 1500,
      cacheHitPct: 80,
      reasoningPct: 80,
    },
  ]

  // 费用升序与降序下，未标价 gpt-10 均固定排末尾
  assert.deepEqual(
    sortModelRows(rows, 'cost', 'desc').map(r => r.model),
    ['anthropic/claude-opus-5', 'openai/gpt-2', 'openai/gpt-10'],
  )
  assert.deepEqual(
    sortModelRows(rows, 'cost', 'asc').map(r => r.model),
    ['openai/gpt-2', 'anthropic/claude-opus-5', 'openai/gpt-10'],
  )
  // 缓存未上报与无采样在升序/降序下同样排末尾
  assert.equal(sortModelRows(rows, 'cacheHitPct', 'asc').at(-1)?.model, 'openai/gpt-10')
  assert.equal(sortModelRows(rows, 'avgFirstMs', 'asc').at(-1)?.model, 'openai/gpt-10')
  // Intl.Collator numeric: gpt-2 排在 gpt-10 之前
  assert.deepEqual(
    sortModelRows(rows, 'model', 'asc').map(r => r.model),
    ['anthropic/claude-opus-5', 'openai/gpt-2', 'openai/gpt-10'],
  )
})

test('重点对话账单：标题优先展示与按费用/Token/耗时/故障数排序', () => {
  assert.deepEqual(
    sessionDisplayTitle({ sessionId: 'session_1234567890abcdef', title: '修复支付回调', value: null }),
    { title: '修复支付回调', shortId: 'sessio…def' },
  )
  assert.deepEqual(
    sessionDisplayTitle({ sessionId: 'short-id', title: '   ', value: null }),
    { title: null, shortId: 'short-id' },
  )

  const makeScoped = (id, overrides) => ({
    row: { sessionId: id, value: null },
    sessionId: id,
    title: null,
    shortId: id,
    cwd: null,
    primaryModel: 'p/m',
    windowTokens: 0,
    windowCost: { status: 'zero', usd: 0, unknown: false, totalTokens: 0 },
    windowCostUsd: 0,
    modelMs: 0,
    toolMs: 0,
    totalMs: 0,
    tools: 0,
    toolErrors: 0,
    retries: 0,
    firstMs: 0,
    firstSamples: 0,
    cacheHitPct: null,
    ...overrides,
  })

  const list = [
    makeScoped('s-unknown', { windowTokens: 5000, windowCostUsd: null, totalMs: 1000, toolErrors: 0, retries: 1 }),
    makeScoped('s-cheap', { windowTokens: 9000, windowCostUsd: 0.1, totalMs: 9000, toolErrors: 2, retries: 0 }),
    makeScoped('s-pricey', { windowTokens: 2000, windowCostUsd: 3.5, totalMs: 3000, toolErrors: 0, retries: 0 }),
  ]

  assert.deepEqual(sortSessionRows(list, 'cost').map(s => s.sessionId), ['s-pricey', 's-cheap', 's-unknown'])
  assert.deepEqual(sortSessionRows(list, 'tokens').map(s => s.sessionId), ['s-cheap', 's-unknown', 's-pricey'])
  assert.deepEqual(sortSessionRows(list, 'time').map(s => s.sessionId), ['s-cheap', 's-pricey', 's-unknown'])
  assert.deepEqual(sortSessionRows(list, 'errors').map(s => s.sessionId), ['s-cheap', 's-unknown', 's-pricey'])
})

test('Insights.tsx 静态契约：HUD 瘦身、客观告警、现代无障碍 Tabs/Table 与零拉扁 SVG', () => {
  const source = readFileSync(new URL('../src/client/Insights.tsx', import.meta.url), 'utf8')
  const pricingSource = readFileSync(new URL('../src/client/PricingEditor.tsx', import.meta.url), 'utf8')

  // HUD 瘦身与告警纠偏
  assert.doesNotMatch(source, /上下文\s*<strong>/)
  assert.match(source, /dsh-watcher:hud-expanded/)
  assert.match(source, /等待模型输出/)
  assert.match(source, /可见推理较长/)
  assert.doesNotMatch(source, /网络停顿/)
  assert.doesNotMatch(source, /思考超时/)

  // 现代无障碍 Tabs 与排序 Table
  assert.doesNotMatch(source, /aria-controls=/)
  assert.match(source, /role="tablist"/)
  assert.match(source, /role="tabpanel"/)
  assert.match(source, /aria-sort=/)
  assert.match(source, /'aria-description':\s*'可点击排序'/)
  assert.doesNotMatch(source, /<table[^>]*aria-live/)

  // 折线图修复
  assert.doesNotMatch(source, /preserveAspectRatio="none"/)
  assert.match(source, /viewBox="0 0 560 180"/)
  assert.match(source, /preserveAspectRatio="xMidYMid meet"/)

  // 已移除极客风云榜与星期活跃
  assert.doesNotMatch(source, /极致打字机|最慢树懒|深度沉思狂|星期活跃|100% 顺畅/)

  // 统一传 'zh' 且不使用双语 disclaimer，Watcher 不留闲置 hideInsights 参数
  const watcherSource = readFileSync(new URL('../src/client/Watcher.tsx', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /detectLocale/)
  assert.doesNotMatch(source, /estimateDisclaimer/)
  assert.doesNotMatch(watcherSource, /hideInsights/)
  assert.match(source, /costCopy\('zh'\)/)

  // 价格表编辑器事件派发
  assert.match(pricingSource, /persistPricingEditor/)
  assert.match(pricingSource, /clearPricingEditor/)
  assert.match(pricingSource, /watcher-pricing-settings/)

  // 零 emoji 与零中文感叹号约束
  assert.equal(/\p{Extended_Pictographic}/u.test(source), false)
  assert.equal(/\p{Extended_Pictographic}/u.test(pricingSource), false)
  assert.equal(source.includes('！'), false)
  assert.equal(pricingSource.includes('！'), false)
})

test('真实 reduceEvent v5 跨日结算桶：今日费用与缓存绝不混入昨日用量', () => {
  const yesterday = NOW - DAY_MS
  const ev = (type, seq, time, data = {}) => ({ type, seq, time, data })
  const events = [
    ev('request/header', 0, yesterday - 10, { header: { config: { provider: 'openai', model: 'gpt-5' } } }),
    ev('turn/start', 1, yesterday - 5, { turn: 1 }),
    ev('step/start', 2, yesterday - 4, { turn: 1, step: 1 }),
    // 昨日：仅读缓存 100 万 Token，厂商已上报缓存
    ev('assistant/message', 3, yesterday, {
      turn: 1,
      step: 1,
      usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: MILLION, totalTokens: MILLION },
      message: { source: { kind: 'model', provider: 'openai', model: 'gpt-5' }, role: 'assistant', content: [] },
    }),
    ev('turn/end', 4, yesterday + 1, { turn: 1 }),
    ev('turn/start', 5, NOW - 5, { turn: 2 }),
    ev('step/start', 6, NOW - 4, { turn: 2, step: 1 }),
    // 今日：仅输出 100 万 Token，且厂商未上报缓存
    ev('assistant/message', 7, NOW, {
      turn: 2,
      step: 1,
      usage: { inputTokens: 0, outputTokens: MILLION, totalTokens: MILLION },
      message: { source: { kind: 'model', provider: 'openai', model: 'gpt-5' }, role: 'assistant', content: [] },
    }),
    ev('turn/end', 8, NOW + 1, { turn: 2 }),
  ]
  const state = events.reduce(reduceEvent, initialState({ id: 'sess-real-v5', cwd: '/w' }))
  const view = viewOf(state)
  const customPricing = mergePricing(defaultPricing(), {
    models: { 'gpt-5': { input: 2, output: 9, cache: 0.25 } },
  })
  const today = computeInsightsAnalytics(
    { total: 1, selected: 1, rows: [{ sessionId: 'sess-real-v5', updatedAt: NOW, cwd: '/w', value: view }] },
    '1',
    customPricing,
    NOW,
  )
  assert.equal(today.totalTokens, MILLION)
  assert.equal(today.estimatedCost.status, 'priced')
  assert.equal(today.estimatedCost.approximate, false)
  assert.ok(Math.abs((today.estimatedCost.usd ?? 0) - 9) < 1e-9)
  assert.equal(today.cacheHitPct, null)
  assert.equal(today.modelRows[0].cacheHitPct, null)
  assert.equal(today.scopedSessions[0].cacheHitPct, null)
  assert.ok(Math.abs((today.scopedSessions[0].windowCostUsd ?? 0) - 9) < 1e-9)
})

test('会话表缓存与主模型复用窗口账本，不混入窗口外模型', () => {
  const yesterday = NOW - DAY_MS
  const view = makeView('sess-two-models', {
    models: [
      makeModel({ provider: 'anthropic', model: 'claude-opus-5', input: 100_000, cacheRead: 900_000, cacheReports: 1, tokens: MILLION }),
      makeModel({ provider: 'deepseek', model: 'deepseek-flash', input: 50_000, output: 50_000, cacheRead: 0, cacheReports: 0, tokens: 100_000 }),
    ],
    days: [
      {
        start: yesterday,
        tokens: MILLION,
        models: [{ provider: 'anthropic', model: 'claude-opus-5', tokens: MILLION, calls: 1, input: 100_000, output: 0, cacheRead: 900_000, cacheWrite: 0, cacheReports: 1 }],
      },
      {
        start: NOW,
        tokens: 100_000,
        models: [{ provider: 'deepseek', model: 'deepseek-flash', tokens: 100_000, calls: 1, input: 50_000, output: 50_000, cacheRead: 0, cacheWrite: 0, cacheReports: 0 }],
      },
    ],
  })
  const today = computeInsightsAnalytics(
    { total: 1, selected: 1, rows: [{ sessionId: 'sess-two-models', updatedAt: NOW, value: view }] },
    '1',
    PRICING,
    NOW,
  )
  assert.equal(today.cacheHitPct, null)
  assert.equal(today.modelRows[0].cacheHitPct, null)
  assert.equal(today.scopedSessions[0].cacheHitPct, null)
  assert.equal(today.scopedSessions[0].primaryModel, 'deepseek/deepseek-flash')
})

test('旧缓存未归属余量与全部范围超过 365 天时的覆盖披露保持一致', () => {
  const v1 = makeView('v1-rem', {
    models: [makeModel({ provider: 'deepseek', model: 'deepseek-flash', input: 100, tokens: 100 })],
    days: [],
    turns: [],
    totals: { tokens: 500, input: 100 },
  })
  delete v1.days
  const resV1 = computeInsightsAnalytics(
    { total: 1, selected: 1, rows: [{ sessionId: 'v1-rem', updatedAt: NOW, value: v1 }] },
    '7',
    PRICING,
    NOW,
  )
  assert.equal(resV1.totalTokens, 500)
  assert.equal(resV1.daySeries.reduce((s, d) => s + d.total, 0), 500)
  assert.equal(resV1.tokenDonut.total, 500)
  assert.equal(resV1.heatmapStats.totalHeatmapTokens, 500)
  assert.equal(resV1.modelRows.reduce((s, m) => s + m.tokens, 0), 500)

  const longAgo = NOW - 400 * DAY_MS
  const longView = makeView('sess-400d', {
    models: [makeModel({ provider: 'deepseek', model: 'deepseek-flash', input: 200, tokens: 200 })],
    days: [
      { start: longAgo, tokens: 100, models: [{ provider: 'deepseek', model: 'deepseek-flash', tokens: 100, calls: 1, input: 100, output: 0, cacheRead: 0, cacheWrite: 0, cacheReports: 0 }] },
      { start: NOW, tokens: 100, models: [{ provider: 'deepseek', model: 'deepseek-flash', tokens: 100, calls: 1, input: 100, output: 0, cacheRead: 0, cacheWrite: 0, cacheReports: 0 }] },
    ],
  })
  const allRes = computeInsightsAnalytics(
    { total: 1, selected: 1, rows: [{ sessionId: 'sess-400d', updatedAt: NOW, value: longView }] },
    'all',
    PRICING,
    NOW,
  )
  assert.equal(allRes.totalTokens, 200)
  assert.equal(allRes.daySeries.reduce((s, d) => s + d.total, 0), 100)
  assert.equal(allRes.chartCoverage.truncated, true)
  assert.equal(allRes.chartCoverage.omittedTokens, 100)
})

test('显式 $0 标价、零 Token 结算与含斜杠模型名边界不冲突', () => {
  const zeroPricing = mergePricing(defaultPricing(), {
    models: { 'free-local': { input: 0, output: 0, cache: 0 } },
  })
  const freeView = makeView('sess-free', {
    models: [makeModel({ provider: 'local', model: 'free-local', input: 100, tokens: 100 })],
    days: [{ start: NOW, tokens: 100, models: [{ provider: 'local', model: 'free-local', tokens: 100, calls: 1, input: 100, output: 0, cacheRead: 0, cacheWrite: 0, cacheReports: 0 }] }],
  })
  const freeRes = computeInsightsAnalytics(
    { total: 1, selected: 1, rows: [{ sessionId: 'sess-free', updatedAt: NOW, value: freeView }] },
    '1',
    zeroPricing,
    NOW,
  )
  assert.equal(freeRes.estimatedCost.status, 'priced')
  assert.equal(freeRes.estimatedCost.usd, 0)
  assert.equal(freeRes.costDonut.pricedZeroCount, 1)
  assert.equal(freeRes.costDonut.hasUnpriced, false)
  assert.equal(freeRes.costDonut.segments.length, 0)

  const zeroTokView = makeView('sess-zero-tok', {
    models: [makeModel({ provider: 'p', model: 'deepseek-flash', tokens: 0, input: 0, output: 0, calls: 1 })],
    days: [{ start: NOW, tokens: 0, models: [{ provider: 'p', model: 'deepseek-flash', tokens: 0, calls: 1, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cacheReports: 0 }] }],
  })
  const zeroTokRes = computeInsightsAnalytics(
    { total: 1, selected: 1, rows: [{ sessionId: 'sess-zero-tok', updatedAt: NOW, value: zeroTokView }] },
    '1',
    PRICING,
    NOW,
  )
  assert.equal(zeroTokRes.validCount, 1)
  assert.equal(zeroTokRes.modelRows.length, 1)
  assert.equal(zeroTokRes.modelRows[0].calls, 1)
  assert.equal(zeroTokRes.tokenDonut.segments.length, 0)

  // provider/model 含斜杠时不按拼接名冲突合并
  const slashView = makeView('sess-slash', {
    models: [
      makeModel({ provider: 'a/b', model: 'c', input: 100, tokens: 100 }),
      makeModel({ provider: 'a', model: 'b/c', input: 200, tokens: 200 }),
    ],
    days: [{
      start: NOW,
      tokens: 300,
      models: [
        { provider: 'a/b', model: 'c', tokens: 100, calls: 1, input: 100, output: 0, cacheRead: 0, cacheWrite: 0, cacheReports: 0 },
        { provider: 'a', model: 'b/c', tokens: 200, calls: 1, input: 200, output: 0, cacheRead: 0, cacheWrite: 0, cacheReports: 0 },
      ],
    }],
  })
  const slashRes = computeInsightsAnalytics(
    { total: 1, selected: 1, rows: [{ sessionId: 'sess-slash', updatedAt: NOW, value: slashView }] },
    '1',
    PRICING,
    NOW,
  )
  assert.equal(slashRes.modelRows.length, 2)
  assert.notEqual(slashRes.modelRows[0].key, slashRes.modelRows[1].key)
})

test('新旧桶混在同一窗口时不重复计费，且窗口外旧桶缓存读不污染窗口内零缓存读', () => {
  const tenDaysAgo = NOW - 10 * DAY_MS
  const yesterday = NOW - DAY_MS
  const customPricing = mergePricing(defaultPricing(), {
    models: { 'gpt-5': { input: 2, output: 9, cache: 0.25 } },
  })

  // 用例 A：昨日旧桶（原为 1M cacheRead = $0.25）+ 今日新桶（1M output = $9.00），近 7 天与全部覆盖同 2M Token，均须为 $9.25。
  const ev = (type, seq, time, data = {}) => ({ type, seq, time, data })
  const mixedState = [
    ev('request/header', 0, yesterday - 10, { header: { config: { provider: 'openai', model: 'gpt-5' } } }),
    ev('turn/start', 1, yesterday - 5, { turn: 1 }),
    ev('step/start', 2, yesterday - 4, { turn: 1, step: 1 }),
    ev('assistant/message', 3, yesterday, {
      turn: 1,
      step: 1,
      usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: MILLION, totalTokens: MILLION },
      message: { source: { kind: 'model', provider: 'openai', model: 'gpt-5' }, role: 'assistant', content: [] },
    }),
    ev('turn/end', 4, yesterday + 1, { turn: 1 }),
    ev('turn/start', 5, NOW - 5, { turn: 2 }),
    ev('step/start', 6, NOW - 4, { turn: 2, step: 1 }),
    ev('assistant/message', 7, NOW, {
      turn: 2,
      step: 1,
      usage: { inputTokens: 0, outputTokens: MILLION, totalTokens: MILLION },
      message: { source: { kind: 'model', provider: 'openai', model: 'gpt-5' }, role: 'assistant', content: [] },
    }),
    ev('turn/end', 8, NOW + 1, { turn: 2 }),
  ].reduce(reduceEvent, initialState({ id: 'sess-mixed-old-new', cwd: '/w' }))
  const mixedView = structuredClone(viewOf(mixedState))
  // 将昨日桶降级为仅含 tokens 的旧格式桶，保留今日新格式桶。
  mixedView.days[0].models = [{ provider: 'openai', model: 'gpt-5', tokens: MILLION }]
  const mixedSnap = { total: 1, selected: 1, rows: [{ sessionId: 'sess-mixed-old-new', updatedAt: NOW, cwd: '/w', value: mixedView }] }
  const weekMixed = computeInsightsAnalytics(mixedSnap, '7', customPricing, NOW)
  const allMixed = computeInsightsAnalytics(mixedSnap, 'all', customPricing, NOW)
  assert.equal(weekMixed.totalTokens, 2 * MILLION)
  assert.equal(allMixed.totalTokens, 2 * MILLION)
  assert.ok(Math.abs((weekMixed.estimatedCost.usd ?? 0) - 9.25) < 1e-9)
  assert.ok(Math.abs((allMixed.estimatedCost.usd ?? 0) - 9.25) < 1e-9)
  assert.equal(weekMixed.estimatedCost.approximate, false)

  // 用例 B：10 天前旧桶占 500k cacheRead，昨日旧桶占 100k input，今日新桶上报 500k input + 0 cacheRead (cacheReports=1)。
  // 近 7 天内唯一有缓存上报依据的是今日新桶（0%），Hero、模型表与会话抽屉均须为 0%，不得混入窗口外旧桶的 cacheRead。
  const leakView = makeView('sess-cache-leak', {
    models: [
      makeModel({
        provider: 'openai',
        model: 'gpt-5',
        calls: 3,
        input: 600_000,
        output: 0,
        cacheRead: 500_000,
        cacheWrite: 0,
        cacheReports: 2,
        tokens: 1_100_000,
      }),
    ],
    days: [
      { start: tenDaysAgo, tokens: 500_000, models: [{ provider: 'openai', model: 'gpt-5', tokens: 500_000 }] },
      { start: yesterday, tokens: 100_000, models: [{ provider: 'openai', model: 'gpt-5', tokens: 100_000 }] },
      {
        start: NOW,
        tokens: 500_000,
        models: [{ provider: 'openai', model: 'gpt-5', tokens: 500_000, calls: 1, input: 500_000, output: 0, cacheRead: 0, cacheWrite: 0, cacheReports: 1 }],
      },
    ],
  })
  const weekLeak = computeInsightsAnalytics(
    { total: 1, selected: 1, rows: [{ sessionId: 'sess-cache-leak', updatedAt: NOW, cwd: '/w', value: leakView }] },
    '7',
    customPricing,
    NOW,
  )
  assert.equal(weekLeak.cacheHitPct, 0)
  assert.equal(weekLeak.modelRows[0].cacheHitPct, 0)
  assert.equal(weekLeak.scopedSessions[0].cacheHitPct, 0)
})

test('v2-v4 仅含 key 的旧日期桶在全部模式下正确纳入最早日期与 365 天覆盖范围', () => {
  const fmtKey = ts => {
    const d = new Date(ts)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  const key400 = fmtKey(NOW - 400 * DAY_MS)
  const key4 = fmtKey(NOW - 4 * DAY_MS)
  const key0 = fmtKey(NOW)
  const v4 = makeView('sess-v4-key-only', {
    models: [makeModel({ provider: 'deepseek', model: 'deepseek-flash', input: 79, tokens: 79 })],
    days: [
      { key: key400, tokens: 15, models: [{ provider: 'deepseek', model: 'deepseek-flash', tokens: 15 }] },
      { key: key4, tokens: 40, models: [{ provider: 'deepseek', model: 'deepseek-flash', tokens: 40 }] },
      { key: key0, tokens: 24, models: [{ provider: 'deepseek', model: 'deepseek-flash', tokens: 24 }] },
    ],
  })
  v4.version = 4
  const allRes = computeInsightsAnalytics(
    { total: 1, selected: 1, rows: [{ sessionId: 'sess-v4-key-only', updatedAt: NOW, value: v4 }] },
    'all',
    PRICING,
    NOW,
  )
  assert.equal(allRes.totalTokens, 79)
  assert.equal(allRes.daySeries.length, 365)
  assert.equal(allRes.daySeries.reduce((s, d) => s + d.total, 0), 64)
  assert.equal(allRes.chartCoverage.truncated, true)
  assert.equal(allRes.chartCoverage.coveredDays, 365)
  assert.equal(allRes.chartCoverage.omittedTokens, 15)
})

test('「全部」范围排除未上报缓存的桶，与近 7 天命中率保持一致（含旧桶+新桶与双精确桶）', () => {
  const yesterday = NOW - DAY_MS
  const fullModel = makeModel({
    provider: 'openai',
    model: 'gpt-5',
    calls: 2,
    input: 1900,
    output: 0,
    cacheRead: 100,
    cacheWrite: 0,
    cacheReports: 1,
    tokens: 2000,
  })

  // 用例 1：旧桶（100 input + 100 cacheRead，有上报）+ 新精确桶（1800 input，未上报缓存）
  const mixedView = makeView('sess-all-cache-mixed', {
    models: [fullModel],
    days: [
      { start: yesterday, tokens: 200, models: [{ provider: 'openai', model: 'gpt-5', tokens: 200 }] },
      {
        start: NOW,
        tokens: 1800,
        models: [{ provider: 'openai', model: 'gpt-5', tokens: 1800, calls: 1, input: 1800, output: 0, cacheRead: 0, cacheWrite: 0, cacheReports: 0 }],
      },
    ],
  })
  const mixedSnap = { total: 1, selected: 1, rows: [{ sessionId: 'sess-all-cache-mixed', updatedAt: NOW, value: mixedView }] }
  for (const r of ['7', 'all']) {
    const res = computeInsightsAnalytics(mixedSnap, r, PRICING, NOW)
    assert.equal(res.cacheHitPct, 50, `mixed ${r} hero`)
    assert.equal(res.modelRows[0].cacheHitPct, 50, `mixed ${r} model`)
    assert.equal(res.scopedSessions[0].cacheHitPct, 50, `mixed ${r} session`)
  }

  // 用例 2：两个精确桶（桶 1 上报 100/100 -> 50%，桶 2 未上报 1800）
  const exactView = makeView('sess-all-cache-exact', {
    models: [fullModel],
    days: [
      {
        start: yesterday,
        tokens: 200,
        models: [{ provider: 'openai', model: 'gpt-5', tokens: 200, calls: 1, input: 100, output: 0, cacheRead: 100, cacheWrite: 0, cacheReports: 1 }],
      },
      {
        start: NOW,
        tokens: 1800,
        models: [{ provider: 'openai', model: 'gpt-5', tokens: 1800, calls: 1, input: 1800, output: 0, cacheRead: 0, cacheWrite: 0, cacheReports: 0 }],
      },
    ],
  })
  const exactSnap = { total: 1, selected: 1, rows: [{ sessionId: 'sess-all-cache-exact', updatedAt: NOW, value: exactView }] }
  for (const r of ['7', 'all']) {
    const res = computeInsightsAnalytics(exactSnap, r, PRICING, NOW)
    assert.equal(res.cacheHitPct, 50, `exact ${r} hero`)
    assert.equal(res.modelRows[0].cacheHitPct, 50, `exact ${r} model`)
    assert.equal(res.scopedSessions[0].cacheHitPct, 50, `exact ${r} session`)
  }
})

// @ts-ignore TS7016: local ESM helper has no separate declaration file
import { bookDayKey, calendarDayKeys, calendarSpanDays, dayKey, rangeCutoff, yesterdayKey } from '../insights/calendar.mjs'
// @ts-ignore TS7016: local ESM helper has no separate declaration file
import { estimateModelUsage } from '../insights/pricing.mjs'
// @ts-ignore TS7016: local ESM helper has no separate declaration file
import { mergeSkills, mergeTools, mergeWorkspaces } from '../insights/presentation.mjs'

export type RangeKey = '1' | '7' | '30' | '180' | 'all'
export type SessionSortKey = 'cost' | 'tokens' | 'time' | 'errors'
export type ModelSortKey = 'model' | 'calls' | 'tokens' | 'cost' | 'costShare' | 'avgFirstMs' | 'cacheHitPct' | 'reasoningPct'
export type SortDir = 'asc' | 'desc'
export type DonutMetric = 'cost' | 'tokens'
type ReliabilityStatus = 'ok' | 'warn' | 'error'

type CostEstimate = {
  status: 'zero' | 'priced' | 'partial' | 'unknown'
  usd: number | null
  unknown: boolean
  totalTokens: number
  approximate?: boolean
}

type ScanRow = {
  sessionId: string
  value: any
  error?: string | null
  updatedAt?: number
  cwd?: string | null
  title?: string | null
}

export type ScanSnapshot = {
  total: number
  selected?: number
  rows: ScanRow[]
}

export type ModelComparisonRow = {
  key: string
  model: string
  provider: string
  pricingModel: string
  calls: number
  tokens: number
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  cacheReports: number
  reasoning: number
  reasoningReports: number
  modelMs: number
  firstMs: number
  firstSamples: number
  cost: CostEstimate
  costUsd: number | null
  costSharePct: number | null
  avgFirstMs: number | null
  cacheHitPct: number | null
  reasoningPct: number | null
}

type DonutSegment = {
  key: string
  model: string
  value: number
  tokens: number
  usd: number | null
  pct: number
  color: string
  dasharray: string
  dashoffset: number
}

export type DonutData = {
  metric: DonutMetric
  total: number
  totalTokens: number
  segments: DonutSegment[]
  hasUnpriced: boolean
  unpricedCount: number
  pricedZeroCount: number
}

type DaySegment = {
  key: string
  model: string
  tokens: number
  color: string
  pct: number
}

export type DayPoint = {
  key: string
  label: string
  weekday: string
  isToday: boolean
  isYesterday: boolean
  total: number
  sessions: number
  segments: DaySegment[]
}

export type ChartCoverage = {
  truncated: boolean
  coveredDays: number
  startKey: string
  endKey: string
  omittedTokens: number
}

export type HeatmapDay = {
  date: string
  dayOfWeek: number
  weekday: string
  month: number
  isFuture: boolean
  isToday: boolean
  tokens: number
  sessions: number
  models: DaySegment[]
  level: 0 | 1 | 2 | 3 | 4
}

type HeatmapWeek = {
  weekIndex: number
  days: HeatmapDay[]
}

export type ScopedSessionRow = {
  row: ScanRow
  sessionId: string
  title: string | null
  shortId: string
  cwd: string | null
  primaryModel: string
  windowTokens: number
  windowCost: CostEstimate
  windowCostUsd: number | null
  modelMs: number
  toolMs: number
  totalMs: number
  tools: number
  toolErrors: number
  retries: number
  firstMs: number
  firstSamples: number
  cacheHitPct: number | null
}

type ReliabilitySummary = {
  status: ReliabilityStatus
  label: string
  totalErrors: number
  totalRetries: number
}

export type InsightsAnalytics = {
  validCount: number
  listed: number
  selectedCount: number
  truncationNotice: string | null
  totalTokens: number
  estimatedCost: CostEstimate
  totalModelMs: number
  totalToolMs: number
  totalBashMs: number
  totalFileMs: number
  totalTools: number
  totalPrompts: number
  totalCacheRead: number
  totalCacheReports: number
  cacheHitPct: number | null
  reliability: ReliabilitySummary
  modelRows: ModelComparisonRow[]
  costDonut: DonutData
  tokenDonut: DonutData
  daySeries: DayPoint[]
  dayMax: number
  chartCoverage: ChartCoverage
  activeRangeModels: Array<{ key: string; model: string; tokens: number; color: string; pct: number }>
  heatmapWeeks: HeatmapWeek[]
  heatmapMonthLabels: Array<{ colIndex: number; label: string }>
  heatmapStats: {
    activeDays: number
    totalHeatmapTokens: number
    totalHeatmapSessions: number
    maxHeatmapDayTokens: number
  }
  errorSessions: ScopedSessionRow[]
  scopedSessions: ScopedSessionRow[]
  maxSessionTokens: number
  toolRank: any[]
  skillRank: any[]
  workspaceRank: any[]
  workspaceCosts: Map<string, CostEstimate>
  toolTokensSum: number
  skillTokensSum: number
  workspaceTokensSum: number
  highlights: string[]
  topWorkspace: any | null
  topWorkspacePct: number
  workspaceCount: number
  scopedTurns: number
  shapeBuckets: number[]
  shapeMax: number
}

const PALETTE = ['#3b82f6', '#8b5cf6', '#f59e0b', '#10b981', '#ec4899', '#6366f1']
const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const MODEL_COLLATOR = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })
const DONUT_CIRCUMFERENCE = 2 * Math.PI * 38

/** 以 (provider, model) 元组作为内部唯一主键，避免名称含斜杠时发生冲突合并。 */
export function modelRouteKey(provider?: string, model?: string): string {
  const p = typeof provider === 'string' ? provider : ''
  const m = typeof model === 'string' ? model : ''
  return `${p}\u0000${m}`
}

const UNATTRIBUTED_KEY = modelRouteKey('', '')

export function routeLabel(route?: { provider?: string; model?: string }): string {
  return `${route?.provider || '未标注提供方'}/${route?.model || '未标注模型'}`
}

function displayLabelForKey(key: string): string {
  const sep = key.indexOf('\u0000')
  if (sep < 0) return key || routeLabel(undefined)
  return routeLabel({ provider: key.slice(0, sep), model: key.slice(sep + 1) })
}

export const fmt = (n: number) => new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 }).format(n)

export function fmtCompact(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0'
  if (n >= 1e8) return `${(n / 1e8).toFixed(1)} 亿`
  if (n >= 1e4) return `${(n / 1e4).toFixed(1)} 万`
  return fmt(n)
}

export function fmtDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0 秒'
  if (ms < 1000) return `${Math.round(ms)} ms`
  if (ms < 60000) return `${(ms / 1000).toFixed(1)} 秒`
  if (ms < 3600000) {
    const totalSec = Math.round(ms / 1000)
    const min = Math.floor(totalSec / 60)
    const sec = totalSec % 60
    return sec > 0 ? `${min} 分 ${sec} 秒` : `${min} 分`
  }
  return `${(ms / 3600000).toFixed(1)} 小时`
}

export function dayLabel(key: string): string {
  const [, m, d] = key.split('-')
  return `${Number(m)}/${Number(d)}`
}

function shortSessionId(id: string): string {
  if (!id) return ''
  return id.length > 12 ? `${id.slice(0, 6)}…${id.slice(-3)}` : id
}

export function sessionDisplayTitle(row: ScanRow): { title: string | null; shortId: string } {
  const rawTitle = typeof row.title === 'string' && row.title.trim()
    ? row.title.trim()
    : typeof row.value?.title === 'string' && row.value.title.trim()
      ? row.value.title.trim()
      : null
  return {
    title: rawTitle,
    shortId: shortSessionId(row.sessionId),
  }
}

/** 厂商未上报缓存（cacheReports <= 0）时返回 null，严禁伪造为 0%。 */
export function calcCacheHitPct(input: number, cacheRead: number, cacheReports: number): number | null {
  if (!Number.isFinite(cacheReports) || cacheReports <= 0) return null
  const totalIn = (Number.isFinite(input) ? input : 0) + (Number.isFinite(cacheRead) ? cacheRead : 0)
  if (totalIn <= 0) return 0
  return Math.round((Math.max(0, cacheRead) / totalIn) * 100)
}

/** 运行可靠度摘要：0 报错但有重试时必须显式警告，不吞重试。 */
export function summarizeReliability(totalErrors: number, totalRetries: number): ReliabilitySummary {
  const errors = Number.isFinite(totalErrors) && totalErrors > 0 ? Math.round(totalErrors) : 0
  const retries = Number.isFinite(totalRetries) && totalRetries > 0 ? Math.round(totalRetries) : 0
  if (errors > 0) {
    return { status: 'error', label: `${errors} 次工具报错 · ${retries} 次重试`, totalErrors: errors, totalRetries: retries }
  }
  if (retries > 0) {
    return { status: 'warn', label: `0 次工具报错 · ${retries} 次重试`, totalErrors: 0, totalRetries: retries }
  }
  return { status: 'ok', label: '0 次工具报错 · 0 次重试', totalErrors: 0, totalRetries: 0 }
}

/** 合并多条估算费用结果，保持与 pricing.mjs 一致的 zero / priced / partial / unknown 语义并透传近似标记。 */
function combineEstimates(items: readonly CostEstimate[]): CostEstimate {
  if (items.length === 0) return { status: 'zero', usd: 0, unknown: false, totalTokens: 0, approximate: false }
  let usd = 0
  let unknown = false
  let totalTokens = 0
  let anyPositive = false
  let approximate = false
  for (const item of items) {
    totalTokens += item.totalTokens ?? 0
    if (item.status !== 'zero') anyPositive = true
    if (item.unknown) unknown = true
    if (item.approximate) approximate = true
    if (item.usd !== null && Number.isFinite(item.usd)) usd += item.usd
  }
  if (!anyPositive) return { status: 'zero', usd: 0, unknown: false, totalTokens: 0, approximate: false }
  if (unknown && usd === 0) return { status: 'unknown', usd: null, unknown: true, totalTokens, approximate: false }
  if (unknown) return { status: 'partial', usd, unknown: true, totalTokens, approximate }
  return { status: 'priced', usd, unknown: false, totalTokens, approximate }
}

function finiteNonNeg(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0
}

function readCacheReports(stats: any): number {
  if (typeof stats?.cacheReports === 'number' && Number.isFinite(stats.cacheReports)) {
    return Math.max(0, stats.cacheReports)
  }
  // 兼容旧版缓存：无 cacheReports 字段时仅在存在非零缓存计数时视作已上报。
  return (stats?.cacheRead ?? 0) > 0 || (stats?.cacheWrite ?? 0) > 0 ? 1 : 0
}

function hasExactBucketBreakdown(m: any): boolean {
  return typeof m?.input === 'number' && Number.isFinite(m.input)
    && typeof m?.output === 'number' && Number.isFinite(m.output)
    && typeof m?.cacheRead === 'number' && Number.isFinite(m.cacheRead)
    && typeof m?.cacheWrite === 'number' && Number.isFinite(m.cacheWrite)
}

function dayBookTimestamp(dayBook: any): number | null {
  if (typeof dayBook?.start === 'number' && Number.isFinite(dayBook.start) && dayBook.start > 0) {
    return dayBook.start
  }
  const key = bookDayKey(dayBook)
  if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null
  const ms = new Date(`${key}T00:00:00`).getTime()
  return Number.isFinite(ms) && ms > 0 ? ms : null
}

type ExactBucketTotals = {
  tokens: number
  calls: number
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  reportedCacheInput: number
  reportedCacheHitRead: number
  cacheReports: number
  reasoning: number
  reportedReasoning: number
  reportedReasoningOutput: number
  reasoningReports: number
  modelMs: number
  firstMs: number
  firstSamples: number
}

/** 汇总单会话所有 days 中已携带精确分项的新桶总量，供旧桶扣减已知新桶及「全部」范围筛选缓存/推理上报分项。 */
function collectSessionExactBucketTotals(dayBooks: any): Map<string, ExactBucketTotals> {
  const map = new Map<string, ExactBucketTotals>()
  if (!Array.isArray(dayBooks)) return map
  for (const d of dayBooks) {
    const rawModels = Array.isArray(d?.models) ? d.models : []
    for (const m of rawModels) {
      if (!m || typeof m !== 'object' || !hasExactBucketBreakdown(m)) continue
      const provider = typeof m.provider === 'string' ? m.provider : ''
      const model = typeof m.model === 'string' ? m.model : ''
      const key = modelRouteKey(provider, model)
      let row = map.get(key)
      if (!row) {
        row = {
          tokens: 0,
          calls: 0,
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          reportedCacheInput: 0,
          reportedCacheHitRead: 0,
          cacheReports: 0,
          reasoning: 0,
          reportedReasoning: 0,
          reportedReasoningOutput: 0,
          reasoningReports: 0,
          modelMs: 0,
          firstMs: 0,
          firstSamples: 0,
        }
        map.set(key, row)
      }
      const mInput = finiteNonNeg(m.input)
      const mOutput = finiteNonNeg(m.output)
      const mCacheRead = finiteNonNeg(m.cacheRead)
      const mCacheReports = readCacheReports(m)
      const mReasoning = finiteNonNeg(m.reasoning)
      const mReasoningReports = finiteNonNeg(m.reasoningReports)
      row.tokens += finiteNonNeg(m.tokens)
      row.calls += finiteNonNeg(m.calls)
      row.input += mInput
      row.output += mOutput
      row.cacheRead += mCacheRead
      row.cacheWrite += finiteNonNeg(m.cacheWrite)
      if (mCacheReports > 0) {
        row.reportedCacheInput += mInput
        row.reportedCacheHitRead += mCacheRead
        row.cacheReports += mCacheReports
      }
      row.reasoning += mReasoning
      if (mReasoningReports > 0 || mReasoning > 0) {
        row.reportedReasoning += mReasoning
        row.reportedReasoningOutput += mOutput
        row.reasoningReports += mReasoningReports
      }
      row.modelMs += finiteNonNeg(m.modelMs)
      row.firstMs += finiteNonNeg(m.firstMs)
      row.firstSamples += finiteNonNeg(m.firstSamples)
    }
  }
  return map
}

type FullSessionModel = {
  key: string
  label: string
  provider: string
  model: string
  calls: number
  tokens: number
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  cacheReports: number
  reasoning: number
  reasoningReports: number
  modelMs: number
  firstMs: number
  firstSamples: number
}

function buildSessionModelMap(models: any[]): Map<string, FullSessionModel> {
  const map = new Map<string, FullSessionModel>()
  for (const m of models ?? []) {
    const provider = typeof m?.provider === 'string' ? m.provider : ''
    const model = typeof m?.model === 'string' ? m.model : ''
    const key = modelRouteKey(provider, model)
    let row = map.get(key)
    if (!row) {
      row = {
        key,
        label: routeLabel({ provider, model }),
        provider,
        model,
        calls: 0,
        tokens: 0,
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        cacheReports: 0,
        reasoning: 0,
        reasoningReports: 0,
        modelMs: 0,
        firstMs: 0,
        firstSamples: 0,
      }
      map.set(key, row)
    }
    row.calls += finiteNonNeg(m?.calls)
    row.tokens += finiteNonNeg(m?.tokens)
    row.input += finiteNonNeg(m?.input)
    row.output += finiteNonNeg(m?.output)
    row.cacheRead += finiteNonNeg(m?.cacheRead)
    row.cacheWrite += finiteNonNeg(m?.cacheWrite)
    row.cacheReports += readCacheReports(m)
    row.reasoning += finiteNonNeg(m?.reasoning)
    row.reasoningReports += finiteNonNeg(m?.reasoningReports)
    row.modelMs += finiteNonNeg(m?.modelMs)
    row.firstMs += finiteNonNeg(m?.firstMs)
    row.firstSamples += finiteNonNeg(m?.firstSamples)
  }
  return map
}

type BucketModelSlice = {
  key: string
  label: string
  provider: string
  model: string
  tokens: number
  hasBreakdown: boolean
  calls: number
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  cacheReports: number
  reasoning: number
  reasoningReports: number
  modelMs: number
  firstMs: number
  firstSamples: number
}

function legacySlice(provider: string, model: string, tokens: number): BucketModelSlice {
  return {
    key: modelRouteKey(provider, model),
    label: routeLabel({ provider, model }),
    provider,
    model,
    tokens,
    hasBreakdown: false,
    calls: 0,
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
    cacheReports: 0,
    reasoning: 0,
    reasoningReports: 0,
    modelMs: 0,
    firstMs: 0,
    firstSamples: 0,
  }
}

function fullToExactSlice(m: FullSessionModel): BucketModelSlice {
  return {
    key: m.key,
    label: m.label,
    provider: m.provider,
    model: m.model,
    tokens: m.tokens,
    hasBreakdown: true,
    calls: m.calls,
    input: m.input,
    output: m.output,
    cacheRead: m.cacheRead,
    cacheWrite: m.cacheWrite,
    cacheReports: m.cacheReports,
    reasoning: m.reasoning,
    reasoningReports: m.reasoningReports,
    modelMs: m.modelMs,
    firstMs: m.firstMs,
    firstSamples: m.firstSamples,
  }
}

function splitTokensBySessionModels(
  tokens: number,
  sessionModels: Map<string, FullSessionModel>,
): BucketModelSlice[] {
  if (tokens <= 0) return []
  const list = [...sessionModels.values()].filter(m => m.tokens > 0)
  if (list.length === 0) {
    return [legacySlice('', '', tokens)]
  }
  const sum = list.reduce((s, m) => s + m.tokens, 0) || 1
  return list.map(m => legacySlice(m.provider, m.model, tokens * (m.tokens / sum)))
}

function extractDayBucketModels(
  dayBook: any,
  sessionModels: Map<string, FullSessionModel>,
): BucketModelSlice[] {
  const rawModels = Array.isArray(dayBook?.models) ? dayBook.models : []
  const slices: BucketModelSlice[] = []
  let modelsSum = 0
  for (const m of rawModels) {
    if (!m || typeof m !== 'object') continue
    const t = typeof m.tokens === 'number' && Number.isFinite(m.tokens) && m.tokens >= 0 ? m.tokens : -1
    if (t < 0) continue
    const provider = typeof m.provider === 'string' ? m.provider : ''
    const model = typeof m.model === 'string' ? m.model : ''
    modelsSum += t
    if (hasExactBucketBreakdown(m)) {
      slices.push({
        key: modelRouteKey(provider, model),
        label: routeLabel({ provider, model }),
        provider,
        model,
        tokens: t,
        hasBreakdown: true,
        calls: finiteNonNeg(m.calls),
        input: finiteNonNeg(m.input),
        output: finiteNonNeg(m.output),
        cacheRead: finiteNonNeg(m.cacheRead),
        cacheWrite: finiteNonNeg(m.cacheWrite),
        cacheReports: readCacheReports(m),
        reasoning: finiteNonNeg(m.reasoning),
        reasoningReports: finiteNonNeg(m.reasoningReports),
        modelMs: finiteNonNeg(m.modelMs),
        firstMs: finiteNonNeg(m.firstMs),
        firstSamples: finiteNonNeg(m.firstSamples),
      })
    } else {
      slices.push(legacySlice(provider, model, t))
    }
  }
  const reportedDayTokens = typeof dayBook?.tokens === 'number' && Number.isFinite(dayBook.tokens) && dayBook.tokens > 0
    ? dayBook.tokens
    : 0
  if (slices.length === 0) {
    return splitTokensBySessionModels(reportedDayTokens, sessionModels)
  }
  if (reportedDayTokens > modelsSum) {
    slices.push(legacySlice('', '', reportedDayTokens - modelsSum))
  }
  return slices
}

function addDaySlices(
  dayMap: Map<string, { tokens: number; sessions: number; models: Map<string, number> }>,
  dateKey: string,
  slices: BucketModelSlice[],
  seenDays: Set<string>,
  createMissing: boolean,
) {
  let bucket = dayMap.get(dateKey)
  if (!bucket) {
    if (!createMissing) return
    bucket = { tokens: 0, sessions: 0, models: new Map() }
    dayMap.set(dateKey, bucket)
  }
  if (!seenDays.has(dateKey)) {
    seenDays.add(dateKey)
    bucket.sessions += 1
  }
  for (const s of slices) {
    if (s.tokens <= 0) continue
    bucket.tokens += s.tokens
    bucket.models.set(s.key, (bucket.models.get(s.key) ?? 0) + s.tokens)
  }
}

type WindowModelAcc = {
  key: string
  label: string
  provider: string
  model: string
  hasExact: boolean
  exactTokens: number
  exactCalls: number
  exactInput: number
  exactOutput: number
  exactCacheRead: number
  exactCacheWrite: number
  exactCacheInput: number
  exactCacheHitRead: number
  exactCacheReports: number
  exactReasoning: number
  exactReasoningOutput: number
  exactReasoningReports: number
  exactModelMs: number
  exactFirstMs: number
  exactFirstSamples: number
  hasLegacy: boolean
  legacyTokens: number
}

type ScaledModelContribution = {
  key: string
  label: string
  provider: string
  pricingModel: string
  calls: number
  tokens: number
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  /** 仅包含有明确缓存上报依据的输入/缓存读分项，避免未上报或跨窗摊分桶污染缓存命中率。 */
  cacheInput: number
  cacheHitRead: number
  cacheReports: number
  reasoning: number
  reasoningOutput: number
  reasoningReports: number
  modelMs: number
  firstMs: number
  firstSamples: number
  cost: CostEstimate
}

function priceExactUsage(
  model: string,
  tokens: number,
  input: number,
  output: number,
  cacheRead: number,
  cacheWrite: number,
  pricing: any,
): CostEstimate {
  const est = estimateModelUsage(
    { model, tokens, input, output, cacheRead, cacheWrite },
    pricing,
  ) as CostEstimate
  return { ...est, approximate: false }
}

/**
 * 将单个会话在所选窗口内的模型桶累计转为精确或诚实近似的贡献项：
 * 1) 新版 v5 桶携带完整分项用量与 cacheReports，直接按桶实算，零跨日污染；
 * 2) 旧版历史桶先从全会话分项扣除全部已知新桶用量得到旧桶余量池，再按余量池分配，避免新旧混算重复计费；
 * 3) 缓存命中率仅累计有上报依据的精确桶或全量覆盖的旧桶余量池，绝不混入跨窗摊分或未上报分项。
 */
function resolveWindowContribution(
  acc: WindowModelAcc,
  full: FullSessionModel | undefined,
  knownExact: ExactBucketTotals | undefined,
  pricing: any,
): ScaledModelContribution {
  const estimates: CostEstimate[] = []
  let calls = 0
  let tokens = 0
  let input = 0
  let output = 0
  let cacheRead = 0
  let cacheWrite = 0
  let cacheInput = 0
  let cacheHitRead = 0
  let cacheReports = 0
  let reasoning = 0
  let reasoningOutput = 0
  let reasoningReports = 0
  let modelMs = 0
  let firstMs = 0
  let firstSamples = 0

  if (acc.hasExact) {
    calls += acc.exactCalls
    tokens += acc.exactTokens
    input += acc.exactInput
    output += acc.exactOutput
    cacheRead += acc.exactCacheRead
    cacheWrite += acc.exactCacheWrite
    cacheInput += acc.exactCacheInput
    cacheHitRead += acc.exactCacheHitRead
    cacheReports += acc.exactCacheReports
    reasoning += acc.exactReasoning
    reasoningOutput += acc.exactReasoningOutput
    reasoningReports += acc.exactReasoningReports
    modelMs += acc.exactModelMs
    firstMs += acc.exactFirstMs
    firstSamples += acc.exactFirstSamples
    estimates.push(priceExactUsage(
      acc.model,
      acc.exactTokens,
      acc.exactInput,
      acc.exactOutput,
      acc.exactCacheRead,
      acc.exactCacheWrite,
      pricing,
    ))
  }

  if (acc.hasLegacy) {
    tokens += acc.legacyTokens
    const remTokens = full ? Math.max(0, full.tokens - (knownExact?.tokens ?? 0)) : 0
    if (acc.legacyTokens === 0) {
      if (full && full.tokens === 0 && !acc.hasExact) {
        calls += full.calls
        cacheReports += full.cacheReports
        reasoningReports += full.reasoningReports
        modelMs += full.modelMs
        firstMs += full.firstMs
        firstSamples += full.firstSamples
      }
      estimates.push({ status: 'zero', usd: 0, unknown: false, totalTokens: 0, approximate: false })
    } else if (full && remTokens > 0) {
      const remCalls = Math.max(0, full.calls - (knownExact?.calls ?? 0))
      const remInput = Math.max(0, full.input - (knownExact?.input ?? 0))
      const remOutput = Math.max(0, full.output - (knownExact?.output ?? 0))
      const remCacheRead = Math.max(0, full.cacheRead - (knownExact?.cacheRead ?? 0))
      const remCacheWrite = Math.max(0, full.cacheWrite - (knownExact?.cacheWrite ?? 0))
      const remCacheReports = Math.max(0, full.cacheReports - (knownExact?.cacheReports ?? 0))
      const remReasoning = Math.max(0, full.reasoning - (knownExact?.reasoning ?? 0))
      const remReasoningReports = Math.max(0, full.reasoningReports - (knownExact?.reasoningReports ?? 0))
      const remModelMs = Math.max(0, full.modelMs - (knownExact?.modelMs ?? 0))
      const remFirstMs = Math.max(0, full.firstMs - (knownExact?.firstMs ?? 0))
      const remFirstSamples = Math.max(0, full.firstSamples - (knownExact?.firstSamples ?? 0))

      // 仅当窗口内旧桶覆盖了扣除已知新桶后的全部旧桶余量时可视为精确，否则为跨窗按比例近似估算。
      const coversAllLegacy = acc.legacyTokens >= remTokens
      const ratio = coversAllLegacy ? 1 : Math.max(0, Math.min(1, acc.legacyTokens / remTokens))
      const legInput = remInput * ratio
      const legOutput = remOutput * ratio
      const legCacheRead = remCacheRead * ratio
      const legCacheWrite = remCacheWrite * ratio
      const remBucketSum = remInput + remOutput + remCacheRead + remCacheWrite
      const scaledBucketSum = legInput + legOutput + legCacheRead + legCacheWrite
      // 防止浮点舍入误差让 reported 略大于 bucketSum 从而误触发 unallocated 标记。
      const pricingTokens = remBucketSum > 0 && remTokens <= remBucketSum ? scaledBucketSum : acc.legacyTokens
      const rawCost = estimateModelUsage(
        { model: full.model, tokens: pricingTokens, input: legInput, output: legOutput, cacheRead: legCacheRead, cacheWrite: legCacheWrite },
        pricing,
      ) as CostEstimate
      const approximate = !coversAllLegacy && (rawCost.status === 'priced' || rawCost.status === 'partial')
      estimates.push({ ...rawCost, approximate })

      calls += remCalls * ratio
      input += legInput
      output += legOutput
      cacheRead += legCacheRead
      cacheWrite += legCacheWrite
      // 跨窗旧桶缺少分桶 cacheReports 时，不向缓存命中率/推理占比注入任何摊分数值。
      if (coversAllLegacy) {
        if (remCacheReports > 0) {
          cacheInput += remInput
          cacheHitRead += remCacheRead
          cacheReports += remCacheReports
        }
        if (remReasoningReports > 0 || remReasoning > 0) {
          reasoning += remReasoning
          reasoningOutput += remOutput
          reasoningReports += remReasoningReports
        }
      }
      modelMs += remModelMs * ratio
      firstMs += remFirstMs * ratio
      firstSamples += remFirstSamples * ratio
    } else {
      const rawCost = estimateModelUsage({ model: acc.model, tokens: acc.legacyTokens }, pricing) as CostEstimate
      estimates.push({ ...rawCost, approximate: false })
    }
  }

  const cost = combineEstimates(estimates)
  return {
    key: acc.key,
    label: acc.label,
    provider: acc.provider,
    pricingModel: full?.model ?? acc.model,
    calls,
    tokens,
    input,
    output,
    cacheRead,
    cacheWrite,
    cacheInput,
    cacheHitRead,
    cacheReports,
    reasoning,
    reasoningOutput,
    reasoningReports,
    modelMs,
    firstMs,
    firstSamples,
    cost,
  }
}

function collectSessionDaySeries(
  row: ScanRow,
  sessionModels: Map<string, FullSessionModel>,
  dayMap: Map<string, { tokens: number; sessions: number; models: Map<string, number> }>,
  allowedKeys: Set<string> | null,
  fallbackKey: string | null,
  createMissing: boolean,
): { matched: boolean; modelAccs: Map<string, WindowModelAcc>; windowTokens: number } {
  const val = row.value
  const seenDays = new Set<string>()
  const modelAccs = new Map<string, WindowModelAcc>()
  let matched = false
  let windowTokens = 0

  const recordSlices = (dateKey: string, slices: BucketModelSlice[], markMatched: boolean) => {
    if (markMatched) matched = true
    if (dayMap.has(dateKey) || createMissing) {
      addDaySlices(dayMap, dateKey, slices, seenDays, createMissing)
    }
    for (const s of slices) {
      windowTokens += s.tokens
      let acc = modelAccs.get(s.key)
      if (!acc) {
        acc = {
          key: s.key,
          label: s.label,
          provider: s.provider,
          model: s.model,
          hasExact: false,
          exactTokens: 0,
          exactCalls: 0,
          exactInput: 0,
          exactOutput: 0,
          exactCacheRead: 0,
          exactCacheWrite: 0,
          exactCacheInput: 0,
          exactCacheHitRead: 0,
          exactCacheReports: 0,
          exactReasoning: 0,
          exactReasoningOutput: 0,
          exactReasoningReports: 0,
          exactModelMs: 0,
          exactFirstMs: 0,
          exactFirstSamples: 0,
          hasLegacy: false,
          legacyTokens: 0,
        }
        modelAccs.set(s.key, acc)
      }
      if (s.hasBreakdown) {
        acc.hasExact = true
        acc.exactTokens += s.tokens
        acc.exactCalls += s.calls
        acc.exactInput += s.input
        acc.exactOutput += s.output
        acc.exactCacheRead += s.cacheRead
        acc.exactCacheWrite += s.cacheWrite
        if (s.cacheReports > 0) {
          acc.exactCacheInput += s.input
          acc.exactCacheHitRead += s.cacheRead
          acc.exactCacheReports += s.cacheReports
        }
        if (s.reasoningReports > 0 || s.reasoning > 0) {
          acc.exactReasoning += s.reasoning
          acc.exactReasoningOutput += s.output
          acc.exactReasoningReports += s.reasoningReports
        }
        acc.exactModelMs += s.modelMs
        acc.exactFirstMs += s.firstMs
        acc.exactFirstSamples += s.firstSamples
      } else {
        acc.hasLegacy = true
        acc.legacyTokens += s.tokens
      }
    }
  }

  const dayBooks = val?.days
  if (Array.isArray(dayBooks) && dayBooks.length > 0) {
    for (const d of dayBooks) {
      const slotKey = bookDayKey(d)
      if (!slotKey) continue
      if (allowedKeys && !allowedKeys.has(slotKey)) continue
      const slices = extractDayBucketModels(d, sessionModels)
      recordSlices(slotKey, slices, true)
    }
    return { matched, modelAccs, windowTokens }
  }

  const turns = Array.isArray(val?.turns) ? val.turns : []
  if (turns.length > 0) {
    for (const t of turns) {
      if (!Number.isFinite(t?.start)) continue
      const k = dayKey(t.start)
      if (allowedKeys && !allowedKeys.has(k)) continue
      const slices = splitTokensBySessionModels(finiteNonNeg(t.tokens), sessionModels)
      recordSlices(k, slices, true)
    }
    return { matched, modelAccs, windowTokens }
  }

  // 无 days 且无 turns 的旧版 v1 会话回退到 updatedAt；将模型明细与总计之间的余量归入未标注项，保持各图总量一致。
  const k = row.updatedAt && row.updatedAt > 0 ? dayKey(row.updatedAt) : fallbackKey
  if (!k || (allowedKeys && !allowedKeys.has(k))) {
    return { matched: false, modelAccs, windowTokens: 0 }
  }
  const totalTok = finiteNonNeg(val?.totals?.tokens)
  const slices: BucketModelSlice[] = [...sessionModels.values()].map(fullToExactSlice)
  const modelsSum = slices.reduce((sum, s) => sum + s.tokens, 0)
  if (totalTok > modelsSum) {
    slices.push(legacySlice('', '', totalTok - modelsSum))
  }
  recordSlices(k, slices, true)
  return { matched: true, modelAccs, windowTokens }
}

/** 生成环形图分片（支持按美元费用或按 Token 两种口径），严格区分已标价零费用与缺价模型。 */
function buildDonutData(
  models: readonly ModelComparisonRow[],
  metric: DonutMetric,
  colorOf: (key: string) => string,
): DonutData {
  const unpricedCount = models.filter(m => m.tokens > 0 && (m.cost.status === 'unknown' || m.cost.status === 'partial')).length
  const pricedZeroCount = models.filter(m => m.tokens > 0 && m.cost.status === 'priced' && m.costUsd === 0).length
  const hasUnpriced = unpricedCount > 0
  const totalTokens = models.reduce((sum, m) => sum + m.tokens, 0)

  const ranked = metric === 'cost'
    ? models
        .filter(m => m.costUsd !== null && m.costUsd > 0)
        .map(m => ({ key: m.key, model: m.model, value: m.costUsd!, tokens: m.tokens, usd: m.costUsd! }))
        .sort((a, b) => b.value - a.value || b.tokens - a.tokens)
    : models
        .filter(m => m.tokens > 0)
        .map(m => ({ key: m.key, model: m.model, value: m.tokens, tokens: m.tokens, usd: m.costUsd }))
        .sort((a, b) => b.value - a.value)

  const top = ranked.slice(0, 4)
  const rest = ranked.slice(4)
  const restValue = rest.reduce((s, r) => s + r.value, 0)
  const restTokens = rest.reduce((s, r) => s + r.tokens, 0)
  const grouped = [...top]
  if (restValue > 0) {
    grouped.push({
      key: '__other__',
      model: '其他模型',
      value: restValue,
      tokens: restTokens,
      usd: metric === 'cost' ? restValue : null,
    })
  }
  grouped.sort((a, b) => b.value - a.value)

  const total = grouped.reduce((s, item) => s + item.value, 0)
  if (total <= 0) {
    return { metric, total: 0, totalTokens, segments: [], hasUnpriced, unpricedCount, pricedZeroCount }
  }

  let accumulated = 0
  const segments: DonutSegment[] = grouped.map((item, idx) => {
    const pctRatio = item.value / total
    const strokeLength = idx === grouped.length - 1
      ? Math.max(0, DONUT_CIRCUMFERENCE - accumulated)
      : pctRatio * DONUT_CIRCUMFERENCE
    const gapLength = Math.max(0, DONUT_CIRCUMFERENCE - strokeLength)
    const offset = -accumulated
    accumulated += strokeLength
    return {
      key: item.key,
      model: item.model,
      value: item.value,
      tokens: item.tokens,
      usd: item.usd,
      pct: Math.round(pctRatio * 100),
      color: item.key === '__other__' ? PALETTE[idx % PALETTE.length] : colorOf(item.key),
      dasharray: `${strokeLength} ${gapLength}`,
      dashoffset: offset,
    }
  })

  return { metric, total, totalTokens, segments, hasUnpriced, unpricedCount, pricedZeroCount }
}

function numericValueOf(row: ModelComparisonRow, key: Exclude<ModelSortKey, 'model'>): number | null {
  switch (key) {
    case 'calls': return row.calls
    case 'tokens': return row.tokens
    case 'cost': return row.costUsd
    case 'costShare': return row.costSharePct
    case 'avgFirstMs': return row.avgFirstMs
    case 'cacheHitPct': return row.cacheHitPct
    case 'reasoningPct': return row.reasoningPct
  }
}

/** 模型对比表排序：缺失值（null）在升序和降序下均固定排在末尾。 */
export function sortModelRows(
  rows: readonly ModelComparisonRow[],
  sortKey: ModelSortKey,
  sortDir: SortDir,
): ModelComparisonRow[] {
  const sign = sortDir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    if (sortKey === 'model') {
      const cmp = MODEL_COLLATOR.compare(a.model, b.model)
      return cmp !== 0 ? cmp * sign : b.tokens - a.tokens
    }
    const va = numericValueOf(a, sortKey)
    const vb = numericValueOf(b, sortKey)
    if (va === null && vb === null) {
      return b.tokens - a.tokens || MODEL_COLLATOR.compare(a.model, b.model)
    }
    if (va === null) return 1
    if (vb === null) return -1
    if (va !== vb) return (va - vb) * sign
    return b.tokens - a.tokens || MODEL_COLLATOR.compare(a.model, b.model)
  })
}

/** 重点对话账单排序：支持估算费用、Token、耗时、故障数四个维度。 */
export function sortSessionRows(
  rows: readonly ScopedSessionRow[],
  sortKey: SessionSortKey,
): ScopedSessionRow[] {
  return [...rows].sort((a, b) => {
    if (sortKey === 'cost') {
      const ca = a.windowCostUsd
      const cb = b.windowCostUsd
      if (ca === null && cb === null) return b.windowTokens - a.windowTokens
      if (ca === null) return 1
      if (cb === null) return -1
      return cb - ca || b.windowTokens - a.windowTokens
    }
    if (sortKey === 'tokens') {
      return b.windowTokens - a.windowTokens || b.totalMs - a.totalMs
    }
    if (sortKey === 'time') {
      return b.totalMs - a.totalMs || b.windowTokens - a.windowTokens
    }
    const scoreA = a.toolErrors * 100 + a.retries
    const scoreB = b.toolErrors * 100 + b.retries
    return scoreB - scoreA || b.windowTokens - a.windowTokens
  })
}

export function computeStackedLineChart(
  daySeries: readonly DayPoint[],
  modelsList: ReadonlyArray<{ key?: string; model: string; color: string; tokens: number; pct: number }>,
  width = 560,
  height = 180,
) {
  const padding = { top: 20, right: 20, bottom: 30, left: 48 }
  const plotW = Math.max(10, width - padding.left - padding.right)
  const plotH = Math.max(10, height - padding.top - padding.bottom)
  const bottomY = padding.top + plotH

  const maxVal = Math.max(1, ...daySeries.map(d => d.total))
  const yMax = Math.ceil(maxVal * 1.15)
  const yCoord = (val: number) => bottomY - (val / yMax) * plotH

  const effectiveModels = modelsList.length > 0
    ? modelsList.map(m => ({ key: m.key ?? m.model, model: m.model, color: m.color, tokens: m.tokens, pct: m.pct }))
    : [{ key: '__all__', model: '全部模型', color: '#5686fe', tokens: maxVal, pct: 100 }]

  const stackLevels = daySeries.map((d, dayIdx) => {
    const x = padding.left + (dayIdx / Math.max(1, daySeries.length - 1)) * plotW
    let acc = 0
    const modelStacks = effectiveModels.map(m => {
      const seg = d.segments.find(s => (s.key === m.key) || (s.key === undefined && s.model === m.model))
      const tokens = seg ? seg.tokens : 0
      const bTokens = acc
      acc += tokens
      const tTokens = acc
      return {
        key: m.key,
        model: m.model,
        color: m.color,
        tokens,
        bottomY: yCoord(bTokens),
        topY: yCoord(tTokens),
      }
    })
    return { index: dayIdx, x, total: d.total, data: d, modelStacks }
  })

  const buildSplineCurve = (pts: Array<{ x: number; y: number }>, withMove: boolean) => {
    if (pts.length === 0) return ''
    let d = withMove ? `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}` : ''
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)]
      const p1 = pts[i]
      const p2 = pts[i + 1]
      const p3 = pts[Math.min(pts.length - 1, i + 2)]
      const cp1x = p1.x + (p2.x - p0.x) / 6
      const cp1y = Math.min(bottomY, Math.max(padding.top, p1.y + (p2.y - p0.y) / 6))
      const cp2x = p2.x - (p3.x - p1.x) / 6
      const cp2y = Math.min(bottomY, Math.max(padding.top, p2.y - (p3.y - p1.y) / 6))
      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`
    }
    return d
  }

  const layers = effectiveModels.map((m, mIdx) => {
    const topPts = stackLevels.map(sl => ({ x: sl.x, y: sl.modelStacks[mIdx].topY }))
    const bottomPts = stackLevels.map(sl => ({ x: sl.x, y: sl.modelStacks[mIdx].bottomY }))
    const lineD = buildSplineCurve(topPts, true)
    const revBottom = [...bottomPts].reverse()
    const bottomSeg = buildSplineCurve(revBottom, false)
    const areaD = revBottom.length > 0
      ? `${lineD} L ${revBottom[0].x.toFixed(1)} ${revBottom[0].y.toFixed(1)}${bottomSeg} Z`
      : ''
    return { key: m.key, model: m.model, color: m.color, lineD, areaD, topPts }
  })

  return { layers, stackLevels, yMax, bottomY, padding, plotW, plotH, width, height }
}

function buildHeatmap(
  rows: readonly ScanRow[],
  now: number,
  todayStr: string,
  colorOf: (key: string) => string,
) {
  const todayDate = new Date(now)
  todayDate.setHours(23, 59, 59, 999)
  const todayDayOfWeek = (todayDate.getDay() + 6) % 7
  const currentWeekSunday = new Date(todayDate)
  currentWeekSunday.setDate(todayDate.getDate() + (6 - todayDayOfWeek))

  const numWeeks = 26
  const heatmapStart = new Date(currentWeekSunday)
  heatmapStart.setDate(currentWeekSunday.getDate() - (numWeeks * 7 - 1))
  heatmapStart.setHours(0, 0, 0, 0)

  const heatmapAllowedKeys = new Set<string>()
  for (let i = 0; i < numWeeks * 7; i++) {
    const cur = new Date(heatmapStart)
    cur.setDate(heatmapStart.getDate() + i)
    if (cur.getTime() <= todayDate.getTime()) {
      heatmapAllowedKeys.add(dayKey(cur.getTime()))
    }
  }

  const heatmapDayMap = new Map<string, { tokens: number; sessions: number; models: Map<string, number> }>()
  let totalHeatmapSessions = 0

  for (const r of rows) {
    if (!r.value) continue
    const sessionModels = buildSessionModelMap(r.value.models ?? [])
    const res = collectSessionDaySeries(r, sessionModels, heatmapDayMap, heatmapAllowedKeys, null, true)
    if (res.matched) totalHeatmapSessions += 1
  }

  const nonZeroTokenDays = [...heatmapDayMap.values()].map(d => d.tokens).filter(t => t > 0).sort((a, b) => a - b)
  const q1 = nonZeroTokenDays[Math.floor(nonZeroTokenDays.length * 0.25)] || 1
  const q2 = nonZeroTokenDays[Math.floor(nonZeroTokenDays.length * 0.50)] || q1
  const q3 = nonZeroTokenDays[Math.floor(nonZeroTokenDays.length * 0.75)] || q2
  const maxHeatmapDayTokens = nonZeroTokenDays.length > 0 ? nonZeroTokenDays[nonZeroTokenDays.length - 1] : 0

  const getLevel = (tokens: number): 0 | 1 | 2 | 3 | 4 => {
    if (!tokens || tokens <= 0) return 0
    if (tokens <= q1) return 1
    if (tokens <= q2) return 2
    if (tokens <= q3) return 3
    return 4
  }

  const heatmapWeeks: HeatmapWeek[] = []
  const heatmapMonthLabels: Array<{ colIndex: number; label: string }> = []

  for (let w = 0; w < numWeeks; w++) {
    const daysInWeek: HeatmapDay[] = []
    let monthStart: number | null = null
    for (let d = 0; d < 7; d++) {
      const cur = new Date(heatmapStart)
      cur.setDate(heatmapStart.getDate() + w * 7 + d)
      const dateStr = dayKey(cur.getTime())
      const month = cur.getMonth()
      const isFuture = cur.getTime() > todayDate.getTime()
      const isToday = dateStr === todayStr
      if (cur.getDate() === 1) monthStart = month
      const data = heatmapDayMap.get(dateStr)
      const tokens = data?.tokens ?? 0
      const models: DaySegment[] = data
        ? [...data.models.entries()]
            .filter(([, t]) => t > 0)
            .map(([k, t]) => ({
              key: k,
              model: displayLabelForKey(k),
              tokens: t,
              color: colorOf(k),
              pct: tokens > 0 ? Math.round((t / tokens) * 100) : 0,
            }))
            .sort((a, b) => b.tokens - a.tokens)
        : []
      daysInWeek.push({
        date: dateStr,
        dayOfWeek: d,
        weekday: WEEKDAYS[cur.getDay()],
        month,
        isFuture,
        isToday,
        tokens,
        sessions: data?.sessions ?? 0,
        models,
        level: isFuture ? 0 : getLevel(tokens),
      })
    }
    if (monthStart !== null) heatmapMonthLabels.push({ colIndex: w, label: `${monthStart + 1}月` })
    heatmapWeeks.push({ weekIndex: w, days: daysInWeek })
  }

  return {
    heatmapWeeks,
    heatmapMonthLabels,
    heatmapStats: {
      activeDays: nonZeroTokenDays.length,
      totalHeatmapTokens: nonZeroTokenDays.reduce((acc, v) => acc + v, 0),
      totalHeatmapSessions,
      maxHeatmapDayTokens,
    },
  }
}

export function computeInsightsAnalytics(
  sessions: ScanSnapshot,
  range: RangeKey,
  pricing: any,
  now = Date.now(),
): InsightsAnalytics {
  const allRows = Array.isArray(sessions?.rows) ? sessions.rows : []
  const selectedCount = typeof sessions?.selected === 'number' ? sessions.selected : allRows.length
  const listed = typeof sessions?.total === 'number' ? sessions.total : allRows.length
  const truncationNotice = listed > selectedCount
    ? `当前共 ${listed} 个会话，本页汇总最近 ${selectedCount} 个`
    : null

  // 计算最早记录时间（与归账口径一致，同时兼容 v5 start 与 v2–v4 旧桶 key；仅用于 range === 'all' 决定日图跨度，封顶 365 天）
  const earliest = allRows.reduce((min: number, r: ScanRow) => {
    if (!r.value) return min
    const candidates: number[] = []
    if (Number.isFinite(r.updatedAt) && (r.updatedAt as number) > 0) candidates.push(r.updatedAt as number)
    for (const d of r.value.days ?? []) {
      const ts = dayBookTimestamp(d)
      if (ts !== null) candidates.push(ts)
    }
    for (const t of r.value.turns ?? []) {
      if (Number.isFinite(t?.start) && t.start > 0) candidates.push(t.start)
    }
    return candidates.length > 0 ? Math.min(min, ...candidates) : min
  }, now)

  const days = range === 'all'
    ? calendarSpanDays(earliest, now, 365)
    : range === '1' ? 1 : Number(range)
  const keys: string[] = calendarDayKeys(now, days)
  const keySet = range === 'all' ? null : new Set(keys)
  const cutoff = range === 'all' ? 0 : rangeCutoff(now, days)

  const byDay = new Map(keys.map(k => [k, { tokens: 0, sessions: 0, models: new Map<string, number>() }]))
  const globalModelAcc = new Map<string, {
    key: string
    model: string
    provider: string
    pricingModel: string
    calls: number
    tokens: number
    input: number
    output: number
    cacheRead: number
    cacheWrite: number
    cacheInput: number
    cacheHitRead: number
    cacheReports: number
    reasoning: number
    reasoningOutput: number
    reasoningReports: number
    modelMs: number
    firstMs: number
    firstSamples: number
    estimates: CostEstimate[]
  }>()

  const validRows: ScanRow[] = []
  const validViews: any[] = []
  const scopedSessions: ScopedSessionRow[] = []
  const sessionEstimates: CostEstimate[] = []

  let totalTokens = 0
  let totalModelMs = 0
  let totalToolMs = 0
  let totalBashMs = 0
  let totalTools = 0
  let totalPrompts = 0
  let totalErrors = 0
  let totalRetries = 0
  let totalCacheInput = 0
  let totalCacheRead = 0
  let totalCacheHitRead = 0
  let totalCacheReports = 0

  for (const row of allRows) {
    const val = row.value
    if (!val) continue
    const sessionModels = buildSessionModelMap(val.models ?? [])
    const sessionExactTotals = collectSessionExactBucketTotals(val.days)
    const collected = collectSessionDaySeries(
      row,
      sessionModels,
      byDay,
      keySet,
      range === 'all' ? keys[keys.length - 1] : null,
      false,
    )

    let active = false
    let sessionWindowTokens = 0
    const contributions: ScaledModelContribution[] = []

    if (range === 'all') {
      active = true
      const totalsTokens = finiteNonNeg(val.totals?.tokens)
      sessionWindowTokens = totalsTokens
      if (sessionModels.size > 0) {
        let modelsSum = 0
        for (const full of sessionModels.values()) {
          modelsSum += full.tokens
          const knownExact = sessionExactTotals.get(full.key)
          const remInput = Math.max(0, full.input - (knownExact?.input ?? 0))
          const remOutput = Math.max(0, full.output - (knownExact?.output ?? 0))
          const remCacheRead = Math.max(0, full.cacheRead - (knownExact?.cacheRead ?? 0))
          const remCacheReports = Math.max(0, full.cacheReports - (knownExact?.cacheReports ?? 0))
          const remReasoning = Math.max(0, full.reasoning - (knownExact?.reasoning ?? 0))
          const remReasoningReports = Math.max(0, full.reasoningReports - (knownExact?.reasoningReports ?? 0))
          // 「全部」范围与窗口模式使用同一按桶口径：未上报缓存的新桶不进入命中率分母。
          const allCacheInput = (knownExact?.reportedCacheInput ?? 0) + (remCacheReports > 0 ? remInput : 0)
          const allCacheHitRead = (knownExact?.reportedCacheHitRead ?? 0) + (remCacheReports > 0 ? remCacheRead : 0)
          const allCacheReports = (knownExact?.cacheReports ?? 0) + remCacheReports
          const allReasoning = (knownExact?.reportedReasoning ?? 0) + (remReasoningReports > 0 || remReasoning > 0 ? remReasoning : 0)
          const allReasoningOutput = (knownExact?.reportedReasoningOutput ?? 0) + (remReasoningReports > 0 || remReasoning > 0 ? remOutput : 0)
          const allReasoningReports = (knownExact?.reasoningReports ?? 0) + remReasoningReports
          contributions.push({
            key: full.key,
            label: full.label,
            provider: full.provider,
            pricingModel: full.model,
            calls: full.calls,
            tokens: full.tokens,
            input: full.input,
            output: full.output,
            cacheRead: full.cacheRead,
            cacheWrite: full.cacheWrite,
            cacheInput: allCacheInput,
            cacheHitRead: allCacheHitRead,
            cacheReports: allCacheReports,
            reasoning: allReasoning,
            reasoningOutput: allReasoningOutput,
            reasoningReports: allReasoningReports,
            modelMs: full.modelMs,
            firstMs: full.firstMs,
            firstSamples: full.firstSamples,
            cost: priceExactUsage(full.model, full.tokens, full.input, full.output, full.cacheRead, full.cacheWrite, pricing),
          })
        }
        // 旧版缓存或未归属模型余量补入未标注项，使 Hero、模型表、环形图总量对齐。
        if (totalsTokens > modelsSum) {
          const remainder = totalsTokens - modelsSum
          const remCost = estimateModelUsage({ model: '', tokens: remainder }, pricing) as CostEstimate
          contributions.push({
            key: UNATTRIBUTED_KEY,
            label: routeLabel(undefined),
            provider: '',
            pricingModel: '',
            calls: 0,
            tokens: remainder,
            input: 0,
            output: 0,
            cacheRead: 0,
            cacheWrite: 0,
            cacheInput: 0,
            cacheHitRead: 0,
            cacheReports: 0,
            reasoning: 0,
            reasoningOutput: 0,
            reasoningReports: 0,
            modelMs: 0,
            firstMs: 0,
            firstSamples: 0,
            cost: { ...remCost, approximate: false },
          })
        } else if (modelsSum > totalsTokens) {
          sessionWindowTokens = modelsSum
        }
      } else if (totalsTokens > 0) {
        const totalsInput = finiteNonNeg(val.totals?.input)
        const totalsOutput = finiteNonNeg(val.totals?.output)
        const totalsCacheRead = finiteNonNeg(val.totals?.cacheRead)
        const totalsCacheWrite = finiteNonNeg(val.totals?.cacheWrite)
        const totalsCacheReports = readCacheReports(val.totals)
        const totalsReasoning = finiteNonNeg(val.totals?.reasoning)
        const totalsReasoningReports = finiteNonNeg(val.totals?.reasoningReports)
        const totalsCost = priceExactUsage(
          '',
          totalsTokens,
          totalsInput,
          totalsOutput,
          totalsCacheRead,
          totalsCacheWrite,
          pricing,
        )
        contributions.push({
          key: UNATTRIBUTED_KEY,
          label: routeLabel(undefined),
          provider: '',
          pricingModel: '',
          calls: finiteNonNeg(val.totals?.calls),
          tokens: totalsTokens,
          input: totalsInput,
          output: totalsOutput,
          cacheRead: totalsCacheRead,
          cacheWrite: totalsCacheWrite,
          cacheInput: totalsCacheReports > 0 ? totalsInput : 0,
          cacheHitRead: totalsCacheReports > 0 ? totalsCacheRead : 0,
          cacheReports: totalsCacheReports,
          reasoning: totalsReasoning,
          reasoningOutput: totalsReasoningReports > 0 || totalsReasoning > 0 ? totalsOutput : 0,
          reasoningReports: totalsReasoningReports,
          modelMs: finiteNonNeg(val.totals?.modelMs),
          firstMs: finiteNonNeg(val.totals?.firstMs),
          firstSamples: finiteNonNeg(val.totals?.firstSamples),
          cost: totalsCost,
        })
      }
    } else if (collected.matched) {
      active = true
      sessionWindowTokens = collected.windowTokens
      for (const acc of collected.modelAccs.values()) {
        contributions.push(
          resolveWindowContribution(acc, sessionModels.get(acc.key), sessionExactTotals.get(acc.key), pricing),
        )
      }
    }

    if (!active) continue

    validRows.push(row)
    validViews.push(val)
    totalTokens += sessionWindowTokens
    totalPrompts += finiteNonNeg(val.prompts)
    totalModelMs += finiteNonNeg(val.totals?.modelMs)
    totalToolMs += finiteNonNeg(val.totals?.toolMs)
    totalBashMs += finiteNonNeg(val.totals?.bashMs)
    totalTools += finiteNonNeg(val.totals?.tools)
    totalErrors += finiteNonNeg(val.totals?.toolErrors)
    totalRetries += finiteNonNeg(val.totals?.retries)

    let sessionWindowCacheInput = 0
    let sessionWindowCacheHitRead = 0
    let sessionWindowCacheReports = 0
    let topContribution: ScaledModelContribution | null = null

    for (const c of contributions) {
      totalCacheInput += c.cacheInput
      totalCacheRead += c.cacheRead
      totalCacheHitRead += c.cacheHitRead
      totalCacheReports += c.cacheReports
      sessionWindowCacheInput += c.cacheInput
      sessionWindowCacheHitRead += c.cacheHitRead
      sessionWindowCacheReports += c.cacheReports
      if (
        topContribution === null
        || c.tokens > topContribution.tokens
        || (c.tokens === topContribution.tokens && c.calls > topContribution.calls)
      ) {
        topContribution = c
      }

      let acc = globalModelAcc.get(c.key)
      if (!acc) {
        acc = {
          key: c.key,
          model: c.label,
          provider: c.provider,
          pricingModel: c.pricingModel,
          calls: 0,
          tokens: 0,
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          cacheInput: 0,
          cacheHitRead: 0,
          cacheReports: 0,
          reasoning: 0,
          reasoningOutput: 0,
          reasoningReports: 0,
          modelMs: 0,
          firstMs: 0,
          firstSamples: 0,
          estimates: [],
        }
        globalModelAcc.set(c.key, acc)
      }
      acc.calls += c.calls
      acc.tokens += c.tokens
      acc.input += c.input
      acc.output += c.output
      acc.cacheRead += c.cacheRead
      acc.cacheWrite += c.cacheWrite
      acc.cacheInput += c.cacheInput
      acc.cacheHitRead += c.cacheHitRead
      acc.cacheReports += c.cacheReports
      acc.reasoning += c.reasoning
      acc.reasoningOutput += c.reasoningOutput
      acc.reasoningReports += c.reasoningReports
      acc.modelMs += c.modelMs
      acc.firstMs += c.firstMs
      acc.firstSamples += c.firstSamples
      acc.estimates.push(c.cost)
    }

    const sessionCost = combineEstimates(contributions.map(c => c.cost))
    sessionEstimates.push(sessionCost)

    const { title, shortId } = sessionDisplayTitle(row)
    const sModelMs = finiteNonNeg(val.totals?.modelMs)
    const sToolMs = finiteNonNeg(val.totals?.toolMs)
    scopedSessions.push({
      row,
      sessionId: row.sessionId,
      title,
      shortId,
      cwd: row.cwd ?? val.cwd ?? null,
      primaryModel: topContribution?.label ?? (val.models?.[0] ? routeLabel(val.models[0]) : routeLabel(undefined)),
      windowTokens: sessionWindowTokens,
      windowCost: sessionCost,
      windowCostUsd: sessionCost.status === 'unknown' ? null : sessionCost.usd,
      modelMs: sModelMs,
      toolMs: sToolMs,
      totalMs: sModelMs + sToolMs,
      tools: finiteNonNeg(val.totals?.tools),
      toolErrors: finiteNonNeg(val.totals?.toolErrors),
      retries: finiteNonNeg(val.totals?.retries),
      firstMs: finiteNonNeg(val.totals?.firstMs),
      firstSamples: finiteNonNeg(val.totals?.firstSamples),
      // 复用同一窗口账本中已上报缓存的分项计算会话缓存命中，绝不混入窗口外或未上报分项。
      cacheHitPct: calcCacheHitPct(sessionWindowCacheInput, sessionWindowCacheHitRead, sessionWindowCacheReports),
    })
  }

  const estimatedCost = combineEstimates(sessionEstimates)

  // 生成模型对比表数据
  const preliminaryModels = [...globalModelAcc.values()].map(acc => {
    const cost = combineEstimates(acc.estimates)
    const costUsd = cost.status === 'unknown' ? null : cost.usd
    const genTokens = acc.reasoning + acc.reasoningOutput
    const reasoningPct = acc.reasoning > 0 && genTokens > 0
      ? Math.round((acc.reasoning / genTokens) * 100)
      : acc.reasoningReports > 0 && genTokens > 0
        ? 0
        : null
    return {
      key: acc.key,
      model: acc.model,
      provider: acc.provider,
      pricingModel: acc.pricingModel,
      calls: acc.calls > 0 ? Math.max(1, Math.round(acc.calls)) : 0,
      tokens: acc.tokens,
      input: acc.input,
      output: acc.output,
      cacheRead: acc.cacheRead,
      cacheWrite: acc.cacheWrite,
      cacheReports: acc.cacheReports,
      reasoning: acc.reasoning,
      reasoningReports: acc.reasoningReports,
      modelMs: acc.modelMs,
      firstMs: acc.firstMs,
      firstSamples: acc.firstSamples,
      cost,
      costUsd,
      avgFirstMs: acc.firstSamples > 0 ? acc.firstMs / acc.firstSamples : null,
      cacheHitPct: calcCacheHitPct(acc.cacheInput, acc.cacheHitRead, acc.cacheReports),
      reasoningPct,
    }
  })

  const pricedTotalUsd = preliminaryModels.reduce((s, m) => s + (m.costUsd ?? 0), 0)
  const modelRows: ModelComparisonRow[] = preliminaryModels.map(m => ({
    ...m,
    costSharePct: m.costUsd !== null && pricedTotalUsd > 0 ? (m.costUsd / pricedTotalUsd) * 100 : null,
  }))

  // 稳定颜色映射（按主键映射，保证图例、日图、热力图同模型同色且斜杠不冲突）
  const colorRank = [...modelRows].sort((a, b) => (b.costUsd ?? -1) - (a.costUsd ?? -1) || b.tokens - a.tokens)
  const colorMap = new Map<string, string>()
  colorRank.forEach((m, idx) => colorMap.set(m.key, PALETTE[idx % PALETTE.length]))
  const colorOf = (key: string) => {
    const existing = colorMap.get(key)
    if (existing) return existing
    const nextColor = PALETTE[colorMap.size % PALETTE.length]
    colorMap.set(key, nextColor)
    return nextColor
  }

  const costDonut = buildDonutData(modelRows, 'cost', colorOf)
  const tokenDonut = buildDonutData(modelRows, 'tokens', colorOf)

  // 每日活动序列
  const todayStr = dayKey(now)
  const yesterdayStr = yesterdayKey(now)
  const daySeries: DayPoint[] = keys.map(key => {
    const bucket = byDay.get(key) ?? { tokens: 0, sessions: 0, models: new Map<string, number>() }
    const segments = [...bucket.models.entries()]
      .filter(([, tokens]) => tokens > 0)
      .map(([modelKey, tokens]) => ({
        key: modelKey,
        model: displayLabelForKey(modelKey),
        tokens,
        color: colorOf(modelKey),
      }))
      .sort((a, b) => b.tokens - a.tokens)
    const dayTotal = segments.reduce((s, x) => s + x.tokens, 0)
    const segsWithPct: DaySegment[] = segments.map(seg => ({
      ...seg,
      pct: dayTotal > 0 ? Math.round((seg.tokens / dayTotal) * 100) : 0,
    }))
    const dObj = new Date(`${key}T00:00:00`)
    const weekdayStr = WEEKDAYS[dObj.getDay()]
    const isToday = key === todayStr
    const isYesterday = key === yesterdayStr
    const label = range === '7'
      ? (isToday ? '今天' : isYesterday ? '昨天' : weekdayStr)
      : (key.endsWith('01') || key.endsWith('05') || key.endsWith('10') || key.endsWith('15') || key.endsWith('20') || key.endsWith('25') ? dayLabel(key) : '')
    return {
      key,
      label,
      weekday: weekdayStr,
      isToday,
      isYesterday,
      total: dayTotal,
      sessions: bucket.sessions,
      segments: segsWithPct,
    }
  })
  const dayMax = Math.max(1, ...daySeries.map(d => d.total))

  const chartTokensTotal = daySeries.reduce((sum, d) => sum + d.total, 0)
  const omittedTokens = range === 'all' ? Math.max(0, Math.round(totalTokens - chartTokensTotal)) : 0
  const chartCoverage: ChartCoverage = {
    truncated: range === 'all' && omittedTokens > 0,
    coveredDays: keys.length,
    startKey: keys[0] ?? todayStr,
    endKey: keys[keys.length - 1] ?? todayStr,
    omittedTokens,
  }

  const activeModelMap = new Map<string, number>()
  for (const d of daySeries) {
    for (const s of d.segments) {
      activeModelMap.set(s.key, (activeModelMap.get(s.key) ?? 0) + s.tokens)
    }
  }
  const activeRangeTotal = [...activeModelMap.values()].reduce((a, b) => a + b, 0)
  const activeRangeModels = [...activeModelMap.entries()]
    .map(([modelKey, tokens]) => ({
      key: modelKey,
      model: displayLabelForKey(modelKey),
      tokens,
      color: colorOf(modelKey),
      pct: activeRangeTotal > 0 ? Math.round((tokens / activeRangeTotal) * 100) : 0,
    }))
    .sort((a, b) => b.tokens - a.tokens)

  // 近 26 周固定热力图（与顶部时间范围独立，与日图共享 days 桶归账逻辑）
  const heatmap = buildHeatmap(allRows, now, todayStr, colorOf)

  // 故障排查列表（仅保留有报错或重试的会话，按严重度降序）
  const errorSessions = scopedSessions
    .filter(s => s.toolErrors > 0 || s.retries > 0)
    .sort((a, b) => (b.toolErrors * 100 + b.retries) - (a.toolErrors * 100 + a.retries) || b.windowTokens - a.windowTokens)
    .slice(0, 12)

  // 三大消耗排行榜：工具 / Skill / 工作区
  const toolRowsAll = mergeTools(validViews)
  const skillRowsAll = mergeSkills(validViews)
  const workspaceAll = mergeWorkspaces(validRows)
  const toolRank = toolRowsAll.slice(0, 8)
  const skillRank = skillRowsAll.slice(0, 8)
  const workspaceRank = workspaceAll.slice(0, 8)
  const toolTokensSum = toolRowsAll.reduce((s: number, t: any) => s + (t.stepTokens ?? 0), 0) || 1
  const skillTokensSum = skillRowsAll.reduce((s: number, t: any) => s + (t.stepTokens ?? 0), 0) || 1
  const workspaceTokensSum = workspaceAll.reduce((s: number, w: any) => s + (w.tokens ?? 0), 0) || 1
  const workspaceCosts = new Map<string, CostEstimate>(
    workspaceRank.map((w: any) => [
      w.cwd,
      combineEstimates((w.modelRows ?? []).map((mr: any) => estimateModelUsage(mr, pricing) as CostEstimate)),
    ]),
  )

  const highlights: string[] = []
  for (const t of toolRowsAll) {
    if ((t.errors ?? 0) > 0) highlights.push(`「${t.name}」报错 ${t.errors} 次`)
  }
  const ghostSkill = skillRowsAll.find((s: any) => (s.userCalls ?? 0) === 0 && (s.modelCalls ?? 0) > 0)
  if (ghostSkill) highlights.push(`「${ghostSkill.name}」仅由模型调用，尚未手动唤起`)
  let bigInjectAvg = 0
  let bigInjectName = ''
  for (const s of skillRowsAll) {
    const calls = (s.modelCalls ?? 0) + (s.userCalls ?? 0)
    if (calls > 0 && (s.injectedChars ?? 0) / calls > bigInjectAvg) {
      bigInjectAvg = (s.injectedChars ?? 0) / calls
      bigInjectName = s.name
    }
  }
  if (bigInjectAvg >= 1024) {
    highlights.push(`「${bigInjectName}」每次注入约 ${fmtCompact(Math.round(bigInjectAvg))} 字`)
  }
  const topWorkspace = workspaceAll[0] ?? null
  const topWorkspacePct = topWorkspace ? Math.round((topWorkspace.tokens / workspaceTokensSum) * 100) : 0
  if (topWorkspace) highlights.push(`最费项目「${topWorkspace.label}」占 ${topWorkspacePct}%`)

  // 会话形态分布：每轮工具调用次数分桶
  const shapeBuckets = new Array(6).fill(0)
  let scopedTurns = 0
  for (const v of validViews) {
    for (const t of v.turns ?? []) {
      if (!Number.isFinite(t?.start) || t.start < cutoff || t.start > now + 60000) continue
      scopedTurns++
      const n = t.tools ?? 0
      shapeBuckets[n < 1 ? 0 : n <= 2 ? 1 : n <= 5 ? 2 : n <= 10 ? 3 : n <= 20 ? 4 : 5]++
    }
  }
  const shapeMax = Math.max(1, ...shapeBuckets)

  return {
    validCount: validRows.length,
    listed,
    selectedCount,
    truncationNotice,
    totalTokens,
    estimatedCost,
    totalModelMs,
    totalToolMs,
    totalBashMs,
    totalFileMs: Math.max(0, totalToolMs - totalBashMs),
    totalTools,
    totalPrompts,
    totalCacheRead,
    totalCacheReports,
    cacheHitPct: calcCacheHitPct(totalCacheInput, totalCacheHitRead, totalCacheReports),
    reliability: summarizeReliability(totalErrors, totalRetries),
    modelRows,
    costDonut,
    tokenDonut,
    daySeries,
    dayMax,
    chartCoverage,
    activeRangeModels,
    heatmapWeeks: heatmap.heatmapWeeks,
    heatmapMonthLabels: heatmap.heatmapMonthLabels,
    heatmapStats: heatmap.heatmapStats,
    errorSessions,
    scopedSessions,
    maxSessionTokens: Math.max(1, ...scopedSessions.map(s => s.windowTokens)),
    toolRank,
    skillRank,
    workspaceRank,
    workspaceCosts,
    toolTokensSum,
    skillTokensSum,
    workspaceTokensSum,
    highlights,
    topWorkspace,
    topWorkspacePct,
    workspaceCount: workspaceAll.length,
    scopedTurns,
    shapeBuckets,
    shapeMax,
  }
}

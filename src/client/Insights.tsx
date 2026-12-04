import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
// Untyped local ESM helpers: single .mjs source kept for node tests.
// @ts-ignore TS7016: no declarations for the local .mjs module
import { alertsOf, DEFAULT_LIMITS, limitsOf, scanSessions, workspaceLabel } from '../insights/presentation.mjs'
// @ts-ignore TS7016: no declarations for the local .mjs module
import { calendarSpanDays } from '../insights/calendar.mjs'
// @ts-ignore TS7016: no declarations for the local .mjs module
import { estimateFromInsights, formatEstimate, formatEstimateNote, formatUsd, mergePricing, defaultPricing, readStoredOverride } from '../insights/pricing.mjs'
// @ts-ignore TS7016: no declarations for the local .mjs module
import { costCopy } from '../insights/i18n.mjs'
import type { InsightsView } from '../insights/projection.ts'
import type { ContextReading } from './context-reading.ts'
import {
  computeInsightsAnalytics,
  computeStackedLineChart,
  dayLabel,
  fmt,
  fmtCompact,
  fmtDuration,
  routeLabel,
  sortModelRows,
  sortSessionRows,
  type ChartCoverage,
  type DayPoint,
  type DonutData,
  type DonutMetric,
  type HeatmapDay,
  type InsightsAnalytics,
  type ModelComparisonRow,
  type ModelSortKey,
  type RangeKey,
  type ScanSnapshot,
  type ScopedSessionRow,
  type SessionSortKey,
  type SortDir,
} from './insights-analytics.ts'
import { PricingEditor } from './PricingEditor.tsx'
import css from './Insights.module.css'
import { TimingPanel } from './TimingPanel.tsx'
import { logError } from '../log.ts'

type Limits = { silenceSeconds: number; reasoningSeconds: number }
type Evidence = { id?: string; kind?: string; turn: number; steps: number[]; seqs: number[] }
type SettingsTab = 'overview' | 'details' | 'config'

function estimateMetaNote(result: { status?: string; approximate?: boolean } | null | undefined): string {
  return [
    formatEstimateNote(result, 'zh'),
    result?.approximate ? '含历史桶按 Token 比例近似估算' : '',
  ].filter(Boolean).join(' · ')
}

const STORAGE = 'dsh-watcher:insights-display:v1'
const HUD_EXPANDED_KEY = 'dsh-watcher:hud-expanded'
const COST_COPY = costCopy('zh')
const SORT_BTN_ARIA: Record<string, string> = { 'aria-description': '可点击排序' }

const SETTINGS_TABS: ReadonlyArray<{ key: SettingsTab; label: string }> = [
  { key: 'overview', label: '概览与趋势' },
  { key: 'details', label: '消耗明细' },
  { key: 'config', label: '配置与价格表' },
]

const RANGE_OPTIONS: ReadonlyArray<{ key: RangeKey; label: string }> = [
  { key: '1', label: '今天' },
  { key: '7', label: '近 7 天' },
  { key: '30', label: '近 30 天' },
  { key: '180', label: '近 6 个月' },
  { key: 'all', label: '全部' },
]

function safeLocalStorage(): Storage | undefined {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}

function readLimits(): Limits {
  try {
    return limitsOf(JSON.parse(safeLocalStorage()?.getItem(STORAGE) ?? '{}'))
  } catch {
    return { ...DEFAULT_LIMITS }
  }
}

function useLimits() {
  const [limits, setLimits] = useState(readLimits)
  useEffect(() => {
    const update = () => setLimits(readLimits())
    window.addEventListener('watcher-insights-settings', update)
    return () => window.removeEventListener('watcher-insights-settings', update)
  }, [])
  return limits
}

function usePricingTable() {
  const [table, setTable] = useState(() => mergePricing(defaultPricing(), readStoredOverride(safeLocalStorage())))
  useEffect(() => {
    const update = () => setTable(mergePricing(defaultPricing(), readStoredOverride(safeLocalStorage())))
    window.addEventListener('watcher-pricing-settings', update)
    return () => window.removeEventListener('watcher-pricing-settings', update)
  }, [])
  return table
}

type SurfaceTotals = { system: number; tools: number; memory: number; files: number; results: number; conversation: number; total: number }

const SURFACE_BUCKETS: ReadonlyArray<{ key: keyof Omit<SurfaceTotals, 'total'>; label: string; color: string }> = [
  { key: 'system', label: '系统', color: '#8b5cf6' },
  { key: 'tools', label: '工具', color: '#0ea5e9' },
  { key: 'memory', label: '记忆', color: '#f59e0b' },
  { key: 'files', label: '文件', color: '#22c55e' },
  { key: 'results', label: '工具结果', color: '#ec4899' },
  { key: 'conversation', label: '对话', color: '#6366f1' },
]

function SurfaceBar({ surface }: { surface: SurfaceTotals }) {
  return (
    <span className={css.compBar} role="img" aria-label="提示词构成">
      {SURFACE_BUCKETS.filter(b => surface[b.key] > 0).map(b => (
        <i
          key={b.key}
          style={{ flexGrow: surface[b.key], background: b.color }}
          title={`${b.label} ~${fmtCompact(surface[b.key])}`}
        />
      ))}
    </span>
  )
}

function effortLabel(effort: string | null | undefined): string {
  if (!effort) return ''
  const map: Record<string, string> = { high: '高', medium: '中', low: '低' }
  return map[effort.toLowerCase()] ?? effort
}

type ChartAnchor = {
  el: Element
  ratioX: number
  ratioY: number
  side: 'above' | 'below'
}

const TOOLTIP_MARGIN = 8
const TOOLTIP_GAP = 12

/** 图表悬浮卡片：通过 Portal 挂载到 body，按视口坐标定位避免被面板裁剪。 */
function ChartTooltip({ anchor, children }: { anchor: ChartAnchor | null; children: ReactNode }) {
  const cardRef = useRef<HTMLDivElement | null>(null)
  useLayoutEffect(() => {
    const card = cardRef.current
    if (card === null || anchor === null) return
    const place = () => {
      const rect = anchor.el.getBoundingClientRect()
      const width = card.offsetWidth
      const height = card.offsetHeight
      const viewportWidth = document.documentElement.clientWidth
      const viewportHeight = document.documentElement.clientHeight
      const pointX = rect.left + rect.width * anchor.ratioX
      const pointY = rect.top + rect.height * anchor.ratioY
      const left = Math.min(
        Math.max(pointX - width / 2, TOOLTIP_MARGIN),
        Math.max(TOOLTIP_MARGIN, viewportWidth - width - TOOLTIP_MARGIN),
      )
      const above = pointY - height - TOOLTIP_GAP
      const below = pointY + TOOLTIP_GAP
      const fitsAbove = above >= TOOLTIP_MARGIN
      const fitsBelow = below + height <= viewportHeight - TOOLTIP_MARGIN
      const preferred = anchor.side === 'above' ? above : below
      const flipped = anchor.side === 'above' ? below : above
      const chosen = anchor.side === 'above'
        ? (fitsAbove ? preferred : flipped)
        : (fitsBelow ? preferred : flipped)
      const top = Math.min(
        Math.max(chosen, TOOLTIP_MARGIN),
        Math.max(TOOLTIP_MARGIN, viewportHeight - height - TOOLTIP_MARGIN),
      )
      card.style.left = `${Math.round(left)}px`
      card.style.top = `${Math.round(top)}px`
      card.style.visibility = 'visible'
    }
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [anchor])
  if (anchor === null) return null
  return createPortal(
    <div ref={cardRef} className={`${css.chartTooltipBox} ${css.chartTooltipPortal}`}>
      {children}
    </div>,
    document.body,
  )
}

function DayTooltipContent({
  dateKey,
  badge,
  total,
  sessions,
  segments,
  emptyLabel,
}: {
  dateKey: string
  badge: string
  total: number
  sessions: number
  segments: ReadonlyArray<{ key?: string; model: string; tokens: number; color: string; pct: number }>
  emptyLabel?: string
}) {
  return (
    <>
      <div className={css.chartTooltipDate}>
        <span>{dateKey}</span>
        <span className={css.chartTooltipDateBadge}>{badge}</span>
      </div>
      <div className={css.chartTooltipTotal}>
        {total > 0 ? (
          <>
            {fmtCompact(total)} <span className={css.chartTooltipUnit}>Token</span>
            <span className={css.chartTooltipSessions}>· {sessions} 个会话</span>
          </>
        ) : (
          <span className={css.chartTooltipEmpty}>{emptyLabel ?? '当日无记录'}</span>
        )}
      </div>
      {segments.length > 0 ? <div className={css.chartTooltipDivider} /> : null}
      <div className={css.chartTooltipModelList}>
        {segments.map(seg => (
          <div key={seg.key ?? seg.model} className={css.chartTooltipModelRow}>
            <div className={css.chartTooltipModelLeft}>
              <i className={css.chartTooltipModelDot} style={{ background: seg.color }} />
              <span className={css.chartTooltipModelName} title={seg.model}>{seg.model}</span>
            </div>
            <span className={css.chartTooltipModelRight}>
              {fmtCompact(seg.tokens)} ({seg.pct}%)
            </span>
          </div>
        ))}
      </div>
    </>
  )
}

function CopyIdButton({ sessionId }: { sessionId: string }) {
  const [copied, setCopied] = useState(false)
  const handleCopy = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(sessionId).then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 1800)
      }).catch(() => {})
    }
  }
  return (
    <button
      type="button"
      className={css.copyIdBtn}
      onClick={handleCopy}
      aria-label={`复制会话 ID ${sessionId}`}
    >
      {copied ? '已复制' : '复制 ID'}
    </button>
  )
}

/** 界面 1b：会话内嵌遥测 HUD（默认紧凑 2 行常驻条，可展开耗时与提示词构成明细）。 */
export function SessionInsights({ value, reading, now, running, waiting, onEvidence }: {
  value: InsightsView | undefined; reading?: ContextReading | null; now: number; running: boolean; waiting: boolean; onEvidence: (e: Evidence) => void
}) {
  const limits = useLimits()
  const pricing = usePricingTable()
  const [scope, setScope] = useState<'turn' | 'session'>('turn')
  const [modelFilter, setModelFilter] = useState<'all' | number>('all')
  const [detailsOpen, setDetailsOpen] = useState(() => {
    try { return globalThis.localStorage?.getItem(HUD_EXPANDED_KEY) === '1' } catch { return false }
  })

  if (!value) return null

  const toggleDetails = () => {
    setDetailsOpen(open => {
      const next = !open
      try { globalThis.localStorage?.setItem(HUD_EXPANDED_KEY, next ? '1' : '0') } catch {}
      return next
    })
  }

  const isMultiModel = (value.models?.length ?? 0) > 1
  const selectedModel = scope === 'session' && modelFilter !== 'all' && value.models[modelFilter]
    ? value.models[modelFilter]
    : undefined
  const stats = scope === 'turn' && value.turn
    ? value.turn.stats
    : (selectedModel ?? value.totals)
  const alerts = alertsOf(value, now, { running, waiting, limits })
  const currentRoute = value.turn?.route ?? (value.models && value.models.length > 0 ? value.models[0] : undefined)
  const displayRoute = scope === 'session' && selectedModel ? selectedModel : currentRoute
  const totalIn = (stats.input ?? 0) + (stats.cacheRead ?? 0)
  const cachePct = totalIn > 0 ? Math.round(((stats.cacheRead ?? 0) / totalIn) * 100) : 0
  const cacheKnown = (stats.cacheReports ?? 0) > 0
  const estimate = estimateFromInsights(value, stats, scope, selectedModel, currentRoute, pricing)
  const costText = formatEstimate(estimate, 'zh')
  const costNote = formatEstimateNote(estimate, 'zh')
  const costTitle = [
    `${COST_COPY.estimatedCost}: ${costText}`,
    costNote,
    COST_COPY.estimateNotBill,
  ].filter(Boolean).join(' · ')

  const ctx = value.context ?? undefined
  const surface = ctx?.surface
  // 水面优先读取宿主上下文计量；不可用时退回 Watcher 本地估算。
  const level = reading ?? (ctx === undefined ? null : { tokens: ctx.projected, window: ctx.window, exact: false, source: 'estimate' as const, partial: ctx.surface.partial })
  const ctxPct = level?.window ? Math.min(100, Math.round((level.tokens / level.window) * 100)) : null
  const hostSurface = level?.source === 'host'
  const levelMark = level?.exact === true ? '●' : '○'
  const levelTitle = level === null
    ? ''
    : level.source === 'host'
      ? level.exact
        ? '上下文水面：宿主上下文指示的同一数值，最近一发请求的厂商上报提示词 ●'
        : '上下文水面：宿主上下文指示的同一数值，厂商上报的最近一发提示词加上之后增减部分（如压缩）的估算 ○'
      : `上下文水面：按内容长度估算 ○，宿主上下文指示不可读时使用${level.partial ? '；部分历史未载入，数值可能不准' : ''}`
  const surfaceTotal = Math.max(1, surface?.total ?? 0)
  const compHint = (() => {
    if (surface === undefined) return null
    if (surface.partial) return '部分历史未载入，构成可能不准'
    const share = (k: keyof Omit<SurfaceTotals, 'total'>) => surface[k] / surfaceTotal
    if (share('memory') > 0.25 && surface.memory > 20000) return `记忆类内容占 ${Math.round(share('memory') * 100)}% — MEMORY.md / AGENTS.md 偏大，可考虑精简`
    if (share('tools') > 0.3 && surface.tools > 20000) return `工具清单占 ${Math.round(share('tools') * 100)}% — 启用插件或工具较多时会推高每发成本`
    if (share('results') > 0.4 && surface.results > 30000) return `工具结果占 ${Math.round(share('results') * 100)}% — 长输出可落盘后再引用`
    return null
  })()

  return (
    <section className={css.hudBox} aria-label="会话遥测概览" data-expanded={detailsOpen ? '' : undefined}>
      {/* 第 1 行：范围切换 + 当前模型与思考强度 + 总 Token + 估算费用 + 明细切换 */}
      <div className={css.hudTop}>
        <div className={css.hudTopLeft}>
          <div className={css.scopeGroup} role="group" aria-label="统计范围切换">
            <button
              type="button"
              className={css.scopeBtn}
              aria-pressed={scope === 'turn'}
              data-active={scope === 'turn' ? '' : undefined}
              onClick={() => { setScope('turn'); setModelFilter('all') }}
            >
              本轮
            </button>
            <button
              type="button"
              className={css.scopeBtn}
              aria-pressed={scope === 'session'}
              data-active={scope === 'session' ? '' : undefined}
              onClick={() => setScope('session')}
            >
              全会话
            </button>
          </div>
          {displayRoute?.model ? (
            <span className={css.currentModelTag} title={routeLabel(displayRoute)}>
              <strong className={css.modelTagText}>{routeLabel(displayRoute)}</strong>
              {displayRoute.effort ? (
                <span className={css.effortTag}>思考 {effortLabel(displayRoute.effort)}</span>
              ) : null}
            </span>
          ) : null}
        </div>
        <div className={css.hudTopRight}>
          <span className={css.tokenStat}>
            <strong>{fmtCompact(stats.tokens ?? 0)}</strong> Token
          </span>
          <span className={css.costStat} title={costTitle} aria-label={`${COST_COPY.estimatedCost}: ${costText}`}>
            {COST_COPY.estimatedCost} <strong>{costText}</strong>
          </span>
          <button
            type="button"
            className={css.detailsToggleBtn}
            aria-expanded={detailsOpen}
            onClick={toggleDetails}
          >
            <span>明细</span>
            <span className={css.collapseChevron} aria-hidden="true">▾</span>
          </button>
        </div>
      </div>

      {/* 第 2 行：常驻水面条与单个缓存命中标识 */}
      {level !== null ? (
        <div className={css.ctxRow} title={`${levelTitle}。● 为厂商或日志精确值，○ 为估算`}>
          <span className={css.ctxLabel}>水面</span>
          <span className={css.ctxGauge} aria-hidden="true">
            <i style={{ width: `${ctxPct ?? 0}%` }} data-hot={ctxPct !== null && ctxPct >= 85 ? '' : undefined} />
          </span>
          <span className={css.ctxNums}>
            {ctxPct === null ? '—' : `${ctxPct}%`}
            <em>
              {' · '}
              {fmtCompact(level.tokens)}
              {level.window ? ` / ${fmtCompact(level.window)}` : ''}
              {' '}
              {levelMark}
            </em>
          </span>
          {totalIn > 0 ? (
            <span
              className={css.ctxCache}
              title={cacheKnown ? '已上报前缀缓存命中率' : '厂商未上报缓存桶，命中率未知'}
            >
              {cacheKnown ? `缓存 ${cachePct}%` : '缓存 未上报'}
            </span>
          ) : null}
          {level.partial ? <span className={css.ctxPartial}>· 部分历史未载入</span> : null}
        </div>
      ) : null}

      {/* 告警条：始终可见，即使明细收起 */}
      {alerts.length > 0 ? (
        <div className={css.alertSection} aria-live="polite">
          {alerts.map((a: Evidence & { id: string; title: string; detail: string; kind?: string }) => {
            const isRepeat = a.kind === 'repeated-failure' || a.id.startsWith('repeat')
            const isSilence = a.id === 'silence'
            const isReason = a.id === 'reasoning-span'
            const tag = isRepeat ? '连续报错' : isSilence ? '等待模型输出' : isReason ? '可见推理较长' : '异常'
            return (
              <div key={a.id} className={`${css.alertCard} ${isRepeat ? css.alertCardDanger : css.alertCardWarn}`}>
                <div className={css.alertLeft}>
                  <span className={`${css.alertTag} ${isRepeat ? css.tagDanger : css.tagWarn}`}>{tag}</span>
                  <div className={css.alertTexts}>
                    <strong className={css.alertMainText}>{a.title}</strong>
                    <span className={css.alertSubText}>{a.detail}</span>
                  </div>
                </div>
                <button type="button" className={css.alertActionBtn} onClick={() => onEvidence(a)}>定位现场</button>
              </div>
            )
          })}
        </div>
      ) : null}

      {/* 明细展开区：多模型切换 + TimingPanel + 提示词构成 */}
      {detailsOpen ? (
        <div className={css.hudDetails}>
          {scope === 'session' && isMultiModel ? (
            <div className={css.modelTabBar} role="group" aria-label="多模型筛选">
              <button
                type="button"
                className={css.modelTabBtn}
                aria-pressed={modelFilter === 'all'}
                data-active={modelFilter === 'all' ? '' : undefined}
                onClick={() => setModelFilter('all')}
              >
                全部模型汇总 ({value.models.length})
              </button>
              {value.models.map((m: any, idx: number) => (
                <button
                  type="button"
                  key={`${routeLabel(m)}-${idx}`}
                  className={css.modelTabBtn}
                  aria-pressed={modelFilter === idx}
                  data-active={modelFilter === idx ? '' : undefined}
                  onClick={() => setModelFilter(idx)}
                  title={routeLabel(m)}
                >
                  {routeLabel(m)} ({m.calls}次)
                </button>
              ))}
            </div>
          ) : null}
          <div className={css.hudBody}>
            <TimingPanel stats={stats} scope={scope} />
            {ctx === undefined || surface === undefined ? null : (
              <div className={css.compBlock}>
                <div className={css.compHead}>
                  <span className={css.compTitle}>提示词里装着什么</span>
                  <span className={css.compNote}>{hostSurface
                    ? `Harness 会话水面的比例，不含会话外压缩${surface.partial ? ' · 可能不准' : ''}`
                    : `~按内容长度估算${surface.partial ? ' · 部分历史未载入，可能不准' : ''}`}</span>
                </div>
                <SurfaceBar surface={surface} />
                <div className={css.compLegend}>
                  {SURFACE_BUCKETS.map(b => {
                    const v = surface[b.key]
                    if (v <= 0) return null
                    const amount = hostSurface ? null : <strong>{fmtCompact(v)}</strong>
                    return (
                      <span key={b.key} className={css.compItem}>
                        <i style={{ background: b.color }} aria-hidden="true" />
                        {b.label} {amount} {Math.round((v / surfaceTotal) * 100)}%
                      </span>
                    )
                  })}
                </div>
                {compHint === null ? null : <div className={css.compHint}>{compHint}</div>}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </section>
  )
}

const MODEL_COLUMNS: ReadonlyArray<{
  key: ModelSortKey
  label: string
  align: 'left' | 'right'
  defaultDir: SortDir
}> = [
  { key: 'model', label: '模型', align: 'left', defaultDir: 'asc' },
  { key: 'calls', label: '调用数', align: 'right', defaultDir: 'desc' },
  { key: 'tokens', label: 'Token', align: 'right', defaultDir: 'desc' },
  { key: 'cost', label: '估算费用', align: 'right', defaultDir: 'desc' },
  { key: 'costShare', label: '费用占比', align: 'right', defaultDir: 'desc' },
  { key: 'avgFirstMs', label: '平均首响应', align: 'right', defaultDir: 'asc' },
  { key: 'cacheHitPct', label: '缓存命中', align: 'right', defaultDir: 'desc' },
  { key: 'reasoningPct', label: '推理占比', align: 'right', defaultDir: 'desc' },
]

function ModelComparisonTable({ rows }: { rows: readonly ModelComparisonRow[] }) {
  const titleId = useId()
  const [sortKey, setSortKey] = useState<ModelSortKey>('cost')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [announcement, setAnnouncement] = useState('')

  const sorted = useMemo(() => sortModelRows(rows, sortKey, sortDir), [rows, sortKey, sortDir])

  const handleSort = (col: (typeof MODEL_COLUMNS)[number]) => {
    const nextDir: SortDir = sortKey === col.key
      ? (sortDir === 'asc' ? 'desc' : 'asc')
      : col.defaultDir
    setSortKey(col.key)
    setSortDir(nextDir)
    setAnnouncement(`模型对比表已按${col.label}${nextDir === 'asc' ? '升序' : '降序'}排列`)
  }

  return (
    <section className={css.vizPanel}>
      <div className={css.vizHead}>
        <div className={css.tableTitleGroup}>
          <h3 id={titleId} className={css.vizTitle}>模型对比</h3>
          <span className={css.vizSub}>
            共 {rows.length} 个模型 · 点击列标题切换排序，未标价或未上报项固定排在末尾
          </span>
        </div>
      </div>

      {/* 仅用独立隐藏状态区播报排序变更，不在 table 上加 aria-live */}
      <div className={css.srOnly} role="status">{announcement}</div>

      <div className={css.tableScrollRegion} role="region" aria-labelledby={titleId} tabIndex={0}>
        <table className={css.modelTable}>
          <caption className={css.srOnly}>模型调用量、估算费用、首响应延迟、缓存命中与推理占比对比表</caption>
          <thead>
            <tr>
              {MODEL_COLUMNS.map(col => {
                const isCurrent = sortKey === col.key
                const arrow = isCurrent ? (sortDir === 'asc' ? '↑' : '↓') : '·'
                return (
                  <th
                    key={col.key}
                    scope="col"
                    className={col.align === 'right' ? css.numCol : undefined}
                    aria-sort={isCurrent ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                  >
                    <button
                      type="button"
                      className={`${css.thSortBtn} ${col.align === 'right' ? css.thSortBtnRight : ''}`}
                      {...SORT_BTN_ARIA}
                      onClick={() => handleSort(col)}
                    >
                      <span>{col.label}</span>
                      <span
                        className={`${css.sortArrow} ${isCurrent ? css.sortArrowActive : ''}`}
                        aria-hidden="true"
                      >
                        {arrow}
                      </span>
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {sorted.map(row => {
              const costText = formatEstimate(row.cost, 'zh')
              const costNote = estimateMetaNote(row.cost)
              const shareText = row.costSharePct === null
                ? '—'
                : row.costSharePct < 0.1 && row.costSharePct > 0
                  ? '<0.1%'
                  : `${row.costSharePct.toFixed(1)}%`
              return (
                <tr key={row.key}>
                  <td className={css.modelNameCell} title={row.model}>{row.model}</td>
                  <td className={css.numCol}>{fmt(row.calls)}</td>
                  <td className={css.numCol}>{fmtCompact(row.tokens)}</td>
                  <td className={css.numCol} title={costNote || undefined}>
                    <span>{costText}</span>
                    {costNote ? <em className={css.partialMark}>*</em> : null}
                  </td>
                  <td className={css.numCol}>{shareText}</td>
                  <td className={css.numCol}>
                    {row.avgFirstMs === null ? '—' : `${(row.avgFirstMs / 1000).toFixed(2)} 秒`}
                  </td>
                  <td className={css.numCol}>
                    {row.cacheHitPct === null ? (
                      <span className={css.mutedCell}>未上报</span>
                    ) : `${row.cacheHitPct}%`}
                  </td>
                  <td className={css.numCol}>
                    {row.reasoningPct === null ? '—' : `${row.reasoningPct}%`}
                  </td>
                </tr>
              )
            })}
            {sorted.length === 0 ? (
              <tr>
                <td colSpan={8} className={css.emptyCell}>当前时间范围内暂无模型调用记录。</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function ReliabilityToolBar({ analytics }: { analytics: InsightsAnalytics }) {
  const [faultOpen, setFaultOpen] = useState(false)
  const { reliability, totalBashMs, totalFileMs, totalTools, errorSessions } = analytics
  const pillClass = reliability.status === 'error'
    ? css.reliabilityError
    : reliability.status === 'warn'
      ? css.reliabilityWarn
      : css.reliabilityOk

  return (
    <section className={css.vizPanel} aria-label="异常与本地工具摘要">
      <div className={css.reliabilityBar}>
        <div className={css.reliabilityLeft}>
          <span className={`${css.reliabilityPill} ${pillClass}`}>{reliability.label}</span>
          <span className={css.toolMetricItem}>
            Bash 累计 <strong>{fmtDuration(totalBashMs)}</strong>
          </span>
          <span className={css.toolMetricItem}>
            其他工具 <strong>{fmtDuration(totalFileMs)}</strong>
          </span>
          <span className={css.toolMetricMeta}>共 {fmt(totalTools)} 次本地调用（与模型耗时分开计）</span>
        </div>
        {errorSessions.length > 0 ? (
          <button
            type="button"
            className={css.faultToggleBtn}
            aria-expanded={faultOpen}
            onClick={() => setFaultOpen(o => !o)}
          >
            {faultOpen ? '收起故障会话' : `排查故障会话 (${errorSessions.length})`}
          </button>
        ) : null}
      </div>

      {faultOpen && errorSessions.length > 0 ? (
        <div className={css.faultList}>
          {errorSessions.map(s => (
            <div key={s.sessionId} className={css.faultRow}>
              <div className={css.faultIdentity}>
                <span className={css.faultTitle} title={s.title ? `${s.title} (${s.sessionId})` : s.sessionId}>
                  {s.title ? `${s.title} · ` : ''}
                  <code className={css.sessionIdCode}>{s.shortId}</code>
                </span>
                <span className={css.faultModel} title={s.primaryModel}>{s.primaryModel}</span>
              </div>
              <div className={css.faultRight}>
                <span className={s.toolErrors > 0 ? css.statusBad : css.statusOk}>{s.toolErrors} 次报错</span>
                <span className={s.retries > 0 ? css.statusWarn : css.statusOk}>{s.retries} 次重试</span>
                <CopyIdButton sessionId={s.sessionId} />
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  )
}

function ModelShareChart({
  costDonut,
  tokenDonut,
}: {
  costDonut: DonutData
  tokenDonut: DonutData
}) {
  const [metric, setMetric] = useState<DonutMetric>('cost')
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)

  const donut = metric === 'cost' ? costDonut : tokenDonut
  const activeSeg = hoveredIdx !== null && donut.segments[hoveredIdx] ? donut.segments[hoveredIdx] : null
  const topSeg = donut.segments[0] ?? null
  const inspectSeg = activeSeg ?? topSeg

  const formatMetricValue = (seg: DonutData['segments'][number]) => {
    if (metric === 'cost') {
      return formatUsd(seg.value) ?? '$0.00'
    }
    return `${fmtCompact(seg.tokens)} Token`
  }

  return (
    <section className={css.vizPanel}>
      <div className={css.vizHead}>
        <div className={css.tableTitleGroup}>
          <h3 className={css.vizTitle}>模型支出份额</h3>
          <span className={css.vizSub}>
            {metric === 'cost' ? '按美元估算费用占比降序排列' : '按消耗 Token 占比降序排列'}
          </span>
        </div>
        <div className={css.viewSwitchGroup} role="group" aria-label="模型份额统计口径">
          <button
            type="button"
            className={css.viewSwitchBtn}
            aria-pressed={metric === 'cost'}
            data-active={metric === 'cost' ? '' : undefined}
            onClick={() => { setMetric('cost'); setHoveredIdx(null) }}
          >
            按费用
          </button>
          <button
            type="button"
            className={css.viewSwitchBtn}
            aria-pressed={metric === 'tokens'}
            data-active={metric === 'tokens' ? '' : undefined}
            onClick={() => { setMetric('tokens'); setHoveredIdx(null) }}
          >
            按 Token
          </button>
        </div>
      </div>

      {metric === 'cost' && costDonut.hasUnpriced ? (
        <div className={css.unpricedBanner}>
          <span>含未标价模型（未计入费用占比）</span>
          <button
            type="button"
            className={css.inlineLinkBtn}
            onClick={() => { setMetric('tokens'); setHoveredIdx(null) }}
          >
            切到按 Token 视图
          </button>
        </div>
      ) : null}

      {donut.segments.length === 0 ? (
        <div className={css.emptyScan}>
          {metric === 'cost' && tokenDonut.segments.length > 0 ? (
            <>
              {costDonut.pricedZeroCount > 0 && !costDonut.hasUnpriced
                ? '当前范围内已标价模型的估算费用均为 $0.00。'
                : costDonut.pricedZeroCount > 0 && costDonut.hasUnpriced
                  ? '当前范围内已标价模型估算费用为 $0.00，另含未标价模型。'
                  : '当前范围内已消耗模型均未标价，无法计算费用占比。'}
              <button
                type="button"
                className={css.inlineLinkBtn}
                onClick={() => { setMetric('tokens'); setHoveredIdx(null) }}
              >
                查看按 Token 份额
              </button>
            </>
          ) : '当前时间范围内暂无模型消耗记录。'}
        </div>
      ) : (
        <>
          <div className={css.donutWrap}>
            <div className={css.donutSvgBox}>
              <svg viewBox="0 0 100 100" className={css.donutSvg} role="img" aria-label="模型支出份额环形图">
                <circle cx="50" cy="50" r="38" fill="none" stroke="var(--dsw-alias-bg-layer-2)" strokeWidth="12" />
                <g transform="rotate(-90 50 50)">
                  {donut.segments.length === 1 ? (
                    <circle cx="50" cy="50" r="38" fill="none" stroke={donut.segments[0].color} strokeWidth="12" />
                  ) : (
                    donut.segments.map(seg => (
                      <circle
                        key={seg.key}
                        cx="50"
                        cy="50"
                        r="38"
                        fill="none"
                        stroke={seg.color}
                        strokeWidth="12"
                        strokeDasharray={seg.dasharray}
                        strokeDashoffset={seg.dashoffset}
                      />
                    ))
                  )}
                </g>
              </svg>
              <div className={css.donutCenterText}>
                <div className={css.donutCenterNum}>
                  {inspectSeg ? `${inspectSeg.pct}%` : '0%'}
                </div>
                <div className={css.donutCenterSub}>
                  {activeSeg ? '选中占比' : '主力占比'}
                </div>
              </div>
            </div>
            <div className={css.donutLegendList}>
              {donut.segments.map((seg, idx) => (
                <button
                  key={seg.key}
                  type="button"
                  className={`${css.donutLegendRow} ${hoveredIdx === idx ? css.donutLegendRowActive : ''}`}
                  aria-pressed={hoveredIdx === idx}
                  onClick={() => setHoveredIdx(prev => (prev === idx ? null : idx))}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onFocus={() => setHoveredIdx(idx)}
                  onBlur={() => setHoveredIdx(prev => (prev === idx ? null : prev))}
                >
                  <span className={css.dlLeft}>
                    <i className={css.dlDot} style={{ background: seg.color }} />
                    <span className={css.dlName} title={seg.model}>{seg.model}</span>
                  </span>
                  <span className={css.dlRight}>
                    {metric === 'cost' ? (formatUsd(seg.value) ?? '$0.00') : fmtCompact(seg.tokens)} · {seg.pct}%
                  </span>
                </button>
              ))}
            </div>
          </div>

          {inspectSeg ? (
            <div className={css.donutInspectBar}>
              <i className={css.dlDot} style={{ background: inspectSeg.color }} />
              <span className={css.donutInspectName} title={inspectSeg.model}>{inspectSeg.model}</span>
              <span className={css.donutInspectTag}>{activeSeg ? '当前高亮' : '主力模型'}</span>
              <span className={css.donutInspectVal}>
                {formatMetricValue(inspectSeg)} ({inspectSeg.pct}%)
              </span>
            </div>
          ) : null}
        </>
      )}
    </section>
  )
}

function DailyActivityChart({
  range,
  daySeries,
  dayMax,
  chartCoverage,
  activeRangeModels,
  activeViewMode,
  onSelectViewMode,
}: {
  range: RangeKey
  daySeries: readonly DayPoint[]
  dayMax: number
  chartCoverage: ChartCoverage
  activeRangeModels: ReadonlyArray<{ key: string; model: string; tokens: number; color: string; pct: number }>
  activeViewMode: 'bar' | 'line'
  onSelectViewMode: (mode: 'bar' | 'line') => void
}) {
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null)
  const [hoveredDayAnchor, setHoveredDayAnchor] = useState<ChartAnchor | null>(null)
  const [hoveredLineIdx, setHoveredLineIdx] = useState<number | null>(null)
  const [hoveredLineAnchor, setHoveredLineAnchor] = useState<ChartAnchor | null>(null)

  const lineData = useMemo(
    () => (activeViewMode === 'line' && daySeries.length > 0
      ? computeStackedLineChart(daySeries, activeRangeModels, 560, 180)
      : null),
    [activeViewMode, daySeries, activeRangeModels],
  )

  const hoveredBarDay = hoveredDayIdx !== null ? daySeries[hoveredDayIdx] ?? null : null
  const hoveredLinePoint = lineData && hoveredLineIdx !== null ? lineData.stackLevels[hoveredLineIdx] ?? null : null

  const handleLineMove = (e: MouseEvent<SVGSVGElement>) => {
    if (!lineData || lineData.stackLevels.length === 0) return
    const svg = e.currentTarget
    const rect = svg.getBoundingClientRect()
    let svgX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 560
    const ctm = svg.getScreenCTM?.()
    if (ctm && typeof DOMPoint !== 'undefined') {
      const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
      svgX = pt.x
    }
    let nearestIdx = 0
    let minDiff = Infinity
    lineData.stackLevels.forEach((sl, idx) => {
      const diff = Math.abs(sl.x - svgX)
      if (diff < minDiff) {
        minDiff = diff
        nearestIdx = idx
      }
    })
    setHoveredLineIdx(nearestIdx)
    const level = lineData.stackLevels[nearestIdx]
    const stacks = level?.modelStacks ?? []
    const topY = stacks[stacks.length - 1]?.topY ?? 70
    setHoveredLineAnchor({
      el: svg,
      ratioX: (level?.x ?? 0) / 560,
      ratioY: topY / 180,
      side: 'above',
    })
  }

  return (
    <section className={css.vizPanel}>
      <div className={css.vizHead}>
        <div className={css.tableTitleGroup}>
          <h3 className={css.vizTitle}>
            {range === '1' ? '今日活动' : range === '7' ? '近 7 日活动分布' : range === '30' ? '近 30 日走势' : range === 'all' ? '全部记录走势' : '近 6 个月趋势'}
          </h3>
          <span className={css.vizSub}>
            {activeViewMode === 'bar' ? '柱状堆叠图 · 按本地日历日结算桶分色' : '平滑折线图 · 按本地日历日结算桶趋势'}
          </span>
        </div>
        <div className={css.viewSwitchGroup} role="group" aria-label="图表类型切换">
          <button
            type="button"
            className={css.viewSwitchBtn}
            aria-pressed={activeViewMode === 'bar'}
            data-active={activeViewMode === 'bar' ? '' : undefined}
            onClick={() => onSelectViewMode('bar')}
          >
            柱状图
          </button>
          <button
            type="button"
            className={css.viewSwitchBtn}
            aria-pressed={activeViewMode === 'line'}
            data-active={activeViewMode === 'line' ? '' : undefined}
            onClick={() => onSelectViewMode('line')}
          >
            折线图
          </button>
        </div>
      </div>

      {activeRangeModels.length > 0 ? (
        <div className={css.chartLegend} aria-label="模型颜色图例">
          {activeRangeModels.map(m => (
            <div key={m.key} className={css.chartLegendItem} title={`${m.model}: ${fmtCompact(m.tokens)} Token (${m.pct}%)`}>
              <i className={css.chartLegendDot} style={{ background: m.color }} />
              <span className={css.chartLegendName}>{m.model}</span>
              <span className={css.chartLegendVal}>{fmtCompact(m.tokens)} ({m.pct}%)</span>
            </div>
          ))}
        </div>
      ) : null}

      {activeViewMode === 'bar' ? (
        <div
          className={css.chartInteractiveWrap}
          onMouseLeave={() => { setHoveredDayIdx(null); setHoveredDayAnchor(null) }}
        >
          {hoveredBarDay ? (
            <ChartTooltip anchor={hoveredDayAnchor}>
              <DayTooltipContent
                dateKey={hoveredBarDay.key}
                badge={`${hoveredBarDay.isToday ? '今天 · ' : hoveredBarDay.isYesterday ? '昨天 · ' : ''}${hoveredBarDay.weekday}`}
                total={hoveredBarDay.total}
                sessions={hoveredBarDay.sessions}
                segments={hoveredBarDay.segments}
              />
            </ChartTooltip>
          ) : null}

          <div className={`${css.dayStack} ${range === '7' ? css.dayStackWeek : ''}`} aria-label="按日活跃柱图">
            {daySeries.map((day, idx) => (
              <div
                key={day.key}
                className={css.dayCol}
                onMouseEnter={e => {
                  setHoveredDayIdx(idx)
                  setHoveredDayAnchor({ el: e.currentTarget, ratioX: 0.5, ratioY: 0, side: 'below' })
                }}
              >
                <div className={css.dayBarTopLabel}>{day.total > 0 ? fmtCompact(day.total) : ''}</div>
                <div className={`${css.dayColFill} ${hoveredDayIdx === idx ? css.dayColFillActive : ''}`}>
                  {day.total > 0 ? (
                    day.segments.map(seg => (
                      <div
                        key={seg.key}
                        className={css.daySeg}
                        style={{ height: `${(seg.tokens / dayMax) * 100}%`, background: seg.color }}
                      />
                    ))
                  ) : (
                    <div className={css.dayEmptyDot} />
                  )}
                </div>
                <span className={`${css.dayLabel} ${day.isToday ? css.dayLabelToday : ''}`}>{day.label}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div
          className={css.chartInteractiveWrap}
          onMouseLeave={() => { setHoveredLineIdx(null); setHoveredLineAnchor(null) }}
        >
          {lineData ? (
            <div className={css.lineChartWrap}>
              {hoveredLinePoint ? (
                <ChartTooltip anchor={hoveredLineAnchor}>
                  <DayTooltipContent
                    dateKey={hoveredLinePoint.data.key}
                    badge={`${hoveredLinePoint.data.isToday ? '今天 · ' : hoveredLinePoint.data.isYesterday ? '昨天 · ' : ''}${hoveredLinePoint.data.weekday}`}
                    total={hoveredLinePoint.data.total}
                    sessions={hoveredLinePoint.data.sessions}
                    segments={hoveredLinePoint.data.segments}
                  />
                </ChartTooltip>
              ) : null}

              <svg
                className={css.lineChartSvg}
                viewBox="0 0 560 180"
                preserveAspectRatio="xMidYMid meet"
                onMouseMove={handleLineMove}
              >
                <defs>
                  {lineData.layers.map((layer, mIdx) => (
                    <linearGradient key={layer.key} id={`dshWatcherLayerGrad_${mIdx}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={layer.color} stopOpacity="0.48" />
                      <stop offset="100%" stopColor={layer.color} stopOpacity="0.14" />
                    </linearGradient>
                  ))}
                </defs>

                <line x1={lineData.padding.left} y1={lineData.padding.top} x2={560 - lineData.padding.right} y2={lineData.padding.top} className={css.lineGrid} />
                <text x={lineData.padding.left - 6} y={lineData.padding.top + 3} textAnchor="end" className={css.lineAxisText}>
                  {fmtCompact(lineData.yMax)}
                </text>

                <line x1={lineData.padding.left} y1={lineData.padding.top + lineData.plotH / 2} x2={560 - lineData.padding.right} y2={lineData.padding.top + lineData.plotH / 2} className={css.lineGrid} />
                <text x={lineData.padding.left - 6} y={lineData.padding.top + lineData.plotH / 2 + 3} textAnchor="end" className={css.lineAxisText}>
                  {fmtCompact(Math.round(lineData.yMax / 2))}
                </text>

                <line x1={lineData.padding.left} y1={lineData.bottomY} x2={560 - lineData.padding.right} y2={lineData.bottomY} stroke="var(--dsw-alias-border-l2)" strokeWidth="1" />
                <text x={lineData.padding.left - 6} y={lineData.bottomY + 3} textAnchor="end" className={css.lineAxisText}>
                  0
                </text>

                {lineData.stackLevels.map((sl, idx) => {
                  const isKeyDate = lineData.stackLevels.length <= 10
                    ? true
                    : idx === 0 || idx === lineData.stackLevels.length - 1 || idx % Math.max(1, Math.floor(lineData.stackLevels.length / 5)) === 0
                  if (!isKeyDate) return null
                  const text = sl.data.isToday ? '今天' : sl.data.label || dayLabel(sl.data.key)
                  return (
                    <text
                      key={sl.data.key}
                      x={sl.x}
                      y={lineData.bottomY + 18}
                      textAnchor="middle"
                      className={css.lineAxisText}
                      fill={sl.data.isToday ? 'var(--dsw-static-deepseek-450, #5686fe)' : undefined}
                      fontWeight={sl.data.isToday ? '700' : undefined}
                    >
                      {text}
                    </text>
                  )
                })}

                {lineData.layers.map((layer, mIdx) => (
                  <path key={`area_${layer.key}`} d={layer.areaD} fill={`url(#dshWatcherLayerGrad_${mIdx})`} />
                ))}
                {lineData.layers.map(layer => (
                  <path
                    key={`line_${layer.key}`}
                    d={layer.lineD}
                    fill="none"
                    stroke={layer.color}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}
                {lineData.stackLevels.map(sl => sl.modelStacks.map(ms => (
                  ms.tokens > 0 ? (
                    <circle key={`dot_${ms.key}_${sl.index}`} cx={sl.x} cy={ms.topY} r="2.2" fill={ms.color} />
                  ) : null
                )))}
                {hoveredLinePoint ? (
                  <g>
                    <line x1={hoveredLinePoint.x} y1={lineData.padding.top} x2={hoveredLinePoint.x} y2={lineData.bottomY} className={css.lineCursor} />
                    {hoveredLinePoint.modelStacks.map(ms => (
                      ms.tokens > 0 ? (
                        <g key={`hover_${ms.key}`}>
                          <circle cx={hoveredLinePoint.x} cy={ms.topY} r="5.5" fill={ms.color} fillOpacity="0.32" />
                          <circle cx={hoveredLinePoint.x} cy={ms.topY} r="3.2" fill={ms.color} stroke="#ffffff" strokeWidth="1.5" />
                        </g>
                      ) : null
                    ))}
                  </g>
                ) : null}
              </svg>
            </div>
          ) : null}
        </div>
      )}

      <div className={css.chartFoot}>
        {chartCoverage.truncated
          ? `日图覆盖 ${chartCoverage.startKey} 至 ${chartCoverage.endKey}（共 ${chartCoverage.coveredDays} 天），范围外更早记录 ${fmtCompact(chartCoverage.omittedTokens)} Token 已计入顶部全部汇总。`
          : '每日数值与顶部汇总使用同一结算桶口径（旧版缓存回退轮次时间或更新时间）。'}
      </div>
    </section>
  )
}

function ActivityHeatmap({ analytics }: { analytics: InsightsAnalytics }) {
  const [hoveredDay, setHoveredDay] = useState<HeatmapDay | null>(null)
  const [hoveredAnchor, setHoveredAnchor] = useState<ChartAnchor | null>(null)

  return (
    <section className={css.heatmapPanel} onMouseLeave={() => { setHoveredDay(null); setHoveredAnchor(null) }}>
      <div className={css.heatmapHead}>
        <div className={css.heatmapTitleGroup}>
          <h3 className={css.heatmapTitle}>近 6 个月长期活跃热力图</h3>
          <span className={css.heatmapSub}>固定展示近 26 周，不受顶部时间范围影响 · 按结算桶汇总每日 Token</span>
        </div>
        {hoveredDay ? (
          <div className={css.heatmapLiveHud}>
            <span className={css.heatmapLiveDate}>
              {hoveredDay.date} {hoveredDay.isToday ? '(今天)' : ''} · {hoveredDay.weekday}
            </span>
            <span className={css.heatmapLiveTokens}>
              {hoveredDay.tokens > 0 ? `${fmtCompact(hoveredDay.tokens)} Token · ${hoveredDay.sessions} 个会话` : '无调用活动'}
            </span>
            {hoveredDay.models[0] ? (
              <span className={css.heatmapLiveModel}>
                主力：{hoveredDay.models[0].model} ({hoveredDay.models[0].pct}%)
              </span>
            ) : null}
          </div>
        ) : (
          <div className={css.heatmapStatsRow}>
            <span>活跃天数 <strong>{analytics.heatmapStats.activeDays} 天</strong></span>
            <span>涉及会话 <strong>{analytics.heatmapStats.totalHeatmapSessions} 个</strong></span>
            <span>累计消耗 <strong>{fmtCompact(analytics.heatmapStats.totalHeatmapTokens)} Token</strong></span>
            <span>峰值单日 <strong>{fmtCompact(analytics.heatmapStats.maxHeatmapDayTokens)} Token</strong></span>
          </div>
        )}
      </div>

      <div className={css.chartInteractiveWrap}>
        {hoveredDay ? (
          <ChartTooltip anchor={hoveredAnchor}>
            <DayTooltipContent
              dateKey={hoveredDay.date}
              badge={`${hoveredDay.isToday ? '今天 · ' : ''}${hoveredDay.weekday}`}
              total={hoveredDay.tokens}
              sessions={hoveredDay.sessions}
              segments={hoveredDay.models}
              emptyLabel="当日未产生模型调用"
            />
          </ChartTooltip>
        ) : null}

        <div className={css.heatmapScrollArea}>
          <div className={css.heatmapContainer}>
            <div className={css.heatmapMonthsRow}>
              {analytics.heatmapMonthLabels.map(m => (
                <span key={`${m.colIndex}-${m.label}`} className={css.heatmapMonthLabel} style={{ left: `${m.colIndex * 16}px` }}>
                  {m.label}
                </span>
              ))}
            </div>
            <div className={css.heatmapGrid}>
              <div className={css.heatmapWeekdaysCol}>
                <span>周一</span>
                <span>周三</span>
                <span>周五</span>
                <span>周日</span>
              </div>
              <div className={css.heatmapWeeksRow}>
                {analytics.heatmapWeeks.map(w => (
                  <div key={w.weekIndex} className={css.heatmapWeekCol}>
                    {w.days.map(d => (
                      <div
                        key={d.date}
                        className={`${css.heatmapCell} ${d.isToday ? css.heatmapCellToday : ''} ${hoveredDay?.date === d.date ? css.heatmapCellActive : ''}`}
                        data-level={d.level}
                        data-future={d.isFuture ? 'true' : undefined}
                        onMouseEnter={e => {
                          if (!d.isFuture) {
                            setHoveredDay(d)
                            setHoveredAnchor({
                              el: e.currentTarget,
                              ratioX: 0.5,
                              ratioY: 0.5,
                              side: d.dayOfWeek <= 3 ? 'below' : 'above',
                            })
                          }
                        }}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className={css.heatmapFoot}>
        <span>方块深浅按非零活跃日四分位数分阶，与日图使用同一结算桶数据源。</span>
        <div className={css.heatmapLegend}>
          <span>少</span>
          <div className={css.heatmapLegendCell} data-level="0" />
          <div className={css.heatmapLegendCell} data-level="1" />
          <div className={css.heatmapLegendCell} data-level="2" />
          <div className={css.heatmapLegendCell} data-level="3" />
          <div className={css.heatmapLegendCell} data-level="4" />
          <span>多</span>
        </div>
      </div>
    </section>
  )
}

function ConsumptionDetailsTab({
  analytics,
  sessionSort,
  onSessionSortChange,
}: {
  analytics: InsightsAnalytics
  sessionSort: SessionSortKey
  onSessionSortChange: (key: SessionSortKey) => void
}) {
  const [openSessionId, setOpenSessionId] = useState<string | null>(null)
  const sortedSessions = useMemo(
    () => sortSessionRows(analytics.scopedSessions, sessionSort),
    [analytics.scopedSessions, sessionSort],
  )

  const medianShapeLabel = useMemo(() => {
    if (analytics.scopedTurns <= 0) return ''
    let acc = 0
    const mid = analytics.scopedTurns / 2
    const labels = ['纯对话', '1–2 次', '3–5 次', '6–10 次', '11–20 次', '21+ 次']
    for (let i = 0; i < 6; i++) {
      acc += analytics.shapeBuckets[i]
      if (acc >= mid) return labels[i]
    }
    return '-'
  }, [analytics.scopedTurns, analytics.shapeBuckets])

  return (
    <div className={css.tabStack}>
      {/* 三大消耗排行：工具 / Skill / 工作区 */}
      <section className={css.vizPanel}>
        <div className={css.vizHead}>
          <div className={css.tableTitleGroup}>
            <h3 className={css.vizTitle}>消耗明细排行</h3>
            <span className={css.vizSub}>Token 口径为产出调用的那一次模型请求消耗；Skill 另计手动唤起与注入体量</span>
          </div>
        </div>
        {analytics.highlights.length > 0 ? (
          <div className={css.rankHighlights}>看点：{analytics.highlights.join(' · ')}</div>
        ) : null}

        <div className={css.rankBoard}>
          <div className={css.rankCol}>
            <div className={css.rankColHead}>
              <span className={css.rankColTitle}>工具消耗榜</span>
              <span className={css.rankColSub}>按关联 Token 降序 · 共 {analytics.toolRank.length} 款</span>
            </div>
            <div className={css.rankList}>
              {analytics.toolRank.map((t: any, idx: number) => {
                const max = analytics.toolRank[0]?.stepTokens || 1
                const pct = Math.max(4, Math.round((t.stepTokens / max) * 100))
                return (
                  <div key={t.name} className={css.rankItem}>
                    <div className={css.rankItemTop}>
                      <div className={css.rankItemLeft}>
                        <span className={`${css.rankBadge} ${idx === 0 ? css.rankBadgeGold : ''}`}>#{idx + 1}</span>
                        <span className={css.rankName} title={t.name}>{t.name}</span>
                      </div>
                      <span className={css.rankValMain}>
                        {fmtCompact(t.stepTokens)}
                        <em className={css.rankPct}>{Math.round((t.stepTokens / analytics.toolTokensSum) * 100)}%</em>
                      </span>
                    </div>
                    <div className={css.rankTrack}>
                      <div className={css.rankBar} style={{ width: `${pct}%`, background: '#3b82f6' }} />
                    </div>
                    <div className={css.rankSubText}>
                      <span>调用 <strong>{t.calls}</strong> 次{t.errors > 0 ? <em className={css.rankWarn}> · 报错 {t.errors} 次</em> : ''}</span>
                      <span>耗时 {Math.round(t.toolMs / 1000)}s · 回传 {fmtCompact(Math.round(t.resultChars / 1024))}KB</span>
                    </div>
                  </div>
                )
              })}
              {analytics.toolRank.length === 0 ? (
                <div className={css.drilldownEmpty}>暂无可统计的工具调用记录。</div>
              ) : null}
            </div>
          </div>

          <div className={css.rankCol}>
            <div className={css.rankColHead}>
              <span className={css.rankColTitle}>Skill 榜</span>
              <span className={css.rankColSub}>模型调用与手动 /唤起 分开计 · 共 {analytics.skillRank.length} 款</span>
            </div>
            <div className={css.rankList}>
              {analytics.skillRank.map((t: any, idx: number) => {
                const max = analytics.skillRank[0]?.stepTokens || 1
                const pct = Math.max(4, Math.round((t.stepTokens / max) * 100))
                const callsText = [
                  t.modelCalls > 0 ? `模型调 ${t.modelCalls} 次` : '',
                  t.userCalls > 0 ? `/唤起 ${t.userCalls} 次` : '',
                ].filter(Boolean).join(' · ') || '未调用'
                const totalCalls = t.modelCalls + t.userCalls
                return (
                  <div key={t.name} className={css.rankItem}>
                    <div className={css.rankItemTop}>
                      <div className={css.rankItemLeft}>
                        <span className={`${css.rankBadge} ${idx === 0 ? css.rankBadgeGold : ''}`}>#{idx + 1}</span>
                        <span className={css.rankName} title={t.name}>{t.name}</span>
                      </div>
                      <span className={css.rankValMain}>
                        {t.stepTokens > 0 ? (
                          <>
                            {fmtCompact(t.stepTokens)}
                            <em className={css.rankPct}>{Math.round((t.stepTokens / analytics.skillTokensSum) * 100)}%</em>
                          </>
                        ) : '—'}
                      </span>
                    </div>
                    <div className={css.rankTrack}>
                      <div className={css.rankBar} style={{ width: `${pct}%`, background: '#8b5cf6' }} />
                    </div>
                    <div className={css.rankSubText}>
                      <span>{callsText}{t.errors > 0 ? <em className={css.rankWarn}> · 报错 {t.errors}</em> : ''}</span>
                      <span>
                        注入 {fmtCompact(t.injectedChars)} 字
                        {totalCalls > 1 ? ` · 每次 ~${fmtCompact(Math.round(t.injectedChars / totalCalls))} 字` : ''}
                      </span>
                    </div>
                  </div>
                )
              })}
              {analytics.skillRank.length === 0 ? (
                <div className={css.drilldownEmpty}>暂无 Skill 调用记录。</div>
              ) : null}
            </div>
          </div>

          <div className={css.rankCol}>
            <div className={css.rankColHead}>
              <span className={css.rankColTitle}>工作区榜</span>
              <span className={css.rankColSub}>按会话工作目录归组 · 共 {analytics.workspaceRank.length} 个</span>
            </div>
            <div className={css.rankList}>
              {analytics.workspaceRank.map((w: any, idx: number) => {
                const max = analytics.workspaceRank[0]?.tokens || 1
                const pct = Math.max(4, Math.round((w.tokens / max) * 100))
                const est = analytics.workspaceCosts.get(w.cwd)
                const costText = est ? formatEstimate(est, 'zh') : '未知'
                return (
                  <div key={w.cwd || 'unknown'} className={css.rankItem}>
                    <div className={css.rankItemTop}>
                      <div className={css.rankItemLeft}>
                        <span className={`${css.rankBadge} ${idx === 0 ? css.rankBadgeGold : ''}`}>#{idx + 1}</span>
                        <span className={css.rankName} title={w.cwd || '未记录目录'}>{w.label}</span>
                      </div>
                      <span className={css.rankValMain}>
                        {fmtCompact(w.tokens)}
                        <em className={css.rankPct}>{Math.round((w.tokens / analytics.workspaceTokensSum) * 100)}%</em>
                      </span>
                    </div>
                    <div className={css.rankTrack}>
                      <div className={css.rankBar} style={{ width: `${pct}%`, background: '#f59e0b' }} />
                    </div>
                    <div className={css.rankSubText}>
                      <span><strong>{w.sessions}</strong> 个会话 · 提问 {w.prompts} 次</span>
                      <span>
                        {costText} · 模型 {fmtDuration(w.modelMs)} / 工具 {fmtDuration(w.toolMs)}
                        {w.errors > 0 ? ` · 异常 ${w.errors}` : ''}
                      </span>
                    </div>
                  </div>
                )
              })}
              {analytics.workspaceRank.length === 0 ? (
                <div className={css.drilldownEmpty}>暂无工作区记录。</div>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      {/* 会话形态分布 */}
      <section className={css.vizPanel}>
        <div className={css.vizHead}>
          <div className={css.tableTitleGroup}>
            <h3 className={css.vizTitle}>会话形态分布</h3>
            <span className={css.vizSub}>每轮提问中 Agent 调用工具的次数分布</span>
          </div>
          <div className={css.heatmapStatsRow}>
            <span>覆盖轮次 <strong>{fmt(analytics.scopedTurns)}</strong></span>
          </div>
        </div>
        <div className={css.shapeList}>
          {['0 次（纯对话）', '1–2 次', '3–5 次', '6–10 次', '11–20 次', '21+ 次'].map((label, idx) => {
            const n = analytics.shapeBuckets[idx]
            const pct = Math.round((n / analytics.shapeMax) * 100)
            return (
              <div key={label} className={css.shapeRow}>
                <span className={css.shapeLabel}>{label}</span>
                <div className={css.shapeTrack}>
                  <div className={css.shapeFill} style={{ width: `${pct}%` }} />
                </div>
                <span className={css.shapeCount}>{fmt(n)}</span>
              </div>
            )
          })}
        </div>
        <div className={css.chartFoot}>
          {analytics.scopedTurns > 0
            ? `中位形态：${medianShapeLabel}；单轮工具调用次数越多，代表单轮自动化链路越深。`
            : '当前范围内暂无可统计的轮次记录。'}
        </div>
      </section>

      {/* 重点对话账单：新增估算费用列、优先展示标题、独立复制 ID 按钮 */}
      <section className={css.vizPanel}>
        <div className={css.vizHead}>
          <div className={css.tableTitleGroup}>
            <h3 className={css.vizTitle}>重点对话账单</h3>
            <span className={css.vizSub}>
              {sessionSort === 'cost' && '按窗口估算费用由高到低排序（未标价排在末尾）'}
              {sessionSort === 'tokens' && '按窗口 Token 消耗由高到低排序'}
              {sessionSort === 'time' && '按模型与工具累计耗时由长到短排序'}
              {sessionSort === 'errors' && '按报错与重试次数由高到低排序'}
            </span>
          </div>
          <div className={css.tableSortGroup} role="group" aria-label="对话账单排序切换">
            {([
              { key: 'cost', label: '估算费用' },
              { key: 'tokens', label: 'Token' },
              { key: 'time', label: '耗时' },
              { key: 'errors', label: '故障数' },
            ] as ReadonlyArray<{ key: SessionSortKey; label: string }>).map(opt => (
              <button
                key={opt.key}
                type="button"
                className={css.sortBtn}
                aria-pressed={sessionSort === opt.key}
                data-active={sessionSort === opt.key ? '' : undefined}
                onClick={() => onSessionSortChange(opt.key)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {sortedSessions.length > 0 ? (
          <div className={css.sessionTableBox}>
            <div className={css.sessionTableHeader}>
              <span>会话</span>
              <span>主用模型</span>
              <span className={css.numCol}>估算费用</span>
              <span className={css.numCol}>Token</span>
              <span className={css.numCol}>耗时</span>
              <span className={css.centerCol}>状态</span>
              <span className={css.actionCol}>ID</span>
            </div>
            {sortedSessions.slice(0, 15).map((item: ScopedSessionRow, idx: number) => {
              const isOpen = openSessionId === item.sessionId
              const costText = formatEstimate(item.windowCost, 'zh')
              const costNote = estimateMetaNote(item.windowCost)
              const status = item.toolErrors > 0
                ? `${item.toolErrors} 报错`
                : item.retries > 0 ? `${item.retries} 重试` : '正常'
              const tokenBarPct = Math.max(4, Math.round((item.windowTokens / analytics.maxSessionTokens) * 100))
              const modelPct = item.totalMs > 0 ? Math.round((item.modelMs / item.totalMs) * 100) : 50
              return (
                <div key={item.sessionId} className={`${css.sessionItemRow} ${isOpen ? css.sessionItemOpen : ''}`}>
                  <div className={css.sessionItemHeadWrap}>
                    <button
                      type="button"
                      className={css.sessionItemHead}
                      aria-expanded={isOpen}
                      onClick={() => setOpenSessionId(isOpen ? null : item.sessionId)}
                    >
                      <span className={css.sessionIdCell} title={`${item.title ? `${item.title} · ` : ''}${item.sessionId}${item.cwd ? ` · ${item.cwd}` : ''}`}>
                        <strong className={css.tableRankNum}>#{idx + 1}</strong>
                        {item.title ? (
                          <>
                            <span className={css.sessionTitleText}>{item.title}</span>
                            <code className={css.sessionIdSub}>{item.shortId}</code>
                          </>
                        ) : (
                          <code className={css.sessionIdTag}>{item.shortId}</code>
                        )}
                        {item.cwd ? <em className={css.sessionCwd}>{workspaceLabel(item.cwd)}</em> : null}
                      </span>
                      <span className={css.sessionModelCell} title={item.primaryModel}>{item.primaryModel}</span>
                      <span className={css.numCol} title={costNote || undefined}>
                        {costText}{costNote ? <em className={css.partialMark}>*</em> : null}
                      </span>
                      <div className={css.sessionTokenCell}>
                        <span>{fmtCompact(item.windowTokens)}</span>
                        <div className={css.sessionTokenBar} style={{ width: `${tokenBarPct}%` }} />
                      </div>
                      <span className={css.numCol}>{fmtDuration(item.totalMs)}</span>
                      <span className={`${css.centerCol} ${item.toolErrors > 0 ? css.statusBad : item.retries > 0 ? css.statusWarn : css.statusOk}`}>
                        {status}
                      </span>
                      <span className={css.arrowIcon} aria-hidden="true">›</span>
                    </button>
                    <div className={css.sessionCopyCell}>
                      <CopyIdButton sessionId={item.sessionId} />
                    </div>
                  </div>

                  {isOpen ? (
                    <div className={css.sessionItemDrawer}>
                      <div className={css.drawerTitle}>全会话耗时分布参考：模型响应与本地工具（全会话累计，分开统计）</div>
                      <div className={css.drawerBarTrack}>
                        <div className={css.drawerSliceModel} style={{ width: `${modelPct}%` }} />
                        <div className={css.drawerSliceTool} style={{ width: `${100 - modelPct}%` }} />
                      </div>
                      <div className={css.drawerMetaRow}>
                        <span>
                          全会话模型 {fmtDuration(item.modelMs)}
                          {item.firstSamples > 0 ? `（首响应均值 ${(item.firstMs / item.firstSamples / 1000).toFixed(1)} 秒）` : ''}
                        </span>
                        <span>全会话本地工具 {fmtDuration(item.toolMs)} · {item.tools} 次执行</span>
                        <span>窗口缓存命中率 {item.cacheHitPct === null ? '未上报' : `${item.cacheHitPct}%`}</span>
                      </div>
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
        ) : (
          <div className={css.emptyScan}>当前时间范围内暂无已缓存的对话统计。</div>
        )}
      </section>
    </div>
  )
}

function AlertSettingsCard({ limits }: { limits: Limits }) {
  const uid = useId()
  const [silence, setSilence] = useState(limits.silenceSeconds)
  const [reasoning, setReasoning] = useState(limits.reasoningSeconds)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    setSilence(limits.silenceSeconds)
    setReasoning(limits.reasoningSeconds)
  }, [limits.silenceSeconds, limits.reasoningSeconds])

  const save = () => {
    const normalized = limitsOf({ silenceSeconds: silence, reasoningSeconds: reasoning })
    setSilence(normalized.silenceSeconds)
    setReasoning(normalized.reasoningSeconds)
    try { safeLocalStorage()?.setItem(STORAGE, JSON.stringify(normalized)) } catch {}
    window.dispatchEvent(new CustomEvent('watcher-insights-settings'))
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  const silenceId = `${uid}-silence-seconds`
  const reasoningId = `${uid}-reasoning-seconds`

  return (
    <section className={css.vizPanel} aria-label="告警阈值设置">
      <div className={css.vizHead}>
        <div className={css.tableTitleGroup}>
          <h3 className={css.vizTitle}>会话内嵌告警阈值</h3>
          <span className={css.vizSub}>仅控制会话内实时提醒的触发门槛，只存于本机浏览器。</span>
        </div>
      </div>

      <div className={css.alertConfigForm}>
        <div className={css.alertConfigField}>
          <label htmlFor={silenceId} className={css.alertConfigLabel}>等待模型输出超时提醒（秒）</label>
          <input
            id={silenceId}
            type="number"
            min={5}
            max={3600}
            className={css.settingsMiniInput}
            value={silence}
            onChange={e => setSilence(Number(e.target.value))}
          />
          <span className={css.alertConfigHint}>建议 5–300 秒，默认 {DEFAULT_LIMITS.silenceSeconds} 秒</span>
        </div>

        <div className={css.alertConfigField}>
          <label htmlFor={reasoningId} className={css.alertConfigLabel}>可见推理采样跨度提醒（秒）</label>
          <input
            id={reasoningId}
            type="number"
            min={5}
            max={3600}
            className={css.settingsMiniInput}
            value={reasoning}
            onChange={e => setReasoning(Number(e.target.value))}
          />
          <span className={css.alertConfigHint}>建议 10–600 秒，默认 {DEFAULT_LIMITS.reasoningSeconds} 秒</span>
        </div>

        <div className={css.alertConfigActions}>
          <button type="button" className={css.settingsMiniSaveBtn} onClick={save}>
            {saved ? '已保存' : '保存阈值'}
          </button>
        </div>
      </div>
    </section>
  )
}

/** 界面 6：设置页全局看板与配置（3 Tab 信息架构 + 口径对齐统计 + 模型对比表 + 结构化价格表）。 */
export function InsightsSettings(props: { remote?: any }) {
  const uid = useId()
  const limits = useLimits()
  const pricing = usePricingTable()
  const [activeTab, setActiveTab] = useState<SettingsTab>('overview')
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])

  const userPickedRange = useRef(false)
  const [range, setRange] = useState<RangeKey>('7')
  const [customViewMode, setCustomViewMode] = useState<'bar' | 'line' | null>(null)
  const activeViewMode = customViewMode ?? (range === '30' || range === '180' || range === 'all' ? 'line' : 'bar')
  const [sessionSort, setSessionSort] = useState<SessionSortKey>('cost')
  const [loading, setLoading] = useState(false)
  const [sessions, setSessions] = useState<ScanSnapshot | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  useEffect(() => {
    if (!props.remote) return
    let active = true
    setLoading(true)
    scanSessions(props.remote, { limit: 300 })
      .then((res: ScanSnapshot) => {
        if (active) {
          setSessions(res)
          if (!userPickedRange.current) {
            const times = (res?.rows ?? [])
              .map(r => r.updatedAt)
              .filter((t): t is number => typeof t === 'number' && t > 0)
            if (times.length >= 2 && calendarSpanDays(Math.min(...times), Math.max(...times), 8) > 7) {
              setRange('30')
            }
          }
        }
      })
      .catch(logError)
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [props.remote])

  const refresh = () => {
    if (!props.remote || loading) return
    setLoading(true)
    scanSessions(props.remote, { limit: 300 })
      .then((res: ScanSnapshot) => { if (mountedRef.current) setSessions(res) })
      .catch(logError)
      .finally(() => { if (mountedRef.current) setLoading(false) })
  }

  const analytics = useMemo(
    () => (sessions ? computeInsightsAnalytics(sessions, range, pricing) : null),
    [sessions, range, pricing],
  )

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % SETTINGS_TABS.length
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + SETTINGS_TABS.length) % SETTINGS_TABS.length
    else if (e.key === 'Home') nextIdx = 0
    else if (e.key === 'End') nextIdx = SETTINGS_TABS.length - 1
    if (nextIdx === null) return
    e.preventDefault()
    setActiveTab(SETTINGS_TABS[nextIdx].key)
    tabRefs.current[nextIdx]?.focus()
  }

  const heroCostText = analytics ? formatEstimate(analytics.estimatedCost, 'zh') : '-'
  const heroCostNote = analytics ? estimateMetaNote(analytics.estimatedCost) : ''
  const heroCostTitle = [COST_COPY.estimateNotBill, heroCostNote].filter(Boolean).join(' · ')
  const rangeLabelText = RANGE_OPTIONS.find(r => r.key === range)?.label ?? '全部'

  return (
    <div className={css.settingsContainer}>
      <div className={css.cockpitHeader}>
        <div className={css.cockpitTitleArea}>
          <h2 className={css.cockpitMainTitle}>Watcher 全局洞察与配置</h2>
          <p className={css.cockpitSubTitle}>只读汇总本地已缓存会话，按本地日历日结算桶统计，无额外后台开销。</p>
        </div>

        {activeTab !== 'config' ? (
          <div className={css.headerRightControls}>
            <div className={css.rangeSwitchGroup} role="group" aria-label="统计时间范围">
              {RANGE_OPTIONS.map(opt => (
                <button
                  key={opt.key}
                  type="button"
                  className={css.rangeBtn}
                  aria-pressed={range === opt.key}
                  data-active={range === opt.key ? '' : undefined}
                  onClick={() => { userPickedRange.current = true; setRange(opt.key); setCustomViewMode(null) }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button type="button" className={css.settingsScanBtn} onClick={refresh} disabled={loading || !props.remote}>
              {loading ? '正在刷新' : '刷新'}
            </button>
          </div>
        ) : null}
      </div>

      {/* 300 条扫描上限截断提示 */}
      {analytics?.truncationNotice ? (
        <div className={css.truncationBanner} role="note">
          {analytics.truncationNotice}
        </div>
      ) : null}

      {/* 顶部 3 Tab 导航（严格遵循现代无障碍 Tabs 规范） */}
      <div className={css.tabList} role="tablist" aria-label="洞察功能分区">
        {SETTINGS_TABS.map((tab, idx) => {
          const selected = activeTab === tab.key
          return (
            <button
              key={tab.key}
              ref={el => { tabRefs.current[idx] = el }}
              id={`${uid}-tab-${tab.key}`}
              type="button"
              role="tab"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              className={css.tabBtn}
              onClick={() => setActiveTab(tab.key)}
              onKeyDown={e => handleTabKeyDown(e, idx)}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      {/* 三个面板常驻挂载并通过原生 hidden 切换，切 Tab 不丢失价格表与告警草稿 */}
      <div
        role="tabpanel"
        aria-labelledby={`${uid}-tab-overview`}
        hidden={activeTab !== 'overview'}
        className={css.tabPanel}
      >
        <div className={css.tabStack}>
          <div className={css.heroStatsRow}>
            <div className={css.heroPair}>
              <div className={css.heroMetric}>
                <span className={css.heroCaption}>Token</span>
                <strong className={css.heroValue}>{analytics ? fmtCompact(analytics.totalTokens) : '-'}</strong>
              </div>
              <div
                className={css.heroMetric}
                title={heroCostTitle}
                aria-label={`${COST_COPY.estimatedCost}: ${heroCostText}`}
              >
                <span className={css.heroCaption}>{COST_COPY.estimatedCost}</span>
                <strong className={css.heroValue}>{heroCostText}</strong>
                {heroCostNote ? <span className={css.heroFootnote}>{heroCostNote}</span> : null}
              </div>
            </div>
            <div className={css.heroMetaCol}>
              <span>全会话模型耗时 <strong>{analytics ? fmtDuration(analytics.totalModelMs) : '-'}</strong></span>
              <span>全会话本地工具 <strong>{analytics ? fmtDuration(analytics.totalToolMs) : '-'}</strong></span>
              <span>
                缓存命中 <strong>{analytics ? (analytics.cacheHitPct === null ? '未上报' : `${analytics.cacheHitPct}%`) : '-'}</strong>
              </span>
              <span>全会话提问 <strong>{analytics ? `${fmt(analytics.totalPrompts)} 次` : '-'}</strong></span>
              <span>活跃会话 <strong>{analytics ? `${analytics.validCount} / ${analytics.selectedCount}` : '-'}</strong></span>
            </div>
          </div>

          {analytics ? (
            <div className={css.heroSummaryBlock}>
              {analytics.validCount > 0 ? (
                <p className={css.heroSummary}>
                  {rangeLabelText}：{fmtCompact(analytics.totalTokens)} Token，估算费用 <strong>{heroCostText}</strong>，{fmt(analytics.totalPrompts)} 次提问分布在 {analytics.workspaceCount} 个工作区
                  {analytics.topWorkspace ? `；最费工作区「${analytics.topWorkspace.label}」占 ${analytics.topWorkspacePct}%` : ''}。
                </p>
              ) : null}
              <p className={css.scopeBoundaryNote}>
                口径说明：Token、估算费用与缓存命中率按日结算桶裁切至所选时间范围（历史桶缺少分项时标注近似且缓存显示未上报）；模型耗时、本地工具耗时、异常计数与排行按窗口内活跃会话全量汇总。
              </p>
            </div>
          ) : null}

          {analytics ? (
            <>
              <ModelComparisonTable rows={analytics.modelRows} />
              <ReliabilityToolBar analytics={analytics} />
              <div className={css.vizSplitGrid}>
                <ModelShareChart costDonut={analytics.costDonut} tokenDonut={analytics.tokenDonut} />
                <DailyActivityChart
                  range={range}
                  daySeries={analytics.daySeries}
                  dayMax={analytics.dayMax}
                  chartCoverage={analytics.chartCoverage}
                  activeRangeModels={analytics.activeRangeModels}
                  activeViewMode={activeViewMode}
                  onSelectViewMode={mode => setCustomViewMode(mode)}
                />
              </div>
              <ActivityHeatmap analytics={analytics} />
            </>
          ) : (
            <div className={css.emptyScan}>{loading ? '正在扫描本地会话统计…' : '暂无已缓存的对话统计。'}</div>
          )}
        </div>
      </div>

      <div
        role="tabpanel"
        aria-labelledby={`${uid}-tab-details`}
        hidden={activeTab !== 'details'}
        className={css.tabPanel}
      >
        {analytics ? (
          <ConsumptionDetailsTab
            analytics={analytics}
            sessionSort={sessionSort}
            onSessionSortChange={setSessionSort}
          />
        ) : (
          <div className={css.emptyScan}>{loading ? '正在扫描本地会话统计…' : '暂无已缓存的对话统计。'}</div>
        )}
      </div>

      <div
        role="tabpanel"
        aria-labelledby={`${uid}-tab-config`}
        hidden={activeTab !== 'config'}
        className={css.tabPanel}
      >
        <div className={css.tabStack}>
          <AlertSettingsCard limits={limits} />
          <PricingEditor />
        </div>
      </div>
    </div>
  )
}

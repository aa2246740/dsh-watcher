import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-session-stats/client'
import {
  DiffBlock,
  IconCheckOutlineRegular,
  IconChevronRightOutlineRegular,
  IconCopyOutlineRegular,
  IconRefreshOutlineRegular,
  JsonTree,
  MarkdownText,
  Pill,
  ReadBlock,
  StateDot,
  TerminalBlock,
  writeClipboard,
  type DiffBlockLabels,
  type JsonTreeLabels,
  type MarkdownLabels,
  type ReadBlockLabels,
  type StateDotState,
  type TerminalBlockLabels,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
// 0.3.0 moved the status table into its own client package. The header still
// receives `useSessionStatus`; this import only restores that prop's type.
import type {} from '@deepseek-ai/dsh-client-ui-session-status/client'
import { createFollow } from '../hub/follow.ts'
import type { CompleteHistoryResult } from '../hub/history.ts'
import { clampOverlayFrame, useAnchoredPosition } from './anchored-position.ts'
import {
  clusterOutcomeSummary,
  clusterWorkItems,
  type WorkCluster,
} from '../hub/aggregation.ts'
import {
  foldSnapshot,
  mergeObservedPictures,
  type WorkGroup,
  type WorkItem,
  type WorkPicture,
  type WorkPresentation,
  type WorkStatus,
  type WorkStep,
  type WorkTurn,
  type WatcherSnapshot,
} from '../observation/fold.ts'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { InsightsView } from '../insights/projection.ts'
import css from './Watcher.module.css'
import { SessionInsights } from './Insights.tsx'
import { contextReadingOf } from './context-reading.ts'
import {
  OVERVIEW_STATE_LABEL,
  overviewStateOf,
  turnNeedsDefaultDisclosure,
  turnOverviewSummary,
} from '../hub/overview.ts'
import {
  deriveSessionTiming,
  deriveTurnPerformance,
  formatTokensPerSecond,
  groupElapsedMs,
  itemElapsedMs,
  stepElapsedMs,
  turnElapsedReading,
  type TurnPerformance,
} from '../observation/performance.ts'
// 本地静态价格表模块无 .d.ts 声明，单一 .mjs 源码同时供节点测试直接引入。
// @ts-ignore TS7016: no declarations for the local .mjs module
import { defaultPricing, estimateModelUsage, formatEstimate, mergePricing, readStoredOverride } from '../insights/pricing.mjs'
import {
  hasReasoningEvidence,
  modelStageMetrics,
  type ModelAttempt,
  type ModelStepTrace,
} from '../observation/model-trace.ts'
import { stepTimelineEntries } from './step-timeline.ts'
import {
  chooseDisclosureDepth,
  createDisclosureState,
  layerDisclosureOpen,
  resetDisclosureOverrides,
  setLayerDisclosure,
  toggleLayerDisclosure,
  toggleTurnDisclosure,
  turnDisclosureOpen,
  type DisclosureLayer,
  type DisclosureState,
} from './disclosure-depth.ts'

export interface WatcherInjected {
  loadAllHistory: (signal: AbortSignal) => Promise<CompleteHistoryResult>
}

export type WatcherProps = PropsRuntime<'conversation.session.header.utilities'> & WatcherInjected

type DetailTab = 'result' | 'input' | 'raw'
type ObservationMode = 'itemized' | 'grouped'
type HistoryLoadState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'complete' }
  | { kind: 'error'; message: string }

const PANEL_GAP = 8
const PANEL_MARGIN = 12
/**
 * Mirrors the docked inspector choreography in `Watcher.module.css`: the detail
 * content leaves first, the column closes after it. The fallback keeps the
 * control working when the animation event is lost.
 */
const INSPECTOR_CONTENT_EXIT_MS = 120
const INSPECTOR_EXIT_MS = 200
const INSPECTOR_EXIT_FALLBACK_MS = INSPECTOR_CONTENT_EXIT_MS + INSPECTOR_EXIT_MS + 250
const UNPLACED_PANEL_STYLE: CSSProperties = { visibility: 'hidden', left: 0, top: 0 }
const CODE_TOOLBAR_LABELS = Object.freeze({
  codeLabel: '代码块',
  wrapLabel: '自动换行',
  unwrapLabel: '取消自动换行',
})
const MARKDOWN_LABELS: MarkdownLabels = Object.freeze({
  code: Object.freeze({
    copyLabel: '复制',
    copiedLabel: '已复制',
    toolbarLabels: CODE_TOOLBAR_LABELS,
  }),
  footnotes: '脚注',
})
const TERMINAL_LABELS: TerminalBlockLabels = Object.freeze({
  commandLine: (line: number) => `命令行 ${line}`,
  signal: (signal: string) => `信号 ${signal}`,
  exitCode: (exitCode: number) => `退出码 ${exitCode}`,
  noExitCode: '未正常退出',
  running: '运行中',
  failed: '失败',
  done: '完成',
  copy: '复制',
  copied: '已复制',
  noOutput: '没有输出',
  collapseAria: '收起终端输出',
  collapse: '收起',
  expandAria: (hidden: number) => `展开其余 ${hidden} 行终端输出`,
  expand: (hidden: number) => `展开 ${hidden} 行`,
})
const READ_LABELS: ReadBlockLabels = Object.freeze({
  ...CODE_TOOLBAR_LABELS,
  window: (shown: number, total: number) => `显示 ${shown}/${total} 行`,
  copy: '复制',
  copied: '已复制',
  collapseAria: '收起文件内容',
  expandAria: (hidden: number) => `展开其余 ${hidden} 行文件内容`,
  collapse: '收起',
  expand: (hidden: number) => `展开 ${hidden} 行`,
})
const DIFF_LABELS: DiffBlockLabels = Object.freeze({
  ...CODE_TOOLBAR_LABELS,
  copy: '复制',
  copied: '已复制',
  collapseAria: '收起变更内容',
  expandAria: (hidden: number) => `展开其余 ${hidden} 行变更`,
  collapse: '收起',
  expand: (hidden: number) => `展开 ${hidden} 行`,
})
const JSON_LABELS: JsonTreeLabels = Object.freeze({
  copyValue: '复制值',
  copyJson: '复制 JSON',
  copyPath: '复制路径',
  copyPrettyJson: '复制格式化 JSON',
  copyCompactJson: '复制紧凑 JSON',
  copied: '已复制',
  copyFailed: '复制失败',
  collapseNode: '收起节点',
  expandNode: '展开节点',
  copyButtonTitle: (action: string) => action,
})

const STATUS_LABEL: Record<WorkStatus, string> = {
  running: '进行中',
  waiting: '等待你',
  success: '成功',
  failure: '失败',
  returned: '已返回',
  interrupted: '已中断',
  unknown: '未知',
}

function dotState(status: WorkStatus): StateDotState | null {
  if (status === 'running') return 'ongoing'
  if (status === 'waiting') return 'warning'
  if (status === 'failure' || status === 'interrupted') return 'error'
  if (status === 'success') return 'done'
  return null
}

/** True when the work picture carries an alert the header trigger must echo. */
function edgeAlertOf(picture: WorkPicture): boolean {
  return picture.pendingCount > 0
    || picture.now.status === 'failure'
    || picture.now.status === 'interrupted'
}

/** One-word health summary for the header trigger's aria state. */
function summaryStateOf(picture: WorkPicture): string {
  return picture.pendingCount > 0
    ? '等待确认'
    : picture.running
      ? '正在执行'
      : picture.now.status === 'failure'
        ? '执行失败'
        : picture.now.status === 'interrupted'
          ? '已中断'
          : picture.nodes.length > 0 ? '就绪' : '待命'
}

function StatusMark({ status, className }: { status: WorkStatus; className?: string | undefined }) {
  const state = dotState(status)
  return state === null
    ? <span className={`${css.neutralDot}${className === undefined ? '' : ` ${className}`}`} data-status={status} aria-hidden="true" />
    : <StateDot state={state} size={10} className={className} />
}

function formatDuration(durationMs: number | null): string | null {
  if (durationMs === null) return null
  if (durationMs < 1000) return `${Math.round(durationMs)} ms`
  const secondsWithDecimal = Math.round(durationMs / 100) / 10
  if (secondsWithDecimal < 60) {
    return `${secondsWithDecimal < 10 ? secondsWithDecimal.toFixed(1) : Math.round(secondsWithDecimal)} s`
  }
  const totalSeconds = Math.round(durationMs / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60)
    return `${hours}h ${minutes % 60}m`
  }
  return `${minutes}m ${seconds}s`
}

type TurnDurationDisplay = {
  kind: 'exact' | 'partial'
  value: string
}

function turnDuration(turn: WorkTurn, live: boolean, now: number): TurnDurationDisplay | null {
  const reading = turnElapsedReading(turn, live, now)
  if (reading.kind === 'unavailable') return null
  const duration = formatDuration(reading.durationMs)
  if (duration === null) return null
  return {
    kind: reading.kind === 'exact' ? 'exact' : 'partial',
    value: duration,
  }
}

function useLiveClock(enabled: boolean): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!enabled) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [enabled])

  return now
}

function rawOf(item: WorkItem): string {
  if (item.rawText.trim() !== '') return item.rawText
  try {
    return JSON.stringify(item.rawValue, null, 2) ?? String(item.rawValue)
  } catch {
    return String(item.rawValue)
  }
}

function isJsonValue(value: unknown): value is object | unknown[] {
  return typeof value === 'object' && value !== null
}

function CopyRawButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (timerRef.current !== null) clearTimeout(timerRef.current)
  }, [])

  const copy = () => {
    void writeClipboard(text).then((ok) => {
      if (!ok) return
      setCopied(true)
      if (timerRef.current !== null) clearTimeout(timerRef.current)
      timerRef.current = setTimeout(() => setCopied(false), 1500)
    })
  }

  return (
    <button type="button" className={css.copyRaw} onClick={copy} aria-label={copied ? '原始数据已复制' : '复制原始数据'}>
      {copied ? <IconCheckOutlineRegular size={14} /> : <IconCopyOutlineRegular size={14} />}
      {copied ? '已复制' : '复制'}
    </button>
  )
}

function ResultPresentation({ presentation }: { presentation: WorkPresentation }) {
  switch (presentation.kind) {
    case 'terminal':
      return (
        <TerminalBlock
          command={presentation.command}
          cwd={presentation.cwd ?? undefined}
          output={presentation.output}
          exitCode={presentation.exitCode ?? undefined}
          signal={presentation.signal ?? undefined}
          running={presentation.running}
          maxLines={18}
          labels={TERMINAL_LABELS}
        />
      )
    case 'read':
      return (
        <ReadBlock
          label={presentation.label}
          lang={presentation.lang ?? undefined}
          lines={presentation.lines}
          totalLines={presentation.totalLines}
          maxLines={18}
          labels={READ_LABELS}
        />
      )
    case 'diff':
      return <DiffBlock diffs={presentation.diffs} maxLines={18} labels={DIFF_LABELS} />
    case 'json':
      return <div className={css.jsonSurface}><JsonTree data={presentation.data} label="结构化结果" labels={JSON_LABELS} /></div>
    case 'text':
      return (
        <article className={css.documentResult} data-watcher-document="">
          <MarkdownText text={presentation.text} labels={MARKDOWN_LABELS} />
        </article>
      )
    case 'image':
      return (
        <div className={css.artifactResult}>
          <div className={css.artifactGlyph} aria-hidden="true">▧</div>
          <strong>图片附件</strong>
          <span>附件已保留在本次会话记录中</span>
          {isJsonValue(presentation.attachment)
            ? <div className={css.jsonSurface}><JsonTree data={presentation.attachment} label="图片附件信息" labels={JSON_LABELS} /></div>
            : null}
        </div>
      )
    case 'empty':
      return <div className={css.detailEmpty}>这次执行还没有可显示的结果</div>
  }
}

function preferredItem(group: WorkGroup): WorkItem | null {
  return group.items.find(item => item.status === 'failure' && item.recoveredBy === null)
    ?? group.items.find(item => item.status === 'waiting' || item.status === 'running')
    ?? group.items.at(-1)
    ?? null
}

function itemPattern(item: WorkItem): string | null {
  if (item.retryIndex > 0) return `重试 ${item.retryIndex} 次`
  if (item.iterationIndex > 0) return `迭代第 ${item.iterationIndex + 1} 版`
  if (item.recoveredBy !== null) return '后续已恢复'
  return null
}

function safeLocalStorage(): Storage | undefined {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}

/** 订阅本地价格表变更事件，使单发请求费用估算随设置页保存实时刷新。 */
function useRequestPricingTable() {
  const [table, setTable] = useState(() => mergePricing(defaultPricing(), readStoredOverride(safeLocalStorage())))
  useEffect(() => {
    const update = () => setTable(mergePricing(defaultPricing(), readStoredOverride(safeLocalStorage())))
    window.addEventListener('watcher-pricing-settings', update)
    return () => window.removeEventListener('watcher-pricing-settings', update)
  }, [])
  return table
}

function ExecutionInspector({
  group,
  selectedItemId,
  live,
  now,
  closing,
  onSelectItem,
  onBack,
  onExited,
}: {
  group: WorkGroup
  selectedItemId: string | null
  live: boolean
  now: number
  closing: boolean
  onSelectItem: (id: string) => void
  onBack: () => void
  onExited: () => void
}) {
  const [tab, setTab] = useState<DetailTab>('result')
  const backBtnRef = useRef<HTMLButtonElement>(null)
  const prevBtnRef = useRef<HTMLButtonElement>(null)
  const nextBtnRef = useRef<HTMLButtonElement>(null)
  const pendingStepFocus = useRef<'prev' | 'next' | null>(null)
  const fallback = preferredItem(group)
  const selected = group.items.find(item => item.id === selectedItemId) ?? fallback
  const currentIndex = selected === null ? -1 : group.items.findIndex(item => item.id === selected.id)
  const totalItems = group.items.length
  const prevItem = currentIndex > 0 ? group.items[currentIndex - 1] : null
  const nextItem = currentIndex >= 0 && currentIndex < totalItems - 1 ? group.items[currentIndex + 1] : null

  useEffect(() => {
    backBtnRef.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => setTab('result'), [group.id, selected?.id])

  useLayoutEffect(() => {
    const dir = pendingStepFocus.current
    if (dir === null) return
    pendingStepFocus.current = null
    // 步进按钮到达首尾变为禁用态时，将焦点迁移至仍可操作的控件，避免焦点落回 BODY。
    if (dir === 'next' && nextItem === null) {
      ;(prevItem !== null ? prevBtnRef.current : backBtnRef.current)?.focus({ preventScroll: true })
    } else if (dir === 'prev' && prevItem === null) {
      ;(nextItem !== null ? nextBtnRef.current : backBtnRef.current)?.focus({ preventScroll: true })
    }
  }, [selected?.id, prevItem, nextItem])

  if (selected === null) return null
  const duration = formatDuration(itemElapsedMs(selected, live && selected.status === 'running', now))
  const raw = rawOf(selected)
  const hasInput = Object.keys(selected.args).length > 0
  const pattern = itemPattern(selected)
  const displayIndex = currentIndex >= 0 ? currentIndex + 1 : 1
  const hasGroupSignals = group.parallelStepCount > 0
    || group.retryCount > 0
    || group.iterationCount > 0
    || group.unconfirmedFailureCount > 0

  return (
    <aside
      className={css.inspector}
      aria-label={`${selected.title} 的执行详情`}
      data-ud-check="watcher-inspector"
      data-ud-role="panel"
      data-closing={closing ? '' : undefined}
      onAnimationEnd={closing
        ? event => {
          // 嵌套结果的过渡事件会冒泡，只认当前面板容器自身的动画结束。
          if (event.target === event.currentTarget) onExited()
        }
        : undefined}
    >
      <header className={css.inspectorHeader}>
        <div className={css.inspectorTopBar}>
          <button
            ref={backBtnRef}
            type="button"
            className={css.inspectorBack}
            onClick={onBack}
            aria-label="返回工作路径"
            title="返回工作路径"
          >
            <IconChevronRightOutlineRegular size={13} aria-hidden="true" />
            工作路径
          </button>
          <nav className={css.inspectorStepper} aria-label="切换阶段内执行记录">
            <button
              ref={prevBtnRef}
              type="button"
              className={css.stepperBtn}
              disabled={prevItem === null}
              aria-label="上一条执行"
              title="上一条执行"
              onClick={() => {
                if (prevItem !== null) {
                  pendingStepFocus.current = 'prev'
                  onSelectItem(prevItem.id)
                }
              }}
            >
              上一条
            </button>
            <span className={css.stepperCount} aria-live="polite">
              {displayIndex} / {totalItems}
            </span>
            <button
              ref={nextBtnRef}
              type="button"
              className={css.stepperBtn}
              disabled={nextItem === null}
              aria-label="下一条执行"
              title="下一条执行"
              onClick={() => {
                if (nextItem !== null) {
                  pendingStepFocus.current = 'next'
                  onSelectItem(nextItem.id)
                }
              }}
            >
              下一条
            </button>
          </nav>
        </div>
        <div className={css.inspectorBreadcrumb}>
          对话轮次 {group.turn || '—'} · {group.title} · 步骤 {selected.step || '—'}
        </div>
        <h2 className={css.inspectorTitle} id={`detail-title-${selected.id}`}>{selected.title}</h2>
        {selected.subtitle ? (
          <p className={css.inspectorSubtitle} title={selected.subtitle}>{selected.subtitle}</p>
        ) : null}
        <div className={css.statusLine} data-status={selected.status}>
          <StatusMark status={selected.status} />
          <span>{STATUS_LABEL[selected.status]}</span>
          {pattern === null ? null : <span className={css.patternLabel}>{pattern}</span>}
          {duration !== null || selected.exitCode !== null || selected.signal !== null ? (
            <span className={css.location}>
              {duration === null ? null : <span>耗时 {duration}</span>}
              {selected.exitCode === null ? null : (
                <span data-error={selected.exitCode === 0 ? undefined : ''}>退出码 {selected.exitCode}</span>
              )}
              {selected.signal === null ? null : <span data-error="">信号 {selected.signal}</span>}
            </span>
          ) : null}
        </div>
        {hasGroupSignals ? (
          <div className={css.groupSignals} aria-label="工作模式">
            {group.parallelStepCount > 0 ? <span>并行 {group.parallelStepCount} 次</span> : null}
            {group.retryCount > 0 ? <span data-retry="">重试 {group.retryCount} 次</span> : null}
            {group.iterationCount > 0 ? <span>有 {group.iterationCount} 次迭代</span> : null}
            {group.unconfirmedFailureCount > 0 ? <span data-error="">{group.unconfirmedFailureCount} 条失败后未见成功证据</span> : null}
          </div>
        ) : null}
      </header>

      <div className={css.inspectorBody}>
        <section className={css.detailSection} aria-labelledby={`detail-title-${selected.id}`}>
          <div className={css.tabs} role="tablist" aria-label="执行数据">
            {([
              ['result', '结果'],
              ['input', '输入'],
              ['raw', '原始'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                className={css.tab}
                data-active={tab === id ? '' : undefined}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className={css.tabPanel} role="tabpanel">
            {tab === 'result' ? <ResultPresentation presentation={selected.presentation} /> : null}
            {tab === 'input'
              ? hasInput
                ? <div className={css.jsonSurface}><JsonTree data={selected.args} label="执行输入" labels={JSON_LABELS} /></div>
                : <div className={css.detailEmpty}>这条记录没有工具输入</div>
              : null}
            {tab === 'raw'
              ? (
                <div className={css.rawPanel}>
                  <div className={css.rawToolbar}>
                    <span>完整原始数据 · 不截断</span>
                    <CopyRawButton text={raw} />
                  </div>
                  <pre>{raw || '没有原始数据'}</pre>
                </div>
              )
              : null}
          </div>
        </section>
      </div>
      <footer className={css.inspectorFooter}>只读观察 · 不会改变 Agent</footer>
    </aside>
  )
}

type InsightRequest = InsightsView['requests'][number]
type SurfaceKey = 'system' | 'tools' | 'memory' | 'files' | 'results' | 'conversation'

const SURFACE_BUCKETS: ReadonlyArray<{ key: SurfaceKey; label: string; color: string }> = [
  { key: 'system', label: '系统', color: '#8b5cf6' },
  { key: 'tools', label: '工具', color: '#0ea5e9' },
  { key: 'memory', label: '记忆', color: '#f59e0b' },
  { key: 'files', label: '文件', color: '#22c55e' },
  { key: 'results', label: '工具结果', color: '#ec4899' },
  { key: 'conversation', label: '对话', color: '#6366f1' },
]

const fmtK = (n: number) => {
  if (!Number.isFinite(n)) return '0'
  const abs = Math.abs(n)
  if (abs >= 10000) return `${(n / 1000).toFixed(0)}K`
  if (abs >= 1000) return `${(n / 1000).toFixed(1)}K`
  return String(Math.round(n))
}

const fmtSignedK = (n: number) => `${n < 0 ? '−' : '+'}${fmtK(Math.abs(n))}`

/**
 * Per-request detail column: the settled usage ledger plus the estimated
 * prompt composition/delta the engine snapshots at each settlement.
 * Shares the docked inspector frame so it swaps in place of ExecutionInspector.
 */
function RequestInspector({
  request,
  trace,
  now,
  closing,
  hostSurface = false,
  onBack,
  onExited,
}: {
  request: InsightRequest
  /** Step 的模型阶段 trace：输出/未归因耗时只有 trace 里有，用量账本没有。 */
  trace: ModelStepTrace | null
  now: number
  closing: boolean
  /** Host meter is the reading, so this delta is not the prompt's real change. */
  hostSurface?: boolean
  onBack: () => void
  onExited: () => void
}) {
  const backBtnRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    backBtnRef.current?.focus({ preventScroll: true })
  }, [])
  const u = request.usage
  const pricingTable = useRequestPricingTable()
  const costEstimate = useMemo(() => {
    if (u === null) return null
    return estimateModelUsage({
      model: request.route?.model,
      input: u.input,
      output: u.output,
      cacheRead: u.cacheRead,
      cacheWrite: u.cacheWrite,
      tokens: u.tokens,
    }, pricingTable)
  }, [u, request.route?.model, pricingTable])
  const costText = costEstimate === null ? '未知' : formatEstimate(costEstimate, 'zh')
  const costTitle = costEstimate?.status === 'unknown'
    ? '当前模型或分项缺少本地单价，无法估算'
    : costEstimate?.status === 'partial'
      ? '部分分项缺少本地单价，仅为已标价部分估算，非账单'
      : '按本地价格表估算，非账单'
  const stageMetrics = trace === null ? null : modelStageMetrics(trace, now)
  const prompt = u === null ? 0 : u.input + u.cacheRead + u.cacheWrite
  const cachePct = u !== null && prompt > 0 ? Math.round((u.cacheRead / prompt) * 100) : null
  const surfaceTotal = Math.max(1, request.surface.total)
  const deltaRows = SURFACE_BUCKETS
    .map(b => ({ ...b, value: request.delta[b.key] }))
    .filter(row => row.value !== 0)
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
  const routeText = `${request.route?.provider ?? '未标注提供方'}/${request.route?.model ?? '未标注模型'}`
  return (
    <aside
      className={css.inspector}
      aria-label={`对话轮次 ${request.turn || '—'} 步骤 ${request.step || '—'} 的请求用量`}
      data-ud-check="watcher-inspector"
      data-ud-role="panel"
      data-closing={closing ? '' : undefined}
      onAnimationEnd={closing
        ? event => {
          if (event.target === event.currentTarget) onExited()
        }
        : undefined}
    >
      <header className={css.inspectorHeader}>
        <button
          ref={backBtnRef}
          type="button"
          className={css.inspectorBack}
          onClick={onBack}
          aria-label="返回工作路径"
          title="返回工作路径"
        >
          <IconChevronRightOutlineRegular size={13} aria-hidden="true" />
          工作路径
        </button>
        <h2 className={css.inspectorTitle}>请求透视</h2>
        <p className={css.inspectorSummary}>
          对话轮次 {request.turn || '—'} · 步骤 {request.step || '—'} · {routeText}
        </p>
      </header>

      <div className={css.inspectorBody}>
        <section className={css.reqSection} aria-label="这一发用量">
          <div className={css.sectionHeading}>
            <h3>这一发用量</h3>
            <span>{u === null ? '未上报' : '● 厂商上报'}</span>
          </div>
          {u === null ? (
            <p className={css.reqNote}>这一发没有上报用量（可能被取消或失败）。</p>
          ) : (
            <>
              <dl className={css.reqMetrics}>
                <div className={css.reqMetric}><dt>输入</dt><dd>{u.input.toLocaleString('zh-CN')}</dd></div>
                <div className={css.reqMetric}><dt>缓存命中</dt><dd>{u.cacheReported === false ? '未上报' : <>{u.cacheRead.toLocaleString('zh-CN')}{cachePct === null ? '' : ` · ${cachePct}%`}</>}</dd></div>
                <div className={css.reqMetric}><dt>缓存写入</dt><dd>{u.cacheWrite.toLocaleString('zh-CN')}</dd></div>
                <div className={css.reqMetric}><dt>输出</dt><dd>{u.output.toLocaleString('zh-CN')}</dd></div>
                {u.reasoning === null ? null : <div className={css.reqMetric}><dt>推理</dt><dd>{u.reasoning.toLocaleString('zh-CN')}</dd></div>}
                <div className={css.reqMetric} title={costTitle}><dt>估算费用</dt><dd>{costText}</dd></div>
              </dl>
              {u.cacheReported !== false && cachePct !== null && cachePct < 60 && prompt > 0 ? (
                <p className={css.reqNote}>缓存命中偏低 — 前缀可能被注入、文件变更或压缩打断。</p>
              ) : null}
            </>
          )}
        </section>

        <section className={css.reqSection} aria-label="这发装了什么">
          <div className={css.sectionHeading}>
            <h3>这发装了什么</h3>
            <span>~按内容长度估算</span>
          </div>
          <div className={css.reqBar} role="img" aria-label="提示词构成">
            {SURFACE_BUCKETS.filter(b => request.surface[b.key] > 0).map(b => (
              <i
                key={b.key}
                style={{ flexGrow: request.surface[b.key], background: b.color }}
                title={`${b.label} ~${fmtK(request.surface[b.key])}`}
              />
            ))}
          </div>
          <div className={css.reqLegend}>
            {SURFACE_BUCKETS.map(b => {
              const value = request.surface[b.key]
              if (value <= 0) return null
              return (
                <span key={b.key} className={css.reqLegendItem}>
                  <i style={{ background: b.color }} aria-hidden="true" />
                  {b.label} {Math.round((value / surfaceTotal) * 100)}%
                </span>
              )
            })}
          </div>
        </section>

        <section className={css.reqSection} aria-label="这发新增">
          <div className={css.sectionHeading}>
            <h3>这发新增</h3>
            <span>{hostSurface ? '会话外压缩不会出现在这里' : '相对上一发 · ~估算'}</span>
          </div>
          {hostSurface ? (
            <p className={css.reqNote}>较上一发只比较 Harness 会话水面，会话外压缩不会出现在这条差值里。</p>
          ) : deltaRows.length === 0 ? (
            <p className={css.reqNote}>与上一发相比提示词没有变化。</p>
          ) : (
            <div className={css.reqDeltas}>
              {deltaRows.map(row => (
                <div key={row.key} className={css.reqDelta}>
                  <i style={{ background: row.color }} aria-hidden="true" />
                  <span className={css.reqDeltaLabel}>{row.label}</span>
                  <span className={css.reqDeltaValue} data-negative={row.value < 0 ? '' : undefined}>{fmtSignedK(row.value)}</span>
                </div>
              ))}
              <div className={css.reqDelta} data-total="">
                <span className={css.reqDeltaLabel}>合计</span>
                <span className={css.reqDeltaValue} data-negative={request.delta.total < 0 ? '' : undefined}>{fmtSignedK(request.delta.total)}</span>
              </div>
            </div>
          )}
        </section>

        <section className={css.reqSection} aria-label="耗时">
          <div className={css.sectionHeading}>
            <h3>耗时</h3>
            <span>● 日志计时</span>
          </div>
          <dl className={css.reqMetrics}>
            <div className={css.reqMetric}><dt>首个响应</dt><dd>{formatDuration(request.firstMs) ?? '未记录'}</dd></div>
            <div className={css.reqMetric}><dt>可见推理</dt><dd>{formatDuration(request.reasoningMs) ?? '未记录'}</dd></div>
            <div className={css.reqMetric}><dt>输出 / 工具意图</dt><dd>{stageMetrics === null ? '未记录' : formatDuration(stageMetrics.outputMs) ?? '时间戳不可用'}</dd></div>
            {stageMetrics !== null && stageMetrics.unattributedMs !== null && stageMetrics.unattributedMs > 0
              ? <div className={css.reqMetric}><dt>重试 / 未归因</dt><dd>{formatDuration(stageMetrics.unattributedMs)}</dd></div>
              : null}
            <div className={css.reqMetric}><dt>模型总耗时</dt><dd>{formatDuration(request.modelMs) ?? '未记录'}</dd></div>
          </dl>
        </section>
      </div>
      <footer className={css.inspectorFooter}>只读观察 · 不会改变 Agent</footer>
    </aside>
  )
}
function IconLivingEye({ size = 17 }: { size?: number }) {
  return (
    <svg
      className={css.eye}
      data-ud-motion="watcher-eye-scan"
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill="none"
      aria-hidden="true"
    >
      <g className={css.eyeBlink}>
        <path
          className={css.eyeOutline}
          fill="currentColor"
          fillRule="evenodd"
          d="M9 3.25c-3.93 0-7.03 2.88-7.9 5.75.87 2.87 3.97 5.75 7.9 5.75s7.03-2.88 7.9-5.75C16.03 6.13 12.93 3.25 9 3.25Zm0 9.95A4.2 4.2 0 1 1 9 4.8a4.2 4.2 0 0 1 0 8.4Z"
        />
        <g className={css.eyePupil}>
          <circle cx="9" cy="9" r="2.05" fill="currentColor" />
          <circle cx="9.65" cy="8.35" r="0.45" fill="var(--dsw-specific-menu)" opacity="0.9" />
        </g>
      </g>
    </svg>
  )
}

function groupBadges(group: WorkGroup) {
  return (
    <span className={css.groupBadges} aria-hidden="true">
      {group.parallelStepCount > 0
        ? <span data-kind="parallel">{group.parallelStepCount === 1 ? '并行' : `并行 ${group.parallelStepCount} 组`}</span>
        : null}
      {group.retryCount > 0 ? <span data-kind="retry">重试 {group.retryCount}</span> : null}
      {group.iterationCount > 0 ? <span data-kind="iteration">迭代 {group.iterationCount}</span> : null}
    </span>
  )
}

function showOverviewTag(state: ReturnType<typeof overviewStateOf>): boolean {
  return state === 'waiting' || state === 'failure' || state === 'interrupted' || state === 'partial'
}

function itemMeta(item: WorkItem, { branch, step }: { branch: number | null; step: number | null }): string {
  return [
    step === null ? null : `步骤 ${step || '—'}`,
    item.toolName ?? item.source,
    branch === null ? null : `分支 ${branch}`,
    itemPattern(item),
  ].filter((part): part is string => part !== null && part !== '').join(' · ')
}

function branchNumberOf(step: WorkStep, item: WorkItem): number | null {
  if (!step.parallel) return null
  const index = step.items.findIndex(candidate => candidate.id === item.id)
  return index < 0 ? null : index + 1
}

function clusterBasisLabel(cluster: WorkCluster): string | null {
  if (cluster.executionCount < 2) return null
  if (cluster.basis === 'mutable-target' || cluster.basis === 'shared-target') return '同一目标'
  if (cluster.basis === 'exact-call') return '同一指令'
  return null
}

function reasoningAttemptDuration(attempt: ModelAttempt, now: number): number | null {
  if (attempt.firstReasoningTime === null || attempt.lastReasoningTime === null) return null
  const end = attempt.kind === 'running' && attempt.firstOutputTime === null
    ? now
    : attempt.lastReasoningTime
  return Math.max(0, end - attempt.firstReasoningTime)
}

function reasoningAttemptState(attempt: ModelAttempt): string {
  if (attempt.kind === 'running') return '生成中'
  if (attempt.kind === 'retried') return '已重试'
  if (attempt.kind === 'interrupted') return '已中断'
  return '已完成'
}

function reasoningAttemptMeta(attempt: ModelAttempt, now: number): string {
  const duration = formatDuration(reasoningAttemptDuration(attempt, now))
  return [
    reasoningAttemptState(attempt),
    duration ?? '分段耗时不可用',
    `${attempt.fragments.length} 个流片段`,
    attempt.kind === 'retried' ? `等待重试 ${formatDuration(attempt.retryDelayMs) ?? '—'}` : null,
  ].filter((value): value is string => value !== null).join(' · ')
}

function ModelStage({
  trace,
  stepId,
  anchorId,
  now,
  open,
  disclosure,
  request,
  pendingEstimate,
  hostSurface = false,
  onToggle,
  onToggleReasoning,
  onOpenRequest,
}: {
  trace: ModelStepTrace
  stepId: string
  anchorId?: string
  now: number
  open: boolean
  disclosure: DisclosureState
  request?: InsightRequest
  /** In-flight next-request estimate (tokens), shown while this step's usage is unsettled. */
  pendingEstimate?: number | null
  /** Host meter is the reading, so the fold delta is not the prompt's real change. */
  hostSurface?: boolean
  onToggle: () => void
  onToggleReasoning: (key: string) => void
  onOpenRequest?: (request: InsightRequest) => void
}) {
  const metrics = modelStageMetrics(trace, now)
  const hasReasoning = hasReasoningEvidence(trace)
  const total = formatDuration(metrics.totalMs)
  const visibleReasoning = formatDuration(metrics.visibleReasoningMs)
  const reasoningAttempts = trace.attempts.filter(attempt => attempt.reasoningText.trim() !== '')
  const summary = [
    total === null ? '时间不完整' : `模型 ${total}`,
    hasReasoning
      ? visibleReasoning === null ? '可见推理已记录' : `可见推理 ${visibleReasoning}`
      : null,
    trace.reasoningTokens === null ? null : `${trace.reasoningTokens.toLocaleString('zh-CN')} 推理 token`,
    metrics.live ? '进行中' : null,
  ].filter((value): value is string => value !== null).join(' · ')
  const bodyId = `watcher-model-stage-${stepId}`

  const requestChip = (() => {
    if (request !== undefined) {
      const u = request.usage
      if (u === null) return null
      const prompt = u.input + u.cacheRead + u.cacheWrite
      const cacheUnknown = u.cacheReported === false
      const pct = cacheUnknown || prompt <= 0 ? null : Math.round((u.cacheRead / prompt) * 100)
      const delta = request.delta.total
      const deltaNote = hostSurface
        ? '较上一发不含会话外压缩，不把水面差值当作提示词真实增减'
        : `提示词较上一发 ${fmtSignedK(delta)}（~估算）`
      const label = hostSurface
        ? `${fmtK(prompt)} · ${pct === null ? '—' : `${pct}%`}`
        : `${fmtK(prompt)} · ${pct === null ? '—' : `${pct}%`} · ${fmtSignedK(delta)}`
      return (
        <button
          type="button"
          className={css.requestChip}
          title={`请求用量 ${prompt.toLocaleString('zh-CN')} token（● 厂商上报）· 缓存命中 ${cacheUnknown ? '未上报' : `${pct ?? '—'}%`} · ${deltaNote} · 点击查看请求透视`}
          aria-label={`查看请求透视：${label}`}
          onClick={event => {
            event.stopPropagation()
            onOpenRequest?.(request)
          }}
        >
          <span>{label}</span>
          <IconChevronRightOutlineRegular size={10} className={css.requestChipChevron} aria-hidden="true" />
        </button>
      )
    }
    if (pendingEstimate !== null && pendingEstimate !== undefined && pendingEstimate > 0) {
      return (
        <span
          className={css.requestChip}
          data-live=""
          title="本发请求正在进行；精确用量在模型结算后显示，当前为下一发提示词估算 ○"
        >
          ~{fmtK(pendingEstimate)} ○
        </span>
      )
    }
    return null
  })()

  return (
    <section id={anchorId} className={css.modelStage} data-live={metrics.live ? '' : undefined}>
      <div className={css.modelStageHead}>
        <button
          type="button"
          className={css.modelStageToggle}
          aria-expanded={open}
          aria-controls={bodyId}
          title="模型阶段只使用 DSH 会话中供应商公开写入的事件"
          onClick={onToggle}
        >
          <IconChevronRightOutlineRegular size={11} className={css.modelStageChevron} />
          <span className={css.modelStageGlyph} aria-hidden="true" />
          <span className={css.modelStageCopy}>
            <span className={css.modelStageTitle}>模型阶段</span>
            <span className={css.modelStageSummary}>{summary}</span>
          </span>
        </button>
        {requestChip}
      </div>

      <div id={bodyId} className={css.modelStageBody} hidden={!open}>
        {reasoningAttempts.length === 0
          ? <p className={css.modelStageNote}>本 Step 没有供应商可见推理记录</p>
          : reasoningAttempts.length === 1
            ? (() => {
              const attempt = reasoningAttempts[0]
              const meta = reasoningAttemptMeta(attempt, now)
              return (
                <div className={css.reasoningAttempts}>
                  <p className={css.modelStageNote}>仅展示供应商写入 DSH 会话的可见 reasoning；不补写未记录内容。</p>
                  <section className={css.reasoningInline}>
                    <div className={css.reasoningInlineHeader}>
                      <span className={css.reasoningLabel}>推理记录</span>
                      <span className={css.reasoningInlineMeta}>{meta}</span>
                    </div>
                    <article className={css.reasoningBody}>
                      <MarkdownText text={attempt.reasoningText} labels={MARKDOWN_LABELS} />
                    </article>
                  </section>
                </div>
              )
            })()
            : (
              <div className={css.reasoningAttempts}>
                <p className={css.modelStageNote}>仅展示供应商写入 DSH 会话的可见 reasoning；不补写未记录内容。</p>
                {reasoningAttempts.map(attempt => {
                  const key = `${stepId}:attempt:${attempt.attempt}`
                  const reasoningOpen = layerDisclosureOpen(disclosure, 'reasoning', key)
                  const meta = reasoningAttemptMeta(attempt, now)
                  return (
                    <section key={key} className={css.reasoningDisclosure} data-open={reasoningOpen ? '' : undefined}>
                      <button
                        type="button"
                        className={css.reasoningToggle}
                        aria-expanded={reasoningOpen}
                        aria-controls={`watcher-reasoning-${key}`}
                        onClick={() => onToggleReasoning(key)}
                      >
                        <IconChevronRightOutlineRegular size={11} className={css.reasoningChevron} />
                        <span className={css.reasoningLabel}>{`尝试 ${attempt.attempt}`}</span>
                        <span className={css.reasoningMeta}>{meta}</span>
                      </button>
                      <article
                        id={`watcher-reasoning-${key}`}
                        className={css.reasoningBody}
                        hidden={!reasoningOpen}
                      >
                        <MarkdownText text={attempt.reasoningText} labels={MARKDOWN_LABELS} />
                      </article>
                    </section>
                  )
                })}
              </div>
            )}
      </div>
    </section>
  )
}

function OverviewOccurrenceButton({
  item,
  occurrenceNumber,
  branch,
  step,
  live,
  selected,
  now,
  onSelect,
}: {
  item: WorkItem
  occurrenceNumber: number
  branch: number | null
  step: number | null
  live: boolean
  selected: boolean
  now: number
  onSelect: () => void
}) {
  const duration = formatDuration(itemElapsedMs(item, live, now))
  const meta = itemMeta(item, { branch, step })
  return (
    <button
      type="button"
      className={css.overviewOccurrence}
      data-selected={selected ? '' : undefined}
      data-current={live ? '' : undefined}
      data-status={item.status}
      data-watcher-step={item.step === null ? undefined : `${item.turn}:${item.step}`}
      data-ud-motion="watcher-live-append"
      aria-current={live ? 'step' : undefined}
      aria-pressed={selected}
      aria-label={`记录 ${occurrenceNumber}，${item.title}，${meta}${duration === null ? '' : `，耗时 ${duration}`}，${STATUS_LABEL[item.status]}`}
      onClick={onSelect}
    >
      <span className={css.overviewOccurrenceIndex}>{String(occurrenceNumber).padStart(2, '0')}</span>
      <span className={css.overviewOccurrenceDotSlot} aria-hidden="true">
        <StatusMark status={item.status} className={css.overviewOccurrenceDot} />
      </span>
      <span className={css.overviewOccurrenceCopy}>
        <span className={css.overviewOccurrenceTitle}>{item.title}</span>
        <span className={css.overviewOccurrenceMeta}>{meta}</span>
      </span>
      {duration === null ? null : <span className={css.overviewOccurrenceDuration}>{duration}</span>}
      <IconChevronRightOutlineRegular size={12} className={css.overviewOccurrenceChevron} />
    </button>
  )
}

function PhaseOverview({
  group,
  domPrefix,
  isNow,
  running,
  now,
  selectedGroup,
  selectedItemId,
  observationMode,
  open,
  disclosure,
  requestForStep,
  pendingForStep,
  hostSurface = false,
  onToggle,
  onToggleLayer,
  onToggleReasoning,
  onSelectItem,
  onOpenRequest,
}: {
  group: WorkGroup
  domPrefix: string
  isNow: boolean
  running: boolean
  now: number
  selectedGroup: boolean
  selectedItemId: string | null
  observationMode: ObservationMode
  open: boolean
  disclosure: DisclosureState
  requestForStep: (turn: number, step: number) => InsightRequest | undefined
  /** In-flight estimate for a step whose request has not settled yet. */
  pendingForStep: (turn: number, step: number) => number | null
  /** Host meter is the reading, so a fold delta is not the prompt's real change. */
  hostSurface?: boolean
  onToggle: () => void
  onToggleLayer: (layer: DisclosureLayer, key: string) => void
  onToggleReasoning: (key: string, modelKey: string) => void
  onSelectItem: (item: WorkItem) => void
  onOpenRequest: (request: InsightRequest) => void
}) {
  const phaseState = overviewStateOf(group.status, isNow)
  const phaseDuration = formatDuration(groupElapsedMs(group, isNow && running, now))
  const phaseSummary = [
    `${group.steps.length} 个步骤`,
    `${group.executionCount} 次执行`,
    phaseDuration,
  ].filter((part): part is string => part !== null).join(' · ')
  const latestItemId = group.items.at(-1)?.id ?? null
  const clusters = clusterWorkItems(group.items.filter(item => item.source !== 'model'))
  const modelSteps = group.steps.filter((step): step is WorkStep & { model: ModelStepTrace } => step.model !== null)
  const groupedModelsKey = `${group.id}:model-list`
  const groupedModelsOpen = layerDisclosureOpen(disclosure, 'model', groupedModelsKey)

  return (
    <section
      className={css.phase}
      data-selected={selectedGroup ? '' : undefined}
      data-now={isNow ? '' : undefined}
      data-overview-state={phaseState}
      aria-label={`${group.title}，${phaseSummary}，${OVERVIEW_STATE_LABEL[phaseState]}`}
    >
      <header className={css.phaseHeader}>
        <button
          type="button"
          className={css.phaseToggle}
          aria-expanded={open}
          aria-controls={`watcher-phase-body-${group.id}`}
          aria-label={`${group.title}，${phaseSummary}，${open ? '收起阶段' : '展开阶段'}`}
          onClick={onToggle}
        >
          <span className={css.phaseMarker} data-state={phaseState} aria-hidden="true" />
          <IconChevronRightOutlineRegular size={12} className={css.phaseChevron} />
          <span className={css.phaseCopy}>
            <span className={css.phaseTitleLine}>
              <span className={css.phaseTitle} data-watcher-group-title="">{group.title}</span>
              {groupBadges(group)}
              {showOverviewTag(phaseState)
                ? <span className={css.overviewTag} data-state={phaseState}>{OVERVIEW_STATE_LABEL[phaseState]}</span>
                : null}
            </span>
            <span className={css.phaseMeta}>{phaseSummary}</span>
          </span>
        </button>
      </header>

      <div id={`watcher-phase-body-${group.id}`} hidden={!open}>
        {observationMode === 'itemized'
          ? (
            <div className={css.stepTimeline} data-observation-mode="itemized">
              {group.steps.map(step => {
                const stepLive = isNow && running && step.items.some(item => item.id === latestItemId && item.status === 'running')
                const stepDuration = formatDuration(stepElapsedMs(step, stepLive, now))
                const stepOpen = layerDisclosureOpen(disclosure, 'step', step.id)
                const modelMetrics = step.model === null ? null : modelStageMetrics(step.model, now)
                const modelDuration = formatDuration(modelMetrics?.totalMs ?? null)
                const showStepTotal = stepDuration !== null && stepDuration !== modelDuration
                const modelOpen = layerDisclosureOpen(disclosure, 'model', step.id)
                const timelineEntries = stepTimelineEntries(step)
                return (
                  <section
                    key={step.id}
                    id={`${domPrefix}-${step.turn}-step-${step.step}`}
                    className={css.overviewStep}
                    data-current={stepLive ? '' : undefined}
                    data-parallel={step.parallel ? '' : undefined}
                  >
                    <header className={css.overviewStepHeader}>
                      <button
                        type="button"
                        className={css.stepToggle}
                        aria-expanded={stepOpen}
                        aria-controls={`watcher-step-body-${step.id}`}
                        aria-label={`步骤 ${step.step || '—'}，${step.executionCount} 次执行${stepDuration === null ? '' : `，耗时 ${stepDuration}`}，${stepOpen ? '收起步骤' : '展开步骤'}`}
                        onClick={() => onToggleLayer('step', step.id)}
                      >
                        <IconChevronRightOutlineRegular size={11} className={css.stepChevron} />
                        <span className={css.overviewStepLabel}>步骤 {step.step || '—'}</span>
                        <span className={css.overviewStepSignals}>
                          {step.parallel
                            ? <span className={css.parallelLabel}>{step.executionCount} 项并行</span>
                            : step.executionCount > 0
                              ? <span>{step.executionCount} 次</span>
                              : null}
                          {modelDuration === null ? null : <span>模型 {modelDuration}</span>}
                          {showStepTotal ? <span>总 {stepDuration}</span> : null}
                        </span>
                      </button>
                    </header>
                    <div id={`watcher-step-body-${step.id}`} className={css.overviewOccurrences} hidden={!stepOpen}>
                      {timelineEntries.map(entry => {
                        if (entry.kind === 'model') {
                          return (
                            <ModelStage
                              key={`model:${step.id}`}
                              trace={entry.trace}
                              stepId={step.id}
                              anchorId={`${domPrefix}-${step.turn}-step-${step.step}-model`}
                              now={now}
                              open={modelOpen}
                              disclosure={disclosure}
                              request={requestForStep(step.turn, step.step)}
                              pendingEstimate={pendingForStep(step.turn, step.step)}
                              hostSurface={hostSurface}
                              onToggle={() => onToggleLayer('model', step.id)}
                              onToggleReasoning={key => onToggleReasoning(key, step.id)}
                              onOpenRequest={onOpenRequest}
                            />
                          )
                        }

                        const item = entry.item
                        return (
                          <OverviewOccurrenceButton
                            key={item.id}
                            item={item}
                            occurrenceNumber={group.items.findIndex(candidate => candidate.id === item.id) + 1}
                            branch={step.parallel ? entry.occurrenceIndex + 1 : null}
                            step={null}
                            live={stepLive && item.id === latestItemId && item.status === 'running'}
                            selected={selectedGroup && selectedItemId === item.id}
                            now={now}
                            onSelect={() => onSelectItem(item)}
                          />
                        )
                      })}
                    </div>
                  </section>
                )
              })}
            </div>
          )
          : (
            <div className={css.analysisClusters} data-observation-mode="grouped">
              {modelSteps.length === 0
                ? null
                : (
                  <section className={css.groupedModelStages} data-open={groupedModelsOpen ? '' : undefined}>
                    <button
                      type="button"
                      className={css.groupedModelToggle}
                      aria-expanded={groupedModelsOpen}
                      aria-controls={`watcher-grouped-models-${group.id}`}
                      onClick={() => onToggleLayer('model', groupedModelsKey)}
                    >
                      <IconChevronRightOutlineRegular size={11} className={css.groupedModelChevron} />
                      <span>
                        <strong>模型阶段汇总</strong>
                        <small>{modelSteps.length} 个 Step · 按 Step 保留，不合并推理</small>
                      </span>
                    </button>
                    <div
                      id={`watcher-grouped-models-${group.id}`}
                      className={css.groupedModelList}
                      hidden={!groupedModelsOpen}
                    >
                      {modelSteps.map(step => {
                        const modelOpen = layerDisclosureOpen(disclosure, 'model', step.id)
                        return (
                          <div
                            key={step.id}
                            id={`${domPrefix}-${step.turn}-step-${step.step}-model`}
                            data-watcher-step={`${step.turn}:${step.step}`}
                            className={css.groupedModelStep}
                          >
                            <span className={css.groupedModelStepLabel}>步骤 {step.step || '—'}</span>
                            <ModelStage
                              trace={step.model}
                              stepId={`${step.id}:grouped`}
                              now={now}
                              open={modelOpen}
                              disclosure={disclosure}
                              request={requestForStep(step.turn, step.step)}
                              pendingEstimate={pendingForStep(step.turn, step.step)}
                              hostSurface={hostSurface}
                              onToggle={() => onToggleLayer('model', step.id)}
                              onToggleReasoning={key => onToggleReasoning(key, step.id)}
                              onOpenRequest={onOpenRequest}
                            />
                          </div>
                        )
                      })}
                    </div>
                  </section>
                )}
              {clusters.map(cluster => {
                if (cluster.executionCount === 1) {
                  const item = cluster.items[0]
                  const sourceStep = group.steps.find(step => step.items.some(candidate => candidate.id === item.id))
                  const branch = sourceStep === undefined ? null : branchNumberOf(sourceStep, item)
                  return (
                    <div key={cluster.id} className={css.analysisSingleton}>
                      <OverviewOccurrenceButton
                        item={item}
                        occurrenceNumber={group.items.findIndex(candidate => candidate.id === item.id) + 1}
                        branch={branch}
                        step={item.step}
                        live={isNow && running && item.id === latestItemId && item.status === 'running'}
                        selected={selectedGroup && selectedItemId === item.id}
                        now={now}
                        onSelect={() => onSelectItem(item)}
                      />
                    </div>
                  )
                }
                const clusterOpen = layerDisclosureOpen(disclosure, 'cluster', cluster.id)
                const basisLabel = clusterBasisLabel(cluster)
                const outcome = clusterOutcomeSummary(cluster)
                const clusterMeta = [
                  basisLabel,
                  `${cluster.executionCount} 次执行`,
                  `${cluster.stepCount} 个步骤`,
                  outcome,
                ].filter((part): part is string => part !== null && part !== '').join(' · ')
                return (
                  <section key={cluster.id} className={css.analysisCluster} data-open={clusterOpen ? '' : undefined}>
                    <button
                      type="button"
                      className={css.analysisClusterToggle}
                      aria-expanded={clusterOpen}
                      aria-controls={`watcher-cluster-body-${cluster.id}`}
                      aria-label={`${cluster.title}，${clusterMeta}，${clusterOpen ? '收起同类执行' : '展开同类执行'}`}
                      onClick={() => onToggleLayer('cluster', cluster.id)}
                    >
                      <IconChevronRightOutlineRegular size={11} className={css.analysisClusterChevron} />
                      <span className={css.analysisClusterDotSlot} aria-hidden="true">
                        <StatusMark status={cluster.latestStatus} className={css.analysisClusterDot} />
                      </span>
                      <span className={css.analysisClusterCopy}>
                        <span className={css.analysisClusterTitle}>{cluster.title}</span>
                        <span className={css.analysisClusterMeta}>{clusterMeta}</span>
                      </span>
                      {cluster.executionCount > 1
                        ? <span className={css.analysisClusterCount}>×{cluster.executionCount}</span>
                        : null}
                    </button>
                    <div
                      id={`watcher-cluster-body-${cluster.id}`}
                      className={css.analysisClusterItems}
                      hidden={!clusterOpen}
                    >
                      {cluster.items.map(item => {
                        const sourceStep = group.steps.find(step => step.items.some(candidate => candidate.id === item.id))
                        const branch = sourceStep === undefined ? null : branchNumberOf(sourceStep, item)
                        return (
                          <OverviewOccurrenceButton
                            key={item.id}
                            item={item}
                            occurrenceNumber={group.items.findIndex(candidate => candidate.id === item.id) + 1}
                            branch={branch}
                            step={item.step}
                            live={isNow && running && item.id === latestItemId && item.status === 'running'}
                            selected={selectedGroup && selectedItemId === item.id}
                            now={now}
                            onSelect={() => onSelectItem(item)}
                          />
                        )
                      })}
                    </div>
                  </section>
                )
              })}
            </div>
          )}
      </div>
    </section>
  )
}

/**
 * The header slot passes `useSessionStatus`. A host that has not mounted the
 * status table omits the prop; calling it would throw.
 */
export function pendingInteractionOf(
  useSessionStatus: ((select: (state: any) => any) => any) | undefined,
  sessionId: SessionId,
) {
  if (typeof useSessionStatus !== 'function') return undefined
  return useSessionStatus((state: any) => state.get(sessionId)?.pendingInteraction)
}

/** Native session-header utility: exact work picture, typed evidence, no steering. */
export function Watcher(props: WatcherProps) {
  const conversation = props.useConversation((state: any) => state)
  const chat = conversation?.views?.get('chat')
  if (chat === undefined) {
    return (
      <div className={css.root} data-dsh-watcher="header">
        <button
          type="button"
          className={css.trigger}
          data-waiting=""
          aria-disabled="true"
          title="Watcher 正在等待会话记录…"
          aria-label="Watcher 正在等待会话记录…"
        >
          <IconLivingEye />
        </button>
      </div>
    )
  }
  return <ReadyWatcher {...props} chat={chat} views={conversation.views} />
}

function ReadyWatcher({
  useSession,
  useSessionStatus,
  useProjection,
  sessionId,
  loadAllHistory,
  chat,
  views,
}: WatcherProps & Pick<WatcherSnapshot, 'chat' | 'views'>) {
  const sessionSnapshot = useSession((state: any) => state)
  const pending = pendingInteractionOf(useSessionStatus, sessionId)
  const snapshot = useMemo<WatcherSnapshot>(() => ({
    views,
    chat,
    nodes: chat.legacy.nodes,
    turnTimings: chat.legacy.turnTimings,
    runningCalls: chat.legacy.runningCalls,
    pending: pending === undefined ? [] : [pending],
    blank: sessionSnapshot.blank,
    running: sessionSnapshot.running,
    hasMore: sessionSnapshot.hasMore,
  }), [chat, views, pending, sessionSnapshot.blank, sessionSnapshot.hasMore, sessionSnapshot.running])
  const wholeSessionStats = useProjection('sessionStats')
  const wholeSessionInsights = useProjection('watcherInsights')
  // Host token-meter projection behind the Composer context meter (issue #43).
  // ContextPressureProjection lives on @deepseek-ai/dsh-token-meter/client.
  // That package is not installed, and adding it would pull peers this plugin
  // does not declare. contextReadingOf validates the value.
  const hostContextPressure = (useProjection as unknown as (key: string) => unknown)('contextPressure')
  const { picture, performanceByTurn } = useObservedPicture(sessionId, snapshot)
  const [open, setOpen] = useState(false)
  const [panelPin, setPanelPin] = useState<{ top: number; right: number } | null>(null)
  const panelPinTimer = useRef<number | null>(null)
  /** 拖拽缩放后固定右上角锚点（right/top），首次缩放前为 null。 */
  const [panelPos, setPanelPos] = useState<{ right: number; top: number } | null>(null)
  /** User-chosen panel size; unset falls back to the CSS auto/max-height layout. */
  const [panelSize, setPanelSize] = useState<{ width: number; height: number } | null>(null)
  const [resizing, setResizing] = useState(false)
  const [viewport, setViewport] = useState(() => ({
    width: typeof window === 'undefined' ? 1280 : window.innerWidth,
    height: typeof window === 'undefined' ? 800 : window.innerHeight,
  }))
  const resizeStart = useRef<{ x: number; y: number; w: number; h: number } | null>(null)
  /** The natural size the panel opened at — the floor; resize can only grow. */
  const resizeMin = useRef<{ w: number; h: number } | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const panelPosition = useAnchoredPosition({
    open,
    anchorRef: triggerRef,
    panelRef,
    gap: PANEL_GAP,
    margin: PANEL_MARGIN,
  })

  // 视口变化时实时同步有效尺寸，确保拖拽缩放后的面板不会越出左边界或底边界。
  useEffect(() => {
    if (!open) return
    const syncViewport = () => setViewport({ width: window.innerWidth, height: window.innerHeight })
    syncViewport()
    window.addEventListener('resize', syncViewport)
    return () => window.removeEventListener('resize', syncViewport)
  }, [open])

  // The panel is portaled out of the conversation header so it can sit above
  // the sticky composer and every shell column. Outside dismissal therefore
  // has to test the in-place trigger and the portaled surface independently.
  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return
      if (rootRef.current?.contains(event.target) === true) return
      if (panelRef.current?.contains(event.target) === true) return
      setOpen(false)
    }
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setOpen(false)
      triggerRef.current?.focus()
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  useEffect(() => () => {
    if (panelPinTimer.current !== null) window.clearTimeout(panelPinTimer.current)
  }, [])

  const hasEdgeAlert = edgeAlertOf(picture)
  const summaryState = summaryStateOf(picture)

  const clearPanelPin = () => {
    if (panelPinTimer.current !== null) {
      window.clearTimeout(panelPinTimer.current)
      panelPinTimer.current = null
    }
    setPanelPin(null)
  }

  /**
   * Opening and closing the docked inspector both change the panel's own width,
   * and a clamped panel derives its inline `left` from that width. The
   * ResizeObserver re-derives it a frame after layout, so mid-animation the
   * frame flicked left and right on every tick. Freezing the measured frame for
   * the transition lets the left edge follow layout instead of a measurement;
   * an unclamped panel needs no pin, because its `left` does not depend on the
   * width.
   */
  const pinPanelFrame = () => {
    const panel = panelRef.current
    if (panel === null) return
    // 已缩放的面板使用固定右上角定位；检视器开合后校验左边界与下边界，避免超出视口。
    if (panelPos !== null) {
      const currentPos = panelPos
      requestAnimationFrame(() => {
        const frame = panelRef.current
        if (frame === null) return
        const vp = { width: window.innerWidth, height: window.innerHeight }
        setViewport(vp)
        const measured = { width: frame.offsetWidth, height: frame.offsetHeight }
        const clamped = clampOverlayFrame(currentPos, panelSize ?? measured, vp, PANEL_MARGIN)
        setPanelPos(current => current === null ? current : { right: clamped.right, top: clamped.top })
        setPanelSize(current => {
          if (current === null) return current
          if (current.width <= clamped.width && current.height <= clamped.height) return current
          return { width: clamped.width, height: clamped.height }
        })
      })
      return
    }
    if (panelPosition === null) return
    const { left, top } = panelPosition
    // Layout values, not getBoundingClientRect: the panel's entry animation is
    // scaled, and offsetWidth/top ignore transforms.
    if (typeof left !== 'number' || typeof top !== 'number') return
    const right = window.innerWidth - (left + panel.offsetWidth)
    if (Math.abs(right - PANEL_MARGIN) > 1) return
    setPanelPin({ top, right })
    if (panelPinTimer.current !== null) window.clearTimeout(panelPinTimer.current)
    panelPinTimer.current = window.setTimeout(clearPanelPin, INSPECTOR_EXIT_FALLBACK_MS)
  }

  /**
   * 从左边缘 / 下边缘 / 左下角拖拽缩放，固定右上角锚点（right/top，left: auto）。
   * 向左拖动增加宽度，向下拖动增加高度，不低于首次展开的自然尺寸且不超出视口边距。
   */
  const onResizeStart = (event: ReactPointerEvent<HTMLElement>, axes: 'both' | 'x' | 'y') => {
    if (event.button !== 0) return
    const panel = panelRef.current
    if (panel === null) return
    event.preventDefault()
    event.stopPropagation()
    const rect = panel.getBoundingClientRect()
    const vp = { width: window.innerWidth, height: window.innerHeight }
    setViewport(vp)
    const anchored = clampOverlayFrame(
      { right: vp.width - rect.right, top: rect.top },
      { width: rect.width, height: rect.height },
      vp,
      PANEL_MARGIN,
    )
    // 拖拽开始时按当前视口同步右上角锚点，保持右边缘不动且不越界。
    setPanelPos({ right: anchored.right, top: anchored.top })
    setPanelPin(null)
    // 首次缩放记录自然尺寸，但当前可用视口空间始终优先于历史下限。
    if (resizeMin.current === null) resizeMin.current = { w: anchored.width, h: anchored.height }
    resizeStart.current = { x: event.clientX, y: event.clientY, w: anchored.width, h: anchored.height }
    setResizing(true)
    const maxW = Math.max(1, vp.width - anchored.right - PANEL_MARGIN)
    const maxH = Math.max(1, vp.height - anchored.top - PANEL_MARGIN)
    const minW = Math.min(resizeMin.current.w, maxW)
    const minH = Math.min(resizeMin.current.h, maxH)
    const move = (e: PointerEvent) => {
      const s = resizeStart.current
      if (s === null) return
      setPanelSize(current => ({
        width: axes === 'y' ? Math.min(current?.width ?? s.w, maxW) : Math.min(Math.max(s.w + (s.x - e.clientX), minW), maxW),
        height: axes === 'x' ? Math.min(current?.height ?? s.h, maxH) : Math.min(Math.max(s.h + (e.clientY - s.y), minH), maxH),
      }))
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      resizeStart.current = null
      setResizing(false)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const effectiveFrame = panelPos !== null && panelSize !== null
    ? clampOverlayFrame(panelPos, panelSize, viewport, PANEL_MARGIN)
    : null
  // 已拖宽的浮窗按实际有效宽度决定布局（>= 780px 保持左右停靠），未拖宽时在窄视口（<= 860px）切单栏。
  const drilldown = effectiveFrame !== null
    ? effectiveFrame.width < 780
    : viewport.width <= 860

  return (
    <div ref={rootRef} className={css.root} data-dsh-watcher="header">
      <button
        ref={triggerRef}
        type="button"
        className={css.trigger}
        data-open={open ? '' : undefined}
        data-live={picture.running && picture.nodes.length > 0 ? '' : undefined}
        data-alert={hasEdgeAlert ? '' : undefined}
        aria-expanded={open}
        aria-label={`Watcher，${summaryState}`}
        title="Watcher"
        onClick={() => setOpen(value => !value)}
      >
        <IconLivingEye />
      </button>

      {open
        ? createPortal(
          <div
            ref={panelRef}
            className={css.menu}
            style={(() => {
              if (effectiveFrame !== null) {
                return {
                  top: effectiveFrame.top,
                  right: effectiveFrame.right,
                  left: 'auto' as const,
                  width: effectiveFrame.width,
                  height: effectiveFrame.height,
                  maxHeight: 'calc(100vh - 24px)' as const,
                }
              }
              return panelPin === null
                ? panelPosition ?? UNPLACED_PANEL_STYLE
                : { top: panelPin.top, right: panelPin.right, left: 'auto' as const }
            })()}
            data-sized={effectiveFrame !== null ? '' : undefined}
            data-drilldown={drilldown ? '' : undefined}
            data-resizing={resizing ? '' : undefined}
            role="dialog"
            aria-modal="false"
            aria-label="Watcher 工作图"
            data-dsh-watcher-panel=""
            data-ud-motion="watcher-panel-enter"
          >
            <WorkPicturePanel
              sessionId={sessionId}
              picture={picture}
              performanceByTurn={performanceByTurn}
              hasMore={snapshot.hasMore}
              stats={wholeSessionStats}
              insights={wholeSessionInsights}
              contextPressure={hostContextPressure}
              loadAllHistory={loadAllHistory}
              live={open}
              onInspectorFrameChange={pinPanelFrame}
            />
            <div className={css.resizeEdgeLeft} aria-hidden="true" onPointerDown={e => onResizeStart(e, 'x')} />
            <div className={css.resizeEdgeBottom} aria-hidden="true" onPointerDown={e => onResizeStart(e, 'y')} />
            <div className={css.resizeGripLeft} aria-hidden="true" title="拖动调整大小" onPointerDown={e => onResizeStart(e, 'both')} />
          </div>,
          document.body,
        )
        : null}
    </div>
  )
}

/**
 * Folds one Session snapshot into the work picture, merging observations that
 * outlive the loaded window. Shared by the session-header overlay and the
 * Better Sidebar tab so both surfaces read the same projection.
 */
export function useObservedPicture(sessionId: string, snapshot: WatcherSnapshot): {
  picture: WorkPicture
  performanceByTurn: ReadonlyMap<number, TurnPerformance>
} {
  const running = snapshot.running
  const snapshotPicture = useMemo(() => foldSnapshot(snapshot, { running }), [snapshot, running])
  const observedRef = useRef<{ sessionId: string; picture: WorkPicture } | null>(null)
  const picture = useMemo(() => {
    const previous = observedRef.current?.sessionId === sessionId
      ? observedRef.current.picture
      : null
    const next = previous === null ? snapshotPicture : mergeObservedPictures(previous, snapshotPicture)
    observedRef.current = { sessionId, picture: next }
    return next
  }, [sessionId, snapshotPicture])
  const performanceByTurn = useMemo(
    () => deriveTurnPerformance(snapshot.nodes, picture.turns),
    [snapshot.nodes, picture.turns],
  )
  return { picture, performanceByTurn }
}

export interface WorkPicturePanelProps {
  /** Owning Session identity; changing it resets follow, selection, and history state. */
  sessionId: SessionId
  /** Folded work picture from {@link useObservedPicture}. */
  picture: WorkPicture
  performanceByTurn: ReadonlyMap<number, TurnPerformance>
  /** Whether older history pages remain on the Session. */
  hasMore: boolean
  /** Whole-session projection totals, when the Host projection is available. */
  stats: { turns: number; steps: number } | undefined
  /** Cost/performance HUD input; the header overlay always renders it. */
  insights: InsightsView | undefined
  /** Raw host `contextPressure` projection for the open session; absent where it cannot be read. */
  contextPressure?: unknown
  /** Explicit whole-history loader; absent when no Session face is available. */
  loadAllHistory?: (signal: AbortSignal) => Promise<CompleteHistoryResult>
  /** Gates the live clock: the overlay's open state, or the sidebar tab's visibility. */
  live: boolean
  /** Overlay-only: freeze the floating panel frame across inspector transitions. */
  onInspectorFrameChange?: () => void
  /** DOM id prefix for turn landmarks; coexisting surfaces must not share ids. */
  domIdPrefix?: string
}

/**
 * The work picture itself: the docked inspector column plus the turns rail.
 * Extracted from the session-header overlay so the Better Sidebar tab can
 * render the same picture without the portal, the trigger, or the drag frame.
 * Owns every picture-local concern (follow, disclosure, observation mode,
 * history load, inspector lifecycle); positioning stays with the host.
 */
export function WorkPicturePanel({
  sessionId,
  picture,
  performanceByTurn,
  hasMore,
  stats,
  insights,
  contextPressure,
  loadAllHistory,
  live,
  onInspectorFrameChange,
  domIdPrefix,
}: WorkPicturePanelProps) {
  const [ui, setUi] = useState(() => ({ follow: true, unread: 0, selectedId: null as string | null }))
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null)
  const [selectedRequestKey, setSelectedRequestKey] = useState<string | null>(null)
  const [inspectorClosing, setInspectorClosing] = useState(false)
  const inspectorExitTimer = useRef<number | null>(null)
  const inspectorExitToLatest = useRef(false)
  const [observationMode, setObservationMode] = useState<ObservationMode>('itemized')
  const [disclosure, setDisclosure] = useState(createDisclosureState)
  const [historyLoad, setHistoryLoad] = useState<HistoryLoadState>({ kind: 'idle' })
  const now = useLiveClock(live && picture.running)
  const followRef = useRef(createFollow())
  const workPictureRef = useRef<HTMLElement>(null)
  const railRef = useRef<HTMLDivElement>(null)
  const inspectorOpenerRef = useRef<HTMLElement | null>(null)
  const restoreFocusAfterExitRef = useRef(false)
  const pendingScrollRef = useRef<{ turn: number; step: number | null; preferModel: boolean } | null>(null)
  const programmaticScrollRef = useRef(false)
  const historyAbortRef = useRef<AbortController | null>(null)
  /** Coexisting surfaces (header overlay + sidebar tab) must not share DOM ids. */
  const domPrefix = domIdPrefix ?? 'watcher-turn'

  const selected = ui.selectedId === null ? undefined : picture.nodes.find(group => group.id === ui.selectedId)
  const lastGroup = picture.nodes.at(-1)
  const lastGroupId = lastGroup?.id ?? null
  const lastItem = lastGroup?.items.at(-1)
  const latestActivityKey = lastItem === undefined
    ? lastGroupId
    : `${lastGroupId}:${lastItem.id}:${lastItem.seq}:${lastItem.status}:${lastItem.resultSeq ?? 'open'}:${lastItem.resultTime ?? 'open'}`
  const latestTurnNumber = picture.turns.at(-1)?.turn ?? null
  const totalTurnCount = Math.max(picture.turnCount, stats?.turns ?? 0)
  const totalStepCount = Math.max(picture.stepCount, stats?.steps ?? 0)
  const historyProgress = totalStepCount > picture.stepCount
    ? `${picture.stepCount}/${totalStepCount} 个步骤`
    : totalTurnCount > picture.turnCount
      ? `${picture.turnCount}/${totalTurnCount} 个对话轮次`
      : `${picture.stepCount} 个步骤已载入`
  const hasEdgeAlert = edgeAlertOf(picture)
  const summaryState = summaryStateOf(picture)
  const nowLabel = picture.now.label || (picture.nodes.length > 0 ? '执行路径已就绪' : '等待指令')
  const eyebrowText = !picture.running && picture.nodes.length > 0
    ? `${summaryState} · ${nowLabel}`
    : summaryState
  const sessionTiming = useMemo(
    () => deriveSessionTiming(picture, now),
    [picture, now],
  )

  const requestByStep = useMemo(
    () => new Map((insights?.requests ?? []).map(row => [`${row.turn}:${row.step}`, row])),
    [insights?.requests],
  )
  const pendingRequest = insights?.pending ?? null
  const contextReading = contextReadingOf(insights?.context, contextPressure)
  const projectedTokens = contextReading?.tokens ?? null
  const requestForStep = (turn: number, step: number) => requestByStep.get(`${turn}:${step}`)
  const pendingForStep = (turn: number, step: number) =>
    pendingRequest !== null && pendingRequest.turn === turn && pendingRequest.step === step
      ? projectedTokens
      : null
  const selectedRequest = selectedRequestKey === null ? undefined : requestByStep.get(selectedRequestKey)
  const inspectorOpen = selected !== undefined || selectedRequest !== undefined
  const traceByStep = useMemo(() => {
    const map = new Map<string, ModelStepTrace>()
    for (const turn of picture.turns)
      for (const group of turn.groups)
        for (const step of group.steps)
          if (step.model !== null) map.set(`${step.turn}:${step.step}`, step.model)
    return map
  }, [picture.turns])
  const selectedTrace = selectedRequestKey === null ? null : traceByStep.get(selectedRequestKey) ?? null

  useLayoutEffect(() => {
    historyAbortRef.current?.abort()
    historyAbortRef.current = null
    setHistoryLoad({ kind: 'idle' })
    followRef.current.reset()
    setUi(followRef.current.snapshot())
    setSelectedItemId(null)
    setSelectedRequestKey(null)
    setDisclosure(resetDisclosureOverrides)
  }, [sessionId])

  useEffect(() => () => {
    historyAbortRef.current?.abort()
    clearInspectorExit()
  }, [])

  useLayoutEffect(() => {
    setUi(followRef.current.onPicture(picture))
  }, [latestActivityKey])

  useLayoutEffect(() => {
    const rail = railRef.current
    if (!rail || !live || !ui.follow) return
    programmaticScrollRef.current = true
    rail.scrollTop = rail.scrollHeight
    const frame = requestAnimationFrame(() => {
      programmaticScrollRef.current = false
    })
    return () => {
      cancelAnimationFrame(frame)
      programmaticScrollRef.current = false
    }
  }, [ui.follow, latestActivityKey, observationMode, live])

  const captureInspectorOpener = () => {
    const active = document.activeElement
    if (active instanceof HTMLElement && workPictureRef.current?.contains(active)) {
      inspectorOpenerRef.current = active
    }
  }

  const selectItem = (group: WorkGroup, item: WorkItem) => {
    captureInspectorOpener()
    clearInspectorExit()
    onInspectorFrameChange?.()
    setInspectorClosing(false)
    setUi(followRef.current.onSelect(group.id))
    setSelectedItemId(item.id)
    setSelectedRequestKey(null)
  }

  const selectRequest = (request: InsightRequest) => {
    captureInspectorOpener()
    clearInspectorExit()
    onInspectorFrameChange?.()
    setInspectorClosing(false)
    setUi(followRef.current.clearSelection())
    setSelectedItemId(null)
    setSelectedRequestKey(`${request.turn}:${request.step}`)
  }

  const scrollWorkPictureTo = (target: { turn: number; step: number | null; preferModel: boolean }) => {
    const workEl = workPictureRef.current
    // 单栏钻取或侧栏检视器打开时工作路径处于隐藏态，延后到返回工作路径后补滚。
    if (workEl === null || workEl.offsetParent === null) {
      pendingScrollRef.current = target
      return
    }
    pendingScrollRef.current = null
    const { turn: turnNum, step: stepNum, preferModel } = target
    const modelEl = stepNum !== null && preferModel
      ? document.getElementById(`${domPrefix}-${turnNum}-step-${stepNum}-model`)
      : null
    const stepEl = stepNum !== null
      ? document.getElementById(`${domPrefix}-${turnNum}-step-${stepNum}`)
      : null
    const groupedEl = stepNum !== null
      ? railRef.current?.querySelector<HTMLElement>(`[data-watcher-step="${turnNum}:${stepNum}"]`) ?? null
      : null
    const fallbackModelEl = stepNum !== null && !preferModel
      ? document.getElementById(`${domPrefix}-${turnNum}-step-${stepNum}-model`)
      : null
    const turnEl = document.getElementById(`${domPrefix}-${turnNum}`)
    const targetEl = modelEl ?? stepEl ?? groupedEl ?? fallbackModelEl ?? turnEl
    targetEl?.scrollIntoView({ block: 'nearest' })
  }

  /**
   * 定位现场：
   * - 实时模型告警（silence / reasoning-span）直接展开至详情并落在对应模型阶段（兼容逐项与归类视图）；
   * - 重复失败或步骤告警优先落在对应失败项/步骤，单栏隐藏态下延后至返回工作路径后补滚。
   */
  const locateEvidence = (e: { id?: string; kind?: string; turn: number; steps: number[]; seqs: number[] }) => {
    pinForDisclosure()
    setDisclosure(chooseDisclosureDepth('detail'))
    const scheduleScroll = (turnNum: number, stepNum: number | null, preferModel: boolean) => {
      requestAnimationFrame(() => scrollWorkPictureTo({ turn: turnNum, step: stepNum, preferModel }))
    }

    const isLiveModelAlert = e.id === 'silence' || e.id === 'reasoning-span'
    if (isLiveModelAlert) {
      // 若检视器正遮挡工作路径，立即退回工作路径以展示正在等待/推理的模型阶段。
      clearInspectorExit()
      setUi(followRef.current.clearSelection())
      setSelectedItemId(null)
      setSelectedRequestKey(null)
      setInspectorClosing(false)
      const stepNum = e.steps.at(-1) ?? null
      scheduleScroll(e.turn, stepNum, true)
      return
    }

    const turn = picture.turns.find(t => t.turn === e.turn)
    const failureGroup = turn?.groups.find(g => g.items.some(i =>
      i.status === 'failure' && e.steps.includes(i.step ?? -1)))
    const failureItem = failureGroup?.items.find(i =>
      i.status === 'failure' && e.steps.includes(i.step ?? -1))
    if (turn && failureGroup && failureItem) {
      selectItem(failureGroup, failureItem)
      scheduleScroll(turn.turn, failureItem.step, false)
      return
    }
    const matchedGroup = turn?.groups.find(g => g.steps.some(s => e.steps.includes(s.step)))
    const matchedStep = matchedGroup?.steps.find(s => e.steps.includes(s.step))
    if (turn && matchedGroup && matchedStep) {
      const settledRequest = requestForStep(turn.turn, matchedStep.step)
      const nonModelItem = matchedStep.items.filter(item => item.source !== 'model').at(-1)
      const fallbackItem = matchedStep.items.at(-1)
      if (nonModelItem !== undefined) {
        selectItem(matchedGroup, nonModelItem)
      } else if (settledRequest !== undefined) {
        selectRequest(settledRequest)
      } else if (fallbackItem !== undefined) {
        selectItem(matchedGroup, fallbackItem)
      }
      scheduleScroll(turn.turn, matchedStep.step, nonModelItem === undefined)
      return
    }
    const fallbackStep = e.steps.at(-1) ?? null
    if (fallbackStep !== null) {
      const settledRequest = requestForStep(e.turn, fallbackStep)
      if (settledRequest !== undefined) selectRequest(settledRequest)
    }
    scheduleScroll(e.turn, fallbackStep, false)
  }

  const onRailScroll = () => {
    if (programmaticScrollRef.current) return
    const rail = railRef.current
    if (rail === null) return
    const atBottom = rail.scrollHeight - rail.scrollTop - rail.clientHeight < 24
    setUi(followRef.current.onScroll({ atBottom }))
  }

  const backToLatest = () => {
    programmaticScrollRef.current = true
    setUi(followRef.current.backToLatest())
  }

  const clearInspectorExit = () => {
    if (inspectorExitTimer.current === null) return
    window.clearTimeout(inspectorExitTimer.current)
    inspectorExitTimer.current = null
  }

  /**
   * Closing the inspector is one continuous motion: the column narrows while
   * the detail content slides right and disappears under the work-path card.
   * The collapse animation already ends at the closed width, so the unmount
   * that finishes it cannot flash or jump.
   * `toLatest` is for the "查看最新" affordance only; the plain back control
   * just closes the detail and keeps the rail pinned where the user left it.
   */
  const finishInspectorExit = () => {
    clearInspectorExit()
    restoreFocusAfterExitRef.current = true
    setUi(inspectorExitToLatest.current ? followRef.current.backToLatest() : followRef.current.clearSelection())
    setSelectedItemId(null)
    setSelectedRequestKey(null)
    setInspectorClosing(false)
  }

  // 检视器卸载提交后同步恢复滚动目标与键盘焦点，避免单栏钻取退出时焦点短暂落回 BODY。
  useLayoutEffect(() => {
    if (inspectorOpen || !restoreFocusAfterExitRef.current) return
    restoreFocusAfterExitRef.current = false
    if (pendingScrollRef.current !== null) {
      scrollWorkPictureTo(pendingScrollRef.current)
    }
    const opener = inspectorOpenerRef.current
    inspectorOpenerRef.current = null
    if (opener !== null && opener.isConnected && opener.offsetParent !== null) {
      opener.focus({ preventScroll: true })
    } else {
      workPictureRef.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true })
    }
  }, [inspectorOpen])

  const closeInspector = (toLatest = false) => {
    if (inspectorClosing) return
    inspectorExitToLatest.current = toLatest
    onInspectorFrameChange?.()
    setInspectorClosing(true)
    // The animation end is the primary signal; this keeps the control working
    // when the animation never runs or its event is lost.
    inspectorExitTimer.current = window.setTimeout(finishInspectorExit, INSPECTOR_EXIT_FALLBACK_MS)
  }

  const pinForDisclosure = () => {
    if (ui.follow) setUi(followRef.current.setFollow(false))
  }

  const chooseObservationMode = (mode: ObservationMode) => {
    if (mode === observationMode) return
    if (ui.follow) programmaticScrollRef.current = true
    setObservationMode(mode)
  }

  const chooseDepth = (depth: DisclosureState['depth']) => {
    if (depth === disclosure.depth) return
    pinForDisclosure()
    setDisclosure(chooseDisclosureDepth(depth))
  }

  const startHistoryLoad = () => {
    if (historyLoad.kind === 'loading' || historyLoad.kind === 'complete') return
    if (loadAllHistory === undefined) return
    historyAbortRef.current?.abort()
    const controller = new AbortController()
    historyAbortRef.current = controller
    setHistoryLoad({ kind: 'loading' })
    void loadAllHistory(controller.signal).then((result) => {
      if (historyAbortRef.current !== controller) return
      if (result.kind === 'blocked') {
        const message = result.reason === 'busy'
          ? '主会话正在载入历史，请稍后重试'
          : result.reason === 'page-limit'
            ? '历史页数超出安全上限，请分次重试'
            : '历史分页没有继续前进，请重试'
        setHistoryLoad({ kind: 'error', message })
      } else if (result.kind === 'complete') {
        // Keep a short terminal state until React observes the final Session
        // page. This prevents a stale `hasMore` render from starting the loop
        // a second time after the official loader has already reached page 1.
        setHistoryLoad({ kind: 'complete' })
      } else {
        setHistoryLoad({ kind: 'idle' })
      }
    }).catch((error: unknown) => {
      if (historyAbortRef.current !== controller || controller.signal.aborted) return
      setHistoryLoad({
        kind: 'error',
        message: error instanceof Error ? error.message : String(error),
      })
    }).finally(() => {
      if (historyAbortRef.current === controller) historyAbortRef.current = null
    })
  }

  // Full history is an explicit choice; the summary comes from the Host projection.
  useEffect(() => {
    if (historyLoad.kind !== 'complete' || hasMore) return
    setHistoryLoad({ kind: 'idle' })
  }, [historyLoad.kind, hasMore])

  return (
    <>
      {selected === undefined
        ? selectedRequest === undefined
          ? null
          : (
            <RequestInspector
              request={selectedRequest}
              trace={selectedTrace}
              now={now}
              closing={inspectorClosing}
              hostSurface={contextReading?.source === 'host'}
              onBack={() => closeInspector()}
              onExited={finishInspectorExit}
            />
          )
        : (
          <ExecutionInspector
            group={selected}
            selectedItemId={selectedItemId}
            live={picture.running && selected.id === lastGroupId}
            now={now}
            closing={inspectorClosing}
            onSelectItem={setSelectedItemId}
            onBack={() => closeInspector()}
            onExited={finishInspectorExit}
          />
        )}

      <section ref={workPictureRef} className={css.workPicture} aria-label="Agent 工作路径" data-ud-check="watcher-work-picture" data-ud-role="panel">
        <header className={css.pictureHeader}>
          <div className={css.nowBlock} aria-live="polite">
            <div className={css.eyebrow} data-alert={hasEdgeAlert ? '' : undefined} title={eyebrowText}>
              <span>{eyebrowText}</span>
            </div>
            <div className={css.now} title={picture.running ? nowLabel : 'DSH-Watcher'}>
              {picture.running ? nowLabel : 'DSH-Watcher'}
            </div>
            <div className={css.summary}>
              <span>
                {hasMore && totalTurnCount > picture.turnCount
                  ? `已载入 ${picture.turnCount}/${totalTurnCount} 轮`
                  : `${picture.turnCount} 轮`}
              </span>
              <span>
                {hasMore && totalStepCount > picture.stepCount
                  ? `${picture.stepCount}/${totalStepCount} 步`
                  : `${picture.stepCount} 步`}
              </span>
              <span>{picture.actionCount} 次执行</span>
              {hasMore || historyLoad.kind === 'loading' || historyLoad.kind === 'error' ? (
                <button
                  type="button"
                  className={css.loadAllInlineBtn}
                  onClick={startHistoryLoad}
                  disabled={historyLoad.kind === 'loading'}
                >
                  {historyLoad.kind === 'loading' ? '正在补齐历史…' : historyLoad.kind === 'error' ? '重试载入' : '载入全部历史 →'}
                </button>
              ) : null}
              {historyLoad.kind === 'loading' || historyLoad.kind === 'error' ? (
                <span role="status">{historyLoad.kind === 'error' ? historyLoad.message : `已载入 ${historyProgress}`}</span>
              ) : null}
            </div>
          </div>
          <Pill
            className={css.follow}
            active={ui.follow}
            aria-pressed={ui.follow}
            aria-label={ui.follow ? '停止跟随最新工作' : '跟随最新工作'}
            onClick={() => {
              if (!ui.follow) programmaticScrollRef.current = true
              setUi(followRef.current.setFollow(!ui.follow))
            }}
          >
            <IconRefreshOutlineRegular size={12} />
            {ui.follow ? '自动跟随' : '浏览历史'}
          </Pill>
        </header>

        {sessionTiming.kind === 'measured' ? (
          <div className={css.sessionTimingBar} data-partial={sessionTiming.coverage === 'partial' ? '' : undefined}>
            <dl
              className={css.sessionTiming}
              aria-label={sessionTiming.coverage === 'partial' ? '已加载会话耗时分布（历史未完整加载）' : '会话墙钟耗时分布'}
            >
              <div className={css.sessionTimingMetric}>
                <dt>{sessionTiming.coverage === 'partial' ? '已加载跨度' : '会话总跨度'}</dt>
                <dd>{formatDuration(sessionTiming.elapsedMs) ?? '—'}</dd>
              </div>
              <div className={css.sessionTimingMetric}>
                <dt>轮次内耗时</dt>
                <dd>{formatDuration(sessionTiming.activeTurnMs) ?? '—'}</dd>
              </div>
              <div className={css.sessionTimingMetric}>
                <dt>轮次间隔</dt>
                <dd>{formatDuration(sessionTiming.betweenTurnMs) ?? '—'}</dd>
              </div>
            </dl>
            {sessionTiming.coverage === 'partial' ? (
              <p className={css.sessionTimingNote}>历史未完整加载</p>
            ) : null}
          </div>
        ) : null}

        <SessionInsights value={insights} reading={contextReading} now={now} running={picture.running} waiting={picture.pendingCount > 0} onEvidence={locateEvidence} />

        <div className={css.viewToolbar} aria-label="路径视图设置">
          <div className={css.viewControl}>
            <span className={css.viewToolbarLabel}>组织</span>
            <div className={css.viewMode} role="group" aria-label="路径组织方式">
              <button
                type="button"
                data-active={observationMode === 'itemized' ? '' : undefined}
                aria-pressed={observationMode === 'itemized'}
                title="按时间顺序展示每个步骤和每次执行"
                onClick={() => chooseObservationMode('itemized')}
              >
                逐项
              </button>
              <button
                type="button"
                data-active={observationMode === 'grouped' ? '' : undefined}
                aria-pressed={observationMode === 'grouped'}
                title="按同一目标或完全相同的指令归类，展开仍可查看原始执行"
                onClick={() => chooseObservationMode('grouped')}
              >
                归类
              </button>
            </div>
          </div>
          <div className={css.viewControl}>
            <span className={css.viewToolbarLabel}>层级</span>
            <div className={css.viewMode} role="group" aria-label="路径展开深度">
              <button
                type="button"
                data-active={disclosure.depth === 'overview' ? '' : undefined}
                aria-pressed={disclosure.depth === 'overview'}
                title="展开当前轮次，展示阶段概览；阶段内部保持收起"
                onClick={() => chooseDepth('overview')}
              >
                概览
              </button>
              <button
                type="button"
                data-active={disclosure.depth === 'detail' ? '' : undefined}
                aria-pressed={disclosure.depth === 'detail'}
                title="展开所有轮次、阶段、步骤、模型与推理记录"
                onClick={() => chooseDepth('detail')}
              >
                详情
              </button>
            </div>
          </div>
        </div>

        {!ui.follow && ui.unread > 0
          ? (
            <button
              type="button"
              className={css.unread}
              onClick={selected === undefined ? backToLatest : () => closeInspector(true)}
            >
              <IconRefreshOutlineRegular size={12} />
              {ui.unread} 条新进展 · 查看最新
            </button>
          )
          : null}

        {picture.nodes.length === 0
          ? (
            <div className={css.empty}>
              <span className={css.emptyEye} aria-hidden="true"><IconLivingEye size={22} /></span>
              <strong>还没有工作记录</strong>
              <span>第一轮对话开始后，路径会从这里生长</span>
            </div>
          )
          : (
            <div ref={railRef} className={css.railViewport} onScroll={onRailScroll}>
              <div className={css.turns}>
                {picture.turns.map(turn => {
                  const isLatestTurn = turn.turn === latestTurnNumber
                  const turnState = overviewStateOf(turn.status, isLatestTurn)
                  const automaticDefaultOpen = turnNeedsDefaultDisclosure(turnState, isLatestTurn)
                  const turnOpen = turnDisclosureOpen(disclosure, turn.turn, automaticDefaultOpen)
                  const turnTitle = turn.turn === 0 ? '会话准备' : `对话轮次 ${turn.turn}`
                  const turnSummary = turnOverviewSummary(turn)
                  const performance = performanceByTurn.get(turn.turn)
                  const isLiveTurn = isLatestTurn && picture.running
                  const duration = turnDuration(turn, isLiveTurn, now)
                  const tokenSpeed = performance?.throughput.kind === 'measured'
                    ? `${formatTokensPerSecond(performance.throughput.tokensPerSecond)} tok/s`
                    : null
                  const durationAria = duration === null
                    ? ''
                    : duration.kind === 'exact'
                      ? `，总耗时 ${duration.value}`
                      : `，已记录 ${duration.value}，开头未载入`
                  const secondaryPerformance = [
                    duration?.kind === 'partial' ? '开头未载入' : null,
                    tokenSpeed,
                  ].filter((value): value is string => value !== null).join(' · ')
                  return (
                    <section key={turn.turn} className={css.turn} aria-labelledby={`${domPrefix}-${turn.turn}`}>
                      <header className={css.turnHeader}>
                        <h2 id={`${domPrefix}-${turn.turn}`}>
                          <button
                            type="button"
                            className={css.turnToggle}
                            aria-expanded={turnOpen}
                            aria-controls={`${domPrefix}-body-${turn.turn}`}
                            aria-label={`${turnTitle}，${OVERVIEW_STATE_LABEL[turnState]}，${turnSummary}${durationAria}${tokenSpeed === null ? '' : `，生成速度 ${tokenSpeed}`}，${turnOpen ? '收起轮次' : '展开轮次'}`}
                            title={turnOpen ? '收起此轮次；新进展仍会继续更新' : '展开此轮次'}
                            onClick={() => {
                              pinForDisclosure()
                              setDisclosure(current => toggleTurnDisclosure(
                                current,
                                turn.turn,
                                automaticDefaultOpen,
                              ))
                            }}
                          >
                            <IconChevronRightOutlineRegular size={13} className={css.turnChevron} />
                                <span className={css.turnCopy}>
                                  <span className={css.turnTitleLine}>
                                    <span className={css.turnTitle}>{turnTitle}</span>
                                    {showOverviewTag(turnState)
                                      ? <span className={css.overviewTag} data-state={turnState}>{OVERVIEW_STATE_LABEL[turnState]}</span>
                                      : null}
                              </span>
                              <span className={css.turnSummary}>{turnSummary}</span>
                            </span>
                            <span className={css.turnPerformance}>
                              <span className={css.turnDuration}>
                                {duration === null
                                  ? OVERVIEW_STATE_LABEL[turnState]
                                  : duration.kind === 'exact'
                                    ? `总 ${duration.value}`
                                    : `已记录 ${duration.value}`}
                              </span>
                              {secondaryPerformance === '' ? null : <span className={css.turnSpeed}>{secondaryPerformance}</span>}
                            </span>
                          </button>
                        </h2>
                      </header>
                      <div id={`${domPrefix}-body-${turn.turn}`} className={css.turnBody} hidden={!turnOpen}>
                        <div className={css.groupRail}>
                          <span className={css.railLine} aria-hidden="true" />
                          {turn.groups.map(group => {
                            const isNow = group.id === lastGroupId
                            const selectedGroup = ui.selectedId === group.id
                            const phaseOpen = layerDisclosureOpen(disclosure, 'phase', group.id)
                            return (
                              <PhaseOverview
                                key={group.id}
                                group={group}
                                domPrefix={domPrefix}
                                isNow={isNow}
                                running={picture.running}
                                now={now}
                                selectedGroup={selectedGroup}
                                selectedItemId={selectedItemId}
                                observationMode={observationMode}
                                open={phaseOpen}
                                disclosure={disclosure}
                                requestForStep={requestForStep}
                                pendingForStep={pendingForStep}
                                hostSurface={contextReading?.source === 'host'}
                                onToggle={() => {
                                  pinForDisclosure()
                                  setDisclosure(current => toggleLayerDisclosure(current, 'phase', group.id))
                                }}
                                onToggleLayer={(layer, key) => {
                                  pinForDisclosure()
                                  setDisclosure(current => toggleLayerDisclosure(current, layer, key))
                                }}
                                onToggleReasoning={(key, modelKey) => {
                                  pinForDisclosure()
                                  setDisclosure(current => {
                                    const reasoningOpen = layerDisclosureOpen(current, 'reasoning', key)
                                    const withOpenParent = reasoningOpen
                                      ? current
                                      : setLayerDisclosure(current, 'model', modelKey, true)
                                    // Opening a nested reasoning record is explicit reading intent.
                                    // Keep its parent open when the live model settles and its
                                    // default changes after a depth switch or live update.
                                    return toggleLayerDisclosure(withOpenParent, 'reasoning', key)
                                  })
                                }}
                                onSelectItem={item => selectItem(group, item)}
                                onOpenRequest={selectRequest}
                              />
                            )
                          })}
                        </div>
                      </div>
                    </section>
                  )
                })}
              </div>
            </div>
          )}
      </section>
    </>
  )
}

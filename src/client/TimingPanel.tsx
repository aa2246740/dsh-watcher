import { useId, useState } from 'react'
import type { InsightsView } from '../insights/projection.ts'
import css from './TimingPanel.module.css'

type MetricKey = 'first' | 'reasoning' | 'model' | 'bash' | 'otherTools'

interface TimingMetricRow {
  key: MetricKey
  label: string
  ms: number
  widthPct: number
  detail: string
}

const numberFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 })

const fmtNum = (n: number): string => numberFormat.format(n)

/** 将毫秒值安全归整为非负有限数。 */
function safeMs(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

/** 将计数值安全归整为非负整数。 */
function safeCount(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0
}

/** 格式化独立耗时读数，避免 59.95 秒四舍五入显示为 60.0 秒。 */
function formatDuration(ms: number): string {
  const safe = safeMs(ms)
  if (safe < 1000) return `${Math.round(safe)} ms`
  const tenths = Math.round(safe / 100) / 10
  if (tenths < 60) return `${tenths.toFixed(1)} 秒`
  const totalSeconds = Math.round(safe / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60)
    const remainMinutes = minutes % 60
    return remainMinutes > 0 ? `${hours} 小时 ${remainMinutes} 分` : `${hours} 小时`
  }
  return `${minutes} 分 ${seconds} 秒`
}

/** 按当前可见项的最大耗时构造独立对比行，各项互不叠加求和。 */
function buildMetricRows(stats: InsightsView['totals']): TimingMetricRow[] {
  const firstMs = safeMs(stats.firstMs)
  const reasoningMs = safeMs(stats.reasoningMs)
  const modelMs = safeMs(stats.modelMs)
  const toolMs = safeMs(stats.toolMs)
  const bashMs = safeMs(stats.bashMs)
  const otherToolsMs = Math.max(0, toolMs - bashMs)

  const firstSamples = safeCount(stats.firstSamples)
  const calls = safeCount(stats.calls)
  const timedCalls = safeCount(stats.timedCalls)
  const retries = safeCount(stats.retries)
  const reasoningTokens = safeCount(stats.reasoning)
  const reasoningReported = safeCount(stats.reasoningReports) > 0 || reasoningTokens > 0

  const firstDetail = firstSamples > 1
    ? `共 ${fmtNum(firstSamples)} 次采样，均值 ${formatDuration(firstMs / firstSamples)}；包含排队、网络、输入预填充及内部推理，不可等同于思考耗时。`
    : firstSamples === 1
      ? '共 1 次采样；包含排队、网络、输入预填充及内部推理，不可等同于思考耗时。'
      : '包含排队、网络、输入预填充及内部推理，不可等同于思考耗时。'

  const reasoningDetail = reasoningReported
    ? `可见推理流累计耗时；厂商上报推理 ${fmtNum(reasoningTokens)} Token。`
    : '可见推理流累计耗时；推理 Token 未上报。'

  const modelDetail = retries > 0
    ? `已结算模型请求累计耗时；共 ${fmtNum(calls)} 次调用，计时 ${fmtNum(timedCalls)} 次，含 ${fmtNum(retries)} 次重试。`
    : `已结算模型请求累计耗时；共 ${fmtNum(calls)} 次调用，计时 ${fmtNum(timedCalls)} 次。`

  // 严禁把全部工具总数 stats.tools 或报错数 stats.toolErrors 冒充 Bash 次数或退出码。
  const bashDetail = '终端命令累计耗时；并行工具调用之间可重叠，不反映单次命令均值或退出状态。'

  // 严禁拿含 Bash 的 toolMs / stats.tools 当非 Bash 工具平均值。
  const otherToolsDetail = '非 Bash 工具累计耗时；并行工具调用之间可重叠，不按全部工具总数计算均值。'

  const candidates: Array<Omit<TimingMetricRow, 'widthPct'>> = [
    { key: 'first', label: '首响应等待', ms: firstMs, detail: firstDetail },
    { key: 'reasoning', label: '可见推理', ms: reasoningMs, detail: reasoningDetail },
    { key: 'model', label: '模型总请求', ms: modelMs, detail: modelDetail },
    { key: 'bash', label: '终端 Bash', ms: bashMs, detail: bashDetail },
    { key: 'otherTools', label: '其他工具', ms: otherToolsMs, detail: otherToolsDetail },
  ]
  const rawRows = candidates.filter(row => row.ms > 0)

  const maxMs = rawRows.reduce((max, row) => Math.max(max, row.ms), 0)

  return rawRows.map(row => ({
    ...row,
    widthPct: maxMs > 0 ? Number(((row.ms / maxMs) * 100).toFixed(2)) : 0,
  }))
}

/** 客观汇总工具报错与模型重试状态，绝不吞掉零报错下的重试次数。 */
function buildStatus(stats: InsightsView['totals']): { text: string; tone: 'ok' | 'warn' | 'error' } {
  const toolErrors = safeCount(stats.toolErrors)
  const retries = safeCount(stats.retries)

  if (toolErrors > 0 && retries > 0) {
    return { text: `${fmtNum(toolErrors)} 次工具报错 · ${fmtNum(retries)} 次重试`, tone: 'error' }
  }
  if (toolErrors > 0) {
    return { text: `${fmtNum(toolErrors)} 次工具报错 · 0 重试`, tone: 'error' }
  }
  if (retries > 0) {
    return { text: `0 报错 · ${fmtNum(retries)} 次重试`, tone: 'warn' }
  }
  return { text: '0 报错 · 0 重试', tone: 'ok' }
}

export function TimingPanel({
  stats,
  scope,
}: {
  stats: InsightsView['totals']
  scope: 'turn' | 'session'
}) {
  const detailId = useId()
  const [selectedKey, setSelectedKey] = useState<MetricKey | null>(null)
  const [hoveredKey, setHoveredKey] = useState<MetricKey | null>(null)
  const [focusedKey, setFocusedKey] = useState<MetricKey | null>(null)

  const rows = buildMetricRows(stats)
  const status = buildStatus(stats)
  const scopeLabel = scope === 'turn' ? '本轮' : '全会话'

  // 优先响应当前悬停或键盘聚焦项，移开后回落至用户点击锁定的项。
  const candidateKey = hoveredKey ?? focusedKey ?? selectedKey
  const activeRow = candidateKey === null
    ? null
    : (rows.find(row => row.key === candidateKey) ?? null)

  const handleRowClick = (key: MetricKey) => {
    const next = selectedKey === key ? null : key
    setSelectedKey(next)
    if (next === null) {
      setFocusedKey(prev => (prev === key ? null : prev))
    }
  }

  const statusClass = status.tone === 'error'
    ? css.statusError
    : status.tone === 'warn'
      ? css.statusWarn
      : css.statusOk

  return (
    <div
      className={css.panelBox}
      role="region"
      aria-label={`${scopeLabel}耗时对比`}
    >
      <div className={css.headerRow}>
        <span className={css.title}>耗时对比</span>
        <span className={css.scopeBadge}>{scopeLabel}</span>
      </div>

      {rows.length === 0 ? (
        <div className={css.emptyState}>暂无耗时记录</div>
      ) : (
        <>
          <div className={css.rows} role="list" aria-label="独立耗时对比项">
            {rows.map(row => {
              const isPinned = selectedKey === row.key
              const isActive = activeRow?.key === row.key
              return (
                <div key={row.key} className={css.rowItem} role="listitem">
                  <button
                    type="button"
                    className={css.rowBtn}
                    data-metric={row.key}
                    data-active={isActive ? '' : undefined}
                    aria-pressed={isPinned}
                    aria-describedby={isActive ? detailId : undefined}
                    onClick={() => handleRowClick(row.key)}
                    onMouseEnter={() => setHoveredKey(row.key)}
                    onMouseLeave={() => setHoveredKey(prev => (prev === row.key ? null : prev))}
                    onFocus={() => setFocusedKey(row.key)}
                    onBlur={() => setFocusedKey(prev => (prev === row.key ? null : prev))}
                  >
                    <span className={css.rowLabel}>{row.label}</span>
                    <span className={css.barTrack} aria-hidden="true">
                      <span
                        className={css.barFill}
                        style={{ width: `${row.widthPct}%` }}
                      />
                    </span>
                    <span className={css.rowValue}>{formatDuration(row.ms)}</span>
                  </button>
                </div>
              )
            })}
          </div>

          <div id={detailId} className={css.detailBox} aria-live="polite">
            {activeRow ? (
              <>
                <span className={css.detailLabel}>{activeRow.label}</span>
                <span className={css.detailText}>{activeRow.detail}</span>
              </>
            ) : (
              <span className={css.detailHint}>点击、聚焦或悬停任一行查看计时口径说明。</span>
            )}
          </div>
        </>
      )}

      <div className={css.footerRow}>
        <span className={css.overlapNote}>各项耗时可并行重叠，不直接相加</span>
        <span className={`${css.statusText} ${statusClass}`} data-status={status.tone}>
          {status.text}
        </span>
      </div>
    </div>
  )
}

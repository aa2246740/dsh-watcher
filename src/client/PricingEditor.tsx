import { useId, useMemo, useState } from 'react'
// @ts-ignore TS7016: local ESM helper has no separate declaration file
import { clearPricingEditor, defaultPricing, effectivePricingText, persistPricingEditor, rateOf } from '../insights/pricing.mjs'
// @ts-ignore TS7016: local ESM helper has no separate declaration file
import { costCopy } from '../insights/i18n.mjs'
import css from './Insights.module.css'

type RateField = 'input' | 'output' | 'cache' | 'cacheWrite'

const RATE_FIELDS: ReadonlyArray<{ key: RateField; label: string }> = [
  { key: 'input', label: '输入' },
  { key: 'output', label: '输出' },
  { key: 'cache', label: '缓存读' },
  { key: 'cacheWrite', label: '缓存写' },
]

type EditablePricingRow = {
  id: string
  aliases: string[]
  currency: string
  input: string
  output: string
  cache: string
  cacheWrite: string
  isCustom: boolean
}

function formatRateInput(value: unknown): string {
  const r = rateOf(value)
  return r === undefined ? '' : String(r)
}

function parseDraftRate(raw: string): { valid: boolean; value: number | undefined } {
  const trimmed = raw.trim()
  if (!trimmed) return { valid: true, value: undefined }
  const n = Number(trimmed)
  if (!Number.isFinite(n) || n < 0) return { valid: false, value: undefined }
  return { valid: true, value: n }
}

function rowsFromEffectiveJson(jsonText: string, defaultModels: Record<string, any>): EditablePricingRow[] {
  let parsed: any
  try {
    parsed = JSON.parse(jsonText)
  } catch {
    parsed = { models: defaultModels }
  }
  const models = parsed?.models && typeof parsed.models === 'object' ? parsed.models : defaultModels
  const ids = Object.keys(models).sort((a, b) => {
    const aCustom = !(a in defaultModels)
    const bCustom = !(b in defaultModels)
    if (aCustom !== bCustom) return aCustom ? -1 : 1
    return a.localeCompare(b)
  })
  return ids.map(id => {
    const row = models[id] ?? {}
    return {
      id,
      aliases: Array.isArray(row.aliases) ? row.aliases.filter((x: unknown) => typeof x === 'string') : [],
      currency: typeof row.currency === 'string' && row.currency.trim() ? row.currency.trim() : 'USD',
      input: formatRateInput(row.input),
      output: formatRateInput(row.output),
      cache: formatRateInput(row.cache),
      cacheWrite: formatRateInput(row.cacheWrite),
      isCustom: !(id in defaultModels),
    }
  })
}

function sameAliasSet(a: readonly string[], b: readonly string[]): boolean {
  const left = [...new Set(a.map(x => x.trim()).filter(Boolean))].sort()
  const right = [...new Set(b.map(x => x.trim()).filter(Boolean))].sort()
  if (left.length !== right.length) return false
  return left.every((value, i) => value === right[i])
}

function defaultCurrencyOf(row: any): string {
  return typeof row?.currency === 'string' && row.currency.trim() ? row.currency.trim() : 'USD'
}

function defaultAliasesOf(row: any): string[] {
  return Array.isArray(row?.aliases) ? row.aliases.filter((x: unknown): x is string => typeof x === 'string') : []
}

function isRowModified(row: EditablePricingRow, defaultModels: Record<string, any>): boolean {
  if (row.isCustom) return true
  const base = defaultModels[row.id]
  if (!base) return true
  if ((row.currency || 'USD') !== defaultCurrencyOf(base)) return true
  if (!sameAliasSet(row.aliases, defaultAliasesOf(base))) return true
  return RATE_FIELDS.some(({ key }) => {
    const draft = parseDraftRate(row[key])
    if (!draft.valid) return true
    const baseRate = rateOf(base[key])
    // 默认表有值而草稿留空时，保存会保留默认单价，不视作已改写。
    if (draft.value === undefined && baseRate !== undefined) return false
    return draft.value !== baseRate
  })
}

function safeLocalStorage(): Storage | undefined {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}

function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).then(() => true).catch(() => false)
  }
  return Promise.resolve(false)
}

export function PricingEditor() {
  const uid = useId()
  const copy = costCopy('zh')
  const defaultTable = useMemo(() => defaultPricing(), [])
  const defaultModels: Record<string, any> = defaultTable.models

  const [rawJson, setRawJson] = useState(() => effectivePricingText(safeLocalStorage()))
  const [rows, setRows] = useState<EditablePricingRow[]>(() => rowsFromEffectiveJson(effectivePricingText(safeLocalStorage()), defaultModels))
  const [query, setQuery] = useState('')
  const [onlyCustom, setOnlyCustom] = useState(false)
  const [newModelId, setNewModelId] = useState('')
  const [newModelError, setNewModelError] = useState('')
  const [tableError, setTableError] = useState('')
  const [tableSaved, setTableSaved] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [jsonError, setJsonError] = useState('')
  const [jsonSaved, setJsonSaved] = useState(false)
  const [jsonCopied, setJsonCopied] = useState(false)

  const modifiedCount = useMemo(
    () => rows.filter(r => isRowModified(r, defaultModels)).length,
    [rows, defaultModels],
  )

  const visibleRows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows.filter(row => {
      if (onlyCustom && !isRowModified(row, defaultModels)) return false
      if (!q) return true
      if (row.id.toLowerCase().includes(q)) return true
      return row.aliases.some(a => a.toLowerCase().includes(q))
    })
  }, [rows, query, onlyCustom, defaultModels])

  const updateCell = (id: string, field: RateField, value: string) => {
    setRows(prev => prev.map(row => (row.id === id ? { ...row, [field]: value } : row)))
    setDirty(true)
    setTableError('')
  }

  const resetRow = (id: string) => {
    const base = defaultModels[id]
    if (!base) {
      setRows(prev => prev.filter(row => row.id !== id))
    } else {
      setRows(prev => prev.map(row => (row.id === id ? {
        ...row,
        aliases: defaultAliasesOf(base),
        currency: defaultCurrencyOf(base),
        input: formatRateInput(base.input),
        output: formatRateInput(base.output),
        cache: formatRateInput(base.cache),
        cacheWrite: formatRateInput(base.cacheWrite),
      } : row)))
    }
    setDirty(true)
    setTableError('')
  }

  const addCustomModel = () => {
    const id = newModelId.trim()
    if (!id) {
      setNewModelError('请输入模型 ID。')
      return
    }
    if (rows.some(r => r.id.toLowerCase() === id.toLowerCase())) {
      setNewModelError(`模型「${id}」已存在于列表中。`)
      return
    }
    const created: EditablePricingRow = {
      id,
      aliases: [],
      currency: 'USD',
      input: '',
      output: '',
      cache: '',
      cacheWrite: '',
      isCustom: true,
    }
    setRows(prev => [created, ...prev])
    setNewModelId('')
    setNewModelError('')
    setQuery('')
    setDirty(true)
  }

  const syncAfterPersist = (nextText: string) => {
    setRawJson(nextText)
    setRows(rowsFromEffectiveJson(nextText, defaultModels))
    setDirty(false)
    setTableError('')
    setJsonError('')
    window.dispatchEvent(new CustomEvent('watcher-pricing-settings'))
  }

  const handleTableSave = () => {
    const modelsPayload: Record<string, any> = {}
    for (const row of rows) {
      const parsedFields: Partial<Record<RateField, number>> = {}
      let hasAnyRate = false
      for (const { key, label } of RATE_FIELDS) {
        const res = parseDraftRate(row[key])
        if (!res.valid) {
          setTableError(`模型「${row.id}」的${label}单价无效，请输入非负数字或留空。`)
          return
        }
        if (res.value !== undefined) {
          parsedFields[key] = res.value
          hasAnyRate = true
        }
      }
      if (row.isCustom && !hasAnyRate) {
        setTableError(`自定义模型「${row.id}」请至少填写一项单价，或删除该行。`)
        return
      }
      const entry: Record<string, any> = {
        currency: row.currency || 'USD',
        ...parsedFields,
      }
      if (row.aliases.length > 0) entry.aliases = row.aliases
      modelsPayload[row.id] = entry
    }
    try {
      const payload = JSON.stringify({
        currency: defaultTable.currency ?? 'USD',
        unit: defaultTable.unit ?? 'per_1m_tokens',
        models: modelsPayload,
      }, null, 2)
      const nextText = persistPricingEditor(payload, safeLocalStorage())
      syncAfterPersist(nextText)
      setTableSaved(true)
      setTimeout(() => setTableSaved(false), 2000)
    } catch {
      setTableError('保存价格表失败，请检查输入的数值格式。')
    }
  }

  const handleResetAll = () => {
    const nextText = clearPricingEditor(safeLocalStorage())
    syncAfterPersist(nextText)
  }

  const handleJsonSave = () => {
    try {
      const nextText = persistPricingEditor(rawJson, safeLocalStorage())
      syncAfterPersist(nextText)
      setJsonSaved(true)
      setTimeout(() => setJsonSaved(false), 2000)
    } catch {
      setJsonError(copy.priceOverrideInvalid)
    }
  }

  const handleCopyJson = () => {
    void copyText(rawJson).then(ok => {
      if (!ok) return
      setJsonCopied(true)
      setTimeout(() => setJsonCopied(false), 2000)
    })
  }

  const searchId = `${uid}-pricing-search`
  const onlyCustomId = `${uid}-pricing-custom-only`
  const newModelInputId = `${uid}-pricing-new-model`
  const rawJsonId = `${uid}-pricing-raw-json`

  return (
    <section className={css.vizPanel} aria-label={copy.priceOverrideTitle}>
      <div className={css.vizHead}>
        <div className={css.tableTitleGroup}>
          <span className={css.vizTitle}>{copy.priceOverrideTitle}</span>
          <span className={css.vizSub}>
            单位：USD / 1M Token。仅将改动项存本机；缺行或未填项按未知处理，不会按 $0 计费。
          </span>
        </div>
        <div className={css.priceOverrideActions}>
          {dirty ? <span className={css.dirtyBadge}>有未保存修改</span> : null}
          <button type="button" className={css.settingsMiniSaveBtn} onClick={handleTableSave}>
            {tableSaved ? '已保存' : copy.priceOverrideSave}
          </button>
          <button type="button" className={css.settingsResetBtn} onClick={handleResetAll}>
            {copy.priceOverrideReset}
          </button>
        </div>
      </div>

      <div className={css.pricingToolbar}>
        <div className={css.pricingFieldGroup}>
          <label htmlFor={searchId} className={css.pricingLabel}>搜索模型</label>
          <input
            id={searchId}
            type="search"
            className={css.pricingSearchInput}
            placeholder="按模型名或别名过滤"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
        </div>
        <label htmlFor={onlyCustomId} className={css.pricingCheckLabel}>
          <input
            id={onlyCustomId}
            type="checkbox"
            checked={onlyCustom}
            onChange={e => setOnlyCustom(e.target.checked)}
          />
          <span>仅看已自定义 ({modifiedCount})</span>
        </label>
      </div>

      <div className={css.pricingAddRow}>
        <label htmlFor={newModelInputId} className={css.pricingLabel}>新增自定义模型</label>
        <input
          id={newModelInputId}
          type="text"
          className={css.pricingSearchInput}
          placeholder="输入模型 ID，如 provider/model-name"
          value={newModelId}
          onChange={e => { setNewModelId(e.target.value); setNewModelError('') }}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustomModel() } }}
        />
        <button type="button" className={css.settingsResetBtn} onClick={addCustomModel}>
          添加行
        </button>
        {newModelError ? <span className={css.priceInlineError}>{newModelError}</span> : null}
      </div>

      {tableError ? <p className={css.priceOverrideError} role="alert">{tableError}</p> : null}

      <div className={css.pricingTableScroll} role="region" aria-label="模型单价编辑表" tabIndex={0}>
        <table className={css.pricingTable}>
          <thead>
            <tr>
              <th scope="col">模型 ID</th>
              <th scope="col" className={css.numCol}>输入 ($/1M)</th>
              <th scope="col" className={css.numCol}>输出 ($/1M)</th>
              <th scope="col" className={css.numCol}>缓存读 ($/1M)</th>
              <th scope="col" className={css.numCol}>缓存写 ($/1M)</th>
              <th scope="col" className={css.actionCol}>操作</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map(row => {
              const modified = isRowModified(row, defaultModels)
              const base = defaultModels[row.id]
              return (
                <tr key={row.id} className={modified ? css.pricingRowModified : undefined}>
                  <td className={css.pricingModelCell}>
                    <div className={css.pricingModelNameRow}>
                      <span className={css.pricingModelId} title={row.id}>{row.id}</span>
                      {row.isCustom ? (
                        <span className={css.pricingBadgeNew}>新增</span>
                      ) : modified ? (
                        <span className={css.pricingBadgeMod}>已改</span>
                      ) : null}
                    </div>
                  </td>
                  {RATE_FIELDS.map(({ key, label }) => {
                    const draft = parseDraftRate(row[key])
                    const baseHint = base && rateOf(base[key]) !== undefined ? String(rateOf(base[key])) : '—'
                    return (
                      <td key={key} className={css.numCol}>
                        <input
                          type="text"
                          inputMode="decimal"
                          className={`${css.pricingRateInput} ${!draft.valid ? css.pricingRateInvalid : ''}`}
                          value={row[key]}
                          placeholder={baseHint}
                          aria-label={`${row.id} ${label}单价`}
                          onChange={e => updateCell(row.id, key, e.target.value)}
                        />
                      </td>
                    )
                  })}
                  <td className={css.actionCol}>
                    {row.isCustom ? (
                      <button
                        type="button"
                        className={css.pricingRowBtn}
                        onClick={() => resetRow(row.id)}
                      >
                        删除
                      </button>
                    ) : modified ? (
                      <button
                        type="button"
                        className={css.pricingRowBtn}
                        onClick={() => resetRow(row.id)}
                      >
                        还原
                      </button>
                    ) : (
                      <span className={css.pricingRowDefault}>默认</span>
                    )}
                  </td>
                </tr>
              )
            })}
            {visibleRows.length === 0 ? (
              <tr>
                <td colSpan={6} className={css.emptyCell}>
                  {onlyCustom ? '当前暂无自定义价格项。' : '未匹配到对应模型。'}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <details className={css.settingsDrawer}>
        <summary className={css.settingsSummary}>导入 / 导出原始 JSON</summary>
        <div className={css.settingsDrawerContent}>
          <p className={css.priceOverrideHelp}>{copy.priceOverrideHelp} {copy.priceOverridePath}</p>
          <label htmlFor={rawJsonId} className={css.srOnly}>价格表原始 JSON</label>
          <textarea
            id={rawJsonId}
            className={css.priceOverrideInput}
            rows={8}
            spellCheck={false}
            placeholder={copy.priceOverridePlaceholder}
            value={rawJson}
            onChange={e => { setRawJson(e.target.value); setJsonError('') }}
          />
          {jsonError ? <p className={css.priceOverrideError} role="alert">{jsonError}</p> : null}
          <div className={css.priceOverrideActions}>
            <button type="button" className={css.settingsMiniSaveBtn} onClick={handleJsonSave}>
              {jsonSaved ? '已保存' : '应用并保存 JSON'}
            </button>
            <button type="button" className={css.settingsResetBtn} onClick={handleCopyJson}>
              {jsonCopied ? '已复制' : '复制 JSON'}
            </button>
            <button type="button" className={css.settingsResetBtn} onClick={handleResetAll}>
              {copy.priceOverrideReset}
            </button>
          </div>
        </div>
      </details>
    </section>
  )
}

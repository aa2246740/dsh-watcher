import { useMemo, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { ConversationSnapshot } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { SessionPendingInteractionBase } from '@deepseek-ai/dsh-client-ui-session/client'
import type { SessionStatusSnapshot } from '@deepseek-ai/dsh-client-ui-session-status/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { logDebug } from '../log.ts'
import { createCompleteHistoryLoader } from './history-loader.ts'
import { WorkPicturePanel, useObservedPicture } from './Watcher.tsx'
import type { InsightsView } from '../insights/projection.ts'
import type { WatcherSnapshot } from '../observation/fold.ts'
import css from './Watcher.module.css'

/**
 * Minimal structural description of the optional `dsh-better-sidebar` tab
 * registration service (published as `ctx.betterSidebar`, see the peer's
 * `client/service.d.ts`). Declared locally on purpose: this package must
 * typecheck and build without the peer installed, so neither values nor types
 * may be imported from it. Semantics mirrored here: `registerTab` takes one
 * descriptor and returns a disposer that unregisters the tab type — hand it to
 * `ctx.effect` so hot reload cannot register it twice.
 */
export interface WatcherSidebarDescriptor {
  /** Unique tab type id; also the host tab's `type` value. */
  id: string
  title: string
  /** Single-instance sugar: opening the tab focuses an existing one. */
  single?: boolean
  /** + menu sort order (ascending); the host default is 100. */
  order?: number
  component: (props: WatcherSidebarTabProps) => ReactNode
}

/** The subset of the host's tab component props the Watcher page reads. */
export interface WatcherSidebarTabProps {
  ctx: ClientContext
  scope: { sessionId: string }
  /** Whether this tab is the active one AND the sidebar panel is open. */
  visible: boolean
}

/** Structural face of `ctx.betterSidebar` relevant to this plugin. */
export interface BetterSidebarService {
  registerTab?: (descriptor: WatcherSidebarDescriptor) => () => void
}

/** Read the optional service off a context without importing the peer. */
export function betterSidebarServiceOf(ctx: ClientContext): BetterSidebarService | undefined {
  const service = (ctx as unknown as { betterSidebar?: BetterSidebarService | undefined }).betterSidebar
  return typeof service === 'object' && service !== null ? service : undefined
}

/** The Watcher tab descriptor registered into dsh-better-sidebar. */
export function watcherSidebarDescriptor(
  ownCtx?: ClientContext,
  sessionStatusScope?: { current: ClientContext | undefined },
): WatcherSidebarDescriptor {
  return {
    id: 'dsh-watcher:picture',
    title: 'Watcher',
    single: true,
    order: 80,
    component: ({ ctx, scope, visible }) => (
      <WatcherSidebarTab
        ctx={ctx}
        ownCtx={ownCtx}
        sessionStatusCtx={sessionStatusScope?.current}
        sessionId={scope.sessionId as SessionId}
        visible={visible}
      />
    ),
  }
}

/** Structural snapshot source (mirrors dsh-client-store's ObservableSnapshot). */
interface ObservableSnapshotLike<T> {
  getSnapshot: () => T
  subscribe: (listener: () => void) => () => void
}

/**
 * Session facts the Watcher needs from the Controller object layer. Declared
 * locally: `ctx.sessions` is injected without importable types in this package.
 */
interface WatcherSessionSnapshot {
  blank: boolean
  running: boolean
  hasMore: boolean
  loadingOlder: boolean
}

interface WatcherSessionFace {
  getSnapshot: () => WatcherSessionSnapshot
  subscribe: (listener: () => void) => () => void
  loadOlder: () => Promise<void>
  projections?: {
    faceOf?: (key: string) => ObservableSnapshotLike<unknown> | undefined
  }
}

interface WatcherSidebarSources {
  conversation: ObservableSnapshotLike<ConversationSnapshot>
  session: ObservableSnapshotLike<WatcherSessionSnapshot>
  stats: ObservableSnapshotLike<unknown> | undefined
  insights: ObservableSnapshotLike<unknown> | undefined
  contextPressure: ObservableSnapshotLike<unknown> | undefined
  /** Absent when neither the split service nor the legacy property is readable. */
  status: ObservableSnapshotLike<SessionStatusSnapshot> | undefined
  face: WatcherSessionFace
  /** 解析上述数据源所使用的会话视图服务，不是 Cordis 上下文。 */
  uiConversation: {
    binding: (id: SessionId) => { snapshot: ObservableSnapshotLike<ConversationSnapshot> }
  }
}

type SidebarSourceService = 'sessions' | 'uiConversation' | 'uiSession'

/**
 * Read one session service from Watcher's context, then from the host ctx.
 * Cordis throws `cannot get property "<name>" without inject` when the
 * receiver did not declare the service. Better Sidebar's context does not
 * declare these three; Watcher's child context inherits them from this plugin.
 */
function sidebarService(
  ownCtx: ClientContext | undefined,
  hostCtx: ClientContext,
  key: SidebarSourceService,
): unknown {
  if (ownCtx !== undefined) {
    try {
      const value = (ownCtx as unknown as Record<SidebarSourceService, unknown>)[key]
      if (value !== undefined) return value
    } catch {
      // The plugin context does not expose this service. The host ctx is the fallback.
    }
  }
  return (hostCtx as unknown as Record<SidebarSourceService, unknown>)[key]
}

function isMissingInject(error: unknown, name: string): boolean {
  // Message check, not `instanceof Error`: the throw can come from another
  // realm (the host proxy, or a vm test) where `Error` is a different function.
  return typeof error === 'object'
    && error !== null
    && (error as { message?: unknown }).message === `cannot get property "${name}" without inject`
}

function isStatusSnapshot(value: unknown): value is ObservableSnapshotLike<SessionStatusSnapshot> {
  if (typeof value !== 'object' || value === null) return false
  const source = value as ObservableSnapshotLike<SessionStatusSnapshot>
  return typeof source.getSnapshot === 'function' && typeof source.subscribe === 'function'
}

/**
 * Read the session-status table from one context.
 * On DSH 0.3 the property access is the service `uiSession.sessionStatus`.
 * Cordis throws when this fiber did not inject that name. `ctx.get` reads a
 * provided service without an inject declaration. On DSH 0.2 the dotted
 * service is not registered, so the property on `uiSession` is the table and
 * `ctx.get` is undefined.
 */
function sessionStatusOf(ctx: ClientContext | undefined): ObservableSnapshotLike<SessionStatusSnapshot> | undefined {
  if (ctx === undefined) return undefined
  let uiSession: { sessionStatus?: unknown } | undefined
  try {
    uiSession = (ctx as unknown as { uiSession?: { sessionStatus?: unknown } }).uiSession
  } catch (error) {
    if (!isMissingInject(error, 'uiSession')) throw error
  }
  if (uiSession !== undefined) {
    try {
      if (isStatusSnapshot(uiSession.sessionStatus)) return uiSession.sessionStatus
    } catch (error) {
      if (!isMissingInject(error, 'uiSession.sessionStatus')) throw error
    }
  }
  let get: unknown
  try {
    get = (ctx as { get?: unknown }).get
  } catch (error) {
    if (isMissingInject(error, 'get')) return undefined
    throw error
  }
  if (typeof get !== 'function') return undefined
  const viaService = (get as (name: string) => unknown).call(ctx, 'uiSession.sessionStatus')
  return isStatusSnapshot(viaService) ? viaService : undefined
}

let sidebarSourceFailureLogged = false

function reportSidebarSourceFailure(error: unknown): void {
  if (sidebarSourceFailureLogged) return
  sidebarSourceFailureLogged = true
  const detail = error instanceof Error ? error.message : String(error)
  logDebug(`dsh-watcher sidebar tab could not read session sources: ${detail}`)
}

function subscribeNone(): () => void {
  return () => {}
}

function getSnapshotUndefined(): undefined {
  return undefined
}

/** Subscribe to one snapshot source; tolerate an absent source at rest. */
function useObservableValue<T>(source: ObservableSnapshotLike<T> | undefined): T | undefined {
  const subscribe = useMemo(
    () => (source === undefined
      ? undefined
      : (listener: () => void) => source.subscribe(listener)),
    [source],
  )
  const getSnapshot = useMemo(
    () => (source === undefined ? undefined : () => source.getSnapshot()),
    [source],
  )
  return useSyncExternalStore(subscribe ?? subscribeNone, getSnapshot ?? getSnapshotUndefined, getSnapshotUndefined)
}

/**
 * Resolve the Watcher's data sources for one Session through the same doors the
 * session-header overlay uses: `sessions.binding` for the Session face and
 * `uiConversation.binding` for the Conversation snapshot. Returns undefined
 * while the Session has no retained binding (the tab shows its waiting state).
 */
function resolveSidebarSources(
  ownCtx: ClientContext | undefined,
  hostCtx: ClientContext,
  sessionId: SessionId,
  sessionStatusCtx?: ClientContext,
): WatcherSidebarSources | undefined {
  try {
    const sessions = sidebarService(ownCtx, hostCtx, 'sessions') as
      | { binding?: (id: SessionId) => { session?: WatcherSessionFace } | undefined }
      | undefined
    const face = sessions?.binding?.(sessionId)?.session
    if (face === undefined) return undefined
    const uiConversation = sidebarService(ownCtx, hostCtx, 'uiConversation') as {
      binding: (id: SessionId) => { snapshot: ObservableSnapshotLike<ConversationSnapshot> }
    }
    const conversation = uiConversation.binding(sessionId).snapshot
    // The 0.3 child is first: its fiber injected the dotted service, so the
    // property read does not throw. The plugin context and the host ctx follow.
    const status = sessionStatusOf(sessionStatusCtx)
      ?? sessionStatusOf(ownCtx)
      ?? sessionStatusOf(hostCtx)
    const stats = face.projections?.faceOf?.('sessionStats')
    const insights = face.projections?.faceOf?.('watcherInsights')
    const contextPressure = face.projections?.faceOf?.('contextPressure')
    return {
      conversation,
      session: face,
      status,
      stats,
      insights,
      contextPressure,
      face,
      uiConversation,
    }
  } catch (error) {
    // `uiConversation.binding` throws while the Session binding is not current.
    // An undeclared inject throws here too. Either way the tab waits, but the
    // inject failure used to be invisible: log it once.
    reportSidebarSourceFailure(error)
    return undefined
  }
}

function waitingRoot(): ReactNode {
  return (
    <div className={css.sidebarHost} data-watcher-sidebar="waiting">
      <span role="status">Watcher 正在等待会话记录…</span>
    </div>
  )
}

/**
 * Better Sidebar 侧边栏页主体：复用会话头浮窗的工作路径与遥测 HUD，
 * 不挂载 Portal、触发按钮或拖拽外框。保持 visible=false 不启动时钟且不自动翻页。
 */
export function WatcherSidebarTab({ ctx, ownCtx, sessionStatusCtx, sessionId, visible }: {
  ctx: ClientContext
  /** Watcher 自身上下文，优先于宿主上下文读取会话服务。 */
  ownCtx?: ClientContext
  /** DSH 0.3 child that injected `uiSession.sessionStatus`, when that service exists. */
  sessionStatusCtx?: ClientContext
  sessionId: SessionId
  visible: boolean
}): ReactNode {
  const sources = useMemo(
    () => resolveSidebarSources(ownCtx, ctx, sessionId, sessionStatusCtx),
    [ownCtx, ctx, sessionId, sessionStatusCtx],
  )
  const conversation = useObservableValue(sources?.conversation)
  const sessionSnapshot = useObservableValue(sources?.session)
  const statusMap = useObservableValue(sources?.status)
  const statsValue = useObservableValue(sources?.stats)
  const insightsValue = useObservableValue(sources?.insights)
  const contextPressure = useObservableValue(sources?.contextPressure)
  const stats = statsValue as { turns: number; steps: number } | undefined
  const insights = insightsValue as InsightsView | undefined
  const pendingInteraction: SessionPendingInteractionBase | undefined =
    statusMap?.get(sessionId)?.pendingInteraction
  const chat = conversation?.views?.get('chat')

  const snapshot = useMemo<WatcherSnapshot | undefined>(() => {
    if (conversation === undefined || chat === undefined || sessionSnapshot === undefined) return undefined
    return {
      views: conversation.views,
      chat,
      nodes: chat.legacy.nodes,
      turnTimings: chat.legacy.turnTimings,
      runningCalls: chat.legacy.runningCalls,
      pending: pendingInteraction === undefined ? [] : [pendingInteraction],
      blank: sessionSnapshot.blank,
      running: sessionSnapshot.running,
      hasMore: sessionSnapshot.hasMore,
    }
  }, [conversation, chat, pendingInteraction, sessionSnapshot])

  if (snapshot === undefined || sources === undefined) return waitingRoot()
  return (
    <WatcherSidebarReady
      uiConversation={sources.uiConversation}
      sessionId={sessionId}
      visible={visible}
      snapshot={snapshot}
      stats={stats}
      insights={insights}
      contextPressure={contextPressure}
      face={sources.face}
    />
  )
}

function WatcherSidebarReady({ uiConversation, sessionId, visible, snapshot, stats, insights, contextPressure, face }: {
  uiConversation: WatcherSidebarSources['uiConversation']
  sessionId: SessionId
  visible: boolean
  snapshot: WatcherSnapshot
  stats: { turns: number; steps: number } | undefined
  insights: InsightsView | undefined
  contextPressure: unknown
  face: WatcherSessionFace | undefined
}): ReactNode {
  const { picture, performanceByTurn } = useObservedPicture(sessionId, snapshot)
  // 仅在用户主动点击「载入全部历史」时触发分页，隐藏态（visible=false）不会自动拉取历史。
  const loadAllHistory = useMemo(
    () => (face === undefined ? undefined : createCompleteHistoryLoader(uiConversation, sessionId, face)),
    [uiConversation, sessionId, face],
  )
  return (
    <div className={css.sidebarHost} data-watcher-sidebar="picture">
      <WorkPicturePanel
        sessionId={sessionId}
        picture={picture}
        performanceByTurn={performanceByTurn}
        hasMore={snapshot.hasMore}
        stats={stats}
        insights={insights}
        contextPressure={contextPressure}
        loadAllHistory={loadAllHistory}
        live={visible}
        domIdPrefix="watcher-side-turn"
      />
    </div>
  )
}

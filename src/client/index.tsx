import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { createCompleteHistoryLoader, type WatcherHistorySession } from './history-loader.ts'
import { Watcher, type WatcherInjected } from './Watcher.tsx'
import { registerModelTraceDefinition } from './model-trace-definition.ts'
import { betterSidebarServiceOf, watcherSidebarDescriptor } from './SidebarTab.tsx'
import { InsightsSettings } from './Insights.tsx'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-api-remotes/client'

export const name = 'dsh-watcher-client'
// Every name here is required. Cordis 4.0 through 4.2 has no optional inject:
// a missing name leaves the plugin pending. DSH 0.3 registers
// `uiSession.sessionStatus` as its own service; DSH 0.2 keeps that table as a
// property of `uiSession` and does not register the service. Listing the
// dotted name here would stop the plugin from activating on 0.2 hosts.
export const inject = ['slots', 'sessions', 'uiConversation', 'uiSession']

/**
 * Native session-header utility. Order 50 sits after Session log (0)
 * and before the files-panel toggle (110). No overlay glyph.
 */
export function apply(ctx: ClientContext) {
  registerModelTraceDefinition(ctx)
  ctx.inject(['remote', 'remote.session'], c => {
    c.slots.inject('settings.section', () => c.slots.register({
      name: 'settings.section', id: 'watcher-insights', order: 85,
      label: 'Watcher', inject: () => ({ remote: c.remote }),
    }, InsightsSettings))
  })
  ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
    name: 'conversation.session.header.utilities',
    id: 'dsh-watcher',
    order: 50,
    label: 'Watcher',
    inject: (sessionId: SessionId): WatcherInjected => {
      // Workspace Host provides ISessions.binding(); keep runtime behavior.
      const session = (ctx.sessions as any).binding?.(sessionId)?.session as
        | WatcherHistorySession
        | undefined
      if (session === undefined) throw new Error(`dsh-watcher: session "${sessionId}" is unavailable`)
      return {
        loadAllHistory: signal => createCompleteHistoryLoader(ctx.uiConversation, sessionId, session)(signal),
      }
    },
  }, Watcher))
  // Runs only when the 0.3 split service is registered. That child is a
  // context whose fiber may read `uiSession.sessionStatus`. On 0.2 the
  // callback never starts, and the sidebar reads the property on `uiSession`.
  const sessionStatusScope: { current: ClientContext | undefined } = { current: undefined }
  ctx.inject(['uiSession.sessionStatus'], scope => {
    sessionStatusScope.current = scope
    return () => { sessionStatusScope.current = undefined }
  })
  // Optional Better Sidebar tab. `dsh-better-sidebar` is an optional runtime
  // peer: when it is absent the inject never fires and nothing happens. The
  // effect hands registerTab's disposer to cordis, so hot reload unregisters
  // the tab before the plugin re-applies — no duplicate registrations.
  ctx.inject(['betterSidebar'], c => {
    const betterSidebar = betterSidebarServiceOf(c)
    const { registerTab } = betterSidebar ?? {}
    if (typeof registerTab !== 'function') return
    // Better Sidebar renders the tab with its own context. That context does
    // not inject uiConversation, uiSession, or sessions, and Cordis throws on
    // the read. `c` is this plugin's child context, so those services resolve
    // by walking the parent fiber. The descriptor falls back to the host ctx
    // only for a service this context does not expose. `sessionStatusScope`
    // is set only while the 0.3 split service is up.
    c.effect(() => registerTab(watcherSidebarDescriptor(c, sessionStatusScope)))
  })
}

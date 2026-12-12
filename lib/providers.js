import { check, isRecord } from './policy.js'
import { validNativeId as safeId } from './native.js'

export const CODEX = 'openai-codex'
const label = (name, fallback) => safeId(name) && name.length <= 128
  && !/@|\b(?:sk-|bearer\s)/i.test(name) ? name : fallback

// Registry metadata and redacted settings only. listModels() may resolve
// credentials or fetch a remote listing, even when the caller just wants IDs.
export function providerDirectory(ctx) {
  const forms = ctx.settings.describe({ redactSecrets: true })
  const routes = new Map()
  const codex = forms.some(form => form.ns === 'codex-subscription')
  if (codex) routes.set(CODEX, { id: CODEX, name: 'Codex Subscription', kind: 'codex', available: true, reason: null })
  const active = new Map((ctx.llm?.listProviders?.() ?? []).filter(row => safeId(row.id)).map(row => [row.id, row.name ?? row.displayName]))
  for (const entry of ctx.llm?.listConfigurableProviders?.() ?? []) {
    const { provider: id, settingsNs, settingsPath, displayName, declared } = entry
    if (!safeId(id) || !Array.isArray(settingsPath)) continue
    const matches = forms.filter(row => row.ns === settingsNs)
    if (matches.length !== 1) continue
    const form = matches[0]
    let kind
    if (settingsNs === 'llm-pi-ai' && settingsPath.length === 2 && settingsPath[0] === 'providers' && settingsPath[1] === id) {
      const profiles = form.value?.providers
      if (!isRecord(profiles) || !Object.hasOwn(profiles, id)) continue // dormant installed catalog
      kind = 'pi-ai'
    } else if (settingsNs === 'llm-deepseek' && id === 'deepseek-official' && settingsPath.length === 0) {
      kind = 'deepseek'
    } else continue
    const duplicate = routes.has(id)
    const reason = duplicate || entry.error || !active.has(id) ? 'unavailable' : null
    routes.set(id, {
      id, name: label(displayName, id), kind, available: !reason, reason,
      entry: { provider: id, settingsNs, settingsPath: [...settingsPath], declared, displayName: label(displayName, id) },
    })
  }
  for (const [id, name] of active) {
    if (routes.has(id)) continue
    routes.set(id, { id, name: label(name, id), kind: 'unsupported', available: false,
      reason: id === 'deepseek-account' ? 'readonly' : 'unsupported' })
  }
  return [...routes.values()]
}

export function publicProviders(routes) {
  return routes.map(({ id, name, kind, available, reason }) => ({ id, name, kind, available, reason }))
}

export function selectedRoute(routes, id) {
  const route = routes.find(row => row.id === id)
  check(route, 'unavailable', 'This provider is not configured. Refresh the provider list.')
  return route
}

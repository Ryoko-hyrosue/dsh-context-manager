import { createHash } from 'node:crypto'
import { check, isRecord, positive } from './policy.js'

const PI = 'llm-pi-ai'
const DS = 'llm-deepseek'
const fields = new Map([['contextWindow', 'contextOverride'], ['maxTokens', 'outputOverride']])
const unsupported = 'This provider has ambiguous, dynamic or unsupported model settings. Review it in Settings → Models.'
const changed = 'The model configuration changed. Reload and preview again.'
const dynamic = 'The default DeepSeek catalog can follow a live listing. Only an existing custom model list can be edited.'
const record = value => isRecord(value) && !Object.hasOwn(value, '__jsExpr')
const own = (object, key) => record(object) && Object.hasOwn(object, key) ? object[key] : undefined

export function validNativeId(id) {
  return typeof id === 'string' && id.length > 0 && id.length <= 256 && id.trim() === id
    && !['__proto__', '__jsExpr', 'prototype', 'constructor'].includes(id)
    && !/[\x00-\x1f\x7f-\x9f\u2028\u2029]|:\/\/|^(?:bearer[\s._-]|basic\s|sk[-_]|gh[pousr]_|github_pat_|AKIA|AIza)|(?:api[_-]?key|token|password)=/i.test(id)
}

function capacity(value, fallback = null) {
  check(value === undefined || positive(value), 'readonly', unsupported)
  return value ?? fallback
}

// The official adapter compares the whole resolved list with its built-ins.
// Conservatively protect this shape even when optional metadata differs.
function couldFollowListing(models) {
  return models.length === 2 && models[0]?.id === 'deepseek-flash' && models[1]?.id === 'deepseek-v4-pro'
    && models.every(model => model.contextWindow === 1_048_576 && model.maxTokens === undefined)
}

function profile(section, pi, provider) {
  if (!pi) return section
  return own(own(section, 'providers'), provider)
}

const inheritedError = 'Inherited model settings prevent safe restoration of an omitted field.'

// Settings.describe resolves schema defaults into base, but Settings.mutate
// handles unset using raw inherited paths. Only when those two cases would
// be indistinguishable, ask the editor for presence, never the leaf values.
function inheritedPaths(ctx, ns, paths) {
  if (!paths.length) return []
  try {
    const editor = ctx.get?.('configEditor') ?? ctx.configEditor
    const rows = editor.configuration().filter(row => row.entry?.options?.id === ns)
    if (rows.length === 1) return paths.map(path => {
      let node = rows[0].inherited
      for (const key of path.slice(0, -1)) {
        if (!record(node) && !Array.isArray(node)) return true
        if (!Object.hasOwn(node, key)) return false
        node = node[key]
      }
      return !record(node) || Object.hasOwn(node, path.at(-1))
    })
  } catch {
    // A missing editor or an ambiguous layer must not enable destructive resets.
  }
  return paths.map(() => true)
}

async function installedCatalog(ctx, provider, signal) {
  // In DSH 0.2.2-rc.5 pi-ai returns the installed catalog first. Without
  // baseURL even a missing catalog fails before credential lookup or I/O.
  let entries
  try {
    entries = await ctx.llm.discoverModels(PI, { provider }, signal)
  } catch {
    signal?.throwIfAborted()
    check(false, 'unavailable', 'The installed pi-ai model catalog is unavailable.')
  }
  signal?.throwIfAborted()
  check(Array.isArray(entries) && entries.length, 'unavailable', 'The installed pi-ai catalog is empty.')
  const catalog = new Map()
  for (const entry of entries) {
    check(validNativeId(entry?.id) && !catalog.has(entry.id), 'readonly', unsupported)
    catalog.set(entry.id, entry)
  }
  return catalog
}

// Read only the route's public model metadata and capacity fields. Never
// retain a Settings descriptor, provider object or discovery response.
export async function readNative(ctx, entry, signal) {
  signal?.throwIfAborted()
  const { provider, settingsNs: ns, settingsPath: path, declared } = entry
  const pi = ns === PI
  check(!entry.error && Array.isArray(path) && (pi
    ? validNativeId(provider) && typeof declared === 'boolean'
      && path.length === 2 && path[0] === 'providers' && path[1] === provider
    : ns === DS && provider === 'deepseek-official' && path.length === 0), 'readonly', unsupported)
  const forms = ctx.settings.describe({ redactSecrets: true }).filter(form => form.ns === ns)
  check(forms.length === 1 && Number.isSafeInteger(forms[0].revision), 'unavailable', 'Provider settings are unavailable.')
  const form = forms[0]
  const user = profile(form.user, pi, provider)
  const route = profile(form.value, pi, provider)
  const base = profile(form.base, pi, provider)
  check(record(user) && record(route), 'readonly', pi ? unsupported : dynamic)
  const list = user.models ?? []
  const live = route.models ?? []
  check(Array.isArray(list) && Array.isArray(live) && list.length === live.length
    && user.models !== null && route.models !== null, 'readonly', !pi && !list.length ? dynamic : unsupported)
  if (!pi) check(list.length && !couldFollowListing(live), 'readonly', dynamic)
  const overrides = pi && user.modelOverrides !== undefined ? user.modelOverrides : {}
  const effective = pi && route.modelOverrides !== undefined ? route.modelOverrides : {}
  check(record(overrides) && record(effective) && (!declared || list.length), 'readonly', unsupported)
  const keys = Object.keys(overrides).sort()
  check((!list.length || !keys.length) && keys.length === Object.keys(effective).length
    && keys.every(id => validNativeId(id) && record(own(overrides, id)) && record(own(effective, id))), 'readonly', unsupported)
  const catalog = pi && !declared ? await installedCatalog(ctx, provider, signal) : new Map()
  check(keys.every(id => catalog.has(id)), 'readonly', unsupported)
  const layout = list.length ? { list: true } : { list: false, map: Object.hasOwn(user, 'modelOverrides'), ids: keys }
  const defaultContext = capacity(route.defaultContextWindow, 1_000_000)
  const defaultOutput = pi ? null : capacity(route.maxTokens, 256_000)
  const inherited = base?.models ?? []
  check(Array.isArray(inherited) && (!inherited.length || (!pi && couldFollowListing(inherited)))
    && (!pi || base?.modelOverrides === undefined || (record(base.modelOverrides) && !Object.keys(base.modelOverrides).length)),
  'readonly', inheritedError)
  // A lower array can supply a value at the same index for a different ID.
  const blockedContexts = inheritedPaths(ctx, ns, inherited.slice(0, list.length).map((_, index) => ['models', String(index), 'contextWindow']))
  const [blockedMap = false] = inheritedPaths(ctx, ns, !layout.list && base?.modelOverrides !== undefined
    ? [['providers', provider, 'modelOverrides']] : [])
  check(!blockedMap || layout.map, 'readonly', inheritedError)
  const occupied = []
  const seen = new Set()
  const ids = list.length ? list.map(model => model?.id) : [...catalog.keys()]
  const models = ids.map((id, index) => {
    check(validNativeId(id) && !seen.has(id), 'readonly', unsupported)
    seen.add(id)
    const saved = list.length ? list[index] : own(overrides, id) ?? {}
    const model = list.length ? live[index] : own(effective, id) ?? {}
    check(record(saved) && record(model) && (list.length ? model.id === id
      : !Object.hasOwn(saved, 'id') && !Object.hasOwn(model, 'id')), 'readonly', unsupported)
    if (!list.length && Object.keys(saved).some(key => !fields.has(key))) occupied.push(id)
    const contextOverride = capacity(saved.contextWindow)
    const outputOverride = capacity(saved.maxTokens)
    check(contextOverride === capacity(model.contextWindow) && outputOverride === capacity(model.maxTokens), 'readonly', unsupported)
    const reference = catalog.get(id)
    const maxRaw = capacity(reference?.contextWindow)
    const maxOutput = capacity(reference?.maxTokens)
    const name = model.name ?? reference?.name
    return {
      id, name: validNativeId(name) ? name : id, raw: contextOverride ?? maxRaw ?? defaultContext, maxRaw,
      // pi-ai's catalog maxTokens and route defaultMaxTokens are capabilities,
      // not request defaults. Only an explicit model cap changes the latter.
      maxTokens: outputOverride ?? defaultOutput, maxOutput, contextOverride, outputOverride,
      ...blockedContexts[index] && contextOverride === null ? { locked: true } : {},
    }
  })
  check(models.some(model => !model.locked), 'readonly', inheritedError)
  const identity = [ns, provider, declared, layout.list, models.map(({ id, name }) => [id, name]), occupied]
  const guard = createHash('sha256').update(JSON.stringify(identity)).digest('hex')
  return { ns, provider, revision: form.revision, writable: ctx.settings.writable === true && typeof ctx.settings.mutate === 'function',
    models, layout, guard, occupied, defaultContext, defaultOutput, blockedContexts, blockedMap }
}

export function planNative(view, changes, restoreLayout) {
  check(view.writable, 'readonly', 'Provider settings are read-only.')
  const { ns, provider, layout } = view
  const restoring = restoreLayout !== undefined
  if (restoring) check(restoreLayout?.list === layout.list, 'conflict', changed)
  const root = ns === PI ? ['providers', provider] : []
  const models = view.models.map(model => ({ ...model }))
  const indices = new Map(models.map(({ id }, index) => [id, index]))
  const keys = new Set(layout.ids)
  const ops = []
  const edited = new Set()
  for (const { group, field, before, after } of changes) {
    const index = indices.get(group)
    const model = models[index]
    const key = fields.get(field)
    const target = `${index}:${field}`
    check(model && key && !model.locked && !edited.has(target) && (positive(after) || (restoring && after === null)),
      'invalid', 'Choose a listed model and a valid capacity field and value.')
    check(model[key] === before, 'conflict', changed)
    edited.add(target)
    if (before === after) continue
    check(!(after === null && field === 'contextWindow' && view.blockedContexts[index]), 'conflict', inheritedError)
    const path = layout.list ? [...root, 'models', String(index), field] : [...root, 'modelOverrides', group, field]
    if (!layout.list) keys.add(group)
    ops.push(after === null ? { op: 'unset', path } : { op: 'set', path, value: after })
    model[key] = after
    model.raw = model.contextOverride ?? model.maxRaw ?? view.defaultContext
    model.maxTokens = model.outputOverride ?? view.defaultOutput
  }
  if (ns === DS) check(!couldFollowListing(models.map(model => ({ id: model.id,
    contextWindow: model.contextOverride, maxTokens: model.outputOverride ?? undefined }))), 'readonly', dynamic)
  if (layout.list) return { ops, models, layout }
  let map = layout.map || keys.size > 0
  if (restoring) {
    // Prune only containers introduced by our edits, and only when they
    // hold no unrelated fields. Never reconstruct an entire overrides map.
    check(Array.isArray(restoreLayout.ids) && typeof restoreLayout.map === 'boolean'
      && (restoreLayout.map ? layout.map : !restoreLayout.ids.length), 'conflict', changed)
    const original = new Set(restoreLayout.ids)
    const occupied = new Set(view.occupied)
    const touched = new Set(ops.map(op => op.path[3]))
    check(original.size === restoreLayout.ids.length && restoreLayout.ids.every(id => keys.has(id)), 'conflict', changed)
    for (const id of keys) {
      if (original.has(id)) continue
      const model = models[indices.get(id)]
      check(!occupied.has(id) && model.contextOverride === null && model.outputOverride === null
        && touched.has(id), 'conflict', changed)
      ops.push({ op: 'unset', path: [...root, 'modelOverrides', id] })
      keys.delete(id)
    }
    if (!restoreLayout.map && map) {
      check(!view.blockedMap, 'conflict', inheritedError)
      check(!keys.size && ops.length, 'conflict', changed)
      ops.push({ op: 'unset', path: [...root, 'modelOverrides'] })
    }
    map = restoreLayout.map
  }
  return { ops, models, layout: { list: false, map, ids: [...keys].sort() } }
}

import { randomUUID } from 'node:crypto'
import { lstat, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { check, groupOf, MAX_RAW, positive, SPARK, validKey } from './policy.js'

const refresh = 'Refresh the model catalog in Codex Subscription, then reload Context Manager.'
const cacheLimit = 4 * 1024 * 1024
const maxAge = 24 * 60 * 60 * 1000

// Dispatch a single fixed read through the mounted DSH handler, not HTTP.
// Unlike preferences/models, preferences/status does not request a refresh.
export async function activeDirectory(connection, signal) {
  const method = 'codex-subscription/preferences/status'
  const rpcId = randomUUID()
  const request = new Request(`http://localhost/api/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, signal,
    body: JSON.stringify({ type: 'client-request', rpcId, method, payload: {} }),
  })
  const response = await connection.createSharedFetchHandler('/api').fetch(request, connection.browserPeer)
  check(response.ok, 'unavailable', 'Enable Codex Subscription 3.2.30 and reload Context Manager.')
  const envelope = await response.json()
  check(envelope?.type === 'server-response' && envelope.rpcId === rpcId && envelope.result?.ok,
    'unavailable', `Codex preferences are unavailable. ${refresh}`)
  const { availableModels, contextModels } = envelope.result.value ?? {}
  check(Array.isArray(availableModels) && availableModels.length && Array.isArray(contextModels),
    'unavailable', `No active Codex model catalog. ${refresh}`)
  return { availableModels, contextModels }
}

// Match the subscription's active directory, including its shared limits. Never
// choose an account by timestamp or derive a ceiling from the displayed window.
export function matchCatalog(entry, filename, directory, now) {
  if (entry?.schemaVersion !== 1 || `${entry.accountKey}.json` !== filename || !positive(entry.savedAt)
    || entry.savedAt > now || now - entry.savedAt > maxAge || !Array.isArray(entry.rawCatalog?.models)) return
  const listed = new Map()
  for (const model of entry.rawCatalog.models) {
    const id = model?.slug
    if (model?.visibility !== 'list' && !(id === 'gpt-reserve' && model?.visibility === 'hide')) continue
    if (validKey(id) && !listed.has(id)) listed.set(id, model)
  }
  if (directory.availableModels.length !== listed.size) return
  const groups = new Map(directory.contextModels.map(group => [group.key, group]))
  const rows = []
  for (const { id, name } of directory.availableModels) {
    const cached = listed.get(id)
    if (!cached) return
    listed.delete(id)
    const group = groupOf(id)
    const active = groups.get(group)
    if (!positive(active?.maximum) || active.maximum > MAX_RAW || Boolean(active.fixed) !== (id === SPARK)) return
    const standard = positive(cached.context_window) ? cached.context_window : cached.max_context_window
    const explicit = positive(cached.max_context_window) ? Math.min(MAX_RAW, cached.max_context_window) : undefined
    // Codex 3.2.30 applies a per-member legacy fallback before reducing the
    // 5.6 group to its shared editing limit. Extended mode does not reduce it.
    const maximum = id === SPARK ? standard : explicit ?? (group === 'gpt-5.6' ? 872_000 : active.maximum)
    if (!positive(standard) || standard > maximum || maximum > MAX_RAW || maximum < active.maximum) return
    const defaultRaw = Math.min(maximum, Math.max(128_000, standard))
    if (Object.hasOwn(active, 'default') && active.default !== defaultRaw) return
    const percent = cached.effective_context_window_percent
    rows.push({
      id, name: typeof name === 'string' && name ? name : id, group, maximum, standard,
      maxRaw: active.maximum, percent: positive(percent) && percent <= 100 ? percent : 95,
    })
  }
  // Every group cap must agree with the minimum of the members' ceilings.
  for (const row of rows) {
    if (!rows.some(other => other.group === row.group && other.maximum === row.maxRaw)) return
  }
  return rows.length ? rows : undefined
}

export async function loadCatalog(root, directory, signal, now = Date.now()) {
  const path = join(root, 'state', 'codex-subscription', 'model-catalog')
  const files = await readdir(path, { withFileTypes: true }).catch(() => [])
  const matches = new Map()
  for (const file of files) {
    if (!file.isFile() || !/^[0-9a-f]{64}\.json$/.test(file.name)) continue
    signal?.throwIfAborted()
    const filename = join(path, file.name)
    try {
      const stat = await lstat(filename)
      if (!stat.isFile() || stat.size > cacheLimit) continue
      const entry = JSON.parse(await readFile(filename, { encoding: 'utf8', signal }))
      const rows = matchCatalog(entry, file.name, directory, now)
      if (rows) matches.set(JSON.stringify(rows), rows)
    } catch (error) {
      signal?.throwIfAborted()
      if (error instanceof SyntaxError || error.code === 'ENOENT') continue
      throw error
    }
  }
  check(matches.size === 1, 'unavailable', matches.size
    ? `Multiple matching catalogs disagree on model limits or percentages. ${refresh}`
    : `No fresh matching Codex model cache (24 hours). ${refresh}`)
  return matches.values().next().value
}

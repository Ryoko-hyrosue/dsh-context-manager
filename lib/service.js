import { randomUUID } from 'node:crypto'
import { check, ContextError, isRecord, only } from './policy.js'
import { digest, resolveBackup } from './backup.js'
import { planCodex, readCodex } from './codex.js'
import { nativeView, planCapacities, validBaseline } from './native-policy.js'
import { CODEX, providerDirectory, publicProviders, selectedRoute } from './providers.js'

const stale = 'The preview expired or settings changed. Reload and preview again.'
const conflict = 'The saved context differs from the last applied values. Review external edits before continuing.'
const ttl = 5 * 60_000

function approvalText(id, mode, input, plan) {
  const edits = plan.overrideChanges.map(item => `${item.group}.${item.field ?? 'contextWindow'}: ${item.before ?? 'inherited'} → ${item.after ?? 'inherited'}`)
  const windows = plan.models.filter(row => row.changed).map(row => `${row.id}: ${row.effective}`)
  return `${input.mode === 'restore' ? 'Restore' : 'Apply'} ${id} settings (${mode} → ${plan.nextMode}); overrides: ${edits.join(', ') || 'none'}; effective tokens: ${windows.join(', ') || 'unchanged'}.`
}

export class ContextManager {
  #previews = new Map()
  constructor({ ctx, settings = ctx?.settings, catalog, store, storeFor = () => store, now = Date.now }) {
    this.ctx = ctx ?? { settings }
    this.settings = settings
    this.catalog = catalog
    this.storeFor = storeFor
    this.now = now
  }

  async #read(route, signal) {
    signal?.throwIfAborted()
    check(route.available, 'readonly', 'This provider has no supported editable model settings.')
    const codex = route.kind === 'codex'
    const view = codex ? await readCodex(this.settings, this.catalog, signal) : await nativeView(this.ctx, route.entry, signal)
    const record = await this.storeFor(route).read()
    signal?.throwIfAborted()
    const forms = this.settings.describe({ redactSecrets: true }).filter(row => row.ns === view.ns)
    check(forms.length === 1 && forms[0].revision === view.revision, 'conflict', stale)
    const current = digest(view.snapshot)
    const backup = resolveBackup(record, current, codex ? undefined : value => validBaseline(value, route.id))
    const writable = view.writable && this.settings.writable === true && typeof this.settings.mutate === 'function'
    const revision = digest([route.id, route.kind, view.revision, current, view.fingerprint, view.models, backup, writable])
    return {
      view, current, backup, route,
      state: {
        providerId: route.id, revision, writable, mode: view.mode, source: view.source, models: view.models,
        reason: writable ? null : 'readonly', backup: backup && { createdAt: backup.createdAt, conflict: backup.expected !== current },
      },
    }
  }

  async #state(providerId, signal) {
    const routes = providerDirectory(this.ctx)
    const selected = providerId === undefined ? undefined : selectedRoute(routes, providerId)
    // A missing Codex installation or stale cache must never prevent selection
    // of another provider. Do not activate any dormant or unconfigured route.
    for (const route of selected ? [selected] : routes) {
      if (!route.available) continue
      try {
        const { state } = await this.#read(route, signal)
        return { ...state, providers: publicProviders(routes) }
      } catch (error) {
        signal?.throwIfAborted()
        if (error?.name === 'AbortError') throw error
        const known = error instanceof ContextError && ['readonly', 'unavailable', 'empty'].includes(error.code)
        // During initial selection isolate a broken transport, cache or journal
        // to its own route. Explicit reads and writes never use a fallback.
        if (!known && (selected || routes.length === 1)) throw error
        route.available = false
        route.reason = known ? (error.code === 'unavailable' && route.kind === 'codex' ? 'catalog' : error.code) : 'unavailable'
      }
    }
    const route = selected ?? routes[0]
    return {
      providers: publicProviders(routes), providerId: route?.id ?? null, reason: route?.reason ?? 'empty',
      revision: '', mode: 'native', source: route?.kind === 'codex' ? 'cache' : 'native',
      models: [], writable: false, backup: null,
    }
  }

  #build({ view, state, backup }, input) {
    check(input.revision === state.revision, 'conflict', stale)
    check(!state.backup?.conflict, 'conflict', conflict)
    const plan = view.mode === 'native' ? planCapacities(view, input, backup) : planCodex(view, input, backup)
    if (input.mode !== 'restore') {
      check(!plan.models.some(row => row.changed && !row.disabled && !row.budget.safe), 'budget',
        'This change leaves too little room for default DSH Basic compaction. Allow at least 78,020 tokens after the configured output default.')
    } else {
      check(digest(plan.snapshot) === digest(backup.baseline), 'conflict', 'The stored baseline cannot be restored exactly.')
    }
    return plan
  }

  async #preview(payload, signal) {
    // v1 callers omitted providerId and must never fall through to a native provider.
    const { providerId = CODEX, ...input } = payload
    const route = selectedRoute(providerDirectory(this.ctx), providerId)
    check(payload.providerId !== undefined || route.kind === 'codex', 'invalid', 'Specify the target provider ID.')
    const live = await this.#read(route, signal)
    const result = this.#build(live, input)
    const { models, changed, nextMode, overrideChanges } = result
    const changedGroups = [...new Set(overrideChanges.map(item => item.group))]
    const previewId = randomUUID()
    for (const [id, preview] of this.#previews) if (preview.expires <= this.now()) this.#previews.delete(id)
    if (this.#previews.size >= 64) this.#previews.delete(this.#previews.keys().next().value)
    const reason = approvalText(providerId, live.state.mode, input, result)
    if (changed) this.#previews.set(previewId, { providerId, kind: route.kind, input: structuredClone(input), expires: this.now() + ttl, reason })
    return { providerId, revision: live.state.revision, previewId, mode: input.mode, nextMode, changedGroups, overrideChanges, changed, models }
  }

  async #commit(route, store, input, signal) {
    const live = await this.#read(route, signal)
    check(live.state.writable, 'readonly', 'DSH Settings is read-only.')
    const result = this.#build(live, input)
    const { backup, current, view } = live
    check(result.changed && result.ops.length, 'conflict', stale)
    const record = backup ?? {
      ...(view.mode === 'native' ? { version: 2 } : { version: 1, reset: view.reset }),
      createdAt: new Date(this.now()).toISOString(), baseline: view.snapshot, expected: current,
    }
    const pending = digest(result.snapshot)
    signal?.throwIfAborted()
    await store.save({ ...record, pending })
    try {
      signal?.throwIfAborted()
      await this.settings.mutate(view.ns, result.ops, view.revision)
    } catch (error) {
      // Keep an intent after an ambiguous failure, unless we can establish
      // that the write did not commit. A known revision rejection is final.
      if (error?.code === 'SETTINGS_CONFLICT') {
        await store.save(backup)
        throw new ContextError('conflict', stale)
      }
      const observed = await this.#read(route).catch(() => null)
      if (observed?.current === current) {
        await store.save(backup)
        throw new ContextError('readonly', 'DSH could not save these settings. Check higher-priority overrides.')
      }
      throw new ContextError('verification', 'DSH did not confirm the write. Reload and review the settings before retrying.')
    }
    // Another writer can change DSH during journal finalization. Verify both
    // the first read after mutate and the read returned to the caller.
    const message = 'The write was sent to DSH, but the saved context could not be verified. Reload and check the live settings and backup before retrying.'
    try {
      const observed = await this.#read(route, signal)
      check(observed.current === pending && digest(observed.state.models) === digest(result.expectedRows), 'verification', message)
      const cleared = pending === digest(record.baseline)
      await store.save(cleared ? null : { ...record, expected: pending })
      const routes = providerDirectory(this.ctx)
      const final = await this.#read(selectedRoute(routes, route.id), signal)
      check(final.current === pending && digest(final.state.models) === digest(result.expectedRows)
        && !final.state.backup?.conflict && (cleared ? final.backup === null : final.backup?.expected === pending),
      'verification', message)
      return { ...final.state, providers: publicProviders(routes) }
    } catch {
      throw new ContextError('verification', message)
    }
  }

  async run(action, payload, { signal, approve } = {}) {
    try {
      signal?.throwIfAborted()
      if (action === 'getState') {
        only(payload, ['providerId'])
        return await this.#state(payload.providerId, signal)
      }
      if (action === 'preview') {
        check(isRecord(payload) && typeof payload.revision === 'string', 'invalid', 'Supply a state revision.')
        return await this.#preview(payload, signal)
      }
      check(action === 'apply', 'invalid', 'Unknown context action.')
      only(payload, ['previewId', 'confirm'])
      check(payload.confirm === true, 'confirmation', 'Explicit confirmation is required.')
      const preview = this.#previews.get(payload.previewId)
      check(preview && preview.expires > this.now(), 'conflict', stale)
      this.#previews.delete(payload.previewId)
      if (approve) check(await approve(preview.reason), 'confirmation', 'DSH did not approve the context change.')
      signal?.throwIfAborted()
      check(preview.expires > this.now(), 'conflict', stale)
      const route = providerDirectory(this.ctx).find(entry => entry.id === preview.providerId)
      check(route?.available && route.kind === preview.kind, 'conflict', stale)
      const store = this.storeFor(route)
      return await store.exclusive(() => this.#commit(route, store, preview.input, signal))
    } catch (error) {
      if (error instanceof ContextError) throw error
      throw new ContextError('internal', action === 'apply'
        ? 'Context write or verification failed. Reload and check the live settings and backup before retrying.'
        : 'Could not read model settings, catalog or backup. Check local access and refresh the provider list.')
    }
  }
}

import { randomUUID } from 'node:crypto'
import { check, ContextError, isRecord, only, plan, readContext, rowsFor } from './policy.js'
import { digest, fields, resolveBackup, snapshot } from './backup.js'

const ns = 'codex-subscription'
const stale = 'The preview expired or settings changed. Reload and preview again.'
const conflict = 'The saved context differs from the last applied values. Review external edits before continuing.'
const ttl = 5 * 60_000

function descriptor(settings) {
  const forms = settings.describe({ redactSecrets: true }).filter(row => row.ns === ns)
  check(forms.length === 1 && Number.isSafeInteger(forms[0].revision), 'unavailable',
    'Enable Codex Subscription 3.2.30 with the codex-subscription settings entry.')
  const form = forms[0]
  const context = readContext(form.value)
  // Never flatten dynamic expressions or back up arbitrary plugin fields.
  const user = form.user ?? {}
  check(isRecord(user) && !Object.hasOwn(user, '__jsExpr')
    && (!Object.hasOwn(user, 'contextMode') || user.contextMode === context.contextMode)
    && (!Object.hasOwn(user, 'customContextModels') || (isRecord(user.customContextModels)
      && Object.entries(user.customContextModels).every(([key, raw]) => context.customContextModels[key] === raw))),
  'readonly', 'Dynamic or overridden context settings cannot be safely edited.')
  const reset = fields.filter(key => !Object.hasOwn(user, key))
  return { context, revision: form.revision, reset, base: form.base }
}

function operations(current, target, reset) {
  const ops = []
  for (const key of fields) {
    if (reset.includes(key)) {
      if (!current.reset.includes(key)) ops.push({ op: 'unset', path: [key] })
    } else if (digest(snapshot(current.context)[key]) !== digest(snapshot(target)[key])) {
      ops.push({ op: 'set', path: [key], value: target[key] })
    }
  }
  return ops
}

export class ContextManager {
  #previews = new Map()
  constructor({ settings, catalog, store, now = Date.now }) {
    this.settings = settings
    this.catalog = catalog
    this.store = store
    this.now = now
  }

  async #read(signal) {
    signal?.throwIfAborted()
    const form = descriptor(this.settings)
    const catalog = await this.catalog(signal)
    const record = await this.store.read()
    signal?.throwIfAborted()
    check(descriptor(this.settings).revision === form.revision, 'conflict', stale)
    const current = digest(snapshot(form.context))
    const backup = resolveBackup(record, current)
    const writable = this.settings.writable === true && typeof this.settings.mutate === 'function'
    const revision = digest([form.revision, current, form.context.fallback, [...form.context.disabled], catalog, backup, writable])
    return {
      form, catalog, current, backup,
      state: {
        revision, writable, mode: form.context.contextMode, source: 'cache', models: rowsFor(catalog, form.context),
        backup: backup && { createdAt: backup.createdAt, conflict: backup.expected !== current },
      },
    }
  }

  #build(view, input) {
    const { state, form, catalog, backup } = view
    check(input.revision === state.revision, 'conflict', stale)
    check(!state.backup?.conflict, 'conflict', conflict)
    if (input.mode === 'restore' && backup) {
      // Restoring an inherited field must not unexpectedly apply a newer base.
      const base = { contextMode: form.base?.contextMode ?? 'standard', customContextModels: form.base?.customContextModels ?? {} }
      for (const key of backup.reset) {
        check(digest(snapshot(base)[key]) === digest(snapshot(backup.baseline)[key]), 'conflict',
          'Inherited context settings changed after the backup. Review the subscription settings first.')
      }
    }
    return plan(catalog, form.context, input, backup?.baseline)
  }

  async #preview(input, signal) {
    const view = await this.#read(signal)
    const { models, changed, next } = this.#build(view, input)
    const old = view.form.context.customContextModels
    const groups = new Set([...Object.keys(old), ...Object.keys(next.customContextModels)])
    const changedGroups = [...groups].filter(key => old[key] !== next.customContextModels[key])
    const overrideChanges = changedGroups.map(group => ({
      group, before: Object.hasOwn(old, group) ? old[group] : null,
      after: Object.hasOwn(next.customContextModels, group) ? next.customContextModels[group] : null,
    }))
    const previewId = randomUUID()
    for (const [id, preview] of this.#previews) if (preview.expires <= this.now()) this.#previews.delete(id)
    if (this.#previews.size >= 64) this.#previews.delete(this.#previews.keys().next().value)
    const changes = models.filter(row => row.changed).map(row => `${row.id}: ${row.effective}`)
    const reason = `${input.mode === 'restore' ? 'Restore' : 'Apply'} Codex context settings (${view.state.mode} → ${next.contextMode}); changed overrides: ${changedGroups.join(', ') || 'none'}; effective tokens: ${changes.join(', ') || 'unchanged'}.`
    if (changed) this.#previews.set(previewId, { input: structuredClone(input), expires: this.now() + ttl, reason })
    return { revision: view.state.revision, previewId, mode: input.mode, nextMode: next.contextMode, changedGroups, overrideChanges, changed, models }
  }

  async #commit(input, signal) {
    const view = await this.#read(signal)
    check(view.state.writable, 'readonly', 'DSH Settings is read-only.')
    const { next, changed } = this.#build(view, input)
    check(changed, 'conflict', stale)
    const { backup, current, form } = view
    const record = backup ?? {
      version: 1, createdAt: new Date(this.now()).toISOString(), baseline: snapshot(form.context), reset: form.reset, expected: current,
    }
    const pending = digest(snapshot(next))
    const ops = operations(form, next, input.mode === 'restore' ? record.reset : [])
    check(ops.length, 'conflict', stale)
    signal?.throwIfAborted()
    await this.store.save({ ...record, pending })
    try {
      signal?.throwIfAborted()
      await this.settings.mutate(ns, ops, form.revision)
    } catch (error) {
      // Only discard the intent when a refused write is known not to have
      // committed. An unknown write outcome must retain a recovery path.
      if (error?.code === 'SETTINGS_CONFLICT' || digest(snapshot(descriptor(this.settings).context)) === current) {
        await this.store.save(backup)
      }
      if (error?.code === 'SETTINGS_CONFLICT') throw new ContextError('conflict', stale)
      throw new ContextError('readonly', 'DSH could not save the settings. Reload and check any higher-priority overrides.')
    }
    // A second writer can change DSH while the journal is being finalized.
    // Validate the final read as well as the first read after Settings.mutate.
    const message = 'The write was sent to DSH, but the saved context could not be verified. Reload and check the live settings and backup before retrying.'
    try {
      check(digest(snapshot(descriptor(this.settings).context)) === pending, 'verification', message)
      const cleared = pending === digest(snapshot(record.baseline))
      await this.store.save(cleared ? null : { ...record, expected: pending })
      const final = await this.#read(signal)
      const expectedRows = rowsFor(view.catalog, { ...form.context, ...next })
      check(final.current === pending && digest(final.state.models) === digest(expectedRows)
        && !final.state.backup?.conflict && (cleared ? final.backup === null : final.backup?.expected === pending),
      'verification', message)
      return final.state
    } catch {
      throw new ContextError('verification', message)
    }
  }

  async run(action, payload, { signal, approve } = {}) {
    try {
      signal?.throwIfAborted()
      if (action === 'getState') {
        only(payload, [])
        return (await this.#read(signal)).state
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
      return await this.store.exclusive(() => this.#commit(preview.input, signal))
    } catch (error) {
      if (error instanceof ContextError) throw error
      throw new ContextError('internal', action === 'apply'
        ? 'Context write or verification failed. Reload and check the live settings and backup before retrying.'
        : 'Could not read Codex settings, catalog or backup. Check local access and refresh the subscription catalog.')
    }
  }
}

import { check, isRecord, plan, readContext, rowsFor } from './policy.js'
import { digest, fields, snapshot } from './backup.js'

const ns = 'codex-subscription'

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

export async function readCodex(settings, load, signal) {
  const form = descriptor(settings)
  const catalog = await load(signal)
  return {
    ns, form, catalog, revision: form.revision, writable: true,
    mode: form.context.contextMode, source: 'cache', models: rowsFor(catalog, form.context),
    snapshot: snapshot(form.context), reset: form.reset,
    fingerprint: [form.context.fallback, [...form.context.disabled], catalog],
  }
}

export function planCodex(view, input, backup) {
  const { form, catalog } = view
  const restoring = input.mode === 'restore'
  if (restoring && backup) {
    const base = { contextMode: form.base?.contextMode ?? 'standard', customContextModels: form.base?.customContextModels ?? {} }
    for (const key of backup.reset) {
      check(digest(snapshot(base)[key]) === digest(snapshot(backup.baseline)[key]), 'conflict',
        'Inherited context settings changed after the backup. Review the subscription settings first.')
    }
  }
  const { models, changed, next } = plan(catalog, form.context, input, backup?.baseline)
  const old = form.context.customContextModels
  const groups = new Set([...Object.keys(old), ...Object.keys(next.customContextModels)])
  const overrideChanges = [...groups].filter(key => old[key] !== next.customContextModels[key]).map(group => ({
    group, before: Object.hasOwn(old, group) ? old[group] : null,
    after: Object.hasOwn(next.customContextModels, group) ? next.customContextModels[group] : null,
  }))
  return {
    models, changed, overrideChanges, nextMode: next.contextMode, snapshot: snapshot(next),
    expectedRows: rowsFor(catalog, { ...form.context, ...next }),
    ops: operations(form, next, restoring ? backup.reset : []),
  }
}

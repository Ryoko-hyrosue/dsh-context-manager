import { check, estimateBudget, isRecord, only, positive } from './policy.js'
import { planNative, readNative, validNativeId } from './native.js'

const columns = [['contextWindow', 'contextOverride'], ['maxTokens', 'outputOverride']]
const invalid = 'Select one configured, editable model per override.'
const unknown = 'No local catalog limit is known. Enter a verified context window instead of using Max.'

// Persist only model identifiers, explicitly configured capacities and enough
// structural information to remove containers added by this plugin on restore.
function snapshot(view, { layout, models } = view) {
  return {
    provider: view.provider, guard: view.guard, layout,
    values: models.map(row => [row.id, row.contextOverride, row.outputOverride]),
  }
}

export function validBaseline(value, provider) {
  if (!isRecord(value) || Object.keys(value).length !== 4 || value.provider !== provider
    || typeof value.guard !== 'string' || !/^[a-f0-9]{64}$/.test(value.guard)
    || !Array.isArray(value.values) || !isRecord(value.layout)) return false
  const ids = new Set()
  for (const row of value.values) {
    if (!Array.isArray(row) || row.length !== 3 || !validNativeId(row[0]) || ids.has(row[0])
      || !row.slice(1).every(n => n === null || positive(n))) return false
    ids.add(row[0])
  }
  const layout = value.layout
  return layout.list === true ? Object.keys(layout).length === 1
    : layout.list === false && Object.keys(layout).length === 3 && typeof layout.map === 'boolean'
      && Array.isArray(layout.ids) && layout.ids.every(id => ids.has(id)) && new Set(layout.ids).size === layout.ids.length
}

function describe(model) {
  const { id, name, raw, maxRaw, maxTokens, maxOutput } = model
  const compression = Math.floor(raw * 0.8)
  return {
    id, name, group: id, fixed: false, disabled: false, locked: Boolean(model.locked), reason: model.locked ? 'readonly' : null,
    raw, effective: raw, percent: 100, maxRaw, maxEffective: maxRaw, minEffective: 1,
    maxTokens, maxOutput: maxOutput ?? null, canEditMaxTokens: !model.locked,
    compression, margin: raw - compression, budget: estimateBudget(raw, maxTokens),
  }
}

export async function nativeView(ctx, entry, signal) {
  const native = await readNative(ctx, entry, signal)
  check(native.models.length, 'empty', 'Configure models for this provider in Settings → Models.')
  return {
    native, ns: native.ns, revision: native.revision, writable: native.writable,
    mode: 'native', source: 'native', models: native.models.map(describe), snapshot: snapshot(native),
    fingerprint: [native.defaultContext, native.defaultOutput],
  }
}

function validateTarget({ mode, tokens, maxTokens }) {
  check(mode === 'custom' ? positive(tokens) : (mode === 'maximum' || mode === 'output') && tokens === undefined,
    'invalid', 'Use an integer context window for custom, or omit it for maximum or output.')
  check(positive(maxTokens) || (mode !== 'output' && maxTokens === undefined), 'invalid', 'Specify a positive integer output limit.')
}

function selectTargets(models, input) {
  only(input, ['revision', 'mode', 'model', 'tokens', 'maxTokens', 'overrides'])
  const { mode, model, tokens, maxTokens, overrides } = input
  const targets = new Map()
  const byId = new Map(models.map(row => [row.id, row]))
  const select = target => {
    validateTarget(target)
    const row = byId.get(target.model)
    check(row && !row.locked, 'invalid', invalid)
    check(target.mode !== 'maximum' || positive(row.maxRaw), 'unknownLimit', unknown)
    targets.set(row.id, target)
  }
  if (mode === 'selected') {
    check(model === undefined && tokens === undefined && maxTokens === undefined && overrides?.length, 'invalid', invalid)
  } else if (model !== undefined) {
    check(overrides === undefined, 'invalid', invalid)
    select(input)
  } else {
    validateTarget(input)
    for (const row of models) {
      if (row.locked || (mode === 'maximum' && !positive(row.maxRaw))) continue
      targets.set(row.id, input)
    }
  }
  if (overrides !== undefined) {
    check(Array.isArray(overrides) && overrides.length <= models.length, 'invalid', invalid)
    const seen = new Set()
    for (const item of overrides) {
      only(item, ['model', 'mode', 'tokens', 'maxTokens'])
      check(!seen.has(item.model), 'invalid', invalid)
      select(item)
      seen.add(item.model)
    }
  }
  if (mode === 'maximum') check(targets.size, 'unknownLimit', unknown)
  check(targets.size, 'invalid', invalid)
  return targets
}

export function planCapacities(view, input, backup) {
  const { native } = view
  const restoring = input.mode === 'restore'
  const baseline = backup?.baseline
  if (restoring) {
    only(input, ['revision', 'mode'])
    check(baseline, 'unavailable', 'No backup is available for this provider.')
    check(native.guard === baseline.guard && native.models.length === baseline.values.length,
      'conflict', 'The model directory changed after the backup.')
  }
  const targets = restoring ? new Map() : selectTargets(native.models, input)
  const overrideChanges = []
  for (const [i, model] of native.models.entries()) {
    const group = model.id
    const target = targets.get(group)
    if (!target && !restoring) continue
    if (restoring) check(baseline.values[i][0] === group, 'conflict', 'The model order changed after the backup.')
    // Max follows the catalog: do not pin an inherited window that already
    // equals the ceiling. Custom is an explicit request to store a value.
    const window = target?.mode === 'maximum' && model.raw !== model.maxRaw ? model.maxRaw
      : target?.mode === 'custom' ? Math.min(target.tokens, model.maxRaw ?? Infinity) : undefined
    if (target?.maxTokens !== undefined && positive(model.maxOutput)) {
      check(target.maxTokens <= model.maxOutput, 'invalid', 'The requested output exceeds the installed model catalog limit.')
    }
    const values = restoring ? baseline.values[i].slice(1) : [window, target.maxTokens]
    for (const [j, [field, prop]] of columns.entries()) {
      const before = model[prop], after = values[j]
      if (after !== undefined && before !== after) overrideChanges.push({ group, field, before, after })
    }
  }
  const projected = planNative(native, overrideChanges, restoring ? baseline.layout : undefined)
  const expectedRows = projected.models.map(describe)
  const models = expectedRows.map((row, index) => {
    const old = view.models[index], target = targets.get(row.id)
    const changed = row.raw !== old.raw || row.maxTokens !== old.maxTokens
    check(!changed || restoring || target, 'conflict', 'A model outside the selection would change.')
    return { ...row, changed, targeted: restoring ? changed : Boolean(target),
      clamped: target?.mode === 'custom' && row.effective !== target.tokens }
  })
  return {
    models, expectedRows, overrideChanges, nextMode: 'native', changed: projected.ops.length > 0,
    snapshot: snapshot(native, projected), ops: projected.ops,
  }
}

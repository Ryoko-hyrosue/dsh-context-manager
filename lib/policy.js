// Only contextMode and customContextModels are writable. The legacy per-model
// fields are still read by Codex 3.2.30 when an override is absent.
const legacy = new Map([
  ['gpt-5.4', 'customContextGpt54'], ['gpt-5.4-mini', 'customContextGpt54Mini'],
  ['gpt-5.5', 'customContextGpt55'], ['gpt-5.6', 'customContextGpt56'],
  ['gpt-6-astra', 'customContextGpt6Astra'],
])
export const MAX_RAW = 16_000_000
export const SPARK = 'gpt-5.3-codex-spark'
export const groupOf = id => id.startsWith('gpt-5.6-') ? 'gpt-5.6' : id
export const isRecord = v => v !== null && typeof v === 'object' && !Array.isArray(v)
export const positive = n => Number.isSafeInteger(n) && n > 0
export const validKey = k => typeof k === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,95}$/.test(k)
  && !['__proto__', 'prototype', 'constructor'].includes(k)
export class ContextError extends Error {
  constructor(code, message) { super(message); this.code = code }
}
export function check(condition, code, message) {
  if (!condition) throw new ContextError(code, message)
}
export function only(input, fields) {
  check(isRecord(input) && Object.keys(input).every(key => fields.includes(key)), 'invalid', 'Unexpected request fields.')
}

export function validSettings(value) {
  return isRecord(value) && ['standard', 'extended', 'custom'].includes(value.contextMode)
    && isRecord(value.customContextModels) && Object.keys(value.customContextModels).length <= 64
    && Object.entries(value.customContextModels).every(([key, n]) => validKey(key) && positive(n) && n <= MAX_RAW)
}

export function readContext(value) {
  check(validSettings(value) && Array.isArray(value.disabledModels) && value.disabledModels.every(validKey),
    'unavailable', 'Unsupported Codex settings. Check the subscription version and model overrides (maximum 64).')
  const fallback = {}
  for (const [group, field] of legacy) {
    const raw = value[field] ?? 272_000
    check(positive(raw) && raw <= MAX_RAW, 'unavailable', 'Invalid legacy Codex model window.')
    fallback[group] = raw
  }
  return {
    contextMode: value.contextMode, customContextModels: { ...value.customContextModels },
    disabled: new Set(value.disabledModels), fallback,
  }
}

const effective = (raw, percent) => Math.floor(raw * percent / 100)
const clamp = (raw, max) => Math.min(max, Math.max(128_000, raw))
function currentRaw(model, context) {
  const { id, standard, maximum, group } = model
  if (id === SPARK || context.contextMode === 'standard') return standard
  if (context.contextMode === 'extended') return maximum
  const map = context.customContextModels
  const raw = Object.hasOwn(map, group) ? map[group] : legacy.has(group) ? context.fallback[group] : standard
  return clamp(raw, maximum)
}

// Basic compaction's factory defaults, not an observation of a live request.
// The configured output default can be superseded by a request-specific cap.
export function estimateBudget(window, maxTokens) {
  const output = maxTokens ?? 0
  const available = window - output
  const threshold = Math.max(0, Math.floor(Math.min(window * 0.8, available - 65_536)))
  const retained = Math.max(0, Math.floor(available * 0.16))
  return { estimated: true, output, threshold, retained, safe: threshold > retained }
}

export function rowsFor(catalog, context) {
  const locked = new Set([...context.disabled].map(groupOf))
  return catalog.map(model => {
    const { id, name, group, percent, maxRaw } = model
    const raw = currentRaw(model, context)
    const window = effective(raw, percent)
    const compression = Math.floor(window * 0.8)
    return {
      id, name, group, fixed: id === SPARK, disabled: context.disabled.has(id), locked: id === SPARK || locked.has(group),
      reason: id === SPARK ? 'fixed' : context.disabled.has(id) ? 'disabled' : locked.has(group) ? 'shared-disabled' : null,
      raw, effective: window, percent, maxRaw, maxEffective: effective(maxRaw, percent),
      minEffective: effective(id === SPARK ? maxRaw : clamp(0, maxRaw), percent),
      compression, margin: window - compression, budget: estimateBudget(window),
      maxTokens: null, canEditMaxTokens: false, maxOutput: null,
    }
  })
}

function validateTarget({ mode, tokens }) {
  check(mode === 'custom' ? positive(tokens) : mode === 'maximum' && tokens === undefined,
    'invalid', 'Use maximum without tokens or custom with a positive integer token count.')
}

function targetsFor(rows, input) {
  const { mode, model, overrides, tokens } = input
  const targets = new Map()
  const select = request => {
    validateTarget(request)
    const row = rows.find(row => row.id === request.model)
    check(row && !row.locked, 'invalid', 'Choose a listed, enabled, adjustable model group.')
    return row
  }
  if (mode === 'selected') {
    check(model === undefined && tokens === undefined && overrides?.length, 'invalid', 'Provide selected group overrides only.')
  } else if (model !== undefined) {
    check(overrides === undefined, 'invalid', 'Do not combine a single model with overrides.')
    const row = select(input)
    targets.set(row.group, { row, mode, tokens })
  } else {
    validateTarget(input)
    // In a global custom request, use the most restrictive ratio to avoid
    // exceeding the requested effective window in a shared group.
    for (const row of rows) {
      if (row.locked) continue
      if ((targets.get(row.group)?.row.percent ?? 0) < row.percent) targets.set(row.group, { row, mode, tokens })
    }
  }
  if (overrides !== undefined) {
    check(Array.isArray(overrides) && overrides.length <= 64, 'invalid', 'Expected up to 64 model overrides.')
    const seen = new Set()
    for (const entry of overrides) {
      only(entry, ['mode', 'model', 'tokens'])
      const row = select(entry)
      check(!seen.has(row.group), 'invalid', 'Specify each shared model group once.')
      seen.add(row.group)
      targets.set(row.group, { ...entry, row })
    }
  }
  check(targets.size, 'invalid', 'No adjustable models are available.')
  return targets
}

export function plan(catalog, context, input, baseline) {
  const before = rowsFor(catalog, context)
  let next, targets = new Map()
  if (input.mode === 'restore') {
    only(input, ['mode', 'revision'])
    check(baseline, 'unavailable', 'No active Context Manager backup is available.')
    next = { ...context, contextMode: baseline.contextMode, customContextModels: { ...baseline.customContextModels } }
    const keys = new Set([...Object.keys(context.customContextModels), ...Object.keys(next.customContextModels)])
    for (const key of keys) {
      if (context.customContextModels[key] === next.customContextModels[key]) continue
      check(before.some(row => row.group === key && !row.locked), 'conflict',
        'A previously edited group is now missing or locked. Check the subscription catalog and disabled models before restoring.')
    }
  } else {
    only(input, ['mode', 'model', 'tokens', 'overrides', 'revision'])
    targets = targetsFor(before, input)
    const map = { ...context.customContextModels }
    next = { ...context, contextMode: 'custom', customContextModels: map }
    for (const [key, { row, mode, tokens }] of targets) {
      const raw = mode === 'maximum' || tokens >= row.maxEffective ? row.maxRaw : clamp(Math.ceil(tokens * 100 / row.percent), row.maxRaw)
      map[key] = raw
    }
    // Switching the subscription's single mode can activate old overrides.
    // Pin unselected enabled models only when their actual window would move.
    for (const [index, row] of before.entries()) {
      if (row.locked || targets.has(row.group)) continue
      if (currentRaw(catalog[index], next) !== row.raw) map[row.group] = clamp(row.raw, row.maxRaw)
    }
    check(validSettings(next), 'invalid', 'Codex supports at most 64 overrides. No existing keys will be dropped.')
  }
  const models = rowsFor(catalog, next).map((row, i) => {
    const target = targets.get(row.group)
    const changed = row.raw !== before[i].raw
    if (input.mode !== 'restore' && !target && !row.disabled) {
      check(!changed, 'conflict', 'Switching modes would change an unselected or locked group. Review its settings first.')
    }
    return { ...row, changed, targeted: input.mode === 'restore' ? changed : Boolean(target),
      clamped: target?.mode === 'custom' && row.effective !== target.tokens }
  })
  const changed = context.contextMode !== next.contextMode || models.some(row => row.changed)
    || Object.keys(next.customContextModels).length !== Object.keys(context.customContextModels).length
    || Object.entries(next.customContextModels).some(([key, raw]) => raw !== context.customContextModels[key])
  return { models, changed, next: { contextMode: next.contextMode, customContextModels: next.customContextModels } }
}

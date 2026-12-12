import test from 'node:test'
import assert from 'node:assert/strict'
import { matchCatalog } from '../lib/catalog.js'
import { groupOf, plan, readContext, rowsFor } from '../lib/policy.js'
import { active, fixtureCache, rawModels } from './fixtures.js'

function catalog(entry = fixtureCache(), directory = active, now = Date.now()) {
  return matchCatalog(entry, `${entry.accountKey}.json`, directory, now)
}
const context = (settings = {}) => readContext({ contextMode: 'standard', customContextModels: {}, disabledModels: ['disabled-model'], ...settings })
const astra = 'gpt-6.3-astra'
const spark = 'gpt-5.3-codex-spark'
const get = (rows, id) => rows.find(row => row.id === id)
const invalid = { code: 'invalid' }

test('real raw limits are independent of the current effective window and legacy caps', () => {
  const rows = rowsFor(catalog(), context())
  assert.equal(rows.length, 6)
  assert.equal(get(rows, astra).effective, 250_240)
  assert.equal(get(rows, astra).maxEffective, 920_000)
  assert.equal(get(rows, astra).compression, 200_192)
  assert.equal(get(rows, astra).margin, 50_048)
  assert.equal(get(rows, 'gpt-5.5').percent, 95)
  assert.equal(get(rows, spark).effective, 121_600)
  assert.equal(get(rows, spark).reason, 'fixed')
  assert.equal(get(rows, 'disabled-model').reason, 'disabled')
  assert.equal(get(rows, 'private-model'), undefined)
  assert.equal(groupOf('gpt-5.60'), 'gpt-5.60')
})

test('invalid percentages fall back to 95; missing maximum uses the mounted group limit, not an inferred ratio', () => {
  for (const percent of [0, 101, null, -1, 90.5, '99']) {
    const entry = fixtureCache(structuredClone(rawModels))
    entry.rawCatalog.models[0].effective_context_window_percent = percent
    delete entry.rawCatalog.models[0].max_context_window
    const model = catalog(entry)[0]
    assert.equal(model.percent, 95)
    assert.equal(model.maxRaw, 1_000_000)
  }
})

test('catalog rejects stale, future, mismatched and unverifiable metadata', () => {
  const entry = fixtureCache()
  assert.equal(catalog(entry, active, entry.savedAt + 86_400_001), undefined)
  assert.equal(catalog(entry, active, entry.savedAt - 1), undefined)
  assert.equal(catalog({ ...entry, schemaVersion: 2 }), undefined)
  assert.equal(catalog(fixtureCache(rawModels.slice(1))), undefined)
  assert.equal(catalog(fixtureCache([{ ...rawModels[0], max_context_window: 800_000 }, ...rawModels.slice(1)])), undefined)
  assert.equal(catalog(fixtureCache([{ ...rawModels[0], max_context_window: 1_200_000 }, ...rawModels.slice(1)])), undefined)
  assert.equal(matchCatalog(entry, 'wrong.json', active, Date.now()), undefined)
})

test('effective integer targets round-trip with a ceiling inverse and clamp at both ends', () => {
  for (const percent of [1, 73, 95, 100]) {
    const rows = catalog()
    rows[0].percent = percent
    for (const tokens of [1, 1280, 121_599, 121_600, 222_223, 500_001, 950_000, Number.MAX_SAFE_INTEGER]) {
      const result = plan(rows, context(), { mode: 'custom', model: astra, tokens })
      const row = get(result.models, astra)
      assert.equal(row.effective, Math.min(row.maxEffective, Math.max(tokens, row.minEffective)))
      assert.equal(row.clamped, tokens !== row.effective)
      assert.ok(row.raw >= 128_000 && row.raw <= row.maxRaw)
      assert.equal(row.effective, Math.floor(row.raw * percent / 100))
    }
  }
})

test('a global target plus overrides respects group minima, disabled, hidden and fixed keys', () => {
  const preserved = { 'disabled-model': 444_444, 'private-model': 197_654, [spark]: 99_999, 'not-listed': 333_333 }
  const result = plan(catalog(), context({ customContextModels: preserved }), {
    mode: 'custom', tokens: 200_000,
    overrides: [{ model: 'gpt-5.6-luna', mode: 'maximum' }, { model: astra, mode: 'custom', tokens: 456_789 }],
  })
  const map = result.next.customContextModels
  for (const [key, value] of Object.entries(preserved)) assert.equal(map[key], value)
  assert.equal(map['gpt-5.6'], 872_000)
  assert.equal(map['gpt-5.6-luna'], undefined)
  assert.equal(get(result.models, 'gpt-5.6-astra').effective, 828_400)
  assert.equal(get(result.models, 'gpt-5.6-luna').targeted, true)
  assert.equal(get(result.models, astra).effective, 456_789)
  assert.equal(get(result.models, spark).targeted, false)
  assert.equal(get(result.models, 'disabled-model').targeted, false)
})

test('mixed percentages in a shared group use one raw override and report both outcomes', () => {
  const models = catalog()
  get(models, 'gpt-5.6-luna').percent = 90
  const result = plan(models, context(), { mode: 'custom', tokens: 500_000 })
  assert.equal(get(result.models, 'gpt-5.6-astra').effective, 500_000)
  assert.equal(get(result.models, 'gpt-5.6-luna').clamped, true)
  assert.equal(get(result.models, 'gpt-5.6-luna').raw, get(result.models, 'gpt-5.6-astra').raw)
})

test('a disabled group member locks the group; no individual variant key is created', () => {
  const ctx = context({ disabledModels: ['gpt-5.6-astra'] })
  const result = plan(catalog(), ctx, { mode: 'maximum' })
  assert.equal(result.next.customContextModels['gpt-5.6'], undefined)
  assert.equal(get(result.models, 'gpt-5.6-luna').reason, 'shared-disabled')
  assert.throws(() => plan(catalog(), ctx, { mode: 'maximum', model: 'gpt-5.6-luna' }), invalid)
})

test('a single change preserves other effective windows when switching modes', () => {
  const ctx = context({ customContextModels: { 'gpt-5.5': 200_000 }, customContextGpt56: 500_000 })
  const result = plan(catalog(), ctx, { mode: 'selected', overrides: [{ model: astra, mode: 'maximum' }] })
  assert.equal(result.next.customContextModels['gpt-5.5'], 272_000)
  assert.equal(result.next.customContextModels['gpt-5.6'], 272_000)
  assert.deepEqual(result.models.filter(row => row.changed).map(row => row.id), [astra])
  const extended = context({ contextMode: 'extended' })
  assert.throws(() => plan(catalog(), extended, { mode: 'maximum', model: astra }), { code: 'conflict' })
})

test('hidden Reserve stays in the active catalog and is pinned when switching modes', () => {
  const entry = fixtureCache([...rawModels, { ...rawModels[0], slug: 'gpt-reserve', visibility: 'hide' }])
  const directory = structuredClone(active)
  directory.availableModels.push({ id: 'gpt-reserve', name: 'GPT-Reserve (Experimental)' })
  directory.contextModels.push({ key: 'gpt-reserve', maximum: 1_000_000, default: 272_000 })
  const rows = catalog(entry, directory)
  const result = plan(rows, context({ contextMode: 'extended' }), { mode: 'maximum', model: 'gpt-5.6-luna' })
  assert.equal(result.next.customContextModels['gpt-reserve'], 1_000_000)
  assert.equal(get(result.models, 'gpt-reserve').changed, false)
  assert.equal(get(result.models, 'disabled-model').changed, true)
  assert.equal(get(result.models, 'disabled-model').targeted, false)
  assert.equal(result.next.customContextModels['disabled-model'], undefined)
})

test('missing 5.6 member maximum never falls back to a smaller shared editing cap', () => {
  const models = structuredClone(rawModels)
  delete models[2].max_context_window
  models[3].max_context_window = 400_000
  const directory = structuredClone(active)
  directory.contextModels[2].maximum = 400_000
  const rows = catalog(fixtureCache(models), directory)
  const ctx = context({ contextMode: 'extended' })
  assert.equal(get(rowsFor(rows, ctx), 'gpt-5.6-luna').raw, 872_000)
  assert.throws(() => plan(rows, ctx, { model: astra, mode: 'maximum' }), { code: 'conflict' })
})

test('mounted default rejects stale caches with the same IDs and maximum', () => {
  const directory = structuredClone(active)
  directory.contextModels[0].default = 256_000
  const models = structuredClone(rawModels)
  models[0].context_window = 180_000
  assert.equal(catalog(fixtureCache(models), directory), undefined)
  models[0].context_window = 256_000
  assert.ok(catalog(fixtureCache(models), directory))
})

test('invalid requests never silently become global writes', () => {
  const ctx = context()
  for (const input of [
    { mode: 'custom', tokens: 0 }, { mode: 'custom', tokens: -1 }, { mode: 'custom', tokens: 0.25 },
    { mode: 'custom', tokens: '1024' }, { mode: 'custom', tokens: Infinity }, { mode: 'maximum', tokens: 1 },
    { mode: 'maximum', model: spark }, { mode: 'maximum', model: 'private-model' }, { mode: 'maximum', model: null },
    { mode: 'maximum', model: 'disabled-model' }, { mode: 'maximum', model: 'constructor' },
    { mode: 'selected' }, { mode: 'selected', overrides: [] }, { mode: 'maximum', model: astra, overrides: [] },
    { mode: 'maximum', overrides: ['gpt-5.6-luna', 'gpt-5.6-astra'].map(model => ({ mode: 'maximum', model })) },
    { mode: 'maximum', overrides: [{}] }, { mode: 'maximum', arbitrary: true }, { mode: 'restore', tokens: 1 },
  ]) assert.throws(() => plan(catalog(), ctx, input), invalid)
})

test('rejects overflow instead of truncating existing overrides or accepting unsafe keys', () => {
  const customContextModels = Object.fromEntries(Array.from({ length: 64 }, (_, i) => [`other-${i}`, 200_000]))
  assert.throws(() => plan(catalog(), context({ customContextModels }), { mode: 'maximum' }), invalid)
  assert.throws(() => context({ customContextModels: { ...customContextModels, extra: 1 } }), { code: 'unavailable' })
  assert.throws(() => context({ customContextModels: { constructor: 1 } }), { code: 'unavailable' })
})

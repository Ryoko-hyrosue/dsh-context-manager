import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fixture, fixtureCache } from './fixtures.js'
import { estimateBudget } from '../lib/policy.js'

const ns = 'llm-pi-ai'
const codex = 'openai-codex'
const confirmed = p => ({ previewId: p.previewId, confirm: true })
const installed = [
  { id: 'a', name: 'Alpha', contextWindow: 300_000, maxTokens: 32_000 },
  { id: 'b', name: 'Beta', contextWindow: 400_000, maxTokens: 64_000 },
]
const entry = (provider, declared) => ({ provider, displayName: provider, declared, settingsNs: ns, settingsPath: ['providers', provider] })
const get = (f, providerId) => f.call('getState', { providerId })
const preview = async (f, providerId, args) => f.call('preview', { providerId, revision: (await get(f, providerId)).revision, ...args })
const submit = async (f, providerId, args) => f.call('apply', confirmed(await preview(f, providerId, args)))

async function setup(t, { withCodex = false, providers, deepseek } = {}) {
  const f = await fixture(t)
  const describe = f.settings.describe.bind(f.settings)
  const mutate = f.settings.mutate.bind(f.settings)
  f.profiles = providers ?? {
    local: { api: 'openai-completions', apiKeyEnv: 'PRIVATE_REF', headers: { other: 'PRIVATE_HEADER' },
      defaultContextWindow: 256_000, defaultMaxTokens: 128_000,
      models: [{ id: 'alpha', name: 'My model', input: ['text'], compat: { keep: true } }, { id: 'tiny', contextWindow: 12_000 }] },
    other: { models: [{ id: 'alpha', contextWindow: 500_000, maxTokens: 8_000 }] },
    installed: {},
  }
  f.entries = [...Object.keys(f.profiles).map(id => entry(id, id !== 'installed')), entry('dormant', false)]
  f.active = Object.keys(f.profiles).map(id => ({ id, name: id }))
  f.active.push({ id: 'deepseek-account', name: 'DeepSeek Account' })
  if (deepseek) {
    f.entries.push({ provider: 'deepseek-official', displayName: 'DeepSeek', settingsNs: 'llm-deepseek', settingsPath: [] })
    f.active.push({ id: 'deepseek-official', name: 'DeepSeek' })
  }
  f.discoveries = []
  f.ctx.llm = {
    listProviders: () => f.active,
    listConfigurableProviders: () => f.entries,
    listModels() { assert.fail('Model listing may resolve credentials') },
    discoverModels(settingsNs, request) {
      f.discoveries.push(request)
      assert.equal(settingsNs, ns)
      assert.deepEqual(request, { provider: 'installed' })
      return installed
    },
  }
  const rev = { [ns]: 0, 'llm-deepseek': 0 }
  f.settings.describe = options => {
    assert.deepEqual(options, { redactSecrets: true })
    const user = { providers: f.profiles }
    return [
      ...(withCodex ? describe(options) : []),
      { ns, revision: rev[ns], user, value: user, base: {} },
      ...(deepseek ? [{ ns: 'llm-deepseek', revision: rev['llm-deepseek'], user: deepseek, value: deepseek, base: {} }] : []),
    ]
  }
  f.settings.mutate = async (key, ops, expected) => {
    if (key === 'codex-subscription') return mutate(key, ops, expected)
    assert.equal(rev[key], expected)
    rev[key]++
    f.mutations.push(ops)
    for (const { op, path, value } of ops) {
      let node = key === ns ? { providers: f.profiles } : deepseek
      for (const segment of path.slice(0, -1)) node = node[segment] ??= {}
      if (op === 'unset') delete node[path.at(-1)]
      else {
        assert.ok(['contextWindow', 'maxTokens'].includes(path.at(-1)))
        assert.ok(Number.isSafeInteger(value))
        node[path.at(-1)] = value
      }
    }
  }
  f.restart()
  return f
}

test('without Codex, configured providers are isolated from dormant and unsupported routes', async t => {
  const f = await setup(t)
  const state = await f.call('getState')
  assert.equal(state.providerId, 'local')
  assert.equal(state.mode, 'native')
  assert.equal(state.models[0].raw, 256_000)
  assert.equal(state.models[0].maxEffective, null)
  assert.equal(state.models[0].maxTokens, null)
  assert.equal(state.models[0].budget.output, 0)
  assert.equal(state.models[1].budget.safe, false)
  assert.deepEqual(state.providers.map(p => p.id), ['local', 'other', 'installed', 'deepseek-account'])
  assert.equal((await get(f, 'deepseek-account')).writable, false)
  assert.equal((await f.rpc('getState', { providerId: 'dormant' })).error.code, 'unavailable')
  assert.equal((await f.rpc('preview', { revision: state.revision, mode: 'maximum' })).error.code, 'unavailable')
  assert.equal(f.requests.length + f.discoveries.length + f.mutations.length, 0)
  assert.doesNotMatch(JSON.stringify(state), /PRIVATE|apiKeyEnv|headers|defaultMaxTokens|compat/)
})

test('hand-declared route IDs retain Unicode and spaces as one path segment; unsafe IDs stay hidden', async t => {
  const valid = ['Local Gateway', '\u672c\u5730\u7f51\u5173']
  const rejected = ['__proto__', 'prototype', 'constructor', 'https://example.invalid', 'bad\nname', 'bearer-secret', 'sk-private']
  const providers = Object.fromEntries([...valid, ...rejected].map(id => [id, { models: [{ id: 'shared', contextWindow: 200_000 }] }]))
  const f = await setup(t, { providers })
  const state = await f.call('getState')
  assert.deepEqual(state.providers.map(row => row.id), [...valid, 'deepseek-account'])
  for (const id of valid) {
    const changed = await submit(f, id, { mode: 'custom', model: 'shared', tokens: 160_000 })
    assert.equal(changed.providerId, id)
    assert.deepEqual(f.mutations.at(-1)[0].path, ['providers', id, 'models', '0', 'contextWindow'])
    await submit(f, id, { mode: 'restore' })
    assert.equal(providers[id].models[0].contextWindow, 200_000)
  }
  assert.equal(f.discoveries.length, 0)
})

test('empty profiles and unavailable Codex still allow the operator to see available choices', async t => {
  const f = await setup(t, { withCodex: true })
  await f.cache({ ...fixtureCache(), savedAt: 1 })
  const state = await f.call('getState')
  assert.equal(state.providerId, 'local')
  assert.equal(state.providers.find(p => p.id === codex).reason, 'catalog')
  assert.equal((await get(f, codex)).writable, false)
  const empty = await setup(t, { providers: {} })
  empty.active.length = 0
  assert.equal((await empty.call('getState')).providerId, null)
})

test('automatic selection isolates optional transport and journal failures without permitting unsafe writes', async t => {
  const f = await setup(t, { withCodex: true })
  const original = f.ctx.connection.createSharedFetchHandler
  f.ctx.connection.createSharedFetchHandler = () => { throw Object.assign(new Error('PRIVATE_LOCATION'), { code: 'EACCES' }) }
  const fallback = await f.call('getState')
  assert.equal(fallback.providerId, 'local')
  assert.equal(fallback.providers.find(p => p.id === codex).available, false)
  const explicit = await f.rpc('getState', { providerId: codex })
  assert.equal(explicit.error.code, 'internal')
  assert.doesNotMatch(JSON.stringify({ fallback, explicit }), /PRIVATE_LOCATION/)
  assert.equal((await f.rpc('preview', { providerId: codex, revision: '', mode: 'maximum' })).error.code, 'internal')
  assert.equal(f.mutations.length, 0)
  f.ctx.connection.createSharedFetchHandler = original
  await submit(f, codex, { mode: 'maximum' })
  const directory = join(f.home, 'state', 'dsh-context-manager')
  const [file] = await readdir(directory)
  await writeFile(join(directory, file), '{}')
  assert.equal((await f.call('getState')).providerId, 'local')
  assert.equal((await f.rpc('getState', { providerId: codex })).error.code, 'conflict')
  assert.equal((await f.rpc('preview', { providerId: codex, revision: '', mode: 'restore' })).error.code, 'conflict')
  assert.equal(f.mutations.length, 1)
})

test('a removed or disabled provider cannot receive an earlier preview', async t => {
  const f = await setup(t)
  const p = await preview(f, 'local', { mode: 'custom', tokens: 140_000 })
  f.active = f.active.filter(route => route.id !== 'local')
  assert.equal((await f.rpc('apply', confirmed(p))).error.code, 'conflict')
  assert.equal(f.mutations.length, 0)
})

test('native changes target only named capacity leaves; Agent approval, backup and restore preserve other settings', async t => {
  const f = await setup(t)
  const original = structuredClone(f.profiles)
  const state = await f.execute('getState', { providerId: 'local' })
  const payload = { providerId: 'local', revision: state.revision, mode: 'selected',
    overrides: [{ model: 'alpha', mode: 'custom', tokens: 180_000, maxTokens: 10_000 }] }
  const p = await f.execute('preview', payload)
  assert.deepEqual(p.changedGroups, ['alpha'])
  assert.deepEqual(p.overrideChanges, [
    { group: 'alpha', field: 'contextWindow', before: null, after: 180_000 },
    { group: 'alpha', field: 'maxTokens', before: null, after: 10_000 },
  ])
  assert.equal(p.models[1].changed, false)
  assert.equal(f.mutations.length, 0)
  const applied = await f.execute('apply', confirmed(p))
  assert.equal(f.approvals.length, 1)
  assert.match(f.approvals[0].reason, /local.*alpha.maxTokens/)
  assert.equal(applied.backup.conflict, false)
  assert.deepEqual(f.mutations[0].map(op => op.path), [
    ['providers', 'local', 'models', '0', 'contextWindow'], ['providers', 'local', 'models', '0', 'maxTokens'],
  ])
  assert.equal(f.profiles.local.models[0].maxTokens, 10_000)
  const directory = join(f.home, 'state', 'dsh-context-manager')
  const [file] = await readdir(directory)
  const record = await readFile(join(directory, file), 'utf8')
  assert.doesNotMatch(record + JSON.stringify(p), /PRIVATE|apiKeyEnv|compat|headers|baseURL/)
  f.restart()
  const output = await submit(f, 'local', { model: 'alpha', mode: 'output', maxTokens: 15_000 })
  assert.equal(output.models[0].raw, 180_000)
  assert.equal(output.models[0].budget.output, 15_000)
  assert.equal(output.backup.createdAt, applied.backup.createdAt)
  await submit(f, 'local', { mode: 'restore' })
  assert.deepEqual(f.profiles, original)
})

test('settings revisions, previews and backups cannot cross provider boundaries', async t => {
  const f = await setup(t, { withCodex: true })
  assert.equal((await f.call('getState')).providerId, codex)
  const state = await get(f, 'local')
  assert.equal((await f.rpc('preview', { providerId: 'other', revision: state.revision, mode: 'custom', tokens: 100_000 })).error.code, 'conflict')
  const p = await preview(f, 'local', { mode: 'custom', tokens: 200_000 })
  assert.equal((await f.rpc('apply', { ...confirmed(p), providerId: 'other' })).error.code, 'invalid')
  await f.call('apply', confirmed(p))
  assert.equal((await get(f, 'other')).backup, null)
  assert.equal((await get(f, codex)).backup, null)
  const other = await submit(f, 'other', { mode: 'custom', tokens: 450_000 })
  await submit(f, codex, { mode: 'maximum' })
  f.restart()
  await submit(f, 'local', { mode: 'restore' })
  assert.deepEqual((await get(f, 'other')).backup, other.backup)
  assert.equal(f.profiles.other.models[0].contextWindow, 450_000)
  assert.equal((await get(f, codex)).mode, 'custom')
  f.profiles.other.models[0].maxTokens = 3_000
  const conflict = await get(f, 'other')
  assert.equal(conflict.backup.conflict, true)
  assert.equal((await f.rpc('preview', { providerId: 'other', revision: conflict.revision, mode: 'restore' })).error.code, 'conflict')
})

test('installed models retain the full catalog and remove only plugin-created keys on restore', async t => {
  const f = await setup(t)
  f.profiles.installed.modelOverrides = { b: { name: 'Named', contextWindow: 300_000 } }
  const original = structuredClone(f.profiles.installed)
  const result = await submit(f, 'installed', { mode: 'maximum', overrides: [{ model: 'a', mode: 'custom', tokens: 900_000, maxTokens: 8_192 }] })
  assert.equal(result.models[0].raw, 300_000)
  assert.equal(result.models[1].raw, 400_000)
  assert.equal(result.models[1].maxTokens, null)
  assert.equal(result.models[1].maxOutput, 64_000)
  assert.equal(f.profiles.installed.models, undefined)
  assert.equal(f.profiles.installed.modelOverrides.b.name, 'Named')
  await submit(f, 'installed', { mode: 'restore' })
  assert.deepEqual(f.profiles.installed, original)
  assert.ok(f.discoveries.length > 0)
})

test('bulk Max never pins a catalog already at capacity; explicit custom can still pin it', async t => {
  const f = await setup(t)
  const p = await preview(f, 'installed', { mode: 'maximum' })
  assert.equal(p.changed, false)
  assert.deepEqual(p.overrideChanges, [])
  assert.deepEqual(p.changedGroups, [])
  assert.equal((await f.rpc('apply', confirmed(p))).error.code, 'conflict')
  assert.equal(f.mutations.length, 0)
  assert.deepEqual(f.profiles.installed, {})
  const explicit = await preview(f, 'installed', { mode: 'custom', model: 'a', tokens: 300_000 })
  assert.deepEqual(explicit.overrideChanges, [{ group: 'a', field: 'contextWindow', before: null, after: 300_000 }])
})

test('mixed bulk Max leaves inherited capacities alone, including when setting only output on a full model', async t => {
  const f = await setup(t)
  f.profiles.installed.modelOverrides = { b: { contextWindow: 200_000 } }
  const p = await preview(f, 'installed', { mode: 'maximum' })
  assert.deepEqual(p.changedGroups, ['b'])
  assert.deepEqual(p.overrideChanges, [{ group: 'b', field: 'contextWindow', before: 200_000, after: 400_000 }])
  await f.call('apply', confirmed(p))
  assert.deepEqual(f.profiles.installed.modelOverrides, { b: { contextWindow: 400_000 } })
  const output = await preview(f, 'installed', { mode: 'maximum', model: 'a', maxTokens: 5_000 })
  assert.deepEqual(output.overrideChanges, [{ group: 'a', field: 'maxTokens', before: null, after: 5_000 }])
})

test('unknown Max and invalid output limits are rejected; mixed bulk Max skips unknown models', async t => {
  const f = await setup(t)
  const checkError = async (id, target, code) => {
    const response = await f.rpc('preview', { providerId: id, revision: (await get(f, id)).revision, ...target })
    assert.equal(response.error.code, code)
  }
  await checkError('local', { mode: 'maximum' }, 'unknownLimit')
  await checkError('local', { mode: 'output', maxTokens: 0 }, 'invalid')
  await checkError('other', { mode: 'custom', tokens: 100_000, maxTokens: 25_000 }, 'budget')
  await checkError('installed', { mode: 'output', model: 'a', maxTokens: 40_000 }, 'invalid')
  f.profiles.installed.models = [{ id: 'a', contextWindow: 150_000 }, { id: 'new', contextWindow: 200_000 }]
  const p = await preview(f, 'installed', { mode: 'maximum' })
  assert.deepEqual(p.changedGroups, ['a'])
  assert.equal(p.models[1].targeted, false)
  assert.equal(p.models[1].raw, 200_000)
  assert.equal(f.mutations.length, 0)
})

test('default Basic compaction boundaries apply to new values but not baseline recovery', async t => {
  assert.deepEqual(estimateBudget(78_019 + 4_096, 4_096), {
    estimated: true, output: 4_096, threshold: 12_483, retained: 12_483, safe: false,
  })
  assert.equal(estimateBudget(78_020 + 4_096, 4_096).safe, true)
  const f = await setup(t)
  await submit(f, 'local', { mode: 'custom', model: 'tiny', tokens: 82_116, maxTokens: 4_096 })
  const state = await submit(f, 'local', { mode: 'restore' })
  assert.equal(state.models[1].raw, 12_000)
  assert.equal(state.models[1].budget.safe, false)
})

test('DeepSeek Account and dynamic official catalogs are protected; explicit custom models retain route output defaults', async t => {
  const deepseek = { maxTokens: 64_000 }
  const f = await setup(t, { deepseek })
  const dynamic = await get(f, 'deepseek-official')
  assert.equal(dynamic.reason, 'readonly')
  assert.equal(dynamic.models.length, 0)
  deepseek.models = [{ id: 'custom-ds', contextWindow: 400_000 }]
  const state = await get(f, 'deepseek-official')
  assert.equal(state.models[0].maxTokens, 64_000)
  assert.equal(state.models[0].maxRaw, null)
  await submit(f, 'deepseek-official', { mode: 'output', maxTokens: 8_192 })
  assert.equal(deepseek.maxTokens, 64_000)
  assert.equal(deepseek.models[0].maxTokens, 8_192)
  await submit(f, 'deepseek-official', { mode: 'restore' })
  assert.deepEqual(deepseek.models, [{ id: 'custom-ds', contextWindow: 400_000 }])
  assert.equal(f.requests.length + f.discoveries.length, 0)
})

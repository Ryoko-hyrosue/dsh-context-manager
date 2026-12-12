import test from 'node:test'
import assert from 'node:assert/strict'
import { planNative, readNative, validNativeId } from '../lib/native.js'

const pi = (provider, declared = true) => ({
  provider, settingsNs: 'llm-pi-ai', settingsPath: ['providers', provider], declared,
})
const deepseek = { provider: 'deepseek-official', settingsNs: 'llm-deepseek', settingsPath: [] }
const installed = [
  { id: 'org/shared:free', name: 'Shared', contextWindow: 200_000, maxTokens: 32_000 },
  { id: 'other', contextWindow: 400_000, maxTokens: 16_000 },
]
const defaults = [
  { id: 'deepseek-flash', contextWindow: 1_048_576, inputModalities: ['text', 'image'] },
  { id: 'deepseek-v4-pro', contextWindow: 1_048_576 },
]
const change = (group, field, before, after) => ({ group, field, before, after })
const reverse = changes => changes.map(({ group, field, before, after }) => change(group, field, after, before))

// Only synthetic descriptors. The test double models the string-index path
// edits used here, not a profile, credentials service or live LLM adapter.
function fixture(entry, route, catalog = installed) {
  const user = entry.settingsPath.length ? { providers: { [entry.provider]: route } } : route
  const form = { ns: entry.settingsNs, revision: 3, user, value: user, base: {} }
  const calls = []
  const lower = { entry: { options: { id: entry.settingsNs } }, inherited: {} }
  const ctx = {
    configEditor: { configuration: () => [lower] },
    settings: {
      writable: true,
      describe(options) {
        assert.deepEqual(options, { redactSecrets: true })
        return [form]
      },
      mutate() { assert.fail('The adapter only plans mutations.') },
    },
    llm: {
      async discoverModels(...args) { calls.push(args); return catalog },
    },
  }
  const read = signal => readNative(ctx, entry, signal)
  const project = async plan => {
    for (const { op, path, value } of plan.ops) {
      assert.ok(path.every(part => typeof part === 'string'))
      const parent = path.slice(0, -1).reduce((node, key) => node[key] ??= {}, user)
      if (op === 'unset') {
        // DSH resets an object property to the raw inherited value at that
        // exact path (including any array index), not necessarily to absence.
        const inherited = path.reduce((node, key) => node && Object.hasOwn(node, key) ? node[key] : undefined, lower.inherited)
        if (inherited === undefined) delete parent[path.at(-1)]
        else parent[path.at(-1)] = structuredClone(inherited)
      } else {
        assert.equal(op, 'set')
        assert.ok(Number.isSafeInteger(value) && value > 0)
        parent[path.at(-1)] = value
      }
    }
    form.revision++
    const view = await read()
    assert.deepEqual(view.models, plan.models)
    assert.deepEqual(view.layout, plan.layout)
    return view
  }
  return { ctx, form, calls, read, project, lower }
}

test('custom OpenAI-compatible lists isolate identical model IDs and keep unknown limits unknown', async () => {
  const route = {
    api: 'openai-completions', defaultContextWindow: 80_000, defaultMaxTokens: 8_000,
    models: [{ id: 'other', contextWindow: 30_000 }, { id: 'org/shared:free', input: ['text'], reasoningEfforts: false }],
  }
  const f = fixture(pi('my.gateway'), route)
  f.form.user.providers.other = { models: [{ id: 'org/shared:free', contextWindow: 900_000 }] }
  const original = structuredClone(f.form.user)
  const view = await f.read()
  assert.deepEqual(view.models[1], { id: 'org/shared:free', name: 'org/shared:free', raw: 80_000, maxRaw: null,
    maxTokens: null, maxOutput: null, contextOverride: null, outputOverride: null })
  assert.equal(view.models[0].maxRaw, null)
  const changes = [change('org/shared:free', 'contextWindow', null, 100_000), change('org/shared:free', 'maxTokens', null, 3_000)]
  const plan = planNative(view, changes)
  assert.deepEqual(plan.ops, [
    { op: 'set', path: ['providers', 'my.gateway', 'models', '1', 'contextWindow'], value: 100_000 },
    { op: 'set', path: ['providers', 'my.gateway', 'models', '1', 'maxTokens'], value: 3_000 },
  ])
  assert.deepEqual(f.form.user, original)
  const after = await f.project(plan)
  assert.equal(after.guard, view.guard)
  assert.deepEqual(f.form.user.providers.other, original.providers.other)
  const restore = planNative(after, reverse(changes), view.layout)
  assert.deepEqual(restore.ops, plan.ops.map(({ path }) => ({ op: 'unset', path })))
  await f.project(restore)
  assert.deepEqual(f.form.user, original)
  assert.deepEqual(f.calls, [])
})

test('custom route IDs with spaces and Unicode stay exact path segments, while sensitive IDs are rejected', async () => {
  for (const id of ['Local Gateway', '\u672c\u5730\u7f51\u5173']) {
    const f = fixture(pi(id), { models: [{ id: 'm' }] })
    const before = await f.read()
    const changes = [change('m', 'contextWindow', null, 160_000)]
    const plan = planNative(before, changes)
    assert.deepEqual(plan.ops[0].path, ['providers', id, 'models', '0', 'contextWindow'])
    const after = await f.project(plan)
    const restored = await f.project(planNative(after, reverse(changes), before.layout))
    assert.equal(restored.provider, id)
    assert.deepEqual(f.form.user.providers[id].models, [{ id: 'm' }])
  }
  for (const id of ['https://example.invalid', 'sk-test', 'Bearer token', 'bearer.test', 'BEARER-test', 'bearer_test',
    'Basic test', 'api_key=test', 'a\u2028b', 'a\u2029b', 'a\u0085b', 'a\tb', ' Local Gateway']) {
    const f = fixture(pi(id), { models: [{ id: 'm' }] })
    await assert.rejects(f.read(), { code: 'readonly' })
    assert.deepEqual(f.calls, [])
  }
})

test('explicit pi-ai list narrows the installed catalog, inheriting by ID rather than index', async () => {
  const route = { models: [{ id: 'other', name: 'Renamed', maxTokens: 200 }, { id: 'extra' }] }
  const f = fixture(pi('openai', false), route)
  const signal = new AbortController().signal
  const view = await f.read(signal)
  assert.deepEqual(f.calls, [['llm-pi-ai', { provider: 'openai' }, signal]])
  assert.deepEqual(view.models, [
    { id: 'other', name: 'Renamed', raw: 400_000, maxRaw: 400_000, maxTokens: 200, maxOutput: 16_000,
      contextOverride: null, outputOverride: 200 },
    { id: 'extra', name: 'extra', raw: 1_000_000, maxRaw: null, maxTokens: null, maxOutput: null,
      contextOverride: null, outputOverride: null },
  ])
  const changes = [change('other', 'maxTokens', 200, 100), change('other', 'contextWindow', null, 32_768)]
  const after = await f.project(planNative(view, changes))
  assert.equal(after.models[0].maxRaw, 400_000)
  await f.project(planNative(after, reverse(changes), view.layout))
  assert.deepEqual(route.models[0], { id: 'other', name: 'Renamed', maxTokens: 200 })
})

test('installed pi-ai catalog edits preserve sparse overrides and restore absent, empty and populated maps', async () => {
  for (const route of [{}, { models: [], modelOverrides: {} },
    { modelOverrides: { other: { contextWindow: 50_000, compat: { supportsStore: true } } } },
    { modelOverrides: { 'org/shared:free': { name: 'Local', input: ['image'] }, other: {} } }]) {
    const original = structuredClone(route)
    const f = fixture(pi('openai', false), route)
    const view = await f.read()
    assert.equal(view.models[0].maxTokens, null)
    assert.equal(view.models[0].maxOutput, 32_000)
    const changes = [change('org/shared:free', 'maxTokens', null, 2_000), change('org/shared:free', 'contextWindow', null, 150_000)]
    const plan = planNative(view, changes)
    assert.deepEqual(plan.ops.map(op => op.path), changes.map(({ field }) => ['providers', 'openai', 'modelOverrides', 'org/shared:free', field]))
    const after = await f.project(plan)
    assert.equal(after.guard, view.guard)
    assert.deepEqual(route.modelOverrides.other, original.modelOverrides?.other)
    const restored = await f.project(planNative(after, reverse(changes), view.layout))
    assert.deepEqual(restored.models, view.models)
    assert.deepEqual(restored.layout, view.layout)
    assert.deepEqual(route, original)
  }
})

test('schema defaults are not profile overrides and do not become a stored map after restore', async () => {
  const f = fixture(pi('openai', false), {})
  f.form.base = { providers: {} }
  f.form.value = { providers: { openai: { models: [], modelOverrides: {}, defaultContextWindow: 1_000_000, defaultMaxTokens: 128_000 } } }
  const view = await f.read()
  assert.deepEqual(view.layout, { list: false, map: false, ids: [] })
  const changes = [change('org/shared:free', 'contextWindow', null, 100_000), change('other', 'maxTokens', null, 2_000)]
  f.form.value = f.form.user
  const updated = await f.project(planNative(view, changes))
  assert.deepEqual(updated.layout, { list: false, map: true, ids: ['org/shared:free', 'other'] })
  const restore = planNative(updated, reverse(changes), view.layout)
  assert.deepEqual(restore.ops.at(-1), { op: 'unset', path: ['providers', 'openai', 'modelOverrides'] })
  const restored = await f.project(restore)
  assert.deepEqual(restored, { ...view, revision: view.revision + 2 })
  assert.deepEqual(f.form.user.providers.openai, {})
})

test('schema defaults and identical raw inherited paths have different unset semantics', async () => {
  for (const ds of [true, false]) {
    const id = ds ? 'custom' : 'other'
    const route = ds ? { models: [{ id }] } : {}
    const f = fixture(ds ? deepseek : pi('openai', false), route)
    f.form.base = ds ? { models: defaults } : { providers: { openai: { modelOverrides: {} } } }
    const original = structuredClone(route)
    const changes = [change(id, 'contextWindow', null, 400_000)]
    const before = await f.read()
    const after = await f.project(planNative(before, changes))
    await f.project(planNative(after, reverse(changes), before.layout))
    assert.deepEqual(route, original)
    f.lower.inherited = f.form.base
    await assert.rejects(f.read(), { code: 'readonly' })
    f.lower.inherited = {}
    await f.project(planNative(await f.read(), changes))
    f.lower.inherited = f.form.base
    const drifted = await f.read()
    assert.throws(() => planNative(drifted, reverse(changes), before.layout), { code: 'conflict' })
    f.lower.inherited = {}
    await f.project(planNative(await f.read(), reverse(changes), before.layout))
    delete f.ctx.configEditor
    await assert.rejects(f.read(), { code: 'readonly' })
  }
})

test('only the affected inherited index is locked and no inherited capacity or private value is read', async () => {
  const f = fixture(deepseek, { models: [{ id: 'first' }, { id: 'second', contextWindow: 96_000 }] })
  f.form.base.models = defaults
  const fail = { get() { assert.fail('Do not read raw lower-layer values') } }
  f.lower.inherited = { models: [{}, {}] }
  Object.defineProperty(f.lower.inherited, 'apiKeyEnv', fail)
  Object.defineProperty(f.lower.inherited.models[0], 'contextWindow', fail)
  Object.defineProperty(f.lower.inherited.models[1], 'contextWindow', fail)
  const view = await f.read()
  assert.equal(view.models[0].locked, true)
  assert.ok(!view.models[1].locked)
  assert.throws(() => planNative(view, [change('first', 'contextWindow', null, 90_000)]), { code: 'invalid' })
  const changes = [change('second', 'contextWindow', 96_000, 128_000)]
  const after = await f.project(planNative(view, changes))
  const restored = await f.project(planNative(after, reverse(changes), view.layout))
  assert.deepEqual(restored.models, view.models)
})

test('restore never prunes a model override with unrelated edits', async () => {
  const route = {}
  const f = fixture(pi('openai', false), route)
  const view = await f.read()
  const changes = [change('other', 'maxTokens', null, 1_000)]
  await f.project(planNative(view, changes))
  route.modelOverrides.other.reasoningEfforts = false
  const external = await f.read()
  assert.notEqual(external.guard, view.guard)
  assert.throws(() => planNative(external, reverse(changes), view.layout), { code: 'conflict' })
  assert.equal(route.modelOverrides.other.reasoningEfforts, false)
})

test('DeepSeek custom models use route context and request defaults, not inferred maxima', async () => {
  const route = { defaultContextWindow: 500_000, maxTokens: 30_000,
    models: [{ id: 'custom', name: 'Custom' }, { id: 'deepseek-flash', contextWindow: 450_000, maxTokens: 20_000 }] }
  const f = fixture(deepseek, route)
  f.form.base.models = defaults
  const original = structuredClone(route)
  const view = await f.read()
  assert.deepEqual(view.models.map(m => [m.raw, m.maxTokens, m.maxRaw, m.maxOutput]),
    [[500_000, 30_000, null, null], [450_000, 20_000, null, null]])
  const changes = [change('custom', 'maxTokens', null, 6_000), change('deepseek-flash', 'contextWindow', 450_000, 350_000)]
  const plan = planNative(view, changes)
  assert.deepEqual(plan.ops, [
    { op: 'set', path: ['models', '0', 'maxTokens'], value: 6_000 },
    { op: 'set', path: ['models', '1', 'contextWindow'], value: 350_000 },
  ])
  const after = await f.project(plan)
  await f.project(planNative(after, reverse(changes), view.layout))
  assert.deepEqual(route, original)
  assert.deepEqual(f.calls, [])
  const fallback = await fixture(deepseek, { models: [{ id: 'custom' }] }).read()
  assert.equal(fallback.models[0].raw, 1_000_000)
  assert.equal(fallback.models[0].maxTokens, 256_000)
})

test('never switch the official DeepSeek catalog into or out of listing mode', async () => {
  for (const user of [{}, { models: [] }, { models: defaults }]) {
    const f = fixture(deepseek, user)
    f.form.value = { models: defaults }
    await assert.rejects(f.read(), { code: 'readonly' })
    assert.deepEqual(f.calls, [])
  }
  const models = structuredClone(defaults)
  models[0].contextWindow = 500_000
  const view = await fixture(deepseek, { models }).read()
  assert.throws(() => planNative(view, [change('deepseek-flash', 'contextWindow', 500_000, 1_048_576)]), { code: 'readonly' })
})

test('never inspect credentials, headers, endpoints or unrelated providers, even when restoring', async () => {
  const route = { models: [{ id: 'other' }] }
  const f = fixture(pi('gateway'), route)
  const forbidden = { enumerable: true, get() { assert.fail('Unexpected private data access') } }
  for (const key of ['apiKey', 'apiKeyEnv', 'headers', 'baseURL']) {
    Object.defineProperty(route, key, forbidden)
    Object.defineProperty(route.models[0], key, forbidden)
  }
  Object.defineProperty(f.form.user.providers, 'another', forbidden)
  const before = await f.read()
  const changes = [change('other', 'contextWindow', null, 64_000)]
  const after = await f.project(planNative(before, changes))
  const restored = await f.project(planNative(after, reverse(changes), before.layout))
  assert.doesNotMatch(JSON.stringify(restored), /apiKey|headers|baseURL|another/)
  assert.deepEqual(f.calls, [])
})

test('ambiguous addresses, undeclared routes, mixed list/map and unsafe values fail closed', async () => {
  for (const entry of [{ ...pi('a'), settingsPath: ['providers', 'b'] }, { ...pi('a'), declared: undefined },
    { ...pi('a'), error: 'PRIVATE_SENTINEL' }, { ...deepseek, provider: 'deepseek-account' },
    { ...deepseek, settingsNs: 'llm-deepseek-account' }, pi('constructor')]) {
    const f = fixture(entry, { models: [{ id: 'm' }] })
    await assert.rejects(f.read(), { code: 'readonly' })
    assert.deepEqual(f.calls, [])
  }
  for (const route of [{}, { __jsExpr: 'dynamic' }, { models: [{ id: 'x' }, { id: 'x' }] },
    { models: [{ id: 'x' }], modelOverrides: { x: {} } }, { models: [{ id: 'constructor' }] },
    ...[0, 3.5, '100', Number.MAX_SAFE_INTEGER + 1, { __jsExpr: 'dynamic' }].map(maxTokens => ({ models: [{ id: 'x', maxTokens }] }))]) {
    await assert.rejects(fixture(pi('gateway'), route).read(), { code: 'readonly' })
  }
  const f = fixture(pi('gateway'), { models: [{ id: 'x' }] })
  f.form.value = { providers: { gateway: { models: [{ id: 'different' }] } } }
  await assert.rejects(f.read(), { code: 'readonly' })
  f.form.value = f.form.user
  f.form.base = { providers: { gateway: { models: [{ id: 'lower', contextWindow: 40_000 }] } } }
  await assert.rejects(f.read(), { code: 'readonly' })
  for (const override of [null, { __jsExpr: 'dynamic' }, { id: 'other' }]) {
    const bad = fixture(pi('openai', false), { modelOverrides: { other: override } })
    await assert.rejects(bad.read(), { code: 'readonly' })
  }
  const missing = fixture(pi('openai', false), {})
  missing.form.user.providers = {}
  await assert.rejects(missing.read(), { code: 'readonly' })
  assert.deepEqual(missing.calls, [])
})

test('invalid edits and stale values cannot address arbitrary paths', async () => {
  const f = fixture(pi('gateway'), { models: [{ id: 'm' }] })
  const view = await f.read()
  const edit = change('m', 'maxTokens', null, 100)
  for (const patch of [{ field: 'name' }, { field: '__proto__' }, { group: 'other' }, { after: 0 }, { after: null }]) {
    assert.throws(() => planNative(view, [{ ...edit, ...patch }]), { code: 'invalid' })
  }
  assert.throws(() => planNative(view, [edit, edit]), { code: 'invalid' })
  assert.throws(() => planNative(view, [{ ...edit, before: 90 }]), { code: 'conflict' })
  f.ctx.settings.writable = false
  const readOnly = await f.read()
  assert.throws(() => planNative(readOnly, [edit]), { code: 'readonly' })
  for (const id of ['__proto__', 'prototype', 'constructor', ' https://x', 'a\nb', 'a'.repeat(257), 'sk-fake', 'Bearer test', 'https://x']) {
    assert.equal(validNativeId(id), false)
  }
  assert.equal(validNativeId('@custom/\u6a21\u578b:latest'), true)
})

test('failed local catalog reads are sanitized and cancellation never probes an endpoint', async () => {
  const f = fixture(pi('openai', false), {})
  f.ctx.llm.discoverModels = async () => { throw new Error('PRIVATE_SENTINEL') }
  await assert.rejects(f.read(), error => error.code === 'unavailable' && !error.message.includes('PRIVATE_SENTINEL'))
  await assert.rejects(f.read(AbortSignal.abort()), { name: 'AbortError' })
})

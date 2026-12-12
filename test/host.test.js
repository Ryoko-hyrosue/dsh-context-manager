import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { ContextManager } from '../lib/service.js'
import { matchCatalog } from '../lib/catalog.js'
import { active } from './fixtures.js'
import { join } from 'node:path'
import { backupStore, digest, resolveBackup, snapshot } from '../lib/backup.js'
import { fixture, fixtureCache, rawModels } from './fixtures.js'

const confirmed = ({ previewId }) => ({ previewId, confirm: true })
const preview = async (f, args = { mode: 'maximum' }) => f.call('preview', { revision: (await f.call('getState')).revision, ...args })
const backupDir = f => join(f.home, 'state', 'dsh-context-manager')
const backupFile = f => join(backupDir(f), `${digest(f.settings.documentPath)}.json`)

test('mount, read and preview are write-free, with only approved data on the wire', async t => {
  const f = await fixture(t)
  assert.equal(f.routes.size, 3)
  assert.equal(f.tool.name, 'dsh_context_manager')
  assert.equal(f.requests.length, 0)
  const state = await f.call('getState')
  const result = await preview(f)
  assert.equal(state.mode, 'standard')
  assert.equal(result.nextMode, 'custom')
  assert.equal(state.backup, null)
  assert.equal(f.mutations.length, 0)
  assert.equal(f.approvals.length, 0)
  await assert.rejects(readdir(backupDir(f)), { code: 'ENOENT' })
  assert.doesNotMatch(JSON.stringify({ state, result }), /PRIVATE_SENTINEL|accountKey|customInstructions|private-model|rawCatalog/)
  assert.ok(f.requests.every(method => method === 'codex-subscription/preferences/status'))
})

test('explicit preview, single-use confirmation, durable baseline and exact restoration after restart', async t => {
  const original = { customInstructions: 'PRIVATE_SENTINEL', customContextModels: { 'not-listed': 300_000, 'disabled-model': 400_000 }, disabledModels: ['disabled-model'] }
  const f = await fixture(t, original)
  const first = await preview(f)
  const unconfirmed = await f.rpc('apply', { previewId: first.previewId })
  assert.equal(unconfirmed.error.code, 'confirmation')
  assert.equal(f.mutations.length, 0)
  const state = await f.call('apply', confirmed(first))
  assert.equal(state.mode, 'custom')
  assert.equal(state.backup.conflict, false)
  assert.equal(f.settings.user.customContextModels['not-listed'], 300_000)
  assert.equal(f.settings.user.customContextModels['disabled-model'], 400_000)
  assert.equal((await f.rpc('apply', confirmed(first))).error.code, 'conflict')
  const text = await readFile(backupFile(f), 'utf8')
  assert.doesNotMatch(text, /PRIVATE_SENTINEL|accountKey|customInstructions|disabledModels|rawCatalog/)
  assert.equal(JSON.parse(text).baseline.contextMode, 'standard')
  f.restart()
  const second = await preview(f, { mode: 'custom', tokens: 450_000, model: 'gpt-6.3-astra' })
  const applied = await f.call('apply', confirmed(second))
  assert.equal(applied.backup.createdAt, state.backup.createdAt)
  assert.equal(applied.models[0].effective, 450_000)
  f.settings.user.otherSetting = 'keep'
  f.settings.revision++
  const restore = await preview(f, { mode: 'restore' })
  assert.equal(restore.nextMode, 'standard')
  assert.ok(restore.overrideChanges.every(item => item.after === null))
  const restored = await f.call('apply', confirmed(restore))
  assert.equal(restored.backup, null)
  assert.deepEqual(f.settings.user, { ...original, otherSetting: 'keep' })
  assert.deepEqual(await readdir(backupDir(f)), [])
})

test('an unchanged effective window still previews changes to mode and persisted overrides', async t => {
  const f = await fixture(t, { customContextModels: { 'gpt-5.5': 128_000 } })
  const p = await preview(f, { mode: 'custom', tokens: 250_240, model: 'gpt-6.3-astra' })
  assert.equal(p.changed, true)
  assert.equal(p.nextMode, 'custom')
  assert.ok(p.models.every(row => !row.changed))
  assert.deepEqual(p.overrideChanges, [
    { group: 'gpt-5.5', before: 128_000, after: 272_000 },
    { group: 'gpt-6.3-astra', before: null, after: 272_000 },
  ])
  await f.call('apply', confirmed(p))
  const same = await preview(f, { mode: 'custom', tokens: 250_240, model: 'gpt-6.3-astra' })
  assert.equal(same.changed, false)
  assert.equal((await f.rpc('apply', confirmed(same))).error.code, 'conflict')
})

test('Agent and RPC share operations, while Agent mutations always need a one-time approval', async t => {
  const f = await fixture(t)
  assert.deepEqual(await f.execute('getState'), await f.call('getState'))
  const { revision } = await f.execute('getState')
  const input = { revision, mode: 'selected', overrides: [{ model: 'gpt-5.6-astra', mode: 'custom', tokens: 400_000 }] }
  const p = await f.execute('preview', input)
  const rpc = await f.call('preview', input)
  assert.deepEqual(p, { ...rpc, previewId: p.previewId })
  assert.equal(f.approvals.length, 0)
  f.decision = 'denied'
  await assert.rejects(f.execute('apply', confirmed(p)), { code: 'confirmation' })
  assert.equal(f.mutations.length, 0)
  f.decision = 'allowed-once'
  const applied = await f.execute('apply', confirmed(await f.execute('preview', input)))
  assert.deepEqual(applied, await f.call('getState'))
  assert.equal(f.approvals.length, 2)
  assert.match(f.approvals[1].reason, /gpt-5.6-luna: 400000/)
  const restore = await f.execute('preview', { revision: applied.revision, mode: 'restore' })
  await f.execute('apply', confirmed(restore))
  assert.equal(f.approvals.length, 3)
  assert.match(f.approvals[2].reason, /Restore openai-codex/)
  assert.deepEqual(f.settings.user, {})
  assert.equal((await f.rpc('preview', { revision, mode: 'maximum' })).error.code, 'conflict')
  await assert.rejects(f.execute('preview', { revision, mode: 'maximum' }), { code: 'conflict' })
})

test('stale settings, catalog changes and concurrent previews cannot overwrite newer values', async t => {
  const f = await fixture(t)
  const p = await preview(f)
  f.settings.revision++
  assert.equal((await f.rpc('apply', confirmed(p))).error.code, 'conflict')
  const q = await preview(f)
  const alt = structuredClone(rawModels)
  alt[0].effective_context_window_percent = 90
  await f.cache(fixtureCache(alt))
  assert.equal((await f.rpc('apply', confirmed(q))).error.code, 'conflict')
  const a = await preview(f), b = await preview(f)
  const results = await Promise.all([f.rpc('apply', confirmed(a)), f.rpc('apply', confirmed(b))])
  assert.equal(results.filter(r => r.ok).length, 1)
  assert.ok(['conflict', 'locked'].includes(results.find(r => !r.ok).error.code))
  assert.equal(f.mutations.length, 1)
})

test('DSH expectedRevision closes the race after backup preparation; rejected writes preserve history', async t => {
  const f = await fixture(t)
  const p = await preview(f)
  const { mutate } = f.settings
  let prepared
  f.settings.mutate = async function (...args) {
    prepared = JSON.parse(await readFile(backupFile(f), 'utf8'))
    this.revision++
    return mutate.call(this, ...args)
  }
  assert.equal((await f.rpc('apply', confirmed(p))).error.code, 'conflict')
  assert.ok(prepared.pending)
  assert.equal(f.mutations.length, 0)
  assert.equal((await f.call('getState')).backup, null)
  assert.deepEqual(await readdir(backupDir(f)), [])
})

test('a subsequent manual context edit blocks both overwrite and restoration', async t => {
  const f = await fixture(t)
  await f.call('apply', confirmed(await preview(f)))
  f.settings.user.customContextModels['gpt-5.5'] = 200_000
  f.settings.revision++
  const state = await f.call('getState')
  assert.equal(state.backup.conflict, true)
  for (const mode of ['restore', 'maximum']) {
    assert.equal((await f.rpc('preview', { mode, revision: state.revision })).error.code, 'conflict')
  }
  assert.equal(f.mutations.length, 1)
  assert.equal(f.settings.user.customContextModels['gpt-5.5'], 200_000)
})

test('restore refuses to touch newly disabled keys or silently switch inherited values', async t => {
  const f = await fixture(t)
  await f.call('apply', confirmed(await preview(f)))
  f.settings.user.disabledModels = ['gpt-5.5']
  f.settings.revision++
  await assert.rejects(f.execute('preview', { mode: 'restore', revision: (await f.call('getState')).revision }), { code: 'conflict' })
  delete f.settings.user.disabledModels
  f.settings.base.contextMode = 'extended'
  f.settings.revision++
  await assert.rejects(f.execute('preview', { mode: 'restore', revision: (await f.call('getState')).revision }), { code: 'conflict' })
})

test('a read-only host, ambiguous catalogs and expired caches fail closed', async t => {
  const f = await fixture(t)
  f.settings.writable = false
  const p = await preview(f)
  assert.equal((await f.rpc('apply', confirmed(p))).error.code, 'readonly')
  const alt = structuredClone(rawModels)
  alt[0].effective_context_window_percent = 99
  await f.cache(fixtureCache(alt, 'b'.repeat(64)))
  const result = await f.call('getState')
  assert.equal(result.writable, false)
  assert.equal(result.providers[0].reason, 'catalog')
  const blocked = await f.rpc('preview', { mode: 'maximum', revision: result.revision })
  assert.equal(blocked.error.code, 'unavailable')
  assert.match(blocked.error.message, /Multiple matching catalogs/)
  for (const key of ['a', 'b']) await f.cache({ ...fixtureCache(rawModels, key.repeat(64)), savedAt: 1 })
  assert.equal((await f.call('getState')).reason, 'catalog')
  assert.equal(f.mutations.length, 0)
})

test('invalid backup and invalid RPC envelopes do not reach Settings.mutate', async t => {
  const f = await fixture(t)
  const route = f.routes.get('/api/dsh-context-manager/apply')
  const post = (body, type = 'application/json') => route.fetch(new Request('http://localhost/', {
    method: 'POST', headers: { 'content-type': type }, body,
  }))
  assert.equal((await post('{}', 'text/plain')).status, 415)
  assert.equal((await post('not-json')).status, 400)
  assert.equal((await post(JSON.stringify({ rpcId: '1', type: 'client-request', method: 'dsh-context-manager/getState' }))).status, 400)
  await f.call('apply', confirmed(await preview(f)))
  await writeFile(backupFile(f), JSON.stringify({ version: 1, baseline: { contextMode: 'custom', customContextModels: {}, extra: 'no' } }))
  assert.equal((await f.rpc('getState')).error.code, 'conflict')
  assert.equal(f.mutations.length, 1)
})

test('an occupied lock has distinct recovery guidance and is never removed automatically', async t => {
  const f = await fixture(t)
  const p = await preview(f)
  await mkdir(backupDir(f), { recursive: true })
  const path = `${backupFile(f)}.lock`
  await writeFile(path, 'another instance')
  const result = await f.rpc('apply', confirmed(p))
  assert.equal(result.error.code, 'locked')
  assert.equal(result.error.details.lockName, `${digest(f.settings.documentPath)}.json.lock`)
  assert.match(result.error.message, /stop all DSH instances/)
  assert.match(result.error.message, /Keep the JSON backup/)
  assert.equal(await readFile(path, 'utf8'), 'another instance')
  assert.equal(f.mutations.length, 0)
})

for (const mode of ['maximum', 'restore']) {
  test(`external edits during journal finalization cannot report successful ${mode}`, async t => {
    const f = await fixture(t)
    if (mode === 'restore') await f.call('apply', confirmed(await preview(f)))
    const store = backupStore(f.home, f.settings.documentPath)
    const save = store.save
    store.save = async record => {
      await save(record)
      if (record?.pending) return
      f.settings.user.customContextModels = { 'gpt-6.3-astra': 424_242 }
      f.settings.revision++
    }
    const cache = fixtureCache()
    const manager = new ContextManager({ settings: f.settings, store,
      catalog: async () => matchCatalog(cache, `${cache.accountKey}.json`, active, Date.now()) })
    const { revision } = await manager.run('getState', {})
    const p = await manager.run('preview', { mode, revision })
    await assert.rejects(manager.run('apply', confirmed(p)), { code: 'verification' })
    assert.equal(f.settings.user.customContextModels['gpt-6.3-astra'], 424_242)
    if (mode !== 'restore') assert.equal((await f.call('getState')).backup.conflict, true)
  })
}

test('prepared journal resolves safely on either side of the write, and isolates profiles', async t => {
  const f = await fixture(t)
  const baseline = { contextMode: 'standard', customContextModels: {} }
  const before = digest(snapshot(baseline)), after = digest({ contextMode: 'custom', customContextModels: { demo: 200_000 } })
  const record = { version: 1, baseline, createdAt: new Date().toISOString(), reset: [], expected: before, pending: after }
  assert.equal(resolveBackup(record, before), null)
  assert.equal(resolveBackup(record, after).expected, after)
  const store = backupStore(f.home, f.settings.documentPath)
  await store.exclusive(() => store.save(record))
  assert.deepEqual(await store.read(), record)
  assert.equal(await backupStore(f.home, 'another-profile').read(), null)
})

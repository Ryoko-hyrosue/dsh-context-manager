import { mkdir, mkdtempDisposable, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { apply } from '../index.js'

const row = (slug, context_window, max_context_window, effective_context_window_percent) => ({
  slug, display_name: slug.toUpperCase(), visibility: 'list', context_window, max_context_window, effective_context_window_percent,
})
export const rawModels = [
  row('gpt-6.3-astra', 272_000, 1_000_000, 92), row('gpt-5.5', 272_000, 272_000),
  row('gpt-5.6-luna', 272_000, 872_000), row('gpt-5.6-astra', 272_000, 900_000),
  row('gpt-5.3-codex-spark', 128_000, 128_000), row('disabled-model', 256_000, 512_000),
  { ...row('private-model', 200_000, 300_000), visibility: 'hide' },
]
export const active = {
  availableModels: rawModels.filter(m => m.visibility === 'list').map(m => ({ id: m.slug, name: m.display_name })),
  contextModels: [
    { key: 'gpt-6.3-astra', maximum: 1_000_000 }, { key: 'gpt-5.5', maximum: 272_000 },
    { key: 'gpt-5.6', maximum: 872_000 }, { key: 'gpt-5.3-codex-spark', maximum: 128_000, fixed: true },
    { key: 'disabled-model', maximum: 512_000 },
  ],
}
export const fixtureCache = (models = rawModels, key = 'a'.repeat(64)) => ({
  schemaVersion: 1, accountKey: key, savedAt: Date.now(), rawCatalog: { models },
})

// All state is disposable. The real profile, account, and network are never used.
export async function fixture(t, user = {}, base = {}) {
  const temp = await mkdtempDisposable(join(tmpdir(), 'context-manager-test-'))
  t.after(() => temp.remove())
  const home = temp.path
  const cacheDir = join(home, 'state', 'codex-subscription', 'model-catalog')
  await mkdir(cacheDir, { recursive: true })
  const cache = async entry => writeFile(join(cacheDir, `${entry.accountKey}.json`), JSON.stringify(entry))
  await cache(fixtureCache())
  const routes = new Map()
  const approvals = [], mutations = [], requests = []
  const settings = {
    documentPath: join(home, 'test-profile'), writable: true, revision: 0,
    user: structuredClone(user), base: { contextMode: 'standard', customContextModels: {}, disabledModels: ['disabled-model'], ...base },
    describe(options) {
      assert.deepEqual(options, { redactSecrets: true })
      const { revision, user, base } = this
      return structuredClone([{ ns: 'codex-subscription', revision, base, user, value: { ...base, ...user } }])
    },
    async mutate(ns, ops, expected) {
      assert.equal(ns, 'codex-subscription')
      if (expected !== this.revision) throw Object.assign(new Error('Stale write'), { code: 'SETTINGS_CONFLICT' })
      mutations.push(ops)
      for (const { op, path, value } of ops) {
        assert.equal(path.length, 1)
        assert.ok(['contextMode', 'customContextModels'].includes(path[0]))
        if (op === 'set') this.user[path[0]] = structuredClone(value)
        else if (op === 'unset') delete this.user[path[0]]
        else assert.fail('Unexpected operation')
      }
      this.revision++
    },
  }
  const mounted = { settings, mutations, approvals, requests, home, cache, routes, decision: 'allowed-once' }
  const ctx = {
    settings, effect: init => init(), get: key => {
      assert.equal(key, 'approval')
      return { request: async request => { approvals.push(request); return mounted.decision } }
    },
    tools: { register(tool) { mounted.tool = tool; return () => {} } },
    connection: {
      browserPeer: {},
      fetch: { register(route) { routes.set(route.path, route); return () => routes.delete(route.path) } },
      createSharedFetchHandler(channel) {
        assert.equal(channel, '/api')
        return { async fetch(request, peer) {
          assert.equal(peer, ctx.connection.browserPeer)
          const { method, rpcId } = await request.json()
          assert.equal(method, 'codex-subscription/preferences/status')
          requests.push(method)
          return Response.json({ type: 'server-response', rpcId, result: { ok: true, value: { ...active, customInstructions: 'PRIVATE_SENTINEL' } } })
        } }
      },
    },
  }
  mounted.ctx = ctx
  mounted.restart = () => {
    const old = process.env.DSH_HOME
    process.env.DSH_HOME = home
    try { apply(ctx) } finally {
      if (old === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = old
    }
  }
  mounted.restart()
  mounted.rpc = async (action, payload = {}) => {
    const method = `dsh-context-manager/${action}`
    const route = routes.get(`/api/${method}`)
    const response = await route.fetch(new Request(`http://localhost/api/${method}`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'client-request', rpcId: 'test', method, payload }),
    }))
    const envelope = await response.json()
    assert.equal(envelope.rpcId, 'test')
    assert.equal(envelope.type, 'server-response')
    return envelope.result
  }
  mounted.call = async (...args) => {
    const result = await mounted.rpc(...args)
    assert.equal(result.ok, true, result.error?.message)
    return result.value
  }
  mounted.execute = (action, payload = {}) => mounted.tool.execute({ action, ...payload }, {
    agent: {}, callId: 'test', signal: new AbortController().signal,
  })
  return mounted
}

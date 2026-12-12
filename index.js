import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { backupStore } from './lib/backup.js'
import { activeDirectory, loadCatalog } from './lib/catalog.js'
import { ContextError, isRecord } from './lib/policy.js'
import { ContextManager } from './lib/service.js'

export const name = 'dsh-context-manager'
export const inject = ['settings', 'connection', 'tools']
const actions = ['getState', 'preview', 'apply']
const toolName = 'dsh_context_manager'

function dshHome() {
  const path = process.env.DSH_HOME
  if (!path?.trim()) return join(homedir(), '.dsh')
  return /^~(?:[/\\]|$)/.test(path) ? join(homedir(), path.slice(2)) : resolve(path)
}

function route(manager, action) {
  const method = `${name}/${action}`
  return {
    path: `/api/${method}`, methods: ['POST'], requestBody: 'buffered',
    async fetch(request) {
      if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
        return new Response('Expected application/json', { status: 415 })
      }
      const body = await request.json().catch(() => null)
      if (body?.type !== 'client-request' || typeof body.rpcId !== 'string' || body.method !== method) {
        return new Response('Invalid RPC envelope', { status: 400 })
      }
      let result
      try {
        const value = await manager.run(action, body.payload, { signal: request.signal })
        result = { ok: true, value }
      } catch (error) {
        const { code, message, lockName } = error instanceof ContextError ? error : new ContextError('internal', 'Context request failed.')
        const details = code === 'locked' ? { issues: [], lockName } : { issues: [] }
        result = { ok: false, error: { code, message, details } }
      }
      return Response.json({ type: 'server-response', rpcId: body.rpcId, result })
    },
  }
}

function agentTool(ctx, manager) {
  const target = {
    model: { type: 'string', description: 'Listed model ID. Omit for all adjustable groups.' },
    tokens: { type: 'integer', description: 'Positive effective token count, only for custom.' },
  }
  return {
    name: toolName,
    description: 'Inspect Codex context windows or preview a profile-wide change. Show the preview before applying. Apply only on explicit user request; DSH must approve each write, including restoration.',
    parameters: {
      type: 'object', required: ['action'], additionalProperties: false,
      properties: {
        action: { type: 'string', enum: actions },
        revision: { type: 'string', description: 'For preview, use the revision from getState.' },
        mode: { type: 'string', enum: ['custom', 'maximum', 'selected', 'restore'], description: 'Preview a target, only selected overrides, or the saved baseline.' },
        ...target,
        overrides: {
          type: 'array', description: 'One entry per group for selected mode or to override global targets.',
          items: { type: 'object', additionalProperties: false, required: ['model', 'mode'],
            properties: { ...target, mode: { type: 'string', enum: ['custom', 'maximum'] } } },
        },
        previewId: { type: 'string', description: 'For apply, use a changed preview less than five minutes old.' },
        confirm: { type: 'boolean', description: 'Required true for apply after user confirmation.' },
      },
    },
    isConcurrencySafe: args => args?.action === 'getState' || args?.action === 'preview',
    async execute(args, { agent, callId, signal }) {
      if (!isRecord(args)) throw new ContextError('invalid', 'Invalid context request.')
      const { action, ...payload } = args
      return manager.run(action, payload, {
        signal,
        async approve(reason) {
          const approval = ctx.get('approval')
          if (typeof approval?.request !== 'function') return false
          return await approval.request({ agent, callId, signal, toolName, reason }) === 'allowed-once'
        },
      })
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, result) => [{ type: 'text', text: JSON.stringify(result) }],
    },
  }
}

export function apply(ctx) {
  const home = dshHome()
  const manager = new ContextManager({
    settings: ctx.settings,
    catalog: async signal => loadCatalog(home, await activeDirectory(ctx.connection, signal), signal),
    store: backupStore(home, ctx.settings.documentPath),
  })
  for (const action of actions) ctx.effect(() => ctx.connection.fetch.register(route(manager, action)))
  ctx.effect(() => ctx.tools.register(agentTool(ctx, manager)))
}

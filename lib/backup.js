import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, open, readFile, rename, rm } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { check, ContextError, validSettings } from './policy.js'

export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
export const snapshot = context => ({
  contextMode: context.contextMode,
  customContextModels: Object.fromEntries(Object.entries(context.customContextModels).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)),
})
export const fields = ['contextMode', 'customContextModels']
const isDigest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)

// The intent is durable before Settings.mutate. After a crash, the live values
// distinguish an uncommitted write from one that reached DSH before cleanup.
export function resolveBackup(record, current, validateNative) {
  if (record === null) return null
  const supported = validateNative
    ? record?.version === 2 && validateNative(record.baseline)
    : record?.version === 1 && validSettings(record.baseline)
      && Object.keys(record.baseline).every(key => fields.includes(key))
      && Array.isArray(record.reset) && record.reset.every(key => fields.includes(key))
  check(supported && typeof record.createdAt === 'string' && Number.isFinite(Date.parse(record.createdAt))
    && isDigest(record.expected) && (record.pending === undefined || isDigest(record.pending)),
  'conflict', 'The context backup is invalid. No settings were changed.')
  const expected = record.pending === current ? current : record.expected
  const { version, baseline, reset, createdAt } = record
  if (expected === current && expected === digest(version === 1 ? snapshot(baseline) : baseline)) return null
  return { version, createdAt, baseline, ...(version === 1 ? { reset } : {}), expected }
}

export function backupStore(home, profilePath) {
  const directory = join(home, 'state', 'dsh-context-manager')
  const path = join(directory, `${digest(profilePath)}.json`)
  return {
    async read() {
      try {
        const file = await lstat(path)
        check(file.isFile() && file.size <= 1024 * 1024, 'conflict', 'Invalid context backup file.')
        const record = JSON.parse(await readFile(path, 'utf8'))
        check(record !== null, 'conflict', 'Empty context backup file.')
        return record
      } catch (error) {
        if (error.code === 'ENOENT') return null
        throw error
      }
    },
    async exclusive(work) {
      await mkdir(directory, { recursive: true, mode: 0o700 })
      const lockPath = `${path}.lock`
      let lock
      try {
        lock = await open(lockPath, 'wx', 0o600)
      } catch (error) {
        if (error.code !== 'EEXIST') throw error
        // Never break a lock based on age: an active process may be paused.
        const lockName = basename(lockPath)
        const message = `Another context write may be active. Retry later. If the lock persists, stop all DSH instances using this profile and remove only the confirmed stale lock $DSH_HOME/state/dsh-context-manager/${lockName}. Keep the JSON backup.`
        throw Object.assign(new ContextError('locked', message), { lockName })
      }
      try { return await work() } finally {
        await lock.close()
        await rm(lockPath, { force: true })
      }
    },
    async save(record) {
      if (!record) return rm(path, { force: true })
      const data = `${JSON.stringify(record)}\n`
      check(Buffer.byteLength(data) <= 1024 * 1024, 'invalid', 'The context backup would exceed 1 MiB.')
      const temp = `${path}.${randomUUID()}.tmp`
      const handle = await open(temp, 'wx', 0o600)
      try {
        try {
          await handle.writeFile(data)
          await handle.sync()
        } finally { await handle.close() }
        await rename(temp, path)
      } finally { await rm(temp, { force: true }) }
    },
  }
}

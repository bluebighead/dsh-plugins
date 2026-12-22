/**
 * Read-only view over the dsh-free-model channel pack's token ledger.
 *
 * The pack persists per-request usage as daily buckets in
 * `<dsh home>/channel-pack/token-ledger.json`:
 *   days[YYYY-MM-DD]["channel|provider|accountId|model"] = counters
 *
 * Day keys are China Standard Time (UTC+8) calendar days, as written by the
 * pack's `utc8DayKey`. This module never writes the ledger and never talks to
 * an upstream model provider; it only folds those counters into display-ready
 * totals for the sidebar panel.
 */

import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

/** Schema written by dsh-free-model 3.x; recorded in responses for diagnostics. */
export const LEDGER_SCHEMA = 'dsh-codearts-auth/token-ledger/v1'

/** The pack prunes persisted days older than this. */
export const RETENTION_DAYS = 90

/** Time range keys exposed to the Client. */
export const PERIOD_KEYS = Object.freeze(['today', '7d', '30d', 'all'])

const DAY_MS = 86_400_000
const UTC8_OFFSET_MS = 8 * 3_600_000
const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const BUCKET_CHANNELS = new Set(['direct', 'gateway'])

const ACCUMULATOR_KEYS = [
  'requests', 'reportedRequests', 'inputTokens', 'outputTokens',
  'cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens', 'errors',
  'ttftSumMs', 'ttftCount', 'tpsSum', 'tpsCount',
]

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function countOf(value) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? Math.trunc(number) : 0
}

function amountOf(value) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : 0
}

function emptyAccumulator() {
  return {
    requests: 0, reportedRequests: 0, inputTokens: 0, outputTokens: 0,
    cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0, errors: 0,
    ttftSumMs: 0, ttftCount: 0, tpsSum: 0, tpsCount: 0,
  }
}

function addInto(target, source) {
  for (const key of ACCUMULATOR_KEYS) target[key] += source[key]
}

function normalizeBucket(raw) {
  return {
    requests: countOf(raw.requests),
    reportedRequests: countOf(raw.reportedRequests),
    inputTokens: countOf(raw.inputTokens),
    outputTokens: countOf(raw.outputTokens),
    cacheReadTokens: countOf(raw.cacheReadTokens),
    cacheWriteTokens: countOf(raw.cacheWriteTokens),
    reasoningTokens: countOf(raw.reasoningTokens),
    errors: countOf(raw.errors),
    ttftSumMs: amountOf(raw.ttftSumMs),
    ttftCount: countOf(raw.ttftCount),
    tpsSum: amountOf(raw.tpsSum),
    tpsCount: countOf(raw.tpsCount),
  }
}

function hasActivity(bucket) {
  return ACCUMULATOR_KEYS.some(key => bucket[key] > 0)
}

function byString(a, b) {
  return a < b ? -1 : a > b ? 1 : 0
}

function byUsage(a, b) {
  return (b.totalTokens - a.totalTokens) || (b.requests - a.requests)
}

/**
 * Turn one raw counter bucket into the public metrics shape.
 * Total tokens follow the pack's own dashboard: input + output. Cache reads and
 * reasoning tokens are reported separately and never added on top.
 */
function finalize(acc) {
  const totalTokens = acc.inputTokens + acc.outputTokens
  const cacheBase = acc.inputTokens + acc.cacheReadTokens
  const succeeded = Math.max(0, acc.requests - Math.min(acc.errors, acc.requests))
  return {
    requests: acc.requests,
    reportedRequests: acc.reportedRequests,
    inputTokens: acc.inputTokens,
    outputTokens: acc.outputTokens,
    totalTokens,
    cacheReadTokens: acc.cacheReadTokens,
    cacheWriteTokens: acc.cacheWriteTokens,
    reasoningTokens: acc.reasoningTokens,
    errors: acc.errors,
    cacheHitRate: cacheBase > 0 ? acc.cacheReadTokens / cacheBase : null,
    successRate: acc.requests > 0 ? succeeded / acc.requests : null,
    avgTtftMs: acc.ttftCount > 0 ? acc.ttftSumMs / acc.ttftCount : null,
    avgTps: acc.tpsCount > 0 ? acc.tpsSum / acc.tpsCount : null,
    ttftCount: acc.ttftCount,
    tpsCount: acc.tpsCount,
  }
}

/** Calendar day of an epoch-millisecond timestamp in UTC+8. */
export function utc8DayKey(timestamp) {
  return new Date(timestamp + UTC8_OFFSET_MS).toISOString().slice(0, 10)
}

/** Shift a YYYY-MM-DD day key by a number of calendar days. */
function shiftDay(dayKey, delta) {
  const parsed = Date.parse(`${dayKey}T00:00:00.000Z`)
  return new Date(parsed + delta * DAY_MS).toISOString().slice(0, 10)
}

function isDayKey(value) {
  if (!DAY_KEY_PATTERN.test(value)) return false
  const parsed = Date.parse(`${value}T00:00:00.000Z`)
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value
}

/** Mirror the channel pack's day-bucket key parser (`channel|provider|accountId|model`). */
function parseBucketKey(key) {
  const parts = key.split('|')
  if (parts.length !== 4) return undefined
  const [channel, provider, accountId, model] = parts
  if (!BUCKET_CHANNELS.has(channel)) return undefined
  return { channel, provider, accountId, model }
}

/** Parse ledger text without trusting its shape. */
export function parseLedgerText(raw) {
  let doc
  try {
    doc = JSON.parse(raw)
  } catch {
    return { ok: false, reason: 'invalid-json' }
  }
  if (!isRecord(doc) || !isRecord(doc.days)) return { ok: false, reason: 'invalid-shape' }
  return { ok: true, schema: typeof doc.schema === 'string' ? doc.schema : '', days: doc.days }
}

function readDays(rawDays) {
  const days = new Map()
  for (const [day, rawBuckets] of Object.entries(rawDays)) {
    if (!isDayKey(day) || !isRecord(rawBuckets)) continue
    const rows = []
    for (const [key, rawBucket] of Object.entries(rawBuckets)) {
      if (!isRecord(rawBucket)) continue
      const parsed = parseBucketKey(key)
      if (parsed === undefined) continue
      rows.push({ ...parsed, ...normalizeBucket(rawBucket) })
    }
    if (rows.length > 0) days.set(day, rows)
  }
  return days
}

function rangeOf(period, today, activeDays) {
  if (period === 'today') return [today]
  if (period === '7d') return Array.from({ length: 7 }, (_, index) => shiftDay(today, index - 6))
  if (period === '30d') return Array.from({ length: 30 }, (_, index) => shiftDay(today, index - 29))
  if (activeDays.length === 0) return []
  const keys = []
  for (let day = activeDays[0]; day <= today; day = shiftDay(day, 1)) keys.push(day)
  return keys
}

function aggregatePeriod(period, days, today, activeDays) {
  const keys = rangeOf(period, today, activeDays)
  const totals = emptyAccumulator()
  const models = new Map()
  const providers = new Map()
  const accounts = new Map()
  const dayTotals = new Map()

  const accumulatorFor = (map, key, seed) => {
    let entry = map.get(key)
    if (entry === undefined) {
      entry = { ...seed, acc: emptyAccumulator() }
      map.set(key, entry)
    }
    return entry
  }

  for (const day of keys) {
    const rows = days.get(day)
    if (rows === undefined) continue
    const dayAcc = emptyAccumulator()
    for (const row of rows) {
      // Unreported usage still counts as a request in the pack's live totals
      // (and its persisted history keeps the bucket), but the pack's
      // `accumulate` stops before adding tokens or latency for such samples.
      // `finalize` does the same here: requests/errors count, tokens do not.
      const sample = row.reportedRequests > 0 ? row : { ...emptyAccumulator(), requests: row.requests, errors: row.errors }
      addInto(totals, sample)
      addInto(dayAcc, sample)
      addInto(accumulatorFor(models, row.model, { model: row.model, providers: new Set() }).acc, sample)
      models.get(row.model).providers.add(row.provider)
      addInto(accumulatorFor(providers, row.provider, { provider: row.provider, models: new Set() }).acc, sample)
      providers.get(row.provider).models.add(row.model)
      addInto(accumulatorFor(accounts, `${row.provider}\u0000${row.accountId}`, { provider: row.provider, accountId: row.accountId }).acc, sample)
    }
    dayTotals.set(day, dayAcc)
  }

  const byDay = keys.map((day) => ({ day, ...finalize(dayTotals.get(day) ?? emptyAccumulator()) }))

  const byModel = [...models.values()]
    .map(entry => ({ model: entry.model, providers: [...entry.providers].sort(byString), ...finalize(entry.acc) }))
    .sort((a, b) => byUsage(a, b) || byString(a.model, b.model))

  const byProvider = [...providers.values()]
    .map(entry => ({ provider: entry.provider, models: [...entry.models].sort(byString), ...finalize(entry.acc) }))
    .sort((a, b) => byUsage(a, b) || byString(a.provider, b.provider))

  const byAccount = [...accounts.values()]
    .map(entry => ({ provider: entry.provider, accountId: entry.accountId, ...finalize(entry.acc) }))
    .sort((a, b) => byUsage(a, b) || byString(a.accountId, b.accountId) || byString(a.provider, b.provider))

  return {
    totals: finalize(totals),
    byModel,
    byProvider,
    byAccount,
    byDay,
    from: keys[0] ?? null,
    to: keys[keys.length - 1] ?? null,
  }
}

/**
 * Fold a parsed ledger into all four periods.
 * @param {{ schema?: string, days: Record<string, unknown> }} ledger
 * @param {{ now?: number, ledgerUpdatedAt?: number | null }} [options]
 */
export function buildOverview(ledger, { now = Date.now(), ledgerUpdatedAt = null } = {}) {
  const today = utc8DayKey(now)
  const earliest = shiftDay(today, -(RETENTION_DAYS - 1))
  const days = readDays(ledger.days ?? {})
  const activeDays = []
  for (const day of [...days.keys()].sort(byString)) {
    if (day < earliest || day > today) continue
    const acc = emptyAccumulator()
    for (const row of days.get(day)) addInto(acc, row)
    if (hasActivity(acc)) activeDays.push(day)
  }

  const periods = {}
  for (const key of PERIOD_KEYS) periods[key] = aggregatePeriod(key, days, today, activeDays)

  return {
    status: 'ok',
    generatedAt: now,
    today,
    timezone: 'UTC+8',
    retentionDays: RETENTION_DAYS,
    schema: ledger.schema ?? '',
    ledgerUpdatedAt,
    dayCount: activeDays.length,
    firstDay: activeDays[0] ?? null,
    lastDay: activeDays[activeDays.length - 1] ?? null,
    periods,
  }
}

/**
 * Where dsh-free-model keeps its ledger, resolved the same way the channel pack
 * resolves its home: an explicit state-dir override, then DSH_HOME, then ~/.dsh.
 */
export function resolveLedgerPath(env = process.env, home = os.homedir()) {
  const override = typeof env.DSH_CHANNEL_PACK_STATE_DIR === 'string' ? env.DSH_CHANNEL_PACK_STATE_DIR.trim() : ''
  const dshHome = typeof env.DSH_HOME === 'string' ? env.DSH_HOME.trim() : ''
  const root = override !== '' ? override : dshHome !== '' ? dshHome : path.join(home, '.dsh')
  return path.join(root, 'channel-pack', 'token-ledger.json')
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/**
 * Read the ledger from disk and return a Client-safe overview.
 * Never throws: every failure becomes a status the panel can explain.
 */
export async function collectOverview({
  filePath = resolveLedgerPath(), now = Date.now(), retries = 1, retryDelayMs = 40,
} = {}) {
  const base = { generatedAt: now, today: utc8DayKey(now), timezone: 'UTC+8', retentionDays: RETENTION_DAYS }
  let last = null
  for (let attempt = 0; attempt <= retries; attempt++) {
    let raw
    let info
    try {
      ;[raw, info] = await Promise.all([fs.readFile(filePath, 'utf8'), fs.stat(filePath)])
    } catch (error) {
      if (error?.code === 'ENOENT') return { status: 'missing', ...base, schema: '' }
      last = { status: 'error', ...base, error: String(error?.message ?? error).slice(0, 200) }
      if (attempt < retries) await delay(retryDelayMs)
      continue
    }
    const parsed = parseLedgerText(raw)
    if (parsed.ok) {
      return buildOverview(parsed, { now, ledgerUpdatedAt: Number.isFinite(info.mtimeMs) ? info.mtimeMs : null })
    }
    last = { status: 'invalid', reason: parsed.reason, ...base }
    if (attempt < retries) await delay(retryDelayMs)
  }
  return last
}

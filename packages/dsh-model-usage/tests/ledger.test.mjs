import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {
  LEDGER_SCHEMA, RETENTION_DAYS, PERIOD_KEYS, utc8DayKey, parseLedgerText, buildOverview, resolveLedgerPath, collectOverview,
} from '../ledger.js'

const NOW = Date.parse('2026-12-22T06:00:00.000Z') // 14:00 in UTC+8

function bucket(overrides = {}) {
  return {
    requests: 1, reportedRequests: 1, inputTokens: 100, outputTokens: 20, cacheReadTokens: 0, cacheWriteTokens: 0,
    reasoningTokens: 0, errors: 0, ttftSumMs: 200, ttftCount: 1, tpsSum: 50, tpsCount: 1,
    ...overrides,
  }
}

function key(provider, accountId, model, channel = 'direct') {
  return `${channel}|${provider}|${accountId}|${model}`
}

function ledger(days) {
  return { schema: LEDGER_SCHEMA, days }
}

test('day keys follow UTC+8 calendar days', () => {
  assert.equal(utc8DayKey(Date.parse('2026-12-22T15:59:59.999Z')), '2026-12-22')
  assert.equal(utc8DayKey(Date.parse('2026-12-22T16:00:00.000Z')), '2026-12-23')
  assert.equal(utc8DayKey(Date.parse('2026-12-22T06:00:00.000Z')), '2026-12-22')
})

test('parsing rejects malformed ledger text without throwing', () => {
  assert.deepEqual(parseLedgerText('{oops'), { ok: false, reason: 'invalid-json' })
  assert.deepEqual(parseLedgerText('[]'), { ok: false, reason: 'invalid-shape' })
  assert.deepEqual(parseLedgerText('{"days":[]}'), { ok: false, reason: 'invalid-shape' })
  const ok = parseLedgerText(JSON.stringify(ledger({ '2026-12-22': {} })))
  assert.equal(ok.ok, true)
  assert.equal(ok.schema, LEDGER_SCHEMA)
})

test('period windows select the right UTC+8 calendar days', () => {
  const overview = buildOverview(ledger({
    '2026-12-22': { [key('workbuddy', 'a1', 'm-today')]: bucket() },
    '2026-12-21': { [key('workbuddy', 'a1', 'm-yesterday')]: bucket({ requests: 2, reportedRequests: 2, inputTokens: 50, outputTokens: 10, ttftSumMs: 400, tpsSum: 80, tpsCount: 2 }) },
    '2026-12-16': { [key('trae', 'a2', 'm-edge7')]: bucket({ inputTokens: 10, outputTokens: 5 }) },
    '2026-12-15': { [key('trae', 'a2', 'm-outside7')]: bucket({ inputTokens: 7, outputTokens: 3 }) },
    '2026-11-23': { [key('buddy', 'a3', 'm-edge30')]: bucket({ inputTokens: 1, outputTokens: 1 }) },
    '2026-11-22': { [key('buddy', 'a3', 'm-outside30')]: bucket({ inputTokens: 2, outputTokens: 2 }) },
    '2026-09-01': { [key('workbuddy', 'a1', 'm-expired')]: bucket({ requests: 50, reportedRequests: 50, inputTokens: 9999, outputTokens: 9999 }) },
    '2026-12-23': { [key('workbuddy', 'a1', 'm-future')]: bucket({ requests: 77, reportedRequests: 77, inputTokens: 9999, outputTokens: 9999 }) },
    'not-a-day': { [key('workbuddy', 'a1', 'm-bad-day')]: bucket() },
    '2026-02-30': { [key('workbuddy', 'a1', 'm-bad-date')]: bucket() },
  }), { now: NOW })

  assert.equal(overview.status, 'ok')
  assert.equal(overview.timezone, 'UTC+8')
  assert.equal(overview.today, '2026-12-22')
  assert.equal(overview.retentionDays, RETENTION_DAYS)
  assert.deepEqual(Object.keys(overview.periods), PERIOD_KEYS)
  assert.equal(overview.firstDay, '2026-11-22')
  assert.equal(overview.lastDay, '2026-12-22')

  const today = overview.periods.today
  assert.equal(today.totals.requests, 1)
  assert.equal(today.totals.totalTokens, 120)
  assert.equal(today.from, '2026-12-22')
  assert.equal(today.to, '2026-12-22')
  assert.deepEqual(today.byModel.map(row => row.model), ['m-today'])

  const week = overview.periods['7d']
  assert.equal(week.from, '2026-12-16')
  assert.equal(week.to, '2026-12-22')
  assert.equal(week.byDay.length, 7)
  assert.deepEqual(week.byDay.map(day => day.day), ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22'])
  assert.equal(week.totals.requests, 4)
  assert.equal(week.totals.totalTokens, 120 + 60 + 15)
  assert.deepEqual(week.byModel.map(row => row.model), ['m-today', 'm-yesterday', 'm-edge7'])
  assert.equal(week.byDay.find(day => day.day === '2026-12-18').totalTokens, 0)

  const month = overview.periods['30d']
  assert.equal(month.from, '2026-11-23')
  assert.equal(month.byDay.length, 30)
  assert.equal(month.totals.requests, 6)
  assert.equal(month.totals.totalTokens, 120 + 60 + 15 + 10 + 2)

  const all = overview.periods.all
  assert.equal(all.from, '2026-11-22')
  assert.equal(all.to, '2026-12-22')
  assert.equal(all.totals.requests, 7)
  assert.equal(all.totals.totalTokens, 120 + 60 + 15 + 10 + 2 + 4)
  assert.equal(all.byModel.some(row => row.model === 'm-expired' || row.model === 'm-future' || row.model === 'm-bad-day'), false)
})

test('an empty or missing ledger yields zeroed periods and no active days', () => {
  for (const input of [ledger({}), { days: {} }, { schema: 'other', days: { '2026-12-22': {} } }]) {
    const overview = buildOverview(input, { now: NOW })
    assert.equal(overview.status, 'ok')
    assert.equal(overview.dayCount, 0)
    assert.equal(overview.firstDay, null)
    assert.equal(overview.periods.all.from, null)
    assert.equal(overview.periods.today.totals.requests, 0)
    assert.equal(overview.periods.today.totals.cacheHitRate, null)
    assert.equal(overview.periods.today.totals.avgTps, null)
    assert.deepEqual(overview.periods['7d'].byModel, [])
  }
})

test('metrics follow the channel pack definitions and weighted averages', () => {
  const overview = buildOverview(ledger({
    '2026-12-22': {
      [key('workbuddy', 'acct-a', 'shared-model')]: bucket({ requests: 2, reportedRequests: 2, inputTokens: 300, outputTokens: 100, cacheReadTokens: 100, reasoningTokens: 40, errors: 1, ttftSumMs: 1000, ttftCount: 2, tpsSum: 100, tpsCount: 2 }),
      [key('trae', 'acct-b', 'shared-model')]: bucket({ requests: 3, reportedRequests: 2, inputTokens: 100, outputTokens: 50, cacheReadTokens: 50, errors: 0, ttftSumMs: 600, ttftCount: 3, tpsSum: 150, tpsCount: 3 }),
      [key('buddy', 'acct-c', 'other-model', 'gateway')]: bucket({ requests: 1, reportedRequests: 0, inputTokens: 9999, outputTokens: 9999, cacheReadTokens: 9999, reasoningTokens: 9999, ttftSumMs: 9999, ttftCount: 1, tpsSum: 9999, tpsCount: 1 }),
    },
  }), { now: NOW })
  const today = overview.periods.today
  assert.equal(today.totals.requests, 6)
  assert.equal(today.totals.reportedRequests, 4)
  assert.equal(today.totals.inputTokens, 400)
  assert.equal(today.totals.outputTokens, 150)
  assert.equal(today.totals.totalTokens, 550, 'total tokens = input + output; cache reads are not double counted')
  assert.equal(today.totals.cacheReadTokens, 150)
  assert.equal(today.totals.reasoningTokens, 40)
  assert.equal(today.totals.errors, 1)
  assert.equal(today.totals.cacheHitRate, 150 / (400 + 150))
  assert.equal(today.totals.successRate, 5 / 6)
  assert.equal(today.totals.ttftCount, 5)
  assert.equal(today.totals.avgTtftMs, (1000 + 600) / 5)
  assert.equal(today.totals.tpsCount, 5)
  assert.equal(today.totals.avgTps, (100 + 150) / 5)

  const shared = today.byModel.find(row => row.model === 'shared-model')
  assert.deepEqual(shared.providers, ['trae', 'workbuddy'])
  assert.equal(shared.requests, 5)
  assert.equal(shared.totalTokens, 550)
  assert.equal(shared.cacheHitRate, 150 / 550)
  assert.equal(shared.successRate, 4 / 5)
  assert.equal(shared.avgTps, (100 + 150) / 5)
  assert.equal(today.byModel[0].model, 'shared-model', 'models sorted by total tokens descending')

  const other = today.byModel.find(row => row.model === 'other-model')
  assert.equal(other.requests, 1, 'an unreported request still counts as a request, as in the pack dashboard')
  assert.equal(other.reportedRequests, 0)
  assert.equal(other.totalTokens, 0, 'an unreported usage sample contributes no tokens')
  assert.equal(other.avgTps, null, 'speed samples exist only when usage was reported')
  assert.equal(other.avgTtftMs, null)
  assert.equal(other.cacheHitRate, null)
  assert.equal(other.successRate, 1)

  assert.deepEqual(today.byProvider.map(row => row.provider), ['workbuddy', 'trae', 'buddy'])
  assert.deepEqual(today.byProvider[0].models, ['shared-model'])
  assert.equal(today.byAccount.length, 3)
  assert.deepEqual(today.byAccount.find(row => row.accountId === 'acct-a').totalTokens, 400)
})

test('hostile or malformed buckets are sanitized and unknown keys ignored', () => {
  const overview = buildOverview(ledger({
    '2026-12-22': {
      [key('workbuddy', 'a1', 'good')]: { requests: -5, reportedRequests: 2, inputTokens: 12.9, outputTokens: 'x', cacheReadTokens: Infinity, errors: 99, ttftSumMs: -3, ttftCount: 2, tpsSum: 100, tpsCount: 0 },
      'bogus|provider|acct|model': bucket(),
      'direct|only|three': bucket(),
      'direct|provider|acct|model|extra': bucket(),
      [key('workbuddy', 'a1', 'null-bucket')]: null,
      [key('workbuddy', 'a1', 'array-bucket')]: [1, 2, 3],
    },
  }), { now: NOW })
  const totals = overview.periods.today.totals
  assert.equal(totals.requests, 0, 'negative request count is clamped to zero')
  assert.equal(totals.reportedRequests, 2)
  assert.equal(totals.inputTokens, 12)
  assert.equal(totals.outputTokens, 0)
  assert.equal(totals.cacheReadTokens, 0, 'non-finite cache counters are clamped to zero')
  assert.equal(totals.errors, 99, 'the raw error counter is clamped only when computing the success rate')
  assert.equal(totals.successRate, null, 'an inconsistent error count never yields a negative success rate')
  assert.equal(totals.reasoningTokens, 0)
  assert.equal(totals.avgTtftMs, 0, 'negative timing sums are clamped to zero')
  assert.equal(totals.avgTps, null)
  assert.deepEqual(overview.periods.today.byModel.map(row => row.model), ['good'])
})

test('ledger location mirrors the channel pack home resolution', () => {
  assert.equal(resolveLedgerPath({}, 'C:\\Users\\x'), path.join('C:\\Users\\x', '.dsh', 'channel-pack', 'token-ledger.json'))
  assert.equal(resolveLedgerPath({ DSH_HOME: 'D:\\data' }, 'C:\\Users\\x'), path.join('D:\\data', 'channel-pack', 'token-ledger.json'))
  assert.equal(resolveLedgerPath({ DSH_HOME: 'D:\\data', DSH_CHANNEL_PACK_STATE_DIR: ' E:\\state ' }, 'C:\\Users\\x'), path.join('E:\\state', 'channel-pack', 'token-ledger.json'))
})

test('collectOverview reads a real file without modifying it and reports mtime', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-model-usage-test-'))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'token-ledger.json')
  const body = JSON.stringify(ledger({
    '2026-12-22': { [key('workbuddy', 'a1', 'deepseek-v4.1-flash')]: bucket({ inputTokens: 123, outputTokens: 45 }) },
  }), null, 2)
  await fs.writeFile(file, body)
  const before = await fs.stat(file)
  const overview = await collectOverview({ filePath: file, now: NOW, retries: 0 })
  const after = await fs.stat(file)
  assert.equal(overview.status, 'ok')
  assert.equal(overview.schema, LEDGER_SCHEMA)
  assert.equal(overview.periods.today.totals.totalTokens, 168)
  assert.equal(overview.ledgerUpdatedAt, before.mtimeMs)
  assert.equal(await fs.readFile(file, 'utf8'), body)
  assert.equal(after.mtimeMs, before.mtimeMs)
  assert.deepEqual(Object.keys(overview).filter(k => /token|secret|credential/i.test(k)), [])
})

test('collectOverview reports missing, invalid, and unreadable ledgers as statuses', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-model-usage-test-'))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  const missing = await collectOverview({ filePath: path.join(dir, 'nope.json'), now: NOW, retries: 0 })
  assert.equal(missing.status, 'missing')
  assert.equal(missing.today, '2026-12-22')

  const invalidFile = path.join(dir, 'broken.json')
  await fs.writeFile(invalidFile, '{"days":')
  const invalid = await collectOverview({ filePath: invalidFile, now: NOW, retries: 1, retryDelayMs: 1 })
  assert.equal(invalid.status, 'invalid')
  assert.equal(invalid.reason, 'invalid-json')

  const shapeFile = path.join(dir, 'shape.json')
  await fs.writeFile(shapeFile, '{"days":42}')
  assert.equal((await collectOverview({ filePath: shapeFile, now: NOW, retries: 0 })).status, 'invalid')

  const unreadable = await collectOverview({ filePath: dir, now: NOW, retries: 0 })
  assert.equal(unreadable.status, 'error')
  assert.equal(typeof unreadable.error, 'string')
  assert.equal(unreadable.today, '2026-12-22')
})

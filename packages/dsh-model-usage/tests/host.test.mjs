import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { apply } from '../index.js'

function harness() {
  const routes = []
  const effects = []
  const logs = []
  const scoped = {
    webServer: {
      register(route) {
        routes.push(route)
        return () => { routes.splice(routes.indexOf(route), 1) }
      },
    },
    effect(fn, label) { effects.push({ fn, label, dispose: fn() }) },
  }
  const ctx = {
    logger: { info: m => logs.push(m), warn: m => logs.push(m) },
    inject(deps, callback) { assert.deepEqual(deps, ['webServer']); callback(scoped) },
  }
  return { ctx, routes, effects, logs }
}

function mockResponse() {
  const res = {
    status: 0, headers: {}, body: '', headersSent: false,
    writeHead(status, headers) { this.status = status; this.headers = headers; this.headersSent = true },
    end(body) { this.body = body ?? '' },
  }
  return res
}

test('Host registers one authenticated read-only overview route', async () => {
  const h = harness()
  apply(h.ctx)
  assert.equal(h.routes.length, 1)
  const route = h.routes[0]
  assert.equal(route.kind, 'exact')
  assert.equal(route.path, '/api/model-usage/overview')
  assert.equal(typeof route.handler, 'function')
  assert.equal('auth' in route, false, 'the host webserver default (required authentication) applies')
  assert.equal(h.effects.length, 1)
  assert.equal(h.effects[0].label, 'model-usage: overview route')
  assert.equal(h.logs.some(line => line.includes('/api/model-usage/overview')), true)
})

test('GET returns the overview JSON with no-store headers', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-model-usage-host-'))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  await fs.mkdir(path.join(dir, 'channel-pack'))
  await fs.writeFile(path.join(dir, 'channel-pack', 'token-ledger.json'), JSON.stringify({
    schema: 'dsh-codearts-auth/token-ledger/v1',
    days: { '2026-12-22': { 'direct|workbuddy|workbuddy-test|deepseek-v4.1-flash': { requests: 3, reportedRequests: 3, inputTokens: 300, outputTokens: 100, cacheReadTokens: 100, errors: 0, ttftSumMs: 600, ttftCount: 3, tpsSum: 240, tpsCount: 3 } } },
  }))
  const previous = process.env.DSH_CHANNEL_PACK_STATE_DIR
  process.env.DSH_CHANNEL_PACK_STATE_DIR = dir
  t.after(() => {
    if (previous === undefined) delete process.env.DSH_CHANNEL_PACK_STATE_DIR
    else process.env.DSH_CHANNEL_PACK_STATE_DIR = previous
  })
  const h = harness()
  apply(h.ctx)
  const res = mockResponse()
  await h.routes[0].handler({ method: 'GET' }, res)
  assert.equal(res.status, 200)
  assert.equal(res.headers['content-type'], 'application/json; charset=utf-8')
  assert.equal(res.headers['cache-control'], 'no-store')
  assert.equal(res.headers['x-content-type-options'], 'nosniff')
  const payload = JSON.parse(res.body)
  assert.equal(payload.status, 'ok')
  assert.equal(payload.timezone, 'UTC+8')
  assert.equal(payload.schema, 'dsh-codearts-auth/token-ledger/v1')
  const all = payload.periods.all
  assert.equal(all.totals.requests, 3)
  assert.equal(all.totals.totalTokens, 400)
  assert.equal(all.totals.cacheHitRate, 100 / 400)
  assert.equal(all.totals.avgTps, 80)
  assert.equal(all.totals.avgTtftMs, 200)
  assert.deepEqual(all.byModel.map(row => [row.model, row.providers, row.requests]), [['deepseek-v4.1-flash', ['workbuddy'], 3]])
  for (const key of Object.keys(all.totals)) assert.ok(all.totals[key] === null || typeof all.totals[key] === 'number', `${key} must be a number or null`)
  assert.deepEqual(Object.keys(payload).sort(), ['dayCount', 'firstDay', 'generatedAt', 'lastDay', 'ledgerUpdatedAt', 'periods', 'retentionDays', 'schema', 'status', 'timezone', 'today'])
})

test('non-GET methods are rejected and disposing the effect removes the route', async () => {
  const h = harness()
  apply(h.ctx)
  const res = mockResponse()
  await h.routes[0].handler({ method: 'POST' }, res)
  assert.equal(res.status, 405)
  assert.equal(res.headers.allow, 'GET')
  assert.deepEqual(JSON.parse(res.body), { status: 'error', error: 'method not allowed' })
  h.effects[0].dispose()
  assert.equal(h.routes.length, 0)
})

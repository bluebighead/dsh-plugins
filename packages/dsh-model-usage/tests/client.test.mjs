import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const source = fs.readFileSync(path.join(dir, 'client.js'), 'utf8')

function loadModule() {
  let registration
  const styles = []
  const removed = []
  const document = {
    baseURI: 'http://127.0.0.1/',
    documentElement: { lang: 'zh-CN' },
    createElement(tag) { return { tag, attrs: {}, setAttribute(k, v) { this.attrs[k] = v }, textContent: '', remove() { removed.push(this) } } },
    head: { appendChild(node) { styles.push(node) } },
  }
  const window = { __ModuleLoader__: { load(entry) { registration = entry } } }
  const fetchBridge = (...args) => globalThis.fetch(...args)
  vm.runInNewContext(source, { window, document, console, AbortController, TypeError, setTimeout, clearTimeout, fetch: fetchBridge }, { filename: 'client.js' })
  assert.ok(registration, 'the bundle registers itself with the module loader')
  assert.equal(registration.id, 'dsh-model-usage')
  const fakeReact = {
    createElement(type, props, ...children) { return { type, props: props ?? {}, children } },
    Fragment: Symbol('Fragment'),
    useState(initial) { return [typeof initial === 'function' ? initial() : initial, () => {}] }, useEffect() {}, useCallback() {}, useId() {}, useMemo() {}, useRef() {},
    isValidElement(value) { return typeof value === 'object' && value !== null && 'type' in value && 'props' in value && Array.isArray(value.children) },
  }
  const exports = registration.factory((id) => {
    assert.equal(id, 'react', 'only the shell-provided react module is required')
    return fakeReact
  })
  return { exports, registration, document, styles, removed }
}

test('manifest and module declare matching identity and baseline dependencies', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
  const { exports } = loadModule()
  assert.equal(pkg.name, 'dsh-model-usage')
  assert.equal(exports.name, pkg.name)
  assert.equal(pkg.exports['./client'], './client.js')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.equal(pkg.dsh.client.immediately, true)
  assert.equal(pkg.engines.dsh, '^0.3.0-rc.4')
  assert.equal('dependencies' in pkg, false, 'no third-party runtime dependency')
  for (const dep of pkg.dsh.client.inject) assert.match(dep, /^@deepseek-ai\/dsh-client-/)
  for (const file of ['index.js', 'ledger.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'locale/zh.json', 'locale/en.json', 'README.md']) {
    assert.ok(fs.existsSync(path.join(dir, file)), `${file} exists`)
  }
  const patch = fs.readFileSync(path.join(dir, 'cordis.patch.yml'), 'utf8')
  assert.match(patch, /id: model-usage/)
  assert.match(patch, /name: dsh-model-usage/)
})

test('both dictionaries cover the same keys and contain no empty copy', () => {
  const { exports } = loadModule()
  const { DICT } = exports.__test
  const zh = Object.keys(DICT.zh).sort()
  const en = Object.keys(DICT.en).sort()
  assert.deepEqual(zh, en)
  for (const lang of ['zh', 'en']) {
    for (const key of zh) {
      const value = DICT[lang][key]
      assert.equal(typeof value, 'string', `${lang}.${key} is text`)
      assert.ok(value.trim().length > 0, `${lang}.${key} is non-empty`)
      assert.equal(/[\u200b\ufeff]/.test(value), false, `${lang}.${key} has no zero-width characters`)
    }
  }
  // Every placeholder in one language must exist in the other.
  const placeholders = text => [...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort()
  for (const key of zh) assert.deepEqual(placeholders(DICT.zh[key]), placeholders(DICT.en[key]), `placeholders match for ${key}`)
  assert.equal(DICT.zh.panel, '模型用量')
  assert.equal(DICT.en.panel, 'Model usage')
})

test('styles use only plugin classes, host theme tokens and no literal colours', () => {
  const { exports } = loadModule()
  const { CSS } = exports.__test
  const defined = new Set([...CSS.matchAll(/\.(mu_[A-Za-z0-9_]+)/g)].map(m => m[1]))
  const used = new Set([...source.matchAll(/'((?:mu_[A-Za-z0-9_]+\s*)+)'/g)].flatMap(m => m[1].trim().split(/\s+/)))
  assert.deepEqual([...used].filter(name => !defined.has(name)), [], 'every referenced class is defined')
  assert.equal(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/.test(CSS), false, 'no literal colours in styles')
  const allowed = new Set(['--mu-inset', '--dsh-frame-top-clearance'])
  for (const match of CSS.matchAll(/var\((--[a-z0-9-]+)/g)) {
    if (allowed.has(match[1])) continue
    assert.match(match[1], /^--dsw-(alias|radius)-/, `theme token ${match[1]}`)
  }
  assert.equal(/@import|url\(/.test(CSS), false, 'styles load no external resources')
  assert.equal(/dsh-client-ui-primitives|@deepseek-ai\/dsh-client-ui/.test(source), false, 'no Harness Client package import')
})

test('icon is a small self-contained, script-free SVG', () => {
  const icon = fs.readFileSync(path.join(dir, 'icon.svg'), 'utf8')
  assert.ok(Buffer.byteLength(icon) <= 256 * 1024)
  assert.match(icon, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="36" height="36" viewBox="0 0 36 36">/)
  assert.equal(/<script|<style|<image|<foreignObject|\son\w+=|<text/i.test(icon), false)
  const svgPath = path.join(dir, 'icon.svg')
  assert.equal(fs.statSync(svgPath).isFile(), true)
})

test('apply registers a sidebar entry and its main panel as owned effects', () => {
  const { exports, styles, removed } = loadModule()
  const effects = []
  const injections = []
  const registered = []
  const dictionaries = []
  const ctx = {
    locale: {
      bind(ns) { return (key) => `${ns}:${key}` },
      register(ns, dicts) { dictionaries.push({ ns, dicts }); return () => {} },
    },
    effect(fn, label) { effects.push({ label, dispose: fn() }) },
    slots: {
      inject(slot, callback) { injections.push(slot); return callback() },
      register(options, component) { registered.push({ options, component }); return () => {} },
    },
  }
  exports.apply(ctx)
  assert.deepEqual(injections, ['sidebar.panellist', 'main'])
  assert.deepEqual(registered.map(r => [r.options.name, r.options.id ?? r.options.key, r.options.order, r.options.locale]), [
    ['sidebar.panellist', 'model-usage', 5, 'modelUsage'],
    ['main', 'model-usage', undefined, 'modelUsage'],
  ])
  assert.equal(registered[0].options.label(), 'modelUsage:panel')
  assert.equal(typeof registered[0].component, 'function')
  assert.equal(typeof registered[1].component, 'function')
  assert.equal(dictionaries.length, 1)
  assert.deepEqual(Object.keys(dictionaries[0].dicts).sort(), ['en', 'zh'])
  assert.equal(styles.length, 1)
  assert.equal(styles[0].tag, 'style')
  assert.equal(styles[0].attrs['data-plugin'], 'dsh-model-usage')
  const injected = registered[1].options.inject()
  assert.equal(typeof injected.loadOverview, 'function')
  assert.equal(typeof injected.loadRecent, 'function')
  for (const effect of effects) effect.dispose()
  assert.equal(styles[0].remove !== undefined, true)
  assert.equal(removed.length, 1, 'style is removed when the plugin effect is disposed')
})

test('formatters handle real values, empty samples and invalid input', () => {
  const { exports } = loadModule()
  const t = exports.__test
  assert.equal(t.fmtInt(1234567, 'en-US'), '1,234,567')
  assert.equal(t.fmtInt(undefined, 'en-US'), '—')
  assert.equal(t.fmtCompact(1501000, 'zh-CN'), '150.1万')
  assert.equal(t.fmtCompact(1501000, 'en-US'), '1.5M')
  assert.equal(t.fmtPct(0.968), '96.8%')
  assert.equal(t.fmtPct(0.9999), '99.9%', 'a rate below 100% is never rounded up to 100%')
  assert.equal(t.fmtPct(1), '100%')
  assert.equal(t.fmtPct(2000 / 2001), '99.9%', 'one failure in 2001 requests never shows as 100%')
  assert.equal(t.fmtPct(0), '0%')
  assert.equal(t.fmtPct(0.0004), '<0.1%')
  assert.equal(t.fmtPct(null), '—')
  assert.equal(t.fmtPct(Number.NaN), '—')
  assert.equal(t.fmtDuration(2592.3, 'en-US'), '2.59 s')
  assert.equal(t.fmtDuration(850, 'en-US'), '850 ms')
  assert.equal(t.fmtDuration(0, 'en-US'), '—')
  assert.equal(t.fmtTps(318.47, 'en-US'), '318.5 tok/s')
  assert.equal(t.fmtTps(null, 'en-US'), '—')
  // fmtClock uses the runtime's own calendar/time zone; CI and desktop can
  // differ, so compare against this environment's local wall clock.
  const instant = Date.parse('2026-12-22T06:07:09.000Z')
  const local = new Date(instant)
  const pad = n => String(n).padStart(2, '0')
  assert.equal(t.fmtClock(instant), `${pad(local.getHours())}:${pad(local.getMinutes())}:${pad(local.getSeconds())}`)
  assert.equal(t.fmtClock(Number.NaN), '—')
  assert.equal(t.providerLabel('workbuddy', 'zh'), 'WorkBuddy 国际版')
  assert.equal(t.providerLabel('workbuddy', 'en'), 'WorkBuddy (Global)')
  assert.equal(t.providerLabel('some-new-provider', 'zh'), 'some-new-provider')
  assert.equal(t.providerLabel('', 'zh'), '—')
  assert.equal(t.classifyError({ status: 401 }), 'unauthorized')
  assert.equal(t.classifyError({ status: 403 }), 'unauthorized')
  assert.equal(t.classifyError({ status: 404 }), 'unavailable')
  assert.equal(t.classifyError({ status: 500 }), 'server')
  assert.equal(t.classifyError(new Error('invalid response')), 'server')
  assert.equal(t.classifyError({ code: 'timeout' }), 'timeout')
  assert.equal(t.classifyError(new TypeError('fetch failed')), 'network')
  assert.equal(t.rangeText({ from: '2026-12-22', to: '2026-12-22' }), '2026-12-22')
  assert.equal(t.rangeText({ from: '2026-12-16', to: '2026-12-22' }), '2026-12-16 – 2026-12-22')
  assert.equal(t.rangeText({ from: null, to: null }), '')
  assert.equal(t.detectLang(Object.assign(() => '', { locale: 'zh-CN' })), 'zh')
  assert.equal(t.detectLang(Object.assign(() => '', { locale: 'en-US' })), 'en')
  assert.equal(t.tr(k => `value-of-${k}:{y}`, 'k', { y: 'Y' }), 'value-of-k:Y')
})

test('data loader calls the local API and the channel-pack RPC with the right shapes', async () => {
  const { exports } = loadModule()
  const { createApi } = exports.__test
  const calls = []
  const rpcCalls = []
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init })
    return { ok: true, status: 200, async json() { return { status: 'ok', periods: {} } } }
  }
  try {
    const api = createApi({ connection: { rpc: { async call(...args) { rpcCalls.push(args); return { ok: true, value: { snapshot: { entries: Array.from({ length: 20 }, (_, i) => ({ ts: i })) } } } } } } })
    const overview = await api.loadOverview(new AbortController().signal)
    assert.equal(overview.status, 'ok')
    assert.equal(calls.length, 1)
    assert.equal(calls[0].url, '/api/model-usage/overview')
    assert.equal(calls[0].init.method, 'GET')
    assert.equal(calls[0].init.cache, 'no-store')
    assert.equal(calls[0].init.redirect, 'error')
    const recent = await api.loadRecent(new AbortController().signal)
    assert.equal(recent.length, 12, 'recent requests are capped at twelve')
    assert.equal(rpcCalls.length, 1)
    assert.equal(rpcCalls[0][0], '/api')
    assert.equal(rpcCalls[0][1], 'channel-pack')
    assert.equal(JSON.stringify(rpcCalls[0][2]), JSON.stringify({ method: 'usage.tokenLedger', payload: { limit: 12 } }))
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('recent-requests states are explicit instead of silently hiding the section', () => {
  const { exports } = loadModule()
  const t = exports.__test
  const translate = key => t.DICT.zh[key] ?? key
  const textOf = node => node == null ? '' : typeof node === 'string' || typeof node === 'number' ? String(node)
    : Array.isArray(node) ? node.map(textOf).join(' ') : node.type === Symbol.for('Fragment') || typeof node.type === 'function'
      ? textOf(node.type(node.props))
      : textOf(node.children)
  const status = (node) => { let found = null; const walk = n => { if (Array.isArray(n)) { n.forEach(walk); return } if (!n || typeof n !== 'object') return; if (n.props?.role === 'status' || n.props?.role === 'note') { found = n; return } if (typeof n.type === 'function' && n.type !== Symbol.for('Fragment')) { walk(n.type(n.props)); return } walk(n.children) }; walk(node); return found }
  const render = (recentStatus, recent) => t.RecentBlock({ status: recentStatus, entries: recent, t: translate, tag: 'zh-CN', lang: 'zh' })

  const unavailable = render('unavailable', [])
  assert.match(textOf(unavailable), /最近请求暂不可用，上方汇总仍为最新数据/)
  assert.match(textOf(status(unavailable)), /下次刷新时会重试/)

  const empty = render('ready', [])
  assert.match(textOf(status(empty)), /本次运行尚未记录请求/)
  assert.match(textOf(status(empty)), /已保存的历史账本/)

  const loading = render('loading', [])
  assert.match(textOf(status(loading)), /正在读取用量/)

  const failedEntry = { ts: Date.parse('2026-12-22T06:00:00.000Z'), model: 'deepseek-v4.1-flash', provider: 'workbuddy', durationMs: 850, usageReported: false, inputTokens: 0, outputTokens: 0, error: 'upstream rate limited (429)' }
  const okEntry = { ts: Date.parse('2026-12-22T06:01:00.000Z'), model: 'deepseek-v4.1-flash', provider: 'workbuddy', durationMs: 2592, usageReported: true, inputTokens: 1234, outputTokens: 56 }
  const table = render('ready', [failedEntry, okEntry])
  const note = status(table)
  assert.ok(note, 'the failure reason is rendered in the table body')
  assert.equal(note.props.role, 'note')
  assert.equal(textOf(note), 'upstream rate limited (429)', 'the reason is visible text, not a hover-only title')
  assert.match(textOf(table), /失败/)
  assert.match(textOf(table), /成功/)
  assert.match(textOf(table), /1,234/)
})

test('daily trend bars are real buttons with a persistent day readout', () => {
  const { exports } = loadModule()
  const t = exports.__test
  const translate = key => t.DICT.en[key] ?? key
  const days = [
    { day: '2026-12-20', requests: 2, inputTokens: 100, outputTokens: 40, totalTokens: 140 },
    { day: '2026-12-21', requests: 5, inputTokens: 500, outputTokens: 200, totalTokens: 700 },
    { day: '2026-12-22', requests: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0 },
  ]
  const tree = t.TrendSection({ days, t: translate, tag: 'en-US', lang: 'en' })
  const buttons = []
  const walk = node => { if (Array.isArray(node)) { node.forEach(walk); return } if (!node || typeof node !== 'object') return; if (node.type === 'button') buttons.push(node); walk(node.children) }
  walk(tree)
  assert.equal(buttons.length, 3, 'every day is focusable, including zero-usage days')
  assert.deepEqual(buttons.map(button => button.props['data-day']), ['2026-12-20', '2026-12-21', '2026-12-22'])
  assert.equal(buttons.filter(button => button.props['aria-pressed'] === 'true').length, 1)
  const peak = buttons.find(button => button.props['aria-pressed'] === 'true')
  assert.equal(peak.props['data-day'], '2026-12-21', 'the peak day is selected initially')
  assert.match(peak.props['aria-label'], /Total tokens 700/)
  assert.equal(typeof peak.props.onClick, 'function')
  const text = JSON.stringify(tree, (key, value) => typeof value === 'function' ? undefined : value)
  assert.match(text, /mu_dayDetail/, 'a readout below the chart carries the selected day numbers')
  assert.match(text, /Total tokens 700/)
})

test('data loader surfaces HTTP statuses and rejects malformed payloads', async () => {
  const { exports } = loadModule()
  const { createApi } = exports.__test
  const originalFetch = globalThis.fetch
  try {
    globalThis.fetch = async () => ({ ok: false, status: 401, async json() { return { error: 'unauthorized' } } })
    await assert.rejects(createApi({}).loadOverview(), error => error.status === 401)
    globalThis.fetch = async () => ({ ok: true, status: 200, async json() { return { unexpected: true } } })
    await assert.rejects(createApi({}).loadOverview(), /invalid response/)
    globalThis.fetch = async () => ({ ok: true, status: 200, async json() { throw new SyntaxError('bad json') } })
    await assert.rejects(createApi({}).loadOverview(), /invalid response/)
    await assert.rejects(createApi({}).loadRecent(), /rpc-unavailable/)
    await assert.rejects(createApi({ connection: { rpc: { async call() { return { ok: false, error: { message: 'nope' } } } } } }).loadRecent(), /nope/)
    const viaGet = createApi({ get() { return { rpc: { async call() { return { ok: true, value: { snapshot: {} } } } } } } })
    assert.equal((await viaGet.loadRecent()).length, 0)
  } finally {
    globalThis.fetch = originalFetch
  }
})

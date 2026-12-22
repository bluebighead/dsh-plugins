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
  const document = {
    baseURI: 'http://127.0.0.1/',
    documentElement: { lang: 'zh-CN' },
    createElement(tag) {
      return {
        tag,
        attrs: {},
        setAttribute(k, v) { this.attrs[k] = v },
        getAttribute(k) { return this.attrs[k] ?? null },
        appendChild(child) { (this.children ??= []).push(child) },
        classList: { add() {}, remove() {} },
        textContent: '',
      }
    },
    head: { appendChild(node) { styles.push(node) } },
    querySelector() { return null },
    querySelectorAll() { return [] },
  }
  const window = { __ModuleLoader__: { load(entry) { registration = entry } }, document }
  const sandbox = {
    window,
    document,
    console,
    setTimeout,
    clearTimeout,
    Promise,
    MutationObserver: function () { this.observe = () => {}; this.disconnect = () => {} },
    AbortController,
    fetch: (...args) => globalThis.fetch(...args),
    navigator: { language: 'zh-CN' },
  }
  vm.runInNewContext(source, sandbox, { filename: 'client.js' })
  assert.ok(registration, 'module registers with the loader')
  assert.equal(registration.id, 'dsh-model-selection-balances')
  const fakeReact = {
    createElement(type, props, ...children) { return { type, props: props ?? {}, children } },
    useState() {}, useEffect() {}, useSyncExternalStore(fn) { return fn?.() ?? null },
  }
  const exports = registration.factory((id) => {
    assert.equal(id, 'react')
    return fakeReact
  })
  return { exports, registration, styles, document }
}

test('manifest declares a web client bundle with matching identity', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
  const { exports } = loadModule()
  assert.equal(pkg.name, 'dsh-model-selection-balances')
  assert.equal(exports.name, pkg.name)
  assert.equal(JSON.stringify(exports.inject), JSON.stringify(['slots', 'locale']))
  assert.equal(pkg.exports['./client'], './client.js')
  assert.equal(pkg.engines.dsh, '^0.3.0-rc.4')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.equal(pkg.dsh.client.immediately, true)
  assert.equal('dependencies' in pkg, false)
  for (const dep of pkg.dsh.client.inject) assert.match(dep, /^@deepseek-ai\/dsh-client-/)
  const patch = fs.readFileSync(path.join(dir, 'cordis.patch.yml'), 'utf8')
  assert.match(patch, /id: model-selection-balances/)
  assert.match(patch, /name: dsh-model-selection-balances/)
  for (const file of ['index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'locale/zh.json', 'locale/en.json', 'README.md']) {
    assert.ok(fs.existsSync(path.join(dir, file)), `${file} exists`)
  }
})

test('dictionaries and provider names cover both languages', () => {
  const { exports } = loadModule()
  const { DICT, PROVIDERS, providerName } = exports.__test
  const zh = Object.keys(DICT.zh).sort()
  const en = Object.keys(DICT.en).sort()
  assert.deepEqual(zh, en)
  for (const key of zh) {
    assert.ok(DICT.zh[key].trim(), `zh.${key}`)
    assert.ok(DICT.en[key].trim(), `en.${key}`)
  }
  assert.equal(providerName('workbuddy', 'zh'), 'WorkBuddy 国际版')
  assert.equal(providerName('workbuddy', 'en'), 'WorkBuddy (Global)')
  assert.equal(providerName('buddy', 'zh'), 'WorkBuddy 国内版')
  assert.equal(providerName('deepseek-account', 'zh'), 'DeepSeek 账号')
  assert.equal(providerName('some-new-channel', 'zh'), 'some-new-channel')
  assert.equal(providerName('workbuddy', 'zh', '自定义名称'), '自定义名称')
})

test('credit units and formatting match the free-model dashboard', () => {
  const { exports } = loadModule()
  const { creditUnit, supportsBalance, compact, totalOf, balanceText, DICT } = exports.__test
  assert.equal(creditUnit('workbuddy'), 'credit')
  assert.equal(creditUnit('cline'), 'dollars')
  assert.equal(creditUnit('zcode'), 'tokens')
  assert.equal(creditUnit('gemini'), 'quota')
  assert.equal(supportsBalance('workbuddy'), true)
  assert.equal(supportsBalance('deepseek-account'), false)
  assert.equal(compact(0), '0')
  assert.equal(compact(999), '999')
  assert.equal(compact(1234), '1.2K')
  assert.equal(compact(12_345), '12K')
  assert.equal(compact(1_500_000), '1.5M')
  assert.equal(totalOf(123), 123)
  assert.equal(totalOf({ total: 456, packages: [] }), 456)
  assert.equal(totalOf(null), null)
  assert.equal(totalOf({ total: NaN }), null)
  const t = k => DICT.zh[k] ?? k
  assert.equal(balanceText(t, { total: 1234, known: 2, unit: 'credit' }, 'workbuddy'), '积分 1.2K')
  assert.equal(balanceText(t, { total: 12.5, known: 1, unit: 'dollars' }, 'cline'), '$12.50')
  assert.equal(balanceText(t, { total: 3, known: 1, unit: 'dollars' }, 'cline'), '$3')
  assert.equal(balanceText(t, { total: 3, known: 3, unit: 'quota' }, 'gemini'), '3 个账号')
  assert.equal(balanceText(t, { total: 0, known: 0, unit: 'credit' }, 'workbuddy'), '—')
  assert.equal(balanceText(t, null, 'workbuddy'), '…')
  assert.equal(balanceText(t, { total: 999, known: 1 }, 'deepseek-account'), '—', 'non-channels show no balance')
})

test('styles only use theme tokens and contain no literal colours', () => {
  const { exports } = loadModule()
  const { CSS } = exports.__test
  assert.equal(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/.test(CSS), false)
  assert.equal(/url\(|@import/.test(CSS), false)
  for (const match of CSS.matchAll(/var\((--[a-z0-9-]+)/g)) {
    assert.match(match[1], /^--dsw-(alias|radius)-/, `theme token ${match[1]}`)
  }
  assert.match(CSS, /\[data-model-menu\] \[data-menu-group\]/)
  assert.match(CSS, /\.msb_chip/)
  const icon = fs.readFileSync(path.join(dir, 'icon.svg'), 'utf8')
  assert.match(icon, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
  assert.equal(/<script|<style|<image|<foreignObject|\son\w+=|<text/i.test(icon), false)
})

test('balance store reads channel RPC once and caches the result', async () => {
  const { exports } = loadModule()
  const calls = []
  const connection = {
    rpc: {
      async call(...args) {
        calls.push(args)
        return {
          ok: true,
          value: { accounts: [
            { accountId: 'a', balance: { total: 100 } },
            { accountId: 'b', balance: { total: 250.4 } },
            { accountId: 'c', balance: null, error: 'upstream' },
          ] },
        }
      },
    },
  }
  const ctx = { get(name) { return name === 'connection' ? connection : undefined } }
  const store = exports.__test.createBalanceStore(ctx)
  const first = await store.read('workbuddy')
  assert.equal(first.total, 350.4)
  assert.equal(first.known, 2)
  assert.equal(first.accounts, 3)
  assert.equal(first.errors, 1)
  assert.equal(first.unit, 'credit')
  const cached = store.peek('workbuddy')
  assert.equal(JSON.stringify(cached), JSON.stringify(first), 'cached value is reused within 90 seconds')
  assert.equal(calls.length, 1, 'cached read issues no new RPC')
  assert.equal(calls.length, 1)
  assert.equal(await store.read('deepseek-account'), null, 'no RPC for non-channel providers')
  assert.equal(calls.length, 1)
  const forced = await store.read('workbuddy', true)
  assert.equal(calls.length, 2)
  assert.equal(forced.total, 350.4)
  assert.equal(calls[0][0], '/api', 'the channel is the /api RPC channel')
  assert.equal(calls[0][1], 'channel-pack')
  assert.equal(JSON.stringify(calls[0][2]), JSON.stringify({ method: 'usage.badge', payload: { provider: 'workbuddy' } }))
})

test('balance store reports missing connections without throwing', async () => {
  const { exports } = loadModule()
  const store = exports.__test.createBalanceStore({})
  var none = await store.read('workbuddy')
  assert.equal(none?.failed, true, 'a failed read resolves to the failed state')
  const failing = exports.__test.createBalanceStore({
    get() { return { rpc: { async call() { throw new Error('offline') } } } },
  })
  var failed = await failing.read('workbuddy')
  assert.equal(failed?.failed, true)
  assert.equal(JSON.stringify(failing.peek('workbuddy')), JSON.stringify(failed), 'failures are cached briefly')
})

test('selection store only notifies on real changes', () => {
  const { exports } = loadModule()
  const selection = exports.__test.createSelectionStore()
  let notifications = 0
  const off = selection.subscribe(() => { notifications++ })
  assert.equal(JSON.stringify(selection.get()), JSON.stringify({ provider: null, name: null }))
  selection.set('workbuddy', 'WorkBuddy 国际版')
  assert.equal(notifications, 1)
  selection.set('workbuddy', 'WorkBuddy 国际版')
  assert.equal(notifications, 1)
  selection.set('deepseek-account', 'DeepSeek 账号')
  assert.equal(notifications, 2)
  off()
  selection.set('buddy', 'WorkBuddy 国内版')
  assert.equal(notifications, 2)
})

test('apply registers a toolbar chip and a background menu observer', () => {
  const { exports } = loadModule()
  const effects = []
  const registrations = []
  const injections = []
  const dictionaries = []
  const ctx = {
    locale: {
      bind(ns) { return (key) => `${ns}:${key}` },
      register(ns, dicts) { dictionaries.push({ ns, dicts }); return () => {} },
    },
    effect(fn, label) { effects.push({ label, dispose: fn() }) },
    slots: {
      inject(slot, callback) { injections.push(slot); return callback() },
      register(options, component) { registrations.push({ options, component }); return () => {} },
    },
    get(name) { return name === 'connection' ? { rpc: { async call() { return { ok: true, value: { accounts: [] } } } } } : undefined },
  }
  exports.apply(ctx)
  assert.deepEqual(injections, ['conversation.input.right'])
  assert.equal(registrations.length, 1)
  assert.equal(registrations[0].options.id, 'model-selection-balances')
  assert.equal(registrations[0].options.order, -1)
  assert.equal(registrations[0].options.label(), 'modelSelectionBalances:title')
  assert.equal(typeof registrations[0].component, 'function')
  assert.equal(dictionaries[0].ns, 'modelSelectionBalances')
  assert.deepEqual(Object.keys(dictionaries[0].dicts).sort(), ['en', 'zh'])
  assert.equal(effects.length, 3)
  assert.deepEqual(effects.map(e => e.label), [
    'model-selection-balances: dictionaries',
    'model-selection-balances: toolbar chip',
    'model-selection-balances: menu decorator',
  ])
  for (const effect of effects) effect.dispose()
})

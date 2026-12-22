/* dsh-model-selection-balances — browser half.
 *
 * Hand-written bundle: only `react` is required from the shell. Provider
 * display names and credit balances come from the same read-only
 * `channel-pack` RPC used by dsh-free-model's own settings page. No
 * credentials, no writes, no dependency on another package's TypeScript.
 *
 * The shipped model picker already renders a provider-grouped menu; this
 * plugin does not replace it. It decorates the existing menu groups with a
 * subdued highlight background, a balance badge beside each provider name,
 * and a matching provider/balance chip immediately left of the composer's
 * model selector. Only the toolbar chip uses a slot; menu decoration is a
 * scoped, idempotent DOM enhancement of the open menu.
 */
(function (entry) {
  'use strict'

  var NS = 'modelSelectionBalances'
  // Channel and endpoint for the connection RPC: the usage plugin proves this
  // exact pair works from a client plugin (`call('/api', 'channel-pack', …)`).
  var RPC_CHANNEL = '/api'
  var RPC_ENDPOINT = 'channel-pack'
  // `usage.badge` is the same data as `credits.balances` but with a Host-side
  // TTL cache and the exact same source as Harness' own composer badge.
  var RPC_METHOD = 'usage.badge'
  var CACHE_MS = 90_000
  var STALE_MS = 5 * 60_000

  // Channel ids from CHANNEL_PROVIDERS (dsh-free-model). The catalog group id
  // is used verbatim when it is not in this map.
  var PROVIDERS = {
    codearts: { zh: 'CodeArts', en: 'CodeArts' },
    'deepseek-account': { zh: 'DeepSeek 账号', en: 'DeepSeek account' },
    'deepseek-official': { zh: 'DeepSeek 官方', en: 'DeepSeek official' },
    buddy: { zh: 'WorkBuddy 国内版', en: 'WorkBuddy (CN)' },
    workbuddy: { zh: 'WorkBuddy 国际版', en: 'WorkBuddy (Global)' },
    lobsterai: { zh: 'LobsterAI', en: 'LobsterAI' },
    qoder: { zh: 'Qoder', en: 'Qoder' },
    qodercn: { zh: 'Qoder CN', en: 'Qoder CN' },
    trae: { zh: 'TRAE', en: 'TRAE' },
    cline: { zh: 'Cline', en: 'Cline' },
    loomy: { zh: 'Loomy', en: 'Loomy' },
    raccoon: { zh: 'Raccoon', en: 'Raccoon' },
    minimax: { zh: 'MiniMax Code', en: 'MiniMax Code' },
    zcode: { zh: 'ZCode', en: 'ZCode' },
    gemini: { zh: 'Gemini', en: 'Gemini' },
    officeace: { zh: 'OfficeAce', en: 'OfficeAce' },
    accio: { zh: 'Accio Work', en: 'Accio Work' },
    doubao: { zh: '豆包', en: 'Doubao' },
  }

  // Credit display units, mirroring dsh-free-model's CHANNEL_CREDITS.
  var CREDIT_UNITS = {
    codearts: 'credit',
    buddy: 'credit',
    workbuddy: 'credit',
    lobsterai: 'credit',
    qoder: 'credit',
    qodercn: 'credit',
    trae: 'credit',
    cline: 'dollars',
    loomy: 'credit',
    raccoon: 'credit',
    minimax: 'credit',
    zcode: 'tokens',
    gemini: 'quota',
    officeace: 'credit',
    accio: 'credit',
    doubao: 'credit',
  }

  var DICT = {
    zh: {
      title: '模型选择渠道与积分',
      'label.credits': '积分',
      'label.quota': '额度',
      'label.loading': '查询中',
      'label.none': '无数据',
      'label.unavailable': '余额暂不可用',
      'label.refresh': '点击重试查询余额',
      'label.models': '个模型',
      'label.accounts': '个账号',
      'footer.note': '渠道与积分来自 dsh-free-model 本地账号池，仅用于查看；积分可能延迟更新。',
    },
    en: {
      title: 'Provider & credits in model picker',
      'label.credits': 'Credits',
      'label.quota': 'Quota',
      'label.loading': 'Loading',
      'label.none': 'No data',
      'label.unavailable': 'Unavailable',
      'label.refresh': 'Click to retry balance',
      'label.models': 'models',
      'label.accounts': 'accounts',
      'footer.note': 'Providers and credits come from the dsh-free-model local account pool; values may be delayed.',
    },
  }

  var CSS = [
    /* Subdued block highlight for each provider group in the model menu. */
    '[data-model-menu] [data-menu-group] {',
    '  margin: 3px 4px 5px;',
    '  padding: 3px 4px 5px;',
    '  border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l2) 72%, var(--dsw-alias-brand-primary) 28%);',
    '  border-radius: var(--dsw-radius-lg);',
    '  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-layer-1)) 92%, var(--dsw-alias-brand-primary) 8%);',
    '}',
    '[data-model-menu] [data-menu-group] + [data-menu-group] { margin-top: 7px; }',
    '[data-model-menu] [data-menu-group-heading] {',
    '  display: flex;',
    '  align-items: center;',
    '  gap: 6px;',
    '  min-width: 0;',
    '  padding: 4px 7px 5px;',
    '  color: var(--dsw-alias-label-primary);',
    '  font-size: 11px;',
    '  font-weight: 500;',
    '  line-height: 16px;',
    '}',
    '[data-model-menu] [data-menu-group-heading][data-stuck] {',
    '  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-layer-1)) 92%, var(--dsw-alias-brand-primary) 8%);',
    '}',
    '.msb_balance, .msb_modelCount {',
    '  display: inline-flex;',
    '  align-items: center;',
    '  flex: none;',
    '  padding: 0 6px;',
    '  border: 1px solid var(--dsw-alias-border-l1);',
    '  border-radius: var(--dsw-radius-md);',
    '  color: var(--dsw-alias-label-secondary);',
    '  font-size: 10px;',
    '  line-height: 16px;',
    '  font-weight: 400;',
    '  font-variant-numeric: tabular-nums;',
    '  white-space: nowrap;',
    '}',
    '.msb_balance b { color: var(--dsw-alias-label-primary); font-weight: 500; }',
    '.msb_balanceEmpty { opacity: 0.65; }',
    '.msb_modelCount { border-color: transparent; padding-left: 0; }',
    /* Toolbar chip immediately left of the model selector. */
    '.msb_chip {',
    '  display: inline-flex;',
    '  align-items: center;',
    '  gap: 5px;',
    '  max-width: 220px;',
    '  min-width: 0;',
    '  height: 28px;',
    '  padding: 0 8px;',
    '  border: 1px solid var(--dsw-alias-border-l1);',
    '  border-radius: var(--dsw-radius-sm);',
    '  background: color-mix(in srgb, var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-layer-1)) 92%, var(--dsw-alias-brand-primary) 8%);',
    '  color: var(--dsw-alias-label-secondary);',
    '  font-size: 11px;',
    '  line-height: 16px;',
  '  cursor: default;',
  '  cursor: pointer;',
    '  white-space: nowrap;',
    '}',
    '.msb_chipName {',
    '  min-width: 0;',
    '  overflow: hidden;',
    '  text-overflow: ellipsis;',
    '  color: var(--dsw-alias-label-primary);',
    '  font-weight: 500;',
    '}',
    '.msb_chip b { color: var(--dsw-alias-label-primary); font-weight: 500; font-variant-numeric: tabular-nums; }',
    '.msb_sep { color: var(--dsw-alias-label-dimmed); }',
    '@media (max-width: 760px) {',
    '  .msb_chip { max-width: 120px; }',
    '  .msb_chipName { max-width: 62px; }',
    '}',
  ].join('\n')

  function detectLang(t) {
    var locale = t && t.locale
    if (typeof locale === 'string') return locale.toLowerCase().slice(0, 2) === 'zh' ? 'zh' : 'en'
    if (typeof document !== 'undefined' && document.documentElement) {
      var lang = document.documentElement.lang || ''
      if (lang.toLowerCase().slice(0, 2) === 'zh') return 'zh'
      if (lang.toLowerCase().slice(0, 2) === 'en') return 'en'
    }
    if (typeof navigator !== 'undefined' && typeof navigator.language === 'string') {
      return navigator.language.toLowerCase().slice(0, 2) === 'zh' ? 'zh' : 'en'
    }
    return 'zh'
  }

  function providerName(id, lang, fallback) {
    if (fallback) return String(fallback)
    var entry = PROVIDERS[String(id || '')]
    if (!entry) return String(id || '')
    return entry[lang] || entry.zh || entry.en || String(id)
  }

  function creditUnit(provider) {
    return CREDIT_UNITS[String(provider || '')] || 'credit'
  }

  /** Only dsh-free-model channels have a channel-pack credit balance. */
  function supportsBalance(provider) {
    return Object.prototype.hasOwnProperty.call(CREDIT_UNITS, String(provider || ''))
  }

  function compact(value) {
    var n = Math.round(Number(value) || 0)
    if (n >= 1_000_000) return (n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1) + 'M'
    if (n >= 1000) return (n / 1000).toFixed(n >= 10_000 ? 0 : 1) + 'K'
    return String(n)
  }

  /** Normalize the channel-pack balance shapes (number, or {total, ...}). */
  function totalOf(balance) {
    if (typeof balance === 'number' && Number.isFinite(balance)) return balance
    if (balance && typeof balance === 'object' && Number.isFinite(balance.total)) return balance.total
    return null
  }

  function balanceText(t, value, provider) {
    if (!supportsBalance(provider)) return '—'
    if (value === undefined || value === null) return '…'
    if (value.failed) return '—'
    if (value.known === 0) return '—'
    var unit = value.unit || creditUnit(provider)
    if (unit === 'quota') return value.known + ' ' + t('label.accounts')
    if (unit === 'dollars') {
      // Dollar balances are small; two decimals beat K/M compaction.
      var dollars = Number(value.total) || 0
      return '$' + dollars.toFixed(2).replace(/\.00$/, '')
    }
    return t('label.credits') + ' ' + compact(value.total)
  }

  /**
   * Observable balance cache. Reads are lazy: only providers that are visible
   * in the open menu or currently selected are queried. Each provider is
   * cached for 90 seconds, matching dsh-free-model's own balance card.
   */
  function createBalanceStore(ctx) {
    var cache = new Map()
    var listeners = new Set()
    var inflight = new Map()

    function getConnection() {
      try { return ctx?.connection ?? ctx?.get?.('connection') } catch { return undefined }
    }

    /**
     * Fallback transport: the connection service posts a JSON-RPC envelope to
     * /api/channel-pack. A client plugin may not see `ctx.connection`, but it
     * can always use same-origin fetch, so reproduce that envelope here.
     */
    function directRpc() {
      return {
        async call(channel, endpoint, payload, signal) {
          var rpcId = 'msb-' + Date.now() + '-' + Math.random().toString(36).slice(2)
          var response = await fetch(`${channel}/${endpoint}`.slice(1), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ type: 'client-request', rpcId, method: endpoint, payload }),
            signal,
          })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          var full = await response.json()
          if (full?.rpcId !== rpcId) throw new Error('rpcId mismatch')
          return full.result
        },
      }
    }

    function read(provider, force) {
      var id = String(provider || '')
      if (!id) return Promise.resolve(null)
      if (!supportsBalance(id)) return Promise.resolve(null)
      var now = Date.now()
      var hit = cache.get(id)
      if (!force && hit && now - hit.at < CACHE_MS) return Promise.resolve(hit.value)
      var pending = inflight.get(id)
      if (pending) return pending
      var connection = getConnection()
      var rpc = connection?.rpc?.call
        ? connection.rpc
        : typeof fetch === 'function' ? directRpc() : null
      if (!rpc) return Promise.resolve(null)
      var controller = typeof AbortController !== 'undefined' ? new AbortController() : null
      var timer = setTimeout(() => controller?.abort(), 90_000)
      pending = rpc.call(RPC_CHANNEL, RPC_ENDPOINT, {
        method: RPC_METHOD,
        payload: { provider: id, ...(force ? { force: true } : {}) },
      }, controller ? controller.signal : undefined)
        .then(function (result) {
          if (!result?.ok) return null
          var accounts = result.value?.accounts
          if (!Array.isArray(accounts)) return null
          var rows = accounts.map(function (row) {
            return { accountId: row?.accountId, nickname: row?.nickname, total: totalOf(row?.balance) }
          })
          var known = rows.filter(function (row) { return row.total !== null })
          var value = {
            total: known.reduce(function (sum, row) { return sum + row.total }, 0),
            known: known.length,
            accounts: rows.length,
            errors: rows.length - known.length,
            unit: creditUnit(id),
            at: Date.now(),
            cached: result.value?.cached === true,
          }
          cache.set(id, JSON.parse(JSON.stringify(value)))
          return value
        })
        .catch(function () {
          var failed = { failed: true, unit: creditUnit(id), at: Date.now() }
          cache.set(id, failed)
          return failed
        })
        .finally(function () {
          clearTimeout(timer)
          inflight.delete(id)
          for (var fn of listeners) { try { fn() } catch { /* keep other listeners alive */ } }
        })
      inflight.set(id, pending)
      return pending
    }

    function peek(provider) {
      var hit = cache.get(String(provider || ''))
      if (!hit) return null
      if (Date.now() - hit.at > STALE_MS) return null
      return hit
    }

    return {
      read: read,
      peek: peek,
      subscribe: function (fn) { listeners.add(fn); return () => listeners.delete(fn) },
    }
  }

  /** Tiny observable for the currently selected provider id. */
  function createSelectionStore() {
    var listeners = new Set()
    var state = { provider: null, name: null }
    return {
      set: function (provider, name) {
        if (state.provider === provider && state.name === name) return
        state = { provider: provider, name: name }
        for (var fn of listeners) { try { fn() } catch { /* keep going */ } }
      },
      get: function () { return state },
      subscribe: function (fn) { listeners.add(fn); return () => listeners.delete(fn) },
    }
  }

  window.__ModuleLoader__.load({
    id: 'dsh-model-selection-balances',
    factory: function (require) {
      var React = require('react')
      var h = React.createElement
      var useState = React.useState
      var useEffect = React.useEffect
      var useSyncExternalStore = React.useSyncExternalStore

      if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
        var style = document.createElement('style')
        style.setAttribute('data-plugin', 'dsh-model-selection-balances')
        style.textContent = CSS
        document.head.appendChild(style)
      }

      /**
       * Toolbar chip to the left of the composer's model selector. The owner
       * renders conversation.input.right before conversation.input.model.
       */
      function ToolbarChip(props, ctx) {
        var store = ctx.__msbStore
        var selection = ctx.__msbSelection
        var t = ctx.__msbT
        var provider = useSyncExternalStore(
          function (fn) { return selection.subscribe(fn) },
          function () { return selection.get().provider },
          function () { return null },
        )
        var value = useSyncExternalStore(
          function (fn) { return store.subscribe(fn) },
          function () { return store.peek(provider) },
          function () { return null },
        )
        if (!provider) return null
        var name = providerName(provider, detectLang(t), selection.get().name)
        return h('button', {
          type: 'button',
          className: 'msb_chip',
          title: value ? t('footer.note') : t('label.refresh'),
          onClick: function () { void store.read(provider, true) },
        },
          h('span', { className: 'msb_chipName' }, name),
          h('span', { className: 'msb_sep' }, '·'),
          h('span', null, balanceText(t, value, provider)),
        )
      }

      /**
       * Read the current provider from the composer trigger. The label wrapper
       * carries both data-provider-id and data-model-id; the menu's own rows
       * are excluded by scope. Menu rows are checked separately when open.
       */
      function readCurrentProvider(win, ctx) {
        var doc = win.document
        var store = ctx.__msbStore
        var selection = ctx.__msbSelection
        var t = ctx.__msbT
        var lang = detectLang(t)
        var menu = doc.querySelector('[data-model-menu]')

        if (menu) {
          // When the menu is open, the checked model row is the most reliable
          // source for the current provider.
          var checked = menu.querySelector('[role="menuitemradio"][aria-checked="true"] [data-provider-id]')
            || menu.querySelector('[role="menuitemradio"][aria-checked="true"]')
          if (checked) {
            var checkedSection = checked.closest('[data-menu-group]')
            var checkedMarker = checkedSection && checkedSection.querySelector('[data-provider-id]')
            var checkedId = checked.getAttribute('data-provider-id') || (checkedMarker && checkedMarker.getAttribute('data-provider-id'))
            if (checkedId) {
              selection.set(checkedId, providerName(checkedId, lang))
              void store.read(checkedId)
              return
            }
          }
        }

        var triggers = doc.querySelectorAll('button[aria-haspopup="menu"]')
        for (var j = 0; j < triggers.length; j++) {
          if (menu && menu.contains(triggers[j])) continue
          var node = triggers[j].querySelector('[data-provider-id][data-model-id]')
          if (!node) continue
          var currentId = node.getAttribute('data-provider-id')
          selection.set(currentId, providerName(currentId, lang))
          void store.read(currentId)
          break
        }
      }

      /**
       * Decorate the currently open model menu. Idempotent: each group is
       * enhanced once per menu instance, indicated by a data attribute.
       */
      function decorateMenu(win, ctx) {
        var doc = win.document
        var menu = doc.querySelector('[data-model-menu]')
        if (!menu) return
        var store = ctx.__msbStore
        var t = ctx.__msbT

        readCurrentProvider(win, ctx)

        var groups = menu.querySelectorAll('[data-menu-group]')
        for (var i = 0; i < groups.length; i++) {
          var section = groups[i]
          if (section.getAttribute('data-msb-enhanced') === '1') continue
          var marker = section.querySelector('[data-provider-id][data-model-id]')
          var pid = marker && marker.getAttribute('data-provider-id')
          if (!pid) continue
          section.setAttribute('data-msb-enhanced', '1')

          var heading = section.querySelector('[data-menu-group-heading]')
          if (!heading) continue
          var count = section.querySelectorAll('[role="menuitemradio"]').length
          var badge = doc.createElement('span')
          badge.className = 'msb_balance msb_balanceEmpty'
          badge.textContent = '…'
          badge.title = t('footer.note')
          badge.setAttribute('aria-hidden', 'true')
          heading.appendChild(badge)
          if (count > 0) {
            var modelCount = doc.createElement('span')
            modelCount.className = 'msb_modelCount'
            modelCount.textContent = count + ' ' + t('label.models')
            modelCount.setAttribute('aria-hidden', 'true')
            heading.appendChild(modelCount)
          }
          void store.read(pid).then(function (value) {
            badge.textContent = balanceText(t, value, pid)
            if (value && value.known > 0) badge.classList.remove('msb_balanceEmpty')
          })
        }

      }

      function apply(ctx) {
        var t = ctx.locale.bind(NS)
        ctx.effect(function () {
          return ctx.locale.register(NS, { zh: DICT.zh, en: DICT.en })
        }, 'model-selection-balances: dictionaries')

        var store = createBalanceStore(ctx)
        var selection = createSelectionStore()
        ctx.__msbStore = store
        ctx.__msbSelection = selection
        ctx.__msbT = t

        ctx.effect(function () {
          return ctx.slots.inject('conversation.input.right', function () {
            return ctx.slots.register({
              name: 'conversation.input.right',
              id: 'model-selection-balances',
              order: -1,
              label: function () { return t('title') },
            }, function (props) {
              return ToolbarChip(props, ctx)
            })
          })
        }, 'model-selection-balances: toolbar chip')

        // Keep menu decoration in step with the open menu without polling.
        ctx.effect(function () {
          if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return function () {}
          var timer = null
          var observer = new MutationObserver(function () {
            if (timer !== null) return
            timer = setTimeout(function () {
              timer = null
              try { readCurrentProvider(window, ctx); decorateMenu(window, ctx) } catch { /* never break the host */ }
            }, 60)
          })
          observer.observe(document.body, { childList: true, subtree: true, attributes: true })
          var initial = setTimeout(function () {
            try { readCurrentProvider(window, ctx); decorateMenu(window, ctx) } catch { /* never break the host */ }
          }, 200)
          return function () {
            observer.disconnect()
            clearTimeout(timer)
            clearTimeout(initial)
          }
        }, 'model-selection-balances: menu decorator')
      }

      return {
        name: 'dsh-model-selection-balances',
        inject: ['slots', 'locale'],
        apply: apply,
        __test: {
          DICT: DICT,
          CSS: CSS,
          PROVIDERS: PROVIDERS,
          CREDIT_UNITS: CREDIT_UNITS,
          providerName: providerName,
          supportsBalance: supportsBalance,
          creditUnit: creditUnit,
          compact: compact,
          totalOf: totalOf,
          balanceText: balanceText,
          createBalanceStore: createBalanceStore,
          createSelectionStore: createSelectionStore,
          ToolbarChip: ToolbarChip,
          readCurrentProvider: readCurrentProvider,
          decorateMenu: decorateMenu,
        },
      }
    },
  })
})(typeof window !== 'undefined' ? window : globalThis)

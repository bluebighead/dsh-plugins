/* DeepSeek 余额与单会话费用 — Client half (hand-written browser module).
 *
 * Adds one ambient entry below the composer: a recharge-balance pill backed by
 * the signed-in DeepSeek account wallet, and a session-cost pill derived by the
 * host-side `deepseekBilling` projection. No DOM reads of other plugins; styles
 * are component-local and use the host theme tokens.
 */
window.__ModuleLoader__.load({
  id: 'dsh-deepseek-billing',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useRef, useCallback } = React;

    const NS = 'deepseekBilling';
    const DOCK_ID = 'deepseek-billing';
    const BILLING_KEY = 'deepseekBilling';
    const FALLBACK_CLIENT_VERSION = '0.3.0-rc.4';

    const zh = {
      balanceLabel: '充值余额',
      balanceLoading: '读取中…',
      balanceSignedOut: '未登录',
      balanceUnavailable: '暂不可用',
      balanceTipSource: '来自已登录的 DeepSeek 账户：充值余额（不含赠送余额）。',
      balanceTipBonus: '赠送余额：{value}',
      balanceTipUpdated: '更新于 {time}',
      balanceTipRefresh: '点击可刷新；有新用量或每 30 秒也会自动刷新。',
      balanceTipSignedOut: '尚未登录 DeepSeek 账户，或正在使用 API Key，无法读取账户钱包余额。',
      balanceTipError: '余额读取失败，可点击重试，或到「设置 → 账户」中查看。',
      balanceTipStale: '本次刷新失败，仍显示上次成功读取的余额。',
      none: '无',
      costLabel: '本会话估算',
      costLoading: '…',
      costUnavailable: '—',
      costEstimate: '≈ {amount}',
      costPartial: '≥ {amount}',
      costTipTitle: '本会话费用估算（仅供参考，非官方账单）',
      costTipNoUsage: '暂无已结算且上报用量的模型调用。',
      costTipRequests: '已计价请求：{requests} 次',
      costTipPeak: '高峰时段：{cost}',
      costTipOffPeak: '空闲时段：{cost}',
      costTipTokens: 'Token：未命中输入 {input}，缓存命中 {cacheHit}，输出 {output}',
      costTipUnpriced: '未计价模型：{models}（{requests} 次，{tokens} tokens；未计入金额）',
      costTipModel: '{provider}/{model}',
      costTipMissing: '另有 {count} 条已结算消息未上报用量，未计入。',
      costTipRules: '按 DeepSeek 官方公开价目估算（核对日期 {date}），依请求开始时刻区分高峰/空闲；不含标题生成、搜索等辅助调用及优惠，实际扣费以官方账单为准。',
      costAriaNote: '仅供参考，非官方账单',
      replyCostLabel: '本次回复估算',
      replyCostTipTitle: '本次回复费用估算（仅供参考，非官方账单）',
      replyCreditsLabel: '本次回复积分',
      replyCreditsTipTitle: '本次回复积分估算（仅供参考，非官方账单）',
      replyTokensLabel: '本次回复 Token',
      replyTokensTipTitle: '本次回复 Token 消耗',
      creditsUnit: '积分',
      creditsLoading: '…',
      creditsRateLine: '{provider}/{model}：{tokens} tokens × {rate}',
      creditsFreeLine: '{provider}/{model}：{tokens} tokens（免费）',
      creditsUnknownLine: '{provider}/{model}：{tokens} tokens（未读取到计费倍率，未计入）',
      creditsRule: '按渠道模型倍率 × token ÷ 1,000,000 估算；各渠道积分口径不同，实际以渠道账单为准。',
      tokensRule: '输入与输出 token 合计；该渠道未公开计费倍率，无法折算积分。',
    };

    const en = {
      balanceLabel: 'Recharge balance',
      balanceLoading: 'Loading…',
      balanceSignedOut: 'Not signed in',
      balanceUnavailable: 'Unavailable',
      balanceTipSource: 'From the signed-in DeepSeek account: recharge wallet balance only (bonus excluded).',
      balanceTipBonus: 'Bonus balance: {value}',
      balanceTipUpdated: 'Updated at {time}',
      balanceTipRefresh: 'Click to refresh. Also refreshes after new usage and every 30 seconds.',
      balanceTipSignedOut: 'Not signed in to a DeepSeek account, or using an API key; the account wallet cannot be read.',
      balanceTipError: 'Balance read failed. Click to retry, or check Settings → Account.',
      balanceTipStale: 'Refresh failed; showing the last successfully read balance.',
      none: 'none',
      costLabel: 'Session estimate',
      costLoading: '…',
      costUnavailable: '—',
      costEstimate: '≈ {amount}',
      costPartial: '≥ {amount}',
      costTipTitle: 'Estimated session cost (not an official invoice)',
      costTipNoUsage: 'No settled model calls with reported usage yet.',
      costTipRequests: 'Priced requests: {requests}',
      costTipPeak: 'Peak hours: {cost}',
      costTipOffPeak: 'Off-peak hours: {cost}',
      costTipTokens: 'Tokens: {input} cache-miss input, {cacheHit} cache hit, {output} output',
      costTipUnpriced: 'Unpriced models: {models} ({requests} requests, {tokens} tokens; not included in the amount)',
      costTipModel: '{provider}/{model}',
      costTipMissing: '{count} settled messages reported no usage and are excluded.',
      costTipRules: 'Estimated with DeepSeek’s published rates (checked {date}), assigning peak/off-peak from request start time. Auxiliary title/search calls and discounts are excluded. The official bill prevails.',
      costAriaNote: 'estimate only, not an official invoice',
      replyCostLabel: 'Reply estimate',
      replyCostTipTitle: 'Estimated cost of this reply (not an official invoice)',
      replyCreditsLabel: 'Reply credits',
      replyCreditsTipTitle: 'Estimated credits for this reply (not an official invoice)',
      replyTokensLabel: 'Reply tokens',
      replyTokensTipTitle: 'Token usage of this reply',
      creditsUnit: 'credits',
      creditsLoading: '…',
      creditsRateLine: '{provider}/{model}: {tokens} tokens × {rate}',
      creditsFreeLine: '{provider}/{model}: {tokens} tokens (free)',
      creditsUnknownLine: '{provider}/{model}: {tokens} tokens (no published rate; excluded)',
      creditsRule: 'Estimated as channel rate × tokens ÷ 1,000,000. Credit units differ per channel; the channel bill prevails.',
      tokensRule: 'Input plus output tokens; this channel publishes no credit rate, so credits cannot be estimated.',
    };

    const CSS = `
.dsb-root {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 4px 12px;
  min-width: 0;
  max-width: 100%;
  color: var(--dsw-alias-label-tertiary);
  font-size: calc(var(--dsh-content-font-size-secondary, 13px) - 1px);
  line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px));
}
.dsb-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  box-sizing: border-box;
  max-width: 100%;
  padding: 1px 8px;
  border: none;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: inherit;
  font: inherit;
  font-variant-numeric: tabular-nums;
  line-height: inherit;
  white-space: nowrap;
}
.dsb-pill svg {
  width: 14px;
  height: 14px;
  flex: none;
}
button.dsb-pill { cursor: pointer; }
button.dsb-pill:disabled { cursor: default; }
button.dsb-pill:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}
@media (hover: hover) {
  button.dsb-pill:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-secondary);
  }
}
.dsb-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dsb-value { color: var(--dsw-alias-label-secondary); }

/* End-of-reply metadata in the assistant action row, visually pushed after
   the host's usage pill and clock while the DOM stays inside the official
   assistant-actions list entry. */
.dsb-reply-cost {
  order: 100;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  height: calc(28px + var(--dsh-content-font-delta, 0px));
  padding: 6px 8px;
  border: none;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  font-size: calc(var(--dsh-content-font-size-secondary, 13px) - 1px);
  font-variant-numeric: tabular-nums;
  line-height: calc(24px + var(--dsh-content-font-delta, 0px));
  white-space: nowrap;
}
.dsb-reply-cost svg {
  width: calc(15px + var(--dsh-content-font-delta, 0px));
  height: calc(15px + var(--dsh-content-font-delta, 0px));
  flex: none;
}
.dsb-reply-cost-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dsb-reply-cost-value { color: var(--dsw-alias-label-secondary); }
.dsb-visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}
@media (max-width: 480px) {
  .dsb-reply-cost-label {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
    border: 0;
  }
}
`;

    function BalanceIcon() {
      return h('svg', {
        viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
      h('rect', { x: 1.75, y: 3.25, width: 12.5, height: 10, rx: 2 }),
      h('path', { d: 'M1.75 6.25h9.5a1.25 1.25 0 0 1 0 2.5h-2.1' }),
      h('circle', { cx: 10.65, cy: 7.5, r: 0.65, fill: 'currentColor', stroke: 'none' }));
    }

    function CostIcon() {
      return h('svg', {
        viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
      h('path', { d: 'M3.25 2.25h9.5v11.5l-1.6-1-1.57 1-1.58-1-1.58 1-1.57-1-1.6 1V2.25Z' }),
      h('path', { d: 'M5.5 5.25h5M5.5 7.9h5M5.5 10.3h2.75' }));
    }

    function toFinite(value) {
      const number = Number(value);
      return Number.isFinite(number) ? number : null;
    }

    function formatMoney(amount, currency, locale) {
      const value = toFinite(amount);
      if (value === null) return '';
      const symbol = currency === 'USD' ? '$' : currency === 'CNY' ? '¥' : `${currency} `;
      if (value === 0) return `${symbol}0.00`;
      const sign = value < 0 ? '-' : '';
      const absolute = Math.abs(value);
      if (absolute < 0.01) return `${sign}<${symbol}0.01`;
      return `${sign}${symbol}${new Intl.NumberFormat(locale, {
        minimumFractionDigits: 2, maximumFractionDigits: 2,
      }).format(absolute)}`;
    }

    function formatWallets(wallets, locale) {
      if (!Array.isArray(wallets)) return '';
      return wallets.map(wallet => {
        if (wallet === null || typeof wallet !== 'object') return '';
        return formatMoney(wallet.balance, wallet.currency, locale);
      }).filter(Boolean).join(' / ');
    }

    function formatYuan(value, locale) {
      if (!(value > 0)) return '¥0.0000';
      if (value < 0.00005) return '<¥0.0001';
      return `¥${new Intl.NumberFormat(locale, {
        minimumFractionDigits: 4, maximumFractionDigits: 4,
      }).format(value)}`;
    }

    function formatCount(value, locale) {
      return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value);
    }

    function formatCredits(value, locale) {
      if (!Number.isFinite(value)) return '';
      if (value === 0) return '0';
      if (value < 0.01) return '<0.01';
      return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
    }

    function formatTime(timestamp, locale) {
      try {
        return new Date(timestamp).toLocaleTimeString(locale, {
          hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit',
        });
      } catch (_error) {
        return new Date(timestamp).toLocaleTimeString();
      }
    }

    function balanceValueText(t, balance, locale) {
      if (balance.status === 'ready' || balance.status === 'stale') {
        const normal = formatWallets(balance.wallets, locale);
        return normal || t('balanceUnavailable');
      }
      if (balance.status === 'signed-out') return t('balanceSignedOut');
      if (balance.status === 'error') return t('balanceUnavailable');
      return t('balanceLoading');
    }

    function balanceTitle(t, balance, locale) {
      const lines = [t('balanceTipSource')];
      if (balance.status === 'ready' || balance.status === 'stale') {
        const bonus = formatWallets(balance.bonusWallets, locale) || t('none');
        lines.push(t('balanceTipBonus', { value: bonus }));
        if (Number.isFinite(balance.fetchedAt)) lines.push(t('balanceTipUpdated', { time: formatTime(balance.fetchedAt, locale) }));
        if (balance.status === 'stale') lines.push(t('balanceTipStale'));
      } else if (balance.status === 'signed-out') {
        lines.push(t('balanceTipSignedOut'));
      } else if (balance.status === 'error') {
        lines.push(t('balanceTipError'));
      }
      lines.push(t('balanceTipRefresh'));
      return lines.join('\n');
    }

    function costTitle(t, billing, locale, titleKey = 'costTipTitle') {
      if (billing === undefined || billing === null) return t(titleKey);
      const lines = [t(titleKey)];
      if (billing.requests === 0) {
        lines.push(t('costTipNoUsage'));
      } else {
        lines.push(t('costTipRequests', { requests: formatCount(billing.pricedRequests, locale) }));
        lines.push(t('costTipPeak', { cost: formatYuan(billing.costYuan.peak, locale) }));
        lines.push(t('costTipOffPeak', { cost: formatYuan(billing.costYuan.offPeak, locale) }));
        const tokens = billing.tokens.total;
        lines.push(t('costTipTokens', {
          input: formatCount(tokens.input, locale),
          cacheHit: formatCount(tokens.cacheHit, locale),
          output: formatCount(tokens.output, locale),
        }));
      }
      if (billing.unpricedRequests > 0) {
        const models = billing.unpricedModels.map(item => t('costTipModel', {
          provider: item.provider === 'unknown' ? '?' : item.provider,
          model: item.model === 'unknown' ? '?' : item.model,
        })).join(', ');
        const tokens = billing.unpricedModels.reduce((sum, item) => sum + item.tokens, 0);
        lines.push(t('costTipUnpriced', {
          models,
          requests: formatCount(billing.unpricedRequests, locale),
          tokens: formatCount(tokens, locale),
        }));
      }
      if (billing.missingUsage > 0) lines.push(t('costTipMissing', { count: billing.missingUsage }));
      lines.push(t('costTipRules', { date: billing.priceAsOf }));
      return lines.join('\n');
    }

    function costValueText(t, billing, locale) {
      if (billing === undefined || billing === null) return t('costLoading');
      if (billing.unpricedRequests > 0 && billing.pricedRequests === 0) return t('costUnavailable');
      const amount = formatYuan(billing.costYuan.total, locale);
      const partial = billing.unpricedRequests > 0 || billing.missingUsage > 0;
      return t(partial ? 'costPartial' : 'costEstimate', { amount });
    }

    function costState(billing) {
      if (billing === undefined || billing === null) return 'loading';
      if (billing.unpricedRequests > 0) return billing.pricedRequests > 0 ? 'partial' : 'unpriced';
      if (billing.missingUsage > 0) return 'partial';
      return billing.costYuan.total > 0 ? 'estimated' : 'zero';
    }

    function createBillingDock(ctx) {
      return function BillingDock(props) {
        const { t, useProjection } = props;
        const billing = useProjection(BILLING_KEY);
        const locale = ctx.locale.getSnapshot().active;
        const [balance, setBalance] = useState({ status: 'loading' });
        const [refreshing, setRefreshing] = useState(false);
        const alive = useRef(false);
        const requestId = useRef(0);
        const inFlight = useRef(null);
        const pendingRefresh = useRef(false);
        const lastUsage = useRef(undefined);

        const clientMetadata = useCallback(() => {
          const active = ctx.locale.getSnapshot().active;
          const accountUi = typeof ctx.get === 'function' ? ctx.get('accountUi') : undefined;
          if (accountUi !== undefined && typeof accountUi.clientMetadata === 'function') {
            try { return accountUi.clientMetadata(active); } catch (_error) { /* fall through */ }
          }
          return {
            version: FALLBACK_CLIENT_VERSION,
            locale: active,
            timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
          };
        }, []);

        const loadBalance = useCallback((queueIfBusy = false) => {
          if (inFlight.current !== null) {
            // A manual click is disabled while busy, but a trailing refresh from
            // new usage must survive joining a request that began before the
            // platform finished deducting that usage.
            if (queueIfBusy) pendingRefresh.current = true;
            return inFlight.current;
          }
          const id = ++requestId.current;
          setRefreshing(true);
          // Start the async body in a microtask so `request` is assigned to
          // inFlight before any synchronous throw or early finally can observe it.
          const request = Promise.resolve().then(async () => {
            try {
              const result = await ctx.remote.account.getBalance(clientMetadata());
              if (!alive.current || id !== requestId.current) return;
              if (!result || result.ok !== true) {
                setBalance(previous => previous.status === 'ready' || previous.status === 'stale'
                  ? { ...previous, status: 'stale' }
                  : { status: 'error' });
                return;
              }
              const value = result.value;
              if (value === null) {
                setBalance({ status: 'signed-out' });
                return;
              }
              if (value.status !== 'ready') {
                setBalance(previous => previous.status === 'ready' || previous.status === 'stale'
                  ? { ...previous, status: 'stale' }
                  : { status: 'error' });
                return;
              }
              setBalance({
                status: 'ready',
                wallets: Array.isArray(value.value) ? value.value : [],
                bonusWallets: Array.isArray(value.bonusWallets) ? value.bonusWallets : [],
                fetchedAt: Date.now(),
              });
            } catch (_error) {
              if (alive.current && id === requestId.current) {
                setBalance(previous => previous.status === 'ready' || previous.status === 'stale'
                  ? { ...previous, status: 'stale' }
                  : { status: 'error' });
              }
            } finally {
              if (inFlight.current === request) inFlight.current = null;
              if (alive.current && id === requestId.current) {
                if (pendingRefresh.current) {
                  pendingRefresh.current = false;
                  queueMicrotask(() => {
                    if (alive.current) void loadBalance(true);
                  });
                } else {
                  setRefreshing(false);
                }
              }
            }
          });
          inFlight.current = request;
          return request;
        }, [clientMetadata]);

        useEffect(() => {
          alive.current = true;
          void loadBalance();
          return () => {
            alive.current = false;
            requestId.current += 1;
            inFlight.current = null;
            pendingRefresh.current = false;
          };
        }, [loadBalance]);

        useEffect(() => {
          const timer = setInterval(() => {
            if (document.visibilityState === 'visible') void loadBalance();
          }, 30000);
          const onVisibility = () => {
            if (document.visibilityState === 'visible') void loadBalance();
          };
          document.addEventListener('visibilitychange', onVisibility);
          return () => {
            clearInterval(timer);
            document.removeEventListener('visibilitychange', onVisibility);
          };
        }, [loadBalance]);

        const usageRecords = billing === undefined || billing === null ? undefined : billing.requests;
        useEffect(() => {
          if (usageRecords === undefined) return undefined;
          if (lastUsage.current === undefined) {
            lastUsage.current = usageRecords;
            return undefined;
          }
          if (lastUsage.current === usageRecords) return undefined;
          lastUsage.current = usageRecords;
          // Let the platform settle the account deduction before reading the wallet.
          const timer = setTimeout(() => {
            if (document.visibilityState === 'visible') void loadBalance(true);
          }, 1500);
          return () => clearTimeout(timer);
        }, [usageRecords, loadBalance]);

        const balanceValue = balanceValueText(t, balance, locale);
        const costValue = costValueText(t, billing, locale);

        return h(React.Fragment, null,
          h('style', null, CSS),
          h('span', { className: 'dsb-root', 'data-dsh-deepseek-billing': 'root' },
            h('button', {
              type: 'button',
              className: 'dsb-pill',
              title: balanceTitle(t, balance, locale),
              'aria-label': `${t('balanceLabel')} ${balanceValue}`,
              'aria-busy': refreshing ? 'true' : undefined,
              disabled: refreshing,
              'data-dsb-balance': balance.status,
              onClick: () => { void loadBalance(); },
            },
            h(BalanceIcon),
            h('span', { className: 'dsb-label' },
              h('span', null, `${t('balanceLabel')} `),
              h('span', { className: 'dsb-value' }, balanceValue))),
            h('span', {
              className: 'dsb-pill',
              title: costTitle(t, billing, locale),
              'data-dsb-cost': costState(billing),
            },
            h(CostIcon),
            h('span', { className: 'dsb-label' },
              h('span', null, `${t('costLabel')} `),
              h('span', { className: 'dsb-value' }, costValue)),
            h('span', { className: 'dsb-visually-hidden' }, `, ${t('costAriaNote')}`))));
      };
    }

    // ── third-party credit rates ────────────────────────────────────────────
    /**
     * Channel-pack JSON-RPC over same-origin POST, the transport dsh-model-usage
     * uses: the shell `connection` service may be absent here, but the POST
     * always reaches the host's `/api/channel-pack` handler.
     */
    function createChannelPackRpc() {
      return async function rpc(method, payload, timeoutMs = 30000) {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = setTimeout(() => controller?.abort(), timeoutMs);
        const rpcId = `dsb-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        try {
          const response = await fetch('api/channel-pack', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ type: 'client-request', rpcId, method, payload }),
            signal: controller?.signal,
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const full = await response.json();
          if (full?.rpcId !== rpcId) throw new Error('rpcId mismatch');
          const result = full.result;
          if (result?.ok === true) return result.value;
          if (result?.ok === false) throw new Error(result.error?.message ?? result.error?.code ?? 'rpc-failed');
          return result;
        } finally {
          clearTimeout(timer);
        }
      };
    }

    const RATE_TTL_MS = 5 * 60 * 1000;
    const rateCache = new Map();

    /**
     * Parse a per-model credit multiplier from the channel catalog's display
     * name. The pack renders rates into names — `Model · x2`, `Model · x3→x1`
     * (discounted) and `Model · 免费` — so the suffix after the last `·` is
     * the rate. A number answers the effective multiplier; `免费` answers 0;
     * anything else is unknown (`undefined`) and must not be guessed.
     */
    function parseRateFromName(name) {
      if (typeof name !== 'string') return undefined;
      const tail = /·\s*([^·]+)\s*$/.exec(name)?.[1]?.trim();
      if (tail === undefined || tail.length === 0) return undefined;
      // `免费` wins wherever it appears: `x3→免费` is a promotion pricing the
      // model to zero, so the last rate is 0, not the original 3.
      if (/免费/.test(tail)) return 0;
      const rates = [...tail.matchAll(/x(\d+(?:\.\d+)?)/g)];
      if (rates.length === 0) return undefined;
      const value = Number(rates[rates.length - 1][1]);
      return Number.isFinite(value) && value >= 0 ? value : undefined;
    }

    /** One provider's model-id → rate map, served from a short TTL cache. */
    async function fetchProviderRates(rpc, provider) {
      const cached = rateCache.get(provider);
      if (cached !== undefined && Date.now() - cached.at < RATE_TTL_MS) return cached.rates;
      const value = await rpc('model.list', { provider });
      const models = Array.isArray(value?.models) ? value.models : [];
      const rates = new Map();
      for (const model of models) {
        if (model !== null && typeof model === 'object' && typeof model.id === 'string') {
          rates.set(model.id, parseRateFromName(model.name));
        }
      }
      rateCache.set(provider, { at: Date.now(), rates });
      return rates;
    }

    function createReplyCostAction(ctx) {
      const rpc = createChannelPackRpc();
      return function ReplyCostAction(props) {
        const { t, messageId, useProjection } = props;
        const billing = useProjection(BILLING_KEY);
        const [rateState, setRateState] = useState({ status: 'idle', rates: null });
        // Hooks stay unconditional; the early returns below only shape output.
        const link = billing === undefined || billing === null || !Array.isArray(billing.messageTurns)
          ? undefined
          : billing.messageTurns.find(entry => entry.id === messageId);
        const turn = link === undefined
          ? undefined
          : billing.turns.find(entry => entry.turn === link.turn);
        // Same availability rule as the host usage pill: no reported usage, no cost reading.
        const available = turn !== undefined && turn.requests > 0;
        const unpriced = available && Array.isArray(turn.unpricedModels)
          ? turn.unpricedModels.filter(item => item.tokens > 0)
          : [];
        // Third-party display applies only when nothing in the turn rode a
        // priced official route; mixed turns keep the money reading (≥).
        const creditsMode = available && turn.pricedRequests === 0 && unpriced.length > 0;
        const providerKey = creditsMode
          ? [...new Set(unpriced.map(item => item.provider))].sort().join('\u0000')
          : '';

        useEffect(() => {
          if (providerKey === '') return undefined;
          let alive = true;
          void (async () => {
            const rates = new Map();
            for (const provider of providerKey.split('\u0000')) {
              try {
                const providerRates = await fetchProviderRates(rpc, provider);
                for (const [key, value] of providerRates) rates.set(key, value);
              } catch (_error) {
                // Leave this provider's ids unresolved: the reading degrades to
                // the token fallback instead of inventing a rate.
              }
            }
            if (alive) setRateState({ status: 'ready', rates });
          })();
          return () => { alive = false; };
        }, [providerKey]);

        if (!available) return null;
        const locale = ctx.locale.getSnapshot().active;

        if (!creditsMode) {
          return h(React.Fragment, null,
            h('style', null, CSS),
            h('span', {
              className: 'dsb-reply-cost',
              title: costTitle(t, turn, locale, 'replyCostTipTitle'),
              'data-dsb-reply-cost': costState(turn),
              'data-dsb-turn': link.turn,
            },
            h(CostIcon),
            h('span', { className: 'dsb-reply-cost-label' }, `${t('replyCostLabel')} `),
            h('span', { className: 'dsb-reply-cost-value' }, costValueText(t, turn, locale)),
            h('span', { className: 'dsb-visually-hidden' }, `, ${t('costAriaNote')}`)));
        }

        // ── third-party credits reading ─────────────────────────────────────
        const rateKeyOf = item => `${item.provider}\u0000${item.model}`;
        let creditsTotal = 0;
        let knownAny = false;
        let knownAll = true;
        const lines = [];
        const unpricedTokens = unpriced.reduce((sum, item) => sum + item.tokens, 0);
        if (rateState.status === 'ready' && rateState.rates !== null) {
          for (const item of unpriced) {
            const rate = rateState.rates.get(rateKeyOf(item));
            if (typeof rate !== 'number') {
              knownAll = false;
              lines.push(t('creditsUnknownLine', {
                provider: item.provider, model: item.model, tokens: formatCount(item.tokens, locale),
              }));
              continue;
            }
            knownAny = true;
            creditsTotal += rate * item.tokens / 1_000_000;
            lines.push(rate === 0
              ? t('creditsFreeLine', { provider: item.provider, model: item.model, tokens: formatCount(item.tokens, locale) })
              : t('creditsRateLine', {
                provider: item.provider, model: item.model,
                tokens: formatCount(item.tokens, locale), rate: `x${rate}`,
              }));
          }
        }

        let valueText;
        let titleText;
        let displayState;
        if (rateState.status !== 'ready') {
          valueText = t('creditsLoading');
          titleText = t('replyCreditsTipTitle');
          displayState = 'loading';
        } else if (!knownAny) {
          // No rate surfaced at all: show the honest token reading instead of
          // a fabricated credit number.
          valueText = `${formatCount(unpricedTokens, locale)} tok`;
          titleText = [t('replyTokensTipTitle'), t('tokensRule')].join('\n');
          displayState = 'tokens';
        } else {
          const amount = formatCredits(creditsTotal, locale);
          const partial = !knownAll;
          valueText = `${partial ? '≥' : '≈'} ${amount} ${t('creditsUnit')}`;
          titleText = [
            t('replyCreditsTipTitle'),
            ...lines,
            t('creditsRule'),
          ].join('\n');
          displayState = partial ? 'partial' : 'estimated';
        }

        return h(React.Fragment, null,
          h('style', null, CSS),
          h('span', {
            className: 'dsb-reply-cost',
            title: titleText,
            'data-dsb-reply-cost': displayState,
            'data-dsb-turn': link.turn,
          },
          h(CostIcon),
          h('span', { className: 'dsb-reply-cost-label' }, `${creditsMode && displayState === 'tokens' ? t('replyTokensLabel') : t('replyCreditsLabel')} `),
          h('span', { className: 'dsb-reply-cost-value' }, valueText)));
      };
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote.account'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'deepseekBilling: dictionaries');
        const BillingDock = createBillingDock(ctx);
        const ReplyCostAction = createReplyCostAction(ctx);
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: DOCK_ID,
          order: 2,
          locale: NS,
        }, BillingDock));
        ctx.slots.inject('conversation.chat.assistant-actions', () => ctx.slots.register({
          name: 'conversation.chat.assistant-actions',
          id: 'deepseek-reply-cost',
          order: 20,
          locale: NS,
        }, ReplyCostAction));
      },
    };
  },
});

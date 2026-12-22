/**
 * dsh-model-usage — browser half.
 *
 * Contributes a top-level "模型用量 / Model usage" entry to the left sidebar
 * and the page it opens in the main column. The page reads the Host's
 * read-only overview endpoint and, when available, the live request ring of
 * dsh-free-model over the shell's connection RPC.
 *
 * Hand-written ModuleLoader bundle: no build step and no dependency beyond the
 * `react` the shell provides. Every colour comes from host theme tokens.
 */
window.__ModuleLoader__.load({
  id: 'dsh-model-usage',
  factory(require) {
    const React = require('react')
    const { createElement: h, Fragment, useCallback, useEffect, useId, useMemo, useRef, useState } = React

    const NS = 'modelUsage'
    const PANEL_ID = 'model-usage'
    const PERIODS = ['today', '7d', '30d', 'all']
    const REFRESH_MS = 15_000
    const RECENT_LIMIT = 12
    const inject = ['slots', 'locale']

    // ── copy ──────────────────────────────────────────────────────────────────
    const DICT = {
      zh: {
        panel: '模型用量',
        title: '模型用量',
        subtitle: 'dsh-free-model 接入渠道的 Token 用量',
        refresh: '刷新',
        refreshTitle: '立即刷新用量',
        'prov.title': '已接入服务商',
        'prov.hint': '积分余额来自 dsh-free-model 本地账号池，可能略有延迟',
        'prov.loading': '正在读取服务商与积分…',
        'prov.none': '尚未接入任何支持积分的服务商渠道',
        'prov.unavailable': '服务商信息暂不可用，请稍后重试',
        'prov.retry': '重试',
        'prov.checkin': '一键签到',
        'prov.checkinTitle': '为所有已接入渠道签到领取每日积分',
        'prov.checkinRunning': '签到中…',
        'prov.checkinRefresh': '刷新余额',
        'prov.checkinResultTitle': '签到结果',
        'prov.claimSummary': '共领取 {credit} 积分 · {count} 个渠道成功',
        'prov.claimNone': '本次没有新领取的积分（可能今天已签到或渠道不支持）',
        'prov.claimFailed': '{name}：{reason}',
        'prov.accounts': '{count} 个账号',
        'prov.creditUnit': '积分',
        loading: '正在读取用量…',
        updated: '更新于 {time}',
        'period.label': '时间范围',
        'period.today': '今日',
        'period.7d': '近 7 天',
        'period.30d': '近 30 天',
        'period.all': '全部',
        'kpi.total': '总 Token',
        'kpi.requests': '请求数',
        'kpi.cache': '缓存命中率',
        'kpi.speed': '平均生成速度',
        'kpi.successRate': '成功率',
        'kpi.failed': '失败',
        'kpi.ttft': '首字延迟',
        'kpi.ttftShort': '首字',
        'kpi.cacheHint': '缓存命中率 = 缓存读取 ÷（输入 + 缓存读取）',
        'kpi.reasoningHint': '推理 Token 单独展示，不计入总 Token。',
        'kpi.reasoningNote': '推理不计入总 Token',
        'kpi.speedHint': '各请求生成速度的算术平均，仅统计有速度样本的请求；首字延迟为平均首字用时。',
        'kpi.speedNote': '逐请求算术平均',
        'tokens.input': '输入',
        'tokens.output': '输出',
        'tokens.cacheRead': '缓存读取',
        'tokens.reasoning': '推理',
        'trend.title': '每日趋势',
        'trend.hint': '按北京时间自然日汇总的输入与输出 Token',
        'trend.peak': '峰值 {value} · {day}',
        'models.title': '模型用量',
        'models.hint': '按总 Token 降序 · 共 {count} 个模型',
        'models.caption': '所选时段内各模型的用量',
        'col.model': '模型',
        'col.providers': '渠道',
        'col.requests': '请求',
        'col.input': '输入',
        'col.output': '输出',
        'col.cacheRead': '缓存读取',
        'col.hitRate': '命中率',
        'col.speed': '速度',
        'totalRow': '合计',
        'dist.providersTitle': '渠道分布',
        'dist.accountsTitle': '账号分布',
        'dist.hint': '按总 Token 占比',
        'dist.unattributed': '未归属账号',
        'unit.tokens': 'Token',
        'unit.requests': '次请求',
        'recent.title': '最近请求',
        'recent.hint': '本次运行的实时账本 · 最近 {count} 条',
        'recent.liveHint': '本次运行的实时账本',
        'recent.empty': '本次运行尚未记录请求',
        'recent.emptyHint': '上方汇总来自已保存的历史账本；本插件启动后的新请求会显示在这里。',
        'recent.unavailable': '最近请求暂不可用，上方汇总仍为最新数据',
        'recent.unavailableHint': '无法读取 dsh-free-model 的实时请求账本，下次刷新时会重试。',
        'recent.caption': '本次运行的最近模型请求',
        'recent.time': '时间',
        'recent.model': '模型',
        'recent.provider': '渠道',
        'recent.status': '结果',
        'recent.duration': '耗时',
        'recent.input': '输入',
        'recent.output': '输出',
        'recent.ok': '成功',
        'recent.failed': '失败',
        'empty.title': '还没有用量记录',
        'empty.body': 'dsh-free-model 尚未记录任何模型请求。接入渠道并完成一次模型对话后，Token 用量会显示在这里。',
        'empty.hint': '只读取本机的 Token 账本，不会上传数据或读取账号凭据。',
        'missing.title': '还没有找到用量账本',
        'missing.body': '请确认已安装并启用 dsh-free-model，并至少完成一次模型请求。用量会在首个请求结算后出现在这里。',
        'missing.hint': '账本位置：DSH 数据目录下的 channel-pack/token-ledger.json。',
        'invalid.title': '用量账本暂时无法解析',
        'invalid.body': '账本文件可能正在更新，或格式与当前版本不匹配。请稍后重试。',
        'ledgerError.title': '读取用量账本失败',
        'ledgerError.body': '后台无法读取 dsh-free-model 的用量文件。请检查文件权限，然后重试。',
        'error.title': '无法加载用量',
        'error.unauthorized': '没有读取用量的权限，登录状态可能已过期。请刷新页面后重试。',
        'error.timeout': '读取用量超时，请稍后重试。',
        'error.unavailable': '用量接口暂不可用。请确认模型用量插件已启用，然后重试。',
        'error.server': '后台读取用量时出错，请稍后重试。',
        'error.network': '无法连接后台用量接口。请检查 DeepSeek Harness 是否正在运行，然后重试。',
        'error.stale': '刷新失败，当前显示的是上次读取的数据。',
        'error.retry': '重试',
        'period.empty': '该时段暂无请求记录。',
        'period.emptyHint': '可以切换到更长的时间范围查看历史用量。',
        'view.7d': '查看近 7 天',
        'view.30d': '查看近 30 天',
        'view.all': '查看全部',
        'footer.note': '数据来自 dsh-free-model 的本地 Token 账本，仅统计该插件接入渠道的请求；按北京时间（UTC+8）自然日汇总，保留最近 90 天，不含费用估算。总 Token = 输入 + 输出；推理 Token 单独展示，不计入总 Token。平均生成速度为有速度样本请求的算术平均。',
        'footer.ledgerUpdated': '账本最近写入 {time}',
      },
      en: {
        panel: 'Model usage',
        title: 'Model usage',
        subtitle: 'Token usage for channels connected through dsh-free-model',
        refresh: 'Refresh',
        refreshTitle: 'Refresh usage now',
        'prov.title': 'Connected providers',
        'prov.hint': 'Credit balances come from the dsh-free-model local account pool and may be slightly delayed',
        'prov.loading': 'Loading providers and credits…',
        'prov.none': 'No credit-capable provider connected yet',
        'prov.unavailable': 'Provider info unavailable, try again later',
        'prov.retry': 'Retry',
        'prov.checkin': 'Check in all',
        'prov.checkinTitle': 'Claim daily credits from every connected channel',
        'prov.checkinRunning': 'Checking in…',
        'prov.checkinRefresh': 'Refresh balances',
        'prov.checkinResultTitle': 'Check-in result',
        'prov.claimSummary': 'Claimed {credit} credits · {count} channels succeeded',
        'prov.claimNone': 'No new credits claimed (possibly already checked in today, or the channel does not support it)',
        'prov.claimFailed': '{name}: {reason}',
        'prov.accounts': '{count} accounts',
        'prov.creditUnit': 'credits',
        loading: 'Loading usage…',
        updated: 'Updated {time}',
        'period.label': 'Time range',
        'period.today': 'Today',
        'period.7d': '7 days',
        'period.30d': '30 days',
        'period.all': 'All',
        'kpi.total': 'Total tokens',
        'kpi.requests': 'Requests',
        'kpi.cache': 'Cache hit rate',
        'kpi.speed': 'Avg generation speed',
        'kpi.successRate': 'Success rate',
        'kpi.failed': 'Failed',
        'kpi.ttft': 'First token',
        'kpi.ttftShort': 'First token',
        'kpi.cacheHint': 'Cache hit rate = cache reads ÷ (input + cache reads)',
        'kpi.reasoningHint': 'Reasoning tokens are shown separately and are not added to total tokens.',
        'kpi.reasoningNote': 'Reasoning excluded from total',
        'kpi.speedHint': 'Arithmetic mean of per-request generation speeds over requests that reported one; first-token latency is the mean time to first token.',
        'kpi.speedNote': 'Mean of per-request samples',
        'tokens.input': 'Input',
        'tokens.output': 'Output',
        'tokens.cacheRead': 'Cache reads',
        'tokens.reasoning': 'Reasoning',
        'trend.title': 'Daily trend',
        'trend.hint': 'Input and output tokens by UTC+8 calendar day',
        'trend.peak': 'Peak {value} · {day}',
        'models.title': 'Usage by model',
        'models.hint': 'Sorted by total tokens · {count} models',
        'models.caption': 'Usage per model in the selected period',
        'col.model': 'Model',
        'col.providers': 'Provider',
        'col.requests': 'Requests',
        'col.input': 'Input',
        'col.output': 'Output',
        'col.cacheRead': 'Cache reads',
        'col.hitRate': 'Hit rate',
        'col.speed': 'Speed',
        'totalRow': 'Total',
        'dist.providersTitle': 'By provider',
        'dist.accountsTitle': 'By account',
        'dist.hint': 'Share of total tokens',
        'dist.unattributed': 'Unattributed',
        'unit.tokens': 'tokens',
        'unit.requests': 'requests',
        'recent.title': 'Recent requests',
        'recent.hint': 'Live ledger for this run · latest {count}',
        'recent.liveHint': 'Live ledger for this run',
        'recent.empty': 'No requests recorded in this run yet',
        'recent.emptyHint': 'The summary above comes from the saved history ledger; new requests after this plugin starts appear here.',
        'recent.unavailable': 'Recent requests are unavailable; the summary above is still current',
        'recent.unavailableHint': 'The live request ledger from dsh-free-model could not be read. This will be retried on the next refresh.',
        'recent.caption': 'Latest model requests from this run',
        'recent.time': 'Time',
        'recent.model': 'Model',
        'recent.provider': 'Provider',
        'recent.status': 'Result',
        'recent.duration': 'Duration',
        'recent.input': 'Input',
        'recent.output': 'Output',
        'recent.ok': 'Success',
        'recent.failed': 'Failed',
        'empty.title': 'No usage yet',
        'empty.body': 'dsh-free-model has not recorded any model requests yet. Connect a channel and finish a model conversation; token usage will appear here.',
        'empty.hint': 'Reads only the local token ledger; nothing is uploaded and no account credentials are read.',
        'missing.title': 'No usage ledger found yet',
        'missing.body': 'Make sure dsh-free-model is installed and enabled, then complete at least one model request. Usage appears here after the first request settles.',
        'missing.hint': 'Ledger location: channel-pack/token-ledger.json inside the DSH data directory.',
        'invalid.title': 'Usage ledger could not be read',
        'invalid.body': 'The ledger may be mid-update or in an unsupported format. Try again in a moment.',
        'ledgerError.title': 'Could not open the usage ledger',
        'ledgerError.body': 'The Host could not read the dsh-free-model usage file. Check file permissions and try again.',
        'error.title': 'Unable to load usage',
        'error.unauthorized': 'You do not have permission to read usage. Your sign-in may have expired; refresh the page and try again.',
        'error.timeout': 'Reading usage timed out. Please try again.',
        'error.unavailable': 'The usage endpoint is unavailable. Make sure the Model usage plugin is enabled, then retry.',
        'error.server': 'The Host failed to read usage. Please try again in a moment.',
        'error.network': 'Could not reach the usage endpoint. Check that DeepSeek Harness is running, then retry.',
        'error.stale': 'Refresh failed. Showing the last data read successfully.',
        'error.retry': 'Retry',
        'period.empty': 'No requests recorded in this period.',
        'period.emptyHint': 'Switch to a longer range to see earlier usage.',
        'view.7d': 'View last 7 days',
        'view.30d': 'View last 30 days',
        'view.all': 'View all',
        'footer.note': 'Data comes from the local dsh-free-model token ledger and covers only requests made through its connected channels. Days follow UTC+8 and history is retained for 90 days. Cost is not estimated. Total tokens = input + output; reasoning tokens are shown separately and are not added to the total. Average generation speed is the arithmetic mean over requests that reported a speed.',
        'footer.ledgerUpdated': 'Ledger last written {time}',
      },
    }

    /** Friendly labels for the channel ids dsh-free-model records in its ledger. */
    const PROVIDERS = {
      codearts: { zh: 'CodeArts', en: 'CodeArts' },
      buddy: { zh: 'WorkBuddy 国内版', en: 'WorkBuddy (China)' },
      workbuddy: { zh: 'WorkBuddy 国际版', en: 'WorkBuddy (Global)' },
      lobsterai: { zh: 'LobsterAI', en: 'LobsterAI' },
      qoder: { zh: 'Qoder', en: 'Qoder' },
      qodercn: { zh: 'Qoder 中国版', en: 'Qoder CN' },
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

    /** Credit display units per provider, mirroring dsh-free-model's CHANNEL_CREDITS. */
    const CREDIT_UNITS = {
      codearts: 'credit', buddy: 'credit', workbuddy: 'credit', lobsterai: 'credit',
      qoder: 'credit', qodercn: 'credit', trae: 'credit', cline: 'dollars',
      loomy: 'credit', raccoon: 'credit', minimax: 'credit', zcode: 'tokens',
      gemini: 'quota', officeace: 'credit', accio: 'credit', doubao: 'credit',
    }

    /**
     * Providers whose check-in can be driven by the one-click claim button:
     * `credits.claimAll` registered `claim` for these (OfficeAce claims on the
     * cloud side when balances are read; Doubao and Accio have no manual
     * check-in endpoint; Cline, Gemini and Raccoon only expose a balance).
     */
    const CHECKIN_PROVIDERS = ['codearts', 'buddy', 'lobsterai', 'qoder', 'qodercn', 'trae', 'loomy', 'minimax', 'zcode']

    /** Normalize the channel-pack balance shapes (number, or {total, ...}). */
    function totalOf(balance) {
      if (typeof balance === 'number' && Number.isFinite(balance)) return balance
      if (balance && typeof balance === 'object' && Number.isFinite(balance.total)) return balance.total
      return null
    }

    /** One-line balance reading for a provider row; `undefined` means loading. */
    function providerBalanceText(t, providerId, value, tag) {
      if (value === undefined) return '…'
      if (value === null || value.failed) return '—'
      const unit = CREDIT_UNITS[providerId] ?? 'credit'
      if (unit === 'quota') return value.known > 0 ? tr(t, 'prov.accounts', { count: fmtInt(value.known, tag) }) : '—'
      if (value.known === 0) return '—'
      if (unit === 'dollars') return '$' + fmtCompact(value.total, tag)
      if (unit === 'tokens') return fmtCompact(value.total, tag)
      return fmtCompact(value.total, tag) + ' ' + t('prov.creditUnit')
    }

    // ── styles ────────────────────────────────────────────────────────────────
    const CSS = `
.mu_root {
  display: flex; flex-direction: column; width: 100%; height: 100%;
  min-width: 0; min-height: 0; overflow: hidden; box-sizing: border-box;
  color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base);
  font-size: 14px; line-height: 1.6; text-align: left;
}
.mu_root *, .mu_root *::before, .mu_root *::after { box-sizing: border-box; }
.mu_root button { font-family: inherit; }
.mu_root button:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); outline-offset: 2px; }
.mu_scroll { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; scrollbar-gutter: stable; }
.mu_content {
  --mu-inset: clamp(24px, 4vw, 48px);
  max-width: calc(960px + 2 * var(--mu-inset)); margin: 0 auto;
  padding: 0 var(--mu-inset) 40px; min-height: 100%;
  display: flex; flex-direction: column; box-sizing: border-box;
}
@media (max-width: 767px) { .mu_content { --mu-inset: 20px; } }
.mu_header { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px 24px; padding-top: 28px; margin-bottom: 18px; }
html[data-platform='darwin'] .mu_header { padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px)); }
.mu_heading { min-width: 0; flex: 1 1 260px; }
.mu_title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.mu_sub { margin: 4px 0 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); }
.mu_toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; min-height: 32px; }
.mu_stamp { font-size: 12px; line-height: 20px; color: var(--dsw-alias-label-secondary); white-space: nowrap; font-variant-numeric: tabular-nums; }
.mu_btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  height: 32px; padding: 0 12px; border-radius: var(--dsw-radius-md, 8px);
  border: 1px solid var(--dsw-alias-border-l2); background: transparent;
  color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 20px; font-weight: 500;
  cursor: pointer; white-space: nowrap; transition: background-color .15s ease, border-color .15s ease;
}
.mu_btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-layer-2)); }
.mu_btn:active:not(:disabled) { background: var(--dsw-alias-interactive-bg-active, var(--dsw-alias-bg-layer-2)); }
.mu_btn:disabled { opacity: .6; cursor: default; }
.mu_spin { animation: mu_spin .9s linear infinite; }
@keyframes mu_spin { to { transform: rotate(360deg); } }
.mu_controls { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; margin-bottom: 18px; }
.mu_tabs {
  display: inline-flex; flex-wrap: wrap; align-items: center; gap: 2px; padding: 3px;
  border-radius: var(--dsw-radius-lg, 12px); background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l2);
}
.mu_tab {
  appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-secondary);
  height: 28px; padding: 0 12px; border-radius: var(--dsw-radius-md, 8px);
  font-size: 13px; line-height: 20px; font-weight: 400; cursor: pointer; white-space: nowrap;
  transition: background-color .15s ease, color .15s ease;
}
.mu_tab:hover { background: var(--dsw-alias-interactive-bg-hover, transparent); color: var(--dsw-alias-label-primary); }
.mu_tab[aria-selected='true'] {
  background: var(--dsw-alias-interactive-bg-active, var(--dsw-alias-bg-overlay));
  color: var(--dsw-alias-label-primary); font-weight: 500;
}
.mu_range { font-size: 12px; line-height: 20px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; white-space: nowrap; }
.mu_panelBody { display: flex; flex-direction: column; gap: 28px; min-width: 0; }
.mu_panelBody:focus { outline: none; }
.mu_banner {
  display: flex; align-items: flex-start; gap: 8px; margin-bottom: 16px; padding: 10px 12px;
  border-radius: var(--dsw-radius-md, 8px); font-size: 13px; line-height: 20px;
  color: var(--dsw-alias-label-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 38%, var(--dsw-alias-border-l2));
}
.mu_banner svg { flex: none; margin-top: 3px; color: var(--dsw-alias-state-warn-primary); }
.mu_kpiGrid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)); gap: 12px; }
.mu_card {
  min-width: 0; background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-xl, 16px);
}
.mu_kpi { padding: 16px 18px 17px; display: flex; flex-direction: column; min-width: 0; }
.mu_kpiLabel { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.mu_kpiValue { margin-top: 6px; font-size: 28px; line-height: 36px; font-weight: 500; letter-spacing: -0.01em; color: var(--dsw-alias-label-primary); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.mu_kpiSub { margin-top: 8px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.mu_kpiBreak { margin-top: 8px; display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.mu_kpiBreak > span { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
.mu_kpiBreak b { font-weight: 500; color: var(--dsw-alias-label-primary); }
.mu_swatch { width: 7px; height: 7px; border-radius: 2px; flex: none; display: inline-block; }
.mu_swatchInput { background: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); }
.mu_swatchOutput { background: var(--dsw-alias-state-success-primary); }
.mu_split { display: flex; height: 4px; margin-top: 12px; border-radius: 2px; overflow: hidden; background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent); gap: 1px; }
.mu_split > span { display: block; height: 100%; }
.mu_splitInput { background: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); }
.mu_splitOutput { background: var(--dsw-alias-state-success-primary); }
.mu_errText { color: var(--dsw-alias-state-error-primary); font-weight: 500; }
.mu_section { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.mu_sectionHead { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 6px 16px; }
.mu_sectionTitles { min-width: 0; }
.mu_sectionTitle { margin: 0; font-size: 15px; line-height: 22px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.mu_sectionHint { margin: 2px 0 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.mu_legend { display: inline-flex; align-items: center; gap: 14px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.mu_legendItem { display: inline-flex; align-items: center; gap: 6px; }
.mu_chartCard { padding: 18px 18px 10px; }
.mu_plot { display: flex; align-items: stretch; gap: 4px; height: 188px; }
.mu_plotDense { gap: 2px; }
.mu_barCol {
  appearance: none; -webkit-appearance: none; display: flex; flex-direction: column; flex: 1 1 0; min-width: 0; height: 100%;
  margin: 0; padding: 0; border: 0; border-radius: 6px; background: transparent; color: inherit; font: inherit; text-align: center; cursor: default;
}
.mu_barSlot { flex: 1; min-height: 0; display: flex; align-items: flex-end; justify-content: center; width: 100%; }
.mu_barStack { width: 100%; max-width: 32px; min-height: 3px; display: flex; flex-direction: column-reverse; overflow: hidden; border-radius: 6px 6px 2px 2px; transition: filter .15s ease; }
.mu_plotDense .mu_barStack { border-radius: 3px 3px 1px 1px; max-width: 22px; }
.mu_barCol:hover .mu_barStack { filter: brightness(1.14); }
.mu_barCol[aria-pressed='true'] .mu_barStack { filter: brightness(1.12); }
.mu_seg { display: block; width: 100%; flex: none; }
.mu_segInput { background: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); }
.mu_segOutput { background: var(--dsw-alias-state-success-primary); }
.mu_tick { display: block; height: 22px; padding-top: 6px; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary); text-align: center; white-space: nowrap; font-variant-numeric: tabular-nums; }
.mu_barCol[aria-pressed='true'] .mu_tick { color: var(--dsw-alias-label-primary); font-weight: 500; }
.mu_dayDetail { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 12px; margin: 10px 0 0; padding-top: 10px; border-top: 1px solid var(--dsw-alias-border-l1); min-height: 38px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.mu_dayDetail b { font-weight: 500; color: var(--dsw-alias-label-primary); }
.mu_tableWrap { overflow-x: auto; -webkit-overflow-scrolling: touch; }
.mu_table { width: 100%; border-collapse: collapse; font-size: 13px; line-height: 20px; }
.mu_models { min-width: 780px; }
.mu_recent { min-width: 700px; }
.mu_table th, .mu_table td { padding: 10px 12px; text-align: left; vertical-align: middle; }
.mu_table th:first-child, .mu_table td:first-child { padding-left: 18px; }
.mu_table th:last-child, .mu_table td:last-child { padding-right: 18px; }
.mu_table thead th {
  font-size: 12px; line-height: 18px; font-weight: 400; color: var(--dsw-alias-label-secondary);
  white-space: nowrap; border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.mu_table tbody td { border-top: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-primary); }
.mu_table tbody tr:first-child td { border-top: 0; }
.mu_table tbody tr:hover td { background: var(--dsw-alias-interactive-bg-hover, transparent); }
.mu_table tfoot td { border-top: 1px solid var(--dsw-alias-border-l2); font-weight: 500; color: var(--dsw-alias-label-primary); padding-top: 11px; padding-bottom: 11px; }
.mu_num { text-align: right !important; font-variant-numeric: tabular-nums; white-space: nowrap; }
.mu_modelName { font-weight: 500; overflow-wrap: anywhere; word-break: break-word; }
.mu_chips { display: inline-flex; flex-wrap: wrap; gap: 4px; }
.mu_chip {
  display: inline-flex; align-items: center; height: 20px; padding: 0 7px; border-radius: 5px;
  font-size: 11px; line-height: 18px; white-space: nowrap;
  color: var(--dsw-alias-label-secondary); background: color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent);
  border: 1px solid var(--dsw-alias-border-l1);
}
.mu_muted { color: var(--dsw-alias-label-secondary); }
.mu_speed { display: block; }
.mu_speedSub { display: block; margin-top: 1px; font-size: 11px; line-height: 16px; font-weight: 400; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.mu_twoCol { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: 20px 16px; align-items: start; }
.mu_distCard { padding: 6px 18px; }
.mu_distList { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.mu_distRow { padding: 11px 0 12px; border-top: 1px solid var(--dsw-alias-border-l1); min-width: 0; }
.mu_distRow:first-child { border-top: 0; }
.mu_distHead { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; min-width: 0; }
.mu_distName { min-width: 0; font-size: 13px; line-height: 20px; font-weight: 500; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mu_distValue { flex: none; font-size: 13px; line-height: 20px; font-weight: 500; color: var(--dsw-alias-label-primary); font-variant-numeric: tabular-nums; white-space: nowrap; }
.mu_unit { margin-left: 2px; font-size: 11px; font-weight: 400; color: var(--dsw-alias-label-secondary); }
.mu_distSub { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-top: 1px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.mu_distSub > span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mu_distSub > span:last-child { flex: none; }
.mu_shareTrack { height: 4px; margin-top: 8px; border-radius: 2px; overflow: hidden; background: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent); }
.mu_shareFill { display: block; height: 100%; border-radius: 2px; background: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); }
.mu_badge { display: inline-flex; align-items: center; gap: 5px; height: 20px; padding: 0 7px; border-radius: 5px; font-size: 11px; line-height: 18px; font-weight: 500; white-space: nowrap; }
.mu_badgeOk { color: var(--dsw-alias-label-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 14%, transparent); }
.mu_badgeErr { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 11%, transparent); }
.mu_badgeDot { width: 5px; height: 5px; border-radius: 50%; background: var(--dsw-alias-state-success-primary); flex: none; }
.mu_failReason { display: block; max-width: 230px; margin-top: 3px; font-size: 11px; line-height: 16px; color: var(--dsw-alias-state-error-primary); white-space: normal; overflow-wrap: anywhere; }
.mu_recentState { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 28px 20px; text-align: center; }
.mu_recentStateTitle { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.mu_recentStateHint { margin: 0; max-width: 440px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.mu_infoRow { display: flex; flex-wrap: wrap; gap: 4px 8px; margin-top: 6px; }
.mu_infoTag {
  display: inline-flex; align-items: center; min-height: 18px; padding: 0 6px; border-radius: 5px;
  font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary);
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent);
}
.mu_periodEmpty { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 48px 24px; text-align: center; }
.mu_periodEmptyTitle { margin: 0; font-size: 15px; line-height: 22px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.mu_periodEmptyHint { margin: 0 0 8px; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); }
.mu_state { display: flex; flex-direction: column; align-items: center; padding: 56px 24px 64px; text-align: center; }
.mu_stateIcon { color: var(--dsw-alias-label-secondary); margin-bottom: 16px; display: inline-flex; }
.mu_stateIconError { color: var(--dsw-alias-state-error-primary); }
.mu_stateTitle { margin: 0; font-size: 16px; line-height: 24px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.mu_stateBody { margin: 8px 0 0; max-width: 480px; font-size: 13px; line-height: 21px; color: var(--dsw-alias-label-secondary); }
.mu_stateHint { margin: 10px 0 0; max-width: 480px; font-size: 12px; line-height: 19px; color: var(--dsw-alias-label-secondary); opacity: .85; }
.mu_stateActions { margin-top: 20px; display: flex; gap: 8px; }
.mu_skeletonWrap { display: flex; flex-direction: column; gap: 24px; }
.mu_skel { border-radius: 6px; background: color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent); animation: mu_pulse 1.5s ease-in-out infinite; }
.mu_skelLabel { width: 42%; height: 12px; }
.mu_skelValue { width: 60%; height: 28px; margin-top: 14px; }
.mu_skelSub { width: 78%; height: 12px; margin-top: 16px; }
.mu_skelPanel { height: 220px; border-radius: var(--dsw-radius-xl, 16px); }
@keyframes mu_pulse { 0%, 100% { opacity: 1; } 50% { opacity: .45; } }
.mu_footer { margin-top: auto; padding-top: 30px; }
.mu_footnote { margin: 0; padding-top: 14px; border-top: 1px solid var(--dsw-alias-border-l1); font-size: 12px; line-height: 19px; color: var(--dsw-alias-label-secondary); }
.mu_footSep { margin: 0 6px; }
.mu_srOnly { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.mu_prov { gap: 10px; }
.mu_provCard { padding: 6px 18px; }
.mu_provState { margin: 12px 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); display: flex; align-items: center; gap: 10px; }
.mu_provList { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 0 28px; }
.mu_provRow { display: inline-flex; align-items: baseline; gap: 8px; padding: 11px 0 12px; border-bottom: 1px solid var(--dsw-alias-border-l1); min-width: 150px; }
.mu_provRow:nth-last-child(-n+4):nth-child(4n+1), .mu_provRow:last-child { border-bottom: 0; }
.mu_provName { font-size: 13px; line-height: 20px; font-weight: 500; color: var(--dsw-alias-label-primary); white-space: nowrap; }
.mu_provBalance { font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; white-space: nowrap; }
.mu_provFail { color: var(--dsw-alias-state-error-primary); }
.mu_provActions { display: inline-flex; align-items: center; gap: 8px; }
.mu_btnPrimary { background: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); border-color: transparent; color: var(--dsw-alias-bg-base); }
.mu_btnPrimary:hover:not(:disabled) { filter: brightness(1.08); background: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); }
.mu_btnPrimary:active:not(:disabled) { filter: brightness(.95); background: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); }
.mu_checkDot { width: 7px; height: 7px; border-radius: 50%; background: var(--dsw-alias-state-success-primary); display: inline-block; flex: none; }
.mu_provNotice { margin: 8px 0 0; font-size: 12px; line-height: 19px; color: var(--dsw-alias-label-secondary); }
.mu_provNoticeOk { color: var(--dsw-alias-state-success-primary); }
@media (max-width: 520px) {
  .mu_header { padding-top: 22px; }
  .mu_toolbar { width: 100%; justify-content: space-between; }
  .mu_kpiValue { font-size: 26px; line-height: 34px; }
  .mu_plot { height: 160px; }
}
@media (prefers-reduced-motion: reduce) {
  .mu_root *, .mu_root *::before, .mu_root *::after { animation: none !important; transition: none !important; }
}
`

    // ── formatting helpers ────────────────────────────────────────────────────
    const NF_CACHE = new Map()
    function numberFormat(tag, options) {
      const key = `${tag}|${JSON.stringify(options)}`
      let format = NF_CACHE.get(key)
      if (format === undefined) {
        try { format = new Intl.NumberFormat(tag, options) } catch { format = new Intl.NumberFormat('en-US', options) }
        NF_CACHE.set(key, format)
      }
      return format
    }

    function tr(t, key, vars) {
      let text = String(t(key))
      if (vars !== undefined) for (const [name, value] of Object.entries(vars)) text = text.replaceAll(`{${name}}`, String(value))
      return text
    }

    function detectLang(t) {
      let raw = ''
      try { raw = typeof t?.locale === 'string' ? t.locale : '' } catch { raw = '' }
      if (raw === '' && typeof document !== 'undefined') raw = document.documentElement?.lang ?? ''
      if (raw === '' && typeof navigator !== 'undefined') raw = navigator.language ?? ''
      return String(raw).toLowerCase().startsWith('zh') ? 'zh' : 'en'
    }

    function localeTag(lang) {
      return lang === 'zh' ? 'zh-CN' : 'en-US'
    }

    function fmtInt(value, tag) {
      const number = Number(value)
      if (!Number.isFinite(number)) return '—'
      return numberFormat(tag, { maximumFractionDigits: 0 }).format(Math.round(number))
    }

    function fmtCompact(value, tag) {
      const number = Number(value)
      if (!Number.isFinite(number)) return '—'
      try {
        return new Intl.NumberFormat(tag, { notation: 'compact', maximumFractionDigits: 1 }).format(number)
      } catch {
        return fmtInt(number, tag)
      }
    }

    /**
     * Format a ratio as a percentage. A rate that is genuinely below 100% is
     * never rounded up to "100%": it is capped at 99.9% so a success rate can
     * not read "100%" beside a non-zero failure count.
     */
    function fmtPct(ratio) {
      if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return '—'
      const pct = ratio * 100
      if (pct <= 0) return '0%'
      if (pct >= 100) return '100%'
      if (pct >= 99.95) return '99.9%'
      if (pct < 0.1) return '<0.1%'
      return `${pct.toFixed(1).replace(/\.0$/, '')}%`
    }

    function fmtDuration(ms, tag) {
      if (ms === null || ms === undefined || !Number.isFinite(ms) || ms <= 0) return '—'
      if (ms < 1000) return `${fmtInt(ms, tag)} ms`
      return `${numberFormat(tag, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(ms / 1000)} s`
    }

    function fmtTps(value, tag) {
      if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return '—'
      return `${numberFormat(tag, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value)} tok/s`
    }

    function pad2(value) {
      return String(value).padStart(2, '0')
    }

    function fmtClock(ts) {
      const date = new Date(ts)
      if (!Number.isFinite(date.getTime())) return '—'
      return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
    }

    function fmtDateTime(ts, tag) {
      const date = new Date(ts)
      if (!Number.isFinite(date.getTime())) return '—'
      try {
        return new Intl.DateTimeFormat(tag, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(date)
      } catch {
        return date.toLocaleString()
      }
    }

    function fmtFullDate(ts, tag) {
      const date = new Date(ts)
      if (!Number.isFinite(date.getTime())) return ''
      try {
        return new Intl.DateTimeFormat(tag, { dateStyle: 'medium', timeStyle: 'medium' }).format(date)
      } catch {
        return date.toLocaleString()
      }
    }

    function providerLabel(id, lang) {
      const raw = typeof id === 'string' ? id : String(id ?? '')
      if (raw === '') return '—'
      const entry = PROVIDERS[raw.toLowerCase()]
      if (entry === undefined) return raw
      return entry[lang] ?? entry.en
    }

    function classifyError(reason) {
      const status = Number(reason?.status)
      if (status === 401 || status === 403) return 'unauthorized'
      if (status === 404) return 'unavailable'
      if (status >= 500) return 'server'
      if (reason?.name === 'AbortError' || reason?.code === 'timeout') return 'timeout'
      if (!(reason instanceof TypeError)) return 'server'
      return 'network'
    }

    // ── icons ─────────────────────────────────────────────────────────────────
    function UsageNavIcon({ size = 16 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 2.1, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false',
        style: { display: 'block' },
      },
      h('path', { d: 'M6 19.5v-6' }),
      h('path', { d: 'M12 19.5V9' }),
      h('path', { d: 'M18 19.5V4.5' }))
    }

    function RefreshIcon({ spin = false }) {
      return h('svg', {
        width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false',
        className: spin ? 'mu_spin' : undefined,
      },
      h('path', { d: 'M20 11a8 8 0 0 0-14.9-3.5' }),
      h('path', { d: 'M4 4v4h4' }),
      h('path', { d: 'M4 13a8 8 0 0 0 14.9 3.5' }),
      h('path', { d: 'M20 20v-4h-4' }))
    }

    function EmptyArtwork() {
      return h('svg', { width: 56, height: 56, viewBox: '0 0 56 56', fill: 'none', 'aria-hidden': 'true', focusable: 'false' },
        h('rect', { x: 5.5, y: 5.5, width: 45, height: 45, rx: 13, stroke: 'currentColor', strokeOpacity: 0.3 }),
        h('path', { d: 'M18 38v-8M28 38V24M38 38V19', stroke: 'currentColor', strokeWidth: 3, strokeLinecap: 'round', strokeOpacity: 0.6 }))
    }

    function AlertIcon({ size = 14 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
        h('circle', { cx: 12, cy: 12, r: 9 }),
        h('path', { d: 'M12 7.5v5.5' }),
        h('path', { d: 'M12 16.5v.01' }))
    }

    // ── data loading ──────────────────────────────────────────────────────────
    const API_PATH = (() => {
      try { return new URL('api/model-usage/overview', document.baseURI).pathname } catch { return '/api/model-usage/overview' }
    })()

    const RPC_PATH = '/api/channel-pack'

    /**
     * JSON-RPC envelope client for the channel-pack host service, following
     * dsh-model-selection-balances' same-origin fetch transport: the shell
     * connection service may be absent in this page, but a same-origin POST
     * always works.
     */
    function createChannelRpc() {
      return async function rpc(method, payload, timeoutMs = 90_000) {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
        const timer = setTimeout(() => controller?.abort(), timeoutMs)
        const rpcId = `mu-${Date.now()}-${Math.random().toString(36).slice(2)}`
        try {
          const response = await fetch(RPC_PATH.slice(1), {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            // The gateway envelope routes on a fixed method name; the actual
            // channel-pack call travels inside the payload (same shape the
            // shell connection service posts).
            body: JSON.stringify({ type: 'client-request', rpcId, method: 'channel-pack', payload: { method, payload } }),
            signal: controller?.signal,
          })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          const full = await response.json()
          if (full?.rpcId !== rpcId) throw new Error('rpcId mismatch')
          const result = full.result
          if (result?.ok === true) return result.value
          if (result?.ok === false) throw new Error(result.error?.message ?? result.error?.code ?? 'rpc-failed')
          return result
        } finally { clearTimeout(timer) }
      }
    }

    function createApi(ctx) {
      async function loadOverview(signal) {
        const controller = new AbortController()
        let timedOut = false
        const timer = setTimeout(() => { timedOut = true; controller.abort() }, 10_000)
        const onAbort = () => controller.abort()
        if (signal !== undefined) {
          if (signal.aborted) controller.abort()
          else signal.addEventListener('abort', onAbort, { once: true })
        }
        try {
          const response = await fetch(API_PATH, {
            method: 'GET', headers: { accept: 'application/json' }, cache: 'no-store', redirect: 'error', signal: controller.signal,
          })
          let payload = null
          try { payload = await response.json() } catch { payload = null }
          if (!response.ok) {
            const error = new Error(payload?.error ?? `HTTP ${response.status}`)
            error.status = response.status
            throw error
          }
          if (payload === null || typeof payload !== 'object' || typeof payload.status !== 'string') throw new Error('invalid response')
          return payload
        } catch (error) {
          if (timedOut) { const timeout = new Error('timeout'); timeout.code = 'timeout'; throw timeout }
          throw error
        } finally {
          clearTimeout(timer)
          if (signal !== undefined) signal.removeEventListener('abort', onAbort)
        }
      }

      async function loadRecent(signal) {
        let connection
        try { connection = ctx?.connection } catch { connection = undefined }
        if (connection === undefined && typeof ctx?.get === 'function') {
          try { connection = ctx.get('connection') } catch { connection = undefined }
        }
        if (connection?.rpc?.call === undefined) throw new Error('rpc-unavailable')
        const result = await connection.rpc.call('/api', 'channel-pack', { method: 'usage.tokenLedger', payload: { limit: RECENT_LIMIT } }, signal)
        if (result?.ok === true) {
          const entries = result.value?.snapshot?.entries
          return Array.isArray(entries) ? entries.slice(0, RECENT_LIMIT) : []
        }
        throw new Error(result?.error?.message ?? 'rpc-failed')
      }

      return { loadOverview, loadRecent }
    }

    function useUsageData(loadOverview, loadRecent) {
      const [state, setState] = useState({ data: null, error: null, recent: [], recentStatus: 'loading', updatedAt: null })
      const [busy, setBusy] = useState(true)
      const abortRef = useRef(null)
      const mounted = useRef(false)

      const refresh = useCallback(async () => {
        try { abortRef.current?.abort() } catch { /* already settled */ }
        const controller = new AbortController()
        abortRef.current = controller
        setBusy(true)
        let overview
        let recent
        try {
          [overview, recent] = await Promise.allSettled([
            Promise.resolve().then(() => loadOverview(controller.signal)),
            Promise.resolve().then(() => loadRecent(controller.signal)),
          ])
        } catch (error) {
          overview = { status: 'rejected', reason: error }
          recent = { status: 'rejected', reason: error }
        }
        if (!mounted.current || controller.signal.aborted) return
        setBusy(false)
        if (overview.status === 'fulfilled' && overview.value !== null && typeof overview.value === 'object' && typeof overview.value.status === 'string') {
          const recentOk = recent.status === 'fulfilled' && Array.isArray(recent.value)
          setState({
            data: overview.value,
            error: null,
            recent: recentOk ? recent.value : [],
            recentStatus: recentOk ? 'ready' : 'unavailable',
            updatedAt: Date.now(),
          })
        } else {
          const code = classifyError(overview.status === 'rejected' ? overview.reason : new Error('invalid response'))
          setState(previous => ({ ...previous, error: code }))
        }
      }, [loadOverview, loadRecent])

      useEffect(() => {
        mounted.current = true
        void refresh()
        const timer = setInterval(() => {
          if (typeof document === 'undefined' || document.visibilityState !== 'hidden') void refresh()
        }, REFRESH_MS)
        const onVisibility = () => {
          if (typeof document !== 'undefined' && document.visibilityState === 'visible') void refresh()
        }
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility)
        return () => {
          mounted.current = false
          try { abortRef.current?.abort() } catch { /* already settled */ }
          clearInterval(timer)
          if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility)
        }
      }, [refresh])

      return { ...state, busy, refresh }
    }

    // ── small presentational pieces ───────────────────────────────────────────
    function KpiCard({ label, value, valueTitle, children }) {
      return h('div', { className: 'mu_card mu_kpi' },
        h('span', { className: 'mu_kpiLabel' }, label),
        h('span', { className: 'mu_kpiValue', title: valueTitle ?? value }, value),
        children)
    }

    function KpiGrid({ totals, t, tag }) {
      const total = totals.totalTokens
      const succeeded = Math.max(0, totals.requests - totals.errors)
      const inputPct = total > 0 ? (totals.inputTokens / total) * 100 : 0
      const outputPct = total > 0 ? (totals.outputTokens / total) * 100 : 0
      return h('div', { className: 'mu_kpiGrid' },
        h(KpiCard, { label: t('kpi.total'), value: fmtCompact(total, tag), valueTitle: `${fmtInt(total, tag)} = ${t('tokens.input')} ${fmtInt(totals.inputTokens, tag)} + ${t('tokens.output')} ${fmtInt(totals.outputTokens, tag)}. ${t('kpi.reasoningHint')}` },
          h('div', { className: 'mu_kpiBreak' },
            h('span', null, h('i', { className: 'mu_swatch mu_swatchInput', 'aria-hidden': 'true' }), `${t('tokens.input')} `, h('b', null, fmtInt(totals.inputTokens, tag))),
            h('span', null, h('i', { className: 'mu_swatch mu_swatchOutput', 'aria-hidden': 'true' }), `${t('tokens.output')} `, h('b', null, fmtInt(totals.outputTokens, tag))),
            totals.reasoningTokens > 0 ? h('span', null, `${t('tokens.reasoning')} `, h('b', null, fmtInt(totals.reasoningTokens, tag))) : null),
          totals.reasoningTokens > 0 ? h('div', { className: 'mu_infoRow' }, h('span', { className: 'mu_infoTag' }, t('kpi.reasoningNote'))) : null,
          total > 0 ? h('div', { className: 'mu_split', 'aria-hidden': 'true' },
            totals.inputTokens > 0 ? h('span', { className: 'mu_splitInput', style: { width: `${inputPct}%` } }) : null,
            totals.outputTokens > 0 ? h('span', { className: 'mu_splitOutput', style: { width: `${outputPct}%` } }) : null) : null),
        h(KpiCard, { label: t('kpi.requests'), value: fmtInt(totals.requests, tag), valueTitle: fmtInt(totals.requests, tag) },
          h('div', { className: 'mu_kpiSub' },
            `${t('kpi.successRate')} ${fmtPct(totals.successRate)} · ${t('kpi.failed')} `,
            totals.errors > 0 ? h('span', { className: 'mu_errText' }, fmtInt(totals.errors, tag)) : fmtInt(0, tag))),
        h(KpiCard, { label: t('kpi.cache'), value: fmtPct(totals.cacheHitRate), valueTitle: t('kpi.cacheHint') },
          h('div', { className: 'mu_kpiSub' }, `${t('tokens.cacheRead')} ${fmtInt(totals.cacheReadTokens, tag)}`)),
        h(KpiCard, { label: t('kpi.speed'), value: fmtTps(totals.avgTps, tag), valueTitle: t('kpi.speedHint') },
          h('div', { className: 'mu_infoRow' }, h('span', { className: 'mu_infoTag' }, t('kpi.speedNote'))),
          h('div', { className: 'mu_kpiSub' }, `${t('kpi.ttft')} ${fmtDuration(totals.avgTtftMs, tag)}`)))
    }

    function PeriodTabs({ period, setPeriod, t, idBase }) {
      const refs = useRef({})
      const onKeyDown = (event) => {
        const index = PERIODS.indexOf(period)
        let next = null
        if (event.key === 'ArrowRight') next = (index + 1) % PERIODS.length
        else if (event.key === 'ArrowLeft') next = (index - 1 + PERIODS.length) % PERIODS.length
        else if (event.key === 'Home') next = 0
        else if (event.key === 'End') next = PERIODS.length - 1
        if (next === null) return
        event.preventDefault()
        setPeriod(PERIODS[next])
        refs.current[PERIODS[next]]?.focus()
      }
      return h('div', { className: 'mu_tabs', role: 'tablist', 'aria-label': t('period.label'), onKeyDown },
        PERIODS.map(id => h('button', {
          key: id, type: 'button', role: 'tab', id: `${idBase}-tab-${id}`, className: 'mu_tab',
          'aria-selected': period === id ? 'true' : 'false', 'aria-controls': `${idBase}-panel`,
          tabIndex: period === id ? 0 : -1, ref: node => { refs.current[id] = node },
          onClick: () => setPeriod(id),
        }, t(`period.${id}`))))
    }

    function TrendSection({ days, t, tag, lang }) {
      let maxTotal = 0
      let maxDay = null
      for (const day of days) {
        if (day.totalTokens > maxTotal) { maxTotal = day.totalTokens; maxDay = day }
      }
      if (maxDay === null || maxTotal <= 0) return null
      // Selected day for the readout under the chart. Initialised to the peak
      // day; clicking, tapping or keyboard activation pins another day. Bars
      // are real buttons, so the per-day numbers are reachable without hover.
      const [picked, setPicked] = useState(maxDay.day)
      const active = days.find(day => day.day === picked) ?? maxDay
      const describe = day => `${day.day} · ${t('kpi.total')} ${fmtInt(day.totalTokens, tag)} · ${t('tokens.input')} ${fmtInt(day.inputTokens, tag)} · ${t('tokens.output')} ${fmtInt(day.outputTokens, tag)} · ${t('kpi.requests')} ${fmtInt(day.requests, tag)}`
      const step = Math.max(1, Math.ceil(days.length / 7))
      const ticks = new Set()
      for (let index = 0; index < days.length; index += step) ticks.add(index)
      ticks.add(days.length - 1)
      const dense = days.length > 31
      const hint = `${t('trend.hint')} · ${tr(t, 'trend.peak', { value: fmtCompact(maxTotal, tag), day: maxDay.day.slice(5) })}`
      return h('section', { className: 'mu_section', 'aria-label': t('trend.title') },
        h('div', { className: 'mu_sectionHead' },
          h('div', { className: 'mu_sectionTitles' },
            h('h2', { className: 'mu_sectionTitle' }, t('trend.title')),
            h('p', { className: 'mu_sectionHint' }, hint)),
          h('div', { className: 'mu_legend', 'aria-hidden': 'true' },
            h('span', { className: 'mu_legendItem' }, h('i', { className: 'mu_swatch mu_swatchInput' }), t('tokens.input')),
            h('span', { className: 'mu_legendItem' }, h('i', { className: 'mu_swatch mu_swatchOutput' }), t('tokens.output')))),
        h('div', { className: 'mu_card mu_chartCard' },
          h('div', { className: `mu_plot${dense ? ' mu_plotDense' : ''}`, role: 'group', 'aria-label': t('trend.title') },
            days.map((day, index) => {
              const total = day.totalTokens
              const inputPct = total > 0 ? (day.inputTokens / total) * 100 : 0
              const outputPct = total > 0 ? (day.outputTokens / total) * 100 : 0
              const title = describe(day)
              return h('button', {
                key: day.day, type: 'button', className: 'mu_barCol', title, 'aria-label': title,
                'aria-pressed': day.day === active.day ? 'true' : 'false',
                'data-day': day.day, onClick: () => setPicked(day.day),
              },
                h('div', { className: 'mu_barSlot' },
                  total > 0 ? h('div', { className: 'mu_barStack', style: { height: `${(total / maxTotal) * 100}%` } },
                    day.inputTokens > 0 ? h('span', { className: 'mu_seg mu_segInput', style: { height: `${inputPct}%` } }) : null,
                    day.outputTokens > 0 ? h('span', { className: 'mu_seg mu_segOutput', style: { height: `${outputPct}%` } }) : null) : null),
                h('span', { className: 'mu_tick', 'aria-hidden': 'true' }, ticks.has(index) ? day.day.slice(5) : ''))
            })),
          h('p', { className: 'mu_dayDetail', 'aria-live': 'polite' },
            h('b', null, active.day),
            h('span', null, `${t('kpi.total')} ${fmtInt(active.totalTokens, tag)}`),
            h('span', null, `${t('tokens.input')} ${fmtInt(active.inputTokens, tag)}`),
            h('span', null, `${t('tokens.output')} ${fmtInt(active.outputTokens, tag)}`),
            h('span', null, `${t('kpi.requests')} ${fmtInt(active.requests, tag)}`))))
    }

    function ModelsSection({ models, totals, t, tag, lang }) {
      const columns = [
        ['model', 'col.model', false], ['providers', 'col.providers', false],
        ['requests', 'col.requests', true], ['input', 'col.input', true], ['output', 'col.output', true],
        ['cache', 'col.cacheRead', true], ['hit', 'col.hitRate', true], ['speed', 'col.speed', true],
      ]
      return h('section', { className: 'mu_section', 'aria-label': t('models.title') },
        h('div', { className: 'mu_sectionHead' },
          h('div', { className: 'mu_sectionTitles' },
            h('h2', { className: 'mu_sectionTitle' }, t('models.title')),
            h('p', { className: 'mu_sectionHint' }, tr(t, 'models.hint', { count: fmtInt(models.length, tag) })))),
        h('div', { className: 'mu_card mu_tableWrap' },
          h('table', { className: 'mu_table mu_models' },
            h('caption', { className: 'mu_srOnly' }, t('models.caption')),
            h('thead', null, h('tr', null, columns.map(([key, label, numeric]) => h('th', { key, scope: 'col', className: numeric ? 'mu_num' : undefined }, t(label))))),
            h('tbody', null, models.map((model, index) => h('tr', { key: `${model.model}#${index}` },
              h('td', null, h('span', { className: 'mu_modelName', title: model.model }, model.model || '—')),
              h('td', null, h('span', { className: 'mu_chips' }, model.providers.map(provider => h('span', { key: provider, className: 'mu_chip' }, providerLabel(provider, lang))))),
              h('td', { className: 'mu_num' }, fmtInt(model.requests, tag)),
              h('td', { className: 'mu_num' }, fmtInt(model.inputTokens, tag)),
              h('td', { className: 'mu_num' }, fmtInt(model.outputTokens, tag)),
              h('td', { className: `mu_num${model.cacheReadTokens === 0 ? ' mu_muted' : ''}` }, fmtInt(model.cacheReadTokens, tag)),
              h('td', { className: 'mu_num' }, fmtPct(model.cacheHitRate)),
              h('td', { className: 'mu_num' }, h('span', { className: 'mu_speed' }, fmtTps(model.avgTps, tag), h('span', { className: 'mu_speedSub' }, `${t('kpi.ttftShort')} ${fmtDuration(model.avgTtftMs, tag)}`)))))),
            h('tfoot', null, h('tr', null,
              h('td', null, t('totalRow')),
              h('td', null),
              h('td', { className: 'mu_num' }, fmtInt(totals.requests, tag)),
              h('td', { className: 'mu_num' }, fmtInt(totals.inputTokens, tag)),
              h('td', { className: 'mu_num' }, fmtInt(totals.outputTokens, tag)),
              h('td', { className: 'mu_num' }, fmtInt(totals.cacheReadTokens, tag)),
              h('td', { className: 'mu_num' }, fmtPct(totals.cacheHitRate)),
              h('td', { className: 'mu_num' }, h('span', { className: 'mu_speed' }, fmtTps(totals.avgTps, tag), h('span', { className: 'mu_speedSub' }, `${t('kpi.ttftShort')} ${fmtDuration(totals.avgTtftMs, tag)}`))))))))
    }

    function DistributionList({ rows, kind, totalTokens, t, tag, lang }) {
      return h('ul', { className: 'mu_distList' },
        rows.map((row, index) => {
          const share = totalTokens > 0 ? row.totalTokens / totalTokens : 0
          const name = kind === 'provider'
            ? providerLabel(row.provider, lang)
            : (row.accountId && row.accountId !== '-' ? row.accountId : t('dist.unattributed'))
          return h('li', { key: `${kind}-${row.provider}-${row.accountId ?? ''}-${index}`, className: 'mu_distRow' },
            h('div', { className: 'mu_distHead' },
              h('span', { className: 'mu_distName', title: name }, name),
              h('span', { className: 'mu_distValue' }, fmtCompact(row.totalTokens, tag), h('span', { className: 'mu_unit' }, t('unit.tokens')))),
            h('div', { className: 'mu_distSub' },
              h('span', null, kind === 'account' ? `${providerLabel(row.provider, lang)} · ` : '', `${fmtInt(row.requests, tag)} ${t('unit.requests')}`),
              h('span', null, fmtPct(share))),
            h('div', { className: 'mu_shareTrack', 'aria-hidden': 'true' },
              h('span', { className: 'mu_shareFill', style: { width: row.totalTokens > 0 ? `${Math.max(share * 100, 1.5)}%` : '0%' } })))
        }))
    }

    function DistributionSection({ providers, accounts, totals, t, tag, lang }) {
      if (providers.length === 0 && accounts.length === 0) return null
      const card = (title, kind, rows) => h('section', { className: 'mu_section', 'aria-label': title },
        h('div', { className: 'mu_sectionHead' },
          h('div', { className: 'mu_sectionTitles' },
            h('h2', { className: 'mu_sectionTitle' }, title),
            h('p', { className: 'mu_sectionHint' }, t('dist.hint')))),
        h('div', { className: 'mu_card mu_distCard' }, h(DistributionList, { rows, kind, totalTokens: totals.totalTokens, t, tag, lang })))
      return h('div', { className: 'mu_twoCol' },
        card(t('dist.providersTitle'), 'provider', providers),
        card(t('dist.accountsTitle'), 'account', accounts))
    }

    function RecentSection({ entries, t, tag, lang }) {
      const columns = ['recent.time', 'recent.model', 'recent.provider', 'recent.status', 'recent.duration', 'recent.input', 'recent.output']
      return h('section', { className: 'mu_section', 'aria-label': t('recent.title') },
        h('div', { className: 'mu_sectionHead' },
          h('div', { className: 'mu_sectionTitles' },
            h('h2', { className: 'mu_sectionTitle' }, t('recent.title')),
            h('p', { className: 'mu_sectionHint' }, entries.length > 0 ? tr(t, 'recent.hint', { count: fmtInt(entries.length, tag) }) : t('recent.liveHint')))),
        h('div', { className: 'mu_card mu_tableWrap' },
          h('table', { className: 'mu_table mu_recent' },
            h('caption', { className: 'mu_srOnly' }, t('recent.caption')),
            h('thead', null, h('tr', null, columns.map((label, index) => h('th', { key: label, scope: 'col', className: index === 0 || index >= 4 ? 'mu_num' : undefined }, t(label))))),
            h('tbody', null, entries.map((entry, index) => {
              const failed = typeof entry.error === 'string' && entry.error.length > 0
              const reported = entry.usageReported === true
              return h('tr', { key: `${entry.ts ?? ''}#${index}` },
                h('td', { className: 'mu_num' }, fmtClock(entry.ts)),
                h('td', null, h('span', { className: 'mu_modelName', title: entry.model }, entry.model || '—')),
                h('td', null, h('span', { className: 'mu_chip' }, providerLabel(entry.provider, lang))),
                h('td', null, failed
                  ? h(Fragment, null,
                    h('span', { className: 'mu_badge mu_badgeErr' }, t('recent.failed')),
                    h('span', { className: 'mu_failReason', role: 'note' }, entry.error))
                  : h('span', { className: 'mu_badge mu_badgeOk' }, h('i', { className: 'mu_badgeDot', 'aria-hidden': 'true' }), t('recent.ok'))),
                h('td', { className: 'mu_num' }, fmtDuration(entry.durationMs, tag)),
                h('td', { className: `mu_num${reported ? '' : ' mu_muted'}` }, reported ? fmtInt(entry.inputTokens, tag) : '—'),
                h('td', { className: `mu_num${reported ? '' : ' mu_muted'}` }, reported ? fmtInt(entry.outputTokens, tag) : '—'))
            })))))
    }

    function RecentBlock({ status, entries, t, tag, lang }) {
      if (status === 'loading') {
        return h('section', { className: 'mu_section', 'aria-label': t('recent.title') },
          h('div', { className: 'mu_sectionHead' },
            h('div', { className: 'mu_sectionTitles' },
              h('h2', { className: 'mu_sectionTitle' }, t('recent.title')),
              h('p', { className: 'mu_sectionHint' }, t('recent.liveHint')))),
          h('div', { className: 'mu_card mu_recentState', role: 'status' },
            h('p', { className: 'mu_recentStateTitle' }, t('loading'))))
      }
      if (status === 'ready' && entries.length > 0) return h(RecentSection, { entries, t, tag, lang })
      const unavailable = status !== 'ready'
      return h('section', { className: 'mu_section', 'aria-label': t('recent.title') },
        h('div', { className: 'mu_sectionHead' },
          h('div', { className: 'mu_sectionTitles' },
            h('h2', { className: 'mu_sectionTitle' }, t('recent.title')),
            h('p', { className: 'mu_sectionHint' }, t('recent.liveHint')))),
        h('div', { className: 'mu_card mu_recentState', role: 'status' },
          h('p', { className: 'mu_recentStateTitle' }, t(unavailable ? 'recent.unavailable' : 'recent.empty')),
          h('p', { className: 'mu_recentStateHint' }, t(unavailable ? 'recent.unavailableHint' : 'recent.emptyHint'))))
    }

    function PeriodEmpty({ period, periods, setPeriod, t }) {
      const order = period === 'today' ? ['7d', '30d', 'all'] : period === '7d' ? ['30d', 'all'] : period === '30d' ? ['all'] : []
      const next = order.find(candidate => (periods[candidate]?.totals?.requests ?? 0) > 0)
      return h('div', { className: 'mu_card mu_periodEmpty' },
        h('p', { className: 'mu_periodEmptyTitle' }, t('period.empty')),
        h('p', { className: 'mu_periodEmptyHint' }, t('period.emptyHint')),
        next !== undefined ? h('button', { type: 'button', className: 'mu_btn', onClick: () => setPeriod(next) }, t(`view.${next}`)) : null)
    }

    function rangeText(selected, t) {
      if (selected.from === null || selected.from === undefined) return ''
      if (selected.to === undefined || selected.to === null || selected.from === selected.to) return selected.from
      return `${selected.from} – ${selected.to}`
    }

    function Dashboard({ data, period, setPeriod, error, recent, recentStatus, t, lang, tag, uid }) {
      const periods = data.periods ?? {}
      const selected = periods[period] ?? periods.today
      const totals = selected.totals
      return h(Fragment, null,
        error ? h('div', { className: 'mu_banner', role: 'status' }, h(AlertIcon, { size: 14 }), h('span', null, t('error.stale'))) : null,
        h('div', { className: 'mu_controls' },
          h(PeriodTabs, { period, setPeriod, t, idBase: uid }),
          h('span', { className: 'mu_range' }, rangeText(selected, t))),
        h('div', { id: `${uid}-panel`, role: 'tabpanel', 'aria-labelledby': `${uid}-tab-${period}`, tabIndex: -1, className: 'mu_panelBody' },
          totals.requests === 0
            ? h(PeriodEmpty, { period, periods, setPeriod, t })
            : h(Fragment, null,
              h(KpiGrid, { totals, t, tag }),
              period !== 'today' ? h(TrendSection, { days: selected.byDay, t, tag, lang }) : null,
              h(ModelsSection, { models: selected.byModel, totals, t, tag, lang }),
              h(DistributionSection, { providers: selected.byProvider, accounts: selected.byAccount, totals, t, tag, lang }),
              h(RecentBlock, { status: recentStatus, entries: recent, t, tag, lang }))))
    }

    function StateView({ title, body, hint, error = false, children }) {
      return h('div', { className: 'mu_state' },
        h('div', { className: `mu_stateIcon${error ? ' mu_stateIconError' : ''}` }, error ? h(AlertIcon, { size: 44 }) : h(EmptyArtwork)),
        h('h2', { className: 'mu_stateTitle' }, title),
        h('p', { className: 'mu_stateBody' }, body),
        hint ? h('p', { className: 'mu_stateHint' }, hint) : null,
        children ? h('div', { className: 'mu_stateActions' }, children) : null)
    }

    function LoadingSkeleton({ t }) {
      return h('div', { className: 'mu_skeletonWrap', role: 'status', 'aria-live': 'polite', 'aria-busy': 'true' },
        h('span', { className: 'mu_srOnly' }, t('loading')),
        h('div', { className: 'mu_kpiGrid', 'aria-hidden': 'true' },
          [0, 1, 2, 3].map(index => h('div', { key: index, className: 'mu_card mu_kpi' },
            h('div', { className: 'mu_skel mu_skelLabel' }),
            h('div', { className: 'mu_skel mu_skelValue' }),
            h('div', { className: 'mu_skel mu_skelSub' })))),
        h('div', { className: 'mu_skel mu_skelPanel', 'aria-hidden': 'true' }))
    }

    function ErrorState({ code, t, onRetry, busy }) {
      return h(StateView, {
        title: t('error.title'), body: t(`error.${code}`), error: true,
      }, h('button', { type: 'button', className: 'mu_btn', disabled: busy, 'aria-busy': busy ? 'true' : 'false', onClick: () => { void onRetry() } },
        h(RefreshIcon, { spin: busy }), t('error.retry')))
    }

    // ── provider / credit strip ───────────────────────────────────────────────
    /**
     * Top-of-page strip listing every connected provider with its live credit
     * balance, plus the one-click check-in button. Balances come from the
     * channel-pack `usage.badge` RPC (the same source the composer badge
     * uses); check-in drives `credits.claimAll` per credit-capable provider.
     */
    function ProviderStrip({ rpc, t, lang, tag }) {
      const [state, setState] = useState({ status: 'loading', providers: [], failures: {}, badges: {} })
      const [busy, setBusy] = useState(false)
      const [notice, setNotice] = useState(null)
      const mounted = useRef(false)
      useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

      const load = useCallback(async (force = false) => {
        let statuses
        try {
          statuses = await rpc('provider.status', { providers: Object.keys(CREDIT_UNITS) }, 60_000)
        } catch {
          if (mounted.current) setState(previous => ({ ...previous, status: previous.providers.length > 0 ? 'ready' : 'error' }))
          return
        }
        const connected = Object.entries(statuses?.statuses ?? {})
          .filter(([, info]) => (info?.accounts?.enabled ?? 0) > 0)
          .map(([id]) => id)
        if (mounted.current) setState(previous => ({ ...previous, status: 'ready', providers: connected }))
        await Promise.all(connected.map(async providerId => {
          try {
            const value = await rpc('usage.badge', { provider: providerId, ...(force ? { force: true } : {}) }, 90_000)
            const accounts = Array.isArray(value?.accounts) ? value.accounts : []
            const rows = accounts.map(row => ({ accountId: row?.accountId, total: totalOf(row?.balance) }))
            const known = rows.filter(row => row.total !== null)
            const badge = {
              total: known.reduce((sum, row) => sum + row.total, 0),
              known: known.length,
              accounts: rows.length,
              at: Date.now(),
            }
            if (mounted.current) {
              setState(previous => ({
                ...previous, status: 'ready',
                failures: { ...previous.failures, [providerId]: null },
                badges: { ...previous.badges, [providerId]: badge },
              }))
            }
          } catch (error) {
            if (mounted.current) {
              setState(previous => ({ ...previous, status: 'ready', failures: { ...previous.failures, [providerId]: String(error?.message ?? error) } }))
            }
          }
        }))
      }, [rpc])

      useEffect(() => { void load() }, [load])

      const checkin = useCallback(async () => {
        setBusy(true); setNotice(null)
        let claimedTotal = 0
        let claimedChannels = 0
        const failures = []
        for (const providerId of CHECKIN_PROVIDERS) {
          try {
            const value = await rpc('credits.claimAll', { provider: providerId }, 180_000)
            const summary = value?.summary ?? value
            claimedTotal += Number(summary?.totalCredit ?? 0)
            if (Number(summary?.claimed ?? 0) > 0) claimedChannels += 1
            const failed = (value?.results ?? []).filter(row => row.outcome?.kind === 'failed')
            for (const row of failed) failures.push({ provider: providerId, message: row.outcome?.message ?? '' })
          } catch (error) {
            failures.push({ provider: providerId, message: String(error?.message ?? error) })
          }
        }
        setBusy(false)
        if (!mounted.current) return
        if (claimedChannels > 0 || claimedTotal > 0) {
          setNotice({ tone: 'ok', text: tr(t, 'prov.claimSummary', { credit: fmtInt(claimedTotal, tag), count: fmtInt(claimedChannels, tag) }) })
        } else if (failures.length > 0) {
          setNotice({ tone: 'warn', text: tr(t, 'prov.claimFailed', { name: providerLabel(failures[0].provider, lang), reason: failures[0].message }) })
        } else {
          setNotice({ tone: 'ok', text: t('prov.claimNone') })
        }
        await load(true)
      }, [rpc, t, lang, tag, load])

      const header = h('div', { className: 'mu_sectionHead' },
        h('div', { className: 'mu_sectionTitles' },
          h('h2', { className: 'mu_sectionTitle' }, t('prov.title')),
          h('p', { className: 'mu_sectionHint' }, t('prov.hint'))))

      if (state.status === 'loading') {
        return h('section', { className: 'mu_section mu_prov', 'aria-label': t('prov.title') }, header,
          h('div', { className: 'mu_card mu_provCard' }, h('p', { className: 'mu_provState' }, t('prov.loading'))))
      }
      if (state.status === 'error') {
        return h('section', { className: 'mu_section mu_prov', 'aria-label': t('prov.title') }, header,
          h('div', { className: 'mu_card mu_provCard' },
            h('p', { className: 'mu_provState' }, t('prov.unavailable')),
            h('button', { type: 'button', className: 'mu_btn', onClick: () => { void load(true) } }, t('prov.retry'))))
      }
      if (state.providers.length === 0) {
        return h('section', { className: 'mu_section mu_prov', 'aria-label': t('prov.title') }, header,
          h('div', { className: 'mu_card mu_provCard' }, h('p', { className: 'mu_provState' }, t('prov.none'))))
      }
      return h('section', { className: 'mu_section mu_prov', 'aria-label': t('prov.title') },
        h('div', { className: 'mu_sectionHead' },
          h('div', { className: 'mu_sectionTitles' },
            h('h2', { className: 'mu_sectionTitle' }, t('prov.title')),
            h('p', { className: 'mu_sectionHint' }, t('prov.hint'))),
          h('div', { className: 'mu_provActions' },
            h('button', {
              type: 'button', className: 'mu_btn', disabled: busy, 'aria-busy': busy ? 'true' : 'false',
              title: t('prov.checkinRefresh'), onClick: () => { void load(true) },
            }, h(RefreshIcon, { spin: busy }), t('prov.checkinRefresh')),
            h('button', {
              type: 'button', className: 'mu_btn mu_btnPrimary', disabled: busy, 'aria-busy': busy ? 'true' : 'false',
              title: t('prov.checkinTitle'), onClick: () => { void checkin() },
            }, h('span', { className: busy ? 'mu_spin' : 'mu_checkDot', 'aria-hidden': 'true' }, busy ? h(RefreshIcon) : null), busy ? t('prov.checkinRunning') : t('prov.checkin')))),
        h('div', { className: 'mu_card mu_provCard' },
          h('ul', { className: 'mu_provList' },
            state.providers.map(providerId => {
              const badge = state.badges?.[providerId]
              const failure = state.failures?.[providerId] ?? null
              return h('li', { key: providerId, className: 'mu_provRow' },
                h('span', { className: 'mu_provName' }, providerLabel(providerId, lang)),
                failure !== null
                  ? h('span', { className: 'mu_provBalance mu_provFail', title: failure }, '—')
                  : h('span', { className: 'mu_provBalance' }, providerBalanceText(t, providerId, badge, tag)))
            }))),
        notice !== null ? h('p', { className: `mu_provNotice${notice.tone === 'ok' ? ' mu_provNoticeOk' : ''}`, role: 'status' }, notice.text) : null)
    }

    // ── page ──────────────────────────────────────────────────────────────────
    function UsagePanel(props) {
      const { t, loadOverview, loadRecent, rpc } = props
      const lang = detectLang(t)
      const tag = localeTag(lang)
      const uid = useId()
      const [period, setPeriod] = useState('today')
      const { data, error, recent, recentStatus, updatedAt, busy, refresh } = useUsageData(loadOverview, loadRecent)

      let body
      if (data === null && error === null) {
        body = h(LoadingSkeleton, { t })
      } else if (data === null) {
        body = h(ErrorState, { code: error ?? 'network', t, onRetry: refresh, busy })
      } else if (data.status === 'missing') {
        body = h(StateView, { title: t('missing.title'), body: t('missing.body'), hint: t('missing.hint') })
      } else if (data.status === 'invalid') {
        body = h(StateView, { title: t('invalid.title'), body: t('invalid.body'), error: true },
          h('button', { type: 'button', className: 'mu_btn', disabled: busy, onClick: () => { void refresh() } }, h(RefreshIcon, { spin: busy }), t('error.retry')))
      } else if (data.status !== 'ok') {
        body = h(StateView, { title: t('ledgerError.title'), body: t('ledgerError.body'), error: true },
          h('button', { type: 'button', className: 'mu_btn', disabled: busy, onClick: () => { void refresh() } }, h(RefreshIcon, { spin: busy }), t('error.retry')))
      } else if ((data.periods?.all?.totals?.requests ?? 0) === 0) {
        body = h(StateView, { title: t('empty.title'), body: t('empty.body'), hint: t('empty.hint') })
      } else {
        body = h(Dashboard, { data, period, setPeriod, error, recent, recentStatus, t, lang, tag, uid })
      }

      return h('div', { className: 'mu_root' },
        h('div', { className: 'mu_scroll' },
          h('div', { className: 'mu_content' },
            h('header', { className: 'mu_header', 'data-window-drag': '' },
              h('div', { className: 'mu_heading' },
                h('h1', { className: 'mu_title' }, t('title')),
                h('p', { className: 'mu_sub' }, t('subtitle'))),
              h('div', { className: 'mu_toolbar' },
                updatedAt !== null ? h('span', { className: 'mu_stamp', title: fmtFullDate(updatedAt, tag) }, tr(t, 'updated', { time: fmtClock(updatedAt) })) : null,
                h('button', {
                  type: 'button', className: 'mu_btn', disabled: busy, 'aria-busy': busy ? 'true' : 'false',
                  title: t('refreshTitle'), onClick: () => { void refresh() },
                }, h(RefreshIcon, { spin: busy }), h('span', null, t('refresh'))))),
            rpc !== undefined ? h(ProviderStrip, { rpc, t, lang, tag }) : null,
            body,
            h('footer', { className: 'mu_footer' },
              h('p', { className: 'mu_footnote' },
                t('footer.note'),
                data?.ledgerUpdatedAt ? h(Fragment, null,
                  h('span', { className: 'mu_footSep', 'aria-hidden': 'true' }, '·'),
                  tr(t, 'footer.ledgerUpdated', { time: fmtDateTime(data.ledgerUpdatedAt, tag) })) : null)))))
    }

    // ── registration ──────────────────────────────────────────────────────────
    function apply(ctx) {
      const t = ctx.locale.bind(NS)
      ctx.effect(() => ctx.locale.register(NS, { zh: DICT.zh, en: DICT.en }), 'model-usage: dictionaries')
      ctx.effect(() => {
        const style = document.createElement('style')
        style.setAttribute('data-plugin', 'dsh-model-usage')
        style.textContent = CSS
        document.head.appendChild(style)
        return () => style.remove()
      }, 'model-usage: styles')

      const api = createApi(ctx)
      const rpc = createChannelRpc()
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 5,
        label: () => t('panel'),
        locale: NS,
      }, UsageNavIcon))
      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: PANEL_ID,
        locale: NS,
        inject: () => ({ loadOverview: api.loadOverview, loadRecent: api.loadRecent, rpc }),
      }, UsagePanel))
    }

    return {
      name: 'dsh-model-usage',
      inject,
      apply,
      __test: {
        NS, PANEL_ID, PERIODS, DICT, CSS, PROVIDERS, CREDIT_UNITS, CHECKIN_PROVIDERS,
        tr, detectLang, localeTag, fmtInt, fmtCompact, fmtPct, fmtDuration, fmtTps, fmtClock, fmtDateTime,
        providerLabel, classifyError, createApi, createChannelRpc, totalOf, providerBalanceText, rangeText,
        UsageNavIcon, RefreshIcon, EmptyArtwork, AlertIcon, KpiGrid, PeriodTabs, TrendSection, ModelsSection, DistributionSection, RecentSection, RecentBlock, PeriodEmpty, Dashboard, StateView, UsagePanel, ProviderStrip,
      },
    }
  },
})

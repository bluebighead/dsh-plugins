import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

import {
  CN_STATUTORY_HOLIDAYS, bucketCostYuan, isPeakTime, resolveRates,
} from '../pricing.js';
import {
  BILLING_STATE_VERSION, billingStateSchema, createBillingProjection, emptyState, viewBilling,
} from '../projection.js';

const bj = text => Date.parse(`${text}+08:00`);
const close = (actual, expected, epsilon = 1e-12) => {
  assert.ok(Math.abs(actual - expected) <= epsilon, `expected ${expected}, got ${actual}`);
};

test('peak windows use Beijing workdays with half-open boundaries', () => {
  for (const time of ['2026-12-21T09:00:00', '2026-12-21T11:59:59', '2026-12-21T14:00:00', '2026-12-21T17:59:59']) {
    assert.equal(isPeakTime(bj(time)), true, time);
  }
  for (const time of ['2026-12-21T08:59:59', '2026-12-21T12:00:00', '2026-12-21T13:59:59', '2026-12-21T18:00:00']) {
    assert.equal(isPeakTime(bj(time)), false, time);
  }
});

test('weekends, statutory holidays and adjusted working weekends are off-peak', () => {
  assert.equal(isPeakTime(bj('2026-12-19T10:00:00')), false, 'Saturday');
  assert.equal(isPeakTime(bj('2026-12-20T10:00:00')), false, 'Sunday');
  assert.equal(isPeakTime(bj('2026-10-01T10:00:00')), false, 'National Day Thursday');
  assert.equal(isPeakTime(bj('2026-05-04T10:00:00')), false, 'Labour Day Monday');
  assert.equal(isPeakTime(bj('2026-02-14T10:00:00')), false, 'adjusted working Saturday is still a weekend');
  assert.equal(isPeakTime(bj('2026-07-01T10:00:00')), true, 'ordinary Wednesday');
  assert.equal(isPeakTime(bj('2026-10-08T10:00:00')), true, 'first Wednesday after National Day');
  assert.equal(CN_STATUTORY_HOLIDAYS.length, 33);
  assert.equal(isPeakTime(bj('2026-10-01T10:00:00'), { holidays: [] }), true, 'set is overridable');
});

test('published CNY rates: Flash, Pro, documented aliases, unknown routes', () => {
  assert.deepEqual(resolveRates('deepseek-account', 'deepseek-flash').peak, { cacheMiss: 2, cacheHit: 0.04, output: 8 });
  assert.deepEqual(resolveRates('deepseek-official', 'deepseek-flash').offPeak, { cacheMiss: 1, cacheHit: 0.02, output: 4 });
  assert.deepEqual(resolveRates('deepseek-account', 'deepseek-v4-pro').offPeak, { cacheMiss: 4.5, cacheHit: 0.15, output: 13.5 });
  assert.equal(resolveRates('deepseek-account', 'deepseek-v4-flash'), resolveRates('deepseek-account', 'deepseek-flash'));
  assert.equal(resolveRates('deepseek-account', 'deepseek-v4-flash-vision-exp'), resolveRates('deepseek-account', 'deepseek-flash'));
  assert.equal(resolveRates('deepseek-account', 'deepseek-unknown'), null);
  assert.equal(resolveRates('openrouter', 'deepseek-flash'), null, 'other providers are not priced with DeepSeek list prices');
});

test('cost formula: one million tokens of each Flash bucket', () => {
  const flash = resolveRates('deepseek-account', 'deepseek-flash');
  const bucket = { input: 1_000_000, cacheRead: 1_000_000, cacheWrite: 0, output: 1_000_000 };
  close(bucketCostYuan(bucket, flash.peak), 10.04);
  close(bucketCostYuan(bucket, flash.offPeak), 5.02);
  close(bucketCostYuan({ ...bucket, input: 0, cacheWrite: 1_000_000 }, flash.peak), 10.04, 1e-9);
});

const OFFPEAK = bj('2026-12-22T02:30:00'); // Tuesday early morning in Beijing
const PEAK = bj('2026-12-22T09:30:00'); // Tuesday morning in Beijing
const usageA = { inputTokens: 1000, cacheReadTokens: 5000, cacheWriteTokens: 100, outputTokens: 200, totalTokens: 6300 };
const usageB = { inputTokens: 2000, cacheReadTokens: 100, cacheWriteTokens: 0, outputTokens: 50, totalTokens: 2150 };
const header = (provider = 'deepseek-account', model = 'deepseek-flash') => ({
  type: 'request/header', time: OFFPEAK, data: { header: { config: { provider, model } } },
});
const start = (time, turn = 1, step = 1) => ({ type: 'step/start', time, data: { turn, step } });
const end = (time, turn = 1, step = 1) => ({ type: 'step/end', time, data: { turn, step } });
const message = (time, usage, options = {}) => ({
  type: 'assistant/message', time,
  data: {
    turn: options.turn ?? 1, step: options.step ?? 1,
    message: { id: options.messageId ?? `msg-${options.turn ?? 1}-${options.step ?? 1}`, role: 'assistant', content: [], source: {
      kind: 'model', provider: options.provider ?? 'deepseek-account', model: options.model ?? 'deepseek-flash',
    } },
    ...(usage === undefined ? {} : { usage }),
    stream: [],
  },
});
const fold = events => events.reduce((state, event) => createBillingProjection().apply(state, event), emptyState());

test('off-peak Flash usage: cache-write is billed as cache-miss input', () => {
  const state = fold([header(), start(OFFPEAK), message(OFFPEAK + 5000, usageA), end(OFFPEAK + 6000)]);
  const view = viewBilling(state);
  assert.equal(view.requests, 1);
  assert.equal(view.pricedRequests, 1);
  assert.equal(view.unpricedRequests, 0);
  assert.deepEqual(view.tokens.total, { input: 1100, cacheHit: 5000, output: 200 });
  close(view.costYuan.total, (1100 * 1 + 5000 * 0.02 + 200 * 4) / 1_000_000);
  assert.equal(view.costYuan.peak, 0);
  assert.equal(state.openSteps['1:1'], undefined, 'message closes the open step boundary');
});

test('peak/off-peak comes from the request start time, not the settlement time', () => {
  const peakStartOffPeakSettle = fold([header(), start(PEAK), message(OFFPEAK, usageA), end(OFFPEAK)]);
  const a = viewBilling(peakStartOffPeakSettle);
  close(a.costYuan.total, (1100 * 2 + 5000 * 0.04 + 200 * 8) / 1_000_000);
  assert.equal(a.tokens.peak.input, 1100);

  const offPeakStartPeakSettle = fold([header(), start(OFFPEAK), message(PEAK, usageA), end(PEAK)]);
  const b = viewBilling(offPeakStartPeakSettle);
  close(b.costYuan.total, (1100 * 1 + 5000 * 0.02 + 200 * 4) / 1_000_000);
  assert.equal(b.tokens.peak.input, 0);
});

test('a session mixing both periods and both models keeps separate rates', () => {
  const state = fold([
    header(), start(OFFPEAK, 1, 1), message(OFFPEAK + 1, usageA, { turn: 1, step: 1 }), end(OFFPEAK + 2, 1, 1),
    { type: 'request/header', time: PEAK, data: { header: { config: { provider: 'deepseek-official', model: 'deepseek-v4-pro' } } } },
    start(PEAK, 1, 2), message(PEAK + 1, usageB, { turn: 1, step: 2, provider: 'deepseek-official', model: 'deepseek-v4-pro' }), end(PEAK + 2, 1, 2),
  ]);
  const view = viewBilling(state);
  const expectedFlash = (1100 * 1 + 5000 * 0.02 + 200 * 4) / 1_000_000;
  const expectedPro = (2000 * 9 + 100 * 0.30 + 50 * 27) / 1_000_000;
  assert.equal(view.requests, 2);
  assert.equal(view.pricedRequests, 2);
  close(view.costYuan.offPeak, expectedFlash);
  close(view.costYuan.peak, expectedPro);
  close(view.costYuan.total, expectedFlash + expectedPro);
  assert.deepEqual(view.tokens.offPeak, { input: 1100, cacheHit: 5000, output: 200 });
  assert.deepEqual(view.tokens.peak, { input: 2000, cacheHit: 100, output: 50 });
});

test('malformed or absent usage is not silently priced as zero-cost billable requests', () => {
  const state = fold([
    header(), start(OFFPEAK, 1, 1), message(OFFPEAK, undefined, { turn: 1, step: 1 }), end(OFFPEAK, 1, 1),
    start(OFFPEAK, 1, 2), message(OFFPEAK, { inputTokens: -1, outputTokens: 2 }, { turn: 1, step: 2 }), end(OFFPEAK, 1, 2),
    start(OFFPEAK, 1, 3), message(OFFPEAK, { inputTokens: 5, outputTokens: 2, cacheReadTokens: 'bad' }, { turn: 1, step: 3 }), end(OFFPEAK, 1, 3),
  ]);
  const view = viewBilling(state);
  assert.equal(view.requests, 0);
  assert.equal(view.missingUsage, 3);
  assert.equal(view.costYuan.total, 0);
  assert.equal(state.models.length, 0);
  assert.equal(state.turns.length, 0, 'a missing/malformed usage turn contributes no cost summary');
  assert.equal(view.turns.length, 1);
  assert.equal(view.turns[0].requests, 0);
  assert.equal(view.turns[0].missingUsage, 3);
  assert.deepEqual(view.messageTurns, [
    { id: 'msg-1-1', turn: 1 }, { id: 'msg-1-2', turn: 1 }, { id: 'msg-1-3', turn: 1 },
  ]);
});

test('a reply with one reported and one missing-usage step is marked partial per turn', () => {
  const state = fold([
    header(), start(OFFPEAK, 1, 1),
    message(OFFPEAK + 1, usageA, { turn: 1, step: 1, messageId: 'msg-tool' }), end(OFFPEAK + 2, 1, 1),
    start(OFFPEAK + 3, 1, 2),
    message(OFFPEAK + 4, undefined, { turn: 1, step: 2, messageId: 'msg-final' }), end(OFFPEAK + 5, 1, 2),
  ]);
  const view = viewBilling(state);
  assert.equal(view.missingUsage, 1);
  assert.equal(view.turns.length, 1);
  assert.equal(view.turns[0].missingUsage, 1, 'reply-tail UI must warn that this turn is incomplete');
  assert.equal(view.turns[0].requests, 1);
  assert.ok(view.turns[0].costYuan.total > 0);
  assert.deepEqual(view.messageTurns.map(entry => entry.id), ['msg-tool', 'msg-final']);
});

test('unknown model/provider is surfaced as unpriced instead of being guessed', () => {
  const unknown = fold([header('deepseek-account', 'deepseek-v9-preview'), start(OFFPEAK), message(OFFPEAK, usageA, { provider: 'deepseek-account', model: 'deepseek-v9-preview' }), end(OFFPEAK)]);
  const view = viewBilling(unknown);
  assert.equal(view.requests, 1);
  assert.equal(view.pricedRequests, 0);
  assert.equal(view.unpricedRequests, 1);
  assert.equal(view.costYuan.total, 0);
  assert.equal(view.tokens.total.input, 1100, 'unknown usage still appears in token totals');
  assert.deepEqual(view.unpricedModels, [{ provider: 'deepseek-account', model: 'deepseek-v9-preview', requests: 1, tokens: 6300 }]);

  const foreign = fold([header('openrouter', 'deepseek-flash'), start(OFFPEAK), message(OFFPEAK, usageA, { provider: 'openrouter', model: 'deepseek-flash' }), end(OFFPEAK)]);
  assert.equal(viewBilling(foreign).unpricedRequests, 1);
});

test('a same-step retry attempt adds usage, while a repeat sample for one slot replaces it', () => {
  const attempt = {
    type: 'assistant/attempt', time: OFFPEAK + 100,
    data: { turn: 1, step: 1, stream: [{ chunk: { text: 'partial' } }, { chunk: { usage: usageA } }] },
  };
  const retried = fold([
    header(), start(OFFPEAK), attempt,
    { type: 'llm/retry-started', time: OFFPEAK + 200, data: { turn: 1, step: 1, attempt: 1 } },
    message(OFFPEAK + 300, usageB), end(OFFPEAK + 400),
  ]);
  const a = viewBilling(retried);
  assert.equal(a.requests, 2, 'attempt A and final B are separate billed requests');
  assert.deepEqual(a.tokens.total, { input: 3100, cacheHit: 5100, output: 250 });
  assert.equal(a.turns[0].requests, 2, 'per-turn cost includes both billed retry attempts');
  assert.deepEqual(a.turns[0].tokens.total, a.tokens.total);

  const duplicate = fold([header(), start(OFFPEAK), message(OFFPEAK, usageA), message(OFFPEAK + 10, usageA), end(OFFPEAK)]);
  const b = viewBilling(duplicate);
  assert.equal(b.requests, 1, 'an identical duplicate sample does not double charge');
  assert.deepEqual(b.tokens.total, { input: 1100, cacheHit: 5000, output: 200 });
  assert.equal(b.turns[0].requests, 1);

  const replaced = fold([header(), start(OFFPEAK), message(OFFPEAK, usageA), message(OFFPEAK + 10, usageB), end(OFFPEAK)]);
  const c = viewBilling(replaced);
  assert.equal(c.requests, 1);
  assert.deepEqual(c.tokens.total, { input: 2000, cacheHit: 100, output: 50 });
  assert.equal(c.turns[0].requests, 1);
  assert.deepEqual(c.turns[0].tokens.total, c.tokens.total);
});

test('each reply turn gets its own model/period cost and closing message mapping', () => {
  const state = fold([
    header(), start(OFFPEAK, 1, 1),
    message(OFFPEAK + 1, usageA, { turn: 1, step: 1, messageId: 'msg-a' }), end(OFFPEAK + 2, 1, 1),
    start(OFFPEAK + 3, 1, 2),
    message(OFFPEAK + 4, usageB, { turn: 1, step: 2, messageId: 'msg-b' }), end(OFFPEAK + 5, 1, 2),
    { type: 'turn/end', time: OFFPEAK + 6, data: { turn: 1 } },
    { type: 'request/header', time: PEAK, data: { header: { config: { provider: 'deepseek-official', model: 'deepseek-v4-pro' } } } },
    start(PEAK, 2, 1),
    message(PEAK + 1, usageA, { turn: 2, step: 1, provider: 'deepseek-official', model: 'deepseek-v4-pro', messageId: 'msg-c' }),
    end(PEAK + 2, 2, 1),
    { type: 'turn/end', time: PEAK + 3, data: { turn: 2 } },
  ]);
  const view = viewBilling(state);
  assert.equal(view.turns.length, 2);
  assert.deepEqual(view.turns.map(turn => turn.turn), [1, 2]);
  assert.deepEqual(view.messageTurns, [
    { id: 'msg-a', turn: 1 }, { id: 'msg-b', turn: 1 }, { id: 'msg-c', turn: 2 },
  ]);

  const flash = resolveRates('deepseek-account', 'deepseek-flash');
  const pro = resolveRates('deepseek-official', 'deepseek-v4-pro');
  const expectedTurn1 = bucketCostYuan({ input: 3000, cacheRead: 5100, cacheWrite: 100, output: 250 }, flash.offPeak);
  const expectedTurn2 = bucketCostYuan({ input: 1000, cacheRead: 5000, cacheWrite: 100, output: 200 }, pro.peak);
  close(view.turns[0].costYuan.total, expectedTurn1);
  close(view.turns[1].costYuan.total, expectedTurn2);
  assert.equal(view.turns[0].requests, 2);
  assert.equal(view.turns[1].requests, 1);
  assert.equal(view.turns[0].tokens.peak.input, 0);
  assert.equal(view.turns[1].tokens.offPeak.input, 0);
  assert.equal(view.turns[1].unpricedRequests, 0);
  close(view.turns[0].costYuan.total + view.turns[1].costYuan.total, view.costYuan.total);
  assert.equal(view.turns[0].priceAsOf, '2026-12-22');
});

test('projection definition exposes a serializable state schema and a client view', () => {
  const state = fold([header(), start(OFFPEAK), message(OFFPEAK + 5, usageA), end(OFFPEAK + 6)]);
  assert.equal(billingStateSchema.parse(JSON.parse(JSON.stringify(state))).usageRecords, 1);
  assert.throws(() => billingStateSchema.parse({ ...state, usageRecords: -1 }), TypeError);
  const definition = createBillingProjection();
  assert.equal(definition.key, 'deepseekBilling');
  assert.equal(definition.stateVersion, BILLING_STATE_VERSION);
  assert.equal(definition.stateVersion, 3);
  assert.equal(definition.wire.summary, false);
  const view = definition.wire.viewSchema.parse(definition.wire.view(state));
  assert.equal(view.priceAsOf, '2026-12-22');
  assert.equal(view.costYuan.total, definition.wire.view(definition.apply(state, { type: 'irrelevant', data: {} })).costYuan.total);
  assert.equal(definition.apply(state, { type: 'irrelevant', data: {} }), state, 'unrelated events keep the reference');
});

test('every locale and detail image declared by the package exists', () => {
  const root = new URL('../', import.meta.url);
  const manifest = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
  assert.equal(manifest.engines.dsh, '^0.3.0-rc.4');
  for (const locale of ['en', 'zh']) {
    const meta = JSON.parse(readFileSync(new URL(`locale/${locale}.json`, root), 'utf8')).meta;
    assert.ok(meta.title.length > 0 && meta.description.length > 0);
    assert.equal(meta.detail, undefined);
  }
  assert.ok(readFileSync(new URL('icon.svg', root)).length > 100);
});

/** Load the hand-written browser module in a minimal host stub (no DOM renderer). */
function loadClientModule() {
  let definition;
  const fakeReact = {
    Fragment: 'Fragment',
    createElement(type, props, ...children) { return { type, props: props ?? {}, children }; },
    useState(initial) { return [typeof initial === 'function' ? initial() : initial, () => {}]; },
    useEffect() {}, useRef(initial) { return { current: initial }; }, useCallback(callback) { return callback; },
  };
  const registrations = [];
  const ctx = {
    effect(callback) { callback(); },
    get() { return undefined; },
    locale: { register() {}, getSnapshot() { return { active: 'zh' }; } },
    slots: {
      inject(name, callback) { callback(); },
      register(options, component) { registrations.push({ options, component }); return () => {}; },
    },
  };
  const sandbox = {
    window: { __ModuleLoader__: { load(input) { definition = input; } } },
    Intl, Date, Math, Number, Array, Object, String, Symbol, console, setTimeout, clearTimeout,
  };
  vm.runInNewContext(readFileSync(new URL('../client.js', import.meta.url), 'utf8'), sandbox, { filename: 'client.js' });
  // The reply-tail uses React.createElement(React.Fragment, ...) when only a cost estimate applies.
  fakeReact.Fragment = Symbol.for('dsh-test.fragment');
  assert.equal(definition.id, 'dsh-deepseek-billing');
  const exports = definition.factory(name => {
    if (name === 'react') return fakeReact;
    throw new Error(`unexpected client require: ${name}`);
  });
  assert.ok(exports.inject.includes('remote.account'));
  exports.apply(ctx);
  return {
    registrations,
    component(id) {
      const found = registrations.find(entry => entry.options.id === id);
      assert.ok(found, `missing registration ${id}`);
      return found.component;
    },
  };
}

function zhTranslate(key, values = {}) {
  const dictionary = {
    replyCostLabel: '本次回复估算',
    replyCostTipTitle: '本次回复费用估算（仅供参考，非官方账单）',
    costTipTitle: '本会话费用估算（仅供参考，非官方账单）',
    costTipRequests: '已计价请求：{requests} 次',
    costTipPeak: '高峰时段：{cost}',
    costTipOffPeak: '空闲时段：{cost}',
    costTipTokens: 'Token：未命中输入 {input}，缓存命中 {cacheHit}，输出 {output}',
    costTipMissing: '另有 {count} 条已结算消息未上报用量，未计入。',
    costTipRules: '按 DeepSeek 官方公开价目估算（核对日期 {date}）',
    costAriaNote: '仅供参考，非官方账单',
    costEstimate: '≈ {amount}',
    costPartial: '≥ {amount}',
  };
  return (dictionary[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? `{${name}}`));
}

function textOf(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (node === null || node === undefined) return '';
  return (node.children ?? []).map(textOf).join('');
}

test('client registers both surfaces and the reply-tail component renders/matches the right turn', () => {
  const client = loadClientModule();
  assert.deepEqual(client.registrations.map(entry => entry.options.name).sort(), [
    'conversation.chat.assistant-actions', 'conversation.composer.dock',
  ]);
  assert.equal(client.registrations.find(entry => entry.options.id === 'deepseek-reply-cost').options.order, 20);
  const ReplyCostAction = client.component('deepseek-reply-cost');
  const state = fold([
    header(), start(OFFPEAK, 1, 1), message(OFFPEAK + 1, usageA, { messageId: 'reply-one' }), end(OFFPEAK + 2, 1, 1),
    start(PEAK, 2, 1),
    message(PEAK + 1, usageB, { turn: 2, step: 1, messageId: 'reply-two', provider: 'deepseek-official', model: 'deepseek-v4-pro' }),
    end(PEAK + 2, 2, 1),
  ]);
  const view = viewBilling(state);
  const render = messageId => ReplyCostAction({ t: zhTranslate, messageId, useProjection: key => key === 'deepseekBilling' ? view : undefined });

  const second = render('reply-two');
  const pill = second.children.find(child => child.type === 'span' && child.props.className === 'dsb-reply-cost');
  assert.ok(pill);
  assert.equal(pill.props['data-dsb-turn'], 2);
  assert.equal(pill.props['data-dsb-reply-cost'], 'estimated');
  assert.equal(pill.props.title.split('\n')[0], '本次回复费用估算（仅供参考，非官方账单）');
  assert.equal(pill.props.title.split('\n')[1], '已计价请求：1 次');
  const firstText = textOf(render('reply-one'));
  assert.match(firstText, /本次回复估算 ≈ ¥0\.0020/);
  assert.match(firstText, /仅供参考，非官方账单/);
  assert.match(textOf(second), /本次回复估算 ≈ ¥0\.0194/, 'turn 2 Pro peak cost, not the session total');
  assert.equal(render('not-a-durable-message'), null, 'no mapping means no rendered cost');
  assert.equal(ReplyCostAction({ t: zhTranslate, messageId: 'reply-two', useProjection: () => undefined }), null);
});

test('client reply-tail component exposes partial cost when a turn has missing usage', () => {
  const ReplyCostAction = loadClientModule().component('deepseek-reply-cost');
  const state = fold([
    header(), start(OFFPEAK, 1, 1),
    message(OFFPEAK + 1, usageA, { turn: 1, step: 1, messageId: 'msg-tool' }), end(OFFPEAK + 2, 1, 1),
    start(OFFPEAK + 3, 1, 2),
    message(OFFPEAK + 4, undefined, { turn: 1, step: 2, messageId: 'msg-final' }),
  ]);
  const view = viewBilling(state);
  const tree = ReplyCostAction({ t: zhTranslate, messageId: 'msg-final', useProjection: () => view });
  const pill = tree.children.find(child => child.type === 'span' && child.props.className === 'dsb-reply-cost');
  assert.equal(pill.props['data-dsb-reply-cost'], 'partial');
  assert.match(textOf(tree), /本次回复估算 ≥ ¥0\.0020/);
  assert.match(pill.props.title, /另有 1 条已结算消息未上报用量，未计入。/);
});

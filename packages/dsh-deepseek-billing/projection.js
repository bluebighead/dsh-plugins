/**
 * `deepseekBilling` 会话投影：把已落盘的模型上报 token 用量折算成人民币估算费用。
 *
 * 这是纯同步的事件折叠，不调用网络、不读时钟、不读取插件内存。
 * 状态只保存原始用量事实（按供应商、模型、峰谷时段分的 tokens）；
 * `view()` 用当前价目表把事实折算成费用，所以调价只需要重载插件。
 *
 * 计价范围：assistant/message（含 interrupted 的已结算消息）与带 usage 的
 * assistant/attempt（例如重试/失败但已被计费的尝试）。只对 DeepSeek 官方适配器
 * 路由和其公开模型计价，未知模型原样保留并标记为未计价，不臆测价格。
 */

import {
  PRICE_AS_OF,
  bucketCostYuan,
  isPeakTime,
  resolveRates,
} from './pricing.js';

export const BILLING_PROJECTION_KEY = 'deepseekBilling';
export const BILLING_STATE_VERSION = 3;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isCount(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function zeroBucket() {
  return { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };
}

function zeroTokens() {
  return { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };
}

function addTokens(left, right) {
  return {
    input: left.input + right.input,
    cacheRead: left.cacheRead + right.cacheRead,
    cacheWrite: left.cacheWrite + right.cacheWrite,
    output: left.output + right.output,
  };
}

function emptyState() {
  return {
    usageRecords: 0,
    missingUsage: 0,
    openSteps: {},
    route: null,
    last: null,
    models: [],
    messages: [],
    turns: [],
    missingTurns: [],
  };
}

/**
 * 只接受 llm TokenUsage 契约中的非负有限数字；缺可选缓存桶视作 0。
 * `inputTokens`/`outputTokens` 是必报字段，字段缺失或畸形时整条记录不计费。
 * @param {unknown} usage
 */
function normalizeUsage(usage) {
  if (!isRecord(usage)) return null;
  const { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens } = usage;
  if (!isCount(inputTokens) || !isCount(outputTokens)) return null;
  if (cacheReadTokens !== undefined && !isCount(cacheReadTokens)) return null;
  if (cacheWriteTokens !== undefined && !isCount(cacheWriteTokens)) return null;
  return {
    input: inputTokens,
    output: outputTokens,
    cacheRead: cacheReadTokens ?? 0,
    cacheWrite: cacheWriteTokens ?? 0,
  };
}

/** assistant/attempt 没有顶层 usage；取它嵌入 stream 中最后一个 usage 样本。 */
function usageFromAttempt(stream) {
  if (!Array.isArray(stream)) return null;
  for (let index = stream.length - 1; index >= 0; index -= 1) {
    const record = stream[index];
    const candidate = record?.chunk?.usage ?? record?.usage;
    if (candidate === undefined) continue;
    return normalizeUsage(candidate);
  }
  return null;
}

function stepKey(turn, step) {
  return `${turn}:${step}`;
}

function withoutOpenStep(openSteps, key) {
  if (!Object.hasOwn(openSteps, key)) return openSteps;
  const next = { ...openSteps };
  delete next[key];
  return next;
}

function withoutTurnSteps(openSteps, turn) {
  const prefix = `${turn}:`;
  const kept = Object.entries(openSteps).filter(([key]) => !key.startsWith(prefix));
  if (kept.length === Object.keys(openSteps).length) return openSteps;
  return Object.fromEntries(kept);
}

function validRoute(provider, model) {
  return typeof provider === 'string' && provider.length > 0
    && typeof model === 'string' && model.length > 0;
}

function sameUsageSample(previous, provider, model, period, tokens) {
  return previous !== null
    && previous.provider === provider
    && previous.model === model
    && previous.period === period
    && previous.tokens.input === tokens.input
    && previous.tokens.cacheRead === tokens.cacheRead
    && previous.tokens.cacheWrite === tokens.cacheWrite
    && previous.tokens.output === tokens.output;
}

/**
 * Add one usage sample to one model/period bucket, or remove it (`delta = -1`).
 * Empty model rows are dropped so an unpriced row never lingers with zero use.
 */
function adjustModel(models, provider, model, period, tokens, delta) {
  const index = models.findIndex(entry => entry.provider === provider && entry.model === model);
  if (index < 0) {
    if (delta < 0) return models;
    const created = {
      provider, model, requests: delta, peak: zeroBucket(), offPeak: zeroBucket(),
      [period]: { ...tokens },
    };
    return [...models, created];
  }
  const previous = models[index];
  const requests = previous.requests + delta;
  const current = previous[period];
  const bucket = {
    input: current.input + delta * tokens.input,
    cacheRead: current.cacheRead + delta * tokens.cacheRead,
    cacheWrite: current.cacheWrite + delta * tokens.cacheWrite,
    output: current.output + delta * tokens.output,
  };
  if (requests === 0) {
    const remaining = previous.peak.input + previous.peak.cacheRead + previous.peak.cacheWrite
      + previous.peak.output + previous.offPeak.input + previous.offPeak.cacheRead
      + previous.offPeak.cacheWrite + previous.offPeak.output;
    if (remaining === 0) return models.filter((_, at) => at !== index);
  }
  const next = {
    ...previous,
    requests,
    [period]: bucket,
  };
  const nextModels = models.slice();
  nextModels[index] = next;
  return nextModels;
}

/** Add or remove one sample in the per-turn copy of the model buckets. */
function adjustTurnModels(turns, turn, provider, model, period, tokens, delta) {
  const index = turns.findIndex(entry => entry.turn === turn);
  if (index < 0) {
    if (delta < 0) return turns;
    const models = adjustModel([], provider, model, period, tokens, delta);
    return [...turns, { turn, models }].sort((left, right) => left.turn - right.turn);
  }
  const models = adjustModel(turns[index].models, provider, model, period, tokens, delta);
  if (models === turns[index].models) return turns;
  if (models.length === 0) return turns.filter((_, at) => at !== index);
  const next = turns.slice();
  next[index] = { turn, models };
  return next;
}

/**
 * Mirror token-meter's replacement-slot accounting: a settled sample for the
 * same (turn, step) replaces the previous sample unless `llm/retry-started`
 * closed that slot first. Thus retried attempts that reported usage each add a
 * request, while a later final sample for the same attempt does not double it.
 */
function addOrReplaceUsage(state, provider, model, usage, startedAt, turn, step) {
  const peak = isPeakTime(startedAt);
  const period = peak ? 'peak' : 'offPeak';
  const previous = state.last !== null
    && state.last.turn === turn
    && state.last.step === step
    ? state.last
    : null;
  if (sameUsageSample(previous, provider, model, period, usage)) return state;

  let models = state.models;
  let turns = state.turns;
  if (previous !== null) {
    models = adjustModel(models, previous.provider, previous.model, previous.period, previous.tokens, -1);
    turns = adjustTurnModels(turns, previous.turn, previous.provider, previous.model, previous.period, previous.tokens, -1);
  }
  models = adjustModel(models, provider, model, period, usage, 1);
  turns = adjustTurnModels(turns, turn, provider, model, period, usage, 1);
  return {
    ...state,
    usageRecords: state.usageRecords + (previous === null ? 1 : 0),
    last: { turn, step, provider, model, period, tokens: { ...usage } },
    models,
    turns,
  };
}

/** Record the durable assistant message id → turn edge used by the reply-tail cost. */
function rememberAssistantMessage(state, id, turn) {
  if (typeof id !== 'string' || id.length === 0 || !isCount(turn)) return state;
  if (state.messages.some(entry => entry.id === id)) return state;
  return { ...state, messages: [...state.messages, { id, turn }] };
}

/** Count assistant settlements that reported no usage, both globally and per turn. */
function addMissingUsage(state, turn) {
  const index = state.missingTurns.findIndex(entry => entry.turn === turn);
  let missingTurns;
  if (index < 0) {
    missingTurns = [...state.missingTurns, { turn, count: 1 }].sort((left, right) => left.turn - right.turn);
  } else {
    missingTurns = state.missingTurns.slice();
    missingTurns[index] = { turn, count: missingTurns[index].count + 1 };
  }
  return { ...state, missingUsage: state.missingUsage + 1, missingTurns };
}

/**
 * Pure transition for the `deepseekBilling` projection unit.
 * @param {ReturnType<typeof emptyState>} state
 * @param {any} event committed SessionEvent
 */
export function applyBillingEvent(state, event) {
  if (!isRecord(event) || typeof event.type !== 'string') return state;
  const data = isRecord(event.data) ? event.data : {};

  switch (event.type) {
    case 'step/start': {
      if (!isCount(data.turn) || !isCount(data.step) || !Number.isFinite(event.time)) return state;
      return {
        ...state,
        openSteps: { ...state.openSteps, [stepKey(data.turn, data.step)]: event.time },
      };
    }
    case 'request/header': {
      const config = data.header?.config;
      if (!isRecord(config) || !validRoute(config.provider, config.model)) return state;
      if (state.route?.provider === config.provider && state.route?.model === config.model) return state;
      return { ...state, route: { provider: config.provider, model: config.model } };
    }
    case 'llm/retry-started': {
      if (state.last === null || state.last.turn !== data.turn || state.last.step !== data.step) return state;
      return { ...state, last: null };
    }
    case 'assistant/message': {
      if (!isCount(data.turn) || !isCount(data.step)) return state;
      const key = stepKey(data.turn, data.step);
      const openSteps = withoutOpenStep(state.openSteps, key);
      let next = openSteps === state.openSteps ? state : { ...state, openSteps };
      const usage = normalizeUsage(data.usage);
      if (usage === null) {
        next = addMissingUsage(next, data.turn);
      } else {
        const source = data.message?.source;
        const provider = validRoute(source?.provider, source?.model)
          ? source.provider
          : next.route?.provider ?? 'unknown';
        const model = validRoute(source?.provider, source?.model)
          ? source.model
          : next.route?.model ?? 'unknown';
        const startedAt = state.openSteps[key] ?? event.time;
        next = addOrReplaceUsage(next, provider, model, usage, startedAt, data.turn, data.step);
      }
      return rememberAssistantMessage(next, data.message?.id, data.turn);
    }
    case 'assistant/attempt': {
      if (!isCount(data.turn) || !isCount(data.step)) return state;
      const usage = usageFromAttempt(data.stream);
      if (usage === null) return state;
      const key = stepKey(data.turn, data.step);
      const startedAt = state.openSteps[key] ?? event.time;
      const provider = state.route?.provider ?? 'unknown';
      const model = state.route?.model ?? 'unknown';
      return addOrReplaceUsage(state, provider, model, usage, startedAt, data.turn, data.step);
    }
    case 'step/end': {
      if (!isCount(data.turn) || !isCount(data.step)) return state;
      const openSteps = withoutOpenStep(state.openSteps, stepKey(data.turn, data.step));
      return openSteps === state.openSteps ? state : { ...state, openSteps };
    }
    case 'turn/end': {
      if (!isCount(data.turn)) return state;
      const openSteps = withoutTurnSteps(state.openSteps, data.turn);
      return openSteps === state.openSteps ? state : { ...state, openSteps };
    }
    default:
      return state;
  }
}

function totalTokens(entry) {
  return entry.peak.input + entry.peak.cacheRead + entry.peak.cacheWrite + entry.peak.output
    + entry.offPeak.input + entry.offPeak.cacheRead + entry.offPeak.cacheWrite + entry.offPeak.output;
}

/** 把内部桶转换为界面口径：input 为缓存未命中（含 cacheWrite），cacheHit 为缓存读。 */
function displayTokens(bucket) {
  return { input: bucket.input + bucket.cacheWrite, cacheHit: bucket.cacheRead, output: bucket.output };
}

/** Price one collection of raw model buckets into the display-ready summary. */
function summarizeModels(models) {
  let peak = zeroTokens();
  let offPeak = zeroTokens();
  let pricedRequests = 0;
  let peakCost = 0;
  let offPeakCost = 0;
  const unpricedModels = [];

  for (const entry of models) {
    peak = addTokens(peak, entry.peak);
    offPeak = addTokens(offPeak, entry.offPeak);
    const rates = resolveRates(entry.provider, entry.model);
    if (rates === null) {
      unpricedModels.push({
        provider: entry.provider,
        model: entry.model,
        requests: entry.requests,
        tokens: totalTokens(entry),
      });
      continue;
    }
    pricedRequests += entry.requests;
    peakCost += bucketCostYuan(entry.peak, rates.peak);
    offPeakCost += bucketCostYuan(entry.offPeak, rates.offPeak);
  }

  const total = addTokens(peak, offPeak);
  const requests = models.reduce((sum, entry) => sum + entry.requests, 0);
  return {
    requests,
    pricedRequests,
    unpricedRequests: requests - pricedRequests,
    unpricedModels,
    tokens: {
      peak: displayTokens(peak),
      offPeak: displayTokens(offPeak),
      total: displayTokens(total),
    },
    costYuan: {
      peak: peakCost,
      offPeak: offPeakCost,
      total: peakCost + offPeakCost,
    },
    priceAsOf: PRICE_AS_OF,
  };
}

/**
 * Derive the client-visible, display-ready cost view from raw token facts.
 * Includes whole-session totals and per-turn summaries for reply-tail costs.
 * @param {ReturnType<typeof emptyState>} state
 */
export function viewBilling(state) {
  const total = summarizeModels(state.models);
  const turns = state.turns.map(entry => ({
    turn: entry.turn, ...summarizeModels(entry.models), missingUsage: 0,
  }));
  for (const missing of state.missingTurns) {
    const existing = turns.find(entry => entry.turn === missing.turn);
    if (existing !== undefined) existing.missingUsage = missing.count;
    else turns.push({ turn: missing.turn, ...summarizeModels([]), missingUsage: missing.count });
  }
  turns.sort((left, right) => left.turn - right.turn);
  return {
    ...total,
    requests: state.usageRecords,
    missingUsage: state.missingUsage,
    turns,
    messageTurns: state.messages,
  };
}

function assertCount(value, label) {
  if (!isCount(value)) throw new TypeError(`deepseekBilling: ${label} must be a non-negative finite number`);
}

function assertBucket(value, label) {
  if (!isRecord(value)) throw new TypeError(`deepseekBilling: ${label} must be an object`);
  for (const field of ['input', 'cacheRead', 'cacheWrite', 'output']) {
    assertCount(value[field], `${label}.${field}`);
  }
}

/** Zod-compatible state validator (only `.parse` is used by the session-data registry). */
export const billingStateSchema = {
  parse(value) {
    if (!isRecord(value)) throw new TypeError('deepseekBilling: state must be an object');
    assertCount(value.usageRecords, 'usageRecords');
    assertCount(value.missingUsage, 'missingUsage');
    if (!isRecord(value.openSteps)) throw new TypeError('deepseekBilling: openSteps must be an object');
    for (const [key, time] of Object.entries(value.openSteps)) {
      if (!Number.isFinite(time)) throw new TypeError(`deepseekBilling: openSteps[${key}] must be a finite timestamp`);
    }
    if (value.route !== null) {
      if (!isRecord(value.route) || !validRoute(value.route.provider, value.route.model)) {
        throw new TypeError('deepseekBilling: route must be null or {provider, model}');
      }
    }
    if (value.last !== null) {
      if (!isRecord(value.last)) throw new TypeError('deepseekBilling: last must be null or a usage sample');
      assertCount(value.last.turn, 'last.turn');
      assertCount(value.last.step, 'last.step');
      if (!validRoute(value.last.provider, value.last.model)) throw new TypeError('deepseekBilling: last has no valid route');
      if (value.last.period !== 'peak' && value.last.period !== 'offPeak') {
        throw new TypeError('deepseekBilling: last.period must be peak or offPeak');
      }
      assertBucket(value.last.tokens, 'last.tokens');
    }
    assertModelEntries(value.models, 'models');
    if (!Array.isArray(value.messages)) throw new TypeError('deepseekBilling: messages must be an array');
    for (const [index, entry] of value.messages.entries()) {
      if (!isRecord(entry) || typeof entry.id !== 'string' || entry.id.length === 0) {
        throw new TypeError(`deepseekBilling: messages[${index}] has no durable id`);
      }
      assertCount(entry.turn, `messages[${index}].turn`);
    }
    if (!Array.isArray(value.turns)) throw new TypeError('deepseekBilling: turns must be an array');
    for (const [index, entry] of value.turns.entries()) {
      if (!isRecord(entry)) throw new TypeError(`deepseekBilling: turns[${index}] must be an object`);
      assertCount(entry.turn, `turns[${index}].turn`);
      assertModelEntries(entry.models, `turns[${index}].models`);
    }
    if (!Array.isArray(value.missingTurns)) throw new TypeError('deepseekBilling: missingTurns must be an array');
    for (const [index, entry] of value.missingTurns.entries()) {
      if (!isRecord(entry)) throw new TypeError(`deepseekBilling: missingTurns[${index}] must be an object`);
      assertCount(entry.turn, `missingTurns[${index}].turn`);
      assertCount(entry.count, `missingTurns[${index}].count`);
    }
    return value;
  },
};

function assertModelEntries(models, label) {
  if (!Array.isArray(models)) throw new TypeError(`deepseekBilling: ${label} must be an array`);
  for (const [index, entry] of models.entries()) {
    if (!isRecord(entry) || !validRoute(entry.provider, entry.model)) {
      throw new TypeError(`deepseekBilling: ${label}[${index}] has no valid route`);
    }
    assertCount(entry.requests, `${label}[${index}].requests`);
    assertBucket(entry.peak, `${label}[${index}].peak`);
    assertBucket(entry.offPeak, `${label}[${index}].offPeak`);
  }
}

/** The view is produced by this module and only needs a synchronous pass-through `.parse`. */
export const billingViewSchema = {
  parse(value) {
    if (!isRecord(value) || !isRecord(value.costYuan) || !isRecord(value.tokens)) {
      throw new TypeError('deepseekBilling: invalid view');
    }
    return value;
  },
};

/**
 * Build the ProjectionDefinition registered on ctx.sessionProjections.
 * @param {{ stateVersion?: number }} [options]
 */
export function createBillingProjection(options = {}) {
  return {
    key: BILLING_PROJECTION_KEY,
    stateVersion: options.stateVersion ?? BILLING_STATE_VERSION,
    stateSchema: billingStateSchema,
    init: () => emptyState(),
    apply: applyBillingEvent,
    wire: {
      viewSchema: billingViewSchema,
      view: viewBilling,
      summary: false,
    },
  };
}

export { emptyState };

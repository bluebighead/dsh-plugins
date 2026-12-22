/**
 * Offline diagnostic: replay a real DSH v4 session log through deepseekBilling
 * and compare token totals with the installed token-meter replacement rule.
 *
 * Usage: node tests/inspect-session.mjs <path-to-session.v4.jsonl.zstd>
 */
import { readFileSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { createBillingProjection, emptyState, viewBilling } from '../projection.js';

const file = process.argv[2];
if (!file) {
  console.error('usage: node tests/inspect-session.mjs <session.v4.jsonl.zstd>');
  process.exit(2);
}
const compressed = readFileSync(file);
const raw = file.endsWith('.zstd') ? zstdDecompressSync(compressed) : compressed;
const events = raw.toString('utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));

const definition = createBillingProjection();
let state = emptyState();
for (const event of events) state = definition.apply(state, event);
const view = viewBilling(state);

// Independent reference: dsh-token-meter's own replacement-slot fold.
let expected = { uncachedInputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
const expectedTurns = new Map();
let last = null;
const toBucket = usage => ({
  uncachedInputTokens: usage?.inputTokens ?? 0,
  outputTokens: usage?.outputTokens ?? 0,
  cacheReadTokens: usage?.cacheReadTokens ?? 0,
  cacheWriteTokens: usage?.cacheWriteTokens ?? 0,
});
for (const event of events) {
  if (event.type === 'llm/retry-started') {
    if (last?.turn === event.data.turn && last?.step === event.data.step) last = null;
    continue;
  }
  if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') continue;
  let usage = event.type === 'assistant/message' ? event.data.usage : undefined;
  if (usage === undefined) {
    for (let index = (event.data.stream?.length ?? 0) - 1; index >= 0; index -= 1) {
      if (event.data.stream[index]?.chunk?.usage !== undefined) {
        usage = event.data.stream[index].chunk.usage;
        break;
      }
    }
  }
  if (usage === undefined) continue;
  const buckets = toBucket(usage);
  const previous = last !== null && last.turn === event.data.turn && last.step === event.data.step ? last.buckets : null;
  if (previous !== null && ['uncachedInputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens']
    .every(key => previous[key] === buckets[key])) continue;
  const turn = event.data.turn;
  const turnBucket = expectedTurns.get(turn) ?? { uncachedInputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
  for (const key of Object.keys(expected)) {
    const delta = buckets[key] - (previous?.[key] ?? 0);
    expected[key] += delta;
    turnBucket[key] += delta;
  }
  expectedTurns.set(turn, turnBucket);
  last = { turn: event.data.turn, step: event.data.step, buckets };
}

const totals = view.tokens.total;
const actual = {
  uncachedInputTokens: totals.input,
  outputTokens: totals.output,
  cacheReadTokens: totals.cacheHit,
  cacheWriteTokens: 0,
};
// Billing folds cache-write into `input`; compare the union rather than split.
const actualBilledInput = totals.input;
const expectedBilledInput = expected.uncachedInputTokens + expected.cacheWriteTokens;
const tokensMatch = actualBilledInput === expectedBilledInput && actual.outputTokens === expected.outputTokens
  && actual.cacheReadTokens === expected.cacheReadTokens;
const perTurnMismatches = [];
for (const [turn, reference] of expectedTurns) {
  const observed = view.turns.find(entry => entry.turn === turn);
  const expectedInput = reference.uncachedInputTokens + reference.cacheWriteTokens;
  const matches = observed !== undefined
    && observed.tokens.total.input === expectedInput
    && observed.tokens.total.cacheHit === reference.cacheReadTokens
    && observed.tokens.total.output === reference.outputTokens;
  if (!matches) perTurnMismatches.push({ turn, reference, observed: observed?.tokens.total ?? null });
}
if (view.turns.length !== expectedTurns.size) perTurnMismatches.push({ turnCount: { observed: view.turns.length, expected: expectedTurns.size } });

console.log(JSON.stringify({
  events: events.length,
  session: events[0]?.data ?? null,
  requests: view.requests,
  pricedRequests: view.pricedRequests,
  unpricedRequests: view.unpricedRequests,
  missingUsage: view.missingUsage,
  tokens: view.tokens,
  costYuan: view.costYuan,
  turnsWithCost: view.turns.length,
  messageTurns: view.messageTurns.length,
  sampleTurns: view.turns.slice(-3).map(turn => ({
    turn: turn.turn, requests: turn.requests, costYuan: turn.costYuan.total,
  })),
  priceAsOf: view.priceAsOf,
  unpricedModels: view.unpricedModels,
  stateBytes: Buffer.byteLength(JSON.stringify(state)),
  tokenMeterReference: expected,
  tokenTotalsMatchTokenMeter: tokensMatch,
  perTurnTokenTotalsMatchTokenMeter: perTurnMismatches.length === 0,
  perTurnMismatches,
}, null, 2));
if (!tokensMatch || perTurnMismatches.length > 0) process.exitCode = 1;

/**
 * DeepSeek 余额与单会话费用 — Host half.
 * Registers the client-visible `deepseekBilling` session projection. Registration
 * belongs to this plugin fiber, so unloading or reloading the bundle releases it.
 */
import { createBillingProjection } from './projection.js';

export const inject = ['sessionProjections'];

export async function apply(ctx) {
  await ctx.sessionProjections.register(createBillingProjection());
}

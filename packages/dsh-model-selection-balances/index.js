export const name = 'dsh-model-selection-balances'

/**
 * Browser-only enhancement: all provider and balance data is read through the
 * Host's existing connection RPC to `dsh-free-model`. This half owns no route,
 * no credential access and no persistent state.
 */
export function apply(ctx) {
  ctx.logger?.info?.('model-selection-balances: client-only enhancement ready')
}

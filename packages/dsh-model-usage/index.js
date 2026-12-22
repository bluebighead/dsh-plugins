/**
 * dsh-model-usage — Host half.
 *
 * Serves one authenticated, read-only JSON endpoint for the sidebar panel. The
 * data comes from the local ledger written by dsh-free-model; this plugin adds
 * no model request, no credential read and no outbound network call.
 */

import { collectOverview } from './ledger.js'

export const name = 'dsh-model-usage'

/** Mount the overview route on the web server when the composition provides one. */
export function apply(ctx) {
  const logger = ctx.logger ?? console
  ctx.inject(['webServer'], (scoped) => {
    const server = scoped.webServer
    const handler = async (req, res) => {
      const method = String(req.method ?? 'GET').toUpperCase()
      if (method !== 'GET') {
        sendJson(res, 405, { status: 'error', error: 'method not allowed' }, { allow: 'GET' })
        return
      }
      try {
        sendJson(res, 200, await collectOverview({ now: Date.now() }))
      } catch (error) {
        logger.warn?.(`model-usage: overview request failed (${String(error?.message ?? error)})`)
        sendJson(res, 500, { status: 'error', generatedAt: Date.now(), error: 'unable to read usage' })
      }
    }
    scoped.effect(
      () => server.register({ kind: 'exact', path: '/api/model-usage/overview', handler }),
      'model-usage: overview route',
    )
    logger.info?.('model-usage: overview API mounted at /api/model-usage/overview')
  })
}

function sendJson(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...extraHeaders,
  })
  res.end(JSON.stringify(payload))
}

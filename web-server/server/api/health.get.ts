/**
 * Liveness probe for the Worker/VPS chain.
 *
 * Keep this endpoint independent from the database so an operator can
 * distinguish an unavailable app/edge from a database outage.  It is used by
 * Caddy/monitoring and must remain cheap during a cold start.
 */
export default defineEventHandler((event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store, max-age=0')
  setResponseHeader(event, 'X-Content-Type-Options', 'nosniff')

  return {
    status: 'ok',
    service: 'deyu-management',
    timestamp: new Date().toISOString(),
  }
})

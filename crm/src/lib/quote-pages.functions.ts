import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { env } from 'cloudflare:workers'
import { createAuth } from '#/lib/auth'
import { getDb } from '#/db/client'
import { record } from '#/lib/input'
import { kickJobs } from '#/lib/outbox'
import { acceptQuotePage, isPreviewBot, quotePageView, recordQuoteView } from '#/lib/quote-pages.server'

// Public: the Homeowner's Quote page (GLOSSARY Quote page). The token in the URL is the credential; a bad or turned-off
// token returns null, never an error with detail. Staff save pages through the MCP tool save_quote_page.

export const getQuotePage = createServerFn({ method: 'GET' })
  .validator((data: { t?: string }) => record(data))
  .handler(async ({ data }) => {
    const db = getDb(env.DB)
    const view = await quotePageView(db, data.t)
    if (!view) return null
    // Count the Homeowner's opens only: not signed-in Staff checking the page, not link-preview bots.
    const request = getRequest()
    const staff = await createAuth(env).api.getSession({ headers: request.headers }).catch(() => null)
    if (!staff && !isPreviewBot(request.headers.get('user-agent'))) {
      const jobIds = await recordQuoteView(db, env, view.id)
      if (jobIds.length) kickJobs(env, jobIds)
    }
    const { id: _id, ...rest } = view
    return rest
  })

export const acceptQuote = createServerFn({ method: 'POST' })
  .validator((data: { t?: string; name?: string }) => record(data))
  .handler(async ({ data }) => {
    const result = await acceptQuotePage(getDb(env.DB), env, { t: data.t, name: data.name })
    if (result.ok && result.jobIds.length) kickJobs(env, result.jobIds)
    return result.ok ? { ok: true as const, acceptedAt: result.acceptedAt } : { ok: false as const, reason: result.reason }
  })

import { createServerFn } from '@tanstack/react-start'
import { env } from 'cloudflare:workers'
import { getDb } from '#/db/client'
import { record } from '#/lib/input'
import { kickJobs } from '#/lib/outbox'
import { acceptQuotePage, quotePageView } from '#/lib/quote-pages.server'

// Public: the Homeowner's Quote page (GLOSSARY Quote page). The token in the URL is the credential; a bad or turned-off
// token returns null, never an error with detail. Staff save pages through the MCP tool save_quote_page.

export const getQuotePage = createServerFn({ method: 'GET' })
  .validator((data: { t?: string }) => record(data))
  .handler(({ data }) => quotePageView(getDb(env.DB), data.t))

export const acceptQuote = createServerFn({ method: 'POST' })
  .validator((data: { t?: string; name?: string }) => record(data))
  .handler(async ({ data }) => {
    const result = await acceptQuotePage(getDb(env.DB), env, { t: data.t, name: data.name })
    if (result.ok && result.jobIds.length) kickJobs(env, result.jobIds)
    return result.ok ? { ok: true as const, acceptedAt: result.acceptedAt } : { ok: false as const, reason: result.reason }
  })

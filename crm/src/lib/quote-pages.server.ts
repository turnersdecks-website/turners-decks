import { and, eq, isNull, sql } from 'drizzle-orm'
import { z } from 'zod'
import { getDb } from '#/db/client'
import { companySettings, leadActivity, leads, photos, quotePages } from '#/db/schema'
import { enqueueJob } from '#/lib/outbox'
import { newToken } from '#/lib/photos.server'
import { readCompanySettings, parseOwnerAlertEmails } from '#/lib/settings.server'
import { textingStatus } from '#/lib/texting.server'
import type { OutboxEnv } from '#/lib/outbox'

// Quote pages (GLOSSARY Quote page): a Lead's Quote as a web page at /q/<token>, with the scope, the price, before
// photos and AI mocks, and an Accept button. Accepting texts and emails Staff and notes it on the Lead; it does not
// move the Lead or make a Job (the agreement and deposit still come first). Content is saved by Staff (MCP tool
// save_quote_page) and validated here, so the public page only ever renders checked fields.

type Db = ReturnType<typeof getDb>
type QuoteEnv = OutboxEnv & { QUO_API_KEY?: string }

const line = (max: number) => z.string().trim().min(1).max(max)
const money = z.number().finite().min(0).max(1_000_000)
const photoId = z.string().min(1).max(100)

export const quoteContentSchema = z.object({
  title: line(120).default('Project Estimate'),
  preparedFor: line(120),
  address: line(200).optional(),
  /** Short facts in the header band: start, duration, project type. */
  facts: z.array(z.object({ label: line(40), value: line(120) })).max(4).default([]),
  intro: line(2000),
  /** Shown in a gold box under the intro (exclusions, allowances). */
  callout: line(1000).optional(),
  sections: z.array(z.object({ heading: line(120), bullets: z.array(line(400)).min(1).max(20) })).min(1).max(12),
  /** Material allowance and choices: label + value. */
  choices: z.array(z.object({ label: line(60), value: line(300) })).max(10).default([]),
  choicesNote: line(600).optional(),
  prices: z.array(z.object({ label: line(120), detail: line(600).optional(), amount: money })).min(1).max(10),
  priceNote: line(1500).optional(),
  payments: z.array(z.object({ label: line(60), detail: line(300), amount: money })).max(6).default([]),
  faqs: z.array(z.object({ q: line(200), a: line(1200) })).max(10).default([]),
  /** Photo ids of this Lead: `before` real photos, `after` AI mocks (or real after photos). */
  beforePhotoIds: z.array(photoId).max(8).default([]),
  afterPhotoIds: z.array(photoId).max(8).default([]),
  /** Under the "after" pictures when they are AI mocks. */
  mockNote: line(600).optional(),
  /** The manufacturer warranty for this job's materials (e.g. Trex Select's), shown in the warranty block. */
  materialWarranty: line(400).optional(),
  /** The standard reviews and warranty blocks (quote-page-standard.ts) show unless turned off. */
  showReviews: z.boolean().default(true),
  showWarranty: z.boolean().default(true),
  financingUrl: z.string().url().max(300).optional(),
  validDays: z.number().int().min(1).max(365).optional(),
})
export type QuoteContent = z.infer<typeof quoteContentSchema>

export const quoteTotal = (c: Pick<QuoteContent, 'prices'>) => Math.round(c.prices.reduce((s, p) => s + p.amount, 0) * 100) / 100

export const quotePageUrl = (baseUrl: string, token: string) => `${baseUrl.replace(/\/$/, '')}/q/${token}`

const badRequest = (msg: string) => new Response(msg, { status: 400 })
const plausibleToken = (t: unknown): t is string => typeof t === 'string' && /^[A-Za-z0-9_-]{20,100}$/.test(t)

/** Creates the Lead's Quote page, or replaces the content of its live one (same link). */
export async function saveQuotePage(db: Db, input: { leadId: string; content: unknown }, staffId: string, baseUrl: string) {
  const parsed = quoteContentSchema.safeParse(input.content)
  if (!parsed.success) throw badRequest(`Quote page content is not valid: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`)
  const content = parsed.data
  const lead = await db.select({ id: leads.id }).from(leads).where(eq(leads.id, input.leadId)).get()
  if (!lead) throw new Response('Lead not found', { status: 404 })

  // Every photo must be this Lead's and not hidden.
  const wanted = [...new Set([...content.beforePhotoIds, ...content.afterPhotoIds])]
  if (wanted.length) {
    const own = await db.select({ id: photos.id }).from(photos).where(and(eq(photos.leadId, lead.id), eq(photos.hidden, false)))
    const ownIds = new Set(own.map((p) => p.id))
    const missing = wanted.filter((id) => !ownIds.has(id))
    if (missing.length) throw badRequest(`These photos are not this Lead's visible photos: ${missing.join(', ')}`)
  }

  const contentJson = JSON.stringify(content)
  const live = await db.select().from(quotePages).where(and(eq(quotePages.leadId, lead.id), isNull(quotePages.revokedAt))).get()
  if (live) {
    if (live.acceptedAt) throw new Response('This Quote page was already accepted. Turn it off and save a new one to change it.', { status: 409 })
    await db.update(quotePages).set({ contentJson }).where(eq(quotePages.id, live.id))
    return { id: live.id, url: quotePageUrl(baseUrl, live.token), total: quoteTotal(content), created: false }
  }
  const id = crypto.randomUUID()
  const token = newToken()
  await db.insert(quotePages).values({ id, leadId: lead.id, token, contentJson, createdBy: staffId })
  return { id, url: quotePageUrl(baseUrl, token), total: quoteTotal(content), created: true }
}

/** The Lead's Quote pages for Staff, newest first, with links and status. */
export async function listQuotePages(db: Db, leadId: string, baseUrl: string) {
  const rows = await db.select().from(quotePages).where(eq(quotePages.leadId, leadId))
  return rows
    .sort((a, b) => +b.createdAt - +a.createdAt)
    .map((r) => {
      const content = JSON.parse(r.contentJson) as QuoteContent
      return {
        id: r.id,
        url: quotePageUrl(baseUrl, r.token),
        total: quoteTotal(content),
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        live: r.revokedAt === null,
        revokedAt: r.revokedAt,
        acceptedAt: r.acceptedAt,
        acceptedName: r.acceptedName,
        firstViewedAt: r.firstViewedAt,
        lastViewedAt: r.lastViewedAt,
        viewCount: r.viewCount,
        content,
      }
    })
}

/** Turns a Quote page off (its link stops working). */
export async function revokeQuotePage(db: Db, quotePageId: string) {
  const row = await db.select({ id: quotePages.id }).from(quotePages).where(eq(quotePages.id, quotePageId)).get()
  if (!row) throw new Response('Quote page not found', { status: 404 })
  await db.update(quotePages).set({ revokedAt: new Date() }).where(and(eq(quotePages.id, quotePageId), isNull(quotePages.revokedAt)))
  return { id: row.id, live: false }
}

async function liveByToken(db: Db, token: unknown) {
  if (!plausibleToken(token)) return null
  const row = await db.select().from(quotePages).where(eq(quotePages.token, token)).get()
  return row && row.revokedAt === null ? row : null
}

/** What the public page shows, or null for an unknown or turned-off link. Views are recorded by recordQuoteView. */
export async function quotePageView(db: Db, token: unknown) {
  const row = await liveByToken(db, token)
  if (!row) return null
  const content = JSON.parse(row.contentJson) as QuoteContent
  const company = await db.select({ name: companySettings.name, phone: companySettings.phone, email: companySettings.email }).from(companySettings).where(eq(companySettings.id, 1)).get()
  return {
    id: row.id,
    company: { name: company?.name ?? 'Turner’s Decks', phone: company?.phone ?? null, email: company?.email ?? null },
    content,
    total: quoteTotal(content),
    createdAt: +row.createdAt,
    acceptedAt: row.acceptedAt ? +row.acceptedAt : null,
    acceptedName: row.acceptedName,
  }
}

/** GET /api/public/quote-photos/<id>?t=… : a photo listed on that live Quote page. */
export async function handleQuotePhoto(request: Request, env: { DB: D1Database; LEAD_FILES: R2Bucket }, photoIdParam: string) {
  const url = new URL(request.url)
  const row = await liveByToken(getDb(env.DB), url.searchParams.get('t'))
  const notFound = new Response('Not found', { status: 404 })
  if (!row) return notFound
  const content = JSON.parse(row.contentJson) as QuoteContent
  const photoIdValue = photoIdParam.slice(0, 100)
  if (![...content.beforePhotoIds, ...content.afterPhotoIds].includes(photoIdValue)) return notFound
  const photo = await getDb(env.DB)
    .select({ r2Key: photos.r2Key, thumb: photos.thumbR2Key })
    .from(photos)
    .where(and(eq(photos.id, photoIdValue), eq(photos.leadId, row.leadId), eq(photos.hidden, false)))
    .get()
  if (!photo) return notFound
  const object = await env.LEAD_FILES.get(url.searchParams.get('size') === 'thumb' && photo.thumb ? photo.thumb : photo.r2Key)
  if (!object) return notFound
  return new Response(object.body, {
    headers: { 'content-type': 'image/jpeg', 'content-length': String(object.size), 'cache-control': 'private, max-age=3600', 'x-robots-tag': 'noindex' },
  })
}

const usd = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: n % 1 ? 2 : 0 })

/**
 * The Homeowner accepts. Records it once (a second tap returns the first acceptance), notes it on the Lead, and queues
 * a text to each new-Lead text recipient (Settings > Texting) and an email to the Owner alert emails (else the
 * company email). Returns the job ids to kick.
 */
export async function acceptQuotePage(db: Db, env: QuoteEnv, input: { t: unknown; name: unknown }, now = new Date()) {
  const row = await liveByToken(db, input.t)
  if (!row) return { ok: false as const, reason: 'gone' as const }
  if (row.acceptedAt) return { ok: true as const, acceptedAt: +row.acceptedAt, jobIds: [] as string[] }
  const name = typeof input.name === 'string' ? input.name.replace(/\s+/g, ' ').trim().slice(0, 120) : ''
  if (name.length < 2) return { ok: false as const, reason: 'name' as const }

  const content = JSON.parse(row.contentJson) as QuoteContent
  const total = quoteTotal(content)
  const [lead, settings] = await Promise.all([db.select().from(leads).where(eq(leads.id, row.leadId)).get(), readCompanySettings(env.DB)])
  if (!lead) return { ok: false as const, reason: 'gone' as const }
  const who = [lead.firstName, lead.lastName].filter(Boolean).join(' ') || content.preparedFor
  const leadUrl = `${env.BETTER_AUTH_URL.replace(/\/$/, '')}/leads/${lead.id}`
  const pageUrl = quotePageUrl(env.BETTER_AUTH_URL, row.token)
  const when = now.toLocaleString('en-US', { timeZone: settings.timezone || 'America/New_York', dateStyle: 'medium', timeStyle: 'short' })

  const smsText = `${who} accepted their estimate (${usd(total)}) on the quote page. Signed as: ${name}. ${leadUrl}`
  const emailText = [
    `${who} accepted their estimate on the quote page.`,
    '',
    `Total: ${usd(total)}`,
    `Typed name: ${name}`,
    `When: ${when}`,
    lead.phone ? `Phone: ${lead.phone}` : null,
    lead.email ? `Email: ${lead.email}` : null,
    '',
    'Next: send the agreement and the scheduling deposit invoice.',
    '',
    `Lead: ${leadUrl}`,
    `Quote page: ${pageUrl}`,
  ]
    .filter((l) => l !== null)
    .join('\n')

  const phones = (settings.newLeadTextTo ?? settings.ownerMobile ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  const texting = await textingStatus(db, env)
  const owners = parseOwnerAlertEmails(settings.ownerAlertEmails) ?? []
  const emailTo = owners.length ? owners : settings.email ? [settings.email] : []
  const subject = `Estimate accepted: ${who} (${usd(total)})`

  const jobs = [
    ...(texting.ready
      ? phones.map((to) => enqueueJob(db, { kind: 'sms_owner', dedupeKey: `quote_accepted:${row.id}:${to}`, payload: { to, content: smsText }, envelope: { to: [to], subject: 'Text: estimate accepted' } }))
      : []),
    ...(emailTo.length
      ? [enqueueJob(db, { kind: 'staff_email', dedupeKey: `quote_accepted:${row.id}:email`, payload: { to: emailTo, subject, text: emailText }, envelope: { to: emailTo, subject } })]
      : []),
  ]

  // The update only wins once (accepted_at still null); the note and jobs ride in the same batch.
  const accept = db
    .update(quotePages)
    .set({ acceptedAt: now, acceptedName: name, acceptedTotal: total })
    .where(and(eq(quotePages.id, row.id), isNull(quotePages.acceptedAt), isNull(quotePages.revokedAt)))
    .returning({ id: quotePages.id })
  const note = db
    .insert(leadActivity)
    .values({
      id: crypto.randomUUID(),
      leadId: lead.id,
      kind: 'note',
      body: `Accepted the estimate on the quote page (${usd(total)}). Typed name: ${name}.`,
      createdAt: now,
      dedupeKey: `quote_accepted:${row.id}`,
    })
    .onConflictDoNothing()
  const [won] = await db.batch([accept, note, ...jobs.map((j) => j.insert)])
  if (!won.length) {
    const again = await db.select({ acceptedAt: quotePages.acceptedAt }).from(quotePages).where(eq(quotePages.id, row.id)).get()
    return again?.acceptedAt ? { ok: true as const, acceptedAt: +again.acceptedAt, jobIds: [] as string[] } : { ok: false as const, reason: 'gone' as const }
  }
  return { ok: true as const, acceptedAt: +now, jobIds: jobs.map((j) => j.id) }
}

/** Link-preview fetchers and crawlers: their requests are not the Homeowner opening the page. */
export const isPreviewBot = (userAgent: string | null) =>
  !userAgent || /bot|crawl|spider|preview|facebookexternalhit|slack|whatsapp|telegram|discord|skype|googleimageproxy|curl|wget|python|headless/i.test(userAgent)

/**
 * The Homeowner opened the page: count it, and the first time, note it on the Lead and text each new-Lead text
 * recipient ("<name> just opened their estimate"). Callers skip signed-in Staff and preview bots. Returns job ids to kick.
 */
export async function recordQuoteView(db: Db, env: QuoteEnv, quotePageId: string, now = new Date()) {
  const row = await db.select().from(quotePages).where(eq(quotePages.id, quotePageId)).get()
  if (!row || row.revokedAt) return []
  if (row.firstViewedAt) {
    await db.update(quotePages).set({ lastViewedAt: now, viewCount: sql`${quotePages.viewCount} + 1` }).where(eq(quotePages.id, row.id))
    return []
  }
  const [lead, settings] = await Promise.all([db.select().from(leads).where(eq(leads.id, row.leadId)).get(), readCompanySettings(env.DB)])
  const content = JSON.parse(row.contentJson) as QuoteContent
  const who = (lead && [lead.firstName, lead.lastName].filter(Boolean).join(' ')) || content.preparedFor
  const leadUrl = `${env.BETTER_AUTH_URL.replace(/\/$/, '')}/leads/${row.leadId}`
  const smsText = `${who} just opened their estimate (${usd(quoteTotal(content))}). ${leadUrl}`
  const phones = (settings.newLeadTextTo ?? settings.ownerMobile ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  const texting = await textingStatus(db, env)
  const jobs = texting.ready
    ? phones.map((to) => enqueueJob(db, { kind: 'sms_owner', dedupeKey: `quote_viewed:${row.id}:${to}`, payload: { to, content: smsText }, envelope: { to: [to], subject: 'Text: estimate opened' } }))
    : []
  // Only the first open wins first_viewed_at; the note and texts are deduped on the page id as well.
  const first = db
    .update(quotePages)
    .set({ firstViewedAt: now, lastViewedAt: now, viewCount: sql`${quotePages.viewCount} + 1` })
    .where(and(eq(quotePages.id, row.id), isNull(quotePages.firstViewedAt)))
    .returning({ id: quotePages.id })
  const note = db
    .insert(leadActivity)
    .values({ id: crypto.randomUUID(), leadId: row.leadId, kind: 'note', body: 'Opened their estimate on the quote page for the first time.', createdAt: now, dedupeKey: `quote_viewed:${row.id}` })
    .onConflictDoNothing()
  const [won] = await db.batch([first, note, ...jobs.map((j) => j.insert)])
  if (!won.length) {
    await db.update(quotePages).set({ lastViewedAt: now, viewCount: sql`${quotePages.viewCount} + 1` }).where(eq(quotePages.id, row.id))
    return []
  }
  return jobs.map((j) => j.id)
}

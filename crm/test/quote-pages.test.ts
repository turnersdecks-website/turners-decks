import { SELF, env } from 'cloudflare:test'
import { beforeEach, describe, expect, it } from 'vitest'
import { getDb } from '#/db/client'
import { acceptQuote, getQuotePage } from '#/lib/quote-pages.functions'
import { acceptQuotePage, isPreviewBot, listQuotePages, recordQuoteView, revokeQuotePage, saveQuotePage } from '#/lib/quote-pages.server'
import { insertLead } from './lead-helpers'
import { BASE, callServerFn, serverFnResult, signedInStaff } from './staff'

// GLOSSARY Quote page.

const db = () => getDb(env.DB)
const tokenOf = (url: string) => new URL(url).pathname.split('/').pop()!

const content = (over: Record<string, unknown> = {}) => ({
  preparedFor: 'Hannah Homeowner',
  facts: [{ label: 'Start date', value: 'Spring 2027' }],
  intro: 'New composite decking on your existing frame.',
  sections: [{ heading: 'Decking', bullets: ['Trex Select composite decking'] }],
  prices: [
    { label: 'Deck renovation', amount: 22150 },
    { label: 'Rain system allowance', amount: 4000 },
  ],
  ...over,
})

async function staffId() {
  const { email } = await signedInStaff('admin')
  return (await env.DB.prepare('SELECT id FROM user WHERE email = ?').bind(email).first<string>('id'))!
}

async function addPhoto(leadId: string, stage: string, hidden = false) {
  const id = crypto.randomUUID()
  const key = `leads/${leadId}/photos/${id}.jpg`
  await env.LEAD_FILES.put(key, new Uint8Array([0xff, 0xd8, 1, 2, 0xff, 0xd9]))
  await env.DB.prepare('INSERT INTO photos (id, lead_id, stage, r2_key, size_bytes, uploaded_at, hidden) VALUES (?, ?, ?, ?, 6, ?, ?)')
    .bind(id, leadId, stage, key, Date.now(), hidden ? 1 : 0)
    .run()
  return id
}

beforeEach(async () => {
  await env.DB.prepare("UPDATE company_settings SET owner_alert_emails = NULL, email = 'office@example.com', new_lead_text_to = NULL WHERE id = 1").run()
})

describe('saving a Quote page', () => {
  it('gives a private link, and saving again keeps the same link with the new content', async () => {
    const leadId = await insertLead()
    const staff = await staffId()
    const first = await saveQuotePage(db(), { leadId, content: content() }, staff, BASE)
    expect(first).toMatchObject({ created: true, total: 26150 })
    expect(tokenOf(first.url)).toMatch(/^[A-Za-z0-9_-]{43}$/)

    const second = await saveQuotePage(db(), { leadId, content: content({ prices: [{ label: 'Deck', amount: 22150 }] }) }, staff, BASE)
    expect(second).toMatchObject({ created: false, url: first.url, total: 22150 })
  })

  it("refuses content that is missing the scope or price, and photos that are not this Lead's", async () => {
    const leadId = await insertLead()
    const other = await insertLead()
    const staff = await staffId()
    await expect(saveQuotePage(db(), { leadId, content: { preparedFor: 'X', intro: 'Y' } }, staff, BASE)).rejects.toMatchObject({ status: 400 })
    const strange = await addPhoto(other, 'before')
    await expect(saveQuotePage(db(), { leadId, content: content({ beforePhotoIds: [strange] }) }, staff, BASE)).rejects.toMatchObject({ status: 400 })
  })
})

describe('the Homeowner page', () => {
  it('shows the scope and total to anyone with the link, and nothing without it', async () => {
    const leadId = await insertLead()
    const { url } = await saveQuotePage(db(), { leadId, content: content() }, await staffId(), BASE)

    const page = await SELF.fetch(url)
    expect(page.status).toBe(200)
    const html = await page.text()
    expect(html).toContain('Trex Select composite decking')
    expect(html).toContain('$26,150')
    expect(html).toContain('noindex')
    expect(html).toContain('12-month workmanship warranty')
    expect(html).toContain('Read all our reviews')

    const view = await serverFnResult(await callServerFn(getQuotePage, undefined, { t: 'not-a-real-token-but-long-enough' }))
    expect(view).toBeNull()
  })

  it("serves only the photos listed on the page, and only with the page's token", async () => {
    const leadId = await insertLead()
    const before = await addPhoto(leadId, 'before')
    const unlisted = await addPhoto(leadId, 'before')
    const mock = await addPhoto(leadId, 'mock')
    const { url } = await saveQuotePage(db(), { leadId, content: content({ beforePhotoIds: [before], afterPhotoIds: [mock] }) }, await staffId(), BASE)
    const t = tokenOf(url)

    expect((await SELF.fetch(`${BASE}/api/public/quote-photos/${mock}?t=${t}`)).status).toBe(200)
    expect((await SELF.fetch(`${BASE}/api/public/quote-photos/${unlisted}?t=${t}`)).status).toBe(404)
    expect((await SELF.fetch(`${BASE}/api/public/quote-photos/${before}?t=not-a-real-token-but-long-enough`)).status).toBe(404)
  })

  it('stops working once Staff turn it off', async () => {
    const leadId = await insertLead()
    const saved = await saveQuotePage(db(), { leadId, content: content() }, await staffId(), BASE)
    await revokeQuotePage(db(), saved.id)
    expect(await serverFnResult(await callServerFn(getQuotePage, undefined, { t: tokenOf(saved.url) }))).toBeNull()
    const [listed] = await listQuotePages(db(), leadId, BASE)
    expect(listed).toMatchObject({ live: false })
  })
})

describe('accepting', () => {
  it('records the acceptance once, notes it on the Lead, and emails and texts Staff', async () => {
    const leadId = await insertLead({ firstName: 'Leslie', lastName: 'Powell' })
    const { url } = await saveQuotePage(db(), { leadId, content: content() }, await staffId(), BASE)
    await env.DB.prepare(
      `INSERT OR REPLACE INTO quo_connection (id, phone_number_id, phone_number_e164, webhook_id, signing_secret, connected_at) VALUES (1, 'PN1', '+14849393325', '42', 'whsec_x', ?)`,
    )
      .bind(Date.now())
      .run()
    await env.DB.prepare("UPDATE company_settings SET texting_enabled = 1, new_lead_text_to = '+14845550101,+16105550102' WHERE id = 1").run()

    const result = await acceptQuotePage(db(), { ...env, QUO_API_KEY: 'quo_test' }, { t: tokenOf(url), name: 'Leslie Powell' })
    expect(result).toMatchObject({ ok: true })

    const jobs = await env.DB.prepare("SELECT kind, recipient, payload_json FROM notification_jobs WHERE dedupe_key LIKE 'quote_accepted:%' ORDER BY kind, recipient").all<{
      kind: string
      recipient: string
      payload_json: string
    }>()
    expect(jobs.results.map((j) => [j.kind, j.recipient])).toEqual([
      ['sms_owner', '+14845550101'],
      ['sms_owner', '+16105550102'],
      ['staff_email', 'office@example.com'],
    ])
    expect(JSON.parse(jobs.results[0].payload_json).content).toContain('Leslie Powell accepted their estimate ($26,150)')

    const note = await env.DB.prepare("SELECT body FROM lead_activity WHERE lead_id = ? AND kind = 'note'").bind(leadId).first<string>('body')
    expect(note).toContain('Typed name: Leslie Powell')

    // A second tap changes nothing and sends nothing more.
    const again = await acceptQuotePage(db(), { ...env, QUO_API_KEY: 'quo_test' }, { t: tokenOf(url), name: 'Someone Else' })
    expect(again).toMatchObject({ ok: true, acceptedAt: result.ok ? result.acceptedAt : 0 })
    const count = await env.DB.prepare("SELECT count(*) AS n FROM notification_jobs WHERE dedupe_key LIKE 'quote_accepted:%'").first<number>('n')
    expect(count).toBe(3)

    // An accepted page can no longer be changed.
    await expect(saveQuotePage(db(), { leadId, content: content() }, await staffId(), BASE)).rejects.toMatchObject({ status: 409 })
    await env.DB.prepare('DELETE FROM quo_connection').run()
  })

  it('works from the page itself and asks for a name', async () => {
    const leadId = await insertLead()
    const { url } = await saveQuotePage(db(), { leadId, content: content() }, await staffId(), BASE)
    const t = tokenOf(url)

    expect(await serverFnResult(await callServerFn(acceptQuote, undefined, { t, name: ' ' }))).toEqual({ ok: false, reason: 'name' })
    expect(await serverFnResult(await callServerFn(acceptQuote, undefined, { t, name: 'Hannah Homeowner' }))).toMatchObject({ ok: true })
    expect(await serverFnResult(await callServerFn(getQuotePage, undefined, { t }))).toMatchObject({ acceptedName: 'Hannah Homeowner' })
  })
})

describe('opening the page', () => {
  const BROWSER = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

  it("counts the Homeowner's opens, and the first one notes it on the Lead and texts Staff once", async () => {
    const leadId = await insertLead({ firstName: 'Leslie', lastName: 'Powell' })
    const saved = await saveQuotePage(db(), { leadId, content: content() }, await staffId(), BASE)
    await env.DB.prepare(
      `INSERT OR REPLACE INTO quo_connection (id, phone_number_id, phone_number_e164, webhook_id, signing_secret, connected_at) VALUES (1, 'PN1', '+14849393325', '42', 'whsec_x', ?)`,
    )
      .bind(Date.now())
      .run()
    await env.DB.prepare("UPDATE company_settings SET texting_enabled = 1, new_lead_text_to = '+14845550101' WHERE id = 1").run()
    const quoEnv = { ...env, QUO_API_KEY: 'quo_test' }

    expect(await recordQuoteView(db(), quoEnv, saved.id)).toHaveLength(1)
    expect(await recordQuoteView(db(), quoEnv, saved.id)).toHaveLength(0)

    const [page] = await listQuotePages(db(), leadId, BASE)
    expect(page.viewCount).toBe(2)
    expect(page.firstViewedAt).not.toBeNull()
    const texts = await env.DB.prepare('SELECT payload_json FROM notification_jobs WHERE substr(dedupe_key, 1, ?) = ?').bind(`quote_viewed:${saved.id}:`.length, `quote_viewed:${saved.id}:`).all<{ payload_json: string }>()
    expect(texts.results.map((t) => JSON.parse(t.payload_json).content)).toEqual([expect.stringContaining('Leslie Powell just opened their estimate')])
    const notes = await env.DB.prepare("SELECT count(*) AS n FROM lead_activity WHERE lead_id = ? AND body LIKE 'Opened their estimate%'").bind(leadId).first<number>('n')
    expect(notes).toBe(1)
    await env.DB.prepare('DELETE FROM quo_connection').run()
  })

  it('does not count signed-in Staff or link-preview bots, but counts a phone browser', async () => {
    const leadId = await insertLead()
    const saved = await saveQuotePage(db(), { leadId, content: content() }, await staffId(), BASE)
    const { cookie } = await signedInStaff()
    await SELF.fetch(saved.url, { headers: { 'user-agent': BROWSER, cookie } })
    await SELF.fetch(saved.url, { headers: { 'user-agent': 'Slackbot-LinkExpanding 1.0' } })
    expect((await listQuotePages(db(), leadId, BASE))[0].viewCount).toBe(0)

    await SELF.fetch(saved.url, { headers: { 'user-agent': BROWSER } })
    expect((await listQuotePages(db(), leadId, BASE))[0].viewCount).toBe(1)
  })

  it('tells preview bots from browsers', () => {
    expect(isPreviewBot(null)).toBe(true)
    expect(isPreviewBot('facebookexternalhit/1.1')).toBe(true)
    expect(isPreviewBot(BROWSER)).toBe(false)
  })
})

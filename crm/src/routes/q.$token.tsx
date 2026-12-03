import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { acceptQuote, getQuotePage } from "#/lib/quote-pages.functions";
import {
  DEFAULT_MATERIAL_WARRANTY,
  QUOTE_PAGE_REVIEWS,
  REVIEWS_URL,
  WARRANTY_URL,
  WORKMANSHIP_WARRANTY,
} from "#/lib/quote-page-standard";

// Public page (PLAN.md > Route policy; GLOSSARY Quote page): a Homeowner's Quote, opened from the private link Staff
// send. The token in the URL is the only credential. Always light, in the website's colors, whatever the CRM theme.
export const Route = createFileRoute("/q/$token")({
  head: () => ({
    meta: [
      { title: "Your deck estimate - Turner’s Decks" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  loader: ({ params }) => getQuotePage({ data: { t: params.token } }),
  component: QuotePage,
});

const NAVY = "#1D3058";
const usd = (n: number) =>
  n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: n % 1 ? 2 : 0,
  });
const dateLabel = (ms: number) =>
  new Date(ms).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "America/New_York",
  });

function QuotePage() {
  const view = Route.useLoaderData();
  const { token } = Route.useParams();
  if (!view) return <Gone />;
  const { content: c, company } = view;
  const photo = (id: string) =>
    `/api/public/quote-photos/${encodeURIComponent(id)}?t=${encodeURIComponent(token)}`;
  const validUntil = c.validDays
    ? view.createdAt + c.validDays * 24 * 60 * 60 * 1000
    : null;

  return (
    <div className="min-h-screen bg-[#f4f5f8] text-[#222] [color-scheme:light]">
      <header style={{ background: NAVY }} className="text-white">
        <div className="mx-auto max-w-3xl px-5 pb-8 pt-6">
          <img
            src="/td-logo-white.png"
            alt={company.name}
            className="mb-8 h-10 w-auto"
            onError={(e) => (e.currentTarget.style.display = "none")}
          />
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#d1a648]">
            {c.title}
          </p>
          <h1 className="mt-2 font-[Poppins] text-3xl text-white font-semibold leading-tight sm:text-4xl">
            Prepared for {c.preparedFor}
          </h1>
          {c.address && (
            <p className="mt-2 text-sm text-[#b9c1d6]">{c.address}</p>
          )}
          {c.facts.length > 0 && (
            <dl className="mt-6 grid grid-cols-1 gap-px overflow-hidden rounded-lg bg-white/15 sm:grid-cols-3">
              {c.facts.map((f) => (
                <div key={f.label} className="bg-[#243a68] px-4 py-3">
                  <dt className="text-[10px] font-semibold uppercase tracking-[0.15em] text-[#b9c1d6]">
                    {f.label}
                  </dt>
                  <dd className="mt-1 font-semibold">{f.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 px-5 py-8">
        <Card>
          <p className="leading-relaxed">{c.intro}</p>
          {c.callout && (
            <p className="mt-4 rounded-r border-l-[3px] border-[#d1a648] bg-[#faf6ec] px-4 py-3 text-sm">
              {c.callout}
            </p>
          )}
        </Card>

        {(c.beforePhotoIds.length > 0 || c.afterPhotoIds.length > 0) && (
          <Card>
            {c.beforePhotoIds.length > 0 && (
              <>
                <H2>Your deck today</H2>
                <Gallery
                  ids={c.beforePhotoIds}
                  src={photo}
                  alt="Your deck today"
                />
              </>
            )}
            {c.afterPhotoIds.length > 0 && (
              <div className={c.beforePhotoIds.length ? "mt-8" : ""}>
                <H2>What it could look like</H2>
                <Gallery
                  ids={c.afterPhotoIds}
                  src={photo}
                  alt="Visual inspiration for your new deck"
                />
                {c.mockNote && (
                  <p className="mt-3 text-xs italic leading-relaxed text-[#68708A]">
                    {c.mockNote}
                  </p>
                )}
              </div>
            )}
          </Card>
        )}

        <Card>
          <H2>Scope of work</H2>
          <div className="space-y-5">
            {c.sections.map((s) => (
              <section key={s.heading}>
                <h3 className="mb-2 font-semibold" style={{ color: NAVY }}>
                  {s.heading}
                </h3>
                <ul className="list-disc space-y-1 pl-5 text-[15px] leading-relaxed">
                  {s.bullets.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </Card>

        {c.choices.length > 0 && (
          <Card>
            <H2>Materials and your choices</H2>
            <dl className="divide-y divide-[#e6e8ef]">
              {c.choices.map((ch) => (
                <div
                  key={ch.label}
                  className="grid gap-1 py-2.5 sm:grid-cols-[180px_1fr]"
                >
                  <dt className="font-semibold" style={{ color: NAVY }}>
                    {ch.label}
                  </dt>
                  <dd>{ch.value}</dd>
                </div>
              ))}
            </dl>
            {c.choicesNote && (
              <p className="mt-3 text-sm italic text-[#68708A]">
                {c.choicesNote}
              </p>
            )}
          </Card>
        )}

        <Card>
          <H2>Your investment</H2>
          <div className="divide-y divide-[#e6e8ef]">
            {c.prices.map((p) => (
              <div
                key={p.label}
                className="flex items-start justify-between gap-4 py-3"
              >
                <div>
                  <p className="font-medium">{p.label}</p>
                  {p.detail && (
                    <p className="mt-1 text-sm leading-relaxed text-[#68708A]">
                      {p.detail}
                    </p>
                  )}
                </div>
                <p className="shrink-0 font-semibold">{usd(p.amount)}</p>
              </div>
            ))}
          </div>
          <div
            className="mt-2 flex items-center justify-between rounded-md px-4 py-4 text-lg font-bold text-white"
            style={{ background: NAVY }}
          >
            <span>Total</span>
            <span>{usd(view.total)}</span>
          </div>
          {c.priceNote && (
            <p className="mt-3 text-sm italic leading-relaxed text-[#68708A]">
              {c.priceNote}
            </p>
          )}
          {validUntil && (
            <p className="mt-2 text-sm text-[#68708A]">
              This estimate is valid until {dateLabel(validUntil)}.
            </p>
          )}
        </Card>

        {c.payments.length > 0 && (
          <Card>
            <H2>Payment schedule</H2>
            <div className="divide-y divide-[#e6e8ef]">
              {c.payments.map((p) => (
                <div
                  key={p.label}
                  className="flex items-start justify-between gap-4 py-3"
                >
                  <div>
                    <p className="font-semibold" style={{ color: NAVY }}>
                      {p.label}
                    </p>
                    <p className="mt-0.5 text-sm text-[#555]">{p.detail}</p>
                  </div>
                  <p className="shrink-0 font-semibold">{usd(p.amount)}</p>
                </div>
              ))}
            </div>
          </Card>
        )}

        {c.financingUrl && (
          <Card>
            <H2>Financing available</H2>
            <p className="text-[15px] leading-relaxed">
              Pay for your project over time through Acorn Finance. Checking
              your rate takes a few minutes and does not affect your credit
              score. Financing is optional.
            </p>
            <a
              href={c.financingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-block rounded-md border-2 px-4 py-2 font-semibold"
              style={{ borderColor: NAVY, color: NAVY }}
            >
              Check your rate
            </a>
            <p className="mt-3 text-xs italic leading-relaxed text-[#68708A]">
              Financing is provided by third-party lenders through Acorn Finance
              and is subject to credit approval. Rates, terms and available loan
              amounts vary by lender and creditworthiness. Turner’s Decks is not
              a lender and does not make credit decisions.
            </p>
          </Card>
        )}

        {c.faqs.length > 0 && (
          <Card>
            <H2>Questions</H2>
            <div className="space-y-4">
              {c.faqs.map((f) => (
                <div key={f.q}>
                  <h3 className="font-semibold" style={{ color: NAVY }}>
                    {f.q}
                  </h3>
                  <p className="mt-1 text-[15px] leading-relaxed">{f.a}</p>
                </div>
              ))}
            </div>
          </Card>
        )}

        {c.showWarranty !== false && (
          <Card>
            <H2>Your warranty</H2>
            <div className="space-y-4">
              <div>
                <h3 className="font-semibold" style={{ color: NAVY }}>
                  {WORKMANSHIP_WARRANTY.title}
                </h3>
                <p className="mt-1 text-[15px] leading-relaxed">
                  {WORKMANSHIP_WARRANTY.body}
                </p>
              </div>
              <div>
                <h3 className="font-semibold" style={{ color: NAVY }}>
                  Manufacturer warranty on your materials
                </h3>
                <p className="mt-1 text-[15px] leading-relaxed">
                  {c.materialWarranty ?? DEFAULT_MATERIAL_WARRANTY}
                </p>
              </div>
            </div>
            <a
              href={WARRANTY_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-block text-sm font-semibold underline underline-offset-4"
              style={{ color: NAVY }}
            >
              More about our warranty
            </a>
          </Card>
        )}

        {c.showReviews !== false && (
          <Card>
            <H2>What our customers say</H2>
            <div className="space-y-4">
              {QUOTE_PAGE_REVIEWS.map((r) => (
                <figure key={r.name} className="rounded-lg bg-[#f4f5f8] p-4">
                  <p className="text-[#d1a648]" aria-label="5 out of 5 stars">
                    ★★★★★
                  </p>
                  <blockquote className="mt-1 text-[15px] leading-relaxed">
                    “{r.text}”
                  </blockquote>
                  <figcaption
                    className="mt-2 text-sm font-semibold"
                    style={{ color: NAVY }}
                  >
                    {r.name}, Google review
                  </figcaption>
                </figure>
              ))}
            </div>
            <a
              href={REVIEWS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-block text-sm font-semibold underline underline-offset-4"
              style={{ color: NAVY }}
            >
              Read all our reviews
            </a>
          </Card>
        )}

        <Accept
          token={token}
          total={view.total}
          acceptedAt={view.acceptedAt}
          acceptedName={view.acceptedName}
          phone={company.phone}
        />
      </main>

      <footer className="mx-auto max-w-3xl px-5 pb-10 text-center text-xs text-[#68708A]">
        {company.name}
        {company.phone ? ` · ${company.phone}` : ""} · PA HIC #PA135647
      </footer>
    </div>
  );
}

function Accept({
  token,
  total,
  acceptedAt,
  acceptedName,
  phone,
}: {
  token: string;
  total: number;
  acceptedAt: number | null;
  acceptedName: string | null;
  phone: string | null;
}) {
  const [name, setName] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ at: number; name: string | null } | null>(
    acceptedAt ? { at: acceptedAt, name: acceptedName } : null,
  );

  if (done)
    return (
      <div className="rounded-xl border-2 border-[#2f7a4f] bg-[#eef7f1] p-6 text-center">
        <p className="font-[Poppins] text-xl font-semibold text-[#1f5c3a]">
          Estimate accepted
        </p>
        <p className="mt-2 text-[15px]">
          Accepted on {dateLabel(done.at)}
          {done.name ? ` by ${done.name}` : ""}. Thank you!
        </p>
        <p className="mt-2 text-[15px]">
          We’ll be in touch shortly with your agreement and the scheduling
          deposit.{phone ? ` Questions? Call or text ${phone}.` : ""}
        </p>
      </div>
    );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await acceptQuote({ data: { t: token, name } });
      if (res.ok) setDone({ at: res.acceptedAt, name });
      else
        setError(
          res.reason === "name"
            ? "Please type your full name."
            : "This estimate link is no longer available. Please call us.",
        );
    } catch {
      setError("Something went wrong. Please try again, or call us.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="rounded-xl border-2 bg-white p-6 shadow-sm"
      style={{ borderColor: NAVY }}
    >
      <h2
        className="font-[Poppins] text-xl font-semibold"
        style={{ color: NAVY }}
      >
        Ready to move forward?
      </h2>
      <p className="mt-2 text-[15px] leading-relaxed">
        Accepting lets us know you’d like to go ahead with this estimate (
        {usd(total)}). Next, we’ll send your agreement and the $500 scheduling
        deposit to hold your place in the schedule.
      </p>
      <label className="mt-5 block text-sm font-semibold" htmlFor="accept-name">
        Your full name
      </label>
      <input
        id="accept-name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoComplete="name"
        className="mt-1 w-full rounded-md border border-[#c9cedb] bg-white px-3 py-2.5 text-base outline-none focus:border-[#1D3058] focus:ring-2 focus:ring-[#1D3058]/20"
        required
        minLength={2}
        maxLength={120}
      />
      <label className="mt-4 flex items-start gap-3 text-[15px]">
        <input
          type="checkbox"
          checked={agree}
          onChange={(e) => setAgree(e.target.checked)}
          className="mt-1 size-4 accent-[#1D3058]"
          required
        />
        <span>I’ve reviewed this estimate and would like to move forward.</span>
      </label>
      {error && (
        <p className="mt-3 text-sm font-medium text-[#b42318]" role="alert">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy || !agree || name.trim().length < 2}
        className="mt-5 w-full rounded-md px-5 py-3.5 text-lg font-semibold text-white transition disabled:opacity-50"
        style={{ background: NAVY }}
      >
        {busy ? "Sending…" : "Accept estimate"}
      </button>
    </form>
  );
}

function Gallery({
  ids,
  src,
  alt,
}: {
  ids: string[];
  src: (id: string) => string;
  alt: string;
}) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <>
      <div
        className={`grid gap-3 ${ids.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}
      >
        {ids.map((id, i) => (
          <button
            key={id}
            type="button"
            onClick={() => setOpen(i)}
            aria-label={`Open photo ${i + 1} of ${ids.length}`}
            className="group block cursor-zoom-in overflow-hidden rounded-lg bg-[#e6e8ef] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D3058]"
          >
            <img
              src={src(id)}
              alt={`${alt} (${i + 1} of ${ids.length})`}
              loading="lazy"
              className="aspect-[3/4] w-full object-cover transition duration-300 group-hover:scale-[1.03]"
            />
          </button>
        ))}
      </div>
      {open !== null && (
        <Lightbox
          ids={ids}
          src={src}
          alt={alt}
          index={open}
          onIndex={setOpen}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

/** Full-screen photo viewer: arrows, swipe, Esc, tap outside to close. Always dark, whatever the CRM theme. */
function Lightbox({
  ids,
  src,
  alt,
  index,
  onIndex,
  onClose,
}: {
  ids: string[];
  src: (id: string) => string;
  alt: string;
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const count = ids.length;
  const go = (d: number) => count > 1 && onIndex((index + d + count) % count);
  const closeButton = useRef<HTMLButtonElement>(null);
  const touchX = useRef<number | null>(null);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButton.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      before?.focus();
    };
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      className="fixed inset-0 z-50 flex flex-col text-white backdrop-blur-sm [color-scheme:dark]"
      style={{ background: "rgba(8, 12, 24, 0.96)" }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touchX.current === null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        touchX.current = null;
        if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
      }}
    >
      <div className="flex items-center justify-between px-4 py-3 text-sm">
        <span className="text-white/80">
          {count > 1 ? `${index + 1} of ${count}` : ""}
        </span>
        <button
          ref={closeButton}
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="flex size-11 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
        >
          <X className="size-6" />
        </button>
      </div>
      <div
        className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-6 sm:px-16"
        onClick={(e) => e.target === e.currentTarget && onClose()}
      >
        <img
          key={ids[index]}
          src={src(ids[index])}
          alt={`${alt} (${index + 1} of ${count})`}
          className="max-h-full max-w-full select-none rounded-md object-contain shadow-2xl"
          draggable={false}
        />
        {count > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous photo"
              onClick={() => go(-1)}
              className="absolute left-2 top-1/2 flex size-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 hover:bg-black/70 sm:left-4"
            >
              <ChevronLeft className="size-7" />
            </button>
            <button
              type="button"
              aria-label="Next photo"
              onClick={() => go(1)}
              className="absolute right-2 top-1/2 flex size-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 hover:bg-black/70 sm:right-4"
            >
              <ChevronRight className="size-7" />
            </button>
          </>
        )}
      </div>
      {count > 1 && (
        <div className="flex justify-center gap-2 overflow-x-auto px-4 pb-5">
          {ids.map((id, i) => (
            <button
              key={id}
              type="button"
              onClick={() => onIndex(i)}
              aria-label={`Photo ${i + 1}`}
              aria-current={i === index}
              className={`size-14 shrink-0 overflow-hidden rounded-md border-2 ${i === index ? "border-white" : "border-transparent opacity-60 hover:opacity-100"}`}
            >
              <img
                src={`${src(id)}&size=thumb`}
                alt=""
                className="size-full object-cover"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const Card = ({ children }: { children: React.ReactNode }) => (
  <section className="rounded-xl bg-white p-6 shadow-sm">{children}</section>
);
const H2 = ({ children }: { children: React.ReactNode }) => (
  <h2
    className="mb-4 border-b pb-2 font-[Poppins] text-lg font-semibold"
    style={{ color: NAVY, borderColor: NAVY }}
  >
    {children}
  </h2>
);

function Gone() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f4f5f8] p-6 text-center text-[#222] [color-scheme:light]">
      <div>
        <p
          className="font-[Poppins] text-xl font-semibold"
          style={{ color: NAVY }}
        >
          This estimate link is no longer available.
        </p>
        <p className="mt-2">
          Please call or text Turner’s Decks at (484) 939-3325 and we’ll send
          you a new one.
        </p>
      </div>
    </div>
  );
}

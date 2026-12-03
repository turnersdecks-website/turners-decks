import { createFileRoute } from '@tanstack/react-router'
import { env } from 'cloudflare:workers'
import { handleQuotePhoto } from '#/lib/quote-pages.server'

// Public route (GLOSSARY Quote page): a photo listed on a live Quote page, with that page's token (?t=).
export const Route = createFileRoute('/api/public/quote-photos/$id')({
  server: {
    handlers: {
      GET: ({ request, params }) => handleQuotePhoto(request, env, params.id),
    },
  },
})

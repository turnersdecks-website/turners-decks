// The standard blocks on every Quote page (GLOSSARY Quote page): Google reviews and the warranty. The reviews are
// copied word for word from the website's src/lib/reviews.ts (the CRM does not import site code); change both together.
// The warranty matches the website's /warranty page.

export const QUOTE_PAGE_REVIEWS = [
  {
    name: 'Lucia Hucko',
    text: 'If you need a deck, Turner’s Decks is who you should call. From the initial visit to discuss what I wanted to the final inspection, they were fabulous. Pat came out to take measurements and discuss what I was looking for and in a day or two sent me a graphic so I could confirm my vision. The crew of Pat, Mike and Greg made my vision a reality a few weeks later. I love my deck! The pricing was very fair. The work is excellent. You can’t ask for more than that. I got estimates from other builders but Turner’s was by far the most responsive to my wants and budget. They get an A+ from me.',
  },
  {
    name: 'Allen Bardar',
    text: 'Pat and his crew worked diligently on our project. They took the time and made the effort to complete the project to the specifications that were given. Price was fair and reasonable. Would recommend.',
  },
  {
    name: 'Tricia',
    text: 'We recently had our deck done by Turner’s Decks. Pat and team did a wonderful job! Pat really takes great pride in his work making sure things are done right and it shows. We couldn’t be happier with the results and highly recommend Turner’s Decks!!',
  },
] as const

export const REVIEWS_URL = 'https://turnersdecks.com/reviews'
export const WARRANTY_URL = 'https://turnersdecks.com/warranty'

export const WORKMANSHIP_WARRANTY = {
  title: '12-month workmanship warranty',
  body: 'Covers our work on your deck for the first 12 months after the build.',
}

/** Used when a Quote page does not name its own material warranty. */
export const DEFAULT_MATERIAL_WARRANTY = 'Decking materials carry their own manufacturer warranty, up to 50 years depending on the material you choose.'

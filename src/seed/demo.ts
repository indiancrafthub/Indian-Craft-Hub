/**
 * Demo content: 5 categories, 9 published posts (2 pages at 6 per page) and 1 draft.
 *
 *   pnpm seed:demo
 *
 * Idempotent: categories and posts are matched by slug and updated in place, so running it
 * again never creates duplicates. It does not touch users, media, redirects or Site Settings
 * (unsaved Site Settings fall back to their defaults: pagination, 6 posts per page).
 */
import config from '@payload-config'
import { getPayload } from 'payload'

import { richText } from './lexical'

const categories = [
  { slug: 'textiles-and-weaving', name: 'Textiles & Weaving', description: 'Handloom silks, wools and the weaving clusters behind them.' },
  { slug: 'pottery-and-ceramics', name: 'Pottery & Ceramics', description: 'From quartz-based blue pottery to wheel-free black stoneware.' },
  { slug: 'block-printing', name: 'Block Printing', description: 'Carved wooden blocks, natural dyes and resist printing.' },
  { slug: 'metal-and-woodcraft', name: 'Metal & Woodcraft', description: 'Lost-wax casting, lacquered toys and carved wood.' },
  { slug: 'folk-painting', name: 'Folk Painting', description: 'Painting traditions passed down through families and communities.' },
] as const

type CategorySlug = (typeof categories)[number]['slug']

type DemoPost = {
  slug: string
  title: string
  excerpt: string
  category: CategorySlug
  tags: string[]
  publishedAt: string
  status: 'published' | 'draft'
  body: string[]
}

const posts: DemoPost[] = [
  {
    slug: 'banarasi-silk-weaving',
    title: 'Banarasi Silk: Gold Thread on the Looms of Varanasi',
    excerpt: 'How Varanasi’s weavers build brocade patterns thread by thread, and why a single sari can take weeks.',
    category: 'textiles-and-weaving',
    tags: ['Varanasi', 'silk', 'brocade', 'handloom'],
    publishedAt: '2026-11-28T09:00:00.000Z',
    status: 'published',
    body: [
      'Banarasi saris are woven in and around Varanasi in Uttar Pradesh, where generations of weaving families have worked fine silk on handlooms. Their signature is brocade: extra weft threads, often zari (metallic thread), that float across the fabric to form motifs.',
      '## How a pattern reaches the loom',
      'A design is first drawn on paper, then translated into a set of instructions for the loom. On a traditional jacquard loom these are punched cards, and every motif, from a paisley to a creeper border, depends on them being exact.',
      'A richly patterned sari can take anywhere from two weeks to several months, depending on the density of the brocade. “Banaras Brocades and Sarees” carry a Geographical Indication tag, which protects the name for products from the region.',
    ],
  },
  {
    slug: 'pashmina-of-kashmir',
    title: 'Pashmina: The Patience Behind Kashmir’s Finest Wool',
    excerpt: 'From the high-altitude Changthangi goat to hand-spinning and hand-weaving in Srinagar.',
    category: 'textiles-and-weaving',
    tags: ['Kashmir', 'pashmina', 'wool'],
    publishedAt: '2026-11-24T09:00:00.000Z',
    status: 'published',
    body: [
      'Genuine pashmina starts in the cold plateaus of Ladakh, where Changthangi goats grow a fine under-fleece to survive the winter. In spring the fibre is combed out by hand, not sheared.',
      '## Spinning and weaving by hand',
      'The fibre is cleaned and spun on a wooden spinning wheel, a task traditionally done by women at home. Because the yarn is so fine, it is usually woven on handlooms rather than power looms.',
      'Kashmir Pashmina has a Geographical Indication, and buyers looking for the real thing check for hand-spun, hand-woven provenance.',
    ],
  },
  {
    slug: 'jaipur-blue-pottery',
    title: 'Jaipur Blue Pottery: Ceramics Without Clay',
    excerpt: 'Jaipur’s blue pottery is made from a quartz-based dough, not clay, and painted in cobalt and turquoise.',
    category: 'pottery-and-ceramics',
    tags: ['Jaipur', 'Rajasthan', 'glaze'],
    publishedAt: '2026-11-20T09:00:00.000Z',
    status: 'published',
    body: [
      'Unlike most pottery, Jaipur blue pottery uses no clay. Artisans make a dough from quartz powder, powdered glass, multani mitti (Fuller’s earth), borax and gum, which is then shaped in moulds.',
      '## Colour and firing',
      'The pieces are painted with cobalt blue and turquoise oxides, glazed, and fired at relatively low temperatures. The technique has Persian and Central Asian roots and became associated with Jaipur under royal patronage.',
      'Because the body is brittle, each piece needs careful handling through every stage, which is part of why it remains a small-batch craft.',
    ],
  },
  {
    slug: 'longpi-black-pottery',
    title: 'Longpi Pottery: Manipur’s Wheel-Free Black Stoneware',
    excerpt: 'In Manipur’s Ukhrul district, potters shape black stoneware by hand, with no potter’s wheel.',
    category: 'pottery-and-ceramics',
    tags: ['Manipur', 'Northeast', 'stoneware'],
    publishedAt: '2026-11-16T09:00:00.000Z',
    status: 'published',
    body: [
      'Longpi pottery takes its name from Longpi villages in Ukhrul district, Manipur, home to the Tangkhul Naga community. Potters mix ground black serpentine stone with a weathered rock clay into a paste.',
      '## Shaped by hand, polished with leaves',
      'No potter’s wheel is used: pieces are shaped by hand and with moulds, fired, and then polished with leaves while still hot, which gives them their dark sheen.',
      'Traditional cooking pots and kettles are now joined by contemporary tableware, helping the craft reach new buyers.',
    ],
  },
  {
    slug: 'bagru-and-sanganer-block-printing',
    title: 'Bagru and Sanganer: Two Villages, Two Styles of Block Printing',
    excerpt: 'Near Jaipur, two printing traditions grew up a few kilometres apart, with very different looks.',
    category: 'block-printing',
    tags: ['Rajasthan', 'natural dyes', 'dabu'],
    publishedAt: '2026-11-12T09:00:00.000Z',
    status: 'published',
    body: [
      'Hand block printing uses carved wooden blocks, dipped in dye and pressed onto cloth one impression at a time. Around Jaipur, Bagru and Sanganer are two of the best-known centres.',
      '## Earthy Bagru, delicate Sanganer',
      'Bagru is known for earthy reds and blacks and for dabu, a mud-resist technique: a paste of clay and other ingredients is printed onto cloth to block the dye, creating soft, crackled patterns.',
      'Sanganer is known for finer floral motifs on lighter grounds. Both are a good reminder that “block print” covers many distinct local traditions.',
    ],
  },
  {
    slug: 'ajrakh-printing-kutch',
    title: 'Ajrakh: The Many-Stage Resist Print of Kutch',
    excerpt: 'Indigo, madder and a long sequence of printing, washing and dyeing define Ajrakh.',
    category: 'block-printing',
    tags: ['Kutch', 'Gujarat', 'indigo', 'resist'],
    publishedAt: '2026-11-08T09:00:00.000Z',
    status: 'published',
    body: [
      'Ajrakh is a resist-printing tradition practised in Kutch, Gujarat, with roots shared across the border in Sindh. It is known for deep indigo and madder red and dense geometric patterns.',
      '## A process of many steps',
      'The cloth goes through repeated rounds of printing resists and mordants, dyeing, washing and drying. Depending on the design, a single piece can pass through well over a dozen stages.',
      'Natural dyes are central to the craft, and many workshops continue to use them even as synthetic alternatives are widely available.',
    ],
  },
  {
    slug: 'dhokra-metal-casting',
    title: 'Dhokra: Lost-Wax Casting That Has Survived Millennia',
    excerpt: 'Dhokra artisans in central and eastern India still cast brass figures with the lost-wax method.',
    category: 'metal-and-woodcraft',
    tags: ['lost-wax', 'brass', 'Bastar', 'West Bengal'],
    publishedAt: '2026-11-04T09:00:00.000Z',
    status: 'published',
    body: [
      'Dhokra is non-ferrous metal casting using the lost-wax technique. A clay core is covered in wax worked into fine threads and patterns, then coated in more clay. When heated, the wax melts out and molten metal takes its place.',
      '## A very old technique',
      'Lost-wax casting in the subcontinent goes back thousands of years; the bronze “Dancing Girl” from Mohenjo-daro is often cited as an early example.',
      'Today Dhokra is practised in parts of Chhattisgarh (notably Bastar), West Bengal, Odisha and Jharkhand. Since each mould is broken to release the casting, every piece is unique.',
    ],
  },
  {
    slug: 'channapatna-wooden-toys',
    title: 'Channapatna: Karnataka’s Town of Lacquered Toys',
    excerpt: 'Turned on a lathe and finished with natural lacquer, Channapatna toys are bright, smooth and safe.',
    category: 'metal-and-woodcraft',
    tags: ['Karnataka', 'toys', 'lacquer'],
    publishedAt: '2026-10-31T09:00:00.000Z',
    status: 'published',
    body: [
      'Channapatna, between Bengaluru and Mysuru, is known as the “toy town” of Karnataka. Its toys are turned on a lathe, traditionally from a light wood locally called ivory wood.',
      '## Colour from lacquer',
      'Colour comes from lacquer applied while the piece spins on the lathe, giving a smooth, glossy finish. Many workshops have returned to vegetable dyes, which makes the toys well suited for young children.',
      'Channapatna toys carry a Geographical Indication, and designers increasingly use the same techniques for home décor.',
    ],
  },
  {
    slug: 'madhubani-painting',
    title: 'Madhubani: Painting the Walls of Mithila',
    excerpt: 'Once painted on mud walls for ceremonies, Mithila painting moved to paper and canvas.',
    category: 'folk-painting',
    tags: ['Bihar', 'Mithila', 'natural pigments'],
    publishedAt: '2026-10-27T09:00:00.000Z',
    status: 'published',
    body: [
      'Madhubani, or Mithila, painting comes from the Mithila region of Bihar and Nepal. It was traditionally painted by women on the walls and floors of homes for weddings and festivals.',
      '## From walls to paper',
      'Wider attention came after the 1934 Bihar earthquake, when a British officer documented paintings revealed on damaged walls. Later, especially from the 1960s, artists began painting on paper, which allowed the work to travel.',
      'Styles vary by community and family, from bold filled colour to fine line work, with natural pigments still prized.',
    ],
  },
  {
    slug: 'kalamkari-pen-and-dye',
    title: 'Kalamkari: Drawing with a Bamboo Pen (Draft)',
    excerpt: 'DRAFT: this post must never appear on the public site, in listings or in the sitemap.',
    category: 'textiles-and-weaving',
    tags: ['Andhra Pradesh', 'draft'],
    publishedAt: '2026-12-01T09:00:00.000Z',
    status: 'draft',
    body: ['This is a draft used to prove that unpublished posts stay private.'],
  },
]

const payload = await getPayload({ config })

try {
  const categoryIds = new Map<string, number | string>()
  for (const category of categories) {
    const found = await payload.find({
      collection: 'categories',
      where: { slug: { equals: category.slug } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    const doc = found.docs[0]
      ? await payload.update({ collection: 'categories', id: found.docs[0].id, data: { ...category }, overrideAccess: true })
      : await payload.create({ collection: 'categories', data: { ...category }, overrideAccess: true })
    categoryIds.set(category.slug, doc.id)
  }

  const firstUser = await payload.find({ collection: 'users', limit: 1, depth: 0, sort: 'createdAt', overrideAccess: true })
  const authorId = firstUser.docs[0]?.id

  let created = 0
  let updated = 0
  for (const post of posts) {
    const data = {
      title: post.title,
      slug: post.slug,
      excerpt: post.excerpt,
      category: categoryIds.get(post.category),
      tags: post.tags,
      publishedAt: post.publishedAt,
      content: richText(post.body),
      ...(authorId ? { author: authorId } : {}),
      _status: post.status,
    }
    const isDraft = post.status === 'draft'

    const found = await payload.find({
      collection: 'posts',
      where: { slug: { equals: post.slug } },
      limit: 1,
      depth: 0,
      draft: true,
      overrideAccess: true,
    })

    if (found.docs[0]) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await payload.update({ collection: 'posts', id: found.docs[0].id, data: data as any, draft: isDraft, overrideAccess: true })
      updated++
    } else {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await payload.create({ collection: 'posts', data: data as any, draft: isDraft, overrideAccess: true })
      created++
    }
  }

  const counts = {
    categories: (await payload.count({ collection: 'categories', overrideAccess: true })).totalDocs,
    posts: (await payload.count({ collection: 'posts', overrideAccess: true })).totalDocs,
    published: (
      await payload.count({ collection: 'posts', where: { _status: { equals: 'published' } }, overrideAccess: true })
    ).totalDocs,
  }
  payload.logger.info(
    `seed:demo: posts created=${created} updated=${updated} | totals: categories=${counts.categories} posts=${counts.posts} published=${counts.published}`,
  )
} finally {
  await payload.destroy()
}

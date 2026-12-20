import { SITE, PAGES, absoluteUrl, breadcrumbs } from './site.js';

const ORG_ID = `${SITE.url}/#organization`;
const SITE_ID = `${SITE.url}/#website`;
const APP_ID = `${SITE.url}/#software`;

/** schema.org data for one public page. No prices, ratings or addresses: we only state what we know. */
export const structuredData = (page) => {
  const url = absoluteUrl(page.path);
  const crumbs = breadcrumbs(page);
  const contact = SITE.contactEmail || SITE.contactPhone;
  const graph = [
    {
      '@type': 'Organization',
      '@id': ORG_ID,
      name: SITE.name,
      url: absoluteUrl('/'),
      logo: absoluteUrl('/pwa-512x512.png'),
      ...(contact && {
        contactPoint: {
          '@type': 'ContactPoint',
          contactType: 'sales',
          areaServed: 'IN',
          ...(SITE.contactEmail && { email: SITE.contactEmail }),
          ...(SITE.contactPhone && { telephone: SITE.contactPhone })
        }
      })
    },
    { '@type': 'WebSite', '@id': SITE_ID, name: SITE.name, url: absoluteUrl('/'), inLanguage: 'en-IN', publisher: { '@id': ORG_ID } },
    {
      '@type': 'WebPage',
      '@id': `${url}#webpage`,
      url,
      name: page.title,
      description: page.description,
      inLanguage: 'en-IN',
      dateModified: page.updated,
      isPartOf: { '@id': SITE_ID },
      about: { '@id': APP_ID },
      ...(crumbs.length > 1 && { breadcrumb: { '@id': `${url}#breadcrumb` } })
    },
    {
      '@type': 'SoftwareApplication',
      '@id': APP_ID,
      name: SITE.name,
      url: absoluteUrl('/'),
      description: SITE.description,
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web browser',
      image: absoluteUrl(SITE.ogImage),
      featureList: PAGES.filter((p) => p.path.startsWith('/features/')).map((p) => p.h1),
      publisher: { '@id': ORG_ID }
    }
  ];
  if (crumbs.length > 1) {
    graph.push({
      '@type': 'BreadcrumbList',
      '@id': `${url}#breadcrumb`,
      itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: absoluteUrl(c.path) }))
    });
  }
  if (page.faqs.length) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${url}#faq`,
      mainEntity: page.faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } }))
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The <head> tags of one public page, as HTML for the build. */
export const headHtml = (page) => {
  const url = absoluteUrl(page.path);
  const image = absoluteUrl(SITE.ogImage);
  const meta = (attr, key, value) => `<meta ${attr}="${key}" content="${esc(value)}" />`;
  return [
    `<title>${esc(page.title)}</title>`,
    meta('name', 'description', page.description),
    meta('name', 'robots', 'index, follow, max-snippet:-1, max-image-preview:large'),
    `<link rel="canonical" href="${url}" />`,
    meta('property', 'og:type', 'website'),
    meta('property', 'og:site_name', SITE.name),
    meta('property', 'og:locale', 'en_IN'),
    meta('property', 'og:title', page.title),
    meta('property', 'og:description', page.description),
    meta('property', 'og:url', url),
    meta('property', 'og:image', image),
    meta('property', 'og:image:width', '1200'),
    meta('property', 'og:image:height', '630'),
    meta('property', 'og:image:alt', 'HoldOnn, forex billing software for money changers'),
    meta('name', 'twitter:card', 'summary_large_image'),
    meta('name', 'twitter:title', page.title),
    meta('name', 'twitter:description', page.description),
    meta('name', 'twitter:image', image),
    `<script type="application/ld+json">${JSON.stringify(structuredData(page)).replace(/</g, '\\u003c')}</script>`
  ].join('\n    ');
};

export const sitemapXml = () =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${PAGES.map(
    (p) => `  <url><loc>${absoluteUrl(p.path)}</loc><lastmod>${p.updated}</lastmod></url>`
  ).join('\n')}\n</urlset>\n`;

// App screens are kept out of search with a noindex header and tag, not here: a crawler that is
// not allowed to open a page never sees its noindex.
export const robotsTxt = () => `# Search engines and AI assistants are welcome to read and cite the public pages.
User-agent: *
User-agent: Googlebot
User-agent: Bingbot
User-agent: Google-Extended
User-agent: GPTBot
User-agent: OAI-SearchBot
User-agent: ChatGPT-User
User-agent: ClaudeBot
User-agent: Claude-SearchBot
User-agent: Claude-User
User-agent: PerplexityBot
User-agent: Perplexity-User
User-agent: Applebot-Extended
Allow: /
Disallow: /api/

Sitemap: ${absoluteUrl('/sitemap.xml')}
`;

const aboutText = `# ${SITE.name}

> ${SITE.description}

HoldOnn is independent software. It is not affiliated with or approved by the Reserve Bank of India. It prepares reports and documents; the business checks and files them.
`;

export const llmsTxt = () => {
  const line = (p) => `- [${p.h1}](${absoluteUrl(p.path)}): ${p.description}`;
  const features = PAGES.filter((p) => p.path.startsWith('/features/'));
  const rest = PAGES.filter((p) => !p.path.startsWith('/features/'));
  return `${aboutText}
## Main pages

${rest.map(line).join('\n')}

## Features

${features.map(line).join('\n')}

## Optional

- [Full text of every page](${absoluteUrl('/llms-full.txt')}): all the public pages in one Markdown file
`;
};

export const llmsFullTxt = () =>
  `${aboutText}\n${PAGES.map((p) => {
    const parts = [`## ${p.h1}`, `URL: ${absoluteUrl(p.path)}`, p.intro];
    for (const s of p.sections) {
      parts.push(`### ${s.heading}`, ...s.body);
      if (s.points?.length) parts.push(s.points.map((x) => `- ${x}`).join('\n'));
      if (s.table) parts.push([s.table.head, s.table.head.map(() => '---'), ...s.table.rows].map((r) => `| ${r.join(' | ')} |`).join('\n'));
    }
    for (const f of p.faqs) parts.push(`### ${f.q}`, f.a);
    return parts.join('\n\n');
  }).join('\n\n')}\n`;

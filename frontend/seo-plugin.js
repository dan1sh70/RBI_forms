import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { PAGES } from './src/seo/site.js';
import { headHtml, llmsFullTxt, llmsTxt, robotsTxt, sitemapXml } from './src/seo/head.js';

const between = (name) => new RegExp(`<!-- ${name} -->[\\s\\S]*?<!-- /${name} -->`);
const swap = (html, pattern, text) => {
  if (!pattern.test(html)) throw new Error(`seo-plugin: ${pattern} not found in index.html`);
  return html.replace(pattern, () => text);
};

/**
 * After the build, writes:
 *  - app.html: the empty app shell, marked noindex, for the sign-in page and every app screen
 *  - index.html, features.html, features/*.html, faq.html: the public pages as ready HTML, because
 *    most AI crawlers do not run JavaScript
 *  - sitemap.xml, robots.txt, llms.txt, llms-full.txt
 * Runs in writeBundle, before the service worker is made (closeBundle).
 */
export default function seoPlugin() {
  let outDir;
  let root;
  return {
    name: 'holdonn-seo',
    apply: 'build',
    configResolved(config) {
      root = config.root;
      outDir = path.resolve(config.root, config.build.outDir);
    },
    async writeBundle() {
      const shell = await fs.readFile(path.join(outDir, 'index.html'), 'utf8');
      const write = async (file, text) => {
        const full = path.join(outDir, file);
        await fs.mkdir(path.dirname(full), { recursive: true });
        await fs.writeFile(full, text);
      };
      await write('app.html', shell);

      // Bundle the page components for Node, then run them once per page.
      const tmp = path.join(root, 'node_modules/.holdonn-prerender');
      try {
        await build({
          root,
          configFile: false,
          plugins: [react()],
          logLevel: 'error',
          ssr: { noExternal: true },
          build: { ssr: 'src/seo/prerender.jsx', outDir: tmp, emptyOutDir: true, copyPublicDir: false, rollupOptions: { output: { entryFileNames: 'prerender.mjs' } } }
        });
        const { render } = await import(pathToFileURL(path.join(tmp, 'prerender.mjs')).href);
        for (const page of PAGES) {
          let html = swap(shell, between('seo'), headHtml(page));
          html = swap(html, /<div id="root"><\/div>/, `<div id="root">${render(page)}</div>`);
          await write(page.path === '/' ? 'index.html' : `${page.path.slice(1)}.html`, html);
        }
      } finally {
        await fs.rm(tmp, { recursive: true, force: true });
      }
      await Promise.all([
        write('sitemap.xml', sitemapXml()),
        write('robots.txt', robotsTxt()),
        write('llms.txt', llmsTxt()),
        write('llms-full.txt', llmsFullTxt())
      ]);
    }
  };
}

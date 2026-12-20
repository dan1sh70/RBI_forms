import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { SITE, absoluteUrl, findPage } from './site';
import { structuredData } from './head';

const APP_TITLES = { '/login': 'Sign in', '/forgot-password': 'Forgot password', '/reset-password': 'Choose a new password' };

const setTag = (selector, tag, attrs) => {
  let el = document.head.querySelector(selector);
  if (!attrs) {
    el?.remove();
    return;
  }
  if (!el) document.head.appendChild((el = document.createElement(tag)));
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
};

/** Keeps the title and head tags right while moving between pages without a reload. */
export default function RouteHead() {
  const { pathname } = useLocation();
  useEffect(() => {
    const page = findPage(pathname);
    document.title = page ? page.title : `${APP_TITLES[pathname] ? `${APP_TITLES[pathname]} | ` : ''}${SITE.name}`;
    setTag('meta[name="robots"]', 'meta', { name: 'robots', content: page ? 'index, follow, max-snippet:-1, max-image-preview:large' : 'noindex' });
    setTag('meta[name="description"]', 'meta', { name: 'description', content: page?.description || SITE.description });
    setTag('link[rel="canonical"]', 'link', page && { rel: 'canonical', href: absoluteUrl(page.path) });
    let ld = document.head.querySelector('script[type="application/ld+json"]');
    if (!page) {
      ld?.remove();
      return;
    }
    if (!ld) {
      ld = document.createElement('script');
      ld.type = 'application/ld+json';
      document.head.appendChild(ld);
    }
    ld.textContent = JSON.stringify(structuredData(page));
  }, [pathname]);
  return null;
}

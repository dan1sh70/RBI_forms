import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Check, ChevronRight } from 'lucide-react';
import SkylineIllustration from '../../components/SkylineIllustration';
import { FEATURE_PAGES, SITE, breadcrumbs } from '../../seo/site';

const SignIn = ({ className = '' }) => (
  <Link to="/login" className={`inline-flex items-center justify-center whitespace-nowrap rounded-lg bg-navy-800 hover:bg-navy-700 text-white text-sm font-semibold transition-colors ${className}`}>
    Sign in
  </Link>
);

const Breadcrumbs = ({ page }) => {
  const trail = breadcrumbs(page);
  if (trail.length < 2) return null;
  return (
    <nav aria-label="Breadcrumb" className="mb-6">
      <ol className="flex flex-wrap items-center gap-1.5 text-sm text-slate-500">
        {trail.map((c, i) => (
          <li key={c.path} className="flex items-center gap-1.5">
            {i > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />}
            {i === trail.length - 1 ? <span aria-current="page" className="text-slate-800 font-medium">{c.name}</span> : <Link to={c.path} className="hover:text-navy-800 hover:underline">{c.name}</Link>}
          </li>
        ))}
      </ol>
    </nav>
  );
};

const FeatureLinks = ({ pages, heading }) => (
  <section className="py-10 border-t border-slate-200">
    <h2 className="text-xl sm:text-2xl font-semibold text-navy-800">{heading}</h2>
    <ul className="mt-5 grid gap-x-10 sm:grid-cols-2">
      {pages.map((p) => (
        <li key={p.path} className="border-b border-slate-200">
          <Link to={p.path} className="group flex items-start justify-between gap-4 py-4">
            <span>
              <span className="block font-semibold text-slate-900 group-hover:text-teal-700">{p.h1}</span>
              <span className="mt-1 block text-sm leading-relaxed text-slate-600">{p.description}</span>
            </span>
            <ArrowRight className="mt-1 w-4 h-4 shrink-0 text-slate-400 group-hover:text-teal-700" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  </section>
);

const Section = ({ section: s }) => (
  <section className="py-10 border-t border-slate-200 grid gap-4 md:grid-cols-[16rem_1fr] md:gap-10">
    <h2 className="text-xl font-semibold text-navy-800">{s.heading}</h2>
    <div className="min-w-0 space-y-4 text-slate-600 leading-relaxed">
      {s.body.map((t) => <p key={t}>{t}</p>)}
      {s.points?.length > 0 && (
        <ul className="space-y-2.5">
          {s.points.map((t) => (
            <li key={t} className="flex gap-2.5"><Check className="mt-1 w-4 h-4 shrink-0 text-teal-600" aria-hidden="true" /><span>{t}</span></li>
          ))}
        </ul>
      )}
      {s.table && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr>{s.table.head.map((h) => <th key={h} scope="col" className="py-2 pr-4 font-semibold text-slate-900 border-b border-slate-300">{h}</th>)}</tr></thead>
            <tbody>{s.table.rows.map((r) => <tr key={r[0]}>{r.map((c) => <td key={c} className="py-2.5 pr-4 align-top border-b border-slate-200">{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  </section>
);

/** One public page. All the words come from seo/site.js. */
export default function PublicPage({ page }) {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  const isHome = page.path === '/';
  const others = FEATURE_PAGES.filter((p) => p.path !== page.path);
  return (
    <div className="min-h-dvh flex flex-col bg-white text-slate-900">
      <header className="border-b border-slate-200 pt-[env(safe-area-inset-top)]">
        <div className="max-w-5xl mx-auto h-16 px-5 sm:px-8 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-navy-800">
            <img src="/favicon.svg" alt="" width="36" height="36" className="w-9 h-9 rounded-xl" />
            {SITE.name}
          </Link>
          <nav aria-label="Main" className="flex items-center gap-4 sm:gap-7 text-sm font-medium text-slate-600">
            <Link to="/features" className="hover:text-navy-800">Features</Link>
            <Link to="/faq" className="hidden sm:inline hover:text-navy-800">Questions</Link>
            <SignIn className="h-10 px-4" />
          </nav>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-5 sm:px-8">
        <div className={isHome ? 'pt-12 sm:pt-20 pb-6' : 'pt-8 pb-10'}>
          <Breadcrumbs page={page} />
          <h1 className={`max-w-3xl text-balance font-bold tracking-tight text-navy-800 ${isHome ? 'text-3xl sm:text-5xl' : 'text-3xl sm:text-4xl'}`}>{page.h1}</h1>
          <p className="mt-4 max-w-2xl text-base sm:text-lg leading-relaxed text-slate-600">{page.intro}</p>
          {isHome && (
            <div className="mt-7 flex flex-wrap items-center gap-5">
              <SignIn className="h-12 px-7" />
              <Link to="/features" className="text-sm font-semibold text-teal-700 hover:underline">See all features</Link>
            </div>
          )}
        </div>
        {isHome && <SkylineIllustration className="w-full h-[120px] sm:h-[200px] pointer-events-none" />}

        {page.listFeatures && <FeatureLinks pages={FEATURE_PAGES} heading="Choose a topic" />}
        {page.sections.map((s) => <Section key={s.heading} section={s} />)}

        {page.faqs.length > 0 && (
          <section className="py-10 border-t border-slate-200">
            {page.path !== '/faq' && <h2 className="text-xl sm:text-2xl font-semibold text-navy-800">Common questions</h2>}
            <dl className="mt-5 max-w-3xl space-y-6">
              {page.faqs.map((f) => (
                <div key={f.q}>
                  <dt className="font-semibold text-slate-900">{f.q}</dt>
                  <dd className="mt-1.5 leading-relaxed text-slate-600">{f.a}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        {!page.listFeatures && <FeatureLinks pages={others} heading={page.path.startsWith('/features/') ? 'More features' : 'Features'} />}
      </main>

      <footer className="mt-8 border-t border-slate-200 bg-[#f5f7fc]">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 py-8 text-sm text-slate-600 space-y-3">
          <p className="flex flex-wrap gap-x-5 gap-y-2">
            <Link to="/" className="hover:underline">Home</Link>
            <Link to="/features" className="hover:underline">Features</Link>
            <Link to="/faq" className="hover:underline">Questions</Link>
            {SITE.contactEmail && <a href={`mailto:${SITE.contactEmail}`} className="hover:underline">{SITE.contactEmail}</a>}
            {SITE.contactPhone && <a href={`tel:${SITE.contactPhone.replace(/\s/g, '')}`} className="hover:underline">{SITE.contactPhone}</a>}
          </p>
          <p>HoldOnn is independent software and is not affiliated with the Reserve Bank of India.</p>
        </div>
      </footer>
    </div>
  );
}

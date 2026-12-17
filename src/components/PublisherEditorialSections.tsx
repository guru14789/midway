import React from 'react';
import { ArrowRight, BookOpen } from 'lucide-react';
import {
  FAQ_ITEMS,
  MEETUP_GUIDES,
  METHODOLOGY_PILLARS,
} from '../data/editorialContent';

interface PublisherEditorialSectionsProps {
  onNavigate: (path: string) => void;
}

export const PublisherEditorialSections: React.FC<PublisherEditorialSectionsProps> = ({
  onNavigate,
}) => {
  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <div className="space-y-20 pt-8 border-t border-slate-200/80">
      {/* Section 1: Methodology & Real-World Travel Fairness */}
      <section aria-labelledby="how-midway-works" className="space-y-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          <div className="lg:col-span-5">
            <p className="text-xs font-medium text-indigo-700">How Midway works</p>
            <h2
              id="how-midway-works"
              className="mt-2 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-950 text-balance"
            >
              Why real commute time beats a pin in the middle of the map
            </h2>
            <p className="mt-4 text-sm sm:text-[15px] text-slate-600 leading-relaxed">
              Most midpoint calculators simply average two latitudes and longitudes. In real cities,
              expressways, one-way grids, rivers, and transit corridors mean equal kilometers almost
              never produce equal travel times. Midway evaluates reachable neighborhood hubs using
              live routing so everyone spends roughly the same time getting there.
            </p>
          </div>

          <div className="lg:col-span-7 divide-y divide-slate-200/80 border-t border-b border-slate-200/80">
            {METHODOLOGY_PILLARS.map((pillar) => (
              <div key={pillar.number} className="py-6 first:pt-5 last:pb-5 grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-6">
                <div className="sm:col-span-2 font-mono text-xs font-medium text-slate-500 tabular-nums pt-0.5">
                  {pillar.number}.
                </div>
                <div className="sm:col-span-10">
                  <h3 className="font-display text-base font-semibold text-slate-950">
                    {pillar.title}
                  </h3>
                  <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{pillar.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Concrete Comparison Table: Geographic Center vs. Midway Smart Hub */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-8">
          <div className="max-w-2xl">
            <h3 className="font-display text-lg font-semibold text-slate-950">
              Example: Comparing a raw geographic center against a travel-time hub
            </h3>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              Consider three friends meeting after work from three different districts—two driving
              and one taking public transit. Shifting the target just 2 km toward a central
              interchange dramatically improves commute balance.
            </p>
          </div>

          <div className="mt-6 overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-3 pr-4">Meeting Option</th>
                  <th className="py-3 px-4">Person 1 (Car)</th>
                  <th className="py-3 px-4">Person 2 (Car)</th>
                  <th className="py-3 px-4">Person 3 (Transit)</th>
                  <th className="py-3 pl-4">Largest Gap</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                <tr>
                  <td className="py-3.5 pr-4 font-medium text-slate-900">
                    Straight-line geographic center
                  </td>
                  <td className="py-3.5 px-4 font-mono tabular-nums">14 min</td>
                  <td className="py-3.5 px-4 font-mono tabular-nums">23 min</td>
                  <td className="py-3.5 px-4 font-mono tabular-nums">49 min</td>
                  <td className="py-3.5 pl-4 font-mono tabular-nums text-rose-700">35 min gap</td>
                </tr>
                <tr>
                  <td className="py-3.5 pr-4 font-medium text-slate-950">
                    Midway transit-balanced hub
                  </td>
                  <td className="py-3.5 px-4 font-mono tabular-nums">22 min</td>
                  <td className="py-3.5 px-4 font-mono tabular-nums">24 min</td>
                  <td className="py-3.5 px-4 font-mono tabular-nums">26 min</td>
                  <td className="py-3.5 pl-4 font-mono tabular-nums text-emerald-700 font-medium">
                    4 min gap
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Section 2: Original Meetup Planning Guides */}
      <section id="guides" aria-labelledby="meetup-guides-heading" className="scroll-mt-24 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-indigo-700">Meetup planning guides</p>
            <h2
              id="meetup-guides-heading"
              className="mt-2 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-950 text-balance"
            >
              Practical playbooks for stress-free group catch-ups
            </h2>
            <p className="mt-2 text-sm sm:text-[15px] text-slate-600 leading-relaxed">
              Original tips on balancing mixed commutes, picking reliable meeting districts, and
              choosing venues that fit your group’s pace and budget.
            </p>
          </div>
          <a
            href="/guides"
            onClick={(e) => handleLinkClick(e, '/guides')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-700 hover:text-indigo-900 transition-colors whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-4 h-4" />
            All guides
            <ArrowRight className="w-4 h-4" />
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {MEETUP_GUIDES.map((guide) => (
            <article
              key={guide.slug}
              className="bg-white border border-slate-200/90 rounded-2xl p-6 flex flex-col justify-between hover:border-slate-300 transition-colors"
            >
              <div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                  <span className="font-medium text-slate-700">{guide.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{guide.readTime}</span>
                  <span aria-hidden="true">·</span>
                  <span>Updated {guide.updatedDate}</span>
                </div>
                <h3 className="mt-3 font-display text-lg font-semibold text-slate-950 leading-snug">
                  <a
                    href={`/guides/${guide.slug}`}
                    onClick={(e) => handleLinkClick(e, `/guides/${guide.slug}`)}
                    className="hover:text-indigo-700 transition-colors"
                  >
                    {guide.title}
                  </a>
                </h3>
                <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">{guide.summary}</p>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-100">
                <a
                  href={`/guides/${guide.slug}`}
                  onClick={(e) => handleLinkClick(e, `/guides/${guide.slug}`)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 hover:text-indigo-700 transition-colors"
                >
                  Read full guide
                  <ArrowRight className="w-3.5 h-3.5" />
                </a>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Section 3: Frequently Asked Questions (All answers crawlable in DOM) */}
      <section id="faq" aria-labelledby="faq-heading" className="scroll-mt-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          <div className="lg:col-span-4">
            <p className="text-xs font-medium text-indigo-700">Common questions</p>
            <h2
              id="faq-heading"
              className="mt-2 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-950 text-balance"
            >
              Frequently asked questions
            </h2>
            <p className="mt-3 text-sm text-slate-600 leading-relaxed">
              Everything you need to know about travel-time calculations, privacy, GPS permissions,
              and sharing plans with your friends.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-4 text-xs font-medium">
              <a
                href="/about"
                onClick={(e) => handleLinkClick(e, '/about')}
                className="text-indigo-700 hover:text-indigo-900 transition-colors"
              >
                About Midway
              </a>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <a
                href="/privacy-policy"
                onClick={(e) => handleLinkClick(e, '/privacy-policy')}
                className="text-slate-600 hover:text-slate-950 transition-colors"
              >
                Privacy Policy
              </a>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <a
                href="/contact"
                onClick={(e) => handleLinkClick(e, '/contact')}
                className="text-slate-600 hover:text-slate-950 transition-colors"
              >
                Contact us
              </a>
            </div>
          </div>

          <dl className="lg:col-span-8 divide-y divide-slate-200/80 border-t border-b border-slate-200/80">
            {FAQ_ITEMS.map((item) => (
              <div key={item.question} className="py-5">
                <dt className="font-display text-base font-semibold text-slate-950">
                  {item.question}
                </dt>
                <dd className="mt-2 text-sm text-slate-600 leading-relaxed max-w-3xl">
                  {item.answer}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </div>
  );
};

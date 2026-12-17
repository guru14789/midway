import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Mail } from 'lucide-react';
import {
  MEETUP_GUIDES,
  METHODOLOGY_PILLARS,
  type MeetupGuideArticle,
} from '../data/editorialContent';
import { GoogleAdBanner } from './GoogleAdBanner';

export type PublisherRoute =
  | { view: 'home' }
  | { view: 'guides' }
  | { view: 'guide'; slug: string }
  | { view: 'about' }
  | { view: 'privacy' }
  | { view: 'terms' }
  | { view: 'contact' };

export function parsePublisherRoute(pathname: string): PublisherRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/guides') return { view: 'guides' };
  if (clean.startsWith('/guides/')) {
    const slug = clean.slice('/guides/'.length);
    if (MEETUP_GUIDES.some((g) => g.slug === slug)) {
      return { view: 'guide', slug };
    }
    return { view: 'guides' };
  }
  if (clean === '/about') return { view: 'about' };
  if (clean === '/privacy-policy' || clean === '/privacy') return { view: 'privacy' };
  if (clean === '/terms' || clean === '/terms-of-service') return { view: 'terms' };
  if (clean === '/contact') return { view: 'contact' };
  return { view: 'home' };
}

interface NavProp {
  onNavigate: (path: string) => void;
}

function BackToPlannerLink({ onNavigate }: NavProp) {
  return (
    <a
      href="/"
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        onNavigate('/');
      }}
      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-950 transition-colors"
    >
      <ArrowLeft className="w-3.5 h-3.5" />
      Back to Midway Planner
    </a>
  );
}

export const GuidesIndexPage: React.FC<NavProp> = ({ onNavigate }) => {
  const go = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <article className="max-w-4xl mx-auto space-y-12">
      <div className="space-y-4">
        <BackToPlannerLink onNavigate={onNavigate} />
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-950 text-balance">
          Meetup Planning &amp; Travel Fairness Guides
        </h1>
        <p className="text-base text-slate-600 leading-relaxed max-w-2xl">
          Practical guides written by the Midway team on choosing fair meeting hubs, balancing mixed
          car and public transport commutes, and finding great venues for groups of two to six.
        </p>
      </div>

      <div className="divide-y divide-slate-200/80 border-t border-b border-slate-200/80">
        {MEETUP_GUIDES.map((guide) => (
          <section key={guide.slug} className="py-8 space-y-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <span className="font-medium text-indigo-700">{guide.category}</span>
              <span aria-hidden="true">·</span>
              <span>{guide.readTime}</span>
              <span aria-hidden="true">·</span>
              <span>Updated {guide.updatedDate}</span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-slate-950 leading-snug">
              <a
                href={`/guides/${guide.slug}`}
                onClick={(e) => go(e, `/guides/${guide.slug}`)}
                className="hover:text-indigo-700 transition-colors"
              >
                {guide.title}
              </a>
            </h2>
            <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed max-w-3xl">
              {guide.summary}
            </p>
            <ul className="pt-1 space-y-1.5 text-sm text-slate-700 list-disc pl-5">
              {guide.takeaways.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
            <div className="pt-2">
              <a
                href={`/guides/${guide.slug}`}
                onClick={(e) => go(e, `/guides/${guide.slug}`)}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-700 hover:text-indigo-900 transition-colors"
              >
                Read complete guide
                <ArrowRight className="w-4 h-4" />
              </a>
            </div>
          </section>
        ))}
      </div>

      {/* Single non-intrusive ad well below rich editorial content */}
      <GoogleAdBanner />
    </article>
  );
};

export const GuideArticlePage: React.FC<{ slug: string; onNavigate: (path: string) => void }> = ({
  slug,
  onNavigate,
}) => {
  const article: MeetupGuideArticle =
    MEETUP_GUIDES.find((g) => g.slug === slug) || MEETUP_GUIDES[0];
  const related = MEETUP_GUIDES.filter((g) => g.slug !== article.slug);

  const go = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <article className="max-w-3xl mx-auto space-y-10">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
          <a
            href="/guides"
            onClick={(e) => go(e, '/guides')}
            className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-slate-950 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All guides
          </a>
          <span aria-hidden="true">·</span>
          <span className="font-medium text-indigo-700">{article.category}</span>
          <span aria-hidden="true">·</span>
          <span>{article.readTime}</span>
          <span aria-hidden="true">·</span>
          <span>Updated {article.updatedDate}</span>
        </div>

        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-950 leading-[1.12] text-balance">
          {article.title}
        </h1>
        <p className="text-base sm:text-lg text-slate-600 leading-relaxed">{article.summary}</p>
      </div>

      <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-3">
        <h2 className="font-display text-sm font-semibold text-slate-950">Key takeaways</h2>
        <ul className="space-y-2 text-sm text-slate-700 list-disc pl-5 leading-relaxed">
          {article.takeaways.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </div>

      <div className="space-y-8">
        {article.sections.map((sec) => (
          <section key={sec.heading} className="space-y-3.5">
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-slate-950 tracking-tight">
              {sec.heading}
            </h2>
            {sec.paragraphs.map((p) => (
              <p key={p} className="text-[15px] sm:text-base text-slate-700 leading-[1.75]">
                {p}
              </p>
            ))}
            {sec.bullets && (
              <ul className="space-y-2 text-[15px] text-slate-700 list-disc pl-5 leading-relaxed pt-1">
                {sec.bullets.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      {/* Actionable Planner CTA */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-950">
            Put this guide into practice
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Enter 2 to 6 starting locations in Midway to compare travel times and find top-rated
            nearby venues in seconds.
          </p>
        </div>
        <a
          href="/"
          onClick={(e) => go(e, '/')}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0"
        >
          Open Midpoint Planner
          <ArrowRight className="w-4 h-4" />
        </a>
      </div>

      {/* Related Guides */}
      <section className="pt-6 border-t border-slate-200/80 space-y-4">
        <h2 className="font-display text-lg font-semibold text-slate-950">More meetup guides</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {related.map((rel) => (
            <a
              key={rel.slug}
              href={`/guides/${rel.slug}`}
              onClick={(e) => go(e, `/guides/${rel.slug}`)}
              className="block bg-white border border-slate-200/90 rounded-xl p-5 hover:border-slate-300 transition-colors"
            >
              <div className="text-xs text-slate-500">
                {rel.category} · {rel.readTime}
              </div>
              <div className="mt-1.5 font-display text-base font-semibold text-slate-950 leading-snug">
                {rel.title}
              </div>
            </a>
          ))}
        </div>
      </section>

      {/* Single below-article ad slot after full long-form publisher content */}
      <GoogleAdBanner />
    </article>
  );
};

export const AboutPage: React.FC<NavProp> = ({ onNavigate }) => {
  const go = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <article className="max-w-3xl mx-auto space-y-10">
      <div className="space-y-4">
        <BackToPlannerLink onNavigate={onNavigate} />
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-950">
          About Midway
        </h1>
        <p className="text-base sm:text-lg text-slate-600 leading-relaxed">
          Midway is a free travel-time midpoint planner and local venue guide created by Sreekumar
          under Intelheavn to help friends, families, and colleagues meet fairly across busy cities.
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold text-slate-950">Why we built Midway</h2>
        <p className="text-[15px] text-slate-700 leading-[1.75]">
          Deciding where to meet in a sprawling metro area is surprisingly tedious. One person
          always ends up commuting across town while everyone else travels ten minutes, or the group
          spends half an hour debating neighborhoods in a chat thread. Midway replaces guesswork
          with transparent route comparisons—showing real estimated travel times for every person
          across car, public transport, walking, cycling, and two-wheeler commutes.
        </p>
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-slate-950">
          How our fairness engine works
        </h2>
        <div className="divide-y divide-slate-200/80 border-t border-b border-slate-200/80">
          {METHODOLOGY_PILLARS.map((pillar) => (
            <div key={pillar.number} className="py-5">
              <h3 className="font-display text-base font-semibold text-slate-950">
                {pillar.number}. {pillar.title}
              </h3>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{pillar.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold text-slate-950">
          Data sources &amp; reliability
        </h2>
        <p className="text-[15px] text-slate-700 leading-[1.75]">
          Midway combines Google Maps Platform services (Maps, Places, Geocoding, and Routes) with
          open geographic infrastructure from OpenStreetMap, Photon, Nominatim, OSRM, and Overpass.
          When high traffic occurs or daily limits are reached, our automatic fallback keeps route
          planning and venue discovery working smoothly at zero cost to visitors.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold text-slate-950">
          Publisher &amp; contact details
        </h2>
        <p className="text-[15px] text-slate-700 leading-[1.75]">
          Midway is published and maintained by Intelheavn (Founder: Sreekumar). Questions, bug
          reports, or venue feedback are welcome anytime via our{' '}
          <a
            href="/contact"
            onClick={(e) => go(e, '/contact')}
            className="text-indigo-700 underline hover:text-indigo-900"
          >
            Contact page
          </a>
          . You can also review our{' '}
          <a
            href="/privacy-policy"
            onClick={(e) => go(e, '/privacy-policy')}
            className="text-indigo-700 underline hover:text-indigo-900"
          >
            Privacy Policy
          </a>{' '}
          and{' '}
          <a
            href="/terms"
            onClick={(e) => go(e, '/terms')}
            className="text-indigo-700 underline hover:text-indigo-900"
          >
            Terms of Service
          </a>
          .
        </p>
      </section>
    </article>
  );
};

export const PrivacyPolicyPage: React.FC<NavProp> = ({ onNavigate }) => {
  const go = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <article className="max-w-3xl mx-auto space-y-8">
      <div className="space-y-3">
        <BackToPlannerLink onNavigate={onNavigate} />
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-950">
          Privacy Policy
        </h1>
        <p className="text-xs text-slate-500">
          Effective date: December 2026 · Publisher: Intelheavn (Midway – Meet in the Middle)
        </p>
        <p className="text-[15px] text-slate-700 leading-[1.75]">
          Your privacy matters to us. This Privacy Policy explains what information Midway collects,
          how location inputs and optional account data are handled, and how third-party services
          such as Google AdSense, Google Maps Platform, and Firebase operate on this website.
        </p>
      </div>

      <section className="space-y-2.5">
        <h2 className="font-display text-xl font-semibold text-slate-950">
          1. Information you enter into the planner
        </h2>
        <p className="text-[15px] text-slate-700 leading-[1.75]">
          When you search for a midpoint, Midway sends the starting addresses or coordinates you
          type to our routing and place-discovery APIs strictly to calculate fair travel times and
          nearby venues. If you use Midway without signing in, your planner inputs are kept only in
          your browser session and any saved favorites remain in your browser’s local storage.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="font-display text-xl font-semibold text-slate-950">
          2. Opt-in browser geolocation (GPS) data
        </h2>
        <p className="text-[15px] text-slate-700 leading-[1.75]">
          Midway only requests access to your device’s precise geographic location when you
          explicitly click the &ldquo;Use current location&rdquo; icon and grant permission in your
          browser’s native prompt. That coordinate is transmitted over HTTPS solely to populate your
          starting point and calculate travel routes. We do not collect background location data, we
          do not track your movements over time, and we never pass your precise GPS coordinates to
          advertising networks for ad personalization.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="font-display text-xl font-semibold text-slate-950">
          3. Google AdSense, cookies, web beacons, and advertising partners
        </h2>
        <p className="text-[15px] text-slate-700 leading-[1.75]">
          Midway displays advertisements served by Google AdSense to keep the service free. Third
          parties, including Google, may place and read cookies on your browser, or use web beacons,
          IP addresses, or similar identifiers to collect information as a result of ad serving on
          our website. Google’s use of advertising cookies enables it and its partners to serve ads
          based on your visit to Midway and/or other sites on the Internet.
        </p>
        <ul className="space-y-2 text-[15px] text-slate-700 list-disc pl-5 leading-relaxed">
          <li>
            Learn more about how Google collects and processes data:{' '}
            <a
              href="https://policies.google.com/technologies/partner-sites"
              target="_blank"
              rel="noopener noreferrer"
              className="text-indigo-700 underline hover:text-indigo-900"
            >
              How Google uses data when you use our partners’ sites or apps
            </a>
            .
          </li>
          <li>
            You may opt out of personalized advertising anytime by visiting{' '}
            <a
              href="https://adssettings.google.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-indigo-700 underline hover:text-indigo-900"
            >
              Google Ads Settings
            </a>{' '}
            or the Digital Advertising Alliance opt-out page at{' '}
            <a
              href="https://www.aboutads.info/choices/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-indigo-700 underline hover:text-indigo-900"
            >
              aboutads.info/choices
            </a>
            .
          </li>
        </ul>
      </section>

      <section className="space-y-2.5">
        <h2 className="font-display text-xl font-semibold text-slate-950">
          4. Optional Google Sign-In &amp; Cloud Sync (Firebase)
        </h2>
        <p className="text-[15px] text-slate-700 leading-[1.75]">
          Signing in with Google is optional. If you sign in, we use Firebase Authentication and
          Cloud Firestore to store your saved favorite places and meetup search history tied to your
          account ID so you can access them across devices. You can delete individual saved places
          or meetup history entries directly inside the Saved &amp; History drawer at any time, or
          contact us to request full account data deletion.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="font-display text-xl font-semibold text-slate-950">
          5. Mapping &amp; third-party service providers
        </h2>
        <p className="text-[15px] text-slate-700 leading-[1.75]">
          Midway integrates Google Maps Platform (subject to the{' '}
          <a
            href="https://policies.google.com/privacy?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
            target="_blank"
            rel="noopener noreferrer"
            className="text-indigo-700 underline hover:text-indigo-900"
          >
            Google Privacy Policy
          </a>
          ) and OpenStreetMap-based fallback services (Photon, Nominatim, OSRM, Overpass, and CARTO
          map tiles) to render maps, search addresses, and compute routes.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="font-display text-xl font-semibold text-slate-950">
          6. Children’s privacy
        </h2>
        <p className="text-[15px] text-slate-700 leading-[1.75]">
          Midway is a general-audience travel planning website and is not directed to children under
          the age of 13. We do not knowingly collect personal information from children under 13.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="font-display text-xl font-semibold text-slate-950">7. Contact us</h2>
        <p className="text-[15px] text-slate-700 leading-[1.75]">
          If you have any questions about this Privacy Policy or would like to request deletion of
          your saved data, please reach out through our{' '}
          <a
            href="/contact"
            onClick={(e) => go(e, '/contact')}
            className="text-indigo-700 underline hover:text-indigo-900"
          >
            Contact page
          </a>
          .
        </p>
      </section>
    </article>
  );
};

export const TermsPage: React.FC<NavProp> = ({ onNavigate }) => {
  const go = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <article className="max-w-3xl mx-auto space-y-8">
      <div className="space-y-3">
        <BackToPlannerLink onNavigate={onNavigate} />
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-950">
          Terms of Service
        </h1>
        <p className="text-xs text-slate-500">
          Effective date: December 2026 · Publisher: Intelheavn (Midway – Meet in the Middle)
        </p>
        <p className="text-[15px] text-slate-700 leading-[1.75]">
          By accessing or using Midway (midway-theta.vercel.app), you agree to the following Terms
          of Service. Please read them carefully before planning or sharing meetups.
        </p>
      </div>

      <section className="space-y-2.5">
        <h2 className="font-display text-xl font-semibold text-slate-950">
          1. Use of the service
        </h2>
        <p className="text-[15px] text-slate-700 leading-[1.75]">
          Midway is provided free of charge for personal and non-commercial group meetup planning.
          You agree not to scrape, abuse automated API endpoints, disrupt service availability, or
          use Midway for unlawful tracking or harassment.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="font-display text-xl font-semibold text-slate-950">
          2. Travel times &amp; venue information disclaimer
        </h2>
        <p className="text-[15px] text-slate-700 leading-[1.75]">
          Route durations, distances, venue ratings, prices, and opening hours are informational
          estimates sourced from Google Maps Platform and OpenStreetMap data providers. Real-world
          traffic, weather, transit schedules, and business hours can change without notice. Always
          follow local traffic laws and verify venue availability before traveling.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="font-display text-xl font-semibold text-slate-950">
          3. Third-party services &amp; map terms
        </h2>
        <p className="text-[15px] text-slate-700 leading-[1.75]">
          Use of embedded Google Maps features is also governed by the{' '}
          <a
            href="https://maps.google.com/help/terms_maps/?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
            target="_blank"
            rel="noopener noreferrer"
            className="text-indigo-700 underline hover:text-indigo-900"
          >
            Google Maps / Google Earth Additional Terms of Service
          </a>
          . OpenStreetMap fallback map data is © OpenStreetMap contributors under the Open Database
          License (ODbL).
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="font-display text-xl font-semibold text-slate-950">
          4. Intellectual property &amp; editorial content
        </h2>
        <p className="text-[15px] text-slate-700 leading-[1.75]">
          All original editorial guides, interface design, and brand elements on Midway belong to
          Intelheavn. You may share links to Midway pages and generated meetup plans freely, but you
          may not republish our original articles in bulk without permission.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="font-display text-xl font-semibold text-slate-950">
          5. Changes &amp; contact
        </h2>
        <p className="text-[15px] text-slate-700 leading-[1.75]">
          We may update these Terms as Midway evolves. Questions regarding these Terms can be sent
          via our{' '}
          <a
            href="/contact"
            onClick={(e) => go(e, '/contact')}
            className="text-indigo-700 underline hover:text-indigo-900"
          >
            Contact page
          </a>
          .
        </p>
      </section>
    </article>
  );
};

export const ContactPage: React.FC<NavProp> = ({ onNavigate }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState('General feedback');
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedMessage = message.trim();

    if (!trimmedName || !trimmedEmail || !trimmedMessage) {
      setFormError('Please fill in your name, email address, and message.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (trimmedMessage.length < 10) {
      setFormError('Please provide a little more detail (at least 10 characters).');
      return;
    }

    setFormError(null);
    setSubmitted(true);
  };

  const mailtoHref = `mailto:contact@intelheavn.com?subject=${encodeURIComponent(
    `[Midway] ${topic} from ${name.trim() || 'Visitor'}`
  )}&body=${encodeURIComponent(
    `Name: ${name.trim()}\nEmail: ${email.trim()}\n\n${message.trim()}`
  )}`;

  return (
    <article className="max-w-3xl mx-auto space-y-10">
      <div className="space-y-3">
        <BackToPlannerLink onNavigate={onNavigate} />
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-950">
          Contact Midway
        </h1>
        <p className="text-base text-slate-600 leading-relaxed">
          Have a feature suggestion, privacy request, or bug report? Reach out to the Midway team at
          Intelheavn and we will get back to you promptly.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
        <div className="md:col-span-5 space-y-5 bg-white border border-slate-200/90 rounded-2xl p-6">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-950">Publisher details</h2>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              Midway – Meet in the Middle is built and operated by Intelheavn (Creator: Sreekumar).
            </p>
          </div>
          <div className="pt-4 border-t border-slate-100 space-y-2 text-sm">
            <div className="text-xs font-medium text-slate-500">Direct support email</div>
            <a
              href="mailto:contact@intelheavn.com"
              className="inline-flex items-center gap-2 font-medium text-indigo-700 hover:text-indigo-900 transition-colors"
            >
              <Mail className="w-4 h-4 shrink-0" />
              contact@intelheavn.com
            </a>
          </div>
          <div className="pt-4 border-t border-slate-100 text-xs text-slate-500 leading-relaxed">
            Typical response time: within 2 business days for support, venue corrections, and
            privacy/data deletion requests.
          </div>
        </div>

        <div className="md:col-span-7 bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-8">
          {submitted ? (
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 text-emerald-700 text-sm font-semibold">
                <CheckCircle2 className="w-5 h-5" />
                Message prepared
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                Thank you, {name.trim()}. Click below to open your email app with your message
                pre-filled, or send another note.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <a
                  href={mailtoHref}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 transition-colors"
                >
                  <Mail className="w-4 h-4" />
                  Send via email app
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setSubmitted(false);
                    setMessage('');
                  }}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  Write another message
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <label htmlFor="contact-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Your name
                </label>
                <input
                  id="contact-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-950 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="contact-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Email address
                </label>
                <input
                  id="contact-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-950 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="contact-topic" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Topic
                </label>
                <select
                  id="contact-topic"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-950 focus:border-indigo-600 focus:outline-none"
                >
                  <option value="General feedback">General feedback</option>
                  <option value="Bug report">Bug report</option>
                  <option value="Privacy or data request">Privacy or data request</option>
                  <option value="Partnership or press">Partnership or press</option>
                </select>
              </div>

              <div>
                <label htmlFor="contact-message" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Message
                </label>
                <textarea
                  id="contact-message"
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Tell us how we can help..."
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-950 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none resize-y"
                />
              </div>

              {formError && (
                <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                className="w-full py-3 px-5 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 transition-colors"
              >
                Continue to send message
              </button>
            </form>
          )}
        </div>
      </div>
    </article>
  );
};

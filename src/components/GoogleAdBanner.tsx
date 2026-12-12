import React, { useEffect, useRef, useState } from 'react';
import type { PlaceCategory } from '../types';

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>>;
  }
}

const CLIENT_ID_RE = /^ca-pub-\d{10,20}$/;
const SLOT_ID_RE = /^\d{6,20}$/;

const ADSENSE_CLIENT_ID = (
  import.meta.env.VITE_ADSENSE_CLIENT_ID || 'ca-pub-1495549365473325'
).trim();
const DEFAULT_FOOTER_SLOT = (
  import.meta.env.VITE_ADSENSE_SLOT_FOOTER || '3835806096'
).trim();
const DEFAULT_EXPLORE_SLOT = (
  import.meta.env.VITE_ADSENSE_SLOT_EXPLORE || '8347390037'
).trim();

const CATEGORY_AD_SLOTS: Record<PlaceCategory, string> = {
  all: DEFAULT_EXPLORE_SLOT,
  food: (import.meta.env.VITE_ADSENSE_SLOT_FOOD || '').trim() || DEFAULT_EXPLORE_SLOT,
  entertainment:
    (import.meta.env.VITE_ADSENSE_SLOT_ENTERTAINMENT || '').trim() || DEFAULT_EXPLORE_SLOT,
  hangout: (import.meta.env.VITE_ADSENSE_SLOT_HANGOUT || '').trim() || DEFAULT_EXPLORE_SLOT,
  activities:
    (import.meta.env.VITE_ADSENSE_SLOT_ACTIVITIES || '').trim() || DEFAULT_EXPLORE_SLOT,
};

const CATEGORY_AD_LABELS: Record<PlaceCategory, string> = {
  all: 'Nearby Picks',
  food: 'Food & Drinks',
  entertainment: 'Games & Entertainment',
  hangout: 'Hangout Spots',
  activities: 'Activities',
};

function loadAdSenseScript(clientId: string): Promise<boolean> {
  if (typeof document === 'undefined') return Promise.resolve(false);

  const existing = document.querySelector<HTMLScriptElement>(
    'script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]'
  );
  if (existing) {
    return Promise.resolve(existing.dataset.loaded !== 'error');
  }

  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`;
    script.dataset.adsenseScript = 'true';
    script.onload = () => {
      script.dataset.loaded = 'ok';
      resolve(true);
    };
    script.onerror = () => {
      script.dataset.loaded = 'error';
      resolve(false);
    };
    document.head.appendChild(script);
  });
}

function useAdSenseSlot(slotId: string) {
  const containerRef = useRef<HTMLElement | null>(null);
  const insRef = useRef<HTMLModElement | null>(null);
  const pushedRef = useRef(false);
  const [inView, setInView] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const validClient = CLIENT_ID_RE.test(ADSENSE_CLIENT_ID);
  const validSlot = SLOT_ID_RE.test(slotId);
  const isSlotReady = validClient && validSlot;

  useEffect(() => {
    const target = containerRef.current;
    if (!target || inView) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          io.disconnect();
        }
      },
      { rootMargin: '250px 0px' }
    );
    io.observe(target);
    return () => io.disconnect();
  }, [inView]);

  useEffect(() => {
    pushedRef.current = false;
    setCollapsed(false);
    if (!validClient || !inView) return;
    let cancelled = false;
    let observer: MutationObserver | null = null;

    void loadAdSenseScript(ADSENSE_CLIENT_ID).then((loaded) => {
      if (cancelled) return;
      if (!loaded) {
        if (isSlotReady) setCollapsed(true);
        return;
      }

      if (!isSlotReady || pushedRef.current) return;
      const el = insRef.current;
      if (!el) return;

      observer = new MutationObserver(() => {
        if (el.getAttribute('data-ad-status') === 'unfilled') {
          setCollapsed(true);
        }
      });
      observer.observe(el, { attributes: true, attributeFilter: ['data-ad-status'] });

      try {
        pushedRef.current = true;
        window.adsbygoogle = window.adsbygoogle || [];
        window.adsbygoogle.push({});
      } catch {
        setCollapsed(true);
      }
    });

    return () => {
      cancelled = true;
      observer?.disconnect();
    };
  }, [validClient, isSlotReady, slotId, inView]);

  return { containerRef, insRef, isSlotReady, collapsed };
}

interface GoogleAdBannerProps {
  slotId?: string;
}

export const GoogleAdBanner: React.FC<GoogleAdBannerProps> = ({
  slotId = DEFAULT_FOOTER_SLOT,
}) => {
  const { containerRef, insRef, isSlotReady, collapsed } = useAdSenseSlot(slotId);

  if (collapsed) return null;

  return (
    <aside
      ref={containerRef}
      aria-label="Advertisement"
      className="w-full max-w-4xl mx-auto pt-4"
    >
      <div className="mb-1.5 px-0.5">
        <span className="text-[11px] font-medium text-slate-500">
          Advertisement
        </span>
      </div>

      {isSlotReady ? (
        <div className="w-full min-h-[90px] max-h-[120px] overflow-hidden rounded-xl border border-slate-200/75 bg-slate-50/40 flex items-center justify-center">
          <ins
            ref={insRef}
            className="adsbygoogle block w-full"
            data-ad-client={ADSENSE_CLIENT_ID}
            data-ad-slot={slotId}
            data-ad-format="auto"
            data-full-width-responsive="true"
          />
        </div>
      ) : (
        <div className="w-full min-h-[90px] rounded-xl border border-slate-200/80 bg-slate-50/50 px-6 py-4 flex items-center justify-center">
          <span className="text-xs text-slate-500">
            Sponsored placement · Google AdSense
          </span>
        </div>
      )}
    </aside>
  );
};

interface CategorySponsoredAdCardProps {
  category: PlaceCategory;
  areaName: string;
}

export const CategorySponsoredAdCard: React.FC<CategorySponsoredAdCardProps> = ({
  category,
  areaName,
}) => {
  const slotId = CATEGORY_AD_SLOTS[category];
  const categoryLabel = CATEGORY_AD_LABELS[category];
  const { containerRef, insRef, isSlotReady, collapsed } = useAdSenseSlot(slotId);

  if (collapsed) return null;

  return (
    <aside
      ref={containerRef}
      aria-label={`Sponsored ${categoryLabel} placement`}
      className="bg-slate-50/60 rounded-2xl border border-slate-200/80 overflow-hidden flex flex-col justify-between min-h-[320px]"
    >
      <div className="px-5 pt-4 pb-3 border-b border-slate-200/60 flex items-center justify-between gap-2 text-[11px] text-slate-500">
        <span className="font-medium text-slate-600">Sponsored</span>
        <span className="truncate">{categoryLabel}</span>
      </div>

      {isSlotReady ? (
        <div className="flex-1 p-4 flex items-center justify-center overflow-hidden">
          <ins
            ref={insRef}
            className="adsbygoogle block w-full"
            data-ad-client={ADSENSE_CLIENT_ID}
            data-ad-slot={slotId}
            data-ad-format="auto"
            data-full-width-responsive="true"
          />
        </div>
      ) : (
        <div className="flex-1 p-6 flex flex-col items-center justify-center text-center">
          <div className="text-xs font-medium text-slate-700">
            Featured {categoryLabel} Partner
          </div>
          <p className="mt-1.5 text-xs text-slate-500 max-w-[220px] leading-relaxed">
            Sponsored place slot for {categoryLabel.toLowerCase()} near {areaName} via Google AdSense.
          </p>
        </div>
      )}

      <div className="px-5 py-3 border-t border-slate-200/60 text-[11px] text-slate-500 flex items-center justify-between">
        <span>Paid placement</span>
        <span>Google Ads</span>
      </div>
    </aside>
  );
};

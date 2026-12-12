import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Check, ChevronLeft, ChevronRight, Scale, TrainFront } from 'lucide-react';
import { formatDistance, formatDuration } from '../services/mapsApi';
import type { CandidateArea } from '../types';
import { TRAVEL_MODE_LABELS } from '../types';

interface TravelComparisonSectionProps {
  candidates: CandidateArea[];
  activeAreaId: string;
  onSelectArea: (area: CandidateArea) => void;
}

export const TravelComparisonSection: React.FC<TravelComparisonSectionProps> = ({
  candidates,
  activeAreaId,
  onSelectArea,
}) => {
  const sliderRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = sliderRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateScrollState();
    const el = sliderRef.current;
    if (!el) return;

    const handleResize = () => updateScrollState();
    window.addEventListener('resize', handleResize);
    el.addEventListener('scroll', updateScrollState, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(updateScrollState);
      ro.observe(el);
    }

    return () => {
      window.removeEventListener('resize', handleResize);
      el.removeEventListener('scroll', updateScrollState);
      ro?.disconnect();
    };
  }, [candidates, updateScrollState]);

  if (candidates.length === 0) return null;

  const maxSingleDuration = Math.max(
    ...candidates.flatMap((c) =>
      c.participantMetrics.map((m) => m.durationSeconds ?? 0)
    ),
    60
  );

  const maxSingleDistance = Math.max(
    ...candidates.flatMap((c) =>
      c.participantMetrics.map((m) => m.distanceMeters ?? 0)
    ),
    100
  );

  const slideBy = (direction: 'prev' | 'next') => {
    const el = sliderRef.current;
    if (!el) return;
    const firstCard = el.querySelector<HTMLElement>('button');
    const step = firstCard ? firstCard.offsetWidth + 20 : 360;
    el.scrollBy({
      left: direction === 'next' ? step : -step,
      behavior: 'smooth',
    });
  };

  return (
    <section id="compare" className="scroll-mt-24">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-5">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            Compare travel convenience
          </h2>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            We rank practical meeting hubs by travel-time fairness, total commute, and nearby transit—not just a raw map center.
          </p>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
          <span className="text-xs text-slate-500 whitespace-nowrap">
            Select any area to update routes & places
          </span>
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => slideBy('prev')}
              disabled={!canScrollLeft}
              aria-label="Scroll travel areas left"
              className="w-8 h-8 rounded-full border border-slate-200 bg-white text-slate-700 flex items-center justify-center transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:opacity-35 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => slideBy('next')}
              disabled={!canScrollRight}
              aria-label="Scroll travel areas right"
              className="w-8 h-8 rounded-full border border-slate-200 bg-white text-slate-700 flex items-center justify-center transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:opacity-35 disabled:cursor-not-allowed"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <div
        ref={sliderRef}
        className="flex flex-nowrap gap-4 sm:gap-5 overflow-x-auto no-scrollbar snap-x snap-mandatory scroll-smooth py-1.5 px-1 -mx-1"
      >
        {candidates.map((area, idx) => {
          const isActive = area.id === activeAreaId;
          return (
            <motion.button
              key={area.id}
              type="button"
              onClick={() => onSelectArea(area)}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.32,
                delay: Math.min(idx * 0.055, 0.22),
                ease: [0.16, 1, 0.3, 1],
              }}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.99 }}
              className={`shrink-0 snap-start w-[85%] sm:w-[340px] lg:w-[365px] text-left rounded-2xl p-6 transition-colors border flex flex-col items-stretch justify-between ${
                isActive
                  ? 'bg-white border-indigo-600 ring-2 ring-indigo-600/15 shadow-sm'
                  : 'bg-white border-slate-200/80 hover:border-slate-300 hover:shadow-xs'
              }`}
            >
              <div className="w-full">
                {/* Header Line */}
                <div className="flex items-start justify-between gap-3 w-full">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className={area.isFairest ? 'font-semibold text-indigo-600' : ''}>
                        {area.isFairest ? 'Fairest Midpoint' : `Alternative ${idx}`}
                      </span>
                      {area.hasTransitHub && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-slate-600">
                            <TrainFront className="w-3.5 h-3.5 text-slate-500" />
                            Transit nearby
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-1 font-display text-lg font-semibold text-slate-900 truncate">
                      {area.name}
                    </h3>
                    {area.subtitle && (
                      <p className="text-xs text-slate-500 truncate mt-0.5">{area.subtitle}</p>
                    )}
                  </div>

                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                      isActive
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-400'
                    }`}
                    aria-hidden="true"
                  >
                    {isActive ? <Check className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                  </span>
                </div>

                {/* Participant Commute Bars */}
                <div className="mt-5 space-y-3.5 w-full">
                  {area.participantMetrics.map((m) => {
                    const pct =
                      m.durationSeconds !== null
                        ? Math.max(12, Math.min(100, Math.round((m.durationSeconds / maxSingleDuration) * 100)))
                        : m.distanceMeters !== null
                          ? Math.max(12, Math.min(100, Math.round((m.distanceMeters / maxSingleDistance) * 100)))
                          : 0;
                    const barColor = m.color || '#4F46E5';
                    return (
                      <div key={m.participantId} className="w-full">
                        <div className="flex items-baseline justify-between gap-2 text-xs w-full">
                          <span className="font-medium text-slate-700 truncate flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: barColor }}
                              aria-hidden="true"
                            />
                            <span className="truncate">{m.participantName}</span>
                            <span className="text-slate-500 font-normal shrink-0">
                              {TRAVEL_MODE_LABELS[m.travelMode]}
                            </span>
                          </span>
                          <span className="font-mono tabular-nums text-slate-900 font-medium whitespace-nowrap shrink-0">
                            {formatDuration(m.durationSeconds)}
                            {m.distanceMeters !== null && (
                              <span className="text-slate-500 font-normal ml-1">
                                ({formatDistance(m.distanceMeters)})
                              </span>
                            )}
                          </span>
                        </div>
                        <div
                          className="mt-2 h-2.5 w-full rounded-full bg-slate-200/85 overflow-hidden"
                          role="progressbar"
                          aria-valuenow={pct}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`${m.participantName} travel time`}
                        >
                          <motion.div
                            className="h-full w-full rounded-full origin-left"
                            initial={{ scaleX: 0 }}
                            animate={{ scaleX: pct / 100 }}
                            transition={{
                              duration: 0.55,
                              delay: Math.min(idx * 0.06, 0.2),
                              ease: [0.16, 1, 0.3, 1],
                            }}
                            style={{
                              backgroundColor: barColor,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Summary Strip */}
              <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between gap-3 text-xs w-full">
                <div>
                  <div className="text-slate-500">Total travel time</div>
                  <div className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900">
                    {formatDuration(area.totalDurationSeconds)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-slate-500 inline-flex items-center gap-1">
                    <Scale className="w-3.5 h-3.5 text-slate-400" />
                    Time difference
                  </div>
                  <div
                    className={`mt-0.5 font-mono tabular-nums font-semibold ${
                      area.maxDiffSeconds <= 420
                        ? 'text-emerald-700'
                        : area.maxDiffSeconds <= 900
                          ? 'text-amber-700'
                          : 'text-rose-700'
                    }`}
                  >
                    {area.maxDiffSeconds < 60
                      ? 'Under 1 min'
                      : `${formatDuration(area.maxDiffSeconds)} gap`}
                  </div>
                </div>
              </div>
            </motion.button>
          );
        })}
      </div>
    </section>
  );
};

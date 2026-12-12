import React from 'react';
import { ArrowRight, Check, Scale, TrainFront } from 'lucide-react';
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
  if (candidates.length === 0) return null;

  const maxSingleDuration = Math.max(
    ...candidates.flatMap((c) =>
      c.participantMetrics.map((m) => m.durationSeconds ?? 0)
    ),
    60
  );

  return (
    <section id="compare" className="scroll-mt-24">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            Compare travel convenience
          </h2>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            We rank practical meeting hubs by travel-time fairness, total commute, and nearby transit—not just a raw map center.
          </p>
        </div>
        <div className="text-xs text-slate-500 whitespace-nowrap shrink-0">
          Select any area to update routes & places
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {candidates.map((area, idx) => {
          const isActive = area.id === activeAreaId;
          return (
            <button
              key={area.id}
              type="button"
              onClick={() => onSelectArea(area)}
              className={`text-left rounded-2xl p-6 transition-all border flex flex-col justify-between ${
                isActive
                  ? 'bg-white border-indigo-600 ring-2 ring-indigo-600/15'
                  : 'bg-white border-slate-200/80 hover:border-slate-300'
              }`}
            >
              <div>
                {/* Header Line */}
                <div className="flex items-start justify-between gap-3">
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
                <div className="mt-5 space-y-3">
                  {area.participantMetrics.map((m) => {
                    const pct =
                      m.durationSeconds !== null
                        ? Math.max(8, Math.round((m.durationSeconds / maxSingleDuration) * 100))
                        : 0;
                    return (
                      <div key={m.participantId}>
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-medium text-slate-700 truncate">
                            {m.participantName}
                            <span className="text-slate-400 font-normal ml-1.5">
                              {TRAVEL_MODE_LABELS[m.travelMode]}
                            </span>
                          </span>
                          <span className="font-mono tabular-nums text-slate-900 font-medium whitespace-nowrap shrink-0">
                            {formatDuration(m.durationSeconds)}
                            {m.distanceMeters !== null && (
                              <span className="text-slate-400 font-normal ml-1">
                                ({formatDistance(m.distanceMeters)})
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: m.color,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Summary Strip */}
              <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between gap-3 text-xs">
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
            </button>
          );
        })}
      </div>
    </section>
  );
};

import React, { useEffect, useState } from 'react';

const FIRST_VISIT_STORAGE_KEY = 'midway_first_visit_loader_seen_v2';
const DISPLAY_DURATION_MS = 1050;
const FADE_DURATION_MS = 280;

let fallbackVisitedInMemory = false;

export function hasVisitedMidwayBefore(): boolean {
  if (fallbackVisitedInMemory) return true;
  try {
    if (window.localStorage.getItem(FIRST_VISIT_STORAGE_KEY) === '1') return true;
  } catch {
    // Ignore storage read errors in restricted browsing contexts
  }
  try {
    if (window.sessionStorage.getItem(FIRST_VISIT_STORAGE_KEY) === '1') return true;
  } catch {
    // Ignore storage read errors in restricted browsing contexts
  }
  return false;
}

function markVisited(): void {
  fallbackVisitedInMemory = true;
  try {
    window.localStorage.setItem(FIRST_VISIT_STORAGE_KEY, '1');
  } catch {
    // Ignore storage write errors in restricted browsing contexts
  }
  try {
    window.sessionStorage.setItem(FIRST_VISIT_STORAGE_KEY, '1');
  } catch {
    // Ignore storage write errors in restricted browsing contexts
  }
}

interface MidwayLogoMarkProps {
  className?: string;
  animated?: boolean;
}

export const MidwayLogoMark: React.FC<MidwayLogoMarkProps> = ({
  className = 'w-24 h-24',
  animated = false,
}) => (
  <svg
    viewBox="0 0 96 96"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {/* Left path drawing smoothly toward the central meeting point */}
    <path
      d="M18 70V34C18 24 30.5 23 35 29L48 46"
      pathLength={100}
      stroke="currentColor"
      strokeWidth="7.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={animated ? 'midway-logo-path' : undefined}
    />
    {/* Right path drawing symmetrically to meet in the middle */}
    <path
      d="M78 70V34C78 24 65.5 23 61 29L48 46"
      pathLength={100}
      stroke="currentColor"
      strokeWidth="7.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={animated ? 'midway-logo-path' : undefined}
    />
    {/* Central midpoint dot materializing as both paths converge */}
    <circle
      cx="48"
      cy="65"
      r="6.5"
      fill="#818CF8"
      className={animated ? 'midway-logo-dot' : undefined}
    />
  </svg>
);

export const FirstVisitLoader: React.FC = () => {
  const [visible, setVisible] = useState<boolean>(() => {
    const firstVisit = !hasVisitedMidwayBefore();
    if (firstVisit) markVisited();
    return firstVisit;
  });
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (!visible) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const holdMs = prefersReducedMotion ? 450 : DISPLAY_DURATION_MS;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const fadeTimer = window.setTimeout(() => {
      setExiting(true);
    }, holdMs);

    const removeTimer = window.setTimeout(() => {
      document.body.style.overflow = prevOverflow;
      setVisible(false);
    }, holdMs + FADE_DURATION_MS);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(removeTimer);
      document.body.style.overflow = prevOverflow;
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-label="Loading Midway"
      aria-hidden={exiting}
      className={`fixed inset-0 z-[100] flex items-center justify-center midway-loader-backdrop transition-opacity duration-[450ms] ease-out ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="relative flex items-center justify-center">
        {/* Soft radial brightness halo rising once the mark forms */}
        <div
          aria-hidden="true"
          className="absolute w-64 h-64 sm:w-72 sm:h-72 rounded-full midway-loader-halo pointer-events-none"
        />

        {/* Contour-matched soft brightness bloom layer */}
        <div
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center text-indigo-200 midway-loader-bloom pointer-events-none"
        >
          <MidwayLogoMark className="w-24 h-24 sm:w-28 sm:h-28" />
        </div>

        {/* Stationary, razor-sharp foreground mark with symmetrical creation draw-in */}
        <div className="relative text-white midway-loader-mark">
          <MidwayLogoMark className="w-24 h-24 sm:w-28 sm:h-28" animated />
        </div>
      </div>
    </div>
  );
};

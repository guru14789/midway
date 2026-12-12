import React, { useEffect, useMemo, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  ExternalLink,
  Globe,
  Heart,
  Loader2,
  MapPin,
  Shuffle,
  Star,
  Utensils,
  Film,
  Trees,
  Ticket,
} from 'lucide-react';
import { formatDistance, isSafeHttpUrl } from '../services/mapsApi';
import { CategorySponsoredAdCard } from './GoogleAdBanner';
import type {
  BudgetFilter,
  PlaceCategory,
  PlaceRecommendation,
  TravelMode,
} from '../types';
import { TRAVEL_MODE_LABELS } from '../types';

interface PlaceExplorerSectionProps {
  areaName: string;
  places: PlaceRecommendation[];
  activeCategory: PlaceCategory;
  isLoadingPlaces: boolean;
  placesError: string | null;
  selectedPlaceId: string | null;
  favoritePlaceIds: Set<string>;
  travelMode: TravelMode;
  maxDistanceMeters: number;
  onCategoryChange: (cat: PlaceCategory) => void;
  onMaxDistanceChange: (meters: number) => void;
  onTravelModeChange: (mode: TravelMode) => void;
  onSelectPlace: (place: PlaceRecommendation) => void;
  onToggleFavorite: (place: PlaceRecommendation) => void;
  onRetryPlaces: () => void;
}

const CATEGORY_TABS: Array<{ id: PlaceCategory; label: string }> = [
  { id: 'all', label: 'All Spots' },
  { id: 'food', label: 'Food & Drinks' },
  { id: 'entertainment', label: 'Games & Entertainment' },
  { id: 'hangout', label: 'Hangout Spots' },
  { id: 'activities', label: 'Activities' },
];

const BUDGET_OPTIONS: Array<{ id: BudgetFilter; label: string }> = [
  { id: 'any', label: 'Any budget' },
  { id: 'free', label: 'Free' },
  { id: 'under_200', label: 'Under ₹200' },
  { id: '200_500', label: '₹200–₹500' },
  { id: '500_1000', label: '₹500–₹1,000' },
  { id: '1000_plus', label: '₹1,000+' },
];

const DISTANCE_OPTIONS = [
  { value: 1500, label: '1.5 km' },
  { value: 3000, label: '3 km' },
  { value: 5000, label: '5 km' },
  { value: 10000, label: '10 km' },
];

const CATEGORY_SUBTYPES_HINT: Record<PlaceCategory, string> = {
  all: 'Only showing spots rated above 4.0★ — top restaurants, cafes, turfs, fun venues, parks, and activities.',
  food: 'Only showing Food & Drinks rated above 4.0★ — top restaurants, cafes, bakeries, and dessert spots.',
  entertainment: 'Only showing Games & Entertainment rated above 4.0★ — sports turfs, gaming zones, bowling, and cinemas.',
  hangout: 'Only showing Hangout Spots rated above 4.0★ — parks, beaches, malls, rooftop cafes, and plazas.',
  activities: 'Only showing Activities rated above 4.0★ — sports complexes, museums, galleries, and adventures.',
};

type SubFilter = 'all' | 'restaurants' | 'cafes' | 'turfs' | 'fun';

function isTurfMatch(place: PlaceRecommendation): boolean {
  const hay = `${place.name} ${place.primaryType} ${place.primaryTypeLabel} ${place.types.join(' ')}`.toLowerCase();
  return (
    hay.includes('turf') ||
    hay.includes('box cricket') ||
    hay.includes('futsal') ||
    hay.includes('sports_complex') ||
    hay.includes('athletic_field') ||
    hay.includes('soccer_field') ||
    hay.includes('cricket')
  );
}

function isRestaurantMatch(place: PlaceRecommendation): boolean {
  const hay = `${place.primaryType} ${place.types.join(' ')}`.toLowerCase();
  return hay.includes('restaurant');
}

let sharedPlacesServiceDiv: HTMLDivElement | null = null;
function getHiddenPlacesDiv(): HTMLDivElement {
  if (!sharedPlacesServiceDiv) {
    sharedPlacesServiceDiv = document.createElement('div');
  }
  return sharedPlacesServiceDiv;
}

function PlacePhoto({ place }: { place: PlaceRecommendation }) {
  const placesLib = useMapsLibrary('places');
  const proxyUrl = place.photoName
    ? `/api/maps/photo?name=${encodeURIComponent(place.photoName)}&w=640&h=440`
    : null;

  const [imgSrc, setImgSrc] = useState<string | null>(proxyUrl);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [stage, setStage] = useState<'proxy' | 'legacy_js' | 'new_js' | 'failed'>(
    proxyUrl ? 'proxy' : 'legacy_js'
  );

  useEffect(() => {
    setImgSrc(proxyUrl);
    setImgLoaded(false);
    setStage(proxyUrl ? 'proxy' : 'legacy_js');
  }, [place.id, proxyUrl]);

  useEffect(() => {
    if (!placesLib) return;
    let cancelled = false;

    if (stage === 'legacy_js') {
      const PlacesServiceCtor = (placesLib as unknown as {
        PlacesService?: new (el: HTMLDivElement) => {
          getDetails: (
            req: { placeId: string; fields: string[] },
            cb: (
              result: {
                photos?: Array<{ getUrl: (opts: { maxWidth?: number; maxHeight?: number }) => string }>;
              } | null,
              status: string
            ) => void
          ) => void;
        };
      })?.PlacesService;

      if (!PlacesServiceCtor || !place.id) {
        setStage('new_js');
        return;
      }

      try {
        const svc = new PlacesServiceCtor(getHiddenPlacesDiv());
        svc.getDetails({ placeId: place.id, fields: ['photos'] }, (res, status) => {
          if (cancelled) return;
          if (status === 'OK' && res?.photos?.[0]) {
            const uri = res.photos[0].getUrl({ maxWidth: 640, maxHeight: 440 });
            if (uri) {
              setImgSrc(uri);
              return;
            }
          }
          setStage('new_js');
        });
      } catch {
        if (!cancelled) setStage('new_js');
      }
    } else if (stage === 'new_js') {
      const loadNewJsPhoto = async () => {
        try {
          const PlaceCtor = (placesLib as unknown as {
            Place?: new (opts: { id: string }) => {
              fetchFields: (opts: { fields: string[] }) => Promise<void>;
              photos?: Array<{ getURI: (opts: { maxWidth?: number; maxHeight?: number }) => string }>;
            };
          })?.Place;

          if (PlaceCtor && place.id) {
            const p = new PlaceCtor({ id: place.id });
            await p.fetchFields({ fields: ['photos'] });
            if (cancelled) return;
            const uri = p.photos?.[0]?.getURI({ maxWidth: 640, maxHeight: 440 });
            if (uri) {
              setImgSrc(uri);
              return;
            }
          }
        } catch {
          // Fall through to clean category card
        }
        if (!cancelled) setStage('failed');
      };
      void loadNewJsPhoto();
    }

    return () => {
      cancelled = true;
    };
  }, [stage, placesLib, place.id]);

  const handleImageError = () => {
    if (stage === 'proxy') {
      setImgSrc(null);
      setStage('legacy_js');
    } else if (stage === 'legacy_js') {
      setImgSrc(null);
      setStage('new_js');
    } else {
      setStage('failed');
    }
  };

  const CategoryIcon =
    place.category === 'food'
      ? Utensils
      : place.category === 'entertainment'
        ? Film
        : place.category === 'hangout'
          ? Trees
          : Ticket;

  if (stage === 'failed' || !imgSrc) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-slate-100 via-indigo-50/60 to-slate-100 flex flex-col items-center justify-center p-4 text-center">
        <CategoryIcon className="w-7 h-7 text-indigo-400 mb-2" />
        <span className="text-xs font-medium text-slate-500 capitalize">
          {place.primaryTypeLabel}
        </span>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full bg-slate-100 overflow-hidden">
      <img
        src={imgSrc}
        alt={place.name}
        width={640}
        height={440}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={() => setImgLoaded(true)}
        onError={handleImageError}
        className={`w-full h-full object-cover transition-[opacity,transform] duration-500 ease-out group-hover:scale-[1.03] ${
          imgLoaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
      {place.photoAttributions.length > 0 && isSafeHttpUrl(place.photoAttributions[0].uri) && (
        <div className="absolute bottom-1.5 right-2 bg-slate-950/65 text-white/90 text-[10px] px-1.5 py-0.5 rounded">
          Photo:{' '}
          <a
            href={place.photoAttributions[0].uri}
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-white"
            onClick={(e) => e.stopPropagation()}
          >
            {place.photoAttributions[0].displayName}
          </a>
        </div>
      )}
    </div>
  );
}

export const PlaceExplorerSection: React.FC<PlaceExplorerSectionProps> = ({
  areaName,
  places,
  activeCategory,
  isLoadingPlaces,
  placesError,
  selectedPlaceId,
  favoritePlaceIds,
  travelMode,
  maxDistanceMeters,
  onCategoryChange,
  onMaxDistanceChange,
  onTravelModeChange,
  onSelectPlace,
  onToggleFavorite,
  onRetryPlaces,
}) => {
  const [budgetFilter, setBudgetFilter] = useState<BudgetFilter>('any');
  const [subFilter, setSubFilter] = useState<SubFilter>('all');
  const [openNowOnly, setOpenNowOnly] = useState(false);
  const [expandedHoursId, setExpandedHoursId] = useState<string | null>(null);
  const [surprisePlace, setSurprisePlace] = useState<PlaceRecommendation | null>(null);

  useEffect(() => {
    setSurprisePlace(null);
    setExpandedHoursId(null);
  }, [areaName]);

  const filteredPlaces = useMemo(() => {
    return places.filter((p) => {
      if (p.rating === null || p.rating <= 4) return false;
      if (p.distanceFromMidpointMeters > maxDistanceMeters) return false;
      if (openNowOnly && p.openNow !== true) return false;
      if (budgetFilter !== 'any') {
        if (!p.budgetTier) return false;
        if (p.budgetTier !== budgetFilter) return false;
      }
      if (activeCategory === 'food') {
        if (subFilter === 'restaurants' && !isRestaurantMatch(p)) return false;
        if (subFilter === 'cafes' && isRestaurantMatch(p)) return false;
      }
      if (activeCategory === 'entertainment') {
        if (subFilter === 'turfs' && !isTurfMatch(p)) return false;
        if (subFilter === 'fun' && isTurfMatch(p)) return false;
      }
      return true;
    });
  }, [places, maxDistanceMeters, openNowOnly, budgetFilter, activeCategory, subFilter]);

  const handleSurpriseUs = () => {
    const pool = filteredPlaces.length > 0 ? filteredPlaces : places;
    if (pool.length === 0) return;
    const candidates =
      pool.length > 1 && surprisePlace
        ? pool.filter((p) => p.id !== surprisePlace.id)
        : pool;
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    setSurprisePlace(pick);
    onSelectPlace(pick);
  };

  return (
    <section id="places" className="scroll-mt-24">
      {/* Header + Surprise Us Action */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            Explore places around {areaName}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {CATEGORY_SUBTYPES_HINT[activeCategory]}
          </p>
        </div>

        <button
          type="button"
          onClick={handleSurpriseUs}
          disabled={places.length === 0 || isLoadingPlaces}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-indigo-600 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
        >
          <Shuffle className="w-4 h-4" />
          Surprise us!
        </button>
      </div>

      {/* Surprise Spotlight Reveal */}
      <AnimatePresence>
        {surprisePlace && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="mb-6 bg-indigo-50/70 border border-indigo-200/80 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold text-indigo-700 flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5" />
                Random meetup pick near {areaName}
              </div>
              <div className="mt-1 font-display text-lg font-semibold text-slate-900 truncate">
                {surprisePlace.name}
              </div>
              <div className="mt-0.5 text-xs text-slate-600 flex flex-wrap items-center gap-1.5">
                <span className="capitalize">{surprisePlace.primaryTypeLabel}</span>
                {surprisePlace.rating !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      ★ {surprisePlace.rating.toFixed(1)}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {formatDistance(surprisePlace.distanceFromMidpointMeters)} from midpoint
                </span>
                {surprisePlace.priceDisplay && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{surprisePlace.priceDisplay}</span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleSurpriseUs}
                className="px-3.5 py-2 text-xs font-medium text-indigo-700 bg-white border border-indigo-200 rounded-xl hover:bg-indigo-50 transition-colors whitespace-nowrap"
              >
                Pick another
              </button>
              <a
                href={surprisePlace.directionsUri}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 transition-colors whitespace-nowrap"
              >
                Directions
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Category Segmented Tabs + Smart Filters Bar */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 mb-6 space-y-4">
        {/* Category Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {CATEGORY_TABS.map((tab) => {
              const active = activeCategory === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setSubFilter('all');
                    onCategoryChange(tab.id);
                  }}
                  className={`relative px-3.5 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-white'
                      : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="place-category-tab"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className="absolute inset-0 bg-indigo-600 rounded-xl"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {activeCategory === 'food' && (
            <div className="flex items-center gap-1 bg-slate-100/80 p-1 rounded-xl">
              {(
                [
                  { id: 'all', label: 'All Food & Drinks' },
                  { id: 'restaurants', label: 'Most Rated Restaurants' },
                  { id: 'cafes', label: 'Cafes & Desserts' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSubFilter(opt.id)}
                  className={`relative px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    subFilter === opt.id
                      ? 'text-slate-900'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {subFilter === opt.id && (
                    <motion.span
                      layoutId="place-food-subfilter"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className="absolute inset-0 bg-white rounded-lg shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{opt.label}</span>
                </button>
              ))}
            </div>
          )}

          {activeCategory === 'entertainment' && (
            <div className="flex items-center gap-1 bg-slate-100/80 p-1 rounded-xl">
              {(
                [
                  { id: 'all', label: 'Turfs & Fun Places' },
                  { id: 'turfs', label: 'Turfs & Arenas' },
                  { id: 'fun', label: 'Most Rated Fun' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSubFilter(opt.id)}
                  className={`relative px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    subFilter === opt.id
                      ? 'text-slate-900'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {subFilter === opt.id && (
                    <motion.span
                      layoutId="place-fun-subfilter"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className="absolute inset-0 bg-white rounded-lg shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{opt.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Smart Filters Row */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-3 justify-between">
          {/* Budget Filter */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-medium text-slate-500 mr-1">Budget:</span>
            {BUDGET_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBudgetFilter(opt.id)}
                className={`relative px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  budgetFilter === opt.id
                    ? 'text-white'
                    : 'bg-slate-50 text-slate-600 border border-slate-200/80 hover:border-slate-300'
                }`}
              >
                {budgetFilter === opt.id && (
                  <motion.span
                    layoutId="place-budget-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="absolute inset-0 bg-slate-900 rounded-lg"
                  />
                )}
                <span className="relative z-10">{opt.label}</span>
              </button>
            ))}
          </div>

          {/* Right-side Filters: Travel mode, Distance, Open now */}
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
              <span className="text-slate-500">Travel:</span>
              <select
                value={travelMode}
                onChange={(e) => onTravelModeChange(e.target.value as TravelMode)}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-800 cursor-pointer"
              >
                {(Object.keys(TRAVEL_MODE_LABELS) as TravelMode[]).map((mode) => (
                  <option key={mode} value={mode}>
                    {TRAVEL_MODE_LABELS[mode]}
                  </option>
                ))}
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
              <span className="text-slate-500">Max distance:</span>
              <select
                value={maxDistanceMeters}
                onChange={(e) => onMaxDistanceChange(Number(e.target.value))}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-800 cursor-pointer font-mono tabular-nums"
              >
                {DISTANCE_OPTIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => setOpenNowOnly((v) => !v)}
              aria-pressed={openNowOnly}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                openNowOnly
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300'
              }`}
            >
              Open now
            </button>
          </div>
        </div>
      </div>

      {/* Places States: Loading / Error / Empty / Grid */}
      {isLoadingPlaces ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Loader2 className="w-3.5 h-3.5 text-indigo-600 animate-spin" />
            <span>Finding top-rated spots around {areaName}...</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[0, 1, 2].map((skeletonIdx) => (
              <div
                key={skeletonIdx}
                className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] w-full bg-slate-100" />
                <div className="p-5 space-y-3">
                  <div className="h-5 w-3/4 bg-slate-100 rounded-md" />
                  <div className="h-3.5 w-1/2 bg-slate-100 rounded-md" />
                  <div className="h-3.5 w-5/6 bg-slate-100 rounded-md" />
                </div>
                <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between">
                  <div className="h-8 w-24 bg-slate-100 rounded-xl" />
                  <div className="h-4 w-20 bg-slate-100 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : placesError ? (
        <div className="bg-white border border-rose-200 rounded-2xl p-8 text-center">
          <p className="text-sm text-rose-700 font-medium">{placesError}</p>
          <button
            type="button"
            onClick={onRetryPlaces}
            className="mt-4 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-colors"
          >
            Try loading places again
          </button>
        </div>
      ) : filteredPlaces.length === 0 ? (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center"
        >
          <p className="font-display text-lg font-semibold text-slate-900">
            No spots match those exact filters
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Try expanding the distance radius, switching categories, or clearing the budget filter.
          </p>
          <button
            type="button"
            onClick={() => {
              setBudgetFilter('any');
              setSubFilter('all');
              setOpenNowOnly(false);
              onMaxDistanceChange(10000);
            }}
            className="mt-4 px-4 py-2 text-xs font-medium bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition-colors"
          >
            Reset filters
          </button>
        </motion.div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredPlaces.map((place, idx) => {
            const isSelected = selectedPlaceId === place.id;
            const isFav = favoritePlaceIds.has(place.id);
            const hoursExpanded = expandedHoursId === place.id;

            return (
              <React.Fragment key={place.id}>
                <motion.article
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.3,
                    delay: Math.min(idx * 0.04, 0.24),
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className={`group bg-white rounded-2xl border overflow-hidden flex flex-col justify-between transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-md ${
                    isSelected
                      ? 'border-indigo-600 ring-2 ring-indigo-600/15 shadow-sm'
                      : 'border-slate-200/80 hover:border-slate-300'
                  }`}
                >
                  <div>
                    {/* Photo Header (4:3 aspect) */}
                    <div className="relative aspect-[4/3] w-full bg-slate-100 overflow-hidden">
                      <PlacePhoto place={place} />
                      <div className="absolute top-3 left-3 w-7 h-7 rounded-full bg-slate-900/85 text-white font-mono text-xs font-semibold tabular-nums flex items-center justify-center">
                        {idx + 1}
                      </div>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.86 }}
                        onClick={() => onToggleFavorite(place)}
                        aria-label={isFav ? `Remove ${place.name} from favorites` : `Save ${place.name} to favorites`}
                        className={`absolute top-3 right-3 w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                          isFav
                            ? 'bg-rose-600 text-white'
                            : 'bg-white/90 text-slate-700 hover:bg-white hover:text-rose-600'
                        }`}
                      >
                        <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
                      </motion.button>
                    </div>

                    {/* Card Body (Zero-Pill Metadata) */}
                    <div className="p-5">
                      <h3 className="font-display text-lg font-semibold text-slate-900 leading-snug line-clamp-1">
                        {place.name}
                      </h3>

                      {/* Clean Unboxed Metadata Row */}
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-600">
                        <span className="capitalize">{place.primaryTypeLabel}</span>
                        {place.rating !== null && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-0.5 font-mono tabular-nums font-medium text-slate-900">
                              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                              {place.rating.toFixed(1)}
                              {place.userRatingCount !== null && (
                                <span className="text-slate-500 font-normal ml-0.5">
                                  ({place.userRatingCount.toLocaleString()})
                                </span>
                              )}
                            </span>
                          </>
                        )}
                        {place.priceDisplay && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-slate-700">{place.priceDisplay}</span>
                          </>
                        )}
                        {place.openNow !== null && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                place.openNow
                                  ? 'text-emerald-700 font-medium'
                                  : 'text-rose-600 font-medium'
                              }
                            >
                              {place.openNow ? 'Open now' : 'Closed'}
                            </span>
                          </>
                        )}
                      </div>

                      {/* Address + Distance */}
                      <p className="mt-2.5 text-xs text-slate-500 flex items-start gap-1.5 line-clamp-2">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span>{place.shortAddress || place.address}</span>
                      </p>

                      <div className="mt-2 text-xs text-slate-600 font-mono tabular-nums">
                        {formatDistance(place.distanceFromMidpointMeters)} from midpoint · ~
                        {place.estimatedMinutesFromMidpoint} min ({TRAVEL_MODE_LABELS[travelMode].toLowerCase()})
                      </div>

                      {/* Expandable Opening Hours */}
                      {place.weekdayDescriptions.length > 0 && (
                        <div className="mt-3">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedHoursId(hoursExpanded ? null : place.id)
                            }
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-indigo-600 transition-colors"
                          >
                            <Clock className="w-3.5 h-3.5" />
                            <span>Opening hours</span>
                            {hoursExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <AnimatePresence initial={false}>
                            {hoursExpanded && (
                              <motion.ul
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={{ opacity: 0, height: 0 }}
                                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                                className="mt-2 space-y-1 text-[11px] text-slate-500 bg-slate-50 rounded-xl p-3 font-mono tabular-nums overflow-hidden"
                              >
                                {place.weekdayDescriptions.map((line) => (
                                  <li key={line}>{line}</li>
                                ))}
                              </motion.ul>
                            )}
                          </AnimatePresence>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Action Footer */}
                  <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between gap-2">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      onClick={() => {
                        onSelectPlace(place);
                        window.setTimeout(() => {
                          document.getElementById('share-route')?.scrollIntoView({
                            behavior: 'smooth',
                            block: 'start',
                          });
                        }, 60);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        isSelected
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-900 text-white hover:bg-indigo-600'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                      {isSelected ? 'Selected' : 'Meet here'}
                    </motion.button>

                    <div className="flex items-center gap-3 text-xs font-medium">
                      {isSafeHttpUrl(place.directionsUri) && (
                        <a
                          href={place.directionsUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-slate-600 hover:text-indigo-600 transition-colors whitespace-nowrap"
                        >
                          Directions
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {isSafeHttpUrl(place.websiteUri) && (
                        <a
                          href={place.websiteUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-slate-600 hover:text-indigo-600 transition-colors whitespace-nowrap"
                        >
                          <Globe className="w-3.5 h-3.5" />
                          Site
                        </a>
                      )}
                    </div>
                  </div>
                </motion.article>

                {/* Non-intrusive category-targeted sponsored placement after top 3 organic places */}
                {idx === 2 && (
                  <CategorySponsoredAdCard
                    key={`sponsored-${activeCategory}`}
                    category={activeCategory}
                    areaName={areaName}
                  />
                )}
              </React.Fragment>
            );
          })}
          {filteredPlaces.length > 0 && filteredPlaces.length < 3 && (
            <CategorySponsoredAdCard
              key={`sponsored-tail-${activeCategory}`}
              category={activeCategory}
              areaName={areaName}
            />
          )}
        </div>
      )}
    </section>
  );
};

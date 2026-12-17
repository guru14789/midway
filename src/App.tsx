import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  ArrowRight,
  Car,
  Bike,
  Footprints,
  Heart,
  Loader2,
  Plus,
  RefreshCw,
  TrainFront,
  User as UserIcon,
} from 'lucide-react';
import { LocationAutocompleteInput } from './components/LocationAutocompleteInput';
import { InteractiveMidwayMap } from './components/InteractiveMidwayMap';
import { FirstVisitLoader, MidwayLogoMark } from './components/FirstVisitLoader';
import { GoogleAdBanner } from './components/GoogleAdBanner';
import { PublisherEditorialSections } from './components/PublisherEditorialSections';
import {
  AboutPage,
  ContactPage,
  GuideArticlePage,
  GuidesIndexPage,
  PrivacyPolicyPage,
  TermsPage,
  parsePublisherRoute,
} from './components/PublisherPages';
import { MEETUP_GUIDES } from './data/editorialContent';

const TravelComparisonSection = lazy(() =>
  import('./components/TravelComparisonSection').then((m) => ({
    default: m.TravelComparisonSection,
  }))
);
const PlaceExplorerSection = lazy(() =>
  import('./components/PlaceExplorerSection').then((m) => ({
    default: m.PlaceExplorerSection,
  }))
);
const MeetupShareCard = lazy(() =>
  import('./components/ShareAndFavoritesBar').then((m) => ({
    default: m.MeetupShareCard,
  }))
);
const SavedFavoritesDrawer = lazy(() =>
  import('./components/ShareAndFavoritesBar').then((m) => ({
    default: m.SavedFavoritesDrawer,
  }))
);
import {
  auth,
  createSharedMeetupPlan,
  deleteMeetupHistoryItem,
  fetchUserFavorites,
  fetchUserMeetupHistory,
  getSharedMeetupPlan,
  removeFavoritePlace,
  saveFavoritePlace,
  signInWithGoogle,
  signOutUser,
  updateMeetupHistoryVenue,
} from './firebase';
import {
  calculateSmartMidpoint,
  decodeGuestSharePayload,
  fetchParticipantRoutes,
  fetchPlacesAroundMidpoint,
  geocodeLocation,
} from './services/mapsApi';
import type {
  CandidateArea,
  ComputedParticipantRoute,
  FavoritePlaceRecord,
  LatLng,
  MeetupHistoryRecord,
  ParticipantInput,
  PlaceCategory,
  PlaceRecommendation,
  SharedMeetupPayload,
  TravelMode,
} from './types';
import { PARTICIPANT_COLORS } from './types';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
const MAPS_LIBRARIES = ['places', 'marker', 'geometry', 'core'];
const LOCAL_FAVORITES_KEY = 'midway_local_favorites_v1';

const PRIMARY_TRAVEL_MODES: Array<{
  id: TravelMode;
  label: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'DRIVE', label: 'Car', Icon: Car },
  { id: 'TRANSIT', label: 'Public Transport', Icon: TrainFront },
  { id: 'WALK', label: 'Walking', Icon: Footprints },
  { id: 'TWO_WHEELER', label: 'Bike', Icon: Bike },
];

function createDefaultParticipants(): ParticipantInput[] {
  return [
    {
      id: 'p-1',
      name: 'Person 1 (You)',
      query: '',
      formattedAddress: '',
      location: null,
      color: PARTICIPANT_COLORS[0],
    },
    {
      id: 'p-2',
      name: 'Person 2 (Friend)',
      query: '',
      formattedAddress: '',
      location: null,
      color: PARTICIPANT_COLORS[1],
    },
  ];
}

function loadLocalFavorites(): FavoritePlaceRecord[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalFavorites(items: FavoritePlaceRecord[]) {
  try {
    window.localStorage.setItem(LOCAL_FAVORITES_KEY, JSON.stringify(items.slice(0, 50)));
  } catch {
    // Ignore storage quota errors
  }
}

const FOOTER_CREDITS = [
  { prefix: 'This is a product of ', highlight: 'Intelheavn' },
  { prefix: 'Created by ', highlight: 'Sreekumar' },
] as const;

const FooterCreditLoop: React.FC = () => {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % FOOTER_CREDITS.length);
    }, 3200);
    return () => window.clearInterval(id);
  }, []);

  const current = FOOTER_CREDITS[index];

  return (
    <span className="relative inline-flex items-center h-5 overflow-hidden">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={current.highlight}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="inline-block whitespace-nowrap text-slate-500"
        >
          {current.prefix}
          <span className="font-medium text-slate-800">{current.highlight}</span>
        </motion.span>
      </AnimatePresence>
    </span>
  );
};

export default function App() {
  // Multi-page Publisher Route State (supports direct URLs & browser history)
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const activeRoute = useMemo(() => parsePublisherRoute(pathname), [pathname]);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTo = useCallback((path: string) => {
    const [rawPath, hash] = path.split('#');
    const targetPath = rawPath || '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', path);
      setPathname(targetPath);
    } else if (hash) {
      window.history.pushState({}, '', path);
    }
    if (hash) {
      window.setTimeout(() => {
        document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  // Keep page <title> & meta description synced with active publisher route
  useEffect(() => {
    let title = 'Midway – Meet in the Middle | Fair Midpoint & Meetup Planner';
    let desc =
      'Find the fairest midpoint between friends using real travel times, compare routes, and discover top-rated cafes, games, foods, and hangouts with Midway.';
    if (activeRoute.view === 'guides') {
      title = 'Meetup Planning & Travel Fairness Guides | Midway';
      desc =
        'Read practical guides on travel-time midpoints, planning group meetups for 3 to 6 friends, and picking the right cafes, turfs, and venues.';
    } else if (activeRoute.view === 'guide') {
      const article = MEETUP_GUIDES.find((g) => g.slug === activeRoute.slug);
      if (article) {
        title = `${article.title} | Midway`;
        desc = article.summary;
      }
    } else if (activeRoute.view === 'about') {
      title = 'About Midway – Travel-Time Midpoint Planner by Intelheavn';
      desc =
        'Learn how Midway calculates fair travel-time midpoints using Google Maps Platform and OpenStreetMap data.';
    } else if (activeRoute.view === 'privacy') {
      title = 'Privacy Policy | Midway – Meet in the Middle';
      desc =
        'How Midway handles location inputs, opt-in GPS geolocation, optional Google sign-in, and Google AdSense cookies.';
    } else if (activeRoute.view === 'terms') {
      title = 'Terms of Service | Midway – Meet in the Middle';
      desc = 'Terms of Service and travel estimate disclaimers for using Midway.';
    } else if (activeRoute.view === 'contact') {
      title = 'Contact Us | Midway – Meet in the Middle';
      desc = 'Contact Intelheavn for Midway support, venue feedback, or privacy requests.';
    }
    document.title = title;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', desc);
  }, [activeRoute]);

  // Demo Key Quota Defense State
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [mapQuotaExceeded, setMapQuotaExceeded] = useState(!MAPS_API_KEY);

  // Firebase Auth, Favorites & History State
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<FavoritePlaceRecord[]>(() => loadLocalFavorites());
  const [isLoadingFavorites, setIsLoadingFavorites] = useState(false);
  const [history, setHistory] = useState<MeetupHistoryRecord[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const [hasOpenedDrawer, setHasOpenedDrawer] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'saved' | 'history'>('saved');

  const openDrawer = useCallback((tab: 'saved' | 'history') => {
    setHasOpenedDrawer(true);
    setDrawerTab(tab);
    setFavoritesOpen(true);
  }, []);
  const activeHistoryIdRef = useRef<string | null>(null);

  // Planner State
  const [participants, setParticipants] = useState<ParticipantInput[]>(createDefaultParticipants);
  const [defaultTravelMode, setDefaultTravelMode] = useState<TravelMode>('DRIVE');
  const [isCalculating, setIsCalculating] = useState(false);
  const [plannerError, setPlannerError] = useState<string | null>(null);

  // Results State
  const [geographicMidpoint, setGeographicMidpoint] = useState<LatLng | null>(null);
  const [candidates, setCandidates] = useState<CandidateArea[]>([]);
  const [activeAreaId, setActiveAreaId] = useState<string | null>(null);
  const [places, setPlaces] = useState<PlaceRecommendation[]>([]);
  const [activeCategory, setActiveCategory] = useState<PlaceCategory>('all');
  const [maxDistanceMeters, setMaxDistanceMeters] = useState<number>(5000);
  const [isLoadingPlaces, setIsLoadingPlaces] = useState(false);
  const [placesError, setPlacesError] = useState<string | null>(null);
  const [selectedPlace, setSelectedPlace] = useState<PlaceRecommendation | null>(null);
  const [routes, setRoutes] = useState<ComputedParticipantRoute[]>([]);
  const [isLoadingRoutes, setIsLoadingRoutes] = useState(false);
  const [needsRecalc, setNeedsRecalc] = useState(false);

  const resultsRef = useRef<HTMLDivElement>(null);
  const lastPlacesKeyRef = useRef<string>('');
  const lastRoutesKeyRef = useRef<string>('');
  const fetchedPlacesRadiusRef = useRef<number>(5000);
  const hasCalculatedOnceRef = useRef(false);

  // Listen for Google Maps Platform Demo Key quota events
  useEffect(() => {
    const handleQuota = () => setQuotaExceeded(true);
    const handleMapQuota = () => {
      setQuotaExceeded(true);
      setMapQuotaExceeded(true);
    };
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    window.addEventListener('gmp-map-quota-exceeded', handleMapQuota);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', handleQuota);
      window.removeEventListener('gmp-map-quota-exceeded', handleMapQuota);
    };
  }, []);

  // Firebase Auth Subscription
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const prevUserUidRef = useRef<string | null>(null);

  // Load Firestore favorites & meetup history when signed in
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      if (prevUserUidRef.current !== null) {
        prevUserUidRef.current = null;
        setFavorites(loadLocalFavorites());
        setHistory([]);
        activeHistoryIdRef.current = null;
      }
      return;
    }
    prevUserUidRef.current = user.uid;
    let cancelled = false;
    setIsLoadingFavorites(true);
    setIsLoadingHistory(true);

    fetchUserFavorites(user.uid)
      .then((items) => {
        if (!cancelled) setFavorites(items);
      })
      .catch((err) => {
        console.error('Could not load saved favorites:', err);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingFavorites(false);
      });

    fetchUserMeetupHistory(user.uid)
      .then((items) => {
        if (!cancelled) setHistory(items);
      })
      .catch((err) => {
        console.error('Could not load meetup history:', err);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingHistory(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  const activeArea = useMemo(
    () => candidates.find((c) => c.id === activeAreaId) || candidates[0] || null,
    [candidates, activeAreaId]
  );

  const favoritePlaceIds = useMemo(
    () => new Set(favorites.map((f) => f.placeId)),
    [favorites]
  );

  // Compute Routes for active target (selected place OR active meeting area)
  const loadRoutesForTarget = useCallback(
    async (
      currentParticipants: ParticipantInput[],
      target: LatLng,
      mode: TravelMode
    ) => {
      const pinned = currentParticipants.filter((p) => p.location !== null);
      if (pinned.length < 2) return;
      const key = `${pinned
        .map((p) => `${p.id}:${p.location!.lat.toFixed(4)},${p.location!.lng.toFixed(4)}:${p.travelMode || mode}`)
        .join('|')}=>${target.lat.toFixed(4)},${target.lng.toFixed(4)}:${mode}`;
      if (lastRoutesKeyRef.current === key) return;
      lastRoutesKeyRef.current = key;

      setIsLoadingRoutes(true);
      try {
        const computed = await fetchParticipantRoutes(pinned, target, mode);
        setRoutes(computed);
      } catch (err) {
        console.error('Failed to load route polylines:', err);
      } finally {
        setIsLoadingRoutes(false);
      }
    },
    []
  );

  // Run Full Smart Midpoint Calculation
  const runMidpointCalculation = useCallback(
    async (
      overrideParticipants?: ParticipantInput[],
      overrideMode?: TravelMode,
      scrollToResults = true,
      saveToHistory = true
    ) => {
      const sourceParticipants = overrideParticipants || participants;
      const modeToUse = overrideMode || defaultTravelMode;
      setPlannerError(null);
      setIsCalculating(true);
      setNeedsRecalc(false);
      if (saveToHistory) {
        activeHistoryIdRef.current = null;
      }

      try {
        // Resolve any typed locations that haven't been geocoded via autocomplete yet
        const resolvedParticipants = await Promise.all(
          sourceParticipants.map(async (p) => {
            if (p.location) return p;
            const trimmed = p.query.trim();
            if (!trimmed) return p;
            const geo = await geocodeLocation({ address: trimmed });
            return {
              ...p,
              query: geo.shortName || trimmed,
              formattedAddress: geo.formattedAddress,
              location: { lat: geo.lat, lng: geo.lng },
              placeId: geo.placeId,
            };
          })
        );

        setParticipants(resolvedParticipants);

        const pinned = resolvedParticipants.filter((p) => p.location !== null);
        if (pinned.length < 2) {
          setPlannerError('Please enter at least two valid starting locations.');
          setIsCalculating(false);
          return;
        }

        const result = await calculateSmartMidpoint(pinned, modeToUse);
        hasCalculatedOnceRef.current = true;
        setGeographicMidpoint(result.geographicMidpoint);
        setCandidates(result.candidates);

        const bestArea = result.candidates[0] || null;
        setActiveAreaId(bestArea?.id || null);
        setSelectedPlace(null);
        setActiveCategory('all');
        setPlaces(result.initialPlaces || []);
        setPlacesError(null);
        setRoutes([]);
        lastRoutesKeyRef.current = '';

        const initialRadius = result.placesRadiusMeters ?? result.searchRadiusMeters ?? 5000;
        fetchedPlacesRadiusRef.current = initialRadius;

        if (bestArea) {
          lastPlacesKeyRef.current = `${bestArea.location.lat.toFixed(4)},${bestArea.location.lng.toFixed(4)}:all:${initialRadius}:${modeToUse}`;
          void loadRoutesForTarget(resolvedParticipants, bestArea.location, modeToUse);

          // Automatically record search in signed-in user's Firestore history
          if (saveToHistory && user && user.emailVerified) {
            const historyPayload: SharedMeetupPayload = {
              title: `Meet around ${bestArea.name}`,
              travelMode: modeToUse,
              participants: pinned.map((p) => ({
                name: p.name,
                label: p.formattedAddress || p.query,
                lat: p.location!.lat,
                lng: p.location!.lng,
                color: p.color,
              })),
              areaName: bestArea.name,
              midpointLat: bestArea.location.lat,
              midpointLng: bestArea.location.lng,
            };
            createSharedMeetupPlan(user.uid, historyPayload)
              .then((newId) => {
                activeHistoryIdRef.current = newId;
                const newRecord: MeetupHistoryRecord = {
                  ...historyPayload,
                  id: newId,
                  ownerId: user.uid,
                  createdAtMs: Date.now(),
                };
                setHistory((prev) => [newRecord, ...prev.filter((h) => h.id !== newId)].slice(0, 30));
              })
              .catch((err) => {
                console.error('Could not save meetup to history:', err);
              });
          }
        }

        if (scrollToResults) {
          window.setTimeout(() => {
            resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 120);
        }
      } catch (err) {
        setPlannerError(
          err instanceof Error
            ? err.message
            : 'Unable to calculate midpoint. Please verify the locations and try again.'
        );
      } finally {
        setIsCalculating(false);
      }
    },
    [participants, defaultTravelMode, loadRoutesForTarget, user]
  );

  const sharedPlanLoadedRef = useRef(false);

  // Restore Shared Meetup Plan from URL (?plan=<firestoreId> or ?share=<encoded>)
  useEffect(() => {
    if (sharedPlanLoadedRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const planId = params.get('plan');
    const encoded = params.get('share');
    if (!planId && !encoded) return;
    sharedPlanLoadedRef.current = true;

    const applySharedPlan = (plan: SharedMeetupPayload) => {
      if (!plan.participants || plan.participants.length < 2) return;
      const hydrated: ParticipantInput[] = plan.participants.map((pt, idx) => ({
        id: `shared-${idx + 1}`,
        name: pt.name || `Person ${idx + 1}`,
        query: pt.label.split(',')[0] || pt.label,
        formattedAddress: pt.label,
        location: { lat: pt.lat, lng: pt.lng },
        color: pt.color || PARTICIPANT_COLORS[idx % PARTICIPANT_COLORS.length],
      }));
      setParticipants(hydrated);
      setDefaultTravelMode(plan.travelMode || 'DRIVE');
      void runMidpointCalculation(hydrated, plan.travelMode || 'DRIVE', false, false);
    };

    if (planId) {
      getSharedMeetupPlan(planId)
        .then((plan) => {
          if (plan) applySharedPlan(plan);
        })
        .catch((err) => console.error('Failed to load shared meetup plan:', err));
    } else if (encoded) {
      const decoded = decodeGuestSharePayload(encoded);
      if (decoded) applySharedPlan(decoded);
    }
    // Run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load places when category, active area, or radius changes
  const refreshPlaces = useCallback(
    async (
      area: CandidateArea,
      cat: PlaceCategory,
      radius: number,
      mode: TravelMode,
      force = false
    ) => {
      const key = `${area.location.lat.toFixed(4)},${area.location.lng.toFixed(4)}:${cat}:${radius}:${mode}`;
      if (!force && lastPlacesKeyRef.current === key) return;
      lastPlacesKeyRef.current = key;
      setIsLoadingPlaces(true);
      setPlacesError(null);
      try {
        const fetched = await fetchPlacesAroundMidpoint(area.location, cat, radius, mode);
        fetchedPlacesRadiusRef.current = radius;
        setPlaces(fetched);
      } catch (err) {
        lastPlacesKeyRef.current = '';
        setPlacesError(
          err instanceof Error ? err.message : 'Unable to fetch nearby recommendations.'
        );
      } finally {
        setIsLoadingPlaces(false);
      }
    },
    []
  );

  // Handlers
  const handleUpdateParticipant = useCallback(
    (id: string, patch: Partial<ParticipantInput>) => {
      setParticipants((prev) =>
        prev.map((p) => (p.id === id ? { ...p, ...patch } : p))
      );
      if (hasCalculatedOnceRef.current && ('location' in patch || 'travelMode' in patch)) {
        setNeedsRecalc(true);
      }
    },
    []
  );

  const handleAddParticipant = () => {
    if (participants.length >= 6) return;
    const nextIdx = participants.length;
    setParticipants((prev) => [
      ...prev,
      {
        id: `p-${Date.now()}`,
        name: `Person ${nextIdx + 1}`,
        query: '',
        formattedAddress: '',
        location: null,
        color: PARTICIPANT_COLORS[nextIdx % PARTICIPANT_COLORS.length],
      },
    ]);
  };

  const handleRemoveParticipant = (id: string) => {
    if (participants.length <= 2) return;
    setParticipants((prev) => prev.filter((p) => p.id !== id));
    if (hasCalculatedOnceRef.current) {
      setNeedsRecalc(true);
    }
  };

  const handleGlobalTravelModeChange = (mode: TravelMode) => {
    setDefaultTravelMode(mode);
    // Clear individual overrides when user switches the primary travel mode bar
    const synced = participants.map((p) => ({ ...p, travelMode: undefined }));
    setParticipants(synced);
    if (hasCalculatedOnceRef.current && synced.filter((p) => p.location).length >= 2) {
      void runMidpointCalculation(synced, mode, false, false);
    }
  };

  const handleSelectArea = (area: CandidateArea) => {
    setActiveAreaId(area.id);
    setSelectedPlace(null);
    void loadRoutesForTarget(participants, area.location, defaultTravelMode);
    void refreshPlaces(area, activeCategory, maxDistanceMeters, defaultTravelMode);
  };

  const handleSelectPlace = (place: PlaceRecommendation) => {
    setSelectedPlace(place);
    void loadRoutesForTarget(participants, place.location, defaultTravelMode);

    if (user && user.emailVerified && activeHistoryIdRef.current) {
      const historyId = activeHistoryIdRef.current;
      updateMeetupHistoryVenue(historyId, place)
        .then(() => {
          setHistory((prev) =>
            prev.map((h) =>
              h.id === historyId
                ? {
                    ...h,
                    title: `Meet at ${place.name}`,
                    selectedPlaceId: place.id,
                    selectedPlaceName: place.name,
                    selectedPlaceAddress: place.shortAddress || place.address,
                    createdAtMs: Date.now(),
                  }
                : h
            )
          );
        })
        .catch((err) => {
          console.error('Could not update venue in history:', err);
        });
    }
  };

  const handleOpenHistoryItem = (item: MeetupHistoryRecord) => {
    if (!item.participants || item.participants.length < 2) return;
    const hydrated: ParticipantInput[] = item.participants.map((pt, idx) => ({
      id: `hist-${idx + 1}`,
      name: pt.name || `Person ${idx + 1}`,
      query: pt.label.split(',')[0] || pt.label,
      formattedAddress: pt.label,
      location: { lat: pt.lat, lng: pt.lng },
      color: pt.color || PARTICIPANT_COLORS[idx % PARTICIPANT_COLORS.length],
    }));
    activeHistoryIdRef.current = item.id;
    setFavoritesOpen(false);
    setParticipants(hydrated);
    setDefaultTravelMode(item.travelMode || 'DRIVE');
    void runMidpointCalculation(hydrated, item.travelMode || 'DRIVE', true, false);
  };

  const handleDeleteHistoryItem = async (item: MeetupHistoryRecord) => {
    const previous = history;
    setHistory((prev) => prev.filter((h) => h.id !== item.id));
    if (activeHistoryIdRef.current === item.id) {
      activeHistoryIdRef.current = null;
    }
    if (user && user.emailVerified) {
      try {
        await deleteMeetupHistoryItem(item.id);
      } catch (err) {
        console.error('Could not delete meetup history item:', err);
        setHistory(previous);
      }
    }
  };

  const handleCategoryChange = (cat: PlaceCategory) => {
    setActiveCategory(cat);
    if (activeArea) {
      void refreshPlaces(activeArea, cat, maxDistanceMeters, defaultTravelMode);
    }
  };

  const handleMaxDistanceChange = (meters: number) => {
    setMaxDistanceMeters(meters);
    if (activeArea && meters > fetchedPlacesRadiusRef.current) {
      void refreshPlaces(activeArea, activeCategory, meters, defaultTravelMode);
    }
  };

  const handleToggleFavorite = async (place: PlaceRecommendation) => {
    const existing = favorites.find((f) => f.placeId === place.id);
    const canSyncCloud = Boolean(user && user.emailVerified);
    if (existing) {
      const previous = favorites;
      const next = favorites.filter((f) => f.placeId !== place.id);
      setFavorites(next);
      if (canSyncCloud && existing.ownerId === user?.uid) {
        try {
          await removeFavoritePlace(existing.id);
        } catch (err) {
          console.error('Failed to remove favorite from Firestore:', err);
          setFavorites(previous);
        }
      } else {
        saveLocalFavorites(next);
      }
      return;
    }

    if (canSyncCloud && user) {
      try {
        const saved = await saveFavoritePlace(user.uid, place);
        setFavorites((prev) => [saved, ...prev.filter((f) => f.placeId !== saved.placeId)]);
      } catch (err) {
        console.error('Failed to save favorite to Firestore:', err);
      }
    } else {
      const localItem: FavoritePlaceRecord = {
        id: `local_${place.id}`,
        ownerId: 'local',
        placeId: place.id,
        name: place.name,
        address: place.shortAddress || place.address,
        category: place.category,
        lat: place.location.lat,
        lng: place.location.lng,
        googleMapsUri: place.googleMapsUri,
      };
      const next = [localItem, ...favorites];
      setFavorites(next);
      saveLocalFavorites(next);
    }
  };

  const handleRemoveFavoriteRecord = async (fav: FavoritePlaceRecord) => {
    const previous = favorites;
    const next = favorites.filter((f) => f.id !== fav.id);
    setFavorites(next);
    if (user && user.emailVerified && fav.ownerId === user.uid) {
      try {
        await removeFavoritePlace(fav.id);
      } catch (err) {
        console.error('Failed to delete favorite:', err);
        setFavorites(previous);
      }
    } else {
      saveLocalFavorites(next);
    }
  };

  const handleSignIn = async () => {
    if (isSigningIn) return;
    setAuthError(null);
    setIsSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      if (code === 'auth/unauthorized-domain') {
        setAuthError(
          `Google Sign-in is not yet authorized for ${window.location.hostname}. Add this domain in Firebase Console → Authentication → Settings → Authorized domains.`
        );
      } else if (code === 'auth/popup-blocked') {
        setAuthError(
          'Sign-in pop-up was blocked by your browser. Please allow pop-ups or open the site in Chrome/Safari.'
        );
      } else if (code === 'auth/operation-not-supported-in-this-environment') {
        setAuthError(
          'Sign-in is not supported in this in-app browser. Please open Midway in Chrome or Safari to sign in.'
        );
      } else {
        setAuthError('Unable to complete Google sign-in right now. Please try again.');
      }
      console.error('Google sign-in failed:', err);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    try {
      await signOutUser();
    } catch (err) {
      console.error('Sign-out failed:', err);
    }
  };

  const hasResults = candidates.length > 0 && activeArea !== null;

  return (
    <MotionConfig reducedMotion="user">
    <APIProvider apiKey={MAPS_API_KEY} libraries={MAPS_LIBRARIES}>
      <FirstVisitLoader />
      <div className="min-h-screen midway-canvas text-slate-900 flex flex-col">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-lg focus:bg-slate-950 focus:text-white focus:text-xs focus:font-semibold"
        >
          Skip to main content
        </a>
        {/* Tier-1 & Tier-2 Google Maps Platform Demo Key Quota Banner */}
        {quotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform daily free quota reached — Midway automatically switched to free
              OpenStreetMap mode so you can keep planning. App owner? Visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              to update your account anytime.
            </span>
          </div>
        )}

        {/* Strict 3-Zone Top Bar Contract */}
        <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/75">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
            {/* Zone 1: Clean Brand Wordmark */}
            <a
              href="/"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                navigateTo('/');
              }}
              className="inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0"
            >
              <MidwayLogoMark className="w-5 h-5 text-slate-950" />
              <span>Midway</span>
            </a>

            {/* Zone 2: Clean single-line navigation links */}
            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-600"
            >
              <a
                href="/"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  navigateTo('/');
                }}
                className={`hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 ${
                  activeRoute.view === 'home' ? 'text-slate-950' : ''
                }`}
              >
                Planner
              </a>
              <a
                href="/guides"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  navigateTo('/guides');
                }}
                className={`hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 ${
                  activeRoute.view === 'guides' || activeRoute.view === 'guide'
                    ? 'text-slate-950'
                    : ''
                }`}
              >
                Guides
              </a>
              <a
                href="/#faq"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  navigateTo('/#faq');
                }}
                className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
              >
                FAQ
              </a>
              <a
                href="/about"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  navigateTo('/about');
                }}
                className={`hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 ${
                  activeRoute.view === 'about' ? 'text-slate-950' : ''
                }`}
              >
                About
              </a>
              <button
                type="button"
                onClick={() => openDrawer('saved')}
                className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
              >
                Saved
                {favorites.length > 0 && (
                  <span className="font-mono text-xs tabular-nums text-indigo-600">
                    ({favorites.length})
                  </span>
                )}
              </button>
            </nav>

            {/* Zone 3: Primary Action (+ mobile Saved drawer trigger for signed-out guests) */}
            <div className="shrink-0 flex items-center gap-2">
              {!user && (
                <button
                  type="button"
                  onClick={() => openDrawer('saved')}
                  aria-label="Open saved places"
                  className="md:hidden inline-flex items-center gap-1 p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-950 hover:border-slate-300 transition-colors"
                >
                  <Heart className="w-4 h-4" />
                  {favorites.length > 0 && (
                    <span className="font-mono text-[11px] tabular-nums text-indigo-600">
                      {favorites.length}
                    </span>
                  )}
                </button>
              )}
              {user ? (
                <button
                  type="button"
                  onClick={() => openDrawer('history')}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-800 hover:border-slate-300 transition-colors whitespace-nowrap shrink-0"
                >
                  <UserIcon className="w-3.5 h-3.5 text-slate-500" />
                  <span className="max-w-[110px] truncate">
                    {user.displayName?.split(' ')[0] || 'Account'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isSigningIn}
                  onClick={() => void handleSignIn()}
                  className="px-4 py-2 rounded-lg bg-slate-950 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
                >
                  {isSigningIn && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {isSigningIn ? 'Signing in...' : 'Sign in'}
                </button>
              )}
            </div>
          </div>
        </header>

        <AnimatePresence>
          {authError && (
            <motion.div
              role="alert"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="bg-amber-50 border-b border-amber-200 text-amber-950 px-5 py-2.5 text-xs sm:text-sm"
            >
              <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
                <span>{authError}</span>
                <button
                  type="button"
                  onClick={() => setAuthError(null)}
                  className="text-xs font-semibold text-amber-900 hover:underline whitespace-nowrap shrink-0"
                >
                  Dismiss
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main Content */}
        <main
          id="main-content"
          className="flex-1 max-w-7xl w-full mx-auto px-5 sm:px-8 pt-10 pb-16 sm:pt-16 sm:pb-24 space-y-20"
        >
          {activeRoute.view === 'guides' ? (
            <GuidesIndexPage onNavigate={navigateTo} />
          ) : activeRoute.view === 'guide' ? (
            <GuideArticlePage slug={activeRoute.slug} onNavigate={navigateTo} />
          ) : activeRoute.view === 'about' ? (
            <AboutPage onNavigate={navigateTo} />
          ) : activeRoute.view === 'privacy' ? (
            <PrivacyPolicyPage onNavigate={navigateTo} />
          ) : activeRoute.view === 'terms' ? (
            <TermsPage onNavigate={navigateTo} />
          ) : activeRoute.view === 'contact' ? (
            <ContactPage onNavigate={navigateTo} />
          ) : (
            <>
              {/* Hero & Multi-Friend Location Planner + Live Interactive Map */}
              <section id="planner" className="scroll-mt-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
              {/* Left Column: Headline + Interactive Location Form */}
              <div className="lg:col-span-6 flex flex-col justify-between">
                <div className="max-w-xl">
                  <h1 className="font-display font-bold tracking-[-0.03em] text-slate-950 leading-[1.06] text-[clamp(2.1rem,3.4vw,3.2rem)] text-balance">
                    Your plans. Our midpoint. One perfect meetup.
                  </h1>
                  <p className="mt-4 text-base sm:text-[17px] text-slate-600 max-w-lg leading-relaxed">
                    Enter your locations. We&apos;ll find the perfect place for everyone to meet.
                  </p>
                </div>

                {/* Architectural Planner Form Surface */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runMidpointCalculation();
                  }}
                  className="mt-9 bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-8 shadow-[0_1px_2px_rgba(15,23,42,0.03),0_16px_40px_-16px_rgba(15,23,42,0.07)] space-y-6"
                >
                  <div className="space-y-4">
                    <AnimatePresence initial={false}>
                      {participants.map((p, idx) => (
                        <motion.div
                          key={p.id}
                          initial={{ opacity: 0, y: -8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6, transition: { duration: 0.16 } }}
                          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                        >
                          <LocationAutocompleteInput
                            participant={p}
                            index={idx}
                            canRemove={participants.length > 2}
                            defaultTravelMode={defaultTravelMode}
                            onUpdate={handleUpdateParticipant}
                            onRemove={handleRemoveParticipant}
                          />
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>

                  {/* Add Friend + Global Travel Preference */}
                  <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={handleAddParticipant}
                      disabled={participants.length >= 6}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-950 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add another location
                      {participants.length >= 6 && ' (max 6)'}
                    </button>

                    <div className="flex items-center gap-0.5 bg-slate-100/80 p-1 rounded-lg">
                      {PRIMARY_TRAVEL_MODES.map(({ id, label, Icon }) => {
                        const active = defaultTravelMode === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => handleGlobalTravelModeChange(id)}
                            className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                              active
                                ? 'text-slate-950'
                                : 'text-slate-500 hover:text-slate-900'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="global-travel-mode"
                                transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                                className="absolute inset-0 bg-white rounded-md shadow-xs"
                              />
                            )}
                            <span className="relative z-10 inline-flex items-center gap-1.5">
                              <Icon className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">{label}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <AnimatePresence>
                    {plannerError && (
                      <motion.div
                        role="alert"
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                        className="text-xs text-rose-700 bg-rose-50/80 border border-rose-200 rounded-xl px-4 py-3"
                      >
                        {plannerError}
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <AnimatePresence>
                    {needsRecalc && hasResults && (
                      <motion.div
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                        className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 flex items-center justify-between gap-3"
                      >
                        <span>Locations or travel modes changed.</span>
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:text-indigo-700 whitespace-nowrap"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Recalculate
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Primary CTA */}
                  <motion.button
                    type="submit"
                    disabled={isCalculating}
                    whileHover={isCalculating ? undefined : { y: -1 }}
                    whileTap={isCalculating ? undefined : { scale: 0.99 }}
                    transition={{ duration: 0.15 }}
                    className="group w-full py-3.5 px-6 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60 transition-colors flex items-center justify-center gap-2 whitespace-nowrap shadow-xs"
                  >
                    {isCalculating ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Calculating fairest midpoint...
                      </>
                    ) : (
                      <>
                        Find Our Midpoint
                        <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                      </>
                    )}
                  </motion.button>
                </form>
              </div>

              {/* Right Column: Live Interactive Map */}
              <div
                id="map"
                className="lg:col-span-6 flex flex-col scroll-mt-24"
              >
                <InteractiveMidwayMap
                  participants={participants}
                  activeArea={activeArea}
                  geographicMidpoint={geographicMidpoint}
                  places={places}
                  selectedPlace={selectedPlace}
                  routes={routes}
                  isLoadingRoutes={isLoadingRoutes}
                  useFallbackMap={mapQuotaExceeded}
                  onSelectPlace={handleSelectPlace}
                />
              </div>
            </div>

            {/* Quiet Editorial Overview Strip (Pre-calculation landing context) */}
            {!hasResults && (
              <div className="mt-16 pt-10 border-t border-slate-200/80 grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-12">
                {[
                  {
                    step: '01',
                    title: 'Fair travel times',
                    desc: 'Compares real road and public transport times for every participant so no one takes an unfair detour.',
                  },
                  {
                    step: '02',
                    title: 'Practical meeting hubs',
                    desc: 'Ranks accessible neighborhoods and transit-connected areas instead of dropping a pin on an empty midpoint.',
                  },
                  {
                    step: '03',
                    title: 'Curated nearby places',
                    desc: 'Explore top-rated restaurants, sports turfs, cafes, and hangout spots around the hub and share in one tap.',
                  },
                ].map((item) => (
                  <div key={item.step}>
                    <div className="font-mono text-xs text-slate-500 tabular-nums">{item.step}</div>
                    <h2 className="mt-2 font-display text-base font-semibold text-slate-950">
                      {item.title}
                    </h2>
                    <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{item.desc}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Selected Meetup Venue + Comparison + Places (Displayed directly below the map once calculated) */}
          {hasResults && activeArea && (
            <Suspense
              fallback={
                <div className="py-12 flex items-center justify-center text-sm text-slate-600 gap-2">
                  <Loader2 className="w-4 h-4 text-indigo-600 animate-spin" />
                  Loading midpoint results...
                </div>
              }
            >
              <motion.div
                ref={resultsRef}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28 }}
                className="space-y-16"
              >
                {/* Selected Meetup Venue & Direct Google Maps Location Sharing */}
                <MeetupShareCard
                  area={activeArea}
                  selectedPlace={selectedPlace}
                  participants={participants}
                  routes={routes}
                />

                {/* Compare Travel Convenience Section */}
                <TravelComparisonSection
                  candidates={candidates}
                  activeAreaId={activeArea.id}
                  onSelectArea={handleSelectArea}
                />

                {/* Explore Nearby Places + Smart Filters + Surprise Us */}
                <PlaceExplorerSection
                  areaName={activeArea.name}
                  places={places}
                  activeCategory={activeCategory}
                  isLoadingPlaces={isLoadingPlaces}
                  placesError={placesError}
                  selectedPlaceId={selectedPlace?.id || null}
                  favoritePlaceIds={favoritePlaceIds}
                  travelMode={defaultTravelMode}
                  maxDistanceMeters={maxDistanceMeters}
                  onCategoryChange={handleCategoryChange}
                  onMaxDistanceChange={handleMaxDistanceChange}
                  onTravelModeChange={handleGlobalTravelModeChange}
                  onSelectPlace={handleSelectPlace}
                  onToggleFavorite={handleToggleFavorite}
                  onRetryPlaces={() =>
                    void refreshPlaces(
                      activeArea,
                      activeCategory,
                      maxDistanceMeters,
                      defaultTravelMode,
                      true
                    )
                  }
                />
              </motion.div>
            </Suspense>
          )}

              {/* Rich Original Publisher Content: Methodology, Meetup Guides & FAQ */}
              <PublisherEditorialSections onNavigate={navigateTo} />

              {/* Single non-intrusive Google AdSense slot placed well below original publisher content */}
              <GoogleAdBanner />
            </>
          )}
        </main>

        {/* Quiet Editorial Footer with Publisher & Policy Links */}
        <footer className="border-t border-slate-200/80 bg-white mt-auto">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 py-8 space-y-5 text-xs text-slate-500">
            <div className="flex flex-col md:flex-row items-center justify-between gap-4">
              <div className="flex flex-wrap items-center justify-center md:justify-start gap-x-3 gap-y-1">
                <a
                  href="/"
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    navigateTo('/');
                  }}
                  className="inline-flex items-center gap-2 font-display font-semibold text-slate-900"
                >
                  <MidwayLogoMark className="w-4 h-4 text-slate-900" />
                  <span>Midway</span>
                </a>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <FooterCreditLoop />
              </div>

              <nav
                aria-label="Footer navigation"
                className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 font-medium text-slate-600"
              >
                <a
                  href="/guides"
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    navigateTo('/guides');
                  }}
                  className="hover:text-slate-950 transition-colors"
                >
                  Guides
                </a>
                <a
                  href="/about"
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    navigateTo('/about');
                  }}
                  className="hover:text-slate-950 transition-colors"
                >
                  About
                </a>
                <a
                  href="/privacy-policy"
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    navigateTo('/privacy-policy');
                  }}
                  className="hover:text-slate-950 transition-colors"
                >
                  Privacy Policy
                </a>
                <a
                  href="/terms"
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    navigateTo('/terms');
                  }}
                  className="hover:text-slate-950 transition-colors"
                >
                  Terms
                </a>
                <a
                  href="/contact"
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    navigateTo('/contact');
                  }}
                  className="hover:text-slate-950 transition-colors"
                >
                  Contact
                </a>
              </nav>
            </div>

            <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>© {new Date().getFullYear()} Intelheavn. All rights reserved.</span>
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
                <span>Powered by Google Maps Platform &amp; OpenStreetMap</span>
                <span aria-hidden="true">·</span>
                <a
                  href="https://maps.google.com/help/terms_maps/?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-slate-900 transition-colors"
                >
                  Google Maps Terms
                </a>
                <span aria-hidden="true">·</span>
                <a
                  href="https://policies.google.com/technologies/partner-sites"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-slate-900 transition-colors"
                >
                  How Google uses data
                </a>
              </div>
            </div>
          </div>
        </footer>

        {/* Saved Favorites & History Drawer (code-split, mounted on first open) */}
        {hasOpenedDrawer && (
          <Suspense fallback={null}>
            <SavedFavoritesDrawer
              open={favoritesOpen}
              activeTab={drawerTab}
              onTabChange={setDrawerTab}
              user={user}
              favorites={favorites}
              isLoading={isLoadingFavorites}
              history={history}
              isLoadingHistory={isLoadingHistory}
              onClose={() => setFavoritesOpen(false)}
              onSignIn={() => void handleSignIn()}
              onSignOut={() => void handleSignOut()}
              onRemoveFavorite={(fav) => void handleRemoveFavoriteRecord(fav)}
              onOpenHistoryItem={handleOpenHistoryItem}
              onDeleteHistoryItem={(item) => void handleDeleteHistoryItem(item)}
            />
          </Suspense>
        )}
      </div>
    </APIProvider>
    </MotionConfig>
  );
}

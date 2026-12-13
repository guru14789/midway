import { useCallback, useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { fetchFallbackAutocomplete } from '../services/mapsApi';

export interface AutocompleteItem {
  id: string;
  mainText: string;
  secondaryText: string;
  source: 'google' | 'osm';
  googleSuggestion?: google.maps.places.AutocompleteSuggestion;
  osmLocation?: {
    lat: number;
    lng: number;
    formattedAddress: string;
  };
}

export interface UseAutocompleteSuggestionsReturn {
  suggestions: AutocompleteItem[];
  isLoading: boolean;
  error: Error | null;
  isRateLimited: boolean;
  retry: () => void;
  resetSession: () => void;
}

const MIN_QUERY_LENGTH = 3;
const DEBOUNCE_MS = 450;
const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 80;
const GOOGLE_QUOTA_COOLDOWN_MS = 10 * 60 * 1000;

interface CachedEntry {
  suggestions: AutocompleteItem[];
  expiresAt: number;
}

// Shared module-level cache & Google quota circuit breaker across all participant inputs
const SUGGESTION_CACHE = new Map<string, CachedEntry>();
let googleAutocompleteCooldownUntil = 0;

function getCachedSuggestions(key: string): AutocompleteItem[] | null {
  const entry = SUGGESTION_CACHE.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    SUGGESTION_CACHE.delete(key);
    return null;
  }
  return entry.suggestions;
}

function setCachedSuggestions(key: string, suggestions: AutocompleteItem[]): void {
  if (SUGGESTION_CACHE.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = SUGGESTION_CACHE.keys().next().value;
    if (oldestKey !== undefined) {
      SUGGESTION_CACHE.delete(oldestKey);
    }
  }
  SUGGESTION_CACHE.set(key, {
    suggestions,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

function isRateLimitOrQuotaError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  const status =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  const hay = `${message} ${status}`;
  return (
    hay.includes('RESOURCE_EXHAUSTED') ||
    hay.includes('OVER_QUERY_LIMIT') ||
    hay.includes('429') ||
    hay.toLowerCase().includes('quota') ||
    hay.toLowerCase().includes('rate limit') ||
    hay.toLowerCase().includes('too many requests')
  );
}

function mapGoogleSuggestions(
  raw: google.maps.places.AutocompleteSuggestion[]
): AutocompleteItem[] {
  const items: AutocompleteItem[] = [];
  for (const s of raw) {
    const pred = s.placePrediction;
    if (!pred) continue;
    items.push({
      id: pred.placeId || pred.text.text,
      mainText: pred.mainText?.text || pred.text.text,
      secondaryText: pred.secondaryText?.text || '',
      source: 'google',
      googleSuggestion: s,
    });
  }
  return items;
}

async function fetchOsmItems(query: string): Promise<AutocompleteItem[]> {
  const freeItems = await fetchFallbackAutocomplete(query);
  return freeItems.map((item) => ({
    id: item.id,
    mainText: item.mainText,
    secondaryText: item.secondaryText,
    source: 'osm',
    osmLocation: {
      lat: item.lat,
      lng: item.lng,
      formattedAddress: item.formattedAddress,
    },
  }));
}

/**
 * Quota-resilient debounced autocomplete hook:
 * - Uses Google Places API (New) when available and under quota
 * - Automatically falls back to free OpenStreetMap (Photon/Nominatim) via /api/maps/autocomplete
 *   when Google Places returns 429/quota exceeded or is unavailable — zero billing required
 * - 3-character minimum, 450ms debounce, and shared 10-minute cache
 */
export function useAutocompleteSuggestions(
  inputString: string,
  enabled = true
): UseAutocompleteSuggestionsReturn {
  const placesLib = useMapsLibrary('places');

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);

  const [suggestions, setSuggestions] = useState<AutocompleteItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [isRateLimited, setIsRateLimited] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const trimmed = inputString.trim();
  const normalizedKey = trimmed.toLowerCase();

  useEffect(() => {
    if (!enabled) {
      setSuggestions([]);
      setIsLoading(false);
      return;
    }

    if (trimmed.length < MIN_QUERY_LENGTH) {
      lastFetchedKeyRef.current = null;
      setSuggestions((prev) => (prev.length > 0 ? [] : prev));
      setError(null);
      setIsRateLimited(false);
      setIsLoading(false);
      return;
    }

    // Serve immediately from cache if available (zero API calls on backspace/re-focus)
    const cached = getCachedSuggestions(normalizedKey);
    if (cached) {
      lastFetchedKeyRef.current = `${normalizedKey}::${retryCount}`;
      setSuggestions(cached);
      setError(null);
      setIsRateLimited(false);
      setIsLoading(false);
      return;
    }

    const requestKey = `${normalizedKey}::${retryCount}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    // Clear stale suggestions from any prior query while the debounce timer is pending
    setSuggestions((prev) => (prev.length > 0 ? [] : prev));

    let cancelled = false;
    let completed = false;

    const runFreeFallback = async () => {
      try {
        const items = await fetchOsmItems(trimmed);
        if (cancelled) return;
        completed = true;
        if (items.length > 0) {
          setCachedSuggestions(normalizedKey, items);
        }
        setSuggestions(items);
        setError(null);
        setIsRateLimited(false);
        setIsLoading(false);
      } catch (fallbackErr: unknown) {
        if (cancelled) return;
        completed = true;
        setSuggestions([]);
        setIsLoading(false);
        const message = fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
        setError(fallbackErr instanceof Error ? fallbackErr : new Error(message));
      }
    };

    const timerId = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;
      setIsLoading(true);
      setError(null);
      setIsRateLimited(false);

      const useGoogle = Boolean(placesLib) && Date.now() >= googleAutocompleteCooldownUntil;

      if (!useGoogle) {
        void runFreeFallback();
        return;
      }

      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib!;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }

      const request: google.maps.places.AutocompleteRequest = {
        input: trimmed,
        sessionToken: sessionTokenRef.current,
      };

      AutocompleteSuggestion.fetchAutocompleteSuggestions(request)
        .then((res) => {
          if (cancelled) return;
          completed = true;
          const items = mapGoogleSuggestions(res.suggestions || []);
          setCachedSuggestions(normalizedKey, items);
          setSuggestions(items);
          setIsLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          if (isRateLimitOrQuotaError(err)) {
            googleAutocompleteCooldownUntil = Date.now() + GOOGLE_QUOTA_COOLDOWN_MS;
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          // Seamlessly fall back to free OpenStreetMap autocomplete instead of showing a dead 429 error
          void runFreeFallback();
        });
    }, DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (!completed) {
        if (lastFetchedKeyRef.current === requestKey) {
          lastFetchedKeyRef.current = null;
        }
        setIsLoading(false);
      }
    };
  }, [placesLib, trimmed, normalizedKey, enabled, retryCount]);

  const retry = useCallback(() => {
    lastFetchedKeyRef.current = null;
    setError(null);
    setIsRateLimited(false);
    setRetryCount((c) => c + 1);
  }, []);

  const resetSession = useCallback(() => {
    sessionTokenRef.current = null;
    lastFetchedKeyRef.current = null;
    setError(null);
    setIsRateLimited(false);
    setSuggestions([]);
    setIsLoading(false);
  }, []);

  return {
    suggestions,
    isLoading,
    error,
    isRateLimited,
    retry,
    resetSession,
  };
}

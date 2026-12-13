import express from 'express';
import type { Request, Response } from 'express';
import {
  osmAutocomplete,
  osmComputeRoute,
  osmComputeRouteMatrix,
  osmGeocode,
  osmNearbyPlaces,
} from './osmFallback.js';

const SOLUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';

const PHOTO_URI_CACHE = new Map<string, { uri: string; expiresAt: number }>();
const PHOTO_CACHE_TTL_MS = 20 * 60 * 1000;

interface CachedGeocodeResult {
  lat: number;
  lng: number;
  formattedAddress: string;
  shortName: string;
  placeId: string;
  expiresAt: number;
}
const GEOCODE_CACHE = new Map<string, CachedGeocodeResult>();
const GEOCODE_CACHE_TTL_MS = 15 * 60 * 1000;

const AUTOCOMPLETE_CACHE = new Map<
  string,
  { items: Awaited<ReturnType<typeof osmAutocomplete>>; expiresAt: number }
>();
const AUTOCOMPLETE_CACHE_TTL_MS = 10 * 60 * 1000;

const PLACES_CACHE = new Map<string, { places: unknown[]; expiresAt: number }>();
const PLACES_CACHE_TTL_MS = 15 * 60 * 1000;

const MIDPOINT_CACHE = new Map<string, { payload: unknown; expiresAt: number }>();
const MIDPOINT_CACHE_TTL_MS = 15 * 60 * 1000;

// Per-service cooldown after Google Maps returns HTTP 429 / quota exceeded so we
// immediately use free OpenStreetMap fallbacks instead of waiting on doomed 429 requests.
const GOOGLE_QUOTA_COOLDOWN_MS = 10 * 60 * 1000;
const googleCooldownUntil: Record<'geocode' | 'places' | 'routes' | 'photo', number> = {
  geocode: 0,
  places: 0,
  routes: 0,
  photo: 0,
};

function isGoogleCoolingDown(service: 'geocode' | 'places' | 'routes' | 'photo'): boolean {
  return Date.now() < googleCooldownUntil[service];
}

function markGoogleQuotaHit(service: 'geocode' | 'places' | 'routes' | 'photo'): void {
  googleCooldownUntil[service] = Date.now() + GOOGLE_QUOTA_COOLDOWN_MS;
}

function getMapsApiKey(): string {
  return process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || '';
}

interface LatLng {
  lat: number;
  lng: number;
}

interface RawPlace {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  shortFormattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  priceRange?: {
    startPrice?: { currencyCode?: string; units?: string };
    endPrice?: { currencyCode?: string; units?: string };
  };
  currentOpeningHours?: {
    openNow?: boolean;
    weekdayDescriptions?: string[];
  };
  regularOpeningHours?: {
    openNow?: boolean;
    weekdayDescriptions?: string[];
  };
  photos?: Array<{
    name?: string;
    authorAttributions?: Array<{ displayName?: string; uri?: string }>;
  }>;
  primaryType?: string;
  primaryTypeDisplayName?: { text?: string };
  types?: string[];
  websiteUri?: string;
  googleMapsUri?: string;
  googleMapsLinks?: {
    directionsUri?: string;
    placeUri?: string;
  };
}

const VALID_TRAVEL_MODES = new Set(['DRIVE', 'TRANSIT', 'WALK', 'BICYCLE', 'TWO_WHEELER']);

const CATEGORY_INCLUDED_TYPES: Record<string, string[]> = {
  all: [
    'restaurant',
    'cafe',
    'bakery',
    'ice_cream_shop',
    'bowling_alley',
    'movie_theater',
    'amusement_center',
    'amusement_park',
    'park',
    'shopping_mall',
    'museum',
    'tourist_attraction',
  ],
  food: [
    'restaurant',
    'cafe',
    'coffee_shop',
    'bakery',
    'ice_cream_shop',
    'dessert_shop',
  ],
  entertainment: [
    'bowling_alley',
    'movie_theater',
    'amusement_center',
    'amusement_park',
    'video_arcade',
    'sports_complex',
    'athletic_field',
    'night_club',
    'karaoke',
    'performing_arts_theater',
  ],
  hangout: [
    'park',
    'shopping_mall',
    'plaza',
    'cafe',
    'bar',
    'garden',
    'tourist_attraction',
    'beach',
  ],
  activities: [
    'museum',
    'art_gallery',
    'sports_complex',
    'athletic_field',
    'gym',
    'zoo',
    'aquarium',
    'hiking_area',
    'national_park',
    'bowling_alley',
  ],
};

const PLACE_FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.shortFormattedAddress',
  'places.location',
  'places.rating',
  'places.userRatingCount',
  'places.priceLevel',
  'places.priceRange',
  'places.currentOpeningHours',
  'places.regularOpeningHours',
  'places.photos',
  'places.primaryType',
  'places.primaryTypeDisplayName',
  'places.types',
  'places.websiteUri',
  'places.googleMapsUri',
  'places.googleMapsLinks',
].join(',');

function haversineMeters(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinDLng * sinDLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function isValidLatLng(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function sanitizeHttpUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function isAllowedGooglePhotoUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host.endsWith('.googleusercontent.com') ||
      host === 'googleusercontent.com' ||
      host.endsWith('.googleapis.com') ||
      host.endsWith('.gstatic.com')
    );
  } catch {
    return false;
  }
}

function sphericalCentroid(points: LatLng[]): LatLng {
  if (points.length === 0) return { lat: 0, lng: 0 };
  let x = 0;
  let y = 0;
  let z = 0;
  for (const p of points) {
    const latRad = (p.lat * Math.PI) / 180;
    const lngRad = (p.lng * Math.PI) / 180;
    x += Math.cos(latRad) * Math.cos(lngRad);
    y += Math.cos(latRad) * Math.sin(lngRad);
    z += Math.sin(latRad);
  }
  const n = points.length;
  x /= n;
  y /= n;
  z /= n;
  const centralLng = Math.atan2(y, x);
  const centralSquareRoot = Math.sqrt(x * x + y * y);
  const centralLat = Math.atan2(z, centralSquareRoot);
  const lat = (centralLat * 180) / Math.PI;
  const lng = (centralLng * 180) / Math.PI;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return points[0];
  }
  return { lat, lng };
}

function parseDurationSeconds(duration?: string): number | null {
  if (!duration || typeof duration !== 'string') return null;
  const match = duration.match(/^(\d+(?:\.\d+)?)s$/);
  return match ? Math.round(Number(match[1])) : null;
}

function inferCategory(
  primaryType: string | undefined,
  types: string[] = []
): 'food' | 'entertainment' | 'hangout' | 'activities' {
  const all = [primaryType || '', ...types].map((t) => t.toLowerCase());
  const hasAny = (list: string[]) => all.some((t) => list.some((k) => t.includes(k)));
  if (
    hasAny([
      'bowling',
      'movie_theater',
      'cinema',
      'amusement',
      'arcade',
      'karaoke',
      'escape',
      'night_club',
      'theater',
    ])
  ) {
    return 'entertainment';
  }
  if (
    hasAny([
      'museum',
      'art_gallery',
      'sports',
      'athletic',
      'zoo',
      'aquarium',
      'hiking',
      'kart',
      'adventure',
      'stadium',
    ])
  ) {
    return 'activities';
  }
  if (
    hasAny([
      'park',
      'beach',
      'shopping_mall',
      'plaza',
      'garden',
      'scenic',
      'tourist_attraction',
      'point_of_interest',
    ]) &&
    !hasAny(['restaurant', 'cafe', 'coffee', 'bakery', 'ice_cream', 'food', 'dessert'])
  ) {
    return 'hangout';
  }
  if (
    hasAny([
      'restaurant',
      'cafe',
      'coffee',
      'bakery',
      'ice_cream',
      'dessert',
      'food',
      'bistro',
      'bar',
      'meal',
    ])
  ) {
    return 'food';
  }
  return 'hangout';
}

function mapPriceInfo(place: RawPlace): {
  budgetTier: 'free' | 'under_200' | '200_500' | '500_1000' | '1000_plus' | null;
  priceDisplay: string;
} {
  const types = [place.primaryType || '', ...(place.types || [])];
  const isTypicallyFree = types.some((t) =>
    ['park', 'beach', 'plaza', 'garden', 'hiking_area'].includes(t)
  );

  if (place.priceRange?.startPrice?.units || place.priceRange?.endPrice?.units) {
    const start = Number(place.priceRange.startPrice?.units || 0);
    const end = Number(place.priceRange.endPrice?.units || start);
    const curr = place.priceRange.startPrice?.currencyCode || 'INR';
    if (curr === 'INR') {
      const avg = end > 0 ? (start + end) / 2 : start;
      if (avg <= 0) return { budgetTier: 'free', priceDisplay: 'Free' };
      if (avg < 200) return { budgetTier: 'under_200', priceDisplay: `₹${start}–₹${end || start}` };
      if (avg <= 500) return { budgetTier: '200_500', priceDisplay: `₹${start}–₹${end || start}` };
      if (avg <= 1000) return { budgetTier: '500_1000', priceDisplay: `₹${start}–₹${end || start}` };
      return { budgetTier: '1000_plus', priceDisplay: `₹${start}–₹${end || start}` };
    }
    const symbol = curr === 'USD' ? '$' : curr === 'EUR' ? '€' : curr === 'GBP' ? '£' : `${curr} `;
    const display = end && end !== start ? `${symbol}${start}–${symbol}${end}` : `${symbol}${start}`;
    if (place.priceLevel === 'PRICE_LEVEL_FREE') return { budgetTier: 'free', priceDisplay: 'Free' };
    if (place.priceLevel === 'PRICE_LEVEL_INEXPENSIVE') return { budgetTier: 'under_200', priceDisplay: display };
    if (place.priceLevel === 'PRICE_LEVEL_MODERATE') return { budgetTier: '200_500', priceDisplay: display };
    if (place.priceLevel === 'PRICE_LEVEL_EXPENSIVE') return { budgetTier: '500_1000', priceDisplay: display };
    if (place.priceLevel === 'PRICE_LEVEL_VERY_EXPENSIVE') return { budgetTier: '1000_plus', priceDisplay: display };
    return { budgetTier: '200_500', priceDisplay: display };
  }

  switch (place.priceLevel) {
    case 'PRICE_LEVEL_FREE':
      return { budgetTier: 'free', priceDisplay: 'Free' };
    case 'PRICE_LEVEL_INEXPENSIVE':
      return { budgetTier: 'under_200', priceDisplay: 'Under ₹200' };
    case 'PRICE_LEVEL_MODERATE':
      return { budgetTier: '200_500', priceDisplay: '₹200–₹500' };
    case 'PRICE_LEVEL_EXPENSIVE':
      return { budgetTier: '500_1000', priceDisplay: '₹500–₹1,000' };
    case 'PRICE_LEVEL_VERY_EXPENSIVE':
      return { budgetTier: '1000_plus', priceDisplay: '₹1,000+' };
    default:
      if (isTypicallyFree) {
        return { budgetTier: 'free', priceDisplay: 'Free entry' };
      }
      return { budgetTier: null, priceDisplay: '' };
  }
}

function estimateMinutesFromMidpoint(distanceMeters: number, travelMode: string): number {
  const speedsMps: Record<string, number> = {
    WALK: 1.35,
    BICYCLE: 4.2,
    TWO_WHEELER: 7.5,
    TRANSIT: 6.5,
    DRIVE: 8.5,
  };
  const speed = speedsMps[travelMode] || 7.5;
  return Math.max(1, Math.round(distanceMeters / speed / 60));
}

function normalizePlace(
  raw: RawPlace,
  center: LatLng,
  travelMode: string
) {
  if (!raw.id || !isValidLatLng(raw.location?.latitude, raw.location?.longitude)) return null;
  const loc = { lat: raw.location!.latitude!, lng: raw.location!.longitude! };
  const distanceMeters = Math.round(haversineMeters(center, loc));
  const category = inferCategory(raw.primaryType, raw.types);
  const price = mapPriceInfo(raw);
  const firstPhoto = raw.photos?.[0];
  const openingHours = raw.currentOpeningHours || raw.regularOpeningHours;

  return {
    id: raw.id,
    name: raw.displayName?.text || 'Unnamed Place',
    address: raw.formattedAddress || raw.shortFormattedAddress || '',
    shortAddress: raw.shortFormattedAddress || raw.formattedAddress || '',
    location: loc,
    category,
    primaryType: raw.primaryType || '',
    primaryTypeLabel:
      raw.primaryTypeDisplayName?.text ||
      (raw.primaryType ? raw.primaryType.replace(/_/g, ' ') : category),
    types: raw.types || [],
    rating: typeof raw.rating === 'number' ? raw.rating : null,
    userRatingCount: typeof raw.userRatingCount === 'number' ? raw.userRatingCount : null,
    priceLevel: raw.priceLevel || null,
    budgetTier: price.budgetTier,
    priceDisplay: price.priceDisplay,
    openNow: typeof openingHours?.openNow === 'boolean' ? openingHours.openNow : null,
    weekdayDescriptions: openingHours?.weekdayDescriptions || [],
    photoName: firstPhoto?.name || null,
    photoAttributions: (firstPhoto?.authorAttributions || [])
      .map((a) => {
        const safeUri = sanitizeHttpUrl(a.uri);
        return a.displayName && safeUri ? { displayName: a.displayName, uri: safeUri } : null;
      })
      .filter((a): a is { displayName: string; uri: string } => a !== null),
    websiteUri: sanitizeHttpUrl(raw.websiteUri),
    googleMapsUri:
      sanitizeHttpUrl(raw.googleMapsUri) ||
      `https://www.google.com/maps/search/?api=1&query=${loc.lat},${loc.lng}&query_place_id=${encodeURIComponent(raw.id)}`,
    directionsUri:
      sanitizeHttpUrl(raw.googleMapsLinks?.directionsUri) ||
      `https://www.google.com/maps/dir/?api=1&destination=${loc.lat},${loc.lng}&destination_place_id=${encodeURIComponent(raw.id)}`,
    distanceFromMidpointMeters: distanceMeters,
    estimatedMinutesFromMidpoint: estimateMinutesFromMidpoint(distanceMeters, travelMode),
  };
}

function isQuotaError(status: number, payload: unknown): boolean {
  if (status === 429) return true;
  const obj = payload as { error?: { status?: string; message?: string }; status?: string } | null;
  const errStatus = obj?.error?.status || obj?.status || '';
  const errMsg = obj?.error?.message || '';
  return (
    errStatus === 'RESOURCE_EXHAUSTED' ||
    errStatus === 'OVER_QUERY_LIMIT' ||
    errMsg.toLowerCase().includes('quota')
  );
}

async function fetchNearbyPlaces(
  apiKey: string,
  center: LatLng,
  radiusMeters: number,
  includedTypes: string[],
  maxResultCount = 20
): Promise<{ places: RawPlace[]; quotaExceeded?: boolean; error?: string }> {
  const clampedRadius = Math.min(50000, Math.max(500, radiusMeters));
  const resp = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': PLACE_FIELD_MASK,
      'X-Goog-Maps-Solution-ID': SOLUTION_ID,
    },
    body: JSON.stringify({
      includedTypes,
      maxResultCount: Math.min(20, Math.max(1, maxResultCount)),
      rankPreference: 'POPULARITY',
      locationRestriction: {
        circle: {
          center: { latitude: center.lat, longitude: center.lng },
          radius: clampedRadius,
        },
      },
    }),
  });

  const data = (await resp.json().catch(() => ({}))) as {
    places?: RawPlace[];
    error?: { message?: string; status?: string };
  };

  if (!resp.ok) {
    if (isQuotaError(resp.status, data)) {
      return { places: [], quotaExceeded: true, error: 'Google Maps Platform quota reached.' };
    }
    return {
      places: [],
      error: data.error?.message || `Places Nearby Search failed (${resp.status})`,
    };
  }
  return { places: data.places || [] };
}

async function fetchTextSearchPlaces(
  apiKey: string,
  center: LatLng,
  radiusMeters: number,
  textQuery: string,
  pageSize = 10,
  minRating?: number
): Promise<{ places: RawPlace[]; quotaExceeded?: boolean; error?: string }> {
  const clampedRadius = Math.min(50000, Math.max(500, radiusMeters));
  const body: Record<string, unknown> = {
    textQuery,
    pageSize: Math.min(20, Math.max(1, pageSize)),
    locationBias: {
      circle: {
        center: { latitude: center.lat, longitude: center.lng },
        radius: clampedRadius,
      },
    },
  };
  if (typeof minRating === 'number') {
    body.minRating = minRating;
  }

  const resp = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': PLACE_FIELD_MASK,
      'X-Goog-Maps-Solution-ID': SOLUTION_ID,
    },
    body: JSON.stringify(body),
  });

  const data = (await resp.json().catch(() => ({}))) as {
    places?: RawPlace[];
    error?: { message?: string; status?: string };
  };

  if (!resp.ok) {
    if (isQuotaError(resp.status, data)) {
      return { places: [], quotaExceeded: true, error: 'Google Maps Platform quota reached.' };
    }
    return {
      places: [],
      error: data.error?.message || `Places Text Search failed (${resp.status})`,
    };
  }
  return { places: data.places || [] };
}

function mostRatedScore(place: { rating: number | null; userRatingCount: number | null }): number {
  const rating = place.rating ?? 0;
  const count = place.userRatingCount ?? 0;
  if (rating <= 0) return 0;
  return rating * Math.log10(count + 10);
}

function isTurfPlace(place: { name: string; primaryType: string; primaryTypeLabel: string; types: string[] }): boolean {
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

async function reverseGeocodeAreaLabel(
  apiKey: string,
  loc: LatLng
): Promise<{ name: string; subtitle: string; quotaExceeded?: boolean }> {
  const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${loc.lat},${loc.lng}&result_type=neighborhood|sublocality|locality|point_of_interest&key=${encodeURIComponent(apiKey)}`;
  const resp = await fetch(url);
  const data = (await resp.json().catch(() => ({}))) as {
    status?: string;
    results?: Array<{
      formatted_address?: string;
      address_components?: Array<{ long_name: string; types: string[] }>;
    }>;
  };
  if (isQuotaError(resp.status, data)) {
    return { name: 'Central Area', subtitle: '', quotaExceeded: true };
  }
  const first = data.results?.[0];
  if (!first) {
    return {
      name: `Area near ${loc.lat.toFixed(3)}, ${loc.lng.toFixed(3)}`,
      subtitle: 'Geographic midpoint',
    };
  }
  const comps = first.address_components || [];
  const neighborhood =
    comps.find((c) => c.types.includes('neighborhood'))?.long_name ||
    comps.find((c) => c.types.includes('sublocality_level_1'))?.long_name ||
    comps.find((c) => c.types.includes('sublocality'))?.long_name ||
    comps.find((c) => c.types.includes('locality'))?.long_name;
  const city =
    comps.find((c) => c.types.includes('locality'))?.long_name ||
    comps.find((c) => c.types.includes('administrative_area_level_2'))?.long_name ||
    '';
  return {
    name: neighborhood || first.formatted_address?.split(',')[0] || 'Central Midpoint',
    subtitle: city && city !== neighborhood ? city : first.formatted_address || '',
  };
}

interface MatrixElement {
  originIndex?: number;
  destinationIndex?: number;
  duration?: string;
  distanceMeters?: number;
  condition?: string;
}

async function computeRouteMatrixForMode(
  apiKey: string,
  origins: LatLng[],
  destinations: LatLng[],
  travelMode: string
): Promise<{ elements: MatrixElement[]; quotaExceeded?: boolean; error?: string }> {
  const body: Record<string, unknown> = {
    origins: origins.map((o) => ({
      waypoint: { location: { latLng: { latitude: o.lat, longitude: o.lng } } },
    })),
    destinations: destinations.map((d) => ({
      waypoint: { location: { latLng: { latitude: d.lat, longitude: d.lng } } },
    })),
    travelMode,
  };
  if (travelMode === 'DRIVE' || travelMode === 'TWO_WHEELER') {
    body.routingPreference = 'TRAFFIC_AWARE';
  }

  const resp = await fetch(
    'https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask':
          'originIndex,destinationIndex,duration,distanceMeters,status,condition',
        'X-Goog-Maps-Solution-ID': SOLUTION_ID,
      },
      body: JSON.stringify(body),
    }
  );

  const rawText = await resp.text();
  let parsed: unknown = [];
  try {
    parsed = JSON.parse(rawText);
  } catch {
    parsed = [];
  }

  if (!resp.ok) {
    if (isQuotaError(resp.status, parsed)) {
      return { elements: [], quotaExceeded: true, error: 'Routes API quota reached.' };
    }
    const errObj = parsed as { error?: { message?: string } };
    return {
      elements: [],
      error: errObj?.error?.message || `Route matrix failed (${resp.status})`,
    };
  }

  const elements = Array.isArray(parsed) ? (parsed as MatrixElement[]) : [];
  return { elements };
}

function extractNeighborhoodFromAddress(address: string): string {
  const parts = address
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 3) return parts[parts.length - 3];
  if (parts.length >= 2) return parts[0];
  return address || 'Meeting Hub';
}

export function createMapsRouter(): express.Router {
  const router = express.Router();

  // 0. Free Autocomplete Proxy (OpenStreetMap Photon + Nominatim, zero billing)
  router.post('/autocomplete', async (req: Request, res: Response) => {
    const { query } = req.body as { query?: string };
    const trimmed = typeof query === 'string' ? query.trim() : '';
    if (trimmed.length < 2 || trimmed.length > 200) {
      res.json({ suggestions: [] });
      return;
    }

    const cacheKey = trimmed.toLowerCase();
    const cached = AUTOCOMPLETE_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ suggestions: cached.items });
      return;
    }

    try {
      const items = await osmAutocomplete(trimmed);
      if (AUTOCOMPLETE_CACHE.size > 200) {
        const oldest = AUTOCOMPLETE_CACHE.keys().next().value;
        if (oldest !== undefined) AUTOCOMPLETE_CACHE.delete(oldest);
      }
      AUTOCOMPLETE_CACHE.set(cacheKey, {
        items,
        expiresAt: Date.now() + AUTOCOMPLETE_CACHE_TTL_MS,
      });
      res.json({ suggestions: items });
    } catch (err) {
      console.error('Free autocomplete proxy error:', err);
      res.json({ suggestions: [] });
    }
  });

  // 1. Geocode & Reverse Geocode Proxy (Google Maps primary + free OSM Nominatim fallback)
  router.post('/geocode', async (req: Request, res: Response) => {
    const apiKey = getMapsApiKey();

    const { address, lat, lng } = req.body as {
      address?: string;
      lat?: number;
      lng?: number;
    };

    try {
      let url = '';
      let cacheKey = '';
      if (typeof lat === 'number' && typeof lng === 'number') {
        if (!isValidLatLng(lat, lng)) {
          res.status(400).json({ error: 'Invalid latitude/longitude coordinates.' });
          return;
        }
        cacheKey = `latlng:${lat.toFixed(4)},${lng.toFixed(4)}`;
        if (apiKey) {
          url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${encodeURIComponent(apiKey)}`;
        }
      } else if (typeof address === 'string' && address.trim().length > 0 && address.trim().length <= 300) {
        const normalizedAddr = address.trim().toLowerCase();
        cacheKey = `addr:${normalizedAddr}`;
        if (apiKey) {
          url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address.trim())}&key=${encodeURIComponent(apiKey)}`;
        }
      } else {
        res.status(400).json({ error: 'Provide either a valid address string or lat/lng coordinates.' });
        return;
      }

      const cached = GEOCODE_CACHE.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        res.json({
          lat: cached.lat,
          lng: cached.lng,
          formattedAddress: cached.formattedAddress,
          shortName: cached.shortName,
          placeId: cached.placeId,
        });
        return;
      }

      const saveAndSend = (payload: {
        lat: number;
        lng: number;
        formattedAddress: string;
        shortName: string;
        placeId: string;
      }) => {
        if (GEOCODE_CACHE.size > 200) {
          const oldest = GEOCODE_CACHE.keys().next().value;
          if (oldest !== undefined) GEOCODE_CACHE.delete(oldest);
        }
        GEOCODE_CACHE.set(cacheKey, {
          ...payload,
          expiresAt: Date.now() + GEOCODE_CACHE_TTL_MS,
        });
        res.json(payload);
      };

      if (apiKey && url && !isGoogleCoolingDown('geocode')) {
        const resp = await fetch(url);
        const data = (await resp.json().catch(() => ({}))) as {
          status?: string;
          error_message?: string;
          results?: Array<{
            place_id?: string;
            formatted_address?: string;
            geometry?: { location?: { lat: number; lng: number } };
            address_components?: Array<{ long_name: string; types: string[] }>;
          }>;
        };

        if (isQuotaError(resp.status, data)) {
          markGoogleQuotaHit('geocode');
        } else if (data.status === 'OK' && data.results && data.results.length > 0) {
          const best = data.results[0];
          const loc = best.geometry?.location;
          if (loc) {
            const comps = best.address_components || [];
            const shortName =
              comps.find((c) => c.types.includes('neighborhood'))?.long_name ||
              comps.find((c) => c.types.includes('sublocality_level_1'))?.long_name ||
              comps.find((c) => c.types.includes('locality'))?.long_name ||
              best.formatted_address?.split(',')[0] ||
              'Selected Location';

            saveAndSend({
              lat: loc.lat,
              lng: loc.lng,
              formattedAddress: best.formatted_address || shortName,
              shortName,
              placeId: best.place_id || '',
            });
            return;
          }
        }
      }

      // Seamless free OpenStreetMap fallback when Google Geocoding quota is reached or returns no hit
      const osmHit = await osmGeocode({ address, lat, lng });
      if (osmHit) {
        saveAndSend(osmHit);
        return;
      }

      res.status(404).json({
        error: 'Location could not be found. Try adding a city or landmark.',
      });
    } catch (err) {
      console.error('Geocode proxy error:', err);
      res.status(502).json({ error: 'Unable to reach Geocoding service.' });
    }
  });

  // 2. Smart Midpoint Engine (Google primary + free OpenStreetMap/OSRM automatic fallback)
  router.post('/midpoint', async (req: Request, res: Response) => {
    const apiKey = getMapsApiKey();

    const { participants, defaultTravelMode } = req.body as {
      participants?: Array<{
        id: string;
        name: string;
        lat: number;
        lng: number;
        color: string;
        travelMode?: string;
      }>;
      defaultTravelMode?: string;
    };

    if (!Array.isArray(participants) || participants.length < 2 || participants.length > 6) {
      res.status(400).json({ error: 'Enter between 2 and 6 valid starting locations.' });
      return;
    }

    for (const p of participants) {
      if (!isValidLatLng(p?.lat, p?.lng)) {
        res.status(400).json({ error: `Invalid coordinates for ${p?.name || 'participant'}.` });
        return;
      }
    }

    const primaryMode = VALID_TRAVEL_MODES.has(defaultTravelMode || '')
      ? (defaultTravelMode as string)
      : 'DRIVE';

    const midpointCacheKey = `${primaryMode}|${participants
      .map((p) => `${p.lat.toFixed(3)},${p.lng.toFixed(3)}:${p.travelMode || primaryMode}`)
      .join(';')}`;
    const cachedMidpoint = MIDPOINT_CACHE.get(midpointCacheKey);
    if (cachedMidpoint && cachedMidpoint.expiresAt > Date.now()) {
      res.json(cachedMidpoint.payload);
      return;
    }

    try {
      const points = participants.map((p) => ({ lat: p.lat, lng: p.lng }));
      const centroid = sphericalCentroid(points);

      const maxSpreadMeters = Math.max(
        ...points.map((pt) => haversineMeters(centroid, pt)),
        800
      );
      const hubSearchRadius = Math.min(15000, Math.max(1800, Math.round(maxSpreadMeters * 0.42)));

      let rawPlaces: RawPlace[] = [];
      let osmFallbackPlaces: Awaited<ReturnType<typeof osmNearbyPlaces>> | null = null;
      let centroidLabel: { name: string; subtitle: string; quotaExceeded?: boolean } = {
        name: 'Central Midpoint',
        subtitle: 'Central area between locations',
      };

      const canUseGooglePlaces = Boolean(apiKey) && !isGoogleCoolingDown('places');
      const canUseGoogleGeocode = Boolean(apiKey) && !isGoogleCoolingDown('geocode');

      const [nearbyRes, geoLabel] = await Promise.all([
        canUseGooglePlaces
          ? fetchNearbyPlaces(
              apiKey,
              centroid,
              hubSearchRadius,
              [
                ...CATEGORY_INCLUDED_TYPES.all,
                'transit_station',
                'subway_station',
                'train_station',
              ],
              20
            )
          : Promise.resolve({ places: [] as RawPlace[], quotaExceeded: true }),
        canUseGoogleGeocode
          ? reverseGeocodeAreaLabel(apiKey, centroid)
          : Promise.resolve({ name: '', subtitle: '', quotaExceeded: true }),
      ]);

      if (nearbyRes.quotaExceeded) {
        markGoogleQuotaHit('places');
        osmFallbackPlaces = await osmNearbyPlaces(
          centroid,
          Math.max(hubSearchRadius, 3500),
          'all',
          primaryMode
        );
      } else {
        rawPlaces = nearbyRes.places || [];
      }

      if (geoLabel.quotaExceeded || !geoLabel.name) {
        if (geoLabel.quotaExceeded) markGoogleQuotaHit('geocode');
        const osmGeo = await osmGeocode({ lat: centroid.lat, lng: centroid.lng });
        if (osmGeo) {
          centroidLabel = {
            name: osmGeo.shortName,
            subtitle: osmGeo.formattedAddress,
          };
        }
      } else {
        centroidLabel = geoLabel;
      }

      const transitPlaces = rawPlaces.filter((pl) =>
        (pl.types || []).some((t) =>
          ['transit_station', 'subway_station', 'train_station', 'bus_station'].includes(t)
        )
      );
      const hangoutPlaces = rawPlaces.filter(
        (pl) =>
          !(pl.types || []).every((t) =>
            ['transit_station', 'subway_station', 'train_station', 'bus_station', 'point_of_interest', 'establishment'].includes(t)
          )
      );

      const minHubSpacing = Math.max(450, Math.min(2500, hubSearchRadius * 0.32));
      const candidateSeed: Array<{
        id: string;
        name: string;
        subtitle: string;
        location: LatLng;
        isGeographicCentroid: boolean;
        hasTransitHub: boolean;
      }> = [];

      const closestHub = rawPlaces
        .filter((p) => isValidLatLng(p.location?.latitude, p.location?.longitude))
        .sort(
          (a, b) =>
            haversineMeters(centroid, {
              lat: a.location!.latitude!,
              lng: a.location!.longitude!,
            }) -
            haversineMeters(centroid, {
              lat: b.location!.latitude!,
              lng: b.location!.longitude!,
            })
        )[0];

      if (closestHub && isValidLatLng(closestHub.location?.latitude, closestHub.location?.longitude)) {
        const hubLoc = {
          lat: closestHub.location!.latitude!,
          lng: closestHub.location!.longitude!,
        };
        const hasTransit = transitPlaces.some(
          (t) =>
            isValidLatLng(t.location?.latitude, t.location?.longitude) &&
            haversineMeters(hubLoc, {
              lat: t.location!.latitude!,
              lng: t.location!.longitude!,
            }) < 1200
        );
        candidateSeed.push({
          id: `hub-${closestHub.id || 'center'}`,
          name: centroidLabel.name || extractNeighborhoodFromAddress(closestHub.formattedAddress || ''),
          subtitle: `Near ${closestHub.displayName?.text || centroidLabel.subtitle || 'Midpoint'}`,
          location: hubLoc,
          isGeographicCentroid: true,
          hasTransitHub: hasTransit,
        });
      } else {
        candidateSeed.push({
          id: 'hub-centroid',
          name: centroidLabel.name || 'Geographic Midpoint',
          subtitle: centroidLabel.subtitle || 'Central area between locations',
          location: centroid,
          isGeographicCentroid: true,
          hasTransitHub: false,
        });
      }

      // Limit candidate hubs to 3 total to reduce Google ComputeRouteMatrix quota burn by 25-40%
      const scoredHubs = [...rawPlaces]
        .filter((p) => isValidLatLng(p.location?.latitude, p.location?.longitude))
        .sort((a, b) => {
          const aTransit = (a.types || []).some((t) => t.includes('station')) ? 2 : 0;
          const bTransit = (b.types || []).some((t) => t.includes('station')) ? 2 : 0;
          const aScore = aTransit + (a.rating || 3.8) + Math.min(2, (a.userRatingCount || 0) / 500);
          const bScore = bTransit + (b.rating || 3.8) + Math.min(2, (b.userRatingCount || 0) / 500);
          return bScore - aScore;
        });

      for (const pl of scoredHubs) {
        if (candidateSeed.length >= 3) break;
        const loc = { lat: pl.location!.latitude!, lng: pl.location!.longitude! };
        const tooClose = candidateSeed.some(
          (existing) => haversineMeters(existing.location, loc) < minHubSpacing
        );
        if (tooClose) continue;
        const areaName = extractNeighborhoodFromAddress(
          pl.shortFormattedAddress || pl.formattedAddress || pl.displayName?.text || ''
        );
        const isTransit =
          (pl.types || []).some((t) => t.includes('station')) ||
          transitPlaces.some(
            (t) =>
              isValidLatLng(t.location?.latitude, t.location?.longitude) &&
              haversineMeters(loc, {
                lat: t.location!.latitude!,
                lng: t.location!.longitude!,
              }) < 1200
          );
        const displayName =
          candidateSeed.some((c) => c.name.toLowerCase() === areaName.toLowerCase())
            ? `${pl.displayName?.text || areaName}`
            : areaName;

        candidateSeed.push({
          id: `hub-${pl.id || candidateSeed.length}`,
          name: displayName,
          subtitle:
            pl.displayName?.text && pl.displayName.text !== displayName
              ? `Around ${pl.displayName.text}`
              : pl.shortFormattedAddress || 'Practical meeting hub',
          location: loc,
          isGeographicCentroid: false,
          hasTransitHub: isTransit,
        });
      }

      if (candidateSeed.length < 3 && osmFallbackPlaces && osmFallbackPlaces.length > 0) {
        for (const pl of osmFallbackPlaces) {
          if (candidateSeed.length >= 3) break;
          const tooClose = candidateSeed.some(
            (existing) => haversineMeters(existing.location, pl.location) < minHubSpacing
          );
          if (tooClose) continue;
          candidateSeed.push({
            id: `hub-${pl.id}`,
            name: pl.name,
            subtitle: pl.shortAddress || 'Nearby meeting hub',
            location: pl.location,
            isGeographicCentroid: false,
            hasTransitHub: false,
          });
        }
      }

      if (candidateSeed.length < 3 && maxSpreadMeters > 2000) {
        for (let i = 0; i < Math.min(2, points.length) && candidateSeed.length < 3; i++) {
          const biasedLoc: LatLng = {
            lat: centroid.lat * 0.72 + points[i].lat * 0.28,
            lng: centroid.lng * 0.72 + points[i].lng * 0.28,
          };
          let labelName = `Alternative Area ${i + 1}`;
          let labelSub = `Along ${participants[i].name}'s corridor`;
          if (apiKey && !isGoogleCoolingDown('geocode')) {
            const label = await reverseGeocodeAreaLabel(apiKey, biasedLoc);
            if (label.quotaExceeded) {
              markGoogleQuotaHit('geocode');
            } else if (label.name) {
              labelName = label.name;
              labelSub = label.subtitle || labelSub;
            }
          }
          if (labelName.startsWith('Alternative Area')) {
            const osmGeo = await osmGeocode({ lat: biasedLoc.lat, lng: biasedLoc.lng });
            if (osmGeo?.shortName) {
              labelName = osmGeo.shortName;
              labelSub = osmGeo.formattedAddress || labelSub;
            }
          }
          candidateSeed.push({
            id: `hub-corridor-${i}`,
            name: labelName,
            subtitle: labelSub,
            location: biasedLoc,
            isGeographicCentroid: false,
            hasTransitHub: false,
          });
        }
      }

      const destinations = candidateSeed.map((c) => c.location);
      const modeGroups: Record<string, number[]> = {};
      participants.forEach((p, idx) => {
        const mode = VALID_TRAVEL_MODES.has(p.travelMode || '')
          ? (p.travelMode as string)
          : primaryMode;
        if (!modeGroups[mode]) modeGroups[mode] = [];
        modeGroups[mode].push(idx);
      });

      const matrixLookup: Record<
        string,
        { durationSeconds: number | null; distanceMeters: number | null; condition: string }
      > = {};

      for (const [mode, pIndices] of Object.entries(modeGroups)) {
        const origins = pIndices.map((idx) => ({
          lat: participants[idx].lat,
          lng: participants[idx].lng,
        }));

        let usedGoogle = false;
        if (apiKey && !isGoogleCoolingDown('routes')) {
          let matrixRes = await computeRouteMatrixForMode(apiKey, origins, destinations, mode);
          if (matrixRes.quotaExceeded) {
            markGoogleQuotaHit('routes');
          } else {
            const hasValidDuration = matrixRes.elements.some(
              (el) => parseDurationSeconds(el.duration) !== null
            );
            if (
              (matrixRes.error || matrixRes.elements.length === 0 || !hasValidDuration) &&
              mode !== 'DRIVE'
            ) {
              const fallbackRes = await computeRouteMatrixForMode(
                apiKey,
                origins,
                destinations,
                'DRIVE'
              );
              if (fallbackRes.quotaExceeded) {
                markGoogleQuotaHit('routes');
              } else if (!fallbackRes.error && fallbackRes.elements.length > 0) {
                matrixRes = fallbackRes;
              }
            }

            if (!isGoogleCoolingDown('routes') && matrixRes.elements.length > 0) {
              usedGoogle = true;
              for (const el of matrixRes.elements) {
                const oIdx = el.originIndex ?? 0;
                const dIdx = el.destinationIndex ?? 0;
                const realParticipantIdx = pIndices[oIdx];
                if (realParticipantIdx === undefined) continue;
                const key = `${realParticipantIdx}:${dIdx}`;
                matrixLookup[key] = {
                  durationSeconds: parseDurationSeconds(el.duration),
                  distanceMeters: typeof el.distanceMeters === 'number' ? el.distanceMeters : null,
                  condition: el.condition || 'ROUTE_NOT_FOUND',
                };
              }
            }
          }
        }

        // Free OSRM + road-factor matrix fallback whenever Google Routes quota is reached
        if (!usedGoogle) {
          const osmMatrix = await osmComputeRouteMatrix(origins, destinations, mode);
          for (const el of osmMatrix) {
            const realParticipantIdx = pIndices[el.originIndex];
            if (realParticipantIdx === undefined) continue;
            const key = `${realParticipantIdx}:${el.destinationIndex}`;
            matrixLookup[key] = {
              durationSeconds: el.durationSeconds,
              distanceMeters: el.distanceMeters,
              condition: el.condition,
            };
          }
        }
      }

      const evaluatedCandidates = candidateSeed.map((cand, dIdx) => {
        const participantMetrics = participants.map((p, pIdx) => {
          const m = matrixLookup[`${pIdx}:${dIdx}`];
          const mode = VALID_TRAVEL_MODES.has(p.travelMode || '')
            ? (p.travelMode as string)
            : primaryMode;
          return {
            participantId: p.id,
            participantName: p.name,
            color: p.color,
            travelMode: mode,
            durationSeconds: m?.durationSeconds ?? null,
            distanceMeters: m?.distanceMeters ?? null,
            condition: m?.condition || 'ROUTE_NOT_FOUND',
          };
        });

        const validDurations = participantMetrics
          .map((m) => m.durationSeconds)
          .filter((d): d is number => typeof d === 'number' && d >= 0);

        const allReachable = validDurations.length === participants.length;
        const totalDurationSeconds = validDurations.reduce((sum, d) => sum + d, 0);
        const avgDurationSeconds =
          validDurations.length > 0 ? Math.round(totalDurationSeconds / validDurations.length) : 0;
        const maxDiffSeconds =
          validDurations.length >= 2
            ? Math.max(...validDurations) - Math.min(...validDurations)
            : 0;

        const imbalanceRatio = avgDurationSeconds > 0 ? maxDiffSeconds / avgDurationSeconds : 1;
        const transitBonus = cand.hasTransitHub ? 6 : 0;
        const reachabilityPenalty = allReachable ? 0 : 40;
        const fairnessScore = Math.max(
          10,
          Math.min(
            100,
            Math.round(100 - imbalanceRatio * 48 - reachabilityPenalty + transitBonus)
          )
        );

        const rankCost =
          (allReachable ? 0 : 100000) +
          maxDiffSeconds * 2.2 +
          avgDurationSeconds * 1.0 -
          (cand.hasTransitHub ? 120 : 0);

        return {
          ...cand,
          isFairest: false,
          totalDurationSeconds,
          avgDurationSeconds,
          maxDiffSeconds,
          fairnessScore,
          allReachable,
          participantMetrics,
          _rankCost: rankCost,
        };
      });

      evaluatedCandidates.sort((a, b) => a._rankCost - b._rankCost);

      const finalCandidates = evaluatedCandidates.map(({ _rankCost, ...rest }, idx) => ({
        ...rest,
        isFairest: idx === 0,
      }));

      const bestLocation = finalCandidates[0]?.location || centroid;

      let normalizedPlaces: Array<NonNullable<ReturnType<typeof normalizePlace>>> =
        osmFallbackPlaces !== null
          ? osmFallbackPlaces
          : hangoutPlaces
              .map((pl) => normalizePlace(pl, bestLocation, primaryMode))
              .filter((p): p is NonNullable<typeof p> => p !== null && p.rating !== null && p.rating > 4)
              .sort((a, b) => mostRatedScore(b) - mostRatedScore(a));

      let placesRadiusMeters = hubSearchRadius;
      if (normalizedPlaces.length < 6 && apiKey && !isGoogleCoolingDown('places')) {
        const expandedRadius = Math.max(hubSearchRadius, 5000);
        const extraRes = await fetchNearbyPlaces(
          apiKey,
          bestLocation,
          expandedRadius,
          CATEGORY_INCLUDED_TYPES.all,
          20
        );
        if (extraRes.quotaExceeded) {
          markGoogleQuotaHit('places');
        } else if (!extraRes.error && extraRes.places.length > 0) {
          placesRadiusMeters = expandedRadius;
          const mergedMap = new Map(normalizedPlaces.map((p) => [p.id, p]));
          for (const pl of extraRes.places) {
            const norm = normalizePlace(pl, bestLocation, primaryMode);
            if (norm && norm.rating !== null && norm.rating > 4 && !mergedMap.has(norm.id)) {
              mergedMap.set(norm.id, norm);
            }
          }
          normalizedPlaces = Array.from(mergedMap.values()).sort(
            (a, b) => mostRatedScore(b) - mostRatedScore(a)
          );
        }
      }

      if (normalizedPlaces.length === 0 && osmFallbackPlaces === null) {
        normalizedPlaces = await osmNearbyPlaces(
          bestLocation,
          Math.max(hubSearchRadius, 4000),
          'all',
          primaryMode
        );
      }

      const responsePayload = {
        geographicMidpoint: centroid,
        searchRadiusMeters: hubSearchRadius,
        placesRadiusMeters,
        candidates: finalCandidates,
        initialPlaces: normalizedPlaces,
      };

      if (MIDPOINT_CACHE.size > 100) {
        const oldest = MIDPOINT_CACHE.keys().next().value;
        if (oldest !== undefined) MIDPOINT_CACHE.delete(oldest);
      }
      MIDPOINT_CACHE.set(midpointCacheKey, {
        payload: responsePayload,
        expiresAt: Date.now() + MIDPOINT_CACHE_TTL_MS,
      });

      res.json(responsePayload);
    } catch (err) {
      console.error('Midpoint calculation error:', err);
      res.status(502).json({ error: 'Unable to calculate midpoint right now. Please try again.' });
    }
  });

  // 3. Nearby Places Discovery by Category & Radius (Cached + Free OpenStreetMap fallback)
  router.post('/places', async (req: Request, res: Response) => {
    const apiKey = getMapsApiKey();

    const { lat, lng, category, radiusMeters, travelMode } = req.body as {
      lat?: number;
      lng?: number;
      category?: string;
      radiusMeters?: number;
      travelMode?: string;
    };

    if (!isValidLatLng(lat, lng)) {
      res.status(400).json({ error: 'Valid center coordinates are required.' });
      return;
    }

    const center: LatLng = { lat: lat as number, lng: lng as number };
    const cat = category && CATEGORY_INCLUDED_TYPES[category] ? category : 'all';
    const radius = Math.min(25000, Math.max(500, Number(radiusMeters) || 3000));
    const mode = VALID_TRAVEL_MODES.has(travelMode || '') ? (travelMode as string) : 'DRIVE';

    const cacheKey = `${center.lat.toFixed(3)},${center.lng.toFixed(3)}:${cat}:${radius}:${mode}`;
    const cached = PLACES_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ places: cached.places });
      return;
    }

    const cacheAndRespond = (places: unknown[]) => {
      if (places.length > 0) {
        if (PLACES_CACHE.size > 120) {
          const oldest = PLACES_CACHE.keys().next().value;
          if (oldest !== undefined) PLACES_CACHE.delete(oldest);
        }
        PLACES_CACHE.set(cacheKey, {
          places,
          expiresAt: Date.now() + PLACES_CACHE_TTL_MS,
        });
      }
      res.json({ places });
    };

    const respondWithOsmFallback = async () => {
      const osmPlaces = await osmNearbyPlaces(center, radius, cat, mode);
      cacheAndRespond(osmPlaces);
    };

    try {
      if (!apiKey || isGoogleCoolingDown('places')) {
        await respondWithOsmFallback();
        return;
      }

      if (cat === 'food') {
        const result = await fetchNearbyPlaces(
          apiKey,
          center,
          radius,
          CATEGORY_INCLUDED_TYPES.food,
          20
        );

        if (result.quotaExceeded) {
          markGoogleQuotaHit('places');
          await respondWithOsmFallback();
          return;
        }
        if (result.error) {
          await respondWithOsmFallback();
          return;
        }

        const normalized = result.places
          .map((pl) => normalizePlace(pl, center, mode))
          .filter((p): p is NonNullable<typeof p> => p !== null && p.rating !== null && p.rating > 4)
          .map((p) => ({ ...p, category: 'food' as const }))
          .sort((a, b) => {
            const aIsRestaurant =
              a.primaryType.includes('restaurant') || a.types.includes('restaurant') ? 1.15 : 1;
            const bIsRestaurant =
              b.primaryType.includes('restaurant') || b.types.includes('restaurant') ? 1.15 : 1;
            return mostRatedScore(b) * bIsRestaurant - mostRatedScore(a) * aIsRestaurant;
          });

        cacheAndRespond(normalized);
        return;
      }

      if (cat === 'entertainment') {
        const [turfRes, funRes] = await Promise.all([
          fetchTextSearchPlaces(
            apiKey,
            center,
            radius,
            'sports turf box cricket football turf',
            15,
            4.0
          ),
          fetchNearbyPlaces(
            apiKey,
            center,
            radius,
            CATEGORY_INCLUDED_TYPES.entertainment,
            20
          ),
        ]);

        if (turfRes.quotaExceeded || funRes.quotaExceeded) {
          markGoogleQuotaHit('places');
          await respondWithOsmFallback();
          return;
        }
        if (turfRes.error && funRes.error) {
          await respondWithOsmFallback();
          return;
        }

        const maxAllowedDistance = Math.max(radius * 1.25, 4500);
        const deduped: Record<string, ReturnType<typeof normalizePlace>> = {};

        for (const raw of turfRes.places || []) {
          const item = normalizePlace(raw, center, mode);
          if (!item || item.distanceFromMidpointMeters > maxAllowedDistance) continue;
          const label =
            item.primaryTypeLabel.toLowerCase() === 'establishment' ||
            item.primaryTypeLabel.toLowerCase() === 'point of interest'
              ? 'Sports Turf'
              : item.primaryTypeLabel;
          deduped[item.id] = {
            ...item,
            category: 'entertainment',
            primaryTypeLabel: label,
          };
        }

        for (const raw of funRes.places || []) {
          const item = normalizePlace(raw, center, mode);
          if (!item) continue;
          if (!deduped[item.id]) {
            deduped[item.id] = {
              ...item,
              category: 'entertainment',
            };
          }
        }

        const allEntertainment = Object.values(deduped).filter(
          (p): p is NonNullable<typeof p> => p !== null && p.rating !== null && p.rating > 4
        );

        const turfs = allEntertainment
          .filter((p) => isTurfPlace(p))
          .sort((a, b) => mostRatedScore(b) - mostRatedScore(a));
        const funPlaces = allEntertainment
          .filter((p) => !isTurfPlace(p))
          .sort((a, b) => mostRatedScore(b) - mostRatedScore(a));

        const merged: typeof allEntertainment = [];
        const maxLen = Math.max(turfs.length, funPlaces.length);
        for (let i = 0; i < maxLen; i++) {
          if (i < turfs.length) merged.push(turfs[i]);
          if (i < funPlaces.length) merged.push(funPlaces[i]);
        }

        cacheAndRespond(merged.slice(0, 20));
        return;
      }

      const result = await fetchNearbyPlaces(
        apiKey,
        center,
        radius,
        CATEGORY_INCLUDED_TYPES[cat],
        20
      );

      if (result.quotaExceeded) {
        markGoogleQuotaHit('places');
        await respondWithOsmFallback();
        return;
      }

      if (result.error) {
        await respondWithOsmFallback();
        return;
      }

      const normalized = result.places
        .map((pl) => normalizePlace(pl, center, mode))
        .filter((p): p is NonNullable<typeof p> => p !== null && p.rating !== null && p.rating > 4)
        .sort((a, b) => mostRatedScore(b) - mostRatedScore(a));

      cacheAndRespond(normalized);
    } catch (err) {
      console.error('Places search proxy error:', err);
      await respondWithOsmFallback();
    }
  });

  // 4. Compute Routes Polylines for Each Participant (Google primary + free OSRM fallback)
  router.post('/routes', async (req: Request, res: Response) => {
    const apiKey = getMapsApiKey();

    const { participants, destination, defaultTravelMode } = req.body as {
      participants?: Array<{
        id: string;
        name: string;
        lat: number;
        lng: number;
        color: string;
        travelMode?: string;
      }>;
      destination?: LatLng;
      defaultTravelMode?: string;
    };

    if (
      !Array.isArray(participants) ||
      participants.length < 1 ||
      participants.length > 6 ||
      !destination ||
      !isValidLatLng(destination.lat, destination.lng)
    ) {
      res.status(400).json({ error: 'Valid participants and destination are required.' });
      return;
    }

    for (const p of participants) {
      if (!isValidLatLng(p?.lat, p?.lng)) {
        res.status(400).json({ error: `Invalid coordinates for ${p?.name || 'participant'}.` });
        return;
      }
    }

    const fallbackMode = VALID_TRAVEL_MODES.has(defaultTravelMode || '')
      ? (defaultTravelMode as string)
      : 'DRIVE';

    try {
      const results = await Promise.all(
        participants.map(async (p) => {
          const mode = VALID_TRAVEL_MODES.has(p.travelMode || '')
            ? (p.travelMode as string)
            : fallbackMode;

          if (apiKey && !isGoogleCoolingDown('routes')) {
            const callRoute = async (selectedMode: string) => {
              const payload: Record<string, unknown> = {
                origin: {
                  location: { latLng: { latitude: p.lat, longitude: p.lng } },
                },
                destination: {
                  location: {
                    latLng: { latitude: destination.lat, longitude: destination.lng },
                  },
                },
                travelMode: selectedMode,
                units: 'METRIC',
              };
              if (selectedMode === 'DRIVE' || selectedMode === 'TWO_WHEELER') {
                payload.routingPreference = 'TRAFFIC_AWARE';
              }

              const resp = await fetch(
                'https://routes.googleapis.com/directions/v2:computeRoutes',
                {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    'X-Goog-Api-Key': apiKey,
                    'X-Goog-FieldMask':
                      'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline',
                    'X-Goog-Maps-Solution-ID': SOLUTION_ID,
                  },
                  body: JSON.stringify(payload),
                }
              );
              const data = (await resp.json().catch(() => ({}))) as {
                routes?: Array<{
                  duration?: string;
                  distanceMeters?: number;
                  polyline?: { encodedPolyline?: string };
                }>;
                error?: { message?: string; status?: string };
              };
              return { ok: resp.ok, status: resp.status, data };
            };

            let r = await callRoute(mode);
            if (isQuotaError(r.status, r.data)) {
              markGoogleQuotaHit('routes');
            } else {
              let usedMode = mode;
              if ((!r.ok || !r.data.routes?.length) && mode !== 'DRIVE') {
                const retryDrive = await callRoute('DRIVE');
                if (isQuotaError(retryDrive.status, retryDrive.data)) {
                  markGoogleQuotaHit('routes');
                } else if (retryDrive.ok && retryDrive.data.routes?.length) {
                  r = retryDrive;
                  usedMode = 'DRIVE';
                }
              }

              const route = r.data.routes?.[0];
              if (route) {
                return {
                  participantId: p.id,
                  participantName: p.name,
                  color: p.color,
                  travelMode: usedMode,
                  durationSeconds: parseDurationSeconds(route.duration),
                  distanceMeters: route.distanceMeters ?? null,
                  encodedPolyline: route.polyline?.encodedPolyline ?? null,
                };
              }
            }
          }

          // Seamless free OSRM road route + encoded polyline fallback
          const osmRoute = await osmComputeRoute(
            { lat: p.lat, lng: p.lng },
            destination,
            mode
          );
          return {
            participantId: p.id,
            participantName: p.name,
            color: p.color,
            travelMode: mode,
            durationSeconds: osmRoute.durationSeconds,
            distanceMeters: osmRoute.distanceMeters,
            encodedPolyline: osmRoute.encodedPolyline,
          };
        })
      );

      res.json({ routes: results });
    } catch (err) {
      console.error('Compute routes proxy error:', err);
      res.status(502).json({ error: 'Unable to calculate travel routes.' });
    }
  });

  // 5. Place Photos (New) Proxy (keeps API key server-side & short-circuits during quota cooldown)
  router.get('/photo', async (req: Request, res: Response) => {
    const apiKey = getMapsApiKey();
    if (!apiKey || isGoogleCoolingDown('photo')) {
      res.status(429).end();
      return;
    }

    const name = typeof req.query.name === 'string' ? req.query.name : '';
    const maxWidthPx = Math.min(800, Math.max(200, Number(req.query.w) || 640));
    const maxHeightPx = Math.min(600, Math.max(150, Number(req.query.h) || 480));

    // Strict SSRF prevention: only allow valid Google Places photo resource names
    if (!/^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/.test(name)) {
      res.status(400).json({ error: 'Invalid photo resource name.' });
      return;
    }

    const cacheKey = `${name}:${maxWidthPx}:${maxHeightPx}`;
    const cached = PHOTO_URI_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.setHeader('Cache-Control', 'private, max-age=900');
      res.redirect(302, cached.uri);
      return;
    }

    try {
      const url = `https://places.googleapis.com/v1/${name}/media?maxWidthPx=${maxWidthPx}&maxHeightPx=${maxHeightPx}&skipHttpRedirect=true`;
      const resp = await fetch(url, {
        headers: {
          'X-Goog-Api-Key': apiKey,
          'X-Goog-Maps-Solution-ID': SOLUTION_ID,
        },
      });

      if (resp.status === 429) {
        markGoogleQuotaHit('photo');
        res.status(429).end();
        return;
      }

      if (resp.ok) {
        const data = (await resp.json().catch(() => ({}))) as { photoUri?: string };
        if (typeof data.photoUri === 'string' && isAllowedGooglePhotoUrl(data.photoUri)) {
          if (PHOTO_URI_CACHE.size > 400) {
            const firstKey = PHOTO_URI_CACHE.keys().next().value;
            if (firstKey) PHOTO_URI_CACHE.delete(firstKey);
          }
          PHOTO_URI_CACHE.set(cacheKey, {
            uri: data.photoUri,
            expiresAt: Date.now() + PHOTO_CACHE_TTL_MS,
          });
          res.setHeader('Cache-Control', 'private, max-age=900');
          res.redirect(302, data.photoUri);
          return;
        }
      }

      // Fallback: check manual redirect Location header without fetching CDN from server IP
      const manualUrl = `https://places.googleapis.com/v1/${name}/media?maxWidthPx=${maxWidthPx}&maxHeightPx=${maxHeightPx}`;
      const manualResp = await fetch(manualUrl, {
        headers: {
          'X-Goog-Api-Key': apiKey,
          'X-Goog-Maps-Solution-ID': SOLUTION_ID,
        },
        redirect: 'manual',
      });

      const location = manualResp.headers.get('location');
      if (location && isAllowedGooglePhotoUrl(location)) {
        PHOTO_URI_CACHE.set(cacheKey, {
          uri: location,
          expiresAt: Date.now() + PHOTO_CACHE_TTL_MS,
        });
        res.setHeader('Cache-Control', 'private, max-age=900');
        res.redirect(302, location);
        return;
      }

      res.status(manualResp.status || 404).end();
    } catch (err) {
      console.error('Place photo proxy error:', err);
      res.status(502).end();
    }
  });

  return router;
}

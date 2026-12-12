import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const SOLUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';

function getMapsApiKey(): string {
  return process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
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

function sphericalCentroid(points: LatLng[]): LatLng {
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
  return {
    lat: (centralLat * 180) / Math.PI,
    lng: (centralLng * 180) / Math.PI,
  };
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
  if (!raw.id || !raw.location?.latitude || !raw.location?.longitude) return null;
  const loc = { lat: raw.location.latitude, lng: raw.location.longitude };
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
      .filter((a) => a.displayName && a.uri)
      .map((a) => ({
        displayName: a.displayName as string,
        uri: (a.uri as string).startsWith('//') ? `https:${a.uri}` : (a.uri as string),
      })),
    websiteUri: raw.websiteUri || null,
    googleMapsUri:
      raw.googleMapsUri ||
      `https://www.google.com/maps/search/?api=1&query=${loc.lat},${loc.lng}&query_place_id=${encodeURIComponent(raw.id)}`,
    directionsUri:
      raw.googleMapsLinks?.directionsUri ||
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
  // Bayesian-style popularity + rating rank so high-rated spots with many reviews lead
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // 1. Geocode & Reverse Geocode Proxy
  app.post('/api/maps/geocode', async (req: Request, res: Response) => {
    const apiKey = getMapsApiKey();
    if (!apiKey) {
      res.status(500).json({ error: 'Google Maps API key is not configured on the server.' });
      return;
    }

    const { address, lat, lng } = req.body as {
      address?: string;
      lat?: number;
      lng?: number;
    };

    try {
      let url = '';
      if (typeof lat === 'number' && typeof lng === 'number') {
        if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
          res.status(400).json({ error: 'Invalid latitude/longitude coordinates.' });
          return;
        }
        url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${encodeURIComponent(apiKey)}`;
      } else if (typeof address === 'string' && address.trim().length > 0 && address.trim().length <= 300) {
        url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address.trim())}&key=${encodeURIComponent(apiKey)}`;
      } else {
        res.status(400).json({ error: 'Provide either a valid address string or lat/lng coordinates.' });
        return;
      }

      const resp = await fetch(url);
      const data = (await resp.json()) as {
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
        res.status(429).json({ error: 'Google Maps Platform quota reached.', quotaExceeded: true });
        return;
      }

      if (data.status !== 'OK' || !data.results || data.results.length === 0) {
        res.status(404).json({
          error: data.error_message || 'Location could not be found. Try adding a city or landmark.',
        });
        return;
      }

      const best = data.results[0];
      const loc = best.geometry?.location;
      if (!loc) {
        res.status(404).json({ error: 'No coordinates returned for this location.' });
        return;
      }

      const comps = best.address_components || [];
      const shortName =
        comps.find((c) => c.types.includes('neighborhood'))?.long_name ||
        comps.find((c) => c.types.includes('sublocality_level_1'))?.long_name ||
        comps.find((c) => c.types.includes('locality'))?.long_name ||
        best.formatted_address?.split(',')[0] ||
        'Selected Location';

      res.json({
        lat: loc.lat,
        lng: loc.lng,
        formattedAddress: best.formatted_address || shortName,
        shortName,
        placeId: best.place_id || '',
      });
    } catch (err) {
      console.error('Geocode proxy error:', err);
      res.status(502).json({ error: 'Unable to reach Geocoding service.' });
    }
  });

  // 2. Smart Midpoint Engine (Practical Areas + ComputeRouteMatrix Fairness Comparison)
  app.post('/api/maps/midpoint', async (req: Request, res: Response) => {
    const apiKey = getMapsApiKey();
    if (!apiKey) {
      res.status(500).json({ error: 'Google Maps API key is not configured on the server.' });
      return;
    }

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
      if (
        typeof p.lat !== 'number' ||
        typeof p.lng !== 'number' ||
        Number.isNaN(p.lat) ||
        Number.isNaN(p.lng) ||
        p.lat < -90 ||
        p.lat > 90 ||
        p.lng < -180 ||
        p.lng > 180
      ) {
        res.status(400).json({ error: `Invalid coordinates for ${p.name || 'participant'}.` });
        return;
      }
    }

    const primaryMode = VALID_TRAVEL_MODES.has(defaultTravelMode || '')
      ? (defaultTravelMode as string)
      : 'DRIVE';

    try {
      const points = participants.map((p) => ({ lat: p.lat, lng: p.lng }));
      const centroid = sphericalCentroid(points);

      const maxSpreadMeters = Math.max(
        ...points.map((pt) => haversineMeters(centroid, pt)),
        800
      );
      // Scale search radius sensibly to discover practical hubs around the midpoint
      const hubSearchRadius = Math.min(15000, Math.max(1800, Math.round(maxSpreadMeters * 0.42)));

      // Fetch real nearby places AND label the centroid in parallel (2 lightweight calls)
      const [nearbyRes, centroidLabel] = await Promise.all([
        fetchNearbyPlaces(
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
        ),
        reverseGeocodeAreaLabel(apiKey, centroid),
      ]);

      if (nearbyRes.quotaExceeded || centroidLabel.quotaExceeded) {
        res.status(429).json({
          error: 'Google Maps Platform quota reached.',
          quotaExceeded: true,
        });
        return;
      }

      const rawPlaces = nearbyRes.places || [];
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

      // Build up to 4 geographically distinct practical candidate hubs around the midpoint
      const minHubSpacing = Math.max(450, Math.min(2500, hubSearchRadius * 0.32));
      const candidateSeed: Array<{
        id: string;
        name: string;
        subtitle: string;
        location: LatLng;
        isGeographicCentroid: boolean;
        hasTransitHub: boolean;
      }> = [];

      // Candidate A: Closest practical hub / geographic midpoint area
      const closestHub = rawPlaces
        .filter((p) => p.location?.latitude && p.location?.longitude)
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

      if (closestHub?.location?.latitude && closestHub?.location?.longitude) {
        const hubLoc = {
          lat: closestHub.location.latitude,
          lng: closestHub.location.longitude,
        };
        const hasTransit = transitPlaces.some(
          (t) =>
            t.location?.latitude &&
            t.location?.longitude &&
            haversineMeters(hubLoc, {
              lat: t.location.latitude,
              lng: t.location.longitude,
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

      // Add up to 3 distinct alternative real hubs (prioritizing transit-accessible or high-rated clusters)
      const scoredHubs = [...rawPlaces]
        .filter((p) => p.location?.latitude && p.location?.longitude)
        .sort((a, b) => {
          const aTransit = (a.types || []).some((t) => t.includes('station')) ? 2 : 0;
          const bTransit = (b.types || []).some((t) => t.includes('station')) ? 2 : 0;
          const aScore = aTransit + (a.rating || 3.8) + Math.min(2, (a.userRatingCount || 0) / 500);
          const bScore = bTransit + (b.rating || 3.8) + Math.min(2, (b.userRatingCount || 0) / 500);
          return bScore - aScore;
        });

      for (const pl of scoredHubs) {
        if (candidateSeed.length >= 4) break;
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
              t.location?.latitude &&
              t.location?.longitude &&
              haversineMeters(loc, {
                lat: t.location.latitude,
                lng: t.location.longitude,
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

      // If spread is large and fewer than 3 hubs were spaced out, add strategic directional road-biased points shifted slightly toward participants
      if (candidateSeed.length < 3 && maxSpreadMeters > 2000) {
        for (let i = 0; i < Math.min(2, points.length) && candidateSeed.length < 3; i++) {
          const biasedLoc: LatLng = {
            lat: centroid.lat * 0.72 + points[i].lat * 0.28,
            lng: centroid.lng * 0.72 + points[i].lng * 0.28,
          };
          const label = await reverseGeocodeAreaLabel(apiKey, biasedLoc);
          if (label.quotaExceeded) {
            res.status(429).json({ error: 'Google Maps Platform quota reached.', quotaExceeded: true });
            return;
          }
          candidateSeed.push({
            id: `hub-corridor-${i}`,
            name: label.name,
            subtitle: label.subtitle || `Along ${participants[i].name}'s corridor`,
            location: biasedLoc,
            isGeographicCentroid: false,
            hasTransitHub: false,
          });
        }
      }

      // Group participants by travel mode and run Compute Route Matrix
      const destinations = candidateSeed.map((c) => c.location);
      const modeGroups: Record<string, number[]> = {};
      participants.forEach((p, idx) => {
        const mode = VALID_TRAVEL_MODES.has(p.travelMode || '')
          ? (p.travelMode as string)
          : primaryMode;
        if (!modeGroups[mode]) modeGroups[mode] = [];
        modeGroups[mode].push(idx);
      });

      // matrixResults[participantIdx][candidateIdx]
      const matrixLookup: Record<
        string,
        { durationSeconds: number | null; distanceMeters: number | null; condition: string }
      > = {};

      for (const [mode, pIndices] of Object.entries(modeGroups)) {
        const origins = pIndices.map((idx) => ({
          lat: participants[idx].lat,
          lng: participants[idx].lng,
        }));
        let matrixRes = await computeRouteMatrixForMode(apiKey, origins, destinations, mode);
        if (matrixRes.quotaExceeded) {
          res.status(429).json({
            error: 'Google Maps Platform quota reached.',
            quotaExceeded: true,
          });
          return;
        }
        // If TRANSIT or TWO_WHEELER is unavailable in a region and returns empty/error, gracefully fall back to DRIVE while noting condition
        if (
          (matrixRes.error || matrixRes.elements.length === 0) &&
          mode !== 'DRIVE'
        ) {
          const fallbackRes = await computeRouteMatrixForMode(
            apiKey,
            origins,
            destinations,
            'DRIVE'
          );
          if (fallbackRes.quotaExceeded) {
            res.status(429).json({
              error: 'Google Maps Platform quota reached.',
              quotaExceeded: true,
            });
            return;
          }
          if (!fallbackRes.error && fallbackRes.elements.length > 0) {
            matrixRes = fallbackRes;
          }
        }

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

      // Score and rank candidates by fairness (travel time difference), total duration, and accessibility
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

        // Weighted penalty: strongly prioritizes balanced travel time + low total travel time + transit accessibility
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

      // Normalize the real places we already fetched relative to the winning practical midpoint
      const normalizedPlaces = hangoutPlaces
        .map((pl) => normalizePlace(pl, bestLocation, primaryMode))
        .filter((p): p is NonNullable<typeof p> => p !== null)
        .sort((a, b) => {
          const scoreA = (a.rating || 3.8) * 10 - a.distanceFromMidpointMeters / 1000;
          const scoreB = (b.rating || 3.8) * 10 - b.distanceFromMidpointMeters / 1000;
          return scoreB - scoreA;
        });

      res.json({
        geographicMidpoint: centroid,
        searchRadiusMeters: hubSearchRadius,
        candidates: finalCandidates,
        initialPlaces: normalizedPlaces,
      });
    } catch (err) {
      console.error('Midpoint calculation error:', err);
      res.status(502).json({ error: 'Unable to calculate midpoint right now. Please try again.' });
    }
  });

  // 3. Nearby Places Discovery by Category & Radius
  app.post('/api/maps/places', async (req: Request, res: Response) => {
    const apiKey = getMapsApiKey();
    if (!apiKey) {
      res.status(500).json({ error: 'Google Maps API key is not configured on the server.' });
      return;
    }

    const { lat, lng, category, radiusMeters, travelMode } = req.body as {
      lat?: number;
      lng?: number;
      category?: string;
      radiusMeters?: number;
      travelMode?: string;
    };

    if (
      typeof lat !== 'number' ||
      typeof lng !== 'number' ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      res.status(400).json({ error: 'Valid center coordinates are required.' });
      return;
    }

    const cat = category && CATEGORY_INCLUDED_TYPES[category] ? category : 'all';
    const radius = Math.min(25000, Math.max(500, Number(radiusMeters) || 3000));
    const mode = VALID_TRAVEL_MODES.has(travelMode || '') ? (travelMode as string) : 'DRIVE';

    try {
      if (cat === 'food') {
        // Prioritize most rated restaurants and cafes around the midpoint
        const result = await fetchNearbyPlaces(
          apiKey,
          { lat, lng },
          radius,
          CATEGORY_INCLUDED_TYPES.food,
          20
        );

        if (result.quotaExceeded) {
          res.status(429).json({
            error: 'Google Maps Platform quota reached.',
            quotaExceeded: true,
          });
          return;
        }
        if (result.error) {
          res.status(502).json({ error: result.error });
          return;
        }

        const normalized = result.places
          .map((pl) => normalizePlace(pl, { lat, lng }, mode))
          .filter((p): p is NonNullable<typeof p> => p !== null)
          .map((p) => ({ ...p, category: 'food' as const }))
          .sort((a, b) => {
            const aIsRestaurant =
              a.primaryType.includes('restaurant') || a.types.includes('restaurant') ? 1.15 : 1;
            const bIsRestaurant =
              b.primaryType.includes('restaurant') || b.types.includes('restaurant') ? 1.15 : 1;
            return mostRatedScore(b) * bIsRestaurant - mostRatedScore(a) * aIsRestaurant;
          });

        res.json({ places: normalized });
        return;
      }

      if (cat === 'entertainment') {
        // Combine real sports turfs (Text Search) + most rated fun/gaming/entertainment venues (Nearby Search)
        const [turfRes, funRes] = await Promise.all([
          fetchTextSearchPlaces(
            apiKey,
            { lat, lng },
            radius,
            'sports turf box cricket football turf',
            10
          ),
          fetchNearbyPlaces(
            apiKey,
            { lat, lng },
            radius,
            CATEGORY_INCLUDED_TYPES.entertainment,
            16
          ),
        ]);

        if (turfRes.quotaExceeded || funRes.quotaExceeded) {
          res.status(429).json({
            error: 'Google Maps Platform quota reached.',
            quotaExceeded: true,
          });
          return;
        }
        if (turfRes.error && funRes.error) {
          res.status(502).json({ error: funRes.error });
          return;
        }

        const maxAllowedDistance = Math.max(radius * 1.25, 4500);
        const deduped: Record<string, ReturnType<typeof normalizePlace>> = {};

        for (const raw of turfRes.places || []) {
          const item = normalizePlace(raw, { lat, lng }, mode);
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
          const item = normalizePlace(raw, { lat, lng }, mode);
          if (!item) continue;
          if (!deduped[item.id]) {
            deduped[item.id] = {
              ...item,
              category: 'entertainment',
            };
          }
        }

        const allEntertainment = Object.values(deduped).filter(
          (p): p is NonNullable<typeof p> => p !== null
        );

        const turfs = allEntertainment
          .filter((p) => isTurfPlace(p))
          .sort((a, b) => mostRatedScore(b) - mostRatedScore(a));
        const funPlaces = allEntertainment
          .filter((p) => !isTurfPlace(p))
          .sort((a, b) => mostRatedScore(b) - mostRatedScore(a));

        // Interleave top-rated turfs and top-rated fun places so both shine immediately
        const merged: typeof allEntertainment = [];
        const maxLen = Math.max(turfs.length, funPlaces.length);
        for (let i = 0; i < maxLen; i++) {
          if (i < turfs.length) merged.push(turfs[i]);
          if (i < funPlaces.length) merged.push(funPlaces[i]);
        }

        res.json({ places: merged.slice(0, 20) });
        return;
      }

      const result = await fetchNearbyPlaces(
        apiKey,
        { lat, lng },
        radius,
        CATEGORY_INCLUDED_TYPES[cat],
        20
      );

      if (result.quotaExceeded) {
        res.status(429).json({
          error: 'Google Maps Platform quota reached.',
          quotaExceeded: true,
        });
        return;
      }

      if (result.error) {
        res.status(502).json({ error: result.error });
        return;
      }

      const normalized = result.places
        .map((pl) => normalizePlace(pl, { lat, lng }, mode))
        .filter((p): p is NonNullable<typeof p> => p !== null)
        .sort((a, b) => mostRatedScore(b) - mostRatedScore(a));

      res.json({ places: normalized });
    } catch (err) {
      console.error('Places search proxy error:', err);
      res.status(502).json({ error: 'Unable to load nearby places.' });
    }
  });

  // 4. Compute Routes Polylines for Each Participant to Target Destination
  app.post('/api/maps/routes', async (req: Request, res: Response) => {
    const apiKey = getMapsApiKey();
    if (!apiKey) {
      res.status(500).json({ error: 'Google Maps API key is not configured on the server.' });
      return;
    }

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
      typeof destination.lat !== 'number' ||
      typeof destination.lng !== 'number'
    ) {
      res.status(400).json({ error: 'Valid participants and destination are required.' });
      return;
    }

    const fallbackMode = VALID_TRAVEL_MODES.has(defaultTravelMode || '')
      ? (defaultTravelMode as string)
      : 'DRIVE';

    try {
      let anyQuotaExceeded = false;

      const results = await Promise.all(
        participants.map(async (p) => {
          const mode = VALID_TRAVEL_MODES.has(p.travelMode || '')
            ? (p.travelMode as string)
            : fallbackMode;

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
            anyQuotaExceeded = true;
            return {
              participantId: p.id,
              participantName: p.name,
              color: p.color,
              travelMode: mode,
              durationSeconds: null,
              distanceMeters: null,
              encodedPolyline: null,
              error: 'Quota exceeded',
            };
          }

          // Graceful fallback if transit/bicycle route isn't mapped for this region
          let usedMode = mode;
          if ((!r.ok || !r.data.routes?.length) && mode !== 'DRIVE') {
            const retryDrive = await callRoute('DRIVE');
            if (retryDrive.ok && retryDrive.data.routes?.length) {
              r = retryDrive;
              usedMode = 'DRIVE';
            }
          }

          const route = r.data.routes?.[0];
          if (!route) {
            return {
              participantId: p.id,
              participantName: p.name,
              color: p.color,
              travelMode: usedMode,
              durationSeconds: null,
              distanceMeters: null,
              encodedPolyline: null,
              error: 'No route available for this travel mode',
            };
          }

          return {
            participantId: p.id,
            participantName: p.name,
            color: p.color,
            travelMode: usedMode,
            durationSeconds: parseDurationSeconds(route.duration),
            distanceMeters: route.distanceMeters ?? null,
            encodedPolyline: route.polyline?.encodedPolyline ?? null,
          };
        })
      );

      if (anyQuotaExceeded) {
        res.status(429).json({
          error: 'Google Maps Platform quota reached.',
          quotaExceeded: true,
        });
        return;
      }

      res.json({ routes: results });
    } catch (err) {
      console.error('Compute routes proxy error:', err);
      res.status(502).json({ error: 'Unable to calculate travel routes.' });
    }
  });

  // 5. Place Photos (New) Proxy (keeps API key server-side & validates photo resource format)
  app.get('/api/maps/photo', async (req: Request, res: Response) => {
    const apiKey = getMapsApiKey();
    if (!apiKey) {
      res.status(500).end();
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

    try {
      const url = `https://places.googleapis.com/v1/${name}/media?maxWidthPx=${maxWidthPx}&maxHeightPx=${maxHeightPx}`;
      const resp = await fetch(url, {
        headers: {
          'X-Goog-Api-Key': apiKey,
          'X-Goog-Maps-Solution-ID': SOLUTION_ID,
        },
        redirect: 'follow',
      });

      if (resp.status === 429) {
        res.status(429).end();
        return;
      }

      if (!resp.ok) {
        res.status(resp.status).end();
        return;
      }

      const contentType = resp.headers.get('content-type') || 'image/jpeg';
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'no-store');
      const arrayBuf = await resp.arrayBuffer();
      res.send(Buffer.from(arrayBuf));
    } catch (err) {
      console.error('Place photo proxy error:', err);
      res.status(502).end();
    }
  });

  // Serve Vite middleware in dev or static dist/ in production
  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(__dirname, 'dist');

  if (!isProd || !fs.existsSync(distPath)) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Midway server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();

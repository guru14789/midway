import type {
  CandidateArea,
  ComputedParticipantRoute,
  LatLng,
  MidpointResponse,
  ParticipantInput,
  PlaceCategory,
  PlaceRecommendation,
  SharedMeetupPayload,
  TravelMode,
} from '../types';

function notifyQuotaIfNeeded(status: number, body: { quotaExceeded?: boolean; error?: string }) {
  if (
    status === 429 ||
    body?.quotaExceeded ||
    (typeof body?.error === 'string' && body.error.toLowerCase().includes('quota'))
  ) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

export interface FreeAutocompleteSuggestion {
  id: string;
  mainText: string;
  secondaryText: string;
  formattedAddress: string;
  lat: number;
  lng: number;
}

export async function fetchFallbackAutocomplete(
  query: string
): Promise<FreeAutocompleteSuggestion[]> {
  const res = await fetch('/api/maps/autocomplete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) return [];
  const data = (await res.json().catch(() => ({}))) as {
    suggestions?: FreeAutocompleteSuggestion[];
  };
  return Array.isArray(data.suggestions) ? data.suggestions : [];
}

export async function geocodeLocation(payload: {
  address?: string;
  lat?: number;
  lng?: number;
}): Promise<{
  lat: number;
  lng: number;
  formattedAddress: string;
  shortName: string;
  placeId: string;
}> {
  const res = await fetch('/api/maps/geocode', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    notifyQuotaIfNeeded(res.status, data);
    throw new Error(data.error || 'Could not locate that address.');
  }
  return data;
}

export async function calculateSmartMidpoint(
  participants: ParticipantInput[],
  defaultTravelMode: TravelMode
): Promise<MidpointResponse> {
  const validParticipants = participants
    .filter((p) => p.location !== null)
    .map((p) => ({
      id: p.id,
      name: p.name,
      lat: p.location!.lat,
      lng: p.location!.lng,
      color: p.color,
      travelMode: p.travelMode || defaultTravelMode,
    }));

  const res = await fetch('/api/maps/midpoint', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      participants: validParticipants,
      defaultTravelMode,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    notifyQuotaIfNeeded(res.status, data);
    throw new Error(data.error || 'Unable to compute the midpoint.');
  }
  return data as MidpointResponse;
}

export async function fetchPlacesAroundMidpoint(
  center: LatLng,
  category: PlaceCategory,
  radiusMeters: number,
  travelMode: TravelMode
): Promise<PlaceRecommendation[]> {
  const res = await fetch('/api/maps/places', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lat: center.lat,
      lng: center.lng,
      category,
      radiusMeters,
      travelMode,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    notifyQuotaIfNeeded(res.status, data);
    throw new Error(data.error || 'Unable to load nearby places.');
  }
  return Array.isArray(data.places) ? (data.places as PlaceRecommendation[]) : [];
}

export async function fetchParticipantRoutes(
  participants: ParticipantInput[],
  destination: LatLng,
  defaultTravelMode: TravelMode
): Promise<ComputedParticipantRoute[]> {
  const validParticipants = participants
    .filter((p) => p.location !== null)
    .map((p) => ({
      id: p.id,
      name: p.name,
      lat: p.location!.lat,
      lng: p.location!.lng,
      color: p.color,
      travelMode: p.travelMode || defaultTravelMode,
    }));

  const res = await fetch('/api/maps/routes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      participants: validParticipants,
      destination,
      defaultTravelMode,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    notifyQuotaIfNeeded(res.status, data);
    throw new Error(data.error || 'Unable to fetch travel routes.');
  }
  return Array.isArray(data.routes) ? (data.routes as ComputedParticipantRoute[]) : [];
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return '—';
  const totalMins = Math.max(1, Math.round(seconds / 60));
  if (totalMins < 60) return `${totalMins} min`;
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return mins > 0 ? `${hrs} hr ${mins} min` : `${hrs} hr`;
}

export function formatDistance(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || Number.isNaN(meters)) return '—';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

const VALID_TRAVEL_MODES = new Set<TravelMode>([
  'DRIVE',
  'TRANSIT',
  'WALK',
  'BICYCLE',
  'TWO_WHEELER',
]);

export function isSafeHttpUrl(raw?: string | null): raw is string {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isFiniteCoord(lat: unknown, lng: unknown): boolean {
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

export function encodeGuestSharePayload(payload: SharedMeetupPayload): string {
  const compact = {
    t: payload.title,
    m: payload.travelMode,
    a: payload.areaName,
    la: Number(payload.midpointLat.toFixed(5)),
    ln: Number(payload.midpointLng.toFixed(5)),
    p: payload.participants.slice(0, 6).map((pt) => [
      pt.name,
      pt.label,
      Number(pt.lat.toFixed(5)),
      Number(pt.lng.toFixed(5)),
      pt.color,
    ]),
    sp: payload.selectedPlaceName || undefined,
    sa: payload.selectedPlaceAddress || undefined,
    si: payload.selectedPlaceId || undefined,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(compact));
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeGuestSharePayload(encoded: string): SharedMeetupPayload | null {
  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const raw = JSON.parse(json) as {
      t?: string;
      m?: TravelMode;
      a?: string;
      la?: number;
      ln?: number;
      p?: Array<[string, string, number, number, string]>;
      sp?: string;
      sa?: string;
      si?: string;
    };
    if (!Array.isArray(raw.p) || raw.p.length < 2) return null;
    const participants = raw.p
      .slice(0, 6)
      .filter((entry) => Array.isArray(entry) && isFiniteCoord(entry[2], entry[3]))
      .map(([name, label, lat, lng, color]) => ({
        name: String(name || '').slice(0, 40),
        label: String(label || '').slice(0, 140),
        lat: Number(lat),
        lng: Number(lng),
        color: String(color || '').slice(0, 20),
      }));
    if (participants.length < 2) return null;
    const travelMode: TravelMode =
      raw.m && VALID_TRAVEL_MODES.has(raw.m) ? raw.m : 'DRIVE';
    return {
      title: String(raw.t || 'Midway Meetup').slice(0, 120),
      travelMode,
      areaName: String(raw.a || 'Midpoint').slice(0, 160),
      midpointLat: isFiniteCoord(raw.la, raw.ln) ? Number(raw.la) : 0,
      midpointLng: isFiniteCoord(raw.la, raw.ln) ? Number(raw.ln) : 0,
      participants,
      selectedPlaceName: raw.sp ? String(raw.sp).slice(0, 160) : undefined,
      selectedPlaceAddress: raw.sa ? String(raw.sa).slice(0, 300) : undefined,
      selectedPlaceId: raw.si ? String(raw.si).slice(0, 256) : undefined,
    };
  } catch {
    return null;
  }
}

export interface RouteShareOptions {
  area: CandidateArea;
  selectedPlace: PlaceRecommendation | null;
  routes: ComputedParticipantRoute[];
  participants: ParticipantInput[];
}

export interface RouteShareDetails {
  title: string;
  shortText: string;
  fullText: string;
  mapsLocationUrl: string;
  directionsLink: string;
  links: {
    whatsapp: string;
    telegram: string;
    x: string;
    facebook: string;
    linkedin: string;
    reddit: string;
    sms: string;
    email: string;
  };
}

export function buildRouteShareDetails(options: RouteShareOptions): RouteShareDetails {
  const { area, selectedPlace, routes, participants } = options;
  const venueName = selectedPlace ? selectedPlace.name : area.name;
  const venueAddress = selectedPlace
    ? selectedPlace.shortAddress || selectedPlace.address
    : area.subtitle;

  const mapsLocationUrl = selectedPlace
    ? selectedPlace.googleMapsUri ||
      `https://www.google.com/maps/search/?api=1&query=${selectedPlace.location.lat},${selectedPlace.location.lng}&query_place_id=${encodeURIComponent(selectedPlace.id)}`
    : `https://www.google.com/maps/search/?api=1&query=${area.location.lat},${area.location.lng}`;

  const directionsLink = selectedPlace
    ? selectedPlace.directionsUri
    : `https://www.google.com/maps/dir/?api=1&destination=${area.location.lat},${area.location.lng}`;

  const pinnedParticipants = participants.filter((p) => p.location);

  const timeLines = pinnedParticipants
    .map((p) => {
      const route = routes.find((r) => r.participantId === p.id);
      const metric = area.participantMetrics.find((m) => m.participantId === p.id);
      const sec = route?.durationSeconds ?? metric?.durationSeconds;
      const dist = route?.distanceMeters ?? metric?.distanceMeters;
      const label = p.formattedAddress.split(',')[0] || p.query;
      return `- ${p.name} (${label}): ${formatDuration(sec)}${dist ? ` (${formatDistance(dist)})` : ''}`;
    })
    .join('\n');

  const compactTimes = pinnedParticipants
    .map((p) => {
      const route = routes.find((r) => r.participantId === p.id);
      const metric = area.participantMetrics.find((m) => m.participantId === p.id);
      const sec = route?.durationSeconds ?? metric?.durationSeconds;
      return `${p.name}: ${formatDuration(sec)}`;
    })
    .join(' · ');

  const title = `Meet at ${venueName}`;
  const shortText = `Let's meet at ${venueName}${compactTimes ? ` (${compactTimes})` : ''}.`;

  const summaryWithoutUrl = [
    `Meetup Location: ${venueName}`,
    venueAddress ? `Address: ${venueAddress}` : '',
    timeLines ? `\nTravel times:\n${timeLines}` : '',
  ]
    .filter(Boolean)
    .join('\n')
    .trim();

  const fullText = [
    summaryWithoutUrl,
    ``,
    `Google Maps location: ${mapsLocationUrl}`,
    `Directions: ${directionsLink}`,
  ].join('\n');

  return {
    title,
    shortText,
    fullText,
    mapsLocationUrl,
    directionsLink,
    links: {
      whatsapp: `https://wa.me/?text=${encodeURIComponent(fullText)}`,
      telegram: `https://t.me/share/url?url=${encodeURIComponent(mapsLocationUrl)}&text=${encodeURIComponent(summaryWithoutUrl)}`,
      x: `https://twitter.com/intent/tweet?text=${encodeURIComponent(shortText)}&url=${encodeURIComponent(mapsLocationUrl)}`,
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(mapsLocationUrl)}&quote=${encodeURIComponent(shortText)}`,
      linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(mapsLocationUrl)}`,
      reddit: `https://www.reddit.com/submit?url=${encodeURIComponent(mapsLocationUrl)}&title=${encodeURIComponent(shortText)}`,
      sms: `sms:?&body=${encodeURIComponent(fullText)}`,
      email: `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(fullText)}`,
    },
  };
}

export function buildWhatsAppShareUrl(options: RouteShareOptions): string {
  return buildRouteShareDetails(options).links.whatsapp;
}

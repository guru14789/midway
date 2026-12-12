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

export function encodeGuestSharePayload(payload: SharedMeetupPayload): string {
  const compact = {
    t: payload.title,
    m: payload.travelMode,
    a: payload.areaName,
    la: Number(payload.midpointLat.toFixed(5)),
    ln: Number(payload.midpointLng.toFixed(5)),
    p: payload.participants.map((pt) => [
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
  const json = JSON.stringify(compact);
  return btoa(unescape(encodeURIComponent(json)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function decodeGuestSharePayload(encoded: string): SharedMeetupPayload | null {
  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(escape(atob(padded)));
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
    return {
      title: raw.t || 'Midway Meetup',
      travelMode: raw.m || 'DRIVE',
      areaName: raw.a || 'Midpoint',
      midpointLat: Number(raw.la || 0),
      midpointLng: Number(raw.ln || 0),
      participants: raw.p.map(([name, label, lat, lng, color]) => ({
        name,
        label,
        lat,
        lng,
        color,
      })),
      selectedPlaceName: raw.sp,
      selectedPlaceAddress: raw.sa,
      selectedPlaceId: raw.si,
    };
  } catch {
    return null;
  }
}

export function buildWhatsAppShareUrl(options: {
  area: CandidateArea;
  selectedPlace: PlaceRecommendation | null;
  routes: ComputedParticipantRoute[];
  participants: ParticipantInput[];
  shareLink: string;
}): string {
  const { area, selectedPlace, routes, participants, shareLink } = options;
  const venueName = selectedPlace ? selectedPlace.name : area.name;
  const venueAddress = selectedPlace
    ? selectedPlace.shortAddress || selectedPlace.address
    : area.subtitle;
  const directionsLink = selectedPlace
    ? selectedPlace.directionsUri
    : `https://www.google.com/maps/dir/?api=1&destination=${area.location.lat},${area.location.lng}`;

  const timeLines = participants
    .filter((p) => p.location)
    .map((p) => {
      const route = routes.find((r) => r.participantId === p.id);
      const metric = area.participantMetrics.find((m) => m.participantId === p.id);
      const sec = route?.durationSeconds ?? metric?.durationSeconds;
      const dist = route?.distanceMeters ?? metric?.distanceMeters;
      const label = p.formattedAddress.split(',')[0] || p.query;
      return `- ${p.name} (${label}): ${formatDuration(sec)}${dist ? ` (${formatDistance(dist)})` : ''}`;
    })
    .join('\n');

  const lines = [
    `Midway Meetup Plan`,
    ``,
    `Meeting spot: ${venueName}`,
    venueAddress ? `Address: ${venueAddress}` : '',
    ``,
    `Travel times:`,
    timeLines,
    ``,
    `Directions: ${directionsLink}`,
    `Full Midway plan: ${shareLink}`,
  ].filter(Boolean);

  return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
}

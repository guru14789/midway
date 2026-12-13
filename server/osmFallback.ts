interface LatLng {
  lat: number;
  lng: number;
}

const OSM_USER_AGENT = 'MidwayMeetupApp/1.0 (https://midway-theta.vercel.app)';

export interface OsmAutocompleteItem {
  id: string;
  mainText: string;
  secondaryText: string;
  formattedAddress: string;
  lat: number;
  lng: number;
}

export interface OsmGeocodeResult {
  lat: number;
  lng: number;
  formattedAddress: string;
  shortName: string;
  placeId: string;
}

export interface OsmPlaceItem {
  id: string;
  name: string;
  address: string;
  shortAddress: string;
  location: LatLng;
  rating: number | null;
  userRatingCount: number | null;
  priceLevel: string | null;
  budgetTier: null;
  priceDisplay: string;
  openNow: boolean | null;
  weekdayDescriptions: string[];
  photoName: string | null;
  photoAttributions: Array<{ displayName: string; uri: string }>;
  category: 'food' | 'entertainment' | 'hangout' | 'activities';
  primaryType: string;
  primaryTypeLabel: string;
  types: string[];
  websiteUri: string | null;
  googleMapsUri: string;
  directionsUri: string;
  distanceFromMidpointMeters: number;
  estimatedMinutesFromMidpoint: number;
}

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

function modeSpeedMps(mode: string): number {
  switch (mode) {
    case 'WALK':
      return 1.35; // ~4.8 km/h
    case 'BICYCLE':
      return 4.2; // ~15 km/h
    case 'TRANSIT':
      return 6.2; // ~22 km/h urban transit
    case 'TWO_WHEELER':
      return 7.5; // ~27 km/h
    default:
      return 8.0; // ~29 km/h urban car
  }
}

function osrmProfile(mode: string): 'driving' | 'walking' | 'cycling' {
  if (mode === 'WALK') return 'walking';
  if (mode === 'BICYCLE') return 'cycling';
  return 'driving';
}

function adjustDurationForMode(baseSeconds: number, distanceMeters: number, mode: string): number {
  if (mode === 'TRANSIT') {
    // Public transit averages ~1.35x driving time + short wait/transfer buffer
    return Math.max(180, Math.round(baseSeconds * 1.35 + 240));
  }
  if (mode === 'TWO_WHEELER') {
    return Math.max(60, Math.round(baseSeconds * 0.92));
  }
  if (mode === 'WALK') {
    return Math.max(60, Math.round(distanceMeters / 1.35));
  }
  if (mode === 'BICYCLE') {
    return Math.max(60, Math.round(distanceMeters / 4.2));
  }
  return Math.max(60, Math.round(baseSeconds));
}

function encodePolylineCoord(value: number): string {
  let v = value < 0 ? ~(value << 1) : value << 1;
  let out = '';
  while (v >= 0x20) {
    out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
    v >>= 5;
  }
  out += String.fromCharCode(v + 63);
  return out;
}

export function encodeSimplePolyline(points: LatLng[]): string {
  let prevLat = 0;
  let prevLng = 0;
  let out = '';
  for (const pt of points) {
    const lat = Math.round(pt.lat * 1e5);
    const lng = Math.round(pt.lng * 1e5);
    out += encodePolylineCoord(lat - prevLat) + encodePolylineCoord(lng - prevLng);
    prevLat = lat;
    prevLng = lng;
  }
  return out;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 6000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function estimateFallbackMatrixElement(
  origin: LatLng,
  destination: LatLng,
  mode: string
): { durationSeconds: number; distanceMeters: number; condition: string } {
  const straight = haversineMeters(origin, destination);
  const roadMeters = Math.max(100, Math.round(straight * 1.28));
  const durationSeconds = Math.max(60, Math.round(roadMeters / modeSpeedMps(mode)));
  return {
    durationSeconds,
    distanceMeters: roadMeters,
    condition: 'ROUTE_EXISTS',
  };
}

// 1. Free Autocomplete via Photon (Komoot/OSM) with Nominatim fallback
export async function osmAutocomplete(query: string): Promise<OsmAutocompleteItem[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  // Primary: Photon (fast, clean OSM geocoder with instant coordinates)
  try {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(trimmed)}&limit=6&lang=en`;
    const resp = await fetchWithTimeout(
      url,
      { headers: { 'User-Agent': OSM_USER_AGENT, Accept: 'application/json' } },
      4500
    );
    if (resp.ok) {
      const data = (await resp.json()) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: {
            osm_id?: number;
            osm_type?: string;
            name?: string;
            street?: string;
            district?: string;
            city?: string;
            county?: string;
            state?: string;
            country?: string;
          };
        }>;
      };
      const items: OsmAutocompleteItem[] = [];
      const seen = new Set<string>();
      for (const f of data.features || []) {
        const coords = f.geometry?.coordinates;
        if (!coords || coords.length < 2) continue;
        const [lng, lat] = coords;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const p = f.properties || {};
        const mainText = p.name || p.street || p.district || p.city || trimmed;
        const secondaryParts = [p.district, p.city, p.state, p.country].filter(
          (part): part is string =>
            Boolean(part) && part!.toLowerCase() !== mainText.toLowerCase()
        );
        const dedupedSecondary = Array.from(new Set(secondaryParts)).join(', ');
        const formattedAddress = dedupedSecondary ? `${mainText}, ${dedupedSecondary}` : mainText;
        const key = `${mainText.toLowerCase()}|${dedupedSecondary.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({
          id: `osm_${p.osm_type || 'n'}_${p.osm_id || items.length}_${lat.toFixed(4)}`,
          mainText,
          secondaryText: dedupedSecondary,
          formattedAddress,
          lat,
          lng,
        });
      }
      if (items.length > 0) return items.slice(0, 5);
    }
  } catch {
    // Fall through to Nominatim
  }

  // Fallback: OpenStreetMap Nominatim
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&q=${encodeURIComponent(trimmed)}`;
    const resp = await fetchWithTimeout(
      url,
      { headers: { 'User-Agent': OSM_USER_AGENT, Accept: 'application/json' } },
      5000
    );
    if (!resp.ok) return [];
    const rows = (await resp.json()) as Array<{
      place_id?: number;
      lat?: string;
      lon?: string;
      name?: string;
      display_name?: string;
    }>;
    return rows
      .map((r, idx) => {
        const lat = Number(r.lat);
        const lng = Number(r.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const parts = (r.display_name || '').split(',').map((s) => s.trim()).filter(Boolean);
        const mainText = r.name || parts[0] || trimmed;
        const secondaryText = parts.slice(1, 4).join(', ');
        return {
          id: `nom_${r.place_id || idx}`,
          mainText,
          secondaryText,
          formattedAddress: r.display_name || mainText,
          lat,
          lng,
        };
      })
      .filter((x): x is OsmAutocompleteItem => x !== null);
  } catch {
    return [];
  }
}

// 2. Free Forward & Reverse Geocoding via OpenStreetMap Nominatim (and Photon backup)
export async function osmGeocode(params: {
  address?: string;
  lat?: number;
  lng?: number;
}): Promise<OsmGeocodeResult | null> {
  if (typeof params.lat === 'number' && typeof params.lng === 'number') {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${params.lat}&lon=${params.lng}&zoom=14&addressdetails=1`;
      const resp = await fetchWithTimeout(
        url,
        { headers: { 'User-Agent': OSM_USER_AGENT, Accept: 'application/json' } },
        5000
      );
      if (resp.ok) {
        const data = (await resp.json()) as {
          place_id?: number;
          display_name?: string;
          name?: string;
          address?: {
            neighbourhood?: string;
            suburb?: string;
            city_district?: string;
            town?: string;
            city?: string;
            state?: string;
            village?: string;
          };
        };
        const a = data.address || {};
        const shortName =
          a.neighbourhood ||
          a.suburb ||
          a.city_district ||
          a.town ||
          a.village ||
          a.city ||
          data.name ||
          (data.display_name ? data.display_name.split(',')[0].trim() : '') ||
          'Central Midpoint';
        return {
          lat: params.lat,
          lng: params.lng,
          formattedAddress: data.display_name || shortName,
          shortName,
          placeId: `nom_${data.place_id || 'rev'}`,
        };
      }
    } catch {
      // Fall through to coordinate fallback
    }
    return {
      lat: params.lat,
      lng: params.lng,
      formattedAddress: `${params.lat.toFixed(4)}, ${params.lng.toFixed(4)}`,
      shortName: 'Central Midpoint',
      placeId: '',
    };
  }

  if (params.address && params.address.trim()) {
    const items = await osmAutocomplete(params.address.trim());
    if (items.length > 0) {
      const top = items[0];
      return {
        lat: top.lat,
        lng: top.lng,
        formattedAddress: top.formattedAddress,
        shortName: top.mainText,
        placeId: top.id,
      };
    }
  }

  return null;
}

// 3. Free Route Matrix via OSRM Table API (with Haversine road-factor fallback)
export async function osmComputeRouteMatrix(
  origins: LatLng[],
  destinations: LatLng[],
  mode: string
): Promise<
  Array<{
    originIndex: number;
    destinationIndex: number;
    durationSeconds: number;
    distanceMeters: number;
    condition: string;
  }>
> {
  const allPoints = [...origins, ...destinations];
  const coords = allPoints.map((p) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(';');
  const sourceIdx = origins.map((_, i) => i).join(';');
  const destIdx = destinations.map((_, i) => origins.length + i).join(';');
  const profile = osrmProfile(mode);

  try {
    const url = `https://router.project-osrm.org/table/v1/${profile}/${coords}?sources=${sourceIdx}&destinations=${destIdx}&annotations=duration,distance`;
    const resp = await fetchWithTimeout(
      url,
      { headers: { 'User-Agent': OSM_USER_AGENT } },
      5500
    );
    if (resp.ok) {
      const data = (await resp.json()) as {
        code?: string;
        durations?: Array<Array<number | null>>;
        distances?: Array<Array<number | null>>;
      };
      if (data.code === 'Ok' && Array.isArray(data.durations)) {
        const out: Array<{
          originIndex: number;
          destinationIndex: number;
          durationSeconds: number;
          distanceMeters: number;
          condition: string;
        }> = [];
        for (let o = 0; o < origins.length; o++) {
          for (let d = 0; d < destinations.length; d++) {
            const rawDur = data.durations[o]?.[d];
            const rawDist = data.distances?.[o]?.[d];
            if (typeof rawDur === 'number' && Number.isFinite(rawDur)) {
              const dist =
                typeof rawDist === 'number' && Number.isFinite(rawDist)
                  ? Math.round(rawDist)
                  : Math.round(haversineMeters(origins[o], destinations[d]) * 1.28);
              out.push({
                originIndex: o,
                destinationIndex: d,
                durationSeconds: adjustDurationForMode(rawDur, dist, mode),
                distanceMeters: dist,
                condition: 'ROUTE_EXISTS',
              });
            } else {
              const est = estimateFallbackMatrixElement(origins[o], destinations[d], mode);
              out.push({ originIndex: o, destinationIndex: d, ...est });
            }
          }
        }
        return out;
      }
    }
  } catch {
    // Fall through to deterministic road-factor estimates
  }

  const fallback: Array<{
    originIndex: number;
    destinationIndex: number;
    durationSeconds: number;
    distanceMeters: number;
    condition: string;
  }> = [];
  for (let o = 0; o < origins.length; o++) {
    for (let d = 0; d < destinations.length; d++) {
      const est = estimateFallbackMatrixElement(origins[o], destinations[d], mode);
      fallback.push({ originIndex: o, destinationIndex: d, ...est });
    }
  }
  return fallback;
}

// 4. Free Single Route + Encoded Polyline via OSRM Route API
export async function osmComputeRoute(
  origin: LatLng,
  destination: LatLng,
  mode: string
): Promise<{
  durationSeconds: number;
  distanceMeters: number;
  encodedPolyline: string;
}> {
  const profile = osrmProfile(mode);
  const url = `https://router.project-osrm.org/route/v1/${profile}/${origin.lng.toFixed(5)},${origin.lat.toFixed(5)};${destination.lng.toFixed(5)},${destination.lat.toFixed(5)}?overview=full&geometries=polyline`;
  try {
    const resp = await fetchWithTimeout(
      url,
      { headers: { 'User-Agent': OSM_USER_AGENT } },
      5500
    );
    if (resp.ok) {
      const data = (await resp.json()) as {
        code?: string;
        routes?: Array<{ duration?: number; distance?: number; geometry?: string }>;
      };
      const best = data.routes?.[0];
      if (data.code === 'Ok' && best && typeof best.duration === 'number') {
        const dist =
          typeof best.distance === 'number'
            ? Math.round(best.distance)
            : Math.round(haversineMeters(origin, destination) * 1.28);
        return {
          durationSeconds: adjustDurationForMode(best.duration, dist, mode),
          distanceMeters: dist,
          encodedPolyline: best.geometry || encodeSimplePolyline([origin, destination]),
        };
      }
    }
  } catch {
    // Fall through to straight-line polyline fallback
  }

  const est = estimateFallbackMatrixElement(origin, destination, mode);
  return {
    durationSeconds: est.durationSeconds,
    distanceMeters: est.distanceMeters,
    encodedPolyline: encodeSimplePolyline([origin, destination]),
  };
}

function classifyOsmTag(tags: Record<string, string>): {
  category: 'food' | 'entertainment' | 'hangout' | 'activities';
  primaryType: string;
  primaryTypeLabel: string;
} {
  const amenity = (tags.amenity || '').toLowerCase();
  const leisure = (tags.leisure || '').toLowerCase();
  const tourism = (tags.tourism || '').toLowerCase();
  const shop = (tags.shop || '').toLowerCase();

  if (['restaurant', 'cafe', 'fast_food', 'ice_cream', 'bakery', 'food_court'].includes(amenity) || shop === 'bakery') {
    const type = amenity || shop || 'restaurant';
    const labelMap: Record<string, string> = {
      restaurant: 'Restaurant',
      cafe: 'Cafe',
      fast_food: 'Casual Dining',
      ice_cream: 'Ice Cream & Desserts',
      bakery: 'Bakery',
      food_court: 'Food Court',
    };
    return { category: 'food', primaryType: type, primaryTypeLabel: labelMap[type] || 'Food & Drink' };
  }

  if (
    ['cinema', 'theatre', 'nightclub'].includes(amenity) ||
    ['bowling_alley', 'amusement_arcade', 'pitch', 'sports_centre', 'stadium'].includes(leisure)
  ) {
    const type = leisure || amenity;
    const labelMap: Record<string, string> = {
      cinema: 'Cinema',
      theatre: 'Theatre',
      nightclub: 'Nightlife',
      bowling_alley: 'Bowling Alley',
      amusement_arcade: 'Gaming Arcade',
      pitch: 'Sports Turf',
      sports_centre: 'Sports Complex',
      stadium: 'Sports Arena',
    };
    return {
      category: 'entertainment',
      primaryType: type,
      primaryTypeLabel: labelMap[type] || 'Entertainment',
    };
  }

  if (['museum', 'gallery', 'attraction', 'zoo'].includes(tourism) || leisure === 'fitness_centre') {
    const type = tourism || leisure;
    const labelMap: Record<string, string> = {
      museum: 'Museum',
      gallery: 'Art Gallery',
      attraction: 'Attraction',
      zoo: 'Zoo',
      fitness_centre: 'Fitness & Activity',
    };
    return { category: 'activities', primaryType: type, primaryTypeLabel: labelMap[type] || 'Activity' };
  }

  if (['park', 'garden'].includes(leisure) || shop === 'mall' || ['bar', 'pub'].includes(amenity)) {
    const type = leisure || shop || amenity;
    const labelMap: Record<string, string> = {
      park: 'Park',
      garden: 'Garden',
      mall: 'Shopping Mall',
      bar: 'Bar & Lounge',
      pub: 'Pub',
    };
    return { category: 'hangout', primaryType: type, primaryTypeLabel: labelMap[type] || 'Hangout Spot' };
  }

  return { category: 'hangout', primaryType: 'hangout', primaryTypeLabel: 'Local Spot' };
}

function buildOverpassQuery(center: LatLng, radiusMeters: number, category: string): string {
  const r = Math.min(6000, Math.max(1200, Math.round(radiusMeters)));
  const around = `around:${r},${center.lat.toFixed(5)},${center.lng.toFixed(5)}`;
  const clauses: string[] = [];

  if (category === 'food') {
    clauses.push(`nwr[${around}]["amenity"~"^(restaurant|cafe|bakery|ice_cream|fast_food)$"]["name"]`);
  } else if (category === 'entertainment') {
    clauses.push(`nwr[${around}]["amenity"~"^(cinema|theatre)$"]["name"]`);
    clauses.push(`nwr[${around}]["leisure"~"^(bowling_alley|amusement_arcade|pitch|sports_centre|stadium)$"]["name"]`);
  } else if (category === 'hangout') {
    clauses.push(`nwr[${around}]["leisure"~"^(park|garden)$"]["name"]`);
    clauses.push(`nwr[${around}]["shop"="mall"]["name"]`);
    clauses.push(`nwr[${around}]["amenity"~"^(cafe|bar|pub)$"]["name"]`);
  } else if (category === 'activities') {
    clauses.push(`nwr[${around}]["tourism"~"^(museum|gallery|attraction|zoo)$"]["name"]`);
    clauses.push(`nwr[${around}]["leisure"~"^(sports_centre|pitch|bowling_alley)$"]["name"]`);
  } else {
    clauses.push(`nwr[${around}]["amenity"~"^(restaurant|cafe|cinema)$"]["name"]`);
    clauses.push(`nwr[${around}]["leisure"~"^(park|sports_centre|pitch|bowling_alley)$"]["name"]`);
    clauses.push(`nwr[${around}]["shop"="mall"]["name"]`);
    clauses.push(`nwr[${around}]["tourism"~"^(museum|attraction)$"]["name"]`);
  }

  return `[out:json][timeout:6];(${clauses.join(';')};);out center 30;`;
}

// 5. Free Nearby Places via OpenStreetMap Overpass API
export async function osmNearbyPlaces(
  center: LatLng,
  radiusMeters: number,
  category: string,
  travelMode: string
): Promise<OsmPlaceItem[]> {
  const query = buildOverpassQuery(center, radiusMeters, category);
  try {
    const resp = await fetchWithTimeout(
      'https://overpass-api.de/api/interpreter',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'User-Agent': OSM_USER_AGENT,
        },
        body: `data=${encodeURIComponent(query)}`,
      },
      7000
    );
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      elements?: Array<{
        type?: string;
        id?: number;
        lat?: number;
        lon?: number;
        center?: { lat?: number; lon?: number };
        tags?: Record<string, string>;
      }>;
    };

    const items: OsmPlaceItem[] = [];
    const seen = new Set<string>();
    const speedMps = modeSpeedMps(travelMode);

    for (const el of data.elements || []) {
      const tags = el.tags || {};
      const name = (tags.name || '').trim();
      if (!name) continue;
      const lat = el.lat ?? el.center?.lat;
      const lng = el.lon ?? el.center?.lon;
      if (typeof lat !== 'number' || typeof lng !== 'number') continue;

      const dedupeKey = `${name.toLowerCase()}|${lat.toFixed(3)},${lng.toFixed(3)}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const { category: cat, primaryType, primaryTypeLabel } = classifyOsmTag(tags);
      const addrParts = [
        tags['addr:housenumber'] && tags['addr:street']
          ? `${tags['addr:housenumber']} ${tags['addr:street']}`
          : tags['addr:street'],
        tags['addr:suburb'] || tags['addr:neighbourhood'],
        tags['addr:city'],
      ].filter(Boolean);
      const address = addrParts.length > 0 ? addrParts.join(', ') : `${primaryTypeLabel} near midpoint`;
      const distanceMeters = Math.round(haversineMeters(center, { lat, lng }));
      const estMinutes = Math.max(1, Math.round((distanceMeters * 1.25) / (speedMps * 60)));
      const rawWebsite = tags.website || tags['contact:website'] || '';
      const websiteUri =
        rawWebsite.startsWith('http://') || rawWebsite.startsWith('https://') ? rawWebsite : null;

      const queryStr = encodeURIComponent(`${name} ${lat.toFixed(5)},${lng.toFixed(5)}`);
      items.push({
        id: `osm_${el.type || 'n'}_${el.id || items.length}`,
        name,
        address,
        shortAddress: address,
        location: { lat, lng },
        rating: null,
        userRatingCount: null,
        priceLevel: null,
        budgetTier: null,
        priceDisplay: '',
        openNow: null,
        weekdayDescriptions: tags.opening_hours ? [tags.opening_hours] : [],
        photoName: null,
        photoAttributions: [],
        category: cat,
        primaryType,
        primaryTypeLabel,
        types: [primaryType],
        websiteUri,
        googleMapsUri: `https://www.google.com/maps/search/?api=1&query=${queryStr}`,
        directionsUri: `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lng.toFixed(6)}`,
        distanceFromMidpointMeters: distanceMeters,
        estimatedMinutesFromMidpoint: estMinutes,
      });
    }

    return items
      .sort((a, b) => a.distanceFromMidpointMeters - b.distanceFromMidpointMeters)
      .slice(0, 20);
  } catch {
    return [];
  }
}

import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ExternalLink, Loader2, Navigation, Star } from 'lucide-react';
import { formatDistance, formatDuration, isSafeHttpUrl } from '../services/mapsApi';
import StarBorder from './StarBorder';
import type {
  CandidateArea,
  ComputedParticipantRoute,
  LatLng,
  ParticipantInput,
  PlaceRecommendation,
} from '../types';

const OpenStreetMapFallback = lazy(() => import('./OpenStreetMapFallback'));

interface InteractiveMidwayMapProps {
  participants: ParticipantInput[];
  activeArea: CandidateArea | null;
  geographicMidpoint: LatLng | null;
  places: PlaceRecommendation[];
  selectedPlace: PlaceRecommendation | null;
  routes: ComputedParticipantRoute[];
  isLoadingRoutes: boolean;
  useFallbackMap?: boolean;
  onSelectPlace: (place: PlaceRecommendation) => void;
}

const DEFAULT_CENTER: LatLng = { lat: 12.9716, lng: 77.5946 };
const MAP_ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];
const MAP_CONTAINER_STYLE: React.CSSProperties = { width: '100%', height: '100%' };

function MapPolylinesAndBounds({
  participants,
  targetLocation,
  routes,
  places,
}: {
  participants: ParticipantInput[];
  targetLocation: LatLng | null;
  routes: ComputedParticipantRoute[];
  places: PlaceRecommendation[];
}) {
  const map = useMap();
  const geometryLib = useMapsLibrary('geometry');
  const coreLib = useMapsLibrary('core');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);

  // Fit bounds when participants or targetLocation change
  const boundsKey = useMemo(() => {
    const pKey = participants
      .filter((p) => p.location)
      .map((p) => `${p.location!.lat.toFixed(4)},${p.location!.lng.toFixed(4)}`)
      .join('|');
    const tKey = targetLocation
      ? `${targetLocation.lat.toFixed(4)},${targetLocation.lng.toFixed(4)}`
      : '';
    return `${pKey}=>${tKey}`;
  }, [participants, targetLocation]);

  const lastFittedKeyRef = useRef<string>('');

  useEffect(() => {
    const pts: LatLng[] = participants
      .filter((p) => p.location !== null)
      .map((p) => p.location!);
    if (targetLocation) pts.push(targetLocation);
    if (pts.length === 0) {
      lastFittedKeyRef.current = '';
      return;
    }
    if (!map || !coreLib || !boundsKey || boundsKey === lastFittedKeyRef.current) return;

    if (pts.length === 1) {
      map.panTo(pts[0]);
      map.setZoom(13);
      lastFittedKeyRef.current = boundsKey;
      return;
    }

    const bounds = new coreLib.LatLngBounds();
    pts.forEach((pt) => bounds.extend(pt));
    // Also include top 3 nearby places if very close so pins stay framed
    places.slice(0, 3).forEach((pl) => bounds.extend(pl.location));
    map.fitBounds(bounds, { top: 64, right: 64, bottom: 64, left: 64 });
    lastFittedKeyRef.current = boundsKey;
  }, [map, coreLib, boundsKey, participants, targetLocation, places]);

  // Draw route polylines in useRef (zero state mutation loops)
  const routesKey = useMemo(
    () =>
      routes
        .map((r) => `${r.participantId}:${r.color}:${r.encodedPolyline?.slice(0, 24) || 'none'}`)
        .join('|'),
    [routes]
  );

  useEffect(() => {
    // Clean up existing polylines
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    if (!map || !geometryLib || routes.length === 0) return;

    const created: google.maps.Polyline[] = [];
    for (const r of routes) {
      if (!r.encodedPolyline) continue;
      try {
        const path = geometryLib.encoding.decodePath(r.encodedPolyline);
        // Subtle white casing underneath for crisp contrast over streets
        const casing = new google.maps.Polyline({
          path,
          strokeColor: '#ffffff',
          strokeOpacity: 0.9,
          strokeWeight: 7,
          zIndex: 10,
          map,
        });
        const line = new google.maps.Polyline({
          path,
          strokeColor: r.color,
          strokeOpacity: 0.92,
          strokeWeight: 4,
          zIndex: 11,
          map,
        });
        created.push(casing, line);
      } catch (err) {
        console.error('Failed to decode route polyline:', err);
      }
    }

    polylinesRef.current = created;

    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [map, geometryLib, routesKey, routes]);

  return null;
}

export const InteractiveMidwayMap: React.FC<InteractiveMidwayMapProps> = ({
  participants,
  activeArea,
  geographicMidpoint,
  places,
  selectedPlace,
  routes,
  isLoadingRoutes,
  useFallbackMap = false,
  onSelectPlace,
}) => {
  const [infoPlace, setInfoPlace] = useState<PlaceRecommendation | null>(null);

  useEffect(() => {
    setInfoPlace(null);
  }, [activeArea?.id]);

  const pinnedParticipants = participants.filter((p) => p.location !== null);
  const activeTarget = selectedPlace?.location || activeArea?.location || geographicMidpoint;

  const initialCenter = activeTarget || pinnedParticipants[0]?.location || DEFAULT_CENTER;

  return (
    <StarBorder
      as="div"
      theme="dark"
      color="#ffffff"
      trailColor="#27272a"
      backgroundColor="#09090b"
      borderColor="#09090b"
      duration={5.6}
      direction="clockwise"
      stars={1}
      trailLength={0.26}
      thickness={1.5}
      radius={16}
      glow={0.85}
      hover="none"
      sparkle
      clickPulse
      className="flex flex-col items-stretch justify-start gap-0 p-[1.5px] w-full h-full font-normal shadow-[0_0_20px_-4px_rgba(9,9,11,0.42),0_16px_36px_-14px_rgba(9,9,11,0.26)]"
    >
      <div className="bg-white text-slate-900 rounded-[14.5px] overflow-hidden flex flex-col flex-1 w-full h-full">
        {/* Compact Map Legend Bar */}
      <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
          {pinnedParticipants.length > 0 ? (
            pinnedParticipants.map((p, idx) => {
              const route = routes.find((r) => r.participantId === p.id);
              const fallbackMetric = activeArea?.participantMetrics.find(
                (m) => m.participantId === p.id
              );
              const dur = route?.durationSeconds ?? fallbackMetric?.durationSeconds;
              const dist = route?.distanceMeters ?? fallbackMetric?.distanceMeters;

              return (
                <div key={p.id} className="flex items-center gap-2 whitespace-nowrap">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: p.color }}
                    aria-hidden="true"
                  />
                  <span className="font-medium text-slate-800">
                    {p.name || `Person ${idx + 1}`}
                  </span>
                  {dur != null && (
                    <span className="font-mono tabular-nums text-slate-500">
                      {formatDuration(dur)}
                      {dist != null ? ` · ${formatDistance(dist)}` : ''}
                    </span>
                  )}
                </div>
              );
            })
          ) : (
            <span className="text-slate-500">
              Live midpoint map · Enter locations to preview pins &amp; routes
            </span>
          )}
        </div>

        <div className="text-xs text-slate-500 whitespace-nowrap shrink-0">
          {isLoadingRoutes
            ? 'Updating live routes...'
            : selectedPlace
              ? `Routing to ${selectedPlace.name}`
              : activeArea
                ? `Midpoint: ${activeArea.name}`
                : 'Interactive map'}
        </div>
      </div>

      {/* Explicit-height Map Container (CF2 compliance) */}
      <div className="relative w-full flex-1 min-h-[420px] lg:min-h-[520px]">
        {useFallbackMap ? (
          <Suspense
            fallback={
              <div className="w-full h-full min-h-[420px] lg:min-h-[520px] flex items-center justify-center bg-slate-50 text-xs text-slate-600 gap-2">
                <Loader2 className="w-4 h-4 text-indigo-600 animate-spin" />
                Loading OpenStreetMap view...
              </div>
            }
          >
            <OpenStreetMapFallback
              participants={pinnedParticipants}
              activeArea={activeArea}
              targetLocation={activeTarget}
              places={places}
              selectedPlace={selectedPlace}
              routes={routes}
              initialCenter={initialCenter}
              onSelectPlace={onSelectPlace}
            />
          </Suspense>
        ) : (
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={initialCenter}
            defaultZoom={12}
            reuseMaps
            gestureHandling="greedy"
            streetViewControl={false}
            mapTypeControl={false}
            internalUsageAttributionIds={MAP_ATTRIBUTION_IDS}
            style={MAP_CONTAINER_STYLE}
          >
            <MapPolylinesAndBounds
              participants={pinnedParticipants}
              targetLocation={activeTarget}
              routes={routes}
              places={places}
            />

          {/* Friend Starting Location Markers */}
          {pinnedParticipants.map((p, idx) => (
            <AdvancedMarker
              key={p.id}
              position={p.location!}
              title={`${p.name}: ${p.formattedAddress || p.query}`}
              zIndex={40}
            >
              <div className="flex flex-col items-center -translate-y-1">
                <div
                  className="px-2.5 py-1 rounded-full text-xs font-semibold text-white shadow-md border-2 border-white whitespace-nowrap flex items-center gap-1.5"
                  style={{ backgroundColor: p.color }}
                >
                  <span className="font-mono tabular-nums">P{idx + 1}</span>
                  <span className="max-w-[90px] truncate">{p.name}</span>
                </div>
                <div
                  className="w-2.5 h-2.5 rotate-45 -mt-1.5 border-r-2 border-b-2 border-white"
                  style={{ backgroundColor: p.color }}
                />
              </div>
            </AdvancedMarker>
          ))}

          {/* Active Practical Midpoint Marker */}
          {activeArea && (
            <AdvancedMarker
              position={activeArea.location}
              title={`Midpoint: ${activeArea.name}`}
              zIndex={50}
            >
              <div className="flex flex-col items-center">
                <div className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold shadow-lg border-2 border-white flex items-center gap-1.5 whitespace-nowrap">
                  <Navigation className="w-3.5 h-3.5 text-indigo-300" />
                  <span>{activeArea.name}</span>
                </div>
                <div className="w-3 h-3 rounded-full bg-indigo-600 border-2 border-white shadow mt-1" />
              </div>
            </AdvancedMarker>
          )}

          {/* Recommended Nearby Place Markers */}
          {places.slice(0, 18).map((place, idx) => {
            const isSelected = selectedPlace?.id === place.id;
            return (
              <AdvancedMarker
                key={place.id}
                position={place.location}
                title={place.name}
                zIndex={isSelected ? 60 : 25}
                onClick={() => setInfoPlace(place)}
              >
                <div
                  className={`transition-transform duration-150 cursor-pointer flex items-center justify-center rounded-full border-2 border-white shadow-md font-mono text-[11px] font-semibold tabular-nums ${
                    isSelected
                      ? 'w-9 h-9 bg-indigo-600 text-white scale-110 ring-4 ring-indigo-500/25'
                      : 'w-7 h-7 bg-white text-slate-800 hover:scale-110 hover:bg-indigo-50'
                  }`}
                >
                  {idx + 1}
                </div>
              </AdvancedMarker>
            );
          })}

          {/* Place InfoWindow */}
          {infoPlace && (
            <InfoWindow
              position={infoPlace.location}
              onCloseClick={() => setInfoPlace(null)}
              maxWidth={270}
            >
              <div className="p-1 text-slate-900">
                <div className="font-display font-semibold text-sm leading-snug">
                  {infoPlace.name}
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                  {infoPlace.rating !== null && (
                    <span className="inline-flex items-center gap-0.5 font-mono tabular-nums font-medium text-slate-800">
                      <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                      {infoPlace.rating.toFixed(1)}
                    </span>
                  )}
                  {infoPlace.priceDisplay && (
                    <>
                      <span>·</span>
                      <span>{infoPlace.priceDisplay}</span>
                    </>
                  )}
                  <span>·</span>
                  <span className="font-mono tabular-nums">
                    {formatDistance(infoPlace.distanceFromMidpointMeters)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500 line-clamp-2">
                  {infoPlace.shortAddress || infoPlace.address}
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectPlace(infoPlace);
                      setInfoPlace(null);
                    }}
                    className="px-2.5 py-1.5 bg-indigo-600 text-white text-xs font-medium rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap"
                  >
                    Route everyone here
                  </button>
                  {isSafeHttpUrl(infoPlace.directionsUri) && (
                    <a
                      href={infoPlace.directionsUri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 hover:text-indigo-600 whitespace-nowrap"
                    >
                      Maps
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            </InfoWindow>
          )}
          </GoogleMap>
        )}
      </div>
      </div>
    </StarBorder>
  );
};

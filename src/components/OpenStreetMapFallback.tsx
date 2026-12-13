import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ExternalLink, Star, X } from 'lucide-react';
import { formatDistance, isSafeHttpUrl } from '../services/mapsApi';
import type {
  CandidateArea,
  ComputedParticipantRoute,
  LatLng,
  ParticipantInput,
  PlaceRecommendation,
} from '../types';

interface OpenStreetMapFallbackProps {
  participants: ParticipantInput[];
  activeArea: CandidateArea | null;
  targetLocation: LatLng | null;
  places: PlaceRecommendation[];
  selectedPlace: PlaceRecommendation | null;
  routes: ComputedParticipantRoute[];
  initialCenter: LatLng;
  onSelectPlace: (place: PlaceRecommendation) => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeColor(color: string): string {
  return /^#[0-9A-Fa-f]{3,8}$/.test(color) ? color : '#4F46E5';
}

function decodePolyline(encoded: string): [number, number][] {
  const points: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const dLat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const dLng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

const OpenStreetMapFallback: React.FC<OpenStreetMapFallbackProps> = ({
  participants,
  activeArea,
  targetLocation,
  places,
  selectedPlace,
  routes,
  initialCenter,
  onSelectPlace,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayLayerRef = useRef<L.LayerGroup | null>(null);
  const lastFittedKeyRef = useRef<string>('');
  const [infoPlace, setInfoPlace] = useState<PlaceRecommendation | null>(null);

  useEffect(() => {
    setInfoPlace(null);
  }, [activeArea?.id]);

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [initialCenter.lat, initialCenter.lng],
      zoom: 12,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      subdomains: 'abcd',
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener noreferrer">CARTO</a>',
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    overlayLayerRef.current = layerGroup;

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        map.invalidateSize();
      });
      resizeObserver.observe(el);
    }

    return () => {
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
      overlayLayerRef.current = null;
      lastFittedKeyRef.current = '';
    };
    // Initialize map once with starting center
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  // Sync markers and polylines
  useEffect(() => {
    const map = mapRef.current;
    const group = overlayLayerRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // 1. Route polylines (white casing + participant color)
    for (const r of routes) {
      if (!r.encodedPolyline) continue;
      const coords = decodePolyline(r.encodedPolyline);
      if (coords.length < 2) continue;
      L.polyline(coords, {
        color: '#ffffff',
        weight: 7,
        opacity: 0.9,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(group);
      L.polyline(coords, {
        color: sanitizeColor(r.color),
        weight: 4,
        opacity: 0.92,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(group);
    }

    // 2. Nearby place numbered pins
    places.slice(0, 18).forEach((place, idx) => {
      const isSelected = selectedPlace?.id === place.id;
      const size = isSelected ? 36 : 28;
      const icon = L.divIcon({
        className: 'midway-osm-icon',
        html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;border:2px solid #ffffff;box-shadow:0 3px 10px rgba(15,23,42,0.22);display:flex;align-items:center;justify-content:center;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;font-weight:700;cursor:pointer;background:${
          isSelected ? '#4F46E5' : '#ffffff'
        };color:${isSelected ? '#ffffff' : '#1e293b'};">${idx + 1}</div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });
      const marker = L.marker([place.location.lat, place.location.lng], {
        icon,
        zIndexOffset: isSelected ? 600 : 200,
        title: place.name,
      });
      marker.on('click', () => setInfoPlace(place));
      marker.addTo(group);
    });

    // 3. Participant starting markers
    participants.forEach((p, idx) => {
      if (!p.location) return;
      const safeColor = sanitizeColor(p.color);
      const safeName = escapeHtml((p.name || `Person ${idx + 1}`).slice(0, 18));
      const icon = L.divIcon({
        className: 'midway-osm-icon',
        html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);pointer-events:auto;">
          <div style="padding:4px 10px;border-radius:9999px;background:${safeColor};color:#ffffff;font-size:11px;font-weight:600;border:2px solid #ffffff;box-shadow:0 4px 12px rgba(15,23,42,0.24);white-space:nowrap;display:flex;align-items:center;gap:5px;">
            <span style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">P${idx + 1}</span>
            <span>${safeName}</span>
          </div>
          <div style="width:9px;height:9px;transform:rotate(45deg);margin-top:-5px;background:${safeColor};border-right:2px solid #ffffff;border-bottom:2px solid #ffffff;"></div>
        </div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });
      L.marker([p.location.lat, p.location.lng], {
        icon,
        zIndexOffset: 400,
        title: `${p.name}: ${p.formattedAddress || p.query}`,
      }).addTo(group);
    });

    // 4. Active practical midpoint marker
    if (activeArea) {
      const safeArea = escapeHtml(activeArea.name.slice(0, 26));
      const icon = L.divIcon({
        className: 'midway-osm-icon',
        html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
          <div style="padding:5px 11px;border-radius:12px;background:#0f172a;color:#ffffff;font-size:12px;font-weight:600;border:2px solid #ffffff;box-shadow:0 6px 16px rgba(15,23,42,0.28);white-space:nowrap;">
            ${safeArea}
          </div>
          <div style="width:12px;height:12px;border-radius:9999px;background:#4F46E5;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.25);margin-top:3px;"></div>
        </div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });
      L.marker([activeArea.location.lat, activeArea.location.lng], {
        icon,
        zIndexOffset: 500,
        title: `Midpoint: ${activeArea.name}`,
      }).addTo(group);
    }

    // 5. Fit viewport bounds when participants/target change
    const pts: [number, number][] = participants
      .filter((p) => p.location !== null)
      .map((p) => [p.location!.lat, p.location!.lng]);
    if (targetLocation) {
      pts.push([targetLocation.lat, targetLocation.lng]);
    }
    if (pts.length === 0) {
      lastFittedKeyRef.current = '';
      return;
    }
    if (boundsKey && boundsKey !== lastFittedKeyRef.current) {
      if (pts.length === 1) {
        map.setView(pts[0], 13);
      } else {
        places.slice(0, 3).forEach((pl) => pts.push([pl.location.lat, pl.location.lng]));
        map.fitBounds(L.latLngBounds(pts), { padding: [56, 56], maxZoom: 15 });
      }
      lastFittedKeyRef.current = boundsKey;
    }
  }, [participants, activeArea, targetLocation, places, selectedPlace, routes, boundsKey]);

  return (
    <div className="relative w-full h-full min-h-[420px] lg:min-h-[520px]">
      <div
        ref={containerRef}
        className="w-full h-full min-h-[420px] lg:min-h-[520px] z-0"
        aria-label="Interactive OpenStreetMap midpoint map"
      />

      {/* Interactive Place Detail Card */}
      {infoPlace && (
        <div className="absolute bottom-4 left-4 right-4 sm:right-auto sm:w-72 z-[450] bg-white border border-slate-200 rounded-xl shadow-lg p-3.5 text-slate-900">
          <div className="flex items-start justify-between gap-2">
            <div className="font-display font-semibold text-sm leading-snug">
              {infoPlace.name}
            </div>
            <button
              type="button"
              onClick={() => setInfoPlace(null)}
              aria-label="Close place preview"
              className="p-0.5 text-slate-400 hover:text-slate-700 rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
            {infoPlace.rating !== null && (
              <span className="inline-flex items-center gap-0.5 font-mono tabular-nums font-medium text-slate-800">
                <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                {infoPlace.rating.toFixed(1)}
              </span>
            )}
            <span className="capitalize">{infoPlace.primaryTypeLabel}</span>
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
      )}
    </div>
  );
};

export default OpenStreetMapFallback;

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Crosshair,
  Loader2,
  MapPin,
  Trash2,
  X,
} from 'lucide-react';
import {
  useAutocompleteSuggestions,
  type AutocompleteItem,
} from '../hooks/useAutocompleteSuggestions';
import { geocodeLocation } from '../services/mapsApi';
import type { ParticipantInput, TravelMode } from '../types';
import { TRAVEL_MODE_LABELS } from '../types';

interface LocationAutocompleteInputProps {
  participant: ParticipantInput;
  index: number;
  canRemove: boolean;
  defaultTravelMode: TravelMode;
  onUpdate: (id: string, patch: Partial<ParticipantInput>) => void;
  onRemove: (id: string) => void;
}

export const LocationAutocompleteInput: React.FC<LocationAutocompleteInputProps> = ({
  participant,
  index,
  canRemove,
  defaultTravelMode,
  onUpdate,
  onRemove,
}) => {
  const placesLib = useMapsLibrary('places');
  const containerRef = useRef<HTMLDivElement>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const [isFocused, setIsFocused] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [isResolving, setIsResolving] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const shouldFetch = isFocused && !participant.location && participant.query.trim().length >= 3;
  const { suggestions, isLoading, error, isRateLimited, retry, resetSession } =
    useAutocompleteSuggestions(participant.query, shouldFetch);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelectSuggestion = useCallback(
    async (item: AutocompleteItem) => {
      setLocalError(null);
      setIsFocused(false);

      // Free OpenStreetMap suggestion already includes coordinates (0 Google API calls!)
      if (item.source === 'osm' && item.osmLocation) {
        onUpdate(participant.id, {
          query: item.mainText,
          formattedAddress: item.osmLocation.formattedAddress,
          location: { lat: item.osmLocation.lat, lng: item.osmLocation.lng },
          placeId: item.id,
        });
        resetSession();
        return;
      }

      const pred = item.googleSuggestion?.placePrediction;
      setIsResolving(true);

      try {
        if (placesLib && pred) {
          const place = pred.toPlace();
          await place.fetchFields({
            fields: ['displayName', 'formattedAddress', 'location'],
          });

          const loc = place.location;
          if (loc) {
            const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
            const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
            const label =
              place.formattedAddress || place.displayName || pred.text?.text || item.mainText;

            if (!isMountedRef.current) return;
            onUpdate(participant.id, {
              query: pred.mainText?.text || place.displayName || label,
              formattedAddress: label,
              location: { lat, lng },
              placeId: pred.placeId || place.id,
            });
            resetSession();
            return;
          }
        }

        // Fallback to server geocode (which automatically falls back to free OSM) if fetchFields didn't return coords
        const queryText = item.secondaryText
          ? `${item.mainText}, ${item.secondaryText}`
          : item.mainText;
        const geo = await geocodeLocation({ address: queryText });
        if (!isMountedRef.current) return;
        onUpdate(participant.id, {
          query: geo.shortName || item.mainText,
          formattedAddress: geo.formattedAddress,
          location: { lat: geo.lat, lng: geo.lng },
          placeId: geo.placeId || item.id,
        });
        resetSession();
      } catch (err) {
        if (!isMountedRef.current) return;
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT') || msg.includes('429')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        // Retry once via free server geocode fallback when Google Place.fetchFields hits 100/day quota
        try {
          const queryText = item.secondaryText
            ? `${item.mainText}, ${item.secondaryText}`
            : item.mainText;
          const geo = await geocodeLocation({ address: queryText });
          if (!isMountedRef.current) return;
          onUpdate(participant.id, {
            query: geo.shortName || item.mainText,
            formattedAddress: geo.formattedAddress,
            location: { lat: geo.lat, lng: geo.lng },
            placeId: geo.placeId || item.id,
          });
          resetSession();
          return;
        } catch {
          if (!isMountedRef.current) return;
          setLocalError('Could not load coordinates. Please try selecting again.');
        }
      } finally {
        if (isMountedRef.current) setIsResolving(false);
      }
    },
    [placesLib, participant.id, onUpdate, resetSession]
  );

  const handleManualGeocode = useCallback(async () => {
    const trimmed = participant.query.trim();
    if (!trimmed || participant.location) return;
    setIsResolving(true);
    setLocalError(null);
    setIsFocused(false);
    try {
      const geo = await geocodeLocation({ address: trimmed });
      if (!isMountedRef.current) return;
      onUpdate(participant.id, {
        query: geo.shortName || trimmed,
        formattedAddress: geo.formattedAddress,
        location: { lat: geo.lat, lng: geo.lng },
        placeId: geo.placeId,
      });
    } catch (err) {
      if (!isMountedRef.current) return;
      setLocalError(err instanceof Error ? err.message : 'Location not found.');
    } finally {
      if (isMountedRef.current) setIsResolving(false);
    }
  }, [participant.id, participant.query, participant.location, onUpdate]);

  const handleUseCurrentLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setLocalError('Geolocation is not supported in this browser.');
      return;
    }
    setIsLocating(true);
    setLocalError(null);
    setIsFocused(false);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        if (!isMountedRef.current) return;
        const { latitude, longitude } = pos.coords;
        try {
          const geo = await geocodeLocation({ lat: latitude, lng: longitude });
          if (!isMountedRef.current) return;
          onUpdate(participant.id, {
            query: geo.shortName || 'Current location',
            formattedAddress: geo.formattedAddress,
            location: { lat: latitude, lng: longitude },
            placeId: geo.placeId,
          });
        } catch {
          if (!isMountedRef.current) return;
          onUpdate(participant.id, {
            query: 'Current location',
            formattedAddress: `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`,
            location: { lat: latitude, lng: longitude },
          });
        } finally {
          if (isMountedRef.current) setIsLocating(false);
        }
      },
      (geoErr) => {
        if (!isMountedRef.current) return;
        setIsLocating(false);
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setLocalError('Location permission denied. Type a neighborhood or address instead.');
        } else {
          setLocalError('Unable to detect your GPS location right now.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, [participant.id, onUpdate]);

  const placeholder =
    index === 0
      ? 'Your starting area, landmark, or address'
      : index === 1
        ? "Friend's starting area, landmark, or address"
        : `Person ${index + 1}'s starting location`;

  const modeValue = participant.travelMode || defaultTravelMode;

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: participant.color }}
            aria-hidden="true"
          />
          <input
            type="text"
            value={participant.name}
            onChange={(e) => onUpdate(participant.id, { name: e.target.value.slice(0, 32) })}
            aria-label={`Name for participant ${index + 1}`}
            className="text-xs font-medium text-slate-700 bg-transparent border-0 p-0 focus:outline-none focus:ring-0 w-36 truncate hover:text-slate-950"
          />
          <AnimatePresence>
            {participant.location && (
              <motion.span
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.85 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="text-[11px] font-medium text-emerald-700 flex items-center gap-1 shrink-0"
              >
                <CheckCircle2 className="w-3 h-3" />
                Ready
              </motion.span>
            )}
          </AnimatePresence>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <select
            value={modeValue}
            onChange={(e) =>
              onUpdate(participant.id, { travelMode: e.target.value as TravelMode })
            }
            aria-label={`Travel mode for ${participant.name}`}
            className="text-xs font-medium text-slate-500 hover:text-slate-800 bg-transparent hover:bg-slate-100/80 rounded-md px-2 py-1 border border-transparent focus:border-slate-300 cursor-pointer transition-colors"
          >
            {(Object.keys(TRAVEL_MODE_LABELS) as TravelMode[]).map((mode) => (
              <option key={mode} value={mode}>
                {TRAVEL_MODE_LABELS[mode]}
              </option>
            ))}
          </select>

          {canRemove && (
            <button
              type="button"
              onClick={() => onRemove(participant.id)}
              className="p-1 text-slate-400 hover:text-rose-600 rounded-md transition-colors"
              aria-label={`Remove ${participant.name}`}
              title="Remove location"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="relative flex items-center">
        <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
        <input
          type="text"
          value={participant.query}
          aria-label={`Starting location for ${participant.name || `Person ${index + 1}`}`}
          autoComplete="off"
          onFocus={() => setIsFocused(true)}
          onChange={(e) => {
            setLocalError(null);
            onUpdate(participant.id, {
              query: e.target.value,
              location: null,
              formattedAddress: '',
              placeId: undefined,
            });
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !participant.location && participant.query.trim()) {
              e.preventDefault();
              if (suggestions.length > 0) {
                void handleSelectSuggestion(suggestions[0]);
              } else {
                void handleManualGeocode();
              }
            }
          }}
          placeholder={placeholder}
          className={`w-full pl-10 pr-24 py-3 text-sm bg-white rounded-xl border transition-colors text-slate-950 placeholder:text-slate-400 ${
            localError
              ? 'border-rose-300 focus:border-rose-500'
              : participant.location
                ? 'border-slate-300'
                : 'border-slate-200 hover:border-slate-300 focus:border-indigo-600'
          }`}
        />

        <div className="absolute right-2 flex items-center gap-0.5">
          {(isLoading || isResolving || isLocating) && (
            <Loader2 className="w-4 h-4 text-indigo-600 animate-spin mr-1" />
          )}

          {participant.query && !isLocating && (
            <button
              type="button"
              onClick={() => {
                setLocalError(null);
                resetSession();
                onUpdate(participant.id, {
                  query: '',
                  formattedAddress: '',
                  location: null,
                  placeId: undefined,
                });
              }}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors"
              aria-label="Clear location"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={handleUseCurrentLocation}
            disabled={isLocating}
            className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
            title="Use current GPS location (only used for this starting point)"
            aria-label={`Use current location for ${participant.name}`}
          >
            <Crosshair className="w-4 h-4" />
          </button>
        </div>
      </div>

      {participant.formattedAddress && participant.formattedAddress !== participant.query && (
        <p className="mt-1.5 text-xs text-slate-500 truncate pl-0.5">
          {participant.formattedAddress}
        </p>
      )}

      {localError && (
        <p className="mt-1.5 text-xs text-rose-600 pl-0.5" role="alert">
          {localError}
        </p>
      )}

      {/* Autocomplete Suggestions Dropdown */}
      <AnimatePresence>
        {isFocused && (suggestions.length > 0 || error) && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.99 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="absolute z-30 left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden origin-top"
          >
            {error ? (
              <div className="p-3 text-xs text-slate-600 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span>
                    {isRateLimited
                      ? 'Live suggestions are temporarily rate-limited.'
                      : 'Suggestions temporarily unavailable.'}
                  </span>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={retry}
                    className="text-slate-500 font-medium hover:text-slate-900 whitespace-nowrap shrink-0"
                  >
                    Retry
                  </button>
                </div>
                {participant.query.trim().length >= 2 && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => void handleManualGeocode()}
                    className="w-full text-left px-3 py-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-medium transition-colors flex items-center gap-2"
                  >
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      Search &ldquo;{participant.query.trim()}&rdquo; directly
                    </span>
                  </button>
                )}
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-60 overflow-y-auto" role="listbox">
                {suggestions.map((suggestion) => (
                  <li key={suggestion.id}>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => void handleSelectSuggestion(suggestion)}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-indigo-50/70 transition-colors flex items-start gap-2.5"
                    >
                      <MapPin className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 truncate">
                          {suggestion.mainText}
                        </div>
                        {suggestion.secondaryText && (
                          <div className="text-xs text-slate-500 truncate">
                            {suggestion.secondaryText}
                          </div>
                        )}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

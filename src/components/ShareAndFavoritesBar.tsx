import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  ExternalLink,
  Heart,
  Link2,
  Loader2,
  MapPin,
  MessageCircle,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  buildWhatsAppShareUrl,
  formatDistance,
  formatDuration,
} from '../services/mapsApi';
import type {
  CandidateArea,
  ComputedParticipantRoute,
  FavoritePlaceRecord,
  ParticipantInput,
  PlaceRecommendation,
} from '../types';

interface MeetupShareBannerProps {
  area: CandidateArea;
  selectedPlace: PlaceRecommendation | null;
  participants: ParticipantInput[];
  routes: ComputedParticipantRoute[];
  shareLink: string;
  isGeneratingLink: boolean;
  onGenerateShareLink: () => Promise<string>;
}

export const MeetupShareCard: React.FC<MeetupShareBannerProps> = ({
  area,
  selectedPlace,
  participants,
  routes,
  shareLink,
  isGeneratingLink,
  onGenerateShareLink,
}) => {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const venueName = selectedPlace ? selectedPlace.name : area.name;
  const venueAddress = selectedPlace
    ? selectedPlace.shortAddress || selectedPlace.address
    : area.subtitle;

  const whatsAppUrl = buildWhatsAppShareUrl({
    area,
    selectedPlace,
    routes,
    participants,
    shareLink,
  });

  const handleCopyLink = async () => {
    setCopyError(null);
    try {
      const url = await onGenerateShareLink();
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2600);
      } else {
        setCopyError('Copy manually from your browser address bar.');
      }
    } catch {
      setCopyError('Could not copy link right now.');
    }
  };

  return (
    <section className="bg-slate-900 text-white rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
      <div className="min-w-0">
        <div className="text-xs font-medium text-indigo-300">
          {selectedPlace ? 'Selected meetup venue' : 'Ready to invite everyone'}
        </div>
        <h2 className="mt-1 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
          {venueName}
        </h2>
        {venueAddress && (
          <p className="mt-1 text-sm text-slate-300 max-w-2xl">{venueAddress}</p>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-300">
          {participants
            .filter((p) => p.location)
            .map((p) => {
              const r = routes.find((rt) => rt.participantId === p.id);
              const m = area.participantMetrics.find((mt) => mt.participantId === p.id);
              const sec = r?.durationSeconds ?? m?.durationSeconds;
              const dist = r?.distanceMeters ?? m?.distanceMeters;
              return (
                <div key={p.id} className="flex items-center gap-2 whitespace-nowrap">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: p.color }}
                    aria-hidden="true"
                  />
                  <span className="font-medium text-white">{p.name}:</span>
                  <span className="font-mono tabular-nums">
                    {formatDuration(sec)}
                    {dist != null ? ` (${formatDistance(dist)})` : ''}
                  </span>
                </div>
              );
            })}
        </div>

        {copyError && <p className="mt-2 text-xs text-amber-300">{copyError}</p>}
      </div>

      <div className="flex flex-wrap items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={() => void handleCopyLink()}
          disabled={isGeneratingLink}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-white text-slate-900 text-sm font-semibold hover:bg-indigo-50 transition-colors whitespace-nowrap shrink-0"
        >
          {isGeneratingLink ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : copied ? (
            <Check className="w-4 h-4 text-emerald-600" />
          ) : (
            <Link2 className="w-4 h-4" />
          )}
          {copied ? 'Link copied!' : 'Copy share link'}
        </button>

        <a
          href={whatsAppUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-500 text-slate-950 text-sm font-semibold hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0"
        >
          <MessageCircle className="w-4 h-4" />
          Share on WhatsApp
        </a>
      </div>
    </section>
  );
};

interface SavedFavoritesDrawerProps {
  open: boolean;
  user: User | null;
  favorites: FavoritePlaceRecord[];
  isLoading: boolean;
  onClose: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onRemoveFavorite: (fav: FavoritePlaceRecord) => void;
}

export const SavedFavoritesDrawer: React.FC<SavedFavoritesDrawerProps> = ({
  open,
  user,
  favorites,
  isLoading,
  onClose,
  onSignIn,
  onSignOut,
  onRemoveFavorite,
}) => {
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/35 backdrop-blur-[2px] z-40"
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="fixed top-0 right-0 bottom-0 w-full max-w-md bg-white border-l border-slate-200 z-50 flex flex-col"
            aria-label="Saved favorite meetup places"
          >
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-slate-900">
                  Saved meetup spots
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {user
                    ? `Synced to ${user.displayName || user.email}`
                    : 'Saved locally on this browser'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 text-slate-400 hover:text-slate-900 rounded-xl transition-colors"
                aria-label="Close saved places"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Auth sync strip */}
            <div className="px-6 py-3.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-3">
              {user ? (
                <>
                  <span className="text-xs text-slate-600 truncate">
                    Signed in with Google
                  </span>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
                  >
                    Sign out
                  </button>
                </>
              ) : (
                <>
                  <span className="text-xs text-slate-600">
                    Sign in to sync favorites & create short share links
                  </span>
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="px-3 py-1.5 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0"
                  >
                    Sign in
                  </button>
                </>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {isLoading ? (
                <div className="py-12 flex items-center justify-center">
                  <Loader2 className="w-5 h-5 text-indigo-600 animate-spin" />
                </div>
              ) : favorites.length === 0 ? (
                <div className="py-12 text-center">
                  <Heart className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="mt-3 font-display font-semibold text-slate-900">
                    No saved spots yet
                  </p>
                  <p className="mt-1 text-xs text-slate-500 max-w-xs mx-auto">
                    Tap the heart on any recommended cafe, cinema, or hangout spot to keep it handy for your next meetup.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {favorites.map((fav) => (
                    <li key={fav.id} className="py-4 first:pt-0 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-display font-semibold text-sm text-slate-900 truncate">
                          {fav.name}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 flex items-start gap-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                          <span className="line-clamp-2">{fav.address}</span>
                        </div>
                        {fav.googleMapsUri && (
                          <a
                            href={fav.googleMapsUri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
                          >
                            Open in Google Maps
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => onRemoveFavorite(fav)}
                        className="p-2 text-slate-400 hover:text-rose-600 rounded-lg transition-colors shrink-0"
                        aria-label={`Remove ${fav.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
};

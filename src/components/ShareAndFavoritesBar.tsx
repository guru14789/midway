import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDown,
  ArrowRight,
  Check,
  Clock,
  Compass,
  Copy,
  ExternalLink,
  Heart,
  History,
  Link2,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  Send,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  buildRouteShareDetails,
  formatDistance,
  formatDuration,
  isSafeHttpUrl,
} from '../services/mapsApi';
import type {
  CandidateArea,
  ComputedParticipantRoute,
  FavoritePlaceRecord,
  MeetupHistoryRecord,
  ParticipantInput,
  PlaceRecommendation,
} from '../types';
import { TRAVEL_MODE_LABELS } from '../types';

interface MeetupShareBannerProps {
  area: CandidateArea;
  selectedPlace: PlaceRecommendation | null;
  participants: ParticipantInput[];
  routes: ComputedParticipantRoute[];
}

const EXPLORE_LOOP_WORDS = ['games', 'foods', 'theatre'] as const;

export const MeetupShareCard: React.FC<MeetupShareBannerProps> = ({
  area,
  selectedPlace,
  participants,
  routes,
}) => {
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [copiedState, setCopiedState] = useState<'none' | 'link' | 'text' | 'instagram'>('none');
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [exploreWordIndex, setExploreWordIndex] = useState(0);

  React.useEffect(() => {
    const id = window.setInterval(() => {
      setExploreWordIndex((prev) => (prev + 1) % EXPLORE_LOOP_WORDS.length);
    }, 2200);
    return () => window.clearInterval(id);
  }, []);

  const venueName = selectedPlace ? selectedPlace.name : area.name;
  const venueAddress = selectedPlace
    ? selectedPlace.shortAddress || selectedPlace.address
    : area.subtitle;

  const shareDetails = buildRouteShareDetails({
    area,
    selectedPlace,
    routes,
    participants,
  });

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  React.useEffect(() => {
    if (!shareModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShareModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shareModalOpen]);

  const copyTimerRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const triggerCopied = (kind: 'link' | 'text' | 'instagram') => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    setCopiedState(kind);
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedState('none');
      copyTimerRef.current = null;
    }, 2600);
  };

  const handleCopyMapsLink = async () => {
    setFeedbackError(null);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareDetails.mapsLocationUrl);
        triggerCopied('link');
      } else {
        setFeedbackError('Clipboard access is unavailable in this browser.');
      }
    } catch {
      setFeedbackError('Could not copy Google Maps link right now.');
    }
  };

  const handleCopyFullRoute = async (target: 'text' | 'instagram' = 'text') => {
    setFeedbackError(null);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareDetails.fullText);
        triggerCopied(target);
      } else {
        setFeedbackError('Clipboard access is unavailable in this browser.');
      }
    } catch {
      setFeedbackError('Could not copy location details right now.');
    }
  };

  const handleNativeShare = async () => {
    setFeedbackError(null);
    try {
      if (navigator.share) {
        await navigator.share({
          title: shareDetails.title,
          text: shareDetails.shortText,
          url: shareDetails.mapsLocationUrl,
        });
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      await handleCopyFullRoute('text');
    }
  };

  return (
    <>
      <section
        id="share-route"
        className="scroll-mt-24 bg-slate-950 text-white rounded-2xl p-6 sm:p-7"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="min-w-0">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={selectedPlace ? `place-${selectedPlace.id}` : `area-${area.id}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              >
                <div className="text-xs font-medium text-indigo-300">
                  {selectedPlace ? 'Selected meetup venue' : 'Recommended meeting midpoint'}
                </div>
                <h2 className="mt-1 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
                  {venueName}
                </h2>
                {venueAddress && (
                  <p className="mt-1 text-sm text-slate-300 max-w-2xl">{venueAddress}</p>
                )}
              </motion.div>
            </AnimatePresence>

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
          </div>

          {/* Compact Action Row with Share Icon Trigger */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              transition={{ duration: 0.14 }}
              onClick={() => {
                setFeedbackError(null);
                setShareModalOpen(true);
              }}
              aria-label="Share Google Maps location"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-500 text-white text-xs font-semibold hover:bg-indigo-400 transition-colors whitespace-nowrap shrink-0"
            >
              <Share2 className="w-4 h-4" />
              Share
            </motion.button>

            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              transition={{ duration: 0.14 }}
              onClick={() => void handleCopyMapsLink()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white text-slate-950 text-xs font-semibold hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              {copiedState === 'link' ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Link2 className="w-3.5 h-3.5" />
              )}
              {copiedState === 'link' ? 'Maps link copied' : 'Copy Maps link'}
            </motion.button>

            <motion.a
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              transition={{ duration: 0.14 }}
              href={shareDetails.directionsLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 text-white text-xs font-medium hover:bg-white/15 border border-white/10 transition-colors whitespace-nowrap shrink-0"
            >
              <MapPin className="w-3.5 h-3.5" />
              Open in Maps
            </motion.a>
          </div>
        </div>

        {/* Explore Places Near Midpoint Looping CTA */}
        <div className="mt-5 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              document.getElementById('places')?.scrollIntoView({
                behavior: 'smooth',
                block: 'start',
              });
            }}
            className="group inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs sm:text-sm font-medium text-slate-100 transition-colors"
          >
            <Compass className="w-4 h-4 text-indigo-300 shrink-0" />
            <span className="inline-flex items-center gap-1.5 flex-wrap">
              <span>Explore awesome</span>
              <span className="relative inline-flex items-center justify-center min-w-[54px] h-5 overflow-hidden text-indigo-300 font-semibold">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={EXPLORE_LOOP_WORDS[exploreWordIndex]}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                    className="inline-block whitespace-nowrap"
                  >
                    {EXPLORE_LOOP_WORDS[exploreWordIndex]}
                  </motion.span>
                </AnimatePresence>
              </span>
              <span>near midpoint</span>
            </span>
            <ArrowDown className="w-3.5 h-3.5 text-slate-300 group-hover:translate-y-0.5 transition-transform shrink-0" />
          </button>

          <span className="text-xs text-slate-400">
            Top-rated spots around {area.name}
          </span>
        </div>
      </section>

      {/* Share All Apps Modal */}
      <AnimatePresence>
        {shareModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Share Google Maps location"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setShareModalOpen(false)}
              className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            />

            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.98 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full sm:max-w-lg bg-white text-slate-900 rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
            >
              <div className="px-6 py-5 border-b border-slate-100 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="font-display text-lg font-semibold text-slate-950">
                    Share Google Maps location
                  </h3>
                  <p className="text-xs text-slate-500 truncate mt-0.5">
                    {venueName}
                    {venueAddress ? ` · ${venueAddress}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShareModalOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg transition-colors shrink-0"
                  aria-label="Close share dialog"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-5">
                {/* Social & Messaging Apps Grid */}
                <div className="grid grid-cols-3 gap-2.5">
                  <a
                    href={shareDetails.links.whatsapp}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col items-center justify-center gap-2 p-3.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200/80 hover:bg-emerald-100 transition-colors text-xs font-semibold"
                  >
                    <MessageCircle className="w-5 h-5 text-emerald-600" />
                    WhatsApp
                  </a>

                  <a
                    href={shareDetails.links.telegram}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col items-center justify-center gap-2 p-3.5 rounded-xl bg-sky-50 text-sky-800 border border-sky-200/80 hover:bg-sky-100 transition-colors text-xs font-semibold"
                  >
                    <Send className="w-5 h-5 text-sky-600" />
                    Telegram
                  </a>

                  <a
                    href={shareDetails.links.x}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col items-center justify-center gap-2 p-3.5 rounded-xl bg-slate-50 text-slate-900 border border-slate-200 hover:bg-slate-100 transition-colors text-xs font-semibold"
                  >
                    <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                    </svg>
                    X
                  </a>

                  <a
                    href={shareDetails.links.facebook}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col items-center justify-center gap-2 p-3.5 rounded-xl bg-blue-50 text-blue-800 border border-blue-200/80 hover:bg-blue-100 transition-colors text-xs font-semibold"
                  >
                    <svg className="w-5 h-5 fill-current text-blue-600" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M13.5 21v-8.25h2.77l.41-3.22H13.5V7.47c0-.93.26-1.56 1.59-1.56h1.7V3.03A22.8 22.8 0 0 0 14.32 2.9c-2.45 0-4.13 1.5-4.13 4.24v2.39H7.42v3.22h2.77V21h3.31Z" />
                    </svg>
                    Facebook
                  </a>

                  <a
                    href={shareDetails.links.linkedin}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col items-center justify-center gap-2 p-3.5 rounded-xl bg-indigo-50/70 text-indigo-900 border border-indigo-200/70 hover:bg-indigo-100/80 transition-colors text-xs font-semibold"
                  >
                    <svg className="w-5 h-5 fill-current text-indigo-700" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M6.94 8.5H3.56V19.5H6.94V8.5ZM5.25 3.5A1.97 1.97 0 1 0 5.25 7.44 1.97 1.97 0 0 0 5.25 3.5ZM20.44 12.92C20.44 9.88 18.82 8.23 16.34 8.23c-1.56 0-2.55.86-2.97 1.67V8.5H10v11h3.37v-5.8c0-1.53.29-3.01 2.18-3.01 1.87 0 1.89 1.75 1.89 3.1V19.5h3v-6.58Z" />
                    </svg>
                    LinkedIn
                  </a>

                  <a
                    href={shareDetails.links.reddit}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col items-center justify-center gap-2 p-3.5 rounded-xl bg-orange-50 text-orange-800 border border-orange-200/80 hover:bg-orange-100 transition-colors text-xs font-semibold"
                  >
                    <ExternalLink className="w-5 h-5 text-orange-600" />
                    Reddit
                  </a>

                  <button
                    type="button"
                    onClick={() => void handleCopyFullRoute('instagram')}
                    className="flex flex-col items-center justify-center gap-2 p-3.5 rounded-xl bg-pink-50 text-pink-800 border border-pink-200/80 hover:bg-pink-100 transition-colors text-xs font-semibold"
                  >
                    {copiedState === 'instagram' ? (
                      <Check className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <Copy className="w-5 h-5 text-pink-600" />
                    )}
                    Instagram / Discord
                  </button>

                  <a
                    href={shareDetails.links.sms}
                    className="flex flex-col items-center justify-center gap-2 p-3.5 rounded-xl bg-slate-50 text-slate-800 border border-slate-200 hover:bg-slate-100 transition-colors text-xs font-semibold"
                  >
                    <MessageSquare className="w-5 h-5 text-slate-600" />
                    SMS
                  </a>

                  <a
                    href={shareDetails.links.email}
                    className="flex flex-col items-center justify-center gap-2 p-3.5 rounded-xl bg-slate-50 text-slate-800 border border-slate-200 hover:bg-slate-100 transition-colors text-xs font-semibold"
                  >
                    <Mail className="w-5 h-5 text-slate-600" />
                    Email
                  </a>
                </div>

                {/* Copy feedback / error */}
                {copiedState === 'instagram' && (
                  <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                    Google Maps location copied — paste in Instagram, Snapchat, or Discord.
                  </p>
                )}
                {feedbackError && (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    {feedbackError}
                  </p>
                )}

                {/* Direct Google Maps Link Copy Row + Native System Share */}
                <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyMapsLink()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-950 text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
                    >
                      {copiedState === 'link' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Link2 className="w-3.5 h-3.5" />
                      )}
                      {copiedState === 'link' ? 'Maps link copied' : 'Copy Maps link'}
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCopyFullRoute('text')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 text-slate-800 text-xs font-medium hover:bg-slate-200/80 transition-colors"
                    >
                      {copiedState === 'text' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedState === 'text' ? 'Details copied' : 'Copy details'}
                    </button>
                  </div>

                  {canNativeShare && (
                    <button
                      type="button"
                      onClick={() => void handleNativeShare()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100 transition-colors"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      More apps
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};

function formatHistoryTimestamp(ms: number): string {
  if (!ms) return 'Recently';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return 'Recently';
  }
}

interface SavedFavoritesDrawerProps {
  open: boolean;
  activeTab: 'saved' | 'history';
  onTabChange: (tab: 'saved' | 'history') => void;
  user: User | null;
  favorites: FavoritePlaceRecord[];
  isLoading: boolean;
  history: MeetupHistoryRecord[];
  isLoadingHistory: boolean;
  onClose: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onRemoveFavorite: (fav: FavoritePlaceRecord) => void;
  onOpenHistoryItem: (item: MeetupHistoryRecord) => void;
  onDeleteHistoryItem: (item: MeetupHistoryRecord) => void;
}

export const SavedFavoritesDrawer: React.FC<SavedFavoritesDrawerProps> = ({
  open,
  activeTab,
  onTabChange,
  user,
  favorites,
  isLoading,
  history,
  isLoadingHistory,
  onClose,
  onSignIn,
  onSignOut,
  onRemoveFavorite,
  onOpenHistoryItem,
  onDeleteHistoryItem,
}) => {
  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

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
            aria-label="Saved places and meetup history"
          >
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-slate-900">
                  {activeTab === 'history' ? 'Meetup history' : 'Saved meetup spots'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {user
                    ? `Synced to ${user.displayName || user.email}`
                    : 'Sign in with Google to sync history & favorites'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 text-slate-400 hover:text-slate-900 rounded-xl transition-colors"
                aria-label="Close drawer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Auth sync strip */}
            <div className="px-6 py-3 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-3">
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
                    Sign in to view your history & sync saved spots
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

            {/* Tabs: History | Saved */}
            <div className="px-6 pt-3 pb-2 border-b border-slate-100 flex items-center gap-2">
              <button
                type="button"
                onClick={() => onTabChange('history')}
                className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === 'history'
                    ? 'text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {activeTab === 'history' && (
                  <motion.span
                    layoutId="drawer-active-tab"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="absolute inset-0 bg-slate-950 rounded-lg"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5" />
                  History
                  {user && history.length > 0 && (
                    <span className="font-mono tabular-nums opacity-80">({history.length})</span>
                  )}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onTabChange('saved')}
                className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === 'saved'
                    ? 'text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {activeTab === 'saved' && (
                  <motion.span
                    layoutId="drawer-active-tab"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="absolute inset-0 bg-slate-950 rounded-lg"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  <Heart className="w-3.5 h-3.5" />
                  Saved
                  {favorites.length > 0 && (
                    <span className="font-mono tabular-nums opacity-80">({favorites.length})</span>
                  )}
                </span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {activeTab === 'history' ? (
                !user ? (
                  <div className="py-12 text-center">
                    <History className="w-8 h-8 text-slate-300 mx-auto" />
                    <p className="mt-3 font-display font-semibold text-slate-900">
                      Sign in to see your history
                    </p>
                    <p className="mt-1 text-xs text-slate-500 max-w-xs mx-auto">
                      Every midpoint you calculate while signed in is saved automatically so you can revisit routes and venues anytime.
                    </p>
                    <button
                      type="button"
                      onClick={onSignIn}
                      className="mt-4 px-4 py-2 text-xs font-semibold bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition-colors"
                    >
                      Sign in with Google
                    </button>
                  </div>
                ) : isLoadingHistory ? (
                  <div className="py-12 flex items-center justify-center">
                    <Loader2 className="w-5 h-5 text-indigo-600 animate-spin" />
                  </div>
                ) : history.length === 0 ? (
                  <div className="py-12 text-center">
                    <History className="w-8 h-8 text-slate-300 mx-auto" />
                    <p className="mt-3 font-display font-semibold text-slate-900">
                      No meetup history yet
                    </p>
                    <p className="mt-1 text-xs text-slate-500 max-w-xs mx-auto">
                      Calculate your first midpoint while signed in and it will appear right here for quick access.
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {history.map((item) => (
                      <li key={item.id} className="py-4 first:pt-0">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-display font-semibold text-sm text-slate-900 truncate">
                              {item.selectedPlaceName || item.areaName}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3 h-3 text-slate-400" />
                                {formatHistoryTimestamp(item.createdAtMs)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{TRAVEL_MODE_LABELS[item.travelMode]}</span>
                              <span aria-hidden="true">·</span>
                              <span>{item.participants.length} locations</span>
                            </div>

                            {item.participants.length > 0 && (
                              <div className="mt-2 space-y-1">
                                {item.participants.map((pt, idx) => (
                                  <div
                                    key={`${item.id}-pt-${idx}`}
                                    className="flex items-center gap-1.5 text-xs text-slate-600"
                                  >
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0"
                                      style={{ backgroundColor: pt.color || '#4F46E5' }}
                                      aria-hidden="true"
                                    />
                                    <span className="truncate">
                                      {pt.label.split(',')[0] || pt.label}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}

                            <button
                              type="button"
                              onClick={() => onOpenHistoryItem(item)}
                              className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700 transition-colors"
                            >
                              Load this midpoint
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => onDeleteHistoryItem(item)}
                            className="p-2 text-slate-400 hover:text-rose-600 rounded-lg transition-colors shrink-0"
                            aria-label={`Delete ${item.title} from history`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )
              ) : isLoading ? (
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
                        {isSafeHttpUrl(fav.googleMapsUri) && (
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

export type TravelMode = 'DRIVE' | 'TRANSIT' | 'WALK' | 'BICYCLE' | 'TWO_WHEELER';

export type PlaceCategory = 'all' | 'food' | 'entertainment' | 'hangout' | 'activities';

export type BudgetFilter = 'any' | 'free' | 'under_200' | '200_500' | '500_1000' | '1000_plus';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface ParticipantInput {
  id: string;
  name: string;
  query: string;
  formattedAddress: string;
  location: LatLng | null;
  placeId?: string;
  color: string;
  travelMode?: TravelMode;
}

export interface ParticipantRouteMetric {
  participantId: string;
  participantName: string;
  color: string;
  travelMode: TravelMode;
  durationSeconds: number | null;
  distanceMeters: number | null;
  condition: string;
}

export interface CandidateArea {
  id: string;
  name: string;
  subtitle: string;
  location: LatLng;
  isFairest: boolean;
  isGeographicCentroid: boolean;
  hasTransitHub: boolean;
  totalDurationSeconds: number;
  avgDurationSeconds: number;
  maxDiffSeconds: number;
  fairnessScore: number;
  allReachable: boolean;
  participantMetrics: ParticipantRouteMetric[];
}

export interface PlacePhotoAttribution {
  displayName: string;
  uri: string;
}

export interface PlaceRecommendation {
  id: string;
  name: string;
  address: string;
  shortAddress: string;
  location: LatLng;
  category: Exclude<PlaceCategory, 'all'>;
  primaryType: string;
  primaryTypeLabel: string;
  types: string[];
  rating: number | null;
  userRatingCount: number | null;
  priceLevel: string | null;
  budgetTier: Exclude<BudgetFilter, 'any'> | null;
  priceDisplay: string;
  openNow: boolean | null;
  weekdayDescriptions: string[];
  photoName: string | null;
  photoAttributions: PlacePhotoAttribution[];
  websiteUri: string | null;
  googleMapsUri: string;
  directionsUri: string;
  distanceFromMidpointMeters: number;
  estimatedMinutesFromMidpoint: number;
}

export interface MidpointResponse {
  geographicMidpoint: LatLng;
  searchRadiusMeters: number;
  placesRadiusMeters?: number;
  candidates: CandidateArea[];
  initialPlaces: PlaceRecommendation[];
}

export interface ComputedParticipantRoute {
  participantId: string;
  participantName: string;
  color: string;
  travelMode: TravelMode;
  durationSeconds: number | null;
  distanceMeters: number | null;
  encodedPolyline: string | null;
  error?: string;
}

export interface FavoritePlaceRecord {
  id: string;
  ownerId: string;
  placeId: string;
  name: string;
  address: string;
  category: 'food' | 'entertainment' | 'hangout' | 'activities' | 'other';
  lat: number;
  lng: number;
  googleMapsUri?: string;
  createdAt?: unknown;
}

export interface SharedMeetupPayload {
  id?: string;
  title: string;
  travelMode: TravelMode;
  participants: Array<{
    name: string;
    label: string;
    lat: number;
    lng: number;
    color: string;
  }>;
  areaName: string;
  midpointLat: number;
  midpointLng: number;
  selectedPlaceId?: string;
  selectedPlaceName?: string;
  selectedPlaceAddress?: string;
}

export interface MeetupHistoryRecord extends SharedMeetupPayload {
  id: string;
  ownerId: string;
  createdAtMs: number;
}

export const PARTICIPANT_COLORS = [
  '#4F46E5', // Electric Indigo
  '#E11D48', // Coral Rose
  '#059669', // Emerald
  '#D97706', // Warm Amber
  '#0284C7', // Sky Cobalt
  '#9333EA', // Vivid Violet
] as const;

export const TRAVEL_MODE_LABELS: Record<TravelMode, string> = {
  DRIVE: 'Car',
  TRANSIT: 'Public Transport',
  WALK: 'Walking',
  BICYCLE: 'Cycle',
  TWO_WHEELER: 'Bike / Scooter',
};

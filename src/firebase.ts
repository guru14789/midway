import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type {
  FavoritePlaceRecord,
  MeetupHistoryRecord,
  PlaceRecommendation,
  SharedMeetupPayload,
} from './types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export async function signInWithGoogle(): Promise<User | null> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

function generateShareId(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = new Uint8Array(14);
  crypto.getRandomValues(bytes);
  let out = 'm_';
  for (let i = 0; i < bytes.length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export async function fetchUserFavorites(uid: string): Promise<FavoritePlaceRecord[]> {
  const path = 'favorites';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || uid),
        placeId: String(data.placeId || ''),
        name: String(data.name || ''),
        address: String(data.address || ''),
        category: (data.category || 'other') as FavoritePlaceRecord['category'],
        lat: Number(data.lat || 0),
        lng: Number(data.lng || 0),
        googleMapsUri: data.googleMapsUri ? String(data.googleMapsUri) : undefined,
        createdAt: data.createdAt,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveFavoritePlace(
  uid: string,
  place: PlaceRecommendation
): Promise<FavoritePlaceRecord> {
  const docId = sanitizeDocId(`${uid.slice(0, 24)}_${place.id}`);
  const path = `favorites/${docId}`;

  const validCategories = new Set(['food', 'entertainment', 'hangout', 'activities', 'other']);
  const category = (
    validCategories.has(place.category) ? place.category : 'other'
  ) as FavoritePlaceRecord['category'];

  const payload: Record<string, unknown> = {
    ownerId: uid,
    placeId: place.id.slice(0, 256),
    name: (place.name || 'Saved Place').slice(0, 160),
    address: (place.shortAddress || place.address || 'Location saved').slice(0, 300),
    category,
    lat: place.location.lat,
    lng: place.location.lng,
    createdAt: serverTimestamp(),
  };

  if (place.googleMapsUri && place.googleMapsUri.length <= 500) {
    payload.googleMapsUri = place.googleMapsUri;
  }

  try {
    await setDoc(doc(db, 'favorites', docId), payload);
    return {
      id: docId,
      ownerId: uid,
      placeId: payload.placeId as string,
      name: payload.name as string,
      address: payload.address as string,
      category,
      lat: place.location.lat,
      lng: place.location.lng,
      googleMapsUri: payload.googleMapsUri as string | undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeFavoritePlace(favoriteDocId: string): Promise<void> {
  const safeId = sanitizeDocId(favoriteDocId);
  const path = `favorites/${safeId}`;
  try {
    await deleteDoc(doc(db, 'favorites', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createSharedMeetupPlan(
  uid: string,
  plan: SharedMeetupPayload
): Promise<string> {
  const meetupId = generateShareId();
  const path = `meetups/${meetupId}`;

  const boundedParticipants = plan.participants.slice(0, 6).map((p) => ({
    name: p.name.slice(0, 40),
    label: p.label.slice(0, 140),
    lat: p.lat,
    lng: p.lng,
    color: p.color.slice(0, 20),
  }));

  const payload: Record<string, unknown> = {
    ownerId: uid,
    title: (plan.title || 'Midway Meetup').slice(0, 120),
    travelMode: plan.travelMode,
    participants: boundedParticipants,
    areaName: (plan.areaName || 'Midpoint Area').slice(0, 160),
    midpointLat: plan.midpointLat,
    midpointLng: plan.midpointLng,
    createdAt: serverTimestamp(),
  };

  if (plan.selectedPlaceId) {
    payload.selectedPlaceId = plan.selectedPlaceId.slice(0, 256);
  }
  if (plan.selectedPlaceName) {
    payload.selectedPlaceName = plan.selectedPlaceName.slice(0, 160);
  }
  if (plan.selectedPlaceAddress) {
    payload.selectedPlaceAddress = plan.selectedPlaceAddress.slice(0, 300);
  }

  try {
    await setDoc(doc(db, 'meetups', meetupId), payload);
    return meetupId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function getSharedMeetupPlan(
  meetupId: string
): Promise<SharedMeetupPayload | null> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(meetupId)) return null;
  const path = `meetups/${meetupId}`;
  try {
    const snap = await getDoc(doc(db, 'meetups', meetupId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      id: snap.id,
      title: String(data.title || 'Midway Meetup'),
      travelMode: (data.travelMode || 'DRIVE') as SharedMeetupPayload['travelMode'],
      participants: Array.isArray(data.participants) ? data.participants : [],
      areaName: String(data.areaName || 'Midpoint'),
      midpointLat: Number(data.midpointLat || 0),
      midpointLng: Number(data.midpointLng || 0),
      selectedPlaceId: data.selectedPlaceId ? String(data.selectedPlaceId) : undefined,
      selectedPlaceName: data.selectedPlaceName ? String(data.selectedPlaceName) : undefined,
      selectedPlaceAddress: data.selectedPlaceAddress
        ? String(data.selectedPlaceAddress)
        : undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

function extractTimestampMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'object' && val !== null && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'object' && val !== null && 'seconds' in val && typeof (val as { seconds: number }).seconds === 'number') {
    return (val as { seconds: number }).seconds * 1000;
  }
  return 0;
}

export async function fetchUserMeetupHistory(uid: string): Promise<MeetupHistoryRecord[]> {
  const path = 'meetups';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(30));
    const snap = await getDocs(q);
    const items: MeetupHistoryRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || uid),
        title: String(data.title || 'Midway Meetup'),
        travelMode: (data.travelMode || 'DRIVE') as MeetupHistoryRecord['travelMode'],
        participants: Array.isArray(data.participants) ? data.participants : [],
        areaName: String(data.areaName || 'Midpoint'),
        midpointLat: Number(data.midpointLat || 0),
        midpointLng: Number(data.midpointLng || 0),
        selectedPlaceId: data.selectedPlaceId ? String(data.selectedPlaceId) : undefined,
        selectedPlaceName: data.selectedPlaceName ? String(data.selectedPlaceName) : undefined,
        selectedPlaceAddress: data.selectedPlaceAddress
          ? String(data.selectedPlaceAddress)
          : undefined,
        createdAtMs: extractTimestampMs(data.updatedAt) || extractTimestampMs(data.createdAt),
      };
    });
    return items.sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateMeetupHistoryVenue(
  meetupId: string,
  place: PlaceRecommendation
): Promise<void> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(meetupId)) return;
  const path = `meetups/${meetupId}`;
  try {
    await updateDoc(doc(db, 'meetups', meetupId), {
      title: `Meet at ${place.name}`.slice(0, 120),
      selectedPlaceId: place.id.slice(0, 256),
      selectedPlaceName: place.name.slice(0, 160),
      selectedPlaceAddress: (place.shortAddress || place.address || '').slice(0, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMeetupHistoryItem(meetupId: string): Promise<void> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(meetupId)) return;
  const path = `meetups/${meetupId}`;
  try {
    await deleteDoc(doc(db, 'meetups', meetupId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

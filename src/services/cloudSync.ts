import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  FavoriteFolder,
  MatchAlert,
  ParentalConfig,
  PlaylistSource,
  ThemeMode,
} from '../types/iptv';

export interface CloudSyncPayload {
  themeMode: ThemeMode;
  tvMode: boolean;
  favoriteFolders: FavoriteFolder[];
  recentChannelIds: string[];
  alerts: MatchAlert[];
  replayResume: Record<string, number>;
  parental: ParentalConfig;
}

function sanitizeReplayResume(map: Record<string, number>): Record<string, number> {
  const entries = Object.entries(map).slice(0, 100);
  const out: Record<string, number> = {};
  for (const [k, v] of entries) {
    if (typeof k === 'string' && k.length <= 120 && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      out[k] = Math.floor(v);
    }
  }
  return out;
}

function buildWritableFields(userId: string, payload: CloudSyncPayload) {
  return {
    ownerId: userId,
    themeMode: payload.themeMode,
    tvMode: Boolean(payload.tvMode),
    favoriteFolders: payload.favoriteFolders.slice(0, 20).map((f) => ({
      id: String(f.id).slice(0, 80),
      name: String(f.name).slice(0, 80),
      channelIds: (f.channelIds || []).slice(0, 100),
    })),
    recentChannelIds: payload.recentChannelIds.slice(0, 15),
    alerts: payload.alerts.slice(0, 30),
    replayResume: sanitizeReplayResume(payload.replayResume),
    parentalEnabled: Boolean(payload.parental.enabled),
    parentalPinHash: String(payload.parental.pinHash || '').slice(0, 128),
    lockedCategories: payload.parental.lockedCategories.slice(0, 10),
    lockedChannelIds: payload.parental.lockedChannelIds.slice(0, 50),
  };
}

export function subscribeUserProfile(
  userId: string,
  onRemoteUpdate: (data: CloudSyncPayload) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const ref = doc(db, 'users', userId);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const d = snap.data();
      onRemoteUpdate({
        themeMode: (d.themeMode === 'dark' || d.themeMode === 'light' || d.themeMode === 'auto'
          ? d.themeMode
          : 'auto') as ThemeMode,
        tvMode: Boolean(d.tvMode),
        favoriteFolders: Array.isArray(d.favoriteFolders) ? d.favoriteFolders : [],
        recentChannelIds: Array.isArray(d.recentChannelIds) ? d.recentChannelIds : [],
        alerts: Array.isArray(d.alerts) ? d.alerts : [],
        replayResume: d.replayResume && typeof d.replayResume === 'object' ? d.replayResume : {},
        parental: {
          enabled: Boolean(d.parentalEnabled),
          pinHash: typeof d.parentalPinHash === 'string' ? d.parentalPinHash : '',
          lockedCategories: Array.isArray(d.lockedCategories) ? d.lockedCategories : [],
          lockedChannelIds: Array.isArray(d.lockedChannelIds) ? d.lockedChannelIds : [],
        },
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, `users/${userId}`);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function saveUserProfileToCloud(
  userId: string,
  payload: CloudSyncPayload
): Promise<void> {
  const path = `users/${userId}`;
  const ref = doc(db, 'users', userId);
  const fields = buildWritableFields(userId, payload);

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        themeMode: fields.themeMode,
        tvMode: fields.tvMode,
        favoriteFolders: fields.favoriteFolders,
        recentChannelIds: fields.recentChannelIds,
        alerts: fields.alerts,
        replayResume: fields.replayResume,
        parentalEnabled: fields.parentalEnabled,
        parentalPinHash: fields.parentalPinHash,
        lockedCategories: fields.lockedCategories,
        lockedChannelIds: fields.lockedChannelIds,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncPlaylistSourceMetadata(
  userId: string,
  source: PlaylistSource
): Promise<void> {
  if (source.type === 'builtin') return;
  const safeId = source.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  const path = `users/${userId}/sources/${safeId}`;
  const ref = doc(db, 'users', userId, 'sources', safeId);

  const baseData: Record<string, unknown> = {
    ownerId: userId,
    name: source.name.slice(0, 160),
    type: source.type,
    channelCount: Math.max(0, Math.min(5000, Math.floor(source.channelCount))),
    addedAt: source.addedAt.slice(0, 64),
    lastSyncAt: source.lastSyncAt.slice(0, 64),
    status: source.status === 'error' ? 'error' : 'active',
  };
  if (source.url) baseData.url = source.url.slice(0, 500);
  if (source.xtreamServer) baseData.xtreamServer = source.xtreamServer.slice(0, 300);
  if (source.xtreamUsername) baseData.xtreamUsername = source.xtreamUsername.slice(0, 120);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...baseData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: baseData.name,
        ...(baseData.url ? { url: baseData.url } : {}),
        ...(baseData.xtreamServer ? { xtreamServer: baseData.xtreamServer } : {}),
        ...(baseData.xtreamUsername ? { xtreamUsername: baseData.xtreamUsername } : {}),
        channelCount: baseData.channelCount,
        lastSyncAt: baseData.lastSyncAt,
        status: baseData.status,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePlaylistSourceMetadata(
  userId: string,
  sourceId: string
): Promise<void> {
  const safeId = sourceId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  const path = `users/${userId}/sources/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'sources', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeUserSources(
  userId: string,
  onSources: (sources: PlaylistSource[]) => void
): Unsubscribe {
  const ref = collection(db, 'users', userId, 'sources');
  return onSnapshot(
    ref,
    (snapshot) => {
      const list: PlaylistSource[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          name: String(d.name || 'Playlist'),
          type: d.type,
          url: typeof d.url === 'string' ? d.url : undefined,
          xtreamServer: typeof d.xtreamServer === 'string' ? d.xtreamServer : undefined,
          xtreamUsername: typeof d.xtreamUsername === 'string' ? d.xtreamUsername : undefined,
          channelCount: Number(d.channelCount || 0),
          addedAt: String(d.addedAt || new Date().toISOString()),
          lastSyncAt: String(d.lastSyncAt || new Date().toISOString()),
          status: d.status === 'error' ? 'error' : 'active',
        };
      });
      onSources(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, `users/${userId}/sources`);
      } catch {
        // Logged cleanly by handleFirestoreError
      }
    }
  );
}

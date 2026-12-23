import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Anime, Entry, Status } from '../types';
import type { SwipeSignal } from '../utils/recommender';
import {
  type Action,
  type ProfileFields,
  type State,
  type Write,
  emptyState as empty,
  enqueue,
  pendingOps,
  reconcile,
  syncNow,
} from '../lib/sync';
import { useAuth } from './useAuth';

export const PROFILE_CACHE_KEYS = [
  'aniswipe-bio',
  'aniswipe-username',
  'aniswipe-avatar',
  'aniswipe-banner',
] as const;

export const clearProfileCache = () => {
  for (const k of PROFILE_CACHE_KEYS) {
    try {
      localStorage.removeItem(k);
    } catch {}
  }
};

export const load = <T,>(k: string, d: T): T => {
  try {
    return JSON.parse(localStorage.getItem(k)!) ?? d;
  } catch {
    return d;
  }
};

export const save = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {}
};

/** Who swipe events are recorded for. Nothing is logged while logged out. */
let eventUser: string | undefined;

function logEvent(a: Anime, action: Action, dwellMs?: number) {
  if (!eventUser) return;
  enqueue(eventUser, {
    kind: 'event',
    row: {
      anime_id: a.id,
      genres: a.genres ?? [],
      tags: a.tags ?? [],
      action,
      dwell_ms: dwellMs === undefined ? null : Math.min(Math.max(0, Math.round(dwellMs)), 2147483647),
      created_at: new Date().toISOString(),
    },
  });
}

export const logRefresh = (a: Anime, dwellMs: number) => logEvent(a, 'refresh', dwellMs);

export function useAniSwipeStore() {
  const [s, set] = useState<State>(() => ({ ...empty, ...load('aniswipe', empty) }));
  const [hideSequels, setHideSequels] = useState<boolean>(() =>
    load('aniswipe-hide-sequels', true)
  );
  const [dwellById, setDwellById] = useState<Record<number, number>>(() =>
    load('aniswipe-dwell', {})
  );

  // Always the newest state, so several actions in one tick build on each other.
  const ref = useRef(s);
  const commit = useCallback((change: (p: State) => State) => {
    ref.current = change(ref.current);
    set(ref.current);
  }, []);

  useEffect(() => save('aniswipe', s), [s]);
  useEffect(() => save('aniswipe-hide-sequels', hideSequels), [hideSequels]);
  useEffect(() => save('aniswipe-dwell', dwellById), [dwellById]);

  const resetLocalSession = useCallback(() => {
    eventUser = undefined;
    clearProfileCache();
    setDwellById({});
    commit(() => empty);
    save('aniswipe', empty);
  }, [commit]);

  // Signing out removes the account's data and cached profile media from this device.
  const user = useAuth(() => {
    resetLocalSession();
  });
  const uid = user?.id;

  useEffect(() => {
    eventUser = uid ?? s.owner;
  }, [uid, s.owner]);

  useEffect(() => {
    if (!uid) return;
    let active = true;
    const prevOwner = ref.current.owner;

    // Switching accounts or entering from guest mode must never carry stale profile cache.
    if (prevOwner && prevOwner !== uid) {
      clearProfileCache();
      commit(() => empty);
      setDwellById({});
    } else if (!prevOwner) {
      clearProfileCache();
    }

    const sync = () =>
      syncNow(uid, (remote) => {
        if (!active) return;
        const hadCloudData =
          Object.keys(remote.list).length > 0 ||
          Object.keys(remote.skipped).length > 0 ||
          remote.username !== null ||
          remote.displayName !== null ||
          Boolean(remote.bio) ||
          Boolean(remote.avatarUrl) ||
          Boolean(remote.bannerUrl);
        const { state, writes } = reconcile(ref.current, remote, uid, pendingOps(uid));
        commit(() => state);
        if (hadCloudData && prevOwner !== uid) {
          setDwellById({});
        }
        writes.forEach((w) => enqueue(uid, w));
      });

    sync();
    addEventListener('online', sync);
    return () => {
      active = false;
      removeEventListener('online', sync);
    };
  }, [uid, commit]);

  /** Queue a cloud write, if this local copy belongs to an account. */
  const push = (write: Write) => {
    if (ref.current.owner) enqueue(ref.current.owner, write);
  };
  const pushEntry = (e: Entry) => push({ kind: 'upsert', entry: e, at: new Date().toISOString() });

  const entries = useMemo(() => Object.values(s.list), [s.list]);

  // Precomputed sets & signals for buildNextBatch() in src/utils/recommender.ts
  const watchedIds = useMemo(
    () => new Set(entries.filter((e) => e.status !== 'Dropped').map((e) => e.anime.id)),
    [entries]
  );

  const skippedIds = useMemo(
    () => new Set(Object.keys(s.skipped).map(Number)),
    [s.skipped]
  );

  const recentSwipes = useMemo<SwipeSignal[]>(() => {
    const out: SwipeSignal[] = [];
    for (const id of s.history.slice(-20)) {
      const e = s.list[id];
      if (e) {
        out.push({
          animeId: id,
          action: e.status === 'Dropped' ? 'skip' : 'watched',
          genres: e.anime.genres ?? [],
          tags: e.anime.tags ?? [],
          rating: e.rating || 0,
          dwellMs: dwellById[id],
        });
      } else if (s.skipped[id]) {
        out.push({
          animeId: id,
          action: 'skip',
          genres: s.skipped[id] ?? [],
          tags: [],
          dwellMs: dwellById[id],
        });
      }
    }
    return out;
  }, [s.history, s.list, s.skipped, dwellById]);

  const entry = (anime: Anime, status: Status): Entry => {
    const old = ref.current.list[anime.id];
    return {
      anime,
      status,
      rating: old?.rating || 0,
      progress:
        status === 'Completed'
          ? anime.episodes || old?.progress || 0
          : old?.progress || 0,
    };
  };

  const { owner: _owner, ...visible } = s;

  return {
    ...visible,
    entries,
    watchedIds,
    skippedIds,
    recentSwipes,
    hideSequels,
    setHideSequels,
    swipe: (a: Anime, watched: boolean, dwellMs?: number) => {
      const added = watched ? entry(a, 'Completed') : undefined;
      commit((p) => ({
        ...p,
        history: [...p.history, a.id],
        ...(added
          ? { list: { ...p.list, [a.id]: added } }
          : { skipped: { ...p.skipped, [a.id]: a.genres } }),
      }));
      if (dwellMs !== undefined) {
        setDwellById((prev) => ({ ...prev, [a.id]: Math.round(dwellMs) }));
      }
      logEvent(a, watched ? 'watched' : 'skip', dwellMs);
      if (added) pushEntry(added);
    },
    undo: () => {
      const { history, list: oldList, skipped: oldSkipped } = ref.current;
      const id = history[history.length - 1];
      if (id === undefined) return;
      commit((p) => {
        const list = { ...p.list };
        const skipped = { ...p.skipped };
        delete list[id];
        delete skipped[id];
        return { ...p, list, skipped, history: p.history.slice(0, -1) };
      });
      setDwellById((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      if (oldList[id]) push({ kind: 'delete', animeId: id });
      if (oldSkipped[id]) push({ kind: 'unskip', animeId: id });
    },
    add: (a: Anime, status: Status) => {
      const next = entry(a, status);
      commit((p) => ({ ...p, list: { ...p.list, [a.id]: next } }));
      pushEntry(next);
    },
    update: (e: Entry) => {
      commit((p) => ({ ...p, list: { ...p.list, [e.anime.id]: e } }));
      pushEntry(e);
    },
    remove: (id: number) => {
      commit((p) => {
        const list = { ...p.list };
        delete list[id];
        return { ...p, list };
      });
      push({ kind: 'delete', animeId: id });
    },
    rename: (name: string) => {
      commit((p) => ({ ...p, name, displayName: name }));
      push({ kind: 'rename', name });
    },
    setProfile: (profile: Partial<ProfileFields>) => {
      const at = new Date().toISOString();
      commit((p) => ({
        ...p,
        username: profile.username ?? p.username,
        displayName: profile.displayName ?? p.displayName,
        name: profile.displayName ?? p.name,
        bio: profile.bio ?? p.bio,
        avatarUrl: profile.avatarUrl ?? p.avatarUrl,
        bannerUrl: profile.bannerUrl ?? p.bannerUrl,
      }));
      push({ kind: 'profile', profile, at });
    },
    resetLocalSession,
    resetSwipes: () => {
      commit((p) => ({ ...p, skipped: {}, history: [] }));
      setDwellById({});
      push({ kind: 'reset', at: new Date().toISOString() });
    },
  };
}

export type Store = ReturnType<typeof useAniSwipeStore>;
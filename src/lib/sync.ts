/**
 * Cloud sync for the store.
 *
 * Writes go into an "outbox" saved in localStorage and are sent one at a time,
 * in order, so the UI never waits and nothing is lost while offline.
 * Each write is tagged with its user id and is only sent in that user's session.
 */
import type { Anime, Entry, Status } from '../types';
import { supabase } from './supabase';

export interface ProfileFields {
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string;
  bannerUrl: string;
}

export interface State extends ProfileFields {
  list: Record<number, Entry>;
  skipped: Record<number, string[]>;
  history: number[];
  /** Kept for compatibility with existing callers; mirrors displayName. */
  name: string;
  /** Account this local copy belongs to. Unset = logged-out data. */
  owner?: string;
}

export const emptyState: State = {
  list: {},
  skipped: {},
  history: [],
  name: 'Anime Fan',
  username: '',
  displayName: 'Anime Fan',
  bio: '',
  avatarUrl: '',
  bannerUrl: '',
};

export type Action = 'watched' | 'skip' | 'refresh';

interface EventRow {
  anime_id: number;
  genres: string[];
  tags: string[];
  action: Action;
  dwell_ms: number | null;
  created_at: string;
}

export type Write =
  | { kind: 'upsert'; entry: Entry; at: string }
  | { kind: 'delete'; animeId: number }
  | { kind: 'event'; row: EventRow }
  | { kind: 'unskip'; animeId: number }
  | { kind: 'rename'; name: string }
  | { kind: 'profile'; profile: Partial<ProfileFields>; at: string }
  | { kind: 'reset'; at: string };

export type Op = Write & { id: string; uid: string };

export interface Remote {
  list: Record<number, Entry>;
  skipped: Record<number, string[]>;
  username: string | null;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  bannerUrl: string | null;
}

// ---------- outbox ----------

const KEY = 'aniswipe-outbox';
let memory: Op[] = [];

const readBox = (): Op[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY)!) ?? memory;
  } catch {
    return memory;
  }
};

const writeBox = (ops: Op[]) => {
  memory = ops;
  try {
    localStorage.setItem(KEY, JSON.stringify(ops));
  } catch {}
};

/** A newer write with the same key replaces a queued older one. */
const dedupeKey = (w: Write) =>
  w.kind === 'upsert' ? `list:${w.entry.anime.id}`
  : w.kind === 'delete' ? `list:${w.animeId}`
  : w.kind === 'rename' ? 'profile'
  : w.kind === 'profile' ? 'profile'
  : undefined;

export function enqueue(uid: string, write: Write) {
  const key = dedupeKey(write);
  const kept = readBox().filter((o) => !(key && o.uid === uid && dedupeKey(o) === key));
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  writeBox([...kept, { ...write, id, uid }]);
  void flush();
}

export const pendingOps = (uid: string) => readBox().filter((o) => o.uid === uid);

// ---------- error status (shown in Profile) ----------

let syncError = '';
const listeners = new Set<() => void>();
const setSyncError = (message: string) => {
  if (message === syncError) return;
  syncError = message;
  listeners.forEach((l) => l());
};
export const getSyncError = () => syncError;
export const subscribeSync = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

// ---------- storage uploads ----------

const extFromFile = (file: File) => {
  const fromName = file.name.split('.').pop()?.toLowerCase();
  if (fromName && /^[a-z0-9]{2,5}$/.test(fromName)) return fromName;
  if (file.type === 'image/png') return 'png';
  if (file.type === 'image/webp') return 'webp';
  if (file.type === 'image/gif') return 'gif';
  return 'jpg';
};

export async function uploadProfileImage(
  uid: string,
  kind: 'avatar' | 'banner',
  file: File
): Promise<string> {
  if (!supabase) throw new Error('Supabase client is not configured');
  const ext = extFromFile(file);
  const path = `${uid}/${kind}.${ext}`;
  const { error } = await supabase.storage
    .from('avatars')
    .upload(path, file, { upsert: true, contentType: file.type || undefined });
  if (error) throw error;
  const { data } = supabase.storage.from('avatars').getPublicUrl(path);
  return `${data.publicUrl}?v=${Date.now()}`;
}

// ---------- sending ----------

let chain: Promise<unknown> = Promise.resolve();

/** Runs sync jobs one after another so reads and writes never interleave. */
function exclusive<T>(job: () => Promise<T>): Promise<T> {
  const result = chain.then(job);
  chain = result.catch((e) => {
    console.warn('AniSwipe sync:', e);
    setSyncError(e?.message || 'Sync failed');
  });
  return result;
}

const listRow = (uid: string, e: Entry, at: string) => ({
  user_id: uid,
  anime_id: e.anime.id,
  anime_data: e.anime,
  status: e.status,
  progress: Math.max(0, Math.round(e.progress) || 0),
  rating: Math.max(0, Math.min(10, Math.round(e.rating) || 0)),
  updated_at: at,
});

function send(op: Op) {
  const db = supabase!;
  switch (op.kind) {
    case 'upsert':
      return db.from('user_anime_list').upsert(listRow(op.uid, op.entry, op.at), { onConflict: 'user_id,anime_id' });
    case 'delete':
      return db.from('user_anime_list').delete().match({ user_id: op.uid, anime_id: op.animeId });
    case 'event':
      return db.from('swipe_events').insert({ user_id: op.uid, ...op.row });
    case 'unskip':
      return db.from('swipe_events').delete().match({ user_id: op.uid, anime_id: op.animeId, action: 'skip' });
    case 'rename':
      return db.from('profiles').upsert({
        id: op.uid,
        display_name: op.name,
        updated_at: new Date().toISOString(),
      });
    case 'profile':
      return db.from('profiles').upsert({
        id: op.uid,
        ...(op.profile.username !== undefined ? { username: op.profile.username } : {}),
        ...(op.profile.displayName !== undefined ? { display_name: op.profile.displayName } : {}),
        ...(op.profile.bio !== undefined ? { bio: op.profile.bio } : {}),
        ...(op.profile.avatarUrl !== undefined ? { avatar_url: op.profile.avatarUrl } : {}),
        ...(op.profile.bannerUrl !== undefined ? { banner_url: op.profile.bannerUrl } : {}),
        updated_at: op.at,
      });
    case 'reset':
      return db.from('profiles').upsert({ id: op.uid, swipes_reset_at: op.at });
  }
}

async function drain() {
  if (!supabase) return;
  for (;;) {
    const { data } = await supabase.auth.getSession();
    const uid = data.session?.user.id;
    const op = uid ? readBox().find((o) => o.uid === uid) : undefined;
    if (!op) return;
    const { error } = await send(op);
    // Postgres classes 22/23 = the data itself is invalid: retrying can never work.
    if (error && !/^2[23]/.test(error.code ?? '')) throw error;
    if (error) console.warn('AniSwipe sync: dropped invalid write', op, error);
    writeBox(readBox().filter((o) => o.id !== op.id));
    setSyncError('');
  }
}

export const flush = () => exclusive(drain).catch(() => {});

// ---------- reading ----------

const PAGE = 1000; // Supabase's default maximum rows per request

async function allRows(query: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: any }>) {
  const rows: any[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE) return rows;
  }
}

async function pull(uid: string): Promise<Remote> {
  const db = supabase!;
  const profile = await db
    .from('profiles')
    .select('username, display_name, bio, avatar_url, banner_url, swipes_reset_at')
    .eq('id', uid)
    .maybeSingle();
  if (profile.error) throw profile.error;
  const since: string = profile.data?.swipes_reset_at ?? '1970-01-01T00:00:00Z';

  const [entries, skips] = await Promise.all([
    allRows((from, to) =>
      db.from('user_anime_list').select('anime_id, anime_data, status, progress, rating')
        .eq('user_id', uid).order('anime_id').range(from, to)),
    allRows((from, to) =>
      db.from('swipe_events').select('anime_id, genres')
        .eq('user_id', uid).eq('action', 'skip').gt('created_at', since).order('id').range(from, to)),
  ]);

  const list: Remote['list'] = {};
  for (const r of entries) {
    list[r.anime_id] = {
      anime: r.anime_data as Anime,
      status: r.status as Status,
      progress: r.progress,
      rating: r.rating,
    };
  }
  const skipped: Remote['skipped'] = {};
  for (const r of skips) skipped[r.anime_id] = r.genres;

  return {
    list,
    skipped,
    username: profile.data?.username ?? null,
    displayName: profile.data?.display_name ?? null,
    bio: profile.data?.bio ?? null,
    avatarUrl: profile.data?.avatar_url ?? null,
    bannerUrl: profile.data?.banner_url ?? null,
  };
}

/** Sends anything queued, then reads the account's data. `apply` runs before any further write is sent. */
export function syncNow(uid: string, apply: (remote: Remote) => void) {
  return exclusive(async () => {
    await drain().catch((e) => console.warn('AniSwipe sync:', e));
    apply(await pull(uid));
    setSyncError('');
  }).catch(() => {});
}

// ---------- combining local and cloud data ----------

export function reconcile(local: State, cloud: Remote, uid: string, pending: Op[]) {
  // 1. Cloud snapshot + writes that have not reached it yet.
  const list = { ...cloud.list };
  let skipped = { ...cloud.skipped };
  let username = cloud.username ?? '';
  let displayName = cloud.displayName ?? emptyState.displayName;
  let bio = cloud.bio ?? '';
  let avatarUrl = cloud.avatarUrl ?? '';
  let bannerUrl = cloud.bannerUrl ?? '';

  for (const op of pending) {
    if (op.kind === 'upsert') list[op.entry.anime.id] = op.entry;
    else if (op.kind === 'delete') delete list[op.animeId];
    else if (op.kind === 'event' && op.row.action === 'skip') skipped[op.row.anime_id] = op.row.genres;
    else if (op.kind === 'unskip') delete skipped[op.animeId];
    else if (op.kind === 'rename') displayName = op.name;
    else if (op.kind === 'profile') {
      if (op.profile.username !== undefined) username = op.profile.username;
      if (op.profile.displayName !== undefined) displayName = op.profile.displayName;
      if (op.profile.bio !== undefined) bio = op.profile.bio;
      if (op.profile.avatarUrl !== undefined) avatarUrl = op.profile.avatarUrl;
      if (op.profile.bannerUrl !== undefined) bannerUrl = op.profile.bannerUrl;
    } else if (op.kind === 'reset') skipped = {};
  }

  const writes: Write[] = [];

  // 2a. Already this account's copy: the cloud is the source of truth.
  if (local.owner === uid) {
    const state: State = {
      list,
      skipped,
      history: local.history,
      name: displayName,
      username,
      displayName,
      bio,
      avatarUrl,
      bannerUrl,
      owner: uid,
    };
    return { state, writes };
  }

  // 2b. First sync: only merge logged-out data into a brand-new (empty) account.
  const hasCloudData =
    Object.keys(cloud.list).length > 0 ||
    Object.keys(cloud.skipped).length > 0 ||
    cloud.username !== null ||
    cloud.displayName !== null ||
    Boolean(cloud.bio) ||
    Boolean(cloud.avatarUrl) ||
    Boolean(cloud.bannerUrl);

  if (hasCloudData) {
    const state: State = {
      list,
      skipped,
      history: [],
      name: displayName,
      username,
      displayName,
      bio,
      avatarUrl,
      bannerUrl,
      owner: uid,
    };
    return { state, writes };
  }

  const guest = local.owner ? emptyState : local;
  const at = new Date().toISOString();

  for (const mine of Object.values(guest.list)) {
    const theirs = list[mine.anime.id];
    const merged = theirs
      ? { ...theirs, progress: Math.max(theirs.progress, mine.progress), rating: theirs.rating || mine.rating }
      : mine;
    list[mine.anime.id] = merged;
    if (!theirs || merged.progress !== theirs.progress || merged.rating !== theirs.rating) {
      writes.push({ kind: 'upsert', entry: merged, at });
    }
  }

  for (const [key, genres] of Object.entries(guest.skipped)) {
    const animeId = Number(key);
    if (skipped[animeId]) continue;
    skipped[animeId] = genres;
    writes.push({
      kind: 'event',
      row: { anime_id: animeId, genres, tags: [], action: 'skip', dwell_ms: null, created_at: at },
    });
  }

  const guestName = guest.displayName || guest.name;
  const hasGuestProfile =
    Boolean(guest.username) ||
    (guestName && guestName !== emptyState.displayName) ||
    Boolean(guest.bio) ||
    Boolean(guest.avatarUrl) ||
    Boolean(guest.bannerUrl);

  if (hasGuestProfile) {
    writes.push({
      kind: 'profile',
      profile: {
        username: guest.username,
        displayName: guestName,
        bio: guest.bio,
        avatarUrl: guest.avatarUrl,
        bannerUrl: guest.bannerUrl,
      },
      at,
    });
  }

  const state: State = {
    list,
    skipped,
    history: guest.history,
    name: guestName || emptyState.displayName,
    username: guest.username,
    displayName: guestName || emptyState.displayName,
    bio: guest.bio,
    avatarUrl: guest.avatarUrl,
    bannerUrl: guest.bannerUrl,
    owner: uid,
  };
  return { state, writes };
}
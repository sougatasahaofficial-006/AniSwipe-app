import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  BadgeCheck,
  Check,
  ImagePlus,
  Loader2,
  Pencil,
  Settings,
  Trash2,
} from 'lucide-react';
import type { Store } from '../hooks/useAniSwipeStore';
import { Modal } from '../components/ui';
import AuthModal from '../components/AuthModal';
import { useAuth } from '../hooks/useAuth';
import { supabase } from '../lib/supabase';
import {
  enqueue,
  flush,
  getSyncError,
  subscribeSync,
  syncNow,
  uploadProfileImage,
} from '../lib/sync';

const BARS = [
  { gradient: 'from-sky-500 to-cyan-300', dot: 'bg-cyan-300 shadow-[0_0_12px_#67e8f9]' },
  { gradient: 'from-violet-600 to-purple-400', dot: 'bg-purple-400 shadow-[0_0_12px_#c084fc]' },
  { gradient: 'from-pink-600 to-pink-400', dot: 'bg-pink-400 shadow-[0_0_12px_#f472b6]' },
  { gradient: 'from-indigo-600 to-violet-400', dot: 'bg-violet-400 shadow-[0_0_12px_#a78bfa]' },
];

type RankTier = {
  label: string;
  minHours: number;
  ring: string;
  aura: string;
  badge: string;
};

const RANKS: RankTier[] = [
  {
    label: 'Legend',
    minHours: 3500,
    ring: 'from-cyan-200 via-white to-sky-400',
    aura: 'rgba(186, 230, 253, 0.55)',
    badge: 'border-cyan-200/70 bg-cyan-300/20 text-cyan-100',
  },
  {
    label: 'Veteran',
    minHours: 2000,
    ring: 'from-rose-500 via-red-400 to-fuchsia-500',
    aura: 'rgba(244, 63, 94, 0.48)',
    badge: 'border-rose-400/50 bg-rose-500/20 text-rose-200',
  },
  {
    label: 'Pro',
    minHours: 1000,
    ring: 'from-amber-300 via-yellow-200 to-orange-400',
    aura: 'rgba(251, 191, 36, 0.5)',
    badge: 'border-amber-300/60 bg-amber-500/20 text-amber-200',
  },
  {
    label: 'Fan',
    minHours: 500,
    ring: 'from-violet-500 via-purple-400 to-fuchsia-500',
    aura: 'rgba(168, 85, 247, 0.45)',
    badge: 'border-violet-400/50 bg-violet-500/20 text-violet-200',
  },
  {
    label: 'Rookie',
    minHours: 200,
    ring: 'from-emerald-400 via-teal-300 to-green-500',
    aura: 'rgba(52, 211, 153, 0.42)',
    badge: 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200',
  },
  {
    label: 'Beginner',
    minHours: 0,
    ring: 'from-slate-400 via-slate-300 to-slate-500',
    aura: 'rgba(148, 163, 184, 0.32)',
    badge: 'border-slate-400/40 bg-slate-500/20 text-slate-200',
  },
];

const getRank = (hours: number): RankTier =>
  RANKS.find((r) => hours >= r.minHours) ?? RANKS[RANKS.length - 1];

const DELETE_PHRASE = 'i hereby consciously delete all my data from the app database';
const BIO_STORAGE_KEY = 'aniswipe-bio';
const USERNAME_STORAGE_KEY = 'aniswipe-username';
const AVATAR_STORAGE_KEY = 'aniswipe-avatar';
const BANNER_STORAGE_KEY = 'aniswipe-banner';
const PROFILE_STORAGE_KEYS = [
  BIO_STORAGE_KEY,
  USERNAME_STORAGE_KEY,
  AVATAR_STORAGE_KEY,
  BANNER_STORAGE_KEY,
] as const;
const DEFAULT_BIO = 'Anime & Shonen enthusiast';

const clearProfileCache = () => {
  for (const key of PROFILE_STORAGE_KEYS) {
    try {
      localStorage.removeItem(key);
    } catch {}
  }
};

const sanitizeUsername = (raw: string) =>
  raw
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9._]/g, '')
    .slice(0, 20);

const readFileAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error || new Error('Failed to read image'));
    reader.readAsDataURL(file);
  });

export default function Profile({ store }: { store: Store }) {
  const [editOpen, setEditOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const user = useAuth();
  const syncError = useSyncExternalStore(subscribeSync, getSyncError);
  const [authOpen, setAuthOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [authError, setAuthError] = useState('');
  const [scrollY, setScrollY] = useState(0);

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  const [displayNameDraft, setDisplayNameDraft] = useState(store.name || 'Anime Fan');
  const [usernameDraft, setUsernameDraft] = useState(() => {
    const saved = localStorage.getItem(USERNAME_STORAGE_KEY);
    return sanitizeUsername(store.username || saved || '') || 'animefan';
  });
  const [bioDraft, setBioDraft] = useState(
    () => store.bio || localStorage.getItem(BIO_STORAGE_KEY) || DEFAULT_BIO
  );
  const [avatarPreview, setAvatarPreview] = useState(
    () => store.avatarUrl || localStorage.getItem(AVATAR_STORAGE_KEY) || ''
  );
  const [bannerPreview, setBannerPreview] = useState(
    () => store.bannerUrl || localStorage.getItem(BANNER_STORAGE_KEY) || ''
  );
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [clearAvatarDraft, setClearAvatarDraft] = useState(false);
  const [clearBannerDraft, setClearBannerDraft] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [saveStatus, setSaveStatus] = useState('');
  const [saveError, setSaveError] = useState('');

  const revokeBlob = (url: string) => {
    if (url.startsWith('blob:')) URL.revokeObjectURL(url);
  };

  useEffect(() => {
    const guestUsername = !user ? localStorage.getItem(USERNAME_STORAGE_KEY) : null;
    const guestBio = !user ? localStorage.getItem(BIO_STORAGE_KEY) : null;
    const guestAvatar = !user ? localStorage.getItem(AVATAR_STORAGE_KEY) : null;
    const guestBanner = !user ? localStorage.getItem(BANNER_STORAGE_KEY) : null;

    setDisplayNameDraft(store.name || 'Anime Fan');
    setUsernameDraft(sanitizeUsername(store.username || guestUsername || '') || 'animefan');
    setBioDraft(store.bio || guestBio || DEFAULT_BIO);
    setAvatarPreview(store.avatarUrl || guestAvatar || '');
    setBannerPreview(store.bannerUrl || guestBanner || '');
    setAvatarFile(null);
    setBannerFile(null);
    setClearAvatarDraft(false);
    setClearBannerDraft(false);
    setSaveStatus('');
    setSaveError('');
  }, [user?.id, store.name, store.username, store.bio, store.avatarUrl, store.bannerUrl]);

  const openEditModal = () => {
    const guestUsername = !user ? localStorage.getItem(USERNAME_STORAGE_KEY) : null;
    const guestBio = !user ? localStorage.getItem(BIO_STORAGE_KEY) : null;
    const guestAvatar = !user ? localStorage.getItem(AVATAR_STORAGE_KEY) : null;
    const guestBanner = !user ? localStorage.getItem(BANNER_STORAGE_KEY) : null;

    setDisplayNameDraft(store.name || 'Anime Fan');
    setUsernameDraft(sanitizeUsername(store.username || guestUsername || '') || 'animefan');
    setBioDraft(store.bio || guestBio || DEFAULT_BIO);
    setAvatarPreview(store.avatarUrl || guestAvatar || '');
    setBannerPreview(store.bannerUrl || guestBanner || '');
    setAvatarFile(null);
    setBannerFile(null);
    setClearAvatarDraft(false);
    setClearBannerDraft(false);
    setSaveError('');
    setSaveStatus('');
    setEditOpen(true);
  };

  const canDelete = confirmText.trim().toLowerCase() === DELETE_PHRASE;

  const handleFilePick = (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'avatar' | 'banner'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSaveError('');

    const objectUrl = URL.createObjectURL(file);
    if (kind === 'avatar') {
      revokeBlob(avatarPreview);
      setAvatarFile(file);
      setAvatarPreview(objectUrl);
      setClearAvatarDraft(false);
    } else {
      revokeBlob(bannerPreview);
      setBannerFile(file);
      setBannerPreview(objectUrl);
      setClearBannerDraft(false);
    }
  };

  const handleSaveProfile = async () => {
    if (savingProfile) return;
    setSavingProfile(true);
    setSaveError('');
    setSaveStatus('Saving...');

    const cleanName = displayNameDraft.trim() || 'Anime Fan';
    const cleanUsername = sanitizeUsername(usernameDraft) || 'animefan';
    const cleanBio = bioDraft.trim();

    let nextAvatarUrl = clearAvatarDraft ? '' : avatarPreview;
    let nextBannerUrl = clearBannerDraft ? '' : bannerPreview;

    if (nextAvatarUrl.startsWith('blob:') && !avatarFile) {
      nextAvatarUrl = store.avatarUrl || '';
    }
    if (nextBannerUrl.startsWith('blob:') && !bannerFile) {
      nextBannerUrl = store.bannerUrl || '';
    }

    try {
      if (user && supabase) {
        if (avatarFile) {
          setSaveStatus('Uploading profile picture...');
          nextAvatarUrl = await uploadProfileImage(user.id, 'avatar', avatarFile);
        }
        if (bannerFile) {
          setSaveStatus('Uploading banner...');
          nextBannerUrl = await uploadProfileImage(user.id, 'banner', bannerFile);
        }
      } else {
        if (avatarFile) nextAvatarUrl = await readFileAsDataUrl(avatarFile);
        if (bannerFile) nextBannerUrl = await readFileAsDataUrl(bannerFile);
      }

      if (!user) {
        localStorage.setItem(USERNAME_STORAGE_KEY, cleanUsername);
        localStorage.setItem(BIO_STORAGE_KEY, cleanBio);
        try {
          if (nextAvatarUrl) localStorage.setItem(AVATAR_STORAGE_KEY, nextAvatarUrl);
          else localStorage.removeItem(AVATAR_STORAGE_KEY);
          if (nextBannerUrl) localStorage.setItem(BANNER_STORAGE_KEY, nextBannerUrl);
          else localStorage.removeItem(BANNER_STORAGE_KEY);
        } catch {
          // Ignore localStorage quota limits on large offline images
        }
      } else {
        clearProfileCache();
      }

      store.setProfile({
        username: cleanUsername,
        displayName: cleanName,
        bio: cleanBio,
        avatarUrl: nextAvatarUrl,
        bannerUrl: nextBannerUrl,
      });

      if (user && supabase) {
        setSaveStatus('Syncing to cloud...');
        const at = new Date().toISOString();
        enqueue(user.id, {
          kind: 'profile',
          profile: {
            username: cleanUsername,
            displayName: cleanName,
            bio: cleanBio,
            avatarUrl: nextAvatarUrl,
            bannerUrl: nextBannerUrl,
          },
          at,
        });
        await flush();
        await syncNow(user.id, () => {});
      }

      revokeBlob(avatarPreview);
      revokeBlob(bannerPreview);
      setAvatarPreview(nextAvatarUrl);
      setBannerPreview(nextBannerUrl);
      setAvatarFile(null);
      setBannerFile(null);
      setClearAvatarDraft(false);
      setClearBannerDraft(false);
      setSaveStatus(user ? 'Saved & synced' : 'Saved on this device');
      setTimeout(() => {
        setEditOpen(false);
        setSaveStatus('');
      }, 450);
    } catch (err) {
      setSaveError((err as Error)?.message || 'Failed to save profile');
      setSaveStatus('');
    } finally {
      setSavingProfile(false);
    }
  };

  const signOut = async () => {
    setLeaving(true);
    setAuthError('');
    const { error } = await supabase!.auth.signOut({ scope: 'local' });
    clearProfileCache();
    store.resetLocalSession();
    setEditOpen(false);
    setDisplayNameDraft('Anime Fan');
    setUsernameDraft('animefan');
    setBioDraft(DEFAULT_BIO);
    revokeBlob(avatarPreview);
    revokeBlob(bannerPreview);
    setAvatarPreview('');
    setBannerPreview('');
    setAvatarFile(null);
    setBannerFile(null);
    if (error) setAuthError(error.message);
    setLeaving(false);
  };

  const clearAllCache = async () => {
    if (clearingCache) return;
    setClearingCache(true);

    clearProfileCache();
    for (const key of [
      'aniswipe',
      'aniswipe-pool',
      'aniswipe-pool-version',
      'aniswipe-dwell',
      'aniswipe-outbox',
      'aniswipe-hide-sequels',
    ]) {
      try {
        localStorage.removeItem(key);
      } catch {}
    }

    if ('caches' in window) {
      try {
        const cacheNames = await window.caches.keys();
        await Promise.all(cacheNames.map((name) => window.caches.delete(name)));
      } catch {}
    }

    store.resetLocalSession();
    revokeBlob(avatarPreview);
    revokeBlob(bannerPreview);
    setAvatarPreview('');
    setBannerPreview('');
    setAvatarFile(null);
    setBannerFile(null);
    setDisplayNameDraft('Anime Fan');
    setUsernameDraft('animefan');
    setBioDraft(DEFAULT_BIO);
    setEditOpen(false);
    setSettingsOpen(false);

    const url = new URL(window.location.href);
    url.searchParams.set('_cache_bust', String(Date.now()));
    window.location.replace(url.toString());
  };

  const openDeleteModal = () => {
    setConfirmText('');
    setAuthError('');
    setDeleteOpen(true);
  };

  const closeDeleteModal = () => {
    if (deleting) return;
    setDeleteOpen(false);
    setConfirmText('');
  };

  const deleteAccount = async () => {
    if (!supabase || !canDelete || leaving || deleting) return;
    setDeleting(true);
    setAuthError('');
    const { error } = await supabase.rpc('delete_user');
    if (error) {
      setAuthError(error.message);
      setDeleting(false);
      return;
    }
    localStorage.removeItem('aniswipe');
    localStorage.removeItem('aniswipe-pool');
    clearProfileCache();
    await supabase.auth.signOut({ scope: 'local' });
    location.reload();
  };

  const guestAvatar = !user ? localStorage.getItem(AVATAR_STORAGE_KEY) || '' : '';
  const guestBanner = !user ? localStorage.getItem(BANNER_STORAGE_KEY) || '' : '';
  const guestUsername = !user ? localStorage.getItem(USERNAME_STORAGE_KEY) || '' : '';
  const guestBio = !user ? localStorage.getItem(BIO_STORAGE_KEY) || '' : '';

  const activeAvatar = store.avatarUrl || guestAvatar;
  const activeBanner = store.bannerUrl || guestBanner;
  const activeUsername = sanitizeUsername(store.username || guestUsername || '') || 'animefan';
  const activeBio = store.bio || guestBio || DEFAULT_BIO;

  const done = store.entries.filter((e) => e.status === 'Completed');
  const rated = store.entries.filter((e) => e.rating > 0);
  const totalEpisodes = store.entries.reduce((s, e) => s + e.progress, 0);
  const hoursWatched = Math.round((totalEpisodes * 24) / 60);
  const rank = getRank(hoursWatched);

  const liked = store.entries.filter((e) => e.status !== 'Dropped');
  const count: Record<string, number> = {};
  liked.forEach((e) => e.anime.genres.forEach((g) => (count[g] = (count[g] || 0) + 1)));
  const top = Object.entries(count)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);

  const favorites = [...rated]
    .sort((a, b) => b.rating - a.rating || b.progress - a.progress)
    .slice(0, 3);

  const fallbackCover = favorites[0]?.anime.cover;
  const handle = `@${activeUsername}`;

  const stats: [string, string | number][] = [
    ['Watched', done.length],
    ['Hours', hoursWatched.toLocaleString()],
    ['Episodes', totalEpisodes.toLocaleString()],
  ];

  const bannerOpacity = Math.max(0, 1 - scrollY / 180);

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-0 h-52 overflow-hidden transition-opacity duration-75"
        style={{
          opacity: bannerOpacity,
          WebkitMaskImage:
            'linear-gradient(to bottom, black 50%, transparent 100%)',
          maskImage:
            'linear-gradient(to bottom, black 50%, transparent 100%)',
        }}
      >
        {activeBanner ? (
          <img
            src={activeBanner}
            alt=""
            className="h-full w-full object-cover"
          />
        ) : fallbackCover ? (
          <img
            src={fallbackCover}
            alt=""
            className="h-full w-full scale-110 object-cover opacity-55 blur-sm"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-indigo-900 via-purple-900/70 to-fuchsia-900/60" />
        )}
        <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/45 to-transparent" />
      </div>

      <div
        onScroll={(e) => setScrollY(e.currentTarget.scrollTop)}
        className="relative z-10 h-full overflow-y-auto no-scrollbar px-1 pb-28"
        style={{
          WebkitMaskImage:
            'linear-gradient(to bottom, black 92%, transparent 100%)',
          maskImage:
            'linear-gradient(to bottom, black 92%, transparent 100%)',
        }}
      >
        <div className="flex items-center justify-between pt-2">
          <h1 className="text-2xl font-bold tracking-tight drop-shadow">Profile</h1>
          <button
            aria-label="Settings"
            onClick={() => setSettingsOpen(true)}
            className="glass rounded-full p-2.5 backdrop-blur-md"
          >
            <Settings size={18} />
          </button>
        </div>

        <div className="mt-16 space-y-4">
          <div className="flex items-end gap-4">
            <div className="relative isolate shrink-0 rounded-full">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-3 rounded-full"
                style={{
                  background: `radial-gradient(circle, ${rank.aura} 0%, transparent 72%)`,
                }}
              />
              <div
                className={`relative rounded-full bg-gradient-to-tr p-[3.5px] ${rank.ring}`}
              >
                <div className="overflow-hidden rounded-full bg-[#0d0a1a]">
                  {activeAvatar ? (
                    <img
                      src={activeAvatar}
                      alt={store.name || 'Profile picture'}
                      className="h-24 w-24 rounded-full object-cover"
                    />
                  ) : (
                    <div className="on grid h-24 w-24 place-items-center rounded-full text-4xl font-bold">
                      {(store.name || 'A')[0]?.toUpperCase()}
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="min-w-0 flex-1 pb-1">
              <div className="flex items-center gap-1.5">
                <h2 className="truncate text-xl font-bold">{store.name || 'Anime Fan'}</h2>
                <BadgeCheck size={18} className="shrink-0 text-violet-400" />
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2">
                <p className="truncate text-xs font-medium text-sky-300/90">{handle}</p>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide ${rank.badge}`}
                >
                  {rank.label}
                </span>
              </div>
              <p className="mt-1 truncate text-xs text-white/70">{activeBio}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={openEditModal}
              className="glass flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium hover:bg-white/10"
            >
              <Pencil size={12} />
              Edit Profile
            </button>
            {saveStatus && !editOpen && (
              <span className="flex items-center gap-1 text-xs text-emerald-300">
                <Check size={13} />
                {saveStatus}
              </span>
            )}
          </div>

          <section className="glass grid grid-cols-3 divide-x divide-white/10 rounded-2xl py-3.5 text-center">
            {stats.map(([l, v]) => (
              <div key={l}>
                <p className="text-lg font-bold text-cyan-300">{v}</p>
                <p className="text-[11px] text-white/55">{l}</p>
              </div>
            ))}
          </section>

          <section className="space-y-2">
            <h2 className="text-sm font-bold tracking-wide text-white/90">
              Favorite Anime
            </h2>
            {favorites.length > 0 ? (
              <div className="grid grid-cols-3 gap-2.5">
                {favorites.map((entry) => (
                  <div
                    key={entry.anime.id}
                    className="glass overflow-hidden rounded-xl p-1.5"
                  >
                    <img
                      src={entry.anime.cover}
                      alt={entry.anime.title}
                      className="aspect-[3/4] w-full rounded-lg object-cover"
                    />
                    <p className="mt-1 truncate text-center text-[11px] text-white/80">
                      {entry.anime.title}
                    </p>
                    <p className="text-center text-[10px] font-medium text-amber-300">
                      ★ {entry.rating}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="glass rounded-2xl px-4 py-5 text-center">
                <p className="text-sm font-medium text-white/70">No anime added yet</p>
                <p className="mt-0.5 text-xs text-white/45">
                  Rate anime in My List to feature your favorites here.
                </p>
              </div>
            )}
          </section>

          <section className="glass space-y-3.5 rounded-2xl p-4">
            <div>
              <h2 className="text-base font-bold">Genre Affinity</h2>
              <p className="text-xs text-white/50">
                Share of your liked anime with each genre
              </p>
            </div>
            {!top.length && (
              <p className="text-sm text-white/50">
                Swipe right on a few anime to see your taste.
              </p>
            )}
            {top.map(([g, n], i) => {
              const p = Math.round((n / liked.length) * 100);
              const bar = BARS[i % BARS.length];
              return (
                <div key={g}>
                  <div className="flex justify-between text-xs font-medium">
                    <span>{g}</span>
                    <span className="text-white/80">{p}%</span>
                  </div>
                  <div className="relative mt-1.5 h-2 rounded-full bg-white/10">
                    <div
                      className={`relative h-full rounded-full bg-gradient-to-r ${bar.gradient}`}
                      style={{ width: `${p}%` }}
                    >
                      <span
                        className={`absolute -right-1 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full ${bar.dot}`}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </section>

          <section className="glass rounded-2xl p-4">
            {user ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold">Account</h2>
                    <p className="truncate text-xs text-white/60">{user.email}</p>
                  </div>
                </div>
                {syncError && (
                  <p role="status" className="text-xs text-amber-300">
                    Saved on this device. Cloud sync will retry. ({syncError})
                  </p>
                )}
                {authError && !deleteOpen && (
                  <p role="alert" className="text-xs text-rose-300">
                    {authError}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    className="pill flex items-center gap-2 text-xs"
                    disabled={leaving || deleting}
                    onClick={signOut}
                  >
                    {leaving && <Loader2 size={14} className="animate-spin" />}
                    Sign Out
                  </button>
                  <button
                    className="flex items-center gap-2 rounded-full border border-rose-400/40 bg-rose-500/15 px-3.5 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-60"
                    disabled={leaving || deleting}
                    onClick={openDeleteModal}
                  >
                    Delete Account
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm font-bold">Account</h2>
                  <p className="text-[11px] leading-snug text-white/55">
                    {supabase
                      ? 'Your list is saved on this device. Sign in to sync it to the cloud.'
                      : 'Cloud sync is not set up. Add your Supabase keys to .env.local.'}
                  </p>
                </div>
                <button
                  className="on shrink-0 rounded-full px-4 py-2 text-xs font-bold disabled:opacity-50"
                  disabled={!supabase}
                  onClick={() => setAuthOpen(true)}
                >
                  Sign In / Create Account
                </button>
              </div>
            )}
          </section>
        </div>
      </div>

      {authOpen && !user && <AuthModal onClose={() => setAuthOpen(false)} />}

      {deleteOpen && user && (
        <Modal onClose={closeDeleteModal}>
          <h2 className="text-xl font-bold text-rose-200">Delete Account</h2>
          <p className="text-sm text-white/70">
            This permanently removes your profile, watchlist, and swipe history from the
            database. To confirm, type:
          </p>
          <p
            onCopy={(e) => e.preventDefault()}
            onCut={(e) => e.preventDefault()}
            onContextMenu={(e) => e.preventDefault()}
            className="select-none rounded-2xl border border-white/10 bg-white/5 px-3 py-2 font-mono text-xs text-white/90"
            style={{ WebkitUserSelect: 'none', userSelect: 'none' }}
          >
            {DELETE_PHRASE}
          </p>
          <textarea
            rows={2}
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            onPaste={(e) => e.preventDefault()}
            onDrop={(e) => e.preventDefault()}
            onCopy={(e) => e.preventDefault()}
            onCut={(e) => e.preventDefault()}
            placeholder="Type the phrase above..."
            className="glass w-full resize-none rounded-2xl px-4 py-3 text-sm outline-none focus:border-rose-400"
          />
          {authError && (
            <p
              role="alert"
              className="rounded-2xl border border-rose-400/40 bg-rose-500/15 px-4 py-2 text-sm text-rose-200"
            >
              {authError}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              className="pill flex-1"
              disabled={deleting}
              onClick={closeDeleteModal}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!canDelete || deleting}
              onClick={deleteAccount}
              className="flex flex-1 items-center justify-center gap-2 rounded-full border border-rose-400/40 bg-rose-500/20 px-4 py-2.5 text-sm font-semibold text-rose-100 hover:bg-rose-500/30 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {deleting && <Loader2 size={16} className="animate-spin" />}
              Delete Permanently
            </button>
          </div>
        </Modal>
      )}

      {editOpen && (
        <Modal onClose={() => !savingProfile && setEditOpen(false)}>
          <h2 className="text-lg font-bold">Edit Profile</h2>

          {/* Banner Upload */}
          <div className="space-y-1.5">
            <span className="text-sm">Banner Image</span>
            <input
              ref={bannerInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleFilePick(e, 'banner')}
            />
            <div className="relative h-24 w-full overflow-hidden rounded-xl border border-white/10 bg-white/5">
              {bannerPreview ? (
                <img
                  src={bannerPreview}
                  alt="Banner preview"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="grid h-full w-full place-items-center text-xs text-white/45">
                  Using favorite anime / default gradient
                </div>
              )}
              <div className="absolute bottom-2 right-2 flex gap-1.5">
                <button
                  type="button"
                  disabled={savingProfile}
                  onClick={() => bannerInputRef.current?.click()}
                  className="glass flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium backdrop-blur-md"
                >
                  <ImagePlus size={12} />
                  {bannerPreview ? 'Change' : 'Upload'}
                </button>
                {bannerPreview && (
                  <button
                    type="button"
                    aria-label="Remove banner"
                    disabled={savingProfile}
                    onClick={() => {
                      revokeBlob(bannerPreview);
                      setBannerFile(null);
                      setBannerPreview('');
                      setClearBannerDraft(true);
                    }}
                    className="glass rounded-full p-1.5 text-rose-300 backdrop-blur-md"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Profile Picture Upload */}
          <div className="space-y-1.5">
            <span className="text-sm">Profile Picture</span>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleFilePick(e, 'avatar')}
            />
            <div className="flex items-center gap-3">
              {avatarPreview ? (
                <img
                  src={avatarPreview}
                  alt="Avatar preview"
                  className="h-14 w-14 rounded-full border border-white/20 object-cover"
                />
              ) : (
                <div className="on grid h-14 w-14 place-items-center rounded-full text-xl font-bold">
                  {(displayNameDraft || 'A')[0]?.toUpperCase()}
                </div>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={savingProfile}
                  onClick={() => avatarInputRef.current?.click()}
                  className="pill flex items-center gap-1.5 text-xs"
                >
                  <ImagePlus size={12} />
                  {avatarPreview ? 'Change Photo' : 'Upload Photo'}
                </button>
                {avatarPreview && (
                  <button
                    type="button"
                    disabled={savingProfile}
                    onClick={() => {
                      revokeBlob(avatarPreview);
                      setAvatarFile(null);
                      setAvatarPreview('');
                      setClearAvatarDraft(true);
                    }}
                    className="pill flex items-center gap-1 text-xs text-rose-300"
                  >
                    <Trash2 size={12} />
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          <label className="block">
            Display Name
            <input
              value={displayNameDraft}
              onChange={(e) => setDisplayNameDraft(e.target.value)}
              placeholder="Your display name"
              className="glass mt-1 w-full rounded-lg px-3 py-2 outline-none focus:border-purple-400"
            />
          </label>
          <label className="block">
            Username
            <div className="glass mt-1 flex items-center rounded-lg px-3 py-2 focus-within:border-purple-400">
              <span className="mr-1 text-sky-300/80">@</span>
              <input
                value={usernameDraft}
                onChange={(e) => setUsernameDraft(sanitizeUsername(e.target.value))}
                maxLength={20}
                placeholder="username"
                className="w-full bg-transparent outline-none"
              />
            </div>
          </label>
          <label className="block">
            Bio
            <input
              value={bioDraft}
              onChange={(e) => setBioDraft(e.target.value)}
              maxLength={60}
              placeholder="Write a short bio..."
              className="glass mt-1 w-full rounded-lg px-3 py-2 outline-none focus:border-purple-400"
            />
          </label>

          {saveError && (
            <p role="alert" className="text-xs text-rose-300">
              {saveError}
            </p>
          )}
          {saveStatus && (
            <p role="status" className="text-xs text-emerald-300">
              {saveStatus}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              className="pill flex-1"
              disabled={savingProfile}
              onClick={() => setEditOpen(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="on flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold disabled:opacity-50"
              disabled={savingProfile}
              onClick={handleSaveProfile}
            >
              {savingProfile && <Loader2 size={15} className="animate-spin" />}
              {savingProfile ? 'Saving...' : 'Save & Sync'}
            </button>
          </div>
        </Modal>
      )}

      {settingsOpen && (
        <Modal onClose={() => !clearingCache && setSettingsOpen(false)}>
          <h2 className="text-lg font-bold">Settings</h2>
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-white/5 px-3 py-2.5">
            <div>
              <p className="text-sm font-medium">Hide sequels of watched anime</p>
              <p className="text-xs text-white/50">
                Skip S2, S3, and movies once you swipe a show
              </p>
            </div>
            <input
              type="checkbox"
              checked={store.hideSequels}
              onChange={(e) => store.setHideSequels(e.target.checked)}
              className="h-4 w-4 accent-fuchsia-400"
            />
          </label>
          <button
            className="pill block w-full text-left"
            disabled={clearingCache}
            onClick={() => {
              store.resetSwipes();
              setSettingsOpen(false);
            }}
          >
            Reset swipe history
          </button>
          <button
            className="pill flex w-full items-center gap-2 text-left disabled:opacity-60"
            disabled={clearingCache}
            onClick={clearAllCache}
          >
            {clearingCache && <Loader2 size={14} className="animate-spin" />}
            {clearingCache ? 'Clearing cache...' : 'Clear cache'}
          </button>
        </Modal>
      )}
    </>
  );
}
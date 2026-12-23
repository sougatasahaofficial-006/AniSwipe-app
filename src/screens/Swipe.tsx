import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValue, useTransform } from 'framer-motion';
import { RefreshCw, Layers } from 'lucide-react';
import type { Store } from '../hooks/useAniSwipeStore';
import { load, logRefresh, save } from '../hooks/useAniSwipeStore';
import { fetchAnime, fetchAnimeByIds } from '../services/anilistApi';
import {
  buildNextBatchWithBuckets,
  recordBucketSwipe,
  type Bucket,
} from '../utils/recommender';
import { ErrorBox } from '../components/ui';
import type { Anime } from '../types';

const POOL_VERSION = 'v2';
const RELATION_TYPES = new Set(['SEQUEL', 'PREQUEL', 'PARENT', 'SIDE_STORY']);
const fetchingRecs = new Set<number>();
const bucketById = new Map<number, Bucket>();

type TransitionKind = 'swipe-right' | 'swipe-left' | 'reload';

const isSequelOrContinuation = (anime: Anime): boolean =>
  anime.relations?.some((rel) => rel.relationType === 'PREQUEL') ?? false;

if (localStorage.getItem('aniswipe-pool-version') !== POOL_VERSION) {
  localStorage.removeItem('aniswipe-pool');
  window.caches?.delete('aniswipe-v1');
  localStorage.setItem('aniswipe-pool-version', POOL_VERSION);
}

function getMatchPercent(anime: Anime, store: Store, poolById: Map<number, Anime>): number {
  const recentWatched = store.recentSwipes.filter((s) => s.action === 'watched').slice(-5);
  if (!recentWatched.length) {
    return Math.min(99, Math.max(60, Math.round(anime.score * 10)));
  }

  let boost = 0;
  const likedGenres = new Set<string>();
  const likedTags = new Set<string>();

  for (const s of recentWatched) {
    s.genres.forEach((g) => likedGenres.add(g));
    s.tags.forEach((t) => likedTags.add(t));
    const src = poolById.get(s.animeId);
    if (!store.hideSequels && src?.relations?.some((r) => r.id === anime.id)) boost += 30;
    if (src?.recommendations?.some((r) => r.id === anime.id)) boost += 22;
  }

  const genreHits = anime.genres.filter((g) => likedGenres.has(g)).length;
  const tagHits = anime.tags.filter((t) => likedTags.has(t)).length;
  const raw = Math.round(anime.score * 6 + genreHits * 6 + tagHits * 5 + boost);
  return Math.min(99, Math.max(52, raw));
}

function Card({
  a,
  match,
  kind,
  onDragStart,
  onSwipe,
}: {
  a: Anime;
  match: number;
  kind: TransitionKind;
  onDragStart: () => void;
  onSwipe: (r: boolean) => void;
}) {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-240, 240], [-6, 6]);
  const rawYes = useTransform(x, [25, 110], [0, 1]);
  const rawNo = useTransform(x, [-110, -25], [1, 0]);
  const [isDragging, setIsDragging] = useState(false);
  const isReload = kind === 'reload';

  const initialPose = isReload
    ? { opacity: 0, y: 28, scale: 0.96, rotate: 0, x: 0 }
    : { opacity: 0, y: 0, scale: 1.03, rotate: 0, x: 0 };

  const exitPose =
    kind === 'reload'
      ? {
          opacity: 0,
          y: -48,
          scale: 0.94,
          rotate: -1.5,
          x: 0,
          transition: { duration: 0.2, ease: [0.4, 0, 0.2, 1] as const },
        }
      : kind === 'swipe-right'
        ? {
            opacity: 0,
            x: 420,
            rotate: 8,
            transition: { duration: 0.22, ease: 'easeIn' as const },
          }
        : {
            opacity: 0,
            x: -420,
            rotate: -8,
            transition: { duration: 0.22, ease: 'easeIn' as const },
          };

  return (
    <motion.div
      className="fixed inset-0 cursor-grab touch-none overflow-hidden active:cursor-grabbing will-change-transform"
      style={{ x, rotate }}
      drag="x"
      dragSnapToOrigin
      onDragStart={() => {
        setIsDragging(true);
        onDragStart();
      }}
      onDragEnd={(_, i) => {
        setIsDragging(false);
        if (Math.abs(i.offset.x) > 95) onSwipe(i.offset.x > 0);
      }}
      initial={initialPose}
      animate={{
        opacity: 1,
        x: 0,
        y: 0,
        scale: 1,
        rotate: 0,
        transition: { duration: 0.26, ease: [0.22, 1, 0.36, 1] },
      }}
      exit={exitPose}
    >
      <img
        src={a.cover}
        alt={a.title}
        draggable={false}
        loading="eager"
        decoding="async"
        className="h-full w-full object-cover object-center"
      />

      <div className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-slate-950/75 via-slate-950/35 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-slate-950 via-slate-950/80 to-transparent" />

      {isDragging && (
        <>
          <motion.span
            style={{ opacity: rawYes }}
            className="pointer-events-none absolute left-6 top-28 -rotate-12 rounded-xl border-2 border-emerald-300 bg-emerald-500/85 px-4 py-1 text-lg font-extrabold tracking-wide text-white shadow-lg"
          >
            WATCHED
          </motion.span>
          <motion.span
            style={{ opacity: rawNo }}
            className="pointer-events-none absolute right-6 top-32 rotate-12 rounded-xl border-2 border-rose-300 bg-rose-500/85 px-4 py-1 text-lg font-extrabold tracking-wide text-white shadow-lg"
          >
            SKIP
          </motion.span>
        </>
      )}

      <div className="pointer-events-none absolute right-4 top-20 flex items-center gap-2">
        <span className="rounded-full border border-cyan-300/60 bg-slate-900/65 px-3.5 py-1 text-sm font-bold text-cyan-100 shadow-[0_0_20px_rgba(103,232,249,0.28)] backdrop-blur-md">
          {match}% Match
        </span>
        <span className="rounded-full border border-amber-300/60 bg-slate-900/65 px-3 py-1 text-sm font-bold text-amber-300 backdrop-blur-md">
          ★ {a.score.toFixed(1)}
        </span>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-24 space-y-2.5 px-5">
        <h2 className="line-clamp-2 text-4xl font-extrabold leading-tight tracking-tight text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.65)]">
          {a.title}
        </h2>

        <p className="text-sm font-medium tracking-wide text-white/75">
          {a.studio}
          {a.year ? ` • ${a.year}` : ''}
        </p>

        <div className="flex flex-wrap gap-2">
          {a.genres.slice(0, 3).map((g) => (
            <span
              key={g}
              className="rounded-full border border-white/25 bg-slate-900/55 px-3.5 py-1 text-xs font-semibold text-white/95"
            >
              {g}
            </span>
          ))}
        </div>

        <p className="line-clamp-3 text-sm leading-relaxed text-white/85 drop-shadow">
          {a.synopsis}
        </p>
      </div>
    </motion.div>
  );
}

export default function Swipe({ store }: { store: Store }) {
  const [pool, setPool] = useState<Anime[]>(() => load('aniswipe-pool', []));
  const [queue, setQueue] = useState<Anime[]>([]);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<TransitionKind>('swipe-right');
  const [cardEpoch, setCardEpoch] = useState(0);
  const swiping = useRef(false);

  const poolById = useMemo(() => new Map(pool.map((a) => [a.id, a])), [pool]);

  const excludedRelationIds = useMemo(() => {
    const out = new Set<number>();
    if (!store.hideSequels) return out;
    store.watchedIds.forEach((id) => {
      poolById.get(id)?.relations?.forEach((rel) => {
        if (RELATION_TYPES.has(rel.relationType)) out.add(rel.id);
      });
    });
    return out;
  }, [store.hideSequels, store.watchedIds, poolById]);

  const deck = useMemo(
    () =>
      queue.filter((a, idx) => {
        if (store.watchedIds.has(a.id) || store.skippedIds.has(a.id)) return false;
        if (idx === 0) return true;
        return (
          !excludedRelationIds.has(a.id) &&
          (!store.hideSequels || !isSequelOrContinuation(a))
        );
      }),
    [queue, store.watchedIds, store.skippedIds, excludedRelationIds, store.hideSequels]
  );

  // Preload the next two posters so card transitions don't flash blank
  useEffect(() => {
    [deck[1]?.cover, deck[2]?.cover].forEach((src) => {
      if (!src) return;
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
    });
  }, [deck[1]?.cover, deck[2]?.cover]);

  useEffect(() => {
    if (deck.length >= 3 || !pool.length) return;
    const queuedIds = new Set(deck.map((a) => a.id));
    const availablePool = pool.filter((a) => !queuedIds.has(a.id));
    const nextBatch = buildNextBatchWithBuckets(
      availablePool,
      store.watchedIds,
      store.skippedIds,
      store.recentSwipes,
      10,
      store.hideSequels
    );
    if (nextBatch.length) {
      nextBatch.forEach(({ anime, bucket }) => {
        bucketById.set(anime.id, bucket);
      });
      setQueue((prev) => {
        const clean = prev.filter((a, idx) => {
          if (store.watchedIds.has(a.id) || store.skippedIds.has(a.id)) return false;
          if (idx === 0) return true;
          return (
            !excludedRelationIds.has(a.id) &&
            (!store.hideSequels || !isSequelOrContinuation(a))
          );
        });
        const seen = new Set(clean.map((a) => a.id));
        return [...clean, ...nextBatch.map((x) => x.anime).filter((a) => !seen.has(a.id))];
      });
    }
  }, [
    deck.length,
    pool,
    store.watchedIds,
    store.skippedIds,
    store.recentSwipes,
    store.hideSequels,
    excludedRelationIds,
  ]);

  const top = deck[0];

  const shownAt = useRef<number>(0);
  useEffect(() => {
    shownAt.current = Date.now();
  }, [top?.id, cardEpoch]);

  const more = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const next = await fetchAnime({ page });
      setPool((p) => {
        const all = [...p, ...next.filter((n) => !p.some((o) => o.id === n.id))];
        save('aniswipe-pool', all);
        return all;
      });
      setPage((n) => n + 1);
    } catch (e) {
      setError(navigator.onLine ? (e as Error).message : 'You are offline. Reconnect, then retry.');
    }
    setBusy(false);
  }, [page]);

  const unseenCount = useMemo(
    () =>
      pool.filter(
        (a) =>
          !store.watchedIds.has(a.id) &&
          !store.skippedIds.has(a.id) &&
          !excludedRelationIds.has(a.id) &&
          (!store.hideSequels || !isSequelOrContinuation(a))
      ).length,
    [pool, store.watchedIds, store.skippedIds, excludedRelationIds, store.hideSequels]
  );

  useEffect(() => {
    if (unseenCount < 15 && !busy && !error) more();
  }, [unseenCount, busy, error, more]);

  const act = useCallback(
    (right: boolean) => {
      if (!top || swiping.current) return;
      swiping.current = true;
      setTimeout(() => {
        swiping.current = false;
      }, 250);

      const swipedId = top.id;
      setKind(right ? 'swipe-right' : 'swipe-left');

      const bucket = bucketById.get(swipedId);
      if (bucket) {
        recordBucketSwipe(bucket, right);
        bucketById.delete(swipedId);
      }

      setQueue((prev) => prev.filter((a) => a.id !== swipedId));
      store.swipe(top, right, Date.now() - shownAt.current);

      if (right && top.recommendations?.length && navigator.onLine) {
        const missingIds = top.recommendations
          .map((r) => r.id)
          .filter(
            (id) =>
              !poolById.has(id) &&
              !store.watchedIds.has(id) &&
              !store.skippedIds.has(id) &&
              !excludedRelationIds.has(id) &&
              !fetchingRecs.has(id)
          )
          .slice(0, 5);

        if (missingIds.length) {
          missingIds.forEach((id) => fetchingRecs.add(id));
          fetchAnimeByIds(missingIds)
            .then((fetched) => {
              if (!fetched.length) return;
              setPool((p) => {
                const seen = new Set(p.map((o) => o.id));
                const additions = fetched.filter((n) => !seen.has(n.id));
                if (!additions.length) return p;
                const all = [...p, ...additions];
                save('aniswipe-pool', all);
                return all;
              });

              const pick = fetched.find(
                (a) =>
                  !store.watchedIds.has(a.id) &&
                  !store.skippedIds.has(a.id) &&
                  !excludedRelationIds.has(a.id) &&
                  (!store.hideSequels || !isSequelOrContinuation(a))
              );
              if (pick) {
                bucketById.set(pick.id, 'direct');
                setQueue((prev) => {
                  if (prev.some((a) => a.id === pick.id)) return prev;
                  const next = [...prev];
                  const insertAt = Math.min(2, next.length);
                  next.splice(insertAt, 0, pick);
                  return next;
                });
              }
            })
            .catch(() => {})
            .finally(() => {
              missingIds.forEach((id) => fetchingRecs.delete(id));
            });
        }
      }
    },
    [top, store, poolById, excludedRelationIds]
  );

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === 'ArrowRight') act(true);
      if (e.key === 'ArrowLeft') act(false);
    };
    addEventListener('keydown', h);
    return () => removeEventListener('keydown', h);
  }, [act]);

  const refresh = () => {
    if (swiping.current) return;
    if (top) logRefresh(top, Date.now() - shownAt.current);
    setKind('reload');
    setCardEpoch((c) => c + 1);

    if (deck.length <= 1) {
      more();
      return;
    }
    const rest = deck.slice(1);
    const pickIdx = Math.floor(Math.random() * rest.length);
    const picked = rest[pickIdx];
    const reordered = [picked, ...rest.filter((_, i) => i !== pickIdx), top];
    setQueue(reordered.filter(Boolean) as Anime[]);
  };

  return (
    <div className="relative h-full w-full">
      <div className="fixed inset-0 z-0 bg-slate-950">
        <AnimatePresence mode="sync">
          {top && (
            <Card
              key={`${top.id}-${cardEpoch}`}
              a={top}
              match={getMatchPercent(top, store, poolById)}
              kind={kind}
              onDragStart={() => setKind('swipe-right')}
              onSwipe={act}
            />
          )}
        </AnimatePresence>
        {!top &&
          (error ? (
            <div className="flex h-full items-center justify-center p-6">
              <ErrorBox message={error} retry={more} />
            </div>
          ) : (
            <div className="shimmer h-full w-full" />
          ))}
      </div>

      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between px-4 py-3.5">
        <span className="flex items-center gap-2 text-2xl font-bold text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.7)]">
          <Layers className="text-fuchsia-300" />
          AniSwipe
        </span>
        <button
          aria-label="Refresh anime"
          onClick={refresh}
          className="pointer-events-auto rounded-full border border-white/25 bg-slate-900/55 p-2.5 text-white backdrop-blur-md transition-transform active:rotate-180"
        >
          <RefreshCw size={18} />
        </button>
      </header>
    </div>
  );
}
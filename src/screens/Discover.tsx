import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { Store } from '../hooks/useAniSwipeStore';
import { fetchAnime } from '../services/anilistApi';
import { Header, Modal, ErrorBox } from '../components/ui';
import { Anime, STATUSES } from '../types';

const GENRES = [
  'Action',
  'Adventure',
  'Sci-Fi',
  'Mystery',
  'Fantasy',
  'Slice of Life',
  'Romance',
  'Comedy',
  'Drama',
  'Supernatural',
];

const SORTS = {
  Trending: 'TRENDING_DESC',
  'Top Rated': 'SCORE_DESC',
  Popular: 'POPULARITY_DESC',
};

const PAGE_SIZE = 20;

export default function Discover({ store }: { store: Store }) {
  const [q, setQ] = useState('');
  const [genre, setGenre] = useState('');
  const [sort, setSort] = useState(SORTS.Trending);
  const [items, setItems] = useState<Anime[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [busy, setBusy] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState<Anime | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  // Reset pagination whenever filters, search, or manual retry change
  useEffect(() => {
    setItems([]);
    setPage(1);
    setHasMore(true);
    setError('');
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [q, genre, sort, tick]);

  useEffect(() => {
    const controller = new AbortController();
    const isFirstPage = page === 1;

    if (isFirstPage) setBusy(true);
    else setLoadingMore(true);
    setError('');

    const timer = setTimeout(
      () => {
        fetchAnime(
          {
            search: q.trim() || undefined,
            genre: genre || undefined,
            sort,
            page,
            perPage: PAGE_SIZE,
          } as Parameters<typeof fetchAnime>[0],
          controller.signal
        )
          .then((res) => {
            setItems((prev) => {
              if (isFirstPage) return res;
              const seen = new Set(prev.map((a) => a.id));
              return [...prev, ...res.filter((a) => !seen.has(a.id))];
            });
            setHasMore(res.length >= PAGE_SIZE);
            setBusy(false);
            setLoadingMore(false);
          })
          .catch((err) => {
            if (!controller.signal.aborted) {
              setError(err.message);
              setBusy(false);
              setLoadingMore(false);
            }
          });
      },
      isFirstPage ? 400 : 0
    );

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, genre, sort, page, tick]);

  // Load the next page when the bottom sentinel enters the scroll viewport
  useEffect(() => {
    const root = scrollRef.current;
    const target = sentinelRef.current;
    if (!root || !target || !hasMore || busy || loadingMore || error) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setPage((p) => p + 1);
        }
      },
      { root, rootMargin: '240px' }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, busy, loadingMore, error, items.length]);

  return (
    <div className="flex h-full flex-col space-y-3">
      <div className="shrink-0 space-y-3">
        <Header title="Discover" />

        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search all anime"
          className="glass w-full rounded-2xl px-4 py-3 outline-none focus:border-purple-400"
        />

        {/* Horizontal genre strip with smooth left & right edge fades */}
        <div
          className="flex gap-2 overflow-x-auto no-scrollbar pb-1 px-4"
          style={{
            WebkitMaskImage:
              'linear-gradient(to right, transparent 0%, black 10%, black 86%, transparent 100%)',
            maskImage:
              'linear-gradient(to right, transparent 0%, black 10%, black 86%, transparent 100%)',
          }}
        >
          {['', ...GENRES].map((g) => (
            <button
              key={g}
              onClick={() => setGenre(g)}
              className={`pill shrink-0 ${genre === g ? 'on' : ''}`}
            >
              {g || 'All'}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          {Object.entries(SORTS).map(([label, value]) => (
            <button
              key={label}
              onClick={() => setSort(value)}
              className={`pill ${sort === value ? 'on' : ''}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable grid with smooth bottom fade above the floating tab bar */}
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-y-auto no-scrollbar pb-24"
        style={{
          WebkitMaskImage: 'linear-gradient(to bottom, black 84%, transparent 100%)',
          maskImage: 'linear-gradient(to bottom, black 84%, transparent 100%)',
        }}
      >
        {error && !items.length ? (
          <ErrorBox message={error} retry={() => setTick((t) => t + 1)} />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              {busy
                ? [1, 2, 3, 4].map((i) => (
                    <div key={i} className="shimmer aspect-[2/3]" />
                  ))
                : items.map((anime) => (
                    <button
                      key={anime.id}
                      onClick={() => setOpen(anime)}
                      className="glass rounded-2xl p-2 text-left"
                    >
                      <img
                        src={anime.cover}
                        alt={anime.title}
                        loading="lazy"
                        className="aspect-[2/3] w-full rounded-xl object-cover"
                      />
                      <p className="mt-1 truncate text-sm font-medium">
                        {anime.title}
                      </p>
                      <p className="text-xs text-amber-300">
                        ★ {anime.score.toFixed(1)}
                      </p>
                    </button>
                  ))}
            </div>

            {loadingMore && (
              <div className="flex justify-center py-6 text-white/60">
                <Loader2 size={20} className="animate-spin" />
              </div>
            )}

            {error && items.length > 0 && (
              <div className="py-4 text-center">
                <button
                  onClick={() => setTick((t) => t + 1)}
                  className="pill text-xs"
                >
                  Retry loading more
                </button>
              </div>
            )}

            <div ref={sentinelRef} className="h-4" />
          </>
        )}

        {!busy && !error && !items.length && (
          <p className="py-10 text-center text-white/50">
            No matches. Try another title or genre.
          </p>
        )}
      </div>

      {open && (
        <Modal onClose={() => setOpen(null)}>
          <h2 className="text-xl font-bold">{open.title}</h2>
          <p className="text-sm text-white/60">
            {open.studio}, {open.year ?? 'TBA'}, {open.episodes ?? '?'} episodes
          </p>
          <p className="text-sm text-purple-300">
            {[...open.genres, ...open.tags].join(', ')}
          </p>
          {open.trailer && (
            <a
              href={open.trailer}
              target="_blank"
              rel="noreferrer"
              className="pill inline-block"
            >
              Watch trailer
            </a>
          )}
          <p className="text-sm text-white/80">{open.synopsis}</p>
          <div className="flex flex-wrap gap-2">
            {STATUSES.slice(0, 3).map((status) => (
              <button
                key={status}
                onClick={() => store.add(open, status)}
                className={`pill ${
                  store.list[open.id]?.status === status ? 'on' : ''
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
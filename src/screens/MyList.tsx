import { useState } from 'react';
import type { Store } from '../hooks/useAniSwipeStore';
import { Header, Modal } from '../components/ui';
import { Entry, Status, STATUSES } from '../types';

const STATUS_COLORS: Record<Status, string> = {
  Completed: 'bg-teal-500/70',
  Watching: 'bg-purple-500/80',
  'Plan to Watch': 'bg-indigo-500/70',
  Dropped: 'bg-rose-500/70',
};

export default function MyList({ store }: { store: Store }) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Status | 'All'>('All');
  const [openId, setOpenId] = useState<number | null>(null);

  const open: Entry | undefined = openId !== null ? store.list[openId] : undefined;
  const shown = store.entries.filter(
    (e) =>
      (filter === 'All' || e.status === filter) &&
      e.anime.title.toLowerCase().includes(q.toLowerCase())
  );

  const setProgress = (entry: Entry, n: number) => {
    const max = entry.anime.episodes || 9999;
    const progress = Math.max(0, Math.min(max, n));
    store.update({
      ...entry,
      progress,
      status: progress === max ? 'Completed' : entry.status,
    });
  };

  return (
    <div className="flex h-full flex-col space-y-3">
      <div className="shrink-0 space-y-3">
        <Header
          title={
            <>
              My List <span className="pill align-middle">{store.entries.length}</span>
            </>
          }
        />

        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search your list"
          className="glass w-full rounded-2xl px-4 py-3 outline-none focus:border-purple-400"
        />

        {/* Horizontal filter row with smooth left & right edge fades */}
        <div
          className="flex gap-2 overflow-x-auto no-scrollbar pb-1 px-4"
          style={{
            WebkitMaskImage:
              'linear-gradient(to right, transparent 0%, black 10%, black 86%, transparent 100%)',
            maskImage:
              'linear-gradient(to right, transparent 0%, black 10%, black 86%, transparent 100%)',
          }}
        >
          {(['All', ...STATUSES] as const).map((status) => (
            <button
              key={status}
              onClick={() => setFilter(status)}
              className={`pill shrink-0 ${filter === status ? 'on' : ''}`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable list with smooth bottom fade above the floating tab bar */}
      <div
        className="min-h-0 flex-1 space-y-3 overflow-y-auto no-scrollbar pb-24"
        style={{
          WebkitMaskImage: 'linear-gradient(to bottom, black 84%, transparent 100%)',
          maskImage: 'linear-gradient(to bottom, black 84%, transparent 100%)',
        }}
      >
        {!shown.length && (
          <p className="py-10 text-center text-white/50">
            Nothing here yet. Swipe right or add anime from Discover.
          </p>
        )}

        {shown.map((entry) => {
          const percent = entry.anime.episodes
            ? (entry.progress / entry.anime.episodes) * 100
            : 0;

          return (
            <div
              key={entry.anime.id}
              onClick={() => setOpenId(entry.anime.id)}
              className="glass flex gap-3 rounded-2xl p-3"
            >
              <img
                src={entry.anime.cover}
                alt={entry.anime.title}
                className="h-28 w-20 rounded-xl object-cover"
              />
              <div className="min-w-0 flex-1 space-y-1.5">
                <h3 className="truncate font-bold">{entry.anime.title}</h3>
                <p className="truncate text-xs text-white/50">
                  {entry.anime.genres.slice(0, 3).join(', ')}
                </p>

                <div className="flex gap-2 text-xs">
                  <span className={`rounded-full px-2.5 py-1 ${STATUS_COLORS[entry.status]}`}>
                    {entry.status}
                  </span>
                  <span className="glass rounded-lg px-2 py-1">
                    ★ {entry.rating || '–'}
                  </span>
                </div>

                <div className="space-y-1">
                  <p className="text-xs">
                    {entry.progress} / {entry.anime.episodes ?? '?'} eps
                  </p>
                  <div className="h-1.5 w-full rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-purple-500 to-cyan-400"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {open && (
        <Modal onClose={() => setOpenId(null)}>
          <h2 className="text-lg font-bold">{open.anime.title}</h2>
          <div className="flex flex-wrap gap-2">
            {STATUSES.map((status) => (
              <button
                key={status}
                onClick={() => store.add(open.anime, status)}
                className={`pill ${open.status === status ? 'on' : ''}`}
              >
                {status}
              </button>
            ))}
          </div>

          <label className="flex justify-between">
            Episodes watched
            <input
              type="number"
              value={open.progress}
              onChange={(e) => setProgress(open, Number(e.target.value))}
              className="glass w-20 rounded-lg px-2"
            />
          </label>

          <label className="block">
            Your rating: {open.rating || 'not rated'}
            <input
              type="range"
              min={0}
              max={10}
              value={open.rating}
              onChange={(e) => store.update({ ...open, rating: Number(e.target.value) })}
              className="w-full accent-purple-400"
            />
          </label>

          <button
            className="pill text-rose-300"
            onClick={() => {
              store.remove(open.anime.id);
              setOpenId(null);
            }}
          >
            Remove from list
          </button>
        </Modal>
      )}
    </div>
  );
}
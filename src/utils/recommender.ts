import type { Anime } from '../types';

export type Bucket = 'direct' | 'popular' | 'wildcard';

export interface QueuedAnime {
  anime: Anime;
  bucket: Bucket;
}

export interface SwipeSignal {
  animeId: number;
  action: 'watched' | 'skip' | 'refresh';
  genres: string[];
  tags: string[];
  rating?: number;   // 0 if unrated, 1–10 if rated in My List
  dwellMs?: number;  // how long the card was on screen
  timestamp?: number;
}

interface BucketHistoryEntry {
  bucket: Bucket;
  right: boolean;
}

const BUCKET_STATS_KEY = 'aniswipe-bucket-stats';
const ROLLING_WINDOW = 30;

const RELATION_TYPES = new Set(['SEQUEL', 'PREQUEL', 'PARENT', 'SIDE_STORY']);
const RELATION_BOOST = 100; // Used only when hideSequels is false
const REC_WEIGHT = 1.5;     // AniList community co-watch votes
const TAG_WEIGHT = 2.0;     // Specific tags (e.g. Psychological, Mind Games)
const GENRE_WEIGHT = 0.8;   // Broader genres (e.g. Action, Thriller)

const isSequelOrContinuation = (anime: Anime): boolean =>
  anime.relations?.some((rel) => rel.relationType === 'PREQUEL') ?? false;

const getRatingMultiplier = (rating?: number): number => {
  if (!rating || rating === 0) return 1.0; // Unrated right-swipe
  if (rating >= 9) return 1.6;
  if (rating >= 7) return 1.25;
  if (rating <= 5) return 0.2;
  return 0.8;
};

function loadBucketHistory(): BucketHistoryEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(BUCKET_STATS_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function recordBucketSwipe(bucket: Bucket, right: boolean): void {
  try {
    const next = [...loadBucketHistory(), { bucket, right }].slice(-ROLLING_WINDOW);
    localStorage.setItem(BUCKET_STATS_KEY, JSON.stringify(next));
  } catch {}
}

export function getAdaptiveSplit(batchSize = 10): {
  direct: number;
  popular: number;
  wildcard: number;
} {
  const history = loadBucketHistory();
  if (history.length < 10) {
    return { direct: 5, popular: 3, wildcard: 2 };
  }

  const rate = (b: Bucket) => {
    const items = history.filter((h) => h.bucket === b);
    if (items.length < 2) return null;
    return items.filter((h) => h.right).length / items.length;
  };

  const directRate = rate('direct');
  const popularRate = rate('popular');
  const wildcardRate = rate('wildcard');

  let ratio = [5, 3, 2]; // Default
  if (
    wildcardRate !== null &&
    wildcardRate < 0.2 &&
    directRate !== null &&
    directRate > 0.6
  ) {
    ratio = [7, 2, 1];
  } else if (
    (wildcardRate !== null && wildcardRate > 0.5) ||
    (popularRate !== null && popularRate > 0.5)
  ) {
    ratio = [4, 3, 3];
  }

  if (batchSize === 10) {
    return { direct: ratio[0], popular: ratio[1], wildcard: ratio[2] };
  }

  const total = ratio[0] + ratio[1] + ratio[2];
  const direct = Math.round((ratio[0] / total) * batchSize);
  const popular = Math.round((ratio[1] / total) * batchSize);
  const wildcard = Math.max(0, batchSize - direct - popular);
  return { direct, popular, wildcard };
}

/**
 * Builds the next batch of anime cards tagged with their source bucket
 * using adaptive slots (5/3/2 default, shifting to 7/2/1 or 4/3/3 based on swipe rates).
 */
export function buildNextBatchWithBuckets(
  pool: Anime[],
  watchedIds: Set<number>,
  skippedIds: Set<number>,
  recentSwipes: SwipeSignal[],
  batchSize = 10,
  hideSequels = true
): QueuedAnime[] {
  const byId = new Map(pool.map((a) => [a.id, a]));

  // Silently exclude related seasons/entries of already-watched anime
  const excludedRelationIds = new Set<number>();
  if (hideSequels) {
    watchedIds.forEach((id) => {
      const source = byId.get(id);
      source?.relations?.forEach((rel) => {
        if (RELATION_TYPES.has(rel.relationType)) {
          excludedRelationIds.add(rel.id);
        }
      });
    });
  }

  const candidates = pool.filter(
    (a) =>
      !watchedIds.has(a.id) &&
      !skippedIds.has(a.id) &&
      !excludedRelationIds.has(a.id) &&
      (!hideSequels || !isSequelOrContinuation(a))
  );
  if (!candidates.length) return [];

  const recentWatched = recentSwipes
    .filter((s) => s.action === 'watched')
    .slice(-5); // Recency focus: last 5 right-swipes
  const recentSkipped = recentSwipes
    .filter((s) => s.action === 'skip')
    .slice(-5);

  // 1. Collect co-watch (and optional relation) boosts weighted by recency, rating & dwell time
  const directBoost = new Map<number, number>();
  const recentGenres = new Set<string>();
  const likedTags = new Map<string, number>();

  recentWatched.forEach((s, idx) => {
    const recency = 1 + idx * 0.25;
    const ratingMult = getRatingMultiplier(s.rating);
    const dwellMult = s.dwellMs !== undefined && s.dwellMs < 1500 ? 1.15 : 1.0;
    const weight = recency * ratingMult * dwellMult;

    s.genres.forEach((g) => recentGenres.add(g));
    s.tags.forEach((t) => likedTags.set(t, (likedTags.get(t) || 0) + weight));

    const source = byId.get(s.animeId);
    if (!source) return;

    if (!hideSequels) {
      source.relations?.forEach((rel) => {
        if (RELATION_TYPES.has(rel.relationType)) {
          directBoost.set(
            rel.id,
            (directBoost.get(rel.id) || 0) + RELATION_BOOST * weight
          );
        }
      });
    }

    source.recommendations?.forEach((rec) => {
      const voteBoost = Math.max(1, rec.rating) * REC_WEIGHT * weight;
      directBoost.set(rec.id, (directBoost.get(rec.id) || 0) + voteBoost);
    });
  });

  // 2. Penalty for tags of recently skipped cards (stronger if user read it and still skipped)
  const skippedTagPenalties = new Map<string, number>();
  recentSkipped.forEach((s) => {
    const penalty = s.dwellMs !== undefined && s.dwellMs > 4000 ? 2.2 : 1.5;
    s.tags.forEach((t) => {
      skippedTagPenalties.set(t, Math.max(skippedTagPenalties.get(t) || 0, penalty));
    });
  });

  // 3. Score candidates for the Direct Match bucket
  const scored = candidates.map((anime) => {
    let score = directBoost.get(anime.id) || 0;

    for (const tag of anime.tags) {
      if (likedTags.has(tag)) {
        score += TAG_WEIGHT * likedTags.get(tag)!;
      }
      if (skippedTagPenalties.has(tag)) {
        score -= skippedTagPenalties.get(tag)!;
      }
    }

    for (const g of anime.genres) {
      if (recentGenres.has(g)) score += GENRE_WEIGHT;
    }

    return { anime, score };
  });

  const used = new Set<number>();
  const pick = (list: Anime[], count: number, bucket: Bucket): QueuedAnime[] => {
    const out: QueuedAnime[] = [];
    for (const item of list) {
      if (out.length >= count) break;
      if (used.has(item.id)) continue;
      used.add(item.id);
      out.push({ anime: item, bucket });
    }
    return out;
  };

  const split = getAdaptiveSplit(batchSize);

  // Bucket A: Direct Matches
  const directSorted = [...scored]
    .sort((a, b) => b.score - a.score)
    .map((x) => x.anime);
  const direct = pick(directSorted, split.direct, 'direct');

  // Bucket B: Cross-Genre Popular (outside recent genres)
  const crossGenre = [...candidates]
    .filter((a) => !a.genres.some((g) => recentGenres.has(g)))
    .sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
  const popular = pick(crossGenre, split.popular, 'popular');

  // Bucket C: Wildcards (score >= 7.0, shuffled)
  const wildcardsPool = [...candidates]
    .filter((a) => a.score >= 7.0)
    .sort(() => Math.random() - 0.5);
  const wildcards = pick(wildcardsPool, split.wildcard, 'wildcard');

  // Combine & top up if any bucket ran short
  const combined: QueuedAnime[] = [...direct, ...popular, ...wildcards];
  if (combined.length < batchSize) {
    combined.push(...pick(directSorted, batchSize - combined.length, 'direct'));
  }

  return combined;
}

export function buildNextBatch(
  pool: Anime[],
  watchedIds: Set<number>,
  skippedIds: Set<number>,
  recentSwipes: SwipeSignal[],
  batchSize = 10,
  hideSequels = true
): Anime[] {
  return buildNextBatchWithBuckets(
    pool,
    watchedIds,
    skippedIds,
    recentSwipes,
    batchSize,
    hideSequels
  ).map((x) => x.anime);
}
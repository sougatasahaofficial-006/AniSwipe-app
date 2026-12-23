import type { Anime } from '../types';

const ALLOWED_RELATIONS = new Set(['SEQUEL', 'PREQUEL', 'PARENT', 'SIDE_STORY']);

const MEDIA_FIELDS = `
  id
  title { english romaji }
  coverImage { extraLarge }
  genres
  tags { name }
  averageScore
  popularity
  episodes
  seasonYear
  description(asHtml:false)
  studios(isMain:true) { nodes { name } }
  trailer { id site }
  relations {
    edges {
      relationType(version: 2)
      node { id type format }
    }
  }
  recommendations(sort: RATING_DESC, perPage: 10) {
    edges {
      node {
        rating
        mediaRecommendation { id type }
      }
    }
  }
`;

const Q = `query($page:Int,$search:String,$genre:String,$sort:[MediaSort]){
  Page(page:$page,perPage:30){
    media(type:ANIME,isAdult:false,search:$search,genre:$genre,sort:$sort){
      ${MEDIA_FIELDS}
    }
  }
}`;

const Q_BY_IDS = `query($ids:[Int]){
  Page(page:1,perPage:10){
    media(id_in:$ids,type:ANIME,isAdult:false,sort:POPULARITY_DESC){
      ${MEDIA_FIELDS}
    }
  }
}`;

function mapMedia(m: any): Anime {
  return {
    id: m.id,
    title: m.title.english || m.title.romaji,
    cover: m.coverImage.extraLarge,
    genres: m.genres,
    tags: m.tags.slice(0, 8).map((t: any) => t.name),
    score: (m.averageScore || 0) / 10,
    popularity: m.popularity || 0,
    episodes: m.episodes,
    year: m.seasonYear,
    studio: m.studios.nodes[0]?.name || 'Unknown studio',
    synopsis: (m.description || 'No synopsis yet.').replace(/<[^>]+>/g, ''),
    trailer: m.trailer?.site === 'youtube' ? `https://youtu.be/${m.trailer.id}` : undefined,
    relations: (m.relations?.edges || [])
      .filter((e: any) => e?.node?.type === 'ANIME' && ALLOWED_RELATIONS.has(e.relationType))
      .map((e: any) => ({
        relationType: e.relationType,
        id: e.node.id,
      })),
    recommendations: (m.recommendations?.edges || [])
      .filter((e: any) => e?.node?.mediaRecommendation?.type === 'ANIME')
      .map((e: any) => ({
        id: e.node.mediaRecommendation.id,
        rating: e.node.rating ?? 0,
      })),
  };
}

async function queryAniList(query: string, variables: Record<string, unknown>, signal?: AbortSignal): Promise<Anime[]> {
  const res = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });

  if (res.status === 429) throw new Error('Too many requests. Wait a minute, then retry.');
  if (!res.ok) throw new Error('AniList did not respond. Please retry.');

  const json = await res.json();
  return (json.data?.Page?.media || []).map(mapMedia);
}

export async function fetchAnime(
  v: { page?: number; search?: string; genre?: string; sort?: string },
  signal?: AbortSignal
): Promise<Anime[]> {
  return queryAniList(Q, { page: 1, sort: 'POPULARITY_DESC', ...v }, signal);
}

export async function fetchAnimeByIds(ids: number[], signal?: AbortSignal): Promise<Anime[]> {
  const unique = [...new Set(ids)].slice(0, 10);
  if (!unique.length) return [];
  return queryAniList(Q_BY_IDS, { ids: unique }, signal);
}
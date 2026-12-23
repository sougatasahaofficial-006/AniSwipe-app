export interface AnimeRelation {
  relationType: 'SEQUEL' | 'PREQUEL' | 'PARENT' | 'SIDE_STORY' | string;
  id: number;
}

export interface AnimeRecommendation {
  id: number;
  rating: number;
}

export interface Anime {
  id: number;
  title: string;
  cover: string;
  genres: string[];
  tags: string[];
  score: number;
  episodes: number | null;
  year: number | null;
  studio: string;
  synopsis: string;
  trailer?: string;
  popularity?: number;
  relations?: AnimeRelation[];
  recommendations?: AnimeRecommendation[];
}

export type Status = 'Completed' | 'Watching' | 'Plan to Watch' | 'Dropped';
export const STATUSES: Status[] = ['Completed', 'Watching', 'Plan to Watch', 'Dropped'];

export interface Entry {
  anime: Anime;
  status: Status;
  progress: number;
  rating: number;
}

export type Affinity = Record<string, number>;
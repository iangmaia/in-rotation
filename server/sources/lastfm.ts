import type { ListenItem, NowPlaying } from '../../shared/types.ts';
import { getJson } from './http.ts';
import { arr, obj, opt, str } from './json.ts';
import type { Source, SourceContext } from './types.ts';

export interface LastfmTrack { artist: string; album: string; name: string; image: string | null; url: string; playedAt: string | null; nowPlaying: boolean }

const PLACEHOLDER = '2a96cbd8b46e442fc41c2b86b821562f';
const SESSION_GAP_MS = 45 * 60 * 1000;
const RECENT_LIMIT = 200;

function largestImage(images: unknown): string | null {
  const list = arr(images).map(obj);
  const best = list.find(image => image.size === 'extralarge') ?? list[list.length - 1];
  const url = opt(best?.['#text']);
  return url && !url.includes(PLACEHOLDER) ? url : null;
}

/** Tracks from user.getrecenttracks, newest first, as Last.fm returns them. */
export function parseRecentTracks(json: unknown): LastfmTrack[] {
  const raw = obj(obj(json).recenttracks).track;
  return (Array.isArray(raw) ? raw : raw ? [raw] : []).map(obj).map(track => {
    const nowPlaying = str(obj(track['@attr']).nowplaying) === 'true';
    const uts = Number(str(obj(track.date).uts));
    return {
      artist: str(obj(track.artist)['#text']) || str(obj(track.artist).name),
      album: str(obj(track.album)['#text']),
      name: str(track.name),
      image: largestImage(track.image),
      url: str(track.url),
      playedAt: !nowPlaying && uts > 0 ? new Date(uts * 1000).toISOString() : null,
      nowPlaying,
    };
  });
}

function lastfmPath(value: string): string {
  return encodeURIComponent(value).replace(/%20/g, '+');
}

/** Runs of plays from one album, at most 45 minutes apart, with at least `minTracks` plays. */
export function groupListens(tracks: LastfmTrack[], minTracks: number): ListenItem[] {
  const plays = tracks.filter(track => track.playedAt && track.album && !track.nowPlaying).sort((a, b) => a.playedAt!.localeCompare(b.playedAt!));
  const sessions: LastfmTrack[][] = [];
  for (const play of plays) {
    const current = sessions[sessions.length - 1];
    const last = current?.[current.length - 1];
    const same = last && last.artist.toLowerCase() === play.artist.toLowerCase() && last.album.toLowerCase() === play.album.toLowerCase()
      && Date.parse(play.playedAt!) - Date.parse(last.playedAt!) <= SESSION_GAP_MS;
    if (same) current.push(play); else sessions.push([play]);
  }
  return sessions.filter(session => session.length >= minTracks).map(session => {
    const first = session[0];
    const startedAt = first.playedAt!;
    return {
      id: `lastfm:${first.artist}|${first.album}|${startedAt}`.toLowerCase(), source: 'lastfm', kind: 'listen',
      at: session[session.length - 1].playedAt!, url: `https://www.last.fm/music/${lastfmPath(first.artist)}/${lastfmPath(first.album)}`,
      artist: first.artist, album: first.album, image: session.find(track => track.image)?.image ?? null, tracks: session.length, startedAt,
    };
  });
}

export function nowPlayingFrom(tracks: LastfmTrack[]): NowPlaying | null {
  const track = tracks.find(candidate => candidate.nowPlaying);
  return track ? { artist: track.artist, track: track.name, album: track.album, image: track.image, url: track.url } : null;
}

export async function fetchRecentTracks(ctx: SourceContext, limit: number): Promise<LastfmTrack[]> {
  const user = encodeURIComponent(ctx.config.lastfm.user ?? '');
  const key = encodeURIComponent(ctx.env.LASTFM_API_KEY ?? '');
  return parseRecentTracks(await getJson<unknown>(ctx.fetch, `https://ws.audioscrobbler.com/2.0/?method=user.getrecenttracks&user=${user}&api_key=${key}&format=json&limit=${limit}`));
}

export const lastfmSource: Source = {
  id: 'lastfm',
  intervalMinutes: 30,
  enabled: ctx => Boolean(ctx.config.lastfm.user && ctx.env.LASTFM_API_KEY),
  async run(ctx) {
    const tracks = await fetchRecentTracks(ctx, RECENT_LIMIT);
    let sessions = groupListens(tracks, ctx.config.lastfm.minTracks);
    // A full window may have cut off the start of its oldest session; that one gets a stable id on a later run.
    const played = tracks.filter(track => track.playedAt);
    if (tracks.length >= RECENT_LIMIT && played.length) {
      const oldest = played.reduce((min, track) => track.playedAt! < min ? track.playedAt! : min, played[0].playedAt!);
      sessions = sessions.filter(session => session.startedAt !== oldest);
    }
    return { items: sessions, errors: [] };
  },
};

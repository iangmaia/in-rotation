import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { groupListens, lastfmSource, nowPlayingFrom, parseRecentTracks, type LastfmTrack } from '../server/sources/lastfm.ts';
import { context, fakeFetch } from './support.ts';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/lastfm-recent-tracks.json', import.meta.url), 'utf8'));

function play(album: string, minute: number, artist = 'Nala Sinephro'): LastfmTrack {
  return { artist, album, name: `Track ${minute}`, image: `https://img/${album}.jpg`, url: 'https://www.last.fm/music/x/_/y', playedAt: new Date(Date.UTC(2026, 10, 30, 9, minute)).toISOString(), nowPlaying: false };
}

test('parseRecentTracks reads tracks, now playing and images', () => {
  const tracks = parseRecentTracks(fixture);
  assert.equal(tracks.length, 4);
  assert.deepEqual(tracks[0], { artist: 'Alice Coltrane', album: 'Journey in Satchidananda', name: 'Blue Nile', image: 'https://lastfm.freetls.fastly.net/i/u/300x300/journey.jpg', url: 'https://www.last.fm/music/Alice+Coltrane/_/Blue+Nile', playedAt: null, nowPlaying: true });
  assert.equal(tracks[1].playedAt, new Date(1764496800 * 1000).toISOString());
  assert.equal(tracks[1].image, null, 'the placeholder star is no image');
  assert.equal(tracks[2].image, null, 'an empty image is no image');
});

test('parseRecentTracks accepts a single track object', () => {
  const single = { recenttracks: { track: fixture.recenttracks.track[1] } };
  assert.equal(parseRecentTracks(single).length, 1);
  assert.deepEqual(parseRecentTracks({}), []);
});

test('groupListens makes one session per album played through', () => {
  const tracks = [play('Endlessness', 0), play('Endlessness', 6), play('Endlessness', 12), play('Endlessness', 18), play('Endlessness', 24), play('Space 1.8', 30), play('Space 1.8', 36)];
  const sessions = groupListens(tracks.reverse(), 3);
  assert.equal(sessions.length, 1);
  const [session] = sessions;
  assert.equal(session.tracks, 5);
  assert.equal(session.startedAt, '2026-11-30T09:00:00.000Z');
  assert.equal(session.at, '2026-11-30T09:24:00.000Z');
  assert.equal(session.album, 'Endlessness');
  assert.equal(session.image, 'https://img/Endlessness.jpg');
  assert.equal(session.id, 'lastfm:nala sinephro|endlessness|2026-11-30t09:00:00.000z');
  assert.equal(session.url, 'https://www.last.fm/music/Nala+Sinephro/Endlessness');
  assert.equal(session.kind, 'listen');
  assert.equal(session.source, 'lastfm');
});

test('a long gap splits a session', () => {
  const tracks = [play('Endlessness', 0), play('Endlessness', 5), play('Endlessness', 10), play('Endlessness', 56), play('Endlessness', 59)];
  assert.deepEqual(groupListens(tracks, 3).map(session => session.tracks), [3]);
});

test('tracks without an album and now playing are ignored', () => {
  const nowPlaying = { ...play('Endlessness', 20), playedAt: null, nowPlaying: true };
  const tracks = [play('', 0), play('', 3), play('', 6), play('Endlessness', 10), play('Endlessness', 14), nowPlaying];
  assert.deepEqual(groupListens(tracks, 3), []);
  assert.deepEqual(groupListens(tracks, 2).map(session => session.tracks), [2]);
});

test('nowPlayingFrom returns the track playing now', () => {
  assert.deepEqual(nowPlayingFrom(parseRecentTracks(fixture)), { artist: 'Alice Coltrane', track: 'Blue Nile', album: 'Journey in Satchidananda', image: 'https://lastfm.freetls.fastly.net/i/u/300x300/journey.jpg', url: 'https://www.last.fm/music/Alice+Coltrane/_/Blue+Nile' });
  assert.equal(nowPlayingFrom(parseRecentTracks(fixture).slice(1)), null);
});

test('lastfmSource asks for 200 recent tracks and drops a session cut off by the window', async () => {
  const tracks = Array.from({ length: 200 }, (_, index) => ({
    artist: { '#text': 'Nala Sinephro' }, album: { '#text': index < 100 ? 'Endlessness' : 'Space 1.8' }, name: `T${index}`, url: 'https://www.last.fm/x',
    image: [], date: { uts: String(1764496800 - index * 60) },
  }));
  const { fetch, calls } = fakeFetch({ 'ws.audioscrobbler.com': { recenttracks: { track: tracks } } });
  const result = await lastfmSource.run(context({ lastfm: { user: 'iangmaia' } }, fetch, { LASTFM_API_KEY: 'k' }));
  assert.equal(calls[0].url, 'https://ws.audioscrobbler.com/2.0/?method=user.getrecenttracks&user=iangmaia&api_key=k&format=json&limit=200');
  assert.deepEqual(result.items.map(item => (item as { album: string }).album), ['Endlessness']);
});

test('lastfm needs a user and a key', () => {
  const { fetch } = fakeFetch({});
  assert.equal(lastfmSource.enabled(context({ lastfm: { user: 'iangmaia' } }, fetch)), false);
  assert.equal(lastfmSource.enabled(context({ lastfm: { user: 'iangmaia' } }, fetch, { LASTFM_API_KEY: 'k' })), true);
});

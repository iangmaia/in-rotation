import { useEffect, useState } from 'react';
import type { NowPlaying as Track } from '../../shared/types.ts';
import { getNowPlaying } from '../api.ts';
import { Cover } from './Cover.tsx';
import { External } from './External.tsx';

/** What the owner is playing on Last.fm right now, checked every minute while the tab is visible. */
export function NowPlaying() {
  const [track, setTrack] = useState<Track | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => { if (document.visibilityState === 'visible') getNowPlaying().then(result => { if (alive) setTrack(result.nowPlaying); }, () => {}); };
    load();
    const timer = setInterval(load, 60_000);
    document.addEventListener('visibilitychange', load);
    return () => { alive = false; clearInterval(timer); document.removeEventListener('visibilitychange', load); };
  }, []);
  if (!track) return null;
  return (
    <section className="now-playing" aria-label="Now playing">
      <Cover image={track.image} title={track.album || track.track} size={64} />
      <div>
        <p className="label">Now playing</p>
        <p className="np-track"><External href={track.url}>{track.track}</External></p>
        <p className="np-album">{[track.album, track.artist].filter(Boolean).join(' — ')}</p>
      </div>
    </section>
  );
}

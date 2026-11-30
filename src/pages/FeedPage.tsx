import { useCallback, useEffect, useState } from 'react';
import { config } from 'virtual:feed-config';
import type { FeedItem, ItemKind } from '../../shared/types.ts';
import { getFeed } from '../api.ts';
import { FeedEntry } from '../components/FeedEntry.tsx';
import { Link } from '../components/Link.tsx';
import { NowPlaying } from '../components/NowPlaying.tsx';

const FILTERS: { label: string; kinds: ItemKind[] | null }[] = [
  { label: 'All', kinds: null },
  { label: 'Posts', kinds: ['post'] },
  { label: 'Releases', kinds: ['release'] },
  { label: 'Listening', kinds: ['listen'] },
  { label: 'Wishlist', kinds: ['wish', 'collected'] },
];

export function FeedPage({ navigate }: { navigate(path: string): void }) {
  const [filter, setFilter] = useState(0);
  const [items, setItems] = useState<FeedItem[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error' | 'more'>('loading');
  const now = new Date();

  const load = useCallback(async (index: number, before: string | null) => {
    setState(before ? 'more' : 'loading');
    try {
      const page = await getFeed(FILTERS[index].kinds, before);
      setItems(current => before ? [...current, ...page.items] : page.items);
      setNext(page.next);
      setState('ready');
    } catch {
      setState('error');
    }
  }, []);

  useEffect(() => { void load(filter, null); }, [filter, load]);
  useEffect(() => { document.title = config.site.title; }, []);

  return (
    <div className="feed">
      <h1 className="sr-only">{config.site.title}</h1>
      <p className="tagline">{config.site.tagline}</p>
      <NowPlaying />
      <div className="filters" role="group" aria-label="Show">
        {FILTERS.map((option, index) => (
          <button key={option.label} type="button" className="filter" aria-pressed={filter === index} onClick={() => setFilter(index)}>{option.label}</button>
        ))}
      </div>
      {state === 'loading' && <p className="loading" role="status">Loading…</p>}
      {state === 'error' && (
        <div className="failure" role="alert">
          <span>Couldn't load the feed.</span>
          <button type="button" className="action" onClick={() => void load(filter, null)}>Try again</button>
        </div>
      )}
      {state !== 'loading' && state !== 'error' && items.length === 0 && (
        <div className="empty">
          <p className="empty-title">Nothing here yet.</p>
          {filter === 0 && <p><Link to="/make-your-own" navigate={navigate}>Add your sources to fill it.</Link></p>}
        </div>
      )}
      {items.length > 0 && <div className="entries">{items.map(item => <FeedEntry key={item.id} item={item} now={now} />)}</div>}
      {next && state !== 'loading' && (
        <div className="more">
          <button type="button" className="secondary" disabled={state === 'more'} onClick={() => void load(filter, next)}>{state === 'more' ? 'Loading…' : 'Show more'}</button>
        </div>
      )}
    </div>
  );
}

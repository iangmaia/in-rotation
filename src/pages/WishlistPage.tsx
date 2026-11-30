import { useEffect, useState } from 'react';
import { config } from 'virtual:feed-config';
import type { WishItem } from '../../shared/types.ts';
import { getWishlist } from '../api.ts';
import { Cover } from '../components/Cover.tsx';
import { External } from '../components/External.tsx';
import { Link } from '../components/Link.tsx';
import { shortDate, sourceLabel } from '../format.ts';

const FILTERS = [
  { label: 'All', match: (_item: WishItem) => true },
  { label: 'Bandcamp', match: (item: WishItem) => item.source === 'bandcamp-fan' },
  { label: 'Discogs', match: (item: WishItem) => item.source === 'discogs' },
];

export function WishlistPage({ navigate }: { navigate(path: string): void }) {
  const [items, setItems] = useState<WishItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState(0);
  const now = new Date();
  useEffect(() => { document.title = `Wishlist · ${config.site.title}`; getWishlist().then(result => setItems(result.items), () => setFailed(true)); }, []);
  const shown = (items ?? []).filter(FILTERS[filter].match);
  return (
    <div className="wishlist">
      <div className="page-heading">
        <h1>Wishlist</h1>
        {items && <p className="muted">{shown.length} {shown.length === 1 ? 'record' : 'records'}</p>}
      </div>
      <div className="filters" role="group" aria-label="Show">
        {FILTERS.map((option, index) => <button key={option.label} type="button" className="filter" aria-pressed={filter === index} onClick={() => setFilter(index)}>{option.label}</button>)}
      </div>
      {!items && !failed && <p className="loading" role="status">Loading…</p>}
      {failed && <div className="failure" role="alert">Couldn't load the wishlist.</div>}
      {items && shown.length === 0 && (
        <div className="empty">
          <p className="empty-title">Nothing here yet.</p>
          {filter === 0 && <p><Link to="/make-your-own" navigate={navigate}>Add Bandcamp or Discogs to fill it.</Link></p>}
        </div>
      )}
      {shown.length > 0 && (
        <ul className="record-grid">
          {shown.map(item => (
            <li key={item.id}>
              <External href={item.url} className="record-card" label={`${item.title} by ${item.artist}`}>
                <Cover image={item.image} title={item.title} />
              </External>
              <p className="record-artist">{item.artist}</p>
              <p className="card-title">{item.title}</p>
              <p className="note">{sourceLabel(item.source)} · {shortDate(item.at, now)}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

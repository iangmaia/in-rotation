import type { FeedItem, ListenItem, PostItem, ReleaseItem, WishItem } from '../../shared/types.ts';
import { shortDate, sourceLabel, timeAgo } from '../format.ts';
import { Cover } from './Cover.tsx';
import { External } from './External.tsx';

function Meta({ item, now }: { item: FeedItem; now: Date }) {
  return (
    <p className="entry-meta">
      <External href={item.url} className="entry-source">{sourceLabel(item.source)}</External>
      <span aria-hidden="true"> · </span>
      <time dateTime={item.at}>{timeAgo(item.at, now)}</time>
    </p>
  );
}

function Post({ item, now }: { item: PostItem; now: Date }) {
  const media = item.media.slice(0, 4);
  return (
    <article className="entry entry-post">
      <Meta item={item} now={now} />
      <p className="post-author">
        {item.author.avatar && <img className="avatar" src={item.author.avatar} alt="" loading="lazy" referrerPolicy="no-referrer" />}
        <span className="post-name">{item.author.name}</span>
        {item.author.handle !== item.author.name && <span className="muted"> {item.author.handle}</span>}
      </p>
      {item.text && <p className="post-text">{item.text}</p>}
      {media.length > 0 && (
        <div className={`post-media${media.length === 1 ? ' single' : ''}`}>
          {media.map(entry => <img key={entry.url} src={entry.url} alt={entry.alt} loading="lazy" referrerPolicy="no-referrer" />)}
        </div>
      )}
      {item.link && (
        <External href={item.link.url} className="link-card">
          {item.link.image && <img src={item.link.image} alt="" loading="lazy" referrerPolicy="no-referrer" />}
          <span>{item.link.title}</span>
        </External>
      )}
    </article>
  );
}

function Release({ item, now }: { item: ReleaseItem; now: Date }) {
  const upcoming = item.releaseDate && item.releaseDate > now.toISOString();
  return (
    <article className="entry entry-release entry-record">
      <Meta item={item} now={now} />
      <div className="record">
        <Cover image={item.image} title={item.title} size={96} />
        <div>
          <p className="label">{upcoming ? `Out ${shortDate(item.releaseDate!, now, 'UTC')}` : 'New release'}</p>
          <p className="record-title">{item.title}</p>
          <p className="record-artist">{item.artist}</p>
        </div>
      </div>
    </article>
  );
}

function Listen({ item, now }: { item: ListenItem; now: Date }) {
  return (
    <article className="entry entry-listen entry-record">
      <Meta item={item} now={now} />
      <div className="record">
        <Cover image={item.image} title={item.album} size={72} />
        <div>
          <p className="label">Listened to</p>
          <p className="record-title">{item.album}</p>
          <p className="record-artist">{item.artist}</p>
          <p className="note">{item.tracks} tracks</p>
        </div>
      </div>
    </article>
  );
}

function Wish({ item, now }: { item: WishItem; now: Date }) {
  return (
    <article className={`entry entry-${item.kind} entry-record`}>
      <Meta item={item} now={now} />
      <div className="record">
        <Cover image={item.image} title={item.title} size={72} />
        <div>
          <p className="label">{item.kind === 'wish' ? 'Added to wishlist' : 'Bought'}</p>
          <p className="record-title">{item.title}</p>
          <p className="record-artist">{item.artist}</p>
        </div>
      </div>
    </article>
  );
}

export function FeedEntry({ item, now }: { item: FeedItem; now: Date }) {
  switch (item.kind) {
    case 'post': return <Post item={item} now={now} />;
    case 'release': return <Release item={item} now={now} />;
    case 'listen': return <Listen item={item} now={now} />;
    case 'wish': case 'collected': return <Wish item={item} now={now} />;
    default: return null;
  }
}

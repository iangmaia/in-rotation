import type { LinkCard, Media, PostItem } from '../../shared/types.ts';
import { describeFailure, getJson, mapLimit } from './http.ts';
import { arr, iso, obj, opt, str, type Json } from './json.ts';
import { isMuted } from './text.ts';
import type { Source } from './types.ts';

function embedParts(embed: Json): { media: Media[]; link: LinkCard | null } {
  switch (str(embed.$type)) {
    case 'app.bsky.embed.images#view':
      return { media: arr(embed.images).map(obj).filter(image => opt(image.fullsize)).map(image => ({ url: str(image.fullsize), alt: str(image.alt) })), link: null };
    case 'app.bsky.embed.video#view':
      return { media: opt(embed.thumbnail) ? [{ url: str(embed.thumbnail), alt: str(embed.alt) }] : [], link: null };
    case 'app.bsky.embed.external#view': {
      const external = obj(embed.external);
      return { media: [], link: opt(external.uri) ? { url: str(external.uri), title: str(external.title) || str(external.uri), image: opt(external.thumb) } : null };
    }
    case 'app.bsky.embed.recordWithMedia#view':
      return embedParts(obj(embed.media));
    default:
      return { media: [], link: null };
  }
}

/** One entry of getAuthorFeed as a post. Reposts and replies return null. */
export function mapBlueskyPost(view: unknown): PostItem | null {
  const entry = obj(view);
  if (entry.reason) return null;
  const post = obj(entry.post);
  const record = obj(post.record);
  const author = obj(post.author);
  const uri = str(post.uri);
  const handle = str(author.handle);
  const at = iso(record.createdAt) ?? iso(post.indexedAt);
  if (!uri || !handle || !at || record.reply) return null;
  const { media, link } = embedParts(obj(post.embed));
  return {
    id: `bluesky:${uri}`, source: 'bluesky', kind: 'post', at,
    url: `https://bsky.app/profile/${handle}/post/${uri.split('/').pop()}`,
    author: { name: str(author.displayName) || handle, handle, avatar: opt(author.avatar) },
    text: str(record.text), media, link,
  };
}

export const blueskySource: Source = {
  id: 'bluesky',
  intervalMinutes: 30,
  enabled: ctx => ctx.config.bluesky.length > 0,
  async run(ctx) {
    const handles = ctx.config.bluesky.map(handle => handle.trim().replace(/^@/, ''));
    const results = await mapLimit(handles, 4, handle => getJson<unknown>(ctx.fetch,
      `https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(handle)}&limit=30&filter=posts_no_replies`));
    const items: PostItem[] = [];
    const errors: string[] = [];
    results.forEach((result, index) => {
      if (result.status === 'rejected') { errors.push(describeFailure(handles[index], result.reason)); return; }
      for (const entry of arr(obj(result.value).feed)) {
        const post = mapBlueskyPost(entry);
        if (post && !isMuted(`${post.text} ${post.link?.title ?? ''}`, ctx.config.mute)) items.push(post);
      }
    });
    return { items, errors };
  },
};

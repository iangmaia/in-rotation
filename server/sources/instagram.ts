import type { PostItem } from '../../shared/types.ts';
import { describeFailure, getJson, mapLimit } from './http.ts';
import { arr, iso, obj, opt, str } from './json.ts';
import { isMuted } from './text.ts';
import type { Source } from './types.ts';

const FIELDS = 'username,name,profile_picture_url,media.limit(12){id,caption,media_type,media_url,thumbnail_url,permalink,timestamp}';

export function mapInstagramMedia(media: unknown, account: { username: string; name: string; avatar: string | null }): PostItem {
  const m = obj(media);
  const image = str(m.media_type) === 'VIDEO' ? opt(m.thumbnail_url) : opt(m.media_url);
  return {
    id: `instagram:${str(m.id)}`, source: 'instagram', kind: 'post', at: iso(m.timestamp) ?? new Date(0).toISOString(), url: str(m.permalink),
    author: { name: account.name || account.username, handle: account.username, avatar: account.avatar },
    text: str(m.caption), media: image ? [{ url: image, alt: '' }] : [], link: null,
  };
}

/** Public posts of business and creator accounts, through the owner's own Meta app (Business Discovery). */
export const instagramSource: Source = {
  id: 'instagram',
  intervalMinutes: 60,
  enabled: ctx => Boolean(ctx.env.INSTAGRAM_ACCESS_TOKEN && ctx.env.INSTAGRAM_USER_ID && ctx.config.instagram.length),
  async run(ctx) {
    const version = ctx.env.INSTAGRAM_GRAPH_VERSION || 'v24.0';
    const usernames = ctx.config.instagram.map(name => name.trim().replace(/^@/, ''));
    const results = await mapLimit(usernames, 3, username => getJson<unknown>(ctx.fetch,
      `https://graph.facebook.com/${version}/${encodeURIComponent(ctx.env.INSTAGRAM_USER_ID!)}?fields=${encodeURIComponent(`business_discovery.username(${username}){${FIELDS}}`)}&access_token=${encodeURIComponent(ctx.env.INSTAGRAM_ACCESS_TOKEN!)}`));
    const items: PostItem[] = [];
    const errors: string[] = [];
    results.forEach((result, index) => {
      if (result.status === 'rejected') { errors.push(describeFailure(usernames[index], result.reason)); return; }
      const discovery = obj(obj(result.value).business_discovery);
      const account = { username: str(discovery.username) || usernames[index], name: str(discovery.name), avatar: opt(discovery.profile_picture_url) };
      for (const media of arr(obj(discovery.media).data)) {
        const post = mapInstagramMedia(media, account);
        if (post.url && !isMuted(post.text, ctx.config.mute)) items.push(post);
      }
    });
    return { items, errors };
  },
};

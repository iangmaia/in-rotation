import type { PostItem } from '../../shared/types.ts';
import { describeFailure, getJson, mapLimit } from './http.ts';
import { arr, iso, obj, opt, str } from './json.ts';
import { htmlToText, isMuted } from './text.ts';
import type { Source } from './types.ts';

export function parseMastodonAccount(value: string): { user: string; instance: string } | null {
  const match = /^@?([\w.-]+)@([\w-]+(?:\.[\w-]+)+)$/.exec(value.trim());
  return match ? { user: match[1], instance: match[2].toLowerCase() } : null;
}

/** A status from the Mastodon API as a post. */
export function mapMastodonStatus(status: unknown): PostItem {
  const s = obj(status);
  const account = obj(s.account);
  const acct = str(account.acct);
  let host = '';
  try { host = new URL(str(account.url)).host; } catch { /* keep the bare acct */ }
  const handle = acct.includes('@') || !host ? `@${acct}` : `@${acct}@${host}`;
  const url = str(s.url);
  const card = obj(s.card);
  return {
    id: `mastodon:${url}`, source: 'mastodon', kind: 'post', at: iso(s.created_at) ?? new Date(0).toISOString(), url,
    author: { name: str(account.display_name).trim() || handle, handle, avatar: opt(account.avatar) },
    text: htmlToText(str(s.content)),
    media: arr(s.media_attachments).map(obj).filter(media => opt(media.preview_url)).map(media => ({ url: str(media.preview_url), alt: str(media.description) })),
    link: opt(card.url) ? { url: str(card.url), title: str(card.title) || str(card.url), image: opt(card.image) } : null,
  };
}

export const mastodonSource: Source = {
  id: 'mastodon',
  intervalMinutes: 30,
  enabled: ctx => ctx.config.mastodon.length > 0,
  async run(ctx) {
    const items: PostItem[] = [];
    const errors: string[] = [];
    const accounts = ctx.config.mastodon.map(value => ({ value, parsed: parseMastodonAccount(value) }));
    for (const account of accounts) if (!account.parsed) errors.push(`${account.value}: not an account like @name@server`);
    const valid = accounts.filter(account => account.parsed);
    const results = await mapLimit(valid, 4, async ({ parsed }) => {
      const { user, instance } = parsed!;
      const lookup = obj(await getJson<unknown>(ctx.fetch, `https://${instance}/api/v1/accounts/lookup?acct=${encodeURIComponent(user)}`));
      return getJson<unknown>(ctx.fetch, `https://${instance}/api/v1/accounts/${encodeURIComponent(str(lookup.id))}/statuses?exclude_replies=true&exclude_reblogs=true&limit=30`);
    });
    results.forEach((result, index) => {
      if (result.status === 'rejected') { errors.push(describeFailure(valid[index].value, result.reason)); return; }
      for (const status of arr(result.value)) {
        const post = mapMastodonStatus(status);
        if (post.url && !isMuted(`${post.text} ${post.link?.title ?? ''}`, ctx.config.mute)) items.push(post);
      }
    });
    return { items, errors };
  },
};

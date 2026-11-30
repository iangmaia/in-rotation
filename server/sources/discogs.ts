import type { WishItem } from '../../shared/types.ts';
import { getJson } from './http.ts';
import { arr, iso, obj, opt, str } from './json.ts';
import type { Source } from './types.ts';

const PAGES = 3;

export function mapDiscogsWant(want: unknown): WishItem {
  const w = obj(want);
  const info = obj(w.basic_information);
  const id = str(info.id) || str(w.id);
  const cover = opt(info.cover_image) ?? opt(info.thumb);
  return {
    id: `discogs:want:${id}`, source: 'discogs', kind: 'wish', at: iso(w.date_added) ?? new Date(0).toISOString(), url: `https://www.discogs.com/release/${id}`,
    artist: [...new Set(arr(info.artists).map(artist => str(obj(artist).name).replace(/\s+\(\d+\)$/, '')).filter(Boolean))].join(', '),
    title: str(info.title),
    image: cover && !cover.includes('spacer.gif') ? cover : null,
  };
}

/** The newest 300 records of a public wantlist (or a private one with DISCOGS_TOKEN). */
export const discogsSource: Source = {
  id: 'discogs',
  intervalMinutes: 360,
  enabled: ctx => Boolean(ctx.config.discogs),
  async run(ctx) {
    const headers: Record<string, string> = ctx.env.DISCOGS_TOKEN ? { authorization: `Discogs token=${ctx.env.DISCOGS_TOKEN}` } : {};
    const items: WishItem[] = [];
    for (let page = 1; page <= PAGES; page++) {
      const data = obj(await getJson<unknown>(ctx.fetch, `https://api.discogs.com/users/${encodeURIComponent(ctx.config.discogs!)}/wants?per_page=100&page=${page}&sort=added&sort_order=desc`, { headers }));
      items.push(...arr(data.wants).map(mapDiscogsWant));
      if (page >= Number(obj(data.pagination).pages ?? 1)) break;
    }
    return { items, replaceKinds: ['wish'], errors: [] };
  },
};

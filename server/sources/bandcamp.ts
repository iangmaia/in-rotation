import { parseDocument } from 'htmlparser2';
import { findAll, findOne, getAttributeValue, textContent } from 'domutils';
import type { Element } from 'domhandler';
import type { ReleaseItem, WishItem } from '../../shared/types.ts';
import { describeFailure, getJson, getText, mapLimit, SourceError } from './http.ts';
import { arr, iso, obj, opt, str } from './json.ts';
import type { Source, SourceContext } from './types.ts';

// Bandcamp has no API for fans. These are the public pages and the list
// endpoints the site itself uses, so they may change without notice.
type FanList = 'wishlist_items' | 'collection_items' | 'following_bands';

const HOUR = 3600_000;
const ARTISTS_PER_RUN = 30;
const RELEASES_PER_ARTIST = 4;
const ALBUM_PAGES_PER_RUN = 45;
const RECHECK_MS = 12 * HOUR;
const CHECKED_KEY = 'bandcamp-artists-checked';

function squash(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function fanBlob(html: string): Record<string, unknown> {
  const doc = parseDocument(html);
  const element = findOne(node => getAttributeValue(node, 'id') === 'pagedata', doc.children);
  try { return obj(JSON.parse((element && getAttributeValue(element, 'data-blob')) ?? '')); } catch { return {}; }
}

export function parseFanId(html: string): number {
  const id = Number(obj(fanBlob(html).fan_data).fan_id);
  if (Number.isInteger(id) && id > 0) return id;
  throw new SourceError('no fan id on the fan page');
}

/** How many items the fan page says the wishlist and collection hold. */
function fanCounts(html: string): number {
  const blob = fanBlob(html);
  return (Number(obj(blob.wishlist_data).item_count) || 0) + (Number(obj(blob.collection_data).item_count) || 0);
}

export async function fetchFanList(ctx: SourceContext, fanId: number, list: FanList, max: number): Promise<unknown[]> {
  const items: unknown[] = [];
  let token = list === 'following_bands' ? '9999999999:9999999999' : `${Math.floor(ctx.now.getTime() / 1000) + 86_400}::a::`;
  while (items.length < max) {
    const page = obj(await getJson<unknown>(ctx.fetch, `https://bandcamp.com/api/fancollection/1/${list}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fan_id: fanId, older_than_token: token, count: 100 }),
    }));
    const batch = arr(list === 'following_bands' ? page.followeers : page.items);
    items.push(...batch.slice(0, max - items.length));
    if (!page.more_available || !str(page.last_token) || !batch.length) break;
    token = str(page.last_token);
  }
  return items;
}

function artUrl(artId: unknown): string | null {
  const id = str(artId);
  return /^\d+$/.test(id) ? `https://f4.bcbits.com/img/a${id}_10.jpg` : null;
}

function fanItem(raw: unknown, kind: 'wish' | 'collected'): WishItem | null {
  const item = obj(raw);
  const url = str(item.item_url);
  const at = kind === 'collected' ? iso(item.purchased) ?? iso(item.added) : iso(item.added);
  if (!url || !at) return null;
  return { id: `bandcamp:${kind}:${url}`, source: 'bandcamp-fan', kind, at, url, artist: str(item.band_name), title: str(item.item_title), image: artUrl(item.item_art_id) };
}

async function fanPage(ctx: SourceContext, fan: string): Promise<string> {
  return getText(ctx.fetch, `https://bandcamp.com/${encodeURIComponent(fan)}`);
}

async function fanId(ctx: SourceContext, fan: string): Promise<number> {
  return parseFanId(await fanPage(ctx, fan));
}

export const bandcampFanSource: Source = {
  id: 'bandcamp-fan',
  intervalMinutes: 360,
  enabled: ctx => Boolean(ctx.config.bandcamp.fan),
  async run(ctx) {
    const page = await fanPage(ctx, ctx.config.bandcamp.fan!);
    const id = parseFanId(page);
    const [wishlist, collection] = await Promise.all([fetchFanList(ctx, id, 'wishlist_items', 200), fetchFanList(ctx, id, 'collection_items', 100)]);
    const items = [...wishlist.map(raw => fanItem(raw, 'wish')), ...collection.map(raw => fanItem(raw, 'collected'))].filter((item): item is WishItem => item !== null);
    // An empty answer for a fan whose page lists items means Bandcamp changed something;
    // replacing would wipe the stored wishlist, so fail and keep it.
    if (!items.length && fanCounts(page) > 0) throw new SourceError('Bandcamp returned no items for a fan who has some');
    return { items, replaceKinds: ['wish', 'collected'], errors: [] };
  },
};

export function normalizeBandcampArtist(value: string): string {
  const text = value.trim();
  if (!text.includes('.') && !text.includes('/')) return `https://${text.toLowerCase()}.bandcamp.com`;
  return new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`).origin;
}

export function followedArtists(json: unknown[]): string[] {
  return json.map(obj).map(band => {
    const hints = obj(band.url_hints);
    if (opt(hints.custom_domain)) return `https://${str(hints.custom_domain)}`;
    if (opt(hints.subdomain)) return `https://${str(hints.subdomain)}.bandcamp.com`;
    return null;
  }).filter((url): url is string => url !== null);
}

export function parseMusicGrid(html: string, base: string): { url: string; title: string; artist: string; image: string | null }[] {
  const doc = parseDocument(html);
  const siteName = findOne(node => node.name === 'meta' && getAttributeValue(node, 'property') === 'og:site_name', doc.children);
  const band = siteName ? squash(getAttributeValue(siteName, 'content') ?? '') : '';
  return findAll(node => node.name === 'li' && getAttributeValue(node, 'data-item-id') !== undefined, doc.children).flatMap((li: Element) => {
    const link = findOne(node => node.name === 'a' && getAttributeValue(node, 'href') !== undefined, li.children);
    if (!link) return [];
    const url = new URL(getAttributeValue(link, 'href')!, base);
    url.search = '';
    url.hash = '';
    const titleElement = findOne(node => node.name === 'p' && (getAttributeValue(node, 'class') ?? '').split(/\s+/).includes('title'), li.children);
    const override = titleElement && findOne(node => (getAttributeValue(node, 'class') ?? '').includes('artist-override'), titleElement.children);
    const overrideText = override ? squash(textContent(override)) : '';
    const fullTitle = titleElement ? squash(textContent(titleElement)) : '';
    const title = overrideText && fullTitle.endsWith(overrideText) ? squash(fullTitle.slice(0, -overrideText.length)) : fullTitle;
    const img = findOne(node => node.name === 'img', li.children);
    const src = img ? getAttributeValue(img, 'data-original') ?? getAttributeValue(img, 'src') ?? '' : '';
    const image = /^https:\/\//.test(src) && !src.endsWith('/0.gif') ? src : null;
    return [{ url: url.toString(), title, artist: overrideText || band, image }];
  });
}

export function parseAlbumPage(html: string): { url: string | null; title: string; artist: string; image: string | null; datePublished: string | null } | null {
  const doc = parseDocument(html);
  for (const script of findAll(node => node.name === 'script' && getAttributeValue(node, 'type') === 'application/ld+json', doc.children)) {
    try {
      const data = obj(JSON.parse(textContent(script)));
      if (!['MusicAlbum', 'MusicRecording'].includes(str(data['@type']))) continue;
      const image = Array.isArray(data.image) ? data.image[0] : data.image;
      return { url: opt(data['@id']), title: str(data.name), artist: str(obj(data.byArtist).name), image: opt(image), datePublished: iso(data.datePublished) };
    } catch { /* try the next block */ }
  }
  return null;
}

async function watchedArtists(ctx: SourceContext, errors: string[]): Promise<string[]> {
  const artists = ctx.config.bandcamp.artists.map(normalizeBandcampArtist);
  const fan = ctx.config.bandcamp.fan;
  if (ctx.config.bandcamp.followed && fan) {
    const key = `bandcamp-following:${fan}`;
    let following = await ctx.cache?.get<string[]>(key) ?? null;
    if (!following) {
      try {
        following = followedArtists(await fetchFanList(ctx, await fanId(ctx, fan), 'following_bands', 1000));
        await ctx.cache?.set(key, following, 24 * HOUR);
      } catch (error) {
        errors.push(describeFailure('artists you follow', error));
      }
    }
    artists.push(...following ?? []);
  }
  return [...new Set(artists)];
}

/** New releases from listed and followed artists, a slice of them per run. */
export const bandcampReleasesSource: Source = {
  id: 'bandcamp-releases',
  intervalMinutes: 60,
  enabled: ctx => ctx.config.bandcamp.artists.length > 0 || Boolean(ctx.config.bandcamp.followed && ctx.config.bandcamp.fan),
  async run(ctx) {
    const errors: string[] = [];
    const artists = await watchedArtists(ctx, errors);
    // When each artist was last checked, kept as one cache entry so picking costs one read, not one per artist.
    const checked = await ctx.cache?.get<Record<string, number>>(CHECKED_KEY) ?? {};
    const due = artists.filter(artist => !checked[artist] || ctx.now.getTime() - checked[artist] >= RECHECK_MS).slice(0, ARTISTS_PER_RUN);
    const finished = new Set<string>();
    let albumPages = ALBUM_PAGES_PER_RUN;
    const results = await mapLimit(due, 4, async artist => {
      const page = await getText(ctx.fetch, `${artist}/music`);
      let grid = parseMusicGrid(page, artist).slice(0, RELEASES_PER_ARTIST);
      const single = grid.length ? null : parseAlbumPage(page);
      if (single?.url) grid = [{ url: single.url, title: single.title, artist: single.artist, image: single.image }];
      const known = await ctx.knownIds?.(grid.map(entry => `bandcamp:release:${entry.url}`)) ?? new Set<string>();
      const releases: ReleaseItem[] = [];
      let complete = true;
      for (const entry of grid) {
        const id = `bandcamp:release:${entry.url}`;
        if (known.has(id)) continue;
        if (albumPages <= 0) { complete = false; continue; }
        albumPages--;
        try {
          const album = single ?? parseAlbumPage(await getText(ctx.fetch, entry.url));
          const releaseDate = album?.datePublished ?? null;
          releases.push({
            id, source: 'bandcamp-releases', kind: 'release', url: entry.url,
            at: releaseDate && releaseDate <= ctx.now.toISOString() ? releaseDate : ctx.now.toISOString(),
            artist: album?.artist || entry.artist, title: album?.title || entry.title, image: album?.image ?? entry.image, releaseDate,
          });
        } catch (error) {
          errors.push(describeFailure(entry.url, error));
        }
      }
      if (complete) finished.add(artist);
      return releases;
    });
    const items: ReleaseItem[] = [];
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') items.push(...result.value);
      else {
        errors.push(describeFailure(due[index], result.reason));
        finished.add(due[index]); // A failing page waits its turn like the others instead of taking a slot every run.
      }
    });
    const watched = new Set(artists);
    const next: Record<string, number> = {};
    for (const [artist, at] of Object.entries(checked)) if (watched.has(artist)) next[artist] = at;
    for (const artist of finished) next[artist] = ctx.now.getTime();
    await ctx.cache?.set(CHECKED_KEY, next, 30 * 24 * HOUR);
    return { items, errors };
  },
};

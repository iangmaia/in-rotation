import Anthropic from '@anthropic-ai/sdk';
import type { ConcertItem, PostItem } from '../../shared/types.ts';
import { zonedToUtc } from '../../shared/time.ts';
import { arr, obj, opt, str } from './json.ts';
import type { Source, SourceContext } from './types.ts';

const DEFAULT_MODEL = 'claude-opus-5-5';
const POSTS_TO_READ = 50;
const POSTS_PER_RUN = 10;
const CHECKED_FOR_MS = 120 * 24 * 3600_000;

const MONTHS = 'january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec'
  + '|janeiro|fevereiro|março|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|fev|abr|ago|dez';
const DATE_PATTERNS = [
  new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th|º)?\\s*(?:de\\s+)?(?:${MONTHS})\\b`, 'i'),
  new RegExp(`\\b(?:${MONTHS})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\b`, 'i'),
  /\b\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?\b/,
  /\b\d{4}-\d{2}-\d{2}\b/,
];
const SHOW_WORDS = /(?:^|[^\p{L}])(?:tours?|turnê|turne|live|ao vivo|shows?|gigs?|concerts?|concerto|tickets?|ingressos|bilhetes|festival|support|doors|abertura)(?=$|[^\p{L}])/iu;

/** A cheap first pass: a post that names a day and a show word might announce a concert. */
export function looksLikeShow(text: string): boolean {
  return SHOW_WORDS.test(text) && DATE_PATTERNS.some(pattern => pattern.test(text));
}

const nullable = (type: string) => ({ anyOf: [{ type }, { type: 'null' }] });
const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['shows'],
  properties: {
    shows: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['postId', 'artists', 'title', 'date', 'time', 'venue', 'city'],
        properties: {
          postId: { type: 'string' },
          artists: { type: 'array', items: { type: 'string' } },
          title: { type: 'string' },
          date: { type: 'string', description: 'YYYY-MM-DD' },
          time: { ...nullable('string'), description: 'Start time as HH:MM, 24-hour, or null' },
          venue: nullable('string'),
          city: nullable('string'),
        },
      },
    },
  },
};

const SYSTEM = 'You find concert announcements in posts from music accounts and return them as data.';

function instructions(posts: PostItem[]): string {
  const list = posts.map(post => ({ id: post.id, author: post.author.name, postedAt: post.at, text: post.text }));
  return [
    'For each post below, list the concerts or live shows it announces that have a specific day: who plays, the date (YYYY-MM-DD), the start time if the post gives one (HH:MM, 24-hour), the venue and the city.',
    'A date without a year is the first such date on or after the day the post was written.',
    'If a post announces a tour, list each dated show. Leave out shows without a specific day, shows before the post was written, record releases, and anything that is not a live performance.',
    'Use the post id as postId. Return an empty list when there are none.',
    '',
    JSON.stringify(list, null, 2),
  ].join('\n');
}

function toConcert(raw: unknown, posts: Map<string, PostItem>, ctx: SourceContext): ConcertItem | null {
  const show = obj(raw);
  const post = posts.get(str(show.postId));
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(show.date));
  if (!post || !date) return null;
  const time = /^(\d{2}):(\d{2})$/.exec(str(show.time));
  const [year, month, day] = [Number(date[1]), Number(date[2]), Number(date[3])];
  let startsAt: string;
  try {
    // A post rarely says the venue's zone; the owner's own time zone is the best guess.
    startsAt = time ? zonedToUtc({ year, month, day, hour: Number(time[1]), minute: Number(time[2]), second: 0 }, ctx.config.timezone).toISOString() : new Date(Date.UTC(year, month - 1, day)).toISOString();
  } catch {
    return null;
  }
  if (Number.isNaN(Date.parse(startsAt)) || Date.parse(startsAt) < ctx.now.getTime() - 24 * 3600_000) return null;
  const artists = arr(show.artists).map(str).map(name => name.trim()).filter(Boolean);
  return {
    id: `post-concerts:${post.id}:${date[0]}`, source: 'post-concerts', kind: 'concert', at: startsAt, startsAt, allDay: !time,
    url: post.url, title: opt(show.title) ?? (artists.join(', ') || 'Show'), artists, venue: opt(show.venue), city: opt(show.city), origin: 'From a post',
  };
}

/** Concert dates announced in followed posts, read by Claude. Each post is checked once. */
export const postConcertsSource: Source = {
  id: 'post-concerts',
  intervalMinutes: 60,
  enabled: ctx => Boolean(ctx.env.ANTHROPIC_API_KEY),
  async run(ctx) {
    const recent = await ctx.recentPosts?.(POSTS_TO_READ) ?? [];
    const candidates: PostItem[] = [];
    for (const post of recent) {
      if (candidates.length >= POSTS_PER_RUN) break;
      if (looksLikeShow(post.text) && !await ctx.cache?.get(`post-concerts:${post.id}`)) candidates.push(post);
    }
    if (!candidates.length) return { items: [], errors: [] };

    const client = new Anthropic({
      apiKey: ctx.env.ANTHROPIC_API_KEY,
      fetch: (input, init) => ctx.fetch(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, init),
      // One attempt that fits well inside the refresh budget; the next run is the retry.
      maxRetries: 0,
      timeout: 25_000,
    });
    // Fallbacks re-run a declined request on another model inside the same call.
    const response = await client.beta.messages.create({
      model: ctx.env.ANTHROPIC_MODEL || DEFAULT_MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      system: SYSTEM,
      messages: [{ role: 'user', content: instructions(candidates) }],
    });
    // The request completed, so these posts are settled whatever the answer was, but only once
    // their shows are stored: if saving fails they are read again next time.
    const afterSave = async () => { for (const post of candidates) await ctx.cache?.set(`post-concerts:${post.id}`, true, CHECKED_FOR_MS); };

    if (response.stop_reason === 'refusal') return { items: [], errors: ['Claude declined to read these posts'], afterSave };
    if (response.stop_reason === 'max_tokens') return { items: [], errors: ["Claude's answer was cut off"], afterSave };
    const text = response.content.map(block => (block.type === 'text' ? block.text : '')).join('');
    let shows: unknown[];
    try {
      shows = arr(obj(JSON.parse(text)).shows);
    } catch {
      return { items: [], errors: ['Claude returned an answer that is not JSON'], afterSave };
    }
    const byId = new Map(candidates.map(post => [post.id, post]));
    const items = shows.map(show => toConcert(show, byId, ctx)).filter((item): item is ConcertItem => item !== null);
    return { items, errors: [], afterSave };
  },
};

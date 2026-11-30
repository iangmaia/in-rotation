declare module 'virtual:feed-config' {
  import type { FeedConfig } from '../config/schema.ts';
  export const config: FeedConfig;
  /** True when this build has no my-feed.config.ts and shows the reference feed. */
  export const usingReference: boolean;
  export const version: string;
}
declare module 'virtual:feed-theme';

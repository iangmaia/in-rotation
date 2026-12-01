import { useEffect, useState } from 'react';
import { config } from 'virtual:feed-config';
import { External } from '../components/External.tsx';

const KEYS: { name: string; turnsOn: string; from: { label: string; url: string } }[] = [
  { name: 'LASTFM_API_KEY', turnsOn: 'Listening in the feed, now playing, and your top artists for concert lookups.', from: { label: 'Last.fm API account', url: 'https://www.last.fm/api/account/create' } },
  { name: 'TICKETMASTER_API_KEY', turnsOn: 'Concert suggestions from Ticketmaster.', from: { label: 'Ticketmaster Developer', url: 'https://developer.ticketmaster.com/' } },
  { name: 'INSTAGRAM_ACCESS_TOKEN + INSTAGRAM_USER_ID', turnsOn: 'Posts from the Instagram accounts in your config. Needs your own Meta app and an Instagram business or creator account.', from: { label: 'Meta for Developers', url: 'https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/business-discovery' } },
  { name: 'DISCOGS_TOKEN', turnsOn: 'Optional: only needed if your Discogs wantlist is private.', from: { label: 'Discogs developer settings', url: 'https://www.discogs.com/settings/developers' } },
  { name: 'ANTHROPIC_API_KEY', turnsOn: 'Optional: finds concert dates in the posts you follow.', from: { label: 'Claude Console', url: 'https://console.anthropic.com/' } },
];

const CONFIG_SAMPLE = `import { defineFeed } from './config/schema.ts';

export default defineFeed({
  timezone: 'Europe/Lisbon',
  bluesky: ['label.bsky.social'],
  lastfm: { user: 'your-name' },
  discogs: 'your-name',
  bandcamp: { fan: 'your-name' },
});`;

const THEME_SAMPLE = `:root { --paper: #f2ede3; --ink: #1b2a49; }`;

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return <button type="button" className="secondary" onClick={() => { void navigator.clipboard?.writeText(text).then(() => setCopied(true), () => {}); }}>{copied ? 'Copied' : label}</button>;
}

export function MakeYourOwnPage() {
  useEffect(() => { document.title = `Make your own · ${config.site.title}`; }, []);
  const repository = config.upstream.repository;
  const repoUrl = repository ? `https://github.com/${repository}` : '';
  const prompt = `Fork ${repoUrl || 'the in rotation repository'} on GitHub, connect the fork to a new Spacefast Space, and set it up as my own music feed: copy my-feed.config.example.ts to my-feed.config.ts with my accounts, and add my API keys as Space variables.`;
  return (
    <div className="setup">
      <h1 className="setup-title">Make your own music feed</h1>
      <p className="setup-intro">This music feed is open source. Your copy runs as your own Space on Spacefast, with your accounts, your look and your calendar. You can take updates from the original without losing your changes.</p>
      <ol className="steps">
        <li>
          <h2>Fork it.</h2>
          <p>Make your own copy of the code on GitHub.</p>
          {repoUrl
            ? <External href={`${repoUrl}/fork`} className="primary">Fork on GitHub</External>
            : <p className="note">The repository link shows here once <code>upstream.repository</code> is set.</p>}
        </li>
        <li>
          <h2>Give it a Space.</h2>
          <p>On <External href="https://my.spacefast.com/">Spacefast</External>, create a Space, open <strong>Builds → Connect GitHub</strong>, and pick your fork. Every push to <code>main</code> publishes it.</p>
        </li>
        <li>
          <h2>Make it yours.</h2>
          <p>Copy <code>my-feed.config.example.ts</code> to <code>my-feed.config.ts</code> and fill in your accounts. Leave out anything you don't use.</p>
          <pre><code>{CONFIG_SAMPLE}</code></pre>
          <p>To change colours or type, add <code>my-theme.css</code> next to it. It loads last, so it wins.</p>
          <pre><code>{THEME_SAMPLE}</code></pre>
        </li>
        <li>
          <h2>Keep it yours.</h2>
          <p>Leave the Space's General access on <strong>Private</strong>. The app already makes the feed public and keeps <code>/owner</code> for you. Switching the whole Space to Public would let anyone edit your calendar. Sign in at <code>/owner</code> with your Spacefast account to save shows.</p>
        </li>
        <li>
          <h2>Add your keys.</h2>
          <p>Set these as Space variables. Each one turns a source on; you don't need all of them. Bluesky, Mastodon, Bandcamp, Discogs and calendar links work without keys.</p>
          <div className="table-wrap">
            <table className="keys">
              <thead><tr><th scope="col">Variable</th><th scope="col">Turns on</th><th scope="col">Get it from</th></tr></thead>
              <tbody>
                {KEYS.map(key => (
                  <tr key={key.name}>
                    <td><code>{key.name}</code></td>
                    <td>{key.turnsOn}</td>
                    <td><External href={key.from.url}>{key.from.label}</External></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </li>
        <li>
          <h2>Stay up to date.</h2>
          <p>When the original changes, press <strong>Sync fork</strong> on GitHub. Your <code>my-feed.config.ts</code> and <code>my-theme.css</code> are never in the original, so they never conflict. Edit other files if you like; those edits may need merging.</p>
        </li>
      </ol>
      <div className="agent-prompt">
        <h2 className="label">Or ask an agent</h2>
        <p className="prompt-text">{prompt}</p>
        <CopyButton text={prompt} label="Copy prompt" />
      </div>
    </div>
  );
}

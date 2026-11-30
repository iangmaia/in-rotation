import { useState } from 'react';
import { config } from 'virtual:feed-config';
import type { Path } from '../route.ts';
import { readTheme, setTheme, type Theme } from '../theme.ts';
import { Link } from './Link.tsx';

const PAGES: { path: Path; label: string }[] = [{ path: '/', label: 'Feed' }, { path: '/wishlist', label: 'Wishlist' }, { path: '/concerts', label: 'Concerts' }];
const THEMES: { value: Theme; label: string }[] = [{ value: 'auto', label: 'Auto' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }];

export function Header({ path, navigate }: { path: Path; navigate(path: string): void }) {
  const [theme, setChoice] = useState<Theme>(readTheme);
  return (
    <header className="site-header">
      <Link to="/" navigate={navigate} className="logo" label={`${config.site.title} home`}>{config.site.wordmark}</Link>
      <div className="header-tools">
        <nav aria-label="Main" className="main-nav">
          {PAGES.map(page => <Link key={page.path} to={page.path} navigate={navigate} className="nav" current={page.path === path}>{page.label}</Link>)}
        </nav>
        <fieldset className="theme-choice">
          <legend className="sr-only">Theme</legend>
          <div className="segmented">
            {THEMES.map(option => (
              <label key={option.value}>
                <input type="radio" name="theme" value={option.value} checked={theme === option.value} onChange={() => { setTheme(option.value); setChoice(option.value); }} />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
    </header>
  );
}

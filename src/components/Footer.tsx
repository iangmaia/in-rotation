import { useEffect, useState } from 'react';
import { config, version } from 'virtual:feed-config';
import type { SourceId } from '../../shared/types.ts';
import { getStatus } from '../api.ts';
import { listJoin, sourceLabel } from '../format.ts';
import { External } from './External.tsx';
import { Link } from './Link.tsx';

export function Footer({ navigate, children }: { navigate(path: string): void; children?: React.ReactNode }) {
  const [enabled, setEnabled] = useState<SourceId[]>([]);
  useEffect(() => { getStatus().then(status => setEnabled(status.enabled), () => {}); }, []);
  const names = [...new Set(enabled.map(sourceLabel))];
  return (
    <footer className="site-footer">
      {names.length > 0 && <p>From {listJoin(names)}. Not affiliated.</p>}
      <p className="footer-links">
        {config.makeYourOwn && <Link to="/make-your-own" navigate={navigate}>Make your own music feed on Spacefast →</Link>}
        {config.upstream.repository && <External href={`https://github.com/${config.upstream.repository}`}>Open source on GitHub ↗</External>}
        {children}
        <span>v{version}</span>
      </p>
    </footer>
  );
}

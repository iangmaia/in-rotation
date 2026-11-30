import { config, usingReference } from 'virtual:feed-config';
import { showReferenceBanner } from '../reference.ts';
import { Link } from './Link.tsx';

export function ReferenceBanner({ navigate }: { navigate(path: string): void }) {
  if (!showReferenceBanner(usingReference, location.origin, config.upstream.referenceUrl)) return null;
  return (
    <p className="reference-banner" role="note">
      This copy still shows the reference feed. Add my-feed.config.ts to make it yours.{' '}
      <Link to="/make-your-own" navigate={navigate}>Make it yours</Link>
    </p>
  );
}

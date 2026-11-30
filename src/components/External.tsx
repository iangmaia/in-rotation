import type { ReactNode } from 'react';

/** A link to another site: new tab, no referrer, and says so to screen readers. */
export function External({ href, className, children, label }: { href: string; className?: string; children: ReactNode; label?: string }) {
  return (
    <a href={href} className={className} target="_blank" rel="noopener noreferrer" aria-label={label ? `${label} (opens in new tab)` : undefined}>
      {children}{' '}<span className="sr-only">(opens in new tab)</span>
    </a>
  );
}

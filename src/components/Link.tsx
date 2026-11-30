import type { MouseEvent, ReactNode } from 'react';

/** An in-app link: a real href for new tabs and crawlers, History API navigation on a plain click. */
export function Link({ to, navigate, className, children, current, label }: { to: string; navigate(path: string): void; className?: string; children: ReactNode; current?: boolean; label?: string }) {
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(to);
  };
  return <a href={to} className={className} onClick={onClick} aria-current={current ? 'page' : undefined} aria-label={label}>{children}</a>;
}

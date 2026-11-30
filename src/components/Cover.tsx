import { useState } from 'react';

/** Cover art in its own colours, or a hairline frame when there is none, titled when there's room. */
export function Cover({ image, title, size }: { image: string | null; title: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="cover" style={size ? { width: size, minWidth: size } : undefined}>
      {image && !failed
        ? <img src={image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
        : size === undefined || size >= 90 ? <span className="cover-fallback">{title}</span> : null}
    </div>
  );
}

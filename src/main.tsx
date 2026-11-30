import { createRoot } from 'react-dom/client';
import { config } from 'virtual:feed-config';

// Placeholder until the feed UI lands.
createRoot(document.getElementById('root')!).render(<p>{config.site.title}</p>);

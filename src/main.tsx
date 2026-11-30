import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/libre-bodoni';
import '@fontsource-variable/libre-bodoni/wght-italic.css';
import '@fontsource-variable/jost';
import '@fontsource-variable/jost/wght-italic.css';
import '@fontsource/special-elite';
import App from './App.tsx';
import './styles/base.css';
import './styles/feed.css';
import './styles/wishlist.css';
import './styles/concerts.css';
import './styles/setup.css';
// Last, so a fork's my-theme.css overrides everything above.
import 'virtual:feed-theme';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);

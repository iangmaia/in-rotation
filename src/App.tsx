import { Footer } from './components/Footer.tsx';
import { Header } from './components/Header.tsx';
import { ConcertsPage } from './pages/ConcertsPage.tsx';
import { FeedPage } from './pages/FeedPage.tsx';
import { OwnerPage } from './pages/OwnerPage.tsx';
import { WishlistPage } from './pages/WishlistPage.tsx';
import { useRoute } from './route.ts';

export default function App() {
  const { path, navigate } = useRoute();
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">Skip to content</a>
      <Header path={path} navigate={navigate} />
      <main id="main" tabIndex={-1}>
        {path === '/wishlist' ? <WishlistPage navigate={navigate} />
          : path === '/concerts' ? <ConcertsPage navigate={navigate} />
          : path === '/owner' ? <OwnerPage navigate={navigate} />
          : <FeedPage navigate={navigate} />}
      </main>
      <Footer navigate={navigate} />
    </div>
  );
}

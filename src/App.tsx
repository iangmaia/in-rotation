import { Footer } from './components/Footer.tsx';
import { Header } from './components/Header.tsx';
import { ReferenceBanner } from './components/ReferenceBanner.tsx';
import { MakeYourOwnPage } from './pages/MakeYourOwnPage.tsx';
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
      {path !== '/make-your-own' && <ReferenceBanner navigate={navigate} />}
      <main id="main" tabIndex={-1}>
        {path === '/wishlist' ? <WishlistPage navigate={navigate} />
          : path === '/concerts' ? <ConcertsPage navigate={navigate} />
          : path === '/owner' ? <OwnerPage navigate={navigate} />
          : path === '/make-your-own' ? <MakeYourOwnPage />
          : <FeedPage navigate={navigate} />}
      </main>
      <Footer navigate={navigate} />
    </div>
  );
}

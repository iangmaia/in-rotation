import { Footer } from './components/Footer.tsx';
import { Header } from './components/Header.tsx';
import { FeedPage } from './pages/FeedPage.tsx';
import { useRoute } from './route.ts';

export default function App() {
  const { path, navigate } = useRoute();
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">Skip to content</a>
      <Header path={path} navigate={navigate} />
      <main id="main" tabIndex={-1}>
        <FeedPage navigate={navigate} />
      </main>
      <Footer navigate={navigate} />
    </div>
  );
}

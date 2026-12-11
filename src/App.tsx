import { useEffect, useState } from 'react';
import { AdminDashboard } from './admin/AdminDashboard';
import { PublicPortfolioApp } from './public/PublicPortfolioApp';

export default function App() {
  const [pathname, setPathname] = useState(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window === 'undefined') return 'dark';
    return window.localStorage.getItem('portfolio_theme') === 'light' ? 'light' : 'dark';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem('portfolio_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function navigateTo(nextPath: string) {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
      setPathname(nextPath);
      window.scrollTo({ top: 0 });
    }
  }

  const siteRole = (import.meta.env.VITE_SITE_ROLE || '').toLowerCase();

  if (siteRole === 'admin' || (siteRole !== 'public' && pathname.startsWith('/admin'))) {
    return (
      <AdminDashboard
        onNavigatePublic={() => {
          if (siteRole === 'admin') {
            window.location.assign('https://portfolio-public-black.vercel.app/');
            return;
          }
          navigateTo('/');
        }}
      />
    );
  }

  return (
    <PublicPortfolioApp
      theme={theme}
      onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
    />
  );
}

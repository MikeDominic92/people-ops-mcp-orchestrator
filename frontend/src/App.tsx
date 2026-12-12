import { lazy, Suspense } from 'react';
import { useRoute } from './router';

const LandingPage = lazy(() => import('./landing/LandingPage'));
const ConsoleApp = lazy(() => import('./console/ConsoleApp'));

export function App() {
  const route = useRoute();
  return (
    <Suspense fallback={<p className="sr-only" role="status">Loading GuardFlow</p>}>
      {route === 'console' ? <ConsoleApp /> : <LandingPage />}
    </Suspense>
  );
}

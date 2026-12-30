import {createRoot} from 'react-dom/client';
import {Analytics} from '@vercel/analytics/react';
import {SpeedInsights} from '@vercel/speed-insights/react';
import {LazyMotion, domAnimation} from 'motion/react';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary';
import {AccessibilityProvider} from './context/AccessibilityContext';
import './index.css';

const isBrowser = typeof window !== 'undefined';
const isLocalHost =
  isBrowser &&
  ['localhost', '127.0.0.1', '0.0.0.0', '[::1]'].includes(window.location.hostname);
const isVercelHost =
  isBrowser &&
  (window.location.hostname.endsWith('.vercel.app') ||
    window.location.hostname.endsWith('.vercel.sh'));

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary variant="page">
    <LazyMotion features={domAnimation} strict>
      <AccessibilityProvider>
        <App />
        {!isLocalHost && <Analytics />}
        {isVercelHost && <SpeedInsights />}
      </AccessibilityProvider>
    </LazyMotion>
  </ErrorBoundary>
);

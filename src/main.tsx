import {createRoot} from 'react-dom/client';
import {Analytics} from '@vercel/analytics/react';
import {SpeedInsights} from '@vercel/speed-insights/react';
import {LazyMotion, domAnimation} from 'motion/react';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary';
import {AccessibilityProvider} from './context/AccessibilityContext';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary variant="page">
    <LazyMotion features={domAnimation} strict>
      <AccessibilityProvider>
        <App />
        <Analytics />
        <SpeedInsights />
      </AccessibilityProvider>
    </LazyMotion>
  </ErrorBoundary>
);

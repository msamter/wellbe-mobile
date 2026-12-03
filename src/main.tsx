import {createRoot} from 'react-dom/client';
import {Analytics} from '@vercel/analytics/react';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary';
import {AccessibilityProvider} from './context/AccessibilityContext';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary variant="page">
    <AccessibilityProvider>
      <App />
      <Analytics />
    </AccessibilityProvider>
  </ErrorBoundary>
);

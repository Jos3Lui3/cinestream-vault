import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { FirestoreErrorBoundary } from './components/FirestoreErrorBoundary';
import './index.css';

// Register the PWA service worker directly (works even when Vite HMR is disabled)
registerSW({
  immediate: true,
  onRegisterError(error) {
    console.warn('PWA service worker registration skipped:', error);
  }
});

createRoot(document.getElementById('root')!).render(
  <FirestoreErrorBoundary>
    <App />
  </FirestoreErrorBoundary>
);

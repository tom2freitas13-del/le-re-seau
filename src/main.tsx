import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import ErrorBoundary from './components/ErrorBoundary.tsx';
import { showLiveApp } from './lib/prerender';
import { languageReady } from './lib/i18n';
import './lib/theme';
import './index.css';

// Suivi d'erreurs en production — permet d'être alerté quand quelque chose
// casse en prod, au lieu de l'apprendre par un utilisateur qui se plaint.
// Pas de DSN en dev pour ne pas polluer Sentry avec des erreurs locales.
// Chargé à part, après l'app : il ne retarde pas le premier affichage.
const sentryDsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
if (sentryDsn && import.meta.env.PROD) {
  import('@sentry/react').then(Sentry => Sentry.init({
    dsn: sentryDsn,
    sendDefaultPii: false,
  }));
}

// Enregistré sans condition (pas seulement à l'activation des notifications push)
// pour que l'app remplisse les critères d'installabilité PWA de Chrome/Edge.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js');
}

// Never leave someone on the build-time HTML (see lib/prerender) if the app
// cannot tell it is ready.
setTimeout(showLiveApp, 10_000);

// English readers: once their language is there, not French first.
languageReady.finally(() => {
  createRoot(document.getElementById('root')!).render(
    <ErrorBoundary fallbackTitle="Un problème est survenu" fallbackMessage="Le site vient peut-être d'être mis à jour." reloadLabel="Recharger">
      <App />
    </ErrorBoundary>
  );
});

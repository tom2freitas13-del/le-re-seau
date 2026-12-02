import { Component, ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { showLiveApp } from '@/lib/prerender';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
  fallbackMessage?: string;
  /** Offers to reload the app: for the outermost boundary only. */
  reloadLabel?: string;
}

interface State {
  hasError: boolean;
}

/**
 * Filet de sécurité : si un composant plante (erreur JS non gérée),
 * affiche un message clair au lieu d'une page blanche totale.
 */
export default class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.error('ErrorBoundary caught:', error);
    // Loaded on demand (main.tsx): the same module, already there once Sentry was set up.
    if (import.meta.env.PROD && import.meta.env.VITE_SENTRY_DSN) {
      import('@sentry/react').then(Sentry => Sentry.captureException(error), () => undefined);
    }
    showLiveApp();
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center text-center px-6 py-16">
          <AlertTriangle className="h-8 w-8 text-destructive mb-3" strokeWidth={1.5} />
          <h3 className="font-display text-lg font-semibold mb-1">
            {this.props.fallbackTitle || 'Un problème est survenu'}
          </h3>
          <p className="text-sm text-muted-foreground" style={{ fontFamily: 'Jost, sans-serif' }}>
            {this.props.fallbackMessage || 'Réessayez en rechargeant la page.'}
          </p>
          {this.props.reloadLabel && (
            <button onClick={() => { if (!window.repairAssets?.(true)) window.location.reload(); }} className="btn-ocean mt-5 px-6 py-3">
              {this.props.reloadLabel}
            </button>
          )}
        </div>
      );
    }
    return this.props.children;
  }
}

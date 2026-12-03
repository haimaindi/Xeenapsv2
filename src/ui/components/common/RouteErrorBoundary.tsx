import React from 'react';
import { RefreshCw, AlertTriangle } from 'lucide-react';
import { UI_TOKENS } from '@ui/styles/tokens';

interface RouteErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class RouteErrorBoundary extends React.Component<
  { children: React.ReactNode },
  RouteErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): RouteErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Failed to load this module.',
    };
  }

  componentDidCatch(error: Error) {
    if (typeof window === 'undefined') return;
    const msg = String(error?.message || '').toLowerCase();
    const isStaleReactDepsCache =
      msg.includes('invalid hook call') ||
      (msg.includes('cannot read properties of null') &&
        (msg.includes('usecontext') ||
          msg.includes('usestate') ||
          msg.includes('useref') ||
          msg.includes('useeffect')));

    if (!isStaleReactDepsCache) return;

    try {
      const key = 'xeenaps_hook_mismatch_reload_at';
      const lastRaw = sessionStorage.getItem(key);
      const lastAt = lastRaw ? Number(lastRaw) : 0;
      const now = Date.now();
      if (!lastAt || now - lastAt > 15000) {
        sessionStorage.setItem(key, String(now));
        window.location.reload();
      }
    } catch {
      // Ignore storage errors
    }
  }

  handleReload = () => {
    window.location.reload();
  };

  handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[60vh] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4">
            <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className={UI_TOKENS.typography.h4}>Module Reload Required</h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                A page module could not be fetched ({this.state.errorMessage}). Reloading will sync the latest scripts.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={this.handleRetry}
                className={UI_TOKENS.button.outline}
              >
                Try Again
              </button>
              <button
                type="button"
                onClick={this.handleReload}
                className={UI_TOKENS.button.primary}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reload App
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default RouteErrorBoundary;

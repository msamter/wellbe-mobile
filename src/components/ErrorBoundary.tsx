import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  variant?: 'page' | 'panel';
  sectionLabel?: string;
  resetKey?: string | number;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Accessible, strictly tokenized React Error Boundary.
 * Prevents lazy-chunk load errors or unexpected render exceptions from white-screening
 * WELLBE+ while keeping recovery actions keyboard-accessible (>=44px hit targets).
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'An unexpected display error occurred.';
    return {
      hasError: true,
      errorMessage: message,
    };
  }

  public componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('WELLBE+ ErrorBoundary caught error:', error, info.componentStack);
  }

  public componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (
      this.state.hasError &&
      this.props.resetKey !== undefined &&
      this.props.resetKey !== prevProps.resetKey
    ) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  private handleReload = (): void => {
    try {
      window.location.reload();
    } catch {
      this.setState({ hasError: false, errorMessage: '' });
    }
  };

  public render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { variant = 'panel', sectionLabel = 'this view' } = this.props;
    const isPage = variant === 'page';

    return (
      <div
        role="alert"
        className={
          isPage
            ? 'flex min-h-[100dvh] w-full items-center justify-center bg-[var(--surface-canvas)] p-6 text-[var(--ink-primary)]'
            : 'wb-surface my-4 rounded-2xl p-6 text-[var(--ink-primary)]'
        }
      >
        <div className={isPage ? 'wb-surface w-full max-w-md rounded-3xl p-6 sm:p-8' : 'space-y-4'}>
          <div className="flex items-start gap-3.5">
            <span
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border"
              style={{
                backgroundColor: 'var(--q-red-bg)',
                borderColor: 'var(--q-red-border)',
                color: 'var(--q-red-fg)',
              }}
              aria-hidden="true"
            >
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold text-[var(--ink-primary)]">
                {isPage ? 'Something paused unexpectedly' : `Unable to load ${sectionLabel}`}
              </h2>
              <p className="wb-prose mt-1.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
                Your local mood check-ins and settings remain safely saved on this device. Try
                reloading {isPage ? 'the app' : sectionLabel} below.
              </p>
              {this.state.errorMessage && (
                <p className="mt-2 truncate font-mono text-xs text-[var(--ink-muted)]">
                  {this.state.errorMessage}
                </p>
              )}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              data-no-drag-scroll="true"
              onClick={this.handleRetry}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-primary-ink)',
                touchAction: 'manipulation',
              }}
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Try again</span>
            </button>
            {isPage && (
              <button
                type="button"
                data-no-drag-scroll="true"
                onClick={this.handleReload}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-4 text-sm font-semibold text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                style={{ touchAction: 'manipulation' }}
              >
                Reload page
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}

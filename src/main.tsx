import { Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';

import App from './App';
import { initHardwareConnectivity } from '@/store/useDemoStore';
import './index.css';

// Chromium rejects an in-flight <video>.play() when the webcam surface is
// removed during fast route changes. It is a benign teardown race, not an app
// error; keep the console clean without hiding genuine promise rejections.
window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  const message = reason instanceof Error ? reason.message : String(reason ?? '');
  if (/play\(\) request was interrupted.*media was removed/i.test(message)) {
    event.preventDefault();
  }
});

// Auto online/offline detection + Store-and-Forward auto-sync (no network in demo mode).
initHardwareConnectivity();

const STORAGE_KEY = 'halcom-command-suite-v1';

/**
 * Pitching safety net: if anything ever throws at runtime, show a recoverable
 * screen instead of a blank page. Clearing localStorage resets persisted demo state.
 */
class DemoErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; message: string }> {
  state: { hasError: boolean; message: string } = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown) {
    return { hasError: true, message: error instanceof Error ? error.message : String(error) };
  }

  componentDidCatch(error: unknown) {
    console.error('[Halcom Demo] Runtime error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-background p-6 text-center text-foreground">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-2xl">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-warning/40 bg-warning/10 font-mono text-lg font-bold text-warning">
              !
            </div>
            <h1 className="mt-4 text-lg font-semibold tracking-tight">Demo mengalami gangguan sementara</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Muat ulang aplikasi untuk melanjutkan. Tombol di bawah juga membersihkan data demo
              lokal agar kembali ke kondisi awal.
            </p>
            <p className="mt-3 rounded-md border border-border bg-background/70 px-3 py-2 font-mono text-[11px] text-destructive">
              {this.state.message || 'Unknown runtime error'}
            </p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="h-9 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
              >
                Muat Ulang
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    window.localStorage.removeItem(STORAGE_KEY);
                  } catch {
                    /* storage unavailable */
                  }
                  window.location.reload();
                }}
                className="h-9 rounded-md border border-input px-4 text-sm font-semibold text-foreground transition-colors hover:bg-accent"
              >
                Muat Ulang &amp; Reset Demo
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <DemoErrorBoundary>
    <App />
  </DemoErrorBoundary>,
);

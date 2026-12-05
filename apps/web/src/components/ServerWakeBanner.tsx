'use client';

import { useEffect, useState } from 'react';
import { getServerUrl } from '../lib/socket';

export function ServerWakeBanner({ onReady }: { onReady?: () => void }) {
  const [status, setStatus] = useState<'checking' | 'waking' | 'ready'>('checking');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const checkHealth = async (tries: number) => {
      try {
        const res = await fetch(`${getServerUrl()}/health`, { cache: 'no-store' });
        if (res.ok) {
          if (!cancelled) {
            setStatus('ready');
            onReady?.();
          }
          return;
        }
      } catch {
        // Server still waking up
      }
      if (cancelled) return;
      setStatus('waking');
      setAttempt(tries + 1);
      const delayMs = Math.min(5000, 800 * Math.pow(1.6, tries));
      timer = setTimeout(() => {
        void checkHealth(tries + 1);
      }, delayMs);
    };

    void checkHealth(0);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [onReady]);

  if (status === 'ready') return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center justify-center gap-2 rounded-2xl border border-amber-300 bg-amber-100/90 px-4 py-2.5 text-sm font-semibold text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200"
    >
      <span
        className="inline-block h-2.5 w-2.5 animate-ping rounded-full bg-amber-500"
        aria-hidden="true"
      />
      <span>
        {status === 'waking'
          ? `Waking up the server... (attempt ${attempt})`
          : 'Connecting to game server...'}
      </span>
    </div>
  );
}

'use client';

interface HowToPlayModalProps {
  open: boolean;
  onClose: () => void;
}

export function HowToPlayModal({ open, onClose }: HowToPlayModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="how-to-play-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
    >
      <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-3xl border-2 border-amber-300 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="how-to-play-title" className="text-2xl font-black text-slate-900 dark:text-white">
            How to Play Tycoon Yatra
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close how to play"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-slate-100 font-bold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
          >
            ✕
          </button>
        </div>

        <ul className="space-y-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          <li>
            <strong>1. Roll &amp; Tour:</strong> Roll two dice and move clockwise around 40 world
            tiles. Passing <strong>Start</strong> pays your Boarding Pass bonus ($200 default), and
            landing directly on <strong>Start</strong> awards an extra $100!
          </li>
          <li>
            <strong>2. Buy or Auction:</strong> Land on an unowned city, airport, or utility to buy
            it at list price—or pass to trigger a live 10-second ascending auction for everyone!
          </li>
          <li>
            <strong>3. Collect Sets &amp; Build:</strong> Own every city in a country to double
            unimproved rent and unlock <strong>Homestays</strong> (up to 4) and{' '}
            <strong>Grand Palaces</strong>.
          </li>
          <li>
            <strong>4. Doubles &amp; Time-Out:</strong> Rolling doubles gives another turn, but 3
            doubles in a row sends you straight to <strong>Time-Out</strong>! While in Time-Out, you
            can pay $50 to exit immediately, use a Free Pass, or try rolling doubles.
          </li>
          <li>
            <strong>5. Trade &amp; Survive:</strong> Propose trades anytime, mortgage properties if
            short on cash, and avoid bankruptcy. Last traveler standing wins!
          </li>
        </ul>

        <button
          type="button"
          onClick={onClose}
          className="mt-6 min-h-[44px] w-full rounded-xl bg-amber-500 px-4 py-2.5 text-base font-extrabold text-slate-950 hover:bg-amber-400"
        >
          Got it, let’s travel!
        </button>
      </div>
    </div>
  );
}

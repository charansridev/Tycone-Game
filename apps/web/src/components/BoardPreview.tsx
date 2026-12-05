'use client';

import type { Edition } from '@tycoon-yatra/shared';

export function BoardPreview({ edition }: { edition: Edition }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/70">
      <div className="mb-2 flex items-center justify-between">
        <div>
          <p className="text-sm font-extrabold text-slate-900 dark:text-white">{edition.name}</p>
          <p className="text-xs text-slate-600 dark:text-slate-300">{edition.description}</p>
        </div>
        <span className="rounded-lg bg-amber-100 px-2.5 py-1 text-xs font-black text-amber-900 dark:bg-amber-900/50 dark:text-amber-200">
          Currency: {edition.currencySymbol}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {edition.groups.map((g) => (
          <div
            key={g.id}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <span
              className="h-3 w-3 shrink-0 rounded-full"
              style={{ backgroundColor: g.color }}
              aria-hidden="true"
            />
            <span aria-hidden="true">{g.flag}</span>
            <span className="truncate">{g.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

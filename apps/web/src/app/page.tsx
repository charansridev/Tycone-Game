import { APP_NAME, BOARD_TILE_COUNT, DEFAULT_ROOM_SETTINGS } from '@tycoon-yatra/shared';

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center p-6 text-center">
      <div className="rounded-3xl border-4 border-amber-300 bg-white p-8 shadow-xl">
        <p className="mb-2 text-sm font-bold uppercase tracking-widest text-amber-600">
          World Tour Edition
        </p>
        <h1 className="mb-3 text-4xl font-black text-slate-900 sm:text-5xl">{APP_NAME}</h1>
        <p className="mb-6 text-slate-600">
          Pack your bags! {BOARD_TILE_COUNT} tiles, {DEFAULT_ROOM_SETTINGS.maxPlayers} max players,
          starting cash ${DEFAULT_ROOM_SETTINGS.startingCash}.
        </p>
        <div className="inline-flex items-center gap-2 rounded-full bg-emerald-100 px-4 py-2 text-sm font-semibold text-emerald-800">
          <span>Workspace scaffold ready</span>
        </div>
      </div>
    </main>
  );
}

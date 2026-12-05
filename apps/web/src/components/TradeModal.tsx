'use client';

import type { GameAction, GameState } from '@tycoon-yatra/shared';
import { useState } from 'react';

interface TradeModalProps {
  open: boolean;
  state: GameState;
  playerId: string;
  onAction: (action: GameAction) => void;
  onClose: () => void;
}

export function TradeModal({ open, state, playerId, onAction, onClose }: TradeModalProps) {
  const opponents = state.turnOrder
    .map((id) => state.players[id])
    .filter((p): p is NonNullable<typeof p> => p !== undefined && p.id !== playerId && !p.bankrupt);

  const [partnerId, setPartnerId] = useState<string>(opponents[0]?.id ?? '');
  const [offerCash, setOfferCash] = useState(0);
  const [requestCash, setRequestCash] = useState(0);
  const [offerProps, setOfferProps] = useState<number[]>([]);
  const [requestProps, setRequestProps] = useState<number[]>([]);
  const [offerCards, setOfferCards] = useState(0);
  const [requestCards, setRequestCards] = useState(0);

  if (!open) return null;

  const sym = state.edition.currencySymbol;
  const me = state.players[playerId];
  const effectivePartnerId = opponents.some((o) => o.id === partnerId)
    ? partnerId
    : (opponents[0]?.id ?? '');
  const partner = state.players[effectivePartnerId];

  const myTiles = Object.entries(state.ownership)
    .filter(([, prop]) => prop.ownerId === playerId)
    .map(([idx]) => Number(idx));

  const partnerTiles = Object.entries(state.ownership)
    .filter(([, prop]) => prop.ownerId === effectivePartnerId)
    .map(([idx]) => Number(idx));

  const toggleProp = (list: number[], setList: (v: number[]) => void, idx: number) => {
    setList(list.includes(idx) ? list.filter((i) => i !== idx) : [...list, idx]);
  };

  const mortgageFeeFor = (indices: number[]) =>
    indices.reduce((sum, idx) => {
      const prop = state.ownership[idx];
      const tile = state.edition.tiles[idx];
      if (prop?.mortgaged && tile?.price) {
        return sum + Math.ceil(Math.floor(tile.price * 0.5) * 0.1);
      }
      return sum;
    }, 0);

  const myTransferFee = mortgageFeeFor(requestProps);
  const partnerTransferFee = mortgageFeeFor(offerProps);

  const emptyOffer =
    offerCash === 0 &&
    requestCash === 0 &&
    offerProps.length === 0 &&
    requestProps.length === 0 &&
    offerCards === 0 &&
    requestCards === 0;

  const submitTrade = () => {
    if (!effectivePartnerId || emptyOffer) return;
    onAction({
      type: 'PROPOSE_TRADE',
      playerId,
      toPlayerId: effectivePartnerId,
      offer: { cash: offerCash, propertyIndices: offerProps, getOutCards: offerCards },
      request: { cash: requestCash, propertyIndices: requestProps, getOutCards: requestCards },
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="trade-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border-2 border-amber-300 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="trade-modal-title" className="text-xl font-black text-slate-900 dark:text-white">
            Propose Trade
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close trade builder"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-slate-100 font-bold dark:bg-slate-800"
          >
            ✕
          </button>
        </div>

        {opponents.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-300">
            No active opponents to trade with.
          </p>
        ) : (
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-500">
                Trade Partner
              </label>
              <select
                value={effectivePartnerId}
                onChange={(e) => {
                  setPartnerId(e.target.value);
                  setRequestProps([]);
                  setRequestCash(0);
                  setRequestCards(0);
                }}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-800"
              >
                {opponents.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.avatar} {o.name} ({sym}
                    {o.cash})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {/* Your Offer */}
              <div className="space-y-3 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
                <h3 className="font-black text-emerald-700 dark:text-emerald-400">
                  You Offer ({me?.name})
                </h3>
                <label className="block text-xs font-bold">
                  Cash ({sym}0 – {sym}
                  {me?.cash ?? 0})
                  <input
                    type="number"
                    min={0}
                    max={me?.cash ?? 0}
                    value={offerCash}
                    onChange={(e) => {
                      setOfferCash(
                        Math.max(0, Math.min(me?.cash ?? 0, Number(e.target.value) || 0)),
                      );
                    }}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>

                {(me?.getOutCards ?? 0) > 0 && (
                  <label className="block text-xs font-bold">
                    Get-Out Cards (max {me?.getOutCards})
                    <input
                      type="number"
                      min={0}
                      max={me?.getOutCards ?? 0}
                      value={offerCards}
                      onChange={(e) => {
                        setOfferCards(
                          Math.max(0, Math.min(me?.getOutCards ?? 0, Number(e.target.value) || 0)),
                        );
                      }}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-800"
                    />
                  </label>
                )}

                <div className="max-h-40 space-y-1 overflow-y-auto">
                  {myTiles.length === 0 && (
                    <p className="text-xs text-slate-400">No properties owned</p>
                  )}
                  {myTiles.map((idx) => {
                    const tile = state.edition.tiles[idx];
                    const prop = state.ownership[idx];
                    if (!tile) return null;
                    const checked = offerProps.includes(idx);
                    return (
                      <label
                        key={idx}
                        className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            toggleProp(offerProps, setOfferProps, idx);
                          }}
                          className="h-4 w-4 accent-amber-500"
                        />
                        <span className="truncate">
                          {tile.name} {prop?.mortgaged ? '(Mortgaged)' : ''}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Their Offer */}
              <div className="space-y-3 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
                <h3 className="font-black text-indigo-700 dark:text-indigo-400">
                  You Request ({partner?.name})
                </h3>
                <label className="block text-xs font-bold">
                  Cash ({sym}0 – {sym}
                  {partner?.cash ?? 0})
                  <input
                    type="number"
                    min={0}
                    max={partner?.cash ?? 0}
                    value={requestCash}
                    onChange={(e) => {
                      setRequestCash(
                        Math.max(0, Math.min(partner?.cash ?? 0, Number(e.target.value) || 0)),
                      );
                    }}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>

                {(partner?.getOutCards ?? 0) > 0 && (
                  <label className="block text-xs font-bold">
                    Get-Out Cards (max {partner?.getOutCards})
                    <input
                      type="number"
                      min={0}
                      max={partner?.getOutCards ?? 0}
                      value={requestCards}
                      onChange={(e) => {
                        setRequestCards(
                          Math.max(
                            0,
                            Math.min(partner?.getOutCards ?? 0, Number(e.target.value) || 0),
                          ),
                        );
                      }}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-800"
                    />
                  </label>
                )}

                <div className="max-h-40 space-y-1 overflow-y-auto">
                  {partnerTiles.length === 0 && (
                    <p className="text-xs text-slate-400">No properties owned</p>
                  )}
                  {partnerTiles.map((idx) => {
                    const tile = state.edition.tiles[idx];
                    const prop = state.ownership[idx];
                    if (!tile) return null;
                    const checked = requestProps.includes(idx);
                    return (
                      <label
                        key={idx}
                        className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            toggleProp(requestProps, setRequestProps, idx);
                          }}
                          className="h-4 w-4 accent-amber-500"
                        />
                        <span className="truncate">
                          {tile.name} {prop?.mortgaged ? '(Mortgaged)' : ''}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            {(myTransferFee > 0 || partnerTransferFee > 0) && (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                10% Mortgage transfer fee: You pay {sym}
                {myTransferFee} · {partner?.name} pays {sym}
                {partnerTransferFee}.
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={emptyOffer}
                onClick={submitTrade}
                className="min-h-[44px] rounded-xl bg-amber-500 px-5 py-2 text-sm font-black text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                Send Offer
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

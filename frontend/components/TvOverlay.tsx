'use client';

import React, { useEffect, useRef } from 'react';
import { Play, Tv, Volume2 } from 'lucide-react';

export function TvOverlay({ onTapToPlay, isVisible }: { onTapToPlay: () => void; isVisible: boolean }) {
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (isVisible && buttonRef.current) {
      buttonRef.current.focus();
    }
  }, [isVisible]);

  if (!isVisible) return null;

  return (
    <div
      onClick={onTapToPlay}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 backdrop-blur-md cursor-pointer p-6"
    >
      <div className="p-8 sm:p-10 rounded-3xl bg-zinc-900/95 border-2 border-indigo-500 shadow-2xl max-w-lg w-full flex flex-col items-center text-center">
        <div className="w-20 h-20 rounded-3xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center mb-6 text-indigo-400">
          <Tv className="w-10 h-10 animate-pulse text-indigo-400" />
        </div>
        <h2 className="text-2xl sm:text-3xl font-extrabold text-white mb-2">Connected to Broadcast</h2>
        <p className="text-zinc-300 text-sm sm:text-base mb-6 leading-relaxed">
          Haier TV remote par beech ka <span className="text-emerald-400 font-bold uppercase underline">OK button</span> dabayein ya screen par click karein!
        </p>
        <button
          ref={buttonRef}
          autoFocus
          onClick={(e) => {
            e.stopPropagation();
            onTapToPlay();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ' || e.keyCode === 13) {
              e.preventDefault();
              onTapToPlay();
            }
          }}
          className="flex items-center justify-center gap-3 w-full py-4 sm:py-5 px-8 bg-indigo-600 hover:bg-indigo-500 focus:bg-emerald-600 focus:ring-4 focus:ring-emerald-400 text-white font-extrabold text-lg sm:text-xl rounded-2xl shadow-xl transition-all cursor-pointer active:scale-95"
        >
          <Play className="w-6 h-6 fill-white" />
          <span>Press OK on Remote to Play ▶</span>
        </button>
      </div>
    </div>
  );
}

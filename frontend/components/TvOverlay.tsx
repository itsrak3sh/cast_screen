'use client';

import React from 'react';
import { Maximize, Volume2 } from 'lucide-react';

export function TvOverlay({ onTapToPlay, isVisible }: { onTapToPlay: () => void; isVisible: boolean }) {
  if (!isVisible) return null;

  return (
    <div
      onClick={onTapToPlay}
      className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-black/85 backdrop-blur-sm cursor-pointer p-6"
    >
      <div className="p-8 rounded-3xl bg-zinc-900 border border-zinc-700 shadow-2xl max-w-md w-full flex flex-col items-center text-center">
        <div className="w-16 h-16 rounded-2xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center mb-6 text-indigo-400">
          <Maximize className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold text-white mb-2">Tap to Watch Fullscreen</h2>
        <p className="text-zinc-400 text-sm mb-6">Enables low-latency video and audio sync</p>
        <button className="flex items-center justify-center gap-2 w-full py-3.5 px-6 bg-indigo-600 text-white font-bold rounded-xl shadow-lg">
          <Volume2 className="w-5 h-5" />
          <span>Click to Play</span>
        </button>
      </div>
    </div>
  );
}

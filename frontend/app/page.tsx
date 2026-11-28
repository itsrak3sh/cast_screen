'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { PinInput } from '@/components/PinInput';
import { ScreenShare, Tv, ArrowRight, Laptop, Sparkles, Zap, Shield } from 'lucide-react';

export default function HomePage() {
  const router = useRouter();
  const [pin, setPin] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  const handleStartCast = () => {
    setIsCreating(true);
    const newRoomCode = Math.floor(1000 + Math.random() * 9000).toString();
    router.push(`/present?room=${newRoomCode}`);
  };

  const handleJoin = (codeToJoin?: string) => {
    const target = codeToJoin || pin;
    if (target.length === 4) {
      router.push(`/watch/${target}`);
    }
  };

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-6 relative overflow-hidden bg-zinc-950">
      <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-300 text-xs sm:text-sm font-medium mb-8">
        <Sparkles className="w-4 h-4 text-indigo-400" />
        <span>Person A Frontend - Port 3000 Active</span>
      </div>

      <div className="text-center max-w-2xl mb-12">
        <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-white mb-4">
          Cast to{' '}
          <span className="bg-gradient-to-r from-indigo-400 via-purple-400 to-pink-400 bg-clip-text text-transparent">
            15+ Screens
          </span>{' '}
          Zero Lag.
        </h1>
        <p className="text-zinc-400 text-base sm:text-lg">
          Broadcast your laptop screen to Smart TVs, iPads, and monitors simultaneously.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full max-w-3xl">
        {/* Presenter Card */}
        <div className="flex flex-col justify-between p-6 sm:p-8 rounded-3xl bg-zinc-900/80 border border-zinc-800 hover:border-indigo-500/50 transition-all shadow-xl">
          <div>
            <div className="w-14 h-14 rounded-2xl bg-indigo-600/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 mb-6">
              <ScreenShare className="w-7 h-7" />
            </div>
            <h2 className="text-2xl font-bold text-white mb-2">Share Your Screen</h2>
            <p className="text-zinc-400 text-sm mb-8 leading-relaxed">
              Start casting from this device. Generates an instant 6-digit room PIN and QR code.
            </p>
          </div>
          <button
            onClick={handleStartCast}
            disabled={isCreating}
            className="w-full flex items-center justify-center gap-2 py-4 px-6 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-2xl transition-all shadow-lg shadow-indigo-600/25 cursor-pointer"
          >
            <Laptop className="w-5 h-5" />
            <span>{isCreating ? 'Creating Room...' : 'Start Presentation'}</span>
            <ArrowRight className="w-5 h-5 ml-1" />
          </button>
        </div>

        {/* Viewer Card */}
        <div className="flex flex-col justify-between p-6 sm:p-8 rounded-3xl bg-zinc-900/80 border border-zinc-800 hover:border-purple-500/50 transition-all shadow-xl">
          <div>
            <div className="w-14 h-14 rounded-2xl bg-purple-600/10 border border-purple-500/20 flex items-center justify-center text-purple-400 mb-6">
              <Tv className="w-7 h-7" />
            </div>
            <h2 className="text-2xl font-bold text-white mb-2">Watch on this Screen</h2>
            <p className="text-zinc-400 text-sm mb-6 leading-relaxed">
              Enter the 4-digit room PIN from the presenter screen to start watching.
            </p>
            <div className="mb-6">
              <PinInput value={pin} onChange={setPin} onComplete={(val) => handleJoin(val)} />
            </div>
          </div>
          <button
            onClick={() => handleJoin()}
            disabled={pin.length !== 4}
            className="w-full flex items-center justify-center gap-2 py-4 px-6 bg-zinc-800 hover:bg-zinc-700 text-white font-semibold rounded-2xl transition-all disabled:opacity-40 cursor-pointer"
          >
            <span>Connect Screen</span>
            <ArrowRight className="w-5 h-5" />
          </button>
        </div>
      </div>
    </main>
  );
}

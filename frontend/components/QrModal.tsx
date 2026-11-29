'use client';

import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { X, Copy, Check } from 'lucide-react';

interface QrModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomCode: string;
}

export function QrModal({ isOpen, onClose, roomCode }: QrModalProps) {
  const [copied, setCopied] = React.useState(false);
  if (!isOpen) return null;

  const joinUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/watch/${roomCode}`
    : `https://omnicast.app/watch/${roomCode}`;

  const handleCopy = () => {
    navigator.clipboard.writeText(joinUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <div className="relative w-full max-w-sm p-6 bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl flex flex-col items-center text-center">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
        <h3 className="text-xl font-bold text-white mb-1">Scan to Watch</h3>
        <p className="text-sm text-zinc-400 mb-6">Point your phone or TV camera to join</p>
        <div className="p-4 bg-white rounded-2xl shadow-inner mb-6">
          <QRCodeSVG value={joinUrl} size={220} level="M" />
        </div>
        <div className="w-full bg-zinc-800/80 p-3 rounded-xl flex items-center justify-between mb-3">
          <div className="text-left mr-2">
            <p className="text-xs text-zinc-400">Room PIN</p>
            <p className="text-xl font-mono font-bold text-indigo-400 tracking-widest">{roomCode}</p>
          </div>
          <button
            onClick={handleCopy}
            className="flex items-center gap-1.5 px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold transition-colors"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copied' : 'Copy Link'}
          </button>
        </div>

        {/* 📺 Smart TV Quick Link */}
        <div className="w-full bg-indigo-950/40 border border-indigo-500/30 rounded-xl p-2.5 text-xs text-zinc-300 flex flex-col gap-1 text-left">
          <div className="font-semibold text-indigo-300 flex items-center gap-1.5">
            <span>📺 Smart TV Quick URL:</span>
          </div>
          <p className="text-[11px] text-zinc-400">
            TV browser me type karein: <span className="font-mono text-white font-bold bg-zinc-800 px-1.5 py-0.5 rounded">is.gd/castscreen</span>
          </p>
        </div>
      </div>
    </div>
  );
}

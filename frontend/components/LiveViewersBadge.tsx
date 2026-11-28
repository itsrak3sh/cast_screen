'use client';

import React from 'react';
import { Users } from 'lucide-react';

export function LiveViewersBadge({ count }: { count: number }) {
  return (
    <div className="flex items-center gap-2 px-3 py-1.5 bg-emerald-500/10 border border-emerald-500/20 rounded-full text-emerald-400 text-xs font-medium">
      <span className="relative flex h-2 w-2">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
      </span>
      <Users className="w-3.5 h-3.5" />
      <span>{count} {count === 1 ? 'Screen' : 'Screens'} Live</span>
    </div>
  );
}

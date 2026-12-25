import React from 'react';
import { Aperture } from 'lucide-react';

export function Logo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const iconSize = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-6 h-6' : 'w-5 h-5';
  const boxSize = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-11 h-11' : 'w-9 h-9';
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className={`${boxSize} rounded-xl bg-gradient-to-br from-brand-500 to-indigo-700 flex items-center justify-center text-white shadow-md shadow-brand-600/25`}>
        <Aperture className={iconSize} />
      </div>
      <span className={`${textSize} font-display font-bold tracking-tight text-slate-900 dark:text-white`}>
        Event<span className="text-brand-600 dark:text-brand-400">Lens</span>
      </span>
    </div>
  );
}

import React from 'react';
import { Flame, Play, RotateCcw, Sparkles, Trophy, Zap } from 'lucide-react';
import type { GameStatus, HudSnapshot } from '../types/game';

interface GameModalsProps {
  status: GameStatus;
  hud: HudSnapshot;
  isNewBest: boolean;
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
}

export const GameModals: React.FC<GameModalsProps> = ({
  status,
  hud,
  isNewBest,
  onStart,
  onResume,
  onRestart,
}) => {
  if (status === 'playing' || status === 'crashing') {
    return null;
  }

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/35 px-4 backdrop-blur-[3px]">
      {status === 'idle' && (
        <div className="w-full max-w-md rounded-3xl border border-cyan-400/30 bg-[#0d061f]/75 p-6 text-center shadow-[0_24px_80px_rgba(0,0,0,0.75)] backdrop-blur-xl sm:p-8">
          <div className="mx-auto mb-3 inline-flex items-center gap-1.5 rounded-full border border-fuchsia-400/35 bg-fuchsia-500/15 px-3 py-1 text-[11px] font-semibold tracking-[0.2em] text-fuchsia-200 uppercase">
            <Sparkles className="h-3.5 w-3.5 text-fuchsia-300" />
            Synthwave Arcade
          </div>

          <h1 className="font-display bg-gradient-to-r from-cyan-300 via-white to-fuchsia-400 bg-clip-text text-4xl font-black tracking-wider text-transparent drop-shadow-[0_0_24px_rgba(34,211,238,0.45)] sm:text-5xl">
            NEON DRIFT
          </h1>
          <p className="mt-2 text-sm text-slate-300 sm:text-base">
            Weave past laser barriers, skim close for near-miss combos, and ignite Nitro Overdrive.
          </p>

          {hud.bestScore > 0 && (
            <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-amber-300/35 bg-amber-400/10 px-4 py-1.5 text-xs font-semibold text-amber-200">
              <Trophy className="h-3.5 w-3.5 text-amber-300" />
              BEST SCORE:
              <span className="font-display font-bold tabular-nums text-white">
                {hud.bestScore.toLocaleString()}
              </span>
            </div>
          )}

          <div className="mt-5 grid grid-cols-3 gap-2 text-left">
            <div className="rounded-xl border border-white/10 bg-white/5 p-2.5">
              <div className="text-[10px] font-bold tracking-wider text-cyan-300 uppercase">
                Steer
              </div>
              <div className="mt-0.5 text-xs text-slate-200">
                A/D, Arrows, or Tap Sides
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-2.5">
              <div className="flex items-center gap-1 text-[10px] font-bold tracking-wider text-amber-300 uppercase">
                <Flame className="h-3 w-3" />
                Near-Miss
              </div>
              <div className="mt-0.5 text-xs text-slate-200">
                +50 pts &amp; up to x5
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-2.5">
              <div className="flex items-center gap-1 text-[10px] font-bold tracking-wider text-fuchsia-300 uppercase">
                <Zap className="h-3 w-3" />
                Overdrive
              </div>
              <div className="mt-0.5 text-xs text-slate-200">
                Space at 100% Boost
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onStart}
            className="animate-pulse-glow mt-6 flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 via-sky-500 to-fuchsia-500 px-6 py-3.5 font-display text-base font-extrabold tracking-widest text-slate-950 uppercase transition hover:brightness-110 active:scale-[0.98]"
          >
            <Play className="h-5 w-5 fill-current" />
            Start Drift
          </button>
        </div>
      )}

      {status === 'paused' && (
        <div className="w-full max-w-sm rounded-3xl border border-cyan-400/30 bg-[#0d061f]/80 p-6 text-center shadow-[0_24px_80px_rgba(0,0,0,0.75)] backdrop-blur-xl sm:p-7">
          <div className="font-display text-2xl font-extrabold tracking-widest text-cyan-200 uppercase">
            Paused
          </div>
          <p className="mt-1 text-sm text-slate-300">
            Current Score:{' '}
            <span className="font-display font-bold text-white tabular-nums">
              {hud.score.toLocaleString()}
            </span>
          </p>

          <div className="mt-6 flex flex-col gap-3">
            <button
              type="button"
              onClick={onResume}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-blue-500 px-5 py-3 font-display text-sm font-extrabold tracking-widest text-slate-950 uppercase shadow-[0_0_24px_rgba(34,211,238,0.45)] transition hover:brightness-110 active:scale-[0.98]"
            >
              <Play className="h-4 w-4 fill-current" />
              Resume Drift
            </button>
            <button
              type="button"
              onClick={onRestart}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-5 py-2.5 font-display text-xs font-bold tracking-widest text-slate-200 uppercase transition hover:bg-white/15 active:scale-[0.98]"
            >
              <RotateCcw className="h-4 w-4" />
              Restart Run
            </button>
          </div>
        </div>
      )}

      {status === 'gameover' && (
        <div className="w-full max-w-md rounded-3xl border border-rose-400/35 bg-[#0d061f]/80 p-6 text-center shadow-[0_24px_80px_rgba(0,0,0,0.8)] backdrop-blur-xl sm:p-8">
          {isNewBest ? (
            <div className="mx-auto mb-2 inline-flex items-center gap-1.5 rounded-full border border-amber-300/50 bg-amber-400/20 px-3 py-1 text-[11px] font-bold tracking-widest text-amber-200 uppercase">
              <Trophy className="h-3.5 w-3.5 text-amber-300" />
              New Personal Best!
            </div>
          ) : (
            <div className="mx-auto mb-2 inline-flex items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/15 px-3 py-1 text-[11px] font-bold tracking-widest text-rose-200 uppercase">
              Run Terminated
            </div>
          )}

          <h2 className="font-display text-3xl font-black tracking-wider text-white uppercase sm:text-4xl">
            Game Over
          </h2>

          <div className="mt-5 grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl border border-cyan-400/25 bg-slate-900/60 p-3">
              <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                Final Score
              </div>
              <div className="mt-1 font-display text-lg font-extrabold text-cyan-200 tabular-nums sm:text-xl">
                {hud.score.toLocaleString()}
              </div>
            </div>

            <div className="rounded-2xl border border-amber-400/25 bg-slate-900/60 p-3">
              <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                Best Score
              </div>
              <div className="mt-1 font-display text-lg font-extrabold text-amber-200 tabular-nums sm:text-xl">
                {hud.bestScore.toLocaleString()}
              </div>
            </div>

            <div className="rounded-2xl border border-fuchsia-400/25 bg-slate-900/60 p-3">
              <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                Near-Misses
              </div>
              <div className="mt-1 font-display text-lg font-extrabold text-fuchsia-200 tabular-nums sm:text-xl">
                {hud.nearMissCount}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onRestart}
            className="animate-pulse-glow mt-6 flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 via-sky-500 to-fuchsia-500 px-6 py-3.5 font-display text-base font-extrabold tracking-widest text-slate-950 uppercase transition hover:brightness-110 active:scale-[0.98]"
          >
            <RotateCcw className="h-5 w-5" />
            Play Again
          </button>
        </div>
      )}
    </div>
  );
};

import React from 'react';
import { Flame, Pause, Play, Volume2, VolumeX, Zap } from 'lucide-react';
import type { GameStatus, HudSnapshot } from '../types/game';

interface HudOverlayProps {
  hud: HudSnapshot;
  status: GameStatus;
  muted: boolean;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onTriggerBoost: () => void;
}

export const HudOverlay: React.FC<HudOverlayProps> = ({
  hud,
  status,
  muted,
  onTogglePause,
  onToggleMute,
  onTriggerBoost,
}) => {
  const boostReady = hud.boost >= 100 && !hud.overdriveActive;
  const showGameplayControls = status === 'playing' || status === 'paused';

  const multiplierStyles =
    hud.multiplier >= 5
      ? 'border-fuchsia-400/70 bg-fuchsia-500/25 text-fuchsia-200 shadow-[0_0_18px_rgba(232,121,249,0.55)]'
      : hud.multiplier >= 3
        ? 'border-amber-300/70 bg-amber-400/20 text-amber-200 shadow-[0_0_16px_rgba(250,204,21,0.45)]'
        : hud.multiplier >= 2
          ? 'border-cyan-300/60 bg-cyan-400/20 text-cyan-200 shadow-[0_0_14px_rgba(34,211,238,0.4)]'
          : 'border-white/20 bg-white/10 text-slate-200';

  return (
    <>
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex justify-center px-3 pt-3 sm:px-6 sm:pt-4">
        <div className="pointer-events-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-cyan-400/25 bg-slate-950/50 px-3.5 py-2.5 shadow-[0_8px_32px_rgba(0,0,0,0.5)] backdrop-blur-md sm:flex-nowrap sm:gap-4 sm:px-5 sm:py-3">
          {/* Left: Boost Progress Bar */}
          <button
            type="button"
            onClick={onTriggerBoost}
            disabled={!boostReady || status !== 'playing'}
            aria-label="Nitro Boost Meter"
            className={`group flex min-w-[130px] flex-1 flex-col gap-1 text-left transition sm:max-w-[230px] ${
              boostReady && status === 'playing'
                ? 'cursor-pointer'
                : 'cursor-default'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold tracking-wider uppercase">
              <span className="flex items-center gap-1 text-cyan-300">
                <Zap className={`h-3.5 w-3.5 ${hud.overdriveActive || boostReady ? 'animate-pulse text-cyan-200' : 'text-cyan-400'}`} />
                {hud.overdriveActive ? 'OVERDRIVE' : boostReady ? 'BOOST READY' : 'BOOST'}
              </span>
              <span className="font-display tabular-nums text-cyan-100">
                {hud.overdriveActive
                  ? `${hud.overdriveRemaining.toFixed(1)}s`
                  : `${hud.boost}%`}
              </span>
            </div>

            <div
              className={`relative h-2.5 w-full overflow-hidden rounded-full border bg-slate-900/80 ${
                hud.overdriveActive
                  ? 'border-cyan-200/80 shadow-[0_0_16px_rgba(34,211,238,0.85)]'
                  : boostReady
                    ? 'border-cyan-300/80 shadow-[0_0_14px_rgba(34,211,238,0.65)]'
                    : 'border-white/15'
              }`}
            >
              <div
                className={`h-full rounded-full transition-[width] duration-75 ${
                  hud.overdriveActive
                    ? 'animate-overdrive-bar bg-gradient-to-r from-white via-cyan-300 to-blue-400'
                    : boostReady
                      ? 'animate-overdrive-bar bg-gradient-to-r from-cyan-400 via-sky-300 to-blue-500'
                      : 'bg-gradient-to-r from-cyan-400 to-blue-500'
                }`}
                style={{ width: `${Math.max(0, Math.min(100, hud.boost))}%` }}
              />
            </div>
          </button>

          {/* Center: Score & Multiplier Badge */}
          <div className="flex items-center gap-2.5 sm:gap-4">
            <div className="flex flex-col items-end sm:items-center">
              <span className="text-[10px] font-semibold tracking-[0.2em] text-slate-400 uppercase">
                Score
              </span>
              <span className="font-display text-lg font-extrabold tracking-wide text-white tabular-nums drop-shadow-[0_0_10px_rgba(34,211,238,0.45)] sm:text-2xl">
                {hud.score.toLocaleString()}
              </span>
            </div>

            <div
              className={`flex items-center gap-1 rounded-xl border px-2.5 py-1 transition-all duration-200 ${multiplierStyles}`}
            >
              <Flame className="h-3.5 w-3.5" />
              <span className="font-display text-xs font-extrabold tracking-wider sm:text-sm">
                x{hud.multiplier}
              </span>
              {hud.overdriveActive && (
                <span className="ml-0.5 rounded bg-cyan-300/30 px-1 py-0.5 font-display text-[10px] font-bold text-white">
                  2X
                </span>
              )}
            </div>
          </div>

          {/* Right: Pause & SFX Mute Controls */}
          <div className="flex items-center gap-2">
            {showGameplayControls && (
              <button
                type="button"
                onClick={onTogglePause}
                aria-label={status === 'paused' ? 'Resume game' : 'Pause game'}
                title={status === 'paused' ? 'Resume (P / Esc)' : 'Pause (P / Esc)'}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-white/15 bg-white/10 text-cyan-100 transition hover:border-cyan-400/50 hover:bg-cyan-400/20 active:scale-95"
              >
                {status === 'paused' ? (
                  <Play className="h-4 w-4 fill-current" />
                ) : (
                  <Pause className="h-4 w-4" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
              title={muted ? 'Unmute SFX' : 'Mute SFX'}
              className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border transition active:scale-95 ${
                muted
                  ? 'border-rose-400/35 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                  : 'border-white/15 bg-white/10 text-cyan-100 hover:border-cyan-400/50 hover:bg-cyan-400/20'
              }`}
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile & Quick-Tap Boost Overdrive Pill when 100% charged */}
      {status === 'playing' && boostReady && (
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-20 flex justify-center px-4">
          <button
            type="button"
            onClick={onTriggerBoost}
            className="pointer-events-auto animate-pulse-glow flex cursor-pointer items-center gap-2 rounded-full border border-cyan-300/70 bg-gradient-to-r from-cyan-500/85 to-blue-600/85 px-6 py-2.5 font-display text-xs font-extrabold tracking-widest text-white uppercase backdrop-blur-md transition hover:scale-105 active:scale-95 sm:text-sm"
          >
            <Zap className="h-4 w-4 fill-current text-yellow-200" />
            Ignite Nitro Overdrive
            <span className="hidden rounded bg-black/30 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-100 sm:inline">
              SPACE
            </span>
          </button>
        </div>
      )}
    </>
  );
};

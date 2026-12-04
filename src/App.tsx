import { useCallback, useEffect, useRef, useState } from 'react';
import { synthSfx } from './audio/synthSfx';
import { GameCanvas } from './components/GameCanvas';
import { GameModals } from './components/GameModals';
import { HudOverlay } from './components/HudOverlay';
import type { GameStatus, HudSnapshot } from './types/game';

function readBestScore(): number {
  try {
    const val = Number(localStorage.getItem('neon_drift_best_score') || '0');
    return Number.isFinite(val) && val > 0 ? val : 0;
  } catch {
    return 0;
  }
}

export function App() {
  const [status, setStatus] = useState<GameStatus>('idle');
  const [runId, setRunId] = useState(0);
  const [boostTriggerId, setBoostTriggerId] = useState(0);
  const [muted, setMuted] = useState(false);
  const [isNewBest, setIsNewBest] = useState(false);
  const bestAtRunStartRef = useRef<number>(readBestScore());
  const [hud, setHud] = useState<HudSnapshot>(() => ({
    score: 0,
    bestScore: readBestScore(),
    boost: 0,
    multiplier: 1,
    nearMissCount: 0,
    overdriveActive: false,
    overdriveRemaining: 0,
  }));

  const startNewRun = useCallback(() => {
    synthSfx.unlock();
    synthSfx.playUiClick();
    bestAtRunStartRef.current = readBestScore();
    setIsNewBest(false);
    setRunId((id) => id + 1);
    setStatus('playing');
  }, []);

  const handleTogglePause = useCallback(() => {
    synthSfx.unlock();
    synthSfx.playUiClick();
    setStatus((prev) => {
      if (prev === 'playing') return 'paused';
      if (prev === 'paused') return 'playing';
      return prev;
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      synthSfx.setMuted(next);
      if (!next) {
        synthSfx.unlock();
        synthSfx.playUiClick();
      }
      return next;
    });
  }, []);

  const handleTriggerBoost = useCallback(() => {
    synthSfx.unlock();
    setBoostTriggerId((id) => id + 1);
  }, []);

  const handleCrashComplete = useCallback((finalSnapshot: HudSnapshot) => {
    const beatRecord = finalSnapshot.score > 0 && finalSnapshot.score > bestAtRunStartRef.current;
    setIsNewBest(beatRecord);
    setHud(finalSnapshot);
    setStatus('gameover');
  }, []);

  // Allow Enter to start / restart cleanly from modal screens
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && (status === 'idle' || status === 'gameover')) {
        e.preventDefault();
        startNewRun();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [status, startNewRun]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#080314]">
      <GameCanvas
        status={status}
        runId={runId}
        boostTriggerId={boostTriggerId}
        onHudUpdate={setHud}
        onCrashComplete={handleCrashComplete}
        onTogglePause={handleTogglePause}
      />

      <HudOverlay
        hud={hud}
        status={status}
        muted={muted}
        onTogglePause={handleTogglePause}
        onToggleMute={handleToggleMute}
        onTriggerBoost={handleTriggerBoost}
      />

      <GameModals
        status={status}
        hud={hud}
        isNewBest={isNewBest}
        onStart={startNewRun}
        onResume={handleTogglePause}
        onRestart={startNewRun}
      />
    </main>
  );
}

export default App;

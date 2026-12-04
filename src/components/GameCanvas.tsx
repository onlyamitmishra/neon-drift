import React, { useEffect, useRef } from 'react';
import { synthSfx } from '../audio/synthSfx';
import type {
  CityBuilding,
  FloatingPopup,
  GameStatus,
  HudSnapshot,
  NitroOrb,
  Particle,
  RoadBarrier,
  ShockwaveRing,
  SpeedLine,
} from '../types/game';

interface GameCanvasProps {
  status: GameStatus;
  runId: number;
  boostTriggerId: number;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onCrashComplete: (finalSnapshot: HudSnapshot) => void;
  onTogglePause: () => void;
}

const PLAYER_Z = 0.84;
const OVERDRIVE_DURATION = 4.0;
const CRASH_DURATION = 0.25;
const NEAR_MISS_THRESHOLD_PX = 25;
const MAX_TILT_DEG = 14;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function createCitySkyline(): CityBuilding[] {
  const buildings: CityBuilding[] = [];
  const palette = ['#22d3ee', '#e879f9', '#f43f5e', '#a855f7'];
  for (let i = 0; i < 22; i++) {
    const side: -1 | 1 = i % 2 === 0 ? -1 : 1;
    const step = Math.floor(i / 2);
    buildings.push({
      side,
      offsetX: 0.14 + step * 0.08 + (i % 3) * 0.015,
      width: 0.045 + ((i * 7) % 5) * 0.011,
      height: 0.05 + ((i * 13) % 7) * 0.022,
      windowsRows: 3 + (i % 4),
      windowsCols: 2 + (i % 3),
      accentColor: palette[i % palette.length],
    });
  }
  return buildings;
}

function createStars(): Array<{ x: number; y: number; r: number; phase: number; speed: number }> {
  const stars = [];
  for (let i = 0; i < 85; i++) {
    stars.push({
      x: (Math.sin(i * 12.9898) * 43758.5453) % 1,
      y: Math.abs((Math.cos(i * 78.233) * 19341.23) % 1) * 0.36,
      r: 0.6 + (i % 3) * 0.55,
      phase: i * 0.7,
      speed: 1.5 + (i % 4) * 0.6,
    });
  }
  return stars.map((s) => ({ ...s, x: Math.abs(s.x) }));
}

function createSpeedLines(): SpeedLine[] {
  const lines: SpeedLine[] = [];
  for (let i = 0; i < 42; i++) {
    const angle = (i / 42) * Math.PI * 2 + (Math.random() - 0.5) * 0.12;
    lines.push({
      angle,
      distance: 0.32 + Math.random() * 0.45,
      length: 55 + Math.random() * 110,
      speed: 1.2 + Math.random() * 1.4,
      width: 1.4 + Math.random() * 2.2,
      color: i % 3 === 0 ? '#ffffff' : '#22d3ee',
    });
  }
  return lines;
}

export const GameCanvas: React.FC<GameCanvasProps> = ({
  status,
  runId,
  boostTriggerId,
  onHudUpdate,
  onCrashComplete,
  onTogglePause,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const statusRef = useRef<GameStatus>(status);
  statusRef.current = status;

  const callbacksRef = useRef({ onHudUpdate, onCrashComplete, onTogglePause });
  callbacksRef.current = { onHudUpdate, onCrashComplete, onTogglePause };

  // Mutable simulation state held in ref for zero-GC 60fps loop
  const simRef = useRef({
    carX: 0,
    targetX: 0,
    tiltDeg: 0,
    gridOffset: 0,
    elapsed: 0,
    distanceScore: 0,
    bonusScore: 0,
    bestScore: 0,
    boost: 0,
    multiplier: 1,
    nearMissCount: 0,
    overdriveActive: false,
    overdriveRemaining: 0,
    fovZoom: 0,
    isCrashing: false,
    crashTimer: 0,
    shakeX: 0,
    shakeY: 0,
    spawnBarrierTimer: 0.85,
    spawnOrbTimer: 1.3,
    nextEntityId: 1,
    barriers: [] as RoadBarrier[],
    orbs: [] as NitroOrb[],
    particles: [] as Particle[],
    popups: [] as FloatingPopup[],
    rings: [] as ShockwaveRing[],
    speedLines: createSpeedLines(),
    buildings: createCitySkyline(),
    stars: createStars(),
    lastHudSyncTime: 0,
    keys: { left: false, right: false },
    pointerSteer: 0 as -1 | 0 | 1,
    activePointers: new Map<number, -1 | 1>(),
    carHidden: false,
  });

  // Load persisted best score once
  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem('neon_drift_best_score') || '0');
      if (!Number.isNaN(saved) && saved > 0) {
        simRef.current.bestScore = saved;
      }
    } catch {
      // Ignore storage failures
    }
  }, []);

  // Reset simulation state whenever a new run begins
  useEffect(() => {
    if (runId === 0) return;
    const sim = simRef.current;
    sim.carX = 0;
    sim.targetX = 0;
    sim.tiltDeg = 0;
    sim.elapsed = 0;
    sim.distanceScore = 0;
    sim.bonusScore = 0;
    sim.boost = 0;
    sim.multiplier = 1;
    sim.nearMissCount = 0;
    sim.overdriveActive = false;
    sim.overdriveRemaining = 0;
    sim.fovZoom = 0;
    sim.isCrashing = false;
    sim.crashTimer = 0;
    sim.shakeX = 0;
    sim.shakeY = 0;
    sim.spawnBarrierTimer = 0.7;
    sim.spawnOrbTimer = 1.1;
    sim.barriers = [];
    sim.orbs = [];
    sim.particles = [];
    sim.popups = [];
    sim.rings = [];
    sim.carHidden = false;
    sim.pointerSteer = 0;
    sim.activePointers.clear();

    callbacksRef.current.onHudUpdate({
      score: 0,
      bestScore: sim.bestScore,
      boost: 0,
      multiplier: 1,
      nearMissCount: 0,
      overdriveActive: false,
      overdriveRemaining: 0,
    });
  }, [runId]);

  const tryActivateOverdrive = () => {
    const sim = simRef.current;
    if (statusRef.current !== 'playing') return;
    if (sim.boost >= 100 && !sim.overdriveActive) {
      sim.overdriveActive = true;
      sim.overdriveRemaining = OVERDRIVE_DURATION;
      synthSfx.playBoostIgnition();
      sim.popups.push({
        id: sim.nextEntityId++,
        text: 'NITRO OVERDRIVE!',
        subText: '2X SCORE • INVINCIBLE',
        x: 0.5,
        y: 0.48,
        life: 0,
        maxLife: 1.25,
        color: '#22d3ee',
      });
    }
  };

  // Trigger overdrive from HUD button tap
  useEffect(() => {
    if (boostTriggerId > 0) {
      tryActivateOverdrive();
    }
  }, [boostTriggerId]);

  // Keyboard controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const sim = simRef.current;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        sim.keys.left = true;
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        sim.keys.right = true;
      } else if (e.code === 'Space') {
        if (statusRef.current === 'playing') {
          e.preventDefault();
          tryActivateOverdrive();
        }
      } else if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (statusRef.current === 'playing' || statusRef.current === 'paused') {
          e.preventDefault();
          callbacksRef.current.onTogglePause();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const sim = simRef.current;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        sim.keys.left = false;
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        sim.keys.right = false;
      }
    };

    const onBlur = () => {
      simRef.current.keys.left = false;
      simRef.current.keys.right = false;
      simRef.current.pointerSteer = 0;
      simRef.current.activePointers.clear();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // Main 60fps requestAnimationFrame loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const projectRoad = (z: number, w: number, h: number, fovZoom: number) => {
      const horizonY = h * (0.37 - fovZoom * 0.025);
      const bottomY = h + 10;
      const topHalfW = Math.max(14, w * (0.024 + fovZoom * 0.008));
      const bottomHalfW = Math.min(w * (0.45 + fovZoom * 0.05), 540);
      const t = Math.pow(Math.max(0, z), 2.15);
      const y = lerp(horizonY, bottomY, t);
      const halfW = lerp(topHalfW, bottomHalfW, t);
      const scale = halfW / bottomHalfW;
      return { y, halfW, scale, horizonY, bottomHalfW };
    };

    const spawnCrashParticles = (x: number, y: number) => {
      const sim = simRef.current;
      const colors = ['#22d3ee', '#67e8f9', '#f43f5e', '#fb7185', '#facc15', '#ffffff'];
      for (let i = 0; i < 40; i++) {
        const angle = (Math.PI * 2 * i) / 40 + (Math.random() - 0.5) * 0.25;
        const speed = 150 + Math.random() * 440;
        const color = colors[i % colors.length];
        sim.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 70,
          size: 3 + Math.random() * 6,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.45,
          color,
          glowColor: color,
          shape: 'shard',
          angle: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 14,
        });
      }
      sim.rings.push({
        x,
        y,
        radius: 12,
        maxRadius: 210,
        life: 0,
        maxLife: 0.38,
        color: '#f43f5e',
      });
    };

    const spawnBarrierShatter = (x: number, y: number) => {
      const sim = simRef.current;
      const colors = ['#f43f5e', '#fb7185', '#22d3ee', '#ffffff'];
      for (let i = 0; i < 24; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 130 + Math.random() * 340;
        const color = colors[i % colors.length];
        sim.particles.push({
          x: x + (Math.random() - 0.5) * 60,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 60,
          size: 3 + Math.random() * 5,
          life: 0,
          maxLife: 0.35 + Math.random() * 0.3,
          color,
          glowColor: color,
          shape: 'shard',
          angle: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 16,
        });
      }
      sim.rings.push({
        x,
        y,
        radius: 10,
        maxRadius: 130,
        life: 0,
        maxLife: 0.3,
        color: '#22d3ee',
      });
    };

    const spawnNearMissFX = (x: number, y: number, bonusAdded: number, newMult: number) => {
      const sim = simRef.current;
      sim.rings.push({
        x,
        y,
        radius: 14,
        maxRadius: 115,
        life: 0,
        maxLife: 0.42,
        color: '#facc15',
      });
      for (let i = 0; i < 16; i++) {
        const angle = -Math.PI * 0.15 - Math.random() * Math.PI * 0.7;
        const speed = 90 + Math.random() * 190;
        sim.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 2.5 + Math.random() * 3,
          life: 0,
          maxLife: 0.35 + Math.random() * 0.25,
          color: '#fde047',
          glowColor: '#facc15',
          shape: 'circle',
        });
      }
      const w = window.innerWidth;
      const h = window.innerHeight;
      sim.popups.push({
        id: sim.nextEntityId++,
        text: 'NEAR MISS +50!',
        subText: `x${newMult} MULTIPLIER (+${bonusAdded})`,
        x: x / w,
        y: (y - 36) / h,
        life: 0,
        maxLife: 1.05,
        color: '#fde047',
      });
    };

    const spawnOrbPickupFX = (x: number, y: number, ptsAdded: number) => {
      const sim = simRef.current;
      sim.rings.push({
        x,
        y,
        radius: 8,
        maxRadius: 72,
        life: 0,
        maxLife: 0.32,
        color: '#22d3ee',
      });
      for (let i = 0; i < 14; i++) {
        const angle = (Math.PI * 2 * i) / 14;
        const speed = 80 + Math.random() * 150;
        sim.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 2.5 + Math.random() * 2.5,
          life: 0,
          maxLife: 0.35 + Math.random() * 0.2,
          color: '#67e8f9',
          glowColor: '#22d3ee',
          shape: 'circle',
        });
      }
      const w = window.innerWidth;
      const h = window.innerHeight;
      sim.popups.push({
        id: sim.nextEntityId++,
        text: `+${ptsAdded}`,
        subText: '+20% BOOST',
        x: x / w,
        y: (y - 24) / h,
        life: 0,
        maxLife: 0.85,
        color: '#67e8f9',
      });
    };

    const updateSimulation = (dt: number, nowSec: number, w: number, h: number) => {
      const sim = simRef.current;
      const currentStatus = statusRef.current;

      if (currentStatus === 'paused') return;

      // Idle cruise mode for Start Screen / Game Over backdrop
      if (currentStatus === 'idle' || currentStatus === 'gameover') {
        sim.elapsed += dt;
        sim.gridOffset = (sim.gridOffset + dt * 0.42) % 1;
        sim.carX = Math.sin(sim.elapsed * 0.7) * 0.22;
        sim.tiltDeg = Math.cos(sim.elapsed * 0.7) * 5.5;
        sim.fovZoom = lerp(sim.fovZoom, 0, 1 - Math.exp(-6 * dt));

        // Emit gentle thruster sparks while cruising on start screen
        if (currentStatus === 'idle') {
          const carProj = projectRoad(PLAYER_Z, w, h, sim.fovZoom);
          const carScreenX = w * 0.5 + sim.carX * carProj.halfW;
          const carScreenY = carProj.y;
          emitWheelAndThrusterParticles(carScreenX, carScreenY, carProj.scale, dt, false, 0);
          updateVisualFX(dt);
        } else {
          updateVisualFX(dt);
        }
        return;
      }

      // Crashing sequence: 250ms camera shake + shatter particles
      if (sim.isCrashing || currentStatus === 'crashing') {
        sim.crashTimer += dt;
        const progress = clamp(sim.crashTimer / CRASH_DURATION, 0, 1);
        const amp = 9 * (1 - progress * 0.35);
        sim.shakeX = (Math.random() * 2 - 1) * amp;
        sim.shakeY = (Math.random() * 2 - 1) * amp;
        updateVisualFX(dt);

        if (sim.crashTimer >= CRASH_DURATION) {
          sim.isCrashing = false;
          sim.shakeX = 0;
          sim.shakeY = 0;
          const finalScore = Math.floor(sim.distanceScore + sim.bonusScore);
          if (finalScore > sim.bestScore) {
            sim.bestScore = finalScore;
            try {
              localStorage.setItem('neon_drift_best_score', String(finalScore));
            } catch {
              // Ignore storage errors
            }
          }
          callbacksRef.current.onCrashComplete({
            score: finalScore,
            bestScore: sim.bestScore,
            boost: Math.round(sim.boost),
            multiplier: sim.multiplier,
            nearMissCount: sim.nearMissCount,
            overdriveActive: false,
            overdriveRemaining: 0,
          });
        }
        return;
      }

      // Active Gameplay ('playing')
      sim.elapsed += dt;

      // Overdrive timer & FOV zoom
      if (sim.overdriveActive) {
        sim.overdriveRemaining = Math.max(0, sim.overdriveRemaining - dt);
        sim.boost = (sim.overdriveRemaining / OVERDRIVE_DURATION) * 100;
        if (sim.overdriveRemaining <= 0) {
          sim.overdriveActive = false;
          sim.boost = 0;
        }
      }
      sim.fovZoom = lerp(sim.fovZoom, sim.overdriveActive ? 1 : 0, 1 - Math.exp(-8 * dt));

      // Progressive speed curve (starts brisk, ramps up smoothly)
      const baseSpeed = 0.46 + Math.min(0.42, sim.elapsed * 0.0075);
      const speed = sim.overdriveActive ? baseSpeed * 1.48 : baseSpeed;
      sim.gridOffset = (sim.gridOffset + speed * 2.1 * dt) % 1;

      // Score accumulation (2x during overdrive)
      const scoreRate = 28 * sim.multiplier * (sim.overdriveActive ? 2 : 1);
      sim.distanceScore += scoreRate * dt;

      // Lateral steering + smooth lerp + +/-14 deg chassis tilt
      const keyDir = (sim.keys.right ? 1 : 0) - (sim.keys.left ? 1 : 0);
      const steerDir = keyDir !== 0 ? keyDir : sim.pointerSteer;
      const steerSpeed = 1.65;
      sim.targetX = clamp(sim.targetX + steerDir * steerSpeed * dt, -0.84, 0.84);

      const prevCarX = sim.carX;
      sim.carX = lerp(sim.carX, sim.targetX, 1 - Math.exp(-13.5 * dt));
      const lateralVel = (sim.carX - prevCarX) / Math.max(dt, 0.001);
      const desiredTilt = clamp(lateralVel * 9.5 + steerDir * 5.5, -MAX_TILT_DEG, MAX_TILT_DEG);
      sim.tiltDeg = lerp(sim.tiltDeg, desiredTilt, 1 - Math.exp(-14 * dt));

      // Project car geometry for accurate pixel-level collision & near-miss checks
      const carProj = projectRoad(PLAYER_Z, w, h, sim.fovZoom);
      const carCenterPx = w * 0.5 + sim.carX * carProj.halfW;
      const carHalfPx = clamp(carProj.scale * 42, 22, 50);
      const carLeftPx = carCenterPx - carHalfPx;
      const carRightPx = carCenterPx + carHalfPx;

      // Emit continuous cyan thruster glow + drift spark particles
      emitWheelAndThrusterParticles(carCenterPx, carProj.y, carProj.scale, dt, sim.overdriveActive, steerDir);

      // Update speed lines during Overdrive
      if (sim.overdriveActive) {
        for (const line of sim.speedLines) {
          line.distance += line.speed * dt * 1.45;
          if (line.distance > 1.15) {
            line.distance = 0.28 + Math.random() * 0.12;
          }
        }
      }

      // Spawn Barriers
      sim.spawnBarrierTimer -= dt;
      if (sim.spawnBarrierTimer <= 0) {
        const interval = Math.max(0.42, 1.08 - sim.elapsed * 0.011);
        sim.spawnBarrierTimer = (sim.overdriveActive ? interval * 0.8 : interval) * (0.85 + Math.random() * 0.3);

        const halfWidth = 0.16 + Math.random() * 0.11;
        const laneX = (Math.random() * 2 - 1) * (0.82 - halfWidth);
        sim.barriers.push({
          id: sim.nextEntityId++,
          laneX,
          halfWidth,
          z: 0.03,
          nearMissAwarded: false,
          shattered: false,
        });

        // Occasionally spawn a second complementary barrier later in difficulty with guaranteed gap
        if (sim.elapsed > 14 && Math.random() < 0.32) {
          const otherSide = laneX > 0 ? -0.52 - Math.random() * 0.18 : 0.52 + Math.random() * 0.18;
          if (Math.abs(otherSide - laneX) > halfWidth + 0.42) {
            sim.barriers.push({
              id: sim.nextEntityId++,
              laneX: otherSide,
              halfWidth: 0.16,
              z: 0.03,
              nearMissAwarded: false,
              shattered: false,
            });
          }
        }
      }

      // Spawn Cyan Nitro Orbs
      sim.spawnOrbTimer -= dt;
      if (sim.spawnOrbTimer <= 0) {
        sim.spawnOrbTimer = 1.15 + Math.random() * 0.85;
        let orbLaneX = (Math.random() * 2 - 1) * 0.76;
        // Nudge orb away from very recent barriers at the horizon
        for (const b of sim.barriers) {
          if (b.z < 0.18 && Math.abs(b.laneX - orbLaneX) < b.halfWidth + 0.18) {
            orbLaneX = b.laneX > 0 ? Math.max(-0.76, b.laneX - b.halfWidth - 0.25) : Math.min(0.76, b.laneX + b.halfWidth + 0.25);
          }
        }
        sim.orbs.push({
          id: sim.nextEntityId++,
          laneX: orbLaneX,
          z: 0.03,
          collected: false,
          pulsePhase: Math.random() * Math.PI * 2,
        });
      }

      // Update Barriers & Check Crash / Near-Miss
      let crashedThisFrame = false;
      for (let i = sim.barriers.length - 1; i >= 0; i--) {
        const b = sim.barriers[i];
        b.z += speed * dt;

        if (b.shattered || b.z > 1.15) {
          sim.barriers.splice(i, 1);
          continue;
        }

        const proj = projectRoad(b.z, w, h, sim.fovZoom);
        const barCenterPx = w * 0.5 + b.laneX * proj.halfW;
        const barHalfPx = b.halfWidth * proj.halfW;
        const barLeftPx = barCenterPx - barHalfPx;
        const barRightPx = barCenterPx + barHalfPx;

        // Z-band collision check
        if (Math.abs(b.z - PLAYER_Z) < 0.038) {
          const overlapsX = carRightPx > barLeftPx && carLeftPx < barRightPx;
          if (overlapsX) {
            if (sim.overdriveActive) {
              b.shattered = true;
              const smashPts = 100 * sim.multiplier * 2;
              sim.bonusScore += smashPts;
              synthSfx.playBarrierShatter();
              spawnBarrierShatter(barCenterPx, proj.y - 16);
              sim.popups.push({
                id: sim.nextEntityId++,
                text: `SHATTER +${smashPts}`,
                x: barCenterPx / w,
                y: (proj.y - 34) / h,
                life: 0,
                maxLife: 0.75,
                color: '#22d3ee',
              });
              continue;
            } else {
              // Crash!
              crashedThisFrame = true;
              sim.isCrashing = true;
              sim.carHidden = true;
              sim.crashTimer = 0;
              synthSfx.playCrash();
              spawnCrashParticles(carCenterPx, carProj.y - 14);
              break;
            }
          }
        }

        // Near-Miss check right as barrier passes behind car front without colliding
        if (!b.nearMissAwarded && b.z > PLAYER_Z + 0.038 && b.z < PLAYER_Z + 0.14) {
          const gapPx = Math.max(barLeftPx - carRightPx, carLeftPx - barRightPx);
          if (gapPx >= 0 && gapPx <= NEAR_MISS_THRESHOLD_PX) {
            b.nearMissAwarded = true;
            sim.nearMissCount += 1;
            sim.multiplier = Math.min(5, sim.multiplier + 1);
            const nearMissPts = 50 * sim.multiplier * (sim.overdriveActive ? 2 : 1);
            sim.bonusScore += nearMissPts;
            synthSfx.playNearMiss();
            const fxX = carCenterPx < barCenterPx ? carRightPx : carLeftPx;
            spawnNearMissFX(fxX, carProj.y - 18, nearMissPts, sim.multiplier);
          } else {
            // Mark checked so we don't re-evaluate on later frames
            b.nearMissAwarded = true;
          }
        }
      }

      if (crashedThisFrame) {
        // Trigger React transition to 'crashing' via immediate HUD update & internal state;
        // let's notify parent via onCrashComplete only after 250ms shake,
        // while still syncing score right away.
        callbacksRef.current.onHudUpdate({
          score: Math.floor(sim.distanceScore + sim.bonusScore),
          bestScore: sim.bestScore,
          boost: Math.round(sim.boost),
          multiplier: sim.multiplier,
          nearMissCount: sim.nearMissCount,
          overdriveActive: false,
          overdriveRemaining: 0,
        });
        return;
      }

      // Update Nitro Orbs & Check Pickup
      for (let i = sim.orbs.length - 1; i >= 0; i--) {
        const orb = sim.orbs[i];
        orb.z += speed * dt;
        orb.pulsePhase += dt * 7;

        if (orb.collected || orb.z > 1.12) {
          sim.orbs.splice(i, 1);
          continue;
        }

        if (Math.abs(orb.z - PLAYER_Z) < 0.052) {
          const proj = projectRoad(orb.z, w, h, sim.fovZoom);
          const orbX = w * 0.5 + orb.laneX * proj.halfW;
          const orbRadiusPx = clamp(proj.scale * 22, 10, 26);
          if (Math.abs(orbX - carCenterPx) < carHalfPx + orbRadiusPx + 8) {
            orb.collected = true;
            if (!sim.overdriveActive) {
              sim.boost = Math.min(100, sim.boost + 20);
            }
            const orbPts = 25 * sim.multiplier * (sim.overdriveActive ? 2 : 1);
            sim.bonusScore += orbPts;
            synthSfx.playOrbPickup();
            spawnOrbPickupFX(orbX, proj.y - orbRadiusPx, orbPts);
          }
        }
      }

      updateVisualFX(dt);

      // Sync React HUD at ~20Hz to keep DOM super light while Canvas runs at 60fps
      if (nowSec - sim.lastHudSyncTime > 0.05) {
        sim.lastHudSyncTime = nowSec;
        const currentScore = Math.floor(sim.distanceScore + sim.bonusScore);
        if (currentScore > sim.bestScore) {
          sim.bestScore = currentScore;
        }
        callbacksRef.current.onHudUpdate({
          score: currentScore,
          bestScore: sim.bestScore,
          boost: Math.round(sim.boost),
          multiplier: sim.multiplier,
          nearMissCount: sim.nearMissCount,
          overdriveActive: sim.overdriveActive,
          overdriveRemaining: sim.overdriveRemaining,
        });
      }
    };

    const emitWheelAndThrusterParticles = (
      carX: number,
      carY: number,
      scale: number,
      dt: number,
      overdrive: boolean,
      steerDir: number
    ) => {
      const sim = simRef.current;
      if (sim.particles.length > 220) return;

      const rate = overdrive ? 3.5 : 1.8;
      if (Math.random() > Math.min(1, dt * 60 * 0.65 * rate)) return;

      const wheelSpread = 28 * scale;
      for (const side of [-1, 1]) {
        // Thruster cyan glow ember
        sim.particles.push({
          x: carX + side * (11 * scale) + (Math.random() - 0.5) * 4,
          y: carY + 6 * scale,
          vx: (Math.random() - 0.5) * 28 - steerDir * 45,
          vy: 120 + Math.random() * 140 + (overdrive ? 110 : 0),
          size: (overdrive ? 4.2 : 3.0) * scale,
          life: 0,
          maxLife: 0.22 + Math.random() * 0.14,
          color: overdrive ? '#ffffff' : '#22d3ee',
          glowColor: '#22d3ee',
          shape: 'circle',
        });

        // Rear wheel drift sparks (stronger when steering)
        if (Math.abs(steerDir) > 0 || overdrive || Math.random() < 0.45) {
          sim.particles.push({
            x: carX + side * wheelSpread + (Math.random() - 0.5) * 5,
            y: carY + 10 * scale,
            vx: -steerDir * (60 + Math.random() * 90) + side * 22 + (Math.random() - 0.5) * 35,
            vy: 95 + Math.random() * 115,
            size: (Math.abs(steerDir) > 0 ? 2.8 : 2.0) * scale,
            life: 0,
            maxLife: 0.18 + Math.random() * 0.14,
            color: Math.abs(steerDir) > 0 ? '#67e8f9' : '#38bdf8',
            glowColor: '#22d3ee',
            shape: 'circle',
          });
        }
      }
    };

    const updateVisualFX = (dt: number) => {
      const sim = simRef.current;

      for (let i = sim.particles.length - 1; i >= 0; i--) {
        const p = sim.particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          sim.particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.shape === 'shard') {
          p.vy += 320 * dt;
          p.angle = (p.angle || 0) + (p.spin || 0) * dt;
        }
      }

      for (let i = sim.popups.length - 1; i >= 0; i--) {
        const pop = sim.popups[i];
        pop.life += dt;
        pop.y -= dt * 0.06;
        if (pop.life >= pop.maxLife) {
          sim.popups.splice(i, 1);
        }
      }

      for (let i = sim.rings.length - 1; i >= 0; i--) {
        const r = sim.rings[i];
        r.life += dt;
        if (r.life >= r.maxLife) {
          sim.rings.splice(i, 1);
          continue;
        }
        const t = r.life / r.maxLife;
        r.radius = lerp(10, r.maxRadius, 1 - Math.pow(1 - t, 2));
      }
    };

    const renderScene = (w: number, h: number) => {
      const sim = simRef.current;
      const horizonInfo = projectRoad(0, w, h, sim.fovZoom);
      const horizonY = horizonInfo.horizonY;
      const vanishX = w * 0.5;

      ctx.save();
      ctx.translate(sim.shakeX, sim.shakeY);

      // 1. Deep Midnight-Purple Sky
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 12);
      skyGrad.addColorStop(0, '#060211');
      skyGrad.addColorStop(0.48, '#14062b');
      skyGrad.addColorStop(0.82, '#2d0b4e');
      skyGrad.addColorStop(1, '#58136e');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(-16, -16, w + 32, horizonY + 32);

      // Twinkling Stars
      for (const s of sim.stars) {
        const alpha = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(sim.elapsed * s.speed + s.phase));
        ctx.fillStyle = `rgba(224, 242, 254, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Glowing Striped Retro Sun on Horizon
      const sunRadius = clamp(Math.min(w, h) * 0.165, 72, 165);
      const sunCenterY = horizonY - sunRadius * 0.14;

      // Outer atmospheric bloom
      const bloomGrad = ctx.createRadialGradient(
        vanishX,
        sunCenterY,
        sunRadius * 0.4,
        vanishX,
        sunCenterY,
        sunRadius * 2.1
      );
      bloomGrad.addColorStop(0, 'rgba(255, 65, 140, 0.42)');
      bloomGrad.addColorStop(0.5, 'rgba(192, 38, 211, 0.14)');
      bloomGrad.addColorStop(1, 'rgba(88, 19, 110, 0)');
      ctx.fillStyle = bloomGrad;
      ctx.beginPath();
      ctx.arc(vanishX, sunCenterY, sunRadius * 2.1, 0, Math.PI * 2);
      ctx.fill();

      // Sun disc clipped above horizon with retro horizontal stripe cutouts
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w, horizonY);
      ctx.clip();

      const sunGrad = ctx.createLinearGradient(0, sunCenterY - sunRadius, 0, sunCenterY + sunRadius);
      sunGrad.addColorStop(0, '#fff380');
      sunGrad.addColorStop(0.38, '#ff7b54');
      sunGrad.addColorStop(0.74, '#ff2a85');
      sunGrad.addColorStop(1, '#9d174d');

      ctx.fillStyle = sunGrad;
      ctx.beginPath();
      ctx.arc(vanishX, sunCenterY, sunRadius, 0, Math.PI * 2);
      ctx.fill();

      // Retro horizontal stripes slicing lower half of sun
      ctx.fillStyle = '#2d0b4e';
      for (let i = 0; i < 6; i++) {
        const t = i / 6;
        const stripeY = sunCenterY + sunRadius * (0.08 + t * 0.76);
        const stripeH = 2.2 + i * 1.9;
        ctx.fillRect(vanishX - sunRadius - 4, stripeY, sunRadius * 2 + 8, stripeH);
      }
      ctx.restore();

      // 3. Distant Synthwave Wireframe Mountains
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      const ridgePoints = [
        [0, 0.04],
        [0.08, 0.11],
        [0.16, 0.06],
        [0.25, 0.13],
        [0.34, 0.045],
        [0.42, 0.02],
        [0.58, 0.02],
        [0.66, 0.05],
        [0.75, 0.125],
        [0.84, 0.055],
        [0.92, 0.105],
        [1.0, 0.045],
      ];
      for (const [rx, ry] of ridgePoints) {
        ctx.lineTo(rx * w, horizonY - ry * h);
      }
      ctx.lineTo(w, horizonY);
      ctx.closePath();
      ctx.fillStyle = '#120529';
      ctx.fill();
      ctx.strokeStyle = 'rgba(217, 70, 239, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();

      // 4. Silhouette City Skyline along left and right horizon
      for (const b of sim.buildings) {
        const bx = vanishX + b.side * b.offsetX * w - (b.width * w) / 2;
        const bw = b.width * w;
        const bh = b.height * h;
        const by = horizonY - bh;

        ctx.fillStyle = '#090318';
        ctx.fillRect(bx, by, bw, bh);

        // Neon roof rim
        ctx.fillStyle = b.accentColor;
        ctx.globalAlpha = 0.55;
        ctx.fillRect(bx, by, bw, 1.8);

        // Tiny glowing synthwave windows
        const padX = bw * 0.18;
        const padY = bh * 0.14;
        const cellW = (bw - padX * 2) / b.windowsCols;
        const cellH = (bh - padY * 2) / b.windowsRows;
        ctx.globalAlpha = 0.35;
        for (let r = 0; r < b.windowsRows; r++) {
          for (let c = 0; c < b.windowsCols; c++) {
            if ((r + c) % 2 === 0) {
              ctx.fillRect(
                bx + padX + c * cellW + 1,
                by + padY + r * cellH + 1,
                Math.max(2, cellW * 0.55),
                Math.max(2, cellH * 0.45)
              );
            }
          }
        }
        ctx.globalAlpha = 1;
      }

      // 5. Ground Plane & 3D Perspective Neon Grid
      const groundGrad = ctx.createLinearGradient(0, horizonY, 0, h);
      groundGrad.addColorStop(0, '#1b0736');
      groundGrad.addColorStop(0.25, '#0d0421');
      groundGrad.addColorStop(1, '#060212');
      ctx.fillStyle = groundGrad;
      ctx.fillRect(-16, horizonY, w + 32, h - horizonY + 32);

      // Outer side desert grid (magenta wireframe extending left & right of highway)
      ctx.save();
      ctx.strokeStyle = 'rgba(217, 70, 239, 0.25)';
      ctx.lineWidth = 1;
      for (let i = -10; i <= 10; i++) {
        if (Math.abs(i) <= 1) continue;
        const topX = vanishX + i * horizonInfo.halfW * 1.4;
        const botX = vanishX + i * horizonInfo.bottomHalfW * 1.15;
        ctx.beginPath();
        ctx.moveTo(topX, horizonY);
        ctx.lineTo(botX, h + 10);
        ctx.stroke();
      }
      ctx.restore();

      // Highway asphalt surface
      const bottomProj = projectRoad(1.0, w, h, sim.fovZoom);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(vanishX - horizonInfo.halfW, horizonY);
      ctx.lineTo(vanishX + horizonInfo.halfW, horizonY);
      ctx.lineTo(vanishX + bottomProj.halfW, h + 10);
      ctx.lineTo(vanishX - bottomProj.halfW, h + 10);
      ctx.closePath();

      const roadGrad = ctx.createLinearGradient(0, horizonY, 0, h);
      roadGrad.addColorStop(0, '#190836');
      roadGrad.addColorStop(0.4, '#0f0626');
      roadGrad.addColorStop(1, '#070316');
      ctx.fillStyle = roadGrad;
      ctx.fill();
      ctx.restore();

      // Scrolling Horizontal Perspective Grid Lines (exponential Z-depth)
      const numGridRows = 18;
      for (let i = 0; i < numGridRows; i++) {
        const z = (i + sim.gridOffset) / numGridRows;
        const proj = projectRoad(z, w, h, sim.fovZoom);
        const alpha = 0.14 + Math.pow(z, 1.4) * 0.55;

        // Outer desert horizon-parallel line
        ctx.strokeStyle = `rgba(217, 70, 239, ${(alpha * 0.45).toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, proj.y);
        ctx.lineTo(w, proj.y);
        ctx.stroke();

        // Bright cyan/magenta road cross-grid line
        ctx.strokeStyle = sim.overdriveActive
          ? `rgba(103, 232, 249, ${(alpha * 0.95).toFixed(3)})`
          : `rgba(34, 211, 238, ${(alpha * 0.72).toFixed(3)})`;
        ctx.lineWidth = 1 + proj.scale * 1.4;
        ctx.beginPath();
        ctx.moveTo(vanishX - proj.halfW, proj.y);
        ctx.lineTo(vanishX + proj.halfW, proj.y);
        ctx.stroke();
      }

      // Vertical Highway Lane Lines
      const laneFractions = [-0.66, -0.33, 0, 0.33, 0.66];
      for (const frac of laneFractions) {
        ctx.strokeStyle =
          frac === 0
            ? 'rgba(232, 121, 249, 0.45)'
            : 'rgba(34, 211, 238, 0.28)';
        ctx.lineWidth = frac === 0 ? 1.8 : 1.2;
        ctx.beginPath();
        ctx.moveTo(vanishX + frac * horizonInfo.halfW, horizonY);
        ctx.lineTo(vanishX + frac * bottomProj.halfW, h + 10);
        ctx.stroke();
      }

      // Glowing Highway Side Rails
      ctx.save();
      ctx.shadowColor = sim.overdriveActive ? '#67e8f9' : '#e879f9';
      ctx.shadowBlur = 16;
      ctx.strokeStyle = sim.overdriveActive ? '#67e8f9' : '#f0abfc';
      ctx.lineWidth = 3.2;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(vanishX + side * horizonInfo.halfW, horizonY);
        ctx.lineTo(vanishX + side * bottomProj.halfW, h + 10);
        ctx.stroke();
      }
      ctx.restore();

      // Horizon Neon Glow Strip
      ctx.save();
      ctx.shadowColor = '#f472b6';
      ctx.shadowBlur = 18;
      ctx.strokeStyle = '#f472b6';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      ctx.lineTo(w, horizonY);
      ctx.stroke();
      ctx.restore();

      // 6. Depth-sorted Road Entities (Barriers & Nitro Orbs) from far to near
      type RenderItem =
        | { kind: 'barrier'; z: number; data: RoadBarrier }
        | { kind: 'orb'; z: number; data: NitroOrb };

      const items: RenderItem[] = [];
      for (const b of sim.barriers) items.push({ kind: 'barrier', z: b.z, data: b });
      for (const o of sim.orbs) items.push({ kind: 'orb', z: o.z, data: o });
      items.sort((a, b) => a.z - b.z);

      for (const item of items) {
        if (item.kind === 'barrier') {
          drawLaserBarrier(item.data, w, h, sim.fovZoom);
        } else {
          drawNitroOrb(item.data, w, h, sim.fovZoom);
        }
      }

      // 7. Shockwave Rings (behind/around car)
      for (const r of sim.rings) {
        const alpha = 1 - r.life / r.maxLife;
        ctx.save();
        ctx.strokeStyle = r.color;
        ctx.globalAlpha = alpha * 0.85;
        ctx.lineWidth = 3 * alpha + 1;
        ctx.shadowColor = r.color;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.ellipse(r.x, r.y, r.radius, r.radius * 0.45, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 8. Particles (thruster glow, drift sparks, shatter shards)
      for (const p of sim.particles) {
        const alpha = 1 - p.life / p.maxLife;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.glowColor;
        ctx.shadowBlur = 10;

        if (p.shape === 'shard') {
          ctx.translate(p.x, p.y);
          ctx.rotate(p.angle || 0);
          ctx.beginPath();
          ctx.moveTo(-p.size, -p.size * 0.5);
          ctx.lineTo(p.size, 0);
          ctx.lineTo(-p.size * 0.4, p.size * 0.8);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.4 + alpha * 0.6), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 9. Player Cyber-Car
      if (!sim.carHidden) {
        const carProj = projectRoad(PLAYER_Z, w, h, sim.fovZoom);
        const carScreenX = vanishX + sim.carX * carProj.halfW;
        drawCyberCar(
          carScreenX,
          carProj.y,
          carProj.scale,
          sim.tiltDeg,
          sim.overdriveActive,
          sim.elapsed
        );
      }

      // 10. Radial Cyan/White Speed Lines along screen edges during Nitro Overdrive
      if (sim.overdriveActive) {
        drawOverdriveSpeedLines(w, h, sim.speedLines, sim.overdriveRemaining);
      }

      // 11. Floating Popups ("NEAR MISS +50!", "+25", "NITRO OVERDRIVE!")
      for (const pop of sim.popups) {
        const progress = pop.life / pop.maxLife;
        const alpha = progress < 0.2 ? progress / 0.2 : 1 - (progress - 0.2) / 0.8;
        const px = pop.x * w;
        const py = pop.y * h;
        ctx.save();
        ctx.globalAlpha = clamp(alpha, 0, 1);
        ctx.textAlign = 'center';
        ctx.shadowColor = pop.color;
        ctx.shadowBlur = 16;
        ctx.fillStyle = pop.color;
        ctx.font = '800 22px "Orbitron", sans-serif';
        ctx.fillText(pop.text, px, py);
        if (pop.subText) {
          ctx.font = '700 12px "Space Grotesk", sans-serif';
          ctx.fillStyle = '#ffffff';
          ctx.fillText(pop.subText, px, py + 18);
        }
        ctx.restore();
      }

      ctx.restore();
    };

    const drawLaserBarrier = (b: RoadBarrier, w: number, h: number, fovZoom: number) => {
      const proj = projectRoad(b.z, w, h, fovZoom);
      const cx = w * 0.5 + b.laneX * proj.halfW;
      const halfPx = b.halfWidth * proj.halfW;
      const barH = Math.max(8, 38 * proj.scale);
      const pillarW = Math.max(4, 10 * proj.scale);
      const leftX = cx - halfPx;
      const rightX = cx + halfPx;
      const topY = proj.y - barH;
      const alpha = clamp(b.z * 4.5, 0.15, 1);

      ctx.save();
      ctx.globalAlpha = alpha;

      // Ground danger reflection
      const floorGrad = ctx.createLinearGradient(0, proj.y - 6, 0, proj.y + 16 * proj.scale);
      floorGrad.addColorStop(0, 'rgba(244, 63, 94, 0.42)');
      floorGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(leftX, proj.y - 4, halfPx * 2, 18 * proj.scale);

      // Semi-transparent plasma energy curtain
      const curtainGrad = ctx.createLinearGradient(0, topY, 0, proj.y);
      curtainGrad.addColorStop(0, 'rgba(251, 113, 133, 0.25)');
      curtainGrad.addColorStop(0.5, 'rgba(244, 63, 94, 0.45)');
      curtainGrad.addColorStop(1, 'rgba(244, 63, 94, 0.18)');
      ctx.fillStyle = curtainGrad;
      ctx.fillRect(leftX, topY, halfPx * 2, barH);

      // Horizontal glowing laser beams
      ctx.shadowColor = '#f43f5e';
      ctx.shadowBlur = 16 * proj.scale + 4;
      ctx.strokeStyle = '#fda4af';
      ctx.lineWidth = Math.max(1.5, 3.2 * proj.scale);
      for (const ratio of [0.22, 0.55, 0.85]) {
        const ly = topY + barH * ratio;
        ctx.beginPath();
        ctx.moveTo(leftX, ly);
        ctx.lineTo(rightX, ly);
        ctx.stroke();
      }

      // Emitter pylons left & right
      ctx.fillStyle = '#1f0a24';
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = Math.max(1.2, 2 * proj.scale);
      ctx.fillRect(leftX - pillarW * 0.5, topY - 4 * proj.scale, pillarW, barH + 4 * proj.scale);
      ctx.strokeRect(leftX - pillarW * 0.5, topY - 4 * proj.scale, pillarW, barH + 4 * proj.scale);
      ctx.fillRect(rightX - pillarW * 0.5, topY - 4 * proj.scale, pillarW, barH + 4 * proj.scale);
      ctx.strokeRect(rightX - pillarW * 0.5, topY - 4 * proj.scale, pillarW, barH + 4 * proj.scale);

      ctx.restore();
    };

    const drawNitroOrb = (orb: NitroOrb, w: number, h: number, fovZoom: number) => {
      const proj = projectRoad(orb.z, w, h, fovZoom);
      const cx = w * 0.5 + orb.laneX * proj.halfW;
      const radius = clamp(proj.scale * 20, 4, 24);
      const bob = Math.sin(orb.pulsePhase) * 4 * proj.scale;
      const cy = proj.y - radius * 1.45 + bob;
      const alpha = clamp(orb.z * 5, 0.2, 1);

      ctx.save();
      ctx.globalAlpha = alpha;

      // Ground cyan reflection
      ctx.fillStyle = 'rgba(34, 211, 238, 0.35)';
      ctx.beginPath();
      ctx.ellipse(cx, proj.y + 2, radius * 1.1, radius * 0.35, 0, 0, Math.PI * 2);
      ctx.fill();

      // Outer pulsing ring
      const ringScale = 1.35 + Math.sin(orb.pulsePhase * 1.3) * 0.14;
      ctx.strokeStyle = 'rgba(103, 232, 249, 0.75)';
      ctx.lineWidth = Math.max(1, 2 * proj.scale);
      ctx.shadowColor = '#22d3ee';
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * ringScale, 0, Math.PI * 2);
      ctx.stroke();

      // Core plasma sphere
      const orbGrad = ctx.createRadialGradient(
        cx - radius * 0.28,
        cy - radius * 0.28,
        radius * 0.1,
        cx,
        cy,
        radius
      );
      orbGrad.addColorStop(0, '#ffffff');
      orbGrad.addColorStop(0.42, '#67e8f9');
      orbGrad.addColorStop(0.85, '#06b6d4');
      orbGrad.addColorStop(1, 'rgba(6, 182, 212, 0.2)');
      ctx.fillStyle = orbGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    };

    const drawCyberCar = (
      x: number,
      y: number,
      scale: number,
      tiltDeg: number,
      overdrive: boolean,
      elapsed: number
    ) => {
      const s = clamp(scale, 0.65, 1.15);
      const neonMain = overdrive ? '#a5f3fc' : '#22d3ee';
      const neonBright = overdrive ? '#ffffff' : '#67e8f9';

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((tiltDeg * Math.PI) / 180);
      ctx.scale(s, s);

      // Underglow shadow on asphalt
      const underGlow = ctx.createRadialGradient(0, 12, 8, 0, 12, 68);
      underGlow.addColorStop(0, overdrive ? 'rgba(165, 243, 252, 0.65)' : 'rgba(34, 211, 238, 0.45)');
      underGlow.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = underGlow;
      ctx.beginPath();
      ctx.ellipse(0, 12, 68, 20, 0, 0, Math.PI * 2);
      ctx.fill();

      // Rear wheels
      ctx.fillStyle = '#050814';
      ctx.strokeStyle = neonMain;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-45, -2, 13, 20, 3);
      ctx.roundRect(32, -2, 13, 20, 3);
      ctx.fill();
      ctx.stroke();

      // Continuous Cyan Thruster Plasma Cones
      const pulse = 0.88 + Math.sin(elapsed * 38) * 0.12;
      const flameLen = (overdrive ? 36 : 22) * pulse;
      for (const tx of [-17, 17]) {
        const fGrad = ctx.createLinearGradient(tx, 10, tx, 10 + flameLen);
        fGrad.addColorStop(0, '#ffffff');
        fGrad.addColorStop(0.35, neonMain);
        fGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');
        ctx.fillStyle = fGrad;
        ctx.beginPath();
        ctx.moveTo(tx - 6, 9);
        ctx.lineTo(tx + 6, 9);
        ctx.lineTo(tx, 10 + flameLen);
        ctx.closePath();
        ctx.fill();
      }

      // Main Cyber-Car Chassis (Rear 3/4 wedge silhouette)
      ctx.shadowColor = neonMain;
      ctx.shadowBlur = overdrive ? 26 : 16;

      const bodyGrad = ctx.createLinearGradient(0, -32, 0, 12);
      bodyGrad.addColorStop(0, '#1e293b');
      bodyGrad.addColorStop(0.45, '#0f172a');
      bodyGrad.addColorStop(1, '#090d1f');

      ctx.fillStyle = bodyGrad;
      ctx.strokeStyle = neonBright;
      ctx.lineWidth = 2.4;

      ctx.beginPath();
      ctx.moveTo(-42, 4);
      ctx.lineTo(-36, -15);
      ctx.lineTo(-22, -28);
      ctx.lineTo(22, -28);
      ctx.lineTo(36, -15);
      ctx.lineTo(42, 4);
      ctx.lineTo(37, 11);
      ctx.lineTo(-37, 11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Canopy / Rear Windshield Louvers
      const glassGrad = ctx.createLinearGradient(0, -27, 0, -10);
      glassGrad.addColorStop(0, '#38bdf8');
      glassGrad.addColorStop(0.5, '#0e7490');
      glassGrad.addColorStop(1, '#082f49');
      ctx.fillStyle = glassGrad;
      ctx.beginPath();
      ctx.moveTo(-20, -25);
      ctx.lineTo(20, -25);
      ctx.lineTo(28, -12);
      ctx.lineTo(-28, -12);
      ctx.closePath();
      ctx.fill();

      // Rear louver slats
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.lineWidth = 2;
      for (const ly of [-21, -17, -13]) {
        ctx.beginPath();
        ctx.moveTo(-23, ly);
        ctx.lineTo(23, ly);
        ctx.stroke();
      }

      // Neon Hood / Side Trim Accent Lines
      ctx.strokeStyle = neonMain;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-34, -12);
      ctx.lineTo(-28, -4);
      ctx.lineTo(28, -4);
      ctx.lineTo(34, -12);
      ctx.stroke();

      // Rear Spoiler Wing
      ctx.fillStyle = '#090d1f';
      ctx.strokeStyle = neonBright;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-40, -17);
      ctx.lineTo(40, -17);
      ctx.lineTo(36, -21);
      ctx.lineTo(-36, -21);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing Magenta/Red Taillight Bar
      ctx.shadowColor = '#f43f5e';
      ctx.shadowBlur = 14;
      ctx.fillStyle = '#fb7185';
      ctx.fillRect(-31, -2, 16, 4.5);
      ctx.fillRect(15, -2, 16, 4.5);

      // Center Cyan Thruster Housing
      ctx.shadowColor = neonMain;
      ctx.shadowBlur = 16;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-17, 7, 4.2, 0, Math.PI * 2);
      ctx.arc(17, 7, 4.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    };

    const drawOverdriveSpeedLines = (
      w: number,
      h: number,
      speedLines: SpeedLine[],
      remaining: number
    ) => {
      const cx = w * 0.5;
      const cy = h * 0.44;
      const maxDist = Math.hypot(w, h) * 0.56;
      const fadeInOut = clamp(Math.min((OVERDRIVE_DURATION - remaining) * 5, remaining * 3, 1), 0, 1);

      ctx.save();
      // Subtle cyan vignette pulse around screen edges
      const vig = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.32, cx, cy, maxDist);
      vig.addColorStop(0, 'rgba(34, 211, 238, 0)');
      vig.addColorStop(1, `rgba(34, 211, 238, ${(0.22 * fadeInOut).toFixed(3)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      for (const line of speedLines) {
        const r1 = line.distance * maxDist;
        const r2 = r1 + line.length;
        const x1 = cx + Math.cos(line.angle) * r1;
        const y1 = cy + Math.sin(line.angle) * r1;
        const x2 = cx + Math.cos(line.angle) * r2;
        const y2 = cy + Math.sin(line.angle) * r2;

        ctx.strokeStyle = line.color;
        ctx.globalAlpha = (0.35 + line.distance * 0.5) * fadeInOut;
        ctx.lineWidth = line.width;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const w = window.innerWidth;
      const h = window.innerHeight;
      updateSimulation(dt, now / 1000, w, h);
      renderScene(w, h);

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  // Touch / Pointer Steering on Left/Right Half of Screen
  const syncPointerSteer = () => {
    const sim = simRef.current;
    if (sim.activePointers.size === 0) {
      sim.pointerSteer = 0;
      return;
    }
    let lastDir: -1 | 1 = 1;
    for (const dir of sim.activePointers.values()) {
      lastDir = dir;
    }
    sim.pointerSteer = lastDir;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (statusRef.current !== 'playing') return;
    synthSfx.unlock();
    const dir: -1 | 1 = e.clientX < window.innerWidth * 0.5 ? -1 : 1;
    simRef.current.activePointers.set(e.pointerId, dir);
    e.currentTarget.setPointerCapture(e.pointerId);
    syncPointerSteer();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const sim = simRef.current;
    if (!sim.activePointers.has(e.pointerId)) return;
    const dir: -1 | 1 = e.clientX < window.innerWidth * 0.5 ? -1 : 1;
    sim.activePointers.set(e.pointerId, dir);
    syncPointerSteer();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const sim = simRef.current;
    sim.activePointers.delete(e.pointerId);
    syncPointerSteer();
  };

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className="fixed inset-0 block w-full h-full cursor-crosshair touch-none"
      aria-label="Neon Drift Highway Canvas"
    />
  );
};

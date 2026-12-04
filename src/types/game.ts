export type GameStatus = 'idle' | 'playing' | 'paused' | 'crashing' | 'gameover';

export interface HudSnapshot {
  score: number;
  bestScore: number;
  boost: number;
  multiplier: number;
  nearMissCount: number;
  overdriveActive: boolean;
  overdriveRemaining: number;
}

export interface RoadBarrier {
  id: number;
  /** Normalized lane X in road coordinates: -1 (left edge) to +1 (right edge) */
  laneX: number;
  /** Half-width in normalized road coordinates */
  halfWidth: number;
  /** Depth from horizon (0) to camera (1.15) */
  z: number;
  /** Whether this barrier has already triggered a near-miss */
  nearMissAwarded: boolean;
  /** Whether shattered during overdrive */
  shattered: boolean;
}

export interface NitroOrb {
  id: number;
  /** Normalized lane X in road coordinates: -1 to +1 */
  laneX: number;
  /** Depth from horizon (0) to camera (1.15) */
  z: number;
  collected: boolean;
  pulsePhase: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  glowColor: string;
  shape?: 'circle' | 'shard';
  angle?: number;
  spin?: number;
}

export interface FloatingPopup {
  id: number;
  text: string;
  subText?: string;
  x: number;
  y: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface SpeedLine {
  angle: number;
  distance: number;
  length: number;
  speed: number;
  width: number;
  color: string;
}

export interface CityBuilding {
  side: -1 | 1;
  offsetX: number;
  width: number;
  height: number;
  windowsRows: number;
  windowsCols: number;
  accentColor: string;
}

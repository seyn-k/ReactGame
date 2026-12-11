export const PHYSICS_HZ = 60;
export const FIXED_DT = 1 / PHYSICS_HZ;
export const MAX_FRAME_DT = 0.05;

export const COLLISION_GROUP = {
  WORLD: 0x0001,
  PLAYER: 0x0002,
  VEHICLE: 0x0004,
  ACTOR: 0x0008,
} as const;

export const PLAYER_CONFIG = {
  radius: 0.38,
  halfHeight: 0.52,
  walkSpeed: 6.2,
  sprintSpeed: 10.4,
  jumpVelocity: 7.8,
  gravity: -22.0,
  acceleration: 48.0,
  airAcceleration: 16.0,
  startingHealth: 100,
  maxHealth: 100,
  startingMoney: 250,
  clinicSpawn: { x: 0, y: 1.2, z: 18 },
} as const;

export const CAMERA_CONFIG = {
  fov: 62,
  near: 0.15,
  far: 700,
  defaultDistance: 5.2,
  minDistance: 1.1,
  shoulderHeight: 1.65,
  wallSafetyMargin: 0.35,
  minPitch: -0.65,
  maxPitch: 1.15,
  mouseSensitivity: 0.0022,
  smoothing: 18,
} as const;

export const DAY_CYCLE_SECONDS = 600;

export type VehicleTypeId = 'compact' | 'sports' | 'van';

export interface VehicleTypeConfig {
  id: VehicleTypeId;
  label: string;
  mass: number;
  dimensions: { width: number; height: number; length: number };
  wheelRadius: number;
  wheelWidth: number;
  suspensionRestLength: number;
  suspensionStiffness: number;
  suspensionCompression: number;
  suspensionRelaxation: number;
  maxSuspensionTravel: number;
  maxSuspensionForce: number;
  engineForce: number;
  brakeForce: number;
  handbrakeForce: number;
  topSpeedMs: number;
  reverseSpeedMs: number;
  maxSteerRad: number;
  steerSpeed: number;
  frictionSlip: number;
  sideFrictionStiffness: number;
  driftSideFriction: number;
  maxHealth: number;
  colors: string[];
}

export interface VehicleSpawnDef {
  type: VehicleTypeId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  colorIndex?: number;
}

export interface VehiclesConfig {
  types: Record<VehicleTypeId, VehicleTypeConfig>;
  spawns: VehicleSpawnDef[];
}

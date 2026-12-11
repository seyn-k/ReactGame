export type CrimeKind =
  | 'pedestrian_hit'
  | 'vehicle_collision'
  | 'reckless_driving'
  | 'police_ram';

export interface SecurityCameraDef {
  id: string;
  x: number;
  z: number;
  yaw: number;
  range: number;
  fovDeg: number;
}

export interface OutfitBoothDef {
  id: string;
  x: number;
  z: number;
  label: string;
}

export interface WantedConfig {
  levelThresholds: [number, number, number, number];
  maxHeat: number;
  crimeHeat: Record<CrimeKind, number>;
  witness: {
    pedestrianSightRange: number;
    reportDelaySeconds: number;
    cameraScanInterval: number;
  };
  decay: {
    baseRatePerSecond: number;
    disguiseMultiplier: number;
    sightGraceSeconds: number;
  };
  police: {
    unitsPerLevel: [number, number, number, number];
    sightRange: number;
    disguisedSightRange: number;
    bustRadius: number;
    bustMaxSpeedMs: number;
    bustDurationSeconds: number;
  };
  clothingColors: string[];
  outfitBooths: OutfitBoothDef[];
  cameras: SecurityCameraDef[];
}

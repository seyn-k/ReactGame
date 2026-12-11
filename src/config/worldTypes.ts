export type DistrictId = 'downtown' | 'beach' | 'docks';

export type BuildingKind = 'tower' | 'shop' | 'cafe' | 'warehouse' | 'container' | 'crane';

export interface RoadDef {
  id: string;
  axis: 'x' | 'z';
  coord: number;
  width: number;
  kind: 'street' | 'main' | 'freight' | 'coastal';
  start: number;
  end: number;
  lanes: number;
}

export interface IntersectionDef {
  x: number;
  z: number;
  width: number;
  depth: number;
}

export interface PavementDef {
  x: number;
  z: number;
  width: number;
  depth: number;
  district: DistrictId;
}

export interface StreetLightDef {
  x: number;
  z: number;
  yaw: number;
  district: DistrictId;
}

export interface BuildingDef {
  id: string;
  district: DistrictId;
  kind: BuildingKind;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  color: string;
  accentColor: string;
  neonSign?: boolean;
}

export interface WaterRegionDef {
  id: string;
  x: number;
  z: number;
  width: number;
  depth: number;
}

export interface WorldConfig {
  meta: {
    name: string;
    sizeMeters: number;
    minCoord: number;
    maxCoord: number;
  };
  clinicSpawn: { x: number; y: number; z: number };
  clinicPad: { x: number; z: number; radius: number };
  districts: Record<
    DistrictId,
    {
      label: string;
      bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
    }
  >;
  boardwalk: { x: number; z: number; width: number; depth: number };
  beachSand: { x: number; z: number; width: number; depth: number };
  waterRegions: WaterRegionDef[];
  roads: RoadDef[];
  intersections: IntersectionDef[];
  pavements: PavementDef[];
  streetLights: StreetLightDef[];
  buildings: BuildingDef[];
}

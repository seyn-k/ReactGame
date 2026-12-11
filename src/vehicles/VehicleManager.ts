import * as THREE from 'three';
import vehiclesJson from '../config/vehicles.json';
import { COLLISION_GROUP } from '../config/gameConstants';
import { VehiclesConfig } from '../config/vehicleTypes';
import { InputManager } from '../core/InputManager';
import { PhysicsWorld, packCollisionGroups } from '../core/PhysicsWorld';
import { ArcadeVehicle, VehicleCrashInfo } from './ArcadeVehicle';

export class VehicleManager {
  readonly vehicles: ArcadeVehicle[] = [];
  readonly config: VehiclesConfig = vehiclesJson as VehiclesConfig;
  private activeVehicle: ArcadeVehicle | null = null;

  constructor(scene: THREE.Scene, private readonly physics: PhysicsWorld) {
    for (let i = 0; i < this.config.spawns.length; i++) {
      const spawn = this.config.spawns[i];
      const typeCfg = this.config.types[spawn.type];
      const color = typeCfg.colors[(spawn.colorIndex ?? 0) % typeCfg.colors.length];
      this.vehicles.push(new ArcadeVehicle(scene, physics, typeCfg, spawn, color, `veh_${i}`));
    }
  }

  getActiveVehicle(): ArcadeVehicle | null {
    return this.activeVehicle;
  }

  findNearestEnterable(playerPos: THREE.Vector3, maxDistance = 4.4): ArcadeVehicle | null {
    let best: ArcadeVehicle | null = null;
    let bestDist = maxDistance;
    for (const v of this.vehicles) {
      const vp = v.getPosition();
      const d = Math.hypot(vp.x - playerPos.x, vp.z - playerPos.z);
      if (d < bestDist && Math.abs(vp.y - playerPos.y) < 2.6) {
        bestDist = d;
        best = v;
      }
    }
    return best;
  }

  enterVehicle(vehicle: ArcadeVehicle): void {
    this.activeVehicle = vehicle;
  }

  exitActiveVehicle(): THREE.Vector3 | null {
    const v = this.activeVehicle;
    if (!v) return null;
    this.activeVehicle = null;

    // Try driver left side (+1), then right side (-1), checking world walls so player never exits inside a building
    const worldMask = packCollisionGroups(0xffff, COLLISION_GROUP.WORLD);
    const center = v.getPosition();
    center.y += 1.0;

    for (const side of [1, -1]) {
      const candidate = v.getExitCandidate(side);
      const dir = candidate.clone().sub(center);
      const dist = dir.length();
      if (dist > 0.01) {
        dir.divideScalar(dist);
        const hit = this.physics.castRay(center, dir, dist + 0.5, worldMask);
        if (!hit) {
          return candidate;
        }
      }
    }

    // Fallback: exit above roof if boxed in on both sides
    const fallback = v.getPosition();
    fallback.y += v.config.dimensions.height + 1.1;
    return fallback;
  }

  updateFixed(dt: number, input: InputManager): VehicleCrashInfo | null {
    let activeCrash: VehicleCrashInfo | null = null;
    for (const v of this.vehicles) {
      if (v === this.activeVehicle) {
        activeCrash = v.updateDriver(dt, input);
      } else {
        v.updateParked(dt);
      }
    }
    return activeCrash;
  }
}

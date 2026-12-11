import * as THREE from 'three';
import { COLLISION_GROUP } from '../config/gameConstants';
import { VehicleTypeConfig } from '../config/vehicleTypes';
import { PhysicsWorld, packCollisionGroups } from '../core/PhysicsWorld';
import { Pool } from '../core/Pool';
import { ArcadeVehicle } from '../vehicles/ArcadeVehicle';
import { RoadNetwork } from '../world/RoadNetwork';

interface PoliceUnit {
  vehicle: ArcadeVehicle;
  redBeacon: THREE.Mesh;
  blueBeacon: THREE.Mesh;
  active: boolean;
  path: Array<{ x: number; z: number }>;
  pathIndex: number;
  repathTimer: number;
  stuckTimer: number;
  reverseTimer: number;
  sirenPhase: number;
}

export interface PoliceSightReport {
  inPoliceSight: boolean;
  nearestPoliceDist: number;
  rammedPolice: boolean;
}

export class PoliceManager {
  private readonly pool: Pool<PoliceUnit>;
  private readonly activeIndices = new Set<number>();

  constructor(
    scene: THREE.Scene,
    private readonly physics: PhysicsWorld,
    private readonly roads: RoadNetwork,
    cruiserConfig: VehicleTypeConfig,
    maxUnits = 4,
  ) {
    const barMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.4 });
    const redMat = new THREE.MeshBasicMaterial({ color: 0xff2244 });
    const blueMat = new THREE.MeshBasicMaterial({ color: 0x2288ff });

    this.pool = new Pool<PoliceUnit>(maxUnits, (idx) => {
      const vehicle = new ArcadeVehicle(
        scene,
        physics,
        cruiserConfig,
        { x: -300 - idx * 12, y: 1.0, z: -300, yaw: 0 },
        '#111827',
        `police_${idx}`,
      );

      // Police livery stripe & roof lightbar
      const doorStripe = new THREE.Mesh(
        new THREE.BoxGeometry(cruiserConfig.dimensions.width + 0.04, 0.34, 1.5),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }),
      );
      doorStripe.position.set(0, 0.56, 0);
      vehicle.visual.root.add(doorStripe);

      const lightBar = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 0.3), barMat);
      lightBar.position.set(0, 1.44, -0.1);
      vehicle.visual.root.add(lightBar);

      const redBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 0.32), redMat.clone());
      redBeacon.position.set(0.32, 1.46, -0.1);
      vehicle.visual.root.add(redBeacon);

      const blueBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 0.32), blueMat.clone());
      blueBeacon.position.set(-0.32, 1.46, -0.1);
      vehicle.visual.root.add(blueBeacon);

      this.parkOffMap(vehicle, idx);

      return {
        vehicle,
        redBeacon,
        blueBeacon,
        active: false,
        path: [],
        pathIndex: 0,
        repathTimer: 0,
        stuckTimer: 0,
        reverseTimer: 0,
        sirenPhase: idx * 1.4,
      };
    });
  }

  getActiveCount(): number {
    return this.activeIndices.size;
  }

  syncDesiredUnits(desiredCount: number, playerX: number, playerZ: number): void {
    // Release excess units if wanted level dropped
    while (this.activeIndices.size > desiredCount) {
      const firstIdx = this.activeIndices.values().next().value;
      if (firstIdx === undefined) break;
      const unit = this.pool.getAll()[firstIdx];
      unit.active = false;
      this.parkOffMap(unit.vehicle, firstIdx);
      this.activeIndices.delete(firstIdx);
      this.pool.release(firstIdx);
    }

    // Acquire needed units on road intersections out of immediate view
    while (this.activeIndices.size < desiredCount) {
      const acquired = this.pool.acquire();
      if (!acquired) break;
      const { item: unit, index } = acquired;
      const spawnNode = this.roads.findSpawnNodeOutOfView(playerX, playerZ, 68, 150);
      const yaw = Math.atan2(playerX - spawnNode.x, playerZ - spawnNode.z);

      unit.active = true;
      unit.vehicle.visual.root.visible = true;
      unit.vehicle.chassis.setEnabled(true);
      unit.vehicle.chassis.setTranslation({ x: spawnNode.x, y: 0.9, z: spawnNode.z }, true);
      unit.vehicle.chassis.setRotation(yawToQuat(yaw), true);
      unit.vehicle.chassis.setLinvel({ x: 0, y: 0, z: 0 }, true);
      unit.vehicle.chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);
      unit.path = this.roads.findPathAStar(spawnNode.x, spawnNode.z, playerX, playerZ);
      unit.pathIndex = 0;
      unit.repathTimer = 0.8;
      unit.stuckTimer = 0;
      unit.reverseTimer = 0;

      this.activeIndices.add(index);
    }
  }

  updateFixed(
    dt: number,
    playerPos: THREE.Vector3,
    targetPos: { x: number; z: number },
    sightRange: number,
  ): PoliceSightReport {
    const worldMask = packCollisionGroups(0xffff, COLLISION_GROUP.WORLD);
    let inPoliceSight = false;
    let nearestPoliceDist = Infinity;
    let rammedPolice = false;

    this.pool.forEachActive((unit) => {
      if (!unit.active) return;

      const vp = unit.vehicle.getPosition();
      const dxP = playerPos.x - vp.x;
      const dzP = playerPos.z - vp.z;
      const distP = Math.hypot(dxP, dzP);
      if (distP < nearestPoliceDist) nearestPoliceDist = distP;

      // Sight check to player
      let unitSeesPlayer = false;
      if (distP <= sightRange) {
        const origin = { x: vp.x, y: vp.y + 1.35, z: vp.z };
        const goal = { x: playerPos.x, y: playerPos.y + 0.9, z: playerPos.z };
        const rx = goal.x - origin.x;
        const ry = goal.y - origin.y;
        const rz = goal.z - origin.z;
        const len = Math.hypot(rx, ry, rz);
        if (len < 1.5) {
          unitSeesPlayer = true;
        } else {
          const hit = this.physics.castRay(
            origin,
            { x: rx / len, y: ry / len, z: rz / len },
            len - 0.5,
            worldMask,
          );
          if (!hit) unitSeesPlayer = true;
        }
      }
      if (unitSeesPlayer) inPoliceSight = true;

      // Recompute A* path periodically
      unit.repathTimer -= dt;
      if (unit.repathTimer <= 0) {
        unit.repathTimer = 1.1;
        const goal = unitSeesPlayer ? { x: playerPos.x, z: playerPos.z } : targetPos;
        unit.path = this.roads.findPathAStar(vp.x, vp.z, goal.x, goal.z);
        unit.pathIndex = 0;
      }

      // Advance waypoint
      let steerTarget = targetPos;
      if (unitSeesPlayer && distP < 36) {
        steerTarget = { x: playerPos.x, z: playerPos.z };
      } else if (unit.path.length > 0) {
        while (unit.pathIndex < unit.path.length - 1) {
          const wp = unit.path[unit.pathIndex];
          if (Math.hypot(wp.x - vp.x, wp.z - vp.z) < 10) {
            unit.pathIndex++;
          } else {
            break;
          }
        }
        steerTarget = unit.path[unit.pathIndex] ?? targetPos;
      }

      // Steering & throttle AI
      const speed = unit.vehicle.getSpeedMs();
      if (speed < 1.1) {
        unit.stuckTimer += dt;
        if (unit.stuckTimer > 2.2) {
          unit.reverseTimer = 1.0;
          unit.stuckTimer = 0;
        }
      } else {
        unit.stuckTimer = 0;
      }

      if (unit.vehicle.isFlipped()) {
        unit.vehicle.resetUpright();
      }

      let throttle = 0.85;
      let steer = 0;

      if (unit.reverseTimer > 0) {
        unit.reverseTimer -= dt;
        throttle = -0.65;
        steer = 0.45;
      } else {
        const heading = unit.vehicle.getHeadingYaw();
        const desiredYaw = Math.atan2(steerTarget.x - vp.x, steerTarget.z - vp.z);
        const angleDiff = normalizeAngle(desiredYaw - heading);
        steer = THREE.MathUtils.clamp(angleDiff * 1.4, -1, 1);

        if (Math.abs(angleDiff) > 0.7 && speed > 10) {
          throttle = 0.2;
        } else if (distP < 6.5 && unitSeesPlayer) {
          throttle = 0.15;
        }
      }

      const crash = unit.vehicle.updateAI(dt, throttle, steer, false);
      if (crash && distP < 6.5 && crash.deltaV > 6.0) {
        rammedPolice = true;
      }

      // Flash red/blue lightbar
      unit.sirenPhase += dt * 11;
      const redOn = Math.sin(unit.sirenPhase) > 0;
      (unit.redBeacon.material as THREE.MeshBasicMaterial).color.setHex(redOn ? 0xff2244 : 0x3b0d18);
      (unit.blueBeacon.material as THREE.MeshBasicMaterial).color.setHex(redOn ? 0x0f2544 : 0x38bdf8);
    });

    return { inPoliceSight, nearestPoliceDist, rammedPolice };
  }

  private parkOffMap(vehicle: ArcadeVehicle, idx: number): void {
    vehicle.visual.root.visible = false;
    vehicle.chassis.setEnabled(false);
    vehicle.chassis.setTranslation({ x: -300 - idx * 12, y: 1.0, z: -300 }, false);
    vehicle.chassis.setLinvel({ x: 0, y: 0, z: 0 }, false);
    vehicle.chassis.setAngvel({ x: 0, y: 0, z: 0 }, false);
  }
}

function normalizeAngle(a: number): number {
  let res = a;
  while (res > Math.PI) res -= Math.PI * 2;
  while (res < -Math.PI) res += Math.PI * 2;
  return res;
}

function yawToQuat(yaw: number): { x: number; y: number; z: number; w: number } {
  const half = yaw * 0.5;
  return { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
}

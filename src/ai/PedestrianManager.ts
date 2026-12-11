import * as THREE from 'three';
import { COLLISION_GROUP } from '../config/gameConstants';
import { PavementDef } from '../config/worldTypes';
import { PhysicsWorld, packCollisionGroups } from '../core/PhysicsWorld';
import { Pool } from '../core/Pool';

export type PedestrianState = 'walk' | 'reporting' | 'fleeing' | 'knocked';

interface PedestrianActor {
  group: THREE.Group;
  alertBadge: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  yaw: number;
  speed: number;
  state: PedestrianState;
  stateTimer: number;
  stride: number;
  pavement: PavementDef;
  edgeIndex: number;
}

const PED_SHIRT_COLORS = [0x38bdf8, 0xf472b6, 0xfbbf24, 0x34d399, 0xa78bfa, 0xfb7185];
const sharedSkinMat = new THREE.MeshStandardMaterial({ color: 0xd99b78, roughness: 0.7 });
const sharedPantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
const sharedAlertMat = new THREE.MeshBasicMaterial({ color: 0xff3b5c });

export class PedestrianManager {
  private readonly pool: Pool<PedestrianActor>;
  private readonly pavements: PavementDef[];

  constructor(
    scene: THREE.Scene,
    pavements: PavementDef[],
    poolSize = 26,
  ) {
    this.pavements = pavements;

    const torsoGeo = new THREE.BoxGeometry(0.46, 0.58, 0.26);
    const headGeo = new THREE.BoxGeometry(0.28, 0.28, 0.28);
    const legGeo = new THREE.BoxGeometry(0.16, 0.54, 0.18);
    const alertGeo = new THREE.OctahedronGeometry(0.22, 0);

    this.pool = new Pool<PedestrianActor>(poolSize, (idx) => {
      const group = new THREE.Group();
      const shirtMat = new THREE.MeshStandardMaterial({
        color: PED_SHIRT_COLORS[idx % PED_SHIRT_COLORS.length],
        roughness: 0.65,
      });

      const torso = new THREE.Mesh(torsoGeo, shirtMat);
      torso.position.y = 0.85;
      torso.castShadow = true;
      group.add(torso);

      const head = new THREE.Mesh(headGeo, sharedSkinMat);
      head.position.y = 1.32;
      head.castShadow = true;
      group.add(head);

      const leftLeg = new THREE.Mesh(legGeo, sharedPantsMat);
      leftLeg.position.set(-0.12, 0.28, 0);
      group.add(leftLeg);

      const rightLeg = new THREE.Mesh(legGeo, sharedPantsMat);
      rightLeg.position.set(0.12, 0.28, 0);
      group.add(rightLeg);

      const alertBadge = new THREE.Mesh(alertGeo, sharedAlertMat);
      alertBadge.position.y = 1.85;
      alertBadge.visible = false;
      group.add(alertBadge);

      group.visible = false;
      scene.add(group);

      return {
        group,
        alertBadge,
        leftLeg,
        rightLeg,
        x: 0,
        z: 0,
        dirX: 0,
        dirZ: 1,
        yaw: 0,
        speed: 1.6,
        state: 'walk',
        stateTimer: 0,
        stride: Math.random() * Math.PI * 2,
        pavement: pavements[idx % pavements.length],
        edgeIndex: idx % 4,
      };
    });

    this.spawnInitialPedestrians(poolSize);
  }

  getActiveCount(): number {
    return this.pool.getActiveCount();
  }

  markWitnessReporting(witnessIndex: number, duration: number): void {
    const all = this.pool.getAll();
    const ped = all[witnessIndex];
    if (ped && ped.state !== 'knocked') {
      ped.state = 'reporting';
      ped.stateTimer = duration;
    }
  }

  alertNearby(originX: number, originZ: number, radius = 26): void {
    this.pool.forEachActive((ped) => {
      if (ped.state === 'knocked') return;
      const dx = ped.x - originX;
      const dz = ped.z - originZ;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.1 && dist < radius && ped.state !== 'reporting') {
        ped.state = 'fleeing';
        ped.stateTimer = 4.5;
        ped.dirX = dx / dist;
        ped.dirZ = dz / dist;
      }
    });
  }

  findWitnessInSight(
    playerPos: THREE.Vector3,
    maxRange: number,
    physics: PhysicsWorld,
  ): number | null {
    const worldMask = packCollisionGroups(0xffff, COLLISION_GROUP.WORLD);
    let foundIdx: number | null = null;
    let bestDist = maxRange;

    this.pool.forEachActive((ped, idx) => {
      if (ped.state === 'knocked') return;
      const dx = playerPos.x - ped.x;
      const dz = playerPos.z - ped.z;
      const dist = Math.hypot(dx, dz);
      if (dist > bestDist) return;

      const origin = { x: ped.x, y: 1.45, z: ped.z };
      const target = { x: playerPos.x, y: playerPos.y + 0.9, z: playerPos.z };
      const rx = target.x - origin.x;
      const ry = target.y - origin.y;
      const rz = target.z - origin.z;
      const len = Math.hypot(rx, ry, rz);
      if (len < 0.2) {
        bestDist = dist;
        foundIdx = idx;
        return;
      }

      const hit = physics.castRay(
        origin,
        { x: rx / len, y: ry / len, z: rz / len },
        len - 0.35,
        worldMask,
      );
      if (!hit) {
        bestDist = dist;
        foundIdx = idx;
      }
    });

    return foundIdx;
  }

  hasSpecificWitnessSight(
    witnessIndex: number,
    playerPos: THREE.Vector3,
    maxRange: number,
    physics: PhysicsWorld,
  ): boolean {
    const ped = this.pool.getAll()[witnessIndex];
    if (!ped || ped.state === 'knocked') return false;
    const dist = Math.hypot(playerPos.x - ped.x, playerPos.z - ped.z);
    if (dist > maxRange * 1.25) return false;

    const worldMask = packCollisionGroups(0xffff, COLLISION_GROUP.WORLD);
    const origin = { x: ped.x, y: 1.45, z: ped.z };
    const target = { x: playerPos.x, y: playerPos.y + 0.9, z: playerPos.z };
    const rx = target.x - origin.x;
    const ry = target.y - origin.y;
    const rz = target.z - origin.z;
    const len = Math.hypot(rx, ry, rz);
    if (len < 0.2) return true;
    const hit = physics.castRay(
      origin,
      { x: rx / len, y: ry / len, z: rz / len },
      len - 0.35,
      worldMask,
    );
    return !hit;
  }

  update(
    dt: number,
    playerPos: THREE.Vector3,
    inVehicle: boolean,
    vehicleSpeedMs: number,
  ): { pedestrianHit: boolean } {
    let pedestrianHit = false;

    this.pool.forEachActive((ped) => {
      if (ped.state === 'knocked') {
        ped.stateTimer -= dt;
        ped.group.rotation.x = Math.PI * 0.48;
        ped.group.position.set(ped.x, 0.35, ped.z);
        ped.alertBadge.visible = false;
        if (ped.stateTimer <= 0) {
          this.placeOnPavementEdge(ped, ped.pavement, ped.edgeIndex);
          ped.state = 'walk';
          ped.group.rotation.x = 0;
        }
        return;
      }

      // Check collision with player's moving vehicle
      const distPlayer = Math.hypot(ped.x - playerPos.x, ped.z - playerPos.z);
      if (inVehicle && vehicleSpeedMs > 3.2 && distPlayer < 1.95) {
        ped.state = 'knocked';
        ped.stateTimer = 8.0;
        pedestrianHit = true;
        this.alertNearby(ped.x, ped.z, 30);
        return;
      }

      if (ped.state === 'reporting') {
        ped.stateTimer -= dt;
        ped.alertBadge.visible = true;
        ped.alertBadge.rotation.y += dt * 4.5;
        ped.yaw = Math.atan2(playerPos.x - ped.x, playerPos.z - ped.z);
        if (ped.stateTimer <= 0) {
          ped.state = 'fleeing';
          ped.stateTimer = 4.5;
          const dx = ped.x - playerPos.x;
          const dz = ped.z - playerPos.z;
          const d = Math.max(0.1, Math.hypot(dx, dz));
          ped.dirX = dx / d;
          ped.dirZ = dz / d;
        }
      } else if (ped.state === 'fleeing') {
        ped.alertBadge.visible = false;
        ped.stateTimer -= dt;
        const moveSpeed = 4.6;
        ped.x += ped.dirX * moveSpeed * dt;
        ped.z += ped.dirZ * moveSpeed * dt;
        ped.yaw = Math.atan2(ped.dirX, ped.dirZ);
        ped.stride += dt * moveSpeed * 2.4;
        if (ped.stateTimer <= 0) {
          this.placeOnPavementEdge(ped, ped.pavement, ped.edgeIndex);
          ped.state = 'walk';
        }
      } else {
        ped.alertBadge.visible = false;
        this.walkPavementLoop(ped, dt);
      }

      ped.group.position.set(ped.x, 0.2, ped.z);
      ped.group.rotation.set(0, ped.yaw, 0);
      const swing = Math.sin(ped.stride) * 0.45;
      ped.leftLeg.rotation.x = swing;
      ped.rightLeg.rotation.x = -swing;
    });

    return { pedestrianHit };
  }

  private spawnInitialPedestrians(count: number): void {
    for (let i = 0; i < count; i++) {
      const slot = this.pool.acquire();
      if (!slot) break;
      const ped = slot.item;
      const pav = this.pavements[i % this.pavements.length];
      ped.pavement = pav;
      this.placeOnPavementEdge(ped, pav, i % 4);
      ped.group.visible = true;
    }
  }

  private placeOnPavementEdge(ped: PedestrianActor, pav: PavementDef, edgeIndex: number): void {
    const margin = 2.0;
    const minX = pav.x - pav.width * 0.5 + margin;
    const maxX = pav.x + pav.width * 0.5 - margin;
    const minZ = pav.z - pav.depth * 0.5 + margin;
    const maxZ = pav.z + pav.depth * 0.5 - margin;

    ped.edgeIndex = edgeIndex % 4;
    if (ped.edgeIndex === 0) {
      ped.x = minX + Math.random() * Math.max(1, maxX - minX);
      ped.z = minZ;
      ped.dirX = 1;
      ped.dirZ = 0;
    } else if (ped.edgeIndex === 1) {
      ped.x = maxX;
      ped.z = minZ + Math.random() * Math.max(1, maxZ - minZ);
      ped.dirX = 0;
      ped.dirZ = 1;
    } else if (ped.edgeIndex === 2) {
      ped.x = minX + Math.random() * Math.max(1, maxX - minX);
      ped.z = maxZ;
      ped.dirX = -1;
      ped.dirZ = 0;
    } else {
      ped.x = minX;
      ped.z = minZ + Math.random() * Math.max(1, maxZ - minZ);
      ped.dirX = 0;
      ped.dirZ = -1;
    }
    ped.yaw = Math.atan2(ped.dirX, ped.dirZ);
  }

  private walkPavementLoop(ped: PedestrianActor, dt: number): void {
    const pav = ped.pavement;
    const margin = 2.0;
    const minX = pav.x - pav.width * 0.5 + margin;
    const maxX = pav.x + pav.width * 0.5 - margin;
    const minZ = pav.z - pav.depth * 0.5 + margin;
    const maxZ = pav.z + pav.depth * 0.5 - margin;

    ped.x += ped.dirX * ped.speed * dt;
    ped.z += ped.dirZ * ped.speed * dt;
    ped.stride += dt * ped.speed * 2.4;

    if (ped.edgeIndex === 0 && ped.x >= maxX) {
      ped.x = maxX;
      ped.edgeIndex = 1;
      ped.dirX = 0;
      ped.dirZ = 1;
    } else if (ped.edgeIndex === 1 && ped.z >= maxZ) {
      ped.z = maxZ;
      ped.edgeIndex = 2;
      ped.dirX = -1;
      ped.dirZ = 0;
    } else if (ped.edgeIndex === 2 && ped.x <= minX) {
      ped.x = minX;
      ped.edgeIndex = 3;
      ped.dirX = 0;
      ped.dirZ = -1;
    } else if (ped.edgeIndex === 3 && ped.z <= minZ) {
      ped.z = minZ;
      ped.edgeIndex = 0;
      ped.dirX = 1;
      ped.dirZ = 0;
    }
    ped.yaw = Math.atan2(ped.dirX, ped.dirZ);
  }
}

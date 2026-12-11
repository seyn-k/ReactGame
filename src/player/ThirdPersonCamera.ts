import * as THREE from 'three';
import { CAMERA_CONFIG, COLLISION_GROUP } from '../config/gameConstants';
import { InputManager } from '../core/InputManager';
import { PhysicsWorld, packCollisionGroups } from '../core/PhysicsWorld';

export interface CameraTarget {
  position: THREE.Vector3;
  inVehicle: boolean;
  vehicleHeadingYaw?: number;
  vehicleSpeedMs?: number;
}

export class ThirdPersonCamera {
  private yaw = 0;
  private pitch = 0.24;
  private currentDistance: number = CAMERA_CONFIG.defaultDistance;
  private mouseIdleTime = 1.0;
  private readonly smoothedPivot = new THREE.Vector3();
  private hasPivot = false;
  private readonly desiredPos = new THREE.Vector3();

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly physics: PhysicsWorld,
  ) {}

  getYaw(): number {
    return this.yaw;
  }

  setAngles(yaw: number, pitch: number): void {
    this.yaw = yaw;
    this.pitch = THREE.MathUtils.clamp(pitch, CAMERA_CONFIG.minPitch, CAMERA_CONFIG.maxPitch);
  }

  snapBehindHeading(headingYaw: number): void {
    this.yaw = headingYaw + Math.PI;
    this.pitch = 0.24;
  }

  update(dt: number, target: CameraTarget, input: InputManager): void {
    const { dx, dy } = input.consumeLookDelta();
    if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
      this.mouseIdleTime = 0;
      this.yaw -= dx * CAMERA_CONFIG.mouseSensitivity;
      this.pitch = THREE.MathUtils.clamp(
        this.pitch + dy * CAMERA_CONFIG.mouseSensitivity,
        CAMERA_CONFIG.minPitch,
        CAMERA_CONFIG.maxPitch,
      );
    } else {
      this.mouseIdleTime += dt;
    }

    // Gentle auto-follow behind moving vehicle when mouse is idle
    if (
      target.inVehicle &&
      target.vehicleHeadingYaw !== undefined &&
      (target.vehicleSpeedMs ?? 0) > 2.0 &&
      this.mouseIdleTime > 0.55
    ) {
      const targetYaw = target.vehicleHeadingYaw + Math.PI;
      this.yaw = lerpAngle(this.yaw, targetYaw, 1 - Math.exp(-3.4 * dt));
      this.pitch = THREE.MathUtils.lerp(this.pitch, 0.24, 1 - Math.exp(-2.5 * dt));
    }

    const height = target.inVehicle ? 2.05 : CAMERA_CONFIG.shoulderHeight;
    const targetPivotX = target.position.x;
    const targetPivotY = target.position.y + height;
    const targetPivotZ = target.position.z;

    if (!this.hasPivot) {
      this.smoothedPivot.set(targetPivotX, targetPivotY, targetPivotZ);
      this.hasPivot = true;
    } else {
      const pivotAlpha = 1 - Math.exp(-(target.inVehicle ? 18 : 24) * dt);
      this.smoothedPivot.x = THREE.MathUtils.lerp(this.smoothedPivot.x, targetPivotX, pivotAlpha);
      this.smoothedPivot.y = THREE.MathUtils.lerp(this.smoothedPivot.y, targetPivotY, pivotAlpha);
      this.smoothedPivot.z = THREE.MathUtils.lerp(this.smoothedPivot.z, targetPivotZ, pivotAlpha);
    }

    const cosPitch = Math.cos(this.pitch);
    const dirX = Math.sin(this.yaw) * cosPitch;
    const dirY = Math.sin(this.pitch);
    const dirZ = Math.cos(this.yaw) * cosPitch;

    const maxDist = target.inVehicle ? 7.6 : CAMERA_CONFIG.defaultDistance;
    const worldMask = packCollisionGroups(0xffff, COLLISION_GROUP.WORLD);
    const hit = this.physics.castRay(
      { x: this.smoothedPivot.x, y: this.smoothedPivot.y, z: this.smoothedPivot.z },
      { x: dirX, y: dirY, z: dirZ },
      maxDist,
      worldMask,
    );

    let safeDist = maxDist;
    if (hit) {
      safeDist = Math.max(CAMERA_CONFIG.minDistance, hit.distance - CAMERA_CONFIG.wallSafetyMargin);
    }

    if (safeDist < this.currentDistance) {
      this.currentDistance = safeDist;
    } else {
      const alpha = 1 - Math.exp(-CAMERA_CONFIG.smoothing * dt);
      this.currentDistance = THREE.MathUtils.lerp(this.currentDistance, safeDist, alpha);
    }

    this.desiredPos.set(
      this.smoothedPivot.x + dirX * this.currentDistance,
      this.smoothedPivot.y + dirY * this.currentDistance,
      this.smoothedPivot.z + dirZ * this.currentDistance,
    );

    this.camera.position.copy(this.desiredPos);
    this.camera.lookAt(this.smoothedPivot);
  }
}

function lerpAngle(current: number, target: number, alpha: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

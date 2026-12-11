import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { COLLISION_GROUP } from '../config/gameConstants';
import { VehicleTypeConfig } from '../config/vehicleTypes';
import { InputManager } from '../core/InputManager';
import { PhysicsWorld, packCollisionGroups } from '../core/PhysicsWorld';
import { VehicleVisualRig, buildVehicleVisual } from './VehicleFactory';

export interface VehicleCrashInfo {
  deltaV: number;
  damageApplied: number;
}

export class ArcadeVehicle {
  readonly id: string;
  readonly colorHex: string;
  readonly config: VehicleTypeConfig;
  readonly chassis: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  readonly controller: RAPIER.DynamicRayCastVehicleController;
  readonly visual: VehicleVisualRig;

  health: number;
  maxHealth: number;
  private steerAngle = 0;
  private prevVel = new THREE.Vector3();
  private hasPrevVel = false;
  private readonly wheelOffsets: Array<{ x: number; y: number; z: number }>;
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3();
  private readonly hoodBaseY: number;
  private readonly bumperBaseZ: number;

  constructor(
    scene: THREE.Scene,
    physics: PhysicsWorld,
    config: VehicleTypeConfig,
    spawn: { x: number; y: number; z: number; yaw: number },
    colorHex: string,
    id = 'veh',
  ) {
    this.id = id;
    this.colorHex = colorHex;
    this.config = config;
    this.health = config.maxHealth;
    this.maxHealth = config.maxHealth;

    const { width: w, height: h, length: l } = config.dimensions;
    const bodyDesc = physics.rapier.RigidBodyDesc.dynamic()
      .setTranslation(spawn.x, spawn.y, spawn.z)
      .setRotation(yawToQuat(spawn.yaw))
      .setLinearDamping(0.14)
      .setAngularDamping(1.85)
      .setCcdEnabled(true);

    this.chassis = physics.world.createRigidBody(bodyDesc);

    // Raise collider slightly above rigidbody origin so center of mass stays low & cornering resists flipping
    const colliderDesc = physics.rapier.ColliderDesc.cuboid(w * 0.48, h * 0.36, l * 0.48)
      .setTranslation(0, h * 0.46 + 0.14, 0)
      .setMass(config.mass)
      .setFriction(0.35)
      .setRestitution(0.08)
      .setCollisionGroups(
        packCollisionGroups(
          COLLISION_GROUP.VEHICLE,
          COLLISION_GROUP.WORLD | COLLISION_GROUP.VEHICLE,
        ),
      );
    this.collider = physics.world.createCollider(colliderDesc, this.chassis);

    // Evaluate Rapier's built-in DynamicRayCastVehicleController
    this.controller = physics.world.createVehicleController(this.chassis);
    this.controller.indexUpAxis = 1;
    this.controller.setIndexForwardAxis = 2;

    const axleX = w * 0.47;
    const frontZ = l * 0.33;
    const rearZ = -l * 0.33;
    const connY = config.wheelRadius + config.suspensionRestLength * 0.55;

    // Order: 0=FL, 1=FR, 2=RL, 3=RR (+X is left when +Z is forward)
    this.wheelOffsets = [
      { x: axleX, y: connY, z: frontZ },
      { x: -axleX, y: connY, z: frontZ },
      { x: axleX, y: connY, z: rearZ },
      { x: -axleX, y: connY, z: rearZ },
    ];

    const dir = { x: 0, y: -1, z: 0 };
    const axle = { x: -1, y: 0, z: 0 };

    for (let i = 0; i < 4; i++) {
      const off = this.wheelOffsets[i];
      this.controller.addWheel(
        off,
        dir,
        axle,
        config.suspensionRestLength,
        config.wheelRadius,
      );
      this.controller.setWheelSuspensionStiffness(i, config.suspensionStiffness);
      this.controller.setWheelSuspensionCompression(i, config.suspensionCompression);
      this.controller.setWheelSuspensionRelaxation(i, config.suspensionRelaxation);
      this.controller.setWheelMaxSuspensionTravel(i, config.maxSuspensionTravel);
      this.controller.setWheelMaxSuspensionForce(i, config.maxSuspensionForce);
      this.controller.setWheelFrictionSlip(i, config.frictionSlip);
      this.controller.setWheelSideFrictionStiffness(i, config.sideFrictionStiffness);
    }

    this.visual = buildVehicleVisual(config, colorHex);
    this.hoodBaseY = this.visual.hoodMesh.position.y;
    this.bumperBaseZ = this.visual.bumperMesh.position.z;
    scene.add(this.visual.root);

    this.syncVisuals(0, false);
  }

  updateDriver(dt: number, input: InputManager): VehicleCrashInfo | null {
    const { forward, right } = input.getMoveAxes();
    const handbrake = input.isDown('Space');

    if (input.consumePress('KeyR')) {
      this.resetUpright();
    }

    return this.applyDriveControls(dt, forward, -right, handbrake);
  }

  updateAI(
    dt: number,
    throttle: number,
    steerInput: number,
    handbrake: boolean,
  ): VehicleCrashInfo | null {
    return this.applyDriveControls(dt, throttle, steerInput, handbrake);
  }

  private applyDriveControls(
    dt: number,
    forward: number,
    steerInput: number,
    handbrake: boolean,
  ): VehicleCrashInfo | null {
    const speed = this.getSpeedMs();
    const forwardSpeed = this.controller.currentVehicleSpeed();

    // Speed-sensitive steering (left = positive steer around +Y)
    const speedFactor = 1 / (1 + Math.abs(speed) * 0.045);
    const targetSteer = steerInput * this.config.maxSteerRad * speedFactor;
    const steerDelta = this.config.steerSpeed * dt;
    if (Math.abs(targetSteer - this.steerAngle) <= steerDelta) {
      this.steerAngle = targetSteer;
    } else {
      this.steerAngle += Math.sign(targetSteer - this.steerAngle) * steerDelta;
    }

    this.controller.setWheelSteering(0, this.steerAngle);
    this.controller.setWheelSteering(1, this.steerAngle);

    let engine = 0;
    let frontBrake = 0;
    let rearBrake = 0;

    if (forward > 0) {
      if (forwardSpeed < -1.2) {
        frontBrake = this.config.brakeForce;
        rearBrake = this.config.brakeForce;
      } else if (forwardSpeed < this.config.topSpeedMs) {
        const taper = Math.max(0.15, 1 - Math.max(0, forwardSpeed) / (this.config.topSpeedMs * 1.05));
        engine = this.config.engineForce * taper;
      }
    } else if (forward < 0) {
      if (forwardSpeed > 1.2) {
        frontBrake = this.config.brakeForce;
        rearBrake = this.config.brakeForce;
      } else if (forwardSpeed > -this.config.reverseSpeedMs) {
        engine = -this.config.engineForce * 0.58;
      }
    } else {
      // Gentle coasting resistance
      frontBrake = 4;
      rearBrake = 4;
    }

    if (handbrake) {
      rearBrake = this.config.handbrakeForce;
      engine *= 0.25;
      this.controller.setWheelSideFrictionStiffness(2, this.config.driftSideFriction);
      this.controller.setWheelSideFrictionStiffness(3, this.config.driftSideFriction);
    } else {
      this.controller.setWheelSideFrictionStiffness(2, this.config.sideFrictionStiffness);
      this.controller.setWheelSideFrictionStiffness(3, this.config.sideFrictionStiffness);
    }

    // All-wheel or rear-biased arcade drive for reliable hill/curb climbing
    for (let i = 0; i < 4; i++) {
      this.controller.setWheelEngineForce(i, i >= 2 ? engine * 0.65 : engine * 0.35);
      this.controller.setWheelBrake(i, i >= 2 ? rearBrake : frontBrake);
    }

    const wheelMask = packCollisionGroups(COLLISION_GROUP.VEHICLE, COLLISION_GROUP.WORLD);
    this.controller.updateVehicle(dt, undefined, wheelMask);

    const crash = this.detectCrashDamage();
    this.syncVisuals(dt, forward < 0 || handbrake);
    return crash;
  }

  updateParked(dt: number): void {
    for (let i = 0; i < 4; i++) {
      this.controller.setWheelEngineForce(i, 0);
      this.controller.setWheelBrake(i, 25);
    }
    const wheelMask = packCollisionGroups(COLLISION_GROUP.VEHICLE, COLLISION_GROUP.WORLD);
    this.controller.updateVehicle(dt, undefined, wheelMask);
    this.detectCrashDamage();
    this.syncVisuals(dt, false);
  }

  resetUpright(): void {
    const pos = this.chassis.translation();
    const yaw = this.getHeadingYaw();
    this.chassis.setTranslation({ x: pos.x, y: pos.y + 1.15, z: pos.z }, true);
    this.chassis.setRotation(yawToQuat(yaw), true);
    this.chassis.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.hasPrevVel = false;
  }

  isFlipped(): boolean {
    const r = this.chassis.rotation();
    this.tmpQuat.set(r.x, r.y, r.z, r.w);
    this.tmpUp.set(0, 1, 0).applyQuaternion(this.tmpQuat);
    return this.tmpUp.y < 0.45;
  }

  getPosition(): THREE.Vector3 {
    const t = this.chassis.translation();
    return new THREE.Vector3(t.x, t.y, t.z);
  }

  getHeadingYaw(): number {
    const r = this.chassis.rotation();
    this.tmpQuat.set(r.x, r.y, r.z, r.w);
    this.tmpVec.set(0, 0, 1).applyQuaternion(this.tmpQuat);
    return Math.atan2(this.tmpVec.x, this.tmpVec.z);
  }

  getSpeedMs(): number {
    const v = this.chassis.linvel();
    return Math.hypot(v.x, v.z);
  }

  getSpeedKmh(): number {
    return this.getSpeedMs() * 3.6;
  }

  getHealthRatio(): number {
    return Math.max(0, this.health / this.maxHealth);
  }

  getExitCandidate(sideSign: number): THREE.Vector3 {
    const r = this.chassis.rotation();
    this.tmpQuat.set(r.x, r.y, r.z, r.w);
    const localOffset = new THREE.Vector3(sideSign * (this.config.dimensions.width * 0.65 + 0.85), 1.0, 0);
    localOffset.applyQuaternion(this.tmpQuat);
    const pos = this.getPosition();
    return pos.add(localOffset);
  }

  private detectCrashDamage(): VehicleCrashInfo | null {
    const v = this.chassis.linvel();
    if (!this.hasPrevVel) {
      this.prevVel.set(v.x, v.y, v.z);
      this.hasPrevVel = true;
      return null;
    }

    const deltaV = Math.hypot(v.x - this.prevVel.x, v.z - this.prevVel.z);
    this.prevVel.set(v.x, v.y, v.z);

    // Ignore minor curb taps; trigger visible damage on hard crashes
    if (deltaV < 5.2) return null;

    const damage = (deltaV - 4.8) * 6.5;
    this.health = Math.max(0, this.health - damage);
    this.updateDamageVisuals();
    return { deltaV, damageApplied: damage };
  }

  private updateDamageVisuals(): void {
    const dmg = 1 - this.getHealthRatio();
    const darkened = this.visual.baseColor.clone().lerp(new THREE.Color(0x1b1d24), dmg * 0.62);
    this.visual.bodyMat.color.copy(darkened);
    this.visual.bodyMat.roughness = THREE.MathUtils.lerp(0.35, 0.92, dmg);

    // Physical bumper & hood crumple tilt
    this.visual.bumperMesh.position.z = this.bumperBaseZ - dmg * 0.16;
    this.visual.bumperMesh.rotation.z = dmg * 0.14;
    this.visual.hoodMesh.position.y = this.hoodBaseY + dmg * 0.08;
    this.visual.hoodMesh.rotation.x = -dmg * 0.16;
  }

  private syncVisuals(dt: number, braking: boolean): void {
    const t = this.chassis.translation();
    const r = this.chassis.rotation();
    this.visual.root.position.set(t.x, t.y, t.z);
    this.visual.root.quaternion.set(r.x, r.y, r.z, r.w);

    this.visual.brakeLightsMat.emissiveIntensity = braking ? 2.2 : 0.45;

    for (let i = 0; i < 4; i++) {
      const off = this.wheelOffsets[i];
      const suspLen = this.controller.wheelSuspensionLength(i) ?? this.config.suspensionRestLength;
      const steer = this.controller.wheelSteering(i) ?? 0;
      const spin = this.controller.wheelRotation(i) ?? 0;

      const pivot = this.visual.wheelPivots[i];
      pivot.position.set(off.x, off.y - suspLen, off.z);
      pivot.rotation.y = steer;
      this.visual.wheelSpins[i].rotation.x = spin;
    }

    // Pooled smoke puffs when damaged below 65%
    const ratio = this.getHealthRatio();
    const showSmoke = ratio < 0.65;
    for (const puff of this.visual.smokePuffs) {
      if (!showSmoke) {
        puff.mesh.visible = false;
        continue;
      }
      puff.mesh.visible = true;
      puff.age += dt;
      if (puff.age >= puff.life) {
        puff.age = 0;
        puff.vx = (Math.random() - 0.5) * 0.6;
        puff.vy = 1.4 + Math.random() * 1.1;
        puff.vz = -0.5 - Math.random() * 0.6;
        puff.mesh.position.set(
          (Math.random() - 0.5) * 0.5,
          this.hoodBaseY + 0.25,
          this.config.dimensions.length * 0.34,
        );
      } else {
        puff.mesh.position.x += puff.vx * dt;
        puff.mesh.position.y += puff.vy * dt;
        puff.mesh.position.z += puff.vz * dt;
      }
      const p = puff.age / puff.life;
      const mat = puff.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - p) * (ratio < 0.3 ? 0.78 : 0.45);
      mat.color.setHex(ratio < 0.25 ? 0xf97316 : ratio < 0.45 ? 0x374151 : 0x9ca3af);
      const scale = 0.6 + p * (ratio < 0.3 ? 1.8 : 1.2);
      puff.mesh.scale.setScalar(scale);
    }
  }
}

function yawToQuat(yaw: number): { x: number; y: number; z: number; w: number } {
  const half = yaw * 0.5;
  return { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
}

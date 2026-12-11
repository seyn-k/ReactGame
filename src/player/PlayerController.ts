import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { COLLISION_GROUP, PLAYER_CONFIG } from '../config/gameConstants';
import { InputManager } from '../core/InputManager';
import { PhysicsWorld, packCollisionGroups } from '../core/PhysicsWorld';

export class PlayerController {
  readonly mesh: THREE.Group;
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;

  private readonly controller: RAPIER.KinematicCharacterController;
  private readonly jacketMat: THREE.MeshStandardMaterial;
  private readonly leftLeg: THREE.Mesh;
  private readonly rightLeg: THREE.Mesh;
  private readonly leftArm: THREE.Mesh;
  private readonly rightArm: THREE.Mesh;

  private velocity = new THREE.Vector3();
  private verticalVel = 0;
  private grounded = false;
  private facingYaw = 0;
  private stridePhase = 0;
  private currentSpeed = 0;
  private inVehicle = false;
  private clothingColor = '#1c2541';

  constructor(
    scene: THREE.Scene,
    physics: PhysicsWorld,
    spawnPos: { x: number; y: number; z: number } = PLAYER_CONFIG.clinicSpawn,
  ) {
    const bodyDesc = physics.rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(
      spawnPos.x,
      spawnPos.y,
      spawnPos.z,
    );
    this.body = physics.world.createRigidBody(bodyDesc);

    const colliderDesc = physics.rapier.ColliderDesc.capsule(
      PLAYER_CONFIG.halfHeight,
      PLAYER_CONFIG.radius,
    ).setCollisionGroups(packCollisionGroups(COLLISION_GROUP.PLAYER, COLLISION_GROUP.WORLD));
    this.collider = physics.world.createCollider(colliderDesc, this.body);

    this.controller = physics.world.createCharacterController(0.03);
    this.controller.enableAutostep(0.45, 0.25, true);
    this.controller.enableSnapToGround(0.35);
    this.controller.setMaxSlopeClimbAngle((48 * Math.PI) / 180);
    this.controller.setMinSlopeSlideAngle((35 * Math.PI) / 180);

    // Stylized original protagonist mesh
    this.mesh = new THREE.Group();
    this.jacketMat = new THREE.MeshStandardMaterial({ color: 0x1c2541, roughness: 0.55 });
    const jacketMat = this.jacketMat;
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x5ce1e6,
      emissive: 0x19a3ad,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xd99b78, roughness: 0.7 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x121626, roughness: 0.8 });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.62, 0.3), jacketMat);
    torso.position.y = 0.22;
    torso.castShadow = true;
    this.mesh.add(torso);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 0.32), trimMat);
    stripe.position.y = 0.3;
    this.mesh.add(stripe);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.32), skinMat);
    head.position.y = 0.72;
    head.castShadow = true;
    this.mesh.add(head);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.14), trimMat);
    visor.position.set(0, 0.74, -0.12);
    this.mesh.add(visor);

    const legGeo = new THREE.BoxGeometry(0.18, 0.58, 0.2);
    this.leftLeg = new THREE.Mesh(legGeo, pantsMat);
    this.leftLeg.position.set(-0.14, -0.4, 0);
    this.leftLeg.castShadow = true;
    this.mesh.add(this.leftLeg);

    this.rightLeg = new THREE.Mesh(legGeo, pantsMat);
    this.rightLeg.position.set(0.14, -0.4, 0);
    this.rightLeg.castShadow = true;
    this.mesh.add(this.rightLeg);

    const armGeo = new THREE.BoxGeometry(0.14, 0.52, 0.16);
    this.leftArm = new THREE.Mesh(armGeo, jacketMat);
    this.leftArm.position.set(-0.35, 0.18, 0);
    this.leftArm.castShadow = true;
    this.mesh.add(this.leftArm);

    this.rightArm = new THREE.Mesh(armGeo, jacketMat);
    this.rightArm.position.set(0.35, 0.18, 0);
    this.rightArm.castShadow = true;
    this.mesh.add(this.rightArm);

    scene.add(this.mesh);
    this.syncVisuals(0);
  }

  setClothingColor(hex: string): void {
    this.clothingColor = hex;
    this.jacketMat.color.set(hex);
  }

  getClothingColor(): string {
    return this.clothingColor;
  }

  cycleClothingColor(palette: string[]): string {
    const idx = palette.indexOf(this.clothingColor);
    const next = palette[(idx + 1) % palette.length];
    this.setClothingColor(next);
    return next;
  }

  setInVehicle(inVehicle: boolean): void {
    this.inVehicle = inVehicle;
    this.mesh.visible = !inVehicle;
    this.collider.setCollisionGroups(
      inVehicle ? 0 : packCollisionGroups(COLLISION_GROUP.PLAYER, COLLISION_GROUP.WORLD),
    );
  }

  isInVehicle(): boolean {
    return this.inVehicle;
  }

  updateFixed(dt: number, input: InputManager, cameraYaw: number): void {
    if (this.inVehicle) return;
    const { forward, right } = input.getMoveAxes();
    const hasMove = forward !== 0 || right !== 0;

    // Camera-relative movement on XZ plane
    const forwardX = -Math.sin(cameraYaw);
    const forwardZ = -Math.cos(cameraYaw);
    const rightX = Math.cos(cameraYaw);
    const rightZ = -Math.sin(cameraYaw);

    let wishX = forwardX * forward + rightX * right;
    let wishZ = forwardZ * forward + rightZ * right;
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 0.001) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }

    const targetSpeed = hasMove
      ? input.isSprinting()
        ? PLAYER_CONFIG.sprintSpeed
        : PLAYER_CONFIG.walkSpeed
      : 0;

    const accel = this.grounded ? PLAYER_CONFIG.acceleration : PLAYER_CONFIG.airAcceleration;
    const targetVx = wishX * targetSpeed;
    const targetVz = wishZ * targetSpeed;

    this.velocity.x = moveTowards(this.velocity.x, targetVx, accel * dt);
    this.velocity.z = moveTowards(this.velocity.z, targetVz, accel * dt);

    if (this.grounded && this.verticalVel < 0) {
      this.verticalVel = -1.5;
    }
    if (this.grounded && input.consumePress('Space')) {
      this.verticalVel = PLAYER_CONFIG.jumpVelocity;
      this.grounded = false;
    } else {
      this.verticalVel += PLAYER_CONFIG.gravity * dt;
    }

    const desiredDelta = {
      x: this.velocity.x * dt,
      y: this.verticalVel * dt,
      z: this.velocity.z * dt,
    };

    const filterGroups = packCollisionGroups(COLLISION_GROUP.PLAYER, COLLISION_GROUP.WORLD);
    this.controller.computeColliderMovement(this.collider, desiredDelta, undefined, filterGroups);
    const movement = this.controller.computedMovement();
    this.grounded = this.controller.computedGrounded();

    if (this.grounded && this.verticalVel < 0) {
      this.verticalVel = -0.5;
    }

    const pos = this.body.translation();
    this.body.setNextKinematicTranslation({
      x: pos.x + movement.x,
      y: pos.y + movement.y,
      z: pos.z + movement.z,
    });

    this.currentSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.currentSpeed > 0.35 && hasMove) {
      const targetYaw = Math.atan2(-wishX, -wishZ);
      this.facingYaw = lerpAngle(this.facingYaw, targetYaw, Math.min(1, 14 * dt));
    }

    this.syncVisuals(dt);
  }

  teleport(pos: { x: number; y: number; z: number }): void {
    this.velocity.set(0, 0, 0);
    this.verticalVel = 0;
    this.body.setTranslation(pos, true);
    this.body.setNextKinematicTranslation(pos);
    this.syncVisuals(0);
  }

  getPosition(): THREE.Vector3 {
    const t = this.body.translation();
    return new THREE.Vector3(t.x, t.y, t.z);
  }

  isGrounded(): boolean {
    return this.grounded;
  }

  getHorizontalSpeed(): number {
    return this.currentSpeed;
  }

  private syncVisuals(dt: number): void {
    const t = this.body.translation();
    this.mesh.position.set(t.x, t.y - 0.16, t.z);
    this.mesh.rotation.y = this.facingYaw;

    if (this.currentSpeed > 0.3 && this.grounded) {
      this.stridePhase += dt * this.currentSpeed * 2.1;
      const swing = Math.sin(this.stridePhase) * 0.55;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      this.leftArm.rotation.x = -swing * 0.7;
      this.rightArm.rotation.x = swing * 0.7;
    } else {
      this.leftLeg.rotation.x *= 0.8;
      this.rightLeg.rotation.x *= 0.8;
      this.leftArm.rotation.x *= 0.8;
      this.rightArm.rotation.x *= 0.8;
    }
  }
}

function moveTowards(current: number, target: number, maxDelta: number): number {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

function lerpAngle(current: number, target: number, alpha: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

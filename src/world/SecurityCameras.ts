import * as THREE from 'three';
import { COLLISION_GROUP } from '../config/gameConstants';
import { OutfitBoothDef, SecurityCameraDef } from '../config/wantedTypes';
import { PhysicsWorld, packCollisionGroups } from '../core/PhysicsWorld';

export class SecurityCameras {
  private readonly cameras: SecurityCameraDef[];
  private readonly booths: OutfitBoothDef[];
  private readonly ledMesh: THREE.InstancedMesh;
  private readonly colorIdle = new THREE.Color(0x22d3ee);
  private readonly colorAlert = new THREE.Color(0xff2a55);

  constructor(
    scene: THREE.Scene,
    cameras: SecurityCameraDef[],
    booths: OutfitBoothDef[],
  ) {
    this.cameras = cameras;
    this.booths = booths;

    const poleGeo = new THREE.BoxGeometry(0.18, 4.6, 0.18);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.6 });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, cameras.length);

    const headGeo = new THREE.BoxGeometry(0.35, 0.28, 0.65);
    const headMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.5 });
    const heads = new THREE.InstancedMesh(headGeo, headMat, cameras.length);

    const ledGeo = new THREE.SphereGeometry(0.14, 8, 8);
    const ledMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.ledMesh = new THREE.InstancedMesh(ledGeo, ledMat, cameras.length);

    const dummy = new THREE.Object3D();
    for (let i = 0; i < cameras.length; i++) {
      const c = cameras[i];
      dummy.position.set(c.x, 2.3, c.z);
      dummy.rotation.set(0, c.yaw, 0);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);

      dummy.position.set(c.x + Math.sin(c.yaw) * 0.35, 4.5, c.z + Math.cos(c.yaw) * 0.35);
      dummy.rotation.set(0.28, c.yaw, 0);
      dummy.updateMatrix();
      heads.setMatrixAt(i, dummy.matrix);

      dummy.position.set(c.x + Math.sin(c.yaw) * 0.65, 4.42, c.z + Math.cos(c.yaw) * 0.65);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      this.ledMesh.setMatrixAt(i, dummy.matrix);
      this.ledMesh.setColorAt(i, this.colorIdle);
    }

    poles.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
    this.ledMesh.instanceMatrix.needsUpdate = true;
    if (this.ledMesh.instanceColor) this.ledMesh.instanceColor.needsUpdate = true;

    scene.add(poles, heads, this.ledMesh);

    // Outfit Change Lockers (for testing/swapping clothing colour out of sight)
    const boothMat = new THREE.MeshStandardMaterial({
      color: 0x1e1b4b,
      emissive: 0xa855f7,
      emissiveIntensity: 0.45,
      roughness: 0.4,
    });
    const padMat = new THREE.MeshBasicMaterial({ color: 0xe879f9, transparent: true, opacity: 0.65 });

    for (const b of booths) {
      const kiosk = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.3, 1.0), boothMat);
      kiosk.position.set(b.x, 1.35, b.z);
      kiosk.castShadow = true;
      scene.add(kiosk);

      const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.0, 0.08, 20), padMat);
      pad.position.set(b.x, 0.24, b.z);
      scene.add(pad);
    }
  }

  findNearestOutfitBooth(pos: THREE.Vector3, maxDist = 3.2): OutfitBoothDef | null {
    for (const b of this.booths) {
      if (Math.hypot(b.x - pos.x, b.z - pos.z) <= maxDist) {
        return b;
      }
    }
    return null;
  }

  checkPlayerInSight(
    playerPos: THREE.Vector3,
    physics: PhysicsWorld,
  ): SecurityCameraDef | null {
    const worldMask = packCollisionGroups(0xffff, COLLISION_GROUP.WORLD);
    let spottedBy: SecurityCameraDef | null = null;

    for (let i = 0; i < this.cameras.length; i++) {
      const c = this.cameras[i];
      const dx = playerPos.x - c.x;
      const dz = playerPos.z - c.z;
      const dist = Math.hypot(dx, dz);

      let sees = false;
      if (dist <= c.range) {
        const fwdX = Math.sin(c.yaw);
        const fwdZ = Math.cos(c.yaw);
        const dot = (dx * fwdX + dz * fwdZ) / Math.max(0.001, dist);
        const cosHalfFov = Math.cos(((c.fovDeg * 0.5) * Math.PI) / 180);
        if (dot >= cosHalfFov) {
          const origin = { x: c.x, y: 4.35, z: c.z };
          const target = { x: playerPos.x, y: playerPos.y + 0.9, z: playerPos.z };
          const rx = target.x - origin.x;
          const ry = target.y - origin.y;
          const rz = target.z - origin.z;
          const len = Math.hypot(rx, ry, rz);
          const hit = physics.castRay(
            origin,
            { x: rx / len, y: ry / len, z: rz / len },
            len - 0.3,
            worldMask,
          );
          if (!hit) {
            sees = true;
            if (!spottedBy) spottedBy = c;
          }
        }
      }

      this.ledMesh.setColorAt(i, sees ? this.colorAlert : this.colorIdle);
    }

    if (this.ledMesh.instanceColor) {
      this.ledMesh.instanceColor.needsUpdate = true;
    }
    return spottedBy;
  }
}

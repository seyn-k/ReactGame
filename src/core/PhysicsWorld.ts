import RAPIER from '@dimforge/rapier3d-compat';
import { PLAYER_CONFIG } from '../config/gameConstants';

export interface RaycastHit {
  distance: number;
  point: { x: number; y: number; z: number };
  normal: { x: number; y: number; z: number };
  colliderHandle: number;
}

export function packCollisionGroups(membership: number, filter: number): number {
  return ((membership & 0xffff) << 16) | (filter & 0xffff);
}

export class PhysicsWorld {
  readonly rapier: typeof RAPIER;
  readonly world: RAPIER.World;

  private constructor(rapier: typeof RAPIER, world: RAPIER.World) {
    this.rapier = rapier;
    this.world = world;
  }

  static async create(): Promise<PhysicsWorld> {
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: PLAYER_CONFIG.gravity, z: 0 });
    return new PhysicsWorld(RAPIER, world);
  }

  step(): void {
    this.world.step();
  }

  createStaticBox(
    hx: number,
    hy: number,
    hz: number,
    x: number,
    y: number,
    z: number,
    collisionGroups: number,
    rotationEuler?: { x: number; y: number; z: number },
  ): RAPIER.Collider {
    const bodyDesc = this.rapier.RigidBodyDesc.fixed().setTranslation(x, y, z);
    if (rotationEuler) {
      const q = eulerToQuat(rotationEuler.x, rotationEuler.y, rotationEuler.z);
      bodyDesc.setRotation(q);
    }
    const body = this.world.createRigidBody(bodyDesc);
    const colliderDesc = this.rapier.ColliderDesc.cuboid(hx, hy, hz)
      .setCollisionGroups(collisionGroups)
      .setFriction(0.8);
    return this.world.createCollider(colliderDesc, body);
  }

  castRay(
    origin: { x: number; y: number; z: number },
    direction: { x: number; y: number; z: number },
    maxDistance: number,
    filterGroups?: number,
    excludeCollider?: RAPIER.Collider,
  ): RaycastHit | null {
    const ray = new this.rapier.Ray(origin, direction);
    const hit = this.world.castRayAndGetNormal(
      ray,
      maxDistance,
      true,
      undefined,
      filterGroups,
      excludeCollider,
    );
    if (!hit) return null;

    const pt = ray.pointAt(hit.timeOfImpact);
    return {
      distance: hit.timeOfImpact,
      point: { x: pt.x, y: pt.y, z: pt.z },
      normal: { x: hit.normal.x, y: hit.normal.y, z: hit.normal.z },
      colliderHandle: hit.collider.handle,
    };
  }
}

function eulerToQuat(rx: number, ry: number, rz: number): { x: number; y: number; z: number; w: number } {
  const cx = Math.cos(rx * 0.5);
  const sx = Math.sin(rx * 0.5);
  const cy = Math.cos(ry * 0.5);
  const sy = Math.sin(ry * 0.5);
  const cz = Math.cos(rz * 0.5);
  const sz = Math.sin(rz * 0.5);

  return {
    w: cx * cy * cz - sx * sy * sz,
    x: sx * cy * cz + cx * sy * sz,
    y: cx * sy * cz - sx * cy * sz,
    z: cx * cy * sz + sx * sy * cz,
  };
}

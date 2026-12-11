import * as THREE from 'three';
import worldJson from '../config/world.json';
import { COLLISION_GROUP } from '../config/gameConstants';
import { BuildingDef, DistrictId, RoadDef, WorldConfig } from '../config/worldTypes';
import { PhysicsWorld, packCollisionGroups } from '../core/PhysicsWorld';
import { createSunsetSkyTexture, createWorldMaterials } from './WorldMaterials';

interface BoxTransform {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  ry?: number;
  color?: string;
}

export class WorldLoader {
  readonly config: WorldConfig = worldJson as WorldConfig;
  readonly entityCount: number;
  readonly clinicZone: { center: THREE.Vector3; radius: number };

  private readonly waterMeshes: THREE.Mesh[] = [];

  constructor(scene: THREE.Scene, physics: PhysicsWorld) {
    const worldGroup = packCollisionGroups(COLLISION_GROUP.WORLD, 0xffff);
    const mats = createWorldMaterials();
    let entities = 0;

    // Sunset atmosphere & single shadow-casting directional sun
    scene.background = new THREE.Color(0x281c3a);
    scene.fog = new THREE.FogExp2(0x3a2448, 0.0024);

    scene.add(new THREE.HemisphereLight(0xffb48a, 0x202846, 0.95));

    const sun = new THREE.DirectionalLight(0xff9b66, 2.25);
    sun.position.set(-140, 82, 95);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 520;
    const shadowHalf = 220;
    sun.shadow.camera.left = -shadowHalf;
    sun.shadow.camera.right = shadowHalf;
    sun.shadow.camera.top = shadowHalf;
    sun.shadow.camera.bottom = -shadowHalf;
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(480, 24, 16),
      new THREE.MeshBasicMaterial({
        map: createSunsetSkyTexture(),
        side: THREE.BackSide,
        depthWrite: false,
      }),
    );
    scene.add(skyDome);

    // 500x500m ground base + collider
    const baseSize = this.config.meta.sizeMeters;
    const groundMesh = new THREE.Mesh(new THREE.BoxGeometry(baseSize, 1, baseSize), mats.ground);
    groundMesh.position.set(0, -0.5, 0);
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);
    physics.createStaticBox(baseSize * 0.5, 0.5, baseSize * 0.5, 0, -0.5, 0, worldGroup);
    entities += 1;

    // Shoreline & outer boundary colliders (keeps player inside 500x500 city & out of deep water)
    const boundaryBoxes: BoxTransform[] = [
      { x: -249, y: 1.5, z: 0, sx: 2, sy: 3, sz: 500 },
      { x: 0, y: 1.5, z: -249, sx: 500, sy: 3, sz: 2 },
      { x: 214, y: 0.7, z: -15, sx: 1.5, sy: 1.4, sz: 450, color: '#6b7280' },
      { x: -50, y: 0.7, z: 222, sx: 360, sy: 1.4, sz: 1.5, color: '#6b7280' },
    ];
    for (const b of boundaryBoxes) {
      physics.createStaticBox(b.sx * 0.5, b.sy * 0.5, b.sz * 0.5, b.x, b.y, b.z, worldGroup);
      entities += 1;
    }

    // Roads & Intersections
    const roadBoxes: BoxTransform[] = this.config.roads.map((r) => {
      const len = r.end - r.start;
      const mid = (r.start + r.end) * 0.5;
      return r.axis === 'z'
        ? { x: r.coord, y: 0.01, z: mid, sx: r.width, sy: 0.02, sz: len }
        : { x: mid, y: 0.01, z: r.coord, sx: len, sy: 0.02, sz: r.width };
    });
    scene.add(createInstancedBoxes(roadBoxes, mats.asphalt, false, true));

    const intersectionBoxes: BoxTransform[] = this.config.intersections.map((it) => ({
      x: it.x,
      y: 0.018,
      z: it.z,
      sx: it.width,
      sy: 0.02,
      sz: it.depth,
    }));
    scene.add(createInstancedBoxes(intersectionBoxes, mats.asphalt, false, true));

    // Lane markings & Pedestrian zebra crossings
    const { whiteMarks, yellowMarks, crosswalks } = buildRoadMarkings(this.config.roads);
    if (whiteMarks.length > 0) scene.add(createInstancedBoxes(whiteMarks, mats.laneWhite, false, false));
    if (yellowMarks.length > 0) scene.add(createInstancedBoxes(yellowMarks, mats.laneYellow, false, false));
    if (crosswalks.length > 0) scene.add(createInstancedBoxes(crosswalks, mats.laneWhite, false, false));

    // Raised Pavements (with Rapier static colliders)
    const pavementColorByDistrict: Record<DistrictId, string> = {
      downtown: '#8c94a8',
      beach: '#c2b9a5',
      docks: '#797f8a',
    };
    const pavementBoxes: BoxTransform[] = this.config.pavements.map((p) => {
      physics.createStaticBox(p.width * 0.5, 0.1, p.depth * 0.5, p.x, 0.1, p.z, worldGroup);
      entities += 1;
      return {
        x: p.x,
        y: 0.1,
        z: p.z,
        sx: p.width,
        sy: 0.2,
        sz: p.depth,
        color: pavementColorByDistrict[p.district],
      };
    });
    scene.add(createInstancedBoxes(pavementBoxes, mats.pavement, false, true));

    // Boardwalk & Beach Sand
    const bw = this.config.boardwalk;
    const boardwalkMesh = new THREE.Mesh(new THREE.BoxGeometry(bw.width, 0.28, bw.depth), mats.boardwalk);
    boardwalkMesh.position.set(bw.x, 0.14, bw.z);
    boardwalkMesh.receiveShadow = true;
    scene.add(boardwalkMesh);
    physics.createStaticBox(bw.width * 0.5, 0.14, bw.depth * 0.5, bw.x, 0.14, bw.z, worldGroup);
    entities += 1;

    const sand = this.config.beachSand;
    const sandMesh = new THREE.Mesh(new THREE.BoxGeometry(sand.width, 0.12, sand.depth), mats.sand);
    sandMesh.position.set(sand.x, 0.04, sand.z);
    sandMesh.receiveShadow = true;
    scene.add(sandMesh);

    // Coastal & Harbour Water
    for (const w of this.config.waterRegions) {
      const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(w.width, w.depth), mats.water);
      waterMesh.rotation.x = -Math.PI / 2;
      waterMesh.position.set(w.x, -0.18, w.z);
      waterMesh.receiveShadow = true;
      scene.add(waterMesh);
      this.waterMeshes.push(waterMesh);
    }

    // Group buildings into instanced batches + add Rapier colliders
    const towers: BoxTransform[] = [];
    const towerRoofs: BoxTransform[] = [];
    const neonSigns: BoxTransform[] = [];
    const beachShops: BoxTransform[] = [];
    const awnings: BoxTransform[] = [];
    const warehouses: BoxTransform[] = [];
    const containers: BoxTransform[] = [];
    const craneParts: BoxTransform[] = [];

    for (const b of this.config.buildings) {
      entities += addBuildingData(b, {
        physics,
        worldGroup,
        towers,
        towerRoofs,
        neonSigns,
        beachShops,
        awnings,
        warehouses,
        containers,
        craneParts,
      });
    }

    if (towers.length) scene.add(createInstancedBoxes(towers, mats.tower, true, true));
    if (towerRoofs.length) scene.add(createInstancedBoxes(towerRoofs, mats.rooftop, true, true));
    if (neonSigns.length) scene.add(createInstancedBoxes(neonSigns, mats.neonSign, false, false));
    if (beachShops.length) scene.add(createInstancedBoxes(beachShops, mats.beachShop, true, true));
    if (awnings.length) scene.add(createInstancedBoxes(awnings, mats.awning, true, false));
    if (warehouses.length) scene.add(createInstancedBoxes(warehouses, mats.warehouse, true, true));
    if (containers.length) scene.add(createInstancedBoxes(containers, mats.container, true, true));
    if (craneParts.length) scene.add(createInstancedBoxes(craneParts, mats.crane, true, true));

    // Street lights (poles + glowing bulbs)
    const poles: BoxTransform[] = [];
    const bulbs: BoxTransform[] = [];
    for (const sl of this.config.streetLights) {
      poles.push({ x: sl.x, y: 2.8, z: sl.z, sx: 0.22, sy: 5.6, sz: 0.22 });
      const armOffset = Math.cos(sl.yaw) * 0.9;
      poles.push({ x: sl.x + armOffset * 0.5, y: 5.55, z: sl.z, sx: 1.1, sy: 0.14, sz: 0.16 });
      bulbs.push({ x: sl.x + armOffset, y: 5.42, z: sl.z, sx: 0.55, sy: 0.14, sz: 0.28 });
    }
    if (poles.length) scene.add(createInstancedBoxes(poles, mats.pole, true, false));
    if (bulbs.length) scene.add(createInstancedBoxes(bulbs, mats.lampBulb, false, false));

    // Downtown Clinic respawn pad
    const cp = this.config.clinicPad;
    const clinicMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(cp.radius, cp.radius + 0.2, 0.16, 24),
      new THREE.MeshStandardMaterial({
        color: 0x16a89c,
        emissive: 0x18e0cf,
        emissiveIntensity: 0.8,
        roughness: 0.35,
      }),
    );
    clinicMesh.position.set(cp.x, 0.24, cp.z);
    clinicMesh.receiveShadow = true;
    scene.add(clinicMesh);
    this.clinicZone = { center: new THREE.Vector3(cp.x, 0.2, cp.z), radius: cp.radius };

    this.entityCount = entities;
  }

  getDistrictAt(x: number, z: number): string {
    for (const key of Object.keys(this.config.districts) as DistrictId[]) {
      const d = this.config.districts[key];
      if (
        x >= d.bounds.minX &&
        x <= d.bounds.maxX &&
        z >= d.bounds.minZ &&
        z <= d.bounds.maxZ
      ) {
        return d.label;
      }
    }
    return 'Harbour';
  }

  update(dt: number): void {
    for (const w of this.waterMeshes) {
      const mat = w.material as THREE.MeshStandardMaterial;
      if (mat.map) {
        mat.map.offset.y = (mat.map.offset.y + dt * 0.03) % 1;
      }
    }
  }
}

function addBuildingData(
  b: BuildingDef,
  ctx: {
    physics: PhysicsWorld;
    worldGroup: number;
    towers: BoxTransform[];
    towerRoofs: BoxTransform[];
    neonSigns: BoxTransform[];
    beachShops: BoxTransform[];
    awnings: BoxTransform[];
    warehouses: BoxTransform[];
    containers: BoxTransform[];
    craneParts: BoxTransform[];
  },
): number {
  if (b.kind === 'tower') {
    ctx.towers.push({ x: b.x, y: b.height * 0.5, z: b.z, sx: b.width, sy: b.height, sz: b.depth, color: b.color });
    ctx.towerRoofs.push({
      x: b.x,
      y: b.height + 0.7,
      z: b.z,
      sx: b.width * 0.62,
      sy: 1.4,
      sz: b.depth * 0.62,
    });
    if (b.neonSign) {
      ctx.neonSigns.push({
        x: b.x,
        y: Math.min(b.height - 2.2, 11.5),
        z: b.z + b.depth * 0.5 + 0.18,
        sx: b.width * 0.58,
        sy: 1.15,
        sz: 0.25,
        color: b.accentColor,
      });
    }
    ctx.physics.createStaticBox(b.width * 0.5, b.height * 0.5, b.depth * 0.5, b.x, b.height * 0.5, b.z, ctx.worldGroup);
    return 1;
  }

  if (b.kind === 'shop' || b.kind === 'cafe') {
    ctx.beachShops.push({
      x: b.x,
      y: b.height * 0.5,
      z: b.z,
      sx: b.width,
      sy: b.height,
      sz: b.depth,
      color: b.color,
    });
    ctx.awnings.push({
      x: b.x - b.width * 0.5 - 1.1,
      y: 3.1,
      z: b.z,
      sx: 2.2,
      sy: 0.22,
      sz: b.depth * 0.85,
      color: b.accentColor,
    });
    if (b.neonSign) {
      ctx.neonSigns.push({
        x: b.x - b.width * 0.5 - 0.16,
        y: 3.9,
        z: b.z,
        sx: 0.2,
        sy: 0.65,
        sz: b.depth * 0.45,
        color: b.accentColor,
      });
    }
    ctx.physics.createStaticBox(b.width * 0.5, b.height * 0.5, b.depth * 0.5, b.x, b.height * 0.5, b.z, ctx.worldGroup);
    return 1;
  }

  if (b.kind === 'warehouse') {
    ctx.warehouses.push({
      x: b.x,
      y: b.height * 0.5,
      z: b.z,
      sx: b.width,
      sy: b.height,
      sz: b.depth,
      color: b.color,
    });
    ctx.towerRoofs.push({
      x: b.x,
      y: b.height + 0.35,
      z: b.z,
      sx: b.width + 0.6,
      sy: 0.7,
      sz: b.depth + 0.6,
    });
    ctx.physics.createStaticBox(b.width * 0.5, b.height * 0.5, b.depth * 0.5, b.x, b.height * 0.5, b.z, ctx.worldGroup);
    return 1;
  }

  if (b.kind === 'container') {
    ctx.containers.push({
      x: b.x,
      y: b.height * 0.5,
      z: b.z,
      sx: b.width,
      sy: b.height,
      sz: b.depth,
      color: b.color,
    });
    ctx.physics.createStaticBox(b.width * 0.5, b.height * 0.5, b.depth * 0.5, b.x, b.height * 0.5, b.z, ctx.worldGroup);
    return 1;
  }

  // Harbour crane: vertical mast + horizontal jib + counterweight + beacon
  ctx.craneParts.push(
    { x: b.x, y: b.height * 0.5, z: b.z, sx: 2.6, sy: b.height, sz: 2.6, color: b.color },
    { x: b.x + 8, y: b.height - 1.5, z: b.z, sx: 26, sy: 1.8, sz: 2.2, color: b.color },
    { x: b.x - 6, y: b.height - 1.5, z: b.z, sx: 6, sy: 2.8, sz: 3.0, color: '#374151' },
  );
  ctx.neonSigns.push({
    x: b.x,
    y: b.height + 0.6,
    z: b.z,
    sx: 0.7,
    sy: 0.7,
    sz: 0.7,
    color: b.accentColor,
  });
  ctx.physics.createStaticBox(1.5, b.height * 0.5, 1.5, b.x, b.height * 0.5, b.z, ctx.worldGroup);
  return 1;
}

function buildRoadMarkings(roads: RoadDef[]): {
  whiteMarks: BoxTransform[];
  yellowMarks: BoxTransform[];
  crosswalks: BoxTransform[];
} {
  const whiteMarks: BoxTransform[] = [];
  const yellowMarks: BoxTransform[] = [];
  const crosswalks: BoxTransform[] = [];

  const vRoads = roads.filter((r) => r.axis === 'z');
  const hRoads = roads.filter((r) => r.axis === 'x');

  const emitMarkingsForRoad = (road: RoadDef, crossRoads: RoadDef[]): void => {
    const crossings = crossRoads
      .filter((c) => c.coord >= road.start && c.coord <= road.end && road.coord >= c.start && road.coord <= c.end)
      .sort((a, b) => a.coord - b.coord);

    const edges: Array<[number, number, boolean, boolean]> = [];
    let cursor = road.start;
    for (const c of crossings) {
      const cStart = c.coord - c.width * 0.5;
      const cEnd = c.coord + c.width * 0.5;
      if (cStart > cursor) {
        edges.push([cursor, cStart, cursor !== road.start, true]);
      }
      cursor = cEnd;
    }
    if (cursor < road.end) {
      edges.push([cursor, road.end, true, false]);
    }

    for (const [segStart, segEnd, hasStartCrosswalk, hasEndCrosswalk] of edges) {
      let laneStart = segStart;
      let laneEnd = segEnd;

      // Pedestrian zebra crossings at intersection boundaries
      const stripeCount = Math.max(4, Math.floor(road.width / 2));
      const stripeSpacing = (road.width - 1.6) / (stripeCount - 1);

      if (hasStartCrosswalk) {
        const cz = segStart + 2.0;
        for (let i = 0; i < stripeCount; i++) {
          const offset = -road.width * 0.5 + 0.8 + i * stripeSpacing;
          if (road.axis === 'z') {
            crosswalks.push({ x: road.coord + offset, y: 0.025, z: cz, sx: 0.65, sy: 0.015, sz: 2.6 });
          } else {
            crosswalks.push({ x: cz, y: 0.025, z: road.coord + offset, sx: 2.6, sy: 0.015, sz: 0.65 });
          }
        }
        laneStart += 4.2;
      }

      if (hasEndCrosswalk) {
        const cz = segEnd - 2.0;
        for (let i = 0; i < stripeCount; i++) {
          const offset = -road.width * 0.5 + 0.8 + i * stripeSpacing;
          if (road.axis === 'z') {
            crosswalks.push({ x: road.coord + offset, y: 0.025, z: cz, sx: 0.65, sy: 0.015, sz: 2.6 });
          } else {
            crosswalks.push({ x: cz, y: 0.025, z: road.coord + offset, sx: 2.6, sy: 0.015, sz: 0.65 });
          }
        }
        laneEnd -= 4.2;
      }

      if (laneEnd - laneStart < 4) continue;

      if (road.lanes >= 4) {
        // Double yellow center line on wide main/freight roads
        const mid = (laneStart + laneEnd) * 0.5;
        const len = laneEnd - laneStart;
        for (const offset of [-0.22, 0.22]) {
          if (road.axis === 'z') {
            yellowMarks.push({ x: road.coord + offset, y: 0.024, z: mid, sx: 0.16, sy: 0.012, sz: len });
          } else {
            yellowMarks.push({ x: mid, y: 0.024, z: road.coord + offset, sx: len, sy: 0.012, sz: 0.16 });
          }
        }
        // Dashed white lane dividers on each side
        for (const laneOffset of [-road.width * 0.25, road.width * 0.25]) {
          for (let p = laneStart + 2; p < laneEnd - 2; p += 7) {
            if (road.axis === 'z') {
              whiteMarks.push({ x: road.coord + laneOffset, y: 0.024, z: p, sx: 0.18, sy: 0.012, sz: 3.2 });
            } else {
              whiteMarks.push({ x: p, y: 0.024, z: road.coord + laneOffset, sx: 3.2, sy: 0.012, sz: 0.18 });
            }
          }
        }
      } else {
        // Dashed center line on 2-lane streets
        for (let p = laneStart + 2; p < laneEnd - 2; p += 7) {
          if (road.axis === 'z') {
            whiteMarks.push({ x: road.coord, y: 0.024, z: p, sx: 0.2, sy: 0.012, sz: 3.2 });
          } else {
            whiteMarks.push({ x: p, y: 0.024, z: road.coord, sx: 3.2, sy: 0.012, sz: 0.2 });
          }
        }
      }
    }
  };

  for (const r of vRoads) emitMarkingsForRoad(r, hRoads);
  for (const r of hRoads) emitMarkingsForRoad(r, vRoads);

  return { whiteMarks, yellowMarks, crosswalks };
}

function createInstancedBoxes(
  boxes: BoxTransform[],
  material: THREE.Material,
  castShadow: boolean,
  receiveShadow: boolean,
): THREE.InstancedMesh {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mesh = new THREE.InstancedMesh(geo, material, boxes.length);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(0, b.ry ?? 0, 0);
    dummy.scale.set(b.sx, b.sy, b.sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);

    if (b.color) {
      color.set(b.color);
      mesh.setColorAt(i, color);
    }
  }

  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

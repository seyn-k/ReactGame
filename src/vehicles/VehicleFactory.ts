import * as THREE from 'three';
import { VehicleTypeConfig } from '../config/vehicleTypes';

export interface VehicleVisualRig {
  root: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  hoodMesh: THREE.Mesh;
  bumperMesh: THREE.Mesh;
  brakeLightsMat: THREE.MeshStandardMaterial;
  wheelPivots: THREE.Group[];
  wheelSpins: THREE.Group[];
  smokePuffs: SmokePuff[];
}

interface SmokePuff {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  vx: number;
  vy: number;
  vz: number;
}

const sharedTireMat = new THREE.MeshStandardMaterial({ color: 0x161922, roughness: 0.9 });
const sharedRimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35, metalness: 0.75 });
const sharedGlassMat = new THREE.MeshStandardMaterial({
  color: 0x111a2c,
  roughness: 0.12,
  metalness: 0.8,
});
const sharedHeadlightMat = new THREE.MeshStandardMaterial({
  color: 0xfff3d6,
  emissive: 0xffe4a0,
  emissiveIntensity: 1.4,
});
const sharedBumperMat = new THREE.MeshStandardMaterial({ color: 0x1e2433, roughness: 0.65, metalness: 0.25 });
const sharedSmokeGeo = new THREE.SphereGeometry(0.24, 6, 6);

export function buildVehicleVisual(config: VehicleTypeConfig, colorHex: string): VehicleVisualRig {
  const root = new THREE.Group();
  const baseColor = new THREE.Color(colorHex);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: baseColor.clone(),
    roughness: config.id === 'sports' ? 0.25 : 0.42,
    metalness: config.id === 'sports' ? 0.55 : 0.25,
  });
  const brakeLightsMat = new THREE.MeshStandardMaterial({
    color: 0x8f1024,
    emissive: 0xff1e42,
    emissiveIntensity: 0.5,
  });

  const { width: w, height: h, length: l } = config.dimensions;
  const chassisY = 0.28;

  let hoodMesh: THREE.Mesh;
  let bumperMesh: THREE.Mesh;

  if (config.id === 'sports') {
    // Low sleek sports coupe + rear spoiler + sculpted hood
    const lower = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.48, l), bodyMat);
    lower.position.set(0, chassisY + h * 0.22, 0);
    lower.castShadow = true;
    lower.receiveShadow = true;
    root.add(lower);

    hoodMesh = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, h * 0.12, l * 0.36), bodyMat);
    hoodMesh.position.set(0, chassisY + h * 0.48, l * 0.24);
    hoodMesh.castShadow = true;
    root.add(hoodMesh);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, h * 0.44, l * 0.44), sharedGlassMat);
    cabin.position.set(0, chassisY + h * 0.64, -l * 0.06);
    cabin.castShadow = true;
    root.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.74, h * 0.08, l * 0.34), bodyMat);
    roof.position.set(0, chassisY + h * 0.87, -l * 0.08);
    root.add(roof);

    // Rear wing spoiler
    const wing = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.08, 0.32), bodyMat);
    wing.position.set(0, chassisY + h * 0.72, -l * 0.45);
    wing.castShadow = true;
    root.add(wing);
    for (const sx of [-0.55, 0.55]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.14), sharedBumperMat);
      strut.position.set(sx, chassisY + h * 0.57, -l * 0.44);
      root.add(strut);
    }
  } else if (config.id === 'van') {
    // Tall boxy cargo van + roof rack + flat cab nose
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.86, l * 0.74), bodyMat);
    cargo.position.set(0, chassisY + h * 0.46, -l * 0.13);
    cargo.castShadow = true;
    cargo.receiveShadow = true;
    root.add(cargo);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, h * 0.66, l * 0.28), bodyMat);
    cab.position.set(0, chassisY + h * 0.36, l * 0.35);
    cab.castShadow = true;
    root.add(cab);

    hoodMesh = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, h * 0.16, l * 0.18), bodyMat);
    hoodMesh.position.set(0, chassisY + h * 0.46, l * 0.4);
    root.add(hoodMesh);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, h * 0.32, 0.08), sharedGlassMat);
    windshield.position.set(0, chassisY + h * 0.58, l * 0.44);
    windshield.rotation.x = -0.22;
    root.add(windshield);

    const rack = new THREE.Mesh(new THREE.BoxGeometry(w * 0.75, 0.08, l * 0.52), sharedBumperMat);
    rack.position.set(0, chassisY + h * 0.92, -l * 0.14);
    root.add(rack);
  } else {
    // Compact city hatchback
    const lower = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.5, l), bodyMat);
    lower.position.set(0, chassisY + h * 0.26, 0);
    lower.castShadow = true;
    lower.receiveShadow = true;
    root.add(lower);

    hoodMesh = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, h * 0.12, l * 0.3), bodyMat);
    hoodMesh.position.set(0, chassisY + h * 0.52, l * 0.28);
    root.add(hoodMesh);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, h * 0.44, l * 0.52), sharedGlassMat);
    cabin.position.set(0, chassisY + h * 0.68, -l * 0.14);
    cabin.castShadow = true;
    root.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, h * 0.09, l * 0.44), bodyMat);
    roof.position.set(0, chassisY + h * 0.9, -l * 0.16);
    root.add(roof);
  }

  // Front bumper, headlights & rear brake lights
  bumperMesh = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.18, 0.18), sharedBumperMat);
  bumperMesh.position.set(0, chassisY + 0.08, l * 0.5);
  root.add(bumperMesh);

  for (const lx of [-w * 0.34, w * 0.34]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.08), sharedHeadlightMat);
    hl.position.set(lx, chassisY + h * 0.28, l * 0.5);
    root.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.08), brakeLightsMat);
    tl.position.set(lx, chassisY + h * 0.32, -l * 0.5);
    root.add(tl);
  }

  // Four animated wheel groups (FL, FR, RL, RR)
  const wheelGeo = new THREE.CylinderGeometry(config.wheelRadius, config.wheelRadius, config.wheelWidth, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(config.wheelRadius * 0.56, config.wheelRadius * 0.56, config.wheelWidth + 0.02, 8);
  rimGeo.rotateZ(Math.PI / 2);

  const wheelPivots: THREE.Group[] = [];
  const wheelSpins: THREE.Group[] = [];

  for (let i = 0; i < 4; i++) {
    const pivot = new THREE.Group();
    const spin = new THREE.Group();
    const tire = new THREE.Mesh(wheelGeo, sharedTireMat);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, sharedRimMat);
    spin.add(tire, rim);
    pivot.add(spin);
    root.add(pivot);
    wheelPivots.push(pivot);
    wheelSpins.push(spin);
  }

  // Pooled smoke/damage particles attached to root's parent scene later or updated in world space
  const smokePuffs: SmokePuff[] = [];
  for (let i = 0; i < 8; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0x4b5563, transparent: true, opacity: 0.0 });
    const mesh = new THREE.Mesh(sharedSmokeGeo, mat);
    mesh.visible = false;
    root.add(mesh);
    smokePuffs.push({ mesh, age: i * 0.12, life: 0.9, vx: 0, vy: 1.6, vz: 0 });
  }

  return {
    root,
    bodyMat,
    baseColor,
    hoodMesh,
    bumperMesh,
    brakeLightsMat,
    wheelPivots,
    wheelSpins,
    smokePuffs,
  };
}

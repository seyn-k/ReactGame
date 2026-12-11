import * as THREE from 'three';

export interface WorldMaterialSet {
  ground: THREE.MeshStandardMaterial;
  asphalt: THREE.MeshStandardMaterial;
  pavement: THREE.MeshStandardMaterial;
  laneWhite: THREE.MeshStandardMaterial;
  laneYellow: THREE.MeshStandardMaterial;
  tower: THREE.MeshStandardMaterial;
  rooftop: THREE.MeshStandardMaterial;
  neonSign: THREE.MeshStandardMaterial;
  beachShop: THREE.MeshStandardMaterial;
  awning: THREE.MeshStandardMaterial;
  warehouse: THREE.MeshStandardMaterial;
  container: THREE.MeshStandardMaterial;
  crane: THREE.MeshStandardMaterial;
  boardwalk: THREE.MeshStandardMaterial;
  sand: THREE.MeshStandardMaterial;
  water: THREE.MeshStandardMaterial;
  pole: THREE.MeshStandardMaterial;
  lampBulb: THREE.MeshStandardMaterial;
}

export function createWorldMaterials(): WorldMaterialSet {
  const asphaltTex = createAsphaltTexture();
  const sidewalkTex = createSidewalkTexture();
  const boardwalkTex = createBoardwalkTexture();
  const sandTex = createSandTexture();
  const corrugatedTex = createCorrugatedTexture();
  const waterTex = createWaterTexture();

  const towerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.45,
    metalness: 0.35,
  });
  applyWorldLitWindowsShader(towerMat);

  return {
    ground: new THREE.MeshStandardMaterial({ color: 0x1e2230, roughness: 0.95 }),
    asphalt: new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: 0.88,
      metalness: 0.05,
    }),
    pavement: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: sidewalkTex,
      roughness: 0.84,
      metalness: 0.05,
    }),
    laneWhite: new THREE.MeshStandardMaterial({
      color: 0xeaf0ff,
      roughness: 0.65,
    }),
    laneYellow: new THREE.MeshStandardMaterial({
      color: 0xf7b731,
      roughness: 0.6,
    }),
    tower: towerMat,
    rooftop: new THREE.MeshStandardMaterial({
      color: 0x22283a,
      roughness: 0.78,
      metalness: 0.25,
    }),
    neonSign: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    }),
    beachShop: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.68,
      metalness: 0.08,
    }),
    awning: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.55,
    }),
    warehouse: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: corrugatedTex,
      roughness: 0.72,
      metalness: 0.28,
    }),
    container: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: corrugatedTex,
      roughness: 0.6,
      metalness: 0.38,
    }),
    crane: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.48,
      metalness: 0.5,
    }),
    boardwalk: new THREE.MeshStandardMaterial({
      map: boardwalkTex,
      roughness: 0.86,
      metalness: 0.04,
    }),
    sand: new THREE.MeshStandardMaterial({
      map: sandTex,
      roughness: 0.95,
      metalness: 0.02,
    }),
    water: new THREE.MeshStandardMaterial({
      map: waterTex,
      color: 0x16698c,
      emissive: 0x0a2538,
      emissiveIntensity: 0.35,
      roughness: 0.16,
      metalness: 0.65,
    }),
    pole: new THREE.MeshStandardMaterial({
      color: 0x2a3142,
      roughness: 0.5,
      metalness: 0.65,
    }),
    lampBulb: new THREE.MeshStandardMaterial({
      color: 0xffe4a8,
      emissive: 0xffb35c,
      emissiveIntensity: 1.35,
      roughness: 0.2,
    }),
  };
}

/**
 * Injects world-space meter-accurate lit office windows onto tower facades
 * so a single InstancedMesh renders varied tower sizes without UV stretching.
 */
function applyWorldLitWindowsShader(material: THREE.MeshStandardMaterial): void {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vNhWorldPos;
        varying vec3 vNhWorldNormal;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 nhWPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          nhWPos = instanceMatrix * nhWPos;
        #endif
        nhWPos = modelMatrix * nhWPos;
        vNhWorldPos = nhWPos.xyz;

        vec3 nhWNorm = objectNormal;
        #ifdef USE_INSTANCING
          nhWNorm = mat3(instanceMatrix) * nhWNorm;
        #endif
        vNhWorldNormal = normalize(mat3(modelMatrix) * nhWNorm);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vNhWorldPos;
        varying vec3 vNhWorldNormal;
        float nhHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (abs(vNhWorldNormal.y) < 0.45 && vNhWorldPos.y > 3.2) {
          float horiz = abs(vNhWorldNormal.x) > 0.5 ? vNhWorldPos.z : vNhWorldPos.x;
          vec2 cellSize = vec2(2.4, 3.4);
          vec2 grid = vec2(horiz, vNhWorldPos.y) / cellSize;
          vec2 cellId = floor(grid);
          vec2 cellUv = fract(grid);

          float inPane = step(0.18, cellUv.x) * step(cellUv.x, 0.82) * step(0.24, cellUv.y) * step(cellUv.y, 0.80);
          float rnd = nhHash(cellId + floor(vNhWorldPos.xz * 0.08));
          float lit = step(0.42, rnd) * inPane;
          vec3 winColor = rnd > 0.72 ? vec3(0.45, 0.92, 0.98) : vec3(1.0, 0.76, 0.44);
          totalEmissiveRadiance += winColor * lit * 0.85;
          diffuseColor.rgb *= mix(1.0, 0.35, inPane);
        }`,
      );
  };
}

function createAsphaltTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#252834';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 30 + Math.floor(Math.random() * 26);
    ctx.fillStyle = `rgb(${v}, ${v + 2}, ${v + 8})`;
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSidewalkTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#8b92a6';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(30, 34, 48, 0.25)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBoardwalkTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#8b5e3c';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) {
    ctx.fillStyle = y % 32 === 0 ? '#9c6c46' : '#7e5333';
    ctx.fillRect(0, y, 256, 14);
    ctx.fillStyle = '#4a2e19';
    ctx.fillRect(0, y + 14, 256, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 65);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSandTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#d9b57e';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2000; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 232, 185, 0.22)' : 'rgba(165, 126, 72, 0.2)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 60);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCorrugatedTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#d0d5df';
  ctx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 8) {
    ctx.fillStyle = x % 16 === 0 ? '#eef2f7' : '#9ca5b5';
    ctx.fillRect(x, 0, 4, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWaterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#186a8c';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 180; i++) {
    ctx.fillStyle = 'rgba(130, 224, 255, 0.16)';
    ctx.fillRect(Math.random() * 230, Math.random() * 256, 18 + Math.random() * 24, 3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 24);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSunsetSkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#12152e');
  grad.addColorStop(0.36, '#392554');
  grad.addColorStop(0.58, '#bd4f6c');
  grad.addColorStop(0.78, '#ff8e53');
  grad.addColorStop(1.0, '#ffd48c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

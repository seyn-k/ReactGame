import * as THREE from 'three';
import { CAMERA_CONFIG, FIXED_DT, MAX_FRAME_DT } from '../config/gameConstants';

export interface RenderStats {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
}

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

  private rafId: number | null = null;
  private lastTimeMs = 0;
  private accumulator = 0;
  private paused = false;

  private fpsSampleFrames = 0;
  private fpsSampleTimer = 0;
  private currentFps = 60;
  private currentFrameMs = 16.6;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      CAMERA_CONFIG.fov,
      window.innerWidth / window.innerHeight,
      CAMERA_CONFIG.near,
      CAMERA_CONFIG.far,
    );

    window.addEventListener('resize', this.handleResize);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) {
      this.accumulator = 0;
      this.lastTimeMs = performance.now();
    }
  }

  isPaused(): boolean {
    return this.paused;
  }

  start(
    fixedUpdate: (dt: number) => void,
    frameUpdate: (dt: number) => void,
    onStats?: (stats: RenderStats) => void,
  ): void {
    if (this.rafId !== null) return;
    this.lastTimeMs = performance.now();

    const tick = (nowMs: number): void => {
      this.rafId = requestAnimationFrame(tick);
      const rawDt = Math.max(0, (nowMs - this.lastTimeMs) / 1000);
      this.lastTimeMs = nowMs;
      const dt = Math.min(rawDt, MAX_FRAME_DT);

      if (!this.paused) {
        this.accumulator += dt;
        while (this.accumulator >= FIXED_DT) {
          fixedUpdate(FIXED_DT);
          this.accumulator -= FIXED_DT;
        }
        frameUpdate(dt);
      }

      this.renderer.render(this.scene, this.camera);

      this.fpsSampleFrames += 1;
      this.fpsSampleTimer += rawDt;
      this.currentFrameMs = rawDt * 1000;
      if (this.fpsSampleTimer >= 0.5) {
        this.currentFps = Math.round(this.fpsSampleFrames / this.fpsSampleTimer);
        this.fpsSampleFrames = 0;
        this.fpsSampleTimer = 0;
      }

      if (onStats) {
        onStats({
          fps: this.currentFps,
          frameMs: this.currentFrameMs,
          drawCalls: this.renderer.info.render.calls,
          triangles: this.renderer.info.render.triangles,
        });
      }
    };

    this.rafId = requestAnimationFrame(tick);
  }

  dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.handleResize);
    this.renderer.dispose();
  }

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };
}

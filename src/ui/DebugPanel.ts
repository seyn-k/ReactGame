import { RenderStats } from '../core/Engine';

export interface DebugSnapshot {
  render: RenderStats;
  entities: number;
  playerPos: { x: number; y: number; z: number };
  district: string;
  grounded: boolean;
  speed: number;
  pointerLocked: boolean;
}

export class DebugPanel {
  private readonly root: HTMLDivElement;
  private visible = true;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'nh-debug-panel';
    parent.appendChild(this.root);
  }

  toggle(): void {
    this.visible = !this.visible;
    this.root.style.display = this.visible ? 'block' : 'none';
  }

  isVisible(): boolean {
    return this.visible;
  }

  update(snapshot: DebugSnapshot): void {
    if (!this.visible) return;
    const { render, entities, playerPos, district, grounded, speed, pointerLocked } = snapshot;
    this.root.innerHTML = [
      `<div class="nh-debug-title">DEBUG (F3)</div>`,
      `<div>FPS: <b>${render.fps}</b> (${render.frameMs.toFixed(1)} ms)</div>`,
      `<div>Draw Calls: <b>${render.drawCalls}</b> · Tris: ${render.triangles}</div>`,
      `<div>Entities: <b>${entities}</b> · District: <b>${district}</b></div>`,
      `<div>Pos: ${playerPos.x.toFixed(1)}, ${playerPos.y.toFixed(1)}, ${playerPos.z.toFixed(1)}</div>`,
      `<div>Speed: ${speed.toFixed(1)} m/s · Grounded: ${grounded ? 'yes' : 'no'}</div>`,
      `<div>Pointer Lock: ${pointerLocked ? 'locked' : 'free'}</div>`,
    ].join('');
  }
}

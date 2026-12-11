export interface InputCallbacks {
  onPauseRequest: (reason: 'manual' | 'pointer-lock-lost') => void;
  onDebugToggle: () => void;
}

export class InputManager {
  private keys = new Set<string>();
  private justPressed = new Set<string>();
  private lookDeltaX = 0;
  private lookDeltaY = 0;
  private pointerLocked = false;
  private isDraggingFallback = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private activeGameplay = false;
  private sensitivity = 1.0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly callbacks: InputCallbacks,
  ) {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    window.addEventListener('mousemove', this.handleMouseMove);
    this.canvas.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
  }

  setGameplayActive(active: boolean): void {
    this.activeGameplay = active;
    if (!active) {
      this.clearHeldKeys();
    }
  }

  setSensitivity(multiplier: number): void {
    this.sensitivity = multiplier;
  }

  isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  requestPointerLock(): void {
    if (document.pointerLockElement !== this.canvas) {
      try {
        const promise = this.canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
        if (promise && typeof promise.catch === 'function') {
          promise.catch(() => {
            // Headless or sandboxed contexts may reject pointer lock; drag fallback still works.
          });
        }
      } catch {
        // Ignore pointer lock rejection; drag fallback remains available.
      }
    }
  }

  exitPointerLock(): void {
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock?.();
    }
  }

  isDown(code: string): boolean {
    return this.keys.has(code);
  }

  consumePress(code: string): boolean {
    if (!this.justPressed.has(code)) return false;
    this.justPressed.delete(code);
    return true;
  }

  getMoveAxes(): { forward: number; right: number } {
    const forward = (this.isDown('KeyW') || this.isDown('ArrowUp') ? 1 : 0)
      - (this.isDown('KeyS') || this.isDown('ArrowDown') ? 1 : 0);
    const right = (this.isDown('KeyD') || this.isDown('ArrowRight') ? 1 : 0)
      - (this.isDown('KeyA') || this.isDown('ArrowLeft') ? 1 : 0);
    return { forward, right };
  }

  isSprinting(): boolean {
    return this.isDown('ShiftLeft') || this.isDown('ShiftRight');
  }

  consumeLookDelta(): { dx: number; dy: number } {
    const dx = this.lookDeltaX * this.sensitivity;
    const dy = this.lookDeltaY * this.sensitivity;
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    return { dx, dy };
  }

  endFrame(): void {
    this.justPressed.clear();
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    window.removeEventListener('mousemove', this.handleMouseMove);
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
  }

  private clearHeldKeys(): void {
    this.keys.clear();
    this.justPressed.clear();
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this.isDraggingFallback = false;
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'F3') {
      event.preventDefault();
      this.callbacks.onDebugToggle();
      return;
    }

    if (event.code === 'Escape') {
      if (this.activeGameplay) {
        this.callbacks.onPauseRequest('manual');
      }
      return;
    }

    if (!this.activeGameplay) return;

    if (!this.keys.has(event.code)) {
      this.justPressed.add(event.code);
    }
    this.keys.add(event.code);

    if (event.code === 'Space') {
      event.preventDefault();
    }
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private handleBlur = (): void => {
    this.clearHeldKeys();
  };

  private handlePointerLockChange = (): void => {
    const wasLocked = this.pointerLocked;
    this.pointerLocked = document.pointerLockElement === this.canvas;
    if (wasLocked && !this.pointerLocked && this.activeGameplay) {
      this.clearHeldKeys();
      this.callbacks.onPauseRequest('pointer-lock-lost');
    }
  };

  private handleMouseDown = (event: MouseEvent): void => {
    if (!this.activeGameplay) return;
    if (!this.pointerLocked) {
      this.isDraggingFallback = true;
      this.lastPointerX = event.clientX;
      this.lastPointerY = event.clientY;
      this.requestPointerLock();
    }
  };

  private handleMouseUp = (): void => {
    this.isDraggingFallback = false;
  };

  private handleMouseMove = (event: MouseEvent): void => {
    if (!this.activeGameplay) return;

    if (this.pointerLocked) {
      this.lookDeltaX += event.movementX;
      this.lookDeltaY += event.movementY;
    } else if (this.isDraggingFallback) {
      this.lookDeltaX += event.clientX - this.lastPointerX;
      this.lookDeltaY += event.clientY - this.lastPointerY;
      this.lastPointerX = event.clientX;
      this.lastPointerY = event.clientY;
    }
  };
}

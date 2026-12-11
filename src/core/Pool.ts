export class Pool<T> {
  private readonly items: T[] = [];
  private readonly activeFlags: boolean[] = [];

  constructor(size: number, factory: (index: number) => T) {
    for (let i = 0; i < size; i++) {
      this.items.push(factory(i));
      this.activeFlags.push(false);
    }
  }

  acquire(): { item: T; index: number } | null {
    for (let i = 0; i < this.items.length; i++) {
      if (!this.activeFlags[i]) {
        this.activeFlags[i] = true;
        return { item: this.items[i], index: i };
      }
    }
    return null;
  }

  release(index: number): void {
    if (index >= 0 && index < this.activeFlags.length) {
      this.activeFlags[index] = false;
    }
  }

  releaseAll(): void {
    this.activeFlags.fill(false);
  }

  forEachActive(fn: (item: T, index: number) => void): void {
    for (let i = 0; i < this.items.length; i++) {
      if (this.activeFlags[i]) {
        fn(this.items[i], i);
      }
    }
  }

  getActiveCount(): number {
    let count = 0;
    for (let i = 0; i < this.activeFlags.length; i++) {
      if (this.activeFlags[i]) count++;
    }
    return count;
  }

  getAll(): readonly T[] {
    return this.items;
  }
}

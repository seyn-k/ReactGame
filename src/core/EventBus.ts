export interface GameEventMap {
  'pause:changed': { paused: boolean; reason: 'manual' | 'pointer-lock-lost' | 'menu' };
  'player:statsChanged': { health: number; maxHealth: number; money: number };
  'player:respawned': { reason: 'incapacitated' | 'busted' | 'clinic'; fee: number };
}

type Listener<T> = (payload: T) => void;

export class EventBus {
  private listeners = new Map<keyof GameEventMap, Set<Listener<never>>>();

  on<K extends keyof GameEventMap>(event: K, listener: Listener<GameEventMap[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener as Listener<never>);
    return () => {
      set?.delete(listener as Listener<never>);
    };
  }

  emit<K extends keyof GameEventMap>(event: K, payload: GameEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const listener of set) {
      (listener as Listener<GameEventMap[K]>)(payload);
    }
  }
}

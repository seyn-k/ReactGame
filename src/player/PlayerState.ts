import { PLAYER_CONFIG } from '../config/gameConstants';
import { EventBus } from '../core/EventBus';

export class PlayerState {
  health: number = PLAYER_CONFIG.startingHealth;
  maxHealth: number = PLAYER_CONFIG.maxHealth;
  money: number = PLAYER_CONFIG.startingMoney;
  respawnPoint: { x: number; y: number; z: number } = { ...PLAYER_CONFIG.clinicSpawn };

  constructor(private readonly events: EventBus) {}

  emitSnapshot(): void {
    this.events.emit('player:statsChanged', {
      health: this.health,
      maxHealth: this.maxHealth,
      money: this.money,
    });
  }

  applyDamage(amount: number): boolean {
    if (amount <= 0 || this.health <= 0) return false;
    this.health = Math.max(0, this.health - amount);
    this.emitSnapshot();
    return this.health <= 0;
  }

  heal(amount: number): void {
    if (amount <= 0) return;
    this.health = Math.min(this.maxHealth, this.health + amount);
    this.emitSnapshot();
  }

  addMoney(amount: number): void {
    this.money = Math.max(0, this.money + Math.round(amount));
    this.emitSnapshot();
  }

  respawnAtClinic(reason: 'incapacitated' | 'busted' | 'clinic' = 'incapacitated'): number {
    const rate = reason === 'busted' ? 0.2 : 0.1;
    const cap = reason === 'busted' ? 500 : 200;
    const fee = Math.min(cap, Math.floor(this.money * rate));
    this.money = Math.max(0, this.money - fee);
    this.health = this.maxHealth;
    this.emitSnapshot();
    this.events.emit('player:respawned', { reason, fee });
    return fee;
  }
}

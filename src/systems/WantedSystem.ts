import { CrimeKind, WantedConfig } from '../config/wantedTypes';

export type WantedLevel = 0 | 1 | 2 | 3;

export interface PlayerAppearanceSnapshot {
  x: number;
  z: number;
  speedMs: number;
  vehicleId: string | null;
  vehicleColor: string | null;
  vehicleLabel: string | null;
  clothingColor: string;
}

export interface PendingWitnessReport {
  crime: CrimeKind;
  witnessType: 'pedestrian' | 'camera';
  timeRemaining: number;
  snapshot: PlayerAppearanceSnapshot;
}

export interface WantedUpdateInput {
  dt: number;
  snapshot: PlayerAppearanceSnapshot;
  witnessStillHasSight: boolean;
  inPoliceSight: boolean;
  inCameraSight: boolean;
  nearestPoliceDist: number;
}

export interface WantedUpdateResult {
  levelChanged: boolean;
  newLevel: WantedLevel;
  reportCompleted: boolean;
  busted: boolean;
}

export class WantedSystem {
  heat = 0;
  level: WantedLevel = 0;
  knownVehicleId: string | null = null;
  knownVehicleColor: string | null = null;
  knownVehicleLabel: string | null = null;
  knownClothingColor: string | null = null;
  lastKnownPos: { x: number; z: number } | null = null;
  timeSinceLastSight = 0;
  inPoliceSight = false;
  inCameraSight = false;
  disguised = false;
  bustedProgress = 0;
  pendingReport: PendingWitnessReport | null = null;

  constructor(private readonly config: WantedConfig) {}

  reportWitnessedCrime(
    crime: CrimeKind,
    witnessType: 'pedestrian' | 'camera',
    snapshot: PlayerAppearanceSnapshot,
  ): boolean {
    if (witnessType === 'camera') {
      this.confirmCrime(crime, snapshot);
      return true;
    }

    // If already wanted and spotted committing another crime, report immediately
    if (this.level > 0) {
      this.confirmCrime(crime, snapshot);
      return true;
    }

    if (!this.pendingReport) {
      this.pendingReport = {
        crime,
        witnessType,
        timeRemaining: this.config.witness.reportDelaySeconds,
        snapshot: { ...snapshot },
      };
    } else {
      // Escalate pending report if a worse crime happens
      if (this.config.crimeHeat[crime] > this.config.crimeHeat[this.pendingReport.crime]) {
        this.pendingReport.crime = crime;
      }
      this.pendingReport.snapshot = { ...snapshot };
    }
    return false;
  }

  cancelPendingReport(): void {
    this.pendingReport = null;
  }

  confirmCrime(crime: CrimeKind, snapshot: PlayerAppearanceSnapshot): void {
    this.pendingReport = null;
    this.heat = Math.min(this.config.maxHeat, this.heat + this.config.crimeHeat[crime]);
    this.level = this.computeLevel(this.heat);
    this.recordSighting(snapshot);
  }

  recordSighting(snapshot: PlayerAppearanceSnapshot): void {
    this.lastKnownPos = { x: snapshot.x, z: snapshot.z };
    this.timeSinceLastSight = 0;
    this.disguised = false;

    if (snapshot.vehicleId !== null) {
      this.knownVehicleId = snapshot.vehicleId;
      this.knownVehicleColor = snapshot.vehicleColor;
      this.knownVehicleLabel = snapshot.vehicleLabel;
      this.knownClothingColor = snapshot.clothingColor;
    } else {
      this.knownVehicleId = null;
      this.knownVehicleColor = null;
      this.knownVehicleLabel = null;
      this.knownClothingColor = snapshot.clothingColor;
    }
  }

  doesPlayerMatchMemory(snapshot: PlayerAppearanceSnapshot): boolean {
    if (this.level === 0) return false;
    if (snapshot.vehicleId !== null) {
      return (
        this.knownVehicleId === snapshot.vehicleId &&
        this.knownVehicleColor === snapshot.vehicleColor
      );
    }
    return this.knownVehicleId === null && this.knownClothingColor === snapshot.clothingColor;
  }

  getPoliceSightRange(snapshot: PlayerAppearanceSnapshot): number {
    return this.doesPlayerMatchMemory(snapshot)
      ? this.config.police.sightRange
      : this.config.police.disguisedSightRange;
  }

  update(input: WantedUpdateInput): WantedUpdateResult {
    const prevLevel = this.level;
    let reportCompleted = false;

    if (this.pendingReport) {
      if (!input.witnessStillHasSight) {
        this.pendingReport = null;
      } else {
        this.pendingReport.timeRemaining -= input.dt;
        if (this.pendingReport.timeRemaining <= 0) {
          this.confirmCrime(this.pendingReport.crime, this.pendingReport.snapshot);
          reportCompleted = true;
        }
      }
    }

    this.inPoliceSight = input.inPoliceSight;
    this.inCameraSight = input.inCameraSight;
    const anySight = this.level > 0 && (input.inPoliceSight || input.inCameraSight);

    if (anySight) {
      this.recordSighting(input.snapshot);
    } else if (this.level > 0) {
      this.timeSinceLastSight += input.dt;
      this.disguised = !this.doesPlayerMatchMemory(input.snapshot);

      if (this.timeSinceLastSight >= this.config.decay.sightGraceSeconds) {
        const decayDt = Math.min(
          input.dt,
          this.timeSinceLastSight - this.config.decay.sightGraceSeconds + 1e-6,
        );
        const rate =
          this.config.decay.baseRatePerSecond *
          (this.disguised ? this.config.decay.disguiseMultiplier : 1);
        this.heat = Math.max(0, this.heat - rate * decayDt);
        this.level = this.computeLevel(this.heat);
        if (this.level === 0) {
          this.reset();
        }
      }
    }

    let busted = false;
    if (
      this.level > 0 &&
      input.inPoliceSight &&
      input.nearestPoliceDist <= this.config.police.bustRadius &&
      input.snapshot.speedMs <= this.config.police.bustMaxSpeedMs
    ) {
      this.bustedProgress = Math.min(
        1,
        this.bustedProgress + input.dt / this.config.police.bustDurationSeconds,
      );
      if (this.bustedProgress >= 1) {
        busted = true;
      }
    } else {
      this.bustedProgress = Math.max(0, this.bustedProgress - input.dt * 0.65);
    }

    return {
      levelChanged: this.level !== prevLevel,
      newLevel: this.level,
      reportCompleted,
      busted,
    };
  }

  reset(): void {
    this.heat = 0;
    this.level = 0;
    this.knownVehicleId = null;
    this.knownVehicleColor = null;
    this.knownVehicleLabel = null;
    this.knownClothingColor = null;
    this.lastKnownPos = null;
    this.timeSinceLastSight = 0;
    this.inPoliceSight = false;
    this.inCameraSight = false;
    this.disguised = false;
    this.bustedProgress = 0;
    this.pendingReport = null;
  }

  private computeLevel(heat: number): WantedLevel {
    const [, t1, t2, t3] = this.config.levelThresholds;
    if (heat >= t3) return 3;
    if (heat >= t2) return 2;
    if (heat >= t1) return 1;
    return 0;
  }
}

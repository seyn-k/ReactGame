import './ui/styles.css';
import wantedJson from './config/wanted.json';
import { CrimeKind, WantedConfig } from './config/wantedTypes';
import { Engine, RenderStats } from './core/Engine';
import { EventBus } from './core/EventBus';
import { InputManager } from './core/InputManager';
import { PhysicsWorld } from './core/PhysicsWorld';
import { PedestrianManager } from './ai/PedestrianManager';
import { PoliceManager } from './ai/PoliceManager';
import { PlayerController } from './player/PlayerController';
import { PlayerState } from './player/PlayerState';
import { ThirdPersonCamera } from './player/ThirdPersonCamera';
import { PlayerAppearanceSnapshot, WantedSystem } from './systems/WantedSystem';
import { DebugPanel } from './ui/DebugPanel';
import { HudView } from './ui/HudView';
import { VehicleManager } from './vehicles/VehicleManager';
import { RoadNetwork } from './world/RoadNetwork';
import { SecurityCameras } from './world/SecurityCameras';
import { WorldLoader } from './world/WorldLoader';

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const uiRoot = document.getElementById('ui-root') as HTMLElement;
  const wantedConfig = wantedJson as WantedConfig;

  const events = new EventBus();
  const engine = new Engine(canvas);
  const physics = await PhysicsWorld.create();

  const cityWorld = new WorldLoader(engine.scene, physics);
  const roadNetwork = new RoadNetwork(cityWorld.config);
  const cameras = new SecurityCameras(
    engine.scene,
    wantedConfig.cameras,
    wantedConfig.outfitBooths,
  );

  const playerState = new PlayerState(events);
  playerState.respawnPoint = { ...cityWorld.config.clinicSpawn };

  const player = new PlayerController(engine.scene, physics, cityWorld.config.clinicSpawn);
  const vehicles = new VehicleManager(engine.scene, physics);
  const peds = new PedestrianManager(engine.scene, cityWorld.config.pavements, 26);

  const cruiserCfg = {
    ...vehicles.config.types.sports,
    id: 'compact' as const,
    label: 'Harbour Police Cruiser',
    dimensions: { width: 1.94, height: 1.28, length: 4.3 },
    topSpeedMs: 39,
    engineForce: 4500,
  };
  const police = new PoliceManager(engine.scene, physics, roadNetwork, cruiserCfg, 4);
  const wanted = new WantedSystem(wantedConfig);
  const cameraCtrl = new ThirdPersonCamera(engine.camera, physics);

  const debugPanel = new DebugPanel(uiRoot);
  let input!: InputManager;

  const setPaused = (paused: boolean, reason: 'manual' | 'pointer-lock-lost' | 'menu'): void => {
    engine.setPaused(paused);
    input.setGameplayActive(!paused);
    hud.setPaused(paused, reason);
    if (paused) {
      input.exitPointerLock();
    } else {
      input.requestPointerLock();
    }
    events.emit('pause:changed', { paused, reason });
  };

  const hud = new HudView(uiRoot, () => {
    setPaused(false, 'manual');
  });

  input = new InputManager(canvas, {
    onPauseRequest: (reason) => {
      if (!engine.isPaused()) {
        setPaused(true, reason);
      }
    },
    onDebugToggle: () => {
      debugPanel.toggle();
    },
  });

  events.on('player:statsChanged', ({ health, maxHealth, money }) => {
    hud.updateStats(health, maxHealth, money);
  });

  events.on('player:respawned', ({ reason, fee }) => {
    const label = reason === 'busted' ? `BUSTED! Released on $${fee} bail` : `Clinic respawn (-$${fee} fee)`;
    hud.showToast(label, 3.4);
  });

  playerState.emitSnapshot();
  setPaused(true, 'menu');

  const getActivePos = () => {
    const activeVeh = vehicles.getActiveVehicle();
    return activeVeh ? activeVeh.getPosition() : player.getPosition();
  };

  const getAppearanceSnapshot = (): PlayerAppearanceSnapshot => {
    const activeVeh = vehicles.getActiveVehicle();
    const pos = getActivePos();
    return {
      x: pos.x,
      z: pos.z,
      speedMs: activeVeh ? activeVeh.getSpeedMs() : player.getHorizontalSpeed(),
      vehicleId: activeVeh ? activeVeh.id : null,
      vehicleColor: activeVeh ? activeVeh.colorHex : null,
      vehicleLabel: activeVeh ? activeVeh.config.label : null,
      clothingColor: player.getClothingColor(),
    };
  };

  let activeWitnessIdx: number | null = null;
  let recklessCooldown = 0;
  let camScanTimer = 0;
  let lastCamSight = false;

  const triggerCrime = (crime: CrimeKind): void => {
    const pos = getActivePos();
    const snap = getAppearanceSnapshot();
    const camHit = cameras.checkPlayerInSight(pos, physics);
    if (camHit) {
      wanted.reportWitnessedCrime(crime, 'camera', snap);
      hud.showToast('Security camera reported crime!', 2.4);
      peds.alertNearby(pos.x, pos.z, 26);
      return;
    }

    const witnessIdx = peds.findWitnessInSight(pos, wantedConfig.witness.pedestrianSightRange, physics);
    if (witnessIdx !== null) {
      activeWitnessIdx = witnessIdx;
      peds.markWitnessReporting(witnessIdx, wantedConfig.witness.reportDelaySeconds);
      wanted.reportWitnessedCrime(crime, 'pedestrian', snap);
      peds.alertNearby(pos.x, pos.z, 24);
    }
  };

  // Debug handle for automated browser verification
  (window as unknown as Record<string, unknown>).__neonHarbourDebug = {
    teleportPlayer: (x: number, y: number, z: number) => {
      const activeVeh = vehicles.getActiveVehicle();
      if (activeVeh) {
        activeVeh.chassis.setTranslation({ x, y: y + 0.6, z }, true);
        activeVeh.chassis.setLinvel({ x: 0, y: 0, z: 0 }, true);
        activeVeh.chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);
      } else {
        player.teleport({ x, y, z });
      }
      cameraCtrl.update(0.016, { position: getActivePos(), inVehicle: Boolean(activeVeh) }, input);
    },
    setCameraAngles: (yaw: number, pitch: number) => cameraCtrl.setAngles(yaw, pitch),
    getPlayerPos: () => getActivePos(),
    getDistrict: () => {
      const p = getActivePos();
      return cityWorld.getDistrictAt(p.x, p.z);
    },
    getWantedStatus: () => ({
      level: wanted.level,
      heat: Math.round(wanted.heat),
      disguised: wanted.disguised,
      inPoliceSight: wanted.inPoliceSight,
      inCameraSight: wanted.inCameraSight,
      knownVehicleId: wanted.knownVehicleId,
      knownVehicleColor: wanted.knownVehicleColor,
      knownClothingColor: wanted.knownClothingColor,
      activePolice: police.getActiveCount(),
      bustedProgress: wanted.bustedProgress,
    }),
  };

  engine.start(
    (dt) => {
      if (input.consumePress('KeyE')) {
        const current = vehicles.getActiveVehicle();
        if (current) {
          const exitPos = vehicles.exitActiveVehicle();
          player.setInVehicle(false);
          if (exitPos) player.teleport({ x: exitPos.x, y: exitPos.y, z: exitPos.z });
          hud.setDrivingMode(false);
          hud.setPrompt(null);
        } else {
          const booth = cameras.findNearestOutfitBooth(player.getPosition());
          if (booth) {
            const nextColor = player.cycleClothingColor(wantedConfig.clothingColors);
            hud.showToast(`Outfit changed (${nextColor})`, 2.0);
          } else {
            const near = vehicles.findNearestEnterable(player.getPosition());
            if (near) {
              vehicles.enterVehicle(near);
              player.setInVehicle(true);
              cameraCtrl.snapBehindHeading(near.getHeadingYaw());
              hud.setDrivingMode(true);
              hud.showToast(`Entered ${near.config.label}`, 1.8);
            }
          }
        }
      }

      player.updateFixed(dt, input, cameraCtrl.getYaw());
      const activeCrash = vehicles.updateFixed(dt, input);

      const pos = getActivePos();
      const snap = getAppearanceSnapshot();
      const sightRange = wanted.getPoliceSightRange(snap);
      const policeTarget = wanted.lastKnownPos ?? { x: pos.x, z: pos.z };
      const policeReport = police.updateFixed(dt, pos, policeTarget, sightRange);

      physics.step();

      const activeVeh = vehicles.getActiveVehicle();
      if (activeVeh) {
        const vp = activeVeh.getPosition();
        player.teleport({ x: vp.x, y: vp.y + 0.5, z: vp.z });

        if (activeCrash && activeCrash.deltaV > 14) {
          const died = playerState.applyDamage(Math.round((activeCrash.deltaV - 12) * 1.8));
          if (died) {
            vehicles.exitActiveVehicle();
            player.setInVehicle(false);
            hud.setDrivingMode(false);
            wanted.reset();
            police.syncDesiredUnits(0, pos.x, pos.z);
            playerState.respawnAtClinic('incapacitated');
            player.teleport(cityWorld.config.clinicSpawn);
          }
        }
      }

      const pedResult = peds.update(
        dt,
        pos,
        Boolean(activeVeh),
        activeVeh ? activeVeh.getSpeedMs() : 0,
      );

      // Crime triggers
      if (pedResult.pedestrianHit) {
        triggerCrime('pedestrian_hit');
      } else if (policeReport.rammedPolice) {
        triggerCrime('police_ram');
      } else if (activeCrash && activeCrash.deltaV > 8.0) {
        triggerCrime('vehicle_collision');
      } else if (recklessCooldown <= 0 && activeVeh && activeVeh.getSpeedMs() > 26) {
        recklessCooldown = 2.5;
        triggerCrime('reckless_driving');
      }
      if (recklessCooldown > 0) recklessCooldown -= dt;

      // Periodic camera scan & witness sight check
      camScanTimer -= dt;
      if (camScanTimer <= 0) {
        camScanTimer = wantedConfig.witness.cameraScanInterval;
        const camSpot = cameras.checkPlayerInSight(pos, physics);
        // Cameras recognize suspect if matching memory OR within close disguised range
        if (camSpot) {
          const distCam = Math.hypot(pos.x - camSpot.x, pos.z - camSpot.z);
          lastCamSight = wanted.doesPlayerMatchMemory(snap) || distCam <= wantedConfig.police.disguisedSightRange;
        } else {
          lastCamSight = false;
        }
      }

      const witnessStillHasSight =
        activeWitnessIdx !== null &&
        peds.hasSpecificWitnessSight(
          activeWitnessIdx,
          pos,
          wantedConfig.witness.pedestrianSightRange,
          physics,
        );
      if (!witnessStillHasSight) activeWitnessIdx = null;

      const wantedRes = wanted.update({
        dt,
        snapshot: snap,
        witnessStillHasSight,
        inPoliceSight: policeReport.inPoliceSight,
        inCameraSight: lastCamSight,
        nearestPoliceDist: policeReport.nearestPoliceDist,
      });

      if (wantedRes.reportCompleted) {
        hud.showToast(`Crime reported! Wanted Level ${wanted.level}`, 2.6);
      }

      if (wantedRes.busted) {
        wanted.reset();
        police.syncDesiredUnits(0, pos.x, pos.z);
        if (activeVeh) {
          vehicles.exitActiveVehicle();
          player.setInVehicle(false);
          hud.setDrivingMode(false);
        }
        playerState.respawnAtClinic('busted');
        player.teleport(cityWorld.config.clinicSpawn);
      } else {
        const desiredUnits = wantedConfig.police.unitsPerLevel[wanted.level];
        police.syncDesiredUnits(desiredUnits, pos.x, pos.z);
      }

      input.endFrame();
    },
    (dt) => {
      cityWorld.update(dt);

      const activeVeh = vehicles.getActiveVehicle();
      const pos = getActivePos();
      hud.setDistrict(cityWorld.getDistrictAt(pos.x, pos.z));
      hud.updateWanted({
        level: wanted.level,
        inSight: wanted.inPoliceSight || wanted.inCameraSight,
        disguised: wanted.disguised,
        reporting: wanted.pendingReport !== null,
        bustedProgress: wanted.bustedProgress,
        knownVehicleLabel: wanted.knownVehicleLabel,
        knownClothingColor: wanted.knownClothingColor,
      });

      if (activeVeh) {
        hud.updateSpeedometer(
          activeVeh.getSpeedKmh(),
          activeVeh.config.label,
          activeVeh.getHealthRatio(),
        );
        hud.setPrompt(activeVeh.isFlipped() ? 'Vehicle flipped! Press R to reset' : null);
      } else {
        const booth = cameras.findNearestOutfitBooth(pos);
        if (booth) {
          hud.setPrompt(`Press E to change outfit (${booth.label})`);
        } else {
          const near = vehicles.findNearestEnterable(pos);
          hud.setPrompt(near ? `Press E to enter ${near.config.label}` : null);
        }
      }

      cameraCtrl.update(
        dt,
        {
          position: pos,
          inVehicle: Boolean(activeVeh),
          vehicleHeadingYaw: activeVeh?.getHeadingYaw(),
          vehicleSpeedMs: activeVeh?.getSpeedMs(),
        },
        input,
      );
      hud.tick(dt);
    },
    (renderStats: RenderStats) => {
      const activeVeh = vehicles.getActiveVehicle();
      const pos = getActivePos();
      debugPanel.update({
        render: renderStats,
        entities:
          cityWorld.entityCount +
          vehicles.vehicles.length +
          peds.getActiveCount() +
          police.getActiveCount() +
          1,
        playerPos: pos,
        district: cityWorld.getDistrictAt(pos.x, pos.z),
        grounded: activeVeh ? true : player.isGrounded(),
        speed: activeVeh ? activeVeh.getSpeedMs() : player.getHorizontalSpeed(),
        pointerLocked: input.isPointerLocked(),
      });
    },
  );
}

bootstrap().catch((err) => {
  console.error('Failed to initialize Neon Harbour:', err);
});

import { describe, expect, it } from 'vitest';
import wantedJson from '../src/config/wanted.json';
import { WantedConfig } from '../src/config/wantedTypes';
import { PlayerAppearanceSnapshot, WantedSystem } from '../src/systems/WantedSystem';

const config = wantedJson as WantedConfig;

function makeSnapshot(overrides: Partial<PlayerAppearanceSnapshot> = {}): PlayerAppearanceSnapshot {
  return {
    x: 0,
    z: 0,
    speedMs: 5,
    vehicleId: null,
    vehicleColor: null,
    vehicleLabel: null,
    clothingColor: '#1c2541',
    ...overrides,
  };
}

describe('WantedSystem', () => {
  it('accumulates crime heat across levels 0 -> 1 -> 2 -> 3', () => {
    const ws = new WantedSystem(config);
    const snap = makeSnapshot({ vehicleId: 'veh_0', vehicleColor: '#ff3e6c', vehicleLabel: 'Solstice GT' });

    expect(ws.level).toBe(0);
    ws.confirmCrime('pedestrian_hit', snap);
    expect(ws.level).toBe(1);

    ws.confirmCrime('pedestrian_hit', snap);
    expect(ws.level).toBe(2);

    ws.confirmCrime('police_ram', snap);
    ws.confirmCrime('vehicle_collision', snap);
    expect(ws.level).toBe(3);
  });

  it('requires pedestrian witness delay unless witness loses sight, while cameras report immediately', () => {
    const ws = new WantedSystem(config);
    const snap = makeSnapshot();

    const instantPed = ws.reportWitnessedCrime('pedestrian_hit', 'pedestrian', snap);
    expect(instantPed).toBe(false);
    expect(ws.level).toBe(0);

    // Cancel if witness loses sight before report finishes
    ws.update({
      dt: 0.5,
      snapshot: snap,
      witnessStillHasSight: false,
      inPoliceSight: false,
      inCameraSight: false,
      nearestPoliceDist: 999,
    });
    expect(ws.pendingReport).toBeNull();
    expect(ws.level).toBe(0);

    // Complete pedestrian report when witness keeps sight
    ws.reportWitnessedCrime('pedestrian_hit', 'pedestrian', snap);
    const res = ws.update({
      dt: config.witness.reportDelaySeconds + 0.1,
      snapshot: snap,
      witnessStillHasSight: true,
      inPoliceSight: false,
      inCameraSight: false,
      nearestPoliceDist: 999,
    });
    expect(res.reportCompleted).toBe(true);
    expect(ws.level).toBe(1);

    // Camera reports immediately
    const wsCam = new WantedSystem(config);
    const instantCam = wsCam.reportWitnessedCrime('vehicle_collision', 'camera', snap);
    expect(instantCam).toBe(true);
    expect(wsCam.level).toBe(0); // 75 < 80 threshold

    wsCam.reportWitnessedCrime('vehicle_collision', 'camera', snap);
    expect(wsCam.level).toBe(1);
  });

  it('remembers car & clothing colour and speeds up escape when changed out of sight', () => {
    const wsCar = new WantedSystem(config);
    const redSports = makeSnapshot({
      vehicleId: 'veh_0',
      vehicleColor: '#ff3e6c',
      vehicleLabel: 'Solstice GT',
    });
    wsCar.confirmCrime('pedestrian_hit', redSports);
    expect(wsCar.knownVehicleId).toBe('veh_0');
    expect(wsCar.knownVehicleColor).toBe('#ff3e6c');
    expect(wsCar.doesPlayerMatchMemory(redSports)).toBe(true);
    expect(wsCar.getPoliceSightRange(redSports)).toBe(config.police.sightRange);

    // Swap to a different car out of sight
    const blueVan = makeSnapshot({
      x: 80,
      z: 80,
      vehicleId: 'veh_2',
      vehicleColor: '#3b82f6',
      vehicleLabel: 'Dockside Hauler',
    });
    wsCar.update({
      dt: 3.8,
      snapshot: blueVan,
      witnessStillHasSight: false,
      inPoliceSight: false,
      inCameraSight: false,
      nearestPoliceDist: 30,
    });
    expect(wsCar.disguised).toBe(true);
    expect(wsCar.getPoliceSightRange(blueVan)).toBe(config.police.disguisedSightRange);

    // Compare decay rate: disguised clears faster than matching car
    const wsSame = new WantedSystem(config);
    wsSame.confirmCrime('pedestrian_hit', redSports);
    wsSame.update({
      dt: 3.8,
      snapshot: redSports,
      witnessStillHasSight: false,
      inPoliceSight: false,
      inCameraSight: false,
      nearestPoliceDist: 30,
    });
    expect(wsCar.heat).toBeLessThan(wsSame.heat);

    // Also test on-foot clothing colour change
    const wsFoot = new WantedSystem(config);
    const darkJacket = makeSnapshot({ clothingColor: '#1c2541' });
    wsFoot.confirmCrime('pedestrian_hit', darkJacket);
    expect(wsFoot.knownClothingColor).toBe('#1c2541');

    const redJacket = makeSnapshot({ clothingColor: '#b91c1c' });
    expect(wsFoot.doesPlayerMatchMemory(redJacket)).toBe(false);
  });

  it('triggers busted when police hold within arrest radius of slow/on-foot suspect', () => {
    const ws = new WantedSystem(config);
    const snap = makeSnapshot({ speedMs: 1.0 });
    ws.confirmCrime('pedestrian_hit', snap);

    let result = ws.update({
      dt: 1.5,
      snapshot: snap,
      witnessStillHasSight: false,
      inPoliceSight: true,
      inCameraSight: false,
      nearestPoliceDist: 4.0,
    });
    expect(result.busted).toBe(false);
    expect(ws.bustedProgress).toBeGreaterThan(0.4);

    result = ws.update({
      dt: 1.6,
      snapshot: snap,
      witnessStillHasSight: false,
      inPoliceSight: true,
      inCameraSight: false,
      nearestPoliceDist: 4.0,
    });
    expect(result.busted).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import worldJson from '../src/config/world.json';
import { WorldConfig } from '../src/config/worldTypes';
import { RoadNetwork } from '../src/world/RoadNetwork';

const world = worldJson as WorldConfig;

describe('RoadNetwork', () => {
  it('builds intersection graph and routes from Downtown to Beach and Docks', () => {
    const net = new RoadNetwork(world);
    expect(net.nodes.length).toBe(world.intersections.length);

    const pathToBeach = net.findPathAStar(-20, -45, 125, -45);
    expect(pathToBeach.length).toBeGreaterThanOrEqual(2);
    expect(pathToBeach[pathToBeach.length - 1]).toEqual({ x: 125, z: -45 });

    const pathToDocks = net.findPathAStar(-20, -45, -120, 185);
    expect(pathToDocks.length).toBeGreaterThanOrEqual(3);
    expect(pathToDocks[pathToDocks.length - 1]).toEqual({ x: -120, z: 185 });
  });

  it('finds police spawn nodes outside immediate player radius', () => {
    const net = new RoadNetwork(world);
    const node = net.findSpawnNodeOutOfView(-20, 8, 65, 150);
    const dist = Math.hypot(node.x - -20, node.z - 8);
    expect(dist).toBeGreaterThanOrEqual(65);
  });
});

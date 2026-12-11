import { RoadDef, WorldConfig } from '../config/worldTypes';

export interface RoadNode {
  index: number;
  x: number;
  z: number;
  neighbors: Array<{ nodeIndex: number; dist: number }>;
}

export class RoadNetwork {
  readonly nodes: RoadNode[] = [];

  constructor(worldConfig: WorldConfig) {
    // Build graph nodes from all intersections
    for (let i = 0; i < worldConfig.intersections.length; i++) {
      const it = worldConfig.intersections[i];
      this.nodes.push({
        index: i,
        x: it.x,
        z: it.z,
        neighbors: [],
      });
    }

    // Connect adjacent intersections along every road
    for (const road of worldConfig.roads) {
      this.connectAlongRoad(road);
    }
  }

  findNearestNode(x: number, z: number): number {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      const d = (n.x - x) ** 2 + (n.z - z) ** 2;
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  findSpawnNodeOutOfView(
    playerX: number,
    playerZ: number,
    minDist = 65,
    maxDist = 140,
  ): RoadNode {
    const candidates: RoadNode[] = [];
    for (const n of this.nodes) {
      const d = Math.hypot(n.x - playerX, n.z - playerZ);
      if (d >= minDist && d <= maxDist) {
        candidates.push(n);
      }
    }
    if (candidates.length > 0) {
      return candidates[Math.floor(Math.random() * candidates.length)];
    }
    // Fallback: farthest node
    let best = this.nodes[0];
    let bestD = -1;
    for (const n of this.nodes) {
      const d = Math.hypot(n.x - playerX, n.z - playerZ);
      if (d > bestD) {
        bestD = d;
        best = n;
      }
    }
    return best;
  }

  findPathAStar(
    startX: number,
    startZ: number,
    goalX: number,
    goalZ: number,
  ): Array<{ x: number; z: number }> {
    if (this.nodes.length === 0) return [{ x: goalX, z: goalZ }];

    const startIdx = this.findNearestNode(startX, startZ);
    const goalIdx = this.findNearestNode(goalX, goalZ);

    if (startIdx === goalIdx) {
      return [{ x: goalX, z: goalZ }];
    }

    const open = new Set<number>([startIdx]);
    const cameFrom = new Int32Array(this.nodes.length).fill(-1);
    const gScore = new Float64Array(this.nodes.length).fill(Infinity);
    const fScore = new Float64Array(this.nodes.length).fill(Infinity);

    gScore[startIdx] = 0;
    fScore[startIdx] = this.heuristic(startIdx, goalIdx);

    while (open.size > 0) {
      let current = -1;
      let bestF = Infinity;
      for (const idx of open) {
        if (fScore[idx] < bestF) {
          bestF = fScore[idx];
          current = idx;
        }
      }

      if (current === goalIdx) {
        const path: Array<{ x: number; z: number }> = [];
        let cursor = current;
        while (cursor !== -1) {
          const n = this.nodes[cursor];
          path.push({ x: n.x, z: n.z });
          cursor = cameFrom[cursor];
        }
        path.reverse();
        path.push({ x: goalX, z: goalZ });
        return path;
      }

      open.delete(current);
      const node = this.nodes[current];
      for (const edge of node.neighbors) {
        const tentativeG = gScore[current] + edge.dist;
        if (tentativeG < gScore[edge.nodeIndex]) {
          cameFrom[edge.nodeIndex] = current;
          gScore[edge.nodeIndex] = tentativeG;
          fScore[edge.nodeIndex] = tentativeG + this.heuristic(edge.nodeIndex, goalIdx);
          open.add(edge.nodeIndex);
        }
      }
    }

    return [{ x: goalX, z: goalZ }];
  }

  private heuristic(a: number, b: number): number {
    const na = this.nodes[a];
    const nb = this.nodes[b];
    return Math.hypot(na.x - nb.x, na.z - nb.z);
  }

  private connectAlongRoad(road: RoadDef): void {
    const onRoad: RoadNode[] = [];
    for (const n of this.nodes) {
      if (road.axis === 'z') {
        if (Math.abs(n.x - road.coord) < 0.5 && n.z >= road.start && n.z <= road.end) {
          onRoad.push(n);
        }
      } else {
        if (Math.abs(n.z - road.coord) < 0.5 && n.x >= road.start && n.x <= road.end) {
          onRoad.push(n);
        }
      }
    }

    onRoad.sort((a, b) => (road.axis === 'z' ? a.z - b.z : a.x - b.x));

    for (let i = 0; i < onRoad.length - 1; i++) {
      const a = onRoad[i];
      const b = onRoad[i + 1];
      const dist = Math.hypot(a.x - b.x, a.z - b.z);
      a.neighbors.push({ nodeIndex: b.index, dist });
      b.neighbors.push({ nodeIndex: a.index, dist });
    }
  }
}

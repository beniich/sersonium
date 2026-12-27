import type { Group, GroupPosition } from '../types/agent';

export const ORBIT_ROW_CENTERS_PCT = [16.6667, 50, 83.3333] as const;

export type OrbitElectricIntensity = 'idle' | 'single' | 'multi';

export interface OrbitElectricState {
  isActive: boolean;
  runningAgentIds: Set<string>;
  runningGroupIds: Set<string>;
  activePositions: Set<GroupPosition>;
  isFullCircuitSurge: boolean;
  activeRowIndices: {
    left: number[];
    right: number[];
  };
  intensity: OrbitElectricIntensity;
}

export interface ComputeOrbitElectricOptions {
  isBusy?: boolean;
  runningWorkflowAgentIds?: Iterable<string>;
}

const POSITION_TO_SLOT: Record<GroupPosition, { side: 'left' | 'right'; row: 0 | 1 | 2 }> = {
  'top-left': { side: 'left', row: 0 },
  'middle-left': { side: 'left', row: 1 },
  'bottom-left': { side: 'left', row: 2 },
  'top-right': { side: 'right', row: 0 },
  'middle-right': { side: 'right', row: 1 },
  'bottom-right': { side: 'right', row: 2 },
};

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Deterministic Mulberry32 PRNG returning values in [0, 1). */
export function createSeededRng(seed: number): () => number {
  let state = (Math.floor(seed) | 0) + 0x6d2b79f5;
  return () => {
    state = Math.imul(state ^ (state >>> 15), state | 1);
    state ^= state + Math.imul(state ^ (state >>> 7), state | 61);
    return ((state ^ (state >>> 14)) >>> 0) / 4294967296;
  };
}

export function computeOrbitElectricState(
  groups: Group[],
  options: ComputeOrbitElectricOptions = {}
): OrbitElectricState {
  const runningAgentIds = new Set<string>();
  const runningGroupIds = new Set<string>();
  const activePositions = new Set<GroupPosition>();
  const leftRows = new Set<number>();
  const rightRows = new Set<number>();

  if (options.runningWorkflowAgentIds) {
    for (const id of options.runningWorkflowAgentIds) {
      if (id) runningAgentIds.add(id);
    }
  }

  for (const group of groups) {
    let groupHasRunning = false;
    for (const agent of group.agents) {
      if (agent.status === 'running' || runningAgentIds.has(agent.id)) {
        runningAgentIds.add(agent.id);
        groupHasRunning = true;
      }
    }
    if (groupHasRunning) {
      runningGroupIds.add(group.id);
      activePositions.add(group.position);
      const slot = POSITION_TO_SLOT[group.position];
      if (slot) {
        if (slot.side === 'left') {
          leftRows.add(slot.row);
        } else {
          rightRows.add(slot.row);
        }
      }
    }
  }

  const isBusy = Boolean(options.isBusy);
  const isActive = isBusy || runningAgentIds.size > 0;
  const isFullCircuitSurge = isBusy && runningGroupIds.size === 0;

  let intensity: OrbitElectricIntensity = 'idle';
  if (isActive) {
    intensity =
      isFullCircuitSurge || runningAgentIds.size > 1 || runningGroupIds.size > 1
        ? 'multi'
        : 'single';
  }

  return {
    isActive,
    runningAgentIds,
    runningGroupIds,
    activePositions,
    isFullCircuitSurge,
    activeRowIndices: {
      left: Array.from(leftRows).sort((a, b) => a - b),
      right: Array.from(rightRows).sort((a, b) => a - b),
    },
    intensity,
  };
}

export interface LightningBoltOptions {
  segments?: number;
  jitter?: number;
}

/**
 * Generates a deterministic jagged SVG polyline path between (x1, y1) and (x2, y2)
 * with exact endpoints and perpendicular displacement tapered toward both ends.
 */
export function generateLightningBoltPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  seed: number,
  options: LightningBoltOptions = {}
): string {
  const sx = round1(x1);
  const sy = round1(y1);
  const ex = round1(x2);
  const ey = round1(y2);

  if (!Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(ex) || !Number.isFinite(ey)) {
    return '';
  }

  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy);

  if (length < 0.001) {
    return `M ${sx} ${sy} L ${ex} ${ey}`;
  }

  const segments = Math.max(2, Math.floor(options.segments ?? 6));
  const jitter = Math.max(0, options.jitter ?? Math.min(12, length * 0.14));
  const nx = -dy / length;
  const ny = dx / length;
  const rng = createSeededRng(seed);

  const parts: string[] = [`M ${sx} ${sy}`];

  for (let i = 1; i < segments; i += 1) {
    const t = i / segments;
    const taper = Math.sin(t * Math.PI);
    const offset = (rng() * 2 - 1) * jitter * (0.45 + 0.55 * taper);
    const px = round1(x1 + dx * t + nx * offset);
    const py = round1(y1 + dy * t + ny * offset);
    parts.push(`L ${px} ${py}`);
  }

  parts.push(`L ${ex} ${ey}`);
  return parts.join(' ');
}

export interface StadiumSparkParams {
  cx: number;
  topY: number;
  bottomY: number;
  radius: number;
  seed: number;
  count?: number;
  arcFraction?: number;
  jitter?: number;
  steps?: number;
}

function sampleStadiumPoint(
  cx: number,
  topY: number,
  bottomY: number,
  radius: number,
  straight: number,
  perimeter: number,
  distance: number
): { x: number; y: number; nx: number; ny: number } {
  const s = ((distance % perimeter) + perimeter) % perimeter;
  const semi = Math.PI * radius;

  if (s < semi) {
    const theta = Math.PI + s / radius;
    const nx = Math.cos(theta);
    const ny = Math.sin(theta);
    return { x: cx + radius * nx, y: topY + radius + radius * ny, nx, ny };
  }

  if (s < semi + straight) {
    const t = s - semi;
    return { x: cx + radius, y: topY + radius + t, nx: 1, ny: 0 };
  }

  if (s < 2 * semi + straight) {
    const theta = (s - semi - straight) / radius;
    const nx = Math.cos(theta);
    const ny = Math.sin(theta);
    return { x: cx + radius * nx, y: bottomY - radius + radius * ny, nx, ny };
  }

  const t = s - (2 * semi + straight);
  return { x: cx - radius, y: bottomY - radius - t, nx: -1, ny: 0 };
}

/**
 * Generates jagged perimeter sparks hugging a vertical stadium loop track
 * in clockwise direction matching the OrbitDiagram arrows.
 */
export function generateStadiumLoopSparks(params: StadiumSparkParams): string[] {
  const count = Math.max(0, Math.floor(params.count ?? 2));
  if (count === 0) return [];

  const totalHeight = Math.max(0, params.bottomY - params.topY);
  const radius = Math.max(0.5, Math.min(params.radius, totalHeight / 2 || params.radius));
  const straight = Math.max(0, totalHeight - 2 * radius);
  const perimeter = 2 * Math.PI * radius + 2 * straight;

  if (!Number.isFinite(perimeter) || perimeter <= 0) {
    return [];
  }

  const arcFraction = Math.min(0.45, Math.max(0.05, params.arcFraction ?? 0.14));
  const jitter = Math.max(0, params.jitter ?? 5.5);
  const steps = Math.max(3, Math.floor(params.steps ?? 7));
  const arcLen = perimeter * arcFraction;
  const results: string[] = [];

  for (let i = 0; i < count; i += 1) {
    const rng = createSeededRng(params.seed * 997 + i * 7919);
    const phaseShift = (rng() - 0.5) * 18;
    const startDist = params.seed * 41 + i * (perimeter / count) + phaseShift;
    const parts: string[] = [];

    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps;
      const pt = sampleStadiumPoint(
        params.cx,
        params.topY,
        params.bottomY,
        radius,
        straight,
        perimeter,
        startDist + t * arcLen
      );
      const envelope = step === 0 || step === steps ? 0 : Math.sin(t * Math.PI);
      const offset = (rng() * 2 - 1) * jitter * envelope;
      const px = round1(pt.x + pt.nx * offset);
      const py = round1(pt.y + pt.ny * offset);
      parts.push(step === 0 ? `M ${px} ${py}` : `L ${px} ${py}`);
    }

    results.push(parts.join(' '));
  }

  return results;
}

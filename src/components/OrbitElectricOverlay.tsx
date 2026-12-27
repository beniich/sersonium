import React, { useEffect, useId, useRef, useState } from 'react';
import {
  ORBIT_ROW_CENTERS_PCT,
  generateLightningBoltPath,
  generateStadiumLoopSparks,
  type OrbitElectricState,
} from '../utils/orbitElectric';

const RADIAL_BOLT_COUNT = 6;
const PERIMETER_SPARK_COUNT = 2;
const FRAME_INTERVAL_MS = 90; // ~11 fps for crisp, authentic Tesla-coil crackle
const STADIUM_WIDTH = 112;
const STADIUM_HALF = STADIUM_WIDTH / 2;

function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      const width = Math.round(rect.width);
      const height = Math.round(rect.height);
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    };

    update();
    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return { ref, size };
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface OrbitElectricCircuitOverlayProps {
  state: OrbitElectricState;
}

/**
 * Renders the animated high-voltage electric circuit overlay over OrbitDiagram's
 * central 184px stadium loop column. Uses layered concentric strokes instead of
 * per-element SVG feGaussianBlur filters so motion stays fluid even on software
 * renderers and mobile devices. Mounted only while Agent Orbit is active.
 */
export function OrbitElectricCircuitOverlay({ state }: OrbitElectricCircuitOverlayProps) {
  const uid = useId().replace(/:/g, '');
  const { ref, size } = useElementSize<HTMLDivElement>();

  const radialHaloRefs = useRef<Array<SVGPathElement | null>>([]);
  const radialMidRefs = useRef<Array<SVGPathElement | null>>([]);
  const radialCoreRefs = useRef<Array<SVGPathElement | null>>([]);
  const sparkHaloRefs = useRef<Array<SVGPathElement | null>>([]);
  const sparkMidRefs = useRef<Array<SVGPathElement | null>>([]);
  const sparkCoreRefs = useRef<Array<SVGPathElement | null>>([]);
  const connHaloRefs = useRef<Record<string, SVGPathElement | null>>({});
  const connMidRefs = useRef<Record<string, SVGPathElement | null>>({});
  const connCoreRefs = useRef<Record<string, SVGPathElement | null>>({});

  const stateRef = useRef(state);
  stateRef.current = state;

  const { width, height } = size;
  const cx = width / 2;
  const cy = height / 2;
  const hubCy = Math.max(40, cy - 12); // Center of the 62x62 hub box above "Sensorium AI"
  const loopTop = height * 0.025;
  const loopHeight = Math.max(0, height * 0.95);
  const loopBottom = loopTop + loopHeight;
  const loopRadius = Math.min(STADIUM_HALF, loopHeight / 2);
  const loopLeft = cx - STADIUM_HALF;
  const loopRight = cx + STADIUM_HALF;

  const leftRowsKey = state.activeRowIndices.left.join(',');
  const rightRowsKey = state.activeRowIndices.right.join(',');

  useEffect(() => {
    if (width <= 0 || height <= 0) return;

    let frameTick = 1;
    let lastTime = 0;
    let rafId: number | null = null;
    const reduced = prefersReducedMotion();

    const setTriplet = (
      halo: SVGPathElement | null | undefined,
      mid: SVGPathElement | null | undefined,
      core: SVGPathElement | null | undefined,
      d: string,
      opacity?: string
    ) => {
      if (halo) {
        halo.setAttribute('d', d);
        if (opacity !== undefined) halo.setAttribute('opacity', opacity);
      }
      if (mid) {
        mid.setAttribute('d', d);
        if (opacity !== undefined) mid.setAttribute('opacity', opacity);
      }
      if (core) {
        core.setAttribute('d', d);
        if (opacity !== undefined) core.setAttribute('opacity', opacity);
      }
    };

    const drawBolts = (seedBase: number) => {
      const current = stateRef.current;
      const leftActive = new Set(current.activeRowIndices.left);
      const rightActive = new Set(current.activeRowIndices.right);
      const hasLeft = leftActive.size > 0;
      const hasRight = rightActive.size > 0;

      // Distribute 6 radial arcs biased toward active rail(s), balanced during surge
      const sides: Array<'left' | 'right'> =
        current.isFullCircuitSurge || (hasLeft && hasRight) || (!hasLeft && !hasRight)
          ? ['left', 'right', 'left', 'right', 'left', 'right']
          : hasLeft
          ? ['left', 'left', 'left', 'left', 'right', 'right']
          : ['right', 'right', 'right', 'right', 'left', 'left'];

      for (let i = 0; i < RADIAL_BOLT_COUNT; i += 1) {
        const side = sides[i];
        const dir = side === 'left' ? -1 : 1;
        const sideRows = side === 'left' ? current.activeRowIndices.left : current.activeRowIndices.right;
        const isPrimarySide = current.isFullCircuitSurge || sideRows.length > 0;

        // Aim the first primary bolt slightly toward the active row's vertical direction
        const spread = [-0.32, -0.1, 0.14, 0.28, -0.18, 0.2][i];
        const flickerY = (((seedBase * 17 + i * 31) % 21) - 10) * 1.4;
        const startX = cx + dir * 30;
        const startY = hubCy + spread * 40;
        const targetX = side === 'left' ? loopLeft : loopRight;

        let rawTargetY = hubCy + spread * loopHeight * 0.46 + flickerY;
        if (i === 0 && sideRows.length > 0) {
          const rowY = (ORBIT_ROW_CENTERS_PCT[sideRows[0]] / 100) * height;
          rawTargetY = hubCy + (rowY - hubCy) * 0.62 + flickerY * 0.6;
        }
        const targetY = Math.max(
          loopTop + loopRadius * 0.6,
          Math.min(loopBottom - loopRadius * 0.6, rawTargetY)
        );

        const d = generateLightningBoltPath(startX, startY, targetX, targetY, seedBase * 101 + i * 53, {
          segments: 5,
          jitter: isPrimarySide ? 6.4 : 4,
        });

        setTriplet(
          radialHaloRefs.current[i],
          radialMidRefs.current[i],
          radialCoreRefs.current[i],
          d,
          isPrimarySide ? '1' : '0.32'
        );
      }

      // Perimeter crackling arcs racing clockwise along the vertical stadium loop
      const sparks = generateStadiumLoopSparks({
        cx,
        topY: loopTop,
        bottomY: loopBottom,
        radius: loopRadius,
        seed: seedBase,
        count: PERIMETER_SPARK_COUNT,
        arcFraction: current.intensity === 'multi' ? 0.17 : 0.13,
        jitter: current.intensity === 'multi' ? 6.5 : 5.2,
        steps: 8,
      });

      for (let i = 0; i < PERIMETER_SPARK_COUNT; i += 1) {
        const d = sparks[i] ?? '';
        setTriplet(sparkHaloRefs.current[i], sparkMidRefs.current[i], sparkCoreRefs.current[i], d);
      }

      // Horizontal discharge bolts along each of the 6 connectors
      ORBIT_ROW_CENTERS_PCT.forEach((pct, rowIdx) => {
        const y = (pct / 100) * height;
        const configs: Array<{ key: string; x1: number; x2: number; active: boolean }> = [
          { key: `L${rowIdx}`, x1: loopLeft, x2: 0, active: leftActive.has(rowIdx) },
          { key: `R${rowIdx}`, x1: loopRight, x2: width, active: rightActive.has(rowIdx) },
        ];

        for (const cfg of configs) {
          const showBolt = cfg.active || current.isFullCircuitSurge;
          if (!showBolt) {
            setTriplet(
              connHaloRefs.current[cfg.key],
              connMidRefs.current[cfg.key],
              connCoreRefs.current[cfg.key],
              ''
            );
            continue;
          }

          const d = generateLightningBoltPath(
            cfg.x1,
            y,
            cfg.x2,
            y,
            seedBase * 193 + rowIdx * 29 + (cfg.key.startsWith('R') ? 7 : 0),
            { segments: 4, jitter: cfg.active ? 5.8 : 3.2 }
          );
          setTriplet(
            connHaloRefs.current[cfg.key],
            connMidRefs.current[cfg.key],
            connCoreRefs.current[cfg.key],
            d,
            cfg.active ? '1' : '0.48'
          );
        }
      });
    };

    drawBolts(frameTick);
    if (reduced) return;

    const tick = (now: number) => {
      if (now - lastTime >= FRAME_INTERVAL_MS) {
        lastTime = now;
        frameTick += 1;
        drawBolts(frameTick);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [
    width,
    height,
    cx,
    hubCy,
    loopTop,
    loopBottom,
    loopHeight,
    loopRadius,
    loopLeft,
    loopRight,
    state.isFullCircuitSurge,
    state.intensity,
    leftRowsKey,
    rightRowsKey,
  ]);

  const strokeGradId = `orbit-circuit-grad-${uid}`;
  const leftActiveSet = new Set(state.activeRowIndices.left);
  const rightActiveSet = new Set(state.activeRowIndices.right);

  return (
    <div
      ref={ref}
      data-testid="orbit-electric-overlay"
      data-intensity={state.intensity}
      data-surge={state.isFullCircuitSurge ? 'true' : 'false'}
      className="pointer-events-none absolute inset-0 z-[15] overflow-visible"
      aria-hidden="true"
    >
      {width > 0 && height > 0 && (
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          className="pointer-events-none absolute inset-0 w-full h-full overflow-visible"
          fill="none"
        >
          <defs>
            <linearGradient id={strokeGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--orbit-electric-outer)" />
              <stop offset="48%" stopColor="var(--orbit-electric-mid)" />
              <stop offset="100%" stopColor="var(--orbit-electric-core)" />
            </linearGradient>
          </defs>

          {/* Soft multi-ring plasma halo around the stadium loop (zero blur filter cost) */}
          <rect
            x={loopLeft}
            y={loopTop}
            width={STADIUM_WIDTH}
            height={loopHeight}
            rx={loopRadius}
            ry={loopRadius}
            stroke="var(--orbit-electric-outer)"
            strokeOpacity="0.14"
            strokeWidth="12"
          />
          <rect
            x={loopLeft}
            y={loopTop}
            width={STADIUM_WIDTH}
            height={loopHeight}
            rx={loopRadius}
            ry={loopRadius}
            stroke="var(--orbit-electric-mid)"
            strokeOpacity="0.26"
            strokeWidth="6.5"
          />

          {/* Crisp conductive base line */}
          <rect
            x={loopLeft}
            y={loopTop}
            width={STADIUM_WIDTH}
            height={loopHeight}
            rx={loopRadius}
            ry={loopRadius}
            stroke="var(--orbit-electric-track)"
            strokeWidth="2.4"
          />

          {/* Fast dual-phase high-voltage loop surge + outer glow band */}
          <rect
            x={loopLeft}
            y={loopTop}
            width={STADIUM_WIDTH}
            height={loopHeight}
            rx={loopRadius}
            ry={loopRadius}
            pathLength={1000}
            stroke="var(--orbit-electric-outer)"
            strokeOpacity="0.32"
            strokeWidth="8.5"
            strokeLinecap="round"
            strokeDasharray="195 305"
            className="orbit-electric-loop-fast"
          />
          <rect
            x={loopLeft}
            y={loopTop}
            width={STADIUM_WIDTH}
            height={loopHeight}
            rx={loopRadius}
            ry={loopRadius}
            pathLength={1000}
            stroke={`url(#${strokeGradId})`}
            strokeWidth={state.intensity === 'multi' ? '4.4' : '3.8'}
            strokeLinecap="round"
            strokeDasharray="190 310"
            className="orbit-electric-loop-fast"
          />

          {/* White-hot filament core racing ahead */}
          <rect
            x={loopLeft}
            y={loopTop}
            width={STADIUM_WIDTH}
            height={loopHeight}
            rx={loopRadius}
            ry={loopRadius}
            pathLength={1000}
            stroke="var(--orbit-electric-hot)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray="72 428"
            className="orbit-electric-loop-core"
          />

          {/* Rapid crackle spark pulses */}
          <rect
            x={loopLeft}
            y={loopTop}
            width={STADIUM_WIDTH}
            height={loopHeight}
            rx={loopRadius}
            ry={loopRadius}
            pathLength={1000}
            stroke="var(--orbit-electric-core)"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeDasharray="24 226"
            className="orbit-electric-loop-spark"
          />

          {/* Energized horizontal connector plasma tracks */}
          {ORBIT_ROW_CENTERS_PCT.map((pct, rowIdx) => {
            const y = (pct / 100) * height;
            const isLeft = leftActiveSet.has(rowIdx);
            const isRight = rightActiveSet.has(rowIdx);
            return (
              <React.Fragment key={pct}>
                {(isLeft || state.isFullCircuitSurge) && (
                  <>
                    <line
                      x1={loopLeft}
                      y1={y}
                      x2={0}
                      y2={y}
                      stroke="var(--orbit-electric-outer)"
                      strokeOpacity={isLeft ? 0.28 : 0.14}
                      strokeWidth={isLeft ? 8 : 5}
                    />
                    <line
                      x1={loopLeft}
                      y1={y}
                      x2={0}
                      y2={y}
                      stroke="var(--orbit-electric-mid)"
                      strokeOpacity={isLeft ? 0.85 : 0.42}
                      strokeWidth={isLeft ? 3 : 1.8}
                    />
                  </>
                )}
                {(isRight || state.isFullCircuitSurge) && (
                  <>
                    <line
                      x1={loopRight}
                      y1={y}
                      x2={width}
                      y2={y}
                      stroke="var(--orbit-electric-outer)"
                      strokeOpacity={isRight ? 0.28 : 0.14}
                      strokeWidth={isRight ? 8 : 5}
                    />
                    <line
                      x1={loopRight}
                      y1={y}
                      x2={width}
                      y2={y}
                      stroke="var(--orbit-electric-mid)"
                      strokeOpacity={isRight ? 0.85 : 0.42}
                      strokeWidth={isRight ? 3 : 1.8}
                    />
                  </>
                )}
              </React.Fragment>
            );
          })}

          {/* Dynamic jagged radial bolts from hub to stadium rails */}
          {Array.from({ length: RADIAL_BOLT_COUNT }).map((_, i) => (
            <React.Fragment key={`radial-${i}`}>
              <path
                ref={(el) => {
                  radialHaloRefs.current[i] = el;
                }}
                stroke="var(--orbit-electric-outer)"
                strokeOpacity="0.28"
                strokeWidth="6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                ref={(el) => {
                  radialMidRefs.current[i] = el;
                }}
                stroke="var(--orbit-electric-mid)"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                ref={(el) => {
                  radialCoreRefs.current[i] = el;
                }}
                data-bolt-kind="radial"
                stroke="var(--orbit-electric-hot)"
                strokeWidth="1.25"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </React.Fragment>
          ))}

          {/* Dynamic perimeter crackling sparks hugging the stadium loop */}
          {Array.from({ length: PERIMETER_SPARK_COUNT }).map((_, i) => (
            <React.Fragment key={`spark-${i}`}>
              <path
                ref={(el) => {
                  sparkHaloRefs.current[i] = el;
                }}
                stroke="var(--orbit-electric-outer)"
                strokeOpacity="0.3"
                strokeWidth="6.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                ref={(el) => {
                  sparkMidRefs.current[i] = el;
                }}
                stroke="var(--orbit-electric-core)"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                ref={(el) => {
                  sparkCoreRefs.current[i] = el;
                }}
                data-bolt-kind="perimeter"
                stroke="var(--orbit-electric-hot)"
                strokeWidth="1.35"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </React.Fragment>
          ))}

          {/* Dynamic jagged discharge bolts across active horizontal connectors */}
          {ORBIT_ROW_CENTERS_PCT.map((_, rowIdx) =>
            (['L', 'R'] as const).map((side) => {
              const key = `${side}${rowIdx}`;
              return (
                <React.Fragment key={`conn-${key}`}>
                  <path
                    ref={(el) => {
                      connHaloRefs.current[key] = el;
                    }}
                    stroke="var(--orbit-electric-outer)"
                    strokeOpacity="0.32"
                    strokeWidth="6.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    ref={(el) => {
                      connMidRefs.current[key] = el;
                    }}
                    stroke="var(--orbit-electric-mid)"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    ref={(el) => {
                      connCoreRefs.current[key] = el;
                    }}
                    data-bolt-kind="connector"
                    stroke="var(--orbit-electric-hot)"
                    strokeWidth="1.35"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </React.Fragment>
              );
            })
          )}
        </svg>
      )}
    </div>
  );
}

interface OrbitElectricCardContourProps {
  testId?: string;
  radius?: number;
}

/**
 * Lightweight ResizeObserver-measured rotating electric contour wrapping
 * an actively running GroupCard or mobile hub header (zero blur filters).
 */
export function OrbitElectricCardContour({
  testId = 'group-electric-contour',
  radius = 16,
}: OrbitElectricCardContourProps) {
  const uid = useId().replace(/:/g, '');
  const { ref, size } = useElementSize<HTMLDivElement>();
  const pad = 8;
  const gradId = `card-electric-grad-${uid}`;

  return (
    <div
      ref={ref}
      className="pointer-events-none absolute inset-0 z-20 overflow-visible"
      aria-hidden="true"
    >
      {size.width > 0 && size.height > 0 && (
        <svg
          data-testid={testId}
          width={size.width + pad * 2}
          height={size.height + pad * 2}
          viewBox={`0 0 ${size.width + pad * 2} ${size.height + pad * 2}`}
          className="pointer-events-none absolute -left-2 -top-2 overflow-visible"
          fill="none"
        >
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="var(--orbit-electric-outer)" />
              <stop offset="50%" stopColor="var(--orbit-electric-core)" />
              <stop offset="100%" stopColor="var(--orbit-electric-mid)" />
            </linearGradient>
          </defs>

          <rect
            x={pad}
            y={pad}
            width={size.width}
            height={size.height}
            rx={radius}
            ry={radius}
            stroke="var(--orbit-electric-track)"
            strokeWidth="1.5"
          />

          <rect
            x={pad}
            y={pad}
            width={size.width}
            height={size.height}
            rx={radius}
            ry={radius}
            pathLength={1000}
            stroke="var(--orbit-electric-outer)"
            strokeOpacity="0.26"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray="180 320"
            className="orbit-electric-loop-fast"
          />

          <rect
            x={pad}
            y={pad}
            width={size.width}
            height={size.height}
            rx={radius}
            ry={radius}
            pathLength={1000}
            stroke={`url(#${gradId})`}
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeDasharray="175 325"
            className="orbit-electric-loop-fast"
          />

          <rect
            x={pad}
            y={pad}
            width={size.width}
            height={size.height}
            rx={radius}
            ry={radius}
            pathLength={1000}
            stroke="var(--orbit-electric-hot)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeDasharray="68 432"
            className="orbit-electric-loop-core"
          />

          <rect
            x={pad}
            y={pad}
            width={size.width}
            height={size.height}
            rx={radius}
            ry={radius}
            pathLength={1000}
            stroke="var(--orbit-electric-core)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeDasharray="24 476"
            className="orbit-electric-loop-spark"
          />
        </svg>
      )}
    </div>
  );
}

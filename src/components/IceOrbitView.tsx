import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Bot,
  Columns2,
  Loader2,
  RotateCcw,
  Snowflake,
  Sparkles,
  Trash2,
  Wind,
} from 'lucide-react';
import type { Agent, Group, RunRecord, StudioAttachment } from '../types/agent';
import {
  DEFAULT_ICE_SETTINGS,
  ICE_THEME_NAMES,
  ICE_THEMES,
  computeSkaterPosition,
  loadIceSettings,
  saveIceSettings,
  type IceOrbitSettings,
  type IceThemePalette,
} from '../utils/iceOrbitConfig';

interface IceOrbitViewProps {
  groups: Group[];
  selectedAgentId: string | null;
  onSelectAgentId: (agentId: string) => void;
  activeRun: RunRecord | null;
  isBusy: boolean;
  errorMessage: string | null;
  aiConfigured: boolean;
  onSendMessage: (params: {
    agent: Agent;
    run: RunRecord | null;
    message: string;
    attachments: StudioAttachment[];
  }) => Promise<RunRecord | null>;
  onResetConversation: () => void;
  onOpenInStudio: (run: RunRecord | null, agentId: string) => void;
}

interface SnowParticle {
  x: number;
  y: number;
  r: number;
  v: number;
  a: number;
  phase: number;
}

interface IceTrail {
  x: number;
  y: number;
  life: number;
  size: number;
}

interface IceCrack {
  x: number;
  y: number;
  angle: number;
  length: number;
  phase: number;
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function drawSkater(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  frame: number,
  palette: IceThemePalette,
  variant = 0
): void {
  const bob = Math.sin(frame * 0.09 + variant) * 1.5 * scale;
  const lean = Math.sin(frame * 0.055 + variant) * 1.8 * scale;
  ctx.save();
  ctx.translate(x + lean, y + bob);
  ctx.scale(scale, scale);
  ctx.imageSmoothingEnabled = false;

  // Shadow and skates
  ctx.fillStyle = 'rgba(3,18,31,0.34)';
  ctx.fillRect(-9, 10, 20, 3);
  ctx.fillStyle = '#d9f5ff';
  ctx.fillRect(-8, 8, 8, 2);
  ctx.fillRect(2, 8, 8, 2);
  ctx.fillStyle = '#314b65';
  ctx.fillRect(-6, 6, 5, 3);
  ctx.fillRect(3, 6, 5, 3);

  // Legs
  ctx.fillStyle = variant % 2 ? '#f0b78f' : '#d9b18e';
  ctx.fillRect(-4, 1, 4, 7);
  ctx.fillRect(2, 1, 4, 7);
  ctx.fillStyle = variant % 3 === 0 ? '#e75e58' : '#527fbd';
  ctx.fillRect(-5, -1, 5, 5);
  ctx.fillRect(1, -1, 5, 5);

  // Torso, scarf, and head
  ctx.fillStyle = variant % 2 ? '#f1a34f' : '#e7edf2';
  ctx.fillRect(-6, -10, 12, 10);
  ctx.fillStyle = palette.accent;
  ctx.fillRect(-6, -7, 12, 2);
  ctx.fillStyle = '#f0c7a2';
  ctx.fillRect(-4, -17, 9, 8);
  ctx.fillStyle = variant % 2 ? '#26374a' : '#9a5d43';
  ctx.fillRect(-5, -19, 10, 4);
  ctx.fillRect(-6, -16, 3, 3);
  ctx.fillStyle = '#24384b';
  ctx.fillRect(2, -14, 1.5, 1.5);

  // Swinging arms
  ctx.fillStyle = '#f0c7a2';
  const swing = Math.sin(frame * 0.13 + variant) * 2.5;
  ctx.fillRect(-9, -8 + swing, 3, 6);
  ctx.fillRect(6, -8 - swing, 3, 6);
  ctx.restore();
}

function drawKite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  frame: number,
  palette: IceThemePalette,
  variant: number
): void {
  const sway = Math.sin(frame * 0.025 + variant) * 8;
  const kx = x + sway;
  const ky = y + Math.cos(frame * 0.035 + variant) * 4;
  ctx.save();
  ctx.strokeStyle = 'rgba(205,239,255,0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(kx, ky + 6 * scale);
  ctx.quadraticCurveTo(kx - 15, ky + 23, kx - 28, ky + 31);
  ctx.stroke();
  ctx.translate(kx, ky);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = variant % 2 ? '#ff9c68' : '#f3f8ff';
  ctx.fillRect(-5 * scale, -5 * scale, 10 * scale, 10 * scale);
  ctx.fillStyle = palette.glow;
  ctx.fillRect(-2 * scale, -2 * scale, 4 * scale, 4 * scale);
  ctx.restore();
}

interface IceCanvasProps {
  settings: IceOrbitSettings;
  isBusy: boolean;
}

function IceCanvas({ settings, isBusy }: IceCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef(0);
  const settingsRef = useRef(settings);
  const busyRef = useRef(isBusy);
  settingsRef.current = settings;
  busyRef.current = isBusy;

  const [systemPrefersReduced, setSystemPrefersReduced] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setSystemPrefersReduced(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const reducedMotion = settings.reducedMotion || systemPrefersReduced;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let width = 0;
    let height = 0;
    let last = 0;
    let particles: SnowParticle[] = [];
    let trails: IceTrail[] = [];
    let cracks: IceCrack[] = [];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      particles = Array.from({ length: 90 }, () => ({
        x: rand(0, width),
        y: rand(0, height),
        r: rand(0.45, 1.6),
        v: rand(0.12, 0.55),
        a: rand(0.18, 0.72),
        phase: rand(0, 6),
      }));
      cracks = Array.from({ length: 4 }, (_, i) => ({
        x: rand(20, Math.max(21, width - 20)),
        y: rand(12, Math.max(13, height - 8)),
        angle: rand(-1.3, 1.3),
        length: rand(35, 100),
        phase: i * 1.7,
      }));
    };

    const drawCrack = (crack: IceCrack, t: number, alpha: number, color: string) => {
      const drift = Math.sin(t * 0.0002 + crack.phase) * 3;
      ctx.save();
      ctx.translate(crack.x, crack.y + drift);
      ctx.rotate(crack.angle);
      ctx.strokeStyle = hexToRgba(color, alpha);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(crack.length * 0.45, 0);
      ctx.lineTo(crack.length * 0.58, -5);
      ctx.lineTo(crack.length * 0.72, 1);
      ctx.lineTo(crack.length, -2);
      ctx.moveTo(crack.length * 0.58, -5);
      ctx.lineTo(crack.length * 0.64, -12);
      ctx.moveTo(crack.length * 0.72, 1);
      ctx.lineTo(crack.length * 0.79, 8);
      ctx.stroke();
      ctx.restore();
    };

    const render = (time: number) => {
      const s = settingsRef.current;
      const palette = ICE_THEMES[s.theme];
      const dt = Math.min(32, time - (last || time));
      last = time;
      const t = reducedMotion ? 0 : time;
      const activeBoost = busyRef.current ? 1.45 : 1;
      frameRef.current += reducedMotion ? 0 : dt * s.speed * activeBoost * 0.055;
      const f = frameRef.current;

      ctx.clearRect(0, 0, width, height);

      // Interior rounded-bar clip so haze, cracks, snow and sheen never leak into the kite overflow band
      const barTop = 38;
      const barHeight = Math.max(40, height - barTop);
      ctx.save();
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(0, barTop, width, barHeight, 26);
      } else {
        ctx.rect(0, barTop, width, barHeight);
      }
      ctx.clip();

      // Atmospheric ice haze
      const haze = ctx.createLinearGradient(0, barTop, width, height);
      haze.addColorStop(0, hexToRgba(palette.glow, 0.1));
      haze.addColorStop(0.55, hexToRgba(palette.deep, 0.03));
      haze.addColorStop(1, hexToRgba(palette.ice, 0.12));
      ctx.fillStyle = haze;
      ctx.fillRect(0, barTop, width, barHeight);

      // Fine horizontal ice grain
      ctx.save();
      ctx.globalAlpha = 0.13;
      ctx.strokeStyle = palette.ice;
      for (let i = 0; i < 7; i += 1) {
        const yy = barTop + ((i * 19 + 11) % barHeight);
        ctx.beginPath();
        ctx.moveTo(0, yy);
        ctx.lineTo(width, yy + Math.sin(i) * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Skate trails
      if (s.trails) {
        trails = trails.filter((p) => p.life > 0);
        for (const p of trails) {
          if (!reducedMotion) {
            p.life -= 0.012 * s.speed;
          }
          ctx.fillStyle = hexToRgba(palette.particle, Math.max(0, p.life) * 0.28);
          ctx.fillRect(p.x, p.y, p.size, 1);
        }
      } else {
        trails = [];
      }

      // Autonomous skaters
      const count = s.characters;
      for (let i = 0; i < count; i += 1) {
        const { x, y } = computeSkaterPosition(i, count, f, s.speed, width, height);
        const laneY = Math.max(barTop + 46, Math.min(height - 26, y));
        if (s.trails && !reducedMotion && Math.floor(f / 2) % 2 === 0 && Math.random() < 0.25) {
          trails.push({ x: x - 7, y: laneY + 10, life: 1, size: rand(2, 6) });
        }
        if (s.reflections) {
          ctx.save();
          ctx.globalAlpha = 0.14;
          ctx.translate(0, laneY * 2 + 17);
          ctx.scale(1, -0.43);
          drawSkater(ctx, x, laneY, 0.78, f, palette, i);
          ctx.restore();
        }
        drawSkater(ctx, x, laneY, 0.78, f, palette, i);
      }

      // Snow particles
      if (s.particles > 0) {
        const visible = Math.round((particles.length * s.particles) / 100);
        for (let i = 0; i < visible; i += 1) {
          const p = particles[i];
          if (!reducedMotion) {
            p.y += p.v * s.speed * activeBoost;
            p.x += Math.sin(f * 0.006 + p.phase) * 0.14;
            if (p.y > height) {
              p.y = barTop - 2;
              p.x = rand(0, width);
            }
          }
          ctx.fillStyle = hexToRgba(palette.particle, p.a);
          ctx.fillRect(p.x, p.y, p.r, p.r);
        }
      }

      // Ice cracks
      if (s.cracks) {
        for (const c of cracks) {
          drawCrack(c, t, 0.2, palette.ice);
        }
      }

      // Subtle specular sheen sweep
      const sheenX = ((f * (busyRef.current ? 0.45 : 0.18)) % (width + 160)) - 80;
      const sheen = ctx.createLinearGradient(sheenX - 45, 0, sheenX + 45, 0);
      sheen.addColorStop(0, 'rgba(255,255,255,0)');
      sheen.addColorStop(0.5, hexToRgba(palette.particle, busyRef.current ? 0.16 : 0.08));
      sheen.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(0, barTop, width, barHeight);
      ctx.restore();

      // Kites drawn outside clip so they break gracefully above the rounded top border
      if (s.kites) {
        drawKite(ctx, width * 0.62, 6 + Math.sin(f * 0.01) * 2, 0.92, f, palette, 1);
        if (width > 420) {
          drawKite(ctx, width * 0.79, 18, 0.7, f, palette, 2);
        }
      }

      if (!reducedMotion) {
        raf = requestAnimationFrame(render);
      }
    };

    resize();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    observer?.observe(canvas);
    raf = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
    };
  }, [reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="ice-orbit-canvas"
      className="absolute -top-[38px] left-0 right-0 w-full h-[calc(100%+38px)] pointer-events-none"
      aria-hidden="true"
    />
  );
}

export function IceOrbitView({
  groups,
  selectedAgentId,
  onSelectAgentId,
  activeRun,
  isBusy,
  errorMessage,
  aiConfigured,
  onSendMessage,
  onResetConversation,
  onOpenInStudio,
}: IceOrbitViewProps) {
  const [settings, setSettings] = useState<IceOrbitSettings>(() => loadIceSettings());
  const [prompt, setPrompt] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    saveIceSettings(settings);
  }, [settings]);

  const allAgents = useMemo(
    () =>
      groups.flatMap((g) =>
        g.agents.map((agent) => ({ agent, groupTitle: g.title }))
      ),
    [groups]
  );

  const activeAgentEntry = useMemo(() => {
    if (selectedAgentId) {
      const found = allAgents.find((item) => item.agent.id === selectedAgentId);
      if (found) return found;
    }
    return allAgents[0] ?? null;
  }, [allAgents, selectedAgentId]);

  const palette = ICE_THEMES[settings.theme];
  const glassAlpha = settings.glass / 100;
  const messages = activeRun?.conversation ?? [];

  const updateSetting = <K extends keyof IceOrbitSettings>(key: K, value: IceOrbitSettings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const handleResetSettings = () => {
    setSettings({ ...DEFAULT_ICE_SETTINGS });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    const trimmed = prompt.trim();
    if (!trimmed) return;
    if (!activeAgentEntry) {
      setLocalError('No agent available to process this request.');
      return;
    }
    setLocalError(null);
    setPrompt('');
    const result = await onSendMessage({
      agent: activeAgentEntry.agent,
      run: activeRun && activeRun.agentId === activeAgentEntry.agent.id ? activeRun : null,
      message: trimmed,
      attachments: [],
    });
    if (!result) {
      setPrompt(trimmed);
    }
  };

  const displayedError = localError || errorMessage;

  return (
    <section
      data-testid="ice-orbit-view"
      className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_316px] gap-5 items-start"
    >
      {/* Left Preview Column */}
      <div className="min-w-0 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-[11px] font-mono tracking-wider text-slate-500 dark:text-[#91b0c5]">
          <div className="flex items-center gap-2">
            <span
              className={`inline-block w-2 h-2 rounded-full ${
                isBusy
                  ? 'bg-amber-400 shadow-[0_0_8px_#fbbf24] animate-pulse'
                  : 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
              }`}
            />
            <span>{isBusy ? 'AGENT RUNNING' : 'ICE ORBIT · LIVE'}</span>
          </div>
          <span className="font-sans tracking-normal text-slate-500 dark:text-[#6f8ea4]">
            Canvas 2D scene · connected to {allAgents.length} Sensorium agents
          </span>
        </div>

        {/* Glacial Stage */}
        <div
          className="relative overflow-hidden rounded-3xl border border-sky-200/20 px-5 sm:px-10 pt-9 pb-10 shadow-2xl text-[#eaf4ff]"
          style={{
            background:
              'radial-gradient(ellipse at 68% 24%, rgba(30,82,109,0.46), transparent 45%), linear-gradient(140deg, #142c3e 0%, #102436 52%, #111c2d 100%)',
          }}
        >
          {/* Subtle grid backdrop */}
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-25 pointer-events-none"
            style={{
              backgroundImage:
                'linear-gradient(rgba(158,220,242,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(158,220,242,0.08) 1px, transparent 1px)',
              backgroundSize: '38px 38px',
            }}
          />
          <div
            aria-hidden="true"
            className="absolute -right-16 top-4 w-72 h-72 rounded-full pointer-events-none"
            style={{ background: `radial-gradient(circle, ${hexToRgba(palette.glow, 0.16)}, transparent 70%)` }}
          />
          <div
            aria-hidden="true"
            className="absolute -left-20 bottom-0 w-56 h-56 rounded-full pointer-events-none"
            style={{ background: `radial-gradient(circle, ${hexToRgba(palette.ice, 0.12)}, transparent 70%)` }}
          />

          {/* Stage Headline */}
          <div className="relative z-10 max-w-xl mb-10 sm:mb-12">
            <span className="font-mono text-[10px] tracking-[0.18em] text-[#8fc0da] uppercase">
              A little moment of calm
            </span>
            <h2 className="mt-3 text-3xl sm:text-4xl lg:text-[2.65rem] font-semibold tracking-tight leading-[1.08] text-white">
              An interface that{' '}
              <em
                className="not-italic"
                style={{
                  color: palette.ice,
                  textShadow: `0 0 28px ${hexToRgba(palette.glow, 0.4)}`,
                }}
              >
                comes alive.
              </em>
            </h2>
            <p className="mt-3 text-xs sm:text-sm text-[#9ab8cc] leading-relaxed max-w-md">
              Procedural Canvas 2D frosted surface connected directly to your AI agents to chat,
              analyze, and orchestrate operations.
            </p>
          </div>

          {/* Frosted-Glass Animated Input Bar */}
          <div
            className="relative z-20 mx-auto max-w-3xl h-[126px] sm:h-[132px] rounded-[26px] overflow-visible transition-shadow duration-300"
            style={{
              background: `linear-gradient(120deg, ${hexToRgba(palette.ice, glassAlpha * 0.56)}, ${hexToRgba(
                palette.deep,
                glassAlpha
              )} 54%, ${hexToRgba(palette.glow, glassAlpha * 0.55)})`,
              border: `1px solid ${hexToRgba(palette.ice, 0.58)}`,
              boxShadow: `inset 0 1px 2px rgba(232,251,255,0.6), inset 0 -10px 24px rgba(6,36,59,0.5), 0 0 0 1px rgba(181,237,255,0.12), 0 0 ${
                isBusy ? 38 : 26
              }px ${hexToRgba(palette.glow, isBusy ? 0.5 : 0.3)}, 0 18px 40px rgba(2,10,21,0.45)`,
              backdropFilter: 'blur(18px) saturate(135%)',
              WebkitBackdropFilter: 'blur(18px) saturate(135%)',
            }}
          >
            <div
              aria-hidden="true"
              className="absolute inset-1 rounded-[22px] border border-[#e4faff]/15 pointer-events-none"
            />
            <IceCanvas settings={settings} isBusy={isBusy} />

            {/* Prompt Input Row */}
            <form
              onSubmit={handleSubmit}
              className="relative z-20 flex items-center gap-2.5 sm:gap-3 px-4 sm:px-6 pt-4 sm:pt-5"
            >
              <Sparkles className="w-4 h-4 text-[#dff7ff]/85 shrink-0" aria-hidden="true" />
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                disabled={isBusy}
                data-testid="ice-orbit-input"
                placeholder={
                  activeAgentEntry
                    ? `Ask ${activeAgentEntry.agent.name}…`
                    : 'Write your request to the AI agent…'
                }
                aria-label="Your request to the AI agent"
                className="flex-1 min-w-0 bg-transparent border-0 outline-none text-xs sm:text-sm text-[#f4fbff] placeholder:text-[#e2f3fc]/85 disabled:opacity-60 drop-shadow-[0_1px_4px_rgba(4,16,28,0.8)]"
              />
              <button
                type="submit"
                disabled={isBusy || !prompt.trim()}
                data-testid="ice-orbit-send"
                aria-label="Send to agent"
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border border-[#e2f7ff]/40 bg-[#d6f4ff]/20 hover:bg-[#d6f4ff]/35 disabled:opacity-45 disabled:cursor-not-allowed text-white flex items-center justify-center transition cursor-pointer shrink-0"
              >
                {isBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ArrowUp className="w-4 h-4" />
                )}
              </button>
            </form>

            {/* Bottom Surface Status & Agent Selector */}
            <div className="absolute bottom-3 left-0 right-0 z-20 flex items-center justify-between gap-2 px-4 sm:px-6 text-[10px] font-mono tracking-wider text-[#e4f5ff]">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`inline-block w-1.5 h-1.5 rounded-full shrink-0 ${
                    isBusy ? 'bg-amber-300 animate-pulse' : 'bg-[#72e6c2]'
                  }`}
                />
                <span className="hidden sm:inline truncate drop-shadow-[0_1px_4px_rgba(4,16,28,0.9)]">
                  {isBusy ? 'ORCHESTRATION RUNNING' : 'ICE SURFACE ACTIVE'}
                </span>
                <span className="sm:hidden truncate drop-shadow-[0_1px_4px_rgba(4,16,28,0.9)]">
                  {isBusy ? 'BUSY' : 'LIVE'}
                </span>
              </div>

              {allAgents.length > 0 && (
                <label className="flex items-center gap-1.5 min-w-0 shrink-0">
                  <Bot className="w-3 h-3 text-[#d5f3ff]/90 shrink-0" aria-hidden="true" />
                  <span className="sr-only">Target agent</span>
                  <select
                    data-testid="ice-orbit-agent-select"
                    value={activeAgentEntry?.agent.id ?? ''}
                    onChange={(e) => {
                      onSelectAgentId(e.target.value);
                      onResetConversation();
                    }}
                    className="bg-[#0e2233]/85 border border-[#b8ebff]/35 rounded-lg px-2 py-0.5 text-[10px] font-sans font-medium text-[#eaf8ff] outline-none focus:border-[#a8eaff] cursor-pointer max-w-[148px] sm:max-w-[175px] truncate"
                  >
                    {groups.map((g) => (
                      <optgroup key={g.id} label={g.title} className="bg-[#0f2130] text-white">
                        {g.agents.map((a) => (
                          <option key={a.id} value={a.id} className="bg-[#0f2130] text-white">
                            {a.name}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </div>

          {!aiConfigured && (
            <p className="relative z-10 mt-3 text-center text-[11px] text-amber-200/90">
              The server AI API (GEMINI_API_KEY) is not configured: replies will appear once it is
              enabled.
            </p>
          )}

          {displayedError && (
            <div
              role="alert"
              className="relative z-10 mt-4 max-w-3xl mx-auto rounded-xl border border-rose-400/40 bg-rose-950/70 px-3.5 py-2.5 text-xs text-rose-100"
            >
              {displayedError}
            </div>
          )}

          {/* Live Conversation Thread */}
          {(messages.length > 0 || activeRun?.summary) && (
            <div
              data-testid="ice-orbit-conversation"
              className="relative z-10 mt-5 max-w-3xl mx-auto rounded-2xl border border-[#bdeaff]/20 bg-[#0b1926]/65 backdrop-blur-md p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
                <div className="text-[11px] font-mono text-[#a7d8f0] truncate">
                  {activeRun?.agentName ?? activeAgentEntry?.agent.name} ·{' '}
                  {messages.length > 0
                    ? `${messages.length} message${messages.length > 1 ? 's' : ''}`
                    : 'Result'}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {activeAgentEntry && (
                    <button
                      type="button"
                      onClick={() => onOpenInStudio(activeRun, activeAgentEntry.agent.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#a8eaff]/30 bg-[#a8eaff]/10 hover:bg-[#a8eaff]/20 text-[11px] font-medium text-[#e4f8ff] transition cursor-pointer"
                    >
                      <Columns2 className="w-3 h-3" />
                      <span>Open in Studio</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onResetConversation}
                    aria-label="Clear conversation"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-[#b4d2e5] transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="max-h-64 overflow-y-auto space-y-2.5 pr-1">
                {messages.length > 0 ? (
                  messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                        msg.role === 'user'
                          ? 'ml-auto max-w-[85%] bg-[#62c8f5]/20 border border-[#a8eaff]/25 text-white'
                          : 'mr-auto max-w-[92%] bg-white/5 border border-white/10 text-[#dff1fb]'
                      }`}
                    >
                      {msg.content}
                    </div>
                  ))
                ) : (
                  <div className="rounded-xl px-3.5 py-2.5 text-xs leading-relaxed bg-white/5 border border-white/10 text-[#dff1fb] whitespace-pre-wrap">
                    {activeRun?.summary}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="relative z-10 mt-6 flex items-center gap-2 text-[10px] font-mono tracking-wider text-[#7fa3bb]">
            <Snowflake className="w-3.5 h-3.5" aria-hidden="true" />
            <span>PROCEDURAL CANVAS 2D · {settings.theme.toUpperCase()}</span>
          </div>
        </div>

        {/* Feature Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {[
            { icon: '✧', title: 'Pixel motion', sub: `${settings.characters} autonomous sprites` },
            { icon: '〰', title: 'Ice trails', sub: settings.trails ? 'Trails enabled' : 'Trails disabled' },
            { icon: '◌', title: 'Glass layers', sub: `Opacity ${settings.glass}%` },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#16181d] px-3.5 py-3 flex items-center gap-3"
            >
              <span className="text-lg text-sky-500 dark:text-[#8ed8f4]" aria-hidden="true">
                {item.icon}
              </span>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#111317] dark:text-white truncate">
                  {item.title}
                </div>
                <div className="text-[11px] text-[#8E929C] truncate">{item.sub}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Right Control Panel */}
      <aside
        aria-label="Ice Orbit customization"
        className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#151d26] p-5 shadow-sm space-y-5"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <span className="block font-mono text-[10px] tracking-[0.16em] text-[#8E929C] uppercase">
              Studio Controls
            </span>
            <h3 className="text-base font-bold tracking-tight text-[#111317] dark:text-white mt-0.5">
              Customization
            </h3>
          </div>
          <button
            type="button"
            onClick={handleResetSettings}
            title="Reset settings"
            aria-label="Reset Ice Orbit settings"
            data-testid="ice-orbit-reset"
            className="w-8 h-8 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] flex items-center justify-center text-slate-600 dark:text-[#a9c8db] transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 01 Mood */}
        <div className="border-t border-slate-100 dark:border-white/[0.07] pt-4 space-y-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-mono text-[10px] text-[#8E929C]">01</span>
            <span className="font-semibold text-[#111317] dark:text-[#e1eff8]">Theme</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {ICE_THEME_NAMES.map((name) => {
              const p = ICE_THEMES[name];
              const selected = settings.theme === name;
              return (
                <button
                  key={name}
                  type="button"
                  data-testid={`ice-theme-${name.toLowerCase()}`}
                  aria-pressed={selected}
                  onClick={() => updateSetting('theme', name)}
                  className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs font-medium transition cursor-pointer ${
                    selected
                      ? 'border-sky-400/70 bg-sky-50 dark:bg-sky-400/15 text-[#0b3147] dark:text-[#e1f6ff]'
                      : 'border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.03] text-slate-600 dark:text-[#9bb4c6] hover:border-slate-300 dark:hover:border-white/20'
                  }`}
                >
                  <span
                    className={`w-3 h-3 rounded-full shrink-0 ${p.swatchClass}`}
                    style={{ boxShadow: `0 0 8px ${p.glow}` }}
                  />
                  <span>{name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 02 Animation */}
        <div className="border-t border-slate-100 dark:border-white/[0.07] pt-4 space-y-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-mono text-[10px] text-[#8E929C]">02</span>
            <span className="font-semibold text-[#111317] dark:text-[#e1eff8]">Animation</span>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="ice-ctrl-characters"
              className="flex justify-between text-[11px] text-slate-600 dark:text-[#91aabd]"
            >
              <span>Characters</span>
              <strong className="font-mono text-[#111317] dark:text-[#d4edf8] tabular-nums">
                {settings.characters}
              </strong>
            </label>
            <input
              id="ice-ctrl-characters"
              type="range"
              min={2}
              max={14}
              value={settings.characters}
              onChange={(e) => updateSetting('characters', Number(e.target.value))}
              className="w-full accent-sky-500 cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="ice-ctrl-speed"
              className="flex justify-between text-[11px] text-slate-600 dark:text-[#91aabd]"
            >
              <span>Global speed</span>
              <strong className="font-mono text-[#111317] dark:text-[#d4edf8] tabular-nums">
                {settings.speed.toFixed(1)}×
              </strong>
            </label>
            <input
              id="ice-ctrl-speed"
              type="range"
              min={0.3}
              max={2.5}
              step={0.1}
              value={settings.speed}
              onChange={(e) => updateSetting('speed', Number(e.target.value))}
              className="w-full accent-sky-500 cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="ice-ctrl-particles"
              className="flex justify-between text-[11px] text-slate-600 dark:text-[#91aabd]"
            >
              <span>Snow particles</span>
              <strong className="font-mono text-[#111317] dark:text-[#d4edf8] tabular-nums">
                {settings.particles}%
              </strong>
            </label>
            <input
              id="ice-ctrl-particles"
              type="range"
              min={0}
              max={100}
              step={5}
              value={settings.particles}
              onChange={(e) => updateSetting('particles', Number(e.target.value))}
              className="w-full accent-sky-500 cursor-pointer"
            />
          </div>
        </div>

        {/* 03 Material */}
        <div className="border-t border-slate-100 dark:border-white/[0.07] pt-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-mono text-[10px] text-[#8E929C]">03</span>
            <span className="font-semibold text-[#111317] dark:text-[#e1eff8]">Material</span>
          </div>
          <div className="space-y-1">
            <label
              htmlFor="ice-ctrl-glass"
              className="flex justify-between text-[11px] text-slate-600 dark:text-[#91aabd]"
            >
              <span>Glass opacity</span>
              <strong className="font-mono text-[#111317] dark:text-[#d4edf8] tabular-nums">
                {settings.glass}%
              </strong>
            </label>
            <input
              id="ice-ctrl-glass"
              type="range"
              min={25}
              max={95}
              value={settings.glass}
              onChange={(e) => updateSetting('glass', Number(e.target.value))}
              className="w-full accent-sky-500 cursor-pointer"
            />
          </div>
        </div>

        {/* 04 Visual Effects */}
        <div className="border-t border-slate-100 dark:border-white/[0.07] pt-4 space-y-2">
          <div className="flex items-center gap-2 text-xs mb-2.5">
            <span className="font-mono text-[10px] text-[#8E929C]">04</span>
            <span className="font-semibold text-[#111317] dark:text-[#e1eff8]">Visual effects</span>
          </div>
          {(
            [
              ['reflections', 'Mirror reflections'],
              ['trails', 'Skate trails'],
              ['kites', 'Kites'],
              ['cracks', 'Ice cracks'],
              ['reducedMotion', 'Reduce motion'],
            ] as const
          ).map(([key, label]) => {
            const checked = settings[key];
            return (
              <label
                key={key}
                className="flex items-center justify-between py-1 text-xs text-slate-700 dark:text-[#a8c0d1] cursor-pointer select-none"
              >
                <span>{label}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  aria-label={label}
                  onClick={() => updateSetting(key, !checked)}
                  className={`relative w-8 h-[18px] rounded-full border transition cursor-pointer ${
                    checked
                      ? 'bg-sky-500 border-sky-400'
                      : 'bg-slate-200 dark:bg-[#2a3b4b] border-slate-300 dark:border-[#4b677c]'
                  }`}
                >
                  <span
                    className={`absolute top-[2px] left-[2px] w-3 h-3 rounded-full bg-white transition-transform ${
                      checked ? 'translate-x-[14px]' : 'translate-x-0'
                    }`}
                  />
                </button>
              </label>
            );
          })}
        </div>

        <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.07] text-[11px] text-[#8E929C]">
          <Wind className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Settings are applied and saved instantly.</span>
        </div>
      </aside>
    </section>
  );
}

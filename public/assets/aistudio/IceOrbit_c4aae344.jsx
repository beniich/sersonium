import React, { useEffect, useMemo, useRef, useState } from "react";
import { Snowflake, Sparkles, Wind, RotateCcw, Eye, EyeOff } from "lucide-react";

const THEMES = {
  Frost: { ice: "#a8eaff", glow: "#62c8f5", deep: "#163d57", particle: "#dff8ff", accent: "#a5e8ff" },
  Neon: { ice: "#7cf7ff", glow: "#31d9ff", deep: "#102c4b", particle: "#b6ffff", accent: "#72f4ff" },
  Pastel: { ice: "#d8efff", glow: "#a9d8f4", deep: "#344e6c", particle: "#fffaff", accent: "#d6eaff" },
  Midnight: { ice: "#8aa7df", glow: "#597bd0", deep: "#111b38", particle: "#c9d8ff", accent: "#9fb9ff" }
};

const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const rand = (min, max) => min + Math.random() * (max - min);

function drawSkater(ctx, x, y, scale, frame, palette, variant = 0) {
  // Tiny, deliberately chunky pixel-art character; all dimensions scale with the sprite.
  const s = scale;
  const bob = Math.sin(frame * 0.09 + variant) * 1.5 * s;
  const lean = Math.sin(frame * 0.055 + variant) * 1.8 * s;
  ctx.save();
  ctx.translate(x + lean, y + bob);
  ctx.scale(s, s);
  ctx.imageSmoothingEnabled = false;

  // shadow and skates
  ctx.fillStyle = "rgba(3,18,31,.34)";
  ctx.fillRect(-9, 10, 20, 3);
  ctx.fillStyle = "#d9f5ff";
  ctx.fillRect(-8, 8, 8, 2);
  ctx.fillRect(2, 8, 8, 2);
  ctx.fillStyle = "#314b65";
  ctx.fillRect(-6, 6, 5, 3);
  ctx.fillRect(3, 6, 5, 3);

  // legs
  ctx.fillStyle = variant % 2 ? "#f0b78f" : "#d9b18e";
  ctx.fillRect(-4, 1, 4, 7);
  ctx.fillRect(2, 1, 4, 7);
  ctx.fillStyle = variant % 3 === 0 ? "#e75e58" : "#527fbd";
  ctx.fillRect(-5, -1, 5, 5);
  ctx.fillRect(1, -1, 5, 5);

  // torso, scarf and head
  ctx.fillStyle = variant % 2 ? "#f1a34f" : "#e7edf2";
  ctx.fillRect(-6, -10, 12, 10);
  ctx.fillStyle = palette.accent;
  ctx.fillRect(-6, -7, 12, 2);
  ctx.fillStyle = "#f0c7a2";
  ctx.fillRect(-4, -17, 9, 8);
  ctx.fillStyle = variant % 2 ? "#26374a" : "#9a5d43";
  ctx.fillRect(-5, -19, 10, 4);
  ctx.fillRect(-6, -16, 3, 3);
  ctx.fillStyle = "#24384b";
  ctx.fillRect(2, -14, 1.5, 1.5);

  // swinging arms
  ctx.fillStyle = "#f0c7a2";
  const swing = Math.sin(frame * 0.13 + variant) * 2.5;
  ctx.fillRect(-9, -8 + swing, 3, 6);
  ctx.fillRect(6, -8 - swing, 3, 6);
  ctx.restore();
}

function drawKite(ctx, x, y, scale, frame, palette, variant) {
  const sway = Math.sin(frame * 0.025 + variant) * 8;
  const kx = x + sway;
  const ky = y + Math.cos(frame * 0.035 + variant) * 4;
  ctx.save();
  ctx.strokeStyle = "rgba(205,239,255,.55)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(kx, ky + 6 * scale);
  ctx.quadraticCurveTo(kx - 15, ky + 23, kx - 28, ky + 31);
  ctx.stroke();
  ctx.translate(kx, ky);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = variant % 2 ? "#ff9c68" : "#f3f8ff";
  ctx.fillRect(-5 * scale, -5 * scale, 10 * scale, 10 * scale);
  ctx.fillStyle = palette.glow;
  ctx.fillRect(-2 * scale, -2 * scale, 4 * scale, 4 * scale);
  ctx.restore();
}

function IceCanvas({ settings, reducedMotion }) {
  const canvasRef = useRef(null);
  const frameRef = useRef(0);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    let raf = 0;
    let width = 0, height = 0, dpr = 1;
    let last = 0;
    let particles = [];
    let trails = [];
    let cracks = [];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      particles = Array.from({ length: 90 }, () => ({
        x: rand(0, width), y: rand(0, height), r: rand(.35, 1.5),
        v: rand(.12, .55), a: rand(.15, .7), phase: rand(0, 6)
      }));
      cracks = Array.from({ length: 4 }, (_, i) => ({
        x: rand(20, Math.max(21, width - 20)), y: rand(0, height),
        angle: rand(-1.3, 1.3), length: rand(35, 100), phase: i * 1.7
      }));
    };

    const drawCrack = (crack, t, alpha) => {
      const { x, y, angle, length, phase } = crack;
      const drift = Math.sin(t * .0002 + phase) * 3;
      ctx.save();
      ctx.translate(x, y + drift);
      ctx.rotate(angle);
      ctx.strokeStyle = `rgba(211,245,255,${alpha})`;
      ctx.lineWidth = .8;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(length * .45, 0);
      ctx.lineTo(length * .58, -5);
      ctx.lineTo(length * .72, 1);
      ctx.lineTo(length, -2);
      ctx.moveTo(length * .58, -5);
      ctx.lineTo(length * .64, -12);
      ctx.moveTo(length * .72, 1);
      ctx.lineTo(length * .79, 8);
      ctx.stroke();
      ctx.restore();
    };

    const render = (time) => {
      const s = settingsRef.current;
      const palette = THEMES[s.theme];
      const dt = Math.min(32, time - (last || time));
      last = time;
      const t = reducedMotion ? 0 : time;
      frameRef.current += reducedMotion ? 0 : dt * s.speed * .055;
      const f = frameRef.current;
      ctx.clearRect(0, 0, width, height);

      // atmospheric ice haze
      const haze = ctx.createLinearGradient(0, 0, width, height);
      haze.addColorStop(0, "rgba(115,202,239,.07)");
      haze.addColorStop(.55, "rgba(28,85,119,.02)");
      haze.addColorStop(1, "rgba(166,231,255,.08)");
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, width, height);

      // fine horizontal ice grain
      ctx.save();
      ctx.globalAlpha = .12;
      ctx.strokeStyle = palette.ice;
      for (let i = 0; i < 7; i++) {
        const yy = (i * 19 + 11) % height;
        ctx.beginPath();
        ctx.moveTo(0, yy);
        ctx.lineTo(width, yy + Math.sin(i) * 2);
        ctx.stroke();
      }
      ctx.restore();

      if (s.trails) {
        trails = trails.filter(p => p.life > 0);
        trails.forEach(p => {
          p.life -= reducedMotion ? 0 : .012 * s.speed;
          ctx.fillStyle = `rgba(203,244,255,${Math.max(0, p.life) * .25})`;
          ctx.fillRect(p.x, p.y, p.size, 1);
        });
      } else trails = [];

      // Characters glide on independent looping paths.
      const count = s.characters;
      for (let i = 0; i < count; i++) {
        const phase = i * 1.91;
        const speed = s.speed * (.22 + (i % 4) * .035);
        const progress = ((f * speed * .002 + i / count) % 1);
        const x = 24 + progress * (width - 48);
        const y = height * (.65 + Math.sin(f * .014 + phase) * .095) + (i % 3) * 2;
        if (s.trails && Math.floor(f / 2) % 2 === 0) {
          if (Math.random() < .25) trails.push({ x: x - 7, y: y + 10, life: 1, size: rand(2, 6) });
        }
        if (s.reflections) {
          ctx.save();
          ctx.globalAlpha = .13;
          ctx.translate(0, y * 2 + 17);
          ctx.scale(1, -0.43);
          drawSkater(ctx, x, y, .78, f, palette, i);
          ctx.restore();
        }
        drawSkater(ctx, x, y, .78, f, palette, i);
      }

      if (s.kites) {
        drawKite(ctx, width * .62, -3 + Math.sin(f * .01) * 2, .9, f, palette, 1);
        if (width > 450) drawKite(ctx, width * .79, 9, .68, f, palette, 2);
      }

      // snow particles
      if (s.particles > 0) {
        const visible = Math.round(particles.length * s.particles / 100);
        for (let i = 0; i < visible; i++) {
          const p = particles[i];
          if (!reducedMotion) {
            p.y += p.v * s.speed;
            p.x += Math.sin(f * .006 + p.phase) * .13;
            if (p.y > height) { p.y = -2; p.x = rand(0, width); }
          }
          ctx.fillStyle = `rgba(225,248,255,${p.a})`;
          ctx.fillRect(p.x, p.y, p.r, p.r);
        }
      }

      if (s.cracks) cracks.forEach(c => drawCrack(c, t, .18));
      // subtle specular streaks
      const sheenX = (f * .17) % (width + 160) - 80;
      const sheen = ctx.createLinearGradient(sheenX - 40, 0, sheenX + 40, 0);
      sheen.addColorStop(0, "rgba(255,255,255,0)");
      sheen.addColorStop(.5, "rgba(220,249,255,.075)");
      sheen.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, width, height);

      if (!reducedMotion) raf = requestAnimationFrame(render);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    raf = requestAnimationFrame(render);
    return () => { cancelAnimationFrame(raf); observer.disconnect(); };
  }, [reducedMotion]);

  return <canvas ref={canvasRef} className="ice-canvas" aria-hidden="true" />;
}

export default function IceOrbit() {
  const [theme, setTheme] = useState("Frost");
  const [characters, setCharacters] = useState(6);
  const [speed, setSpeed] = useState(1);
  const [particles, setParticles] = useState(55);
  const [glass, setGlass] = useState(72);
  const [reflections, setReflections] = useState(true);
  const [trails, setTrails] = useState(true);
  const [kites, setKites] = useState(true);
  const [cracks, setCracks] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [sent, setSent] = useState("");
  const palette = THEMES[theme];

  const settings = useMemo(() => ({
    theme, characters, speed, particles, glass, reflections, trails, kites, cracks
  }), [theme, characters, speed, particles, glass, reflections, trails, kites, cracks]);

  const submit = (event) => {
    event.preventDefault();
    if (!prompt.trim()) return;
    setSent(prompt.trim());
    setPrompt("");
  };

  const reset = () => {
    setTheme("Frost"); setCharacters(6); setSpeed(1); setParticles(55); setGlass(72);
    setReflections(true); setTrails(true); setKites(true); setCracks(true); setReducedMotion(false);
  };

  return (
    <section className="demo-layout">
      <div className="preview-column">
        <div className="preview-topline">
          <div>
            <span className="status-dot" />
            <span>LIVE PREVIEW</span>
          </div>
          <span className="preview-hint">Décor animé · saisie interactive</span>
        </div>

        <div className="scene">
          <div className="scene-orb orb-one" />
          <div className="scene-orb orb-two" />
          <div className="scene-copy">
            <span className="scene-kicker">A LITTLE MOMENT OF CALM</span>
            <h2>Une interface qui<br /><em>prend vie.</em></h2>
            <p>Une surface glacée, des trajectoires libres et des détails en mouvement.</p>
          </div>
          <div
            className="ice-input-wrap"
            style={{ "--glass-opacity": glass / 100, "--ice-glow": palette.glow, "--ice-border": palette.ice, "--ice-deep": palette.deep }}
          >
            <IceCanvas settings={settings} reducedMotion={reducedMotion} />
            <div className="input-inner">
              <Sparkles size={16} className="input-sparkle" />
              <form onSubmit={submit} className="prompt-form">
                <input
                  value={prompt}
                  onChange={e => setPrompt(e.target.value)}
                  placeholder="Make changes, add new features, ask anything..."
                  aria-label="Votre demande"
                />
                <button type="submit" className="send-button" aria-label="Envoyer">↑</button>
              </form>
              <span className="input-shortcut">↵</span>
            </div>
            <div className="input-bottom">
              <span><span className="tiny-live" /> ICE SURFACE ACTIVE</span>
              <span>MAX <span className="chevron">⌄</span></span>
            </div>
          </div>
          {sent && <div className="sent-note"><span>Demande capturée :</span> {sent}</div>}
          <div className="scene-caption"><Snowflake size={14} /> Canvas 2D animé en temps réel</div>
        </div>

        <div className="feature-strip">
          <div><span className="feature-icon">✧</span><b>Pixel motion</b><small>Sprites autonomes</small></div>
          <div><span className="feature-icon">〰</span><b>Ice trails</b><small>Traces éphémères</small></div>
          <div><span className="feature-icon">◌</span><b>Glass layers</b><small>Profondeur givrée</small></div>
        </div>
      </div>

      <aside className="control-panel">
        <div className="panel-heading">
          <div><span className="eyebrow">STUDIO CONTROLS</span><h3>Personnalisation</h3></div>
          <button className="icon-button" onClick={reset} title="Réinitialiser"><RotateCcw size={16} /></button>
        </div>

        <div className="control-group">
          <div className="group-title"><span>01</span><b>Ambiance</b></div>
          <div className="theme-grid">
            {Object.keys(THEMES).map(name => (
              <button key={name} onClick={() => setTheme(name)} className={`theme-choice ${theme === name ? "selected" : ""}`}>
                <span className={`theme-swatch swatch-${name.toLowerCase()}`} />{name}
              </button>
            ))}
          </div>
        </div>

        <div className="control-group">
          <div className="group-title"><span>02</span><b>Animation</b></div>
          <label className="range-label"><span>Nombre de personnages</span><strong>{characters}</strong></label>
          <input type="range" min="2" max="14" value={characters} onChange={e => setCharacters(+e.target.value)} />
          <label className="range-label"><span>Vitesse globale</span><strong>{speed.toFixed(1)}×</strong></label>
          <input type="range" min=".3" max="2.5" step=".1" value={speed} onChange={e => setSpeed(+e.target.value)} />
          <label className="range-label"><span>Particules de neige</span><strong>{particles}%</strong></label>
          <input type="range" min="0" max="100" step="5" value={particles} onChange={e => setParticles(+e.target.value)} />
        </div>

        <div className="control-group">
          <div className="group-title"><span>03</span><b>Matériau</b></div>
          <label className="range-label"><span>Opacité du verre</span><strong>{glass}%</strong></label>
          <input type="range" min="25" max="95" value={glass} onChange={e => setGlass(+e.target.value)} />
        </div>

        <div className="control-group toggles-group">
          <div className="group-title"><span>04</span><b>Effets visuels</b></div>
          {[
            ["Reflets miroir", reflections, setReflections],
            ["Traînées de patins", trails, setTrails],
            ["Cerfs-volants", kites, setKites],
            ["Fissures de glace", cracks, setCracks],
            ["Réduire le mouvement", reducedMotion, setReducedMotion]
          ].map(([label, value, setter]) => (
            <label className="toggle-row" key={label}>
              <span>{label}</span>
              <input type="checkbox" checked={value} onChange={e => setter(e.target.checked)} />
              <i className="toggle-ui" />
            </label>
          ))}
        </div>
        <div className="panel-foot"><Wind size={14} /> Les réglages sont appliqués instantanément.</div>
      </aside>
    </section>
  );
}
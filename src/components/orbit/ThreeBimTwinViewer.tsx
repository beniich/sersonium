import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Box, Layers, RefreshCw, Eye, ShieldCheck, Cpu } from 'lucide-react';
import type { EnrichedSensoriumService } from '../../utils/servicesAnalytics';

interface ThreeBimTwinViewerProps {
  services: EnrichedSensoriumService[];
  onSelectService?: (serviceId: string) => void;
}

export function ThreeBimTwinViewer({ services, onSelectService }: ThreeBimTwinViewerProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [activeLayer, setActiveLayer] = useState<'hvac' | 'electrical' | 'structure' | 'all'>('all');
  const [selectedNode, setSelectedNode] = useState<EnrichedSensoriumService | null>(null);
  const [isAnimating, setIsAnimating] = useState(true);

  const animRef = useRef<number | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cubesRef = useRef<THREE.Mesh[]>([]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 600;
    const height = container.clientHeight || 450;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x141619);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
    camera.position.set(24, 20, 28);
    camera.lookAt(0, 2, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.replaceChildren(renderer.domElement);

    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
    dirLight.position.set(20, 30, 20);
    scene.add(dirLight);

    // Floor grid
    const grid = new THREE.GridHelper(30, 30, 0xd96b43, 0x282a2d);
    grid.position.y = -0.01;
    scene.add(grid);

    // Build 3D BIM asset nodes (representing a sample of services or spatial zones)
    const cubes: THREE.Mesh[] = [];
    const sampleServices = services.slice(0, 24);

    sampleServices.forEach((svc, i) => {
      const x = (i % 6) * 4 - 10;
      const z = Math.floor(i / 6) * 4 - 6;
      const h = 1.5 + (i % 3) * 0.8;

      const geometry = new THREE.BoxGeometry(2.4, h, 2.4);
      const isDegraded = svc.status === 'degraded';
      const color = isDegraded ? 0xf59e0b : svc.status === 'standby' ? 0x64748b : 0x10b981;

      const material = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.3,
        metalness: 0.2,
      });

      const cube = new THREE.Mesh(geometry, material);
      cube.position.set(x, h / 2, z);
      cube.userData = { serviceId: svc.id, name: svc.name, status: svc.status };
      scene.add(cube);
      cubes.push(cube);
    });

    cubesRef.current = cubes;

    // Animation loop
    let clock = new THREE.Clock();
    const animate = () => {
      animRef.current = requestAnimationFrame(animate);
      const elapsedTime = clock.getElapsedTime();

      if (isAnimating) {
        cubes.forEach((c, idx) => {
          c.rotation.y = elapsedTime * 0.2 + idx;
        });
      }

      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 600;
      const h = container.clientHeight || 450;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      if (animRef.current) cancelAnimationFrame(animRef.current);
      renderer.dispose();
    };
  }, [services, isAnimating]);

  return (
    <div className="bg-white dark:bg-[#1e2023] rounded-[20px] p-4 sm:p-5 shadow-[0_12px_30px_-8px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_30px_-8px_rgba(0,0,0,0.45)] border border-white dark:border-white/[0.06] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-[#111317] dark:text-white flex items-center gap-2">
            <Box className="w-4 h-4 text-[#D96B43]" />
            <span>3D BIM Digital Twin &amp; Spatial Localization</span>
          </h2>
          <p className="text-xs text-[#8E929C]">
            Interactive WebGL IFC spatial model synchronized with real-time SENSORIUM telemetry nodes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="BIM layers"
            className="inline-flex items-center bg-[#F2F4F7] dark:bg-[#282a2d] rounded-xl p-0.5 border border-slate-200/60 dark:border-white/[0.06]"
          >
            {(['all', 'hvac', 'electrical', 'structure'] as const).map((layer) => (
              <button
                key={layer}
                type="button"
                onClick={() => setActiveLayer(layer)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium capitalize whitespace-nowrap transition-colors ${
                  activeLayer === layer
                    ? 'bg-white dark:bg-[#16181b] text-[#111317] dark:text-white shadow-xs'
                    : 'text-[#8E929C] hover:text-[#111317] dark:hover:text-white'
                }`}
              >
                {layer}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setIsAnimating((prev) => !prev)}
            className="px-3 py-1.5 rounded-xl bg-[#F2F4F7] dark:bg-[#282a2d] hover:bg-slate-200 dark:hover:bg-[#333538] text-xs font-semibold text-slate-700 dark:text-white flex items-center gap-1.5 whitespace-nowrap transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#D96B43] ${isAnimating ? 'animate-spin' : ''}`} />
            <span>{isAnimating ? 'Pause Rotation' : 'Resume Rotation'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        <div
          ref={mountRef}
          className="lg:col-span-3 w-full h-[380px] sm:h-[440px] rounded-2xl bg-[#141619] border border-slate-200/20 dark:border-white/[0.08] overflow-hidden relative"
        />

        <div className="bg-[#F8F9FA] dark:bg-[#16181b] rounded-2xl p-4 border border-slate-200/80 dark:border-white/[0.08] flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-[#111317] dark:text-white flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[#D96B43]" />
              <span>Spatial Asset Inspector</span>
            </h3>

            {selectedNode ? (
              <div className="space-y-2 text-xs">
                <div>
                  <span className="text-[11px] text-[#8E929C]">Selected Node</span>
                  <div className="font-bold text-[#111317] dark:text-white mt-0.5">
                    {selectedNode.name}
                  </div>
                </div>
                <div>
                  <span className="text-[11px] text-[#8E929C]">Endpoint &amp; Category</span>
                  <div className="font-mono text-[11px] text-slate-700 dark:text-[#c4c7c9] truncate">
                    {selectedNode.endpoint}
                  </div>
                </div>
                <div>
                  <span className="text-[11px] text-[#8E929C]">Status &amp; Latency</span>
                  <div className="font-mono font-semibold text-[#111317] dark:text-white mt-0.5">
                    {selectedNode.status.toUpperCase()} · {selectedNode.latencyMs}ms
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-[#a0a3a9] leading-relaxed pt-1">
                  {selectedNode.summary}
                </p>
              </div>
            ) : (
              <p className="text-xs text-[#8E929C] leading-relaxed">
                Click any 3D BIM asset node or select from the services catalog to inspect spatial telemetry and layer parameters.
              </p>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200/80 dark:border-white/[0.08] space-y-2">
            <div className="text-[11px] font-mono text-[#8E929C] flex items-center justify-between">
              <span>BIM Synchronization</span>
              <span className="text-emerald-600 dark:text-[#4edea3] font-semibold">Active</span>
            </div>
            {selectedNode && onSelectService && (
              <button
                type="button"
                onClick={() => onSelectService(selectedNode.id)}
                className="w-full py-2 rounded-xl bg-[#D96B43] hover:opacity-90 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Open Full Reflection</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
